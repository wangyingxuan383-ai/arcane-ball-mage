import React, { useEffect, useMemo, useRef, useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import { CHAPTER_CONFIGS, MODIFIER_META, SKILL_UPGRADES, getChapterById } from '../core/catalog';
import { ALL_BALL_KINDS, BALL_VISUAL_META } from '../core/codexCatalog';
import {
  applySkillChoice,
  castActiveMageNova,
  computeAimPreview,
  computeIncomingThreat,
  fireVolley,
  recallVolleyEarly,
  resolveArcaneEventChoice,
  stepCombatSimulation,
} from '../core/combatEngine';
import {
  type BallKind,
  type GearSetId,
  type MageHeroId,
  type MonsterEntity,
  type SkillArchetype,
  type SkillUpgradeDef,
  TOTAL_CAMPAIGN_CHAPTERS,
  type WorldLootDrop,
} from '../core/contracts';
import {
  ALL_GEAR_SET_IDS,
  GEAR_SET_META,
  MAGE_HERO_META,
  RELIC_GEAR_META,
  RUN_RELIC_META,
  TALENT_BRANCH_META,
  computeEquippedSetCounts,
  computeMageSchoolVsBossMultiplier,
} from '../core/mageArsenalCatalog';
import {
  DungeonStageRenderer,
  type StageRendererBridge,
} from '../render/DungeonStageRenderer';
import {
  countAffordableUpgrades,
  countMergeableTriplets,
  type SettlementSummary,
  useGameStore,
} from '../store/useGameStore';
import {
  CodexBookIcon,
  CoinIcon,
  CrystalIcon,
  GemIcon,
  NextIcon,
  PauseIcon,
  RetryIcon,
  SettingsGearIcon,
  Star3DIcon,
  TicketIcon,
} from './GameIcons';
import { renderEmojiSafeText } from './emojiText';
import { JuicyButton } from './JuicyButton';

const ARCHETYPE_THEME: Record<
  SkillArchetype,
  {
    icon: string;
    label: string;
    headerBg: string;
    border: string;
    socketBg: string;
    glow: string;
  }
> = {
  offense: {
    icon: '🔥',
    label: '强攻派系',
    headerBg: 'from-[#f43f5e] to-[#be123c]',
    border: 'border-[#fb7185]',
    socketBg:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(244,63,94,0.38)_0%,#0e1428_78%)] border-[#fb7185]/55',
    glow: 'shadow-[0_6px_0_#4c0519,0_12px_24px_rgba(0,0,0,0.65)]',
  },
  speed_tech: {
    icon: '⚡',
    label: '奇术弹幕',
    headerBg: 'from-[#0ea5e9] to-[#0369a1]',
    border: 'border-[#38bdf8]',
    socketBg:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(56,189,248,0.38)_0%,#0e1428_78%)] border-[#38bdf8]/55',
    glow: 'shadow-[0_6px_0_#082f49,0_12px_24px_rgba(0,0,0,0.65)]',
  },
  survival: {
    icon: '🛡️',
    label: '秘法守护',
    headerBg: 'from-[#10b981] to-[#047857]',
    border: 'border-[#34d399]',
    socketBg:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(52,211,153,0.38)_0%,#0e1428_78%)] border-[#34d399]/55',
    glow: 'shadow-[0_6px_0_#022c22,0_12px_24px_rgba(0,0,0,0.65)]',
  },
  mythic: {
    icon: '👑',
    label: '秘传奥义',
    headerBg: 'from-[#a855f7] to-[#6d28d9]',
    border: 'border-[#facc15]',
    socketBg:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(192,132,252,0.44)_0%,#130f2c_78%)] border-[#facc15]/65',
    glow: 'shadow-[0_6px_0_#3b0764,0_12px_28px_rgba(168,85,247,0.45)]',
  },
};

const BALL_BADGE_ICONS: Partial<Record<BallKind, string>> = {
  lightning: '⚡',
  fire: '🔥',
  ice: '❄️',
  laser_h: '💠',
  laser_v: '🔷',
  split: '🫧',
  drill: '🔩',
  blackhole: '🌀',
  sniper: '🎯',
  blizzard: '🌨️',
  meteor: '☄️',
  cross_laser: '💫',
  god_lance: '🏹',
  supernova: '🌞',
};

const COMBO_RECIPES: ReadonlyArray<{
  result: BallKind;
  reqA: BallKind;
  reqB: BallKind;
  skillTitle: string;
}> = [
  { result: 'blizzard', reqA: 'lightning', reqB: 'ice', skillTitle: '极寒雷暴' },
  { result: 'meteor', reqA: 'fire', reqB: 'split', skillTitle: '陨星子母' },
  { result: 'cross_laser', reqA: 'laser_h', reqB: 'laser_v', skillTitle: '圣十字光' },
  { result: 'god_lance', reqA: 'drill', reqB: 'sniper', skillTitle: '弑神穿云' },
  { result: 'supernova', reqA: 'blackhole', reqB: 'fire', skillTitle: '坍缩新星' },
];

function easeOutExpo(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c >= 1 ? 1 : 1 - Math.pow(2, -10 * c);
}

interface WaveWarningBanner {
  id: number;
  icon: string;
  text: string;
  isBoss: boolean;
}

interface UltimateCutInBannerState {
  id: number;
  mageId: MageHeroId;
  mageName: string;
  schoolLabel: string;
  schoolIcon: string;
  ultName: string;
  ultIcon: string;
  spritePath: string;
  themeColorHex: string;
  isOvercharged: boolean;
}

function getDefeatTacticalAdvice(
  cause: 'ranged' | 'breach' | 'boss_slam' | 'frost' | undefined,
  monsters: readonly MonsterEntity[],
): { icon: string; title: string; tip: string } {
  if (cause === 'ranged') {
    return {
      icon: '🏹',
      title: '战败复盘：后排远程集火',
      tip: '亮红标的射手本回合必开火！优先用追踪狙击球、纵向激光或穿空间虫洞绕后斩首。',
    };
  }
  if (cause === 'boss_slam') {
    return {
      icon: '👑',
      title: '战败复盘：首领双列重击',
      tip: '首领红框列重击伤害极高！蓄满200%超载奥义或击碎星辰韧性条可当场瘫痪断招！',
    };
  }
  if (cause === 'frost') {
    return {
      icon: '❄️',
      title: '战败复盘：寒霜压制失守',
      tip: '寒霜女巫会削减发球数！优先用专属奥义冰封打断，或撞击圣泉水晶回复血盾。',
    };
  }
  const hasBoss = monsters.some((m) => m.isBoss || m.isMiniBoss);
  if (hasBoss) {
    return {
      icon: '👑',
      title: '战败复盘：巨型首领压境',
      tip: '派出克制流派法师享 1.25× 增伤，击破首领星辰韧性条可触发 175% 瘫痪易伤！',
    };
  }
  const hasShield = monsters.some((m) => m.hasFrontShield);
  if (hasShield) {
    return {
      icon: '🛡️',
      title: '战败复盘：重盾阵线推进',
      tip: '正打铁盾减伤70%！打左右石墙或穿虫洞绕后可触发 145%+ 背刺暴击！',
    };
  }
  return {
    icon: '🔀',
    title: '战败复盘：怪群突破底线',
    tip: '瞄准石墙缝隙将弹珠送入怪群顶壁走廊反复弹射，配合冰火融化清场！',
  };
}

export const BattleScreen: React.FC = () => {
  const activeRun = useGameStore((s) => s.activeRun);
  const runInstanceId = useGameStore((s) => s.runInstanceId);
  const save = useGameStore((s) => s.save);
  const retryCurrentBattle = useGameStore((s) => s.retryCurrentBattle);
  const returnToHome = useGameStore((s) => s.returnToHome);
  const startBattle = useGameStore((s) => s.startBattle);
  const saveMidRunCheckpoint = useGameStore((s) => s.saveMidRunCheckpoint);
  const settleBattleRun = useGameStore((s) => s.settleBattleRun);
  const advanceTutorial = useGameStore((s) => s.advanceTutorial);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const openCodex = useGameStore((s) => s.openCodex);
  const openSettings = useGameStore((s) => s.openSettings);
  const openQuickInspect = useGameStore((s) => s.openQuickInspect);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const goldPillRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<DungeonStageRenderer | null>(null);

  const [, setHudTick] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isDeckDrawerOpen, setIsDeckDrawerOpen] = useState(false);
  const [ultCutIn, setUltCutIn] = useState<UltimateCutInBannerState | null>(null);
  const [battleToast, setBattleToast] = useState<string | null>(null);

  const [xpPulse, setXpPulse] = useState(false);
  const [goldPulse, setGoldPulse] = useState(false);
  const [waveBanner, setWaveBanner] = useState<WaveWarningBanner | null>(null);

  // Skill Picker 280ms anti-ghost-tap lockout
  const [skillPickerReady, setSkillPickerReady] = useState(false);
  const [skillDealKey, setSkillDealKey] = useState(0);

  // 2,350ms Victory Ceremony staged state & Settlement summary
  const [victoryElapsedMs, setVictoryElapsedMs] = useState(0);
  const [settlement, setSettlement] = useState<SettlementSummary | null>(null);
  const playedStarsRef = useRef<Set<number>>(new Set());
  const victoryStartedRef = useRef(false);
  const defeatStartedRef = useRef(false);

  const isOverlayBlockingSim =
    isPaused ||
    isDeckDrawerOpen ||
    Boolean(useGameStore.getState().codexOpen) ||
    Boolean(useGameStore.getState().settingsOpen) ||
    Boolean(useGameStore.getState().quickInspectEntryId);

  const isPausedRef = useRef(false);
  isPausedRef.current = isOverlayBlockingSim;

  const lastCheckpointKeyRef = useRef('');
  const lastBannerWaveRef = useRef<number>(0);
  const xpPulseTimerRef = useRef<number | null>(null);
  const goldPulseTimerRef = useRef<number | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const ultCutInTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const prevEndlessBestRef = useRef<number>(save.endlessBestWave);

  const showBattleToast = (msg: string) => {
    setBattleToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setBattleToast(null);
    }, 2100);
  };

  // Reset transient UI ceremony states when starting/retrying a battle run
  useEffect(() => {
    setIsPaused(false);
    setIsDeckDrawerOpen(false);
    setUltCutIn(null);
    setWaveBanner(null);
    setVictoryElapsedMs(0);
    setSettlement(null);
    playedStarsRef.current.clear();
    victoryStartedRef.current = false;
    defeatStartedRef.current = false;
    lastCheckpointKeyRef.current = '';
    lastBannerWaveRef.current = 0;
    prevEndlessBestRef.current = useGameStore.getState().save.endlessBestWave;
  }, [runInstanceId]);

  const showHugeWaveRibbon = (
    wave: number,
    maxWaves: number,
    isEndless: boolean,
    bossName?: string,
    customText?: string,
  ) => {
    if (!customText && lastBannerWaveRef.current === wave) return;
    if (!customText) {
      lastBannerWaveRef.current = wave;
    }
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    const isFinaleBoss = !isEndless && wave >= maxWaves;
    const isBoss =
      Boolean(customText) ||
      isFinaleBoss ||
      Boolean(bossName && (isEndless ? wave % 10 === 0 : wave >= maxWaves));
    soundDirector.playWarningSiren();
    setWaveBanner({
      id: Date.now(),
      icon: isBoss ? '👑' : '🚨',
      text:
        customText ??
        (isBoss
          ? `魔王降临 · ${bossName ?? '守关首领'}!`
          : bossName
            ? `精英来袭 · ${bossName}!`
            : '大波怪物逼近!'),
      isBoss,
    });
    bannerTimerRef.current = window.setTimeout(() => {
      setWaveBanner(null);
    }, 2150);
  };

  // Mount PixiJS v8 DungeonStageRenderer once and keep bridge live
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const bridge: StageRendererBridge = {
      computeAim: (state, dir) => computeAimPreview(state, dir),

      onAimStateChange: (isAiming) => {
        window.dispatchEvent(
          new CustomEvent<boolean>('arcane-aim-change', { detail: isAiming }),
        );
      },

      onInspectBoardEntity: (entryId) => {
        const st = useGameStore.getState();
        if (
          isPausedRef.current ||
          st.codexOpen ||
          st.settingsOpen ||
          Boolean(st.quickInspectEntryId)
        ) {
          return;
        }
        const run = st.activeRun;
        if (run?.pendingArcaneEvent) return;
        soundDirector.playButtonUp();
        st.openQuickInspect(entryId);
      },

      onFireAim: (dir) => {
        const st = useGameStore.getState();
        const run = st.activeRun;
        if (
          !run ||
          isPausedRef.current ||
          st.codexOpen ||
          st.settingsOpen ||
          Boolean(st.quickInspectEntryId) ||
          run.pendingArcaneEvent
        ) {
          return;
        }
        const fired = fireVolley(run, dir);
        if (!fired) return;

        // Auto-advance contextual onboarding steps on Shot 1, Shot 2, Shot 3!
        const curSave = useGameStore.getState().save;
        const curStep = curSave.tutorialStep;
        if (curStep === 'step1_drag_aim' && run.wave === 1) {
          advanceTutorial('step2_bomb_bat');
        } else if (curStep === 'step2_bomb_bat' && run.wave >= 2) {
          advanceTutorial('step3_sniper_warning');
        } else if (curStep === 'step3_sniper_warning' && run.wave >= 3) {
          const alreadyPickedSkill = Object.keys(run.ownedSkills).length > 0;
          const hasGearAction =
            countMergeableTriplets(curSave) > 0 || countAffordableUpgrades(curSave) > 0;
          advanceTutorial(
            alreadyPickedSkill
              ? hasGearAction
                ? 'step5_gear_upgrade'
                : 'completed'
              : 'step4_skill_pick',
          );
        }

        setHudTick((n) => n + 1);
      },

      onFrameStep: (dtSec) => {
        const st = useGameStore.getState();
        if (
          isPausedRef.current ||
          st.codexOpen ||
          st.settingsOpen ||
          Boolean(st.quickInspectEntryId)
        ) {
          return;
        }
        const run = st.activeRun;
        if (!run) return;

        stepCombatSimulation(run, dtSec);

        const isEndless = run.mode === 'endless_tower';
        for (const ev of run.events) {
          if (
            ev.type === 'wave_banner' &&
            (ev.isHugeWave || (!isEndless && ev.wave === run.maxWaves))
          ) {
            showHugeWaveRibbon(ev.wave, run.maxWaves, isEndless, ev.bossName);
          } else if (ev.type === 'elemental_reaction') {
            soundDirector.playElementalReaction(ev.reaction);
          } else if (ev.type === 'boss_break_shattered') {
            soundDirector.playElementalReaction('superconduct');
            soundDirector.playStarStamp(3);
            const breakVulnPct = run.runRelics?.includes('relic_breaker_hammer')
              ? '205%'
              : '175%';
            showBattleToast(`💥 星辰韧性击碎！首领破防瘫痪 · 承伤 ${breakVulnPct}！`);
          } else if (ev.type === 'boss_phase2_enrage') {
            showHugeWaveRibbon(
              run.wave,
              run.maxWaves,
              isEndless,
              ev.bossName,
              `${ev.bossName} · 二阶段狂怒变招!`,
            );
          } else if (ev.type === 'relic_obtained') {
            const rl = RUN_RELIC_META[ev.relicId];
            if (rl) {
              soundDirector.playStarStamp(2);
              showBattleToast(`🏺 获得秘术遗物：【${rl.icon}${rl.name}】${rl.shortChip}`);
            }
          }
        }
        if (run.phase === 'aiming') {
          const bossMonster = run.monsters.find((m) => m.isBoss || m.isMiniBoss);
          if (
            Boolean(bossMonster) ||
            (!isEndless &&
              (run.wave === run.maxWaves || run.wave === run.maxWaves - 2))
          ) {
            showHugeWaveRibbon(run.wave, run.maxWaves, isEndless, bossMonster?.name);
          }
        }

        // Mid-run checkpoint auto-save upon discrete turn/resource/phase changes in aiming/skill_picker
        if (
          run.heroHp > 0 &&
          (run.phase === 'aiming' || run.phase === 'skill_picker')
        ) {
          const bossBreakKey = Math.floor(
            run.monsters.find((m) => m.isBoss)?.breakGauge ?? -1,
          );
          const key = `${run.mode}_${run.chapterId}_${run.wave}_${run.turnsPlayed}_${run.phase}_${run.pendingLevelUps}_${Math.floor(run.manaCharge)}_${run.evadeCharges ?? 0}_${bossBreakKey}_${run.runRelics.length}_${run.pendingArcaneEvent?.eventId ?? 'none'}`;
          if (lastCheckpointKeyRef.current !== key) {
            lastCheckpointKeyRef.current = key;
            saveMidRunCheckpoint(run);
          }
        }
      },

      onHudSync: () => {
        setHudTick((n) => (n + 1) % 1000000);
      },

      onLootPieceArrived: (kind: WorldLootDrop['kind']) => {
        if (kind === 'xp_gem') {
          setXpPulse(true);
          if (xpPulseTimerRef.current !== null) {
            window.clearTimeout(xpPulseTimerRef.current);
          }
          xpPulseTimerRef.current = window.setTimeout(() => setXpPulse(false), 210);
        } else {
          setGoldPulse(true);
          if (goldPulseTimerRef.current !== null) {
            window.clearTimeout(goldPulseTimerRef.current);
          }
          goldPulseTimerRef.current = window.setTimeout(() => setGoldPulse(false), 210);
        }
      },
    };

    const renderer = new DungeonStageRenderer(
      host,
      bridge,
      useGameStore.getState().activeRun,
    );
    const curSave = useGameStore.getState().save;
    renderer.setVisualPreferences({
      showDamageNumbers: curSave.showDamageNumbers ?? true,
      reducedScreenShake: Boolean(curSave.reducedScreenShake),
    });
    rendererRef.current = renderer;

    return () => {
      if (xpPulseTimerRef.current !== null) window.clearTimeout(xpPulseTimerRef.current);
      if (goldPulseTimerRef.current !== null) window.clearTimeout(goldPulseTimerRef.current);
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
      if (ultCutInTimerRef.current !== null) window.clearTimeout(ultCutInTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      renderer.destroy();
      rendererRef.current = null;
    };
  }, [advanceTutorial, saveMidRunCheckpoint]);

  // Sync activeRun & visual preferences into DungeonStageRenderer
  useEffect(() => {
    rendererRef.current?.setState(activeRun);
  }, [activeRun, runInstanceId]);

  useEffect(() => {
    rendererRef.current?.setVisualPreferences({
      showDamageNumbers: save.showDamageNumbers ?? true,
      reducedScreenShake: Boolean(save.reducedScreenShake),
    });
  }, [save.showDamageNumbers, save.reducedScreenShake]);

  // Auto-pause active combat if app goes to background & handle Android Hardware Back
  useEffect(() => {
    const pauseIfActiveMotion = () => {
      const curRun = useGameStore.getState().activeRun;
      if (curRun) {
        useGameStore.getState().saveMidRunCheckpoint(curRun);
      }
      if (
        curRun &&
        (curRun.phase === 'shooting' ||
          curRun.phase === 'hero_catch_move' ||
          curRun.phase === 'enemy_attack' ||
          curRun.phase === 'enemy_march')
      ) {
        setIsPaused(true);
      }
    };

    const onVisChange = () => {
      if (document.hidden) pauseIfActiveMotion();
    };

    const onNativeVis = (ev: Event) => {
      const custom = ev as CustomEvent<boolean>;
      if (!custom.detail) pauseIfActiveMotion();
    };

    const onPageHide = () => {
      const curRun = useGameStore.getState().activeRun;
      if (curRun) {
        useGameStore.getState().saveMidRunCheckpoint(curRun);
      }
    };

    const onBack = (ev: Event) => {
      ev.preventDefault();
      if (isDeckDrawerOpen) {
        setIsDeckDrawerOpen(false);
        return;
      }
      const run = useGameStore.getState().activeRun;
      if (!run) return;
      if (run.phase === 'victory_ceremony' || run.phase === 'defeat_screen') {
        returnToHome('adventure');
        return;
      }
      if (run.phase === 'skill_picker' || run.pendingArcaneEvent) {
        return;
      }
      setIsPaused((prev) => !prev);
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      const st = useGameStore.getState();
      if (st.quickInspectEntryId || st.codexOpen || st.settingsOpen) return;
      if (isDeckDrawerOpen) {
        setIsDeckDrawerOpen(false);
        return;
      }
      const run = st.activeRun;
      if (!run) return;
      if (
        run.phase === 'victory_ceremony' ||
        run.phase === 'defeat_screen' ||
        run.phase === 'skill_picker' ||
        run.pendingArcaneEvent
      ) {
        return;
      }
      setIsPaused((prev) => !prev);
    };

    document.addEventListener('visibilitychange', onVisChange);
    window.addEventListener('arcane-app-visibility', onNativeVis);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('arcane-back-press', onBack);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('arcane-app-visibility', onNativeVis);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('arcane-back-press', onBack);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isDeckDrawerOpen, returnToHome]);

  const phase = activeRun?.phase ?? 'aiming';
  const pendingLevelUps = activeRun?.pendingLevelUps ?? 0;

  // Auto-close transient tactical drawers if run enters skill picker, climax, or settlement
  useEffect(() => {
    if (
      phase === 'skill_picker' ||
      phase === 'victory_ceremony' ||
      phase === 'defeat_climax' ||
      phase === 'defeat_screen'
    ) {
      setIsDeckDrawerOpen(false);
    }
  }, [phase]);

  // 280ms input lockout every time Skill Picker deals cards
  useEffect(() => {
    if (phase !== 'skill_picker') {
      setSkillPickerReady(false);
      return;
    }
    setSkillPickerReady(false);
    setSkillDealKey((k) => k + 1);
    const tid = window.setTimeout(() => {
      setSkillPickerReady(true);
    }, 280);
    return () => window.clearTimeout(tid);
  }, [phase, pendingLevelUps, runInstanceId]);

  // 2,350ms Staged Victory Ceremony choreography
  useEffect(() => {
    if (!activeRun || phase !== 'victory_ceremony') return;

    const summary = settleBattleRun('victory', activeRun);
    setSettlement(summary);

    if (!victoryStartedRef.current) {
      victoryStartedRef.current = true;
      playedStarsRef.current.clear();
      soundDirector.playVictoryFanfare();
    }

    const startPerf = performance.now();
    let rafId = 0;

    const stepCeremony = (now: number) => {
      const elapsed = Math.min(2350, now - startPerf);
      setVictoryElapsedMs((prev) => (prev >= 2350 ? 2350 : elapsed));

      const starThresholds: ReadonlyArray<{ idx: 1 | 2 | 3; atMs: number }> = [
        { idx: 1, atMs: 800 },
        { idx: 2, atMs: 1050 },
        { idx: 3, atMs: 1340 },
      ];
      for (const s of starThresholds) {
        if (
          s.idx <= summary.earnedStars &&
          elapsed >= s.atMs &&
          !playedStarsRef.current.has(s.idx)
        ) {
          playedStarsRef.current.add(s.idx);
          soundDirector.playStarStamp(s.idx);
        }
      }

      if (elapsed < 2350) {
        rafId = window.requestAnimationFrame(stepCeremony);
      }
    };

    rafId = window.requestAnimationFrame(stepCeremony);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeRun, phase, settleBattleRun]);

  // 850ms Dignified Defeat / Endless Settlement & cadence
  useEffect(() => {
    if (!activeRun || phase !== 'defeat_screen') return;
    const summary = settleBattleRun('defeat', activeRun);
    setSettlement(summary);
    if (!defeatStartedRef.current) {
      defeatStartedRef.current = true;
      soundDirector.playDefeatCadence();
    }
  }, [activeRun, phase, settleBattleRun]);

  const skillLookup = useMemo(() => {
    const map = new Map<string, SkillUpgradeDef>();
    for (const def of SKILL_UPGRADES) {
      map.set(def.id, def);
    }
    return map;
  }, []);

  if (!activeRun) {
    return null;
  }

  const isEndlessMode = activeRun.mode === 'endless_tower';
  const modifierId = activeRun.modifierId ?? 'none';
  const modifierMeta = MODIFIER_META[modifierId];
  const chilledPenalty = activeRun.chilledBallPenalty ?? 0;
  const effectiveBallCount =
    chilledPenalty > 0 && activeRun.ballDeck.length > 2
      ? Math.max(2, activeRun.ballDeck.length - chilledPenalty)
      : activeRun.ballDeck.length;
  const effectiveChilledLoss = Math.max(0, activeRun.ballDeck.length - effectiveBallCount);

  const activeMageId: MageHeroId =
    activeRun.activeMageId ?? save.activeMageId ?? 'arcane_apprentice';
  const mageMeta = MAGE_HERO_META[activeMageId] ?? MAGE_HERO_META.arcane_apprentice;
  const settledMageId: MageHeroId =
    activeRun.activeMageId ?? save.activeMageId ?? 'arcane_apprentice';
  const settledMageMeta =
    MAGE_HERO_META[settledMageId] ?? MAGE_HERO_META.arcane_apprentice;
  const chapterCfg = getChapterById(activeRun.chapterId);
  const liveBoss = activeRun.monsters.find((m) => m.isBoss || m.isMiniBoss) ?? null;
  const targetBossKind = liveBoss ? liveBoss.kind : chapterCfg.bossKind;
  const isSchoolCountering =
    computeMageSchoolVsBossMultiplier(activeMageId, targetBossKind) > 1;

  const manaCharge = Math.max(0, Math.min(200, activeRun.manaCharge ?? 0));
  const manaReady =
    manaCharge >= 100 &&
    (activeRun.phase === 'aiming' || activeRun.phase === 'shooting') &&
    !activeRun.pendingArcaneEvent;
  const isOvercharged = manaCharge >= 200;

  const evadeCharges = activeRun.evadeCharges ?? 0;
  const runRelics = activeRun.runRelics ?? [];

  // Active Equipment Set Resonance & Relics for Build Drawer
  const activeSetCounts: Record<GearSetId, number> = useMemo(() => {
    if (activeRun.activeSetCounts) {
      return {
        frost_soul: activeRun.activeSetCounts.frost_soul ?? 0,
        inferno_core: activeRun.activeSetCounts.inferno_core ?? 0,
        arcane_storm: activeRun.activeSetCounts.arcane_storm ?? 0,
        shadow_stalker: activeRun.activeSetCounts.shadow_stalker ?? 0,
      };
    }
    return computeEquippedSetCounts(save.equipped);
  }, [activeRun.activeSetCounts, save.equipped]);

  const activeSetEntries = ALL_GEAR_SET_IDS.filter((id) => activeSetCounts[id] >= 2);
  const activeRelicGears = activeRun.activeRelicGearIds ?? [];
  const activeKeystones = activeRun.activeKeystoneIds ?? save.unlockedKeystones ?? [];

  const threat = computeIncomingThreat(activeRun);
  const hpMax = Math.max(1, activeRun.heroMaxHp);
  const currentHpPct = Math.max(0, Math.min(100, (activeRun.heroHp / hpMax) * 100));
  const predictedLoss = Math.min(activeRun.heroHp, threat.afterShieldHpLoss);
  const safeHpPct = Math.max(
    0,
    Math.min(100, ((activeRun.heroHp - predictedLoss) / hpMax) * 100),
  );
  const ghostThreatPct = Math.max(0, currentHpPct - safeHpPct);
  const shieldPct = Math.max(0, Math.min(100, (activeRun.heroShield / hpMax) * 100));

  const xpPct = Math.max(
    0,
    Math.min(100, (activeRun.xp / Math.max(1, activeRun.xpToNext)) * 100),
  );
  const wavePct = isEndlessMode
    ? ((((activeRun.wave - 1) % 5) + 1) / 5) * 100
    : Math.max(0, Math.min(100, (activeRun.wave / Math.max(1, activeRun.maxWaves)) * 100));

  const allSpecialBallIcons = activeRun.ballDeck
    .filter((k) => k !== 'normal')
    .map((k) => BALL_BADGE_ICONS[k] ?? '🔮');
  const maxVisibleSpecialIcons =
    effectiveChilledLoss > 0 ? 0 : effectiveBallCount >= 10 ? 1 : 2;
  const specialBallIcons = allSpecialBallIcons.slice(0, maxVisibleSpecialIcons);
  const extraSpecialBallCount = Math.max(
    0,
    allSpecialBallIcons.length - specialBallIcons.length,
  );
  const isUserFastSpeed = (activeRun.userSpeedScale ?? 1) >= 2;

  // Group ball deck counts for Live Ball Deck Drawer
  const deckCountMap = new Map<BallKind, number>();
  for (const b of activeRun.ballDeck) {
    deckCountMap.set(b, (deckCountMap.get(b) ?? 0) + 1);
  }

  const handleToggleSpeed = () => {
    const curUserSpeed = activeRun.userSpeedScale ?? 1;
    const nextSpeed: 1 | 2 = curUserSpeed >= 2 ? 1 : 2;
    activeRun.userSpeedScale = nextSpeed;
    activeRun.speedScale = nextSpeed;
    setHudTick((n) => n + 1);
  };

  const handleEarlyRecall = () => {
    recallVolleyEarly(activeRun);
    setHudTick((n) => n + 1);
  };

  const handleCastNova = () => {
    if (!manaReady) {
      if (manaCharge < 100) {
        showBattleToast(
          `${mageMeta.ultIcon} ${mageMeta.ultName} 充能 ${Math.floor(manaCharge)}/100%（蓄至200%可触发超载解放！）`,
        );
      } else {
        showBattleToast('请在瞄准或弹珠飞行阶段释放专属奥义！');
      }
      return;
    }

    const wasOvercharged = manaCharge >= 200;
    const casted = castActiveMageNova(activeRun);
    if (!casted) return;

    soundDirector.playFreeze();
    soundDirector.playExplosion();
    soundDirector.playStarStamp(wasOvercharged ? 3 : 2);
    setUltCutIn({
      id: Date.now(),
      mageId: activeMageId,
      mageName: mageMeta.name,
      schoolLabel: mageMeta.schoolLabel,
      schoolIcon: mageMeta.schoolBadgeIcon,
      ultName: mageMeta.ultName,
      ultIcon: mageMeta.ultIcon,
      spritePath: mageMeta.spritePath,
      themeColorHex: mageMeta.themeColorHex,
      isOvercharged: wasOvercharged,
    });
    if (ultCutInTimerRef.current !== null) {
      window.clearTimeout(ultCutInTimerRef.current);
    }
    ultCutInTimerRef.current = window.setTimeout(() => {
      setUltCutIn(null);
    }, 1250);

    saveMidRunCheckpoint(activeRun);
    setHudTick((n) => n + 1);
  };

  const handleResolveEventChoice = (choiceId: string, rewardText: string) => {
    const ok = resolveArcaneEventChoice(activeRun, choiceId);
    if (!ok) return;
    soundDirector.playStarStamp(2);
    showBattleToast(`⚒️ 奇遇生效：${rewardText}`);
    saveMidRunCheckpoint(activeRun);
    setHudTick((n) => n + 1);
  };

  const handlePickSkill = (skillId: string) => {
    if (!skillPickerReady) return;
    soundDirector.playButtonUp();
    soundDirector.playStarStamp(2);
    applySkillChoice(activeRun, skillId);
    if (save.tutorialStep === 'step4_skill_pick') {
      const hasGearAction =
        countMergeableTriplets(save) > 0 || countAffordableUpgrades(save) > 0;
      advanceTutorial(hasGearAction ? 'step5_gear_upgrade' : 'completed');
    }
    saveMidRunCheckpoint(activeRun);
    setHudTick((n) => n + 1);
  };

  const handleSkipVictoryCeremony = () => {
    if (victoryElapsedMs < 900 || !settlement) return;
    if (victoryElapsedMs >= 2350) return;

    for (let idx = 1 as 1 | 2 | 3; idx <= settlement.earnedStars; idx = (idx + 1) as 1 | 2 | 3) {
      if (!playedStarsRef.current.has(idx)) {
        playedStarsRef.current.add(idx);
        soundDirector.playStarStamp(idx);
      }
    }
    setVictoryElapsedMs(2350);
  };

  // Victory reward count-up calculation (1340ms -> 2040ms)
  const countUpProgress = easeOutExpo((victoryElapsedMs - 1340) / 700);
  const totalVictoryGold = settlement?.totalGoldGain ?? activeRun.goldCollected;
  const totalVictoryGems = settlement?.totalGemGain ?? activeRun.gemsCollected;
  const totalVictoryCrystals =
    settlement?.totalCrystalGain ?? (activeRun.crystalsCollected ?? 0);
  const bonusScrolls = settlement?.bonusScrolls ?? 0;
  const mageShardsGained = settlement?.mageShardsGained ?? 0;
  const displayedVictoryGold = Math.round(totalVictoryGold * countUpProgress);
  const displayedVictoryGems = Math.round(totalVictoryGems * countUpProgress);
  const displayedVictoryCrystals = Math.round(totalVictoryCrystals * countUpProgress);
  const earnedStars = settlement?.earnedStars ?? 3;
  const maxCampaignChapters = CHAPTER_CONFIGS.length || TOTAL_CAMPAIGN_CHAPTERS;
  const hasNextChapter = !isEndlessMode && activeRun.chapterId < maxCampaignChapters;

  const endlessClearedFloors = Math.max(0, activeRun.wave - 1);
  const endlessGoldReward =
    settlement?.totalGoldGain ?? activeRun.goldCollected + endlessClearedFloors * 35;
  const endlessGemReward =
    settlement?.totalGemGain ??
    (activeRun.gemsCollected ?? 0) + Math.floor(endlessClearedFloors / 3) * 10;
  const endlessCrystalReward =
    settlement?.totalCrystalGain ??
    (activeRun.crystalsCollected ?? 0) + Math.floor(endlessClearedFloors / 5) * 2;

  const defeatAdvice = getDefeatTacticalAdvice(
    activeRun.lastDamageCause,
    activeRun.monsters,
  );

  // Boss Break Gauge state for live Boss Break Feedback Banner
  const showBossBreakStrip =
    liveBoss !== null &&
    ((liveBoss.breakMax ?? 0) > 0 || (liveBoss.bossStunnedTurns ?? 0) > 0);
  const bossBreakPct =
    liveBoss && (liveBoss.breakMax ?? 0) > 0
      ? Math.max(
          0,
          Math.min(100, ((liveBoss.breakGauge ?? 0) / Math.max(1, liveBoss.breakMax!)) * 100),
        )
      : 0;

  return (
    <div
      data-testid="battle-screen"
      className="safe-shell relative flex h-full w-full flex-col justify-between gap-1.5 overflow-hidden bg-[#090c18]"
    >
      {/* Floating Tactical Toast (Positioned cleanly below 2-row Top HUD!) */}
      {battleToast && (
        <div className="pointer-events-none fixed inset-x-4 top-[calc(var(--safe-inset-top)+92px)] z-50 flex justify-center">
          <div className="animate-ribbon-slam rounded-2xl border-2 border-amber-300 bg-[#141c38]/95 px-3.5 py-1.5 text-center shadow-[0_8px_24px_rgba(0,0,0,0.85)]">
            <span className="sc-pill-stroke text-xs text-amber-200">
              {renderEmojiSafeText(battleToast)}
            </span>
          </div>
        </div>
      )}

      {/* ====================================================================
          TOP SAFE-AREA HUD (Wave + Gold + >=48px Controls | XP + Tactical Relics Bar)
         ==================================================================== */}
      <header className="z-20 flex flex-col gap-1">
        <div className="flex items-center justify-between gap-1.5">
          {/* Wave Bar: Endless Tower OR Campaign Mode */}
          <div className="flex min-w-0 flex-1 flex-col justify-center rounded-2xl border-2 border-[#100c20] bg-[#161d34]/95 px-2.5 py-1 shadow-[0_3px_0_#0a0d1a]">
            <div className="mb-0.5 flex items-center justify-between gap-1 text-[11px]">
              {isEndlessMode ? (
                <>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <span className="sc-emoji text-[11px]">🗼</span>
                    <span className="sc-pill-stroke text-fuchsia-200">
                      无尽第 {activeRun.wave} 层
                    </span>
                  </span>
                  <span className="sc-pill-stroke whitespace-nowrap text-[10px] text-amber-200">
                    纪录 {Math.max(save.endlessBestWave, Math.max(0, activeRun.wave - 1))} 层
                  </span>
                </>
              ) : (
                <>
                  <span className="sc-pill-stroke whitespace-nowrap text-amber-200">
                    波次 {activeRun.wave}/{activeRun.maxWaves}
                  </span>
                  <span className="sc-pill-stroke truncate whitespace-nowrap text-[10px] text-slate-300">
                    {activeRun.chapterName}
                  </span>
                </>
              )}
            </div>
            <div className="relative h-2.5 w-full rounded-full border border-[#0b0e1b] bg-[#0a0d1a]">
              <div
                style={{ width: `${wavePct}%` }}
                className={`h-full rounded-full transition-all duration-300 ${
                  isEndlessMode
                    ? 'bg-gradient-to-r from-[#a855f7] to-[#38bdf8]'
                    : 'bg-gradient-to-r from-[#f59e0b] to-[#fde047]'
                }`}
              />
              <span
                title="精英波次"
                className="sc-emoji pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-[10px] leading-none"
              >
                💀
              </span>
              <span
                title="首领波次"
                className="sc-emoji pointer-events-none absolute top-1/2 right-0 -translate-y-1/2 text-[11px] leading-none"
              >
                👑
              </span>
            </div>
          </div>

          {/* Gold Counter Pill */}
          <div
            ref={goldPillRef}
            data-testid="battle-gold-pill"
            style={{
              transform: goldPulse ? 'scale(1.16)' : 'scale(1)',
              transition: 'transform 190ms var(--spring-juicy)',
            }}
            className={`flex min-h-[44px] shrink-0 items-center gap-1 whitespace-nowrap rounded-2xl border-2 border-[#100c20] bg-gradient-to-b from-[#2b3556] to-[#171d33] px-2 py-1 shadow-[0_3px_0_#0a0d1a] ${
              goldPulse ? 'brightness-125 ring-2 ring-amber-300' : ''
            }`}
          >
            <CoinIcon size={17} />
            <span className="sc-text-stroke text-xs text-amber-300">
              {activeRun.goldCollected}
            </span>
            {(activeRun.crystalsCollected ?? 0) > 0 && (
              <>
                <CrystalIcon size={14} />
                <span className="sc-text-stroke text-xs text-fuchsia-300">
                  {activeRun.crystalsCollected}
                </span>
              </>
            )}
          </div>

          {/* 1x / 2x Speed Button (>= 48x48px) */}
          <JuicyButton
            data-testid="battle-speed-btn"
            variant={isUserFastSpeed ? 'gold' : 'slate'}
            size="icon"
            onClick={handleToggleSpeed}
            className="min-h-[48px] min-w-[48px] shrink-0"
            faceClassName="px-2"
            labelClassName="text-xs whitespace-nowrap"
          >
            {isUserFastSpeed ? (
              <>
                <span className="sc-emoji text-xs">⚡</span>
                <span>2×</span>
              </>
            ) : (
              <span>1×</span>
            )}
          </JuicyButton>

          {/* Early Recall Button (Visible during shooting, >= 48x48px) */}
          {activeRun.phase === 'shooting' && (
            <JuicyButton
              data-testid="battle-recall-btn"
              variant="crimson"
              size="icon"
              onClick={handleEarlyRecall}
              className="min-h-[48px] min-w-[52px] shrink-0"
              faceClassName="px-2"
              labelClassName="text-xs whitespace-nowrap"
            >
              收球
            </JuicyButton>
          )}

          {/* Pause Button (>= 48x48px) */}
          <JuicyButton
            data-testid="battle-pause-btn"
            variant="slate"
            size="icon"
            aria-label="暂停游戏"
            onClick={() => setIsPaused(true)}
            className="min-h-[48px] min-w-[48px] shrink-0"
          >
            <PauseIcon size={18} />
          </JuicyButton>
        </div>

        {/* Row 2: XP Level Bar + Top Tactical Strip & Run Relics Bar (hud-run-relics) */}
        <div className="flex items-center gap-1">
          <div
            data-testid="battle-xp-bar"
            style={{
              transform: xpPulse ? 'scale(1.12)' : 'scale(1)',
              transition: 'transform 190ms var(--spring-juicy)',
            }}
            className={`flex ${
              (activeRun.runRelics?.length ?? 0) > 0
                ? 'w-[88px] shrink-0'
                : 'min-w-[92px] flex-1'
            } items-center gap-1 rounded-full border-2 border-[#100c20] bg-[#131a30]/95 px-2 py-0.5 shadow-[0_2px_0_#090c18] ${
              xpPulse ? 'brightness-135 ring-2 ring-cyan-300' : ''
            }`}
          >
            <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap text-[10.5px]">
              <span className="sc-emoji text-[10.5px]">💠</span>
              <span className="sc-pill-stroke text-cyan-300">Lv.{activeRun.level}</span>
            </span>
            <div className="h-2 min-w-[16px] flex-1 overflow-hidden rounded-full bg-[#090d1b]">
              <div
                style={{ width: `${xpPct}%` }}
                className="h-full rounded-full bg-gradient-to-r from-[#06b6d4] via-[#38bdf8] to-[#a5f3fc] transition-all duration-200"
              />
            </div>
          </div>

          {/* Top Tactical Strip & Run Relics Bar */}
          <div
            data-testid="hud-run-relics"
            className="-my-2 flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-2"
          >
            {/* Collected In-Run Relics Clickable Icon Pills (>=44x44px hit target) */}
            {runRelics.map((relicId, idx) => {
              const rMeta = RUN_RELIC_META[relicId];
              if (!rMeta) return null;
              return (
                <button
                  key={`${relicId}_${idx}`}
                  type="button"
                  data-testid={`run-relic-pill-${relicId}`}
                  title={`${rMeta.name}：${rMeta.shortChip}`}
                  aria-label={`检视遗物${rMeta.name}`}
                  onClick={() => openQuickInspect(`run_relic:${relicId}`)}
                  className="relative inline-flex min-h-[30px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-full border-2 border-amber-300/80 bg-gradient-to-b from-[#3b215d] to-[#1d1135] px-1.5 py-0.5 text-[11px] shadow-[0_2px_0_#090c18] after:absolute after:-inset-x-0.5 after:-inset-y-2.5 after:content-[''] active:scale-95"
                >
                  <span className="sc-emoji text-xs leading-none">{rMeta.icon}</span>
                </button>
              );
            })}

            {/* Active Mage School Pill */}
            <button
              type="button"
              data-testid="battle-mage-school-pill"
              onClick={() => openQuickInspect(`mage:${activeMageId}`)}
              className="relative inline-flex min-h-[30px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-full border-2 border-[#100c20] bg-gradient-to-b from-[#232f58] to-[#141c38] px-1.5 py-0.5 text-[9.5px] shadow-[0_2px_0_#090c18] after:absolute after:-inset-x-0.5 after:-inset-y-2.5 after:content-[''] active:scale-95"
            >
              <span className="sc-emoji text-[10px]">{mageMeta.schoolBadgeIcon}</span>
              <span className="sc-pill-stroke text-cyan-200">{mageMeta.schoolLabel}</span>
              {isSchoolCountering && (
                <span className="sc-pill-stroke ml-0.5 text-[9px] text-amber-300">
                  1.25×
                </span>
              )}
            </button>

            {modifierId !== 'none' && (
              <button
                type="button"
                data-testid="battle-modifier-badge"
                onClick={() => openQuickInspect(`modifier:${modifierId}`)}
                title={modifierMeta.descChip}
                className={`relative inline-flex min-h-[30px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-full border-2 border-[#100c20] px-1.5 py-0.5 text-[9.5px] shadow-[0_2px_0_#090c18] after:absolute after:-inset-x-0.5 after:-inset-y-2.5 after:content-[''] active:scale-95 ${modifierMeta.colorClass}`}
              >
                <span className="sc-emoji text-[10px]">{modifierMeta.icon}</span>
                <span className="sc-pill-stroke">{modifierMeta.name}</span>
              </button>
            )}

            {/* Shadow Evade Charges Pill */}
            {evadeCharges > 0 && (
              <span
                data-testid="battle-evade-pill"
                className="inline-flex min-h-[30px] shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full border-2 border-purple-300/75 bg-purple-900/90 px-1.5 py-0.5 text-[9.5px] shadow-[0_2px_0_#090c18]"
              >
                <span className="sc-emoji text-[10px]">🌙</span>
                <span className="sc-pill-stroke text-purple-100">
                  闪避×{evadeCharges}
                </span>
              </span>
            )}
          </div>
        </div>
      </header>

      {/* ====================================================================
          CENTER PIXIJS STAGE HOST + BOSS BREAK BAR + MAGE ULTIMATE CUT-IN BANNER
         ==================================================================== */}
      <main className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-2xl border-2 border-[#1f2642] bg-[#141022] shadow-[inset_0_0_24px_rgba(0,0,0,0.85)]">
        <img
          src={activeRun.boardBgPath}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full scale-115 object-cover opacity-42 blur-md"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,transparent_45%,rgba(8,10,22,0.72)_100%)]"
        />

        <div
          ref={canvasHostRef}
          data-testid="battle-canvas-host"
          className="relative z-10 flex h-full w-full items-center justify-center overflow-hidden"
        />

        {/* Live Boss Star-Toughness Break Bar & Phase 2 Enrage Feedback Strip */}
        {showBossBreakStrip && liveBoss && (
          <div
            data-testid="hud-boss-break-bar"
            className="pointer-events-none absolute top-2 right-2 z-20 flex max-w-[230px] flex-col items-end gap-0.5"
          >
            {(liveBoss.bossStunnedTurns ?? 0) > 0 ? (
              <div className="animate-badge-pip inline-flex items-center gap-1 whitespace-nowrap rounded-full border-2 border-amber-300 bg-gradient-to-r from-rose-600 via-amber-500 to-rose-600 px-2.5 py-0.5 text-[10px] shadow-md">
                <span className="sc-emoji text-xs">💥</span>
                <span className="sc-pill-stroke text-white">
                  破防瘫痪 {liveBoss.bossStunnedTurns}回 · 承伤
                  {activeRun.runRelics?.includes('relic_breaker_hammer') ? '205%' : '175%'}!
                </span>
              </div>
            ) : (
              <div className="flex w-44 flex-col gap-0.5 rounded-xl border-2 border-[#120c22] bg-[#0e1428]/92 px-2 py-1 shadow-md">
                <div className="flex items-center justify-between gap-1 text-[9px] whitespace-nowrap">
                  <span className="inline-flex items-center gap-0.5">
                    <span className="sc-emoji text-[10px]">🔨</span>
                    <span className="sc-pill-stroke text-cyan-200">星辰韧性</span>
                  </span>
                  {liveBoss.phase2Triggered ? (
                    <span className="sc-pill-stroke inline-flex items-center gap-0.5 text-rose-300">
                      <span className="sc-emoji">🔥</span>
                      <span>二阶段狂怒</span>
                    </span>
                  ) : (
                    <span className="sc-pill-stroke text-amber-200">
                      {Math.ceil(liveBoss.breakGauge ?? 0)}/{liveBoss.breakMax}
                    </span>
                  )}
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#070a14]">
                  <div
                    style={{ width: `${bossBreakPct}%` }}
                    className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] via-[#fde047] to-[#f59e0b] transition-all duration-200"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Combo Counter Badge */}
        {activeRun.phase === 'shooting' && activeRun.combo >= 4 && (
          <div className="pointer-events-none absolute top-3 left-3 z-20 inline-flex items-center gap-1 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-gradient-to-r from-[#f97316] to-[#facc15] px-3 py-0.5 shadow-md">
            <span className="sc-emoji text-sm">🔥</span>
            <span className="sc-text-stroke text-sm text-white">
              {activeRun.combo} 连击!
            </span>
          </div>
        )}

        {/* 1,250ms Non-Blocking Playable Mage Ultimate Cut-In Banner! */}
        {ultCutIn && (
          <div
            key={ultCutIn.id}
            data-testid="ultimate-cutin-banner"
            className={`animate-wave-warning pointer-events-none absolute inset-x-2 bottom-[18%] z-35 overflow-hidden rounded-2xl border-[3px] p-2.5 shadow-[0_0_38px_rgba(56,189,248,0.75)] ${
              ultCutIn.isOvercharged
                ? 'border-amber-300 bg-gradient-to-r from-[#2e1065]/96 via-[#7c2d12]/96 to-[#4c1d95]/96 shadow-[0_0_42px_rgba(250,204,21,0.85)]'
                : 'border-cyan-300 bg-gradient-to-r from-[#0f172a]/96 via-[#1e2958]/96 to-[#2e1065]/96'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                style={{ borderColor: ultCutIn.themeColorHex }}
                className="relative flex h-18 w-18 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 bg-[#0b1022]/90 p-1 shadow-lg"
              >
                <img
                  src={ultCutIn.spritePath}
                  alt={ultCutIn.mageName}
                  className="h-full w-full object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.85)]"
                />
              </div>
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] ${
                      ultCutIn.isOvercharged
                        ? 'border-amber-200 bg-gradient-to-r from-amber-500 via-rose-500 to-purple-600'
                        : 'border-cyan-200/80 bg-sky-600/90'
                    }`}
                  >
                    <span className="sc-emoji text-[10px]">
                      {ultCutIn.isOvercharged ? '⚡' : ultCutIn.ultIcon}
                    </span>
                    <span className="sc-pill-stroke text-white">
                      {ultCutIn.isOvercharged ? '200% 超载咏唱' : '专属奥义解放'}
                    </span>
                  </span>
                </div>
                <span className="sc-title-stroke mt-1 inline-flex items-center gap-1 truncate text-xl text-amber-200">
                  <span className="sc-emoji">{ultCutIn.ultIcon}</span>
                  <span className="truncate">{ultCutIn.ultName}</span>
                </span>
                <span className="sc-pill-stroke mt-0.5 inline-flex items-center gap-1 text-[11px] text-cyan-100">
                  <span className="sc-emoji">{ultCutIn.schoolIcon}</span>
                  <span>{ultCutIn.mageName}</span>
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Sliding Huge Wave / Boss Phase 2 Warning Ribbon */}
        {waveBanner && !ultCutIn && (
          <div
            key={waveBanner.id}
            data-testid="huge-wave-banner"
            className={`animate-wave-warning pointer-events-none absolute inset-x-2 top-[34%] z-30 flex items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl border-[3px] px-3 py-2.5 shadow-[0_12px_30px_rgba(0,0,0,0.85)] ${
              waveBanner.isBoss
                ? 'border-amber-300 bg-gradient-to-r from-[#581c87]/95 via-[#9333ea]/95 to-[#581c87]/95'
                : 'border-amber-300 bg-gradient-to-r from-[#7f1d1d]/95 via-[#dc2626]/95 to-[#7f1d1d]/95'
            }`}
          >
            <span className="sc-emoji text-xl">{waveBanner.icon}</span>
            <span className="sc-title-stroke text-lg tracking-wide text-amber-200">
              {waveBanner.text}
            </span>
          </div>
        )}
      </main>

      {/* ====================================================================
          BOTTOM MAGE VITALITY + CLEAN 2-SLOT TACTICAL FOOTER (BALL DECK | UNIFIED MAGE ULTIMATE)
         ==================================================================== */}
      <footer className="z-20 flex flex-col gap-1.5 pt-0.5">
        {/* Player HP Bar + Striped Yellow/Red Incoming Threat Ghost Segment */}
        <div
          data-testid="battle-hp-bar"
          className={`relative h-8 w-full overflow-hidden rounded-2xl border-[2.5px] border-[#100c20] bg-[#121629] shadow-[0_3px_0_#090b16] ${
            threat.isLethal ? 'animate-lethal-bar' : ''
          }`}
        >
          <div
            style={{ width: `${safeHpPct}%` }}
            className="absolute inset-y-0 left-0 bg-gradient-to-b from-[#4ade80] via-[#22c55e] to-[#15803d] transition-all duration-200"
          />

          {ghostThreatPct > 0 && (
            <div
              data-testid="hp-incoming-ghost-segment"
              style={{ left: `${safeHpPct}%`, width: `${ghostThreatPct}%` }}
              className="hp-threat-ghost absolute inset-y-0 border-l border-amber-200/80 transition-all duration-200"
            />
          )}

          {activeRun.heroShield > 0 && (
            <div
              style={{ width: `${shieldPct}%` }}
              className="pointer-events-none absolute inset-y-0 left-0 border-r-2 border-cyan-200 bg-gradient-to-r from-sky-400/55 to-cyan-300/65 transition-all duration-200"
            />
          )}

          <div className="relative z-10 flex h-full items-center justify-between px-3">
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="inline-flex items-center gap-1 text-xs">
                <span className="sc-emoji text-xs">❤️</span>
                <span className="sc-pill-stroke text-white">
                  {activeRun.heroHp}/{activeRun.heroMaxHp}
                </span>
              </span>
              {activeRun.heroShield > 0 && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-600/90 px-2 py-0.5 text-[10px]">
                  <span className="sc-emoji text-[10px]">🛡️</span>
                  <span className="sc-pill-stroke text-cyan-100">
                    +{activeRun.heroShield}
                  </span>
                </span>
              )}
            </div>

            {threat.afterShieldHpLoss > 0 && (
              <span
                data-testid={
                  threat.isLethal ? 'lethal-threat-pill' : 'incoming-threat-pill'
                }
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] ${
                  threat.isLethal
                    ? 'animate-badge-pip border border-amber-200 bg-rose-600'
                    : 'border border-amber-200/80 bg-[#92400e]/95'
                }`}
              >
                <span className="sc-emoji flex h-4 w-4 items-center justify-center rounded-full bg-black/55 text-[10px] leading-none">
                  ⚠️
                </span>
                <span
                  className={`sc-pill-stroke ${
                    threat.isLethal ? 'text-amber-200' : 'text-amber-100'
                  }`}
                >
                  {threat.isLethal
                    ? `致死危机! -${threat.afterShieldHpLoss}`
                    : `预警 -${threat.afterShieldHpLoss}`}
                </span>
              </span>
            )}
          </div>
        </div>

        {/* Clean 2-Slot Tactical Action Row: [🔮弹仓与构筑] + [🌟专属法师奥义 0..200%] */}
        <div className="grid grid-cols-12 items-center gap-1.5">
          {/* Slot 1 (5 cols): Clickable Live Ball Deck & Build Drawer Trigger */}
          <button
            type="button"
            data-testid="ball-deck-badge"
            onClick={() => setIsDeckDrawerOpen(true)}
            className="col-span-5 flex min-h-[54px] min-w-0 cursor-pointer items-center justify-between gap-1 overflow-hidden rounded-2xl border-2 border-[#100c20] bg-[#161e35] px-2 py-1 shadow-[0_4px_0_#0a0d1a] active:translate-y-0.5"
          >
            <div className="flex items-center gap-1 whitespace-nowrap">
              <span className="sc-emoji text-base leading-none">🔮</span>
              <span className="sc-text-stroke text-sm text-sky-200">
                ×{effectiveBallCount}
              </span>
              {effectiveChilledLoss > 0 && (
                <span
                  data-testid="chilled-ball-tag"
                  className="inline-flex items-center whitespace-nowrap rounded-full border border-cyan-300/80 bg-sky-800/95 px-1 py-0.5 text-[9px]"
                >
                  <span className="sc-pill-stroke text-cyan-100">
                    -{effectiveChilledLoss}球
                  </span>
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-0.5 whitespace-nowrap text-xs">
              {specialBallIcons.map((ic, idx) => (
                <span key={idx} className="sc-emoji">
                  {ic}
                </span>
              ))}
              {extraSpecialBallCount > 0 ? (
                <span className="sc-pill-stroke rounded bg-black/55 px-1 py-0.5 text-[9.5px] leading-none text-amber-200">
                  +{extraSpecialBallCount} 构筑▾
                </span>
              ) : (
                <span className="sc-pill-stroke text-[10px] text-amber-200">构筑▾</span>
              )}
            </div>
          </button>

          {/* Slot 2 (7 cols): Unified Playable Mage Ultimate Button (0%..100%..200%) */}
          <JuicyButton
            data-testid="btn-cast-nova"
            variant={isOvercharged ? 'gold' : manaReady ? 'blue' : 'slate'}
            size="md"
            onClick={handleCastNova}
            className={`col-span-7 min-h-[54px] w-full ${
              isOvercharged && manaReady
                ? 'rounded-2xl ring-2 ring-amber-300 shadow-[0_0_20px_rgba(250,204,21,0.72)]'
                : manaReady
                  ? 'rounded-2xl ring-2 ring-cyan-300 shadow-[0_0_16px_rgba(56,189,248,0.55)]'
                  : ''
            }`}
            faceClassName="skill-card-sheen relative justify-between overflow-hidden px-2.5 py-1 whitespace-nowrap"
            labelClassName="w-full justify-between gap-1 text-xs whitespace-nowrap"
          >
            <div className="flex min-w-0 flex-col items-start leading-tight">
              <span className="inline-flex items-center gap-1">
                <span className="sc-emoji text-sm">{mageMeta.ultIcon}</span>
                <span className="truncate text-xs">{mageMeta.ultName}</span>
              </span>
              <span
                className={`text-[9px] font-black ${
                  isOvercharged
                    ? 'text-rose-100'
                    : manaReady
                      ? 'text-amber-200'
                      : 'text-slate-300'
                }`}
              >
                {isOvercharged ? (
                  <span className="inline-flex items-center gap-0.5">
                    <span className="sc-emoji">⚡</span>
                    <span>200%超载解放!</span>
                  </span>
                ) : manaReady ? (
                  '奥义就绪 · 点击释放'
                ) : (
                  '满100%释放 · 200%超载'
                )}
              </span>
            </div>

            <span
              className={`shrink-0 rounded-full border border-[#120c22] px-2 py-0.5 text-[11px] ${
                isOvercharged
                  ? 'bg-gradient-to-r from-rose-600 via-amber-500 to-purple-600 text-white'
                  : manaReady
                    ? 'bg-black/55 text-amber-200'
                    : 'bg-black/45 text-cyan-200'
              }`}
            >
              {Math.floor(manaCharge)}%
            </span>
          </JuicyButton>
        </div>
      </footer>

      {/* ====================================================================
          LIVE BALL DECK, SET RESONANCE, RUN RELICS & AWAKENING COMBO DRAWER
         ==================================================================== */}
      {isDeckDrawerOpen && (
        <div
          data-testid="modal-ball-deck-drawer"
          onClick={() => setIsDeckDrawerOpen(false)}
          className="safe-shell fixed inset-0 z-55 flex flex-col items-center justify-end bg-black/78 px-3 pb-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sc-card flex max-h-[82dvh] w-full max-w-[404px] flex-col gap-3 overflow-y-auto p-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="sc-emoji text-lg">🔮</span>
                <h3 className="sc-title-stroke text-lg text-amber-200">
                  实时弹仓与流派构筑总览
                </h3>
              </div>
              <JuicyButton
                data-testid="btn-close-deck-drawer"
                variant="crimson"
                size="icon"
                aria-label="关闭弹仓与构筑总览"
                onClick={() => setIsDeckDrawerOpen(false)}
                className="min-h-[46px] min-w-[46px] shrink-0"
              >
                ✕
              </JuicyButton>
            </div>

            {/* Current Owned Ball Deck Breakdown */}
            <div className="rounded-2xl border-2 border-[#0f1428] bg-[#111830] p-2.5">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="sc-pill-stroke text-sky-200">
                  当前连发弹仓（共 {activeRun.ballDeck.length} 颗 · 点击图标查详情）
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ALL_BALL_KINDS.map((kind) => {
                  const cnt = deckCountMap.get(kind) ?? 0;
                  if (cnt <= 0) return null;
                  const meta = BALL_VISUAL_META[kind];
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => openQuickInspect(`ball:${kind}`)}
                      className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 rounded-xl border border-sky-400/50 bg-[#1c2748] px-2.5 py-1 text-xs active:scale-95"
                    >
                      <span className="sc-emoji text-sm">{meta.icon}</span>
                      <span className="sc-pill-stroke text-white">{meta.name}</span>
                      <span className="sc-pill-stroke text-amber-300">×{cnt}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Equipment Set Resonance, S-Grade Relics & Collected Run Relics */}
            <div className="rounded-2xl border-2 border-[#0f1428] bg-[#111830] p-2.5">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="sc-pill-stroke text-purple-200">
                  激活套装共鸣与局内秘术遗物（点击检视）
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {/* Active Mage Pill */}
                <button
                  type="button"
                  onClick={() => openQuickInspect(`mage:${activeMageId}`)}
                  className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 rounded-xl border border-amber-300/60 bg-[#231d42] px-2.5 py-1 text-xs active:scale-95"
                >
                  <span className="sc-emoji text-sm">{mageMeta.schoolBadgeIcon}</span>
                  <span className="sc-pill-stroke text-amber-200">
                    {mageMeta.shortName} ★{activeRun.mageStars ?? 1}
                  </span>
                </button>

                {/* Active Equipment Sets (2pc / 4pc) */}
                {activeSetEntries.map((setId) => {
                  const gs = GEAR_SET_META[setId];
                  const cnt = activeSetCounts[setId];
                  return (
                    <button
                      key={setId}
                      type="button"
                      onClick={() => openQuickInspect(`gear_set:${setId}`)}
                      className={`inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1 text-xs active:scale-95 ${gs.badgeClass}`}
                    >
                      <span className="sc-emoji text-sm">{gs.icon}</span>
                      <span className="sc-pill-stroke">
                        {gs.shortName} {cnt >= 4 ? '4件' : '2件'}
                      </span>
                    </button>
                  );
                })}

                {/* Equipped S-Grade Signature Relics */}
                {activeRelicGears.map((rgId) => {
                  const rg = RELIC_GEAR_META[rgId];
                  if (!rg) return null;
                  return (
                    <button
                      key={rgId}
                      type="button"
                      onClick={() => openQuickInspect(`relic_gear:${rgId}`)}
                      className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 rounded-xl border border-rose-400/75 bg-rose-950/70 px-2.5 py-1 text-xs active:scale-95"
                    >
                      <span className="sc-emoji text-sm">👑</span>
                      <span className="sc-pill-stroke text-amber-200">{rg.name}</span>
                    </button>
                  );
                })}

                {/* Active Talent Keystones */}
                {activeKeystones.map((ksId) => {
                  const br = TALENT_BRANCH_META.find((b) => b.keystoneId === ksId);
                  if (!br) return null;
                  return (
                    <button
                      key={ksId}
                      type="button"
                      onClick={() => openQuickInspect(`keystone:${ksId}`)}
                      className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 rounded-xl border border-emerald-400/65 bg-emerald-950/65 px-2.5 py-1 text-xs active:scale-95"
                    >
                      <span className="sc-emoji text-sm">{br.keystoneIcon}</span>
                      <span className="sc-pill-stroke text-emerald-200">
                        {br.keystoneName}
                      </span>
                    </button>
                  );
                })}

                {/* Collected In-Run Relics */}
                {runRelics.map((rId, idx) => {
                  const rl = RUN_RELIC_META[rId];
                  if (!rl) return null;
                  return (
                    <button
                      key={`${rId}_${idx}`}
                      type="button"
                      onClick={() => openQuickInspect(`run_relic:${rId}`)}
                      className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 rounded-xl border border-amber-300/75 bg-purple-950/80 px-2.5 py-1 text-xs active:scale-95"
                    >
                      <span className="sc-emoji text-sm">{rl.icon}</span>
                      <span className="sc-pill-stroke text-amber-200">{rl.name}</span>
                    </button>
                  );
                })}
              </div>

              {activeSetEntries.length === 0 &&
                activeRelicGears.length === 0 &&
                runRelics.length === 0 && (
                  <p className="mt-1.5 text-[11px] font-bold text-slate-400">
                    击败精英/首领或造访第6/13波工坊可获取局内秘术遗物！
                  </p>
                )}
            </div>

            {/* 5 Mythic Dual-Ball Awakening Combo Recipes */}
            <div className="flex flex-col gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs">
                <span className="sc-emoji text-xs">🌟</span>
                <span className="sc-pill-stroke text-amber-300">
                  双球觉醒合体配方（集齐两种前置球后升级高概率刷出！）
                </span>
              </span>
              {COMBO_RECIPES.map((rc) => {
                const hasA = (deckCountMap.get(rc.reqA) ?? 0) > 0;
                const hasB = (deckCountMap.get(rc.reqB) ?? 0) > 0;
                const hasResult = (deckCountMap.get(rc.result) ?? 0) > 0;
                const metaA = BALL_VISUAL_META[rc.reqA];
                const metaB = BALL_VISUAL_META[rc.reqB];
                const metaRes = BALL_VISUAL_META[rc.result];

                return (
                  <button
                    key={rc.result}
                    type="button"
                    onClick={() => openQuickInspect(`ball:${rc.result}`)}
                    className={`flex min-h-[44px] cursor-pointer items-center justify-between rounded-xl border-2 px-2.5 py-1.5 text-left active:scale-98 ${
                      hasResult
                        ? 'border-amber-300 bg-amber-950/55'
                        : hasA && hasB
                          ? 'border-emerald-400 bg-emerald-950/45'
                          : 'border-[#18213e] bg-[#10162b]'
                    }`}
                  >
                    <div className="flex items-center gap-1 text-xs whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-0.5 rounded-lg px-1.5 py-0.5 ${
                          hasA ? 'bg-emerald-700/80 text-white' : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        <span className="sc-emoji">{metaA.icon}</span>
                        <span className="sc-pill-stroke text-[10px]">{metaA.name}</span>
                      </span>
                      <span className="sc-pill-stroke text-slate-400">+</span>
                      <span
                        className={`inline-flex items-center gap-0.5 rounded-lg px-1.5 py-0.5 ${
                          hasB ? 'bg-emerald-700/80 text-white' : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        <span className="sc-emoji">{metaB.icon}</span>
                        <span className="sc-pill-stroke text-[10px]">{metaB.name}</span>
                      </span>
                      <span className="sc-pill-stroke text-amber-300">➔</span>
                      <span className="inline-flex items-center gap-0.5">
                        <span className="sc-emoji">{metaRes.icon}</span>
                        <span className="sc-pill-stroke text-amber-200">{rc.skillTitle}</span>
                      </span>
                    </div>
                    <span className="sc-pill-stroke text-[10px] whitespace-nowrap text-emerald-300">
                      {hasResult ? '已觉醒✓' : hasA && hasB ? '可刷出!' : '待收集'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          WAVE 6 / 13 ARCANE WORKSHOP & SANCTUARY MODAL (modal-arcane-event)
         ==================================================================== */}
      {phase === 'aiming' && activeRun.pendingArcaneEvent && (
        <div
          data-testid="modal-arcane-event"
          className="safe-shell fixed inset-0 z-45 flex flex-col items-center justify-center bg-[#060814]/88 px-4 backdrop-blur-xs"
        >
          <div className="sc-card flex w-full max-w-[384px] flex-col overflow-hidden">
            {/* Atmospheric Painted Workshop / Altar Diorama Header */}
            <div className="relative h-34 w-full overflow-hidden border-b-2 border-[#120c22]">
              <img
                src="/assets/diorama_event_altar.jpg"
                alt={activeRun.pendingArcaneEvent.title}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0d1328] via-[#0d1328]/45 to-transparent" />
              <div className="absolute inset-x-3 bottom-2 flex items-end justify-between">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/80 bg-purple-700/90 px-2 py-0.5 text-[10px]">
                    <span className="sc-emoji text-[10px]">⚒️</span>
                    <span className="sc-pill-stroke text-amber-200">
                      秘术工坊与圣坛 · 第 {activeRun.pendingArcaneEvent.wave} 波
                    </span>
                  </span>
                  <h3 className="sc-title-stroke mt-0.5 text-xl text-amber-200">
                    {activeRun.pendingArcaneEvent.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    openQuickInspect(`event:${activeRun.pendingArcaneEvent!.eventId}`)
                  }
                  className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-full border-2 border-black bg-slate-800/90 text-sm font-black text-sky-200 active:scale-95"
                >
                  ?
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 p-3.5">
              <p className="sc-pill-stroke text-center text-xs text-slate-200">
                {activeRun.pendingArcaneEvent.subtitle}
              </p>

              {activeRun.pendingArcaneEvent.choices.map((ch, idx) => (
                <JuicyButton
                  key={ch.id}
                  data-testid={`event-choice-${idx}`}
                  variant={
                    ch.variant === 'gold'
                      ? 'gold'
                      : ch.variant === 'crimson'
                        ? 'crimson'
                        : ch.variant === 'purple'
                          ? 'purple'
                          : 'green'
                  }
                  size="md"
                  onClick={() => handleResolveEventChoice(ch.id, ch.rewardChip)}
                  className="w-full"
                  faceClassName="px-3 py-2"
                  labelClassName="w-full flex-col items-stretch gap-1"
                >
                  <span className="flex w-full items-center justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-1.5 text-left text-xs">
                      <span className="sc-emoji shrink-0 text-base">{ch.icon}</span>
                      <span className="leading-snug">{ch.title}</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-black/45 px-2 py-0.5 text-[10px] leading-snug text-rose-200">
                      {renderEmojiSafeText(ch.costChip)}
                    </span>
                  </span>
                  <span className="flex w-full items-center justify-start">
                    <span className="rounded-full bg-black/55 px-2.5 py-0.5 text-left text-[10.5px] leading-snug text-amber-200">
                      {renderEmojiSafeText(ch.rewardChip)}
                    </span>
                  </span>
                </JuicyButton>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          < 2s PRE-ATTENTIVE SKILL PICKER (With Non-Misfiring [?] Quick-Inspect!)
         ==================================================================== */}
      {phase === 'skill_picker' && (
        <div
          data-testid="skill-picker-modal"
          className="safe-shell fixed inset-0 z-30 flex flex-col items-center justify-center bg-[#060914]/86 px-4 backdrop-blur-xs"
        >
          {/* Owned Skills Mini Icon Strip at Top */}
          {Object.keys(activeRun.ownedSkills).length > 0 && (
            <div className="mb-3 flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl border-2 border-[#110d22] bg-[#151d36]/95 px-3 py-1.5">
              {Object.entries(activeRun.ownedSkills).map(([id, stacks]) => {
                const def = skillLookup.get(id);
                if (!def || stacks <= 0) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => openQuickInspect(`skill:${id}`)}
                    className="relative inline-flex min-h-[40px] min-w-[44px] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-black/70 bg-[#232f52] px-2 py-0.5 text-xs after:absolute after:-inset-1 after:content-[''] active:scale-95"
                  >
                    <span className="sc-emoji text-xs">{def.icon}</span>
                    <span className="sc-pill-stroke text-[11px] text-amber-200">
                      ×{stacks}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Crisp Ribbon Header */}
          <div className="mb-4 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border-[3px] border-[#120c22] bg-gradient-to-b from-[#ffe45e] to-[#f59e0b] px-6 py-1.5 shadow-[0_5px_0_#92400e]">
            <span className="sc-emoji text-lg">✨</span>
            <h2 className="sc-title-stroke text-xl">魔力晋升 · 三选一</h2>
          </div>

          {/* 3 Staggered Foil Cards (div role=button avoids nested button HTML warnings!) */}
          <div
            key={skillDealKey}
            className="grid w-full max-w-[420px] grid-cols-3 gap-2.5"
          >
            {activeRun.skillChoices.slice(0, 3).map((skill, idx) => {
              const theme = ARCHETYPE_THEME[skill.archetype];
              const curLv = activeRun.ownedSkills[skill.id] ?? 0;
              const delayMs = 120 + idx * 70;
              const isAwakening = Boolean(skill.isAwakeningCombo);

              return (
                <div
                  key={skill.id}
                  role="button"
                  tabIndex={0}
                  data-testid={`skill-card-${idx}`}
                  style={{ animationDelay: `${delayMs}ms` }}
                  onPointerDown={() => {
                    if (skillPickerReady) {
                      soundDirector.playButtonDown();
                    }
                  }}
                  onClick={() => handlePickSkill(skill.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handlePickSkill(skill.id);
                    }
                  }}
                  className={`animate-skill-card skill-card-sheen relative flex cursor-pointer flex-col items-center justify-between overflow-hidden rounded-2xl border-[3px] bg-gradient-to-b from-[#253052] to-[#141b30] pb-3 transition-transform active:scale-95 ${
                    isAwakening
                      ? 'border-[#ffe066] ring-2 ring-amber-300/80 shadow-[0_6px_0_#78350f,0_12px_28px_rgba(250,204,21,0.5)]'
                      : `${theme.border} ${theme.glow}`
                  }`}
                >
                  {/* Archetype Color Header */}
                  <div
                    className={`flex w-full items-center justify-center gap-1 whitespace-nowrap bg-gradient-to-r py-1 ${
                      isAwakening
                        ? 'from-[#b45309] via-[#d97706] to-[#78350f]'
                        : theme.headerBg
                    }`}
                  >
                    <span
                      className={`sc-emoji text-[11px] ${
                        isAwakening
                          ? 'flex h-4 w-4 items-center justify-center rounded-full bg-black/55 text-[10px]'
                          : ''
                      }`}
                    >
                      {isAwakening ? '🌟' : theme.icon}
                    </span>
                    <span className="sc-pill-stroke text-[10px] text-white">
                      {isAwakening ? '神话双球' : theme.label}
                    </span>
                  </div>

                  {isAwakening ? (
                    <span
                      data-testid="skill-awakening-pill"
                      className="mt-1.5 inline-flex items-center gap-1 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-gradient-to-r from-[#b45309] via-[#d97706] to-[#92400e] px-2 py-0.5 text-[10px] shadow-[0_0_12px_rgba(250,204,21,0.8)]"
                    >
                      <span className="sc-emoji flex h-3.5 w-3.5 items-center justify-center rounded-full bg-black/55 text-[9.5px] leading-none">
                        🌟
                      </span>
                      <span className="sc-pill-stroke text-amber-100">觉醒合体!</span>
                    </span>
                  ) : (
                    <span
                      className={`sc-pill-stroke mt-1.5 whitespace-nowrap rounded-full border border-[#120c22] px-2 py-0.5 text-[10px] ${
                        curLv === 0
                          ? 'bg-gradient-to-b from-[#f59e0b] to-[#d97706] text-white'
                          : 'bg-gradient-to-b from-[#38bdf8] to-[#0284c7] text-white'
                      }`}
                    >
                      {curLv === 0
                        ? skill.ballGrant
                          ? '新魔球!'
                          : '新技能!'
                        : `Lv.${curLv}➔Lv.${curLv + 1}`}
                    </span>
                  )}

                  <div
                    className={`relative my-2 flex h-15 w-15 items-center justify-center rounded-2xl border-2 shadow-[inset_0_2px_0_rgba(255,255,255,0.22),0_4px_10px_rgba(0,0,0,0.5)] ${
                      isAwakening
                        ? 'border-amber-300 bg-[radial-gradient(circle_at_50%_38%,rgba(250,204,21,0.44)_0%,#1e1b38_78%)]'
                        : theme.socketBg
                    }`}
                  >
                    <span className="sc-emoji text-4xl">{skill.icon}</span>
                    {/* Non-Misfiring [?] Quick-Inspect Badge on Icon Socket */}
                    <button
                      type="button"
                      data-testid={`skill-inspect-${idx}`}
                      aria-label={`查看${skill.title}详情`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        soundDirector.playButtonUp();
                        openQuickInspect(`skill:${skill.id}`);
                      }}
                      className="absolute -top-1.5 -right-2.5 z-20 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-black bg-[#0d1326] text-[11px] font-black text-sky-200 shadow-md after:absolute after:-inset-2.5 after:content-[''] active:scale-90"
                    >
                      ?
                    </button>
                  </div>

                  <span className="sc-text-stroke whitespace-nowrap px-1 text-center text-base">
                    {skill.title}
                  </span>

                  <span className="sc-pill-stroke mt-1.5 whitespace-nowrap rounded-full border border-emerald-950 bg-gradient-to-b from-[#34d399] to-[#059669] px-2 py-0.5 text-[11px] text-white shadow">
                    {renderEmojiSafeText(skill.deltaChip)}
                  </span>

                  {skill.subChip && (
                    <span
                      className={`mt-1 inline-flex items-center gap-0.5 whitespace-nowrap text-[10px] font-bold ${
                        isAwakening ? 'text-amber-200' : 'text-slate-300'
                      }`}
                    >
                      {renderEmojiSafeText(skill.subChip)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ====================================================================
          2,350ms STAGED VICTORY CEREMONY (Native Mage Shards & Wish Scrolls!)
         ==================================================================== */}
      {phase === 'victory_ceremony' && (
        <div
          data-testid="victory-ceremony-modal"
          onClick={handleSkipVictoryCeremony}
          className="safe-shell fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#060916]/86 px-5 backdrop-blur-xs"
        >
          <div
            aria-hidden="true"
            className="animate-rays-spin feathered-sunburst pointer-events-none absolute h-[540px] w-[540px] bg-[conic-gradient(from_0deg,transparent_0deg,rgba(250,204,21,0.34)_24deg,transparent_48deg,rgba(250,204,21,0.34)_120deg,transparent_144deg,rgba(250,204,21,0.34)_216deg,transparent_240deg,rgba(250,204,21,0.34)_312deg,transparent_336deg)]"
          />

          <div
            onClick={(e) => {
              if (victoryElapsedMs >= 2050) {
                e.stopPropagation();
              }
            }}
            className="sc-card relative z-10 flex w-full max-w-[358px] flex-col items-center px-5 pt-7 pb-6"
          >
            <div className="animate-ribbon-slam -mt-12 mb-3 whitespace-nowrap rounded-2xl border-[3px] border-[#120c22] bg-gradient-to-b from-[#fff078] via-[#fbbf24] to-[#d97706] px-8 py-2 shadow-[0_6px_0_#78350f]">
              <h2 className="sc-title-stroke text-3xl tracking-wider text-white">
                通关胜利!
              </h2>
            </div>

            <span className="sc-pill-stroke whitespace-nowrap text-xs text-amber-200">
              第 {activeRun.chapterId} 章 · {activeRun.chapterName} 完美镇压
            </span>

            <div className="my-4 flex items-end justify-center gap-4">
              {[
                { idx: 1, at: 800, tag: '成功通关' },
                { idx: 2, at: 1050, tag: '血量≥35%' },
                { idx: 3, at: 1340, tag: '血量≥65%' },
              ].map(({ idx, at, tag }) => {
                const lit = idx <= earnedStars && victoryElapsedMs >= at;
                return (
                  <div
                    key={idx}
                    className={`flex flex-col items-center gap-1.5 ${
                      idx === 2 ? '-translate-y-2' : ''
                    }`}
                  >
                    <div
                      data-testid={`victory-star-${idx}`}
                      className={`relative flex items-center justify-center rounded-2xl border-[2.5px] border-[#0d1020] bg-[#10162b] shadow-inner ${
                        idx === 2 ? 'h-18 w-18' : 'h-16 w-16'
                      }`}
                    >
                      <Star3DIcon
                        size={idx === 2 ? 48 : 42}
                        lit={false}
                        uid={`vic_slot_${idx}`}
                      />
                      {lit && (
                        <div className="animate-star-stamp absolute inset-0 flex items-center justify-center">
                          <Star3DIcon
                            size={idx === 2 ? 52 : 44}
                            lit={true}
                            uid={`vic_lit_${idx}`}
                          />
                        </div>
                      )}
                    </div>
                    <span
                      className={`sc-pill-stroke whitespace-nowrap text-[10px] ${
                        lit ? 'text-amber-200' : 'text-slate-500'
                      }`}
                    >
                      {tag}
                    </span>
                  </div>
                );
              })}
            </div>

            {victoryElapsedMs >= 1340 && (
              <div className="relative mb-3 flex w-full flex-wrap items-center justify-around gap-2 rounded-2xl border-2 border-[#0e1326] bg-[#101629] px-3 py-2.5">
                <div className="flex items-center gap-1 whitespace-nowrap">
                  <CoinIcon size={21} />
                  <span className="sc-title-stroke text-base text-amber-300">
                    +{displayedVictoryGold}
                  </span>
                </div>
                <div className="flex items-center gap-1 whitespace-nowrap">
                  <GemIcon size={20} />
                  <span className="sc-title-stroke text-base text-sky-300">
                    +{displayedVictoryGems}
                  </span>
                </div>
                {totalVictoryCrystals > 0 && (
                  <div className="flex items-center gap-1 whitespace-nowrap">
                    <CrystalIcon size={20} />
                    <span className="sc-title-stroke text-base text-fuchsia-300">
                      +{displayedVictoryCrystals}
                    </span>
                  </div>
                )}

                {victoryElapsedMs < 2200 &&
                  [-48, -22, 0, 24, 52].map((offsetX, i) => (
                    <span
                      key={i}
                      style={
                        {
                          animationDelay: `${i * 75}ms`,
                          '--arc-mid-x': `${offsetX}px`,
                          '--arc-end-x': `${offsetX * 0.4}px`,
                        } as React.CSSProperties
                      }
                      className="animate-coin-arc pointer-events-none absolute bottom-2 left-1/3"
                    >
                      <CoinIcon size={20} />
                    </span>
                  ))}
              </div>
            )}

            {/* Native Mage Shards & Wish Scrolls Bonus Strip */}
            {victoryElapsedMs >= 1340 && (mageShardsGained > 0 || bonusScrolls > 0) && (
              <div className="mb-3 flex w-full flex-col items-center gap-1.5">
                {mageShardsGained > 0 && (
                  <div className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-cyan-300/55 bg-[#15223d] px-3 py-0.5 text-[11px]">
                    <span className="sc-emoji">{settledMageMeta.schoolBadgeIcon}</span>
                    <span className="sc-pill-stroke text-cyan-200">
                      +{mageShardsGained} 枚【{settledMageMeta.shortName}魂晶】
                    </span>
                  </div>
                )}
                {bonusScrolls > 0 && (
                  <div className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-300/65 bg-[#261a38] px-3 py-0.5 text-[11px]">
                    <TicketIcon size={15} />
                    <span className="sc-pill-stroke text-amber-200">
                      +{bonusScrolls} 张秘术祈愿券
                    </span>
                  </div>
                )}
              </div>
            )}

            {victoryElapsedMs >= 2050 ? (
              <div className="flex w-full flex-col gap-2.5">
                {hasNextChapter && (
                  <JuicyButton
                    data-testid="victory-next-btn"
                    variant="green"
                    size="lg"
                    onClick={() => startBattle(activeRun.chapterId + 1)}
                    className="w-full"
                  >
                    <NextIcon size={22} />
                    <span>下一章</span>
                  </JuicyButton>
                )}
                <JuicyButton
                  data-testid="victory-home-btn"
                  variant={hasNextChapter ? 'blue' : 'gold'}
                  size="lg"
                  onClick={() => returnToHome('adventure')}
                  className="w-full"
                >
                  <span className="sc-emoji">🏰</span>
                  <span>返回主页</span>
                </JuicyButton>
              </div>
            ) : (
              <span className="sc-pill-stroke whitespace-nowrap text-xs text-slate-400">
                {victoryElapsedMs >= 900 ? '轻点屏幕跳过动画' : '庆典结算中...'}
              </span>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          850ms DIGNIFIED DEFEAT / ENDLESS TOWER SETTLEMENT SCREEN + CAUSE-OF-DEATH TIP
         ==================================================================== */}
      {phase === 'defeat_screen' && (
        <div
          data-testid="defeat-screen-modal"
          className="safe-shell fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#080710]/88 px-5 backdrop-blur-xs"
        >
          <div className="animate-defeat-settle sc-card flex w-full max-w-[358px] flex-col items-center px-5 py-5">
            {isEndlessMode ? (
              <div className="mb-3 w-full whitespace-nowrap rounded-2xl border-[2.5px] border-[#1a0d2e] bg-gradient-to-b from-[#7e22ce] to-[#4c1d95] py-2 text-center shadow-[0_4px_0_#2e1065]">
                <h2 className="sc-title-stroke text-2xl text-amber-200">
                  无尽试炼结算
                </h2>
              </div>
            ) : (
              <div className="mb-3 w-full whitespace-nowrap rounded-2xl border-[2.5px] border-[#140810] bg-gradient-to-b from-[#9f1239] to-[#650921] py-2 text-center shadow-[0_4px_0_#380411]">
                <h2 className="sc-title-stroke text-2xl text-rose-100">挑战失利</h2>
              </div>
            )}

            {isEndlessMode ? (
              <div className="mb-3 flex w-full flex-col gap-2">
                <div className="flex items-center justify-center gap-2 rounded-2xl border-2 border-[#0e1326] bg-[#11172b] px-3 py-2">
                  <span className="sc-emoji text-base">🚩</span>
                  <span className="sc-pill-stroke whitespace-nowrap text-xs text-amber-200">
                    闯至第 {activeRun.wave} 层 · 通关 {endlessClearedFloors} 层
                  </span>
                  {endlessClearedFloors > prevEndlessBestRef.current &&
                    endlessClearedFloors > 0 && (
                      <span className="animate-badge-pip ml-0.5 inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-amber-200 bg-gradient-to-b from-[#fde047] to-[#d97706] px-2 py-0.5 text-[10px]">
                        <span className="sc-emoji text-[10px]">🏆</span>
                        <span className="sc-pill-stroke text-white">新纪录!</span>
                      </span>
                    )}
                </div>
                <div className="grid w-full grid-cols-3 gap-2">
                  <div className="flex items-center justify-center gap-1 rounded-2xl border-2 border-[#0e1326] bg-[#11172b] px-2 py-2">
                    <CoinIcon size={17} />
                    <span className="sc-pill-stroke whitespace-nowrap text-xs text-amber-300">
                      +{endlessGoldReward}
                    </span>
                  </div>
                  <div className="flex items-center justify-center gap-1 rounded-2xl border-2 border-[#0e1326] bg-[#11172b] px-2 py-2">
                    <GemIcon size={17} />
                    <span className="sc-pill-stroke whitespace-nowrap text-xs text-sky-300">
                      +{endlessGemReward}
                    </span>
                  </div>
                  <div className="flex items-center justify-center gap-1 rounded-2xl border-2 border-[#0e1326] bg-[#11172b] px-2 py-2">
                    <CrystalIcon size={17} />
                    <span className="sc-pill-stroke whitespace-nowrap text-xs text-fuchsia-300">
                      +{endlessCrystalReward}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mb-2.5 grid w-full grid-cols-2 gap-2">
                <div className="flex items-center justify-center gap-1.5 rounded-2xl border-2 border-[#0e1326] bg-[#11172b] px-3 py-2">
                  <span className="sc-emoji text-base">🚩</span>
                  <span className="sc-pill-stroke whitespace-nowrap text-xs text-slate-200">
                    波次 {activeRun.wave}/{activeRun.maxWaves}
                  </span>
                </div>
                <div className="flex items-center justify-center gap-1.5 rounded-2xl border-2 border-[#0e1326] bg-[#11172b] px-3 py-2">
                  <CoinIcon size={18} />
                  <span className="sc-pill-stroke whitespace-nowrap text-xs text-amber-300">
                    +{activeRun.goldCollected} 已入袋
                  </span>
                </div>
              </div>
            )}

            {/* Native Mage Shards & Wish Scrolls Earned During Run */}
            {(mageShardsGained > 0 || bonusScrolls > 0) && (
              <div className="mb-2.5 flex flex-wrap items-center justify-center gap-1.5">
                {mageShardsGained > 0 && (
                  <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-cyan-300/55 bg-[#15223d] px-2.5 py-0.5 text-[11px]">
                    <span className="sc-emoji text-xs">{settledMageMeta.schoolBadgeIcon}</span>
                    <span className="sc-pill-stroke text-cyan-200">
                      +{mageShardsGained} 枚【{settledMageMeta.shortName}魂晶】
                    </span>
                  </span>
                )}
                {bonusScrolls > 0 && (
                  <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-300/65 bg-[#261a38] px-2.5 py-0.5 text-[11px]">
                    <TicketIcon size={14} />
                    <span className="sc-pill-stroke text-amber-200">
                      +{bonusScrolls} 张秘术祈愿券
                    </span>
                  </span>
                )}
              </div>
            )}

            {/* Tactical Cause-of-Death & Counterplay Advice Card */}
            <div
              data-testid="defeat-tactical-tip"
              className="mb-4 w-full rounded-2xl border-2 border-sky-400/35 bg-[#101930] px-3 py-2"
            >
              <div className="flex items-center gap-1.5">
                <span className="sc-emoji text-sm">{defeatAdvice.icon}</span>
                <span className="sc-pill-stroke text-xs text-amber-200">
                  {defeatAdvice.title}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-snug font-bold text-slate-200">
                {defeatAdvice.tip}
              </p>
            </div>

            <JuicyButton
              data-testid="defeat-retry-btn"
              variant="green"
              size="xl"
              onClick={retryCurrentBattle}
              className="mb-2.5 h-[62px] w-full"
              faceClassName="h-full"
            >
              <RetryIcon size={24} />
              <span>再来一局</span>
            </JuicyButton>

            <div className="grid w-full grid-cols-2 gap-2">
              <JuicyButton
                data-testid="defeat-home-btn"
                variant="purple"
                size="md"
                onClick={() => returnToHome(isEndlessMode ? 'talents' : 'gear')}
                className="w-full"
                faceClassName="px-2 whitespace-nowrap"
                labelClassName="text-xs whitespace-nowrap"
              >
                <span className="sc-emoji">{isEndlessMode ? '🐾' : '🛡️'}</span>
                <span>{isEndlessMode ? '天赋魔宠' : '强化装备'}</span>
              </JuicyButton>

              <JuicyButton
                variant="gold"
                size="md"
                onClick={() => returnToHome('mages')}
                className="w-full"
                faceClassName="px-2 whitespace-nowrap"
                labelClassName="text-xs whitespace-nowrap"
              >
                <span className="sc-emoji">🧙</span>
                <span>培养法师</span>
              </JuicyButton>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          PAUSE MODAL (With Live Native Mage & Run Build Summary + Codex + Settings!)
         ==================================================================== */}
      {isPaused &&
        phase !== 'victory_ceremony' &&
        phase !== 'defeat_screen' && (
          <div
            data-testid="pause-modal"
            className="safe-shell fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/82 px-5 backdrop-blur-xs"
          >
            <div className="sc-card flex w-full max-w-[348px] flex-col gap-2.5 p-4">
              <h3 className="sc-title-stroke text-center text-2xl">战斗暂停</h3>

              {/* Live Run Build Summary Card */}
              <div className="rounded-2xl border-2 border-[#10162b] bg-[#0f162c] p-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1">
                    <span className="sc-emoji text-xs">{mageMeta.schoolBadgeIcon}</span>
                    <span className="sc-pill-stroke text-amber-200">
                      {mageMeta.name} ★{activeRun.mageStars ?? 1}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="sc-emoji text-xs">🏺</span>
                    <span className="sc-pill-stroke text-sky-300">
                      遗物 ×{runRelics.length}
                    </span>
                  </span>
                </div>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-center text-[10px]">
                  <div className="rounded-lg bg-[#172242] py-1">
                    <span className="sc-pill-stroke text-amber-200">
                      伤害 ×{activeRun.atkMultiplier.toFixed(2)}
                    </span>
                  </div>
                  <div className="rounded-lg bg-[#172242] py-1">
                    <span className="sc-pill-stroke text-rose-200">
                      暴击 {Math.round(activeRun.critRate * 100)}%
                    </span>
                  </div>
                  <div className="rounded-lg bg-[#172242] py-1">
                    <span className="sc-pill-stroke text-cyan-200">
                      弹仓 {activeRun.ballDeck.length}颗
                    </span>
                  </div>
                </div>
              </div>

              <JuicyButton
                data-testid="pause-resume-btn"
                variant="green"
                size="lg"
                onClick={() => setIsPaused(false)}
                className="w-full"
              >
                <span className="sc-emoji">▶️</span>
                <span>继续战斗</span>
              </JuicyButton>

              <div className="grid grid-cols-2 gap-2">
                <JuicyButton
                  data-testid="pause-codex-btn"
                  variant="purple"
                  size="md"
                  onClick={() => openCodex('rules')}
                  className="w-full"
                  faceClassName="px-2 whitespace-nowrap"
                  labelClassName="text-xs whitespace-nowrap"
                >
                  <CodexBookIcon size={17} />
                  <span>万象百科</span>
                </JuicyButton>

                <JuicyButton
                  data-testid="pause-settings-btn"
                  variant="slate"
                  size="md"
                  onClick={() => openSettings()}
                  className="w-full"
                  faceClassName="px-2 whitespace-nowrap"
                  labelClassName="text-xs whitespace-nowrap"
                >
                  <SettingsGearIcon size={17} />
                  <span>偏好设置</span>
                </JuicyButton>
              </div>

              <JuicyButton
                data-testid="pause-retry-btn"
                variant="gold"
                size="md"
                onClick={() => {
                  setIsPaused(false);
                  retryCurrentBattle();
                }}
                className="w-full"
              >
                <RetryIcon size={20} />
                <span>{isEndlessMode ? '重新挑战第1层' : '重新挑战第1波'}</span>
              </JuicyButton>

              <JuicyButton
                data-testid="pause-mute-btn"
                variant="slate"
                size="md"
                onClick={toggleMute}
                className="w-full"
              >
                <span className="sc-emoji">{save.soundMuted ? '🔇' : '🔊'}</span>
                <span>{save.soundMuted ? '音效：已关闭' : '音效：已开启'}</span>
              </JuicyButton>

              <JuicyButton
                data-testid="pause-home-btn"
                variant="crimson"
                size="md"
                onClick={() => {
                  saveMidRunCheckpoint(activeRun);
                  setIsPaused(false);
                  returnToHome('adventure');
                }}
                className="w-full"
              >
                <span className="sc-emoji">🏰</span>
                <span>暂存并回主城</span>
              </JuicyButton>
            </div>
          </div>
        )}
    </div>
  );
};

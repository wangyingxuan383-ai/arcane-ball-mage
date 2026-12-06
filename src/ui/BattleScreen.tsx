import React, { useEffect, useMemo, useRef, useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import { CHAPTER_CONFIGS, MODIFIER_META, SKILL_UPGRADES } from '../core/catalog';
import { ALL_BALL_KINDS, BALL_VISUAL_META } from '../core/codexCatalog';
import {
  applySkillChoice,
  castActiveMageNova,
  castNoblePhantasm,
  computeAimPreview,
  computeIncomingThreat,
  fireVolley,
  recallVolleyEarly,
  resolveArcaneEventChoice,
  stepCombatSimulation,
  useCommandSeal,
} from '../core/combatEngine';
import {
  type BallKind,
  type MonsterEntity,
  type ServantId,
  type SkillArchetype,
  type SkillUpgradeDef,
  TOTAL_CAMPAIGN_CHAPTERS,
  type WorldLootDrop,
} from '../core/contracts';
import { CRAFT_ESSENCE_META, SERVANT_META } from '../core/servantCatalog';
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
  CommandSealIcon,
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

interface NpCutInBannerState {
  id: number;
  servantId: ServantId;
  servantName: string;
  trueName: string;
  ruby: string;
  portraitPath: string;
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
      tip: '亮红标的射手本回合必开火！优先用狙击球或枪阶/杀阶克制斩首。',
    };
  }
  if (cause === 'boss_slam') {
    return {
      icon: '👑',
      title: '战败复盘：首领双列重击',
      tip: '首领锁定红框列伤害极高！留存冰封新星、真名宝具或令咒控场套盾。',
    };
  }
  if (cause === 'frost') {
    return {
      icon: '❄️',
      title: '战败复盘：寒霜压制失守',
      tip: '寒霜女巫会削减发球数！可用圣痕修复令咒净化，或带杀阶克制秒杀。',
    };
  }
  const hasBoss = monsters.some((m) => m.isBoss || m.isMiniBoss);
  if (hasBoss) {
    return {
      icon: '👑',
      title: '战败复盘：巨型首领压境',
      tip: '点击首领查看职阶克制（1.35×增伤），攒满200%过载宝具一击破局！',
    };
  }
  const hasShield = monsters.some((m) => m.hasFrontShield);
  if (hasShield) {
    return {
      icon: '🛡️',
      title: '战败复盘：重盾阵线推进',
      tip: '正打铁盾减伤70%！打左右石墙折射绕后可触发 145% 背刺暴击！',
    };
  }
  return {
    icon: '🔀',
    title: '战败复盘：怪群突破底线',
    tip: '瞄准石墙缝隙将弹珠送入怪群后方反复弹射，配合冰火融化清场！',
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
  const [isSealModalOpen, setIsSealModalOpen] = useState(false);
  const [npCutIn, setNpCutIn] = useState<NpCutInBannerState | null>(null);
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
    isSealModalOpen ||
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
  const npCutInTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const prevEndlessBestRef = useRef<number>(save.endlessBestWave);

  const showBattleToast = (msg: string) => {
    setBattleToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setBattleToast(null);
    }, 2000);
  };

  // Reset transient UI ceremony states when starting/retrying a battle run
  useEffect(() => {
    setIsPaused(false);
    setIsDeckDrawerOpen(false);
    setIsSealModalOpen(false);
    setNpCutIn(null);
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
  ) => {
    if (lastBannerWaveRef.current === wave) return;
    lastBannerWaveRef.current = wave;
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    const isFinaleBoss = !isEndless && wave >= maxWaves;
    const isBoss =
      isFinaleBoss || Boolean(bossName && (isEndless ? wave % 10 === 0 : wave >= maxWaves));
    soundDirector.playWarningSiren();
    setWaveBanner({
      id: Date.now(),
      icon: isBoss ? '👑' : '🚨',
      text: isBoss
        ? `魔王降临 · ${bossName ?? '守关首领'}!`
        : bossName
          ? `精英来袭 · ${bossName}!`
          : '大波怪物逼近!',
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
          const key = `${run.mode}_${run.chapterId}_${run.wave}_${run.turnsPlayed}_${run.phase}_${run.pendingLevelUps}_${Math.floor(run.servantNpCharge ?? 0)}_${Math.floor(run.manaCharge)}_${run.commandSealsLeft ?? 3}_${run.pendingArcaneEvent?.eventId ?? 'none'}`;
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
      if (npCutInTimerRef.current !== null) window.clearTimeout(npCutInTimerRef.current);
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
      const run = useGameStore.getState().activeRun;
      if (
        run &&
        (run.phase === 'shooting' ||
          run.phase === 'hero_catch_move' ||
          run.phase === 'enemy_attack' ||
          run.phase === 'enemy_march')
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

    const onBack = (ev: Event) => {
      ev.preventDefault();
      if (isDeckDrawerOpen) {
        setIsDeckDrawerOpen(false);
        return;
      }
      if (isSealModalOpen) {
        setIsSealModalOpen(false);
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
      if (isSealModalOpen) {
        setIsSealModalOpen(false);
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
    window.addEventListener('arcane-back-press', onBack);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('arcane-app-visibility', onNativeVis);
      window.removeEventListener('arcane-back-press', onBack);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isDeckDrawerOpen, isSealModalOpen, returnToHome]);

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
      setIsSealModalOpen(false);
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

  const activeSvId: ServantId = activeRun.activeServantId ?? save.activeServantId ?? 'ruler_jeanne';
  const activeSvMeta = SERVANT_META[activeSvId] ?? SERVANT_META.ruler_jeanne;
  const npCharge = Math.max(0, Math.min(200, activeRun.servantNpCharge ?? 0));
  const npReady = npCharge >= 100 && activeRun.phase === 'aiming' && !activeRun.pendingArcaneEvent;
  const isOvercharged = npCharge >= 200;
  const commandSealsLeft = activeRun.commandSealsLeft ?? 3;

  const equippedCeMeta = activeRun.equippedCeId
    ? CRAFT_ESSENCE_META[activeRun.equippedCeId]
    : null;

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

  const manaReady =
    activeRun.manaCharge >= 100 &&
    (activeRun.phase === 'aiming' || activeRun.phase === 'shooting') &&
    !activeRun.pendingArcaneEvent;

  const canUseSealNow =
    (activeRun.phase === 'aiming' || activeRun.phase === 'shooting') &&
    !activeRun.pendingArcaneEvent &&
    activeRun.heroHp > 0;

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
    if (!manaReady) return;
    const casted = castActiveMageNova(activeRun);
    if (casted) {
      soundDirector.playFreeze();
      soundDirector.playExplosion();
      saveMidRunCheckpoint(activeRun);
      setHudTick((n) => n + 1);
    }
  };

  const handleCastNoblePhantasm = () => {
    if (!npReady) {
      if (npCharge >= 100 && activeRun.phase !== 'aiming') {
        showBattleToast('弹珠回城后即可解放真名宝具！（或点右上【收球】立即释放）');
      } else {
        showBattleToast(
          `宝具充能 ${Math.floor(npCharge)}/100%（满100%可解放真名，令咒可瞬间充能！）`,
        );
      }
      return;
    }
    const ocNow = npCharge >= 200;
    const ok = castNoblePhantasm(activeRun);
    if (!ok) return;

    soundDirector.playNoblePhantasm();
    setNpCutIn({
      id: Date.now(),
      servantId: activeSvId,
      servantName: activeSvMeta.name,
      trueName: activeSvMeta.npTrueName,
      ruby: activeSvMeta.npRuby,
      portraitPath: activeSvMeta.portraitPath,
      themeColorHex: activeSvMeta.themeColorHex,
      isOvercharged: ocNow,
    });
    if (npCutInTimerRef.current !== null) window.clearTimeout(npCutInTimerRef.current);
    npCutInTimerRef.current = window.setTimeout(() => {
      setNpCutIn(null);
    }, 1450);

    saveMidRunCheckpoint(activeRun);
    setHudTick((n) => n + 1);
  };

  const handleUseCommandSeal = (kind: 'np_full' | 'heal_purify' | 'miracle_oc') => {
    const ok = useCommandSeal(activeRun, kind);
    if (!ok) return;
    soundDirector.playStarStamp(3);
    setIsSealModalOpen(false);
    showBattleToast(
      kind === 'np_full'
        ? '🩸 令咒发动：灵基充能 +100% NP!'
        : kind === 'heal_purify'
          ? '🩸 令咒发动：生命回满 & 净化圣盾!'
          : '🌈 三划令咒奇迹：200% OC满蓄力 + 全屏冰封!',
    );
    saveMidRunCheckpoint(activeRun);
    setHudTick((n) => n + 1);
  };

  const handleResolveEventChoice = (choiceId: string, rewardText: string) => {
    const ok = resolveArcaneEventChoice(activeRun, choiceId);
    if (!ok) return;
    soundDirector.playStarStamp(2);
    showBattleToast(`⛩️ 神龛祝福生效：${rewardText}`);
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
  const bonusTickets = settlement?.bonusTickets ?? 0;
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
          TOP SAFE-AREA HUD (Wave + XP/Modifier/Seals Row + Gold Pill + >=48px Controls)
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

        {/* Row 2: XP Level Bar + Clickable Modifier Badge + Master 3 Command Seals Button */}
        <div className="flex items-center gap-1.5">
          <div
            data-testid="battle-xp-bar"
            style={{
              transform: xpPulse ? 'scale(1.16)' : 'scale(1)',
              transition: 'transform 190ms var(--spring-juicy)',
            }}
            className={`flex min-w-0 flex-1 items-center gap-2 rounded-full border-2 border-[#100c20] bg-[#131a30]/95 px-2.5 py-0.5 shadow-[0_2px_0_#090c18] ${
              xpPulse ? 'brightness-135 ring-2 ring-cyan-300' : ''
            }`}
          >
            <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px]">
              <span className="sc-emoji text-[11px]">💠</span>
              <span className="sc-pill-stroke text-cyan-300">Lv.{activeRun.level}</span>
            </span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#090d1b]">
              <div
                style={{ width: `${xpPct}%` }}
                className="h-full rounded-full bg-gradient-to-r from-[#06b6d4] via-[#38bdf8] to-[#a5f3fc] transition-all duration-200"
              />
            </div>
          </div>

          {modifierId !== 'none' && (
            <button
              type="button"
              data-testid="battle-modifier-badge"
              onClick={() => openQuickInspect(`modifier:${modifierId}`)}
              title={modifierMeta.descChip}
              className={`relative inline-flex shrink-0 cursor-pointer items-center gap-0.5 whitespace-nowrap rounded-full border-2 border-[#100c20] px-2 py-0.5 text-[10px] shadow-[0_2px_0_#090c18] after:absolute after:-inset-x-1 after:-inset-y-3 after:content-[''] active:scale-95 ${modifierMeta.colorClass}`}
            >
              <span className="sc-emoji text-[10px]">{modifierMeta.icon}</span>
              <span className="sc-pill-stroke">{modifierMeta.name}</span>
            </button>
          )}

          {/* Master Command Seals Button (御主三划令咒) */}
          <button
            type="button"
            data-testid="btn-command-seal"
            onClick={() => {
              if (!canUseSealNow) {
                showBattleToast('请在瞄准或发射阶段使用御主令咒！');
                return;
              }
              setIsSealModalOpen(true);
            }}
            className={`relative inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border-2 border-[#100c20] px-2 py-0.5 text-[10px] shadow-[0_2px_0_#090c18] after:absolute after:-inset-x-1 after:-inset-y-3 after:content-[''] active:scale-95 ${
              commandSealsLeft > 0 && canUseSealNow
                ? 'bg-gradient-to-r from-[#881337] to-[#be123c] text-rose-100'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            <CommandSealIcon size={15} charges={commandSealsLeft} />
            <span className="sc-pill-stroke">令咒×{commandSealsLeft}</span>
          </button>
        </div>
      </header>

      {/* ====================================================================
          CENTER PIXIJS STAGE HOST + NP CUT-IN BANNER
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

        {/* Active Chrono Garden / Evade Buff Mini Strip */}
        {((activeRun.chronoGardenTurns ?? 0) > 0 || (activeRun.evadeCharges ?? 0) > 0) && (
          <div className="pointer-events-none absolute top-2 right-2 z-20 flex flex-col items-end gap-1">
            {(activeRun.chronoGardenTurns ?? 0) > 0 && (
              <span className="inline-flex items-center gap-0.5 rounded-full border border-purple-300/75 bg-purple-900/90 px-2 py-0.5 text-[10px]">
                <span className="sc-emoji text-[10px]">✨</span>
                <span className="sc-pill-stroke text-purple-100">
                  星庭结界 {activeRun.chronoGardenTurns}回
                </span>
              </span>
            )}
            {(activeRun.evadeCharges ?? 0) > 0 && (
              <span className="inline-flex items-center gap-0.5 rounded-full border border-cyan-300/75 bg-sky-900/90 px-2 py-0.5 text-[10px]">
                <span className="sc-emoji text-[10px]">🪽</span>
                <span className="sc-pill-stroke text-cyan-100">
                  幻术无敌 ×{activeRun.evadeCharges}
                </span>
              </span>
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

        {/* FGO Heroic Spirit Noble Phantasm True-Name Cut-In Banner! */}
        {npCutIn && (
          <div
            key={npCutIn.id}
            data-testid="np-cutin-banner"
            className="animate-wave-warning pointer-events-none absolute inset-x-1.5 top-[22%] z-35 overflow-hidden rounded-2xl border-[3px] border-amber-300 bg-gradient-to-r from-[#0f172a]/96 via-[#1e1b4b]/96 to-[#311042]/96 shadow-[0_0_38px_rgba(250,204,21,0.75)]"
          >
            <div className="flex items-center gap-3 p-2.5">
              <div className="relative h-22 w-17 shrink-0 overflow-hidden rounded-xl border-2 border-amber-300 shadow-lg">
                <img
                  src={npCutIn.portraitPath}
                  alt={npCutIn.servantName}
                  className="h-full w-full object-cover object-top"
                />
              </div>
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/80 bg-amber-500/90 px-2 py-0.5 text-[10px]">
                    <span className="sc-emoji text-[10px]">
                      {npCutIn.isOvercharged ? '🌈' : '⚡'}
                    </span>
                    <span className="sc-pill-stroke text-white">
                      {npCutIn.isOvercharged ? 'OVERCHARGE 200%!' : '真名宝具解放'}
                    </span>
                  </span>
                  <span className="truncate text-[10px] font-bold tracking-wider text-sky-200/90 uppercase">
                    {npCutIn.ruby}
                  </span>
                </div>
                <span className="sc-title-stroke mt-1 truncate text-xl text-amber-200">
                  {npCutIn.trueName}
                </span>
                <span className="sc-pill-stroke mt-0.5 text-[11px] text-slate-200">
                  契约英灵 · {npCutIn.servantName}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Sliding Huge Wave Warning Ribbon */}
        {waveBanner && !npCutIn && (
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
          BOTTOM MAGE VITALITY + 3-SLOT TACTICAL FOOTER (BALL DECK | NOVA | NOBLE PHANTASM)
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
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] ${
                  threat.isLethal
                    ? 'animate-badge-pip border border-amber-200 bg-rose-600'
                    : 'border border-black/65 bg-amber-500/95'
                }`}
              >
                <span className="sc-emoji text-xs">
                  {threat.isLethal ? '⚠️' : '⚡'}
                </span>
                <span
                  className={`sc-pill-stroke ${
                    threat.isLethal ? 'text-amber-200' : 'text-white'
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

        {/* 3-Slot Action Row: [🔮弹仓详情] + [❄️冰封新星] + [👑真名宝具 NP%] */}
        <div className="grid grid-cols-12 items-center gap-1.5">
          {/* Slot 1 (4 cols): Clickable Live Ball Deck & Combo Drawer Trigger */}
          <button
            type="button"
            data-testid="ball-deck-badge"
            onClick={() => setIsDeckDrawerOpen(true)}
            className="col-span-4 flex min-h-[52px] min-w-0 cursor-pointer items-center justify-between gap-1 overflow-hidden rounded-2xl border-2 border-[#100c20] bg-[#161e35] px-1.5 py-1 shadow-[0_4px_0_#0a0d1a] active:translate-y-0.5"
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
                <span className="sc-pill-stroke rounded bg-black/55 px-1 py-0.5 text-[9px] leading-none text-amber-200">
                  +{extraSpecialBallCount}
                </span>
              ) : (
                <span className="sc-pill-stroke text-[9px] text-slate-400">配方▾</span>
              )}
            </div>
          </button>

          {/* Slot 2 (4 cols): Active Arcane Nova */}
          <JuicyButton
            data-testid="btn-arcane-nova"
            variant={manaReady ? 'blue' : 'slate'}
            size="md"
            disabled={!manaReady}
            onClick={handleCastNova}
            className={`col-span-4 min-h-[52px] w-full ${
              manaReady ? 'rounded-2xl ring-2 ring-cyan-300' : ''
            }`}
            faceClassName="px-1.5 whitespace-nowrap"
            labelClassName="gap-1 text-xs whitespace-nowrap"
          >
            <span className="sc-emoji text-sm">❄️</span>
            <span>新星</span>
            <span className="rounded-full bg-black/45 px-1.5 py-0.5 text-[10px] text-cyan-200">
              {Math.floor(activeRun.manaCharge)}%
            </span>
          </JuicyButton>

          {/* Slot 3 (4 cols): FGO Heroic Spirit Noble Phantasm (0..200% OC) */}
          <JuicyButton
            data-testid="btn-noble-phantasm"
            variant={isOvercharged ? 'crimson' : npReady ? 'gold' : 'slate'}
            size="md"
            onClick={handleCastNoblePhantasm}
            className={`col-span-4 min-h-[52px] w-full ${
              npReady
                ? 'rounded-2xl ring-2 ring-amber-300 shadow-[0_0_14px_rgba(250,204,21,0.55)]'
                : ''
            }`}
            faceClassName="px-1.5 whitespace-nowrap"
            labelClassName="gap-1 text-xs whitespace-nowrap"
          >
            <span className="sc-emoji text-sm">{activeSvMeta.classIcon}</span>
            <span>{isOvercharged ? '过载' : '宝具'}</span>
            <span
              className={`rounded-full bg-black/55 px-1.5 py-0.5 text-[10px] ${
                isOvercharged
                  ? 'text-amber-200'
                  : npReady
                    ? 'text-yellow-200'
                    : 'text-slate-300'
              }`}
            >
              {Math.floor(npCharge)}%
            </span>
          </JuicyButton>
        </div>
      </footer>

      {/* ====================================================================
          LIVE BALL DECK & AWAKENING COMBO PROGRESS DRAWER
         ==================================================================== */}
      {isDeckDrawerOpen && (
        <div
          data-testid="modal-ball-deck-drawer"
          onClick={() => setIsDeckDrawerOpen(false)}
          className="safe-shell fixed inset-0 z-55 flex flex-col items-center justify-end bg-black/78 px-3 pb-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sc-card flex max-h-[80dvh] w-full max-w-[400px] flex-col gap-3 overflow-y-auto p-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="sc-emoji text-lg">🔮</span>
                <h3 className="sc-title-stroke text-lg text-amber-200">
                  实时弹仓与觉醒合体配方
                </h3>
              </div>
              <JuicyButton
                data-testid="btn-close-deck-drawer"
                variant="crimson"
                size="icon"
                onClick={() => setIsDeckDrawerOpen(false)}
                className="min-h-[44px] min-w-[44px]"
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
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-sky-400/50 bg-[#1c2748] px-2.5 py-1 text-xs active:scale-95"
                    >
                      <span className="sc-emoji text-sm">{meta.icon}</span>
                      <span className="sc-pill-stroke text-white">{meta.name}</span>
                      <span className="sc-pill-stroke text-amber-300">×{cnt}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 5 Mythic Dual-Ball Awakening Combo Recipes */}
            <div className="flex flex-col gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs">
                <span className="sc-emoji text-xs">🌟</span>
                <span className="sc-pill-stroke text-amber-300">
                  神话双球觉醒配方（集齐两种前置球后升级高概率刷出！）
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
                    className={`flex cursor-pointer items-center justify-between rounded-xl border-2 px-2.5 py-1.5 text-left active:scale-98 ${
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
          MASTER 3 COMMAND SEALS MODAL (御主三划令咒秘仪)
         ==================================================================== */}
      {isSealModalOpen && (
        <div
          data-testid="modal-command-seal"
          onClick={() => setIsSealModalOpen(false)}
          className="safe-shell fixed inset-0 z-55 flex flex-col items-center justify-center bg-black/80 px-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sc-card flex w-full max-w-[366px] flex-col gap-3 p-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CommandSealIcon size={26} charges={commandSealsLeft} />
                <div>
                  <h3 className="sc-title-stroke text-lg text-rose-200">
                    御主三划令咒
                  </h3>
                  <p className="sc-pill-stroke text-[10px] text-slate-300">
                    本局剩余 {commandSealsLeft}/3 划 · 每场战斗自动补满
                  </p>
                </div>
              </div>
              <JuicyButton
                data-testid="btn-close-command-seal"
                variant="crimson"
                size="icon"
                onClick={() => setIsSealModalOpen(false)}
                className="min-h-[44px] min-w-[44px]"
              >
                ✕
              </JuicyButton>
            </div>

            <JuicyButton
              data-testid="btn-seal-np"
              variant="blue"
              size="md"
              disabled={!canUseSealNow || commandSealsLeft < 1 || npCharge >= 200}
              onClick={() => handleUseCommandSeal('np_full')}
              className="w-full"
              faceClassName="justify-between px-3 py-2 whitespace-nowrap"
              labelClassName="w-full justify-between text-xs whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-1.5">
                <span className="sc-emoji text-sm">⚡</span>
                <span>一划 · 灵基真名解放</span>
              </span>
              <span className="rounded-full bg-black/45 px-2 py-0.5 text-amber-200">
                NP +100%
              </span>
            </JuicyButton>

            <JuicyButton
              data-testid="btn-seal-heal"
              variant="green"
              size="md"
              disabled={!canUseSealNow || commandSealsLeft < 1}
              onClick={() => handleUseCommandSeal('heal_purify')}
              className="w-full"
              faceClassName="justify-between px-3 py-2 whitespace-nowrap"
              labelClassName="w-full justify-between text-xs whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-1.5">
                <span className="sc-emoji text-sm">💚</span>
                <span>一划 · 圣痕完全修复</span>
              </span>
              <span className="rounded-full bg-black/45 px-2 py-0.5 text-emerald-200">
                满血+净化+盾
              </span>
            </JuicyButton>

            <JuicyButton
              data-testid="btn-seal-miracle"
              variant="crimson"
              size="md"
              disabled={!canUseSealNow || commandSealsLeft < 3}
              onClick={() => handleUseCommandSeal('miracle_oc')}
              className="w-full"
              faceClassName="justify-between px-3 py-2 whitespace-nowrap"
              labelClassName="w-full justify-between text-xs whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-1.5">
                <span className="sc-emoji text-sm">🌈</span>
                <span>三划 · 星穹奇迹再临</span>
              </span>
              <span className="rounded-full bg-black/45 px-2 py-0.5 text-amber-200">
                满血+200%OC+群冻
              </span>
            </JuicyButton>
          </div>
        </div>
      )}

      {/* ====================================================================
          IN-RUN ARCANE ENCOUNTER SHRINE MODAL (Wave 6 / Wave 13)
         ==================================================================== */}
      {phase === 'aiming' && activeRun.pendingArcaneEvent && (
        <div
          data-testid="modal-arcane-event"
          className="safe-shell fixed inset-0 z-45 flex flex-col items-center justify-center bg-[#060814]/88 px-4 backdrop-blur-xs"
        >
          <div className="sc-card flex w-full max-w-[384px] flex-col overflow-hidden">
            {/* Atmospheric Painted Shrine Diorama Header */}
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
                    <span className="sc-emoji text-[10px]">⛩️</span>
                    <span className="sc-pill-stroke text-amber-200">
                      秘境奇遇神龛 · 第 {activeRun.pendingArcaneEvent.wave} 波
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
                  faceClassName="justify-between px-3 py-2 whitespace-nowrap"
                  labelClassName="w-full justify-between text-xs whitespace-nowrap"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <span className="sc-emoji text-base">{ch.icon}</span>
                    <span>{ch.title}</span>
                    <span className="rounded-full bg-black/45 px-2 py-0.5 text-[10px] text-rose-200">
                      {ch.costChip}
                    </span>
                  </span>
                  <span className="rounded-full bg-black/55 px-2 py-0.5 text-[10px] text-amber-200">
                    {renderEmojiSafeText(ch.rewardChip)}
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
                    className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-xl border border-black/70 bg-[#232f52] px-2 py-0.5 text-xs active:scale-95"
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
                        ? 'from-[#f59e0b] via-[#fbbf24] to-[#d97706]'
                        : theme.headerBg
                    }`}
                  >
                    <span className="sc-emoji text-[11px]">
                      {isAwakening ? '🌟' : theme.icon}
                    </span>
                    <span className="sc-pill-stroke text-[10px]">
                      {isAwakening ? '神话双球' : theme.label}
                    </span>
                  </div>

                  {isAwakening ? (
                    <span
                      data-testid="skill-awakening-pill"
                      className="mt-1.5 inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-gradient-to-b from-[#fff078] via-[#fbbf24] to-[#d97706] px-2 py-0.5 text-[10px] shadow-[0_0_12px_rgba(250,204,21,0.8)]"
                    >
                      <span className="sc-emoji text-[10px]">🌟</span>
                      <span className="sc-pill-stroke text-white">觉醒合体!</span>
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
                    {/* Non-Misfiring [?] Quick-Inspect Badge on Icon Socket (Zero Collision with Top Pill!) */}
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
                      className="absolute -top-1.5 -right-2.5 z-20 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border-2 border-black bg-[#0d1326] text-[11px] font-black text-sky-200 shadow-md after:absolute after:-inset-2 after:content-[''] active:scale-90"
                    >
                      ?
                    </button>
                  </div>

                  <span className="sc-text-stroke whitespace-nowrap px-1 text-center text-base">
                    {skill.title}
                  </span>

                  <span className="sc-pill-stroke mt-1.5 whitespace-nowrap rounded-full border border-emerald-950 bg-gradient-to-b from-[#34d399] to-[#059669] px-2 py-0.5 text-[11px] text-white shadow">
                    {skill.deltaChip}
                  </span>

                  {skill.subChip && (
                    <span
                      className={`mt-1 whitespace-nowrap text-[10px] font-bold ${
                        isAwakening ? 'text-amber-200' : 'text-slate-300'
                      }`}
                    >
                      {skill.subChip}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ====================================================================
          2,350ms STAGED VICTORY CEREMONY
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
            className="sc-card relative z-10 flex w-full max-w-[354px] flex-col items-center px-5 pt-7 pb-6"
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
              <div className="relative mb-4 flex w-full flex-wrap items-center justify-around gap-2 rounded-2xl border-2 border-[#0e1326] bg-[#101629] px-3 py-2.5">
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
                {bonusTickets > 0 && (
                  <div className="flex items-center gap-1 whitespace-nowrap">
                    <TicketIcon size={20} />
                    <span className="sc-title-stroke text-base text-amber-200">
                      +{bonusTickets}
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

            {settlement?.bondXpGained && settlement.bondXpGained > 0 && victoryElapsedMs >= 1340 && (
              <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-amber-300/50 bg-[#1a1532] px-3 py-0.5 text-[11px]">
                <span className="sc-emoji">❤️</span>
                <span className="sc-pill-stroke text-amber-200">
                  {activeSvMeta.name.split('·')[0]} 羁绊 +{settlement.bondXpGained}
                  {settlement.bondLeveledUp ? ' · 羁绊升阶赠礼!' : ''}
                </span>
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
              <div className="mb-4 flex w-full flex-col gap-2">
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
              <div className="mb-3 grid w-full grid-cols-2 gap-2">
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
                <span className="sc-emoji">{isEndlessMode ? '🌟' : '🎒'}</span>
                <span>{isEndlessMode ? '秘术养成' : '强化装备'}</span>
              </JuicyButton>

              <JuicyButton
                variant="gold"
                size="md"
                onClick={() => returnToHome('servants')}
                className="w-full"
                faceClassName="px-2 whitespace-nowrap"
                labelClassName="text-xs whitespace-nowrap"
              >
                <span className="sc-emoji">👑</span>
                <span>培养英灵</span>
              </JuicyButton>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          PAUSE MODAL (With Live Run Build Summary + Codex + Settings!)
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
                    <span className="sc-emoji text-xs">{activeSvMeta.classIcon}</span>
                    <span className="sc-pill-stroke text-amber-200">
                      {activeSvMeta.name}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    {equippedCeMeta ? (
                      <>
                        <span className="sc-emoji text-xs">🎴</span>
                        <span className="sc-pill-stroke text-sky-300">
                          {equippedCeMeta.name}
                        </span>
                      </>
                    ) : (
                      <span className="sc-pill-stroke text-slate-400">未佩戴礼装</span>
                    )}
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

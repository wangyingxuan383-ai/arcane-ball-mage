import React, { useEffect, useRef, useState } from 'react';
import { noteCheckpointCrash } from '../store/checkpointPersistence';
import { getRunRelicCap, resolveRunRelicChoice } from '../core/engine/engineTypesAndState';
import type { CombatRunState, RunRelicId } from '../core/contracts';
import { BattleRelicPickerModal } from './battle/BattleRelicPickerModal';
import { soundDirector } from '../audio/SoundDirector';
import { BALL_META, MODIFIER_META, getChapterById, getEndlessCurses } from '../core/catalog';
import { CODEX_ENTRY_MAP } from '../core/codexCatalog';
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
  BOARD,
  type BallKind,
  type BoardPropKind,
  type MageHeroId,
  type WorldLootDrop,
} from '../core/contracts';
import { getHandcraftedWaveBlueprint } from '../core/handcraftedWaves';
import {
  MAGE_HERO_META,
  RUN_RELIC_META,
  computeMageSchoolVsBossMultiplier,
  getDailyBountyById,
} from '../core/mageArsenalCatalog';
import { DungeonStageRenderer, type StageRendererBridge } from '../render/DungeonStageRenderer';
import {
  countAffordableUpgrades,
  countMergeableTriplets,
  useGameStore,
} from '../store/useGameStore';
import { BattleEndModals } from './battle/BattleEndModals';
import { BattlePauseAndDrawer } from './battle/BattlePauseAndDrawer';
import { BattleSkillPickerModal } from './battle/BattleSkillPickerModal';
import { BattleWorkshopModal } from './battle/BattleWorkshopModal';
import { renderEmojiSafeText } from './emojiText';
import { CoinIcon, CrystalIcon, PauseIcon } from './GameIcons';
import { JuicyButton } from './JuicyButton';

const BALL_BADGE_ICONS: Record<BallKind, string> = {
  normal: BALL_META.normal.icon,
  lightning: BALL_META.lightning.icon,
  fire: BALL_META.fire.icon,
  ice: BALL_META.ice.icon,
  laser_h: BALL_META.laser_h.icon,
  laser_v: BALL_META.laser_v.icon,
  split: BALL_META.split.icon,
  drill: BALL_META.drill.icon,
  blackhole: BALL_META.blackhole.icon,
  sniper: BALL_META.sniper.icon,
  blizzard: BALL_META.blizzard.icon,
  meteor: BALL_META.meteor.icon,
  cross_laser: BALL_META.cross_laser.icon,
  god_lance: BALL_META.god_lance.icon,
  supernova: BALL_META.supernova.icon,
  frostfire_orb: BALL_META.frostfire_orb.icon,
  railgun_pulse: BALL_META.railgun_pulse.icon,
  magma_drill: BALL_META.magma_drill.icon,
};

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

const LOW_VFX_AUTO_KEY = 'arcane_ball_mage_low_vfx_auto_v1';

/**
 * v7.1: turn low-VFX mode on once, automatically, for weak devices (≤4 cores / ≤3GB memory) or a
 * first battle averaging >22ms frames. Runs at most once per install; Settings can turn it off.
 */
function maybeAutoEnableLowVfx(reason: 'hardware' | 'slow', toast: (msg: string) => void): void {
  try {
    if (typeof window === 'undefined' || window.localStorage.getItem(LOW_VFX_AUTO_KEY)) return;
    const nav = navigator as Navigator & { deviceMemory?: number };
    const weakHardware =
      (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4) ||
      (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 3);
    if (reason === 'hardware' && !weakHardware) return;
    window.localStorage.setItem(LOW_VFX_AUTO_KEY, reason);
    const store = useGameStore.getState();
    if (!store.save.lowVfxMode) {
      store.toggleLowVfxMode();
      toast('已为本设备自动开启「低特效模式」，可在设置中关闭');
    }
  } catch {
    // ignore
  }
}

/** v7.2: a workshop event or a relic offer is waiting for the player's pick. */
function hasBlockingChoice(run: CombatRunState): boolean {
  return Boolean(run.pendingArcaneEvent) || (run.pendingRelicChoices?.length ?? 0) > 0;
}

export const BattleScreen: React.FC = () => {
  const activeRun = useGameStore((s) => s.activeRun);
  const runInstanceId = useGameStore((s) => s.runInstanceId);
  const save = useGameStore((s) => s.save);
  const lowVfxMode = useGameStore((s) => Boolean(s.save.lowVfxMode));
  const retryCurrentBattle = useGameStore((s) => s.retryCurrentBattle);
  const returnToHome = useGameStore((s) => s.returnToHome);
  const startBattle = useGameStore((s) => s.startBattle);
  const saveMidRunCheckpoint = useGameStore((s) => s.saveMidRunCheckpoint);
  const triggerTacticalStep = useGameStore((s) => s.triggerTacticalStep);
  const settleBattleRun = useGameStore((s) => s.settleBattleRun);
  const advanceTutorial = useGameStore((s) => s.advanceTutorial);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const openCodex = useGameStore((s) => s.openCodex);
  const openSettings = useGameStore((s) => s.openSettings);
  const openQuickInspect = useGameStore((s) => s.openQuickInspect);
  const markBattlePropSeen = useGameStore((s) => s.markBattlePropSeen);
  const codexOpen = useGameStore((s) => s.codexOpen);
  const settingsOpen = useGameStore((s) => s.settingsOpen);
  const quickInspectEntryId = useGameStore((s) => s.quickInspectEntryId);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const goldPillRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<DungeonStageRenderer | null>(null);

  const [, setHudTick] = useState(0);
  // v7.1: fatal engine/renderer errors are re-thrown during render so the battle error boundary
  // shows a recovery screen instead of a frozen stage
  const [fatalError, setFatalError] = useState<Error | null>(null);
  if (fatalError) {
    throw fatalError;
  }
  const [isPaused, setIsPaused] = useState(false);
  const [isDeckDrawerOpen, setIsDeckDrawerOpen] = useState(false);
  const [ultCutIn, setUltCutIn] = useState<UltimateCutInBannerState | null>(null);
  const [battleToast, setBattleToast] = useState<string | null>(null);
  const [firstPropBanner, setFirstPropBanner] = useState<{
    id: number;
    entryId: string;
    icon: string;
    title: string;
    summary: string;
  } | null>(null);

  const [xpPulse, setXpPulse] = useState(false);
  const [goldPulse, setGoldPulse] = useState(false);
  const [waveBanner, setWaveBanner] = useState<WaveWarningBanner | null>(null);
  const [isAimingDrag, setIsAimingDrag] = useState(false);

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
  const waveTurnStartRef = useRef<{ waveKey: string; startTurns: number }>({
    waveKey: '',
    startTurns: 0,
  });
  const xpPulseTimerRef = useRef<number | null>(null);
  const goldPulseTimerRef = useRef<number | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const ultCutInTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const firstPropTimerRef = useRef<number | null>(null);

  const showBattleToastRef = useRef<(msg: string) => void>(() => {});
  useEffect(() => {
    showBattleToastRef.current = showBattleToast;
  });
  useEffect(() => {
    maybeAutoEnableLowVfx('hardware', showBattleToastRef.current);
  }, []);
  const showBattleToast = (msg: string) => {
    setBattleToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setBattleToast(null);
    }, 2100);
  };

  // Reset transient UI states when starting/retrying a battle run
  useEffect(() => {
    setIsPaused(false);
    setIsDeckDrawerOpen(false);
    setUltCutIn(null);
    setWaveBanner(null);
    setFirstPropBanner(null);
    setIsAimingDrag(false);
    lastCheckpointKeyRef.current = '';
    lastBannerWaveRef.current = 0;
    waveTurnStartRef.current = { waveKey: '', startTurns: 0 };
  }, [runInstanceId]);

  // First-Encounter Prop Non-Blocking 4.5s Clickable Banner Toast
  const alivePropKindsKey = activeRun
    ? activeRun.props
        .filter((p) => p.hp > 0)
        .map((p) => (p.kind === 'portal_out' ? 'portal_in' : p.kind))
        .sort()
        .join(',')
    : '';
  const blockingChoiceActive = activeRun ? hasBlockingChoice(activeRun) : false;
  useEffect(() => {
    if (!activeRun || activeRun.phase !== 'aiming' || !alivePropKindsKey) return;
    if (hasBlockingChoice(activeRun)) return;
    const seen = new Set<BoardPropKind>(save.seenBattleProps ?? []);
    const kinds = alivePropKindsKey.split(',') as BoardPropKind[];
    const unseen = kinds.find((k) => Boolean(k) && !seen.has(k));
    if (!unseen) return;

    const entryId = `prop:${unseen}`;
    const entry = CODEX_ENTRY_MAP.get(entryId);
    markBattlePropSeen(unseen);
    if (!entry) return;

    setFirstPropBanner({
      id: Date.now(),
      entryId,
      icon: entry.icon,
      title: entry.title,
      summary: entry.subtitle,
    });
    if (firstPropTimerRef.current !== null) {
      window.clearTimeout(firstPropTimerRef.current);
    }
    firstPropTimerRef.current = window.setTimeout(() => {
      setFirstPropBanner(null);
    }, 4500);
  }, [activeRun?.phase, alivePropKindsKey, blockingChoiceActive, markBattlePropSeen, save.seenBattleProps]);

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
        setIsAimingDrag(isAiming);
        window.dispatchEvent(new CustomEvent<boolean>('arcane-aim-change', { detail: isAiming }));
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
        if (run && hasBlockingChoice(run)) return;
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
          hasBlockingChoice(run)
        ) {
          return;
        }
        const fired = fireVolley(run, dir);
        if (!fired) return;
        useGameStore.getState().persistVolleyLaunchCheckpoint(run);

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
            const breakVulnPct = run.runRelics?.includes('relic_breaker_hammer') ? '205%' : '175%';
            showBattleToast(`💥 星辰韧性击碎！首领破防瘫痪 · 承伤 ${breakVulnPct}！`);
          } else if (ev.type === 'boss_phase2_enrage') {
            showHugeWaveRibbon(
              run.wave,
              run.maxWaves,
              isEndless,
              ev.bossName,
              `${ev.bossName} · 二阶段狂怒变招!`,
            );
          } else if (ev.type === 'boss_slam_dodged') {
            showBattleToast('⚡ 闪避首领重击！仅受 25% 震地余震！');
          } else if (ev.type === 'boss_skill_cast') {
            soundDirector.playWarningSiren();
            showBattleToast(`👑 首领绝技：${ev.skillLabel}`);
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
            (!isEndless && (run.wave === run.maxWaves || run.wave === run.maxWaves - 2))
          ) {
            showHugeWaveRibbon(run.wave, run.maxWaves, isEndless, bossMonster?.name);
          }
        }

        // Mid-run checkpoint auto-save upon discrete turn/resource/phase changes in aiming/skill_picker
        if (run.heroHp > 0 && (run.phase === 'aiming' || run.phase === 'skill_picker')) {
          const bossBreakKey = Math.floor(run.monsters.find((m) => m.isBoss)?.breakGauge ?? -1);
          const key = `${run.mode}_${run.chapterId}_${run.wave}_${run.turnsPlayed}_${run.phase}_${run.pendingLevelUps}_${Math.floor(run.manaCharge)}_${run.evadeCharges ?? 0}_${bossBreakKey}_${run.runRelics.length}_${run.pendingArcaneEvent?.eventId ?? 'none'}_${run.pendingRelicChoices?.length ?? 0}`;
          if (lastCheckpointKeyRef.current !== key) {
            lastCheckpointKeyRef.current = key;
            saveMidRunCheckpoint(run);
          }
        }
      },

      onHudSync: () => {
        setHudTick((n) => (n + 1) % 1000000);
      },

      onSlowFramesDetected: () => {
        maybeAutoEnableLowVfx('slow', showBattleToastRef.current);
      },

      onFatalError: (err, where) => {
        const run = useGameStore.getState().activeRun;
        if (run) noteCheckpointCrash(run.turnsPlayed);
        setFatalError(
          err instanceof Error ? err : new Error(`battle ${where} failed: ${String(err)}`),
        );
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

    const curSave = useGameStore.getState().save;
    const initLowVfx = Boolean(curSave.lowVfxMode);
    const renderer = new DungeonStageRenderer(host, bridge, useGameStore.getState().activeRun, {
      lowVfxMode: initLowVfx,
    });
    renderer.setLowVfxMode(initLowVfx);
    renderer.setVisualPreferences({
      showDamageNumbers: curSave.showDamageNumbers ?? true,
      reducedScreenShake: Boolean(curSave.reducedScreenShake),
      lowVfxMode: initLowVfx,
    });
    rendererRef.current = renderer;

    return () => {
      if (xpPulseTimerRef.current !== null) window.clearTimeout(xpPulseTimerRef.current);
      if (goldPulseTimerRef.current !== null) window.clearTimeout(goldPulseTimerRef.current);
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
      if (ultCutInTimerRef.current !== null) window.clearTimeout(ultCutInTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (firstPropTimerRef.current !== null) window.clearTimeout(firstPropTimerRef.current);
      renderer.destroy();
      rendererRef.current = null;
    };
  }, [advanceTutorial, saveMidRunCheckpoint]);

  // Sync activeRun & visual preferences into DungeonStageRenderer
  useEffect(() => {
    rendererRef.current?.setState(activeRun);
  }, [activeRun, runInstanceId]);

  useEffect(() => {
    rendererRef.current?.setLowVfxMode(lowVfxMode);
    rendererRef.current?.setVisualPreferences({
      showDamageNumbers: save.showDamageNumbers ?? true,
      reducedScreenShake: Boolean(save.reducedScreenShake),
      lowVfxMode,
    });
  }, [save.showDamageNumbers, save.reducedScreenShake, lowVfxMode]);

  // v7.1: freeze the stage while a full-screen overlay covers it (after its entry animation)
  const stageCovered =
    !!activeRun &&
    (isPaused ||
      activeRun.phase === 'skill_picker' ||
      (activeRun.phase === 'aiming' && hasBlockingChoice(activeRun)));
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    if (!stageCovered) {
      renderer.setRenderPaused(false);
      return;
    }
    const t = window.setTimeout(() => renderer.setRenderPaused(true), 450);
    return () => window.clearTimeout(t);
  }, [stageCovered]);

  if (!activeRun) {
    return null;
  }

  const phase = activeRun.phase;
  const pendingLevelUps = activeRun.pendingLevelUps ?? 0;
  const isEndlessMode = activeRun.mode === 'endless_tower';
  const isDailyBountyMode = activeRun.mode === 'daily_bounty';
  const modifierId = activeRun.modifierId ?? 'none';
  const modifierMeta = MODIFIER_META[modifierId];
  const chilledPenalty = activeRun.chilledBallPenalty ?? 0;
  const effectiveBallCount =
    chilledPenalty > 0 && activeRun.ballDeck.length > 2
      ? Math.max(2, activeRun.ballDeck.length - chilledPenalty)
      : activeRun.ballDeck.length;
  const effectiveChilledLoss = Math.max(0, activeRun.ballDeck.length - effectiveBallCount);
  const tacticalStepsLeft = Math.max(0, activeRun.tacticalStepsLeft ?? 0);
  const showTacticalSteps = activeRun.phase === 'aiming' && tacticalStepsLeft > 0;
  const canStepLeft = showTacticalSteps && activeRun.heroX > BOARD.left + 45 + 1e-4;
  const canStepRight = showTacticalSteps && activeRun.heroX < BOARD.right - 45 - 1e-4;

  const activeMageId: MageHeroId =
    activeRun.activeMageId ?? save.activeMageId ?? 'arcane_apprentice';
  const mageMeta = MAGE_HERO_META[activeMageId] ?? MAGE_HERO_META.arcane_apprentice;
  const chapterCfg = getChapterById(activeRun.chapterId);
  const currentWaveKey = `${runInstanceId}_${activeRun.mode}_${activeRun.chapterId}_${activeRun.wave}`;
  if (waveTurnStartRef.current.waveKey !== currentWaveKey) {
    waveTurnStartRef.current = {
      waveKey: currentWaveKey,
      startTurns: activeRun.wave === 1 ? 0 : activeRun.turnsPlayed,
    };
  }
  const turnsOnCurrentWave = Math.max(
    0,
    activeRun.turnsPlayed - waveTurnStartRef.current.startTurns,
  );
  const handcraftedBlueprint =
    activeRun.mode === 'campaign'
      ? getHandcraftedWaveBlueprint(
          activeRun.chapterId,
          chapterCfg.stageIndexInRealm,
          activeRun.realmId ?? chapterCfg.realmId,
          activeRun.wave,
          activeRun.maxWaves,
          chapterCfg.bossKind,
          chapterCfg.bossName,
        )
      : null;
  const isBlueprintHintStillRelevant = (() => {
    const hint = handcraftedBlueprint?.hintText;
    if (!hint) return false;
    if (handcraftedBlueprint.props && handcraftedBlueprint.props.length > 0) {
      const requiredPropKinds = new Set(handcraftedBlueprint.props.map((p) => p.kind));
      for (const kind of requiredPropKinds) {
        if (!activeRun.props.some((p) => p.kind === kind && p.hp > 0)) {
          return false;
        }
      }
    }
    if (
      hint.includes('韧性条') &&
      !activeRun.monsters.some((m) => m.hp > 0 && (m.breakMax ?? 0) > 0)
    ) {
      return false;
    }
    return true;
  })();

  const tacticalWaveHint =
    activeRun.mode === 'campaign' &&
    activeRun.phase === 'aiming' &&
    !hasBlockingChoice(activeRun) &&
    isBlueprintHintStillRelevant
      ? (handcraftedBlueprint?.hintText ?? null)
      : null;
  const isCh1WaveHintUrgent = activeRun.chapterId === 1 && turnsOnCurrentWave >= 2;
  const isBoardAimTutorialActive =
    activeRun.mode === 'campaign' &&
    activeRun.chapterId === 1 &&
    activeRun.phase === 'aiming' &&
    !settingsOpen &&
    !codexOpen &&
    !quickInspectEntryId &&
    ((save.tutorialStep === 'step1_drag_aim' && activeRun.wave === 1) ||
      (save.tutorialStep === 'step2_bomb_bat' && activeRun.wave === 2) ||
      (save.tutorialStep === 'step3_sniper_warning' && activeRun.wave >= 3));

  const unlockedMageCount = Object.values(save.mages ?? {}).filter((m) => m?.unlocked).length;
  const showSchoolAffinity = save.unlockedChapter >= 4 || unlockedMageCount > 1;
  const liveBoss = activeRun.monsters.find((m) => m.isBoss || m.isMiniBoss) ?? null;
  const fallbackBossKind =
    activeRun.mode === 'daily_bounty' && activeRun.dailyBountyId
      ? getDailyBountyById(activeRun.dailyBountyId).bossKind
      : chapterCfg.bossKind;
  const targetBossKind = liveBoss ? liveBoss.kind : fallbackBossKind;
  const isSchoolCountering =
    showSchoolAffinity && computeMageSchoolVsBossMultiplier(activeMageId, targetBossKind) > 1;

  const manaCharge = Math.max(0, Math.min(200, activeRun.manaCharge ?? 0));
  const manaReady =
    manaCharge >= 100 &&
    (activeRun.phase === 'aiming' || activeRun.phase === 'shooting') &&
    !hasBlockingChoice(activeRun);
  const isOvercharged = manaCharge >= 200;

  const evadeCharges = activeRun.evadeCharges ?? 0;
  const runRelics = activeRun.runRelics ?? [];

  const threat = computeIncomingThreat(activeRun);
  const hpMax = Math.max(1, activeRun.heroMaxHp);
  const currentHpPct = Math.max(0, Math.min(100, (activeRun.heroHp / hpMax) * 100));
  const predictedLoss = Math.min(activeRun.heroHp, threat.afterShieldHpLoss);
  const safeHpPct = Math.max(0, Math.min(100, ((activeRun.heroHp - predictedLoss) / hpMax) * 100));
  const ghostThreatPct = Math.max(0, currentHpPct - safeHpPct);
  const shieldPct = Math.max(0, Math.min(100, (activeRun.heroShield / hpMax) * 100));

  const xpPct = Math.max(0, Math.min(100, (activeRun.xp / Math.max(1, activeRun.xpToNext)) * 100));
  const wavePct = isEndlessMode
    ? ((((activeRun.wave - 1) % 5) + 1) / 5) * 100
    : Math.max(0, Math.min(100, (activeRun.wave / Math.max(1, activeRun.maxWaves)) * 100));

  const allSpecialBallIcons = activeRun.ballDeck
    .filter((k) => k !== 'normal')
    .map((k) => BALL_BADGE_ICONS[k]);
  const maxVisibleSpecialIcons = showTacticalSteps
    ? 0
    : effectiveChilledLoss > 0
      ? 0
      : effectiveBallCount >= 10
        ? 1
        : 2;
  const specialBallIcons = allSpecialBallIcons.slice(0, maxVisibleSpecialIcons);
  const extraSpecialBallCount = Math.max(0, allSpecialBallIcons.length - specialBallIcons.length);
  const isUserFastSpeed = (activeRun.userSpeedScale ?? 1) >= 2;
  const endlessCurses = isEndlessMode ? getEndlessCurses(activeRun.wave) : [];
  const hasTopTacticalChips =
    runRelics.length > 0 ||
    showSchoolAffinity ||
    modifierId !== 'none' ||
    evadeCharges > 0 ||
    endlessCurses.length > 0;

  const handleTacticalStep = (dir: -1 | 1) => {
    if (hasBlockingChoice(activeRun) || isPausedRef.current) return;
    const moved = triggerTacticalStep(dir);
    if (!moved) return;
    soundDirector.unlock();
    soundDirector.playBallCast();
    setHudTick((n) => n + 1);
  };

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

    soundDirector.playMageUltimate();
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
    }, 950);

    saveMidRunCheckpoint(activeRun);
    setHudTick((n) => n + 1);
  };

  const handleResolveEventChoice = (choiceId: string, rewardText: string) => {
    const ok = resolveArcaneEventChoice(activeRun, choiceId);
    if (!ok) return;
    soundDirector.playStarStamp(2);
    const runWithToast = activeRun as CombatRunState & { lastArcaneEventToast?: string };
    const customToast = runWithToast.lastArcaneEventToast;
    runWithToast.lastArcaneEventToast = undefined;
    showBattleToast(customToast || `⚒️ 奇遇生效：${rewardText}`);
    saveMidRunCheckpoint(activeRun);
    setHudTick((n) => n + 1);
  };

  const handlePickRelic = (relicId: RunRelicId) => {
    const ok = resolveRunRelicChoice(activeRun, relicId);
    if (!ok) return;
    soundDirector.playStarStamp(3);
    saveMidRunCheckpoint(activeRun);
    setHudTick((n) => n + 1);
  };

  const handlePickSkill = (skillId: string) => {
    soundDirector.playButtonUp();
    soundDirector.playStarStamp(2);
    applySkillChoice(activeRun, skillId);
    if (save.tutorialStep === 'step4_skill_pick') {
      const hasGearAction = countMergeableTriplets(save) > 0 || countAffordableUpgrades(save) > 0;
      advanceTutorial(hasGearAction ? 'step5_gear_upgrade' : 'completed');
    }
    saveMidRunCheckpoint(activeRun);
    setHudTick((n) => n + 1);
  };

  // Boss Break Gauge state for live Boss Break Feedback Banner
  const showBossBreakStrip =
    liveBoss !== null && ((liveBoss.breakMax ?? 0) > 0 || (liveBoss.bossStunnedTurns ?? 0) > 0);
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
      className="safe-shell relative flex h-full w-full flex-col justify-between gap-0.5 overflow-hidden bg-[#090c18]"
    >
      {/* Floating Tactical Toast (Positioned cleanly below 2-row Top HUD!) */}
      {battleToast && (
        <div className="pointer-events-none fixed inset-x-4 top-[calc(var(--safe-inset-top)_+_92px)] z-[90] flex justify-center">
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
      <header className="z-20 flex shrink-0 flex-col gap-0.5">
        <div className="flex items-center justify-between gap-1">
          {/* Wave Bar: Endless Tower, Daily Bounty, OR Campaign Mode */}
          <div
            data-testid="battle-wave-card"
            className="flex min-w-[100px] flex-1 flex-col justify-center overflow-hidden rounded-2xl border-2 border-[#100c20] bg-[#161d34]/95 px-2 py-1 shadow-[0_3px_0_#0a0d1a]"
          >
            <div className="mb-0.5 flex min-w-0 items-center justify-between gap-1 text-[11px]">
              {isEndlessMode ? (
                <>
                  <span className="inline-flex min-w-0 items-center gap-0.5">
                    <span className="sc-emoji shrink-0 text-[10.5px]">🗼</span>
                    <span className="sc-pill-stroke truncate whitespace-nowrap text-[10.5px] text-fuchsia-200">
                      无尽 {activeRun.wave}层
                    </span>
                  </span>
                  <span className="sc-pill-stroke shrink-0 whitespace-nowrap text-[9.5px] text-amber-200">
                    纪录 {Math.max(save.endlessBestWave, Math.max(0, activeRun.wave - 1))}层
                  </span>
                </>
              ) : isDailyBountyMode ? (
                <>
                  <span
                    data-testid="hud-daily-bounty-badge"
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-amber-300/70 bg-gradient-to-r from-[#78350f]/85 to-[#4c1d95]/85 px-1.5 py-0 text-[10.5px]"
                  >
                    <span className="sc-pill-stroke text-amber-200">
                      {renderEmojiSafeText(`👑 悬赏 W${activeRun.wave}/${activeRun.maxWaves}`)}
                    </span>
                  </span>
                  <span className="sc-pill-stroke min-w-0 truncate whitespace-nowrap text-[10px] text-amber-100">
                    {activeRun.chapterName}
                  </span>
                </>
              ) : (
                <>
                  <span className="sc-pill-stroke shrink-0 whitespace-nowrap text-amber-200">
                    波次 {activeRun.wave}/{activeRun.maxWaves}
                  </span>
                  <span className="sc-pill-stroke min-w-0 truncate whitespace-nowrap text-[10px] text-slate-300">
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
                    : isDailyBountyMode
                      ? 'bg-gradient-to-r from-[#f59e0b] via-[#fb7185] to-[#fde047]'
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
            className={`flex min-h-[40px] shrink-0 items-center gap-0.5 whitespace-nowrap rounded-2xl border-2 border-[#100c20] bg-gradient-to-b from-[#2b3556] to-[#171d33] px-1.5 py-0.5 shadow-[0_3px_0_#0a0d1a] ${
              goldPulse ? 'brightness-125 ring-2 ring-amber-300' : ''
            }`}
          >
            <CoinIcon size={15} />
            <span className="sc-text-stroke text-[11px] text-amber-300">
              {activeRun.goldCollected}
            </span>
            {(activeRun.crystalsCollected ?? 0) > 0 && (
              <>
                <CrystalIcon size={13} />
                <span className="sc-text-stroke text-[11px] text-fuchsia-300">
                  {activeRun.crystalsCollected}
                </span>
              </>
            )}
          </div>

          {/* 1x / 2x Speed Button (44x44px) */}
          <JuicyButton
            data-testid="battle-speed-btn"
            variant={isUserFastSpeed ? 'gold' : 'slate'}
            size="icon"
            onClick={handleToggleSpeed}
            className="sc-btn-icon-44 shrink-0"
            faceClassName="min-h-[39px]! px-1.5! py-1! gap-0.5"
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

          {/* Early Recall Button (Visible during shooting, 44x44px) */}
          {activeRun.phase === 'shooting' && (
            <JuicyButton
              data-testid="battle-recall-btn"
              variant="crimson"
              size="icon"
              onClick={handleEarlyRecall}
              className="sc-btn-icon-44 shrink-0"
              faceClassName="min-h-[39px]! px-1.5! py-1! gap-0.5"
              labelClassName="text-[11px] whitespace-nowrap"
            >
              收球
            </JuicyButton>
          )}

          {/* Pause Button (44x44px) */}
          <JuicyButton
            data-testid="battle-pause-btn"
            variant="slate"
            size="icon"
            aria-label="暂停游戏"
            onClick={() => setIsPaused(true)}
            className="sc-btn-icon-44 shrink-0"
            faceClassName="min-h-[39px]! px-1.5! py-1! gap-0.5"
          >
            <PauseIcon size={18} />
          </JuicyButton>
        </div>

        {/* Row 2: XP Level Bar + Top Tactical Strip & Run Relics Bar (hud-run-relics) */}
        <div className="flex items-center gap-1.5">
          <div
            data-testid="battle-xp-bar"
            style={{
              transform: xpPulse ? 'scale(1.12)' : 'scale(1)',
              transition: 'transform 190ms var(--spring-juicy)',
            }}
            className={`flex min-w-[88px] flex-1 max-w-[136px] items-center gap-1 rounded-full border-2 border-[#100c20] bg-[#131a30]/95 px-2 py-0.5 shadow-[0_2px_0_#090c18] ${
              xpPulse ? 'brightness-135 ring-2 ring-cyan-300' : ''
            }`}
          >
            <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap text-[10.5px]">
              <span className="sc-emoji text-[10.5px]">💠</span>
              <span className="sc-pill-stroke text-cyan-300">Lv.{activeRun.level}</span>
            </span>
            <div className="h-2 min-w-[24px] flex-1 overflow-hidden rounded-full bg-[#090d1b]">
              <div
                style={{ width: `${xpPct}%` }}
                className="h-full rounded-full bg-gradient-to-r from-[#06b6d4] via-[#38bdf8] to-[#a5f3fc] transition-all duration-200"
              />
            </div>
          </div>

          {/* Top Tactical Strip & Run Relics Bar */}
          <div
            data-testid="hud-run-relics"
            className={`-my-2 ml-auto flex min-w-0 items-center gap-1 overflow-x-auto py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
              hasTopTacticalChips ? '' : 'hidden'
            }`}
          >
            {/* Shadow Evade Charges Pill (Pinned first so active survival buff never clips off-screen) */}
            {evadeCharges > 0 && (
              <span
                data-testid="battle-evade-pill"
                className="inline-flex min-h-[30px] shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full border-2 border-purple-300/75 bg-purple-900/90 px-1.5 py-0.5 text-[9.5px] shadow-[0_2px_0_#090c18]"
              >
                <span className="sc-emoji text-[10px]">🌙</span>
                <span className="sc-pill-stroke text-purple-100">
                  {runRelics.length >= 2 ? `×${evadeCharges}` : `闪避×${evadeCharges}`}
                </span>
              </span>
            )}

            {/* Collected In-Run Relics Clickable Icon Pills (>=44x44px hit target via pseudo-inset) */}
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
                  className="relative inline-flex min-h-[30px] min-w-[34px] shrink-0 cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-full border-2 border-amber-300/80 bg-gradient-to-b from-[#3b215d] to-[#1d1135] px-1.5 py-0.5 text-[11px] shadow-[0_2px_0_#090c18] after:absolute after:-inset-x-1.5 after:-inset-y-2.5 after:content-[''] active:scale-95"
                >
                  <span className="sc-emoji text-xs leading-none">{rMeta.icon}</span>
                </button>
              );
            })}

            {/* Active Mage School Pill (Gated until Ch.4+ or multiple mages unlocked; compact when 2+ relics) */}
            {showSchoolAffinity && (
              <button
                type="button"
                data-testid="battle-mage-school-pill"
                title={mageMeta.schoolLabel}
                onClick={() => openQuickInspect(`mage:${activeMageId}`)}
                className="relative inline-flex min-h-[30px] min-w-[36px] shrink-0 cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-full border-2 border-[#100c20] bg-gradient-to-b from-[#232f58] to-[#141c38] px-1.5 py-0.5 text-[9.5px] shadow-[0_2px_0_#090c18] after:absolute after:-inset-x-1.5 after:-inset-y-2.5 after:content-[''] active:scale-95"
              >
                <span className="sc-emoji text-[10px]">{mageMeta.schoolBadgeIcon}</span>
                {runRelics.length < 2 && (
                  <span className="sc-pill-stroke text-cyan-200">{mageMeta.schoolLabel}</span>
                )}
                {isSchoolCountering && (
                  <span
                    data-testid="hud-school-affinity"
                    className="sc-pill-stroke ml-0.5 text-[9px] text-amber-300"
                  >
                    {activeRun.mode === 'daily_bounty' ? '1.45×' : '1.25×'}
                  </span>
                )}
              </button>
            )}

            {(endlessCurses.length > 0 || modifierId !== 'none') && (
              <div className="flex shrink-0 items-center gap-1">
                {endlessCurses.length > 0 && (
                  <button
                    type="button"
                    data-testid="battle-endless-curse-badge"
                    onClick={() => openQuickInspect('rule:endless_curse')}
                    title={endlessCurses.map((c) => `${c.name}：${c.desc}`).join('；')}
                    className="relative inline-flex min-h-[30px] min-w-[36px] shrink-0 cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-full border-2 border-[#100c20] bg-gradient-to-r from-rose-900/95 to-purple-900/95 px-1.5 py-0.5 text-[9.5px] text-rose-100 shadow-[0_2px_0_#090c18] after:absolute after:-inset-x-1.5 after:-inset-y-2.5 after:content-[''] active:scale-95"
                  >
                    <span className="sc-emoji text-[10px]">☠️</span>
                    <span className="sc-pill-stroke">诅咒×{endlessCurses.length}</span>
                  </button>
                )}
                {modifierId !== 'none' && (
                  <button
                    type="button"
                    data-testid="battle-modifier-badge"
                    onClick={() => openQuickInspect(`modifier:${modifierId}`)}
                    title={`${modifierMeta.name}：${modifierMeta.descChip}`}
                    className={`relative inline-flex min-h-[30px] min-w-[36px] shrink-0 cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-full border-2 border-[#100c20] px-1.5 py-0.5 text-[9.5px] shadow-[0_2px_0_#090c18] after:absolute after:-inset-x-1.5 after:-inset-y-2.5 after:content-[''] active:scale-95 ${modifierMeta.colorClass}`}
                  >
                    <span className="sc-emoji text-[10px]">{modifierMeta.icon}</span>
                    <span className="sc-pill-stroke">
                      {runRelics.length >= 2 || endlessCurses.length > 0
                        ? modifierMeta.name.slice(0, 2)
                        : modifierMeta.name}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ====================================================================
          SLIM TACTICAL & TUTORIAL SKIP STRIP ABOVE STAGE (0px when inactive; NEVER occludes canvas!)
         ==================================================================== */}
      {(tacticalWaveHint || (showBossBreakStrip && liveBoss) || isBoardAimTutorialActive) && (
        <div className="z-20 flex shrink-0 flex-col gap-0.5 py-0.5">
          {tacticalWaveHint && (
            <div
              data-testid="tactical-wave-hint"
              className={`pointer-events-none flex items-center justify-center transition-opacity duration-150 ${
                isAimingDrag ? 'opacity-45' : 'opacity-100'
              }`}
            >
              <div
                className={`inline-flex max-w-full items-center gap-1 rounded-full border-2 px-2.5 py-0.5 text-center shadow-[0_2px_8px_rgba(0,0,0,0.65)] ${
                  isCh1WaveHintUrgent
                    ? 'animate-pulse border-amber-300 bg-gradient-to-r from-[#78350f]/95 via-[#b45309]/95 to-[#78350f]/95 ring-1 ring-amber-300/80'
                    : 'border-cyan-300/70 bg-[#0d152b]/92'
                }`}
              >
                <span className="sc-emoji shrink-0 text-[11px] leading-none">💡</span>
                <span
                  className={`sc-pill-stroke text-[10.5px] leading-tight break-keep ${
                    isCh1WaveHintUrgent ? 'text-amber-100' : 'text-cyan-100'
                  }`}
                >
                  {tacticalWaveHint}
                </span>
              </div>
            </div>
          )}

          {showBossBreakStrip && liveBoss && (
            <div
              data-testid="hud-boss-break-bar"
              className="pointer-events-none flex items-center justify-center"
            >
              {(liveBoss.bossStunnedTurns ?? 0) > 0 ? (
                <div className="animate-badge-pip inline-flex items-center gap-1 whitespace-nowrap rounded-full border-2 border-amber-300 bg-gradient-to-r from-rose-600 via-amber-500 to-rose-600 px-3 py-0.5 text-[10px] shadow-md">
                  <span className="sc-emoji text-xs">💥</span>
                  <span className="sc-pill-stroke text-white">
                    破防瘫痪 {liveBoss.bossStunnedTurns}回 · 承伤
                    {activeRun.runRelics?.includes('relic_breaker_hammer') ? '205%' : '175%'}!
                  </span>
                </div>
              ) : (
                <div className="inline-flex w-full max-w-[320px] items-center gap-2 rounded-full border-2 border-[#120c22] bg-[#0e1428]/95 px-2.5 py-0.5 shadow-md">
                  <span className="inline-flex shrink-0 items-center gap-0.5 text-[9.5px] whitespace-nowrap">
                    <span className="sc-emoji text-[10px]">🔨</span>
                    <span className="sc-pill-stroke text-cyan-200">星辰韧性</span>
                  </span>
                  <div className="h-2 min-w-[64px] flex-1 overflow-hidden rounded-full bg-[#070a14]">
                    <div
                      style={{ width: `${bossBreakPct}%` }}
                      className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] via-[#fde047] to-[#f59e0b] transition-all duration-200"
                    />
                  </div>
                  {liveBoss.phase2Triggered ? (
                    <span className="sc-pill-stroke inline-flex shrink-0 items-center gap-0.5 text-[9.5px] whitespace-nowrap text-rose-300">
                      <span className="sc-emoji text-[10px]">🔥</span>
                      <span>二阶段狂怒</span>
                    </span>
                  ) : (
                    <span className="sc-pill-stroke shrink-0 text-[9.5px] whitespace-nowrap text-amber-200">
                      {Math.ceil(liveBoss.breakGauge ?? 0)}/{liveBoss.breakMax}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {isBoardAimTutorialActive && (
            <div
              data-testid="tutorial-skip-slot"
              className="h-[50px] w-full shrink-0"
              aria-hidden="true"
            />
          )}
        </div>
      )}

      {/* ====================================================================
          CENTER PIXIJS STAGE HOST (100% Unobstructed from row 0 to heroY!)
         ==================================================================== */}
      <main className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-2xl border-2 border-[#1f2642] bg-[#141022] px-1 py-0.5 shadow-[inset_0_0_24px_rgba(0,0,0,0.85)]">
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

        {/* First-Encounter Prop 4.5s Non-Blocking Clickable Banner Toast (Tap -> QuickInspect) */}
        {firstPropBanner && !ultCutIn && !waveBanner && !blockingChoiceActive && (
          <button
            key={firstPropBanner.id}
            type="button"
            data-testid="first-prop-banner-toast"
            onClick={() => {
              soundDirector.playButtonUp();
              setFirstPropBanner(null);
              openQuickInspect(firstPropBanner.entryId);
            }}
            className="animate-ribbon-slam absolute inset-x-3 top-2.5 z-30 flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-2xl border-2 border-cyan-300/85 bg-[#0f172e]/95 px-3 py-1.5 text-left shadow-[0_8px_22px_rgba(0,0,0,0.85)] active:scale-97"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className="sc-emoji shrink-0 text-lg">{firstPropBanner.icon}</span>
              <div className="flex min-w-0 flex-col leading-tight">
                <span className="sc-pill-stroke truncate text-xs text-amber-200">
                  初遇机关 · {firstPropBanner.title}
                </span>
                <span className="truncate text-[10px] font-bold text-cyan-100">
                  {renderEmojiSafeText(firstPropBanner.summary)}
                </span>
              </div>
            </div>
            <span className="sc-pill-stroke shrink-0 whitespace-nowrap rounded-full border border-sky-300/70 bg-sky-800/90 px-2 py-0.5 text-[9.5px] text-white">
              详情 ?
            </span>
          </button>
        )}

        {/* Combo Counter Badge */}
        {activeRun.phase === 'shooting' && activeRun.combo >= 4 && (
          <div className="pointer-events-none absolute top-3 left-3 z-20 inline-flex items-center gap-1 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-gradient-to-r from-[#f97316] to-[#facc15] px-3 py-0.5 shadow-md">
            <span className="sc-emoji text-sm">🔥</span>
            <span className="sc-text-stroke text-sm text-white">{activeRun.combo} 连击!</span>
          </div>
        )}

        {/* 950ms Non-Occluding Playable Mage Ultimate Cut-In Banner (top-[16%] leaves Row 6-7 & Aiming 100% clear!) */}
        {ultCutIn && (
          <div
            key={ultCutIn.id}
            data-testid="ultimate-cutin-banner"
            className={`animate-wave-warning pointer-events-none absolute inset-x-2 top-[16%] z-35 overflow-hidden rounded-2xl border-[3px] p-2 shadow-[0_0_32px_rgba(56,189,248,0.75)] ${
              ultCutIn.isOvercharged
                ? 'border-amber-300 bg-gradient-to-r from-[#2e1065]/95 via-[#7c2d12]/95 to-[#4c1d95]/95 shadow-[0_0_38px_rgba(250,204,21,0.85)]'
                : 'border-cyan-300 bg-gradient-to-r from-[#0f172a]/95 via-[#1e2958]/95 to-[#2e1065]/95'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <div
                style={{ borderColor: ultCutIn.themeColorHex }}
                className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 bg-[#0b1022]/90 p-0.5 shadow-lg"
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
                <span className="sc-title-stroke mt-0.5 inline-flex items-center gap-1 truncate text-lg text-amber-200">
                  <span className="sc-emoji">{ultCutIn.ultIcon}</span>
                  <span className="truncate">{ultCutIn.ultName}</span>
                </span>
                <span className="sc-pill-stroke inline-flex items-center gap-1 text-[10.5px] text-cyan-100">
                  <span className="sc-emoji">{ultCutIn.schoolIcon}</span>
                  <span className="truncate">{ultCutIn.mageName}</span>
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
      <footer className="z-20 flex shrink-0 flex-col gap-1 pt-0">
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
                  <span className="sc-pill-stroke text-cyan-100">+{activeRun.heroShield}</span>
                </span>
              )}
            </div>

            {threat.afterShieldHpLoss > 0 && (
              <span
                data-testid={threat.isLethal ? 'lethal-threat-pill' : 'incoming-threat-pill'}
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

        {/* Clean Single-Row Tactical Action Dock (ZERO extra vertical bar height!):
            [🔮弹仓与构筑] + [◀ 闪步 / 闪步·N ▶ when aiming & stepsLeft > 0] + [🌟专属法师奥义 0..200%] */}
        <div className="flex items-center gap-1">
          {/* Slot 1: Clickable Live Ball Deck & Build Drawer Trigger */}
          <button
            type="button"
            data-testid="ball-deck-badge"
            onClick={() => setIsDeckDrawerOpen(true)}
            className={`flex min-h-[54px] shrink-0 cursor-pointer items-center justify-between gap-1 overflow-hidden rounded-2xl border-2 border-[#100c20] bg-[#161e35] py-1 shadow-[0_4px_0_#0a0d1a] active:translate-y-0.5 ${
              showTacticalSteps ? 'px-1.5' : 'w-[41%] min-w-0 px-2'
            }`}
          >
            <div className="flex items-center gap-0.5 whitespace-nowrap">
              <span className="sc-emoji text-sm leading-none">🔮</span>
              <span className="sc-text-stroke text-sm text-sky-200">×{effectiveBallCount}</span>
              {effectiveChilledLoss > 0 && (
                <span
                  data-testid="chilled-ball-tag"
                  className="inline-flex items-center whitespace-nowrap rounded-full border border-cyan-300/80 bg-sky-800/95 px-1 py-0.5 text-[9px] leading-none"
                >
                  <span className="sc-pill-stroke text-cyan-100">-{effectiveChilledLoss}</span>
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-0.5 whitespace-nowrap text-xs">
              {!showTacticalSteps &&
                specialBallIcons.map((ic, idx) => (
                  <span key={idx} className="sc-emoji">
                    {ic}
                  </span>
                ))}
              {!showTacticalSteps && extraSpecialBallCount > 0 ? (
                <span className="sc-pill-stroke rounded bg-black/55 px-1 py-0.5 text-[9.5px] leading-none text-amber-200">
                  +{extraSpecialBallCount} 构筑▾
                </span>
              ) : showTacticalSteps && (effectiveChilledLoss > 0 || effectiveBallCount >= 10) ? (
                <span className="sc-pill-stroke text-[10px] leading-none text-amber-200">▾</span>
              ) : (
                <span className="sc-pill-stroke text-[10.5px] leading-none text-amber-200">
                  构筑▾
                </span>
              )}
            </div>
          </button>

          {/* Tactical Step Controls (Visible during aiming when tacticalStepsLeft > 0; >= 44x54px each) */}
          {showTacticalSteps && (
            <>
              <JuicyButton
                data-testid="btn-tactical-step-left"
                variant="purple"
                size="icon"
                disabled={!canStepLeft}
                aria-label="向左战术闪步"
                onClick={() => handleTacticalStep(-1)}
                className="min-h-[54px] !w-[44px] min-w-[44px] shrink-0"
                faceClassName="!min-w-0 !px-1 py-1 whitespace-nowrap"
                labelClassName="gap-0.5 text-[10.5px] whitespace-nowrap"
              >
                <span>◀闪</span>
              </JuicyButton>
              <JuicyButton
                data-testid="btn-tactical-step-right"
                variant="purple"
                size="icon"
                disabled={!canStepRight}
                aria-label="向右战术闪步"
                onClick={() => handleTacticalStep(1)}
                className="min-h-[54px] !w-[48px] min-w-[48px] shrink-0"
                faceClassName="!min-w-0 !px-1 py-1 whitespace-nowrap"
                labelClassName="gap-0.5 text-[10.5px] whitespace-nowrap"
              >
                <span>闪·{tacticalStepsLeft}▶</span>
              </JuicyButton>
            </>
          )}

          {/* Slot 2: Unified Playable Mage Ultimate Button (0%..100%..200%) */}
          <JuicyButton
            data-testid="btn-cast-nova"
            variant={isOvercharged ? 'gold' : manaReady ? 'blue' : 'slate'}
            size="md"
            onClick={handleCastNova}
            className={`min-h-[54px] min-w-0 flex-1 ${
              isOvercharged && manaReady
                ? 'rounded-2xl ring-2 ring-amber-300 shadow-[0_0_20px_rgba(250,204,21,0.72)]'
                : manaReady
                  ? 'rounded-2xl ring-2 ring-cyan-300 shadow-[0_0_16px_rgba(56,189,248,0.55)]'
                  : ''
            }`}
            faceClassName="skill-card-sheen relative justify-between overflow-hidden !px-2 py-1 whitespace-nowrap"
            labelClassName="w-full min-w-0 justify-between gap-1 text-xs whitespace-nowrap"
          >
            <div className="flex min-w-0 flex-col items-start leading-tight">
              <span className="inline-flex max-w-full items-center gap-0.5">
                <span className="sc-emoji shrink-0 text-[13px] leading-none">
                  {mageMeta.ultIcon}
                </span>
                <span data-testid="ult-btn-title" className="truncate text-[11px]">
                  {mageMeta.ultName}
                </span>
              </span>
              <span
                className={`max-w-full truncate text-[9px] font-black ${
                  isOvercharged ? 'text-rose-100' : manaReady ? 'text-amber-200' : 'text-slate-300'
                }`}
              >
                {isOvercharged ? (
                  <span className="inline-flex items-center gap-0.5">
                    <span className="sc-emoji">⚡</span>
                    <span>{showTacticalSteps ? '200%超载!' : '200%超载解放!'}</span>
                  </span>
                ) : manaReady ? (
                  showTacticalSteps ? (
                    '点击释放'
                  ) : (
                    '奥义就绪 · 点击释放'
                  )
                ) : showTacticalSteps ? (
                  '满100%释放'
                ) : (
                  '满100%释放 · 200%超载'
                )}
              </span>
            </div>

            <span
              className={`shrink-0 rounded-full border border-[#120c22] px-1.5 py-0.5 text-[10.5px] leading-none ${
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

      {/* Extracted Modular Overlays: Deck Drawer & Pause, Workshop, Skill Picker, End Modals */}
      <BattlePauseAndDrawer
        activeRun={activeRun}
        save={save}
        activeMageId={activeMageId}
        isPaused={isPaused}
        setIsPaused={setIsPaused}
        isDeckDrawerOpen={isDeckDrawerOpen}
        setIsDeckDrawerOpen={setIsDeckDrawerOpen}
        onOpenCodex={openCodex}
        onOpenSettings={openSettings}
        onOpenQuickInspect={openQuickInspect}
        onRetryBattle={retryCurrentBattle}
        onToggleMute={toggleMute}
        onSaveCheckpoint={saveMidRunCheckpoint}
        onReturnToHome={returnToHome}
      />

      <BattleWorkshopModal
        run={activeRun}
        phase={phase}
        pendingEvent={
          (activeRun.pendingRelicChoices?.length ?? 0) > 0 ? null : activeRun.pendingArcaneEvent
        }
        onResolveChoice={handleResolveEventChoice}
        onInspectEntry={openQuickInspect}
      />

      <BattleRelicPickerModal
        phase={phase}
        offer={activeRun.pendingRelicChoices?.[0]}
        queuedCount={activeRun.pendingRelicChoices?.length ?? 0}
        ownedCount={activeRun.runRelics.length}
        maxCount={getRunRelicCap(activeRun)}
        onPick={handlePickRelic}
        onInspectEntry={openQuickInspect}
      />

      <BattleSkillPickerModal
        phase={phase}
        pendingLevelUps={pendingLevelUps}
        runInstanceId={runInstanceId}
        ownedSkills={activeRun.ownedSkills}
        ballDeck={activeRun.ballDeck}
        ballTiers={activeRun.ballTiers}
        skillChoices={activeRun.skillChoices}
        onApplySkill={handlePickSkill}
        onInspectEntry={openQuickInspect}
      />

      <BattleEndModals
        key={runInstanceId}
        activeRun={activeRun}
        activeMageIdFallback={activeMageId}
        initialEndlessBestWave={save.endlessBestWave}
        settleBattleRun={settleBattleRun}
        onStartNextChapter={startBattle}
        onRetryBattle={retryCurrentBattle}
        onReturnToHome={returnToHome}
      />
    </div>
  );
};

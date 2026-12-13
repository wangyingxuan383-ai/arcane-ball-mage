import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { countClaimableProgress } from '../store/questLogic';
import { getEndlessSkipStartFloor } from '../core/combatEngine';
import { soundDirector } from '../audio/SoundDirector';
import {
  CHAPTER_CONFIGS,
  CHAPTER_WAVE_THEME_META,
  MODIFIER_META,
  PET_META,
  TIER_META,
  computeDailyBountyDifficultyProfile,
  computeHeroTotalStats,
  getChapterById,
  getChapterWaveChestReward,
  getChapterWaveChestThresholds,
  getGearDisplayName,
} from '../core/catalog';
import {
  CHAPTERS_PER_REALM,
  type DailyBountyTier,
  TOTAL_CAMPAIGN_CHAPTERS,
} from '../core/contracts';
import {
  MAGE_HERO_META,
  computeMageSchoolVsBossMultiplier,
  getDailyBountyByDayKey,
  getLocalDayKey,
} from '../core/mageArsenalCatalog';
import {
  checkForAppUpdate,
  getCachedUpdateCheckResult,
  markSilentUpdateCheckDone,
  shouldRunSilentUpdateCheck,
} from '../platform/appUpdater';
import { persistSaveDualLayer } from '../store/savePersistence';
import { getBountyClearRewards } from '../store/mageSummonLogic';
import { getBountyEntry } from '../store/storeSelectorsAndBadges';
import {
  DAILY_BOUNTY_EXTRA_GEM_COST,
  DAILY_BOUNTY_FREE_TICKETS,
  DAILY_BOUNTY_MAX_EXTRA_TICKETS,
  PATROL_MAX_MINUTES,
  PATROL_MIN_CLAIM_MINUTES,
  QUICK_PATROL_DAILY_LIMIT,
  QUICK_PATROL_GEM_COST,
  QUICK_PATROL_MINUTES,
  SWEEP_DAILY_LIMIT,
  SWEEP_FREE_DAILY,
  SWEEP_GEM_COST,
  SWEEP_MIN_STARS,
  buildDefaultMagesRecord,
  computePatrolRewardsForMinutes,
  getClaimableStarMilestones,
  getClaimableWaveChestsCount,
  getCodexNotificationCount,
  getDailyBountyTierUnlockChapter,
  getGearNotificationCount,
  getMageNotificationCount,
  getSummonNotificationCount,
  getTalentAndPetNotificationCount,
  getTotalEarnedStars,
  isDailyBountyTierUnlocked,
  isDailyBountyUnlocked,
  isEndlessTowerUnlocked,
  isMagesTabUnlocked,
  isPatrolUnlocked,
  isPetsUnlocked,
  isSummonTabUnlocked,
  isTalentsTabUnlocked,
  isWaveMilestoneChestClaimable,
  useGameStore,
} from '../store/useGameStore';
import {
  AstralEmberIcon,
  CodexBookIcon,
  CoinIcon,
  CrystalIcon,
  GemIcon,
  NextIcon,
  SettingsGearIcon,
  SoulShardIcon,
  Star3DIcon,
  TicketIcon,
} from './GameIcons';
import { JuicyButton } from './JuicyButton';
import { renderEmojiSafeText } from './emojiText';

const QuestHubModal = lazy(() => import('./QuestHubModal'));
const ChapterMapModal = lazy(() =>
  import('./ChapterMapModal').then((m) => ({ default: m.ChapterMapModal })),
);
const EquipmentSheet = lazy(() =>
  import('./EquipmentSheet').then((m) => ({ default: m.EquipmentSheet })),
);
const MageHeroRosterSheet = lazy(() =>
  import('./MageHeroRosterSheet').then((m) => ({ default: m.MageHeroRosterSheet })),
);
const SummonAltarSheet = lazy(() =>
  import('./SummonAltarSheet').then((m) => ({ default: m.SummonAltarSheet })),
);
const TalentAndPetSheet = lazy(() =>
  import('./TalentAndPetSheet').then((m) => ({ default: m.TalentAndPetSheet })),
);

const SHEET_LOADING_FALLBACK = (
  <div className="flex h-full items-center justify-center text-xs text-slate-400">
    加载中...
  </div>
);

function splitPaceTag(paceTag: string): { emoji: string | null; label: string } {
  if (paceTag.startsWith('🎓')) return { emoji: '🎓', label: paceTag.slice('🎓'.length) };
  if (paceTag.startsWith('⚡')) return { emoji: '⚡', label: paceTag.slice('⚡'.length) };
  if (paceTag.startsWith('💀')) return { emoji: '💀', label: paceTag.slice('💀'.length) };
  if (paceTag.startsWith('👑')) return { emoji: '👑', label: paceTag.slice('👑'.length) };
  if (paceTag.startsWith('🔥')) return { emoji: '🔥', label: paceTag.slice('🔥'.length) };
  if (paceTag.startsWith('🧭')) return { emoji: '🧭', label: paceTag.slice('🧭'.length) };
  if (paceTag.startsWith('⚔️')) return { emoji: '⚔️', label: paceTag.slice('⚔️'.length) };
  return { emoji: null, label: paceTag };
}

function formatCompactResource(n: number): string {
  const safe = Math.max(0, Math.floor(n));
  if (safe < 10_000) return String(safe);
  const unit = safe < 100_000_000 ? 10_000 : 100_000_000;
  const precision = safe < 10 * unit ? 100 : safe < 100 * unit ? 10 : 1;
  // Never round up a balance past a purchase threshold.
  return `${Math.floor(safe / (unit / precision)) / precision}${unit === 10_000 ? '万' : '亿'}`;
}

export const HomeLobby: React.FC = () => {
  const save = useGameStore((s) => s.save);
  const activeTab = useGameStore((s) => s.activeTab);
  const autoSavedRun = useGameStore((s) => s.autoSavedRun);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const selectChapter = useGameStore((s) => s.selectChapter);
  const skipPrologueToChapter2 = useGameStore((s) => s.skipPrologueToChapter2);
  const startBattle = useGameStore((s) => s.startBattle);
  const startEndlessTower = useGameStore((s) => s.startEndlessTower);
  // v7.2: endless skip-ahead (best − 5) toggle
  const [endlessSkipOn, setEndlessSkipOn] = React.useState(false);
  const startDailyBountyBattle = useGameStore((s) => s.startDailyBountyBattle);
  const resumeSavedBattle = useGameStore((s) => s.resumeSavedBattle);
  const claimWaveMilestoneChest = useGameStore((s) => s.claimWaveMilestoneChest);
  const getPatrolRewardPreview = useGameStore((s) => s.getPatrolRewardPreview);
  const claimOfflinePatrol = useGameStore((s) => s.claimOfflinePatrol);
  const claimQuickPatrol = useGameStore((s) => s.claimQuickPatrol);
  const sweepChapter = useGameStore((s) => s.sweepChapter);
  const selectMage = useGameStore((s) => s.selectMage);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const openCodex = useGameStore((s) => s.openCodex);
  const openSettings = useGameStore((s) => s.openSettings);
  const openQuickInspect = useGameStore((s) => s.openQuickInspect);

  const [mageHopping, setMageHopping] = useState(false);
  const [sparkleBurst, setSparkleBurst] = useState(0);
  const [isMapModalOpen, setIsMapModalOpen] = useState(false);
  const [isPatrolModalOpen, setIsPatrolModalOpen] = useState(false);
  const [isBountyModalOpen, setIsBountyModalOpen] = useState(false);
  const [questHubOpen, setQuestHubOpen] = useState(false);
  const [patrolRefreshTick, setPatrolRefreshTick] = useState(0);
  const [lobbyToast, setLobbyToast] = useState<string | null>(null);
  const [hasAppUpdate, setHasAppUpdate] = useState(() =>
    Boolean(getCachedUpdateCheckResult()?.hasUpdate),
  );
  const hopTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Silent background check for newer GitHub Release (throttled to once every 6 hours)
  useEffect(() => {
    if (!shouldRunSilentUpdateCheck()) return;
    let cancelled = false;
    void checkForAppUpdate().then((res) => {
      if (res.ok) markSilentUpdateCheckDone();
      if (!cancelled && res.ok) {
        setHasAppUpdate(res.hasUpdate);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (hopTimerRef.current !== null) window.clearTimeout(hopTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // The lobby can remain mounted overnight. Refresh daily rewards, banners and patrol on resume.
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) setPatrolRefreshTick((n) => n + 1);
    };
    const onNativeVisibility = (ev: Event) => {
      if ((ev as CustomEvent<boolean>).detail) refresh();
    };
    const id = window.setInterval(refresh, isPatrolModalOpen ? 15_000 : 60_000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('arcane-app-visibility', onNativeVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('arcane-app-visibility', onNativeVisibility);
    };
  }, [isPatrolModalOpen]);

  useEffect(() => {
    if (!questHubOpen && !isPatrolModalOpen && !isBountyModalOpen) return;
    const onBack = (ev: Event) => {
      if (ev.defaultPrevented) return;
      const st = useGameStore.getState();
      if (st.quickInspectEntryId || st.settingsOpen || st.codexOpen) return;
      ev.preventDefault();
      if (questHubOpen) {
        setQuestHubOpen(false);
        return;
      }
      if (isPatrolModalOpen) {
        setIsPatrolModalOpen(false);
        return;
      }
      if (isBountyModalOpen) {
        setIsBountyModalOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || ev.defaultPrevented) return;
      const st = useGameStore.getState();
      if (st.quickInspectEntryId || st.settingsOpen || st.codexOpen) return;
      ev.preventDefault();
      if (questHubOpen) {
        setQuestHubOpen(false);
        return;
      }
      if (isPatrolModalOpen) {
        setIsPatrolModalOpen(false);
        return;
      }
      if (isBountyModalOpen) {
        setIsBountyModalOpen(false);
      }
    };
    window.addEventListener('arcane-back-press', onBack);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('arcane-back-press', onBack);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [questHubOpen, isPatrolModalOpen, isBountyModalOpen]);

  const showToast = (msg: string) => {
    setLobbyToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setLobbyToast(null);
    }, 2400);
  };

  const chapter = useMemo(
    () => getChapterById(Math.max(1, save.selectedChapter)),
    [save.selectedChapter],
  );

  const heroStats = useMemo(() => computeHeroTotalStats(save), [save]);
  const gearBadgeCount = useMemo(() => getGearNotificationCount(save), [save]);
  const mageBadgeCount = useMemo(() => getMageNotificationCount(save), [save]);
  const summonBadgeCount = useMemo(() => getSummonNotificationCount(save), [save]);
  const talentBadgeCount = useMemo(() => getTalentAndPetNotificationCount(save), [save]);
  const codexBadgeCount = useMemo(() => getCodexNotificationCount(save), [save]);
  const todayKey = getLocalDayKey();
  const questBadgeCount = useMemo(() => countClaimableProgress(save, todayKey), [save, todayKey]);
  const claimableMilestonesCount = useMemo(
    () => getClaimableStarMilestones(save).length,
    [save],
  );
  const claimableWaveChestsCount = useMemo(
    () => getClaimableWaveChestsCount(save),
    [save],
  );
  const totalStars = useMemo(() => getTotalEarnedStars(save), [save]);
  const realmStars = useMemo(() => {
    const startChap = (chapter.realmId - 1) * CHAPTERS_PER_REALM + 1;
    const endChap = chapter.realmId * CHAPTERS_PER_REALM;
    let sum = 0;
    for (let id = startChap; id <= endChap; id += 1) {
      sum += save.chapterStars[id] ?? 0;
    }
    return sum;
  }, [chapter.realmId, save.chapterStars]);

  // Progressive 5-Tab & Mode Unlock Gates (v7.0 Ch.1 -> Ch.10 roadmap)
  const unlockedMageCount = useMemo(
    () => Object.values(save.mages ?? {}).filter((m) => m?.unlocked).length,
    [save.mages],
  );
  const isMagesUnlocked = isMagesTabUnlocked(save);
  const isSummonUnlocked = isSummonTabUnlocked(save);
  const isTalentsUnlocked = isTalentsTabUnlocked(save);
  const isPatrolReady = isPatrolUnlocked(save);
  const isBountyReady = isDailyBountyUnlocked(save);
  const isEndlessReady = isEndlessTowerUnlocked(save);
  const endlessSkipFloor = getEndlessSkipStartFloor(save.endlessBestWave ?? 0);
  const effectiveEndlessSkip = endlessSkipOn && endlessSkipFloor > 1;
  const isPetsReady = isPetsUnlocked(save);

  const effectiveTab =
    (activeTab === 'mages' && !isMagesUnlocked) ||
    (activeTab === 'summon' && !isSummonUnlocked) ||
    (activeTab === 'talents' && !isTalentsUnlocked)
      ? 'adventure'
      : activeTab;

  // Strict Red-Dot Budget: only show free/critical actionable badges (never nag for optional spending)
  const displayedGearBadge = gearBadgeCount;
  const displayedMageBadge =
    !isMagesUnlocked || save.unlockedChapter === 1 ? 0 : mageBadgeCount;
  const displayedSummonBadge =
    !isSummonUnlocked || save.unlockedChapter === 1 ? 0 : summonBadgeCount;
  const displayedTalentBadge =
    !isTalentsUnlocked || save.unlockedChapter === 1 ? 0 : talentBadgeCount;
  const displayedMapBadge =
    save.unlockedChapter === 1
      ? 0
      : claimableMilestonesCount + claimableWaveChestsCount;
  const isAllAudioMuted = Boolean(
    (save.bgmMuted ?? save.soundMuted) && (save.sfxMuted ?? save.soundMuted),
  );

  // First-Time Tab Unlock Celebration Toast (persisted in save.seenTabUnlocks)
  useEffect(() => {
    const seen = save.seenTabUnlocks ?? [];
    const newlyUnlocked: Array<'mages' | 'summon' | 'talents'> = [];
    if (isMagesUnlocked && !seen.includes('mages')) {
      newlyUnlocked.push('mages');
    }
    if (isSummonUnlocked && !seen.includes('summon')) {
      newlyUnlocked.push('summon');
    }
    if (isTalentsUnlocked && !seen.includes('talents')) {
      newlyUnlocked.push('talents');
    }
    if (newlyUnlocked.length === 0) return;

    const unlockLabels: Record<'mages' | 'summon' | 'talents', string> = {
      mages: '【法师殿堂】',
      summon: '【星界祈愿】',
      talents: '【天赋石板】',
    };
    const labelText =
      newlyUnlocked.length === 1
        ? unlockLabels[newlyUnlocked[0]!]
        : newlyUnlocked.map((id) => unlockLabels[id]).join(' · ');

    showToast(`✨ 新系统开启：${labelText}已解锁`);
    useGameStore.setState((state) => {
      const prevSeen = state.save.seenTabUnlocks ?? [];
      const mergedSeen = Array.from(new Set([...prevSeen, ...newlyUnlocked]));
      const nextSave = {
        ...state.save,
        seenTabUnlocks: mergedSeen,
      };
      persistSaveDualLayer(nextSave);
      return { save: nextSave };
    });
  }, [isMagesUnlocked, isSummonUnlocked, isTalentsUnlocked, save.seenTabUnlocks]);

  const handleTrySwitchTab = (
    tab: 'adventure' | 'mages' | 'summon' | 'gear' | 'talents',
  ) => {
    if (tab === 'mages' && !isMagesUnlocked) {
      soundDirector.unlock();
      soundDirector.playButtonDown();
      showToast('通关第 2 章解锁【法师殿堂与星界巡逻】');
      return;
    }
    if (tab === 'summon' && !isSummonUnlocked) {
      soundDirector.unlock();
      soundDirector.playButtonDown();
      showToast('通关第 3 章解锁【星界祈愿】并赠 5 张祈愿券！');
      return;
    }
    if (tab === 'talents' && !isTalentsUnlocked) {
      soundDirector.unlock();
      soundDirector.playButtonDown();
      showToast('通关第 4 章解锁【秘术天赋石板】');
      return;
    }
    setActiveTab(tab);
  };

  const activePetId =
    isPetsReady && save.activePetId && (save.unlockedPets?.[save.activePetId] ?? 0) > 0
      ? save.activePetId
      : null;
  const activePetMeta = activePetId ? PET_META[activePetId] : null;
  const activePetLv = activePetId ? Math.max(1, save.unlockedPets?.[activePetId] ?? 1) : 0;

  const activeMageId = save.activeMageId ?? 'arcane_apprentice';
  const activeMageMeta = MAGE_HERO_META[activeMageId] ?? MAGE_HERO_META.arcane_apprentice;
  const defaultMages = useMemo(() => buildDefaultMagesRecord(), []);
  const mageState = save.mages?.[activeMageId] ?? defaultMages[activeMageId];

  const schoolVsBossMult = computeMageSchoolVsBossMultiplier(activeMageId, chapter.bossKind);
  const isSchoolCounter = schoolVsBossMult > 1;
  const showSchoolCounter =
    isSchoolCounter && !(save.unlockedChapter < 4 && unlockedMageCount <= 1);

  const bestWave = save.bestWaves[chapter.id] ?? 0;
  const earnedStars = save.chapterStars[chapter.id] ?? 0;
  const isChapterLocked = chapter.id > save.unlockedChapter;
  const waveThemeMeta =
    chapter.waveThemeId !== 'none' ? CHAPTER_WAVE_THEME_META[chapter.waveThemeId] : null;
  const showThreeStarHint = !isChapterLocked && earnedStars > 0 && earnedStars < 3;
  const canSweepChapter = !isChapterLocked && earnedStars >= SWEEP_MIN_STARS;
  const isCompactLobbyStage =
    canSweepChapter ||
    Boolean(waveThemeMeta) ||
    showThreeStarHint ||
    endlessSkipFloor > 1 ||
    (save.unlockedChapter === 1 && chapter.id === 1 && !autoSavedRun) ||
    Boolean(autoSavedRun);
  const paceParts = splitPaceTag(chapter.paceTag);
  const modifierMeta = MODIFIER_META[chapter.modifierId];
  const chapterWaveThresholds = useMemo(
    () => getChapterWaveChestThresholds(chapter.maxWaves),
    [chapter.maxWaves],
  );
  const claimedChapterWaveChests = save.claimedWaveChests?.[chapter.id] ?? [];

  // 3★ Quick Sweep state
  const sweepsUsedToday =
    save.sweepState?.dayKey === todayKey ? Math.max(0, save.sweepState?.sweepsUsed ?? 0) : 0;
  const freeSweepsLeft = Math.max(0, SWEEP_FREE_DAILY - sweepsUsedToday);
  const sweepsLeftToday = Math.max(0, SWEEP_DAILY_LIMIT - sweepsUsedToday);

  // 12h Offline & Quick Patrol live preview
  const patrolPreview = useMemo(() => {
    void patrolRefreshTick;
    return getPatrolRewardPreview();
  }, [getPatrolRewardPreview, patrolRefreshTick, save.patrolState, save.unlockedChapter]);
  const quickPatrolsUsedToday =
    save.patrolState?.quickPatrolDayKey === todayKey
      ? Math.max(0, save.patrolState?.quickPatrolsUsed ?? 0)
      : 0;
  const quickPatrolsLeftToday = Math.max(
    0,
    QUICK_PATROL_DAILY_LIMIT - quickPatrolsUsedToday,
  );
  const quickPatrolRewardPreview = useMemo(
    () => computePatrolRewardsForMinutes(save.unlockedChapter, QUICK_PATROL_MINUTES),
    [save.unlockedChapter],
  );
  // Only notify on Patrol when >= 6 hours accumulated (avoid nagging red dot every 5 minutes)
  const hasPatrolReadyBadge = isPatrolReady && patrolPreview.elapsedMinutes >= 360;

  // Daily Elemental Boss Bounty state
  const todayBounty = useMemo(() => getDailyBountyByDayKey(todayKey), [todayKey]);
  const {
    freeLeft: freeBountyTicketsLeft,
    extraLeft: extraBountyTicketsLeft,
    costGems: costGemsNow,
    exhausted: bountyExhausted,
    clearedTiers: bountyClearedTiers,
  } = getBountyEntry(save, todayKey);
  const featuredBountyMageMeta = MAGE_HERO_META[todayBounty.featuredMageId];
  const ownsFeaturedBountyMage = Boolean(
    (save.mages?.[todayBounty.featuredMageId] ??
      defaultMages[todayBounty.featuredMageId])?.unlocked,
  );

  const handleWaveChestClick = (slot: 1 | 2 | 3, reqWave: number) => {
    soundDirector.unlock();
    if (claimedChapterWaveChests.includes(slot)) {
      soundDirector.playButtonUp();
      showToast(`第 ${chapter.id} 章 · 第 ${reqWave} 波秘宝箱已领取`);
      return;
    }
    if (isWaveMilestoneChestClaimable(save, chapter.id, slot)) {
      const res = claimWaveMilestoneChest(chapter.id, slot);
      if (res.ok && res.reward) {
        soundDirector.playVictoryFanfare();
        soundDirector.playStarStamp(2);
        const scrollText =
          res.reward.wishScrolls > 0 ? ` +${res.reward.wishScrolls}祈愿券` : '';
        showToast(
          `🎁 波次秘宝已领：+${res.reward.gold}金币 +${res.reward.gems}宝石 +${res.reward.crystals}晶石${scrollText}`,
        );
      }
      return;
    }
    soundDirector.playButtonDown();
    const rw = getChapterWaveChestReward(chapter.id, slot);
    const scrollText = rw.wishScrolls > 0 ? ` +${rw.wishScrolls}祈愿券` : '';
    showToast(
      `达成第 ${reqWave} 波可领：+${rw.gold}金币 +${rw.gems}宝石 +${rw.crystals}晶石${scrollText}`,
    );
  };

  const handleQuickSweep = () => {
    soundDirector.unlock();
    if (sweepsLeftToday <= 0) {
      soundDirector.playButtonDown();
      showToast(`今日扫荡次数已满 (${SWEEP_DAILY_LIMIT}/${SWEEP_DAILY_LIMIT})`);
      return;
    }
    if (freeSweepsLeft <= 0 && save.gems < SWEEP_GEM_COST) {
      soundDirector.playButtonDown();
      showToast(`秘术宝石不足（扫荡需 ${SWEEP_GEM_COST} 宝石）`);
      return;
    }
    const embersBefore = useGameStore.getState().save.astralEmbers ?? 0;
    const res = sweepChapter(chapter.id);
    if (!res.ok) {
      soundDirector.playButtonDown();
      return;
    }
    soundDirector.playCoinZipper();
    soundDirector.playStarStamp(3);
    const shardMageName = MAGE_HERO_META[res.targetMageId]?.shortName ?? '法师';
    const embersGained =
      res.overflowEmbersGained ??
      Math.max(0, (useGameStore.getState().save.astralEmbers ?? 0) - embersBefore);
    const shardOrEmberText =
      res.shardsGained === 0
        ? `星辉余烬+${embersGained}`
        : embersGained > 0
          ? `${shardMageName}魂晶+${res.shardsGained} · 星辉余烬+${embersGained}`
          : `${shardMageName}魂晶+${res.shardsGained}`;
    const gearLabel = res.gearDropped
      ? ` · ${TIER_META[res.gearDropped.tier].name}${getGearDisplayName(res.gearDropped)}`
      : '';
    showToast(
      `⚡ 扫荡完成：+${res.goldGained}金币 · ${shardOrEmberText}${gearLabel}`,
    );
  };

  const handleClaimOfflinePatrol = () => {
    soundDirector.unlock();
    const res = claimOfflinePatrol();
    if (!res.ok) {
      soundDirector.playButtonDown();
      showToast(`累计满 ${PATROL_MIN_CLAIM_MINUTES} 分钟即可领取巡逻收益`);
      return;
    }
    soundDirector.playVictoryFanfare();
    soundDirector.playCoinZipper();
    setPatrolRefreshTick((n) => n + 1);
    const crystalPart = res.crystalsGained > 0 ? ` +${res.crystalsGained}晶石` : '';
    const gearPart =
      res.gearsDropped.length > 0 ? ` +${res.gearsDropped.length}件装备` : '';
    showToast(`🎁 已领 ${res.elapsedMinutes} 分钟巡逻收益：+${res.goldGained}金币${crystalPart}${gearPart}`);
  };

  const handleClaimQuickPatrol = () => {
    soundDirector.unlock();
    if (quickPatrolsLeftToday <= 0) {
      soundDirector.playButtonDown();
      showToast(`今日快速巡逻次数已达上限 (${QUICK_PATROL_DAILY_LIMIT}/${QUICK_PATROL_DAILY_LIMIT})`);
      return;
    }
    if (patrolPreview.quickGemCost > 0 && save.gems < patrolPreview.quickGemCost) {
      soundDirector.playButtonDown();
      showToast(`秘术宝石不足（快速巡逻需 ${QUICK_PATROL_GEM_COST} 宝石）`);
      return;
    }
    const res = claimQuickPatrol();
    if (!res.ok) {
      soundDirector.playButtonDown();
      return;
    }
    soundDirector.playVictoryFanfare();
    soundDirector.playStarStamp(3);
    setPatrolRefreshTick((n) => n + 1);
    const crystalPart = res.crystalsGained > 0 ? ` +${res.crystalsGained}晶石` : '';
    const gearPart =
      res.gearsDropped.length > 0 ? ` +${res.gearsDropped.length}件装备` : '';
    showToast(`⚡ 快速巡逻成功 (4小时收益)：+${res.goldGained}金币${crystalPart}${gearPart}`);
  };

  const handleStartBountyTier = (tier: DailyBountyTier) => {
    soundDirector.unlock();
    const res = startDailyBountyBattle(tier, costGemsNow);
    if (!res.ok) {
      soundDirector.playButtonDown();
      showToast(res.error ?? `秘术宝石不足（额外讨伐需 ${DAILY_BOUNTY_EXTRA_GEM_COST} 宝石）`);
      return;
    }
    setIsBountyModalOpen(false);
  };

  const handleMageTap = () => {
    soundDirector.unlock();
    soundDirector.playButtonUp();
    if (hopTimerRef.current !== null) {
      window.clearTimeout(hopTimerRef.current);
    }
    setMageHopping(false);
    window.requestAnimationFrame(() => {
      setMageHopping(true);
      setSparkleBurst((n) => n + 1);
    });
    hopTimerRef.current = window.setTimeout(() => {
      setMageHopping(false);
      hopTimerRef.current = null;
    }, 560);
  };

  const handleSkipPrologue = () => {
    const res = skipPrologueToChapter2();
    if (res.skipped) {
      soundDirector.playStarStamp(3);
      const bonusPart =
        res.scrollsGranted > 0 ? ` +${res.scrollsGranted}祈愿券` : ' +2晶石（解锁装备强化与秘宝金箱！）';
      showToast(
        `已跳过序章前往第 2 章，发放奖励：+${res.goldGranted}金币 +${res.gemsGranted}宝石${bonusPart}`,
      );
    }
  };

  return (
    <div
      data-testid="home-lobby"
      className="relative h-full w-full overflow-hidden bg-[#0a1022]"
    >
      {/* Painted Sky-Castle Background + Warm Atmospheric Vignette */}
      <img
        src="/assets/bg_home_skycastle.jpg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover object-center"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 bg-[radial-gradient(circle_at_50%_38%,rgba(255,228,150,0.14)_0%,rgba(12,17,38,0.52)_68%,rgba(7,10,24,0.85)_100%)]"
      />

      {/* Top Floating Toast Feedback */}
      {lobbyToast && (
        <div
          data-testid="lobby-toast"
          className="pointer-events-none fixed inset-x-4 top-[calc(var(--safe-inset-top)_+_56px)] z-[90] flex justify-center"
        >
          <div className="animate-ribbon-slam rounded-2xl border-2 border-amber-300 bg-[#141b36]/95 px-4 py-2 text-center shadow-[0_8px_24px_rgba(0,0,0,0.85)]">
            <span className="sc-pill-stroke text-xs text-amber-200">
              {renderEmojiSafeText(lobbyToast)}
            </span>
          </div>
        </div>
      )}

      {/* Safe-Area 4-Zone Supercell Shell */}
      <div className="safe-shell relative flex h-full w-full flex-col justify-between gap-1.5">
        {/* ZONE 1: Top Safe-Area HUD (Compact Currency Pills + Codex/Guide + Mute + Settings 44x44px) */}
        <header className="flex shrink-0 items-center justify-between gap-1">
          <div className="hud-resources grid min-w-0 flex-1 grid-cols-3 items-center gap-1">
            {/* Gold Pill -> Quick jump to Gear */}
            <button
              type="button"
              data-testid="hud-gold-pill"
              aria-label={`金币 ${save.gold}，前往装备`}
              onClick={() => handleTrySwitchTab('gear')}
              className="sc-hud-pill flex min-h-[44px] min-w-0 shrink cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-full border-2 border-[#110c20] bg-gradient-to-b from-[#2b3556] to-[#171d33] px-1.5 py-0.5 shadow-[0_3px_0_#0b0e1c,inset_0_1px_0_rgba(255,255,255,0.2)] active:translate-y-0.5 min-[390px]:gap-1 min-[390px]:px-2"
            >
              <CoinIcon size={14} />
              <span className="sc-text-stroke truncate text-[10.5px] text-amber-300 min-[390px]:text-[11px]">
                {formatCompactResource(save.gold)}
              </span>
            </button>

            {/* Gems Pill -> Quick jump to Summon Sanctuary */}
            <button
              type="button"
              data-testid="hud-gems-pill"
              aria-label={`宝石 ${save.gems}，前往祈愿`}
              onClick={() => handleTrySwitchTab('summon')}
              className="sc-hud-pill flex min-h-[44px] min-w-0 shrink cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-full border-2 border-[#110c20] bg-gradient-to-b from-[#2b3556] to-[#171d33] px-1.5 py-0.5 shadow-[0_3px_0_#0b0e1c,inset_0_1px_0_rgba(255,255,255,0.2)] active:translate-y-0.5 min-[390px]:gap-1 min-[390px]:px-2"
            >
              <GemIcon size={14} />
              <span className="sc-text-stroke truncate text-[10.5px] text-sky-300 min-[390px]:text-[11px]">
                {formatCompactResource(save.gems)}
              </span>
            </button>

            {/* Crystals Pill -> Quick jump to Mages */}
            <button
              type="button"
              data-testid="hud-crystals-pill"
              aria-label={`晶石 ${save.crystals}，前往法师`}
              onClick={() => handleTrySwitchTab('mages')}
              className="sc-hud-pill flex min-h-[44px] min-w-0 shrink cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-full border-2 border-[#110c20] bg-gradient-to-b from-[#342358] to-[#1b1233] px-1.5 py-0.5 shadow-[0_3px_0_#0b0e1c,inset_0_1px_0_rgba(255,255,255,0.2)] active:translate-y-0.5 min-[390px]:gap-1 min-[390px]:px-2"
            >
              <CrystalIcon size={14} />
              <span className="sc-text-stroke truncate text-[10.5px] text-fuchsia-300 min-[390px]:text-[11px]">
                {formatCompactResource(save.crystals)}
              </span>
            </button>
          </div>

          {/* Top-Right Controls: Codex & Guidebook + Mute Toggle + Settings Gear (44x44px touch targets) */}
          <div className="flex shrink-0 items-center gap-1">
            <JuicyButton
              data-testid="btn-open-codex"
              variant="purple"
              size="icon"
              badgeDot={codexBadgeCount > 0 && save.unlockedChapter >= 2}
              aria-label="玩法指南与秘术图鉴"
              onClick={() => openCodex('guide')}
              className="sc-btn-icon-44 shrink-0"
              faceClassName="min-h-[39px]! px-1.5! py-1! gap-0.5"
            >
              <CodexBookIcon size={20} />
            </JuicyButton>

            <JuicyButton
              data-testid="btn-mute-toggle"
              variant="slate"
              size="icon"
              aria-label={isAllAudioMuted ? '开启音效' : '静音'}
              onClick={toggleMute}
              className="sc-btn-icon-44 shrink-0"
              faceClassName="min-h-[39px]! px-1.5! py-1! gap-0.5"
            >
              <span className="sc-emoji text-base">{isAllAudioMuted ? '🔇' : '🔊'}</span>
            </JuicyButton>

            <JuicyButton
              data-testid="btn-open-settings"
              variant="slate"
              size="icon"
              badgeDot={hasAppUpdate}
              aria-label="偏好设置"
              onClick={openSettings}
              className="sc-btn-icon-44 shrink-0"
              faceClassName="min-h-[39px]! px-1.5! py-1! gap-0.5"
            >
              <SettingsGearIcon size={19} />
            </JuicyButton>
          </div>
        </header>

        {/* CENTER STAGE: Gear / Mages / Summon Sanctuary / Talents / Adventure Diorama */}
        {effectiveTab === 'gear' ? (
          <main className="min-h-0 flex-1">
            <Suspense fallback={SHEET_LOADING_FALLBACK}>
              <EquipmentSheet />
            </Suspense>
          </main>
        ) : effectiveTab === 'mages' ? (
          <main className="min-h-0 flex-1">
            <Suspense fallback={SHEET_LOADING_FALLBACK}>
              <MageHeroRosterSheet />
            </Suspense>
          </main>
        ) : effectiveTab === 'summon' ? (
          <main className="min-h-0 flex-1">
            <Suspense fallback={SHEET_LOADING_FALLBACK}>
              <SummonAltarSheet />
            </Suspense>
          </main>
        ) : effectiveTab === 'talents' ? (
          <main className="min-h-0 flex-1">
            <Suspense fallback={SHEET_LOADING_FALLBACK}>
              <TalentAndPetSheet />
            </Suspense>
          </main>
        ) : (
          <>
            {/* ZONE 2: Arcane Crest + 100-Chapter Diorama Carousel + Playable Mage & Companion Pet */}
            <main className="flex min-h-0 w-full flex-1 flex-col items-center justify-between gap-1 overflow-x-hidden overflow-y-auto overscroll-contain py-0.5">
              {/* Studio Brand Crest + Quest Hub Pill + Guidebook / Wish Scrolls Pill */}
              <div className="flex w-full shrink-0 flex-wrap items-center justify-center gap-1.5">
                <div className="flex items-center gap-1 whitespace-nowrap rounded-full border-2 border-[#140d26] bg-gradient-to-b from-[#28355e]/95 to-[#141c36]/95 px-2.5 py-0.5 shadow-[0_3px_0_#0a0e1d,inset_0_1px_0_rgba(255,235,160,0.35)]">
                  <span className="sc-emoji text-xs">🔮</span>
                  <h1 className="sc-title-stroke text-sm tracking-wider text-amber-200 min-[390px]:text-base">
                    秘术弹珠法师
                  </h1>
                </div>

                <button
                  type="button"
                  data-testid="btn-open-quest-hub"
                  aria-label="任务与成就"
                  onClick={() => {
                    soundDirector.unlock();
                    soundDirector.playButtonUp();
                    setQuestHubOpen(true);
                  }}
                  className="relative flex min-h-[36px] min-w-[44px] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-gradient-to-r from-[#6d28d9] to-[#9333ea] px-2.5 py-1 shadow-[0_3px_0_#2e1065] after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] active:translate-y-0.5"
                >
                  <span className="sc-emoji text-xs">📋</span>
                  <span className="sc-pill-stroke text-[11px] text-amber-100">任务</span>
                  {questBadgeCount > 0 && (
                    <span
                      data-testid="button-badge-dot"
                      aria-hidden="true"
                      className="animate-badge-pip pointer-events-none absolute -top-1 -right-1 z-20 h-[11px] w-[11px] rounded-full border-[1.5px] border-[#120c22] bg-gradient-to-b from-[#fbbf24] via-[#f97316] to-[#e11d48] shadow-[0_2px_6px_rgba(225,29,72,0.55)]"
                    />
                  )}
                </button>

                {isSummonUnlocked ? (
                  <button
                    type="button"
                    data-testid="hud-tickets-pill"
                    onClick={() => handleTrySwitchTab('summon')}
                    className="relative flex min-h-[36px] min-w-[44px] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-gradient-to-r from-[#b45309] to-[#d97706] px-2.5 py-1 shadow-[0_3px_0_#451a03] after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] active:translate-y-0.5"
                  >
                    <span className="sc-emoji text-xs">📜</span>
                    <span className="sc-pill-stroke text-[11px] text-amber-100">
                      祈愿券 ×{save.wishScrolls ?? 0}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="btn-open-guidebook"
                    onClick={() => openCodex('guide')}
                    className="relative flex min-h-[36px] min-w-[44px] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-gradient-to-r from-[#4f46e5] to-[#7c3aed] px-2.5 py-1 shadow-[0_3px_0_#1e1b4b] after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] active:translate-y-0.5"
                  >
                    <span className="sc-emoji text-xs">📘</span>
                    <span className="sc-pill-stroke text-[11px] text-amber-100">玩法指南</span>
                  </button>
                )}
              </div>

              {/* Chapter Carousel Card + Realm Info & [🗺️ 章节地图] CTA */}
              <div
                className={`flex w-full shrink-0 flex-col items-center ${
                  isCompactLobbyStage ? 'gap-1' : 'gap-1.5'
                }`}
              >
                <div className="flex w-full items-center gap-1.5">
                  <JuicyButton
                    data-testid="chapter-prev"
                    variant="slate"
                    size="icon"
                    disabled={chapter.id <= 1}
                    aria-label="上一章"
                    onClick={() => selectChapter(chapter.id - 1)}
                    className="sc-btn-icon-44 shrink-0"
                    faceClassName="min-h-[39px]! px-1.5! py-1! gap-0.5"
                  >
                    ◀
                  </JuicyButton>

                  <div
                    key={chapter.id}
                    data-testid="chapter-card"
                    className={`animate-chapter-switch sc-card relative min-w-0 flex-1 overflow-hidden ${
                      isCompactLobbyStage ? 'p-2' : 'p-2.5'
                    }`}
                  >
                    {/* Scenic Painted 16:9 Chapter Diorama Banner */}
                    <img
                      src={chapter.dioramaBgPath}
                      alt=""
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-80"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0d1226ed] via-[#121a3499] to-[#0d1226dc]"
                    />

                    <div
                      className={`relative z-10 flex flex-col ${
                        isCompactLobbyStage ? 'gap-1' : 'gap-1.5'
                      }`}
                    >
                      <h2 className="sc-title-stroke text-sm leading-snug min-[380px]:text-base">
                        第 {chapter.id} 章 · {chapter.name}
                      </h2>
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className={`flex min-w-0 flex-1 flex-col ${
                            isCompactLobbyStage ? 'gap-0.5' : 'gap-1'
                          }`}
                        >
                          {/* Star Rating + First-Clear vs Repeat-Clear Reward Badge */}
                          <div className="flex flex-wrap items-center gap-1 whitespace-nowrap">
                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3].map((idx) => (
                                <Star3DIcon
                                  key={idx}
                                  size={17}
                                  lit={idx <= earnedStars}
                                  uid={`ch_${chapter.id}_${idx}`}
                                />
                              ))}
                            </div>
                            {isChapterLocked ? (
                              <span className="ml-0.5 inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-black/80 bg-rose-600/95 px-2 py-0.5 text-[10px]">
                                <span className="sc-emoji">🔒</span>
                                <span className="sc-pill-stroke">未解锁</span>
                              </span>
                            ) : earnedStars > 0 ? (
                              <span
                                data-testid="chapter-repeat-reward-badge"
                                className="ml-0.5 inline-flex items-center whitespace-nowrap rounded-full border border-black/80 bg-emerald-700/95 px-2 py-0.5 text-[9.5px]"
                              >
                                <span className="sc-pill-stroke text-emerald-100">
                                  重刷掉落装备+金币
                                </span>
                              </span>
                            ) : (
                              <span
                                data-testid="chapter-first-clear-badge"
                                className="ml-0.5 inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-black/80 bg-sky-700/90 px-2 py-0.5 text-[9.5px]"
                              >
                                <span className="sc-pill-stroke text-sky-100">首通奖励</span>
                                <GemIcon size={11} />
                                <span className="sc-pill-stroke text-amber-200">
                                  {chapter.clearGems}
                                </span>
                                {chapter.id === 1 ? (
                                  <span className="sc-pill-stroke text-amber-100">💍赠魔戒</span>
                                ) : chapter.id === 2 ? (
                                  <span className="sc-pill-stroke text-amber-100">👑赠头冠</span>
                                ) : (
                                  <>
                                    <TicketIcon size={11} />
                                    <span className="sc-pill-stroke text-amber-100">
                                      +{chapter.id === 3 ? 6 : chapter.stageIndexInRealm % 5 === 0 ? 2 : 1}
                                    </span>
                                  </>
                                )}
                              </span>
                            )}
                          </div>

                          {/* Pace Tag + Clickable Chapter Modifier Pill + School Counter Badge */}
                          <div className="flex flex-wrap items-center gap-1">
                            <span
                              className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] ${
                                chapter.stageIndexInRealm === 10
                                  ? 'border-amber-300/90 bg-gradient-to-r from-rose-800/95 via-amber-700/95 to-rose-800/95 shadow'
                                  : chapter.stageIndexInRealm === 5
                                    ? 'border-rose-400/85 bg-gradient-to-r from-purple-900/95 to-rose-800/95 shadow'
                                    : 'border-black/75 bg-[#151e38]/90'
                              }`}
                            >
                              {paceParts.emoji && (
                                <span className="sc-emoji text-[10px]">{paceParts.emoji}</span>
                              )}
                              <span
                                className={`sc-pill-stroke ${
                                  chapter.stageIndexInRealm === 10
                                    ? 'text-amber-100'
                                    : chapter.stageIndexInRealm === 5
                                      ? 'text-rose-100'
                                      : 'text-amber-200'
                                }`}
                              >
                                {paceParts.label}
                              </span>
                            </span>

                            {chapter.modifierId !== 'none' && (
                              <button
                                type="button"
                                data-testid="btn-lobby-modifier-inspect"
                                onClick={() =>
                                  openQuickInspect(`modifier:${chapter.modifierId}`)
                                }
                                className={`relative inline-flex min-h-[30px] min-w-[44px] cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-full border border-black/75 px-2 py-0.5 text-[10.5px] after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] active:scale-95 ${modifierMeta.colorClass}`}
                              >
                                <span className="sc-emoji text-[10px]">
                                  {modifierMeta.icon}
                                </span>
                                <span className="sc-pill-stroke">{modifierMeta.name} ?</span>
                              </button>
                            )}

                            {waveThemeMeta && (
                              <button
                                type="button"
                                data-testid="btn-lobby-wavetheme-inspect"
                                onClick={() => openQuickInspect(`wavetheme:${chapter.waveThemeId}`)}
                                className={`relative inline-flex min-h-[30px] min-w-[44px] cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-full border border-black/75 px-2 py-0.5 text-[10.5px] after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] active:scale-95 ${waveThemeMeta.colorClass}`}
                              >
                                <span className="sc-emoji text-[10px]">
                                  {waveThemeMeta.icon}
                                </span>
                                <span className="sc-pill-stroke">
                                  {waveThemeMeta.name} ?
                                </span>
                              </button>
                            )}

                            {showSchoolCounter && (
                              <span
                                data-testid="lobby-school-counter-badge"
                                className="inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-amber-300/80 bg-gradient-to-r from-emerald-700/95 to-teal-700/95 px-2 py-0.5 text-[10px] shadow"
                              >
                                <span className="sc-emoji text-[10px]">⚡</span>
                                <span className="sc-pill-stroke text-amber-200">
                                  流派克制 1.25×
                                </span>
                              </span>
                            )}
                          </div>

                          {/* Best Wave Progress Bar */}
                          <div className="mt-0.5">
                            <div className="mb-0.5 flex items-center justify-between whitespace-nowrap text-[10px]">
                              <span className="sc-pill-stroke text-slate-200">
                                最佳波次 {bestWave}/{chapter.maxWaves}
                              </span>
                            </div>
                            <div className="relative h-2.5 w-full rounded-full border-2 border-[#0d1020] bg-[#0b0e1b] p-0.5">
                              <div
                                style={{
                                  width: `${Math.min(100, (bestWave / Math.max(1, chapter.maxWaves)) * 100)}%`,
                                }}
                                className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] to-[#facc15] transition-all duration-300"
                              />
                              <span className="sc-emoji pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-[9px] leading-none">
                                💀
                              </span>
                              <span className="sc-emoji pointer-events-none absolute top-1/2 right-0 -translate-y-1/2 text-[10px] leading-none">
                                👑
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Interactive Boss Portrait Medallion + School Counter Indicator */}
                        <button
                          type="button"
                          data-testid="btn-lobby-boss-inspect"
                          aria-label={`查看首领${chapter.bossName}信息`}
                          onClick={() => openQuickInspect(`monster:${chapter.bossKind}`)}
                          className="flex min-h-[48px] min-w-[48px] shrink-0 cursor-pointer flex-col items-center border-0 bg-transparent p-0 active:scale-95"
                        >
                          <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-amber-400/85 bg-[#0d1224]/88 p-1 shadow-md">
                            <img
                              src={chapter.bossSpritePath}
                              alt={chapter.bossName}
                              className="h-12 w-12 object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.78)]"
                            />
                            <span className="sc-pill-stroke absolute -top-2 -right-2 inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-black bg-purple-600 px-1.5 py-0.5 text-[9px] leading-none text-amber-200">
                              <span className="sc-emoji">👑</span>
                              <span>?</span>
                            </span>
                            {showSchoolCounter && (
                              <span className="sc-pill-stroke absolute -bottom-2 left-1/2 -translate-x-1/2 inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-black bg-emerald-600 px-1.5 py-0.5 text-[9px] leading-none text-amber-200">
                                <span className="sc-emoji">⚡</span>
                                <span>1.25×</span>
                              </span>
                            )}
                          </div>
                          <span className="sc-pill-stroke mt-1 max-w-[76px] truncate whitespace-nowrap text-[10px] text-amber-200">
                            {chapter.bossName}
                          </span>
                        </button>
                      </div>

                      {/* 3 Wave Milestone Chest Pills + 3★ Quick Sweep Button */}
                      {!isChapterLocked && (
                        <div className="flex flex-col gap-1 border-t border-white/10 pt-1">
                          <div className="grid grid-cols-3 gap-1">
                            {([1, 2, 3] as const).map((slot) => {
                              const reqWave =
                                chapterWaveThresholds[slot - 1] ?? chapter.maxWaves;
                              const isClaimed = claimedChapterWaveChests.includes(slot);
                              const isClaimable = isWaveMilestoneChestClaimable(
                                save,
                                chapter.id,
                                slot,
                              );
                              const label = slot === 3 ? '通关箱' : `W${reqWave}箱`;

                              return (
                                <button
                                  key={slot}
                                  type="button"
                                  data-testid={`btn-wave-chest-${slot}`}
                                  onClick={() => handleWaveChestClick(slot, reqWave)}
                                  className={`relative flex min-w-[44px] cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-xl border px-1 text-[10px] transition-transform after:absolute after:inset-x-0 after:-top-2.5 after:-bottom-0.5 after:content-[''] active:scale-95 ${
                                    isCompactLobbyStage ? 'min-h-[34px] py-0.5' : 'min-h-[40px] py-1'
                                  } ${
                                    isClaimable
                                      ? 'border-[#ffe066] bg-gradient-to-b from-[#f59e0b] to-[#b45309] text-white shadow-[0_0_10px_rgba(251,191,36,0.45)]'
                                      : isClaimed
                                        ? 'border-emerald-400/45 bg-emerald-950/65 text-emerald-200'
                                        : 'border-white/15 bg-[#0c1226]/85 text-slate-300'
                                  }`}
                                >
                                  <span className="sc-emoji text-[10px]">
                                    {isClaimable ? '🎁' : isClaimed ? '✅' : '📦'}
                                  </span>
                                  <span className="sc-pill-stroke">
                                    {isClaimable ? `领${label}` : label}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          {showThreeStarHint && (
                            <div
                              data-testid="three-star-rule-hint"
                              className="text-center text-[10px] leading-snug text-amber-200/90"
                            >
                              ★★★条件：胜利生命≥65%（★★扫荡60%收益）
                            </div>
                          )}
                          {canSweepChapter && (
                            <button
                              type="button"
                              data-testid="btn-quick-sweep"
                              disabled={sweepsLeftToday <= 0}
                              onClick={handleQuickSweep}
                              className={`relative flex min-h-[34px] w-full cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border-2 border-[#120c22] px-3 py-1 text-xs shadow-[0_3px_0_#0b0e1c] transition-transform after:absolute after:inset-x-0 after:-top-0.5 after:-bottom-2.5 after:content-[''] active:scale-98 ${
                                sweepsLeftToday <= 0
                                  ? 'bg-slate-700 text-slate-300 opacity-75'
                                  : 'bg-gradient-to-r from-[#d97706] via-[#f59e0b] to-[#d97706] text-white'
                              }`}
                            >
                              <span className="sc-emoji text-xs">⚡</span>
                              <span className="sc-pill-stroke">扫荡</span>
                              {sweepsLeftToday <= 0 ? (
                                <span className="sc-pill-stroke rounded-full bg-black/45 px-2 py-0.5 text-[10px] text-slate-200">
                                  今日已满
                                </span>
                              ) : freeSweepsLeft > 0 ? (
                                <span className="sc-pill-stroke rounded-full bg-black/45 px-2 py-0.5 text-[10px] text-emerald-200">
                                  免费 {freeSweepsLeft}/{SWEEP_FREE_DAILY}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-black/45 px-2 py-0.5 text-[10px]">
                                  <GemIcon size={11} />
                                  <span className="sc-pill-stroke text-sky-200">
                                    {SWEEP_GEM_COST}
                                  </span>
                                </span>
                              )}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <JuicyButton
                    data-testid="chapter-next"
                    variant="slate"
                    size="icon"
                    disabled={chapter.id >= (CHAPTER_CONFIGS.length || TOTAL_CAMPAIGN_CHAPTERS)}
                    aria-label="下一章"
                    onClick={() => selectChapter(chapter.id + 1)}
                    className="sc-btn-icon-44 shrink-0"
                    faceClassName="min-h-[39px]! px-1.5! py-1! gap-0.5"
                  >
                    ▶
                  </JuicyButton>
                </div>

                {/* Realm Progress Strip + [🗺️ 章节地图] Button */}
                <div className="flex w-full items-center justify-between gap-1.5 pr-2.5 pl-1">
                  <button
                    type="button"
                    onClick={() => setIsMapModalOpen(true)}
                    className="relative flex min-h-[38px] min-w-[44px] flex-1 cursor-pointer items-center gap-1.5 rounded-full border-2 border-[#120c22] bg-[#131a32]/92 px-2.5 py-1 text-xs after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] active:scale-95"
                  >
                    <span className="sc-pill-stroke min-w-0 truncate whitespace-nowrap text-sky-200">
                      第{chapter.realmId}界 · {chapter.realmName}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full bg-black/45 px-1.5 py-0.5 text-[10px]">
                      <Star3DIcon size={12} lit={true} uid="lobby_total_star" />
                      <span className="sc-pill-stroke text-amber-300">
                        {totalStars > realmStars
                          ? `${realmStars}/${CHAPTERS_PER_REALM * 3} · 总${totalStars}/${TOTAL_CAMPAIGN_CHAPTERS * 3}`
                          : `${realmStars}/${CHAPTERS_PER_REALM * 3}`}
                      </span>
                    </span>
                  </button>

                  <JuicyButton
                    data-testid="btn-open-chapter-map"
                    variant="blue"
                    size="sm"
                    badgeCount={displayedMapBadge}
                    onClick={() => setIsMapModalOpen(true)}
                    className="min-h-[44px] shrink-0"
                    faceClassName="px-2.5 py-1 whitespace-nowrap"
                    labelClassName="text-xs whitespace-nowrap"
                  >
                    <span className="sc-emoji">🗺️</span>
                    <span>章节地图</span>
                  </JuicyButton>
                </div>
              </div>

              {/* Central Interactive Diorama: Patrol Chest (Left, Ch.3+) + Playable Mage (Center) + Companion Pet (Right, Ch.6+) */}
              <div className="relative flex w-full shrink-0 flex-col items-center justify-center">
                <div
                  className={`relative flex w-full max-w-[344px] items-end justify-center ${
                    isCompactLobbyStage ? 'h-[84px]' : 'h-34'
                  }`}
                >
                  {/* Left: 12h Astral Patrol Chest (Gated behind Ch.3+) */}
                  {isPatrolReady && (
                    <button
                      type="button"
                      data-testid="btn-open-patrol"
                      onClick={() => {
                        soundDirector.unlock();
                        soundDirector.playButtonUp();
                        setPatrolRefreshTick((n) => n + 1);
                        setIsPatrolModalOpen(true);
                      }}
                      className={`absolute left-0 z-20 flex cursor-pointer flex-col items-center justify-end rounded-2xl border-2 border-amber-300/75 bg-gradient-to-b from-[#25325e]/92 to-[#11172f]/95 shadow-[0_3px_0_#090c18] transition-transform active:scale-95 ${
                        isCompactLobbyStage
                          ? 'bottom-0 min-h-[50px] min-w-[64px] px-1.5 py-0.5'
                          : 'bottom-2 min-h-[54px] min-w-[68px] px-2 py-1'
                      }`}
                    >
                      {hasPatrolReadyBadge && (
                        <span className="animate-badge-pip pointer-events-none absolute -top-1.5 -right-1.5 h-3.5 w-3.5 rounded-full border-2 border-[#120c22] bg-gradient-to-b from-[#ff5969] to-[#d9162d]" />
                      )}
                      <img
                        src="/assets/sprites/icon_chest_gold.png"
                        alt=""
                        aria-hidden="true"
                        className={`${
                          isCompactLobbyStage ? 'h-6 w-6' : 'h-7 w-7'
                        } object-contain drop-shadow-[0_3px_5px_rgba(0,0,0,0.75)]`}
                      />
                      <span className="sc-pill-stroke mt-0.5 whitespace-nowrap text-[10px] leading-tight text-amber-200">
                        星界巡逻
                      </span>
                      <span className="sc-pill-stroke whitespace-nowrap rounded-full bg-black/55 px-1.5 py-0.5 text-[8.5px] leading-none text-cyan-200">
                        {patrolPreview.elapsedMinutes >= 60
                          ? `${Math.floor(patrolPreview.elapsedMinutes / 60)}h收益`
                          : `${patrolPreview.elapsedMinutes}m`}
                      </span>
                    </button>
                  )}

                  {/* Center Stage: Active Playable Mage Puppet */}
                  <button
                    type="button"
                    data-testid="home-hero-mage"
                    onClick={handleMageTap}
                    className={`group relative flex w-40 cursor-pointer flex-col items-center justify-end border-0 bg-transparent p-0 outline-none ${
                      isCompactLobbyStage ? 'h-[84px]' : 'h-34'
                    }`}
                  >
                    <div
                      aria-hidden="true"
                      style={{ backgroundColor: `${activeMageMeta.themeColorHex}38` }}
                      className={`pointer-events-none absolute rounded-full blur-xl transition-transform duration-300 group-active:scale-110 ${
                        isCompactLobbyStage ? 'bottom-1 h-16 w-16' : 'bottom-3 h-24 w-24'
                      }`}
                    />
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute bottom-1 h-3.5 rounded-full bg-[#070a16]/82 blur-[1.5px] transition-all duration-200 ${
                        mageHopping ? 'w-16 opacity-50' : 'w-24 opacity-85'
                      }`}
                    />
                    <img
                      src={activeMageMeta.spritePath}
                      alt={activeMageMeta.name}
                      className={`relative z-10 mb-1 w-auto object-contain drop-shadow-[0_10px_14px_rgba(0,0,0,0.72)] ${
                        isCompactLobbyStage ? 'h-[76px]' : 'h-30'
                      } ${mageHopping ? 'animate-mage-hop' : 'animate-mage-breathe'}`}
                    />

                    {sparkleBurst > 0 && mageHopping && (
                      <div
                        key={sparkleBurst}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 z-30"
                      >
                        <span className="sc-emoji absolute top-2 left-4 animate-bounce text-xl">
                          {activeMageMeta.schoolBadgeIcon}
                        </span>
                        <span className="sc-emoji absolute top-0 right-4 animate-bounce text-xl">
                          ⚡
                        </span>
                        <span className="sc-pill-stroke absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-black bg-amber-500 px-2.5 py-0.5 text-xs text-white">
                          {activeMageMeta.ultName}!
                        </span>
                      </div>
                    )}
                  </button>

                  {/* Right: Single Companion Pet (Visible once Pets unlocked at Ch.6+ & pet equipped) */}
                  {activePetMeta && (
                    <button
                      type="button"
                      data-testid="home-companion-pet"
                      onClick={() => handleTrySwitchTab('talents')}
                      className={`absolute right-0 z-20 flex cursor-pointer flex-col items-center justify-end border-0 bg-transparent p-0 active:scale-95 ${
                        isCompactLobbyStage
                          ? 'bottom-0 min-h-[50px] min-w-[64px]'
                          : 'bottom-2 min-h-[54px] min-w-[68px]'
                      }`}
                    >
                      <img
                        src={activePetMeta.spritePath}
                        alt={activePetMeta.name}
                        className={`${
                          isCompactLobbyStage ? 'h-11 w-11' : 'h-14 w-14'
                        } object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.75)] ${
                          mageHopping ? 'animate-mage-hop' : 'animate-ghost-tap'
                        }`}
                      />
                      <span className="sc-pill-stroke relative z-10 -mt-0.5 whitespace-nowrap rounded-full border border-black/85 bg-[#121a34]/95 px-1.5 py-0.5 text-[9px] leading-none text-cyan-200 shadow-sm">
                        {activePetMeta.name} Lv.{activePetLv}
                      </span>
                    </button>
                  )}
                </div>

                {/* Crisp Playable Mage Name + ★Stars + School Pill (Tapping switches to mages tab!) */}
                <button
                  type="button"
                  data-testid="home-active-mage-pill"
                  onClick={() => handleTrySwitchTab('mages')}
                  className={`relative mt-0.5 inline-flex min-w-[44px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-amber-300/75 bg-gradient-to-r from-[#172042]/95 via-[#241b4b]/95 to-[#172042]/95 shadow-[0_3px_0_#090c18] after:absolute after:inset-x-0 after:-top-2.5 after:-bottom-0.5 after:content-[''] active:translate-y-0.5 ${
                    isCompactLobbyStage ? 'min-h-[34px] px-2.5 py-0.5' : 'min-h-[44px] px-3 py-1'
                  }`}
                >
                  <span className="sc-emoji text-xs">{activeMageMeta.schoolBadgeIcon}</span>
                  <span className="sc-pill-stroke text-xs text-white">
                    {activeMageMeta.name}
                  </span>
                  <span className="sc-pill-stroke rounded-full bg-amber-500/90 px-1.5 py-0.5 text-[10px] leading-none text-white">
                    ★{mageState.stars}
                  </span>
                  <span className="sc-pill-stroke rounded-full border border-sky-400/40 bg-sky-950/90 px-1.5 py-0.5 text-[10px] leading-none text-cyan-200">
                    {activeMageMeta.schoolLabel}
                  </span>
                </button>

                {/* Floating Interactive Hero Stat Pills */}
                <div
                  data-testid="home-hero-stats-row"
                  className={`flex items-center whitespace-nowrap ${
                    isCompactLobbyStage ? 'mt-0.5 gap-2' : 'mt-1 gap-2.5'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleTrySwitchTab('gear')}
                    className={`relative flex min-w-[44px] cursor-pointer items-center gap-1 rounded-full border-2 border-[#100c20] bg-gradient-to-b from-[#332238] to-[#1c1324] shadow-[0_3px_0_#0b0e1c] after:absolute after:inset-x-0 after:-top-0.5 after:-bottom-2.5 after:content-[''] active:translate-y-0.5 ${
                      isCompactLobbyStage ? 'min-h-[34px] px-2.5 py-0.5' : 'min-h-[44px] px-3 py-1'
                    }`}
                  >
                    <span className="sc-emoji text-xs">⚔️</span>
                    <span className="sc-pill-stroke text-xs text-amber-200">
                      攻击 {heroStats.atk}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTrySwitchTab('talents')}
                    className={`relative flex min-w-[44px] cursor-pointer items-center gap-1 rounded-full border-2 border-[#100c20] bg-gradient-to-b from-[#1d392b] to-[#11231a] shadow-[0_3px_0_#0b0e1c] after:absolute after:inset-x-0 after:-top-0.5 after:-bottom-2.5 after:content-[''] active:translate-y-0.5 ${
                      isCompactLobbyStage ? 'min-h-[34px] px-2.5 py-0.5' : 'min-h-[44px] px-3 py-1'
                    }`}
                  >
                    <span className="sc-emoji text-xs">❤️</span>
                    <span className="sc-pill-stroke text-xs text-emerald-300">
                      生命 {heroStats.maxHp}
                    </span>
                  </button>
                </div>
              </div>
            </main>

            {/* ZONE 3: Thumb Prime Zone (Prologue Skip / Resume Mid-Run + Giant Play + Endless Tower & Daily Bounty) */}
            <div className="flex shrink-0 flex-col items-center gap-1 px-2">
              {save.unlockedChapter === 1 && chapter.id === 1 && !autoSavedRun && (
                <button
                  type="button"
                  data-testid="btn-lobby-skip-prologue"
                  onClick={handleSkipPrologue}
                  className="relative flex min-h-[38px] w-full max-w-[360px] cursor-pointer items-center justify-center gap-1.5 whitespace-normal rounded-full border-2 border-amber-300/80 bg-gradient-to-r from-[#78350f]/95 via-[#b45309]/95 to-[#78350f]/95 px-3 py-1 text-center shadow-[0_3px_0_#271003] after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] active:translate-y-0.5"
                >
                  <NextIcon size={14} />
                  <span className="sc-pill-stroke text-[11px] leading-tight text-amber-100">
                    熟悉弹射玩法？跳过序章前往第 2 章（领首通奖励）
                  </span>
                </button>
              )}

              {autoSavedRun && (
                <JuicyButton
                  data-testid="home-resume-btn"
                  variant="blue"
                  size="sm"
                  onClick={resumeSavedBattle}
                  className="relative z-10 min-h-[44px] w-full max-w-[360px]"
                  faceClassName="whitespace-nowrap"
                  labelClassName="text-sm whitespace-nowrap"
                >
                  <span className="sc-emoji">▶️</span>
                  <span>
                    {autoSavedRun.mode === 'endless_tower'
                      ? `继续无尽魔塔 · 第 ${autoSavedRun.wave} 层`
                      : autoSavedRun.mode === 'daily_bounty'
                        ? `继续每日悬赏 · 第 ${autoSavedRun.wave} 波`
                        : `继续第 ${autoSavedRun.wave} 波 (第${autoSavedRun.chapterId}章)`}
                  </span>
                </JuicyButton>
              )}

              <JuicyButton
                data-testid="home-play-btn"
                variant={isChapterLocked ? 'slate' : 'gold'}
                size="lg"
                onClick={() =>
                  startBattle(isChapterLocked ? save.unlockedChapter : chapter.id)
                }
                className="relative z-10 h-[62px] w-full max-w-[360px]"
                faceClassName="h-full py-1.5 whitespace-nowrap"
                labelClassName="text-xl tracking-wide whitespace-nowrap"
              >
                <span className="sc-emoji">⚔️</span>
                <span>
                  {isChapterLocked
                    ? `出战第 ${save.unlockedChapter} 章`
                    : chapter.id === 1 && save.unlockedChapter === 1
                      ? '开始序章引导'
                      : '开始冒险'}
                </span>
              </JuicyButton>

              {isBountyReady || isEndlessReady ? (
                <div className="grid w-full max-w-[360px] grid-cols-2 items-start gap-1.5">
                  {isEndlessReady ? (
                    <div className="flex flex-col gap-0.5">
                    <JuicyButton
                      data-testid="btn-start-endless"
                      variant="purple"
                      size="sm"
                      onClick={() =>
                        startEndlessTower(effectiveEndlessSkip ? endlessSkipFloor : undefined)
                      }
                      className="relative z-10 min-h-[44px] w-full"
                      faceClassName="px-2 py-1.5 whitespace-nowrap"
                      labelClassName="gap-1 text-xs whitespace-nowrap"
                    >
                      <span className="sc-emoji">🗼</span>
                      <span>
                        无尽塔 ·{' '}
                        {effectiveEndlessSkip
                          ? `从${endlessSkipFloor}层`
                          : `${save.endlessBestWave}层`}
                      </span>
                    </JuicyButton>
                      {endlessSkipFloor > 1 && (
                        <button
                          type="button"
                          data-testid="btn-endless-skip-toggle"
                          onClick={() => setEndlessSkipOn((v) => !v)}
                          className="sc-pill-stroke relative inline-flex min-h-[28px] min-w-[44px] cursor-pointer items-center justify-center rounded-full bg-black/40 px-2 py-0.5 text-[10.5px] text-violet-200 after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']"
                        >
                          {effectiveEndlessSkip
                            ? `☑ 从第 ${endlessSkipFloor} 层开始`
                            : `☐ 从第 ${endlessSkipFloor} 层开始`}
                        </button>
                      )}
                    </div>
                  ) : (
                    <JuicyButton
                      data-testid="btn-start-endless"
                      variant="slate"
                      size="sm"
                      onClick={() => {
                        soundDirector.playButtonDown();
                        showToast('通关第 9 章解锁【无尽魔塔与秘术安全洗练】');
                      }}
                      className="min-h-[44px] w-full opacity-85"
                      faceClassName="px-2 py-1.5 whitespace-nowrap"
                      labelClassName="gap-1 text-xs whitespace-nowrap"
                    >
                      <span className="sc-emoji">🔒</span>
                      <span>无尽塔 (第10章)</span>
                    </JuicyButton>
                  )}

                  {isBountyReady ? (
                    <JuicyButton
                      data-testid="btn-open-daily-bounty"
                      variant="crimson"
                      size="sm"
                      onClick={() => {
                        soundDirector.unlock();
                        soundDirector.playButtonUp();
                        setIsBountyModalOpen(true);
                      }}
                      className="min-h-[44px] w-full"
                      faceClassName="px-2 py-1.5 whitespace-nowrap"
                      labelClassName="gap-1 text-xs whitespace-nowrap"
                    >
                      <span className="sc-emoji">{todayBounty.icon}</span>
                      <span>
                        {freeBountyTicketsLeft > 0
                          ? `元素悬赏 · ${freeBountyTicketsLeft}/${DAILY_BOUNTY_FREE_TICKETS}`
                          : '元素悬赏'}
                      </span>
                    </JuicyButton>
                  ) : (
                    <JuicyButton
                      data-testid="btn-open-daily-bounty"
                      variant="slate"
                      size="sm"
                      onClick={() => {
                        soundDirector.playButtonDown();
                        showToast('通关第 5 章解锁【每日元素霸主悬赏】');
                      }}
                      className="min-h-[44px] w-full opacity-85"
                      faceClassName="px-2 py-1.5 whitespace-nowrap"
                      labelClassName="gap-1 text-xs whitespace-nowrap"
                    >
                      <span className="sc-emoji">🔒</span>
                      <span>元素悬赏 (第6章)</span>
                    </JuicyButton>
                  )}
                </div>
              ) : (
                <JuicyButton
                  data-testid="btn-start-endless"
                  variant="slate"
                  size="sm"
                  onClick={() => {
                    soundDirector.playButtonDown();
                    showToast('第 6 章开启【每日元素悬赏】，第 10 章开启【无尽魔塔】');
                  }}
                  className="min-h-[44px] w-full max-w-[360px]"
                  faceClassName="px-3 py-1.5 whitespace-nowrap"
                  labelClassName="text-xs whitespace-nowrap"
                >
                  <span className="sc-emoji">🔒</span>
                  <span>元素悬赏(第6章) · 无尽魔塔(第10章)</span>
                </JuicyButton>
              )}
            </div>
          </>
        )}

        {/* ZONE 4: Native 5-Tab Bottom Dock (冒险 | 法师 | 祈愿 | 装备 | 天赋) */}
        <nav aria-label="主城导航" className="grid shrink-0 grid-cols-5 gap-1.5 pt-0.5">
          <JuicyButton
            data-testid="tab-adventure"
            variant={effectiveTab === 'adventure' ? 'blue' : 'slate'}
            size="md"
            onClick={() => handleTrySwitchTab('adventure')}
            className="min-h-[54px] w-full"
            faceClassName="flex-col gap-0.5 px-1 py-1 whitespace-nowrap"
            labelClassName="flex-col gap-0.5 text-[11px] leading-none whitespace-nowrap"
          >
            <span className="sc-emoji text-base leading-none">⚔️</span>
            <span>冒险</span>
          </JuicyButton>

          <JuicyButton
            data-testid="tab-mages"
            variant={effectiveTab === 'mages' ? 'gold' : 'slate'}
            size="md"
            badgeCount={displayedMageBadge}
            onClick={() => handleTrySwitchTab('mages')}
            className={`min-h-[54px] w-full ${!isMagesUnlocked ? 'opacity-80' : ''}`}
            faceClassName="flex-col gap-0.5 px-1 py-1 whitespace-nowrap"
            labelClassName={`flex-col gap-0.5 text-[11px] leading-none whitespace-nowrap ${
              !isMagesUnlocked ? 'text-slate-300' : ''
            }`}
          >
            <span className="sc-emoji text-base leading-none">
              {isMagesUnlocked ? '🧙' : '🔒'}
            </span>
            <span>法师</span>
          </JuicyButton>

          <JuicyButton
            data-testid="tab-summon"
            variant={effectiveTab === 'summon' ? 'crimson' : 'slate'}
            size="md"
            badgeCount={displayedSummonBadge}
            onClick={() => handleTrySwitchTab('summon')}
            className={`min-h-[54px] w-full ${!isSummonUnlocked ? 'opacity-80' : ''}`}
            faceClassName="flex-col gap-0.5 px-1 py-1 whitespace-nowrap"
            labelClassName={`flex-col gap-0.5 text-[11px] leading-none whitespace-nowrap ${
              !isSummonUnlocked ? 'text-slate-300' : ''
            }`}
          >
            <span className="sc-emoji text-base leading-none">
              {isSummonUnlocked ? '🔮' : '🔒'}
            </span>
            <span>祈愿</span>
          </JuicyButton>

          <JuicyButton
            data-testid="tab-gear"
            variant={effectiveTab === 'gear' ? 'purple' : 'slate'}
            size="md"
            badgeCount={displayedGearBadge}
            onClick={() => handleTrySwitchTab('gear')}
            className="min-h-[54px] w-full"
            faceClassName="flex-col gap-0.5 px-1 py-1 whitespace-nowrap"
            labelClassName="flex-col gap-0.5 text-[11px] leading-none whitespace-nowrap"
          >
            <span className="sc-emoji text-base leading-none">🛡️</span>
            <span>装备</span>
          </JuicyButton>

          <JuicyButton
            data-testid="tab-talents"
            variant={effectiveTab === 'talents' ? 'green' : 'slate'}
            size="md"
            badgeCount={displayedTalentBadge}
            onClick={() => handleTrySwitchTab('talents')}
            className={`min-h-[54px] w-full ${!isTalentsUnlocked ? 'opacity-80' : ''}`}
            faceClassName="flex-col gap-0.5 px-1 py-1 whitespace-nowrap"
            labelClassName={`flex-col gap-0.5 text-[11px] leading-none whitespace-nowrap ${
              !isTalentsUnlocked ? 'text-slate-300' : ''
            }`}
          >
            <span className="sc-emoji text-base leading-none">
              {isTalentsUnlocked ? '🐾' : '🔒'}
            </span>
            <span>天赋</span>
          </JuicyButton>
        </nav>
      </div>

      {/* Quest / Achievement / 7-Day Login Hub Modal (Mounted at root above z-10 shell & z-50 toast) */}
      {questHubOpen && (
        <Suspense fallback={null}>
          <QuestHubModal onClose={() => setQuestHubOpen(false)} />
        </Suspense>
      )}

      {/* 100-Chapter × 10-Realm Interactive Map & Star Milestone Chest Modal */}
      {isMapModalOpen && (
        <Suspense fallback={SHEET_LOADING_FALLBACK}>
          <ChapterMapModal onClose={() => setIsMapModalOpen(false)} />
        </Suspense>
      )}

      {/* 12h Astral Patrol & Quick Patrol Modal (Gated behind Ch.3+) */}
      {isPatrolModalOpen && isPatrolReady && (
        <div
          data-testid="patrol-modal"
          onClick={() => setIsPatrolModalOpen(false)}
          className="safe-modal-overlay fixed inset-0 z-50 mx-auto flex h-full w-full max-w-[480px] items-center justify-center bg-[#060914]/88 px-3.5 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop sc-card relative flex max-h-full w-full max-w-[380px] flex-col gap-3 overflow-y-auto p-4"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 whitespace-nowrap">
                <img
                  src="/assets/sprites/icon_chest_gold.png"
                  alt=""
                  aria-hidden="true"
                  className="h-6 w-6 object-contain"
                />
                <h2 className="sc-title-stroke text-xl text-amber-200">星界巡逻收益</h2>
              </div>

              <JuicyButton
                data-testid="btn-close-patrol"
                variant="crimson"
                size="icon"
                aria-label="关闭巡逻弹窗"
                onClick={() => setIsPatrolModalOpen(false)}
                className="min-h-[46px] min-w-[46px] shrink-0"
              >
                ✕
              </JuicyButton>
            </div>

            {/* Elapsed Patrol Progress Card (Up to 12h / 720m) */}
            <div className="flex flex-col gap-2 rounded-2xl border-2 border-[#1d284b] bg-[#10162d]/95 p-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="sc-pill-stroke text-sky-200">
                  已累计 {Math.floor(patrolPreview.elapsedMinutes / 60)}小时{' '}
                  {patrolPreview.elapsedMinutes % 60}分 ({patrolPreview.elapsedMinutes}/
                  {PATROL_MAX_MINUTES}分钟)
                </span>
                <span className="sc-pill-stroke rounded-full bg-amber-900/75 px-2 py-0.5 text-[10px] text-amber-200">
                  第 {save.unlockedChapter} 章产率
                </span>
              </div>

              <div className="relative h-3 w-full overflow-hidden rounded-full border border-black bg-[#090d1c] p-0.5">
                <div
                  style={{
                    width: `${Math.min(
                      100,
                      (patrolPreview.elapsedMinutes / PATROL_MAX_MINUTES) * 100,
                    )}%`,
                  }}
                  className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] via-[#a855f7] to-[#facc15] transition-all duration-300"
                />
              </div>

              <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-300">
                <span>离线与在线自动累积</span>
                <span>最多储存 12 小时 (720 分钟)</span>
              </div>

              {/* Live Accumulated Loot Preview */}
              <div className="mt-0.5 grid grid-cols-3 gap-1.5 rounded-xl border border-[#1a2342] bg-[#0b1022] p-2">
                <div className="flex flex-col items-center gap-0.5">
                  <CoinIcon size={18} />
                  <span className="sc-pill-stroke text-xs text-amber-300">
                    +{patrolPreview.gold.toLocaleString()}
                  </span>
                  <span className="text-[9.5px] font-bold text-slate-400">金币</span>
                </div>
                <div className="flex flex-col items-center gap-0.5">
                  <CrystalIcon size={18} />
                  <span className="sc-pill-stroke text-xs text-fuchsia-300">
                    +{patrolPreview.crystals}
                  </span>
                  <span className="text-[9.5px] font-bold text-slate-400">秘术晶石</span>
                </div>
                <div className="flex flex-col items-center gap-0.5">
                  <span className="sc-emoji text-base leading-none">🛡️</span>
                  <span className="sc-pill-stroke text-xs text-emerald-300">
                    ×{patrolPreview.gearDropCount}
                  </span>
                  <span className="text-[9.5px] font-bold text-slate-400">随机装备</span>
                </div>
              </div>

              <JuicyButton
                data-testid="btn-claim-offline-patrol"
                variant={
                  patrolPreview.elapsedMinutes >= PATROL_MIN_CLAIM_MINUTES
                    ? 'gold'
                    : 'slate'
                }
                size="md"
                disabled={patrolPreview.elapsedMinutes < PATROL_MIN_CLAIM_MINUTES}
                onClick={handleClaimOfflinePatrol}
                className="min-h-[48px] w-full"
                faceClassName="px-3 py-1.5 whitespace-nowrap"
                labelClassName="text-sm whitespace-nowrap"
              >
                <span className="sc-emoji">🎁</span>
                <span>
                  {patrolPreview.elapsedMinutes >= PATROL_MIN_CLAIM_MINUTES
                    ? '领取巡逻收益'
                    : `满 ${PATROL_MIN_CLAIM_MINUTES} 分钟可领`}
                </span>
              </JuicyButton>
            </div>

            {/* Quick Patrol (Instant 4 Hours / 240m Yield) */}
            <div className="flex flex-col gap-2 rounded-2xl border-2 border-purple-400/50 bg-gradient-to-b from-[#1e193b] to-[#11152c] p-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="sc-pill-stroke text-amber-200">
                  ⚡ 快速巡逻 (4小时收益)
                </span>
                <span className="sc-pill-stroke rounded-full bg-black/50 px-2 py-0.5 text-[10px] text-sky-200">
                  今日剩余 {quickPatrolsLeftToday}/{QUICK_PATROL_DAILY_LIMIT}
                </span>
              </div>

              <div className="flex items-center justify-around rounded-xl border border-white/10 bg-[#0b1022]/90 py-1.5 text-xs">
                <span className="inline-flex items-center gap-1">
                  <CoinIcon size={14} />
                  <span className="sc-pill-stroke text-amber-300">
                    +{quickPatrolRewardPreview.gold.toLocaleString()}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <CrystalIcon size={14} />
                  <span className="sc-pill-stroke text-fuchsia-300">
                    +{quickPatrolRewardPreview.crystals}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="sc-emoji text-xs">🛡️</span>
                  <span className="sc-pill-stroke text-emerald-300">
                    装备 ×{quickPatrolRewardPreview.gearDropCount}
                  </span>
                </span>
              </div>

              <JuicyButton
                data-testid="btn-claim-quick-patrol"
                variant={
                  quickPatrolsLeftToday <= 0
                    ? 'slate'
                    : patrolPreview.freeQuickLeft > 0
                      ? 'green'
                      : save.gems >= QUICK_PATROL_GEM_COST
                        ? 'purple'
                        : 'slate'
                }
                size="md"
                disabled={quickPatrolsLeftToday <= 0}
                onClick={handleClaimQuickPatrol}
                className="min-h-[48px] w-full"
                faceClassName="px-3 py-1.5 whitespace-nowrap"
                labelClassName="gap-1.5 text-xs whitespace-nowrap"
              >
                <span className="sc-emoji">⚡</span>
                <span>快速巡逻 (4小时收益)</span>
                {quickPatrolsLeftToday <= 0 ? (
                  <span className="rounded-full bg-black/45 px-2 py-0.5 text-[10px] text-slate-300">
                    今日已满
                  </span>
                ) : patrolPreview.freeQuickLeft > 0 ? (
                  <span className="rounded-full bg-black/45 px-2 py-0.5 text-[10px] text-amber-200">
                    今日免费 1/1
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-black/45 px-2 py-0.5 text-[10px]">
                    <GemIcon size={12} />
                    <span className="text-sky-200">{QUICK_PATROL_GEM_COST}</span>
                  </span>
                )}
              </JuicyButton>
            </div>
          </div>
        </div>
      )}

      {/* Daily Elemental Boss Bounty Modal (4-Tier Composite Scaling — BOUNTY ONLY, Gated behind Ch.6+) */}
      {isBountyModalOpen && isBountyReady && (() => {
        const tier1Profile = computeDailyBountyDifficultyProfile(save, todayBounty.id, 1);
        return (
          <div
            data-testid="daily-bounty-modal"
            onClick={() => setIsBountyModalOpen(false)}
            className="safe-modal-overlay fixed inset-0 z-50 mx-auto flex h-full w-full max-w-[480px] items-center justify-center bg-[#060914]/88 px-3 backdrop-blur-xs"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-modal-pop sc-card relative flex max-h-full w-full max-w-[396px] flex-col gap-2.5 overflow-y-auto p-3.5"
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span className="sc-emoji text-lg">{todayBounty.icon}</span>
                  <h2 className="sc-title-stroke text-lg text-amber-200">
                    每日元素霸主悬赏
                  </h2>
                </div>

                <JuicyButton
                  data-testid="btn-close-daily-bounty"
                  variant="crimson"
                  size="icon"
                  aria-label="关闭悬赏弹窗"
                  onClick={() => setIsBountyModalOpen(false)}
                  className="min-h-[46px] min-w-[46px] shrink-0"
                >
                  ✕
                </JuicyButton>
              </div>

              {/* Today's Boss Showcase Banner + Weakness Counter + Composite Power Scaling Transparency Strip */}
              <div className="relative flex shrink-0 flex-col gap-2 overflow-hidden rounded-2xl border-2 border-amber-400/75 bg-gradient-to-br from-[#23193f] via-[#151c38] to-[#0d1226] p-2.5">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    data-testid="btn-bounty-boss-inspect"
                    aria-label={`查看首领${todayBounty.name}信息`}
                    onClick={() => {
                      soundDirector.unlock();
                      soundDirector.playButtonUp();
                      openQuickInspect(`monster:${todayBounty.bossKind}`);
                    }}
                    className="relative flex h-16 w-16 min-h-[48px] min-w-[48px] shrink-0 cursor-pointer items-center justify-center rounded-2xl border-2 border-amber-300/80 bg-[#0b1022]/90 p-1.5 shadow-md transition-transform active:scale-95"
                  >
                    <img
                      src={todayBounty.bossSpritePath}
                      alt={todayBounty.name}
                      className="h-13 w-13 object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.85)]"
                    />
                    <span className="sc-pill-stroke absolute -top-1.5 -right-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-[#120c22] bg-purple-600 text-[9px] leading-none text-amber-200">
                      ?
                    </span>
                  </button>

                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="sc-pill-stroke rounded-full border border-black/80 bg-purple-700/90 px-2 py-0.5 text-[10px] text-amber-200">
                        {todayBounty.title}
                      </span>
                      <span className="sc-pill-stroke whitespace-nowrap rounded-full border border-sky-400/50 bg-sky-950/85 px-2 py-0.5 text-[10px] text-sky-200">
                        {freeBountyTicketsLeft > 0
                          ? `免费讨伐 ${freeBountyTicketsLeft}/${DAILY_BOUNTY_FREE_TICKETS}`
                          : `额外讨伐 ${extraBountyTicketsLeft}/${DAILY_BOUNTY_MAX_EXTRA_TICKETS}`}
                      </span>
                    </div>
                    <h3 className="sc-title-stroke truncate text-base text-white">
                      {todayBounty.name}
                    </h3>
                    <p className="text-[10.5px] leading-snug font-bold text-slate-300">
                      {todayBounty.subtitle}
                    </p>
                  </div>
                </div>

                {/* Transparent Composite Scaling Strip (Daily Bounty ONLY) */}
                <div
                  data-testid="bounty-composite-scaling-banner"
                  className="flex flex-wrap items-center justify-between gap-1 rounded-xl border border-cyan-400/45 bg-cyan-950/45 px-2.5 py-1.5 text-[10px]"
                >
                  <span className="sc-pill-stroke text-cyan-200">
                    ⚔️ 战力 {tier1Profile.heroPower.toLocaleString()} · 第{tier1Profile.anchorChapter}章进度 · 动态适配 {tier1Profile.powerHpMult}×
                  </span>
                  <span className="font-bold text-amber-200">
                    收益同步 ×{tier1Profile.rewardScale}（仅悬赏生效）
                  </span>
                </div>

                {/* Weakness Counter Chip + 1-Tap Quick Switch Recommended Mage */}
                <div className="flex flex-col gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-950/40 px-2.5 py-2">
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="sc-emoji text-xs">⚡</span>
                    <span className="sc-pill-stroke text-emerald-200">
                      {todayBounty.weaknessChip}
                    </span>
                  </div>

                  {activeMageId === todayBounty.featuredMageId ? (
                    <div className="flex items-center justify-center gap-1 rounded-lg border border-amber-300/60 bg-emerald-800/75 px-2.5 py-1 text-[11px]">
                      <span className="sc-emoji text-xs">👑</span>
                      <span className="sc-pill-stroke text-amber-200">
                        已派推荐克制法师【{featuredBountyMageMeta.shortName}】上场
                      </span>
                    </div>
                  ) : ownsFeaturedBountyMage ? (
                    <JuicyButton
                      data-testid="btn-bounty-switch-mage"
                      variant="green"
                      size="sm"
                      onClick={() => {
                        soundDirector.unlock();
                        if (selectMage(todayBounty.featuredMageId)) {
                          soundDirector.playStarStamp(2);
                          showToast(
                            `已切换推荐克制法师【${featuredBountyMageMeta.name}】上场！`,
                          );
                        }
                      }}
                      className="min-h-[44px] w-full"
                      faceClassName="px-3 py-1 whitespace-nowrap"
                      labelClassName="gap-1 text-xs whitespace-nowrap"
                    >
                      <span className="sc-emoji">⚡</span>
                      <span>一键切换推荐法师 ({featuredBountyMageMeta.shortName})</span>
                    </JuicyButton>
                  ) : (
                    <span className="text-[10px] font-bold text-amber-200/90">
                      讨伐可定向获取【{featuredBountyMageMeta.shortName}魂晶】解锁克制大魔导
                    </span>
                  )}
                </div>
              </div>

              {/* 4 Difficulty Tiers (1: 先锋, 2: 大师, 3: 炼狱, 4: 神话极境) */}
              <div className="flex flex-col gap-2">
                {([1, 2, 3, 4] as const).map((tier) => {
                  const profile = computeDailyBountyDifficultyProfile(save, todayBounty.id, tier);
                  const tierUnlocked = isDailyBountyTierUnlocked(save, tier);
                  const reqChapter = getDailyBountyTierUnlockChapter(tier);
                  const isClearedToday = bountyClearedTiers.includes(tier);
                  const rw = getBountyClearRewards(profile.scaledRewards, !isClearedToday);

                  return (
                    <div
                      key={tier}
                      data-testid={`bounty-tier-card-${tier}`}
                      className={`flex items-center justify-between gap-2 rounded-2xl border-2 p-2.5 ${
                        !tierUnlocked
                          ? 'border-slate-600/60 bg-[#101628]/85 opacity-80'
                          : tier === 4
                            ? 'border-[#ff6b81] bg-gradient-to-r from-[#4a0e1d] via-[#3c1045] to-[#1a1338] shadow-[0_0_12px_rgba(244,63,94,0.35)]'
                            : tier === 3
                              ? 'border-[#ffe066] bg-gradient-to-r from-[#45101a] via-[#32122f] to-[#1e1538]'
                              : tier === 2
                                ? 'border-purple-400/70 bg-gradient-to-r from-[#281847] to-[#151c36]'
                                : 'border-sky-400/65 bg-gradient-to-r from-[#17284a] to-[#111930]'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="sc-pill-stroke text-xs text-amber-200">
                            {tier}阶 · {profile.tierLabel}
                          </span>
                          <span className="rounded-full bg-black/55 px-1.5 py-0.5 text-[9px] font-extrabold text-cyan-200">
                            强度 ×{profile.effectiveHpMult}
                          </span>
                          {!tierUnlocked ? (
                            <span className="sc-pill-stroke rounded-full bg-slate-700/90 px-1.5 py-0.5 text-[9px] text-slate-200">
                              🔒 第{reqChapter}章解锁
                            </span>
                          ) : isClearedToday ? (
                            <span className="sc-pill-stroke rounded-full bg-emerald-700/90 px-1.5 py-0.5 text-[9px] text-emerald-100">
                              今日已首通 · 再战收益减半
                            </span>
                          ) : (
                            <span className="sc-pill-stroke rounded-full bg-amber-600/85 px-1.5 py-0.5 text-[9px] text-white">
                              {rw.ascendCores > 0 ? '首通额外宝石和神石' : '首通额外宝石'}
                            </span>
                          )}
                        </div>

                        {/* Scaled Rewards Preview */}
                        <div className="flex flex-wrap items-center gap-1 text-[9.5px]">
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-sky-400/45 bg-black/50 px-1.5 py-0.5">
                            <SoulShardIcon size={11} />
                            <span className="sc-pill-stroke text-sky-200">
                              {featuredBountyMageMeta.shortName}+{rw.mageShards}
                            </span>
                          </span>

                          <span className="inline-flex items-center gap-0.5 rounded-full border border-fuchsia-400/40 bg-black/50 px-1.5 py-0.5">
                            <CrystalIcon size={11} />
                            <span className="sc-pill-stroke text-fuchsia-200">
                              +{rw.crystals}
                            </span>
                          </span>

                          <span className="inline-flex items-center gap-0.5 rounded-full border border-pink-400/40 bg-black/50 px-1.5 py-0.5">
                            <AstralEmberIcon size={11} />
                            <span className="sc-pill-stroke text-amber-100">
                              +{rw.astralEmbers}
                            </span>
                          </span>

                          {rw.ascendCores > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded-full border border-[#ffe066] bg-gradient-to-r from-[#dc2626] to-[#b45309] px-1.5 py-0.5">
                              <span className="sc-emoji text-[9.5px]">👑</span>
                              <span className="sc-pill-stroke text-amber-100">
                                神石+{rw.ascendCores}
                              </span>
                            </span>
                          )}

                          <span className="inline-flex items-center gap-0.5 rounded-full bg-black/45 px-1.5 py-0.5">
                            <CoinIcon size={10} />
                            <span className="sc-pill-stroke text-amber-300">
                              +{rw.gold}
                            </span>
                          </span>

                          {!isClearedToday && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-black/45 px-1.5 py-0.5">
                              <GemIcon size={10} />
                              <span className="sc-pill-stroke text-sky-200">
                                +{rw.gems}
                              </span>
                            </span>
                          )}
                        </div>
                      </div>

                      <JuicyButton
                        data-testid={`btn-start-bounty-tier-${tier}`}
                        disabled={tierUnlocked && bountyExhausted}
                        variant={
                          !tierUnlocked
                            ? 'slate'
                            : tier >= 3
                              ? 'gold'
                              : 'crimson'
                        }
                        size="sm"
                        onClick={() => {
                          if (!tierUnlocked) {
                            soundDirector.playButtonDown();
                            showToast(`通关第 ${reqChapter - 1} 章解锁【${tier}阶·${profile.tierLabel}】`);
                            return;
                          }
                          handleStartBountyTier(tier);
                        }}
                        className="min-h-[48px] min-w-[78px] shrink-0"
                        faceClassName="px-2 py-1 whitespace-nowrap"
                        labelClassName="flex-col gap-0.5 text-xs whitespace-nowrap"
                      >
                        {!tierUnlocked ? (
                          <>
                            <span className="sc-emoji text-xs">🔒</span>
                            <span className="text-[10px]">第{reqChapter}章</span>
                          </>
                        ) : bountyExhausted ? (
                          <span>今日已用完</span>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-1">
                              <span className="sc-emoji text-xs">⚔️</span>
                              <span>讨伐</span>
                            </span>
                            {costGemsNow === 0 ? (
                              <span className="rounded-full bg-black/45 px-1.5 py-0.5 text-[9.5px] text-emerald-200">
                                免费
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-black/45 px-1.5 py-0.5 text-[9.5px]">
                                <GemIcon size={10} />
                                <span className="text-sky-200">{costGemsNow}</span>
                              </span>
                            )}
                          </>
                        )}
                      </JuicyButton>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

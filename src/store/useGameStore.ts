import { create } from 'zustand';
import { soundDirector } from '../audio/SoundDirector';
import {
  type QuestTabBadgeFlags,
  claimAchievement,
  claimActivityChest,
  claimLoginReward,
  claimQuest,
  getQuestTabBadgeFlags,
  recordQuestProgress,
} from './questLogic';
import type { QuestMetric } from '../core/contracts';
import {
  CHAPTER_CONFIGS,
  type StarMilestoneDef,
  getChapterById,
} from '../core/catalog';
import {
  CODEX_DISCOVERY_GEM_REWARD,
  getCodexEntryById,
  getUnclaimedCodexIds,
} from '../core/codexCatalog';
import {
  createCombatRun,
  createDailyBountyCombatRun,
  performTacticalStep,
  applyEndlessStartFloor,
  getEndlessSkipStartFloor,
} from '../core/combatEngine';
import {
  type BoardPropKind,
  type CodexCategoryId,
  type CombatRunState,
  type DailyBountyTier,
  type GearItemData,
  type GearSetId,
  type GearSlotId,
  type MageHeroId,
  type PendingReforgePreview,
  type PersistentSave,
  type PetId,
  type SummonBannerId,
  TOTAL_CAMPAIGN_CHAPTERS,
  type TalentKeystoneId,
  type TalentNodeId,
  type TutorialStepId,
} from '../core/contracts';
import {
  getDailyBountyByDayKey,
  getDailySummonBanner,
  getDailySummonBanners,
  getLocalDayKey,
} from '../core/mageArsenalCatalog';
import {
  AUTOSAVE_RUN_KEY,
  CHECKPOINT_SAFE_PHASES,
  type SerializedBall,
  type SerializedRunState,
  bumpCheckpointHydrationEpoch,
  hydrateCheckpointFromNativePreferences,
  loadAutoSavedRun,
  persistAutoSavedRun,
} from './checkpointPersistence';
import {
  type FlexibleGearTarget,
  type GearTargetLocation,
  type RelicAscendMode,
  type RelicAscendPreview,
  ascendRelicGearState,
  batchSmeltInventoryState,
  claimStarMilestoneState,
  confirmReforgePreviewState,
  convertGearSetState,
  equipInventoryItemState,
  getMergeFodderPreview,
  getRelicAscendPreview,
  mergeThreeInOneState,
  openTreasureChestState,
  reforgeGearAffixesState,
  rollChestGearTier,
  rollScaledDropTier,
  smartBatchMergeState,
  smeltInventoryItemState,
  sortInventoryState,
  startReforgePreviewState,
  toggleLockInventoryItemState,
  upgradeEquippedSlotState,
} from './gearVaultLogic';
import {
  type SettlementSummary,
  type SummonBatchResult,
  awakenMageStarState,
  claimOfflinePatrolState,
  claimQuickPatrolState,
  claimWaveMilestoneChestState,
  collectDiscoveredIdsFromRun,
  computeBattleSettlement,
  exchangeEmberShopItemState,
  exchangeEmberShopState,
  getRemainingShardsForFiveStars,
  grantMageShardsWithOverflow,
  isMageAtFiveStarShardCap,
  levelUpMageState,
  performSummonPull,
  performSummonPullState,
  recordRunQuestProgress,
  rollSingleSummon,
  salvageUnsettledRunIntoSave,
  selectMageState,
  selectPetState,
  selectSmartMageShardRecipient,
  sweepChapterState,
  unlockMageWithShardsState,
  unlockOrUpgradePetState,
  unlockTalentKeystoneState,
  upgradeParagonState,
  upgradeTalentState,
} from './mageSummonLogic';
import {
  GEAR_SLOT_UNLOCK_CHAPTER,
  PROGRESSION_ROADMAP,
  type ProgressionMilestoneEntry,
  UNLOCK_CHAPTER,
  getDailyBountyTierUnlockChapter,
  getGearSlotUnlockChapter,
  getSummonBannerUnlockChapter,
  getUnlockedGearSlots,
  isDailyBountyTierUnlocked,
  isDailyBountyUnlocked,
  isEndlessTowerUnlocked,
  isGearForgeUnlocked,
  isGearSlotUnlocked,
  isGearUpgradeUnlocked,
  isKeystonesUnlocked,
  isMagesTabUnlocked,
  isPatrolUnlocked,
  isPetsUnlocked,
  isSummonBannerUnlocked,
  isSummonTabUnlocked,
  isTalentsTabUnlocked,
  isTreasureChestUnlocked,
} from './progressionGates';
import {
  LEGACY_SAVE_CODE_PREFIX,
  SAVE_CODE_PREFIX,
  SAVE_PERSIST_DEBOUNCE_MS,
  SAVE_STORAGE_KEY,
  buildDefaultMagesRecord,
  createDefaultStarterSave,
  drawGachaRandom,
  drawMetaRandom,
  enrichGearItemIfNeeded,
  flushPendingSave,
  loadSaveSyncFromLocalStorage,
  nextMetaRandom,
  persistSaveDualLayer,
  hydrateSaveFromNativePreferences,
  LAST_GOOD_BACKUP_KEY,
  PRE_IMPORT_BACKUP_KEY,
  readBackupSave,
  writeBackupSave,
} from './savePersistence';
import {
  ALL_GEAR_SLOTS,
  getBountyEntry,
  CHEST_GEM_COST,
  DAILY_BOUNTY_EXTRA_GEM_COST,
  DAILY_BOUNTY_FREE_TICKETS,
  DAILY_BOUNTY_MAX_EXTRA_TICKETS,
  HARD_PITY_CAP,
  PATROL_MAX_MINUTES,
  PATROL_MIN_CLAIM_MINUTES,
  type PatrolRewardPreview,
  QUICK_PATROL_DAILY_LIMIT,
  QUICK_PATROL_FREE_DAILY,
  QUICK_PATROL_GEM_COST,
  QUICK_PATROL_MINUTES,
  REFORGE_CRYSTAL_COST,
  REFORGE_GOLD_COST,
  RELIC_ASCEND_NORMAL_FODDER_COUNT,
  RELIC_ASCEND_RELIC_MERGE_FODDER_COUNT,
  RELIC_ASCEND_T3_MERGE_CRYSTAL_COST,
  RELIC_ASCEND_T3_MERGE_GOLD_COST,
  RELIC_ASCEND_T3_NORMAL_CRYSTAL_COST,
  RELIC_ASCEND_T3_NORMAL_GOLD_COST,
  RELIC_ASCEND_T4_MERGE_CRYSTAL_COST,
  RELIC_ASCEND_T4_MERGE_GOLD_COST,
  RELIC_ASCEND_T4_NORMAL_CRYSTAL_COST,
  RELIC_ASCEND_T4_NORMAL_GOLD_COST,
  SET_CONVERT_CRYSTAL_COST,
  SET_CONVERT_GOLD_COST,
  SINGLE_SUMMON_GEM_COST,
  SWEEP_DAILY_LIMIT,
  SWEEP_FREE_DAILY,
  SWEEP_GEM_COST,
  SWEEP_MIN_STARS,
  TEN_SUMMON_GEM_COST,
  canAffordAnyGearUpgrade,
  computePatrolRewardPreview,
  computePatrolRewardsForMinutes,
  countAffordableUpgrades,
  countMergeableTriplets,
  getBatchSmeltableItems,
  getBranchTotalLevels,
  getClaimableStarMilestones,
  getClaimableWaveChestsCount,
  getCodexNotificationCount,
  getGearNotificationCount,
  getGearSmeltReward,
  getGearUpgradeCost,
  getMageNotificationCount,
  getParagonUpgradeCost,
  getPetUpgradeCost,
  getSummonNotificationCount,
  getTalentAndPetNotificationCount,
  getTalentUpgradeCost,
  getTotalEarnedStars,
  isDailyFreeChestAvailable,
  isParagonUnlocked,
  isWaveMilestoneChestClaimable,
} from './storeSelectorsAndBadges';

export {
  ALL_GEAR_SLOTS,
  AUTOSAVE_RUN_KEY,
  CHEST_GEM_COST,
  DAILY_BOUNTY_EXTRA_GEM_COST,
  DAILY_BOUNTY_FREE_TICKETS,
  DAILY_BOUNTY_MAX_EXTRA_TICKETS,
  GEAR_SLOT_UNLOCK_CHAPTER,
  HARD_PITY_CAP,
  LEGACY_SAVE_CODE_PREFIX,
  PATROL_MAX_MINUTES,
  PATROL_MIN_CLAIM_MINUTES,
  PROGRESSION_ROADMAP,
  QUICK_PATROL_DAILY_LIMIT,
  QUICK_PATROL_FREE_DAILY,
  QUICK_PATROL_GEM_COST,
  QUICK_PATROL_MINUTES,
  REFORGE_CRYSTAL_COST,
  REFORGE_GOLD_COST,
  RELIC_ASCEND_NORMAL_FODDER_COUNT,
  RELIC_ASCEND_RELIC_MERGE_FODDER_COUNT,
  RELIC_ASCEND_T3_MERGE_CRYSTAL_COST,
  RELIC_ASCEND_T3_MERGE_GOLD_COST,
  RELIC_ASCEND_T3_NORMAL_CRYSTAL_COST,
  RELIC_ASCEND_T3_NORMAL_GOLD_COST,
  RELIC_ASCEND_T4_MERGE_CRYSTAL_COST,
  RELIC_ASCEND_T4_MERGE_GOLD_COST,
  RELIC_ASCEND_T4_NORMAL_CRYSTAL_COST,
  RELIC_ASCEND_T4_NORMAL_GOLD_COST,
  SAVE_CODE_PREFIX,
  SAVE_PERSIST_DEBOUNCE_MS,
  SAVE_STORAGE_KEY,
  SET_CONVERT_CRYSTAL_COST,
  SET_CONVERT_GOLD_COST,
  SINGLE_SUMMON_GEM_COST,
  SWEEP_DAILY_LIMIT,
  SWEEP_FREE_DAILY,
  SWEEP_GEM_COST,
  SWEEP_MIN_STARS,
  TEN_SUMMON_GEM_COST,
  UNLOCK_CHAPTER,
  ascendRelicGearState,
  buildDefaultMagesRecord,
  canAffordAnyGearUpgrade,
  claimOfflinePatrolState,
  claimQuickPatrolState,
  claimWaveMilestoneChestState,
  computePatrolRewardPreview,
  computePatrolRewardsForMinutes,
  confirmReforgePreviewState,
  countAffordableUpgrades,
  countMergeableTriplets,
  drawGachaRandom,
  drawMetaRandom,
  enrichGearItemIfNeeded,
  exchangeEmberShopItemState,
  exchangeEmberShopState,
  flushPendingSave,
  getBatchSmeltableItems,
  getBranchTotalLevels,
  getClaimableStarMilestones,
  getClaimableWaveChestsCount,
  getCodexNotificationCount,
  getDailyBountyTierUnlockChapter,
  getDailySummonBanner,
  getDailySummonBanners,
  getGearNotificationCount,
  getGearSlotUnlockChapter,
  getGearSmeltReward,
  getGearUpgradeCost,
  getMageNotificationCount,
  getMergeFodderPreview,
  getParagonUpgradeCost,
  getPetUpgradeCost,
  getQuestTabBadgeFlags,
  getRelicAscendPreview,
  getRemainingShardsForFiveStars,
  getSummonBannerUnlockChapter,
  getSummonNotificationCount,
  getTalentAndPetNotificationCount,
  getTalentUpgradeCost,
  getTotalEarnedStars,
  getUnlockedGearSlots,
  grantMageShardsWithOverflow,
  hydrateCheckpointFromNativePreferences,
  isDailyBountyTierUnlocked,
  isDailyBountyUnlocked,
  isDailyFreeChestAvailable,
  isEndlessTowerUnlocked,
  isGearForgeUnlocked,
  isGearSlotUnlocked,
  isGearUpgradeUnlocked,
  isKeystonesUnlocked,
  isMageAtFiveStarShardCap,
  isMagesTabUnlocked,
  isParagonUnlocked,
  isPatrolUnlocked,
  isPetsUnlocked,
  isSummonBannerUnlocked,
  isSummonTabUnlocked,
  isTalentsTabUnlocked,
  isTreasureChestUnlocked,
  isWaveMilestoneChestClaimable,
  loadAutoSavedRun,
  nextMetaRandom,
  performSummonPull,
  performSummonPullState,
  persistAutoSavedRun,
  recordRunQuestProgress,
  rollChestGearTier,
  rollScaledDropTier,
  rollSingleSummon,
  selectSmartMageShardRecipient,
  smartBatchMergeState,
  startReforgePreviewState,
  sweepChapterState,
  upgradeParagonState,
};
export type {
  FlexibleGearTarget,
  GearTargetLocation,
  PatrolRewardPreview,
  ProgressionMilestoneEntry,
  QuestTabBadgeFlags,
  RelicAscendMode,
  RelicAscendPreview,
  SerializedBall,
  SerializedRunState,
  SettlementSummary,
  SummonBatchResult,
};

let checkpointBootEpoch = 0;
const settledOrSalvagedRuns = new WeakSet<CombatRunState>();

function pickUnsettledRun(
  activeRun: CombatRunState | null,
  autoSavedRun: CombatRunState | null,
  runInstanceId: number,
  settledRunInstanceId: number | null,
  includeAutoSaved = true,
): CombatRunState | null {
  const candidate =
    activeRun && settledRunInstanceId !== runInstanceId
      ? activeRun
      : !activeRun && includeAutoSaved
        ? autoSavedRun
        : null;
  if (!candidate || settledOrSalvagedRuns.has(candidate)) {
    return null;
  }
  return candidate;
}

export function createStarterSave(): PersistentSave {
  return createDefaultStarterSave();
}

export type LobbyTabId = 'adventure' | 'mages' | 'summon' | 'gear' | 'talents';

export interface GameStoreState {
  save: PersistentSave;
  screen: 'home' | 'battle';
  activeTab: LobbyTabId;
  activeRun: CombatRunState | null;
  runInstanceId: number;
  settledRunInstanceId: number | null;
  lastSettlement: SettlementSummary | null;
  autoSavedRun: CombatRunState | null;
  hasSavedRun: boolean;
  freeChestAvailable: boolean;
  settingsOpen: boolean;
  codexOpen: boolean;
  codexCategory: CodexCategoryId;
  codexSelectedEntryId: string | null;
  codexSearchQuery: string;
  quickInspectEntryId: string | null;

  setActiveTab: (tab: LobbyTabId) => void;
  selectChapter: (chapterId: number) => void;
  skipPrologueToChapter2: () => {
    skipped: boolean;
    goldGranted: number;
    gemsGranted: number;
    scrollsGranted: number;
  };
  startBattle: (chapterId?: number) => void;
  /** v7.2: optional skip-ahead start floor (clamped to best record − 5) */
  startEndlessTower: (startFloor?: number) => void;
  startDailyBountyBattle: (tier: DailyBountyTier, maxGemCost?: number) => {
    ok: boolean;
    costGems: number;
    error?: string;
  };
  resumeSavedBattle: () => void;
  retryCurrentBattle: (maxBountyGemCost?: number) => void;
  returnToHome: (targetTab?: LobbyTabId) => void;
  saveMidRunCheckpoint: (run: CombatRunState) => void;
  persistVolleyLaunchCheckpoint: (run: CombatRunState) => void;
  triggerTacticalStep: (dir: -1 | 1) => boolean;
  settleBattleRun: (outcome: 'victory' | 'defeat', run: CombatRunState) => SettlementSummary;
  claimQuestReward: (questId: string) => boolean;
  claimQuestActivityChest: (at: number) => boolean;
  claimAchievementReward: (id: string) => boolean;
  claimDailyLogin: () => boolean;

  // Wave Milestone Chests, 3-Star Quick Sweep, and 12h Offline / Quick Patrol
  claimWaveMilestoneChest: (
    chapterId: number,
    slot: 1 | 2 | 3,
  ) => {
    ok: boolean;
    reward: { gold: number; gems: number; crystals: number; wishScrolls: number } | null;
  };
  getPatrolRewardPreview: (nowMs?: number) => PatrolRewardPreview;
  claimOfflinePatrol: (nowMs?: number) => {
    ok: boolean;
    elapsedMinutes: number;
    goldGained: number;
    crystalsGained: number;
    gearsDropped: GearItemData[];
  };
  claimQuickPatrol: (nowMs?: number) => {
    ok: boolean;
    costGems: number;
    goldGained: number;
    crystalsGained: number;
    gearsDropped: GearItemData[];
  };
  sweepChapter: (chapterId: number) => {
    ok: boolean;
    goldGained: number;
    shardsGained: number;
    targetMageId: MageHeroId;
    gearDropped: GearItemData | null;
    costGems: number;
    overflowEmbersGained?: number;
  };

  claimStarMilestone: (starsRequired: number) => {
    ok: boolean;
    milestone: StarMilestoneDef | null;
    item: GearItemData | null;
    autoEquipped: boolean;
  };
  claimAllStarMilestones: () => {
    claimedCount: number;
    totalGems: number;
    totalCrystals: number;
  };
  selectPet: (petId: PetId) => boolean;
  unlockOrUpgradePet: (petId: PetId) => {
    ok: boolean;
    action: 'unlocked' | 'upgraded' | 'none';
    newLevel: number;
  };
  upgradeTalent: (nodeId: TalentNodeId) => { ok: boolean; newLevel: number };
  unlockTalentKeystone: (keystoneId: TalentKeystoneId) => { ok: boolean; label: string };
  upgradeParagon: (maxSteps?: number) => {
    ok: boolean;
    newLevel: number;
    steps: number;
    costGold: number;
    costCrystals: number;
  };

  // Gear vault, Safe Forge UX, S-Relic Ascension, set conversion, lock protection, and smelting
  upgradeEquippedSlot: (
    slot: GearSlotId,
    maxSteps?: number,
  ) => { ok: boolean; cost: number; newLevel: number; stepsUpgraded: number };
  equipInventoryItem: (uid: string) => void;
  toggleLockInventoryItem: (uid: string) => boolean;
  smeltInventoryItem: (uid: string) => { ok: boolean; goldGain: number; crystalGain: number };
  batchSmeltInventory: (
    maxTier: 1 | 2,
    keepMergeable?: boolean,
  ) => { count: number; goldGain: number; crystalGain: number };
  sortInventory: () => void;
  setAutoSmeltTier1: (enabled: boolean) => void;
  mergeThreeInOne: (target?: FlexibleGearTarget) => {
    merged: boolean;
    resultItem: GearItemData | null;
  };
  getMergeFodderPreview: (target?: FlexibleGearTarget) => GearItemData[];
  smartBatchMerge: () => { mergedCount: number };
  startReforgePreview: (target: FlexibleGearTarget) => {
    ok: boolean;
    preview: PendingReforgePreview | null;
  };
  confirmReforgePreview: (useNew: boolean) => {
    ok: boolean;
    updated: GearItemData | null;
  };
  reforgeGearAffixes: (target: FlexibleGearTarget) => {
    ok: boolean;
    updated: GearItemData | null;
  };
  convertGearSet: (
    target: FlexibleGearTarget,
    desiredSetId?: GearSetId,
  ) => { ok: boolean; updated: GearItemData | null };
  ascendRelicGear: (
    target: FlexibleGearTarget,
    mode?: RelicAscendMode,
  ) => {
    ok: boolean;
    updated: GearItemData | null;
    consumedCore: boolean;
    consumedCoresCount: number;
    consumedDuplicateUid: string | null;
    consumedFodderUids: string[];
    goldSpent: number;
    crystalsSpent: number;
    methodUsed: 'relic_merge' | 'normal_fodder' | null;
    label: string;
  };
  getRelicAscendPreview: (target: FlexibleGearTarget) => RelicAscendPreview | null;
  openTreasureChest: () => {
    ok: boolean;
    item: GearItemData | null;
    costGems: number;
    autoEquipped: boolean;
    deltaStat: number;
    blockedByFullBag?: boolean;
    autoSmelted?: boolean;
    smeltedReward?: { gold: number; crystals: number };
  };

  // Mage roster selection, shard unlock, leveling, and star awakening
  selectMage: (mageId: MageHeroId) => boolean;
  unlockMageWithShards: (mageId: MageHeroId) => { ok: boolean; label: string };
  levelUpMage: (
    mageId: MageHeroId,
    maxSteps?: 1 | 5,
  ) => { ok: boolean; newLevel: number; steps: number; goldSpent: number; crystalSpent: number };
  awakenMageStar: (mageId: MageHeroId) => { ok: boolean; newStars: number };

  // Summon sanctuary and Ember Exchange Shop
  performSummon: (bannerId: SummonBannerId, count: 1 | 10) => SummonBatchResult;
  exchangeEmberShop: (shopItemId: string) => { ok: boolean; label: string };

  // Codex and quick-inspect popover
  openCodex: (category?: CodexCategoryId, entryId?: string | null) => void;
  closeCodex: () => void;
  setCodexSearchQuery: (query: string) => void;
  openQuickInspect: (entryId: string) => void;
  closeQuickInspect: () => void;
  discoverCodexEntries: (entryIds: string[]) => void;
  claimCodexReward: (entryId: string) => { ok: boolean; gems: number };
  claimAllCodexRewards: () => { count: number; gems: number };

  // Settings, backup import, save reset, audio/VFX toggles, and tutorial
  importSaveSnapshot: (nextSave: PersistentSave) => void;
  resetSaveToStarter: () => void;
  /** v7.1: restore the undo slot (save replaced by the last import/reset) or the last-known-good copy */
  restoreBackupSave: (kind: 'pre_import' | 'last_good') => boolean;
  markBattlePropSeen: (propKind: BoardPropKind) => void;
  openSettings: () => void;
  closeSettings: () => void;
  advanceTutorial: (nextStep: TutorialStepId) => void;
  skipTutorial: () => void;
  replayTutorial: () => void;
  toggleMute: () => void;
  toggleBgmMute: () => void;
  toggleSfxMute: () => void;
  toggleLowVfxMode: () => void;
  toggleHaptics: () => void;
  toggleDamageNumbers: () => void;
  toggleReducedShake: () => void;
}

function syncAudioDirectorWithSave(save: PersistentSave): void {
  const bgmMuted = save.bgmMuted ?? Boolean(save.soundMuted);
  const sfxMuted = save.sfxMuted ?? Boolean(save.soundMuted);
  const bothMuted = Boolean(bgmMuted && sfxMuted);
  soundDirector.setConfig({
    muted: bothMuted,
    bgmMuted: Boolean(bgmMuted),
    sfxMuted: Boolean(sfxMuted),
    haptics: save.hapticsEnabled,
  });
  soundDirector.setBgmMuted(Boolean(bgmMuted));
  soundDirector.setSfxMuted(Boolean(sfxMuted));
}

function playBattleMusicForRun(run: CombatRunState): void {
  const isBossWave =
    run.mode === 'daily_bounty' || run.monsters.some((m) => m.isBoss);
  soundDirector.setBattleMusicContext(run.realmId, isBossWave, run.mode);
}

const initialSave = loadSaveSyncFromLocalStorage();
syncAudioDirectorWithSave(initialSave);
const initialAutoSavedRun = loadAutoSavedRun();

export const useGameStore = create<GameStoreState>((set, get) => {
  /** v7.2: add quest/lifetime progress to a save that is about to be committed */
  const withQuest = (s: PersistentSave, metric: QuestMetric, amount: number): PersistentSave =>
    recordQuestProgress(s, metric, amount, getLocalDayKey());

  const commitSave = (nextSave: PersistentSave, immediate = false) => {
    persistSaveDualLayer(nextSave, immediate ? { immediate: true } : undefined);
    set({
      save: nextSave,
      freeChestAvailable: isDailyFreeChestAvailable(nextSave),
    });
  };

  return {
    save: initialSave,
    screen: 'home',
    activeTab: 'adventure',
    activeRun: null,
    runInstanceId: 1,
    settledRunInstanceId: null,
    lastSettlement: null,
    autoSavedRun: initialAutoSavedRun,
    hasSavedRun: Boolean(initialAutoSavedRun),
    freeChestAvailable: isDailyFreeChestAvailable(initialSave),
    settingsOpen: false,
    codexOpen: false,
    codexCategory: 'guide',
    codexSelectedEntryId: null,
    codexSearchQuery: '',
    quickInspectEntryId: null,

    setActiveTab: (tab) => set({ activeTab: tab }),

    selectChapter: (chapterId) => {
      const maxChap = CHAPTER_CONFIGS.length || TOTAL_CAMPAIGN_CHAPTERS;
      const clamped = Math.max(1, Math.min(maxChap, chapterId));
      commitSave({ ...get().save, selectedChapter: clamped });
    },

    skipPrologueToChapter2: () => {
      const { save } = get();
      const firstTimeSkip = save.unlockedChapter < 2;
      const goldGranted = firstTimeSkip ? 260 : 0;
      const gemsGranted = firstTimeSkip ? 60 : 0;
      const crystalsGranted = firstTimeSkip ? 2 : 0;
      const scrollsGranted = 0;

      checkpointBootEpoch += 1;
      bumpCheckpointHydrationEpoch();
      persistAutoSavedRun(null);
      soundDirector.setLobbyMusic();

      const nextEquipped = { ...save.equipped };
      if (!nextEquipped.ring) {
        nextEquipped.ring = enrichGearItemIfNeeded({
          uid: 'milestone_ch2_ring',
          slot: 'ring',
          tier: 1,
          level: 1,
          setId: 'inferno_core',
        });
      }

      const nextSave: PersistentSave = {
        ...save,
        gold: save.gold + goldGranted,
        gems: save.gems + gemsGranted,
        crystals: save.crystals + crystalsGranted,
        wishScrolls: (save.wishScrolls ?? 0) + scrollsGranted,
        unlockedChapter: Math.max(2, save.unlockedChapter),
        selectedChapter: 2,
        equipped: nextEquipped,
        bestWaves: {
          ...save.bestWaves,
          1: Math.max(getChapterById(1).maxWaves, save.bestWaves[1] ?? 0),
        },
        chapterStars: {
          ...save.chapterStars,
          1: Math.max(1, save.chapterStars[1] ?? 0),
        },
        tutorialStep: save.tutorialStep === 'completed' ? 'completed' : 'step5_gear_upgrade',
      };

      persistSaveDualLayer(nextSave);
      flushPendingSave();
      set({
        save: nextSave,
        freeChestAvailable: isDailyFreeChestAvailable(nextSave),
        screen: 'home',
        activeTab: 'adventure',
        activeRun: null,
        autoSavedRun: null,
        hasSavedRun: false,
      });

      return { skipped: true, goldGranted, gemsGranted, scrollsGranted };
    },

    startBattle: (chapterId) => {
      checkpointBootEpoch += 1;
      bumpCheckpointHydrationEpoch();
      const { save, activeRun, autoSavedRun, runInstanceId, settledRunInstanceId } = get();
      const unsettled = pickUnsettledRun(
        activeRun,
        autoSavedRun,
        runInstanceId,
        settledRunInstanceId,
      );
      if (unsettled) settledOrSalvagedRuns.add(unsettled);
      const salvagedSave = salvageUnsettledRunIntoSave(save, unsettled);
      const requested = chapterId ?? salvagedSave.selectedChapter;
      const playableChapter = Math.max(1, Math.min(requested, salvagedSave.unlockedChapter));
      let nextSave: PersistentSave =
        playableChapter !== salvagedSave.selectedChapter
          ? { ...salvagedSave, selectedChapter: playableChapter }
          : salvagedSave;

      const freshRun = createCombatRun(playableChapter, nextSave);
      const initialDiscovered = collectDiscoveredIdsFromRun(nextSave, freshRun);
      if (initialDiscovered.length > (nextSave.discoveredCodexIds?.length ?? 0)) {
        nextSave = { ...nextSave, discoveredCodexIds: initialDiscovered };
      }
      if (nextSave !== save) {
        persistSaveDualLayer(nextSave);
      }
      flushPendingSave();

      soundDirector.unlock();
      playBattleMusicForRun(freshRun);
      persistAutoSavedRun(freshRun);

      set({
        save: nextSave,
        screen: 'battle',
        activeRun: freshRun,
        autoSavedRun: freshRun,
        hasSavedRun: true,
        runInstanceId: runInstanceId + 1,
        settledRunInstanceId: null,
        lastSettlement: null,
        codexOpen: false,
        quickInspectEntryId: null,
        settingsOpen: false,
      });
    },

    startEndlessTower: (startFloor?: number) => {
      const { save, activeRun, autoSavedRun, runInstanceId, settledRunInstanceId } = get();
      // v7.1: progression gate enforced in the store, not only in the lobby UI
      if ((save.unlockedChapter ?? 1) < UNLOCK_CHAPTER.endlessTower) return;
      checkpointBootEpoch += 1;
      bumpCheckpointHydrationEpoch();
      const unsettled = pickUnsettledRun(
        activeRun,
        autoSavedRun,
        runInstanceId,
        settledRunInstanceId,
      );
      if (unsettled) settledOrSalvagedRuns.add(unsettled);
      let nextSave = salvageUnsettledRunIntoSave(save, unsettled);

      const freshRun = createCombatRun(0, nextSave, 'endless_tower');
      if (typeof startFloor === 'number' && startFloor > 1) {
        applyEndlessStartFloor(
          freshRun,
          Math.min(Math.floor(startFloor), getEndlessSkipStartFloor(nextSave.endlessBestWave ?? 0)),
        );
      }
      const initialDiscovered = collectDiscoveredIdsFromRun(nextSave, freshRun);
      if (initialDiscovered.length > (nextSave.discoveredCodexIds?.length ?? 0)) {
        nextSave = { ...nextSave, discoveredCodexIds: initialDiscovered };
      }
      if (nextSave !== save) {
        persistSaveDualLayer(nextSave);
      }
      flushPendingSave();

      soundDirector.unlock();
      playBattleMusicForRun(freshRun);
      persistAutoSavedRun(freshRun);

      set({
        save: nextSave,
        screen: 'battle',
        activeRun: freshRun,
        autoSavedRun: freshRun,
        hasSavedRun: true,
        runInstanceId: runInstanceId + 1,
        settledRunInstanceId: null,
        lastSettlement: null,
        codexOpen: false,
        quickInspectEntryId: null,
        settingsOpen: false,
      });
    },

    startDailyBountyBattle: (tier, maxGemCost = DAILY_BOUNTY_EXTRA_GEM_COST) => {
      if (tier !== 1 && tier !== 2 && tier !== 3 && tier !== 4) {
        return { ok: false, costGems: 0, error: '悬赏难度阶位无效' };
      }
      const { save, activeRun, autoSavedRun, runInstanceId, settledRunInstanceId } = get();
      if (!isDailyBountyUnlocked(save)) {
        return {
          ok: false,
          costGems: 0,
          error: `每日元素霸主悬赏将于第 ${UNLOCK_CHAPTER.dailyBounty} 章解锁`,
        };
      }
      if (!isDailyBountyTierUnlocked(save, tier)) {
        const reqCh = getDailyBountyTierUnlockChapter(tier);
        return {
          ok: false,
          costGems: 0,
          error: `该悬赏难度阶位将于第 ${reqCh} 章解锁`,
        };
      }

      const todayKey = getLocalDayKey();
      const { ticketsUsed, clearedTiers, costGems, exhausted } = getBountyEntry(save, todayKey);
      if (exhausted) {
        return { ok: false, costGems: 0, error: '今日悬赏讨伐次数已用完，明天再来' };
      }
      if (costGems > 0 && maxGemCost !== costGems) {
        return { ok: false, costGems, error: '免费次数已用完，请确认宝石花费' };
      }
      if (save.gems < costGems) {
        return { ok: false, costGems, error: '钻石不足以购买额外悬赏讨伐令' };
      }

      // Only cash out a checkpoint when it will actually be replaced by the new battle.
      checkpointBootEpoch += 1;
      bumpCheckpointHydrationEpoch();
      const unsettled = pickUnsettledRun(
        activeRun,
        autoSavedRun,
        runInstanceId,
        settledRunInstanceId,
      );
      if (unsettled) settledOrSalvagedRuns.add(unsettled);
      const salvagedSave = salvageUnsettledRunIntoSave(save, unsettled);
      let nextSave: PersistentSave = {
        ...salvagedSave,
        gems: salvagedSave.gems - costGems,
        dailyBountyState: {
          dayKey: todayKey,
          ticketsUsed: ticketsUsed + 1,
          clearedTiers,
        },
      };

      const todayBounty = getDailyBountyByDayKey(todayKey);
      const freshRun = createDailyBountyCombatRun(nextSave, {
        bountyId: todayBounty.id,
        bountyTier: tier,
        dayKey: todayKey,
      });
      const initialDiscovered = collectDiscoveredIdsFromRun(nextSave, freshRun);
      if (initialDiscovered.length > (nextSave.discoveredCodexIds?.length ?? 0)) {
        nextSave = { ...nextSave, discoveredCodexIds: initialDiscovered };
      }

      persistSaveDualLayer(nextSave);
      flushPendingSave();

      soundDirector.unlock();
      playBattleMusicForRun(freshRun);
      persistAutoSavedRun(freshRun);

      set({
        save: nextSave,
        screen: 'battle',
        activeRun: freshRun,
        autoSavedRun: freshRun,
        hasSavedRun: true,
        runInstanceId: runInstanceId + 1,
        settledRunInstanceId: null,
        lastSettlement: null,
        codexOpen: false,
        quickInspectEntryId: null,
        settingsOpen: false,
      });

      return { ok: true, costGems };
    },

    resumeSavedBattle: () => {
      const { autoSavedRun, runInstanceId } = get();
      if (!autoSavedRun) return;
      flushPendingSave();
      soundDirector.unlock();
      playBattleMusicForRun(autoSavedRun);

      set({
        screen: 'battle',
        activeRun: autoSavedRun,
        hasSavedRun: true,
        runInstanceId: runInstanceId + 1,
        settledRunInstanceId: null,
        lastSettlement: null,
        codexOpen: false,
        quickInspectEntryId: null,
        settingsOpen: false,
      });
    },

    retryCurrentBattle: (maxBountyGemCost = 0) => {
      const { activeRun, save, runInstanceId, settledRunInstanceId } = get();
      if (activeRun?.mode === 'daily_bounty') {
        get().startDailyBountyBattle(activeRun.dailyBountyTier ?? 1, maxBountyGemCost);
        return;
      }

      checkpointBootEpoch += 1;
      bumpCheckpointHydrationEpoch();
      const unsettled = pickUnsettledRun(
        activeRun,
        null,
        runInstanceId,
        settledRunInstanceId,
        false,
      );
      if (unsettled) settledOrSalvagedRuns.add(unsettled);
      let nextSave = salvageUnsettledRunIntoSave(save, unsettled);

      const isEndless = activeRun?.mode === 'endless_tower' || activeRun?.chapterId === 0;
      const targetChapter = activeRun ? activeRun.chapterId : nextSave.selectedChapter;
      const freshRun = isEndless
        ? createCombatRun(0, nextSave, 'endless_tower')
        : createCombatRun(targetChapter, nextSave, 'campaign');
      if (isEndless && (activeRun?.endlessStartFloor ?? 1) > 1) {
        applyEndlessStartFloor(freshRun, activeRun!.endlessStartFloor!);
      }
      const initialDiscovered = collectDiscoveredIdsFromRun(nextSave, freshRun);
      if (initialDiscovered.length > (nextSave.discoveredCodexIds?.length ?? 0)) {
        nextSave = { ...nextSave, discoveredCodexIds: initialDiscovered };
      }
      if (nextSave !== save) {
        persistSaveDualLayer(nextSave);
      }
      flushPendingSave();

      soundDirector.unlock();
      playBattleMusicForRun(freshRun);
      persistAutoSavedRun(freshRun);

      set({
        save: nextSave,
        screen: 'battle',
        activeRun: freshRun,
        autoSavedRun: freshRun,
        hasSavedRun: true,
        runInstanceId: runInstanceId + 1,
        settledRunInstanceId: null,
        lastSettlement: null,
      });
    },

    returnToHome: (targetTab = 'adventure') => {
      flushPendingSave();
      soundDirector.setLobbyMusic();
      const loadedRun = loadAutoSavedRun();
      set({
        screen: 'home',
        activeTab: targetTab,
        activeRun: null,
        autoSavedRun: loadedRun,
        hasSavedRun: Boolean(loadedRun),
        quickInspectEntryId: null,
      });
    },

    saveMidRunCheckpoint: (run) => {
      // Anti-save-scum: immediately wipe checkpoint during 750ms defeat_climax or hero death
      if (
        run.heroHp <= 0 ||
        run.phase === 'defeat_climax' ||
        run.phase === 'defeat_screen'
      ) {
        persistAutoSavedRun(null);
        if (get().autoSavedRun !== null || get().hasSavedRun) {
          set({ autoSavedRun: null, hasSavedRun: false });
        }
        return;
      }

      if (!CHECKPOINT_SAFE_PHASES.has(run.phase)) return;

      persistAutoSavedRun(run);
      const { save } = get();
      const clearedWave = Math.max(0, run.wave - 1);
      const nextDiscovered = collectDiscoveredIdsFromRun(save, run);
      const hasNewDiscovery = nextDiscovered.length > (save.discoveredCodexIds?.length ?? 0);

      if (run.mode === 'daily_bounty' || run.mode === 'endless_tower') {
        // Record the tower best only when the corresponding rewards are paid.
        if (hasNewDiscovery) {
          const nextSave: PersistentSave = {
            ...save,
            discoveredCodexIds: nextDiscovered,
          };
          persistSaveDualLayer(nextSave);
          set({ save: nextSave, autoSavedRun: run, hasSavedRun: true });
        } else {
          set({ autoSavedRun: run, hasSavedRun: true });
        }
        return;
      }

      const prevBest = save.bestWaves[run.chapterId] ?? 0;
      if (clearedWave > prevBest || hasNewDiscovery) {
        const nextSave: PersistentSave = {
          ...save,
          bestWaves: {
            ...save.bestWaves,
            [run.chapterId]: Math.max(prevBest, clearedWave),
          },
          discoveredCodexIds: nextDiscovered,
        };
        persistSaveDualLayer(nextSave);
        set({ save: nextSave, autoSavedRun: run, hasSavedRun: true });
      } else {
        set({ autoSavedRun: run, hasSavedRun: true });
      }
    },

    persistVolleyLaunchCheckpoint: (run) => {
      if (
        run.heroHp <= 0 ||
        run.phase === 'defeat_climax' ||
        run.phase === 'defeat_screen'
      ) {
        persistAutoSavedRun(null);
        set({ autoSavedRun: null, hasSavedRun: false });
        return;
      }
      persistAutoSavedRun(run);
      const { save } = get();
      const nextDiscovered = collectDiscoveredIdsFromRun(save, run);
      if (nextDiscovered.length > (save.discoveredCodexIds?.length ?? 0)) {
        const nextSave: PersistentSave = { ...save, discoveredCodexIds: nextDiscovered };
        persistSaveDualLayer(nextSave);
        set({ save: nextSave, autoSavedRun: run, hasSavedRun: true });
        return;
      }
      set({ autoSavedRun: run, hasSavedRun: true });
    },

    triggerTacticalStep: (dir) => {
      const { activeRun } = get();
      if (!activeRun) return false;
      const moved = performTacticalStep(activeRun, dir);
      if (moved) {
        persistAutoSavedRun(activeRun);
        set({ autoSavedRun: activeRun, hasSavedRun: true });
      }
      return moved;
    },

    settleBattleRun: (outcome, run) => {
      const { runInstanceId, settledRunInstanceId, lastSettlement, save, activeRun } = get();
      if ((settledRunInstanceId === runInstanceId || settledOrSalvagedRuns.has(run)) && lastSettlement) {
        return lastSettlement;
      }

      settledOrSalvagedRuns.add(run);
      if (activeRun) settledOrSalvagedRuns.add(activeRun);
      checkpointBootEpoch += 1;
      bumpCheckpointHydrationEpoch();
      persistAutoSavedRun(null);
      const settled = computeBattleSettlement(save, outcome, run);
      const summary = settled.summary;
      const nextSave = recordRunQuestProgress(settled.nextSave, outcome, run);
      persistSaveDualLayer(nextSave);
      flushPendingSave();

      set({
        save: nextSave,
        freeChestAvailable: isDailyFreeChestAvailable(nextSave),
        autoSavedRun: null,
        hasSavedRun: false,
        settledRunInstanceId: runInstanceId,
        lastSettlement: summary,
      });

      return summary;
    },

    claimWaveMilestoneChest: (chapterId, slot) => {
      const res = claimWaveMilestoneChestState(get().save, chapterId, slot);
      if (!res.ok) {
        return { ok: false, reward: null };
      }
      commitSave(res.nextSave);
      return { ok: true, reward: res.reward };
    },

    getPatrolRewardPreview: (nowMs) => computePatrolRewardPreview(get().save, nowMs),

    claimOfflinePatrol: (nowMs) => {
      const res = claimOfflinePatrolState(get().save, nowMs);
      if (!res.ok) {
        return {
          ok: false,
          elapsedMinutes: res.elapsedMinutes,
          goldGained: 0,
          crystalsGained: 0,
          gearsDropped: [],
        };
      }
      commitSave(withQuest(res.nextSave, 'sweeps', 1));
      return {
        ok: true,
        elapsedMinutes: res.elapsedMinutes,
        goldGained: res.goldGained,
        crystalsGained: res.crystalsGained,
        gearsDropped: res.gearsDropped,
      };
    },

    claimQuickPatrol: (nowMs) => {
      const res = claimQuickPatrolState(get().save, nowMs);
      if (!res.ok) {
        return {
          ok: false,
          costGems: res.costGems,
          goldGained: 0,
          crystalsGained: 0,
          gearsDropped: [],
        };
      }
      commitSave(withQuest(res.nextSave, 'sweeps', 1));
      return {
        ok: true,
        costGems: res.costGems,
        goldGained: res.goldGained,
        crystalsGained: res.crystalsGained,
        gearsDropped: res.gearsDropped,
      };
    },

    sweepChapter: (chapterId) => {
      const res = sweepChapterState(get().save, chapterId);
      if (!res.ok) {
        return {
          ok: false,
          goldGained: 0,
          shardsGained: 0,
          targetMageId: res.targetMageId,
          gearDropped: null,
          costGems: res.costGems,
          overflowEmbersGained: 0,
        };
      }
      commitSave(withQuest(res.nextSave, 'sweeps', 1));
      return {
        ok: true,
        goldGained: res.goldGained,
        shardsGained: res.shardsGained,
        targetMageId: res.targetMageId,
        gearDropped: res.gearDropped,
        costGems: res.costGems,
        overflowEmbersGained: res.overflowEmbersGained,
      };
    },

    claimStarMilestone: (starsRequired) => {
      const res = claimStarMilestoneState(get().save, starsRequired);
      if (!res.ok) {
        return { ok: false, milestone: null, item: null, autoEquipped: false };
      }
      commitSave(res.nextSave);
      return {
        ok: true,
        milestone: res.milestone,
        item: res.item,
        autoEquipped: res.autoEquipped,
      };
    },

    claimAllStarMilestones: () => {
      const claimable = getClaimableStarMilestones(get().save);
      if (claimable.length === 0) {
        return { claimedCount: 0, totalGems: 0, totalCrystals: 0 };
      }
      let totalGems = 0;
      let totalCrystals = 0;
      let claimedCount = 0;
      for (const ms of claimable) {
        const res = get().claimStarMilestone(ms.starsRequired);
        if (res.ok && res.milestone) {
          claimedCount += 1;
          totalGems += res.milestone.rewardGems;
          totalCrystals += res.milestone.rewardCrystals;
        }
      }
      return { claimedCount, totalGems, totalCrystals };
    },

    selectPet: (petId) => {
      const res = selectPetState(get().save, petId);
      if (!res.ok) return false;
      if (res.changed) commitSave(res.nextSave);
      return true;
    },

    unlockOrUpgradePet: (petId) => {
      const res = unlockOrUpgradePetState(get().save, petId);
      if (!res.ok) return { ok: false, action: 'none', newLevel: res.newLevel };
      commitSave(withQuest(res.nextSave, 'upgrades', 1));
      return { ok: true, action: res.action, newLevel: res.newLevel };
    },

    upgradeTalent: (nodeId) => {
      const res = upgradeTalentState(get().save, nodeId);
      if (!res.ok) return { ok: false, newLevel: res.newLevel };
      commitSave(withQuest(res.nextSave, 'upgrades', 1));
      return { ok: true, newLevel: res.newLevel };
    },

    unlockTalentKeystone: (keystoneId) => {
      const res = unlockTalentKeystoneState(get().save, keystoneId);
      if (res.changed) commitSave(res.nextSave);
      return { ok: res.ok, label: res.label };
    },

    upgradeParagon: (maxSteps = 1) => {
      const res = upgradeParagonState(get().save, maxSteps);
      if (!res.ok) {
        return {
          ok: false,
          newLevel: res.newLevel,
          steps: 0,
          costGold: res.costGold,
          costCrystals: res.costCrystals,
        };
      }
      commitSave(withQuest(res.nextSave, 'upgrades', res.steps));
      return {
        ok: true,
        newLevel: res.newLevel,
        steps: res.steps,
        costGold: res.costGold,
        costCrystals: res.costCrystals,
      };
    },

    upgradeEquippedSlot: (slot, maxSteps = 1) => {
      const res = upgradeEquippedSlotState(get().save, slot, maxSteps);
      if (!res.ok) {
        return { ok: false, cost: res.cost, newLevel: res.newLevel, stepsUpgraded: 0 };
      }
      commitSave(withQuest(res.nextSave, 'upgrades', res.stepsUpgraded));
      return {
        ok: true,
        cost: res.cost,
        newLevel: res.newLevel,
        stepsUpgraded: res.stepsUpgraded,
      };
    },

    equipInventoryItem: (uid) => {
      const nextSave = equipInventoryItemState(get().save, uid);
      if (nextSave) commitSave(nextSave);
    },

    toggleLockInventoryItem: (uid) => {
      const res = toggleLockInventoryItemState(get().save, uid);
      if (!res.changed) return false;
      commitSave(res.nextSave);
      return res.locked;
    },

    smeltInventoryItem: (uid) => {
      const res = smeltInventoryItemState(get().save, uid);
      if (!res.ok) return { ok: false, goldGain: 0, crystalGain: 0 };
      commitSave(res.nextSave);
      return { ok: true, goldGain: res.goldGain, crystalGain: res.crystalGain };
    },

    batchSmeltInventory: (maxTier, keepMergeable = false) => {
      const res = batchSmeltInventoryState(get().save, maxTier, keepMergeable);
      if (res.count === 0) return { count: 0, goldGain: 0, crystalGain: 0 };
      commitSave(res.nextSave);
      return { count: res.count, goldGain: res.goldGain, crystalGain: res.crystalGain };
    },

    sortInventory: () => {
      commitSave(sortInventoryState(get().save));
    },

    setAutoSmeltTier1: (enabled) => {
      commitSave({ ...get().save, autoSmeltTier1WhenFull: enabled });
    },

    mergeThreeInOne: (target) => {
      const res = mergeThreeInOneState(get().save, target);
      if (!res.merged) return { merged: false, resultItem: null };
      commitSave(res.nextSave);
      return { merged: true, resultItem: res.resultItem };
    },

    getMergeFodderPreview: (target) => getMergeFodderPreview(get().save, target),

    smartBatchMerge: () => {
      const res = smartBatchMergeState(get().save);
      if (res.mergedCount === 0) return { mergedCount: 0 };
      commitSave(res.nextSave);
      return { mergedCount: res.mergedCount };
    },

    startReforgePreview: (target) => {
      const res = startReforgePreviewState(get().save, target);
      if (!res.ok) return { ok: false, preview: null };
      commitSave(res.nextSave);
      return { ok: true, preview: res.preview };
    },

    confirmReforgePreview: (useNew) => {
      const res = confirmReforgePreviewState(get().save, useNew);
      if (res.nextSave !== get().save) {
        commitSave(res.nextSave);
      }
      if (!res.ok) return { ok: false, updated: null };
      return { ok: true, updated: res.updated };
    },

    reforgeGearAffixes: (target) => {
      const res = reforgeGearAffixesState(get().save, target);
      if (!res.ok) return { ok: false, updated: null };
      commitSave(res.nextSave);
      return { ok: true, updated: res.updated };
    },

    convertGearSet: (target, desiredSetId) => {
      const res = convertGearSetState(get().save, target, desiredSetId);
      if (!res.ok) return { ok: false, updated: null };
      commitSave(res.nextSave);
      return { ok: true, updated: res.updated };
    },

    ascendRelicGear: (target, mode = 'auto') => {
      const res = ascendRelicGearState(get().save, target, mode);
      if (!res.ok) {
        return {
          ok: false,
          updated: null,
          consumedCore: false,
          consumedCoresCount: 0,
          consumedDuplicateUid: null,
          consumedFodderUids: [],
          goldSpent: 0,
          crystalsSpent: 0,
          methodUsed: null,
          label: res.label,
        };
      }
      commitSave(res.nextSave);
      return {
        ok: true,
        updated: res.updated,
        consumedCore: res.consumedCore,
        consumedCoresCount: res.consumedCoresCount,
        consumedDuplicateUid: res.consumedDuplicateUid,
        consumedFodderUids: res.consumedFodderUids,
        goldSpent: res.goldSpent,
        crystalsSpent: res.crystalsSpent,
        methodUsed: res.methodUsed,
        label: res.label,
      };
    },

    getRelicAscendPreview: (target) => getRelicAscendPreview(get().save, target),

    openTreasureChest: () => {
      const { save, freeChestAvailable } = get();
      const canUseFreeChest =
        isDailyFreeChestAvailable(save) &&
        (freeChestAvailable || Boolean(save.dailyChestDayKey));
      const { nextSave, ...result } = openTreasureChestState(save, canUseFreeChest);
      if (!result.ok) return result;
      persistSaveDualLayer(nextSave);
      set({
        save: nextSave,
        freeChestAvailable: isDailyFreeChestAvailable(nextSave),
      });
      return result;
    },

    selectMage: (mageId) => {
      const res = selectMageState(get().save, mageId);
      if (!res.ok) return false;
      commitSave(res.nextSave);
      return true;
    },

    unlockMageWithShards: (mageId) => {
      const res = unlockMageWithShardsState(get().save, mageId);
      if (res.changed) commitSave(res.nextSave);
      return { ok: res.ok, label: res.label };
    },

    levelUpMage: (mageId, maxSteps = 1) => {
      const res = levelUpMageState(get().save, mageId, maxSteps);
      if (!res.ok) {
        return { ok: false, newLevel: res.newLevel, steps: 0, goldSpent: 0, crystalSpent: 0 };
      }
      commitSave(withQuest(res.nextSave, 'upgrades', res.steps));
      return {
        ok: true,
        newLevel: res.newLevel,
        steps: res.steps,
        goldSpent: res.goldSpent,
        crystalSpent: res.crystalSpent,
      };
    },

    awakenMageStar: (mageId) => {
      const res = awakenMageStarState(get().save, mageId);
      if (!res.ok) return { ok: false, newStars: res.newStars };
      commitSave(res.nextSave);
      return { ok: true, newStars: res.newStars };
    },

    performSummon: (bannerId, count) => {
      const { result, nextSave } = performSummonPull(get().save, bannerId, count);
      if (!result.ok) return result;
      commitSave(withQuest(nextSave, 'summons', result.rolls.length));
      return result;
    },

    exchangeEmberShop: (shopItemId) => {
      const res = exchangeEmberShopState(get().save, shopItemId);
      if (!res.ok) return { ok: false, label: res.label };
      commitSave(res.nextSave);
      return { ok: true, label: res.label };
    },

    openCodex: (category, entryId = null) => {
      const resolvedEntry = entryId ? getCodexEntryById(entryId) : undefined;
      set({
        codexOpen: true,
        codexCategory: resolvedEntry ? resolvedEntry.category : (category ?? get().codexCategory),
        codexSelectedEntryId: resolvedEntry ? resolvedEntry.id : entryId,
        quickInspectEntryId: null,
      });
    },

    closeCodex: () => set({ codexOpen: false, codexSelectedEntryId: null }),

    setCodexSearchQuery: (query) => set({ codexSearchQuery: query }),

    openQuickInspect: (entryId) => {
      const canonicalId = getCodexEntryById(entryId)?.id;
      if (!canonicalId) return;
      const { activeRun, save } = get();
      const idsToDiscover = activeRun
        ? [...collectDiscoveredIdsFromRun(save, activeRun), canonicalId]
        : [canonicalId];
      get().discoverCodexEntries(idsToDiscover);
      set({ quickInspectEntryId: canonicalId });
    },

    closeQuickInspect: () => set({ quickInspectEntryId: null }),

    discoverCodexEntries: (entryIds) => {
      const { save } = get();
      const curSet = new Set(save.discoveredCodexIds ?? []);
      let changed = false;
      for (const id of entryIds) {
        const canonicalId = getCodexEntryById(id)?.id;
        if (canonicalId && !curSet.has(canonicalId)) {
          curSet.add(canonicalId);
          changed = true;
        }
      }
      if (!changed) return;
      commitSave({ ...save, discoveredCodexIds: Array.from(curSet) });
    },

    claimCodexReward: (entryId) => {
      const { save } = get();
      const entry = getCodexEntryById(entryId);
      if (!entry || entry.category === 'guide') {
        return { ok: false, gems: 0 };
      }
      const canonicalId = entry.id;
      const discovered = save.discoveredCodexIds ?? [];
      const claimed = save.claimedCodexIds ?? [];
      if (!discovered.includes(canonicalId) || claimed.includes(canonicalId)) {
        return { ok: false, gems: 0 };
      }
      commitSave({
        ...save,
        gems: save.gems + CODEX_DISCOVERY_GEM_REWARD,
        claimedCodexIds: [...claimed, canonicalId],
      });
      return { ok: true, gems: CODEX_DISCOVERY_GEM_REWARD };
    },

    claimAllCodexRewards: () => {
      const { save } = get();
      const unclaimed = getUnclaimedCodexIds(save);
      if (unclaimed.length === 0) return { count: 0, gems: 0 };
      const totalGems = unclaimed.length * CODEX_DISCOVERY_GEM_REWARD;
      commitSave({
        ...save,
        gems: save.gems + totalGems,
        claimedCodexIds: Array.from(new Set([...(save.claimedCodexIds ?? []), ...unclaimed])),
      });
      return { count: unclaimed.length, gems: totalGems };
    },

    importSaveSnapshot: (nextSave) => {
      checkpointBootEpoch += 1;
      bumpCheckpointHydrationEpoch();
      // v7.1: keep the replaced save so the import can be undone from Settings
      writeBackupSave(PRE_IMPORT_BACKUP_KEY, get().save);
      persistAutoSavedRun(null);
      persistSaveDualLayer(nextSave);
      flushPendingSave();
      syncAudioDirectorWithSave(nextSave);
      if (get().screen === 'battle') {
        soundDirector.setLobbyMusic();
      }
      set({
        save: nextSave,
        freeChestAvailable: isDailyFreeChestAvailable(nextSave),
        autoSavedRun: null,
        hasSavedRun: false,
        activeRun: null,
        settledRunInstanceId: null,
        lastSettlement: null,
        quickInspectEntryId: null,
        screen: 'home',
        activeTab: 'adventure',
      });
    },

    restoreBackupSave: (kind) => {
      const backup = readBackupSave(kind === 'pre_import' ? PRE_IMPORT_BACKUP_KEY : LAST_GOOD_BACKUP_KEY);
      if (!backup) return false;
      get().importSaveSnapshot(backup);
      return true;
    },

    resetSaveToStarter: () => {
      checkpointBootEpoch += 1;
      bumpCheckpointHydrationEpoch();
      writeBackupSave(PRE_IMPORT_BACKUP_KEY, get().save);
      const freshSave = createDefaultStarterSave();
      persistAutoSavedRun(null);
      persistSaveDualLayer(freshSave, { immediate: true });
      flushPendingSave();
      syncAudioDirectorWithSave(freshSave);
      soundDirector.setLobbyMusic();
      set({
        save: freshSave,
        freeChestAvailable: isDailyFreeChestAvailable(freshSave),
        autoSavedRun: null,
        hasSavedRun: false,
        activeRun: null,
        settledRunInstanceId: null,
        lastSettlement: null,
        quickInspectEntryId: null,
        codexOpen: false,
        settingsOpen: false,
        screen: 'home',
        activeTab: 'adventure',
      });
    },

    markBattlePropSeen: (propKind) => {
      const { save } = get();
      const prev = save.seenBattleProps ?? [];
      if (prev.includes(propKind)) return;
      commitSave({
        ...save,
        seenBattleProps: [...prev, propKind],
      });
    },

    openSettings: () => set({ settingsOpen: true }),

    closeSettings: () => set({ settingsOpen: false }),

    advanceTutorial: (nextStep) => {
      const { save } = get();
      if (save.tutorialStep === 'completed' || save.tutorialStep === nextStep) return;
      commitSave({ ...save, tutorialStep: nextStep });
    },

    skipTutorial: () => {
      const { save } = get();
      if (save.tutorialStep === 'completed') return;
      commitSave({ ...save, tutorialStep: 'completed' });
    },

    replayTutorial: () => {
      const { save, screen } = get();
      const nextSave: PersistentSave = {
        ...save,
        selectedChapter: 1,
        tutorialStep: 'step1_drag_aim',
      };
      persistSaveDualLayer(nextSave);
      flushPendingSave();
      set({ save: nextSave, settingsOpen: false });
      if (screen === 'home' || screen === 'battle') {
        get().startBattle(1);
      }
    },

    // v7.2 quests / achievements / login calendar
    claimQuestReward: (questId) => {
      const res = claimQuest(get().save, questId, getLocalDayKey());
      if (res.ok) commitSave(res.nextSave);
      return res.ok;
    },
    claimQuestActivityChest: (at) => {
      const res = claimActivityChest(get().save, at, getLocalDayKey());
      if (res.ok) commitSave(res.nextSave);
      return res.ok;
    },
    claimAchievementReward: (id) => {
      const res = claimAchievement(get().save, id);
      if (res.ok) commitSave(res.nextSave);
      return res.ok;
    },
    claimDailyLogin: () => {
      const res = claimLoginReward(get().save, getLocalDayKey());
      if (res.ok) commitSave(res.nextSave);
      return res.ok;
    },

    toggleMute: () => {
      const s = get();
      const isAllMuted = Boolean(
        (s.save.bgmMuted ?? s.save.soundMuted) && (s.save.sfxMuted ?? s.save.soundMuted),
      );
      const nextMuted = !isAllMuted;
      const nextSave: PersistentSave = {
        ...s.save,
        soundMuted: nextMuted,
        bgmMuted: nextMuted,
        sfxMuted: nextMuted,
      };
      syncAudioDirectorWithSave(nextSave);
      commitSave(nextSave);
    },

    toggleBgmMute: () => {
      const { save } = get();
      const curBgm = save.bgmMuted ?? Boolean(save.soundMuted);
      const curSfx = save.sfxMuted ?? Boolean(save.soundMuted);
      const nextBgm = !curBgm;
      const nextSave: PersistentSave = {
        ...save,
        bgmMuted: nextBgm,
        sfxMuted: curSfx,
        soundMuted: Boolean(nextBgm && curSfx),
      };
      syncAudioDirectorWithSave(nextSave);
      commitSave(nextSave);
    },

    toggleSfxMute: () => {
      const { save } = get();
      const curBgm = save.bgmMuted ?? Boolean(save.soundMuted);
      const curSfx = save.sfxMuted ?? Boolean(save.soundMuted);
      const nextSfx = !curSfx;
      const nextSave: PersistentSave = {
        ...save,
        bgmMuted: curBgm,
        sfxMuted: nextSfx,
        soundMuted: Boolean(curBgm && nextSfx),
      };
      syncAudioDirectorWithSave(nextSave);
      commitSave(nextSave);
    },

    toggleLowVfxMode: () => {
      const { save } = get();
      commitSave({ ...save, lowVfxMode: !save.lowVfxMode });
    },

    toggleHaptics: () => {
      const { save } = get();
      const nextHaptics = !save.hapticsEnabled;
      const nextSave: PersistentSave = {
        ...save,
        hapticsEnabled: nextHaptics,
      };
      syncAudioDirectorWithSave(nextSave);
      commitSave(nextSave);
    },

    toggleDamageNumbers: () => {
      const { save } = get();
      commitSave({ ...save, showDamageNumbers: !(save.showDamageNumbers ?? true) });
    },

    toggleReducedShake: () => {
      const { save } = get();
      commitSave({ ...save, reducedScreenShake: !save.reducedScreenShake });
    },
  };
});

export async function hydrateStoreFromNativePreferences(
  bootSaveRef: PersistentSave = initialSave,
): Promise<boolean> {
  // v7.1: single shared implementation (savePersistence) — the store only adds its own guard that
  // the player has not changed the save while the native read was in flight
  const hydratedSave = await hydrateSaveFromNativePreferences(
    () => useGameStore.getState().save,
    () => useGameStore.getState().save === bootSaveRef,
  );
  if (!hydratedSave) {
    return false;
  }
  syncAudioDirectorWithSave(hydratedSave);
  useGameStore.setState({
    save: hydratedSave,
    freeChestAvailable: isDailyFreeChestAvailable(hydratedSave),
  });
  return true;
}

export async function hydrateBootCheckpointFromNativePreferences(
  expectedEpoch: number = checkpointBootEpoch,
): Promise<boolean> {
  const restoredRun = await hydrateCheckpointFromNativePreferences(
    () => checkpointBootEpoch === expectedEpoch,
  );
  if (
    !restoredRun ||
    checkpointBootEpoch !== expectedEpoch ||
    useGameStore.getState().activeRun ||
    useGameStore.getState().autoSavedRun
  ) {
    return false;
  }
  useGameStore.setState({
    autoSavedRun: restoredRun,
    hasSavedRun: true,
  });
  return true;
}

if (typeof window !== 'undefined') {
  const bootSaveRef = initialSave;
  const bootCheckpointEpoch = checkpointBootEpoch;
  void hydrateStoreFromNativePreferences(bootSaveRef);
  if (!initialAutoSavedRun) {
    void hydrateBootCheckpointFromNativePreferences(bootCheckpointEpoch);
  }
}

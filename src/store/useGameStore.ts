import { create } from 'zustand';
import { soundDirector } from '../audio/SoundDirector';
import {
  CHAPTER_CONFIGS,
  type StarMilestoneDef,
  getChapterById,
} from '../core/catalog';
import {
  CODEX_DISCOVERY_GEM_REWARD,
  CODEX_ENTRY_MAP,
  getUnclaimedCodexIds,
} from '../core/codexCatalog';
import { createCombatRun } from '../core/combatEngine';
import {
  type CodexCategoryId,
  type CombatRunState,
  type GearItemData,
  type GearSetId,
  type GearSlotId,
  type MageHeroId,
  type PersistentSave,
  type PetId,
  type SummonBannerId,
  TOTAL_CAMPAIGN_CHAPTERS,
  type TalentKeystoneId,
  type TalentNodeId,
  type TutorialStepId,
} from '../core/contracts';
import {
  AUTOSAVE_RUN_KEY,
  type SerializedBall,
  type SerializedRunState,
  loadAutoSavedRun,
  persistAutoSavedRun,
} from './checkpointPersistence';
import {
  type GearTargetLocation,
  batchSmeltInventoryState,
  claimStarMilestoneState,
  convertGearSetState,
  equipInventoryItemState,
  mergeThreeInOneState,
  openTreasureChestState,
  reforgeGearAffixesState,
  smeltInventoryItemState,
  sortInventoryState,
  toggleLockInventoryItemState,
  upgradeEquippedSlotState,
} from './gearVaultLogic';
import {
  type SettlementSummary,
  type SummonBatchResult,
  awakenMageStarState,
  collectDiscoveredIdsFromRun,
  computeBattleSettlement,
  exchangeEmberShopState,
  levelUpMageState,
  performSummonPull,
  rollSingleSummon,
  salvageUnsettledRunIntoSave,
  selectMageState,
  selectPetState,
  unlockMageWithShardsState,
  unlockOrUpgradePetState,
  unlockTalentKeystoneState,
  upgradeTalentState,
} from './mageSummonLogic';
import {
  SAVE_STORAGE_KEY,
  buildDefaultMagesRecord,
  createDefaultStarterSave,
  enrichGearItemIfNeeded,
  loadSaveSyncFromLocalStorage,
  persistSaveDualLayer,
  readNativePreferencesSave,
  syncSaveToLocalStorage,
} from './savePersistence';
import {
  ALL_GEAR_SLOTS,
  CHEST_GEM_COST,
  HARD_PITY_CAP,
  REFORGE_CRYSTAL_COST,
  REFORGE_GOLD_COST,
  SET_CONVERT_CRYSTAL_COST,
  SET_CONVERT_GOLD_COST,
  SINGLE_SUMMON_GEM_COST,
  TEN_SUMMON_GEM_COST,
  canAffordAnyGearUpgrade,
  countAffordableUpgrades,
  countMergeableTriplets,
  getBatchSmeltableItems,
  getBranchTotalLevels,
  getClaimableStarMilestones,
  getCodexNotificationCount,
  getGearNotificationCount,
  getGearSmeltReward,
  getGearUpgradeCost,
  getMageNotificationCount,
  getPetUpgradeCost,
  getSummonNotificationCount,
  getTalentAndPetNotificationCount,
  getTalentUpgradeCost,
  getTotalEarnedStars,
} from './storeSelectorsAndBadges';

export {
  ALL_GEAR_SLOTS,
  AUTOSAVE_RUN_KEY,
  CHEST_GEM_COST,
  HARD_PITY_CAP,
  REFORGE_CRYSTAL_COST,
  REFORGE_GOLD_COST,
  SAVE_STORAGE_KEY,
  SET_CONVERT_CRYSTAL_COST,
  SET_CONVERT_GOLD_COST,
  SINGLE_SUMMON_GEM_COST,
  TEN_SUMMON_GEM_COST,
  buildDefaultMagesRecord,
  canAffordAnyGearUpgrade,
  countAffordableUpgrades,
  countMergeableTriplets,
  enrichGearItemIfNeeded,
  getBatchSmeltableItems,
  getBranchTotalLevels,
  getClaimableStarMilestones,
  getCodexNotificationCount,
  getGearNotificationCount,
  getGearSmeltReward,
  getGearUpgradeCost,
  getMageNotificationCount,
  getPetUpgradeCost,
  getSummonNotificationCount,
  getTalentAndPetNotificationCount,
  getTalentUpgradeCost,
  getTotalEarnedStars,
  loadAutoSavedRun,
  performSummonPull,
  persistAutoSavedRun,
  rollSingleSummon,
};
export type {
  GearTargetLocation,
  SerializedBall,
  SerializedRunState,
  SettlementSummary,
  SummonBatchResult,
};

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
  startEndlessTower: () => void;
  resumeSavedBattle: () => void;
  retryCurrentBattle: () => void;
  returnToHome: (targetTab?: LobbyTabId) => void;
  saveMidRunCheckpoint: (run: CombatRunState) => void;
  settleBattleRun: (outcome: 'victory' | 'defeat', run: CombatRunState) => SettlementSummary;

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

  // Gear vault, set conversion, affix reforge, lock protection, and smelting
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
  mergeThreeInOne: () => { merged: boolean; resultItem: GearItemData | null };
  reforgeGearAffixes: (target: GearTargetLocation) => { ok: boolean; updated: GearItemData | null };
  convertGearSet: (
    target: GearTargetLocation,
    desiredSetId?: GearSetId,
  ) => { ok: boolean; updated: GearItemData | null };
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

  // Settings, backup import, and tutorial
  importSaveSnapshot: (nextSave: PersistentSave) => void;
  openSettings: () => void;
  closeSettings: () => void;
  advanceTutorial: (nextStep: TutorialStepId) => void;
  skipTutorial: () => void;
  replayTutorial: () => void;
  toggleMute: () => void;
  toggleHaptics: () => void;
  toggleDamageNumbers: () => void;
  toggleReducedShake: () => void;
}

const initialSave = loadSaveSyncFromLocalStorage();
soundDirector.setConfig({
  muted: initialSave.soundMuted,
  haptics: initialSave.hapticsEnabled,
});
const initialAutoSavedRun = loadAutoSavedRun();

const CHECKPOINT_SAFE_PHASES = new Set<CombatRunState['phase']>([
  'aiming',
  'skill_picker',
  'shooting',
  'hero_catch_move',
  'enemy_attack',
  'enemy_march',
]);

export const useGameStore = create<GameStoreState>((set, get) => {
  const commitSave = (nextSave: PersistentSave) => {
    persistSaveDualLayer(nextSave);
    set({ save: nextSave });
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
    freeChestAvailable: false,
    settingsOpen: false,
    codexOpen: false,
    codexCategory: 'rules',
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
      const goldGranted = firstTimeSkip ? 420 : 0;
      const gemsGranted = firstTimeSkip ? 70 : 0;
      const crystalsGranted = firstTimeSkip ? 2 : 0;
      const scrollsGranted = firstTimeSkip ? 3 : 0;

      persistAutoSavedRun(null);
      soundDirector.startBgm('lobby');

      const nextSave: PersistentSave = {
        ...save,
        gold: save.gold + goldGranted,
        gems: save.gems + gemsGranted,
        crystals: save.crystals + crystalsGranted,
        wishScrolls: (save.wishScrolls ?? 0) + scrollsGranted,
        unlockedChapter: Math.max(2, save.unlockedChapter),
        selectedChapter: 2,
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
      set({
        save: nextSave,
        screen: 'home',
        activeTab: 'adventure',
        activeRun: null,
        autoSavedRun: null,
      });

      return { skipped: true, goldGranted, gemsGranted, scrollsGranted };
    },

    startBattle: (chapterId) => {
      const { save, activeRun, autoSavedRun, runInstanceId, settledRunInstanceId } = get();
      const unsettled =
        activeRun && settledRunInstanceId !== runInstanceId
          ? activeRun
          : !activeRun
            ? autoSavedRun
            : null;
      const salvagedSave = salvageUnsettledRunIntoSave(save, unsettled);
      const requested = chapterId ?? salvagedSave.selectedChapter;
      const playableChapter = Math.max(1, Math.min(requested, salvagedSave.unlockedChapter));
      const nextSave: PersistentSave =
        playableChapter !== salvagedSave.selectedChapter
          ? { ...salvagedSave, selectedChapter: playableChapter }
          : salvagedSave;
      if (nextSave !== save) {
        persistSaveDualLayer(nextSave);
      }

      soundDirector.unlock();
      soundDirector.startBgm('battle');

      const freshRun = createCombatRun(playableChapter, nextSave);
      persistAutoSavedRun(freshRun);

      set({
        save: nextSave,
        screen: 'battle',
        activeRun: freshRun,
        autoSavedRun: freshRun,
        runInstanceId: runInstanceId + 1,
        settledRunInstanceId: null,
        lastSettlement: null,
        codexOpen: false,
        quickInspectEntryId: null,
        settingsOpen: false,
      });
    },

    startEndlessTower: () => {
      const { save, activeRun, autoSavedRun, runInstanceId, settledRunInstanceId } = get();
      const unsettled =
        activeRun && settledRunInstanceId !== runInstanceId
          ? activeRun
          : !activeRun
            ? autoSavedRun
            : null;
      const nextSave = salvageUnsettledRunIntoSave(save, unsettled);
      if (nextSave !== save) {
        persistSaveDualLayer(nextSave);
      }

      soundDirector.unlock();
      soundDirector.startBgm('battle');

      const freshRun = createCombatRun(0, nextSave, 'endless_tower');
      persistAutoSavedRun(freshRun);

      set({
        save: nextSave,
        screen: 'battle',
        activeRun: freshRun,
        autoSavedRun: freshRun,
        runInstanceId: runInstanceId + 1,
        settledRunInstanceId: null,
        lastSettlement: null,
        codexOpen: false,
        quickInspectEntryId: null,
        settingsOpen: false,
      });
    },

    resumeSavedBattle: () => {
      const { autoSavedRun, runInstanceId } = get();
      if (!autoSavedRun) return;
      soundDirector.unlock();
      soundDirector.startBgm('battle');

      set({
        screen: 'battle',
        activeRun: autoSavedRun,
        runInstanceId: runInstanceId + 1,
        settledRunInstanceId: null,
        lastSettlement: null,
        codexOpen: false,
        quickInspectEntryId: null,
        settingsOpen: false,
      });
    },

    retryCurrentBattle: () => {
      const { activeRun, save, runInstanceId, settledRunInstanceId } = get();
      const unsettled = activeRun && settledRunInstanceId !== runInstanceId ? activeRun : null;
      const nextSave = salvageUnsettledRunIntoSave(save, unsettled);
      if (nextSave !== save) {
        persistSaveDualLayer(nextSave);
      }

      soundDirector.unlock();
      soundDirector.startBgm('battle');

      const isEndless = activeRun?.mode === 'endless_tower' || activeRun?.chapterId === 0;
      const targetChapter = activeRun ? activeRun.chapterId : nextSave.selectedChapter;
      const freshRun = isEndless
        ? createCombatRun(0, nextSave, 'endless_tower')
        : createCombatRun(targetChapter, nextSave, 'campaign');
      persistAutoSavedRun(freshRun);

      set({
        save: nextSave,
        screen: 'battle',
        activeRun: freshRun,
        autoSavedRun: freshRun,
        runInstanceId: runInstanceId + 1,
        settledRunInstanceId: null,
        lastSettlement: null,
      });
    },

    returnToHome: (targetTab = 'adventure') => {
      soundDirector.startBgm('lobby');
      set({
        screen: 'home',
        activeTab: targetTab,
        activeRun: null,
        autoSavedRun: loadAutoSavedRun(),
        quickInspectEntryId: null,
      });
    },

    saveMidRunCheckpoint: (run) => {
      if (run.heroHp <= 0 || !CHECKPOINT_SAFE_PHASES.has(run.phase)) return;

      persistAutoSavedRun(run);
      const { save } = get();
      const clearedWave = Math.max(0, run.wave - 1);
      const nextDiscovered = collectDiscoveredIdsFromRun(save, run);
      const hasNewDiscovery = nextDiscovered.length > (save.discoveredCodexIds?.length ?? 0);

      if (run.mode === 'endless_tower') {
        if (clearedWave > save.endlessBestWave || hasNewDiscovery) {
          const nextSave: PersistentSave = {
            ...save,
            endlessBestWave: Math.max(save.endlessBestWave, clearedWave),
            discoveredCodexIds: nextDiscovered,
          };
          persistSaveDualLayer(nextSave);
          set({ save: nextSave, autoSavedRun: run });
        } else {
          set({ autoSavedRun: run });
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
        set({ save: nextSave, autoSavedRun: run });
      } else {
        set({ autoSavedRun: run });
      }
    },

    settleBattleRun: (outcome, run) => {
      const { runInstanceId, settledRunInstanceId, lastSettlement, save } = get();
      if (settledRunInstanceId === runInstanceId && lastSettlement) {
        return lastSettlement;
      }

      persistAutoSavedRun(null);
      const { summary, nextSave } = computeBattleSettlement(save, outcome, run);
      persistSaveDualLayer(nextSave);

      set({
        save: nextSave,
        autoSavedRun: null,
        settledRunInstanceId: runInstanceId,
        lastSettlement: summary,
      });

      return summary;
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
      commitSave(res.nextSave);
      return { ok: true, action: res.action, newLevel: res.newLevel };
    },

    upgradeTalent: (nodeId) => {
      const res = upgradeTalentState(get().save, nodeId);
      if (!res.ok) return { ok: false, newLevel: res.newLevel };
      commitSave(res.nextSave);
      return { ok: true, newLevel: res.newLevel };
    },

    unlockTalentKeystone: (keystoneId) => {
      const res = unlockTalentKeystoneState(get().save, keystoneId);
      if (res.changed) commitSave(res.nextSave);
      return { ok: res.ok, label: res.label };
    },

    upgradeEquippedSlot: (slot, maxSteps = 1) => {
      const res = upgradeEquippedSlotState(get().save, slot, maxSteps);
      if (!res.ok) {
        return { ok: false, cost: res.cost, newLevel: res.newLevel, stepsUpgraded: 0 };
      }
      commitSave(res.nextSave);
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

    mergeThreeInOne: () => {
      const res = mergeThreeInOneState(get().save);
      if (!res.merged) return { merged: false, resultItem: null };
      commitSave(res.nextSave);
      return { merged: true, resultItem: res.resultItem };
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

    openTreasureChest: () => {
      const { save, freeChestAvailable } = get();
      const { nextSave, ...result } = openTreasureChestState(save, freeChestAvailable);
      if (!result.ok) return result;
      persistSaveDualLayer(nextSave);
      set({ save: nextSave, freeChestAvailable: false });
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
      commitSave(res.nextSave);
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
      commitSave(nextSave);
      return result;
    },

    exchangeEmberShop: (shopItemId) => {
      const res = exchangeEmberShopState(get().save, shopItemId);
      if (!res.ok) return { ok: false, label: res.label };
      commitSave(res.nextSave);
      return { ok: true, label: res.label };
    },

    openCodex: (category, entryId = null) => {
      const resolvedEntry = entryId && CODEX_ENTRY_MAP.get(entryId);
      set({
        codexOpen: true,
        codexCategory: resolvedEntry ? resolvedEntry.category : (category ?? get().codexCategory),
        codexSelectedEntryId: entryId,
        quickInspectEntryId: null,
      });
    },

    closeCodex: () => set({ codexOpen: false, codexSelectedEntryId: null }),

    setCodexSearchQuery: (query) => set({ codexSearchQuery: query }),

    openQuickInspect: (entryId) => {
      if (!CODEX_ENTRY_MAP.has(entryId)) return;
      get().discoverCodexEntries([entryId]);
      set({ quickInspectEntryId: entryId });
    },

    closeQuickInspect: () => set({ quickInspectEntryId: null }),

    discoverCodexEntries: (entryIds) => {
      const { save } = get();
      const curSet = new Set(save.discoveredCodexIds ?? []);
      let changed = false;
      for (const id of entryIds) {
        if (CODEX_ENTRY_MAP.has(id) && !curSet.has(id)) {
          curSet.add(id);
          changed = true;
        }
      }
      if (!changed) return;
      commitSave({ ...save, discoveredCodexIds: Array.from(curSet) });
    },

    claimCodexReward: (entryId) => {
      const { save } = get();
      const discovered = save.discoveredCodexIds ?? [];
      const claimed = save.claimedCodexIds ?? [];
      if (!discovered.includes(entryId) || claimed.includes(entryId)) {
        return { ok: false, gems: 0 };
      }
      commitSave({
        ...save,
        gems: save.gems + CODEX_DISCOVERY_GEM_REWARD,
        claimedCodexIds: [...claimed, entryId],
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
      persistAutoSavedRun(null);
      persistSaveDualLayer(nextSave);
      soundDirector.setConfig({
        muted: nextSave.soundMuted,
        haptics: nextSave.hapticsEnabled,
      });
      if (get().screen === 'battle') {
        soundDirector.startBgm('lobby');
      }
      set({
        save: nextSave,
        autoSavedRun: null,
        activeRun: null,
        settledRunInstanceId: null,
        lastSettlement: null,
        quickInspectEntryId: null,
        screen: 'home',
        activeTab: 'adventure',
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
      set({ save: nextSave, settingsOpen: false });
      if (screen === 'battle') {
        get().startBattle(1);
      }
    },

    toggleMute: () => {
      const { save } = get();
      const nextMuted = !save.soundMuted;
      soundDirector.setConfig({ muted: nextMuted, haptics: save.hapticsEnabled });
      commitSave({ ...save, soundMuted: nextMuted });
    },

    toggleHaptics: () => {
      const { save } = get();
      const nextHaptics = !save.hapticsEnabled;
      soundDirector.setConfig({ muted: save.soundMuted, haptics: nextHaptics });
      commitSave({ ...save, hapticsEnabled: nextHaptics });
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
  const nativeSave = await readNativePreferencesSave();
  if (!nativeSave) {
    return false;
  }
  const liveSave = useGameStore.getState().save;
  if (liveSave !== bootSaveRef) {
    return false;
  }
  const isNewer = (nativeSave.updatedAt ?? 0) > (liveSave.updatedAt ?? 0);
  const isHigherProgress = nativeSave.unlockedChapter > liveSave.unlockedChapter;
  if (!isNewer && !isHigherProgress) {
    return false;
  }
  const hydratedSave: PersistentSave =
    nativeSave.updatedAt && nativeSave.updatedAt > 0
      ? nativeSave
      : { ...nativeSave, updatedAt: Date.now() };
  syncSaveToLocalStorage(hydratedSave);
  soundDirector.setConfig({
    muted: hydratedSave.soundMuted,
    haptics: hydratedSave.hapticsEnabled,
  });
  useGameStore.setState({ save: hydratedSave });
  return true;
}

if (typeof window !== 'undefined') {
  const bootSaveRef = initialSave;
  void hydrateStoreFromNativePreferences(bootSaveRef);
}

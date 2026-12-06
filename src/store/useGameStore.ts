import { create } from 'zustand';
import { soundDirector } from '../audio/SoundDirector';
import {
  ALL_PET_IDS,
  CHAPTER_CONFIGS,
  GEAR_META,
  PET_META,
  STAR_MILESTONES,
  type StarMilestoneDef,
  TALENT_META,
  type TalentMetaDef,
  computePieceStat,
  getChapterById,
  getGearIconPath,
} from '../core/catalog';
import {
  CODEX_DISCOVERY_GEM_REWARD,
  CODEX_ENTRY_MAP,
  getStarterDiscoveredCodexIds,
  getUnclaimedCodexIds,
} from '../core/codexCatalog';
import { createCombatRun } from '../core/combatEngine';
import {
  type CodexCategoryId,
  type CombatRunState,
  type GearAffix,
  type GearAffixKind,
  type GearItemData,
  type GearSetId,
  type GearSlotId,
  type GearTier,
  MAX_INVENTORY_CAPACITY,
  type MageHeroId,
  type OwnedMageState,
  type PersistentSave,
  type PetId,
  type RelicGearId,
  type SimBall,
  type SummonBannerId,
  type SummonRollItem,
  TOTAL_CAMPAIGN_CHAPTERS,
  type TalentKeystoneId,
  type TalentNodeId,
  type TutorialStepId,
} from '../core/contracts';
import {
  ALL_AFFIX_KINDS,
  ALL_GEAR_SET_IDS,
  ALL_MAGE_IDS,
  ALL_RELIC_GEAR_IDS,
  EMBER_SHOP_ITEMS,
  GEAR_AFFIX_META,
  GEAR_SET_META,
  MAGE_HERO_META,
  MAGE_STAR_SHARD_COSTS,
  RELIC_GEAR_META,
  SUMMON_BANNERS,
  TALENT_BRANCH_META,
  computeMageLevelUpCost,
  getAffixCountForTier,
  rollDeterministicAffixes,
  rollDeterministicSetId,
} from '../core/mageArsenalCatalog';

export const SAVE_STORAGE_KEY = 'arcane_ball_mage_save_v1';
export const AUTOSAVE_RUN_KEY = 'arcane_ball_mage_autosave_run_v1';
export const CHEST_GEM_COST = 100;
export const SINGLE_SUMMON_GEM_COST = 30;
export const TEN_SUMMON_GEM_COST = 300;
export const HARD_PITY_CAP = 50;
export const REFORGE_GOLD_COST = 120;
export const REFORGE_CRYSTAL_COST = 2;
export const SET_CONVERT_GOLD_COST = 150;
export const SET_CONVERT_CRYSTAL_COST = 2;

export const ALL_GEAR_SLOTS: readonly GearSlotId[] = [
  'staff',
  'robe',
  'ring',
  'crown',
  'bracer',
  'boots',
];

let uidCounter = 1;
function makeGearUid(prefix = 'gear'): string {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter.toString(36)}`;
}

function hashUidString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function enrichGearItemIfNeeded(item: GearItemData, seedHint?: number): GearItemData {
  if (item.tier <= 1 && !item.relicId) {
    return item;
  }
  const seed = seedHint ?? hashUidString(item.uid);
  const relicMeta = item.relicId ? RELIC_GEAR_META[item.relicId] : undefined;
  const setId = item.setId ?? relicMeta?.defaultSetId ?? rollDeterministicSetId(seed);
  const affixes =
    Array.isArray(item.affixes) && item.affixes.length > 0
      ? item.affixes
      : rollDeterministicAffixes(item.tier, seed + 17, Boolean(item.relicId));
  return {
    ...item,
    setId,
    affixes,
  };
}

export function buildDefaultMagesRecord(): Record<MageHeroId, OwnedMageState> {
  return {
    arcane_apprentice: {
      id: 'arcane_apprentice',
      unlocked: true,
      level: 1,
      stars: 1,
      shards: 0,
    },
    frost_archmage: {
      id: 'frost_archmage',
      unlocked: false,
      level: 1,
      stars: 1,
      shards: 0,
    },
    ember_pyromancer: {
      id: 'ember_pyromancer',
      unlocked: false,
      level: 1,
      stars: 1,
      shards: 0,
    },
    shadow_trickster: {
      id: 'shadow_trickster',
      unlocked: false,
      level: 1,
      stars: 1,
      shards: 0,
    },
    storm_warder: {
      id: 'storm_warder',
      unlocked: false,
      level: 1,
      stars: 1,
      shards: 0,
    },
    void_chronomancer: {
      id: 'void_chronomancer',
      unlocked: false,
      level: 1,
      stars: 1,
      shards: 0,
    },
  };
}

export function createStarterSave(): PersistentSave {
  const baseStarter: PersistentSave = {
    gold: 600,
    gems: 260,
    crystals: 6,
    unlockedChapter: 1,
    selectedChapter: 1,
    bestWaves: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    chapterStars: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    claimedStarMilestones: [],
    endlessBestWave: 0,
    equipped: {
      staff: { uid: 'starter_eq_staff', slot: 'staff', tier: 1, level: 1 },
      robe: { uid: 'starter_eq_robe', slot: 'robe', tier: 1, level: 1 },
      ring: { uid: 'starter_eq_ring', slot: 'ring', tier: 1, level: 1 },
      crown: { uid: 'starter_eq_crown', slot: 'crown', tier: 1, level: 1 },
      bracer: { uid: 'starter_eq_bracer', slot: 'bracer', tier: 1, level: 1 },
      boots: { uid: 'starter_eq_boots', slot: 'boots', tier: 1, level: 1 },
    },
    // 2 extra Tier-1 staffs in bag => 1 equipped + 2 in bag = 3 Tier-1 Staffs ready for 1-Tap Rare Blue Merge!
    inventory: [
      { uid: 'starter_bag_staff_1', slot: 'staff', tier: 1, level: 1 },
      { uid: 'starter_bag_staff_2', slot: 'staff', tier: 1, level: 1 },
    ],
    autoSmeltTier1WhenFull: false,
    activePetId: 'ice_dragon',
    unlockedPets: {
      ice_dragon: 1,
      flame_fox: 0,
      thunder_owl: 0,
      gold_slime: 0,
    },
    talents: {
      might: 0,
      vitality: 0,
      arsenal: 0,
      precision: 0,
      ricochet: 0,
      aegis: 0,
      mana_flow: 0,
      fortune: 0,
      giant_slayer: 0,
    },
    unlockedKeystones: [],
    activeMageId: 'arcane_apprentice',
    mages: buildDefaultMagesRecord(),
    wishScrolls: 10,
    astralEmbers: 0,
    pityCounter: 0,
    totalSummons: 0,
    discoveredCodexIds: [],
    claimedCodexIds: [],
    tutorialStep: 'step1_drag_aim',
    soundMuted: false,
    hapticsEnabled: true,
    showDamageNumbers: true,
    reducedScreenShake: false,
  };
  baseStarter.discoveredCodexIds = getStarterDiscoveredCodexIds(baseStarter);
  return baseStarter;
}

export function getGearUpgradeCost(item: GearItemData): number {
  return 80 + (item.level - 1) * 65 + (item.tier - 1) * 30;
}

export function getGearSmeltReward(item: GearItemData): { gold: number; crystals: number } {
  const lvBonus = Math.max(0, item.level - 1);
  const relicBonusCrystals = item.relicId ? 10 : 0;
  switch (item.tier) {
    case 1:
      return { gold: 45 + lvBonus * 35, crystals: 1 + relicBonusCrystals };
    case 2:
      return { gold: 110 + lvBonus * 50, crystals: 2 + relicBonusCrystals };
    case 3:
      return { gold: 260 + lvBonus * 70, crystals: 5 + relicBonusCrystals };
    case 4:
      return { gold: 600 + lvBonus * 95, crystals: 12 + relicBonusCrystals };
    case 5:
      return { gold: 1400 + lvBonus * 130, crystals: 28 + relicBonusCrystals };
  }
}

export function countMergeableTriplets(save: PersistentSave): number {
  let triplets = 0;
  const tiers: readonly GearTier[] = [1, 2, 3, 4];
  for (const slot of ALL_GEAR_SLOTS) {
    const eq = save.equipped[slot];
    for (const tier of tiers) {
      let count = eq.tier === tier ? 1 : 0;
      for (const inv of save.inventory) {
        if (!inv.locked && !inv.relicId && inv.slot === slot && inv.tier === tier) {
          count += 1;
        }
      }
      triplets += Math.floor(count / 3);
    }
  }
  return triplets;
}

export function countAffordableUpgrades(save: PersistentSave): number {
  let count = 0;
  for (const slot of ALL_GEAR_SLOTS) {
    if (save.gold >= getGearUpgradeCost(save.equipped[slot])) {
      count += 1;
    }
  }
  return count;
}

export function getBatchSmeltableItems(
  save: PersistentSave,
  maxTier: 1 | 2,
  keepMergeable = false,
): GearItemData[] {
  const freq = new Map<string, number>();
  if (keepMergeable) {
    for (const slot of ALL_GEAR_SLOTS) {
      const eq = save.equipped[slot];
      const key = `${slot}:${eq.tier}`;
      freq.set(key, (freq.get(key) ?? 0) + 1);
    }
    for (const it of save.inventory) {
      if (!it.locked && !it.relicId) {
        const key = `${it.slot}:${it.tier}`;
        freq.set(key, (freq.get(key) ?? 0) + 1);
      }
    }
  }

  return save.inventory.filter((it) => {
    if (it.locked || it.relicId) return false;
    if (it.tier > maxTier) return false;
    const eq = save.equipped[it.slot];
    const inheritedCandidate: GearItemData = {
      ...it,
      level: Math.max(it.level, eq.level),
    };
    if (computePieceStat(inheritedCandidate) > computePieceStat(eq)) {
      return false;
    }
    if (keepMergeable && (freq.get(`${it.slot}:${it.tier}`) ?? 0) >= 3) {
      return false;
    }
    return true;
  });
}

export function getGearNotificationCount(save: PersistentSave): number {
  const merges = countMergeableTriplets(save);
  const upgrades = countAffordableUpgrades(save);
  const fullAlert = save.inventory.length >= MAX_INVENTORY_CAPACITY ? 1 : 0;
  return merges + (upgrades > 0 ? 1 : 0) + fullAlert;
}

export function getTotalEarnedStars(save: PersistentSave): number {
  let total = 0;
  for (const stars of Object.values(save.chapterStars)) {
    if (typeof stars === 'number' && stars > 0) {
      total += stars;
    }
  }
  return total;
}

export function getClaimableStarMilestones(save: PersistentSave): StarMilestoneDef[] {
  const totalStars = getTotalEarnedStars(save);
  const claimed = save.claimedStarMilestones ?? [];
  return STAR_MILESTONES.filter(
    (ms) => totalStars >= ms.starsRequired && !claimed.includes(ms.starsRequired),
  );
}

export function getPetUpgradeCost(level: number): { costGold: number; costCrystals: number } {
  const lv = Math.max(1, level);
  return {
    costGold: 180 * lv,
    costCrystals: 2 + Math.floor(lv / 2),
  };
}

export function getTalentUpgradeCost(
  meta: TalentMetaDef,
  level: number,
): { costGold: number; costCrystals: number } {
  const lv = Math.max(0, level);
  const costGold = meta.goldBaseCost + lv * 95;
  const costCrystals =
    meta.crystalEveryLevels > 0 && (lv + 1) % meta.crystalEveryLevels === 0
      ? 2 + Math.floor(lv / 3)
      : 0;
  return { costGold, costCrystals };
}

export function getBranchTotalLevels(
  save: PersistentSave,
  nodeIds: readonly TalentNodeId[],
): number {
  let sum = 0;
  for (const id of nodeIds) {
    sum += save.talents?.[id] ?? 0;
  }
  return sum;
}

export function getTalentAndPetNotificationCount(save: PersistentSave): number {
  let petActions = 0;
  for (const pid of ALL_PET_IDS) {
    const lv = save.unlockedPets?.[pid] ?? 0;
    const meta = PET_META[pid];
    if (lv <= 0) {
      if (save.unlockedChapter >= meta.unlockChapter) {
        petActions += 1;
      }
    } else {
      const { costGold, costCrystals } = getPetUpgradeCost(lv);
      if (save.gold >= costGold && save.crystals >= costCrystals) {
        petActions += 1;
      }
    }
  }

  let hasAffordableTalent = false;
  for (const meta of TALENT_META) {
    const lv = save.talents?.[meta.id] ?? 0;
    if (lv >= meta.maxLevel) continue;
    const { costGold, costCrystals } = getTalentUpgradeCost(meta, lv);
    if (save.gold >= costGold && save.crystals >= costCrystals) {
      hasAffordableTalent = true;
      break;
    }
  }

  let unlockableKeystones = 0;
  const unlockedKs = save.unlockedKeystones ?? [];
  for (const br of TALENT_BRANCH_META) {
    if (unlockedKs.includes(br.keystoneId)) continue;
    if (
      getBranchTotalLevels(save, br.nodeIds) >= br.unlockTotalLevels &&
      save.crystals >= br.unlockCrystals
    ) {
      unlockableKeystones += 1;
    }
  }

  return petActions + (hasAffordableTalent ? 1 : 0) + unlockableKeystones;
}

export function getMageNotificationCount(save: PersistentSave): number {
  let count = 0;
  const mages = save.mages ?? buildDefaultMagesRecord();
  for (const id of ALL_MAGE_IDS) {
    const m = mages[id];
    const meta = MAGE_HERO_META[id];
    if (!m) continue;
    if (!m.unlocked) {
      if (meta.unlockShards > 0 && m.shards >= meta.unlockShards) {
        count += 1;
      }
    } else if (m.stars < 5) {
      const req = MAGE_STAR_SHARD_COSTS[m.stars as 1 | 2 | 3 | 4];
      if (m.shards >= req) {
        count += 1;
      }
    }
  }
  const activeId = save.activeMageId ?? 'arcane_apprentice';
  const activeState = mages[activeId];
  if (activeState?.unlocked && activeState.level < 60) {
    const cost = computeMageLevelUpCost(activeState.level);
    if (save.gold >= cost.gold && save.crystals >= cost.crystals) {
      count += 1;
    }
  }
  return count;
}

export function getSummonNotificationCount(save: PersistentSave): number {
  const scrolls = save.wishScrolls ?? 0;
  if (scrolls > 0) return Math.min(99, scrolls);
  return save.gems >= TEN_SUMMON_GEM_COST ? 1 : 0;
}

export function getCodexNotificationCount(save: PersistentSave): number {
  return getUnclaimedCodexIds(save).length;
}

type LegacyV3SavePatch = Partial<PersistentSave> & {
  summonTickets?: number;
  starlight?: number;
};

function loadSaveFromStorage(): PersistentSave {
  const fallback = createStarterSave();
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as LegacyV3SavePatch;
    if (
      typeof parsed.gold !== 'number' ||
      typeof parsed.gems !== 'number' ||
      !parsed.equipped ||
      !Array.isArray(parsed.inventory)
    ) {
      return fallback;
    }

    const unlockedChapter = Math.max(
      1,
      Math.min(
        TOTAL_CAMPAIGN_CHAPTERS,
        typeof parsed.unlockedChapter === 'number' ? parsed.unlockedChapter : 1,
      ),
    );
    const selectedChapter = Math.max(
      1,
      Math.min(
        TOTAL_CAMPAIGN_CHAPTERS,
        typeof parsed.selectedChapter === 'number' ? parsed.selectedChapter : 1,
      ),
    );

    const hydratedPets: Record<PetId, number> = {
      ...fallback.unlockedPets,
      ...(parsed.unlockedPets ?? {}),
    };
    hydratedPets.ice_dragon = Math.max(1, hydratedPets.ice_dragon ?? 1);
    for (const pid of ALL_PET_IDS) {
      if (PET_META[pid].unlockChapter <= unlockedChapter) {
        hydratedPets[pid] = Math.max(1, hydratedPets[pid] ?? 0);
      }
    }

    const candidateActivePet = parsed.activePetId;
    const activePetId: PetId =
      candidateActivePet &&
      ALL_PET_IDS.includes(candidateActivePet) &&
      (hydratedPets[candidateActivePet] ?? 0) >= 1
        ? candidateActivePet
        : 'ice_dragon';

    const hydratedMages: Record<MageHeroId, OwnedMageState> = buildDefaultMagesRecord();
    if (parsed.mages) {
      for (const id of ALL_MAGE_IDS) {
        const incoming = parsed.mages[id];
        if (incoming) {
          hydratedMages[id] = {
            id,
            unlocked: id === 'arcane_apprentice' ? true : Boolean(incoming.unlocked),
            level: Math.max(1, Math.min(60, incoming.level || 1)),
            stars: Math.max(1, Math.min(5, incoming.stars || 1)) as 1 | 2 | 3 | 4 | 5,
            shards: Math.max(0, incoming.shards || 0),
          };
        }
      }
    }

    const candidateMage = parsed.activeMageId;
    const activeMageId: MageHeroId =
      candidateMage &&
      ALL_MAGE_IDS.includes(candidateMage) &&
      hydratedMages[candidateMage]?.unlocked
        ? candidateMage
        : 'arcane_apprentice';

    // 平滑迁移旧版召唤券/星芒字段至祈愿券与星辉余烬，并补齐高阶装备套装词条
    const wishScrolls =
      typeof parsed.wishScrolls === 'number'
        ? parsed.wishScrolls
        : typeof parsed.summonTickets === 'number'
          ? parsed.summonTickets
          : (fallback.wishScrolls ?? 10);
    const astralEmbers =
      typeof parsed.astralEmbers === 'number'
        ? parsed.astralEmbers
        : typeof parsed.starlight === 'number'
          ? parsed.starlight
          : 0;

    const hydratedEquipped: Record<GearSlotId, GearItemData> = {
      staff: enrichGearItemIfNeeded(parsed.equipped.staff ?? fallback.equipped.staff),
      robe: enrichGearItemIfNeeded(parsed.equipped.robe ?? fallback.equipped.robe),
      ring: enrichGearItemIfNeeded(parsed.equipped.ring ?? fallback.equipped.ring),
      crown: enrichGearItemIfNeeded(parsed.equipped.crown ?? fallback.equipped.crown),
      bracer: enrichGearItemIfNeeded(parsed.equipped.bracer ?? fallback.equipped.bracer),
      boots: enrichGearItemIfNeeded(parsed.equipped.boots ?? fallback.equipped.boots),
    };
    const hydratedInventory = parsed.inventory.map((it) => enrichGearItemIfNeeded(it));

    const hydratedSave: PersistentSave = {
      gold: parsed.gold,
      gems: parsed.gems,
      crystals: typeof parsed.crystals === 'number' ? parsed.crystals : fallback.crystals,
      unlockedChapter,
      selectedChapter,
      bestWaves: { ...fallback.bestWaves, ...(parsed.bestWaves ?? {}) },
      chapterStars: { ...fallback.chapterStars, ...(parsed.chapterStars ?? {}) },
      claimedStarMilestones: Array.isArray(parsed.claimedStarMilestones)
        ? parsed.claimedStarMilestones
        : fallback.claimedStarMilestones,
      endlessBestWave:
        typeof parsed.endlessBestWave === 'number'
          ? parsed.endlessBestWave
          : fallback.endlessBestWave,
      equipped: hydratedEquipped,
      inventory: hydratedInventory,
      autoSmeltTier1WhenFull: Boolean(parsed.autoSmeltTier1WhenFull),
      activePetId,
      unlockedPets: hydratedPets,
      talents: {
        ...fallback.talents,
        ...(parsed.talents ?? {}),
      },
      unlockedKeystones: Array.isArray(parsed.unlockedKeystones) ? parsed.unlockedKeystones : [],
      activeMageId,
      mages: hydratedMages,
      wishScrolls,
      astralEmbers,
      pityCounter:
        typeof parsed.pityCounter === 'number'
          ? Math.max(0, Math.min(HARD_PITY_CAP - 1, parsed.pityCounter))
          : 0,
      totalSummons: typeof parsed.totalSummons === 'number' ? parsed.totalSummons : 0,
      claimedCodexIds: Array.isArray(parsed.claimedCodexIds) ? parsed.claimedCodexIds : [],
      tutorialStep: parsed.tutorialStep ?? fallback.tutorialStep,
      soundMuted: Boolean(parsed.soundMuted),
      hapticsEnabled: typeof parsed.hapticsEnabled === 'boolean' ? parsed.hapticsEnabled : true,
      showDamageNumbers:
        typeof parsed.showDamageNumbers === 'boolean' ? parsed.showDamageNumbers : true,
      reducedScreenShake: Boolean(parsed.reducedScreenShake),
    };
    hydratedSave.discoveredCodexIds = getStarterDiscoveredCodexIds(hydratedSave);
    soundDirector.setConfig({
      muted: hydratedSave.soundMuted,
      haptics: hydratedSave.hapticsEnabled,
    });
    return hydratedSave;
  } catch {
    return fallback;
  }
}

function persistSaveToStorage(save: PersistentSave): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

interface SerializedBall extends Omit<SimBall, 'piercedIds'> {
  piercedIds: string[];
}

interface SerializedRunState extends Omit<CombatRunState, 'balls'> {
  balls: SerializedBall[];
}

function loadAutoSavedRun(): CombatRunState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(AUTOSAVE_RUN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SerializedRunState>;
    if (
      !parsed ||
      typeof parsed.chapterId !== 'number' ||
      typeof parsed.wave !== 'number' ||
      typeof parsed.heroHp !== 'number' ||
      parsed.heroHp <= 0 ||
      !Array.isArray(parsed.monsters) ||
      !Array.isArray(parsed.ballDeck) ||
      parsed.ballDeck.length === 0 ||
      parsed.phase === 'victory_ceremony' ||
      parsed.phase === 'defeat_screen' ||
      parsed.phase === 'defeat_climax' ||
      parsed.phase === 'boss_death_climax' ||
      (parsed.phase === 'skill_picker' &&
        (!Array.isArray(parsed.skillChoices) || parsed.skillChoices.length === 0))
    ) {
      return null;
    }
    const chapterCfg = getChapterById(parsed.chapterId);
    const hydratedBalls: SimBall[] = Array.isArray(parsed.balls)
      ? parsed.balls.map((b) => ({
          ...b,
          piercedIds: new Set<string>(Array.isArray(b.piercedIds) ? b.piercedIds : []),
        }))
      : [];
    const resolvedMageId: MageHeroId =
      parsed.activeMageId && ALL_MAGE_IDS.includes(parsed.activeMageId)
        ? parsed.activeMageId
        : 'arcane_apprentice';

    const rawSetCounts = parsed.activeSetCounts as Partial<Record<GearSetId, unknown>> | undefined;
    const activeSetCounts: Record<GearSetId, number> = {
      frost_soul:
        typeof rawSetCounts?.frost_soul === 'number' && Number.isFinite(rawSetCounts.frost_soul)
          ? rawSetCounts.frost_soul
          : 0,
      inferno_core:
        typeof rawSetCounts?.inferno_core === 'number' && Number.isFinite(rawSetCounts.inferno_core)
          ? rawSetCounts.inferno_core
          : 0,
      arcane_storm:
        typeof rawSetCounts?.arcane_storm === 'number' && Number.isFinite(rawSetCounts.arcane_storm)
          ? rawSetCounts.arcane_storm
          : 0,
      shadow_stalker:
        typeof rawSetCounts?.shadow_stalker === 'number' &&
        Number.isFinite(rawSetCounts.shadow_stalker)
          ? rawSetCounts.shadow_stalker
          : 0,
    };
    const activeRelicGearIds: RelicGearId[] = Array.isArray(parsed.activeRelicGearIds)
      ? parsed.activeRelicGearIds.filter((id): id is RelicGearId =>
          ALL_RELIC_GEAR_IDS.includes(id as RelicGearId),
        )
      : [];
    const validKeystoneIds = TALENT_BRANCH_META.map((b) => b.keystoneId);
    const activeKeystoneIds: TalentKeystoneId[] = Array.isArray(parsed.activeKeystoneIds)
      ? parsed.activeKeystoneIds.filter((id): id is TalentKeystoneId =>
          validKeystoneIds.includes(id as TalentKeystoneId),
        )
      : [];
    const resolvedActivePetId: PetId | null =
      parsed.activePetId === undefined
        ? 'ice_dragon'
        : parsed.activePetId === null
          ? null
          : ALL_PET_IDS.includes(parsed.activePetId)
            ? parsed.activePetId
            : 'ice_dragon';

    return {
      ...(parsed as SerializedRunState),
      mode: parsed.mode ?? (parsed.chapterId === 0 ? 'endless_tower' : 'campaign'),
      realmId: parsed.realmId ?? chapterCfg.realmId,
      modifierId: parsed.modifierId ?? chapterCfg.modifierId,
      maxWaves: parsed.maxWaves ?? chapterCfg.maxWaves,
      props: Array.isArray(parsed.props) ? parsed.props : [],
      wallBounceBonus: typeof parsed.wallBounceBonus === 'number' ? parsed.wallBounceBonus : 0,
      bossDamageBonus: typeof parsed.bossDamageBonus === 'number' ? parsed.bossDamageBonus : 0,
      vampireComboHeal: Boolean(parsed.vampireComboHeal),
      manaOnKillBonus: typeof parsed.manaOnKillBonus === 'number' ? parsed.manaOnKillBonus : 0,
      robeWaveHealRatio:
        typeof parsed.robeWaveHealRatio === 'number' ? parsed.robeWaveHealRatio : 0,
      goldDropMultiplier:
        typeof parsed.goldDropMultiplier === 'number' ? parsed.goldDropMultiplier : 1,
      chilledBallPenalty:
        typeof parsed.chilledBallPenalty === 'number' ? parsed.chilledBallPenalty : 0,
      activeMageId: resolvedMageId,
      mageStars:
        typeof parsed.mageStars === 'number'
          ? (Math.max(1, Math.min(5, parsed.mageStars)) as 1 | 2 | 3 | 4 | 5)
          : 1,
      activeSetCounts,
      activeRelicGearIds,
      activeKeystoneIds,
      runRelics: Array.isArray(parsed.runRelics) ? parsed.runRelics : [],
      freezeChanceBonus:
        typeof parsed.freezeChanceBonus === 'number' && Number.isFinite(parsed.freezeChanceBonus)
          ? parsed.freezeChanceBonus
          : 0,
      reactionDamageBonus:
        typeof parsed.reactionDamageBonus === 'number' &&
        Number.isFinite(parsed.reactionDamageBonus)
          ? parsed.reactionDamageBonus
          : 0,
      flankDamageBonus:
        typeof parsed.flankDamageBonus === 'number' && Number.isFinite(parsed.flankDamageBonus)
          ? parsed.flankDamageBonus
          : 0,
      bossBreakMultiplier:
        typeof parsed.bossBreakMultiplier === 'number' &&
        Number.isFinite(parsed.bossBreakMultiplier)
          ? parsed.bossBreakMultiplier
          : 1,
      ultChargeMultiplier:
        typeof parsed.ultChargeMultiplier === 'number' &&
        Number.isFinite(parsed.ultChargeMultiplier)
          ? parsed.ultChargeMultiplier
          : 1,
      waveStartShieldRatio:
        typeof parsed.waveStartShieldRatio === 'number' &&
        Number.isFinite(parsed.waveStartShieldRatio)
          ? parsed.waveStartShieldRatio
          : 0,
      launchIntervalMs:
        typeof parsed.launchIntervalMs === 'number' &&
        Number.isFinite(parsed.launchIntervalMs) &&
        parsed.launchIntervalMs > 0
          ? parsed.launchIntervalMs
          : MAGE_HERO_META[resolvedMageId].launchIntervalMs,
      activePetId: resolvedActivePetId,
      petLevel: typeof parsed.petLevel === 'number' ? parsed.petLevel : 1,
      petCastCd: typeof parsed.petCastCd === 'number' ? parsed.petCastCd : 2,
      crystalsCollected:
        typeof parsed.crystalsCollected === 'number' ? parsed.crystalsCollected : 0,
      evadeCharges: typeof parsed.evadeCharges === 'number' ? parsed.evadeCharges : 0,
      overchargeTempLightning: Boolean(parsed.overchargeTempLightning),
      overchargePierceCrit: Boolean(parsed.overchargePierceCrit),
      isFreeUltVolley: Boolean(parsed.isFreeUltVolley),
      isFreeWaveAdvance: Boolean(parsed.isFreeWaveAdvance),
      barrelExplosionsCount:
        typeof parsed.barrelExplosionsCount === 'number' &&
        Number.isFinite(parsed.barrelExplosionsCount)
          ? parsed.barrelExplosionsCount
          : 0,
      arcaneStormTriggeredThisTurn: Boolean(parsed.arcaneStormTriggeredThisTurn),
      chainBloomUsedThisTurn: Boolean(parsed.chainBloomUsedThisTurn),
      aegisRipostePrimed: Boolean(parsed.aegisRipostePrimed),
      killsTowardVampireFang:
        typeof parsed.killsTowardVampireFang === 'number' &&
        Number.isFinite(parsed.killsTowardVampireFang)
          ? parsed.killsTowardVampireFang
          : 0,
      volleyLaunchedCount:
        typeof parsed.volleyLaunchedCount === 'number' &&
        Number.isFinite(parsed.volleyLaunchedCount) &&
        parsed.volleyLaunchedCount >= 0
          ? Math.floor(parsed.volleyLaunchedCount)
          : parsed.phase === 'shooting'
            ? hydratedBalls.filter((b) => !b.isMiniClone).length
            : 0,
      volleyTotalCount:
        typeof parsed.volleyTotalCount === 'number' &&
        Number.isFinite(parsed.volleyTotalCount) &&
        parsed.volleyTotalCount >= 1
          ? Math.floor(parsed.volleyTotalCount)
          : Math.max(
              1,
              (parsed.phase === 'shooting'
                ? hydratedBalls.filter((b) => !b.isMiniClone).length
                : 0) + (Array.isArray(parsed.launchQueue) ? parsed.launchQueue.length : 0),
              parsed.ballDeck.length,
            ),
      volleyHourglassStartIdx:
        typeof parsed.volleyHourglassStartIdx === 'number' &&
        Number.isFinite(parsed.volleyHourglassStartIdx) &&
        parsed.volleyHourglassStartIdx >= 0
          ? Math.floor(parsed.volleyHourglassStartIdx)
          : null,
      userSpeedScale: parsed.userSpeedScale === 2 ? 2 : 1,
      pendingArcaneEvent: parsed.pendingArcaneEvent ?? null,
      lastDamageCause: parsed.lastDamageCause,
      balls: hydratedBalls,
      events: [],
    };
  } catch {
    return null;
  }
}

function persistAutoSavedRun(run: CombatRunState | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!run || run.heroHp <= 0) {
      window.localStorage.removeItem(AUTOSAVE_RUN_KEY);
      return;
    }
    const serializable: SerializedRunState = {
      ...run,
      balls: run.balls.map((b) => ({
        ...b,
        piercedIds: Array.from(b.piercedIds),
      })),
      events: [],
    };
    window.localStorage.setItem(AUTOSAVE_RUN_KEY, JSON.stringify(serializable));
  } catch {
    // Ignore storage errors
  }
}

export interface SettlementSummary {
  earnedStars: 1 | 2 | 3;
  bonusGold: number;
  bonusGems: number;
  bonusCrystals: number;
  bonusScrolls?: number;
  mageShardsGained?: number;
  totalGoldGain: number;
  totalGemGain: number;
  totalCrystalGain: number;
}

export type LobbyTabId = 'adventure' | 'mages' | 'summon' | 'gear' | 'talents';

export type GearTargetLocation =
  | { location: 'equipped'; slot: GearSlotId }
  | { location: 'bag'; uid: string };

export interface SummonBatchResult {
  ok: boolean;
  rolls: SummonRollItem[];
  scrollsSpent: number;
  gemsSpent: number;
  highestRarity: 3 | 4 | 5;
  hasMythicDrop: boolean;
}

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
  upgradeTalent: (nodeId: TalentNodeId) => {
    ok: boolean;
    newLevel: number;
  };
  unlockTalentKeystone: (keystoneId: TalentKeystoneId) => {
    ok: boolean;
    label: string;
  };

  // 40 格装备阁、套装印记转换、副词条洗练炉、锁定保护与熔炼闭环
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

  // 多流派秘术法师切换、魂晶解锁、升级与 ★1->★5 升星觉醒
  selectMage: (mageId: MageHeroId) => boolean;
  unlockMageWithShards: (mageId: MageHeroId) => { ok: boolean; label: string };
  levelUpMage: (
    mageId: MageHeroId,
    maxSteps?: 1 | 5,
  ) => { ok: boolean; newLevel: number; steps: number; goldSpent: number; crystalSpent: number };
  awakenMageStar: (mageId: MageHeroId) => { ok: boolean; newStars: number };

  // 原生世界观【星界祈愿圣坛】与星辉余烬商店
  performSummon: (bannerId: SummonBannerId, count: 1 | 10) => SummonBatchResult;
  exchangeEmberShop: (shopItemId: string) => { ok: boolean; label: string };

  // 万象百科与任意元素悬浮快检
  openCodex: (category?: CodexCategoryId, entryId?: string | null) => void;
  closeCodex: () => void;
  setCodexSearchQuery: (query: string) => void;
  openQuickInspect: (entryId: string) => void;
  closeQuickInspect: () => void;
  discoverCodexEntries: (entryIds: string[]) => void;
  claimCodexReward: (entryId: string) => { ok: boolean; gems: number };
  claimAllCodexRewards: () => { count: number; gems: number };

  // 设置与教学引导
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

function collectDiscoveredIdsFromRun(save: PersistentSave, run: CombatRunState): string[] {
  const set = new Set<string>(save.discoveredCodexIds ?? []);
  for (const b of run.ballDeck) {
    if (CODEX_ENTRY_MAP.has(`ball:${b}`)) set.add(`ball:${b}`);
  }
  for (const m of run.monsters) {
    if (CODEX_ENTRY_MAP.has(`monster:${m.kind}`)) set.add(`monster:${m.kind}`);
  }
  for (const p of run.props) {
    if (CODEX_ENTRY_MAP.has(`prop:${p.kind}`)) set.add(`prop:${p.kind}`);
  }
  for (const r of run.runRelics ?? []) {
    if (CODEX_ENTRY_MAP.has(`run_relic:${r}`)) set.add(`run_relic:${r}`);
  }
  if (run.modifierId !== 'none' && CODEX_ENTRY_MAP.has(`modifier:${run.modifierId}`)) {
    set.add(`modifier:${run.modifierId}`);
  }
  const chapCfg = getChapterById(run.chapterId);
  if (CODEX_ENTRY_MAP.has(`monster:${chapCfg.bossKind}`)) {
    set.add(`monster:${chapCfg.bossKind}`);
  }
  for (const skId of Object.keys(run.ownedSkills)) {
    if (CODEX_ENTRY_MAP.has(`skill:${skId}`)) set.add(`skill:${skId}`);
  }
  if (CODEX_ENTRY_MAP.has(`mage:${run.activeMageId}`)) {
    set.add(`mage:${run.activeMageId}`);
  }
  return Array.from(set);
}

function salvageUnsettledRunIntoSave(
  save: PersistentSave,
  run: CombatRunState | null,
): PersistentSave {
  if (!run) return save;

  if (run.mode === 'endless_tower') {
    const clearedFloors = Math.max(0, run.wave - 1);
    const bonusGold = clearedFloors * 35;
    const bonusGems = Math.floor(clearedFloors / 3) * 10;
    const bonusCrystals = Math.floor(clearedFloors / 5) * 2;
    const goldGain = Math.max(0, Math.round((run.goldCollected ?? 0) + bonusGold));
    const gemGain = Math.max(0, Math.round((run.gemsCollected ?? 0) + bonusGems));
    const crystalGain = Math.max(0, Math.round((run.crystalsCollected ?? 0) + bonusCrystals));
    const nextEndlessBest = Math.max(save.endlessBestWave, clearedFloors);

    if (
      goldGain === 0 &&
      gemGain === 0 &&
      crystalGain === 0 &&
      nextEndlessBest === save.endlessBestWave
    ) {
      return save;
    }

    return {
      ...save,
      gold: save.gold + goldGain,
      gems: save.gems + gemGain,
      crystals: save.crystals + crystalGain,
      endlessBestWave: nextEndlessBest,
      discoveredCodexIds: collectDiscoveredIdsFromRun(save, run),
    };
  }

  const goldGain = Math.max(0, Math.round(run.goldCollected ?? 0));
  const gemGain = Math.max(0, Math.round(run.gemsCollected ?? 0));
  const crystalGain = Math.max(0, Math.round(run.crystalsCollected ?? 0));
  const clearedWave = Math.max(0, run.wave - 1);
  const prevBest = save.bestWaves[run.chapterId] ?? 0;
  const nextBest = Math.max(prevBest, clearedWave);

  if (goldGain === 0 && gemGain === 0 && crystalGain === 0 && nextBest === prevBest) {
    return save;
  }

  return {
    ...save,
    gold: save.gold + goldGain,
    gems: save.gems + gemGain,
    crystals: save.crystals + crystalGain,
    bestWaves: {
      ...save.bestWaves,
      [run.chapterId]: nextBest,
    },
    discoveredCodexIds: collectDiscoveredIdsFromRun(save, run),
  };
}

function pickRandomFrom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

const initialSave = loadSaveFromStorage();
const initialAutoSavedRun = loadAutoSavedRun();

export const useGameStore = create<GameStoreState>((set, get) => ({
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

  setActiveTab: (tab) => {
    set({ activeTab: tab });
  },

  selectChapter: (chapterId) => {
    const maxChap = CHAPTER_CONFIGS.length || TOTAL_CAMPAIGN_CHAPTERS;
    const clamped = Math.max(1, Math.min(maxChap, chapterId));
    const nextSave: PersistentSave = {
      ...get().save,
      selectedChapter: clamped,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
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
        1: Math.max(20, save.bestWaves[1] ?? 0),
      },
      chapterStars: {
        ...save.chapterStars,
        1: Math.max(1, save.chapterStars[1] ?? 0),
      },
      tutorialStep:
        save.tutorialStep === 'completed' ? 'completed' : 'step5_gear_upgrade',
    };

    persistSaveToStorage(nextSave);
    set({
      save: nextSave,
      screen: 'home',
      activeTab: 'adventure',
      activeRun: null,
      autoSavedRun: null,
    });

    return {
      skipped: true,
      goldGranted,
      gemsGranted,
      scrollsGranted,
    };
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
      persistSaveToStorage(nextSave);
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
      persistSaveToStorage(nextSave);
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
      persistSaveToStorage(nextSave);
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
    const saved = loadAutoSavedRun();
    set({
      screen: 'home',
      activeTab: targetTab,
      activeRun: null,
      autoSavedRun: saved,
      quickInspectEntryId: null,
    });
  },

  saveMidRunCheckpoint: (run) => {
    if (run.heroHp <= 0) return;
    if (
      run.phase !== 'aiming' &&
      run.phase !== 'skill_picker' &&
      run.phase !== 'shooting' &&
      run.phase !== 'hero_catch_move' &&
      run.phase !== 'enemy_attack' &&
      run.phase !== 'enemy_march'
    ) {
      return;
    }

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
        persistSaveToStorage(nextSave);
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
      persistSaveToStorage(nextSave);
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

    // 出战法师实战历练产出专属魂晶碎片，用于 ★1 -> ★5 升星觉醒！
    const activeMageId: MageHeroId =
      run.activeMageId && ALL_MAGE_IDS.includes(run.activeMageId)
        ? run.activeMageId
        : (save.activeMageId ?? 'arcane_apprentice');
    const baseMages = save.mages ?? buildDefaultMagesRecord();
    const nextMages: Partial<Record<MageHeroId, OwnedMageState>> = { ...baseMages };
    const curMage = nextMages[activeMageId] ?? {
      id: activeMageId,
      unlocked: true,
      level: 1,
      stars: 1,
      shards: 0,
    };
    const mageShardsGained =
      outcome === 'victory'
        ? 4 + Math.min(6, Math.floor(run.chapterId / 4))
        : run.wave >= 8
          ? 2
          : 1;
    nextMages[activeMageId] = {
      ...curMage,
      shards: curMage.shards + mageShardsGained,
    };

    const nextDiscovered = collectDiscoveredIdsFromRun(save, run);

    if (run.mode === 'endless_tower') {
      const clearedFloors = Math.max(0, run.wave - (outcome === 'defeat' ? 1 : 0));
      const nextEndlessBest = Math.max(save.endlessBestWave, clearedFloors);
      const bonusGold = clearedFloors * 35;
      const bonusGems = Math.floor(clearedFloors / 3) * 10;
      const bonusCrystals = Math.floor(clearedFloors / 5) * 2;
      const bonusScrolls = clearedFloors >= 15 ? 1 : 0;
      const totalGoldGain = Math.max(0, Math.round(run.goldCollected + bonusGold));
      const totalGemGain = Math.max(0, Math.round((run.gemsCollected ?? 0) + bonusGems));
      const totalCrystalGain = Math.max(
        0,
        Math.round((run.crystalsCollected ?? 0) + bonusCrystals),
      );
      const earnedStars: 1 | 2 | 3 =
        clearedFloors >= 20 ? 3 : clearedFloors >= 10 ? 2 : 1;

      const nextUnlockedPets: Record<PetId, number> = { ...save.unlockedPets };
      for (const pid of ALL_PET_IDS) {
        if (PET_META[pid].unlockChapter <= save.unlockedChapter) {
          nextUnlockedPets[pid] = Math.max(1, nextUnlockedPets[pid] ?? 0);
        }
      }

      const nextSave: PersistentSave = {
        ...save,
        gold: save.gold + totalGoldGain,
        gems: save.gems + totalGemGain,
        crystals: save.crystals + totalCrystalGain,
        wishScrolls: (save.wishScrolls ?? 0) + bonusScrolls,
        endlessBestWave: nextEndlessBest,
        unlockedPets: nextUnlockedPets,
        mages: nextMages,
        discoveredCodexIds: nextDiscovered,
      };

      persistSaveToStorage(nextSave);

      const summary: SettlementSummary = {
        earnedStars,
        bonusGold,
        bonusGems,
        bonusCrystals,
        bonusScrolls,
        mageShardsGained,
        totalGoldGain,
        totalGemGain,
        totalCrystalGain,
      };

      set({
        save: nextSave,
        autoSavedRun: null,
        settledRunInstanceId: runInstanceId,
        lastSettlement: summary,
      });

      return summary;
    }

    const chapterCfg = getChapterById(run.chapterId);
    const hpRatio = run.heroMaxHp > 0 ? run.heroHp / run.heroMaxHp : 0;
    const earnedStars: 1 | 2 | 3 =
      outcome === 'victory' ? (hpRatio >= 0.65 ? 3 : hpRatio >= 0.35 ? 2 : 1) : 1;

    const prevStars = save.chapterStars[run.chapterId] ?? 0;
    const isFirstClear = outcome === 'victory' && prevStars === 0;
    const bonusScrolls = isFirstClear ? (chapterCfg.stageIndexInRealm % 5 === 0 ? 2 : 1) : 0;

    const bonusGold = outcome === 'victory' ? 180 + run.chapterId * 90 : 0;
    const bonusGems = outcome === 'victory' ? chapterCfg.clearGems + (earnedStars - 1) * 15 : 0;
    const bonusCrystals = outcome === 'victory' ? chapterCfg.clearCrystals : 0;

    const totalGoldGain = Math.max(0, Math.round(run.goldCollected + bonusGold));
    const totalGemGain = Math.max(0, Math.round((run.gemsCollected ?? 0) + bonusGems));
    const totalCrystalGain = Math.max(
      0,
      Math.round((run.crystalsCollected ?? 0) + bonusCrystals),
    );

    const achievedWave = outcome === 'victory' ? run.maxWaves : Math.max(1, run.wave);
    const prevBestWave = save.bestWaves[run.chapterId] ?? 0;

    const nextUnlocked =
      outcome === 'victory'
        ? Math.min(TOTAL_CAMPAIGN_CHAPTERS, Math.max(save.unlockedChapter, run.chapterId + 1))
        : save.unlockedChapter;

    const nextUnlockedPets: Record<PetId, number> = { ...save.unlockedPets };
    for (const pid of ALL_PET_IDS) {
      if (PET_META[pid].unlockChapter <= nextUnlocked) {
        nextUnlockedPets[pid] = Math.max(1, nextUnlockedPets[pid] ?? 0);
      }
    }

    const previewNextGold = save.gold + totalGoldGain;
    const canUpgradeAnyAfter = ALL_GEAR_SLOTS.some(
      (slot) => previewNextGold >= getGearUpgradeCost(save.equipped[slot]),
    );
    const nextTutorial: TutorialStepId =
      save.tutorialStep !== 'completed' &&
      save.tutorialStep !== 'step5_gear_upgrade' &&
      (countMergeableTriplets(save) > 0 || canUpgradeAnyAfter)
        ? 'step5_gear_upgrade'
        : save.tutorialStep;

    const nextSave: PersistentSave = {
      ...save,
      gold: save.gold + totalGoldGain,
      gems: save.gems + totalGemGain,
      crystals: save.crystals + totalCrystalGain,
      wishScrolls: (save.wishScrolls ?? 0) + bonusScrolls,
      unlockedChapter: nextUnlocked,
      unlockedPets: nextUnlockedPets,
      mages: nextMages,
      discoveredCodexIds: nextDiscovered,
      bestWaves: {
        ...save.bestWaves,
        [run.chapterId]: Math.max(prevBestWave, achievedWave),
      },
      chapterStars: {
        ...save.chapterStars,
        [run.chapterId]: outcome === 'victory' ? Math.max(prevStars, earnedStars) : prevStars,
      },
      tutorialStep: nextTutorial,
    };

    persistSaveToStorage(nextSave);

    const summary: SettlementSummary = {
      earnedStars,
      bonusGold,
      bonusGems,
      bonusCrystals,
      bonusScrolls,
      mageShardsGained,
      totalGoldGain,
      totalGemGain,
      totalCrystalGain,
    };

    set({
      save: nextSave,
      autoSavedRun: null,
      settledRunInstanceId: runInstanceId,
      lastSettlement: summary,
    });

    return summary;
  },

  claimStarMilestone: (starsRequired) => {
    const { save } = get();
    const ms = STAR_MILESTONES.find((m) => m.starsRequired === starsRequired);
    if (
      !ms ||
      save.claimedStarMilestones.includes(starsRequired) ||
      getTotalEarnedStars(save) < ms.starsRequired
    ) {
      return { ok: false, milestone: null, item: null, autoEquipped: false };
    }

    const slot = ALL_GEAR_SLOTS[Math.floor(Math.random() * ALL_GEAR_SLOTS.length)] ?? 'staff';
    const uid = makeGearUid(`star_${starsRequired}_${slot}_t${ms.guaranteedGearTier}`);
    const dropped = enrichGearItemIfNeeded({
      uid,
      slot,
      tier: ms.guaranteedGearTier,
      level: 1,
    });

    const currentEq = save.equipped[slot];
    const currentEqStat = computePieceStat(currentEq);
    const candidateAtSlotLevel: GearItemData = {
      ...dropped,
      level: Math.max(1, currentEq.level),
    };
    const candidateStat = computePieceStat(candidateAtSlotLevel);
    const nextInventory = [...save.inventory];

    let finalItem = dropped;
    let autoEquipped = false;
    let nextEquipped = save.equipped;

    if (candidateStat > currentEqStat && !currentEq.locked && !currentEq.relicId) {
      nextInventory.unshift({ ...currentEq, level: 1 });
      nextEquipped = {
        ...save.equipped,
        [slot]: candidateAtSlotLevel,
      };
      finalItem = candidateAtSlotLevel;
      autoEquipped = true;
    } else {
      nextInventory.unshift(dropped);
    }

    const nextSave: PersistentSave = {
      ...save,
      gems: save.gems + ms.rewardGems,
      crystals: save.crystals + ms.rewardCrystals,
      claimedStarMilestones: [...save.claimedStarMilestones, starsRequired],
      equipped: nextEquipped,
      inventory: nextInventory,
    };

    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, milestone: ms, item: finalItem, autoEquipped };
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
    const { save } = get();
    if ((save.unlockedPets[petId] ?? 0) < 1) {
      return false;
    }
    if (save.activePetId === petId) {
      return true;
    }
    const nextSave: PersistentSave = {
      ...save,
      activePetId: petId,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return true;
  },

  unlockOrUpgradePet: (petId) => {
    const { save } = get();
    const meta = PET_META[petId];
    const curLv = save.unlockedPets[petId] ?? 0;

    if (curLv <= 0) {
      const gemCost = save.unlockedChapter >= meta.unlockChapter ? 0 : meta.unlockGems;
      if (save.gems < gemCost) {
        return { ok: false, action: 'none', newLevel: 0 };
      }
      const nextDiscovered = new Set(save.discoveredCodexIds ?? []);
      nextDiscovered.add(`pet:${petId}`);
      const nextSave: PersistentSave = {
        ...save,
        gems: save.gems - gemCost,
        activePetId: petId,
        unlockedPets: {
          ...save.unlockedPets,
          [petId]: 1,
        },
        discoveredCodexIds: Array.from(nextDiscovered),
      };
      persistSaveToStorage(nextSave);
      set({ save: nextSave });
      return { ok: true, action: 'unlocked', newLevel: 1 };
    }

    const { costGold, costCrystals } = getPetUpgradeCost(curLv);
    if (save.gold < costGold || save.crystals < costCrystals) {
      return { ok: false, action: 'none', newLevel: curLv };
    }

    const nextLv = curLv + 1;
    const nextSave: PersistentSave = {
      ...save,
      gold: save.gold - costGold,
      crystals: save.crystals - costCrystals,
      unlockedPets: {
        ...save.unlockedPets,
        [petId]: nextLv,
      },
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, action: 'upgraded', newLevel: nextLv };
  },

  upgradeTalent: (nodeId) => {
    const { save } = get();
    const meta = TALENT_META.find((t) => t.id === nodeId);
    const curLv = save.talents[nodeId] ?? 0;
    if (!meta || curLv >= meta.maxLevel) {
      return { ok: false, newLevel: curLv };
    }

    const { costGold, costCrystals } = getTalentUpgradeCost(meta, lvOrZero(curLv));
    if (save.gold < costGold || save.crystals < costCrystals) {
      return { ok: false, newLevel: curLv };
    }

    const nextLv = curLv + 1;
    const nextSave: PersistentSave = {
      ...save,
      gold: save.gold - costGold,
      crystals: save.crystals - costCrystals,
      talents: {
        ...save.talents,
        [nodeId]: nextLv,
      },
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, newLevel: nextLv };
  },

  unlockTalentKeystone: (keystoneId) => {
    const { save } = get();
    const branch = TALENT_BRANCH_META.find((b) => b.keystoneId === keystoneId);
    if (!branch) return { ok: false, label: '未知法则基石' };
    const unlocked = save.unlockedKeystones ?? [];
    if (unlocked.includes(keystoneId)) {
      return { ok: true, label: `${branch.keystoneName} 已激活` };
    }
    const branchLv = getBranchTotalLevels(save, branch.nodeIds);
    if (branchLv < branch.unlockTotalLevels) {
      return {
        ok: false,
        label: `需${branch.name}合计达到 Lv.${branch.unlockTotalLevels}（当前 Lv.${branchLv}）`,
      };
    }
    if (save.crystals < branch.unlockCrystals) {
      return { ok: false, label: `秘术晶石不足（需 ${branch.unlockCrystals} 颗）` };
    }

    const nextDiscovered = new Set(save.discoveredCodexIds ?? []);
    nextDiscovered.add(`keystone:${keystoneId}`);
    const nextSave: PersistentSave = {
      ...save,
      crystals: save.crystals - branch.unlockCrystals,
      unlockedKeystones: [...unlocked, keystoneId],
      discoveredCodexIds: Array.from(nextDiscovered),
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, label: `法则基石【${branch.keystoneName}】已觉醒！` };
  },

  upgradeEquippedSlot: (slot, maxSteps = 1) => {
    const { save } = get();
    let workingPiece = { ...save.equipped[slot] };
    const firstCost = getGearUpgradeCost(workingPiece);
    if (save.gold < firstCost) {
      return { ok: false, cost: firstCost, newLevel: workingPiece.level, stepsUpgraded: 0 };
    }

    const stepsLimit = Math.max(1, Math.min(10, Math.floor(maxSteps)));
    let goldLeft = save.gold;
    let totalSpent = 0;
    let stepsUpgraded = 0;

    for (let i = 0; i < stepsLimit; i += 1) {
      const stepCost = getGearUpgradeCost(workingPiece);
      if (goldLeft < stepCost) break;
      goldLeft -= stepCost;
      totalSpent += stepCost;
      workingPiece = {
        ...workingPiece,
        level: workingPiece.level + 1,
      };
      stepsUpgraded += 1;
    }

    const nextTutorial: TutorialStepId =
      save.tutorialStep === 'step5_gear_upgrade' && countMergeableTriplets(save) === 0
        ? 'completed'
        : save.tutorialStep;

    const nextSave: PersistentSave = {
      ...save,
      gold: goldLeft,
      equipped: {
        ...save.equipped,
        [slot]: workingPiece,
      },
      tutorialStep: nextTutorial,
    };

    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return {
      ok: true,
      cost: totalSpent,
      newLevel: workingPiece.level,
      stepsUpgraded,
    };
  },

  equipInventoryItem: (uid) => {
    const { save } = get();
    const idx = save.inventory.findIndex((it) => it.uid === uid);
    if (idx < 0) return;
    const picked = save.inventory[idx];
    if (!picked) return;

    const prevEquipped = save.equipped[picked.slot];
    const inheritedLevel = Math.max(picked.level, prevEquipped.level);
    const nextEquippedPiece: GearItemData = {
      ...picked,
      level: inheritedLevel,
    };
    const archivedPrev: GearItemData = {
      ...prevEquipped,
      level: Math.min(picked.level, prevEquipped.level),
    };
    const nextInventory = [...save.inventory];
    nextInventory.splice(idx, 1, archivedPrev);

    const nextSave: PersistentSave = {
      ...save,
      equipped: {
        ...save.equipped,
        [picked.slot]: nextEquippedPiece,
      },
      inventory: nextInventory,
    };

    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  toggleLockInventoryItem: (uid) => {
    const { save } = get();
    const idx = save.inventory.findIndex((it) => it.uid === uid);
    if (idx < 0) return false;
    const target = save.inventory[idx]!;
    const nextLocked = !target.locked;
    const nextInventory = [...save.inventory];
    nextInventory[idx] = { ...target, locked: nextLocked };
    const nextSave: PersistentSave = {
      ...save,
      inventory: nextInventory,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return nextLocked;
  },

  smeltInventoryItem: (uid) => {
    const { save } = get();
    const target = save.inventory.find((it) => it.uid === uid);
    if (!target || target.locked) {
      return { ok: false, goldGain: 0, crystalGain: 0 };
    }
    const reward = getGearSmeltReward(target);
    const nextSave: PersistentSave = {
      ...save,
      gold: save.gold + reward.gold,
      crystals: save.crystals + reward.crystals,
      inventory: save.inventory.filter((it) => it.uid !== uid),
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, goldGain: reward.gold, crystalGain: reward.crystals };
  },

  batchSmeltInventory: (maxTier, keepMergeable = false) => {
    const { save } = get();
    const candidates = getBatchSmeltableItems(save, maxTier, keepMergeable);
    if (candidates.length === 0) {
      return { count: 0, goldGain: 0, crystalGain: 0 };
    }
    const removeSet = new Set(candidates.map((c) => c.uid));
    let goldGain = 0;
    let crystalGain = 0;
    for (const item of candidates) {
      const rw = getGearSmeltReward(item);
      goldGain += rw.gold;
      crystalGain += rw.crystals;
    }
    const nextSave: PersistentSave = {
      ...save,
      gold: save.gold + goldGain,
      crystals: save.crystals + crystalGain,
      inventory: save.inventory.filter((it) => !removeSet.has(it.uid)),
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { count: candidates.length, goldGain, crystalGain };
  },

  sortInventory: () => {
    const { save } = get();
    const slotOrder: Record<GearSlotId, number> = {
      staff: 0,
      robe: 1,
      ring: 2,
      crown: 3,
      bracer: 4,
      boots: 5,
    };
    const sorted = [...save.inventory].sort((a, b) => {
      if (Boolean(a.locked) !== Boolean(b.locked)) {
        return a.locked ? -1 : 1;
      }
      if (Boolean(a.relicId) !== Boolean(b.relicId)) {
        return a.relicId ? -1 : 1;
      }
      if (b.tier !== a.tier) return b.tier - a.tier;
      if (slotOrder[a.slot] !== slotOrder[b.slot]) {
        return slotOrder[a.slot] - slotOrder[b.slot];
      }
      return b.level - a.level;
    });
    const nextSave: PersistentSave = {
      ...save,
      inventory: sorted,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  setAutoSmeltTier1: (enabled) => {
    const nextSave: PersistentSave = {
      ...get().save,
      autoSmeltTier1WhenFull: enabled,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  mergeThreeInOne: () => {
    const { save } = get();
    const tiers: readonly GearTier[] = [1, 2, 3, 4];

    for (const requireEquipped of [true, false]) {
      for (const slot of ALL_GEAR_SLOTS) {
        const eq = save.equipped[slot];
        for (const tier of tiers) {
          const eqMatches = eq.tier === tier;
          if (requireEquipped && !eqMatches) continue;

          // 背包中的 S级神装与加锁装备绝不作为合成狗粮消耗；若穿戴位本身是S神装则可吸收普通同阶装升阶！
          const matchingBag = save.inventory.filter(
            (it) => !it.locked && !it.relicId && it.slot === slot && it.tier === tier,
          );
          const totalCount = (eqMatches ? 1 : 0) + matchingBag.length;
          if (totalCount < 3) continue;

          const bagNeeded = eqMatches ? 2 : 3;
          const consumedBag = matchingBag.slice(0, bagNeeded);
          const consumedIds = new Set(consumedBag.map((it) => it.uid));

          const maxLevel = Math.max(
            eqMatches ? eq.level : 1,
            ...consumedBag.map((it) => it.level),
          );
          const preservedRelicId: RelicGearId | undefined =
            (eqMatches ? eq.relicId : undefined) ??
            consumedBag.find((it) => it.relicId)?.relicId;
          const preservedSetId: GearSetId | undefined =
            (eqMatches ? eq.setId : undefined) ??
            consumedBag.find((it) => it.setId)?.setId;
          const preservedLocked =
            (eqMatches ? eq.locked : undefined) || Boolean(preservedRelicId) || undefined;
          const baseAffixes = eqMatches
            ? eq.affixes
            : consumedBag.find((it) => it.affixes?.length)?.affixes;

          const nextTier = (tier + 1) as GearTier;
          const newUid = makeGearUid(`merged_${slot}_t${nextTier}`);
          const isRelic = Boolean(preservedRelicId);
          const targetCount = getAffixCountForTier(nextTier, isRelic);
          const existing: GearAffix[] = [];
          const usedKinds = new Set<GearAffixKind>();
          if (Array.isArray(baseAffixes)) {
            for (const af of baseAffixes) {
              if (af && !usedKinds.has(af.kind) && existing.length < targetCount) {
                usedKinds.add(af.kind);
                existing.push({ kind: af.kind, value: af.value });
              }
            }
          }
          if (existing.length < targetCount) {
            let s = ((hashUidString(newUid) + 17) * 1664525 + 1013904223) >>> 0;
            const nextRand = () => {
              s = (s * 1664525 + 1013904223) >>> 0;
              return s / 0x100000000;
            };
            const pool = ALL_AFFIX_KINDS.filter((k) => !usedKinds.has(k));
            const tierScale = Math.min(1, (nextTier - 1) / 4 + (isRelic ? 0.22 : 0));
            while (existing.length < targetCount && pool.length > 0) {
              const pickIdx = Math.floor(nextRand() * pool.length);
              const kind = pool.splice(pickIdx, 1)[0]!;
              usedKinds.add(kind);
              const meta = GEAR_AFFIX_META[kind];
              const raw =
                meta.minVal + (meta.maxVal - meta.minVal) * (0.35 + 0.65 * nextRand() * tierScale);
              const rounded = Math.max(0.02, Math.round(raw * 100) / 100);
              existing.push({ kind, value: rounded });
            }
          }

          let forgedItem = enrichGearItemIfNeeded({
            uid: newUid,
            slot,
            tier: nextTier,
            level: maxLevel,
            ...(preservedLocked ? { locked: true } : {}),
            relicId: preservedRelicId,
            setId: preservedSetId,
            ...(existing.length > 0 ? { affixes: existing } : {}),
          });

          let nextEquippedSlot = eq;
          const nextInventory = save.inventory.filter((it) => !consumedIds.has(it.uid));

          const forgedWithSlotLevel: GearItemData = {
            ...forgedItem,
            level: Math.max(forgedItem.level, eq.level),
          };

          if (eqMatches) {
            nextEquippedSlot = forgedItem;
          } else if (
            computePieceStat(forgedWithSlotLevel) > computePieceStat(eq) &&
            !eq.locked &&
            !eq.relicId
          ) {
            forgedItem = forgedWithSlotLevel;
            nextEquippedSlot = forgedWithSlotLevel;
            nextInventory.unshift({ ...eq, level: 1 });
          } else {
            nextInventory.unshift(forgedItem);
          }

          const nextTutorial: TutorialStepId =
            save.tutorialStep === 'step5_gear_upgrade' ? 'completed' : save.tutorialStep;

          const nextSave: PersistentSave = {
            ...save,
            equipped: {
              ...save.equipped,
              [slot]: nextEquippedSlot,
            },
            inventory: nextInventory,
            tutorialStep: nextTutorial,
          };

          persistSaveToStorage(nextSave);
          set({ save: nextSave });
          return { merged: true, resultItem: forgedItem };
        }
      }
    }

    return { merged: false, resultItem: null };
  },

  reforgeGearAffixes: (target) => {
    const { save } = get();
    if (save.gold < REFORGE_GOLD_COST || save.crystals < REFORGE_CRYSTAL_COST) {
      return { ok: false, updated: null };
    }

    const seed = Math.floor(Math.random() * 1_000_000_000) + Date.now();
    if (target.location === 'equipped') {
      const piece = save.equipped[target.slot];
      if (!piece || (piece.tier < 2 && !piece.relicId)) {
        return { ok: false, updated: null };
      }
      const updated: GearItemData = {
        ...piece,
        setId: piece.setId ?? rollDeterministicSetId(seed),
        affixes: rollDeterministicAffixes(piece.tier, seed, Boolean(piece.relicId)),
      };
      const nextSave: PersistentSave = {
        ...save,
        gold: save.gold - REFORGE_GOLD_COST,
        crystals: save.crystals - REFORGE_CRYSTAL_COST,
        equipped: {
          ...save.equipped,
          [target.slot]: updated,
        },
      };
      persistSaveToStorage(nextSave);
      set({ save: nextSave });
      return { ok: true, updated };
    }

    const idx = save.inventory.findIndex((it) => it.uid === target.uid);
    if (idx < 0) return { ok: false, updated: null };
    const piece = save.inventory[idx]!;
    if (piece.tier < 2 && !piece.relicId) {
      return { ok: false, updated: null };
    }
    const updated: GearItemData = {
      ...piece,
      setId: piece.setId ?? rollDeterministicSetId(seed),
      affixes: rollDeterministicAffixes(piece.tier, seed, Boolean(piece.relicId)),
    };
    const nextInv = [...save.inventory];
    nextInv[idx] = updated;
    const nextSave: PersistentSave = {
      ...save,
      gold: save.gold - REFORGE_GOLD_COST,
      crystals: save.crystals - REFORGE_CRYSTAL_COST,
      inventory: nextInv,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, updated };
  },

  convertGearSet: (target, desiredSetId) => {
    const { save } = get();
    if (save.gold < SET_CONVERT_GOLD_COST || save.crystals < SET_CONVERT_CRYSTAL_COST) {
      return { ok: false, updated: null };
    }

    const resolveNextSet = (cur?: GearSetId): GearSetId => {
      if (desiredSetId && desiredSetId !== cur) return desiredSetId;
      const curIdx = cur ? ALL_GEAR_SET_IDS.indexOf(cur) : -1;
      return ALL_GEAR_SET_IDS[(curIdx + 1) % ALL_GEAR_SET_IDS.length]!;
    };

    if (target.location === 'equipped') {
      const piece = save.equipped[target.slot];
      if (!piece || (piece.tier < 2 && !piece.relicId)) {
        return { ok: false, updated: null };
      }
      const nextSet = resolveNextSet(piece.setId);
      const updated = enrichGearItemIfNeeded({ ...piece, setId: nextSet });
      const nextSave: PersistentSave = {
        ...save,
        gold: save.gold - SET_CONVERT_GOLD_COST,
        crystals: save.crystals - SET_CONVERT_CRYSTAL_COST,
        equipped: {
          ...save.equipped,
          [target.slot]: updated,
        },
      };
      persistSaveToStorage(nextSave);
      set({ save: nextSave });
      return { ok: true, updated };
    }

    const idx = save.inventory.findIndex((it) => it.uid === target.uid);
    if (idx < 0) return { ok: false, updated: null };
    const piece = save.inventory[idx]!;
    if (piece.tier < 2 && !piece.relicId) {
      return { ok: false, updated: null };
    }
    const nextSet = resolveNextSet(piece.setId);
    const updated = enrichGearItemIfNeeded({ ...piece, setId: nextSet });
    const nextInv = [...save.inventory];
    nextInv[idx] = updated;
    const nextSave: PersistentSave = {
      ...save,
      gold: save.gold - SET_CONVERT_GOLD_COST,
      crystals: save.crystals - SET_CONVERT_CRYSTAL_COST,
      inventory: nextInv,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, updated };
  },

  openTreasureChest: () => {
    const { save, freeChestAvailable } = get();
    const costGems = freeChestAvailable ? 0 : CHEST_GEM_COST;
    if (save.gems < costGems) {
      return { ok: false, item: null, costGems, autoEquipped: false, deltaStat: 0 };
    }

    const isBagFull = save.inventory.length >= MAX_INVENTORY_CAPACITY;
    if (isBagFull && !save.autoSmeltTier1WhenFull) {
      return {
        ok: false,
        item: null,
        costGems: 0,
        autoEquipped: false,
        deltaStat: 0,
        blockedByFullBag: true,
      };
    }

    const workingInventory = [...save.inventory];
    let bonusSmeltGold = 0;
    let bonusSmeltCrystals = 0;
    if (isBagFull && save.autoSmeltTier1WhenFull) {
      const sacrificeIdx = workingInventory.findIndex(
        (it) => !it.locked && !it.relicId && it.tier === 1,
      );
      if (sacrificeIdx < 0) {
        return {
          ok: false,
          item: null,
          costGems: 0,
          autoEquipped: false,
          deltaStat: 0,
          blockedByFullBag: true,
        };
      }
      const sacrificed = workingInventory.splice(sacrificeIdx, 1)[0]!;
      const rw = getGearSmeltReward(sacrificed);
      bonusSmeltGold += rw.gold;
      bonusSmeltCrystals += rw.crystals;
    }

    const slot = ALL_GEAR_SLOTS[Math.floor(Math.random() * ALL_GEAR_SLOTS.length)] ?? 'staff';
    const roll = Math.random();
    const tier: GearTier = roll < 0.48 ? 1 : roll < 0.85 ? 2 : 3;
    const uid = makeGearUid(`chest_${slot}_t${tier}`);
    const dropped = enrichGearItemIfNeeded({
      uid,
      slot,
      tier,
      level: 1,
    });

    const currentEq = save.equipped[slot];
    const currentEqStat = computePieceStat(currentEq);
    const candidateAtSlotLevel: GearItemData = {
      ...dropped,
      level: Math.max(1, currentEq.level),
    };
    const candidateStat = computePieceStat(candidateAtSlotLevel);

    if (
      candidateStat > currentEqStat &&
      !currentEq.locked &&
      !currentEq.relicId &&
      !(currentEq.tier >= 3 && Boolean(currentEq.setId))
    ) {
      const archivedOld: GearItemData = {
        ...currentEq,
        level: 1,
      };
      workingInventory.unshift(archivedOld);
      const nextSave: PersistentSave = {
        ...save,
        gold: save.gold + bonusSmeltGold,
        crystals: save.crystals + bonusSmeltCrystals,
        gems: save.gems - costGems,
        equipped: {
          ...save.equipped,
          [slot]: candidateAtSlotLevel,
        },
        inventory: workingInventory,
      };
      persistSaveToStorage(nextSave);
      set({ save: nextSave, freeChestAvailable: false });
      return {
        ok: true,
        item: candidateAtSlotLevel,
        costGems,
        autoEquipped: true,
        deltaStat: candidateStat - currentEqStat,
        autoSmelted: bonusSmeltCrystals > 0,
        smeltedReward:
          bonusSmeltCrystals > 0
            ? { gold: bonusSmeltGold, crystals: bonusSmeltCrystals }
            : undefined,
      };
    }

    workingInventory.unshift(dropped);
    const nextSave: PersistentSave = {
      ...save,
      gold: save.gold + bonusSmeltGold,
      crystals: save.crystals + bonusSmeltCrystals,
      gems: save.gems - costGems,
      inventory: workingInventory,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave, freeChestAvailable: false });
    return {
      ok: true,
      item: dropped,
      costGems,
      autoEquipped: false,
      deltaStat: 0,
      autoSmelted: bonusSmeltCrystals > 0,
      smeltedReward:
        bonusSmeltCrystals > 0
          ? { gold: bonusSmeltGold, crystals: bonusSmeltCrystals }
          : undefined,
    };
  },

  // ==========================================================================
  // 多流派秘术法师角色切换、魂晶招募、升级与 ★1->★5 升星觉醒
  // ==========================================================================
  selectMage: (mageId) => {
    const { save } = get();
    const mages = save.mages ?? buildDefaultMagesRecord();
    if (!mages[mageId]?.unlocked) return false;
    const nextSave: PersistentSave = {
      ...save,
      activeMageId: mageId,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return true;
  },

  unlockMageWithShards: (mageId) => {
    const { save } = get();
    const mages = { ...(save.mages ?? buildDefaultMagesRecord()) };
    const meta = MAGE_HERO_META[mageId];
    const cur = mages[mageId] ?? {
      id: mageId,
      unlocked: false,
      level: 1,
      stars: 1,
      shards: 0,
    };
    if (cur.unlocked) return { ok: true, label: `${meta.name} 已在编队中` };
    if (cur.shards < meta.unlockShards) {
      return {
        ok: false,
        label: `魂晶不足（需 ${meta.unlockShards} 枚，当前 ${cur.shards} 枚）`,
      };
    }

    mages[mageId] = {
      ...cur,
      unlocked: true,
      shards: cur.shards - meta.unlockShards,
    };
    const nextDiscovered = new Set(save.discoveredCodexIds ?? []);
    nextDiscovered.add(`mage:${mageId}`);

    const nextSave: PersistentSave = {
      ...save,
      activeMageId: mageId,
      mages,
      discoveredCodexIds: Array.from(nextDiscovered),
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, label: `成功唤醒出战法师【${meta.name}】！` };
  },

  levelUpMage: (mageId, maxSteps = 1) => {
    const { save } = get();
    const mages = { ...(save.mages ?? buildDefaultMagesRecord()) };
    const cur = mages[mageId];
    if (!cur?.unlocked || cur.level >= 60) {
      return { ok: false, newLevel: cur?.level ?? 1, steps: 0, goldSpent: 0, crystalSpent: 0 };
    }

    let lv = cur.level;
    let goldLeft = save.gold;
    let crystalsLeft = save.crystals;
    let goldSpent = 0;
    let crystalSpent = 0;
    let steps = 0;

    for (let i = 0; i < maxSteps && lv < 60; i += 1) {
      const cost = computeMageLevelUpCost(lv);
      if (goldLeft < cost.gold || crystalsLeft < cost.crystals) break;
      goldLeft -= cost.gold;
      crystalsLeft -= cost.crystals;
      goldSpent += cost.gold;
      crystalSpent += cost.crystals;
      lv += 1;
      steps += 1;
    }

    if (steps === 0) {
      return { ok: false, newLevel: cur.level, steps: 0, goldSpent: 0, crystalSpent: 0 };
    }

    mages[mageId] = { ...cur, level: lv };
    const nextSave: PersistentSave = {
      ...save,
      gold: goldLeft,
      crystals: crystalsLeft,
      mages,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, newLevel: lv, steps, goldSpent, crystalSpent };
  },

  awakenMageStar: (mageId) => {
    const { save } = get();
    const mages = { ...(save.mages ?? buildDefaultMagesRecord()) };
    const cur = mages[mageId];
    if (!cur?.unlocked || cur.stars >= 5) {
      return { ok: false, newStars: cur?.stars ?? 1 };
    }
    const reqShards = MAGE_STAR_SHARD_COSTS[cur.stars as 1 | 2 | 3 | 4];
    if (cur.shards < reqShards) {
      return { ok: false, newStars: cur.stars };
    }

    const nextStars = (cur.stars + 1) as 1 | 2 | 3 | 4 | 5;
    mages[mageId] = {
      ...cur,
      stars: nextStars,
      shards: cur.shards - reqShards,
    };
    const nextSave: PersistentSave = {
      ...save,
      mages,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, newStars: nextStars };
  },

  // ==========================================================================
  // 原生世界观【星界祈愿圣坛】：抽取可操控法师角色、S级传世神装与元素魔宠
  // 50抽★5硬保底 · 10连必得★4+法师/S神装/魔宠 · 重复法师自动转化为升星魂晶
  // ==========================================================================
  performSummon: (bannerId, count) => {
    const { save } = get();
    const banner = SUMMON_BANNERS.find((b) => b.id === bannerId) ?? SUMMON_BANNERS[0]!;
    const availScrolls = save.wishScrolls ?? 0;

    let scrollsSpent = 0;
    let gemsSpent = 0;

    if (count === 1) {
      if (availScrolls >= 1) {
        scrollsSpent = 1;
      } else if (save.gems >= SINGLE_SUMMON_GEM_COST) {
        gemsSpent = SINGLE_SUMMON_GEM_COST;
      } else {
        return {
          ok: false,
          rolls: [],
          scrollsSpent: 0,
          gemsSpent: 0,
          highestRarity: 3,
          hasMythicDrop: false,
        };
      }
    } else if (availScrolls >= 10) {
      scrollsSpent = 10;
    } else {
      const neededGems = (10 - availScrolls) * SINGLE_SUMMON_GEM_COST;
      if (save.gems >= neededGems) {
        scrollsSpent = availScrolls;
        gemsSpent = neededGems;
      } else {
        return {
          ok: false,
          rolls: [],
          scrollsSpent: 0,
          gemsSpent: 0,
          highestRarity: 3,
          hasMythicDrop: false,
        };
      }
    }

    const mythicMagePool = ALL_MAGE_IDS.filter((id) => MAGE_HERO_META[id].rarity === 5);
    const epicMagePool = ALL_MAGE_IDS.filter((id) => MAGE_HERO_META[id].rarity === 4);

    const nextMages: Record<MageHeroId, OwnedMageState> = {
      ...buildDefaultMagesRecord(),
      ...(save.mages ?? {}),
    };
    const nextPets: Record<PetId, number> = { ...save.unlockedPets };
    const nextInventory: GearItemData[] = [...save.inventory];
    const nextDiscovered = new Set<string>(save.discoveredCodexIds ?? []);
    let bonusGoldFromFullBag = 0;
    let bonusCrystalsFromFullBag = 0;

    let pity = save.pityCounter ?? 0;
    let embersGain = 0;
    let hasEpicOrAboveInBatch = false;
    let hasMythicDrop = false;
    let highestRarity: 3 | 4 | 5 = 3;
    const rolls: SummonRollItem[] = [];

    for (let i = 0; i < count; i += 1) {
      pity += 1;
      const mythicChance =
        pity >= HARD_PITY_CAP ? 1.0 : pity >= 36 ? 0.045 + (pity - 35) * 0.055 : 0.045;
      const forceEpicGuarantee = count === 10 && i === 9 && !hasEpicOrAboveInBatch;

      const u = Math.random();
      let rarity: 3 | 4 | 5 = 3;
      if (u < mythicChance) {
        rarity = 5;
      } else if (forceEpicGuarantee || u < mythicChance + 0.2) {
        rarity = 4;
      }

      if (rarity > highestRarity) {
        highestRarity = rarity;
      }

      if (rarity === 5) {
        pity = 0;
        hasMythicDrop = true;
        hasEpicOrAboveInBatch = true;
        const isSparkFlip = Math.random() < 0.25;

        const mageWeight =
          banner.id === 'banner_archmages' ? 0.68 : banner.id === 'banner_relics' ? 0.32 : 0.52;

        if (Math.random() < mageWeight) {
          const upMages = banner.featuredMages.filter((id) => MAGE_HERO_META[id].rarity === 5);
          const pickedMageId =
            upMages.length > 0 && Math.random() < 0.75
              ? pickRandomFrom(upMages)
              : pickRandomFrom(mythicMagePool);
          const meta = MAGE_HERO_META[pickedMageId];
          const cur = nextMages[pickedMageId];
          const isRateUp = banner.featuredMages.includes(pickedMageId);
          let isNew = false;
          let shardsGranted: number | undefined;
          let subLabel = `${meta.schoolLabel} · 新法师入队`;

          if (!cur.unlocked) {
            isNew = true;
            nextMages[pickedMageId] = { ...cur, unlocked: true };
          } else {
            shardsGranted = 30;
            nextMages[pickedMageId] = { ...cur, shards: cur.shards + 30 };
            subLabel = `重复转化 · 魂晶 +30`;
          }
          const embersGranted = isNew ? 8 : 15;
          embersGain += embersGranted;
          nextDiscovered.add(`mage:${pickedMageId}`);

          rolls.push({
            kind: 'mage',
            id: pickedMageId,
            name: meta.name,
            spritePath: meta.spritePath,
            rarity: 5,
            isNew,
            isRateUp,
            isSparkFlip,
            shardsGranted,
            embersGranted,
            subLabel,
          });
        } else {
          // S级传世神装（软溢出进背包并默认加锁防误熔炼！）
          const pickedRelicId =
            banner.featuredRelics.length > 0 && Math.random() < 0.75
              ? pickRandomFrom(banner.featuredRelics)
              : pickRandomFrom(ALL_RELIC_GEAR_IDS);
          const rMeta = RELIC_GEAR_META[pickedRelicId];
          const isRateUp = banner.featuredRelics.includes(pickedRelicId);
          const alreadyOwned =
            save.equipped[rMeta.slot]?.relicId === pickedRelicId ||
            nextInventory.some((g) => g.relicId === pickedRelicId);

          const relicPiece = enrichGearItemIfNeeded({
            uid: makeGearUid(`s_relic_${pickedRelicId}`),
            slot: rMeta.slot,
            tier: 4,
            level: 1,
            locked: true,
            relicId: pickedRelicId,
            setId: rMeta.defaultSetId,
          });
          nextInventory.unshift(relicPiece);
          const embersGranted = 10;
          embersGain += embersGranted;
          nextDiscovered.add(`relic_gear:${pickedRelicId}`);

          rolls.push({
            kind: 'relic_gear',
            id: pickedRelicId,
            name: rMeta.name,
            spritePath: rMeta.spritePath,
            rarity: 5,
            isNew: !alreadyOwned,
            isRateUp,
            isSparkFlip,
            embersGranted,
            gearGranted: relicPiece,
            subLabel: rMeta.morphTitle,
          });
        }
      } else if (rarity === 4) {
        hasEpicOrAboveInBatch = true;
        const subRoll = Math.random();
        if (subRoll < 0.42) {
          const upEpics = banner.featuredMages.filter((id) => MAGE_HERO_META[id].rarity === 4);
          const pickedMageId =
            upEpics.length > 0 && Math.random() < 0.72
              ? pickRandomFrom(upEpics)
              : pickRandomFrom(epicMagePool);
          const meta = MAGE_HERO_META[pickedMageId];
          const cur = nextMages[pickedMageId];
          let isNew = false;
          let shardsGranted: number | undefined;
          let subLabel = `${meta.schoolLabel} · 新法师入队`;

          if (!cur.unlocked) {
            isNew = true;
            nextMages[pickedMageId] = { ...cur, unlocked: true };
          } else {
            shardsGranted = 18;
            nextMages[pickedMageId] = { ...cur, shards: cur.shards + 18 };
            subLabel = `重复转化 · 魂晶 +18`;
          }
          const embersGranted = 4;
          embersGain += embersGranted;
          nextDiscovered.add(`mage:${pickedMageId}`);

          rolls.push({
            kind: 'mage',
            id: pickedMageId,
            name: meta.name,
            spritePath: meta.spritePath,
            rarity: 4,
            isNew,
            isRateUp: banner.featuredMages.includes(pickedMageId),
            isSparkFlip: Math.random() < 0.14,
            shardsGranted,
            embersGranted,
            subLabel,
          });
        } else if (subRoll < 0.72) {
          const pickedPetId =
            banner.featuredPets.length > 0 && Math.random() < 0.7
              ? pickRandomFrom(banner.featuredPets)
              : pickRandomFrom(ALL_PET_IDS);
          const pMeta = PET_META[pickedPetId];
          const prevLv = nextPets[pickedPetId] ?? 0;
          const isNew = prevLv <= 0;
          const nextLv = prevLv <= 0 ? 1 : prevLv + 1;
          nextPets[pickedPetId] = nextLv;
          const embersGranted = 4;
          embersGain += embersGranted;
          nextDiscovered.add(`pet:${pickedPetId}`);

          rolls.push({
            kind: 'pet',
            id: pickedPetId,
            name: pMeta.name,
            spritePath: pMeta.spritePath,
            rarity: 4,
            isNew,
            isRateUp: banner.featuredPets.includes(pickedPetId),
            isSparkFlip: false,
            petUpgradedTo: nextLv,
            embersGranted,
            subLabel: isNew ? '新契约魔宠解锁' : `灵兽直升 Lv.${nextLv}`,
          });
        } else {
          // 史诗紫阶套装装备
          const slot = pickRandomFrom(ALL_GEAR_SLOTS);
          const epicGear = enrichGearItemIfNeeded({
            uid: makeGearUid(`summon_epic_${slot}`),
            slot,
            tier: 3,
            level: 1,
          });
          const addedToBag = nextInventory.length < MAX_INVENTORY_CAPACITY;
          if (addedToBag) {
            nextInventory.unshift(epicGear);
          } else {
            bonusGoldFromFullBag += 260;
            bonusCrystalsFromFullBag += 5;
          }
          const embersGranted = 3;
          embersGain += embersGranted;
          if (epicGear.setId) nextDiscovered.add(`gear_set:${epicGear.setId}`);
          const setShort = epicGear.setId ? GEAR_SET_META[epicGear.setId].shortName : '套装';

          rolls.push({
            kind: 'set_gear',
            id: epicGear.uid,
            name: GEAR_META[slot].name,
            spritePath: getGearIconPath(epicGear),
            rarity: 4,
            isNew: false,
            isRateUp: false,
            isSparkFlip: false,
            embersGranted,
            gearGranted: epicGear,
            subLabel: addedToBag ? `${setShort}·史诗` : '满仓+5晶石',
          });
        }
      } else {
        // ★3：法师升星魂晶礼盒 或 稀有蓝阶套装装备
        if (Math.random() < 0.55) {
          const targetMageId =
            banner.featuredMages.length > 0 && Math.random() < 0.65
              ? pickRandomFrom(banner.featuredMages)
              : pickRandomFrom(ALL_MAGE_IDS);
          const meta = MAGE_HERO_META[targetMageId];
          const cur = nextMages[targetMageId];
          const shardAmt = 5;
          nextMages[targetMageId] = { ...cur, shards: cur.shards + shardAmt };
          embersGain += 1;

          rolls.push({
            kind: 'mage',
            id: `shard_${targetMageId}`,
            name: `${meta.shortName}魂晶 ×${shardAmt}`,
            spritePath: meta.spritePath,
            rarity: 3,
            isNew: false,
            isRateUp: banner.featuredMages.includes(targetMageId),
            isSparkFlip: false,
            shardsGranted: shardAmt,
            embersGranted: 1,
            subLabel: `当前 ${cur.shards + shardAmt}/${cur.unlocked ? (cur.stars < 5 ? MAGE_STAR_SHARD_COSTS[cur.stars as 1 | 2 | 3 | 4] : 'MAX') : meta.unlockShards}`,
          });
        } else {
          const slot = pickRandomFrom(ALL_GEAR_SLOTS);
          const rareGear = enrichGearItemIfNeeded({
            uid: makeGearUid(`summon_rare_${slot}`),
            slot,
            tier: 2,
            level: 1,
          });
          const addedToBag = nextInventory.length < MAX_INVENTORY_CAPACITY;
          if (addedToBag) {
            nextInventory.unshift(rareGear);
          } else {
            bonusGoldFromFullBag += 110;
            bonusCrystalsFromFullBag += 2;
          }
          if (rareGear.setId) nextDiscovered.add(`gear_set:${rareGear.setId}`);
          const setShort = rareGear.setId ? GEAR_SET_META[rareGear.setId].shortName : '套装';
          embersGain += 1;

          rolls.push({
            kind: 'set_gear',
            id: rareGear.uid,
            name: GEAR_META[slot].name,
            spritePath: getGearIconPath(rareGear),
            rarity: 3,
            isNew: false,
            isRateUp: false,
            isSparkFlip: false,
            embersGranted: 1,
            gearGranted: rareGear,
            subLabel: addedToBag ? `${setShort}·稀有` : '满仓+2晶石',
          });
        }
      }
    }

    const nextSave: PersistentSave = {
      ...save,
      gold: save.gold + bonusGoldFromFullBag,
      crystals: save.crystals + bonusCrystalsFromFullBag,
      wishScrolls: availScrolls - scrollsSpent,
      gems: save.gems - gemsSpent,
      astralEmbers: (save.astralEmbers ?? 0) + embersGain,
      pityCounter: pity,
      totalSummons: (save.totalSummons ?? 0) + count,
      mages: nextMages,
      unlockedPets: nextPets,
      inventory: nextInventory,
      discoveredCodexIds: Array.from(nextDiscovered),
    };

    persistSaveToStorage(nextSave);
    set({ save: nextSave });

    return {
      ok: true,
      rolls,
      scrollsSpent,
      gemsSpent,
      highestRarity,
      hasMythicDrop,
    };
  },

  exchangeEmberShop: (shopItemId) => {
    const { save } = get();
    const item = EMBER_SHOP_ITEMS.find((it) => it.id === shopItemId);
    if (!item) return { ok: false, label: '商品不存在' };
    const curEmbers = save.astralEmbers ?? 0;
    if (curEmbers < item.costEmbers) {
      return { ok: false, label: '星辉余烬不足' };
    }

    const nextDiscovered = new Set<string>(save.discoveredCodexIds ?? []);
    let nextSave: PersistentSave = {
      ...save,
      astralEmbers: curEmbers - item.costEmbers,
    };
    let label = '';

    if (item.rewardKind === 'wish_scroll') {
      nextSave = {
        ...nextSave,
        wishScrolls: (save.wishScrolls ?? 0) + item.amount,
      };
      label = `兑换成功：秘术祈愿券 +${item.amount}`;
    } else if (item.rewardKind === 'crystals') {
      nextSave = {
        ...nextSave,
        crystals: save.crystals + item.amount,
      };
      label = `兑换成功：秘术晶石 +${item.amount}`;
    } else if (item.rewardKind === 'mage_shards' && item.targetMageId) {
      const mages = { ...buildDefaultMagesRecord(), ...(save.mages ?? {}) };
      const cur = mages[item.targetMageId];
      const meta = MAGE_HERO_META[item.targetMageId];
      mages[item.targetMageId] = {
        ...cur,
        shards: cur.shards + item.amount,
      };
      nextSave = { ...nextSave, mages };
      label = `兑换成功：${meta.shortName}魂晶 +${item.amount}`;
    } else if (item.rewardKind === 'relic_random') {
      const relicId = pickRandomFrom(ALL_RELIC_GEAR_IDS);
      const rMeta = RELIC_GEAR_META[relicId];
      const piece = enrichGearItemIfNeeded({
        uid: makeGearUid(`ember_relic_${relicId}`),
        slot: rMeta.slot,
        tier: 4,
        level: 1,
        locked: true,
        relicId,
        setId: rMeta.defaultSetId,
      });
      nextDiscovered.add(`relic_gear:${relicId}`);
      nextSave = {
        ...nextSave,
        inventory: [piece, ...save.inventory],
        discoveredCodexIds: Array.from(nextDiscovered),
      };
      label = `开启圣匣获得【${rMeta.name}】！已放入装备阁`;
    }

    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, label };
  },

  // ==========================================================================
  // 万象百科图鉴与任意元素悬浮快检
  // ==========================================================================
  openCodex: (category, entryId = null) => {
    const resolvedEntry = entryId && CODEX_ENTRY_MAP.get(entryId);
    set({
      codexOpen: true,
      codexCategory: resolvedEntry ? resolvedEntry.category : (category ?? get().codexCategory),
      codexSelectedEntryId: entryId,
      quickInspectEntryId: null,
    });
  },

  closeCodex: () => {
    set({ codexOpen: false, codexSelectedEntryId: null });
  },

  setCodexSearchQuery: (query) => {
    set({ codexSearchQuery: query });
  },

  openQuickInspect: (entryId) => {
    if (!CODEX_ENTRY_MAP.has(entryId)) return;
    get().discoverCodexEntries([entryId]);
    set({ quickInspectEntryId: entryId });
  },

  closeQuickInspect: () => {
    set({ quickInspectEntryId: null });
  },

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
    const nextSave: PersistentSave = {
      ...save,
      discoveredCodexIds: Array.from(curSet),
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  claimCodexReward: (entryId) => {
    const { save } = get();
    const discovered = save.discoveredCodexIds ?? [];
    const claimed = save.claimedCodexIds ?? [];
    if (!discovered.includes(entryId) || claimed.includes(entryId)) {
      return { ok: false, gems: 0 };
    }
    const nextSave: PersistentSave = {
      ...save,
      gems: save.gems + CODEX_DISCOVERY_GEM_REWARD,
      claimedCodexIds: [...claimed, entryId],
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, gems: CODEX_DISCOVERY_GEM_REWARD };
  },

  claimAllCodexRewards: () => {
    const { save } = get();
    const unclaimed = getUnclaimedCodexIds(save);
    if (unclaimed.length === 0) return { count: 0, gems: 0 };
    const totalGems = unclaimed.length * CODEX_DISCOVERY_GEM_REWARD;
    const nextSave: PersistentSave = {
      ...save,
      gems: save.gems + totalGems,
      claimedCodexIds: Array.from(new Set([...(save.claimedCodexIds ?? []), ...unclaimed])),
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { count: unclaimed.length, gems: totalGems };
  },

  openSettings: () => {
    set({ settingsOpen: true });
  },

  closeSettings: () => {
    set({ settingsOpen: false });
  },

  advanceTutorial: (nextStep) => {
    const { save } = get();
    if (save.tutorialStep === 'completed' || save.tutorialStep === nextStep) return;
    const nextSave: PersistentSave = {
      ...save,
      tutorialStep: nextStep,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  skipTutorial: () => {
    const { save } = get();
    if (save.tutorialStep === 'completed') return;
    const nextSave: PersistentSave = {
      ...save,
      tutorialStep: 'completed',
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  replayTutorial: () => {
    const { save, screen } = get();
    const nextSave: PersistentSave = {
      ...save,
      selectedChapter: 1,
      tutorialStep: 'step1_drag_aim',
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave, settingsOpen: false });
    if (screen === 'battle') {
      get().startBattle(1);
    }
  },

  toggleMute: () => {
    const { save } = get();
    const nextMuted = !save.soundMuted;
    soundDirector.setConfig({ muted: nextMuted, haptics: save.hapticsEnabled });
    const nextSave: PersistentSave = {
      ...save,
      soundMuted: nextMuted,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  toggleHaptics: () => {
    const { save } = get();
    const nextHaptics = !save.hapticsEnabled;
    soundDirector.setConfig({ muted: save.soundMuted, haptics: nextHaptics });
    const nextSave: PersistentSave = {
      ...save,
      hapticsEnabled: nextHaptics,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  toggleDamageNumbers: () => {
    const { save } = get();
    const nextShow = !(save.showDamageNumbers ?? true);
    const nextSave: PersistentSave = {
      ...save,
      showDamageNumbers: nextShow,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  toggleReducedShake: () => {
    const { save } = get();
    const nextReduced = !save.reducedScreenShake;
    const nextSave: PersistentSave = {
      ...save,
      reducedScreenShake: nextReduced,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },
}));

function lvOrZero(v: number | undefined): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

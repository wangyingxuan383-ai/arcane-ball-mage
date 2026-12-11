import {
  ALL_PET_IDS,
  PET_META,
  STAR_MILESTONES,
  type StarMilestoneDef,
  TALENT_META,
  type TalentMetaDef,
  computePieceStat,
  getChapterById,
  getChapterWaveChestThresholds,
} from '../core/catalog';
import { getUnclaimedCodexIds } from '../core/codexCatalog';
import {
  GEAR_TIER_MAX_LEVEL,
  type GearItemData,
  type GearSlotId,
  type GearTier,
  MAX_INVENTORY_CAPACITY,
  MAX_PARAGON_LEVEL,
  MAX_PET_LEVEL,
  type PersistentSave,
  type SummonBannerId,
  TOTAL_CAMPAIGN_CHAPTERS,
  type TalentNodeId,
} from '../core/contracts';
import {
  ALL_MAGE_IDS,
  MAGE_HERO_META,
  MAGE_STAR_SHARD_COSTS,
  TALENT_BRANCH_META,
  computeMageLevelUpCost,
  getLocalDayKey,
} from '../core/mageArsenalCatalog';
import {
  isGearUpgradeUnlocked,
  isKeystonesUnlocked,
  isPetsUnlocked,
} from './progressionGates';
import { buildDefaultMagesRecord } from './savePersistence';

export const CHEST_GEM_COST = 25;
export const SINGLE_SUMMON_GEM_COST = 30;
export const TEN_SUMMON_GEM_COST = 300;
export const HARD_PITY_CAP = 50;
export const REFORGE_GOLD_COST = 120;
export const REFORGE_CRYSTAL_COST = 2;
export const SET_CONVERT_GOLD_COST = 150;
export const SET_CONVERT_CRYSTAL_COST = 2;
// S-Relic Ascension: Route A (3-in-1 S-Relics, 1 Core substitutes 1 S-Relic) vs Route B (Double Normal Fodders = 4 + Materials)
export const RELIC_ASCEND_RELIC_MERGE_FODDER_COUNT = 2;
export const RELIC_ASCEND_NORMAL_FODDER_COUNT = 4;
export const RELIC_ASCEND_T3_MERGE_GOLD_COST = 300;
export const RELIC_ASCEND_T3_MERGE_CRYSTAL_COST = 4;
export const RELIC_ASCEND_T4_MERGE_GOLD_COST = 600;
export const RELIC_ASCEND_T4_MERGE_CRYSTAL_COST = 8;
export const RELIC_ASCEND_T3_NORMAL_GOLD_COST = 800;
export const RELIC_ASCEND_T3_NORMAL_CRYSTAL_COST = 12;
export const RELIC_ASCEND_T4_NORMAL_GOLD_COST = 1600;
export const RELIC_ASCEND_T4_NORMAL_CRYSTAL_COST = 24;

export const PATROL_MAX_MINUTES = 720;
export const PATROL_MIN_CLAIM_MINUTES = 5;
export const QUICK_PATROL_MINUTES = 240;
export const QUICK_PATROL_FREE_DAILY = 1;
export const QUICK_PATROL_DAILY_LIMIT = 3;
export const QUICK_PATROL_GEM_COST = 50;

export const SWEEP_FREE_DAILY = 3;
export const SWEEP_DAILY_LIMIT = 10;
/** v7.1: minimum stars to sweep a chapter (★★ allowed at reduced rewards). */
export const SWEEP_MIN_STARS = 2;
export const TWO_STAR_SWEEP_SCALE = 0.6;
export const SWEEP_GEM_COST = 20;

export const ALL_SUMMON_BANNER_IDS: readonly SummonBannerId[] = [
  'banner_archmages',
  'banner_mixed',
  'banner_sanctuary',
  'banner_relics',
];

/** ★5 pity of one banner. Falls back to the legacy shared counter for banners not yet split. */
export function getBannerPity(save: PersistentSave, bannerId: SummonBannerId): number {
  const own = save.pityByBanner?.[bannerId];
  const raw = typeof own === 'number' ? own : (save.pityCounter ?? 0);
  return Math.max(0, Math.min(HARD_PITY_CAP - 1, Math.floor(raw)));
}

/** Returns a fully materialised per-banner pity record with `bannerId` set to `value`. */
export function withBannerPity(
  save: PersistentSave,
  bannerId: SummonBannerId,
  value: number,
): Record<SummonBannerId, number> {
  const out = {} as Record<SummonBannerId, number>;
  for (const id of ALL_SUMMON_BANNER_IDS) out[id] = getBannerPity(save, id);
  out[bannerId] = Math.max(0, Math.min(HARD_PITY_CAP - 1, Math.floor(value)));
  return out;
}

export const DAILY_BOUNTY_FREE_TICKETS = 2;
export const DAILY_BOUNTY_EXTRA_GEM_COST = 40;
/** Max gem-bought extra bounty runs per day (on top of the free tickets). */
export const DAILY_BOUNTY_MAX_EXTRA_TICKETS = 2;
/** Repeat (non-first) clears of a tier on the same day pay this share of gold/crystals/embers/shards. */
export const DAILY_BOUNTY_REPEAT_REWARD_RATE = 0.5;

export const ALL_GEAR_SLOTS: readonly GearSlotId[] = [
  'staff',
  'robe',
  'ring',
  'crown',
  'bracer',
  'boots',
];

export interface PatrolRewardPreview {
  elapsedMinutes: number;
  gold: number;
  crystals: number;
  gearDropCount: number;
  freeQuickLeft: number;
  quickGemCost: number;
}

export function isDailyFreeChestAvailable(save: PersistentSave, nowMs?: number): boolean {
  return (save.dailyChestDayKey ?? '') !== getLocalDayKey(nowMs);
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

export function isParagonUnlocked(save: PersistentSave): boolean {
  if ((save.paragonLevel ?? 0) > 0) return true;
  if (save.unlockedChapter >= 50) return true;
  if (Object.values(save.mages ?? {}).some((m) => Boolean(m?.unlocked) && (m?.level ?? 1) >= 60)) {
    return true;
  }
  return TALENT_META.every((meta) => (save.talents?.[meta.id] ?? 0) >= meta.maxLevel);
}

export function getParagonUpgradeCost(level: number): {
  costGold: number;
  costCrystals: number;
} {
  const lv = Math.max(0, Math.floor(level));
  return {
    costGold: 5500 + lv * 2400,
    costCrystals: 6 + Math.floor(lv / 5) * 2,
  };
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

export function isWaveMilestoneChestClaimable(
  save: PersistentSave,
  chapterId: number,
  slot: 1 | 2 | 3,
): boolean {
  if (!Number.isInteger(chapterId) || chapterId < 1 || chapterId > TOTAL_CAMPAIGN_CHAPTERS) {
    return false;
  }
  const chapterCfg = getChapterById(chapterId);
  const thresholds = getChapterWaveChestThresholds(chapterCfg.maxWaves);
  const requiredWave = thresholds[slot - 1];
  if (requiredWave === undefined) {
    return false;
  }
  const bestWave = save.bestWaves[chapterId] ?? 0;
  const claimed = save.claimedWaveChests?.[chapterId] ?? [];
  return bestWave >= requiredWave && !claimed.includes(slot);
}

export function getClaimableWaveChestsCount(save: PersistentSave): number {
  let count = 0;
  const maxCh = Math.min(TOTAL_CAMPAIGN_CHAPTERS, Math.max(1, save.unlockedChapter));
  for (let ch = 1; ch <= maxCh; ch += 1) {
    const best = save.bestWaves[ch] ?? 0;
    if (best <= 0) continue;
    for (const slot of [1, 2, 3] as const) {
      if (isWaveMilestoneChestClaimable(save, ch, slot)) {
        count += 1;
      }
    }
  }
  return count;
}

export function computePatrolRewardsForMinutes(
  unlockedChapter: number,
  minutes: number,
): { gold: number; crystals: number; gearDropCount: number } {
  const clampedMin = Math.max(0, Math.min(PATROL_MAX_MINUTES, Math.floor(minutes)));
  if (clampedMin <= 0) {
    return { gold: 0, crystals: 0, gearDropCount: 0 };
  }
  const ch = Math.max(1, Math.min(TOTAL_CAMPAIGN_CHAPTERS, Math.floor(unlockedChapter || 1)));
  // v6.2: patrol is a modest top-up, not the main income (a day of patrol ≈ one chapter clear)
  const goldPerHour = 40 + ch * 12;
  const gold =
    clampedMin >= PATROL_MIN_CLAIM_MINUTES
      ? Math.max(15, Math.floor((goldPerHour * clampedMin) / 60))
      : Math.floor((goldPerHour * clampedMin) / 60);
  const crystalsPerHour = 0.25 + Math.floor(ch / 15) * 0.15;
  const crystals =
    clampedMin >= 30 ? Math.max(1, Math.floor((crystalsPerHour * clampedMin) / 60)) : 0;
  const gearDropCount = clampedMin >= 720 ? 2 : clampedMin >= 180 ? 1 : 0;
  return { gold, crystals, gearDropCount };
}

export function computePatrolRewardPreview(
  save: PersistentSave,
  nowMs?: number,
): PatrolRewardPreview {
  const now = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  const fallbackLastClaim = now;
  const lastClaim = save.patrolState?.lastClaimAtMs ?? fallbackLastClaim;
  const rawMinutes = Math.floor(Math.max(0, now - lastClaim) / 60_000);
  const elapsedMinutes = Math.max(0, Math.min(PATROL_MAX_MINUTES, rawMinutes));
  const { gold, crystals, gearDropCount } = computePatrolRewardsForMinutes(
    save.unlockedChapter,
    elapsedMinutes,
  );

  const todayKey = getLocalDayKey(nowMs);
  const usedToday =
    save.patrolState?.quickPatrolDayKey === todayKey
      ? Math.max(0, save.patrolState?.quickPatrolsUsed ?? 0)
      : 0;
  const freeQuickLeft = Math.max(0, QUICK_PATROL_FREE_DAILY - usedToday);
  const quickGemCost = freeQuickLeft > 0 ? 0 : QUICK_PATROL_GEM_COST;

  return {
    elapsedMinutes,
    gold,
    crystals,
    gearDropCount,
    freeQuickLeft,
    quickGemCost,
  };
}

export function getBatchSmeltableItems(
  save: PersistentSave,
  maxTier: 1 | 2,
  keepMergeable = false,
): GearItemData[] {
  const pendingReforgeUid = save.pendingReforgePreview?.targetUid;
  const freq = new Map<string, number>();
  if (keepMergeable) {
    for (const slot of ALL_GEAR_SLOTS) {
      const eq = save.equipped[slot];
      if (!eq) continue;
      if (eq.uid === pendingReforgeUid) continue;
      if (eq.relicId) continue;
      const key = `${slot}:${eq.tier}`;
      freq.set(key, (freq.get(key) ?? 0) + 1);
    }
    for (const it of save.inventory) {
      if (!it.locked && !it.relicId && it.uid !== pendingReforgeUid) {
        const key = `${it.slot}:${it.tier}`;
        freq.set(key, (freq.get(key) ?? 0) + 1);
      }
    }
  }

  return save.inventory.filter((it) => {
    if (it.locked || it.relicId || it.uid === pendingReforgeUid) return false;
    if (it.tier > maxTier) return false;
    const eq = save.equipped[it.slot];
    if (!eq) {
      return false;
    }
    const inheritedCandidate: GearItemData = {
      ...it,
      level: Math.max(it.level, Math.min(eq.level, GEAR_TIER_MAX_LEVEL[it.tier])),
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

/**
 * Triplets the one-tap batch merge can actually forge (T1→T2 … T3→T4). T4→T5 is a deliberate manual
 * merge (T4 normals are also relic Route-B fodder), so it no longer lights the badge / batch button.
 */
export function countMergeableTriplets(save: PersistentSave): number {
  let triplets = 0;
  const pendingReforgeUid = save.pendingReforgePreview?.targetUid;
  const tiers: readonly GearTier[] = [1, 2, 3];
  for (const slot of ALL_GEAR_SLOTS) {
    const eq = save.equipped[slot];
    for (const tier of tiers) {
      let count =
        eq && eq.tier === tier && eq.uid !== pendingReforgeUid && !eq.relicId ? 1 : 0;
      for (const inv of save.inventory) {
        if (
          !inv.locked &&
          !inv.relicId &&
          inv.uid !== pendingReforgeUid &&
          inv.slot === slot &&
          inv.tier === tier
        ) {
          count += 1;
        }
      }
      triplets += Math.floor(count / 3);
    }
  }
  return triplets;
}

export function countAffordableUpgrades(save: PersistentSave): number {
  if (!isGearUpgradeUnlocked(save)) return 0;
  let count = 0;
  for (const slot of ALL_GEAR_SLOTS) {
    const piece = save.equipped[slot];
    if (!piece) continue;
    if (piece.level >= GEAR_TIER_MAX_LEVEL[piece.tier]) continue;
    if (save.gold >= getGearUpgradeCost(piece)) {
      count += 1;
    }
  }
  return count;
}

export function canAffordAnyGearUpgrade(save: PersistentSave): boolean {
  return countAffordableUpgrades(save) > 0;
}

export function getGearNotificationCount(save: PersistentSave): number {
  const merges = countMergeableTriplets(save);
  const upgrades = countAffordableUpgrades(save);
  const fullAlert = save.inventory.length >= MAX_INVENTORY_CAPACITY ? 1 : 0;
  const hasEmptySlotFill = ALL_GEAR_SLOTS.some(
    (slot) => !save.equipped[slot] && save.inventory.some((it) => it.slot === slot),
  )
    ? 1
    : 0;
  return merges + (upgrades > 0 ? 1 : 0) + fullAlert + hasEmptySlotFill;
}

export function getTalentAndPetNotificationCount(save: PersistentSave): number {
  let petActions = 0;
  if (isPetsUnlocked(save)) {
    for (const pid of ALL_PET_IDS) {
      const lv = save.unlockedPets?.[pid] ?? 0;
      const meta = PET_META[pid];
      if (lv <= 0) {
        if (save.unlockedChapter >= meta.unlockChapter) {
          petActions += 1;
        }
      } else if (lv < MAX_PET_LEVEL) {
        const { costGold, costCrystals } = getPetUpgradeCost(lv);
        if (save.gold >= costGold && save.crystals >= costCrystals) {
          petActions += 1;
        }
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

  let hasAffordableParagon = false;
  if (isParagonUnlocked(save)) {
    const paragonLv = Math.max(0, Math.floor(save.paragonLevel ?? 0));
    if (paragonLv < MAX_PARAGON_LEVEL) {
      const { costGold, costCrystals } = getParagonUpgradeCost(paragonLv);
      if (save.gold >= costGold && save.crystals >= costCrystals) {
        hasAffordableParagon = true;
      }
    }
  }

  let unlockableKeystones = 0;
  if (isKeystonesUnlocked(save)) {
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
  }

  return petActions + (hasAffordableTalent || hasAffordableParagon ? 1 : 0) + unlockableKeystones;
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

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
  MAX_INVENTORY_CAPACITY,
  type PersistentSave,
  type SummonBannerId,
  TOTAL_CAMPAIGN_CHAPTERS,
  type TalentNodeId,
} from '../core/contracts';
import {
  ALL_MAGE_IDS,
  MAGE_HERO_META,
  MAGE_STAR_SHARD_COSTS,
  getLocalDayKey,
} from '../core/mageArsenalCatalog';
import {
  isGearSlotUnlocked,
  isGearUpgradeUnlocked,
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

export function getBountyEntry(save: PersistentSave, dayKey = getLocalDayKey()) {
  const today = save.dailyBountyState?.dayKey === dayKey ? save.dailyBountyState : undefined;
  const ticketsUsed = Math.max(0, today?.ticketsUsed ?? 0);
  const freeLeft = Math.max(0, DAILY_BOUNTY_FREE_TICKETS - ticketsUsed);
  const extraUsed = Math.max(0, ticketsUsed - DAILY_BOUNTY_FREE_TICKETS);
  const extraLeft = Math.max(0, DAILY_BOUNTY_MAX_EXTRA_TICKETS - extraUsed);
  return {
    ticketsUsed,
    clearedTiers: today?.clearedTiers ?? [],
    freeLeft,
    extraLeft,
    exhausted: freeLeft + extraLeft === 0,
    costGems: freeLeft > 0 ? 0 : DAILY_BOUNTY_EXTRA_GEM_COST,
  };
}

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

/** Count each usable piece once. Smart batch merges can reuse a newly forged item at the next tier. */
export function getGearMergeSummary(save: PersistentSave) {
  const pending = save.pendingReforgePreview?.targetUid;
  const bag = new Map<string, number>();
  for (const item of save.inventory) {
    if (item.locked || item.relicId || item.uid === pending || item.tier >= 5) continue;
    const key = `${item.slot}_${item.tier}`;
    bag.set(key, (bag.get(key) ?? 0) + 1);
  }

  let mergeCount = 0;
  let smartBagMergeCount = 0;
  const mergeableKeys = new Set<string>();
  for (const slot of ALL_GEAR_SLOTS) {
    const eq = save.equipped[slot];
    let carry = 0;
    for (const tier of [1, 2, 3, 4] as const) {
      const key = `${slot}_${tier}`;
      const inBag = bag.get(key) ?? 0;
      const count = inBag + (eq && eq.tier === tier && eq.uid !== pending && !eq.relicId ? 1 : 0);
      if (count >= 3) mergeableKeys.add(key);
      if (tier === 4) break; // T4 → T5 consumes valuable ascension materials. Manual selection only.
      mergeCount += Math.floor(count / 3);
      carry = Math.floor((inBag + carry) / 3);
      smartBagMergeCount += carry;
    }
  }
  return { mergeCount, smartBagMergeCount, mergeableKeys };
}

export function countMergeableTriplets(save: PersistentSave): number {
  return getGearMergeSummary(save).mergeCount;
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

/**
 * Red-dot discipline: ONLY alert for free/critical actionable items (bag full or empty unlocked slot
 * that can be equipped for free). Never nag the player to spend gold on upgrades or optional merges.
 */
export function getGearNotificationCount(save: PersistentSave): number {
  const fullAlert = save.inventory.length >= MAX_INVENTORY_CAPACITY ? 1 : 0;
  const hasEmptySlotFill = ALL_GEAR_SLOTS.some(
    (slot) =>
      !save.equipped[slot] &&
      isGearSlotUnlocked(save, slot) &&
      save.inventory.some((it) => it.slot === slot),
  )
    ? 1
    : 0;
  return fullAlert + hasEmptySlotFill;
}

/**
 * Red-dot discipline: ONLY alert for 100% free pet unlocks (reached chapter threshold, 0 currency).
 * Never nag the player to spend gold/crystals on upgrading pets, talents, keystones, or paragon.
 */
export function getTalentAndPetNotificationCount(save: PersistentSave): number {
  let freePetUnlocks = 0;
  if (isPetsUnlocked(save)) {
    for (const pid of ALL_PET_IDS) {
      const lv = save.unlockedPets?.[pid] ?? 0;
      const meta = PET_META[pid];
      if (lv <= 0 && save.unlockedChapter >= meta.unlockChapter) {
        freePetUnlocks += 1;
      }
    }
  }
  return freePetUnlocks;
}

/**
 * Red-dot discipline: ONLY alert for dedicated shard unlocks or zero-currency shard star-ups.
 * Never nag the player to spend gold/crystals on leveling up a mage.
 */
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
  return count;
}

/**
 * Red-dot discipline: NEVER nag players to spend Wish Scrolls, Gems, or Astral Embers in the
 * Summon Altar (players intentionally hoard scrolls/gems for preferred Daily UP banners).
 */
export function getSummonNotificationCount(_save: PersistentSave): number {
  return 0;
}

export function getCodexNotificationCount(save: PersistentSave): number {
  return getUnclaimedCodexIds(save).length;
}

export { getQuestTabBadgeFlags, type QuestTabBadgeFlags } from './questLogic';

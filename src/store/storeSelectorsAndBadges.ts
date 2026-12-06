import {
  ALL_PET_IDS,
  PET_META,
  STAR_MILESTONES,
  type StarMilestoneDef,
  TALENT_META,
  type TalentMetaDef,
  computePieceStat,
} from '../core/catalog';
import { getUnclaimedCodexIds } from '../core/codexCatalog';
import {
  GEAR_TIER_MAX_LEVEL,
  type GearItemData,
  type GearSlotId,
  type GearTier,
  MAX_INVENTORY_CAPACITY,
  type PersistentSave,
  type TalentNodeId,
} from '../core/contracts';
import {
  ALL_MAGE_IDS,
  MAGE_HERO_META,
  MAGE_STAR_SHARD_COSTS,
  TALENT_BRANCH_META,
  computeMageLevelUpCost,
} from '../core/mageArsenalCatalog';
import { buildDefaultMagesRecord } from './savePersistence';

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
    const piece = save.equipped[slot];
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
  return merges + (upgrades > 0 ? 1 : 0) + fullAlert;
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

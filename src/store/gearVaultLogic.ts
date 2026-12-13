import { STAR_MILESTONES, type StarMilestoneDef, computePieceStat } from '../core/catalog';
import {
  GEAR_TIER_MAX_LEVEL,
  type GearAffix,
  type GearAffixKind,
  type GearItemData,
  type GearSetId,
  type GearSlotId,
  type GearTier,
  MAX_INVENTORY_CAPACITY,
  type PendingReforgePreview,
  type PersistentSave,
  type RelicGearId,
  type TutorialStepId,
} from '../core/contracts';
import {
  BASE_AFFIX_KINDS,
  BONUS_AFFIX_KINDS,
  getBaseAffixCountForTier,
  roundAffixValue,
  ALL_GEAR_SET_IDS,
  GEAR_AFFIX_META,
  RELIC_GEAR_META,
  computeEquippedSetCounts,
  getAffixCountForTier,
  getLocalDayKey,
  rollDeterministicAffixes,
  rollDeterministicSetId,
} from '../core/mageArsenalCatalog';
import {
  getUnlockedGearSlots,
  isGearForgeUnlocked,
  isGearSlotUnlocked,
  isGearUpgradeUnlocked,
  isTreasureChestUnlocked,
} from './progressionGates';
import {
  drawGachaRandom,
  drawMetaRandom,
  enrichGearItemIfNeeded,
  normalizeGachaRngState,
  normalizeMetaRngState,
} from './savePersistence';
import {
  ALL_GEAR_SLOTS,
  CHEST_GEM_COST,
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
  countMergeableTriplets,
  getBatchSmeltableItems,
  getGearSmeltReward,
  getGearUpgradeCost,
  getTotalEarnedStars,
  isDailyFreeChestAvailable,
} from './storeSelectorsAndBadges';

export type GearTargetLocation =
  { location: 'equipped'; slot: GearSlotId } | { location: 'bag'; uid: string };

export type FlexibleGearTarget = GearTargetLocation | string;

export interface ChestOpenTransition {
  ok: boolean;
  item: GearItemData | null;
  costGems: number;
  autoEquipped: boolean;
  deltaStat: number;
  blockedByFullBag?: boolean;
  autoSmelted?: boolean;
  smeltedReward?: { gold: number; crystals: number };
  nextSave: PersistentSave;
}

let uidCounter = 1;

export function makeGearUid(prefix = 'gear'): string {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter.toString(36)}`;
}

interface ResolvedGearTarget {
  location: 'equipped' | 'bag';
  slot: GearSlotId;
  piece: GearItemData;
  bagIndex: number;
}

export function resolveGearTarget(
  save: PersistentSave,
  target: FlexibleGearTarget,
): ResolvedGearTarget | null {
  if (typeof target === 'object' && target !== null) {
    if (target.location === 'equipped') {
      const piece = save.equipped[target.slot];
      if (!piece) return null;
      return { location: 'equipped', slot: target.slot, piece, bagIndex: -1 };
    }
    const idx = save.inventory.findIndex((it) => it.uid === target.uid);
    if (idx < 0) return null;
    const piece = save.inventory[idx]!;
    return { location: 'bag', slot: piece.slot, piece, bagIndex: idx };
  }

  if (typeof target === 'string' && target.length > 0) {
    for (const slot of ALL_GEAR_SLOTS) {
      const eq = save.equipped[slot];
      if (eq && eq.uid === target) {
        return { location: 'equipped', slot, piece: eq, bagIndex: -1 };
      }
    }
    const idx = save.inventory.findIndex((it) => it.uid === target);
    if (idx >= 0) {
      const piece = save.inventory[idx]!;
      return { location: 'bag', slot: piece.slot, piece, bagIndex: idx };
    }
    if (ALL_GEAR_SLOTS.includes(target as GearSlotId)) {
      const slot = target as GearSlotId;
      const eq = save.equipped[slot];
      if (!eq) return null;
      return { location: 'equipped', slot, piece: eq, bagIndex: -1 };
    }
  }

  return null;
}

export function rollChestGearTier(unlockedChapter: number, u: number): GearTier {
  const ch = Math.max(1, Math.floor(unlockedChapter || 1));
  if (ch >= 80) {
    return u < 0.05 ? 1 : u < 0.48 ? 2 : 3;
  }
  if (ch >= 50) {
    return u < 0.1 ? 1 : u < 0.58 ? 2 : 3;
  }
  if (ch >= 25) {
    return u < 0.2 ? 1 : u < 0.68 ? 2 : 3;
  }
  if (ch >= 10) {
    return u < 0.4 ? 1 : u < 0.85 ? 2 : 3;
  }
  return u < 0.6 ? 1 : u < 0.95 ? 2 : 3;
}

export function rollScaledDropTier(realmId: number, u: number): 1 | 2 | 3 {
  const realm = Math.max(1, Math.min(10, Math.floor(realmId || 1)));
  if (realm >= 9) {
    return u < 0.1 ? 1 : u < 0.58 ? 2 : 3;
  }
  if (realm >= 6) {
    return u < 0.22 ? 1 : u < 0.7 ? 2 : 3;
  }
  if (realm >= 3) {
    return u < 0.4 ? 1 : u < 0.82 ? 2 : 3;
  }
  if (realm >= 2) {
    return u < 0.55 ? 1 : u < 0.92 ? 2 : 3;
  }
  return u < 0.7 ? 1 : u < 0.97 ? 2 : 3;
}

export function rollSeededGearDrop(
  rngStateInput: number | undefined,
  tier: GearTier,
  prefix = 'drop',
  fixedSlot?: GearSlotId,
  allowedSlots?: readonly GearSlotId[],
): { item: GearItemData; nextRngState: number } {
  let rng = normalizeMetaRngState(rngStateInput);
  let slot: GearSlotId;
  if (fixedSlot) {
    slot = fixedSlot;
  } else {
    const slotPool = allowedSlots && allowedSlots.length > 0 ? allowedSlots : ALL_GEAR_SLOTS;
    const slotDraw = drawMetaRandom(rng);
    rng = slotDraw.nextState;
    slot = slotPool[Math.floor(slotDraw.u * slotPool.length)] ?? 'staff';
  }

  const seedDraw = drawMetaRandom(rng);
  rng = seedDraw.nextState;
  const enrichSeed = Math.floor(seedDraw.u * 0x7fffffff) + 1;

  const uid = makeGearUid(`${prefix}_${slot}_t${tier}`);
  const item = enrichGearItemIfNeeded(
    {
      uid,
      slot,
      tier,
      level: 1,
    },
    enrichSeed,
  );

  return { item, nextRngState: rng };
}

/** Highest bag-gear tier that full-bag logic may auto-smelt to make room (T3+ is never destroyed). */
export const FULL_BAG_MAX_SACRIFICE_TIER = 2;

export function insertGearDropIntoInventory(
  inventory: readonly GearItemData[],
  item: GearItemData,
  autoSmeltTier1WhenFull = false,
  protectedUid?: string,
): {
  nextInventory: GearItemData[];
  addedToBag: boolean;
  autoSmelted: boolean;
  smeltGold: number;
  smeltCrystals: number;
} {
  const working = [...inventory];
  if (working.length < MAX_INVENTORY_CAPACITY) {
    working.unshift(item);
    return {
      nextInventory: working,
      addedToBag: true,
      autoSmelted: false,
      smeltGold: 0,
      smeltCrystals: 0,
    };
  }

  if (autoSmeltTier1WhenFull) {
    if (item.tier === 1 && !item.relicId && !item.locked && item.uid !== protectedUid) {
      const rw = getGearSmeltReward(item);
      return {
        nextInventory: working,
        addedToBag: false,
        autoSmelted: true,
        smeltGold: rw.gold,
        smeltCrystals: rw.crystals,
      };
    }
    const sacIdx = working.findIndex(
      (it) => !it.locked && !it.relicId && it.uid !== protectedUid && it.tier === 1,
    );
    if (sacIdx >= 0) {
      const sacrificed = working.splice(sacIdx, 1)[0]!;
      const rw = getGearSmeltReward(sacrificed);
      working.unshift(item);
      return {
        nextInventory: working,
        addedToBag: true,
        autoSmelted: true,
        smeltGold: rw.gold,
        smeltCrystals: rw.crystals,
      };
    }
  }

  // v7.1: a higher-tier drop may replace the weakest unlocked T1/T2 bag piece instead of being
  // smelted itself; T3+ bag gear is never auto-destroyed.
  if (!item.relicId) {
    let swapIdx = -1;
    for (let i = 0; i < working.length; i += 1) {
      const it = working[i]!;
      if (
        it.locked ||
        it.relicId ||
        it.uid === protectedUid ||
        it.tier > FULL_BAG_MAX_SACRIFICE_TIER ||
        it.tier >= item.tier
      ) {
        continue;
      }
      if (swapIdx < 0) {
        swapIdx = i;
        continue;
      }
      const best = working[swapIdx]!;
      if (it.tier < best.tier || (it.tier === best.tier && it.level < best.level)) swapIdx = i;
    }
    if (swapIdx >= 0) {
      const sacrificed = working.splice(swapIdx, 1)[0]!;
      const rw = getGearSmeltReward(sacrificed);
      working.unshift(item);
      return {
        nextInventory: working,
        addedToBag: true,
        autoSmelted: true,
        smeltGold: rw.gold,
        smeltCrystals: rw.crystals,
      };
    }
  }

  const fallbackRw = getGearSmeltReward(item);
  return {
    nextInventory: working,
    addedToBag: false,
    autoSmelted: true,
    smeltGold: fallbackRw.gold,
    smeltCrystals: fallbackRw.crystals,
  };
}

export function upgradeEquippedSlotState(
  save: PersistentSave,
  slot: GearSlotId,
  maxSteps = 1,
): {
  ok: boolean;
  cost: number;
  newLevel: number;
  stepsUpgraded: number;
  nextSave: PersistentSave;
} {
  const existingPiece = save.equipped[slot];
  if (!isGearUpgradeUnlocked(save) || !existingPiece) {
    return {
      ok: false,
      cost: existingPiece ? getGearUpgradeCost(existingPiece) : 0,
      newLevel: existingPiece?.level ?? 0,
      stepsUpgraded: 0,
      nextSave: save,
    };
  }
  let workingPiece = { ...existingPiece };
  const maxLevelCap = GEAR_TIER_MAX_LEVEL[workingPiece.tier];
  const firstCost = getGearUpgradeCost(workingPiece);
  if (workingPiece.level >= maxLevelCap || save.gold < firstCost) {
    return {
      ok: false,
      cost: firstCost,
      newLevel: workingPiece.level,
      stepsUpgraded: 0,
      nextSave: save,
    };
  }

  const stepsLimit = Math.max(1, Math.min(80, Math.floor(maxSteps)));
  let goldLeft = save.gold;
  let totalSpent = 0;
  let stepsUpgraded = 0;

  for (let i = 0; i < stepsLimit; i += 1) {
    if (workingPiece.level >= GEAR_TIER_MAX_LEVEL[workingPiece.tier]) break;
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

  return {
    ok: true,
    cost: totalSpent,
    newLevel: workingPiece.level,
    stepsUpgraded,
    nextSave,
  };
}

export function equipInventoryItemState(save: PersistentSave, uid: string): PersistentSave | null {
  const idx = save.inventory.findIndex((it) => it.uid === uid);
  if (idx < 0) return null;
  const picked = save.inventory[idx];
  if (!picked) return null;
  if (!isGearSlotUnlocked(save, picked.slot)) {
    return null;
  }

  const prevEquipped = save.equipped[picked.slot];
  const pendingUid = save.pendingReforgePreview?.targetUid ?? null;
  if (pendingUid && (picked.uid === pendingUid || prevEquipped?.uid === pendingUid)) {
    return save;
  }

  const nextInventory = [...save.inventory];
  if (!prevEquipped) {
    nextInventory.splice(idx, 1);
    return {
      ...save,
      equipped: {
        ...save.equipped,
        [picked.slot]: picked,
      },
      inventory: nextInventory,
    };
  }

  const inheritedLevel = Math.max(
    picked.level,
    Math.min(prevEquipped.level, GEAR_TIER_MAX_LEVEL[picked.tier]),
  );
  const nextEquippedPiece: GearItemData = {
    ...picked,
    level: inheritedLevel,
  };
  const archivedPrev: GearItemData = {
    ...prevEquipped,
    level: Math.max(1, picked.level + prevEquipped.level - inheritedLevel),
  };
  nextInventory.splice(idx, 1, archivedPrev);

  return {
    ...save,
    equipped: {
      ...save.equipped,
      [picked.slot]: nextEquippedPiece,
    },
    inventory: nextInventory,
  };
}

export function toggleLockInventoryItemState(
  save: PersistentSave,
  uid: string,
): { changed: boolean; locked: boolean; nextSave: PersistentSave } {
  const idx = save.inventory.findIndex((it) => it.uid === uid);
  if (idx < 0) {
    return { changed: false, locked: false, nextSave: save };
  }
  const target = save.inventory[idx]!;
  const nextLocked = !target.locked;
  const nextInventory = [...save.inventory];
  nextInventory[idx] = { ...target, locked: nextLocked };
  return {
    changed: true,
    locked: nextLocked,
    nextSave: {
      ...save,
      inventory: nextInventory,
    },
  };
}

export function smeltInventoryItemState(
  save: PersistentSave,
  uid: string,
): { ok: boolean; goldGain: number; crystalGain: number; nextSave: PersistentSave } {
  const target = save.inventory.find((it) => it.uid === uid);
  if (!target || target.locked || target.uid === save.pendingReforgePreview?.targetUid) {
    return { ok: false, goldGain: 0, crystalGain: 0, nextSave: save };
  }
  const reward = getGearSmeltReward(target);
  const nextSave: PersistentSave = {
    ...save,
    gold: save.gold + reward.gold,
    crystals: save.crystals + reward.crystals,
    // v7.1: remove only the smelted piece (a legacy save with duplicate uids lost every copy)
    inventory: save.inventory.filter((it) => it !== target),
  };
  return { ok: true, goldGain: reward.gold, crystalGain: reward.crystals, nextSave };
}

export function batchSmeltInventoryState(
  save: PersistentSave,
  maxTier: 1 | 2,
  keepMergeable = false,
): { count: number; goldGain: number; crystalGain: number; nextSave: PersistentSave } {
  const candidates = getBatchSmeltableItems(save, maxTier, keepMergeable);
  if (candidates.length === 0) {
    return { count: 0, goldGain: 0, crystalGain: 0, nextSave: save };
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
  return { count: candidates.length, goldGain, crystalGain, nextSave };
}

export function sortInventoryState(save: PersistentSave): PersistentSave {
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
  return {
    ...save,
    inventory: sorted,
  };
}

function getSetFodderRank(
  item: GearItemData,
  equippedSetCounts: Record<GearSetId, number>,
): number {
  if (!item.setId) return 0;
  const count = equippedSetCounts[item.setId] ?? 0;
  if (count >= 2) return 2; // Active 2pc/4pc resonance match — preserve longest
  if (count === 1) return 1; // 1pc equipped set match
  return 0; // No equipped match — safest fodder
}

function sortBagFodderCandidates(
  candidates: readonly GearItemData[],
  equippedSetCounts: Record<GearSetId, number>,
): GearItemData[] {
  return [...candidates].sort((a, b) => {
    const rankDiff =
      getSetFodderRank(a, equippedSetCounts) - getSetFodderRank(b, equippedSetCounts);
    if (rankDiff !== 0) return rankDiff;
    return a.level - b.level;
  });
}

function forgeUpgradedPieceWithRng(
  slot: GearSlotId,
  nextTier: GearTier,
  maxLevel: number,
  preservedRelicId: RelicGearId | undefined,
  preservedSetId: GearSetId | undefined,
  preservedLocked: boolean | undefined,
  baseAffixes: GearAffix[] | undefined,
  rngInput: number,
): { forgedItem: GearItemData; nextRngState: number } {
  let rng = normalizeMetaRngState(rngInput);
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
    // v7.2: base slots draw from the original 8 affixes, the T4+ bonus slot from the 6 new ones
    const baseTarget = getBaseAffixCountForTier(nextTier, isRelic);
    const pool = BASE_AFFIX_KINDS.filter((k) => !usedKinds.has(k));
    const bonusPool = BONUS_AFFIX_KINDS.filter((k) => !usedKinds.has(k));
    const tierScale = Math.min(1, (nextTier - 1) / 4 + (isRelic ? 0.22 : 0));
    while (existing.length < targetCount) {
      const baseFilled = existing.filter((a) => BASE_AFFIX_KINDS.includes(a.kind)).length;
      const src = baseFilled < baseTarget && pool.length > 0 ? pool : bonusPool.length > 0 ? bonusPool : pool;
      if (src.length === 0) break;
      const d1 = drawMetaRandom(rng);
      rng = d1.nextState;
      const pickIdx = Math.floor(d1.u * src.length);
      const kind = src.splice(pickIdx, 1)[0]!;
      usedKinds.add(kind);
      const meta = GEAR_AFFIX_META[kind];
      const d2 = drawMetaRandom(rng);
      rng = d2.nextState;
      const raw = meta.minVal + (meta.maxVal - meta.minVal) * (0.35 + 0.65 * d2.u * tierScale);
      existing.push({ kind, value: roundAffixValue(kind, raw) });
    }
  }

  const seedDraw = drawMetaRandom(rng);
  rng = seedDraw.nextState;
  const enrichSeed = Math.floor(seedDraw.u * 0x7fffffff) + 1;

  const forgedItem = enrichGearItemIfNeeded(
    {
      uid: newUid,
      slot,
      tier: nextTier,
      level: maxLevel,
      ...(preservedLocked ? { locked: true } : {}),
      relicId: preservedRelicId,
      setId: preservedSetId,
      ...(existing.length > 0 ? { affixes: existing } : {}),
    },
    enrichSeed,
  );

  return { forgedItem, nextRngState: rng };
}

interface PlannedMergeOperation {
  slot: GearSlotId;
  tier: GearTier;
  anchorLocation: 'equipped' | 'bag';
  anchorPiece: GearItemData;
  fodderItems: [GearItemData, GearItemData];
}

function planSingleThreeInOneMerge(
  save: PersistentSave,
  target?: FlexibleGearTarget,
): PlannedMergeOperation | null {
  const equippedSetCounts = computeEquippedSetCounts(save.equipped);
  const pendingReforgeUid = save.pendingReforgePreview?.targetUid;

  if (target !== undefined) {
    const resolved = resolveGearTarget(save, target);
    if (!resolved) return null;
    const { location, slot, piece } = resolved;
    if (piece.tier >= 5) return null;
    if (piece.relicId) return null;
    if (piece.uid === pendingReforgeUid) return null;

    const candidates = sortBagFodderCandidates(
      save.inventory.filter(
        (it) =>
          it.uid !== piece.uid &&
          !it.locked &&
          !it.relicId &&
          it.uid !== pendingReforgeUid &&
          it.slot === slot &&
          it.tier === piece.tier,
      ),
      equippedSetCounts,
    );
    if (candidates.length < 2) return null;
    return {
      slot,
      tier: piece.tier,
      anchorLocation: location,
      anchorPiece: piece,
      fodderItems: [candidates[0]!, candidates[1]!],
    };
  }

  // Untargeted merges must respect the same T4 material protection as the batch action.
  const tiers: readonly GearTier[] = [1, 2, 3];

  // Pass 1: Equipped anchor + 2 bag fodders
  for (const slot of ALL_GEAR_SLOTS) {
    const eq = save.equipped[slot];
    if (!eq || eq.relicId || eq.uid === pendingReforgeUid) continue;
    for (const tier of tiers) {
      if (eq.tier !== tier) continue;

      const candidates = sortBagFodderCandidates(
        save.inventory.filter(
          (it) =>
            !it.locked &&
            !it.relicId &&
            it.uid !== pendingReforgeUid &&
            it.slot === slot &&
            it.tier === tier,
        ),
        equippedSetCounts,
      );
      if (candidates.length >= 2) {
        return {
          slot,
          tier,
          anchorLocation: 'equipped',
          anchorPiece: eq,
          fodderItems: [candidates[0]!, candidates[1]!],
        };
      }
    }
  }

  // Pass 2: 3 bag items (keep highest-priority piece as anchor, consume 2 lowest-priority fodders)
  for (const slot of ALL_GEAR_SLOTS) {
    for (const tier of tiers) {
      const sortedFodderFirst = sortBagFodderCandidates(
        save.inventory.filter(
          (it) =>
            !it.locked &&
            !it.relicId &&
            it.uid !== pendingReforgeUid &&
            it.slot === slot &&
            it.tier === tier,
        ),
        equippedSetCounts,
      );
      if (sortedFodderFirst.length >= 3) {
        const fodder1 = sortedFodderFirst[0]!;
        const fodder2 = sortedFodderFirst[1]!;
        const anchor = sortedFodderFirst[sortedFodderFirst.length - 1]!;
        return {
          slot,
          tier,
          anchorLocation: 'bag',
          anchorPiece: anchor,
          fodderItems: [fodder1, fodder2],
        };
      }
    }
  }

  return null;
}

export function getMergeFodderPreview(
  save: PersistentSave,
  target?: FlexibleGearTarget,
): GearItemData[] {
  const plan = planSingleThreeInOneMerge(save, target);
  if (!plan) return [];
  return [plan.fodderItems[0], plan.fodderItems[1]];
}

export function mergeThreeInOneState(
  save: PersistentSave,
  target?: FlexibleGearTarget,
): {
  merged: boolean;
  resultItem: GearItemData | null;
  nextSave: PersistentSave;
} {
  const plan = planSingleThreeInOneMerge(save, target);
  if (!plan) {
    return { merged: false, resultItem: null, nextSave: save };
  }

  const { slot, tier, anchorLocation, anchorPiece, fodderItems } = plan;
  const eq = save.equipped[slot];
  const eqMatches = anchorLocation === 'equipped';

  const removedBagIds = new Set<string>(fodderItems.map((it) => it.uid));
  if (!eqMatches) {
    removedBagIds.add(anchorPiece.uid);
  }

  const maxLevel = Math.max(1, anchorPiece.level, fodderItems[0].level, fodderItems[1].level);
  const preservedRelicId: RelicGearId | undefined = anchorPiece.relicId;
  const preservedSetId: GearSetId | undefined =
    anchorPiece.setId ?? fodderItems.find((it) => it.setId)?.setId;
  const preservedLocked = Boolean(anchorPiece.locked) || Boolean(preservedRelicId) || undefined;
  const baseAffixes =
    anchorPiece.affixes && anchorPiece.affixes.length > 0
      ? anchorPiece.affixes
      : fodderItems.find((it) => it.affixes?.length)?.affixes;

  const nextTier = (tier + 1) as GearTier;
  const forgedRes = forgeUpgradedPieceWithRng(
    slot,
    nextTier,
    maxLevel,
    preservedRelicId,
    preservedSetId,
    preservedLocked,
    baseAffixes,
    normalizeMetaRngState(save.metaRngState),
  );
  let forgedItem = forgedRes.forgedItem;

  let nextEquippedSlot: GearItemData | null = eq;
  const nextInventory = save.inventory.filter((it) => !removedBagIds.has(it.uid));

  if (eqMatches) {
    nextEquippedSlot = forgedItem;
  } else if (!eq && isGearSlotUnlocked(save, slot)) {
    nextEquippedSlot = forgedItem;
  } else if (eq) {
    const forgedWithSlotLevel: GearItemData = {
      ...forgedItem,
      level: Math.max(forgedItem.level, Math.min(eq.level, GEAR_TIER_MAX_LEVEL[forgedItem.tier])),
    };
    if (
      computePieceStat(forgedWithSlotLevel) > computePieceStat(eq) &&
      !eq.locked &&
      !eq.relicId &&
      eq.uid !== save.pendingReforgePreview?.targetUid &&
      !(eq.tier >= 3 && Boolean(eq.setId))
    ) {
      const archivedLevel = Math.max(1, forgedItem.level + eq.level - forgedWithSlotLevel.level);
      forgedItem = forgedWithSlotLevel;
      nextEquippedSlot = forgedWithSlotLevel;
      nextInventory.unshift({ ...eq, level: archivedLevel });
    } else {
      nextInventory.unshift(forgedItem);
    }
  } else {
    nextInventory.unshift(forgedItem);
  }

  const nextTutorial: TutorialStepId =
    save.tutorialStep === 'step5_gear_upgrade' ? 'completed' : save.tutorialStep;

  const nextSave: PersistentSave = {
    ...save,
    metaRngState: forgedRes.nextRngState,
    equipped: {
      ...save.equipped,
      [slot]: nextEquippedSlot,
    },
    inventory: nextInventory,
    tutorialStep: nextTutorial,
  };

  return { merged: true, resultItem: forgedItem, nextSave };
}

export function smartBatchMergeState(save: PersistentSave): {
  mergedCount: number;
  forgedItems: GearItemData[];
  nextSave: PersistentSave;
} {
  const equippedSetCounts = computeEquippedSetCounts(save.equipped);
  const pendingReforgeUid = save.pendingReforgePreview?.targetUid;
  let workingInventory = [...save.inventory];
  let rng = normalizeMetaRngState(save.metaRngState);
  let mergedCount = 0;
  const forgedItems: GearItemData[] = [];

  for (const tier of [1, 2, 3] as const) {
    for (const slot of ALL_GEAR_SLOTS) {
      const eligible = sortBagFodderCandidates(
        workingInventory.filter(
          (it) =>
            !it.locked &&
            !it.relicId &&
            it.uid !== pendingReforgeUid &&
            it.slot === slot &&
            it.tier === tier,
        ),
        equippedSetCounts,
      );
      if (eligible.length < 3) continue;

      const tripletCount = Math.floor(eligible.length / 3);
      const consumedUids = new Set<string>();
      const newlyForgedForBucket: GearItemData[] = [];

      // Consume worst fodders from start and preserve best anchors from end
      let lowIdx = 0;
      let highIdx = eligible.length - 1;
      for (let t = 0; t < tripletCount; t += 1) {
        const fodder1 = eligible[lowIdx]!;
        const fodder2 = eligible[lowIdx + 1]!;
        const anchor = eligible[highIdx]!;
        lowIdx += 2;
        highIdx -= 1;

        consumedUids.add(fodder1.uid);
        consumedUids.add(fodder2.uid);
        consumedUids.add(anchor.uid);

        const maxLevel = Math.max(1, anchor.level, fodder1.level, fodder2.level);
        const preservedSetId = anchor.setId ?? fodder1.setId ?? fodder2.setId;
        const baseAffixes =
          anchor.affixes && anchor.affixes.length > 0
            ? anchor.affixes
            : fodder1.affixes?.length
              ? fodder1.affixes
              : fodder2.affixes;

        const nextTier = (tier + 1) as GearTier;
        const forgedRes = forgeUpgradedPieceWithRng(
          slot,
          nextTier,
          maxLevel,
          undefined,
          preservedSetId,
          undefined,
          baseAffixes,
          rng,
        );
        rng = forgedRes.nextRngState;
        newlyForgedForBucket.push(forgedRes.forgedItem);
        forgedItems.push(forgedRes.forgedItem);
        mergedCount += 1;
      }

      workingInventory = [
        ...newlyForgedForBucket,
        ...workingInventory.filter((it) => !consumedUids.has(it.uid)),
      ];
    }
  }

  if (mergedCount === 0) {
    return { mergedCount: 0, forgedItems: [], nextSave: save };
  }

  const nextTutorial: TutorialStepId =
    save.tutorialStep === 'step5_gear_upgrade' ? 'completed' : save.tutorialStep;

  return {
    mergedCount,
    forgedItems,
    nextSave: {
      ...save,
      metaRngState: rng,
      inventory: workingInventory,
      tutorialStep: nextTutorial,
    },
  };
}

function areAffixesEqual(a?: readonly GearAffix[], b?: readonly GearAffix[]): boolean {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i]!.kind !== b[i]!.kind || a[i]!.value !== b[i]!.value) {
      return false;
    }
  }
  return true;
}

function rollSeededNewAffixesForPiece(
  piece: GearItemData,
  rngStateInput: number | undefined,
): {
  setId: GearSetId;
  newAffixes: GearAffix[];
  nextRngState: number;
} {
  let rng = normalizeMetaRngState(rngStateInput);
  const setDraw = drawMetaRandom(rng);
  rng = setDraw.nextState;
  const setSeed = Math.floor(setDraw.u * 0x7fffffff) + 1;
  const setId = piece.setId ?? rollDeterministicSetId(setSeed);

  let newAffixes: GearAffix[] = [];
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const afDraw = drawMetaRandom(rng);
    rng = afDraw.nextState;
    const afSeed = Math.floor(afDraw.u * 0x7fffffff) + 1 + attempt * 997;
    newAffixes = rollDeterministicAffixes(piece.tier, afSeed, Boolean(piece.relicId));
    if (!areAffixesEqual(piece.affixes, newAffixes)) {
      break;
    }
  }

  return { setId, newAffixes, nextRngState: rng };
}

export function startReforgePreviewState(
  save: PersistentSave,
  target: FlexibleGearTarget,
): {
  ok: boolean;
  preview: PendingReforgePreview | null;
  nextSave: PersistentSave;
} {
  if (!isGearForgeUnlocked(save)) {
    return { ok: false, preview: null, nextSave: save };
  }
  let workingSave = save;
  if (workingSave.pendingReforgePreview) {
    const activeTarget = resolveGearTarget(
      workingSave,
      workingSave.pendingReforgePreview.targetUid,
    );
    const isActiveTargetValid =
      activeTarget !== null &&
      (activeTarget.piece.tier >= 2 || Boolean(activeTarget.piece.relicId));
    if (isActiveTargetValid) {
      return { ok: false, preview: null, nextSave: save };
    }
    workingSave = {
      ...workingSave,
      pendingReforgePreview: null,
    };
  }
  if (workingSave.gold < REFORGE_GOLD_COST || workingSave.crystals < REFORGE_CRYSTAL_COST) {
    return { ok: false, preview: null, nextSave: workingSave };
  }

  const resolved = resolveGearTarget(workingSave, target);
  if (!resolved) {
    return { ok: false, preview: null, nextSave: workingSave };
  }
  const { location, slot, piece, bagIndex } = resolved;
  if (piece.tier < 2 && !piece.relicId) {
    return { ok: false, preview: null, nextSave: workingSave };
  }

  const enrichedPiece = enrichGearItemIfNeeded(piece);
  const oldAffixes: GearAffix[] = (enrichedPiece.affixes ?? []).map((af) => ({
    kind: af.kind,
    value: af.value,
  }));
  const { setId, newAffixes, nextRngState } = rollSeededNewAffixesForPiece(
    enrichedPiece,
    workingSave.metaRngState,
  );

  const preview: PendingReforgePreview = {
    targetUid: piece.uid,
    slot,
    oldAffixes,
    newAffixes,
  };

  const ensuredPiece: GearItemData =
    piece.setId === setId && Array.isArray(piece.affixes) && piece.affixes.length > 0
      ? piece
      : {
          ...enrichedPiece,
          setId,
          affixes: oldAffixes.map((af) => ({ kind: af.kind, value: af.value })),
        };

  if (location === 'equipped') {
    return {
      ok: true,
      preview,
      nextSave: {
        ...workingSave,
        metaRngState: nextRngState,
        gold: workingSave.gold - REFORGE_GOLD_COST,
        crystals: workingSave.crystals - REFORGE_CRYSTAL_COST,
        pendingReforgePreview: preview,
        equipped: {
          ...workingSave.equipped,
          [slot]: ensuredPiece,
        },
      },
    };
  }

  const nextInventory = [...workingSave.inventory];
  if (ensuredPiece !== piece) {
    nextInventory[bagIndex] = ensuredPiece;
  }
  return {
    ok: true,
    preview,
    nextSave: {
      ...workingSave,
      metaRngState: nextRngState,
      gold: workingSave.gold - REFORGE_GOLD_COST,
      crystals: workingSave.crystals - REFORGE_CRYSTAL_COST,
      pendingReforgePreview: preview,
      inventory: nextInventory,
    },
  };
}

export function confirmReforgePreviewState(
  save: PersistentSave,
  useNew: boolean,
): {
  ok: boolean;
  updated: GearItemData | null;
  nextSave: PersistentSave;
} {
  const preview = save.pendingReforgePreview;
  if (!preview) {
    return { ok: false, updated: null, nextSave: save };
  }

  const resolved = resolveGearTarget(save, preview.targetUid);
  if (!resolved) {
    return {
      ok: false,
      updated: null,
      nextSave: {
        ...save,
        pendingReforgePreview: null,
      },
    };
  }

  const chosenAffixes = (useNew ? preview.newAffixes : preview.oldAffixes).map((af) => ({
    kind: af.kind,
    value: af.value,
  }));

  const { location, slot, piece, bagIndex } = resolved;
  const updated: GearItemData = {
    ...piece,
    affixes: chosenAffixes,
  };

  if (location === 'equipped') {
    return {
      ok: true,
      updated,
      nextSave: {
        ...save,
        pendingReforgePreview: null,
        equipped: {
          ...save.equipped,
          [slot]: updated,
        },
      },
    };
  }

  const nextInventory = [...save.inventory];
  nextInventory[bagIndex] = updated;
  return {
    ok: true,
    updated,
    nextSave: {
      ...save,
      pendingReforgePreview: null,
      inventory: nextInventory,
    },
  };
}

export function reforgeGearAffixesState(
  save: PersistentSave,
  target: FlexibleGearTarget,
): { ok: boolean; updated: GearItemData | null; nextSave: PersistentSave } {
  if (
    !isGearForgeUnlocked(save) ||
    save.gold < REFORGE_GOLD_COST ||
    save.crystals < REFORGE_CRYSTAL_COST
  ) {
    return { ok: false, updated: null, nextSave: save };
  }

  const resolved = resolveGearTarget(save, target);
  if (!resolved) {
    return { ok: false, updated: null, nextSave: save };
  }

  const { location, slot, piece, bagIndex } = resolved;
  if (piece.tier < 2 && !piece.relicId) {
    return { ok: false, updated: null, nextSave: save };
  }

  const enrichedPiece = enrichGearItemIfNeeded(piece);
  const { setId, newAffixes, nextRngState } = rollSeededNewAffixesForPiece(
    enrichedPiece,
    save.metaRngState,
  );
  const updated: GearItemData = {
    ...enrichedPiece,
    setId,
    affixes: newAffixes,
  };

  const clearedPreview =
    save.pendingReforgePreview?.targetUid === piece.uid
      ? null
      : (save.pendingReforgePreview ?? null);

  if (location === 'equipped') {
    return {
      ok: true,
      updated,
      nextSave: {
        ...save,
        metaRngState: nextRngState,
        gold: save.gold - REFORGE_GOLD_COST,
        crystals: save.crystals - REFORGE_CRYSTAL_COST,
        pendingReforgePreview: clearedPreview,
        equipped: {
          ...save.equipped,
          [slot]: updated,
        },
      },
    };
  }

  const nextInv = [...save.inventory];
  nextInv[bagIndex] = updated;
  return {
    ok: true,
    updated,
    nextSave: {
      ...save,
      metaRngState: nextRngState,
      gold: save.gold - REFORGE_GOLD_COST,
      crystals: save.crystals - REFORGE_CRYSTAL_COST,
      pendingReforgePreview: clearedPreview,
      inventory: nextInv,
    },
  };
}

export function convertGearSetState(
  save: PersistentSave,
  target: FlexibleGearTarget,
  desiredSetId?: GearSetId,
): { ok: boolean; updated: GearItemData | null; nextSave: PersistentSave } {
  if (
    !isGearForgeUnlocked(save) ||
    save.gold < SET_CONVERT_GOLD_COST ||
    save.crystals < SET_CONVERT_CRYSTAL_COST
  ) {
    return { ok: false, updated: null, nextSave: save };
  }

  const resolved = resolveGearTarget(save, target);
  if (!resolved) {
    return { ok: false, updated: null, nextSave: save };
  }

  const { location, slot, piece, bagIndex } = resolved;
  if (piece.tier < 2 && !piece.relicId) {
    return { ok: false, updated: null, nextSave: save };
  }
  if (save.pendingReforgePreview && save.pendingReforgePreview.targetUid === piece.uid) {
    return { ok: false, updated: null, nextSave: save };
  }

  let nextSet: GearSetId;
  if (desiredSetId !== undefined) {
    if (!ALL_GEAR_SET_IDS.includes(desiredSetId) || desiredSetId === piece.setId) {
      return { ok: false, updated: null, nextSave: save };
    }
    nextSet = desiredSetId;
  } else {
    const curIdx = piece.setId ? ALL_GEAR_SET_IDS.indexOf(piece.setId) : -1;
    nextSet = ALL_GEAR_SET_IDS[(curIdx + 1) % ALL_GEAR_SET_IDS.length]!;
  }

  const updated = enrichGearItemIfNeeded({ ...piece, setId: nextSet });

  if (location === 'equipped') {
    return {
      ok: true,
      updated,
      nextSave: {
        ...save,
        gold: save.gold - SET_CONVERT_GOLD_COST,
        crystals: save.crystals - SET_CONVERT_CRYSTAL_COST,
        equipped: {
          ...save.equipped,
          [slot]: updated,
        },
      },
    };
  }

  const nextInv = [...save.inventory];
  nextInv[bagIndex] = updated;
  return {
    ok: true,
    updated,
    nextSave: {
      ...save,
      gold: save.gold - SET_CONVERT_GOLD_COST,
      crystals: save.crystals - SET_CONVERT_CRYSTAL_COST,
      inventory: nextInv,
    },
  };
}

/** `relic_merge_locked`: 3-in-1 that may also consume LOCKED duplicates of the same S-Relic (player-confirmed). */
export type RelicAscendMode = 'auto' | 'relic_merge' | 'relic_merge_locked' | 'normal_fodder';

export interface RelicAscendPreview {
  eligible: boolean;
  fromTier: 3 | 4;
  toTier: 4 | 5;
  // Route A: 3-in-1 S-Relic Merge (1 self + 2 same-tier unlocked S-Relics; each Ascend Core substitutes 1 S-Relic)
  canRelicMerge: boolean;
  relicMergeGoldCost: number;
  relicMergeCrystalCost: number;
  relicMergeFodderNeeded: number;
  relicMergeCoresUsed: number;
  relicMergeFoddersUsed: GearItemData[];
  availableRelicFodders: GearItemData[];
  availableCores: number;
  relicMergeReason?: string;
  /** v7.1: locked duplicates (same relicId) that could be used after confirmation */
  lockedDuplicateCount: number;
  /** v7.1: true when the 3-in-1 is only blocked by locks on same-name duplicates */
  canRelicMergeWithLocked: boolean;
  // Route B: Double Normal Fodder (1 self + 4 same-slot same-tier unlocked normal pieces) + Materials
  canNormalFodder: boolean;
  normalFodderGoldCost: number;
  normalFodderCrystalCost: number;
  normalFodderNeeded: number;
  availableNormalFodders: GearItemData[];
  normalFodderReason?: string;
}

export function getRelicAscendPreview(
  save: PersistentSave,
  target: FlexibleGearTarget,
  opts: { includeLockedDuplicates?: boolean } = {},
): RelicAscendPreview | null {
  const resolved = resolveGearTarget(save, target);
  if (!resolved) return null;
  const { piece, slot } = resolved;
  if (!piece.relicId || (piece.tier !== 3 && piece.tier !== 4)) {
    return null;
  }

  const fromTier: 3 | 4 = piece.tier;
  const toTier: 4 | 5 = fromTier === 3 ? 4 : 5;
  const pendingReforgeUid = save.pendingReforgePreview?.targetUid;
  const isBlockedByReforge = Boolean(pendingReforgeUid && piece.uid === pendingReforgeUid);

  const equippedSetCounts = computeEquippedSetCounts(save.equipped);

  // Route A: Same-slot same-tier unlocked S-Relic fodders (prefer exact same relicId first, then other same-slot S-Relic)
  const availableRelicFodders = save.inventory
    .filter(
      (it) =>
        it.uid !== piece.uid &&
        it.uid !== pendingReforgeUid &&
        (!it.locked || (opts.includeLockedDuplicates === true && it.relicId === piece.relicId)) &&
        Boolean(it.relicId) &&
        it.slot === slot &&
        it.tier === fromTier,
    )
    .sort((a, b) => {
      // locked duplicates are only consumed after unlocked ones
      if (Boolean(a.locked) !== Boolean(b.locked)) return a.locked ? 1 : -1;
      const aSameRelic = a.relicId === piece.relicId ? 0 : 1;
      const bSameRelic = b.relicId === piece.relicId ? 0 : 1;
      if (aSameRelic !== bSameRelic) return aSameRelic - bSameRelic;
      return a.level - b.level;
    });

  const availableCores = Math.max(0, Math.floor(save.relicAscendCores ?? 0));
  const relicMergeFodderNeeded = RELIC_ASCEND_RELIC_MERGE_FODDER_COUNT;
  const relicMergeGoldCost =
    fromTier === 3 ? RELIC_ASCEND_T3_MERGE_GOLD_COST : RELIC_ASCEND_T4_MERGE_GOLD_COST;
  const relicMergeCrystalCost =
    fromTier === 3 ? RELIC_ASCEND_T3_MERGE_CRYSTAL_COST : RELIC_ASCEND_T4_MERGE_CRYSTAL_COST;

  // Use unlocked S-Relic fodders first when player has 2+, or substitute with Ascend Cores
  const relicFoddersToUseCount = Math.min(availableRelicFodders.length, relicMergeFodderNeeded);
  const coresNeeded = Math.max(0, relicMergeFodderNeeded - relicFoddersToUseCount);
  const hasEnoughRelicOrCores =
    relicFoddersToUseCount + Math.min(availableCores, coresNeeded) >= relicMergeFodderNeeded;
  const relicMergeCoresUsed = hasEnoughRelicOrCores ? coresNeeded : 0;
  const relicMergeFoddersUsed = hasEnoughRelicOrCores
    ? availableRelicFodders.slice(0, relicFoddersToUseCount)
    : [];

  let relicMergeReason: string | undefined;
  if (isBlockedByReforge) {
    relicMergeReason = '请先确认或保留当前洗练预览';
  } else if (!hasEnoughRelicOrCores) {
    // v7.1: summoned relics arrive locked; tell the player when locked duplicates could be used
    const lockedRelicCandidates = save.inventory.filter(
      (it) =>
        it.uid !== piece.uid &&
        it.locked &&
        Boolean(it.relicId) &&
        it.slot === slot &&
        it.tier === fromTier,
    ).length;
    const lockedHint =
      lockedRelicCandidates > 0
        ? `；背包中另有 ${lockedRelicCandidates} 件已锁定的同阶神装，解锁后即可作为材料`
        : '';
    relicMergeReason = `需 ${relicMergeFodderNeeded} 件同部位未锁定T${fromTier}神装（每枚星核可抵1件，当前神装 ${availableRelicFodders.length} + 星核 ${availableCores}）${lockedHint}`;
  } else if (save.gold < relicMergeGoldCost || save.crystals < relicMergeCrystalCost) {
    relicMergeReason = `材料不足（需 ${relicMergeGoldCost} 金币 + ${relicMergeCrystalCost} 晶石）`;
  }

  // Route B: Double normal same-slot fodders (4 pieces) + gold & crystals
  const availableNormalFodders = sortBagFodderCandidates(
    save.inventory.filter(
      (it) =>
        it.uid !== piece.uid &&
        it.uid !== pendingReforgeUid &&
        !it.locked &&
        !it.relicId &&
        it.slot === slot &&
        it.tier === fromTier,
    ),
    equippedSetCounts,
  );
  const normalFodderNeeded = RELIC_ASCEND_NORMAL_FODDER_COUNT;
  const normalFodderGoldCost =
    fromTier === 3 ? RELIC_ASCEND_T3_NORMAL_GOLD_COST : RELIC_ASCEND_T4_NORMAL_GOLD_COST;
  const normalFodderCrystalCost =
    fromTier === 3 ? RELIC_ASCEND_T3_NORMAL_CRYSTAL_COST : RELIC_ASCEND_T4_NORMAL_CRYSTAL_COST;

  let normalFodderReason: string | undefined;
  if (isBlockedByReforge) {
    normalFodderReason = '请先确认或保留当前洗练预览';
  } else if (availableNormalFodders.length < normalFodderNeeded) {
    normalFodderReason = `需 ${normalFodderNeeded} 件同部位未锁定T${fromTier}普通装备（当前 ${availableNormalFodders.length}/${normalFodderNeeded}）`;
  } else if (save.gold < normalFodderGoldCost || save.crystals < normalFodderCrystalCost) {
    normalFodderReason = `材料不足（需 ${normalFodderGoldCost} 金币 + ${normalFodderCrystalCost} 晶石）`;
  }

  const lockedDuplicateCount = save.inventory.filter(
    (it) =>
      it.uid !== piece.uid &&
      it.uid !== pendingReforgeUid &&
      it.locked &&
      it.relicId === piece.relicId &&
      it.tier === fromTier,
  ).length;
  const canRelicMergeWithLocked =
    !relicMergeReason ||
    (!opts.includeLockedDuplicates &&
      lockedDuplicateCount > 0 &&
      !isBlockedByReforge &&
      Boolean(getRelicAscendPreview(save, target, { includeLockedDuplicates: true })?.canRelicMerge));

  return {
    eligible: true,
    fromTier,
    toTier,
    lockedDuplicateCount,
    canRelicMergeWithLocked,
    canRelicMerge: !relicMergeReason,
    relicMergeGoldCost,
    relicMergeCrystalCost,
    relicMergeFodderNeeded,
    relicMergeCoresUsed,
    relicMergeFoddersUsed,
    availableRelicFodders,
    availableCores,
    relicMergeReason,
    canNormalFodder: !normalFodderReason,
    normalFodderGoldCost,
    normalFodderCrystalCost,
    normalFodderNeeded,
    availableNormalFodders,
    normalFodderReason,
  };
}

export function ascendRelicGearState(
  save: PersistentSave,
  target: FlexibleGearTarget,
  mode: RelicAscendMode = 'auto',
): {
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
  nextSave: PersistentSave;
} {
  const fail = (label: string) => ({
    ok: false,
    updated: null,
    consumedCore: false,
    consumedCoresCount: 0,
    consumedDuplicateUid: null,
    consumedFodderUids: [],
    goldSpent: 0,
    crystalsSpent: 0,
    methodUsed: null as 'relic_merge' | 'normal_fodder' | null,
    label,
    nextSave: save,
  });

  const resolved = resolveGearTarget(save, target);
  if (!resolved) {
    return fail('未找到目标传世神装');
  }

  const { location, slot, piece } = resolved;
  if (!piece.relicId || (piece.tier !== 3 && piece.tier !== 4)) {
    return fail('仅史诗阶(T3)或传说阶(T4)传世神装可升阶');
  }

  const preview = getRelicAscendPreview(save, target, {
    includeLockedDuplicates: mode === 'relic_merge_locked',
  });
  if (!preview) {
    return fail('当前神装无法升阶');
  }

  let chosenMode: 'relic_merge' | 'normal_fodder' | null = null;
  if (mode === 'relic_merge' || mode === 'relic_merge_locked') {
    if (!preview.canRelicMerge) {
      return fail(preview.relicMergeReason ?? '神装三合一材料不足');
    }
    chosenMode = 'relic_merge';
  } else if (mode === 'normal_fodder') {
    if (!preview.canNormalFodder) {
      return fail(preview.normalFodderReason ?? '普通装备升阶材料不足');
    }
    chosenMode = 'normal_fodder';
  } else {
    if (preview.canRelicMerge) {
      chosenMode = 'relic_merge';
    } else if (preview.canNormalFodder) {
      chosenMode = 'normal_fodder';
    } else {
      return fail(
        `升阶条件不足：可【神装3合1(${preview.availableRelicFodders.length + preview.availableCores}/${preview.relicMergeFodderNeeded})】或【${preview.normalFodderNeeded}件同部位T${preview.fromTier}普装(${preview.availableNormalFodders.length}/${preview.normalFodderNeeded})+${preview.normalFodderGoldCost}金+${preview.normalFodderCrystalCost}晶石】`,
      );
    }
  }

  const goldSpent =
    chosenMode === 'relic_merge' ? preview.relicMergeGoldCost : preview.normalFodderGoldCost;
  const crystalsSpent =
    chosenMode === 'relic_merge' ? preview.relicMergeCrystalCost : preview.normalFodderCrystalCost;
  const consumedCoresCount = chosenMode === 'relic_merge' ? preview.relicMergeCoresUsed : 0;
  const consumedFodders =
    chosenMode === 'relic_merge'
      ? preview.relicMergeFoddersUsed
      : preview.availableNormalFodders.slice(0, preview.normalFodderNeeded);
  const consumedFodderUids = consumedFodders.map((f) => f.uid);
  const consumedSet = new Set(consumedFodderUids);
  const consumedDuplicateUid =
    chosenMode === 'relic_merge' ? (consumedFodders[0]?.uid ?? null) : null;

  const maxLevel = Math.max(piece.level, ...consumedFodders.map((f) => f.level));
  const forgedRes = forgeUpgradedPieceWithRng(
    slot,
    preview.toTier,
    maxLevel,
    piece.relicId,
    piece.setId ?? RELIC_GEAR_META[piece.relicId]?.defaultSetId,
    true,
    piece.affixes,
    normalizeMetaRngState(save.metaRngState),
  );
  const updated = forgedRes.forgedItem;

  let nextInventory = save.inventory.filter((it) => !consumedSet.has(it.uid));
  let nextEquipped = save.equipped;
  if (location === 'equipped') {
    nextEquipped = {
      ...save.equipped,
      [slot]: updated,
    };
  } else {
    nextInventory = nextInventory.map((it) => (it.uid === piece.uid ? updated : it));
  }

  const relicName = RELIC_GEAR_META[piece.relicId]?.name ?? '传世神装';
  const tierLabel =
    preview.toTier === 4
      ? '传说阶 T4（解锁 T4 高阶属性与额外机制词条位）'
      : '神话阶 T5（等级上限解锁至 Lv.80！）';

  return {
    ok: true,
    updated,
    consumedCore: consumedCoresCount > 0,
    consumedCoresCount,
    consumedDuplicateUid,
    consumedFodderUids,
    goldSpent,
    crystalsSpent,
    methodUsed: chosenMode,
    label: `【${relicName}】成功升阶至${tierLabel}`,
    nextSave: {
      ...save,
      metaRngState: forgedRes.nextRngState,
      gold: save.gold - goldSpent,
      crystals: save.crystals - crystalsSpent,
      relicAscendCores: Math.max(0, (save.relicAscendCores ?? 0) - consumedCoresCount),
      equipped: nextEquipped,
      inventory: nextInventory,
    },
  };
}

export function openTreasureChestState(
  save: PersistentSave,
  freeChestAvailable: boolean = isDailyFreeChestAvailable(save),
): ChestOpenTransition {
  const costGems = freeChestAvailable ? 0 : CHEST_GEM_COST;
  if (!isTreasureChestUnlocked(save) || save.gems < costGems) {
    return {
      ok: false,
      item: null,
      costGems,
      autoEquipped: false,
      deltaStat: 0,
      nextSave: save,
    };
  }

  const pendingReforgeUid = save.pendingReforgePreview?.targetUid;
  const isBagFull = save.inventory.length >= MAX_INVENTORY_CAPACITY;
  if (isBagFull && !save.autoSmeltTier1WhenFull) {
    return {
      ok: false,
      item: null,
      costGems: 0,
      autoEquipped: false,
      deltaStat: 0,
      blockedByFullBag: true,
      nextSave: save,
    };
  }

  const workingInventory = [...save.inventory];
  let bonusSmeltGold = 0;
  let bonusSmeltCrystals = 0;
  if (isBagFull && save.autoSmeltTier1WhenFull) {
    const sacrificeIdx = workingInventory.findIndex(
      (it) => !it.locked && !it.relicId && it.uid !== pendingReforgeUid && it.tier === 1,
    );
    if (sacrificeIdx < 0) {
      return {
        ok: false,
        item: null,
        costGems: 0,
        autoEquipped: false,
        deltaStat: 0,
        blockedByFullBag: true,
        nextSave: save,
      };
    }
    const sacrificed = workingInventory.splice(sacrificeIdx, 1)[0]!;
    const rw = getGearSmeltReward(sacrificed);
    bonusSmeltGold += rw.gold;
    bonusSmeltCrystals += rw.crystals;
  }

  const gachaRngHolder = {
    gachaRngState: normalizeGachaRngState(save.gachaRngState, save.metaRngState),
    metaRngState: save.metaRngState,
  };
  const unlockedSlots = getUnlockedGearSlots(save);
  const slotU = drawGachaRandom(gachaRngHolder);
  const slot = unlockedSlots[Math.floor(slotU * unlockedSlots.length)] ?? 'staff';

  const tierU = drawGachaRandom(gachaRngHolder);
  const tier = rollChestGearTier(save.unlockedChapter, tierU);

  const seedU = drawGachaRandom(gachaRngHolder);
  const enrichSeed = Math.floor(seedU * 0x7fffffff) + 1;

  const uid = makeGearUid(`chest_${slot}_t${tier}`);
  const dropped = enrichGearItemIfNeeded(
    {
      uid,
      slot,
      tier,
      level: 1,
    },
    enrichSeed,
  );

  const nextDailyChestDayKey = freeChestAvailable
    ? getLocalDayKey()
    : (save.dailyChestDayKey ?? '');

  const nextDiscovered = new Set<string>(save.discoveredCodexIds ?? []);
  if (dropped.setId) {
    nextDiscovered.add(`gear_set:${dropped.setId}`);
  }

  const currentEq = save.equipped[slot];
  if (!currentEq) {
    const nextSave: PersistentSave = {
      ...save,
      gachaRngState: gachaRngHolder.gachaRngState,
      dailyChestDayKey: nextDailyChestDayKey,
      gold: save.gold + bonusSmeltGold,
      crystals: save.crystals + bonusSmeltCrystals,
      gems: save.gems - costGems,
      equipped: {
        ...save.equipped,
        [slot]: dropped,
      },
      inventory: workingInventory,
      discoveredCodexIds: Array.from(nextDiscovered),
    };
    return {
      ok: true,
      item: dropped,
      costGems,
      autoEquipped: true,
      deltaStat: computePieceStat(dropped),
      autoSmelted: bonusSmeltCrystals > 0,
      smeltedReward:
        bonusSmeltCrystals > 0 ? { gold: bonusSmeltGold, crystals: bonusSmeltCrystals } : undefined,
      nextSave,
    };
  }

  const currentEqStat = computePieceStat(currentEq);
  const candidateAtSlotLevel: GearItemData = {
    ...dropped,
    level: Math.max(1, Math.min(currentEq.level, GEAR_TIER_MAX_LEVEL[dropped.tier])),
  };
  const candidateStat = computePieceStat(candidateAtSlotLevel);

  if (
    candidateStat > currentEqStat &&
    !currentEq.locked &&
    !currentEq.relicId &&
    currentEq.uid !== pendingReforgeUid &&
    !(currentEq.tier >= 3 && Boolean(currentEq.setId))
  ) {
    const archivedOld: GearItemData = {
      ...currentEq,
      level: Math.max(1, dropped.level + currentEq.level - candidateAtSlotLevel.level),
    };
    workingInventory.unshift(archivedOld);
    const nextSave: PersistentSave = {
      ...save,
      gachaRngState: gachaRngHolder.gachaRngState,
      dailyChestDayKey: nextDailyChestDayKey,
      gold: save.gold + bonusSmeltGold,
      crystals: save.crystals + bonusSmeltCrystals,
      gems: save.gems - costGems,
      equipped: {
        ...save.equipped,
        [slot]: candidateAtSlotLevel,
      },
      inventory: workingInventory,
      discoveredCodexIds: Array.from(nextDiscovered),
    };
    return {
      ok: true,
      item: candidateAtSlotLevel,
      costGems,
      autoEquipped: true,
      deltaStat: candidateStat - currentEqStat,
      autoSmelted: bonusSmeltCrystals > 0,
      smeltedReward:
        bonusSmeltCrystals > 0 ? { gold: bonusSmeltGold, crystals: bonusSmeltCrystals } : undefined,
      nextSave,
    };
  }

  workingInventory.unshift(dropped);
  const nextSave: PersistentSave = {
    ...save,
    gachaRngState: gachaRngHolder.gachaRngState,
    dailyChestDayKey: nextDailyChestDayKey,
    gold: save.gold + bonusSmeltGold,
    crystals: save.crystals + bonusSmeltCrystals,
    gems: save.gems - costGems,
    inventory: workingInventory,
    discoveredCodexIds: Array.from(nextDiscovered),
  };
  return {
    ok: true,
    item: dropped,
    costGems,
    autoEquipped: false,
    deltaStat: 0,
    autoSmelted: bonusSmeltCrystals > 0,
    smeltedReward:
      bonusSmeltCrystals > 0 ? { gold: bonusSmeltGold, crystals: bonusSmeltCrystals } : undefined,
    nextSave,
  };
}

export function claimStarMilestoneState(
  save: PersistentSave,
  starsRequired: number,
): {
  ok: boolean;
  milestone: StarMilestoneDef | null;
  item: GearItemData | null;
  autoEquipped: boolean;
  nextSave: PersistentSave;
} {
  const ms = STAR_MILESTONES.find((m) => m.starsRequired === starsRequired);
  if (
    !ms ||
    save.claimedStarMilestones.includes(starsRequired) ||
    getTotalEarnedStars(save) < ms.starsRequired
  ) {
    return { ok: false, milestone: null, item: null, autoEquipped: false, nextSave: save };
  }

  const pendingReforgeUid = save.pendingReforgePreview?.targetUid;
  const unlockedSlots = getUnlockedGearSlots(save);
  let rng = normalizeMetaRngState(save.metaRngState);
  const slotDraw = drawMetaRandom(rng);
  rng = slotDraw.nextState;
  const slot = unlockedSlots[Math.floor(slotDraw.u * unlockedSlots.length)] ?? 'staff';

  const seedDraw = drawMetaRandom(rng);
  rng = seedDraw.nextState;
  const enrichSeed = Math.floor(seedDraw.u * 0x7fffffff) + 1;

  const uid = makeGearUid(`star_${starsRequired}_${slot}_t${ms.guaranteedGearTier}`);
  const dropped = enrichGearItemIfNeeded(
    {
      uid,
      slot,
      tier: ms.guaranteedGearTier,
      level: 1,
    },
    enrichSeed,
  );

  const nextDiscovered = new Set<string>(save.discoveredCodexIds ?? []);
  if (dropped.setId) {
    nextDiscovered.add(`gear_set:${dropped.setId}`);
  }

  const currentEq = save.equipped[slot];
  const nextInventory = [...save.inventory];

  let bonusSmeltGold = 0;
  let bonusSmeltCrystals = 0;
  let finalItem = dropped;
  let autoEquipped = false;
  let nextEquipped = save.equipped;

  if (!currentEq) {
    nextEquipped = {
      ...save.equipped,
      [slot]: dropped,
    };
    finalItem = dropped;
    autoEquipped = true;
  } else {
    const currentEqStat = computePieceStat(currentEq);
    const candidateAtSlotLevel: GearItemData = {
      ...dropped,
      level: Math.max(1, Math.min(currentEq.level, GEAR_TIER_MAX_LEVEL[dropped.tier])),
    };
    const candidateStat = computePieceStat(candidateAtSlotLevel);
    const shouldAutoEquip =
      candidateStat > currentEqStat &&
      !currentEq.locked &&
      !currentEq.relicId &&
      currentEq.uid !== pendingReforgeUid &&
      !(currentEq.tier >= 3 && Boolean(currentEq.setId));

    if (shouldAutoEquip) {
      const archivedLevel = Math.max(
        1,
        dropped.level + currentEq.level - candidateAtSlotLevel.level,
      );
      const archivedOld: GearItemData = { ...currentEq, level: archivedLevel };

      if (nextInventory.length >= MAX_INVENTORY_CAPACITY) {
        if (!save.autoSmeltTier1WhenFull) {
          return { ok: false, milestone: null, item: null, autoEquipped: false, nextSave: save };
        }
        const sacIdx = nextInventory.findIndex(
          (it) => !it.locked && !it.relicId && it.uid !== pendingReforgeUid && it.tier === 1,
        );
        if (sacIdx >= 0) {
          const sacrificed = nextInventory.splice(sacIdx, 1)[0]!;
          const rw = getGearSmeltReward(sacrificed);
          bonusSmeltGold += rw.gold;
          bonusSmeltCrystals += rw.crystals;
          nextInventory.unshift(archivedOld);
        } else if (
          !archivedOld.locked &&
          !archivedOld.relicId &&
          archivedOld.uid !== pendingReforgeUid &&
          archivedOld.tier === 1
        ) {
          const rw = getGearSmeltReward(archivedOld);
          bonusSmeltGold += rw.gold;
          bonusSmeltCrystals += rw.crystals;
        } else {
          return { ok: false, milestone: null, item: null, autoEquipped: false, nextSave: save };
        }
      } else {
        nextInventory.unshift(archivedOld);
      }

      nextEquipped = {
        ...save.equipped,
        [slot]: candidateAtSlotLevel,
      };
      finalItem = candidateAtSlotLevel;
      autoEquipped = true;
    } else {
      if (nextInventory.length >= MAX_INVENTORY_CAPACITY) {
        if (!save.autoSmeltTier1WhenFull) {
          return { ok: false, milestone: null, item: null, autoEquipped: false, nextSave: save };
        }
        const sacIdx = nextInventory.findIndex(
          (it) => !it.locked && !it.relicId && it.uid !== pendingReforgeUid && it.tier === 1,
        );
        if (sacIdx < 0) {
          return { ok: false, milestone: null, item: null, autoEquipped: false, nextSave: save };
        }
        const sacrificed = nextInventory.splice(sacIdx, 1)[0]!;
        const rw = getGearSmeltReward(sacrificed);
        bonusSmeltGold += rw.gold;
        bonusSmeltCrystals += rw.crystals;
      }
      nextInventory.unshift(dropped);
    }
  }

  const nextSave: PersistentSave = {
    ...save,
    metaRngState: rng,
    gold: save.gold + bonusSmeltGold,
    gems: save.gems + ms.rewardGems,
    crystals: save.crystals + ms.rewardCrystals + bonusSmeltCrystals,
    claimedStarMilestones: [...save.claimedStarMilestones, starsRequired],
    equipped: nextEquipped,
    inventory: nextInventory,
    discoveredCodexIds: Array.from(nextDiscovered),
  };

  return { ok: true, milestone: ms, item: finalItem, autoEquipped, nextSave };
}

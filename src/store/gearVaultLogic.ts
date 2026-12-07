import {
  STAR_MILESTONES,
  type StarMilestoneDef,
  computePieceStat,
} from '../core/catalog';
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
  ALL_AFFIX_KINDS,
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
  | { location: 'equipped'; slot: GearSlotId }
  | { location: 'bag'; uid: string };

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
      if (eq.uid === target) {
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
      return { location: 'equipped', slot, piece: save.equipped[slot], bagIndex: -1 };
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
    return u < 0.34 ? 1 : u < 0.78 ? 2 : 3;
  }
  return u < 0.48 ? 1 : u < 0.85 ? 2 : 3;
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
  return u < 0.6 ? 1 : u < 0.92 ? 2 : 3;
}

export function rollSeededGearDrop(
  rngStateInput: number | undefined,
  tier: GearTier,
  prefix = 'drop',
  fixedSlot?: GearSlotId,
): { item: GearItemData; nextRngState: number } {
  let rng = normalizeMetaRngState(rngStateInput);
  let slot: GearSlotId;
  if (fixedSlot) {
    slot = fixedSlot;
  } else {
    const slotDraw = drawMetaRandom(rng);
    rng = slotDraw.nextState;
    slot = ALL_GEAR_SLOTS[Math.floor(slotDraw.u * ALL_GEAR_SLOTS.length)] ?? 'staff';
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

export function insertGearDropIntoInventory(
  inventory: readonly GearItemData[],
  item: GearItemData,
  autoSmeltTier1WhenFull = false,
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
    if (item.tier === 1 && !item.relicId && !item.locked) {
      const rw = getGearSmeltReward(item);
      return {
        nextInventory: working,
        addedToBag: false,
        autoSmelted: true,
        smeltGold: rw.gold,
        smeltCrystals: rw.crystals,
      };
    }
    const sacIdx = working.findIndex((it) => !it.locked && !it.relicId && it.tier === 1);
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
  let workingPiece = { ...save.equipped[slot] };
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

  const prevEquipped = save.equipped[picked.slot];
  const pendingUid = save.pendingReforgePreview?.targetUid ?? null;
  if (pendingUid && (picked.uid === pendingUid || prevEquipped?.uid === pendingUid)) {
    return save;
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
  const nextInventory = [...save.inventory];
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
    inventory: save.inventory.filter((it) => it.uid !== uid),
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
    const pool = ALL_AFFIX_KINDS.filter((k) => !usedKinds.has(k));
    const tierScale = Math.min(1, (nextTier - 1) / 4 + (isRelic ? 0.22 : 0));
    while (existing.length < targetCount && pool.length > 0) {
      const d1 = drawMetaRandom(rng);
      rng = d1.nextState;
      const pickIdx = Math.floor(d1.u * pool.length);
      const kind = pool.splice(pickIdx, 1)[0]!;
      usedKinds.add(kind);
      const meta = GEAR_AFFIX_META[kind];
      const d2 = drawMetaRandom(rng);
      rng = d2.nextState;
      const raw = meta.minVal + (meta.maxVal - meta.minVal) * (0.35 + 0.65 * d2.u * tierScale);
      const rounded = Math.max(0.02, Math.round(raw * 100) / 100);
      existing.push({ kind, value: rounded });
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
    if (piece.tier === 4 && piece.relicId) return null;
    if (piece.uid === pendingReforgeUid) return null;
    if (location === 'bag' && (piece.locked || piece.relicId)) {
      return null;
    }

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

  const tiers: readonly GearTier[] = [1, 2, 3, 4];

  // Pass 1: Equipped anchor + 2 bag fodders
  for (const slot of ALL_GEAR_SLOTS) {
    const eq = save.equipped[slot];
    if (eq.uid === pendingReforgeUid) continue;
    for (const tier of tiers) {
      if (eq.tier !== tier) continue;
      if (tier === 4 && eq.relicId) continue;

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

  const maxLevel = Math.max(
    1,
    anchorPiece.level,
    fodderItems[0].level,
    fodderItems[1].level,
  );
  const preservedRelicId: RelicGearId | undefined = anchorPiece.relicId;
  const preservedSetId: GearSetId | undefined =
    anchorPiece.setId ?? fodderItems.find((it) => it.setId)?.setId;
  const preservedLocked =
    Boolean(anchorPiece.locked) || Boolean(preservedRelicId) || undefined;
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

  let nextEquippedSlot = eq;
  const nextInventory = save.inventory.filter((it) => !removedBagIds.has(it.uid));

  const forgedWithSlotLevel: GearItemData = {
    ...forgedItem,
    level: Math.max(
      forgedItem.level,
      Math.min(eq.level, GEAR_TIER_MAX_LEVEL[forgedItem.tier]),
    ),
  };

  if (eqMatches) {
    nextEquippedSlot = forgedItem;
  } else if (
    computePieceStat(forgedWithSlotLevel) > computePieceStat(eq) &&
    !eq.locked &&
    !eq.relicId &&
    eq.uid !== save.pendingReforgePreview?.targetUid &&
    !(eq.tier >= 3 && Boolean(eq.setId))
  ) {
    const archivedLevel = Math.max(
      1,
      forgedItem.level + eq.level - forgedWithSlotLevel.level,
    );
    forgedItem = forgedWithSlotLevel;
    nextEquippedSlot = forgedWithSlotLevel;
    nextInventory.unshift({ ...eq, level: archivedLevel });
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
  if (save.gold < REFORGE_GOLD_COST || save.crystals < REFORGE_CRYSTAL_COST) {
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
  if (save.gold < SET_CONVERT_GOLD_COST || save.crystals < SET_CONVERT_CRYSTAL_COST) {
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

export function ascendRelicGearState(
  save: PersistentSave,
  target: FlexibleGearTarget,
): {
  ok: boolean;
  updated: GearItemData | null;
  consumedCore: boolean;
  consumedDuplicateUid: string | null;
  label: string;
  nextSave: PersistentSave;
} {
  const resolved = resolveGearTarget(save, target);
  if (!resolved) {
    return {
      ok: false,
      updated: null,
      consumedCore: false,
      consumedDuplicateUid: null,
      label: '未找到目标传世神装',
      nextSave: save,
    };
  }

  const { location, slot, piece } = resolved;
  if (!piece.relicId || piece.tier !== 4) {
    return {
      ok: false,
      updated: null,
      consumedCore: false,
      consumedDuplicateUid: null,
      label: '仅传说阶(T4)传世神装可升阶至神话阶(T5)',
      nextSave: save,
    };
  }

  const pendingReforgeUid = save.pendingReforgePreview?.targetUid;
  if (pendingReforgeUid && piece.uid === pendingReforgeUid) {
    return {
      ok: false,
      updated: null,
      consumedCore: false,
      consumedDuplicateUid: null,
      label: '请先确认或保留当前词条洗练预览后再升阶',
      nextSave: save,
    };
  }
  const curCores = Math.max(0, Math.floor(save.relicAscendCores ?? 0));
  let consumedCore = false;
  let consumedDuplicate: GearItemData | null = null;

  if (curCores >= 1) {
    consumedCore = true;
  } else {
    const duplicateCandidates = save.inventory
      .filter(
        (it) =>
          it.uid !== piece.uid &&
          it.uid !== pendingReforgeUid &&
          !it.locked &&
          it.relicId === piece.relicId &&
          it.tier === 4,
      )
      .sort((a, b) => a.level - b.level);
    if (duplicateCandidates.length === 0) {
      return {
        ok: false,
        updated: null,
        consumedCore: false,
        consumedDuplicateUid: null,
        label: '需消耗 1 枚神装升阶星核 或 1 件未锁定的同名传说阶神装',
        nextSave: save,
      };
    }
    consumedDuplicate = duplicateCandidates[0]!;
  }

  const relicName = RELIC_GEAR_META[piece.relicId]?.name ?? '传世神装';
  const nextLevel = Math.max(piece.level, consumedDuplicate?.level ?? 1);
  const updated = enrichGearItemIfNeeded({
    ...piece,
    tier: 5,
    level: nextLevel,
    locked: true,
  });

  let nextInventory = save.inventory.filter((it) => it.uid !== consumedDuplicate?.uid);
  let nextEquipped = save.equipped;

  if (location === 'equipped') {
    nextEquipped = {
      ...save.equipped,
      [slot]: updated,
    };
  } else {
    nextInventory = nextInventory.map((it) => (it.uid === piece.uid ? updated : it));
  }

  return {
    ok: true,
    updated,
    consumedCore,
    consumedDuplicateUid: consumedDuplicate?.uid ?? null,
    label: `【${relicName}】成功升阶至神话 T5（等级上限解锁至 Lv.80）！`,
    nextSave: {
      ...save,
      relicAscendCores: consumedCore ? curCores - 1 : curCores,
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
  if (save.gems < costGems) {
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
  const slotU = drawGachaRandom(gachaRngHolder);
  const slot = ALL_GEAR_SLOTS[Math.floor(slotU * ALL_GEAR_SLOTS.length)] ?? 'staff';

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
        bonusSmeltCrystals > 0
          ? { gold: bonusSmeltGold, crystals: bonusSmeltCrystals }
          : undefined,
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
      bonusSmeltCrystals > 0
        ? { gold: bonusSmeltGold, crystals: bonusSmeltCrystals }
        : undefined,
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
  let rng = normalizeMetaRngState(save.metaRngState);
  const slotDraw = drawMetaRandom(rng);
  rng = slotDraw.nextState;
  const slot = ALL_GEAR_SLOTS[Math.floor(slotDraw.u * ALL_GEAR_SLOTS.length)] ?? 'staff';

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
  const currentEqStat = computePieceStat(currentEq);
  const candidateAtSlotLevel: GearItemData = {
    ...dropped,
    level: Math.max(1, Math.min(currentEq.level, GEAR_TIER_MAX_LEVEL[dropped.tier])),
  };
  const candidateStat = computePieceStat(candidateAtSlotLevel);
  const nextInventory = [...save.inventory];

  const shouldAutoEquip =
    candidateStat > currentEqStat &&
    !currentEq.locked &&
    !currentEq.relicId &&
    currentEq.uid !== pendingReforgeUid &&
    !(currentEq.tier >= 3 && Boolean(currentEq.setId));

  let bonusSmeltGold = 0;
  let bonusSmeltCrystals = 0;
  let finalItem = dropped;
  let autoEquipped = false;
  let nextEquipped = save.equipped;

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

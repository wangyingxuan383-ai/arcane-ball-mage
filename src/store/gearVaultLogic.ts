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
  type PersistentSave,
  type RelicGearId,
  type TutorialStepId,
} from '../core/contracts';
import {
  ALL_AFFIX_KINDS,
  ALL_GEAR_SET_IDS,
  GEAR_AFFIX_META,
  getAffixCountForTier,
  rollDeterministicAffixes,
  rollDeterministicSetId,
} from '../core/mageArsenalCatalog';
import { enrichGearItemIfNeeded } from './savePersistence';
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
} from './storeSelectorsAndBadges';

export type GearTargetLocation =
  | { location: 'equipped'; slot: GearSlotId }
  | { location: 'bag'; uid: string };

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

function hashUidString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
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

  const stepsLimit = Math.max(1, Math.min(10, Math.floor(maxSteps)));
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
  if (!target || target.locked) {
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

export function mergeThreeInOneState(save: PersistentSave): {
  merged: boolean;
  resultItem: GearItemData | null;
  nextSave: PersistentSave;
} {
  const tiers: readonly GearTier[] = [1, 2, 3, 4];

  for (const requireEquipped of [true, false]) {
    for (const slot of ALL_GEAR_SLOTS) {
      const eq = save.equipped[slot];
      for (const tier of tiers) {
        const eqMatches = eq.tier === tier;
        if (requireEquipped && !eqMatches) continue;

        // Bag S-Relics and locked items are never consumed as merge fodder;
        // an equipped S-Relic or locked item can absorb two unlocked fodder copies to tier up.
        const matchingBag = save.inventory.filter(
          (it) => !it.locked && !it.relicId && it.slot === slot && it.tier === tier,
        );
        const totalCount = (eqMatches ? 1 : 0) + matchingBag.length;
        if (totalCount < 3) continue;

        const bagNeeded = eqMatches ? 2 : 3;
        const consumedBag = matchingBag.slice(0, bagNeeded);
        const consumedIds = new Set(consumedBag.map((it) => it.uid));

        const maxLevel = Math.max(
          1,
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
          equipped: {
            ...save.equipped,
            [slot]: nextEquippedSlot,
          },
          inventory: nextInventory,
          tutorialStep: nextTutorial,
        };

        return { merged: true, resultItem: forgedItem, nextSave };
      }
    }
  }

  return { merged: false, resultItem: null, nextSave: save };
}

export function reforgeGearAffixesState(
  save: PersistentSave,
  target: GearTargetLocation,
): { ok: boolean; updated: GearItemData | null; nextSave: PersistentSave } {
  if (save.gold < REFORGE_GOLD_COST || save.crystals < REFORGE_CRYSTAL_COST) {
    return { ok: false, updated: null, nextSave: save };
  }

  const seed = Math.floor(Math.random() * 1_000_000_000) + Date.now();
  if (target.location === 'equipped') {
    const piece = save.equipped[target.slot];
    if (!piece || (piece.tier < 2 && !piece.relicId)) {
      return { ok: false, updated: null, nextSave: save };
    }
    const updated: GearItemData = {
      ...piece,
      setId: piece.setId ?? rollDeterministicSetId(seed),
      affixes: rollDeterministicAffixes(piece.tier, seed, Boolean(piece.relicId)),
    };
    return {
      ok: true,
      updated,
      nextSave: {
        ...save,
        gold: save.gold - REFORGE_GOLD_COST,
        crystals: save.crystals - REFORGE_CRYSTAL_COST,
        equipped: {
          ...save.equipped,
          [target.slot]: updated,
        },
      },
    };
  }

  const idx = save.inventory.findIndex((it) => it.uid === target.uid);
  if (idx < 0) return { ok: false, updated: null, nextSave: save };
  const piece = save.inventory[idx]!;
  if (piece.tier < 2 && !piece.relicId) {
    return { ok: false, updated: null, nextSave: save };
  }
  const updated: GearItemData = {
    ...piece,
    setId: piece.setId ?? rollDeterministicSetId(seed),
    affixes: rollDeterministicAffixes(piece.tier, seed, Boolean(piece.relicId)),
  };
  const nextInv = [...save.inventory];
  nextInv[idx] = updated;
  return {
    ok: true,
    updated,
    nextSave: {
      ...save,
      gold: save.gold - REFORGE_GOLD_COST,
      crystals: save.crystals - REFORGE_CRYSTAL_COST,
      inventory: nextInv,
    },
  };
}

export function convertGearSetState(
  save: PersistentSave,
  target: GearTargetLocation,
  desiredSetId?: GearSetId,
): { ok: boolean; updated: GearItemData | null; nextSave: PersistentSave } {
  if (save.gold < SET_CONVERT_GOLD_COST || save.crystals < SET_CONVERT_CRYSTAL_COST) {
    return { ok: false, updated: null, nextSave: save };
  }

  const resolveNextSet = (cur?: GearSetId): GearSetId => {
    if (desiredSetId && desiredSetId !== cur) return desiredSetId;
    const curIdx = cur ? ALL_GEAR_SET_IDS.indexOf(cur) : -1;
    return ALL_GEAR_SET_IDS[(curIdx + 1) % ALL_GEAR_SET_IDS.length]!;
  };

  if (target.location === 'equipped') {
    const piece = save.equipped[target.slot];
    if (!piece || (piece.tier < 2 && !piece.relicId)) {
      return { ok: false, updated: null, nextSave: save };
    }
    const nextSet = resolveNextSet(piece.setId);
    const updated = enrichGearItemIfNeeded({ ...piece, setId: nextSet });
    return {
      ok: true,
      updated,
      nextSave: {
        ...save,
        gold: save.gold - SET_CONVERT_GOLD_COST,
        crystals: save.crystals - SET_CONVERT_CRYSTAL_COST,
        equipped: {
          ...save.equipped,
          [target.slot]: updated,
        },
      },
    };
  }

  const idx = save.inventory.findIndex((it) => it.uid === target.uid);
  if (idx < 0) return { ok: false, updated: null, nextSave: save };
  const piece = save.inventory[idx]!;
  if (piece.tier < 2 && !piece.relicId) {
    return { ok: false, updated: null, nextSave: save };
  }
  const nextSet = resolveNextSet(piece.setId);
  const updated = enrichGearItemIfNeeded({ ...piece, setId: nextSet });
  const nextInv = [...save.inventory];
  nextInv[idx] = updated;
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

export function openTreasureChestState(
  save: PersistentSave,
  freeChestAvailable: boolean,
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
        nextSave: save,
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
    level: Math.max(1, Math.min(currentEq.level, GEAR_TIER_MAX_LEVEL[dropped.tier])),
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
      level: Math.max(1, dropped.level + currentEq.level - candidateAtSlotLevel.level),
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
    gold: save.gold + bonusSmeltGold,
    crystals: save.crystals + bonusSmeltCrystals,
    gems: save.gems - costGems,
    inventory: workingInventory,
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
    level: Math.max(1, Math.min(currentEq.level, GEAR_TIER_MAX_LEVEL[dropped.tier])),
  };
  const candidateStat = computePieceStat(candidateAtSlotLevel);
  const nextInventory = [...save.inventory];

  let finalItem = dropped;
  let autoEquipped = false;
  let nextEquipped = save.equipped;

  if (
    candidateStat > currentEqStat &&
    !currentEq.locked &&
    !currentEq.relicId &&
    !(currentEq.tier >= 3 && Boolean(currentEq.setId))
  ) {
    const archivedLevel = Math.max(
      1,
      dropped.level + currentEq.level - candidateAtSlotLevel.level,
    );
    nextInventory.unshift({ ...currentEq, level: archivedLevel });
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

  return { ok: true, milestone: ms, item: finalItem, autoEquipped, nextSave };
}

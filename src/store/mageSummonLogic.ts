import {
  ALL_PET_IDS,
  GEAR_META,
  PET_META,
  TALENT_META,
  getChapterById,
  getGearIconPath,
} from '../core/catalog';
import { CODEX_ENTRY_MAP } from '../core/codexCatalog';
import {
  type CombatRunState,
  GEAR_TIER_MAX_LEVEL,
  type GearItemData,
  type GearSlotId,
  MAX_INVENTORY_CAPACITY,
  type MageHeroId,
  type OwnedMageState,
  type PersistentSave,
  type PetId,
  type SummonBannerId,
  type SummonRollItem,
  TOTAL_CAMPAIGN_CHAPTERS,
  type TalentKeystoneId,
  type TalentNodeId,
  type TutorialStepId,
} from '../core/contracts';
import {
  ALL_MAGE_IDS,
  ALL_RELIC_GEAR_IDS,
  EMBER_SHOP_ITEMS,
  GEAR_SET_META,
  MAGE_HERO_META,
  MAGE_STAR_SHARD_COSTS,
  RELIC_GEAR_META,
  SUMMON_BANNERS,
  type SummonBannerDef,
  TALENT_BRANCH_META,
  computeMageLevelUpCost,
} from '../core/mageArsenalCatalog';
import { makeGearUid } from './gearVaultLogic';
import { buildDefaultMagesRecord, enrichGearItemIfNeeded } from './savePersistence';
import {
  ALL_GEAR_SLOTS,
  HARD_PITY_CAP,
  SINGLE_SUMMON_GEM_COST,
  countMergeableTriplets,
  getBranchTotalLevels,
  getGearUpgradeCost,
  getPetUpgradeCost,
  getTalentUpgradeCost,
} from './storeSelectorsAndBadges';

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

export interface SummonBatchResult {
  ok: boolean;
  rolls: SummonRollItem[];
  scrollsSpent: number;
  gemsSpent: number;
  highestRarity: 3 | 4 | 5;
  hasMythicDrop: boolean;
}

export interface SummonMutableContext {
  banner: SummonBannerDef;
  equipped: Record<GearSlotId, GearItemData>;
  nextMages: Record<MageHeroId, OwnedMageState>;
  nextPets: Record<PetId, number>;
  nextInventory: GearItemData[];
  nextDiscovered: Set<string>;
  pity: number;
  hasEpicOrAboveInBatch: boolean;
  bonusGoldFromFullBag: number;
  bonusCrystalsFromFullBag: number;
}

function pickRandomFrom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function lvOrZero(v: number | undefined): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

const MYTHIC_MAGE_POOL = ALL_MAGE_IDS.filter((id) => MAGE_HERO_META[id].rarity === 5);
const EPIC_MAGE_POOL = ALL_MAGE_IDS.filter((id) => MAGE_HERO_META[id].rarity === 4);

export function rollSingleSummon(
  ctx: SummonMutableContext,
  forceEpicGuarantee: boolean,
): SummonRollItem {
  ctx.pity += 1;
  const mythicChance =
    ctx.pity >= HARD_PITY_CAP ? 1.0 : ctx.pity >= 36 ? 0.045 + (ctx.pity - 35) * 0.055 : 0.045;

  const u = Math.random();
  let rarity: 3 | 4 | 5 = 3;
  if (u < mythicChance) {
    rarity = 5;
  } else if (forceEpicGuarantee || u < mythicChance + 0.2) {
    rarity = 4;
  }

  const { banner, nextMages, nextPets, nextInventory, nextDiscovered } = ctx;

  if (rarity === 5) {
    ctx.pity = 0;
    ctx.hasEpicOrAboveInBatch = true;
    const isSparkFlip = Math.random() < 0.25;
    const mageWeight =
      banner.id === 'banner_archmages' ? 0.68 : banner.id === 'banner_relics' ? 0.32 : 0.52;

    if (Math.random() < mageWeight) {
      const upMages = banner.featuredMages.filter((id) => MAGE_HERO_META[id].rarity === 5);
      const pickedMageId =
        upMages.length > 0 && Math.random() < 0.75
          ? pickRandomFrom(upMages)
          : pickRandomFrom(MYTHIC_MAGE_POOL);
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
        subLabel = '重复转化 · 魂晶 +30';
      }
      const embersGranted = isNew ? 8 : 15;
      nextDiscovered.add(`mage:${pickedMageId}`);

      return {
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
      };
    }

    const pickedRelicId =
      banner.featuredRelics.length > 0 && Math.random() < 0.75
        ? pickRandomFrom(banner.featuredRelics)
        : pickRandomFrom(ALL_RELIC_GEAR_IDS);
    const rMeta = RELIC_GEAR_META[pickedRelicId];
    const isRateUp = banner.featuredRelics.includes(pickedRelicId);
    const alreadyOwned =
      ctx.equipped[rMeta.slot]?.relicId === pickedRelicId ||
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
    nextDiscovered.add(`relic_gear:${pickedRelicId}`);

    return {
      kind: 'relic_gear',
      id: pickedRelicId,
      name: rMeta.name,
      spritePath: rMeta.spritePath,
      rarity: 5,
      isNew: !alreadyOwned,
      isRateUp,
      isSparkFlip,
      embersGranted: 10,
      gearGranted: relicPiece,
      subLabel: rMeta.morphTitle,
    };
  }

  if (rarity === 4) {
    ctx.hasEpicOrAboveInBatch = true;
    const subRoll = Math.random();
    if (subRoll < 0.42) {
      const upEpics = banner.featuredMages.filter((id) => MAGE_HERO_META[id].rarity === 4);
      const pickedMageId =
        upEpics.length > 0 && Math.random() < 0.72
          ? pickRandomFrom(upEpics)
          : pickRandomFrom(EPIC_MAGE_POOL);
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
        subLabel = '重复转化 · 魂晶 +18';
      }
      nextDiscovered.add(`mage:${pickedMageId}`);

      return {
        kind: 'mage',
        id: pickedMageId,
        name: meta.name,
        spritePath: meta.spritePath,
        rarity: 4,
        isNew,
        isRateUp: banner.featuredMages.includes(pickedMageId),
        isSparkFlip: Math.random() < 0.14,
        shardsGranted,
        embersGranted: 4,
        subLabel,
      };
    }

    if (subRoll < 0.72) {
      const pickedPetId =
        banner.featuredPets.length > 0 && Math.random() < 0.7
          ? pickRandomFrom(banner.featuredPets)
          : pickRandomFrom(ALL_PET_IDS);
      const pMeta = PET_META[pickedPetId];
      const prevLv = nextPets[pickedPetId] ?? 0;
      const isNew = prevLv <= 0;
      const nextLv = prevLv <= 0 ? 1 : prevLv + 1;
      nextPets[pickedPetId] = nextLv;
      nextDiscovered.add(`pet:${pickedPetId}`);

      return {
        kind: 'pet',
        id: pickedPetId,
        name: pMeta.name,
        spritePath: pMeta.spritePath,
        rarity: 4,
        isNew,
        isRateUp: banner.featuredPets.includes(pickedPetId),
        isSparkFlip: false,
        petUpgradedTo: nextLv,
        embersGranted: 4,
        subLabel: isNew ? '新契约魔宠解锁' : `灵兽直升 Lv.${nextLv}`,
      };
    }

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
      ctx.bonusGoldFromFullBag += 260;
      ctx.bonusCrystalsFromFullBag += 5;
    }
    if (epicGear.setId) nextDiscovered.add(`gear_set:${epicGear.setId}`);
    const setShort = epicGear.setId ? GEAR_SET_META[epicGear.setId].shortName : '套装';

    return {
      kind: 'set_gear',
      id: epicGear.uid,
      name: GEAR_META[slot].name,
      spritePath: getGearIconPath(epicGear),
      rarity: 4,
      isNew: false,
      isRateUp: false,
      isSparkFlip: false,
      embersGranted: 3,
      gearGranted: epicGear,
      subLabel: addedToBag ? `${setShort}·史诗` : '满仓+5晶石',
    };
  }

  if (Math.random() < 0.55) {
    const targetMageId =
      banner.featuredMages.length > 0 && Math.random() < 0.65
        ? pickRandomFrom(banner.featuredMages)
        : pickRandomFrom(ALL_MAGE_IDS);
    const meta = MAGE_HERO_META[targetMageId];
    const cur = nextMages[targetMageId];
    const shardAmt = 5;
    nextMages[targetMageId] = { ...cur, shards: cur.shards + shardAmt };

    return {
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
    };
  }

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
    ctx.bonusGoldFromFullBag += 110;
    ctx.bonusCrystalsFromFullBag += 2;
  }
  if (rareGear.setId) nextDiscovered.add(`gear_set:${rareGear.setId}`);
  const setShort = rareGear.setId ? GEAR_SET_META[rareGear.setId].shortName : '套装';

  return {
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
  };
}

export function performSummonPull(
  save: PersistentSave,
  bannerId: SummonBannerId,
  count: 1 | 10,
): { result: SummonBatchResult; nextSave: PersistentSave } {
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
        result: {
          ok: false,
          rolls: [],
          scrollsSpent: 0,
          gemsSpent: 0,
          highestRarity: 3,
          hasMythicDrop: false,
        },
        nextSave: save,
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
        result: {
          ok: false,
          rolls: [],
          scrollsSpent: 0,
          gemsSpent: 0,
          highestRarity: 3,
          hasMythicDrop: false,
        },
        nextSave: save,
      };
    }
  }

  const ctx: SummonMutableContext = {
    banner,
    equipped: save.equipped,
    nextMages: {
      ...buildDefaultMagesRecord(),
      ...(save.mages ?? {}),
    },
    nextPets: { ...save.unlockedPets },
    nextInventory: [...save.inventory],
    nextDiscovered: new Set<string>(save.discoveredCodexIds ?? []),
    pity: save.pityCounter ?? 0,
    hasEpicOrAboveInBatch: false,
    bonusGoldFromFullBag: 0,
    bonusCrystalsFromFullBag: 0,
  };

  let embersGain = 0;
  let hasMythicDrop = false;
  let highestRarity: 3 | 4 | 5 = 3;
  const rolls: SummonRollItem[] = [];

  for (let i = 0; i < count; i += 1) {
    const forceEpicGuarantee = count === 10 && i === 9 && !ctx.hasEpicOrAboveInBatch;
    const roll = rollSingleSummon(ctx, forceEpicGuarantee);
    rolls.push(roll);
    embersGain += roll.embersGranted;
    if (roll.rarity > highestRarity) {
      highestRarity = roll.rarity;
    }
    if (roll.rarity === 5) {
      hasMythicDrop = true;
    }
  }

  const nextSave: PersistentSave = {
    ...save,
    gold: save.gold + ctx.bonusGoldFromFullBag,
    crystals: save.crystals + ctx.bonusCrystalsFromFullBag,
    wishScrolls: availScrolls - scrollsSpent,
    gems: save.gems - gemsSpent,
    astralEmbers: (save.astralEmbers ?? 0) + embersGain,
    pityCounter: ctx.pity,
    totalSummons: (save.totalSummons ?? 0) + count,
    mages: ctx.nextMages,
    unlockedPets: ctx.nextPets,
    inventory: ctx.nextInventory,
    discoveredCodexIds: Array.from(ctx.nextDiscovered),
  };

  return {
    result: {
      ok: true,
      rolls,
      scrollsSpent,
      gemsSpent,
      highestRarity,
      hasMythicDrop,
    },
    nextSave,
  };
}

export function exchangeEmberShopState(
  save: PersistentSave,
  shopItemId: string,
): { ok: boolean; label: string; nextSave: PersistentSave } {
  const item = EMBER_SHOP_ITEMS.find((it) => it.id === shopItemId);
  if (!item) return { ok: false, label: '商品不存在', nextSave: save };
  const curEmbers = save.astralEmbers ?? 0;
  if (curEmbers < item.costEmbers) {
    return { ok: false, label: '星辉余烬不足', nextSave: save };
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

  return { ok: true, label, nextSave };
}

export function selectMageState(
  save: PersistentSave,
  mageId: MageHeroId,
): { ok: boolean; nextSave: PersistentSave } {
  const mages = save.mages ?? buildDefaultMagesRecord();
  if (!mages[mageId]?.unlocked) return { ok: false, nextSave: save };
  return {
    ok: true,
    nextSave: {
      ...save,
      activeMageId: mageId,
    },
  };
}

export function unlockMageWithShardsState(
  save: PersistentSave,
  mageId: MageHeroId,
): { ok: boolean; label: string; changed: boolean; nextSave: PersistentSave } {
  const mages = { ...(save.mages ?? buildDefaultMagesRecord()) };
  const meta = MAGE_HERO_META[mageId];
  const cur = mages[mageId] ?? {
    id: mageId,
    unlocked: false,
    level: 1,
    stars: 1,
    shards: 0,
  };
  if (cur.unlocked) {
    return { ok: true, label: `${meta.name} 已在编队中`, changed: false, nextSave: save };
  }
  if (cur.shards < meta.unlockShards) {
    return {
      ok: false,
      label: `魂晶不足（需 ${meta.unlockShards} 枚，当前 ${cur.shards} 枚）`,
      changed: false,
      nextSave: save,
    };
  }

  mages[mageId] = {
    ...cur,
    unlocked: true,
    shards: cur.shards - meta.unlockShards,
  };
  const nextDiscovered = new Set(save.discoveredCodexIds ?? []);
  nextDiscovered.add(`mage:${mageId}`);

  return {
    ok: true,
    label: `成功唤醒出战法师【${meta.name}】！`,
    changed: true,
    nextSave: {
      ...save,
      activeMageId: mageId,
      mages,
      discoveredCodexIds: Array.from(nextDiscovered),
    },
  };
}

export function levelUpMageState(
  save: PersistentSave,
  mageId: MageHeroId,
  maxSteps: 1 | 5 = 1,
): {
  ok: boolean;
  newLevel: number;
  steps: number;
  goldSpent: number;
  crystalSpent: number;
  nextSave: PersistentSave;
} {
  const mages = { ...(save.mages ?? buildDefaultMagesRecord()) };
  const cur = mages[mageId];
  if (!cur?.unlocked || cur.level >= 60) {
    return {
      ok: false,
      newLevel: cur?.level ?? 1,
      steps: 0,
      goldSpent: 0,
      crystalSpent: 0,
      nextSave: save,
    };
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
    return {
      ok: false,
      newLevel: cur.level,
      steps: 0,
      goldSpent: 0,
      crystalSpent: 0,
      nextSave: save,
    };
  }

  mages[mageId] = { ...cur, level: lv };
  return {
    ok: true,
    newLevel: lv,
    steps,
    goldSpent,
    crystalSpent,
    nextSave: {
      ...save,
      gold: goldLeft,
      crystals: crystalsLeft,
      mages,
    },
  };
}

export function awakenMageStarState(
  save: PersistentSave,
  mageId: MageHeroId,
): { ok: boolean; newStars: number; nextSave: PersistentSave } {
  const mages = { ...(save.mages ?? buildDefaultMagesRecord()) };
  const cur = mages[mageId];
  if (!cur?.unlocked || cur.stars >= 5) {
    return { ok: false, newStars: cur?.stars ?? 1, nextSave: save };
  }
  const reqShards = MAGE_STAR_SHARD_COSTS[cur.stars as 1 | 2 | 3 | 4];
  if (cur.shards < reqShards) {
    return { ok: false, newStars: cur.stars, nextSave: save };
  }

  const nextStars = (cur.stars + 1) as 1 | 2 | 3 | 4 | 5;
  mages[mageId] = {
    ...cur,
    stars: nextStars,
    shards: cur.shards - reqShards,
  };
  return {
    ok: true,
    newStars: nextStars,
    nextSave: {
      ...save,
      mages,
    },
  };
}

export function selectPetState(
  save: PersistentSave,
  petId: PetId,
): { ok: boolean; changed: boolean; nextSave: PersistentSave } {
  if ((save.unlockedPets[petId] ?? 0) < 1) {
    return { ok: false, changed: false, nextSave: save };
  }
  if (save.activePetId === petId) {
    return { ok: true, changed: false, nextSave: save };
  }
  return {
    ok: true,
    changed: true,
    nextSave: {
      ...save,
      activePetId: petId,
    },
  };
}

export function unlockOrUpgradePetState(
  save: PersistentSave,
  petId: PetId,
): {
  ok: boolean;
  action: 'unlocked' | 'upgraded' | 'none';
  newLevel: number;
  nextSave: PersistentSave;
} {
  const meta = PET_META[petId];
  const curLv = save.unlockedPets[petId] ?? 0;

  if (curLv <= 0) {
    const gemCost = save.unlockedChapter >= meta.unlockChapter ? 0 : meta.unlockGems;
    if (save.gems < gemCost) {
      return { ok: false, action: 'none', newLevel: 0, nextSave: save };
    }
    const nextDiscovered = new Set(save.discoveredCodexIds ?? []);
    nextDiscovered.add(`pet:${petId}`);
    return {
      ok: true,
      action: 'unlocked',
      newLevel: 1,
      nextSave: {
        ...save,
        gems: save.gems - gemCost,
        activePetId: petId,
        unlockedPets: {
          ...save.unlockedPets,
          [petId]: 1,
        },
        discoveredCodexIds: Array.from(nextDiscovered),
      },
    };
  }

  const { costGold, costCrystals } = getPetUpgradeCost(curLv);
  if (save.gold < costGold || save.crystals < costCrystals) {
    return { ok: false, action: 'none', newLevel: curLv, nextSave: save };
  }

  const nextLv = curLv + 1;
  return {
    ok: true,
    action: 'upgraded',
    newLevel: nextLv,
    nextSave: {
      ...save,
      gold: save.gold - costGold,
      crystals: save.crystals - costCrystals,
      unlockedPets: {
        ...save.unlockedPets,
        [petId]: nextLv,
      },
    },
  };
}

export function upgradeTalentState(
  save: PersistentSave,
  nodeId: TalentNodeId,
): { ok: boolean; newLevel: number; nextSave: PersistentSave } {
  const meta = TALENT_META.find((t) => t.id === nodeId);
  const curLv = save.talents[nodeId] ?? 0;
  if (!meta || curLv >= meta.maxLevel) {
    return { ok: false, newLevel: curLv, nextSave: save };
  }

  const { costGold, costCrystals } = getTalentUpgradeCost(meta, lvOrZero(curLv));
  if (save.gold < costGold || save.crystals < costCrystals) {
    return { ok: false, newLevel: curLv, nextSave: save };
  }

  const nextLv = curLv + 1;
  return {
    ok: true,
    newLevel: nextLv,
    nextSave: {
      ...save,
      gold: save.gold - costGold,
      crystals: save.crystals - costCrystals,
      talents: {
        ...save.talents,
        [nodeId]: nextLv,
      },
    },
  };
}

export function unlockTalentKeystoneState(
  save: PersistentSave,
  keystoneId: TalentKeystoneId,
): { ok: boolean; label: string; changed: boolean; nextSave: PersistentSave } {
  const branch = TALENT_BRANCH_META.find((b) => b.keystoneId === keystoneId);
  if (!branch) {
    return { ok: false, label: '未知法则基石', changed: false, nextSave: save };
  }
  const unlocked = save.unlockedKeystones ?? [];
  if (unlocked.includes(keystoneId)) {
    return { ok: true, label: `${branch.keystoneName} 已激活`, changed: false, nextSave: save };
  }
  const branchLv = getBranchTotalLevels(save, branch.nodeIds);
  if (branchLv < branch.unlockTotalLevels) {
    return {
      ok: false,
      label: `需${branch.name}合计达到 Lv.${branch.unlockTotalLevels}（当前 Lv.${branchLv}）`,
      changed: false,
      nextSave: save,
    };
  }
  if (save.crystals < branch.unlockCrystals) {
    return {
      ok: false,
      label: `秘术晶石不足（需 ${branch.unlockCrystals} 颗）`,
      changed: false,
      nextSave: save,
    };
  }

  const nextDiscovered = new Set(save.discoveredCodexIds ?? []);
  nextDiscovered.add(`keystone:${keystoneId}`);
  return {
    ok: true,
    label: `法则基石【${branch.keystoneName}】已觉醒！`,
    changed: true,
    nextSave: {
      ...save,
      crystals: save.crystals - branch.unlockCrystals,
      unlockedKeystones: [...unlocked, keystoneId],
      discoveredCodexIds: Array.from(nextDiscovered),
    },
  };
}

export function collectDiscoveredIdsFromRun(save: PersistentSave, run: CombatRunState): string[] {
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

export function salvageUnsettledRunIntoSave(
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

export function computeBattleSettlement(
  save: PersistentSave,
  outcome: 'victory' | 'defeat',
  run: CombatRunState,
): { summary: SettlementSummary; nextSave: PersistentSave } {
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

    return { summary, nextSave };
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
  const canUpgradeAnyAfter = ALL_GEAR_SLOTS.some((slot) => {
    const piece = save.equipped[slot];
    return (
      piece.level < GEAR_TIER_MAX_LEVEL[piece.tier] &&
      previewNextGold >= getGearUpgradeCost(piece)
    );
  });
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

  return { summary, nextSave };
}

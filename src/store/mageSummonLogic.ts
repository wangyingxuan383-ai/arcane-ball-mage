import {
  ALL_PET_IDS,
  type DailyBountyDifficultyProfile,
  GEAR_META,
  PET_META,
  TALENT_META,
  computeDailyBountyDifficultyProfile,
  getChapterById,
  getChapterWaveChestReward,
  getGearIconPath,
} from '../core/catalog';
import { CODEX_ENTRY_MAP } from '../core/codexCatalog';
import {
  type CombatRunState,
  type DailyBountyPersistenceState,
  type DailyBountyTier,
  GEAR_TIER_MAX_LEVEL,
  type GearItemData,
  type GearSlotId,
  MAX_INVENTORY_CAPACITY,
  MAX_PARAGON_LEVEL,
  MAX_PET_LEVEL,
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
  type SummonBannerDef,
  TALENT_BRANCH_META,
  computeMageLevelUpCost,
  getDailyBountyByDayKey,
  getDailyBountyById,
  getDailySummonBanner,
  getLocalDayKey,
} from '../core/mageArsenalCatalog';
import {
  UNLOCK_CHAPTER,
  getUnlockedGearSlots,
  isGearUpgradeUnlocked,
  isPatrolUnlocked,
  isSummonBannerUnlocked,
} from './progressionGates';
import { bumpLifetimeStat, recordQuestProgress } from './questLogic';
import {
  FULL_BAG_MAX_SACRIFICE_TIER,
  insertGearDropIntoInventory,
  makeGearUid,
  rollScaledDropTier,
  rollSeededGearDrop,
} from './gearVaultLogic';
import {
  buildDefaultMagesRecord,
  drawGachaRandom,
  drawMetaRandom,
  enrichGearItemIfNeeded,
  normalizeGachaRngState,
  normalizeMetaRngState,
} from './savePersistence';
import {
  ALL_GEAR_SLOTS,
  DAILY_BOUNTY_REPEAT_REWARD_RATE,
  getBannerPity,
  withBannerPity,
  HARD_PITY_CAP,
  PATROL_MIN_CLAIM_MINUTES,
  QUICK_PATROL_DAILY_LIMIT,
  QUICK_PATROL_FREE_DAILY,
  QUICK_PATROL_GEM_COST,
  QUICK_PATROL_MINUTES,
  SINGLE_SUMMON_GEM_COST,
  SWEEP_DAILY_LIMIT,
  SWEEP_MIN_STARS,
  TWO_STAR_SWEEP_SCALE,
  SWEEP_FREE_DAILY,
  SWEEP_GEM_COST,
  computePatrolRewardPreview,
  computePatrolRewardsForMinutes,
  countMergeableTriplets,
  getBranchTotalLevels,
  getGearSmeltReward,
  getGearUpgradeCost,
  getParagonUpgradeCost,
  getPetUpgradeCost,
  getTalentUpgradeCost,
  isParagonUnlocked,
  isWaveMilestoneChestClaimable,
} from './storeSelectorsAndBadges';

export interface SettlementSummary {
  earnedStars: 1 | 2 | 3;
  bonusGold: number;
  bonusGems: number;
  bonusCrystals: number;
  bonusScrolls?: number;
  bonusEmbers?: number;
  mageShardsGained?: number;
  targetShardMageId?: MageHeroId;
  overflowEmbersGained?: number;
  droppedGear?: GearItemData;
  ascendCoresGained?: number;
  isFirstClear?: boolean;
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
  equipped: Record<GearSlotId, GearItemData | null>;
  unlockedGearSlots?: GearSlotId[];
  /** v7.1: furthest unlocked chapter, so the mixed banner never hands out not-yet-unlocked categories. */
  unlockedChapter?: number;
  nextMages: Record<MageHeroId, OwnedMageState>;
  nextPets: Record<PetId, number>;
  nextInventory: GearItemData[];
  nextDiscovered: Set<string>;
  pity: number;
  rngState?: number;
  gachaRngState?: number;
  hasEpicOrAboveInBatch: boolean;
  bonusGoldFromFullBag: number;
  bonusCrystalsFromFullBag: number;
  bonusAscendCoresFromFullBag?: number;
  pendingReforgeUid?: string;
}

function drawCtxRandom(ctx: SummonMutableContext): number {
  const holder = {
    gachaRngState: ctx.gachaRngState,
    metaRngState: ctx.rngState,
  };
  const u = drawGachaRandom(holder);
  ctx.gachaRngState = holder.gachaRngState;
  return u;
}

function pickSeededFrom<T>(ctx: SummonMutableContext, arr: readonly T[]): T {
  const u = drawCtxRandom(ctx);
  return arr[Math.floor(u * arr.length)]!;
}

function drawCtxEnrichSeed(ctx: SummonMutableContext): number {
  return Math.floor(drawCtxRandom(ctx) * 0x7fffffff) + 1;
}

function lvOrZero(v: number | undefined): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

export function getRemainingShardsForFiveStars(mage: OwnedMageState): number {
  if (mage.stars >= 5) {
    return 0;
  }
  const meta = MAGE_HERO_META[mage.id];
  let totalRequired = mage.unlocked ? 0 : (meta?.unlockShards ?? 0);
  for (let s = mage.stars; s < 5; s += 1) {
    totalRequired += MAGE_STAR_SHARD_COSTS[s as 1 | 2 | 3 | 4];
  }
  return Math.max(0, totalRequired - Math.max(0, mage.shards));
}

export function isMageAtFiveStarShardCap(mage: OwnedMageState): boolean {
  return mage.stars >= 5 || getRemainingShardsForFiveStars(mage) <= 0;
}

export function grantMageShardsWithOverflow(
  mages: Partial<Record<MageHeroId, OwnedMageState>>,
  targetId: MageHeroId,
  amount: number,
): {
  nextMages: Record<MageHeroId, OwnedMageState>;
  shardsAdded: number;
  overflowEmbers: number;
} {
  const fullMages: Record<MageHeroId, OwnedMageState> = {
    ...buildDefaultMagesRecord(),
    ...(mages as Record<MageHeroId, OwnedMageState>),
  };
  const safeAmount = Math.max(0, Math.floor(amount));
  const cur = fullMages[targetId] ?? buildDefaultMagesRecord()[targetId];

  if (cur.stars >= 5) {
    const preOverflow = Math.max(0, cur.shards);
    fullMages[targetId] = {
      ...cur,
      stars: 5,
      shards: 0,
    };
    return {
      nextMages: fullMages,
      shardsAdded: 0,
      overflowEmbers: preOverflow + safeAmount,
    };
  }

  const remainingCapacity = getRemainingShardsForFiveStars(cur);
  const shardsAdded = Math.min(safeAmount, remainingCapacity);
  const overflowEmbers = Math.max(0, safeAmount - shardsAdded);

  fullMages[targetId] = {
    ...cur,
    shards: Math.max(0, cur.shards) + shardsAdded,
  };

  return {
    nextMages: fullMages,
    shardsAdded,
    overflowEmbers,
  };
}

export function selectSmartMageShardRecipient(
  mages: Record<MageHeroId, OwnedMageState>,
  preferredMageId: MageHeroId,
  rngStateInput: number | undefined,
  unlockedChapter: number = TOTAL_CAMPAIGN_CHAPTERS,
): { targetMageId: MageHeroId; nextRngState: number } {
  let rng = normalizeMetaRngState(rngStateInput);
  const preferred = mages[preferredMageId];
  if (
    preferred &&
    !isMageAtFiveStarShardCap(preferred) &&
    (preferred.unlocked || (MAGE_HERO_META[preferredMageId]?.unlockChapter ?? 0) <= unlockedChapter)
  ) {
    return { targetMageId: preferredMageId, nextRngState: rng };
  }

  const unlockedNonMax = ALL_MAGE_IDS.filter(
    (id) => mages[id].unlocked && !isMageAtFiveStarShardCap(mages[id]),
  );
  if (unlockedNonMax.length > 0) {
    const draw = drawMetaRandom(rng);
    rng = draw.nextState;
    const picked = unlockedNonMax[Math.floor(draw.u * unlockedNonMax.length)]!;
    return { targetMageId: picked, nextRngState: rng };
  }

  const lockedNonMax = ALL_MAGE_IDS.filter(
    (id) =>
      !mages[id].unlocked &&
      !isMageAtFiveStarShardCap(mages[id]) &&
      (MAGE_HERO_META[id].unlockChapter ?? 0) <= unlockedChapter,
  );
  if (lockedNonMax.length > 0) {
    const draw = drawMetaRandom(rng);
    rng = draw.nextState;
    const picked = lockedNonMax[Math.floor(draw.u * lockedNonMax.length)]!;
    return { targetMageId: picked, nextRngState: rng };
  }

  return { targetMageId: preferredMageId, nextRngState: rng };
}

/**
 * v7.2: mages a summon may hand out right now — gated by the mage's `unlockChapter` unless the
 * player already owns them (so shards for an owned mage still flow).
 */
export function getSummonableMageIds(
  unlockedChapter: number,
  mages: Partial<Record<MageHeroId, OwnedMageState>>,
  rarity?: 4 | 5,
): MageHeroId[] {
  return ALL_MAGE_IDS.filter((id) => {
    const meta = MAGE_HERO_META[id];
    if (!meta || (rarity !== undefined && meta.rarity !== rarity)) return false;
    return unlockedChapter >= (meta.unlockChapter ?? 0) || Boolean(mages[id]?.unlocked);
  });
}

function rollMageReward(
  ctx: SummonMutableContext,
  rarity: 4 | 5,
  isSparkFlip: boolean,
): SummonRollItem {
  const { banner, nextDiscovered } = ctx;
  const chapter = ctx.unlockedChapter ?? TOTAL_CAMPAIGN_CHAPTERS;
  const gatedPool = getSummonableMageIds(chapter, ctx.nextMages, rarity);
  const basePool =
    gatedPool.length > 0
      ? gatedPool
      : ALL_MAGE_IDS.filter((id) => MAGE_HERO_META[id].rarity === rarity);
  const upPool = banner.featuredMages.filter((id) => basePool.includes(id));
  const pickedMageId =
    upPool.length > 0 && drawCtxRandom(ctx) < 0.75
      ? pickSeededFrom(ctx, upPool)
      : pickSeededFrom(ctx, basePool);
  const meta = MAGE_HERO_META[pickedMageId];
  const cur = ctx.nextMages[pickedMageId];
  const isRateUp = banner.featuredMages.includes(pickedMageId);
  const dupShards = rarity === 5 ? 30 : 18;
  let isNew = false;
  let shardsGranted: number | undefined;
  let subLabel = `${meta.schoolLabel} · 新法师入队`;
  let extraOverflowEmbers = 0;

  if (!cur.unlocked) {
    isNew = true;
    const maxNeededShards = getRemainingShardsForFiveStars({
      ...cur,
      unlocked: true,
      shards: 0,
    });
    const currentShards = Math.max(0, cur.shards);
    const clampedShards = Math.min(currentShards, maxNeededShards);
    extraOverflowEmbers = Math.max(0, currentShards - clampedShards);
    ctx.nextMages[pickedMageId] = {
      ...cur,
      unlocked: true,
      shards: clampedShards,
    };
    if (extraOverflowEmbers > 0) {
      subLabel = `${meta.schoolLabel} · 新法师入队 · 溢出余烬+${extraOverflowEmbers}`;
    }
  } else {
    const shardRes = grantMageShardsWithOverflow(ctx.nextMages, pickedMageId, dupShards);
    ctx.nextMages = shardRes.nextMages;
    shardsGranted = shardRes.shardsAdded;
    extraOverflowEmbers = shardRes.overflowEmbers;
    subLabel =
      shardRes.shardsAdded === 0
        ? `满星转化余烬+${shardRes.overflowEmbers}`
        : shardRes.overflowEmbers > 0
          ? `魂晶+${shardRes.shardsAdded}·余烬+${shardRes.overflowEmbers}`
          : `重复转化 · 魂晶 +${dupShards}`;
  }

  const baseEmbers = rarity === 5 ? (isNew ? 8 : 15) : 4;
  nextDiscovered.add(`mage:${pickedMageId}`);

  return {
    kind: 'mage',
    id: pickedMageId,
    name: meta.name,
    spritePath: meta.spritePath,
    rarity,
    isNew,
    isRateUp,
    isSparkFlip,
    shardsGranted,
    embersGranted: baseEmbers + extraOverflowEmbers,
    subLabel,
  };
}

function rollRelicReward(ctx: SummonMutableContext, isSparkFlip: boolean): SummonRollItem {
  const { banner, nextInventory, nextDiscovered } = ctx;
  const pickedRelicId =
    banner.featuredRelics.length > 0 && drawCtxRandom(ctx) < 0.75
      ? pickSeededFrom(ctx, banner.featuredRelics)
      : pickSeededFrom(ctx, ALL_RELIC_GEAR_IDS);
  const rMeta = RELIC_GEAR_META[pickedRelicId];
  const isRateUp = banner.featuredRelics.includes(pickedRelicId);
  const alreadyOwned =
    ctx.equipped[rMeta.slot]?.relicId === pickedRelicId ||
    nextInventory.some((g) => g.relicId === pickedRelicId);

  // v7.0: S-Relics drop at T3 Epic Purple (1 affix) and ascend via 3-in-1 S-Relic or 4x same-slot normal gear + mats
  const relicPiece = enrichGearItemIfNeeded(
    {
      uid: makeGearUid(`s_relic_${pickedRelicId}`),
      slot: rMeta.slot,
      tier: 3,
      level: 1,
      locked: true,
      relicId: pickedRelicId,
      setId: rMeta.defaultSetId,
    },
    drawCtxEnrichSeed(ctx),
  );

  let subLabel = `T3紫阶起步 · ${rMeta.morphTitle}`;
  let canFitRelic = nextInventory.length < MAX_INVENTORY_CAPACITY;
  while (nextInventory.length >= MAX_INVENTORY_CAPACITY) {
    let bestSacIdx = -1;
    for (let idx = 0; idx < nextInventory.length; idx += 1) {
      const p = nextInventory[idx]!;
      // v7.1: a summoned relic may only push out low-value bag pieces (T1/T2), never T3+ gear
      if (
        p.locked ||
        p.relicId ||
        p.tier > FULL_BAG_MAX_SACRIFICE_TIER ||
        (ctx.pendingReforgeUid !== undefined && p.uid === ctx.pendingReforgeUid)
      ) {
        continue;
      }
      if (bestSacIdx < 0) {
        bestSacIdx = idx;
      } else {
        const curBest = nextInventory[bestSacIdx]!;
        if (p.tier < curBest.tier || (p.tier === curBest.tier && p.level < curBest.level)) {
          bestSacIdx = idx;
        }
      }
    }
    if (bestSacIdx < 0) {
      canFitRelic = false;
      break;
    }
    const sacrificed = nextInventory.splice(bestSacIdx, 1)[0]!;
    const rw = getGearSmeltReward(sacrificed);
    ctx.bonusGoldFromFullBag += rw.gold;
    ctx.bonusCrystalsFromFullBag += rw.crystals;
    canFitRelic = nextInventory.length < MAX_INVENTORY_CAPACITY;
  }

  if (canFitRelic) {
    nextInventory.unshift(relicPiece);
  } else {
    ctx.bonusGoldFromFullBag += 1200;
    ctx.bonusCrystalsFromFullBag += 8;
    ctx.bonusAscendCoresFromFullBag = (ctx.bonusAscendCoresFromFullBag ?? 0) + 1;
    subLabel = '满仓转化 · 升阶星核+1';
  }
  nextDiscovered.add(`relic_gear:${pickedRelicId}`);
  if (relicPiece.setId) {
    nextDiscovered.add(`gear_set:${relicPiece.setId}`);
  }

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
    ...(canFitRelic ? { gearGranted: relicPiece } : {}),
    subLabel,
  };
}

/**
 * v7.2: pets a pull of this rarity may hand out — the pet's own chapter must be reached (or it is
 * already owned), and the pet's rarity must match the pull tier. Previously any of the 4 pets could
 * drop as soon as the global pet gate (Ch.6) opened, including the Ch.16 gold slime.
 */
export function getSummonablePetIds(
  unlockedChapter: number,
  ownedPets: Partial<Record<PetId, number>>,
  rarity: 4 | 5,
): PetId[] {
  return ALL_PET_IDS.filter((id) => {
    const meta = PET_META[id];
    if (!meta || meta.rarity !== rarity) return false;
    return unlockedChapter >= meta.unlockChapter || (ownedPets[id] ?? 0) > 0;
  });
}

/** Pet roll, or a same-rarity mage when no pet of that rarity is summonable yet. */
function rollPetOrMageReward(
  ctx: SummonMutableContext,
  rarity: 4 | 5,
  levelsToAdd: 1 | 2,
  isSparkFlip: boolean,
): SummonRollItem {
  const chapter = ctx.unlockedChapter ?? TOTAL_CAMPAIGN_CHAPTERS;
  let pool = getSummonablePetIds(chapter, ctx.nextPets, rarity);
  if (pool.length === 0 && ctx.banner.id === 'banner_sanctuary' && rarity === 5) {
    pool = getSummonablePetIds(chapter, ctx.nextPets, 4);
  }
  if (pool.length === 0) return rollMageReward(ctx, rarity, isSparkFlip);
  return rollPetReward(ctx, rarity, levelsToAdd, isSparkFlip, pool);
}

function rollPetReward(
  ctx: SummonMutableContext,
  rarity: 4 | 5,
  levelsToAdd: 1 | 2,
  isSparkFlip: boolean,
  pool: readonly PetId[],
): SummonRollItem {
  const { banner, nextPets, nextDiscovered } = ctx;
  const featured = banner.featuredPets.filter((id) => pool.includes(id));
  const pickedPetId =
    featured.length > 0 && drawCtxRandom(ctx) < 0.75
      ? pickSeededFrom(ctx, featured)
      : pickSeededFrom(ctx, pool);
  const pMeta = PET_META[pickedPetId];
  const prevLv = nextPets[pickedPetId] ?? 0;
  const isNew = prevLv <= 0;
  const rawNextLv = prevLv + levelsToAdd;
  const nextLv = Math.min(MAX_PET_LEVEL, rawNextLv);
  const overflowLevels = Math.max(0, rawNextLv - MAX_PET_LEVEL);
  nextPets[pickedPetId] = nextLv;
  nextDiscovered.add(`pet:${pickedPetId}`);

  const baseEmbers = rarity === 5 ? 8 : 4;
  const overflowEmbers = overflowLevels * 12;
  const subLabel = isNew
    ? levelsToAdd >= 2
      ? `圣兽契约觉醒 · 直升 Lv.${nextLv}`
      : '新契约魔宠解锁'
    : overflowLevels > 0 && nextLv === prevLv
      ? `满级转化余烬+${overflowEmbers}`
      : overflowLevels > 0
        ? `灵兽满级 Lv.${nextLv} · 溢出余烬+${overflowEmbers}`
        : `灵兽突破 +${levelsToAdd}级 → Lv.${nextLv}`;

  return {
    kind: 'pet',
    id: pickedPetId,
    name: rarity === 5 ? `${pMeta.name}·圣兽契约` : pMeta.name,
    spritePath: pMeta.spritePath,
    rarity,
    isNew,
    isRateUp: banner.featuredPets.includes(pickedPetId),
    isSparkFlip,
    petUpgradedTo: nextLv,
    embersGranted: baseEmbers + overflowEmbers,
    subLabel,
  };
}

function rollSetGearReward(
  ctx: SummonMutableContext,
  tier: 2 | 3,
  rarity: 3 | 4,
): SummonRollItem {
  const { banner, nextDiscovered } = ctx;
  const slotPool =
    banner.id === 'banner_relics'
      ? ALL_GEAR_SLOTS
      : ctx.unlockedGearSlots && ctx.unlockedGearSlots.length > 0
        ? ctx.unlockedGearSlots
        : ALL_GEAR_SLOTS;
  const slot = pickSeededFrom(ctx, slotPool);
  const featuredSets = banner.featuredSets ?? [];
  const chosenSetId =
    featuredSets.length > 0 && drawCtxRandom(ctx) < 0.65
      ? pickSeededFrom(ctx, featuredSets)
      : undefined;

  const gear = enrichGearItemIfNeeded(
    {
      uid: makeGearUid(`summon_t${tier}_${slot}`),
      slot,
      tier,
      level: 1,
      ...(chosenSetId ? { setId: chosenSetId } : {}),
    },
    drawCtxEnrichSeed(ctx),
  );
  const ins = insertGearDropIntoInventory(
    ctx.nextInventory,
    gear,
    true,
    ctx.pendingReforgeUid,
  );
  ctx.nextInventory = ins.nextInventory;
  ctx.bonusGoldFromFullBag += ins.smeltGold;
  ctx.bonusCrystalsFromFullBag += ins.smeltCrystals;
  const addedToBag = ins.addedToBag;
  if (gear.setId) nextDiscovered.add(`gear_set:${gear.setId}`);
  const setShort = gear.setId ? GEAR_SET_META[gear.setId].shortName : '套装';
  const isRateUp = Boolean(gear.setId && featuredSets.includes(gear.setId));

  return {
    kind: 'set_gear',
    id: gear.uid,
    name: GEAR_META[slot].name,
    spritePath: getGearIconPath(gear),
    rarity,
    isNew: false,
    isRateUp,
    isSparkFlip: false,
    embersGranted: rarity === 4 ? 3 : 1,
    ...(addedToBag ? { gearGranted: gear } : {}),
    subLabel: addedToBag
      ? `${setShort}·${tier >= 3 ? '史诗T3' : '稀有T2'}`
      : `满仓+${ins.smeltCrystals}晶石`,
  };
}

function rollMageShardReward(
  ctx: SummonMutableContext,
  shardAmt: number,
  bonusCrystal = 0,
): SummonRollItem {
  const { banner } = ctx;
  const shardPool = getSummonableMageIds(
    ctx.unlockedChapter ?? TOTAL_CAMPAIGN_CHAPTERS,
    ctx.nextMages,
  );
  const featuredShardPool = banner.featuredMages.filter((id) => shardPool.includes(id));
  const targetMageId =
    featuredShardPool.length > 0 && drawCtxRandom(ctx) < 0.65
      ? pickSeededFrom(ctx, featuredShardPool)
      : pickSeededFrom(ctx, shardPool.length > 0 ? shardPool : ALL_MAGE_IDS);
  const meta = MAGE_HERO_META[targetMageId];
  const shardRes = grantMageShardsWithOverflow(ctx.nextMages, targetMageId, shardAmt);
  ctx.nextMages = shardRes.nextMages;
  if (bonusCrystal > 0) {
    ctx.bonusCrystalsFromFullBag += bonusCrystal;
  }
  const updatedMage = ctx.nextMages[targetMageId];

  const baseSub =
    shardRes.shardsAdded === 0
      ? `满星转化余烬+${shardRes.overflowEmbers}`
      : `当前 ${updatedMage.shards}/${
          updatedMage.unlocked
            ? updatedMage.stars < 5
              ? MAGE_STAR_SHARD_COSTS[updatedMage.stars as 1 | 2 | 3 | 4]
              : 'MAX'
            : meta.unlockShards
        }`;
  const subLabel = bonusCrystal > 0 ? `${baseSub} · 晶石+${bonusCrystal}` : baseSub;

  return {
    kind: 'mage',
    id: `shard_${targetMageId}`,
    name: `${meta.shortName}魂晶 ×${shardAmt}`,
    spritePath: meta.spritePath,
    rarity: 3,
    isNew: false,
    isRateUp: banner.featuredMages.includes(targetMageId),
    isSparkFlip: false,
    shardsGranted: shardRes.shardsAdded,
    embersGranted: 1 + shardRes.overflowEmbers,
    subLabel,
  };
}

/** Pull number starts at 1 after the last ★5 in this banner. */
export function getSummonMythicChance(pullNumber: number): number {
  if (pullNumber >= HARD_PITY_CAP) return 1;
  return 0.045 + Math.max(0, pullNumber - 35) * 0.055;
}

export function rollSingleSummon(
  ctx: SummonMutableContext,
  forceEpicGuarantee: boolean,
): SummonRollItem {
  ctx.pity += 1;
  const mythicChance = getSummonMythicChance(ctx.pity);

  const u = drawCtxRandom(ctx);
  let rarity: 3 | 4 | 5 = 3;
  if (u < mythicChance) {
    rarity = 5;
  } else if (forceEpicGuarantee || u < mythicChance + 0.2) {
    rarity = 4;
  }

  const { banner } = ctx;

  if (rarity === 5) {
    ctx.pity = 0;
    ctx.hasEpicOrAboveInBatch = true;
    const isSparkFlip = drawCtxRandom(ctx) < 0.25;

    if (banner.id === 'banner_archmages') {
      return rollMageReward(ctx, 5, isSparkFlip);
    }
    if (banner.id === 'banner_relics') {
      return rollRelicReward(ctx, isSparkFlip);
    }
    if (banner.id === 'banner_sanctuary') {
      return drawCtxRandom(ctx) < 0.75
        ? rollPetOrMageReward(ctx, 5, 2, isSparkFlip)
        : rollMageReward(ctx, 5, isSparkFlip);
    }
    // banner_mixed: all 3 archetypes with daily UP rotation; categories whose system isn't unlocked
    // yet by chapter (relics Ch.8, pets Ch.6) fall back to a mage so gacha can't skip progression gates
    const mixRoll = drawCtxRandom(ctx);
    if (mixRoll < 0.42) return rollMageReward(ctx, 5, isSparkFlip);
    if (mixRoll < 0.8) {
      return mixedBannerAllowsRelics(ctx)
        ? rollRelicReward(ctx, isSparkFlip)
        : rollMageReward(ctx, 5, isSparkFlip);
    }
    return mixedBannerAllowsPets(ctx)
      ? rollPetOrMageReward(ctx, 5, 2, isSparkFlip)
      : rollMageReward(ctx, 5, isSparkFlip);
  }

  if (rarity === 4) {
    ctx.hasEpicOrAboveInBatch = true;
    const isSparkFlip = drawCtxRandom(ctx) < 0.14;

    if (banner.id === 'banner_archmages') {
      return rollMageReward(ctx, 4, isSparkFlip);
    }
    if (banner.id === 'banner_relics') {
      return rollSetGearReward(ctx, 3, 4);
    }
    if (banner.id === 'banner_sanctuary') {
      return drawCtxRandom(ctx) < 0.75
        ? rollPetOrMageReward(ctx, 4, 1, isSparkFlip)
        : rollMageReward(ctx, 4, isSparkFlip);
    }
    // banner_mixed
    const mixRoll = drawCtxRandom(ctx);
    if (mixRoll < 0.35) return rollMageReward(ctx, 4, isSparkFlip);
    if (mixRoll < 0.7) {
      return mixedBannerAllowsPets(ctx)
        ? rollPetOrMageReward(ctx, 4, 1, isSparkFlip)
        : rollMageReward(ctx, 4, isSparkFlip);
    }
    return rollSetGearReward(ctx, 3, 4);
  }

  // rarity === 3
  if (banner.id === 'banner_archmages') {
    return rollMageShardReward(ctx, 6);
  }
  if (banner.id === 'banner_relics') {
    return rollSetGearReward(ctx, 2, 3);
  }
  if (banner.id === 'banner_sanctuary') {
    return rollMageShardReward(ctx, 5, 1);
  }
  // banner_mixed
  return drawCtxRandom(ctx) < 0.5
    ? rollMageShardReward(ctx, 5)
    : rollSetGearReward(ctx, 2, 3);
}

function mixedBannerAllowsRelics(ctx: SummonMutableContext): boolean {
  return (ctx.unlockedChapter ?? TOTAL_CAMPAIGN_CHAPTERS) >= UNLOCK_CHAPTER.summonRelics;
}

function mixedBannerAllowsPets(ctx: SummonMutableContext): boolean {
  return (ctx.unlockedChapter ?? TOTAL_CAMPAIGN_CHAPTERS) >= UNLOCK_CHAPTER.pets;
}

export function performSummonPull(
  save: PersistentSave,
  bannerId: SummonBannerId,
  count: 1 | 10,
  dayKey?: string,
): { result: SummonBatchResult; nextSave: PersistentSave } {
  if (!isSummonBannerUnlocked(save, bannerId)) {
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

  const banner = getDailySummonBanner(
    bannerId,
    dayKey ?? getLocalDayKey(),
    save.unlockedChapter ?? 1,
  );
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
    unlockedGearSlots: getUnlockedGearSlots(save),
    unlockedChapter: save.unlockedChapter ?? 1,
    nextMages: {
      ...buildDefaultMagesRecord(),
      ...(save.mages ?? {}),
    },
    nextPets: { ...save.unlockedPets },
    nextInventory: [...save.inventory],
    nextDiscovered: new Set<string>(save.discoveredCodexIds ?? []),
    pity: getBannerPity(save, bannerId),
    rngState: normalizeMetaRngState(save.metaRngState),
    gachaRngState: normalizeGachaRngState(save.gachaRngState, save.metaRngState),
    hasEpicOrAboveInBatch: false,
    bonusGoldFromFullBag: 0,
    bonusCrystalsFromFullBag: 0,
    bonusAscendCoresFromFullBag: 0,
    pendingReforgeUid: save.pendingReforgePreview?.targetUid,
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

  const nextActivePetId: PetId | null =
    save.activePetId !== null && (ctx.nextPets[save.activePetId] ?? 0) >= 1
      ? save.activePetId
      : (ALL_PET_IDS.find((pid) => (ctx.nextPets[pid] ?? 0) >= 1) ?? null);

  const nextSave: PersistentSave = {
    ...save,
    gachaRngState: normalizeGachaRngState(ctx.gachaRngState, save.metaRngState),
    gold: save.gold + ctx.bonusGoldFromFullBag,
    crystals: save.crystals + ctx.bonusCrystalsFromFullBag,
    relicAscendCores: (save.relicAscendCores ?? 0) + (ctx.bonusAscendCoresFromFullBag ?? 0),
    wishScrolls: availScrolls - scrollsSpent,
    gems: save.gems - gemsSpent,
    astralEmbers: (save.astralEmbers ?? 0) + embersGain,
    pityCounter: ctx.pity,
    pityByBanner: withBannerPity(save, bannerId, ctx.pity),
    totalSummons: (save.totalSummons ?? 0) + count,
    mages: ctx.nextMages,
    activePetId: nextActivePetId,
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

export const performSummonPullState = performSummonPull;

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
  } else if (item.rewardKind === 'ascend_core') {
    nextSave = {
      ...nextSave,
      relicAscendCores: (save.relicAscendCores ?? 0) + item.amount,
    };
    label = `兑换成功：神装升阶神石 +${item.amount}`;
  } else if (item.rewardKind === 'mage_shards' && item.targetMageId) {
    const baseMages = { ...buildDefaultMagesRecord(), ...(save.mages ?? {}) };
    const curMage = baseMages[item.targetMageId];
    const meta = MAGE_HERO_META[item.targetMageId];
    if (isMageAtFiveStarShardCap(curMage)) {
      return {
        ok: false,
        label: `${meta.shortName}已集齐★5满星所需全部魂晶`,
        nextSave: save,
      };
    }
    const shardRes = grantMageShardsWithOverflow(baseMages, item.targetMageId, item.amount);
    nextSave = {
      ...nextSave,
      mages: shardRes.nextMages,
      astralEmbers: (nextSave.astralEmbers ?? 0) + shardRes.overflowEmbers,
    };
    label =
      shardRes.overflowEmbers > 0
        ? `兑换成功：${meta.shortName}魂晶 +${shardRes.shardsAdded}（溢出返还余烬 +${shardRes.overflowEmbers}）`
        : `兑换成功：${meta.shortName}魂晶 +${shardRes.shardsAdded}`;
  } else if (item.rewardKind === 'relic_random') {
    if ((save.unlockedChapter ?? 1) < UNLOCK_CHAPTER.summonRelics) {
      return {
        ok: false,
        label: `传世神装将于第 ${UNLOCK_CHAPTER.summonRelics} 章解锁`,
        nextSave: save,
      };
    }
    const pendingReforgeUid = save.pendingReforgePreview?.targetUid;
    const workingInventory = [...save.inventory];
    let smeltGold = 0;
    let smeltCrystals = 0;
    if (workingInventory.length >= MAX_INVENTORY_CAPACITY) {
      if (!save.autoSmeltTier1WhenFull) {
        return {
          ok: false,
          label: '装备背包已满，请先熔炼清理空位',
          nextSave: save,
        };
      }
      const sacIdx = workingInventory.findIndex(
        (it) => !it.locked && !it.relicId && it.uid !== pendingReforgeUid && it.tier === 1,
      );
      if (sacIdx < 0) {
        return {
          ok: false,
          label: '装备背包已满且无1阶普通装备可自动熔炼',
          nextSave: save,
        };
      }
      const sacrificed = workingInventory.splice(sacIdx, 1)[0]!;
      const rw = getGearSmeltReward(sacrificed);
      smeltGold += rw.gold;
      smeltCrystals += rw.crystals;
    }

    let rng = normalizeMetaRngState(save.metaRngState);
    const relicDraw = drawMetaRandom(rng);
    rng = relicDraw.nextState;
    const relicId = ALL_RELIC_GEAR_IDS[Math.floor(relicDraw.u * ALL_RELIC_GEAR_IDS.length)]!;

    const seedDraw = drawMetaRandom(rng);
    rng = seedDraw.nextState;
    const enrichSeed = Math.floor(seedDraw.u * 0x7fffffff) + 1;

    const rMeta = RELIC_GEAR_META[relicId];
    const piece = enrichGearItemIfNeeded(
      {
        uid: makeGearUid(`ember_relic_${relicId}`),
        slot: rMeta.slot,
        tier: 3,
        level: 1,
        locked: true,
        relicId,
        setId: rMeta.defaultSetId,
      },
      enrichSeed,
    );
    nextDiscovered.add(`relic_gear:${relicId}`);
    if (piece.setId) {
      nextDiscovered.add(`gear_set:${piece.setId}`);
    }
    nextSave = {
      ...nextSave,
      metaRngState: rng,
      gold: save.gold + smeltGold,
      crystals: save.crystals + smeltCrystals,
      inventory: [piece, ...workingInventory],
      discoveredCodexIds: Array.from(nextDiscovered),
    };
    label = `开启圣匣获得【${rMeta.name}】(T3紫阶)！已放入装备阁`;
  }

  return { ok: true, label, nextSave };
}

export const exchangeEmberShopItemState = exchangeEmberShopState;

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
  const remainingShards = cur.shards - reqShards;
  const overflowEmbers = nextStars === 5 ? Math.max(0, remainingShards) : 0;

  mages[mageId] = {
    ...cur,
    stars: nextStars,
    shards: nextStars === 5 ? 0 : remainingShards,
  };
  return {
    ok: true,
    newStars: nextStars,
    nextSave: {
      ...save,
      mages,
      astralEmbers: (save.astralEmbers ?? 0) + overflowEmbers,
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

  if (curLv >= MAX_PET_LEVEL) {
    return { ok: false, action: 'none', newLevel: curLv, nextSave: save };
  }

  const { costGold, costCrystals } = getPetUpgradeCost(curLv);
  if (save.gold < costGold || save.crystals < costCrystals) {
    return { ok: false, action: 'none', newLevel: curLv, nextSave: save };
  }

  const nextLv = Math.min(MAX_PET_LEVEL, curLv + 1);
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

export function upgradeParagonState(
  save: PersistentSave,
  maxSteps = 1,
): {
  ok: boolean;
  newLevel: number;
  steps: number;
  costGold: number;
  costCrystals: number;
  nextSave: PersistentSave;
} {
  const curLv = Math.max(0, Math.min(MAX_PARAGON_LEVEL, Math.floor(save.paragonLevel ?? 0)));
  const firstCost = getParagonUpgradeCost(curLv);

  if (!isParagonUnlocked(save) || curLv >= MAX_PARAGON_LEVEL) {
    return {
      ok: false,
      newLevel: curLv,
      steps: 0,
      costGold: firstCost.costGold,
      costCrystals: firstCost.costCrystals,
      nextSave: save,
    };
  }

  const stepCap = Math.max(1, Math.min(10, Math.floor(maxSteps)));
  let lv = curLv;
  let goldLeft = save.gold;
  let crystalsLeft = save.crystals;
  let totalGold = 0;
  let totalCrystals = 0;
  let steps = 0;

  for (let i = 0; i < stepCap && lv < MAX_PARAGON_LEVEL; i += 1) {
    const cost = getParagonUpgradeCost(lv);
    if (goldLeft < cost.costGold || crystalsLeft < cost.costCrystals) {
      break;
    }
    goldLeft -= cost.costGold;
    crystalsLeft -= cost.costCrystals;
    totalGold += cost.costGold;
    totalCrystals += cost.costCrystals;
    lv += 1;
    steps += 1;
  }

  if (steps === 0) {
    return {
      ok: false,
      newLevel: curLv,
      steps: 0,
      costGold: firstCost.costGold,
      costCrystals: firstCost.costCrystals,
      nextSave: save,
    };
  }

  return {
    ok: true,
    newLevel: lv,
    steps,
    costGold: totalGold,
    costCrystals: totalCrystals,
    nextSave: {
      ...save,
      gold: goldLeft,
      crystals: crystalsLeft,
      paragonLevel: lv,
    },
  };
}

export function claimWaveMilestoneChestState(
  save: PersistentSave,
  chapterId: number,
  slot: 1 | 2 | 3,
): {
  ok: boolean;
  reward: { gold: number; gems: number; crystals: number; wishScrolls: number } | null;
  nextSave: PersistentSave;
} {
  if (!isWaveMilestoneChestClaimable(save, chapterId, slot)) {
    return { ok: false, reward: null, nextSave: save };
  }

  const reward = getChapterWaveChestReward(chapterId, slot);
  const existingForChapter = save.claimedWaveChests?.[chapterId] ?? [];
  const nextForChapter = Array.from(new Set([...existingForChapter, slot])).sort(
    (a, b) => a - b,
  );

  return {
    ok: true,
    reward,
    nextSave: {
      ...save,
      gold: save.gold + reward.gold,
      gems: save.gems + reward.gems,
      crystals: save.crystals + reward.crystals,
      wishScrolls: (save.wishScrolls ?? 0) + reward.wishScrolls,
      claimedWaveChests: {
        ...(save.claimedWaveChests ?? {}),
        [chapterId]: nextForChapter,
      },
    },
  };
}

export function claimOfflinePatrolState(
  save: PersistentSave,
  nowMs?: number,
): {
  ok: boolean;
  elapsedMinutes: number;
  goldGained: number;
  crystalsGained: number;
  gearsDropped: GearItemData[];
  nextSave: PersistentSave;
} {
  const now = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  const preview = computePatrolRewardPreview(save, now);
  if (!isPatrolUnlocked(save) || preview.elapsedMinutes < PATROL_MIN_CLAIM_MINUTES) {
    return {
      ok: false,
      elapsedMinutes: preview.elapsedMinutes,
      goldGained: 0,
      crystalsGained: 0,
      gearsDropped: [],
      nextSave: save,
    };
  }

  const realmId = getChapterById(save.unlockedChapter).realmId;
  const unlockedSlots = getUnlockedGearSlots(save);
  let rng = normalizeMetaRngState(save.metaRngState);
  let workingInventory = [...save.inventory];
  const nextDiscovered = new Set<string>(save.discoveredCodexIds ?? []);
  const gearsDropped: GearItemData[] = [];
  let extraSmeltGold = 0;
  let extraSmeltCrystals = 0;

  for (let i = 0; i < preview.gearDropCount; i += 1) {
    const tierDraw = drawMetaRandom(rng);
    rng = tierDraw.nextState;
    const tier = rollScaledDropTier(realmId, tierDraw.u);
    const dropRes = rollSeededGearDrop(rng, tier, 'patrol', undefined, unlockedSlots);
    rng = dropRes.nextRngState;
    gearsDropped.push(dropRes.item);
    if (dropRes.item.setId) {
      nextDiscovered.add(`gear_set:${dropRes.item.setId}`);
    }
    const ins = insertGearDropIntoInventory(
      workingInventory,
      dropRes.item,
      Boolean(save.autoSmeltTier1WhenFull),
      save.pendingReforgePreview?.targetUid,
    );
    workingInventory = ins.nextInventory;
    extraSmeltGold += ins.smeltGold;
    extraSmeltCrystals += ins.smeltCrystals;
  }

  const goldGained = preview.gold + extraSmeltGold;
  const crystalsGained = preview.crystals + extraSmeltCrystals;

  const prevPatrol = save.patrolState ?? {
    lastClaimAtMs: now,
    quickPatrolDayKey: '',
    quickPatrolsUsed: 0,
  };

  return {
    ok: true,
    elapsedMinutes: preview.elapsedMinutes,
    goldGained,
    crystalsGained,
    gearsDropped,
    nextSave: {
      ...save,
      metaRngState: rng,
      gold: save.gold + goldGained,
      crystals: save.crystals + crystalsGained,
      inventory: workingInventory,
      discoveredCodexIds: Array.from(nextDiscovered),
      patrolState: {
        ...prevPatrol,
        lastClaimAtMs: now,
      },
    },
  };
}

export function claimQuickPatrolState(
  save: PersistentSave,
  nowMs?: number,
): {
  ok: boolean;
  costGems: number;
  goldGained: number;
  crystalsGained: number;
  gearsDropped: GearItemData[];
  nextSave: PersistentSave;
} {
  const now = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  const todayKey = getLocalDayKey(nowMs);
  const prevPatrol = save.patrolState ?? {
    lastClaimAtMs: now,
    quickPatrolDayKey: '',
    quickPatrolsUsed: 0,
  };
  const usedToday =
    prevPatrol.quickPatrolDayKey === todayKey ? Math.max(0, prevPatrol.quickPatrolsUsed) : 0;

  if (!isPatrolUnlocked(save) || usedToday >= QUICK_PATROL_DAILY_LIMIT) {
    return {
      ok: false,
      costGems: 0,
      goldGained: 0,
      crystalsGained: 0,
      gearsDropped: [],
      nextSave: save,
    };
  }

  const costGems = usedToday < QUICK_PATROL_FREE_DAILY ? 0 : QUICK_PATROL_GEM_COST;
  if (save.gems < costGems) {
    return {
      ok: false,
      costGems,
      goldGained: 0,
      crystalsGained: 0,
      gearsDropped: [],
      nextSave: save,
    };
  }

  const rewards = computePatrolRewardsForMinutes(save.unlockedChapter, QUICK_PATROL_MINUTES);
  const realmId = getChapterById(save.unlockedChapter).realmId;
  const unlockedSlots = getUnlockedGearSlots(save);
  let rng = normalizeMetaRngState(save.metaRngState);
  let workingInventory = [...save.inventory];
  const nextDiscovered = new Set<string>(save.discoveredCodexIds ?? []);
  const gearsDropped: GearItemData[] = [];
  let extraSmeltGold = 0;
  let extraSmeltCrystals = 0;

  for (let i = 0; i < rewards.gearDropCount; i += 1) {
    const tierDraw = drawMetaRandom(rng);
    rng = tierDraw.nextState;
    const tier = rollScaledDropTier(realmId, tierDraw.u);
    const dropRes = rollSeededGearDrop(rng, tier, 'qpatrol', undefined, unlockedSlots);
    rng = dropRes.nextRngState;
    gearsDropped.push(dropRes.item);
    if (dropRes.item.setId) {
      nextDiscovered.add(`gear_set:${dropRes.item.setId}`);
    }
    const ins = insertGearDropIntoInventory(
      workingInventory,
      dropRes.item,
      Boolean(save.autoSmeltTier1WhenFull),
      save.pendingReforgePreview?.targetUid,
    );
    workingInventory = ins.nextInventory;
    extraSmeltGold += ins.smeltGold;
    extraSmeltCrystals += ins.smeltCrystals;
  }

  const goldGained = rewards.gold + extraSmeltGold;
  const crystalsGained = rewards.crystals + extraSmeltCrystals;

  return {
    ok: true,
    costGems,
    goldGained,
    crystalsGained,
    gearsDropped,
    nextSave: {
      ...save,
      metaRngState: rng,
      gems: save.gems - costGems,
      gold: save.gold + goldGained,
      crystals: save.crystals + crystalsGained,
      inventory: workingInventory,
      discoveredCodexIds: Array.from(nextDiscovered),
      patrolState: {
        lastClaimAtMs: prevPatrol.lastClaimAtMs,
        quickPatrolDayKey: todayKey,
        quickPatrolsUsed: usedToday + 1,
      },
    },
  };
}

export function sweepChapterState(
  save: PersistentSave,
  chapterId: number,
  nowMs?: number,
): {
  ok: boolean;
  goldGained: number;
  shardsGained: number;
  targetMageId: MageHeroId;
  gearDropped: GearItemData | null;
  costGems: number;
  overflowEmbersGained: number;
  nextSave: PersistentSave;
} {
  const defaultMage: MageHeroId = save.activeMageId ?? 'arcane_apprentice';
  if (
    !Number.isInteger(chapterId) ||
    chapterId < 1 ||
    chapterId > TOTAL_CAMPAIGN_CHAPTERS ||
    chapterId > save.unlockedChapter ||
    (save.chapterStars[chapterId] ?? 0) < SWEEP_MIN_STARS
  ) {
    return {
      ok: false,
      goldGained: 0,
      shardsGained: 0,
      targetMageId: defaultMage,
      gearDropped: null,
      costGems: 0,
      overflowEmbersGained: 0,
      nextSave: save,
    };
  }

  const todayKey = getLocalDayKey(nowMs);
  const sweepsUsed =
    save.sweepState?.dayKey === todayKey ? Math.max(0, save.sweepState?.sweepsUsed ?? 0) : 0;
  if (sweepsUsed >= SWEEP_DAILY_LIMIT) {
    return {
      ok: false,
      goldGained: 0,
      shardsGained: 0,
      targetMageId: defaultMage,
      gearDropped: null,
      costGems: 0,
      overflowEmbersGained: 0,
      nextSave: save,
    };
  }

  const costGems = sweepsUsed < SWEEP_FREE_DAILY ? 0 : SWEEP_GEM_COST;
  if (save.gems < costGems) {
    return {
      ok: false,
      goldGained: 0,
      shardsGained: 0,
      targetMageId: defaultMage,
      gearDropped: null,
      costGems,
      overflowEmbersGained: 0,
      nextSave: save,
    };
  }

  const chapterCfg = getChapterById(chapterId);
  let rng = normalizeMetaRngState(save.metaRngState);

  const baseMages: Record<MageHeroId, OwnedMageState> = {
    ...buildDefaultMagesRecord(),
    ...(save.mages as Record<MageHeroId, OwnedMageState> | undefined),
  };
  const recipientRes = selectSmartMageShardRecipient(
    baseMages,
    defaultMage,
    rng,
    save.unlockedChapter,
  );
  rng = recipientRes.nextRngState;
  const targetMageId = recipientRes.targetMageId;

  // v7.1: ★★ chapters can be swept too, at 60% of the ★★★ rewards (gear drops 60% of the time)
  const sweepScale = (save.chapterStars[chapterId] ?? 0) >= 3 ? 1 : TWO_STAR_SWEEP_SCALE;
  const rawShards = Math.max(
    1,
    Math.round((4 + Math.min(6, Math.floor(chapterId / 4))) * sweepScale),
  );
  const shardRes = grantMageShardsWithOverflow(baseMages, targetMageId, rawShards);

  let gearRolls = true;
  if (sweepScale < 1) {
    const gearChance = drawMetaRandom(rng);
    rng = gearChance.nextState;
    gearRolls = gearChance.u < TWO_STAR_SWEEP_SCALE;
  }

  const tierDraw = drawMetaRandom(rng);
  rng = tierDraw.nextState;
  const dropTier = rollScaledDropTier(chapterCfg.realmId, tierDraw.u);
  const dropRes = rollSeededGearDrop(
    rng,
    dropTier,
    `sweep_ch${chapterId}`,
    undefined,
    getUnlockedGearSlots(save),
  );
  rng = dropRes.nextRngState;
  const gearDropped = dropRes.item;

  const nextDiscovered = new Set<string>(save.discoveredCodexIds ?? []);
  if (gearDropped.setId) {
    nextDiscovered.add(`gear_set:${gearDropped.setId}`);
  }

  const ins = gearRolls
    ? insertGearDropIntoInventory(
        save.inventory,
        gearDropped,
        Boolean(save.autoSmeltTier1WhenFull),
        save.pendingReforgePreview?.targetUid,
      )
    : { nextInventory: save.inventory, smeltGold: 0, smeltCrystals: 0 };

  const fortuneMult = 1 + (save.talents?.fortune ?? 0) * 0.06;
  const repeatClearGold = Math.round((180 + chapterId * 90) * 0.45);
  const waveLootGold = Math.round((130 + chapterId * 36) * fortuneMult);
  const goldGained =
    Math.round((repeatClearGold + waveLootGold) * sweepScale) + ins.smeltGold;

  return {
    ok: true,
    goldGained,
    shardsGained: shardRes.shardsAdded,
    targetMageId,
    gearDropped: gearRolls ? gearDropped : null,
    costGems,
    overflowEmbersGained: shardRes.overflowEmbers,
    nextSave: {
      ...save,
      metaRngState: rng,
      gems: save.gems - costGems,
      gold: save.gold + goldGained,
      crystals: save.crystals + ins.smeltCrystals,
      astralEmbers: (save.astralEmbers ?? 0) + shardRes.overflowEmbers,
      mages: shardRes.nextMages,
      inventory: ins.nextInventory,
      discoveredCodexIds: Array.from(nextDiscovered),
      sweepState: {
        dayKey: todayKey,
        sweepsUsed: sweepsUsed + 1,
      },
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
    for (const af of m.affixes ?? []) {
      if (CODEX_ENTRY_MAP.has(`affix:${af}`)) set.add(`affix:${af}`);
    }
  }
  for (const p of run.props) {
    if (CODEX_ENTRY_MAP.has(`prop:${p.kind}`)) set.add(`prop:${p.kind}`);
  }
  for (const r of run.runRelics ?? []) {
    if (CODEX_ENTRY_MAP.has(`run_relic:${r}`)) set.add(`run_relic:${r}`);
  }
  if (
    run.pendingArcaneEvent?.eventId &&
    CODEX_ENTRY_MAP.has(`event:${run.pendingArcaneEvent.eventId}`)
  ) {
    set.add(`event:${run.pendingArcaneEvent.eventId}`);
  }
  if (run.modifierId !== 'none' && CODEX_ENTRY_MAP.has(`modifier:${run.modifierId}`)) {
    set.add(`modifier:${run.modifierId}`);
  }
  if (run.mode === 'campaign') {
    const chapCfg = getChapterById(run.chapterId);
    if (chapCfg.waveThemeId !== 'none' && CODEX_ENTRY_MAP.has(`wavetheme:${chapCfg.waveThemeId}`)) {
      set.add(`wavetheme:${chapCfg.waveThemeId}`);
    }
    if (CODEX_ENTRY_MAP.has(`monster:${chapCfg.bossKind}`)) {
      set.add(`monster:${chapCfg.bossKind}`);
    }
  } else if (run.mode === 'daily_bounty' && run.dailyBountyId) {
    const bounty = getDailyBountyById(run.dailyBountyId);
    if (CODEX_ENTRY_MAP.has(`monster:${bounty.bossKind}`)) {
      set.add(`monster:${bounty.bossKind}`);
    }
  }
  for (const skId of Object.keys(run.ownedSkills)) {
    if (CODEX_ENTRY_MAP.has(`skill:${skId}`)) set.add(`skill:${skId}`);
  }
  if (CODEX_ENTRY_MAP.has(`mage:${run.activeMageId}`)) {
    set.add(`mage:${run.activeMageId}`);
  }
  return Array.from(set);
}

/** Gold paid per boss/mini-boss chest gem when replaying an already-cleared campaign chapter. */
export const REPLAY_CHEST_GEM_GOLD_RATE = 40;

/**
 * Campaign chest gems are first-clear loot: they are paid as gems only when this run is the
 * chapter's first VICTORY. Defeats, quits/salvage and replays of already-cleared chapters convert
 * them to gold, so "kill the mini-boss then quit" can't farm gems.
 */
function settleCampaignChestGems(
  save: PersistentSave,
  run: CombatRunState,
  isVictory: boolean,
): { gems: number; gold: number } {
  const chestGems = Math.max(0, Math.round(run.gemsCollected ?? 0));
  const wasClearedBeforeRun = (save.chapterStars[run.chapterId] ?? 0) > 0;
  return isVictory && !wasClearedBeforeRun
    ? { gems: chestGems, gold: 0 }
    : { gems: 0, gold: chestGems * REPLAY_CHEST_GEM_GOLD_RATE };
}

/** In-run gems of a daily-bounty run are only paid as gems on victory; otherwise they become gold. */
function settleBountyRunGems(run: CombatRunState, isVictory: boolean): { gems: number; gold: number } {
  const g = Math.max(0, Math.round(run.gemsCollected ?? 0));
  return isVictory ? { gems: g, gold: 0 } : { gems: 0, gold: g * REPLAY_CHEST_GEM_GOLD_RATE };
}

/** v7.1: endless gold per cleared floor — repeatable, grows with height. */
export function endlessFloorGold(floor: number): number {
  return 60 + 4 * floor;
}

/**
 * v7.1: endless tower settlement. Gold is paid for every floor cleared (60 + 4×floor), but
 * gems / crystals / wish scrolls — milestone and in-run drops — are only paid for floors above the
 * previous record, so re-climbing floors 1–N every day no longer farms premium currency.
 */
export function computeEndlessTowerRewards(
  prevBest: number,
  clearedFloors: number,
  run: Pick<CombatRunState, 'goldCollected' | 'gemsCollected' | 'crystalsCollected'> &
    Partial<Pick<CombatRunState, 'endlessStartFloor'>>,
): {
  bonusGold: number;
  bonusGems: number;
  bonusCrystals: number;
  bonusScrolls: number;
  totalGold: number;
  totalGems: number;
  totalCrystals: number;
  newRecordFloors: number;
} {
  const cleared = Math.max(0, Math.floor(finiteOrZero(clearedFloors)));
  const firstPaidFloor = Math.max(1, Math.floor(finiteOrZero(run.endlessStartFloor) || 1));
  const fought = Math.max(0, cleared - firstPaidFloor + 1);
  const best = Math.max(firstPaidFloor - 1, Math.floor(finiteOrZero(prevBest)));
  // The per-floor gold curve is linear. Sum only the floors played, even after a high skip.
  const bonusGold = fought * (endlessFloorGold(firstPaidFloor) + endlessFloorGold(cleared)) / 2;
  const newRecordFloors = Math.max(0, cleared - best);
  const bonusGems = Math.max(0, Math.floor(cleared / 3) * 10 - Math.floor(best / 3) * 10);
  const bonusCrystals = Math.max(0, Math.floor(cleared / 5) * 2 - Math.floor(best / 5) * 2);
  const bonusScrolls = cleared >= 15 && best < 15 ? 1 : 0;
  // in-run gem/crystal drops scale with the share of floors that were new records
  const newShare = fought > 0 ? newRecordFloors / fought : 0;
  const runGems = Math.max(0, finiteOrZero(run.gemsCollected)) * newShare;
  const runCrystals = Math.max(0, finiteOrZero(run.crystalsCollected)) * newShare;
  return {
    bonusGold,
    bonusGems,
    bonusCrystals,
    bonusScrolls,
    totalGold: Math.max(0, Math.round(finiteOrZero(run.goldCollected) + bonusGold)),
    totalGems: Math.max(0, Math.round(runGems + bonusGems)),
    totalCrystals: Math.max(0, Math.round(runCrystals + bonusCrystals)),
    newRecordFloors,
  };
}

function finiteOrZero(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function getSafeGuaranteedEventGems(
  run: Partial<Pick<CombatRunState, 'guaranteedEventGems'>>,
): number {
  const v = run.guaranteedEventGems;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
}

function resolveEndlessBaselineBest(save: PersistentSave, run: CombatRunState): number {
  // A stale checkpoint cannot make already-paid record milestones eligible again.
  return Math.max(finiteOrZero(save.endlessBestWave), finiteOrZero(run.endlessBaselineBestWave));
}

function getEndlessGuaranteedEventGems(run: CombatRunState): number {
  const startFloor = Math.max(1, Math.floor(finiteOrZero(run.endlessStartFloor) || 1));
  // Require reaching at least wave 5 AND progressing beyond any skip-ahead starting floor
  return run.wave >= 5 && run.wave > startFloor ? getSafeGuaranteedEventGems(run) : 0;
}

/** v7.2: quest + lifetime progress from a settled or salvaged battle. */
export function recordRunQuestProgress(
  save: PersistentSave,
  outcome: 'victory' | 'defeat',
  run: CombatRunState,
): PersistentSave {
  const day = getLocalDayKey();
  let next = recordQuestProgress(save, 'monsters_killed', run.monstersKilled ?? 0, day);
  if (outcome === 'victory') {
    next = recordQuestProgress(next, 'battles_won', 1, day);
    if (run.mode === 'campaign' || run.mode === 'daily_bounty') {
      next = recordQuestProgress(next, 'bosses_defeated', 1, day);
    }
    if (run.mode === 'daily_bounty') next = recordQuestProgress(next, 'bounties', 1, day);
  }
  if (run.mode === 'endless_tower') {
    const start = Math.max(1, run.endlessStartFloor ?? 1);
    const clearedFloors = Math.max(0, run.wave - (outcome === 'defeat' ? 1 : 0));
    const cleared = Math.max(0, clearedFloors - (start - 1));
    next = recordQuestProgress(next, 'endless_floors', cleared, day);
    const endlessBossesDefeated = Math.max(
      0,
      Math.floor(clearedFloors / 5) - Math.floor((start - 1) / 5),
    );
    if (endlessBossesDefeated > 0) {
      next = recordQuestProgress(next, 'bosses_defeated', endlessBossesDefeated, day);
    }
  }
  return bumpLifetimeStat(next, 'relicsObtained', run.runRelics?.length ?? 0);
}

export function salvageUnsettledRunIntoSave(
  save: PersistentSave,
  run: CombatRunState | null,
): PersistentSave {
  if (!run) return save;

  const startFloor =
    run.mode === 'endless_tower'
      ? Math.max(1, Math.floor(finiteOrZero(run.endlessStartFloor) || 1))
      : 1;
  const clearedWaveProgress = Math.max(0, run.wave - startFloor);
  const hasQuestProgress =
    (run.monstersKilled ?? 0) > 0 ||
    clearedWaveProgress > 0 ||
    (run.runRelics?.length ?? 0) > 0;

  if (run.mode === 'daily_bounty') {
    const bountyGems = settleBountyRunGems(run, false);
    const goldGain = Math.max(0, Math.round((run.goldCollected ?? 0) + bountyGems.gold));
    const gemGain = bountyGems.gems;
    const crystalGain = Math.max(0, Math.round(run.crystalsCollected ?? 0));
    const nextDiscovered = collectDiscoveredIdsFromRun(save, run);
    const hasDiscoveryDiff = nextDiscovered.length > (save.discoveredCodexIds?.length ?? 0);
    if (
      goldGain === 0 &&
      gemGain === 0 &&
      crystalGain === 0 &&
      !hasDiscoveryDiff &&
      !hasQuestProgress
    ) {
      return save;
    }
    const salvaged: PersistentSave = {
      ...save,
      gold: save.gold + goldGain,
      gems: save.gems + gemGain,
      crystals: save.crystals + crystalGain,
      discoveredCodexIds: nextDiscovered,
    };
    return hasQuestProgress ? recordRunQuestProgress(salvaged, 'defeat', run) : salvaged;
  }

  if (run.mode === 'endless_tower') {
    const clearedFloors = Math.max(0, run.wave - 1);
    const baselineBest = resolveEndlessBaselineBest(save, run);
    const er = computeEndlessTowerRewards(baselineBest, clearedFloors, run);
    const guaranteedGems = getEndlessGuaranteedEventGems(run);
    const goldGain = er.totalGold;
    const gemGain = er.totalGems + guaranteedGems;
    const crystalGain = er.totalCrystals;
    const scrollGain = er.bonusScrolls;
    const nextEndlessBest = Math.max(save.endlessBestWave, clearedFloors);
    const nextDiscovered = collectDiscoveredIdsFromRun(save, run);
    const hasDiscoveryDiff = nextDiscovered.length > (save.discoveredCodexIds?.length ?? 0);

    if (
      goldGain === 0 &&
      gemGain === 0 &&
      crystalGain === 0 &&
      scrollGain === 0 &&
      nextEndlessBest === save.endlessBestWave &&
      !hasDiscoveryDiff &&
      !hasQuestProgress
    ) {
      return save;
    }

    const salvaged: PersistentSave = {
      ...save,
      gold: save.gold + goldGain,
      gems: save.gems + gemGain,
      crystals: save.crystals + crystalGain,
      wishScrolls: (save.wishScrolls ?? 0) + scrollGain,
      endlessBestWave: nextEndlessBest,
      discoveredCodexIds: nextDiscovered,
    };
    return hasQuestProgress ? recordRunQuestProgress(salvaged, 'defeat', run) : salvaged;
  }

  const chestLoot = settleCampaignChestGems(save, run, false);
  const goldGain = Math.max(0, Math.round((run.goldCollected ?? 0) + chestLoot.gold));
  const gemGain = chestLoot.gems;
  const crystalGain = Math.max(0, Math.round(run.crystalsCollected ?? 0));
  const clearedWave = Math.max(0, run.wave - 1);
  const prevBest = save.bestWaves[run.chapterId] ?? 0;
  const nextBest = Math.max(prevBest, clearedWave);
  const nextDiscovered = collectDiscoveredIdsFromRun(save, run);
  const hasDiscoveryDiff = nextDiscovered.length > (save.discoveredCodexIds?.length ?? 0);

  if (
    goldGain === 0 &&
    gemGain === 0 &&
    crystalGain === 0 &&
    nextBest === prevBest &&
    !hasDiscoveryDiff &&
    !hasQuestProgress
  ) {
    return save;
  }

  const salvaged: PersistentSave = {
    ...save,
    gold: save.gold + goldGain,
    gems: save.gems + gemGain,
    crystals: save.crystals + crystalGain,
    bestWaves: {
      ...save.bestWaves,
      [run.chapterId]: nextBest,
    },
    discoveredCodexIds: nextDiscovered,
  };
  return hasQuestProgress ? recordRunQuestProgress(salvaged, 'defeat', run) : salvaged;
}

export function getBountyClearRewards(
  rewards: DailyBountyDifficultyProfile['scaledRewards'],
  firstClear: boolean,
): DailyBountyDifficultyProfile['scaledRewards'] {
  if (firstClear) return rewards;
  const rate = DAILY_BOUNTY_REPEAT_REWARD_RATE;
  return {
    gold: Math.round(rewards.gold * rate),
    crystals: Math.floor(rewards.crystals * rate),
    astralEmbers: Math.floor(rewards.astralEmbers * rate),
    mageShards: Math.max(1, Math.floor(rewards.mageShards * rate)),
    gems: 0,
    ascendCores: 0,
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
  const baseMages: Record<MageHeroId, OwnedMageState> = {
    ...buildDefaultMagesRecord(),
    ...(save.mages as Record<MageHeroId, OwnedMageState> | undefined),
  };
  let rng = normalizeMetaRngState(save.metaRngState);
  const nextDiscoveredSet = new Set<string>(collectDiscoveredIdsFromRun(save, run));

  // --------------------------------------------------------------------------
  // Mode 1: Daily Elemental Boss Bounty
  // --------------------------------------------------------------------------
  if (run.mode === 'daily_bounty') {
    const todayKey = getLocalDayKey();
    const bounty = run.dailyBountyId
      ? getDailyBountyById(run.dailyBountyId)
      : getDailyBountyByDayKey(todayKey);
    const tier: DailyBountyTier = run.dailyBountyTier ?? 1;
    const difficultyProfile = computeDailyBountyDifficultyProfile(save, bounty.id, tier);
    const tierReward = difficultyProfile.scaledRewards;
    const featuredMageId = bounty.featuredMageId;

    const prevBountyState = save.dailyBountyState;
    const sameDay = prevBountyState?.dayKey === todayKey;
    const isCrossMidnightRun = Boolean(
      run.dailyBountyDayKey && run.dailyBountyDayKey !== todayKey,
    );
    const todayClearedTiers: DailyBountyTier[] = sameDay
      ? [...(prevBountyState?.clearedTiers ?? [])]
      : [];
    const wasAlreadyClearedOnRunDay = isCrossMidnightRun
      ? Boolean(
          prevBountyState &&
            prevBountyState.dayKey === run.dailyBountyDayKey &&
            prevBountyState.clearedTiers?.includes(tier),
        )
      : todayClearedTiers.includes(tier);
    const isFirstClearOfTier = outcome === 'victory' && !wasAlreadyClearedOnRunDay;

    let nextMages = baseMages;
    let mageShardsGained = 0;
    let overflowEmbersGained = 0;
    let bonusGold = 0;
    let bonusGems = 0;
    let bonusCrystals = 0;
    let bonusEmbers = 0;
    let ascendCoresGained = 0;
    let nextClearedTiers = todayClearedTiers;

    let bountyTargetMageId: MageHeroId = featuredMageId;

    if (outcome === 'victory') {
      // Repeat clears of a tier already cleared today pay a reduced share (anti gem→ticket→ember loop)
      const rewards = getBountyClearRewards(tierReward, isFirstClearOfTier);
      const bountyRecipient = selectSmartMageShardRecipient(
        baseMages,
        featuredMageId,
        rng,
        save.unlockedChapter,
      );
      rng = bountyRecipient.nextRngState;
      bountyTargetMageId = bountyRecipient.targetMageId;
      const shardRes = grantMageShardsWithOverflow(
        baseMages,
        bountyTargetMageId,
        rewards.mageShards,
      );
      nextMages = shardRes.nextMages;
      mageShardsGained = shardRes.shardsAdded;
      overflowEmbersGained = shardRes.overflowEmbers;

      bonusGold = rewards.gold;
      bonusCrystals = rewards.crystals;
      bonusEmbers = rewards.astralEmbers;
      bonusGems = rewards.gems;
      ascendCoresGained = rewards.ascendCores;

      if (!isCrossMidnightRun && !todayClearedTiers.includes(tier)) {
        nextClearedTiers = [...todayClearedTiers, tier].sort(
          (a, b) => a - b,
        ) as DailyBountyTier[];
      }
    }

    const hpRatio = run.heroMaxHp > 0 ? run.heroHp / run.heroMaxHp : 0;
    const earnedStars: 1 | 2 | 3 =
      outcome === 'victory' ? (hpRatio >= 0.65 ? 3 : hpRatio >= 0.35 ? 2 : 1) : 1;

    const bountyRunGems = settleBountyRunGems(run, outcome === 'victory');
    const bountyGuaranteedGems = outcome === 'victory' ? getSafeGuaranteedEventGems(run) : 0;
    const totalGoldGain = Math.max(
      0,
      Math.round((run.goldCollected ?? 0) + bonusGold + bountyRunGems.gold),
    );
    const totalGemGain = Math.max(
      0,
      Math.round(bountyRunGems.gems + bonusGems + bountyGuaranteedGems),
    );
    const totalCrystalGain = Math.max(
      0,
      Math.round((run.crystalsCollected ?? 0) + bonusCrystals),
    );

    const nextDailyBountyState: DailyBountyPersistenceState = isCrossMidnightRun
      ? {
          dayKey: todayKey,
          ticketsUsed: sameDay ? Math.max(0, prevBountyState?.ticketsUsed ?? 0) : 0,
          clearedTiers: todayClearedTiers,
        }
      : {
          dayKey: todayKey,
          ticketsUsed: sameDay ? Math.max(1, prevBountyState?.ticketsUsed ?? 1) : 1,
          clearedTiers: nextClearedTiers,
        };

    const nextSave: PersistentSave = {
      ...save,
      metaRngState: rng,
      gold: save.gold + totalGoldGain,
      gems: save.gems + totalGemGain,
      crystals: save.crystals + totalCrystalGain,
      astralEmbers: (save.astralEmbers ?? 0) + bonusEmbers + overflowEmbersGained,
      relicAscendCores: (save.relicAscendCores ?? 0) + ascendCoresGained,
      mages: nextMages,
      dailyBountyState: nextDailyBountyState,
      discoveredCodexIds: Array.from(nextDiscoveredSet),
    };

    const summary: SettlementSummary = {
      earnedStars,
      bonusGold,
      bonusGems,
      bonusCrystals,
      bonusEmbers,
      mageShardsGained,
      targetShardMageId: bountyTargetMageId,
      ...(overflowEmbersGained > 0 ? { overflowEmbersGained } : {}),
      ...(ascendCoresGained > 0 ? { ascendCoresGained } : {}),
      isFirstClear: isFirstClearOfTier,
      totalGoldGain,
      totalGemGain,
      totalCrystalGain,
    };

    return { summary, nextSave };
  }

  // --------------------------------------------------------------------------
  // Smart Mage Shard Target Selection (Endless Tower & Campaign)
  // --------------------------------------------------------------------------
  const rawShardsForRun =
    outcome === 'victory'
      ? 4 + Math.min(6, Math.floor(run.chapterId / 4))
      : run.wave >= 8
        ? 2
        : 1;
  const recipientRes = selectSmartMageShardRecipient(
    baseMages,
    activeMageId,
    rng,
    save.unlockedChapter,
  );
  rng = recipientRes.nextRngState;
  const targetShardMageId = recipientRes.targetMageId;
  const shardGrant = grantMageShardsWithOverflow(baseMages, targetShardMageId, rawShardsForRun);
  const nextMages = shardGrant.nextMages;
  const mageShardsGained = shardGrant.shardsAdded;
  const overflowEmbersGained = shardGrant.overflowEmbers;

  // --------------------------------------------------------------------------
  // Mode 2: Endless Tower
  // --------------------------------------------------------------------------
  if (run.mode === 'endless_tower') {
    const clearedFloors = Math.max(0, run.wave - (outcome === 'defeat' ? 1 : 0));
    const baselineBest = resolveEndlessBaselineBest(save, run);
    const nextEndlessBest = Math.max(save.endlessBestWave, clearedFloors);
    const er = computeEndlessTowerRewards(baselineBest, clearedFloors, run);
    const guaranteedGems = getEndlessGuaranteedEventGems(run);
    const { bonusGold, bonusGems, bonusCrystals, bonusScrolls } = er;
    const totalGoldGain = er.totalGold;
    const totalGemGain = er.totalGems + guaranteedGems;
    const totalCrystalGain = er.totalCrystals;
    const earnedStars: 1 | 2 | 3 =
      clearedFloors >= 20 ? 3 : clearedFloors >= 10 ? 2 : 1;

    const nextUnlockedPets: Record<PetId, number> = { ...save.unlockedPets };
    for (const pid of ALL_PET_IDS) {
      if (PET_META[pid].unlockChapter <= save.unlockedChapter) {
        nextUnlockedPets[pid] = Math.min(MAX_PET_LEVEL, Math.max(1, nextUnlockedPets[pid] ?? 0));
      }
    }

    const nextSave: PersistentSave = {
      ...save,
      metaRngState: rng,
      gold: save.gold + totalGoldGain,
      gems: save.gems + totalGemGain,
      crystals: save.crystals + totalCrystalGain,
      wishScrolls: (save.wishScrolls ?? 0) + bonusScrolls,
      astralEmbers: (save.astralEmbers ?? 0) + overflowEmbersGained,
      endlessBestWave: nextEndlessBest,
      unlockedPets: nextUnlockedPets,
      mages: nextMages,
      discoveredCodexIds: Array.from(nextDiscoveredSet),
    };

    const summary: SettlementSummary = {
      earnedStars,
      bonusGold,
      bonusGems,
      bonusCrystals,
      bonusScrolls,
      mageShardsGained,
      targetShardMageId,
      ...(overflowEmbersGained > 0 ? { overflowEmbersGained } : {}),
      totalGoldGain,
      totalGemGain,
      totalCrystalGain,
    };

    return { summary, nextSave };
  }

  // --------------------------------------------------------------------------
  // Mode 3: Campaign (First-Clear vs. Repeat Clear Anti-Exploit Economy)
  // --------------------------------------------------------------------------
  const chapterCfg = getChapterById(run.chapterId);
  const hpRatio = run.heroMaxHp > 0 ? run.heroHp / run.heroMaxHp : 0;
  const earnedStars: 1 | 2 | 3 =
    outcome === 'victory' ? (hpRatio >= 0.65 ? 3 : hpRatio >= 0.35 ? 2 : 1) : 1;

  const prevStars = save.chapterStars[run.chapterId] ?? 0;
  const isFirstClear = outcome === 'victory' && prevStars === 0;
  // Ch.3 first clear unlocks Summon Altar (Ch.4) with +5 welcome wish scrolls!
  const summonWelcomeScrolls = isFirstClear && run.chapterId === 3 ? 5 : 0;
  const bonusScrolls = isFirstClear
    ? (run.chapterId >= 3 ? (chapterCfg.stageIndexInRealm % 5 === 0 ? 2 : 1) : 0) +
      summonWelcomeScrolls
    : 0;

  const firstClearBonusGold = 180 + run.chapterId * 90;
  const bonusGold =
    outcome === 'victory'
      ? isFirstClear
        ? firstClearBonusGold
        : Math.round(firstClearBonusGold * 0.45)
      : 0;

  // First clear awards chapterCfg.clearGems (+15 per star above 1★);
  // Repeat clears ONLY award +15 per newly earned star above prevStars!
  const starBaseline = Math.max(1, prevStars);
  const starImprovementGems =
    outcome === 'victory' ? Math.max(0, earnedStars - starBaseline) * 15 : 0;
  const bonusGems =
    outcome === 'victory'
      ? (isFirstClear ? chapterCfg.clearGems : 0) + starImprovementGems
      : 0;
  const bonusCrystals =
    outcome === 'victory' && isFirstClear ? chapterCfg.clearCrystals : 0;

  const achievedWave = outcome === 'victory' ? run.maxWaves : Math.max(1, run.wave);
  const prevBestWave = save.bestWaves[run.chapterId] ?? 0;

  const nextUnlocked =
    outcome === 'victory'
      ? Math.min(TOTAL_CAMPAIGN_CHAPTERS, Math.max(save.unlockedChapter, run.chapterId + 1))
      : save.unlockedChapter;

  // Ch.1..4 first clear gifts the newly unlocked slot's starter T1 piece & auto-equips if empty
  let nextEquipped = { ...save.equipped };
  let droppedGear: GearItemData | undefined;
  let nextInventory = save.inventory;
  let repeatDropSmeltGold = 0;
  let repeatDropSmeltCrystals = 0;

  const firstClearSlotGift: Partial<Record<number, { slot: GearSlotId; setId: 'inferno_core' | 'arcane_storm' | 'shadow_stalker' | 'radiant_aegis' }>> = {
    1: { slot: 'ring', setId: 'inferno_core' },
    2: { slot: 'crown', setId: 'arcane_storm' },
    3: { slot: 'bracer', setId: 'shadow_stalker' },
    4: { slot: 'boots', setId: 'radiant_aegis' },
  };
  const slotGift = outcome === 'victory' && isFirstClear ? firstClearSlotGift[run.chapterId] : undefined;
  if (slotGift) {
    const giftItem = enrichGearItemIfNeeded({
      uid: makeGearUid(`milestone_ch${run.chapterId + 1}_${slotGift.slot}`),
      slot: slotGift.slot,
      tier: 1,
      level: 1,
      setId: slotGift.setId,
    });
    droppedGear = giftItem;
    if (giftItem.setId) {
      nextDiscoveredSet.add(`gear_set:${giftItem.setId}`);
    }
    if (!nextEquipped[slotGift.slot]) {
      nextEquipped = {
        ...nextEquipped,
        [slotGift.slot]: giftItem,
      };
    } else {
      const ins = insertGearDropIntoInventory(
        nextInventory,
        giftItem,
        Boolean(save.autoSmeltTier1WhenFull),
        save.pendingReforgePreview?.targetUid,
      );
      nextInventory = ins.nextInventory;
      repeatDropSmeltGold += ins.smeltGold;
      repeatDropSmeltCrystals += ins.smeltCrystals;
    }
  } else if (outcome === 'victory' && !isFirstClear) {
    // Repeat campaign victory grants 1 guaranteed random Gear drop (Tier 1-3 scaled by realmId)
    const tierDraw = drawMetaRandom(rng);
    rng = tierDraw.nextState;
    const dropTier = rollScaledDropTier(chapterCfg.realmId, tierDraw.u);
    const dropRes = rollSeededGearDrop(
      rng,
      dropTier,
      `replay_ch${run.chapterId}`,
      undefined,
      getUnlockedGearSlots({ ...save, unlockedChapter: nextUnlocked, equipped: nextEquipped }),
    );
    rng = dropRes.nextRngState;
    droppedGear = dropRes.item;
    if (droppedGear.setId) {
      nextDiscoveredSet.add(`gear_set:${droppedGear.setId}`);
    }
    if (!nextEquipped[droppedGear.slot]) {
      nextEquipped = {
        ...nextEquipped,
        [droppedGear.slot]: droppedGear,
      };
    } else {
      const ins = insertGearDropIntoInventory(
        save.inventory,
        droppedGear,
        Boolean(save.autoSmeltTier1WhenFull),
        save.pendingReforgePreview?.targetUid,
      );
      nextInventory = ins.nextInventory;
      repeatDropSmeltGold = ins.smeltGold;
      repeatDropSmeltCrystals = ins.smeltCrystals;
    }
  }

  const chestLoot = settleCampaignChestGems(save, run, outcome === 'victory');
  const guaranteedEventGems = outcome === 'victory' ? getSafeGuaranteedEventGems(run) : 0;
  const totalGoldGain = Math.max(
    0,
    Math.round(run.goldCollected + bonusGold + repeatDropSmeltGold + chestLoot.gold),
  );
  const totalGemGain = Math.max(0, Math.round(chestLoot.gems + bonusGems + guaranteedEventGems));
  const totalCrystalGain = Math.max(
    0,
    Math.round((run.crystalsCollected ?? 0) + bonusCrystals + repeatDropSmeltCrystals),
  );

  const nextUnlockedPets: Record<PetId, number> = { ...save.unlockedPets };
  for (const pid of ALL_PET_IDS) {
    if (PET_META[pid].unlockChapter <= nextUnlocked) {
      nextUnlockedPets[pid] = Math.min(MAX_PET_LEVEL, Math.max(1, nextUnlockedPets[pid] ?? 0));
      nextDiscoveredSet.add(`pet:${pid}`);
    }
  }
  const nextActivePetId: PetId | null =
    save.activePetId !== null && (nextUnlockedPets[save.activePetId] ?? 0) >= 1
      ? save.activePetId
      : (ALL_PET_IDS.find((pid) => (nextUnlockedPets[pid] ?? 0) >= 1) ?? null);

  const previewNextGold = save.gold + totalGoldGain;
  const previewSaveForMerge: PersistentSave = {
    ...save,
    unlockedChapter: nextUnlocked,
    equipped: nextEquipped,
    inventory: nextInventory,
  };
  const canUpgradeAnyAfter =
    isGearUpgradeUnlocked(previewSaveForMerge) &&
    ALL_GEAR_SLOTS.some((slot) => {
      const piece = nextEquipped[slot];
      return (
        Boolean(piece) &&
        piece!.level < GEAR_TIER_MAX_LEVEL[piece!.tier] &&
        previewNextGold >= getGearUpgradeCost(piece!)
      );
    });
  const nextTutorial: TutorialStepId =
    save.tutorialStep !== 'completed' &&
    save.tutorialStep !== 'step5_gear_upgrade' &&
    isGearUpgradeUnlocked(previewSaveForMerge) &&
    (countMergeableTriplets(previewSaveForMerge) > 0 || canUpgradeAnyAfter)
      ? 'step5_gear_upgrade'
      : save.tutorialStep;

  const nextSave: PersistentSave = {
    ...save,
    metaRngState: rng,
    gold: save.gold + totalGoldGain,
    gems: save.gems + totalGemGain,
    crystals: save.crystals + totalCrystalGain,
    wishScrolls: (save.wishScrolls ?? 0) + bonusScrolls,
    astralEmbers: (save.astralEmbers ?? 0) + overflowEmbersGained,
    unlockedChapter: nextUnlocked,
    activePetId: nextActivePetId,
    unlockedPets: nextUnlockedPets,
    mages: nextMages,
    equipped: nextEquipped,
    inventory: nextInventory,
    discoveredCodexIds: Array.from(nextDiscoveredSet),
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
    targetShardMageId,
    ...(overflowEmbersGained > 0 ? { overflowEmbersGained } : {}),
    ...(droppedGear ? { droppedGear } : {}),
    isFirstClear,
    totalGoldGain,
    totalGemGain,
    totalCrystalGain,
  };

  return { summary, nextSave };
}

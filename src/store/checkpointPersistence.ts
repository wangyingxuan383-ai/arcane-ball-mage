import { Preferences } from '@capacitor/preferences';
import { ALL_PET_IDS, getChapterById } from '../core/catalog';
import { ALL_BALL_KINDS } from '../core/codexCatalog';
import { snapshotTurnCounters } from '../core/engine/engineTypesAndState';
import { TOTAL_CAMPAIGN_CHAPTERS } from '../core/contracts';
import type {
  BallKind,
  BattleMode,
  CombatRunState,
  DailyBountyBossId,
  DailyBountyTier,
  DamageSourceKey,
  GearExtras,
  GearSetId,
  MageHeroId,
  MonsterEntity,
  PetId,
  RelicGearId,
  RunRelicId,
  SimBall,
  TalentKeystoneId,
} from '../core/contracts';
import {
  ALL_MAGE_IDS,
  ALL_RELIC_GEAR_IDS,
  ALL_RUN_RELIC_IDS,
  MAGE_HERO_META,
  TALENT_BRANCH_META,
} from '../core/mageArsenalCatalog';

export const AUTOSAVE_RUN_KEY = 'arcane_ball_mage_autosave_run_v1';
/** v7.1: bumped when the checkpoint layout changes incompatibly; newer-than-known is discarded. */
export const CHECKPOINT_VERSION = 2;
export const CHECKPOINT_SAFE_PHASES: ReadonlySet<CombatRunState['phase']> = new Set([
  'aiming',
  'skill_picker',
  'shooting',
  'hero_catch_move',
  'enemy_attack',
  'enemy_march',
]);
const CHECKPOINT_CRASH_KEY = 'arcane_ball_mage_checkpoint_crash_v1';
/** A checkpoint that crashed the battle this many times in a row is discarded on the next load. */
export const MAX_CHECKPOINT_CRASHES = 2;

/** v7.1: called when a battle hits a fatal engine/renderer error. */
export function noteCheckpointCrash(turnsPlayed: number): number {
  const ls = getSafeLocalStorage();
  if (!ls) return 0;
  try {
    const prev = JSON.parse(ls.getItem(CHECKPOINT_CRASH_KEY) ?? 'null') as {
      count?: number;
      turns?: number;
    } | null;
    const count = prev && prev.turns === turnsPlayed ? (prev.count ?? 0) + 1 : 1;
    ls.setItem(CHECKPOINT_CRASH_KEY, JSON.stringify({ count, turns: turnsPlayed }));
    return count;
  } catch {
    return 0;
  }
}

function readCheckpointCrash(): { count: number; turns: number } | null {
  const ls = getSafeLocalStorage();
  if (!ls) return null;
  try {
    const v = JSON.parse(ls.getItem(CHECKPOINT_CRASH_KEY) ?? 'null') as {
      count?: number;
      turns?: number;
    } | null;
    return v && typeof v.count === 'number' ? { count: v.count, turns: v.turns ?? -1 } : null;
  } catch {
    return null;
  }
}

function clearCheckpointCrash(): void {
  const ls = getSafeLocalStorage();
  try {
    ls?.removeItem(CHECKPOINT_CRASH_KEY);
  } catch {
    // ignore
  }
}

const VALID_DAILY_BOUNTY_IDS: readonly DailyBountyBossId[] = [
  'bounty_frost_dragon',
  'bounty_ember_minotaur',
  'bounty_storm_golem',
  'bounty_shadow_lich',
  'bounty_astral_pharaoh',
];

const VALID_DAILY_BOUNTY_TIERS: readonly DailyBountyTier[] = [1, 2, 3, 4];
const VALID_BALL_KINDS_SET: ReadonlySet<BallKind> = new Set<BallKind>(ALL_BALL_KINDS);

let checkpointHydrationEpoch = 0;

export function bumpCheckpointHydrationEpoch(): number {
  checkpointHydrationEpoch += 1;
  return checkpointHydrationEpoch;
}

export interface SerializedBall extends Omit<SimBall, 'piercedIds'> {
  piercedIds: string[];
}

export interface SerializedRunState extends Omit<CombatRunState, 'balls'> {
  checkpointVersion?: number;
  balls: SerializedBall[];
}

function getSafeLocalStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    const ls = window.localStorage;
    if (
      ls &&
      typeof ls.getItem === 'function' &&
      typeof ls.setItem === 'function' &&
      typeof ls.removeItem === 'function'
    ) {
      return ls;
    }
  } catch {
    // Ignore SecurityError in restricted WebViews
  }
  return null;
}

function sanitizeDamageBreakdown(
  raw: unknown,
): Partial<Record<DamageSourceKey, number>> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }
  const out: Partial<Record<DamageSourceKey, number>> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[k as DamageSourceKey] = v;
    }
  }
  return out;
}

function sanitizeMonsterCheckpoint(m: MonsterEntity): MonsterEntity {
  const sanitized: MonsterEntity = { ...m };
  if (typeof m.paralyzedTurns === 'number' && Number.isFinite(m.paralyzedTurns)) {
    sanitized.paralyzedTurns = Math.max(0, Math.floor(m.paralyzedTurns));
  } else {
    delete sanitized.paralyzedTurns;
  }
  if (
    typeof m.bossFreezeResistTurns === 'number' &&
    Number.isFinite(m.bossFreezeResistTurns)
  ) {
    sanitized.bossFreezeResistTurns = Math.max(0, Math.floor(m.bossFreezeResistTurns));
  } else {
    delete sanitized.bossFreezeResistTurns;
  }
  return sanitized;
}

function finiteNonNeg(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0;
}

export function parseAutoSavedRunJson(raw: string): CombatRunState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SerializedRunState>;
    if (
      !parsed ||
      typeof parsed.chapterId !== 'number' ||
      !Number.isInteger(parsed.chapterId) ||
      parsed.chapterId < 0 ||
      parsed.chapterId > TOTAL_CAMPAIGN_CHAPTERS ||
      typeof parsed.wave !== 'number' ||
      !Number.isSafeInteger(parsed.wave) ||
      parsed.wave < 1 ||
      typeof parsed.heroHp !== 'number' ||
      !Number.isFinite(parsed.heroHp) ||
      parsed.heroHp <= 0 ||
      (typeof parsed.checkpointVersion === 'number' &&
        parsed.checkpointVersion > CHECKPOINT_VERSION) ||
      !Array.isArray(parsed.monsters) ||
      !Array.isArray(parsed.ballDeck) ||
      parsed.ballDeck.length === 0 ||
      !parsed.phase ||
      !CHECKPOINT_SAFE_PHASES.has(parsed.phase) ||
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
          clonedGateIds: Array.isArray(b.clonedGateIds) ? [...b.clonedGateIds] : undefined,
          isCloneGateCopy: b.isCloneGateCopy ? true : undefined,
          portalUses:
            typeof b.portalUses === 'number' && Number.isFinite(b.portalUses) && b.portalUses > 0
              ? Math.floor(b.portalUses)
              : undefined,
          portalCooldownMs:
            typeof b.portalCooldownMs === 'number' &&
            Number.isFinite(b.portalCooldownMs) &&
            b.portalCooldownMs > 0
              ? b.portalCooldownMs
              : undefined,
          homingRedirects:
            typeof b.homingRedirects === 'number' &&
            Number.isFinite(b.homingRedirects) &&
            b.homingRedirects > 0
              ? Math.floor(b.homingRedirects)
              : undefined,
          prismHits:
            typeof b.prismHits === 'number' && Number.isFinite(b.prismHits) && b.prismHits > 0
              ? Math.floor(b.prismHits)
              : undefined,
          topReboundPrimed: b.topReboundPrimed ? true : undefined,
          daggerPierceLeft:
            typeof b.daggerPierceLeft === 'number' &&
            Number.isFinite(b.daggerPierceLeft) &&
            b.daggerPierceLeft > 0
              ? Math.floor(b.daggerPierceLeft)
              : undefined,
          isRelicDragonShot: b.isRelicDragonShot ? true : undefined,
          thunderBracerUsed: b.thunderBracerUsed ? true : undefined,
          hasPropCrit: b.hasPropCrit ? true : undefined,
          hasPhantomCrit: b.hasPhantomCrit ? true : undefined,
          tempFrostEnchant: b.tempFrostEnchant ? true : undefined,
          tempFireEnchant: b.tempFireEnchant ? true : undefined,
          gravityRedirected: b.gravityRedirected ? true : undefined,
          gravityPulseBounces:
            typeof b.gravityPulseBounces === 'number' &&
            Number.isFinite(b.gravityPulseBounces) &&
            b.gravityPulseBounces > 0
              ? Math.floor(b.gravityPulseBounces)
              : undefined,
          flightTimeMs:
            typeof b.flightTimeMs === 'number' &&
            Number.isFinite(b.flightTimeMs) &&
            b.flightTimeMs > 0
              ? b.flightTimeMs
              : undefined,
          windwalkerBoosted: b.windwalkerBoosted ? true : undefined,
        }))
      : [];

    const hydratedMonsters: MonsterEntity[] = parsed.monsters.map((m) =>
      sanitizeMonsterCheckpoint(m),
    );

    const resolvedMageId: MageHeroId =
      parsed.activeMageId && ALL_MAGE_IDS.includes(parsed.activeMageId)
        ? parsed.activeMageId
        : 'arcane_apprentice';

    const rawSetCounts = parsed.activeSetCounts as Partial<Record<GearSetId, unknown>> | undefined;
    const readSetCount = (k: GearSetId) =>
      typeof rawSetCounts?.[k] === 'number' && Number.isFinite(rawSetCounts[k])
        ? Math.max(0, Math.floor(rawSetCounts[k] as number))
        : 0;
    const activeSetCounts: Record<GearSetId, number> = {
      frost_soul: readSetCount('frost_soul'),
      inferno_core: readSetCount('inferno_core'),
      arcane_storm: readSetCount('arcane_storm'),
      shadow_stalker: readSetCount('shadow_stalker'),
      radiant_aegis: readSetCount('radiant_aegis'),
      titan_breaker: readSetCount('titan_breaker'),
      chrono_weaver: readSetCount('chrono_weaver'),
      verdant_pact: readSetCount('verdant_pact'),
      storm_herald: readSetCount('storm_herald'),
      bone_reaper: readSetCount('bone_reaper'),
      beast_bond: readSetCount('beast_bond'),
      fortune_seeker: readSetCount('fortune_seeker'),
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
      parsed.activePetId === null
        ? null
        : parsed.activePetId === undefined
          ? (typeof parsed.petLevel === 'number' && parsed.petLevel <= 0 ? null : 'ice_dragon')
          : ALL_PET_IDS.includes(parsed.activePetId)
            ? parsed.activePetId
            : null;

    const resolvedMode: BattleMode =
      parsed.mode === 'daily_bounty' ||
      parsed.mode === 'endless_tower' ||
      parsed.mode === 'campaign'
        ? parsed.mode
        : parsed.chapterId === 0
          ? 'endless_tower'
          : 'campaign';

    const dailyBountyId: DailyBountyBossId | undefined =
      typeof parsed.dailyBountyId === 'string' &&
      VALID_DAILY_BOUNTY_IDS.includes(parsed.dailyBountyId as DailyBountyBossId)
        ? (parsed.dailyBountyId as DailyBountyBossId)
        : undefined;

    const dailyBountyTier: DailyBountyTier | undefined =
      typeof parsed.dailyBountyTier === 'number' &&
      VALID_DAILY_BOUNTY_TIERS.includes(parsed.dailyBountyTier as DailyBountyTier)
        ? (parsed.dailyBountyTier as DailyBountyTier)
        : undefined;

    const dailyBountyDayKey: string | undefined =
      typeof parsed.dailyBountyDayKey === 'string' && parsed.dailyBountyDayKey.trim().length > 0
        ? parsed.dailyBountyDayKey.trim()
        : undefined;

    const tacticalStepsLeft =
      typeof parsed.tacticalStepsLeft === 'number' && Number.isFinite(parsed.tacticalStepsLeft)
        ? Math.max(0, Math.floor(parsed.tacticalStepsLeft))
        : parsed.phase === 'aiming'
          ? 1
          : 0;

    const damageBreakdown = sanitizeDamageBreakdown(parsed.damageBreakdown) ?? {};

    const turnShieldRatio =
      typeof parsed.turnShieldRatio === 'number' && Number.isFinite(parsed.turnShieldRatio)
        ? Math.max(0, parsed.turnShieldRatio)
        : parsed.hasTurnShield
          ? 0.12
          : 0;

    const vampireHealStacks =
      typeof parsed.vampireHealStacks === 'number' && Number.isFinite(parsed.vampireHealStacks)
        ? Math.max(0, Math.floor(parsed.vampireHealStacks))
        : parsed.vampireComboHeal
          ? 1
          : 0;

    const heroMaxHp =
      typeof parsed.heroMaxHp === 'number' &&
      Number.isFinite(parsed.heroMaxHp) &&
      parsed.heroMaxHp > 0
        ? parsed.heroMaxHp
        : parsed.heroHp;

    const baseHeroMaxHp =
      typeof parsed.baseHeroMaxHp === 'number' &&
      Number.isFinite(parsed.baseHeroMaxHp) &&
      parsed.baseHeroMaxHp > 0
        ? parsed.baseHeroMaxHp
        : heroMaxHp;

    const rawGearExtras =
      parsed.gearExtras &&
      typeof parsed.gearExtras === 'object' &&
      !Array.isArray(parsed.gearExtras)
        ? (parsed.gearExtras as Partial<Record<keyof GearExtras, unknown>>)
        : null;
    const floorThunder = activeSetCounts.storm_herald >= 2 ? 0.15 : 0;
    const floorPierce = activeSetCounts.bone_reaper >= 2 ? 0.15 : 0;
    const floorPet =
      (activeSetCounts.beast_bond >= 2 ? 0.25 : 0) +
      (activeSetCounts.beast_bond >= 4 ? 0.5 : 0) +
      (activeRelicGearIds.includes('relic_ring_beastlord') ? 0.6 : 0);
    const gearExtras: GearExtras = {
      fire: finiteNonNeg(rawGearExtras?.fire),
      frost: finiteNonNeg(rawGearExtras?.frost),
      thunder: Math.max(floorThunder, finiteNonNeg(rawGearExtras?.thunder)),
      pierce: Math.max(floorPierce, finiteNonNeg(rawGearExtras?.pierce)),
      pet: Math.max(floorPet, finiteNonNeg(rawGearExtras?.pet)),
      killHeal: Math.min(0.012, finiteNonNeg(rawGearExtras?.killHeal)),
    };

    const ballTiers: Partial<Record<BallKind, number>> = {};
    if (
      parsed.ballTiers &&
      typeof parsed.ballTiers === 'object' &&
      !Array.isArray(parsed.ballTiers)
    ) {
      const proto = Object.getPrototypeOf(parsed.ballTiers);
      if (proto === Object.prototype || proto === null) {
        for (const [k, v] of Object.entries(parsed.ballTiers as Record<string, unknown>)) {
          if (
            VALID_BALL_KINDS_SET.has(k as BallKind) &&
            typeof v === 'number' &&
            Number.isFinite(v)
          ) {
            ballTiers[k as BallKind] = Math.max(1, Math.min(3, Math.floor(v)));
          }
        }
      }
    }

    return {
      ...(parsed as SerializedRunState),
      // v7.1: defaults for fields a partial / older checkpoint may lack (engine reads them directly)
      enemyProjectiles: Array.isArray(parsed.enemyProjectiles) ? parsed.enemyProjectiles : [],
      rngState:
        typeof parsed.rngState === 'number' && Number.isFinite(parsed.rngState)
          ? parsed.rngState
          : (parsed.seed ?? 1) >>> 0,
      goldCollected: finiteNonNeg(parsed.goldCollected),
      gemsCollected: finiteNonNeg(parsed.gemsCollected),
      turnsPlayed: finiteNonNeg(parsed.turnsPlayed),
      monstersKilled: finiteNonNeg(parsed.monstersKilled),
      ownedSkills:
        parsed.ownedSkills &&
        typeof parsed.ownedSkills === 'object' &&
        !Array.isArray(parsed.ownedSkills)
          ? parsed.ownedSkills
          : {},
      heroMaxHp,
      baseHeroMaxHp,
      mode: resolvedMode,
      dailyBountyId,
      dailyBountyTier,
      dailyBountyDayKey,
      dailyBountyPowerMult:
        typeof parsed.dailyBountyPowerMult === 'number' &&
        Number.isFinite(parsed.dailyBountyPowerMult)
          ? parsed.dailyBountyPowerMult
          : undefined,
      dailyBountyChapterAnchor:
        typeof parsed.dailyBountyChapterAnchor === 'number' &&
        Number.isFinite(parsed.dailyBountyChapterAnchor)
          ? Math.max(1, Math.floor(parsed.dailyBountyChapterAnchor))
          : undefined,
      gearArmorReduction:
        typeof parsed.gearArmorReduction === 'number' &&
        Number.isFinite(parsed.gearArmorReduction)
          ? parsed.gearArmorReduction
          : 0,
      gearElemDmgBonus:
        typeof parsed.gearElemDmgBonus === 'number' && Number.isFinite(parsed.gearElemDmgBonus)
          ? parsed.gearElemDmgBonus
          : 0,
      gearCritDmgBonus:
        typeof parsed.gearCritDmgBonus === 'number' && Number.isFinite(parsed.gearCritDmgBonus)
          ? parsed.gearCritDmgBonus
          : 0,
      gearExtras,
      extraWaveTacticalSteps:
        typeof parsed.extraWaveTacticalSteps === 'number' &&
        Number.isFinite(parsed.extraWaveTacticalSteps)
          ? Math.max(0, Math.floor(parsed.extraWaveTacticalSteps))
          : (activeRelicGearIds.includes('relic_boots_windwalker') ? 1 : 0) +
            (activeRelicGearIds.includes('relic_boots_tide') ? 1 : 0),
      ballTiers,
      secondWindUsed: Boolean(parsed.secondWindUsed),
      startingBallDeckSize:
        typeof parsed.startingBallDeckSize === 'number' &&
        Number.isFinite(parsed.startingBallDeckSize) &&
        parsed.startingBallDeckSize >= 1
          ? Math.floor(parsed.startingBallDeckSize)
          : parsed.ballDeck.length,
      volleyBounceMana:
        typeof parsed.volleyBounceMana === 'number' &&
        Number.isFinite(parsed.volleyBounceMana) &&
        parsed.volleyBounceMana >= 0
          ? Math.floor(parsed.volleyBounceMana)
          : 0,
      waveKillChargeCount:
        typeof parsed.waveKillChargeCount === 'number' &&
        Number.isFinite(parsed.waveKillChargeCount) &&
        parsed.waveKillChargeCount >= 0
          ? Math.floor(parsed.waveKillChargeCount)
          : 0,
      verdantThornTurn: Boolean(parsed.verdantThornTurn),
      chronoFreeStepUsedWave:
        typeof parsed.chronoFreeStepUsedWave === 'number' &&
        Number.isFinite(parsed.chronoFreeStepUsedWave)
          ? Math.floor(parsed.chronoFreeStepUsedWave)
          : undefined,
      windwalkerStepCritPrimed: Boolean(parsed.windwalkerStepCritPrimed),
      realmId: parsed.realmId ?? chapterCfg.realmId,
      modifierId: parsed.modifierId ?? chapterCfg.modifierId,
      maxWaves: parsed.maxWaves ?? chapterCfg.maxWaves,
      monsters: hydratedMonsters,
      props: Array.isArray(parsed.props)
        ? parsed.props.map((p) => ({
            ...p,
            triggersThisTurn:
              typeof p.triggersThisTurn === 'number' &&
              Number.isFinite(p.triggersThisTurn) &&
              p.triggersThisTurn > 0
                ? Math.floor(p.triggersThisTurn)
                : 0,
          }))
        : [],
      wallBounceBonus: typeof parsed.wallBounceBonus === 'number' ? parsed.wallBounceBonus : 0,
      bossDamageBonus: typeof parsed.bossDamageBonus === 'number' ? parsed.bossDamageBonus : 0,
      vampireComboHeal: Boolean(parsed.vampireComboHeal),
      vampireHealStacks,
      manaOnKillBonus: typeof parsed.manaOnKillBonus === 'number' ? parsed.manaOnKillBonus : 0,
      robeWaveHealRatio:
        typeof parsed.robeWaveHealRatio === 'number' ? parsed.robeWaveHealRatio : 0,
      goldDropMultiplier:
        typeof parsed.goldDropMultiplier === 'number' &&
        Number.isFinite(parsed.goldDropMultiplier) &&
        parsed.goldDropMultiplier > 0
          ? parsed.goldDropMultiplier
          : Number(
              (
                1 +
                (activeSetCounts.fortune_seeker >= 2 ? 0.2 : 0) +
                (activeRelicGearIds.includes('relic_crown_fortune') ? 0.35 : 0)
              ).toFixed(4),
            ),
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
      runRelics: Array.isArray(parsed.runRelics)
        ? parsed.runRelics.filter((id) => ALL_RUN_RELIC_IDS.includes(id))
        : [],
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
      crystalsCollected: finiteNonNeg(parsed.crystalsCollected),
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
      pendingRelicChoices: Array.isArray(parsed.pendingRelicChoices)
        ? parsed.pendingRelicChoices
            .filter((o): o is RunRelicId[] => Array.isArray(o))
            .map((o) => o.filter((id) => ALL_RUN_RELIC_IDS.includes(id)))
            .filter((o) => o.length > 0)
        : [],
      lastRelicDropWave:
        typeof parsed.lastRelicDropWave === 'number' &&
        Number.isFinite(parsed.lastRelicDropWave) &&
        parsed.lastRelicDropWave >= 1
          ? Math.floor(parsed.lastRelicDropWave)
          : undefined,
      endlessStartFloor:
        typeof parsed.endlessStartFloor === 'number' &&
        Number.isFinite(parsed.endlessStartFloor) &&
        parsed.endlessStartFloor >= 1
          ? Math.floor(parsed.endlessStartFloor)
          : undefined,
      endlessBaselineBestWave:
        typeof parsed.endlessBaselineBestWave === 'number' &&
        Number.isFinite(parsed.endlessBaselineBestWave)
          ? Math.max(0, Math.floor(parsed.endlessBaselineBestWave))
          : undefined,
      guaranteedEventGems:
        typeof parsed.guaranteedEventGems === 'number' &&
        Number.isFinite(parsed.guaranteedEventGems) &&
        parsed.guaranteedEventGems > 0
          ? Math.round(parsed.guaranteedEventGems)
          : undefined,
      lastArcaneEventToast:
        typeof parsed.lastArcaneEventToast === 'string' && parsed.lastArcaneEventToast.length > 0
          ? parsed.lastArcaneEventToast
          : undefined,
      lastDamageCause: parsed.lastDamageCause,
      tacticalStepsLeft,
      damageBreakdown,
      turnShieldRatio,
      balls: hydratedBalls,
      events: [],
    };
  } catch {
    return null;
  }
}

export function loadAutoSavedRun(): CombatRunState | null {
  const ls = getSafeLocalStorage();
  if (!ls) return null;
  try {
    const raw = ls.getItem(AUTOSAVE_RUN_KEY);
    if (!raw) return null;
    const crash = readCheckpointCrash();
    if (crash && crash.count >= MAX_CHECKPOINT_CRASHES) {
      // v7.1: this checkpoint keeps crashing the battle — drop it instead of looping
      ls.removeItem(AUTOSAVE_RUN_KEY);
      clearNativeCheckpointMirror();
      clearCheckpointCrash();
      return null;
    }
    return parseAutoSavedRunJson(raw);
  } catch {
    return null;
  }
}

function clearNativeCheckpointMirror(): void {
  try {
    if (typeof Preferences?.remove === 'function') {
      void Promise.resolve(Preferences.remove({ key: AUTOSAVE_RUN_KEY })).catch(() => {});
    }
  } catch {
    // Ignore plugin errors in pure Node/test environments
  }
}

function writeNativeCheckpointMirror(serialized: string): void {
  try {
    if (typeof Preferences?.set === 'function') {
      void Promise.resolve(
        Preferences.set({ key: AUTOSAVE_RUN_KEY, value: serialized }),
      ).catch(() => {});
    }
  } catch {
    // Ignore plugin errors in pure Node/test environments
  }
}

export function persistAutoSavedRun(run: CombatRunState | null): void {
  bumpCheckpointHydrationEpoch();
  const ls = getSafeLocalStorage();
  const isTerminalOrDead =
    !run ||
    run.heroHp <= 0 ||
    run.phase === 'defeat_climax' ||
    run.phase === 'defeat_screen' ||
    run.phase === 'victory_ceremony' ||
    run.phase === 'boss_death_climax';

  if (isTerminalOrDead) {
    clearCheckpointCrash();
    if (ls) {
      try {
        ls.removeItem(AUTOSAVE_RUN_KEY);
      } catch {
        // Ignore storage errors
      }
    }
    clearNativeCheckpointMirror();
    return;
  }

  // progress past the turn that crashed clears the crash streak
  const crash = readCheckpointCrash();
  if (crash && run.turnsPlayed > crash.turns) clearCheckpointCrash();

  try {
    const serializable: SerializedRunState = {
      ...run,
      checkpointVersion: CHECKPOINT_VERSION,
      persistedTurnCounters: snapshotTurnCounters(run),
      dailyBountyId: run.dailyBountyId,
      dailyBountyTier: run.dailyBountyTier,
      dailyBountyDayKey: run.dailyBountyDayKey,
      endlessStartFloor:
        typeof run.endlessStartFloor === 'number' &&
        Number.isFinite(run.endlessStartFloor) &&
        run.endlessStartFloor >= 1
          ? Math.floor(run.endlessStartFloor)
          : undefined,
      endlessBaselineBestWave:
        typeof run.endlessBaselineBestWave === 'number' &&
        Number.isFinite(run.endlessBaselineBestWave)
          ? Math.max(0, Math.floor(run.endlessBaselineBestWave))
          : undefined,
      guaranteedEventGems:
        typeof run.guaranteedEventGems === 'number' &&
        Number.isFinite(run.guaranteedEventGems) &&
        run.guaranteedEventGems > 0
          ? Math.round(run.guaranteedEventGems)
          : undefined,
      tacticalStepsLeft:
        typeof run.tacticalStepsLeft === 'number' && Number.isFinite(run.tacticalStepsLeft)
          ? Math.max(0, Math.floor(run.tacticalStepsLeft))
          : undefined,
      damageBreakdown: sanitizeDamageBreakdown(run.damageBreakdown),
      turnShieldRatio:
        typeof run.turnShieldRatio === 'number' && Number.isFinite(run.turnShieldRatio)
          ? run.turnShieldRatio
          : undefined,
      vampireHealStacks:
        typeof run.vampireHealStacks === 'number' && Number.isFinite(run.vampireHealStacks)
          ? Math.max(0, Math.floor(run.vampireHealStacks))
          : undefined,
      monsters: run.monsters.map((m) => sanitizeMonsterCheckpoint(m)),
      balls: run.balls.map((b) => ({
        ...b,
        piercedIds: Array.from(b.piercedIds),
        clonedGateIds: Array.isArray(b.clonedGateIds) ? [...b.clonedGateIds] : undefined,
        isCloneGateCopy: b.isCloneGateCopy ? true : undefined,
        portalUses: typeof b.portalUses === 'number' && b.portalUses > 0 ? b.portalUses : undefined,
        portalCooldownMs:
          typeof b.portalCooldownMs === 'number' && b.portalCooldownMs > 0
            ? b.portalCooldownMs
            : undefined,
        homingRedirects:
          typeof b.homingRedirects === 'number' && b.homingRedirects > 0
            ? b.homingRedirects
            : undefined,
        prismHits: typeof b.prismHits === 'number' && b.prismHits > 0 ? b.prismHits : undefined,
        daggerPierceLeft:
          typeof b.daggerPierceLeft === 'number' &&
          Number.isFinite(b.daggerPierceLeft) &&
          b.daggerPierceLeft > 0
            ? Math.floor(b.daggerPierceLeft)
            : undefined,
        tempFrostEnchant: b.tempFrostEnchant ? true : undefined,
        tempFireEnchant: b.tempFireEnchant ? true : undefined,
        gravityRedirected: b.gravityRedirected ? true : undefined,
      })),
      events: [],
    };
    const serialized = JSON.stringify(serializable);
    if (ls) {
      try {
        ls.setItem(AUTOSAVE_RUN_KEY, serialized);
      } catch {
        // Ignore quota errors in restricted WebViews
      }
    }
    writeNativeCheckpointMirror(serialized);
  } catch {
    // Ignore serialization errors
  }
}

export async function hydrateCheckpointFromNativePreferences(
  shouldApply: () => boolean = () => true,
): Promise<CombatRunState | null> {
  const startEpoch = checkpointHydrationEpoch;
  const ls = getSafeLocalStorage();
  let preAwaitLocal: string | null = null;
  if (ls) {
    try {
      preAwaitLocal = ls.getItem(AUTOSAVE_RUN_KEY);
    } catch {
      preAwaitLocal = null;
    }
  }

  // If localStorage already holds a valid checkpoint, do not overwrite it
  if (preAwaitLocal && parseAutoSavedRunJson(preAwaitLocal) !== null) {
    return null;
  }

  try {
    if (typeof Preferences?.get !== 'function') {
      return null;
    }
    const { value } = await Preferences.get({ key: AUTOSAVE_RUN_KEY });
    if (!value || checkpointHydrationEpoch !== startEpoch || !shouldApply()) {
      return null;
    }

    // Abort if localStorage changed while awaiting native Preferences
    if (ls) {
      try {
        if (ls.getItem(AUTOSAVE_RUN_KEY) !== preAwaitLocal) {
          return null;
        }
      } catch {
        // Ignore read error
      }
    }

    const hydrated = parseAutoSavedRunJson(value);
    if (!hydrated) {
      return null;
    }

    if (ls) {
      try {
        ls.setItem(AUTOSAVE_RUN_KEY, value);
      } catch {
        // Ignore quota error
      }
    }
    return hydrated;
  } catch {
    return null;
  }
}

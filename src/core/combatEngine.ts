import {
  computeDailyBountyDifficultyProfile,
  computeHeroTotalStats,
  getChapterById,
} from './catalog';
import {
  BOARD,
  type BallKind,
  type BattleMode,
  type CombatRunState,
  type DailyBountyBossId,
  type DailyBountyTier,
  type PersistentSave,
  type SimBall,
  TOTAL_CAMPAIGN_CHAPTERS,
} from './contracts';
import { getDailyBountyById, getLocalDayKey } from './mageArsenalCatalog';
import {
  computeAimPreview,
  fireVolley,
  recallVolleyEarly,
  spawnSingleLaunchBall,
  stepSingleBallCCD,
} from './engine/ballPhysicsAndCcd';
import { triggerCompanionPetSupport } from './engine/damageAndMonsters';
import {
  applyTurnEndMageAndKeystoneEffects,
  computeIncomingThreat,
  enterEnemyAttackPhase,
  enterEnemyMarchPhase,
  stepEnemyProjectiles,
} from './engine/enemyPhaseAndThreat';
import {
  BOSS_DEATH_CLIMAX_MS,
  DEFEAT_CLIMAX_MS,
  DEFEAT_SCREEN_MS,
  DEFAULT_LAUNCH_INTERVAL_MS,
  FIXED_PHYSICS_DT,
  HERO_CATCH_DURATION_MS,
  MAX_SHIELD_RATIO,
  VICTORY_CEREMONY_MS,
  computeXpToNext,
  offerRunRelicChoice,
  deriveInitialRunLoadout,
  enterBossDeathClimax,
  getSetCount,
  getWaveTacticalSteps,
  hasRelicGear,
  nextRandom,
  recordDamageAttribution,
} from './engine/engineTypesAndState';
import {
  advanceWaveWithHeal,
  enterAimingPhase,
  spawnWave,
} from './engine/propsAndWaves';
import {
  applySkillChoice,
  castActiveMageNova,
  resolveArcaneEventChoice,
  rollSkillChoices,
} from './engine/ultimatesAndProgression';

export {
  applySkillChoice,
  castActiveMageNova,
  computeAimPreview,
  computeIncomingThreat,
  fireVolley,
  recallVolleyEarly,
  recordDamageAttribution,
  resolveArcaneEventChoice,
};

export function performTacticalStep(state: CombatRunState, dir: -1 | 1): boolean {
  const chronoFreeAvailable =
    getSetCount(state, 'chrono_weaver') >= 2 && state.chronoFreeStepUsedWave !== state.wave;
  if (state.phase !== 'aiming' || ((state.tacticalStepsLeft ?? 0) <= 0 && !chronoFreeAvailable)) {
    return false;
  }
  if (dir !== -1 && dir !== 1) {
    return false;
  }
  const minHeroX = BOARD.left + 45;
  const maxHeroX = BOARD.right - 45;
  if (
    (dir === -1 && state.heroX <= minHeroX + 1e-4) ||
    (dir === 1 && state.heroX >= maxHeroX - 1e-4)
  ) {
    return false;
  }
  const nextX = Math.max(minHeroX, Math.min(maxHeroX, state.heroX + dir * BOARD.tileSize));
  if (Math.abs(nextX - state.heroX) <= 1e-4) {
    return false;
  }
  state.heroX = nextX;
  state.heroPrevX = nextX;

  let healedAmt = 0;
  let shieldGained = 0;
  if (chronoFreeAvailable) {
    state.chronoFreeStepUsedWave = state.wave;
    if (state.heroHp > 0 && state.heroHp < state.heroMaxHp) {
      const rawHeal = Math.max(1, Math.round(state.heroMaxHp * 0.05));
      healedAmt = Math.min(state.heroMaxHp - state.heroHp, rawHeal);
      state.heroHp += healedAmt;
    }
  } else {
    state.tacticalStepsLeft = Math.max(0, (state.tacticalStepsLeft ?? 0) - 1);
  }

  // relic_boots_windwalker grants 14% gale shield and primes guaranteed crit (+25%) on next hit
  if (hasRelicGear(state, 'relic_boots_windwalker') && state.heroHp > 0) {
    const rawShield = Math.max(1, Math.round(state.heroMaxHp * 0.14));
    const maxShield = Math.floor(state.heroMaxHp * MAX_SHIELD_RATIO);
    const prevShield = state.heroShield;
    state.heroShield = Math.min(maxShield, state.heroShield + rawShield);
    shieldGained = Math.max(0, state.heroShield - prevShield);
    state.windwalkerStepCritPrimed = true;
  }

  if (healedAmt > 0 || shieldGained > 0) {
    if (getSetCount(state, 'verdant_pact') >= 4) {
      state.verdantThornTurn = true;
    }
    state.events.push({
      type: 'hero_healed',
      amount: healedAmt,
      shieldGained,
    });
  }
  return true;
}

/** v7.2: highest floor an endless run may skip ahead to (best record − 5, never below 1). */
export function getEndlessSkipStartFloor(bestFloor: number): number {
  return Math.max(1, Math.floor(Number.isFinite(bestFloor) ? bestFloor : 0) - 5);
}

/**
 * v7.2: start a fresh endless run on `floor` instead of floor 1. Catch-up: the run levels to
 * ⌊floor×0.8⌋ with that many chained skill picks, plus ⌊floor/5⌋ relic 1-of-3 offers.
 */
export function applyEndlessStartFloor(state: CombatRunState, floor: number): void {
  const start = Math.floor(floor);
  if (state.mode !== 'endless_tower' || start <= 1 || state.wave !== 1) return;
  state.endlessStartFloor = start;
  state.monsters = [];
  state.props = [];
  state.enemyProjectiles = [];
  state.events = [];
  state.pendingArcaneEvent = null;
  state.wave = start;
  spawnWave(state, start, false);
  const targetLevel = Math.max(1, Math.floor(start * 0.8));
  const levels = targetLevel - state.level;
  if (levels > 0) {
    state.level = targetLevel;
    state.xp = 0;
    state.xpToNext = computeXpToNext(targetLevel);
    state.pendingLevelUps += levels;
  }
  let queuedCatchupRelics = 0;
  for (let i = 0; i < Math.floor(start / 5); i += 1) {
    const preferMythic = ((i + 1) * 5) % 10 === 0;
    if (offerRunRelicChoice(state, 1301 + i * 17, preferMythic)) {
      queuedCatchupRelics += 1;
    }
  }
  if (queuedCatchupRelics > 0) {
    state.lastRelicDropWave = Math.floor(start / 5) * 5 || undefined;
  }
  if (state.pendingLevelUps > 0) {
    state.skillChoices = rollSkillChoices(state);
    state.phase = 'skill_picker';
    state.phaseElapsedMs = 0;
    state.phaseDurationMs = 0;
  }
}

export function createCombatRun(
  chapterId: number,
  save: PersistentSave,
  mode?: BattleMode,
  seedOverride?: number,
): CombatRunState;
export function createCombatRun(
  chapterId: number,
  save: PersistentSave,
  seedOverride?: number,
): CombatRunState;
export function createCombatRun(
  chapterId: number,
  save: PersistentSave,
  modeOrSeed: BattleMode | number = 'campaign',
  seedArg?: number,
): CombatRunState {
  const mode: BattleMode =
    typeof modeOrSeed === 'string'
      ? modeOrSeed
      : chapterId <= 0
        ? 'endless_tower'
        : 'campaign';
  const seed = typeof modeOrSeed === 'number' ? modeOrSeed : seedArg;

  const chapter = getChapterById(mode === 'endless_tower' ? 0 : chapterId);
  const heroStats = computeHeroTotalStats(save);
  const safeSeed = (seed ?? (Date.now() >>> 0)) || 135792468;
  const loadout = deriveInitialRunLoadout(save, chapter, heroStats.maxHp);

  const state: CombatRunState = {
    seed: safeSeed,
    rngState: safeSeed | 0,
    mode,
    chapterId: chapter.id,
    realmId: chapter.realmId,
    chapterName: chapter.name,
    modifierId: loadout.modifierId,
    boardBgPath: chapter.boardBgPath,
    wave: 1,
    maxWaves: mode === 'endless_tower' ? 999 : mode === 'daily_bounty' ? 5 : chapter.maxWaves,
    ...(mode === 'endless_tower'
      ? { endlessBaselineBestWave: Math.max(0, Math.floor(save.endlessBestWave ?? 0)) }
      : {}),
    phase: 'aiming',
    phaseElapsedMs: 0,
    phaseDurationMs: 0,

    heroX: (BOARD.left + BOARD.right) * 0.5,
    heroPrevX: (BOARD.left + BOARD.right) * 0.5,
    firstLandedBallX: null,
    heroHp: heroStats.maxHp,
    heroMaxHp: heroStats.maxHp,
    baseHeroMaxHp: heroStats.maxHp,
    heroShield: loadout.starterShield,
    baseBallAtk: heroStats.atk,
    atkMultiplier: 1.0,
    critRate: loadout.critRate,
    wallBounceBonus: loadout.wallBounceBonus,
    bossDamageBonus: loadout.bossDamageBonus,
    vampireComboHeal: false,
    vampireHealStacks: 0,
    manaOnKillBonus: 0,
    robeWaveHealRatio: loadout.robeWaveHealRatio,
    goldDropMultiplier: loadout.goldDropMultiplier,
    clutchGateAvailable: true,
    chilledBallPenalty: 0,

    activeMageId: loadout.activeMageId,
    mageStars: loadout.mageStars,
    activeSetCounts: loadout.activeSetCounts,
    activeRelicGearIds: loadout.activeRelicGearIds,
    activeKeystoneIds: loadout.activeKeystoneIds,
    runRelics: [],

    freezeChanceBonus: loadout.freezeChanceBonus,
    reactionDamageBonus: loadout.reactionDamageBonus,
    flankDamageBonus: loadout.flankDamageBonus,
    bossBreakMultiplier: loadout.bossBreakMultiplier,
    ultChargeMultiplier: loadout.ultChargeMultiplier,
    waveStartShieldRatio: loadout.waveStartShieldRatio,
    launchIntervalMs: loadout.launchIntervalMs,
    gearArmorReduction: loadout.gearArmorReduction,
    gearElemDmgBonus: loadout.gearElemDmgBonus,
    gearCritDmgBonus: loadout.gearCritDmgBonus,
    gearExtras: loadout.gearExtras,
    extraWaveTacticalSteps: loadout.extraWaveTacticalSteps,
    ballTiers: loadout.starterDeck.reduce<Partial<Record<BallKind, number>>>((acc, kind) => {
      if (kind !== 'normal' && acc[kind] === undefined) {
        acc[kind] = 1;
      }
      return acc;
    }, {}),

    evadeCharges: loadout.starterEvade,
    overchargeTempLightning: false,
    overchargePierceCrit: false,
    isFreeUltVolley: false,
    isFreeWaveAdvance: false,
    barrelExplosionsCount: 0,
    arcaneStormTriggeredThisTurn: false,
    chainBloomUsedThisTurn: false,
    aegisRipostePrimed: false,
    verdantThornTurn: false,
    windwalkerStepCritPrimed: false,
    killsTowardVampireFang: 0,
    volleyLaunchedCount: 0,
    volleyTotalCount: loadout.starterDeck.length,
    volleyHourglassStartIdx: null,
    pendingArcaneEvent: null,
    tacticalStepsLeft: getWaveTacticalSteps(loadout.activeMageId, loadout.extraWaveTacticalSteps),
    damageBreakdown: {},

    activePetId: loadout.activePetId,
    petLevel: loadout.petLevel,
    petCastCd: 2,

    level: 1,
    xp: 0,
    xpToNext: computeXpToNext(1),
    pendingLevelUps: 0,
    skillChoices: [],
    ownedSkills: {},

    manaCharge: loadout.manaCharge,
    ballDeck: loadout.starterDeck,
    startingBallDeckSize: loadout.starterDeck.length,
    launchQueue: [],
    launchAimDir: { x: 0, y: -1 },
    launchTimerMs: 0,
    balls: [],

    monsters: [],
    props: [],
    enemyProjectiles: [],

    combo: 0,
    maxCombo: 0,
    lastComboHitMs: 0,
    flightElapsedMs: 0,
    speedScale: 1,
    userSpeedScale: 1,

    hasDeathBlast: false,
    hasTurnShield: false,
    turnShieldRatio: 0,
    goldCollected: 0,
    gemsCollected: 0,
    crystalsCollected: 0,
    monstersKilled: 0,
    turnsPlayed: 0,

    events: [],
  };

  spawnWave(state, 1, false);
  return state;
}

export function createDailyBountyCombatRun(
  save: PersistentSave,
  opts: { bountyId: DailyBountyBossId; bountyTier: DailyBountyTier; dayKey?: string },
  seedOverride?: number,
): CombatRunState {
  const bounty = getDailyBountyById(opts.bountyId);
  const tier: DailyBountyTier =
    opts.bountyTier === 2 || opts.bountyTier === 3 || opts.bountyTier === 4 ? opts.bountyTier : 1;
  const bountyDayKey =
    typeof opts.dayKey === 'string' && opts.dayKey.trim().length > 0
      ? opts.dayKey.trim()
      : getLocalDayKey();
  const profile = computeDailyBountyDifficultyProfile(save, bounty.id, tier);
  const anchorChId = Math.max(
    1,
    Math.min(TOTAL_CAMPAIGN_CHAPTERS, profile.anchorChapter || save.unlockedChapter || 1),
  );
  const baseChapter = getChapterById(anchorChId);
  const bountyChapter = {
    ...baseChapter,
    realmId: bounty.realmId,
    name: bounty.title,
    boardBgPath: bounty.boardBgPath,
    dioramaBgPath: bounty.dioramaBgPath,
    maxWaves: 5,
    modifierId: bounty.modifierId,
    bossKind: bounty.bossKind,
    bossName: bounty.name,
    bossSpritePath: bounty.bossSpritePath,
  };
  const heroStats = computeHeroTotalStats(save);
  const safeSeed = (seedOverride ?? (Date.now() >>> 0)) || 135792468;
  const loadout = deriveInitialRunLoadout(save, bountyChapter, heroStats.maxHp);

  const state: CombatRunState = {
    seed: safeSeed,
    rngState: safeSeed | 0,
    mode: 'daily_bounty',
    chapterId: anchorChId,
    realmId: bounty.realmId,
    chapterName: bounty.title,
    modifierId: bounty.modifierId,
    boardBgPath: bounty.boardBgPath,
    wave: 1,
    maxWaves: 5,
    phase: 'aiming',
    phaseElapsedMs: 0,
    phaseDurationMs: 0,
    dailyBountyId: bounty.id,
    dailyBountyTier: tier,
    dailyBountyDayKey: bountyDayKey,
    dailyBountyPowerMult: profile.powerHpMult,
    dailyBountyChapterAnchor: profile.anchorChapter,

    heroX: (BOARD.left + BOARD.right) * 0.5,
    heroPrevX: (BOARD.left + BOARD.right) * 0.5,
    firstLandedBallX: null,
    heroHp: heroStats.maxHp,
    heroMaxHp: heroStats.maxHp,
    baseHeroMaxHp: heroStats.maxHp,
    heroShield: loadout.starterShield,
    baseBallAtk: heroStats.atk,
    atkMultiplier: 1.0,
    critRate: loadout.critRate,
    wallBounceBonus: loadout.wallBounceBonus,
    bossDamageBonus: loadout.bossDamageBonus,
    vampireComboHeal: false,
    vampireHealStacks: 0,
    manaOnKillBonus: 0,
    robeWaveHealRatio: loadout.robeWaveHealRatio,
    goldDropMultiplier: loadout.goldDropMultiplier,
    clutchGateAvailable: true,
    chilledBallPenalty: 0,

    activeMageId: loadout.activeMageId,
    mageStars: loadout.mageStars,
    activeSetCounts: loadout.activeSetCounts,
    activeRelicGearIds: loadout.activeRelicGearIds,
    activeKeystoneIds: loadout.activeKeystoneIds,
    runRelics: [],

    freezeChanceBonus: loadout.freezeChanceBonus,
    reactionDamageBonus: loadout.reactionDamageBonus,
    flankDamageBonus: loadout.flankDamageBonus,
    bossBreakMultiplier: loadout.bossBreakMultiplier,
    ultChargeMultiplier: loadout.ultChargeMultiplier,
    waveStartShieldRatio: loadout.waveStartShieldRatio,
    launchIntervalMs: loadout.launchIntervalMs,
    gearArmorReduction: loadout.gearArmorReduction,
    gearElemDmgBonus: loadout.gearElemDmgBonus,
    gearCritDmgBonus: loadout.gearCritDmgBonus,
    gearExtras: loadout.gearExtras,
    extraWaveTacticalSteps: loadout.extraWaveTacticalSteps,
    ballTiers: loadout.starterDeck.reduce<Partial<Record<BallKind, number>>>((acc, kind) => {
      if (kind !== 'normal' && acc[kind] === undefined) {
        acc[kind] = 1;
      }
      return acc;
    }, {}),

    evadeCharges: loadout.starterEvade,
    overchargeTempLightning: false,
    overchargePierceCrit: false,
    isFreeUltVolley: false,
    isFreeWaveAdvance: false,
    barrelExplosionsCount: 0,
    arcaneStormTriggeredThisTurn: false,
    chainBloomUsedThisTurn: false,
    aegisRipostePrimed: false,
    verdantThornTurn: false,
    windwalkerStepCritPrimed: false,
    killsTowardVampireFang: 0,
    volleyLaunchedCount: 0,
    volleyTotalCount: loadout.starterDeck.length,
    volleyHourglassStartIdx: null,
    pendingArcaneEvent: null,
    tacticalStepsLeft: getWaveTacticalSteps(loadout.activeMageId, loadout.extraWaveTacticalSteps),
    damageBreakdown: {},

    activePetId: loadout.activePetId,
    petLevel: loadout.petLevel,
    petCastCd: 2,

    level: 1,
    xp: 0,
    xpToNext: computeXpToNext(1),
    pendingLevelUps: 0,
    skillChoices: [],
    ownedSkills: {},

    manaCharge: loadout.manaCharge,
    ballDeck: loadout.starterDeck,
    startingBallDeckSize: loadout.starterDeck.length,
    launchQueue: [],
    launchAimDir: { x: 0, y: -1 },
    launchTimerMs: 0,
    balls: [],

    monsters: [],
    props: [],
    enemyProjectiles: [],

    combo: 0,
    maxCombo: 0,
    lastComboHitMs: 0,
    flightElapsedMs: 0,
    speedScale: 1,
    userSpeedScale: 1,

    hasDeathBlast: false,
    hasTurnShield: false,
    turnShieldRatio: 0,
    goldCollected: 0,
    gemsCollected: 0,
    crystalsCollected: 0,
    monstersKilled: 0,
    turnsPlayed: 0,

    events: [],
  };

  spawnWave(state, 1, false);
  return state;
}

export function stepCombatSimulation(state: CombatRunState, dtSec: number): void {
  if (!Number.isFinite(dtSec) || dtSec <= 0) return;
  if (!Array.isArray(state.props)) {
    state.props = [];
  }
  if (!Array.isArray(state.runRelics)) {
    state.runRelics = [];
  }

  const clampedTotalSec = Math.min(dtSec, 2.0);
  let remainingSec = clampedTotalSec;

  while (remainingSec > 1e-6) {
    if (
      state.phase === 'aiming' ||
      state.phase === 'skill_picker' ||
      state.phase === 'victory_ceremony' ||
      state.phase === 'defeat_screen'
    ) {
      state.phaseElapsedMs += remainingSec * 1000;
      return;
    }

    if (state.phase === 'boss_death_climax') {
      const sliceMs = Math.min(
        remainingSec * 1000,
        BOSS_DEATH_CLIMAX_MS - state.phaseElapsedMs + 0.01,
      );
      const prevMs = state.phaseElapsedMs;
      state.phaseElapsedMs += sliceMs;
      remainingSec -= sliceMs / 1000;

      const prevBucket = Math.floor(prevMs / 240);
      const nextBucket = Math.floor(
        Math.min(state.phaseElapsedMs, BOSS_DEATH_CLIMAX_MS - 1) / 240,
      );
      for (let bucket = prevBucket + 1; bucket <= nextBucket; bucket += 1) {
        const fxX = BOARD.left + 90 + nextRandom(state) * (BOARD.right - BOARD.left - 180);
        const fxY = BOARD.top + 80 + nextRandom(state) * 260;
        const palette = [0xfbbf24, 0x38bdf8, 0xf472b6, 0x4ade80];
        const color = palette[bucket % palette.length] ?? 0xfbbf24;
        state.events.push({
          type: 'vfx_explosion',
          x: fxX,
          y: fxY,
          radius: 150,
          color,
        });
      }

      if (state.phaseElapsedMs >= BOSS_DEATH_CLIMAX_MS) {
        state.phase = 'victory_ceremony';
        state.phaseElapsedMs = 0;
        state.phaseDurationMs = VICTORY_CEREMONY_MS;
        return;
      }
      continue;
    }

    if (state.phase === 'defeat_climax') {
      const sliceMs = Math.min(remainingSec * 1000, DEFEAT_CLIMAX_MS - state.phaseElapsedMs + 0.01);
      state.phaseElapsedMs += sliceMs;
      remainingSec -= sliceMs / 1000;

      if (state.phaseElapsedMs >= DEFEAT_CLIMAX_MS) {
        state.phase = 'defeat_screen';
        state.phaseElapsedMs = 0;
        state.phaseDurationMs = DEFEAT_SCREEN_MS;
        return;
      }
      continue;
    }

    if (state.phase === 'shooting') {
      const realSliceSec = Math.min(remainingSec, FIXED_PHYSICS_DT);
      remainingSec -= realSliceSec;
      const realSliceMs = realSliceSec * 1000;

      state.phaseElapsedMs += realSliceMs;
      state.flightElapsedMs += realSliceMs;

      const minAutoScale: 1 | 2 | 3 =
        state.flightElapsedMs > 5500 ? 3 : state.flightElapsedMs > 3200 ? 2 : 1;
      if (state.speedScale < minAutoScale) {
        state.speedScale = minAutoScale;
      }

      const speedMult = state.speedScale;
      const simSliceMs = realSliceMs * speedMult;
      const launchInterval = Math.max(24, state.launchIntervalMs ?? DEFAULT_LAUNCH_INTERVAL_MS);

      if (state.launchQueue.length > 0) {
        state.launchTimerMs += simSliceMs;
        while (state.launchQueue.length > 0 && state.launchTimerMs >= launchInterval) {
          state.launchTimerMs -= launchInterval;
          const nextKind = state.launchQueue.shift();
          if (nextKind) {
            spawnSingleLaunchBall(state, nextKind);
          }
        }
      }

      for (let sub = 0; sub < speedMult; sub += 1) {
        const spawnedClones: SimBall[] = [];
        for (const ball of state.balls) {
          if (!ball.active) continue;
          stepSingleBallCCD(state, ball, realSliceSec, spawnedClones);
        }
        if (spawnedClones.length > 0) {
          state.balls.push(...spawnedClones);
        }

        if (state.wave >= state.maxWaves && state.monsters.length === 0) {
          enterBossDeathClimax(state);
          return;
        }
      }

      if (state.flightElapsedMs > 11500) {
        recallVolleyEarly(state);
      }

      const allLanded = state.launchQueue.length === 0 && state.balls.every((b) => !b.active);
      if (allLanded) {
        state.balls = [];

        if (state.isFreeUltVolley) {
          // Free ult volley (Ember overcharge) is a free action: no turn is consumed and enemies don't act.
          // A board cleared by it takes the same free wave-advance path as other ults' instant damage.
          state.isFreeUltVolley = false;
          if (state.wave >= state.maxWaves && state.monsters.length === 0 && state.heroHp > 0) {
            enterBossDeathClimax(state);
            return;
          }
          if (state.monsters.length === 0 && state.wave < state.maxWaves) {
            state.isFreeWaveAdvance = true;
            if (enterEnemyMarchPhase(state)) return;
            continue;
          }
          if (state.pendingLevelUps > 0) {
            state.skillChoices = rollSkillChoices(state);
            state.phase = 'skill_picker';
            state.phaseElapsedMs = 0;
            state.phaseDurationMs = 0;
            return;
          }
          enterAimingPhase(state);
          return;
        }

        state.overchargeTempLightning = false;
        state.overchargePierceCrit = false;
        state.aegisRipostePrimed = false;

        state.heroPrevX = state.heroX;
        state.heroX = state.firstLandedBallX ?? state.heroX;
        state.phase = 'hero_catch_move';
        state.phaseElapsedMs = 0;
        state.phaseDurationMs = HERO_CATCH_DURATION_MS;
      }
      continue;
    }

    if (state.phase === 'hero_catch_move') {
      const neededMs = Math.max(0, state.phaseDurationMs - state.phaseElapsedMs);
      const sliceMs = Math.min(remainingSec * 1000, neededMs + 0.01);
      state.phaseElapsedMs += sliceMs;
      remainingSec -= sliceMs / 1000;

      if (state.phaseElapsedMs >= state.phaseDurationMs) {
        const enteredClimax = enterEnemyAttackPhase(state);
        if (enteredClimax) return;
      }
      continue;
    }

    if (state.phase === 'enemy_attack') {
      const neededMs = Math.max(0, state.phaseDurationMs - state.phaseElapsedMs);
      const sliceMs = Math.min(remainingSec * 1000, Math.min(16, neededMs + 0.01));
      state.phaseElapsedMs += sliceMs;
      remainingSec -= sliceMs / 1000;

      if (stepEnemyProjectiles(state, sliceMs)) {
        return;
      }
      continue;
    }

    if (state.phase === 'enemy_march') {
      const neededMs = Math.max(0, state.phaseDurationMs - state.phaseElapsedMs);
      const sliceMs = Math.min(remainingSec * 1000, neededMs + 0.01);
      state.phaseElapsedMs += sliceMs;
      remainingSec -= sliceMs / 1000;

      if (state.phaseElapsedMs >= state.phaseDurationMs) {
        if (state.wave >= state.maxWaves && state.monsters.length === 0 && state.heroHp > 0) {
          state.isFreeWaveAdvance = false;
          enterBossDeathClimax(state);
          return;
        }

        if (state.isFreeWaveAdvance) {
          state.isFreeWaveAdvance = false;
        } else {
          state.turnsPlayed += 1;
          applyTurnEndMageAndKeystoneEffects(state);
          triggerCompanionPetSupport(state);
        }

        if (state.wave >= state.maxWaves && state.monsters.length === 0 && state.heroHp > 0) {
          enterBossDeathClimax(state);
          return;
        }
        if (state.monsters.length === 0 && state.wave < state.maxWaves) {
          advanceWaveWithHeal(state);
        }

        if (state.pendingLevelUps > 0) {
          state.skillChoices = rollSkillChoices(state);
          state.phase = 'skill_picker';
          state.phaseElapsedMs = 0;
          state.phaseDurationMs = 0;
          return;
        }

        enterAimingPhase(state);
        return;
      }
      continue;
    }
  }
}

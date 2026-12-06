import {
  computeHeroTotalStats,
  getChapterById,
} from './catalog';
import {
  BOARD,
  type BattleMode,
  type CombatRunState,
  type PersistentSave,
  type SimBall,
} from './contracts';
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
  stepEnemyProjectiles,
} from './engine/enemyPhaseAndThreat';
import {
  BOSS_DEATH_CLIMAX_MS,
  DEFEAT_CLIMAX_MS,
  DEFEAT_SCREEN_MS,
  DEFAULT_LAUNCH_INTERVAL_MS,
  FIXED_PHYSICS_DT,
  HERO_CATCH_DURATION_MS,
  VICTORY_CEREMONY_MS,
  computeXpToNext,
  deriveInitialRunLoadout,
  enterBossDeathClimax,
  nextRandom,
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
  resolveArcaneEventChoice,
};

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
    maxWaves: mode === 'endless_tower' ? 999 : chapter.maxWaves,
    phase: 'aiming',
    phaseElapsedMs: 0,
    phaseDurationMs: 0,

    heroX: (BOARD.left + BOARD.right) * 0.5,
    heroPrevX: (BOARD.left + BOARD.right) * 0.5,
    firstLandedBallX: null,
    heroHp: heroStats.maxHp,
    heroMaxHp: heroStats.maxHp,
    heroShield: loadout.starterShield,
    baseBallAtk: heroStats.atk,
    atkMultiplier: 1.0,
    critRate: loadout.critRate,
    wallBounceBonus: loadout.wallBounceBonus,
    bossDamageBonus: loadout.bossDamageBonus,
    vampireComboHeal: false,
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

    evadeCharges: loadout.starterEvade,
    overchargeTempLightning: false,
    overchargePierceCrit: false,
    isFreeUltVolley: false,
    isFreeWaveAdvance: false,
    barrelExplosionsCount: 0,
    arcaneStormTriggeredThisTurn: false,
    chainBloomUsedThisTurn: false,
    aegisRipostePrimed: false,
    killsTowardVampireFang: 0,
    volleyLaunchedCount: 0,
    volleyTotalCount: loadout.starterDeck.length,
    volleyHourglassStartIdx: null,
    pendingArcaneEvent: null,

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
          state.isFreeUltVolley = false;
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

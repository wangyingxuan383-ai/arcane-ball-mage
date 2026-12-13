import { type ChapterConfig, REALM_BOSS_ECHO_META } from '../catalog';
import {
  BOARD,
  type BoardPropKind,
  type CombatRunState,
  type EnemyProjectileEntity,
  type IncomingThreatPreview,
  type MonsterEntity,
  type MonsterKind,
  gridCellCenter,
  gridCellFeetPos,
} from '../contracts';
import {
  computeEffectiveMonsterDamage,
  damageMonster,
  resolveMonsterFootprintProps,
  shredBossBreakGauge,
  setResolvingEnemyAttackPhase,
} from './damageAndMonsters';
import {
  BASELINE_HERO_MAX_HP,
  ENEMY_ATTACK_ACTIVE_MS,
  ENEMY_ATTACK_IDLE_MS,
  ENEMY_MARCH_DURATION_MS,
  canOccupyGrid,
  checkAndTriggerSecondWind,
  computeBossSlamColumns,
  enterBossDeathClimax,
  enterDefeatClimax,
  getCounters,
  getEffectiveChapterConfig,
  getSetCount,
  hasKeystone,
  hasRelicGear,
  hasRunRelic,
  isWithinTileRadius,
  nextRandom,
  MAX_SHIELD_RATIO,
} from './engineTypesAndState';
import {
  advanceWaveWithHeal,
  createMonsterFromSpec,
  getEnemyDifficultyScales,
  removePropWithLinkedPartner,
  spawnBoardPropDeterministic,
  spawnBoardPropOnFreeCell,
} from './propsAndWaves';

export { checkAndTriggerSecondWind, computeBossSlamColumns };

/** Max living monsters before the next wave is held back (6×8 board). */
export const BOARD_CROWD_HOLD_THRESHOLD = 15;

export function applyMonsterAilmentAtkMultiplier(
  rawDamage: number,
  isBurned: boolean,
  isParalyzed: boolean,
): number {
  if (rawDamage <= 0) return 0;
  let mult = 1;
  if (isBurned) mult *= 0.78;
  if (isParalyzed) mult *= 0.8;
  return mult < 1 ? Math.max(1, Math.round(rawDamage * mult)) : rawDamage;
}

/**
 * Per-chapter enemy ATK curve applied to boss slams & breaches, normalised to the historical
 * Ch.2 baseline (0.85) so early onboarding tweaks don't distort mid/late boss slams.
 */
const BOSS_ATK_CURVE_REF = 0.85;

function bossAtkCurveFactor(
  chapterId: number,
  isEndless: boolean,
  isCampaign = !isEndless,
): number {
  if (!isEndless && chapterId <= 1) return 1;
  return getEnemyDifficultyScales(chapterId, isEndless, isCampaign).atk / BOSS_ATK_CURVE_REF;
}

/**
 * v7.1: max share of the hero's max HP that ONE enemy turn (all ranged hits, slams and breaches
 * together) can remove. Deaths now take 2+ bad turns instead of one surprise full-HP spike.
 */
export const MAX_ENEMY_TURN_HP_LOSS_SHARE = 0.5;
/** Once-per-battle clutch save triggers on a lethal hit while at or above this HP share. */
export const CLUTCH_GATE_MIN_HP_SHARE = 0.25;

/** Clamp one incoming hit so the enemy turn's total HP loss stays within the per-turn budget. */
function clampToEnemyTurnBudget(
  damage: number,
  shield: number,
  budgetLeft: number,
  shieldBreakMult = 1,
): number {
  if (damage <= 0) return damage;
  const effectiveShield =
    shieldBreakMult > 1 ? Math.floor(Math.max(0, shield) / shieldBreakMult) : Math.max(0, shield);
  return Math.max(0, Math.min(damage, Math.floor(Math.max(0, budgetLeft) + effectiveShield)));
}

/** Max share of the hero's max HP a single turn-14+ enrage slam may deal. */
export const BOSS_ENRAGE_MAX_HERO_HP_SHARE = 0.7;
/** Share of a boss/mini-boss max HP restored by one shaman heal beam. */
export const SHAMAN_BOSS_HEAL_SHARE = 0.08;

export function computeBossBoulderDamage(
  m: MonsterEntity,
  chapter: ChapterConfig,
  upcomingTurnCounter: number,
  isEndless = false,
  heroMaxHp?: number,
  isCampaign = !isEndless,
): number {
  const isCh1Prologue = !isEndless && chapter.id === 1;
  // v7.0: Boss acts every turn (alternating 3-col slam w/ 25% splash + signature active skill),
  // so Ch.1 prologue boulder scaling is tuned from 1.86 -> 1.18 to stay deadly without attrition-killing skilled play.
  // v7.1: boss slams follow the same per-chapter enemy ATK curve as regular attacks (they used to
  // skip it and hit ~1.5–2× harder than intended mid-game → one-shot spikes instead of pressure)
  const effAtkMult =
    chapter.atkMult *
    (isCh1Prologue ? 1.18 : 1) *
    bossAtkCurveFactor(chapter.id, isEndless, isCampaign);
  const berserkMult = m.berserkTriggered ? 1.35 : 1;
  // v7.1: berserk (e.g. Minotaur phase-2 rage) replaces the generic phase-2 bonus instead of stacking
  const phase2Mult = m.phase2Triggered && !m.berserkTriggered ? 1.15 : 1;
  if (upcomingTurnCounter >= 14) {
    const enrageHit = Math.round(
      BASELINE_HERO_MAX_HP * 0.85 * effAtkMult * berserkMult * phase2Mult,
    );
    // v7.1: the turn-14 enrage is a pressure timer, not a guaranteed one-shot
    return typeof heroMaxHp === 'number' && heroMaxHp > 0
      ? Math.min(enrageHit, Math.round(heroMaxHp * BOSS_ENRAGE_MAX_HERO_HP_SHARE))
      : enrageHit;
  }
  if (m.isBoss) {
    return Math.round(
      BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.34 : 0.36) * effAtkMult * berserkMult * phase2Mult,
    );
  }
  return Math.round(
    BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.28 : 0.3) * effAtkMult * berserkMult,
  );
}

export function computeBreachDamage(
  m: MonsterEntity,
  chapter: ChapterConfig,
  isEndless = false,
  isCampaign = !isEndless,
): number {
  if (m.kind === 'mimic_chest') {
    return 0;
  }
  const isCh1Prologue = !isEndless && chapter.id === 1;
  // v7.1: breaches follow the per-chapter enemy ATK curve too (see computeBossBoulderDamage)
  const effAtkMult =
    chapter.atkMult *
    (isCh1Prologue ? 1.86 : 1) *
    bossAtkCurveFactor(chapter.id, isEndless, isCampaign);
  const berserkMult = m.berserkTriggered ? 1.35 : 1;
  const ch2Scale = isCh1Prologue ? 1 : 1.06;

  if (m.isBoss || m.isMiniBoss) {
    return Math.round(BASELINE_HERO_MAX_HP * 0.6 * effAtkMult * berserkMult);
  }
  if (m.kind === 'fire_bat') {
    return Math.round(BASELINE_HERO_MAX_HP * 0.38 * ch2Scale * effAtkMult * berserkMult);
  }
  if (m.kind === 'magma_beetle' || m.kind === 'void_reaver') {
    return Math.round(BASELINE_HERO_MAX_HP * 0.34 * ch2Scale * effAtkMult * berserkMult);
  }
  if (m.kind === 'orc_shield' || m.kind === 'clockwork_automaton') {
    return Math.round(BASELINE_HERO_MAX_HP * 0.32 * ch2Scale * effAtkMult * berserkMult);
  }
  if (m.kind === 'jailer_warden' || m.kind === 'astral_sentinel') {
    return Math.round(BASELINE_HERO_MAX_HP * 0.31 * ch2Scale * effAtkMult * berserkMult);
  }
  if (
    m.kind === 'gargoyle' ||
    m.kind === 'void_assassin' ||
    m.kind === 'frost_revenant' ||
    m.kind === 'thorn_treant'
  ) {
    return Math.round(BASELINE_HERO_MAX_HP * 0.3 * ch2Scale * effAtkMult * berserkMult);
  }
  if (m.kind === 'sand_scarab') {
    return Math.round(BASELINE_HERO_MAX_HP * 0.29 * ch2Scale * effAtkMult * berserkMult);
  }
  return Math.round(BASELINE_HERO_MAX_HP * 0.24 * ch2Scale * effAtkMult * berserkMult);
}

export function simulateSingleHeroHit(
  sim: { hp: number; shield: number; clutchGate: boolean },
  maxHp: number,
  rawDamage: number,
  shieldBreakMult = 1,
): { hpLoss: number; shieldBlocked: number; clutchGateSaved: boolean } {
  if (sim.hp <= 0 || rawDamage <= 0) {
    return { hpLoss: 0, shieldBlocked: 0, clutchGateSaved: false };
  }
  const safeMult = Math.max(1, shieldBreakMult);
  const maxShieldNeeded = Math.ceil(rawDamage * safeMult);
  const shieldSpent = Math.min(sim.shield, maxShieldNeeded);
  const shieldBlocked =
    safeMult > 1 ? Math.min(rawDamage, Math.floor(shieldSpent / safeMult)) : shieldSpent;
  sim.shield -= shieldSpent;
  const afterShield = Math.max(0, rawDamage - shieldBlocked);

  const prevHp = sim.hp;
  let clutchGateSaved = false;
  if (afterShield >= prevHp) {
    // v7.1: threshold 50%→25% — with the 50%/turn HP-loss cap a hero above half HP can't die in one
    // turn anyway, so the once-per-battle save now covers the 25–50% band where lethal turns happen.
    if (prevHp >= maxHp * CLUTCH_GATE_MIN_HP_SHARE && sim.clutchGate) {
      sim.hp = Math.max(1, Math.round(maxHp * 0.05));
      sim.clutchGate = false;
      clutchGateSaved = true;
    } else {
      sim.hp = 0;
    }
  } else {
    sim.hp = prevHp - afterShield;
  }

  return {
    hpLoss: prevHp - sim.hp,
    shieldBlocked,
    clutchGateSaved,
  };
}

export function applyHeroHit(
  state: CombatRunState,
  rawDamage: number,
  hitX: number,
  hitY: number,
  cause?: 'ranged' | 'breach' | 'boss_slam' | 'frost',
  shieldBreakMult = 1,
): void {
  if (state.heroHp <= 0 || rawDamage <= 0) return;
  if (cause) {
    state.lastDamageCause = cause;
  }

  const armorReduction = Math.min(0.45, Math.max(0, state.gearArmorReduction ?? 0));
  const mitigatedDamage = Math.max(1, Math.round(rawDamage * (1 - armorReduction)));

  if ((state.evadeCharges ?? 0) > 0) {
    state.evadeCharges = Math.max(0, (state.evadeCharges ?? 0) - 1);
    state.events.push({
      type: 'hero_hit',
      x: hitX,
      y: hitY,
      damage: 0,
      shieldBlocked: mitigatedDamage,
      clutchGateSaved: false,
    });
    return;
  }

  const sim = {
    hp: state.heroHp,
    shield: state.heroShield,
    clutchGate: state.clutchGateAvailable,
  };
  const turnCounters = getCounters(state);
  const turnBudgetLeft =
    Math.floor(state.heroMaxHp * MAX_ENEMY_TURN_HP_LOSS_SHARE) - turnCounters.enemyTurnHpLoss;
  const cappedDamage = clampToEnemyTurnBudget(
    mitigatedDamage,
    state.heroShield,
    turnBudgetLeft,
    shieldBreakMult,
  );
  const result = simulateSingleHeroHit(sim, state.heroMaxHp, cappedDamage, shieldBreakMult);
  turnCounters.enemyTurnHpLoss += Math.max(0, result.hpLoss);
  state.heroHp = sim.hp;
  state.heroShield = sim.shield;
  state.clutchGateAvailable = sim.clutchGate;

  state.events.push({
    type: 'hero_hit',
    x: hitX,
    y: hitY,
    damage: Math.max(0, cappedDamage - result.shieldBlocked),
    shieldBlocked: result.shieldBlocked,
    clutchGateSaved: result.clutchGateSaved,
  });

  // v7.2: relic_second_wind — first drop under 30% HP heals 30% and grants a 20% shield (once)
  checkAndTriggerSecondWind(state);

  // relic_robe_astral grants 35% max HP shield and freezes enemies for 1 full player turn on clutch save
  if (result.clutchGateSaved && hasRelicGear(state, 'relic_robe_astral')) {
    const nirvanaShield = Math.max(1, Math.round(state.heroMaxHp * 0.35));
    const prevShield = state.heroShield;
    state.heroShield = Math.min(Math.floor(state.heroMaxHp * MAX_SHIELD_RATIO), state.heroShield + nirvanaShield);
    if (state.heroShield > prevShield && getSetCount(state, 'verdant_pact') >= 4) {
      state.verdantThornTurn = true;
    }
    state.events.push({
      type: 'hero_healed',
      amount: 0,
      shieldGained: nirvanaShield,
    });
    const counters = getCounters(state);
    for (const m of state.monsters) {
      if (m.hp <= 0 || m.affixes?.includes('warded')) continue;
      const willDecrementInMarch =
        state.phase === 'enemy_attack' ||
        (state.phase === 'enemy_march' && !counters.marchedMonsterIdsThisPhase.has(m.id));
      m.frozenTurns = Math.max(m.frozenTurns, willDecrementInMarch ? 2 : 1);
      const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
      state.events.push({
        type: 'monster_frozen',
        monsterId: m.id,
        x: mc.x,
        y: mc.y,
      });
    }
  }

  if (state.heroHp > 0 && state.monsters.length > 0) {
    const unitAtk = state.baseBallAtk * state.atkMultiplier;
    // relic_robe_dragonscale: retaliates with 120% ATK flame wave + 2-turn burn to all enemies
    if (hasRelicGear(state, 'relic_robe_dragonscale')) {
      const flameWaveDmg = Math.max(1, Math.round(unitAtk * 1.2));
      const burnDot = Math.max(1, Math.round(unitAtk * 0.45));
      state.events.push({
        type: 'vfx_explosion',
        x: state.heroX,
        y: BOARD.heroY - 40,
        radius: 260,
        color: 0xf97316,
      });
      for (const m of [...state.monsters]) {
        if (m.hp <= 0) continue;
        m.burnTurns = Math.max(m.burnTurns, 2);
        m.burnTickDmg = Math.max(m.burnTickDmg, burnDot);
        damageMonster(state, m, flameWaveDmg, {
          dirX: 0,
          dirY: -1,
          heavyHit: true,
          isFireDamage: true,
          isAoE: true,
          skipSchoolCounter: true,
          attributionSource: 'relic_proc',
        });
      }
    }

    // verdant_pact 4pc: retaliates with 35% ATK emerald thorn wave to all enemies on taking a hit
    if (getSetCount(state, 'verdant_pact') >= 4 && state.monsters.length > 0) {
      const thornDmg = Math.max(1, Math.round(unitAtk * 0.35));
      state.events.push({
        type: 'vfx_explosion',
        x: state.heroX,
        y: BOARD.heroY - 34,
        radius: 220,
        color: 0x4ade80,
      });
      for (const m of [...state.monsters]) {
        if (m.hp <= 0) continue;
        damageMonster(state, m, thornDmg, {
          dirX: 0,
          dirY: -1,
          isAoE: true,
          skipSchoolCounter: true,
          attributionSource: 'relic_proc',
        });
      }
    }
  }
}

/**
 * v7.2: every phase-2 signature cast adds a boss-specific rider. Returns its label, or null.
 *  - Minotaur 裂地：raises a stone pillar in the player's lanes
 *  - Dragon 冰封：seals the board with an ice wall and chills next volley (-1 ball)
 *  - Lich 亡者复苏：raises a skeleton archer from the fallen
 *  - Golem 重铸：re-forges its arcane shield (absorbs the next hit)
 *  - Pharaoh 王陵诅咒：curses the next volley (-1 ball); every other cast re-raises its shield
 */
export function applyBossPhase2Rider(
  state: CombatRunState,
  boss: MonsterEntity,
  chapter: ChapterConfig,
): string | null {
  switch (boss.kind) {
    case 'boss_minotaur':
      return spawnBoardPropDeterministic(state, 'stone_pillar', 960 + state.turnsPlayed, 3, 5, true)
        ? '裂地石柱'
        : null;
    case 'boss_dragon':
      spawnBoardPropDeterministic(state, 'ice_wall', 970 + state.turnsPlayed, 2, 5, true);
      state.chilledBallPenalty = Math.max(state.chilledBallPenalty ?? 0, 1);
      return '冰封战场';
    case 'boss_lich': {
      if (state.monsters.length >= 9) return null;
      const raised = createMonsterFromSpec(
        state,
        { kind: 'archer', col: boss.col <= 2 ? BOARD.cols - 1 : 0, row: 1, actionCd: 2 },
        state.wave,
        chapter,
        0,
        false,
      );
      if (!raised) return null;
      raised.isSpawnedMinion = true;
      state.monsters.push(raised);
      return '亡者复苏';
    }
    case 'boss_golem':
      if (boss.divineShield) return null;
      boss.divineShield = true;
      return '圣盾重铸';
    case 'boss_pharaoh':
      // ball curse only: touching the shield mid-phase would desync the threat preview
      state.chilledBallPenalty = Math.max(state.chilledBallPenalty ?? 0, 1);
      if (!boss.divineShield && (boss.bossSkillCasts ?? 0) % 2 === 0) boss.divineShield = true;
      return '王陵诅咒';
    default:
      return null;
  }
}

export function enterEnemyAttackPhase(state: CombatRunState): boolean {
  setResolvingEnemyAttackPhase(true);
  try {
    return enterEnemyAttackPhaseInner(state);
  } finally {
    setResolvingEnemyAttackPhase(false);
  }
}

function enterEnemyAttackPhaseInner(state: CombatRunState): boolean {
  // Volley over: the verdant 4pc thorn empowerment has been spent
  state.verdantThornTurn = false;
  getCounters(state).enemyTurnHpLoss = 0;
  const chapter = getEffectiveChapterConfig(state);
  const counters = getCounters(state);
  const isEndless = state.mode === 'endless_tower';
  const preExistingIds = new Set(state.monsters.map((m) => m.id));

  counters.burnedMonsterIdsThisTurn.clear();
  const burningSnapshot = state.monsters.filter((m) => m.hp > 0 && m.burnTurns > 0);
  for (const m of burningSnapshot) {
    if (m.hp <= 0) continue;
    counters.burnedMonsterIdsThisTurn.add(m.id);
    if (m.burnTickDmg > 0) {
      damageMonster(state, m, m.burnTickDmg, {
        dirX: 0,
        dirY: -1,
        skipSchoolCounter: true,
        isDotTick: true,
        attributionSource: 'fire',
      });
    }
    if (m.hp > 0) {
      m.burnTurns = Math.max(0, m.burnTurns - 1);
    }
  }

  if (state.wave >= state.maxWaves && state.monsters.length === 0) {
    enterBossDeathClimax(state);
    return true;
  }

  state.enemyProjectiles = [];
  let anyEnemyActed = false;
  const targetHeroX = state.heroX;
  const targetHeroY = BOARD.heroY - 34;

  const actingSnapshot = state.monsters.filter((m) => preExistingIds.has(m.id));
  for (const m of actingSnapshot) {
    if (m.hp <= 0) continue;
    // v7.1: the boss turn clock keeps ticking while frozen/stunned so the late-fight enrage still arrives
    if (m.isBoss || m.isMiniBoss) {
      m.bossTurnCounter += 1;
    }
    if (m.frozenTurns > 0 || (m.bossStunnedTurns ?? 0) > 0) continue;
    // Boss got a real action phase after its stun: its break gauge becomes shreddable again
    if (m.bossBreakImmune) {
      m.bossBreakImmune = false;
    }

    if (m.actionPeriod <= 0) continue;

    if (m.actionCd <= 1) {
      const mCenter = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
      const isBurned = m.burnTurns > 0 || counters.burnedMonsterIdsThisTurn.has(m.id);
      const isParalyzed = (m.paralyzedTurns ?? 0) > 0;
      const effMonsterAtk = applyMonsterAilmentAtkMultiplier(m.atk, isBurned, isParalyzed);

      if (m.kind === 'archer') {
        anyEnemyActed = true;
        state.enemyProjectiles.push({
          id: counters.nextProjectileId++,
          kind: 'fire_arrow',
          fromMonsterId: m.id,
          startX: mCenter.x,
          startY: mCenter.y,
          targetX: targetHeroX,
          targetY: targetHeroY,
          x: mCenter.x,
          y: mCenter.y,
          progress: 0,
          durationMs: 420,
          damage: effMonsterAtk,
        });
        state.events.push({
          type: 'monster_attack_windup',
          monsterId: m.id,
          targetX: targetHeroX,
          targetY: targetHeroY,
        });
      } else if (m.kind === 'frost_witch') {
        anyEnemyActed = true;
        state.enemyProjectiles.push({
          id: counters.nextProjectileId++,
          kind: 'frost_bolt',
          fromMonsterId: m.id,
          startX: mCenter.x,
          startY: mCenter.y,
          targetX: targetHeroX,
          targetY: targetHeroY,
          x: mCenter.x,
          y: mCenter.y,
          progress: 0,
          durationMs: 430,
          damage: effMonsterAtk,
          chillsBall: true,
        });
        state.events.push({
          type: 'monster_attack_windup',
          monsterId: m.id,
          targetX: targetHeroX,
          targetY: targetHeroY,
        });
      } else if (m.kind === 'necromancer') {
        anyEnemyActed = true;
        state.enemyProjectiles.push({
          id: counters.nextProjectileId++,
          kind: 'shadow_orb',
          fromMonsterId: m.id,
          startX: mCenter.x,
          startY: mCenter.y,
          targetX: targetHeroX,
          targetY: targetHeroY,
          x: mCenter.x,
          y: mCenter.y,
          progress: 0,
          durationMs: 440,
          damage: effMonsterAtk,
        });
        state.events.push({
          type: 'monster_attack_windup',
          monsterId: m.id,
          targetX: targetHeroX,
          targetY: targetHeroY,
        });

        if (state.monsters.length < 9) {
          const summonCol = Math.max(
            0,
            Math.min(BOARD.cols - 1, m.col + (nextRandom(state) < 0.5 ? -1 : 1)),
          );
          const summoned = createMonsterFromSpec(
            state,
            { kind: 'slime', col: summonCol, row: Math.min(2, m.row + 1) },
            state.wave,
            chapter,
            0,
            false,
          );
          if (summoned) {
            state.monsters.push(summoned);
          }
        }
      } else if (m.kind === 'blood_cultist') {
        anyEnemyActed = true;
        state.enemyProjectiles.push({
          id: counters.nextProjectileId++,
          kind: 'shadow_orb',
          fromMonsterId: m.id,
          startX: mCenter.x,
          startY: mCenter.y,
          targetX: targetHeroX,
          targetY: targetHeroY,
          x: mCenter.x,
          y: mCenter.y,
          progress: 0,
          durationMs: 430,
          damage: effMonsterAtk,
          vampiricHealRatio: 0.15,
        });
        state.events.push({
          type: 'monster_attack_windup',
          monsterId: m.id,
          targetX: targetHeroX,
          targetY: targetHeroY,
        });
      } else if (m.kind === 'tide_siren') {
        const unshieldedAllies = state.monsters
          .filter((ally) => ally.hp > 0 && ally.id !== m.id && !ally.divineShield)
          .map((ally) => {
            const ac = gridCellCenter(ally.col, ally.row, ally.gridW, ally.gridH);
            const near = isWithinTileRadius(m, ally, 2) ? 0 : 1;
            return {
              ally,
              ac,
              near,
              dist: Math.hypot(ac.x - mCenter.x, ac.y - mCenter.y),
            };
          })
          .sort((a, b) => a.near - b.near || a.dist - b.dist || b.ally.row - a.ally.row);
        const chosen = unshieldedAllies[0];
        if (chosen) {
          anyEnemyActed = true;
          chosen.ally.divineShield = true;
          state.events.push({
            type: 'monster_attack_windup',
            monsterId: m.id,
            targetX: chosen.ac.x,
            targetY: chosen.ac.y,
          });
          state.events.push({
            type: 'affix_triggered',
            monsterId: chosen.ally.id,
            affix: 'aegis_shield',
            x: chosen.ac.x,
            y: chosen.ac.y,
          });
        }
      } else if (m.kind === 'shaman') {
        let injuredAlly: MonsterEntity | null = null;
        let lowestRatio = 1;
        for (const ally of state.monsters) {
          if (ally.hp <= 0 || ally.hp >= ally.maxHp) continue;
          const ratio = ally.hp / ally.maxHp;
          if (ratio < lowestRatio) {
            lowestRatio = ratio;
            injuredAlly = ally;
          }
        }
        if (injuredAlly) {
          anyEnemyActed = true;
          const allyCenter = gridCellCenter(
            injuredAlly.col,
            injuredAlly.row,
            injuredAlly.gridW,
            injuredAlly.gridH,
          );
          state.enemyProjectiles.push({
            id: counters.nextProjectileId++,
            kind: 'heal_beam',
            fromMonsterId: m.id,
            startX: mCenter.x,
            startY: mCenter.y,
            targetX: allyCenter.x,
            targetY: allyCenter.y,
            x: mCenter.x,
            y: mCenter.y,
            progress: 0,
            durationMs: 360,
            damage: 0,
            healTargetId: injuredAlly.id,
          });
          state.events.push({
            type: 'monster_attack_windup',
            monsterId: m.id,
            targetX: allyCenter.x,
            targetY: allyCenter.y,
          });
        }
      } else if (m.isBoss || m.isMiniBoss) {
        anyEnemyActed = true;
        const heroCol = Math.max(
          0,
          Math.min(BOARD.cols - 1, Math.floor((state.heroX - BOARD.left) / BOARD.tileSize)),
        );
        const lockedCols = m.bossSlamCols;
        const hasLockedZone = Boolean(lockedCols && lockedCols.length > 0);

        if (hasLockedZone && lockedCols) {
          // Turn A: 3-column Heavy Slam (dodging still grazes with 25% shockwave splash)
          const dodgedSlam = !lockedCols.includes(heroCol);
          const slamCenterX =
            BOARD.left +
            ((lockedCols[0]! + lockedCols[lockedCols.length - 1]! + 1) * 0.5) * BOARD.tileSize;
          const fullSlamDmg = applyMonsterAilmentAtkMultiplier(
            computeBossBoulderDamage(
              m,
              chapter,
              m.bossTurnCounter,
              isEndless,
              state.heroMaxHp,
              state.mode === 'campaign',
            ),
            isBurned,
            isParalyzed,
          );
          const splashDmg = Math.max(1, Math.round(fullSlamDmg * 0.25));
          const boulderTargetX = dodgedSlam ? slamCenterX : targetHeroX;
          const slamDmg = dodgedSlam ? splashDmg : fullSlamDmg;

          state.enemyProjectiles.push({
            id: counters.nextProjectileId++,
            kind: 'boss_boulder',
            fromMonsterId: m.id,
            startX: mCenter.x,
            startY: mCenter.y,
            targetX: boulderTargetX,
            targetY: targetHeroY,
            x: mCenter.x,
            y: mCenter.y,
            progress: 0,
            durationMs: 460,
            damage: slamDmg,
          });
          state.events.push({
            type: 'monster_attack_windup',
            monsterId: m.id,
            targetX: boulderTargetX,
            targetY: targetHeroY,
          });
          if (dodgedSlam) {
            state.events.push({
              type: 'boss_slam_dodged',
              x: state.heroX,
              y: BOARD.heroY - 34,
              splashDamage: splashDmg,
            });
          }
          m.bossSlamCols = null;
        } else {
          // Turn B: Boss Signature Active Skill + lock NEXT turn's 3-column slam
          const baseBossHit = applyMonsterAilmentAtkMultiplier(
            computeBossBoulderDamage(
              m,
              chapter,
              m.bossTurnCounter,
              isEndless,
              state.heroMaxHp,
              state.mode === 'campaign',
            ),
            isBurned,
            isParalyzed,
          );
          let skillProjKind: EnemyProjectileEntity['kind'] = 'boss_magma';
          let skillLabel = '熔岩震荡波';
          let skillDmg = Math.max(1, Math.round(baseBossHit * 0.68));
          let chillsBall = false;
          let shieldBreakMult: number | undefined;

          switch (m.kind) {
            case 'boss_minotaur':
              skillProjKind = 'boss_magma';
              skillLabel = '熔岩地震波';
              skillDmg = Math.max(1, Math.round(baseBossHit * 0.72));
              if (state.props.length < 5) {
                spawnBoardPropOnFreeCell(state, 'stone_pillar', 2, 4, true);
              }
              break;
            case 'boss_dragon':
              skillProjKind = 'boss_breath';
              skillLabel = '凛霜龙息';
              skillDmg = Math.max(1, Math.round(baseBossHit * 0.68));
              chillsBall = true;
              break;
            case 'boss_lich':
              skillProjKind = 'shadow_orb';
              skillLabel = '冥界噬魂箭';
              skillDmg = Math.max(1, Math.round(baseBossHit * 0.64));
              if (state.monsters.length < 9) {
                const summonKind: MonsterKind = nextRandom(state) < 0.55 ? 'archer' : 'shaman';
                const summonCol = Math.max(
                  0,
                  Math.min(BOARD.cols - 1, m.col + (nextRandom(state) < 0.5 ? -1 : m.gridW)),
                );
                const summoned = createMonsterFromSpec(
                  state,
                  { kind: summonKind, col: summonCol, row: Math.min(2, m.row + 1), actionCd: 2 },
                  state.wave,
                  chapter,
                  0,
                  false,
                );
                if (summoned) {
                  state.monsters.push(summoned);
                }
              }
              break;
            case 'boss_golem':
              skillProjKind = 'boss_laser';
              skillLabel = '棱晶光束炮';
              skillDmg = Math.max(1, Math.round(baseBossHit * 0.7));
              m.divineShield = true;
              break;
            case 'boss_pharaoh':
              skillProjKind = 'boss_sunray';
              skillLabel = '烈日破盾神光';
              skillDmg = Math.max(1, Math.round(baseBossHit * 0.7));
              shieldBreakMult = 2;
              if (state.monsters.length < 9) {
                const summonCol = Math.max(
                  0,
                  Math.min(BOARD.cols - 1, m.col + (nextRandom(state) < 0.5 ? -1 : m.gridW)),
                );
                const summoned = createMonsterFromSpec(
                  state,
                  { kind: 'orc_shield', col: summonCol, row: Math.min(3, m.row + 1) },
                  state.wave,
                  chapter,
                  0,
                  false,
                );
                if (summoned) {
                  state.monsters.push(summoned);
                }
              }
              break;
            default:
              skillProjKind = 'boss_magma';
              skillLabel = '魔能冲击波';
              skillDmg = Math.max(1, Math.round(baseBossHit * 0.65));
              break;
          }

          // v7.1 realm echo: campaign final bosses (realm 2+) add the realm's signature monster on
          // every other signature cast
          m.bossSkillCasts = (m.bossSkillCasts ?? 0) + 1;
          const echo = REALM_BOSS_ECHO_META[state.realmId];
          if (
            echo &&
            state.mode === 'campaign' &&
            m.isBoss &&
            m.bossSkillCasts % 2 === 1 &&
            state.monsters.length < 9
          ) {
            const echoCol = Math.max(
              0,
              Math.min(BOARD.cols - 1, m.col + (nextRandom(state) < 0.5 ? -1 : m.gridW)),
            );
            const echoed = createMonsterFromSpec(
              state,
              { kind: echo.summonKind, col: echoCol, row: Math.min(2, m.row + 1) },
              state.wave,
              chapter,
              0,
              false,
            );
            if (echoed) {
              state.monsters.push(echoed);
              skillLabel = `${skillLabel}·${echo.name}`;
            }
          }

          // v7.2: phase-2 signature riders — board/ball pressure only (no extra hero damage, so
          // the threat preview stays exact)
          if (m.phase2Triggered && m.isBoss) {
            const rider = applyBossPhase2Rider(state, m, chapter);
            if (rider) skillLabel = `${skillLabel}·${rider}`;
          }

          state.enemyProjectiles.push({
            id: counters.nextProjectileId++,
            kind: skillProjKind,
            fromMonsterId: m.id,
            startX: mCenter.x,
            startY: mCenter.y,
            targetX: targetHeroX,
            targetY: targetHeroY,
            x: mCenter.x,
            y: mCenter.y,
            progress: 0,
            durationMs: 440,
            damage: skillDmg,
            ...(chillsBall ? { chillsBall: true } : {}),
            ...(shieldBreakMult ? { shieldBreakMult } : {}),
          });
          state.events.push({
            type: 'monster_attack_windup',
            monsterId: m.id,
            targetX: targetHeroX,
            targetY: targetHeroY,
          });
          state.events.push({
            type: 'boss_skill_cast',
            bossId: m.id,
            bossKind: m.kind,
            skillLabel,
            x: mCenter.x,
            y: mCenter.y,
          });

          m.bossSlamCols = computeBossSlamColumns(state.heroX);
        }
      }

      // Elite affix vampiric heals the attacker for 12% max HP on offensive actions
      if (
        m.affixes?.includes('vampiric') &&
        m.kind !== 'shaman' &&
        m.kind !== 'tide_siren' &&
        m.hp > 0 &&
        m.hp < m.maxHp
      ) {
        const vampHeal = Math.max(1, Math.round(m.maxHp * 0.12));
        m.hp = Math.min(m.maxHp, m.hp + vampHeal);
        state.events.push({
          type: 'affix_triggered',
          monsterId: m.id,
          affix: 'vampiric',
          x: mCenter.x,
          y: mCenter.y,
        });
        state.events.push({
          type: 'monster_healed',
          monsterId: m.id,
          x: mCenter.x,
          y: mCenter.y,
          amount: vampHeal,
        });
      }

      m.actionCd = m.isBoss || m.isMiniBoss ? 1 : m.actionPeriod;
    } else {
      m.actionCd -= 1;
      if ((m.isBoss || m.isMiniBoss) && m.actionCd <= 1) {
        m.bossSlamCols = computeBossSlamColumns(state.heroX);
      }
    }
  }

  state.phase = 'enemy_attack';
  state.phaseElapsedMs = 0;
  state.phaseDurationMs = anyEnemyActed ? ENEMY_ATTACK_ACTIVE_MS : ENEMY_ATTACK_IDLE_MS;
  return false;
}

function resolveProjectileArrival(state: CombatRunState, proj: EnemyProjectileEntity): void {
  if (proj.kind === 'heal_beam' && proj.healTargetId) {
    const ally = state.monsters.find((m) => m.id === proj.healTargetId && m.hp > 0);
    if (ally) {
      const isBossTarget = Boolean(ally.isBoss || ally.isMiniBoss);
      // v7.1: shamans heal regular monsters for 35%, but bosses only for 8% and never back over
      // the phase-2 threshold (50%) once they've dropped below it.
      let healCap = ally.maxHp;
      let healAmount = Math.max(1, Math.round(ally.maxHp * (isBossTarget ? SHAMAN_BOSS_HEAL_SHARE : 0.35)));
      if (isBossTarget && ally.hp < ally.maxHp * 0.5) {
        healCap = Math.floor(ally.maxHp * 0.5);
      }
      healAmount = Math.max(0, Math.min(healAmount, healCap - ally.hp));
      ally.hp = Math.min(healCap, ally.hp + healAmount);
      const c = gridCellCenter(ally.col, ally.row, ally.gridW, ally.gridH);
      state.events.push({
        type: 'monster_healed',
        monsterId: ally.id,
        x: c.x,
        y: c.y,
        amount: healAmount,
      });
    }
    return;
  }

  if (proj.kind === 'boss_boulder') {
    state.events.push({
      type: 'vfx_explosion',
      x: proj.targetX,
      y: BOARD.bottom,
      radius: 120,
      color: 0xf97316,
    });
    if (proj.damage <= 0) {
      return;
    }
  } else if (
    proj.kind === 'boss_magma' ||
    proj.kind === 'boss_breath' ||
    proj.kind === 'boss_laser' ||
    proj.kind === 'boss_sunray'
  ) {
    const colorMap: Record<'boss_magma' | 'boss_breath' | 'boss_laser' | 'boss_sunray', number> = {
      boss_magma: 0xf97316,
      boss_breath: 0x38bdf8,
      boss_laser: 0xa855f7,
      boss_sunray: 0xfacc15,
    };
    state.events.push({
      type: 'vfx_explosion',
      x: proj.targetX,
      y: proj.targetY,
      radius: 95,
      color: colorMap[proj.kind],
    });
  }

  if (proj.chillsBall || proj.kind === 'frost_bolt' || proj.kind === 'boss_breath') {
    state.chilledBallPenalty = 1;
  }

  const prevHeroHp = state.heroHp;
  const cause: 'ranged' | 'boss_slam' | 'frost' =
    proj.kind === 'boss_boulder'
      ? 'boss_slam'
      : proj.chillsBall || proj.kind === 'frost_bolt' || proj.kind === 'boss_breath'
        ? 'frost'
        : 'ranged';
  applyHeroHit(
    state,
    proj.damage,
    proj.kind === 'boss_boulder' ? state.heroX : proj.targetX,
    proj.targetY,
    cause,
    proj.shieldBreakMult ?? (proj.kind === 'boss_sunray' ? 2 : 1),
  );

  if (proj.vampiricHealRatio && proj.vampiricHealRatio > 0 && prevHeroHp > state.heroHp) {
    const caster = state.monsters.find((m) => m.id === proj.fromMonsterId && m.hp > 0);
    if (caster && caster.hp < caster.maxHp) {
      const selfHeal = Math.min(
        caster.maxHp - caster.hp,
        Math.max(1, Math.round(caster.maxHp * proj.vampiricHealRatio)),
      );
      if (selfHeal > 0) {
        caster.hp += selfHeal;
        const c = gridCellCenter(caster.col, caster.row, caster.gridW, caster.gridH);
        state.events.push({
          type: 'monster_healed',
          monsterId: caster.id,
          x: c.x,
          y: c.y,
          amount: selfHeal,
        });
      }
    }
  }
}

export function stepEnemyProjectiles(state: CombatRunState, sliceMs: number): boolean {
  const remainingProjectiles: EnemyProjectileEntity[] = [];
  const arrivingThisSlice: Array<{
    proj: EnemyProjectileEntity;
    arrivalFrac: number;
    order: number;
  }> = [];

  for (let i = 0; i < state.enemyProjectiles.length; i += 1) {
    const proj = state.enemyProjectiles[i]!;
    const prevProgress = proj.progress;
    const dur = Math.max(1, proj.durationMs);
    const delta = sliceMs / dur;
    const nextProgress = Math.min(1, prevProgress + delta);
    proj.progress = nextProgress;
    proj.x = proj.startX + (proj.targetX - proj.startX) * proj.progress;
    proj.y = proj.startY + (proj.targetY - proj.startY) * proj.progress;

    if (nextProgress >= 1) {
      const arrivalFrac = delta > 1e-9 ? Math.max(0, (1 - prevProgress) / delta) : 0;
      arrivingThisSlice.push({ proj, arrivalFrac, order: i });
    } else {
      remainingProjectiles.push(proj);
    }
  }

  state.enemyProjectiles = remainingProjectiles;
  arrivingThisSlice.sort((a, b) => a.arrivalFrac - b.arrivalFrac || a.order - b.order);

  for (const { proj } of arrivingThisSlice) {
    resolveProjectileArrival(state, proj);
    if (state.heroHp <= 0) {
      enterDefeatClimax(state);
      return true;
    }
  }

  if (state.phaseElapsedMs >= state.phaseDurationMs) {
    const flushList = state.enemyProjectiles
      .map((proj, order) => ({
        proj,
        remMs: Math.max(0, 1 - proj.progress) * Math.max(1, proj.durationMs),
        order,
      }))
      .sort((a, b) => a.remMs - b.remMs || a.order - b.order);
    state.enemyProjectiles = [];
    for (const { proj } of flushList) {
      resolveProjectileArrival(state, proj);
      if (state.heroHp <= 0) {
        enterDefeatClimax(state);
        return true;
      }
    }

    const enteredClimax = enterEnemyMarchPhase(state);
    if (enteredClimax) return true;
  }
  return false;
}

function tickBoardPropsAtTurnEnd(state: CombatRunState, decrementTurns: boolean): void {
  if (!state.props || state.props.length === 0) return;
  if (decrementTurns) {
    for (const p of state.props) {
      p.turnsLeft -= 1;
    }
  }
  const toRemoveIds = state.props
    .filter((p) => {
      if (p.hp <= 0 || p.turnsLeft <= 0) return true;
      if ((p.kind === 'portal_in' || p.kind === 'portal_out') && p.linkedPropId) {
        return !state.props.some(
          (other) => other.id === p.linkedPropId && other.hp > 0 && other.turnsLeft > 0,
        );
      }
      return false;
    })
    .map((p) => p.id);

  for (const id of toRemoveIds) {
    removePropWithLinkedPartner(state, id);
  }
}

export function enterEnemyMarchPhase(state: CombatRunState): boolean {
  const chapter = getEffectiveChapterConfig(state);
  const counters = getCounters(state);
  const isEndless = state.mode === 'endless_tower';
  state.phase = 'enemy_march';
  state.phaseElapsedMs = 0;
  state.phaseDurationMs = ENEMY_MARCH_DURATION_MS;

  tickBoardPropsAtTurnEnd(state, !state.isFreeWaveAdvance);

  counters.marchedMonsterIdsThisPhase.clear();
  const sortedBottomUp = [...state.monsters].sort((a, b) => b.row - a.row);
  for (const m of sortedBottomUp) {
    if (m.hp <= 0) continue;
    counters.marchedMonsterIdsThisPhase.add(m.id);
    m.prevCol = m.col;
    m.prevRow = m.row;

    if ((m.superconductTurns ?? 0) > 0) {
      m.superconductTurns = Math.max(0, (m.superconductTurns ?? 0) - 1);
    }
    if ((m.arcaneVulnTurns ?? 0) > 0) {
      m.arcaneVulnTurns = Math.max(0, (m.arcaneVulnTurns ?? 0) - 1);
    }
    const wasParalyzed = (m.paralyzedTurns ?? 0) > 0;
    if (!state.isFreeWaveAdvance && wasParalyzed) {
      m.paralyzedTurns = Math.max(0, (m.paralyzedTurns ?? 0) - 1);
    }
    const wasBurned = m.burnTurns > 0 || counters.burnedMonsterIdsThisTurn.has(m.id);

    if (m.kind === 'void_assassin') {
      m.blinkReady = true;
    }

    // Stunned bosses skip marching and refill their break gauge only after spanning a full player volley turn
    if ((m.bossStunnedTurns ?? 0) > 0) {
      const stunTurn = m.bossStunAppliedTurn;
      if (!state.isFreeWaveAdvance && (stunTurn === undefined || stunTurn < state.turnsPlayed)) {
        m.bossStunnedTurns = Math.max(0, (m.bossStunnedTurns ?? 0) - 1);
        if (m.bossStunnedTurns <= 0) {
          m.bossStunAppliedTurn = undefined;
          if (typeof m.breakMax === 'number') {
            m.breakGauge = m.breakMax;
          }
          // Recovery window: no re-break until the boss has acted once (prevents perma-stun lock)
          m.bossBreakImmune = true;
          if ((m.isBoss || m.isMiniBoss) && m.actionPeriod > 0) {
            m.actionCd = 1;
            m.bossSlamCols = computeBossSlamColumns(state.heroX);
          }
        }
      }
      continue;
    }

    if (m.frozenTurns > 0) {
      m.frozenTurns = Math.max(0, m.frozenTurns - 1);
      if (m.frozenTurns === 0 && (m.isBoss || m.isMiniBoss || m.isElite)) {
        m.bossFreezeResistTurns = Math.max(1, (m.bossFreezeResistTurns ?? 2) - 1);
      }
      continue;
    }

    // Boss/Mini-Boss/Elite got its unfrozen action turn: tick down post-thaw freeze resistance
    if (
      !state.isFreeWaveAdvance &&
      (m.isBoss || m.isMiniBoss || m.isElite) &&
      (m.bossFreezeResistTurns ?? 0) > 0
    ) {
      m.bossFreezeResistTurns = Math.max(0, (m.bossFreezeResistTurns ?? 0) - 1);
    }

    if (m.kind === 'gargoyle') {
      m.stoneSkinActive = !m.stoneSkinActive;
    }

    if (m.kind === 'mimic_chest') {
      m.escapeTurnsLeft = (m.escapeTurnsLeft ?? 3) - 1;
      if (m.escapeTurnsLeft <= 0) {
        const idx = state.monsters.indexOf(m);
        if (idx !== -1) state.monsters.splice(idx, 1);
        const c = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
        state.events.push({
          type: 'vfx_explosion',
          x: c.x,
          y: c.y,
          radius: 75,
          color: 0x94a3b8,
        });
        continue;
      }

      if (m.row + 1 < BOARD.rows - 1) {
        const blocked = !canOccupyGrid(state.monsters, m.col, m.row + 1, m.gridW, m.gridH, m.id);
        if (!blocked) {
          m.row += 1;
          resolveMonsterFootprintProps(state, m.col, m.row, m.gridW, m.gridH, m);
        }
      }
      continue;
    }

    const nextBottomRow = m.row + 1 + m.gridH - 1;
    if (nextBottomRow >= 7) {
      const rawBreachDmg = computeBreachDamage(
        m,
        chapter,
        isEndless,
        state.mode === 'campaign',
      );
      const breachDmg = applyMonsterAilmentAtkMultiplier(rawBreachDmg, wasBurned, wasParalyzed);
      const feet = gridCellFeetPos(m.col, m.row, m.gridW, m.gridH);
      if (m.explodesOnDeath || m.isBoss || m.isMiniBoss) {
        state.events.push({
          type: 'vfx_explosion',
          x: feet.x,
          y: BOARD.bottom,
          radius: 130,
          color: 0xef4444,
        });
      }

      if (!m.isBoss && !m.isMiniBoss) {
        const idx = state.monsters.indexOf(m);
        if (idx !== -1) state.monsters.splice(idx, 1);
      }

      applyHeroHit(state, breachDmg, state.heroX, BOARD.heroY - 30, 'breach');

      if ((m.isBoss || m.isMiniBoss) && m.hp > 0) {
        const recoilRow = Math.max(0, 7 - m.gridH - 1);
        if (canOccupyGrid(state.monsters, m.col, recoilRow, m.gridW, m.gridH, m.id)) {
          m.row = recoilRow;
        } else {
          m.row = Math.max(0, 7 - m.gridH);
        }
        resolveMonsterFootprintProps(state, m.col, m.row, m.gridW, m.gridH, m);
      }

      if (state.heroHp <= 0) {
        counters.marchedMonsterIdsThisPhase.clear();
        counters.burnedMonsterIdsThisTurn.clear();
        enterDefeatClimax(state);
        return true;
      }
      continue;
    }

    const blockedByOther = !canOccupyGrid(state.monsters, m.col, m.row + 1, m.gridW, m.gridH, m.id);
    if (!blockedByOther) {
      m.row += 1;
      resolveMonsterFootprintProps(state, m.col, m.row, m.gridW, m.gridH, m);
      if (m.hp <= 0) continue;

      if (
        m.berserkTriggered &&
        !m.isBoss &&
        !m.isMiniBoss &&
        m.row <= 3 &&
        canOccupyGrid(state.monsters, m.col, m.row + 1, m.gridW, m.gridH, m.id)
      ) {
        m.row += 1;
        resolveMonsterFootprintProps(state, m.col, m.row, m.gridW, m.gridH, m);
        if (m.hp <= 0) continue;
      }
    }

    // Elite affix vampiric heals for 12% max HP on march if the monster was not hit this turn
    if (
      m.affixes?.includes('vampiric') &&
      !m.hitThisTurn &&
      m.hp > 0 &&
      m.hp < m.maxHp
    ) {
      const vampHeal = Math.max(1, Math.round(m.maxHp * 0.12));
      m.hp = Math.min(m.maxHp, m.hp + vampHeal);
      const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
      state.events.push({
        type: 'affix_triggered',
        monsterId: m.id,
        affix: 'vampiric',
        x: mc.x,
        y: mc.y,
      });
      state.events.push({
        type: 'monster_healed',
        monsterId: m.id,
        x: mc.x,
        y: mc.y,
        amount: vampHeal,
      });
    }
  }

  counters.marchedMonsterIdsThisPhase.clear();
  counters.burnedMonsterIdsThisTurn.clear();

  if (!state.isFreeWaveAdvance) {
    // Active lava_vent props apply 2-turn burn to monsters within 1 tile at turn end
    const activeVents = state.props.filter((p) => p.kind === 'lava_vent' && p.hp > 0);
    if (activeVents.length > 0) {
      const ventBurnDot = Math.max(1, Math.round(0.45 * state.baseBallAtk * state.atkMultiplier));
      for (const vent of activeVents) {
        const ventBox = { col: vent.col, row: vent.row, gridW: 1 as const, gridH: 1 as const };
        for (const m of state.monsters) {
          if (m.hp > 0 && isWithinTileRadius(ventBox, m, 1)) {
            m.burnTurns = Math.max(m.burnTurns, 2);
            m.burnTickDmg = Math.max(m.burnTickDmg, ventBurnDot);
            if (m.frostArmorActive) {
              m.frostArmorActive = false;
            }
          }
        }
      }
    }

    // Unburned thorn_treant regenerates 10% of missing HP at turn end
    for (const m of state.monsters) {
      if (m.hp > 0 && m.kind === 'thorn_treant' && m.burnTurns <= 0 && m.hp < m.maxHp) {
        const healAmt = Math.min(m.maxHp - m.hp, Math.max(1, Math.round((m.maxHp - m.hp) * 0.1)));
        if (healAmt > 0) {
          m.hp += healAmt;
          const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
          state.events.push({
            type: 'monster_healed',
            monsterId: m.id,
            x: mc.x,
            y: mc.y,
            amount: healAmt,
          });
        }
      }
    }
  }

  if (state.wave >= state.maxWaves && state.monsters.length === 0 && state.heroHp > 0) {
    enterBossDeathClimax(state);
    return true;
  }

  if (state.wave < state.maxWaves) {
    const activeBossOrMini = state.monsters.find(
      (m) => (m.isBoss || m.isMiniBoss) && m.hp > 0,
    );
    const holdForBoss = Boolean(activeBossOrMini && activeBossOrMini.bossTurnCounter < 3);
    // Board-flood guard: when the board is already crowded, hold the next wave instead of stacking
    // 25–30 monsters (which turned difficulty into "trivial, trivial, instantly dead").
    const aliveCount = state.monsters.reduce((n, m) => (m.hp > 0 ? n + 1 : n), 0);
    const holdForCrowd = aliveCount >= BOARD_CROWD_HOLD_THRESHOLD;
    if (!holdForBoss && !holdForCrowd) {
      advanceWaveWithHeal(state);
    }
  }

  let dangerCount = 0;
  for (const m of state.monsters) {
    if (
      m.hp > 0 &&
      m.frozenTurns === 0 &&
      (m.bossStunnedTurns ?? 0) <= 0 &&
      m.kind !== 'mimic_chest' &&
      m.row + m.gridH >= 7
    ) {
      dangerCount += 1;
    }
  }

  state.events.push({
    type: 'monsters_marched',
    marchProgress: 0,
    dangerCount,
  });

  return false;
}

export function applyTurnEndMageAndKeystoneEffects(state: CombatRunState): void {
  // void_chronomancer ★3 spawns a prism_bumper or clone_gate every 3 turns played
  if (
    state.activeMageId === 'void_chronomancer' &&
    state.mageStars >= 3 &&
    state.turnsPlayed > 0 &&
    state.turnsPlayed % 3 === 0
  ) {
    const kind: BoardPropKind = state.turnsPlayed % 6 === 0 ? 'clone_gate' : 'prism_bumper';
    spawnBoardPropDeterministic(state, kind, 770 + state.turnsPlayed, 2, 5, false);
  }

  // keystone_aegis_riposte primes +20% crit next turn and damages front-row monsters if shield held
  if (hasKeystone(state, 'keystone_aegis_riposte') && state.heroShield > 0) {
    state.aegisRipostePrimed = true;
    const shockDmg = Math.max(1, Math.round(1.35 * state.baseBallAtk * state.atkMultiplier));
    const frontTargets = state.monsters.filter((m) => m.hp > 0 && m.row + m.gridH >= 5);
    if (frontTargets.length > 0) {
      state.events.push({
        type: 'vfx_explosion',
        x: state.heroX,
        y: BOARD.bottom - 45,
        radius: 140,
        color: 0x34d399,
      });
      for (const m of frontTargets) {
        shredBossBreakGauge(state, m, 12, 1);
        damageMonster(state, m, shockDmg, {
          dirX: 0,
          dirY: -1,
          skipSchoolCounter: true,
          attributionSource: 'relic_proc',
        });
      }
    }
  }
}

export function computeIncomingThreat(state: CombatRunState): IncomingThreatPreview {
  const chapter = getEffectiveChapterConfig(state);
  const isEndless = state.mode === 'endless_tower';
  const armorFactor = 1 - Math.min(0.45, Math.max(0, state.gearArmorReduction ?? 0));
  const mitigate = (raw: number): number =>
    raw > 0 ? Math.max(1, Math.round(raw * armorFactor)) : 0;

  let postBurnHeroShield = state.heroShield;
  const simLiving = new Map<string, MonsterEntity>();
  for (const m of state.monsters) {
    if (m.hp > 0) {
      simLiving.set(m.id, { ...m });
    }
  }

  const burnedIdsThisTurn = new Set<string>();
  for (const origM of state.monsters) {
    const m = simLiving.get(origM.id);
    if (!m || m.hp <= 0 || m.burnTurns <= 0) continue;
    burnedIdsThisTurn.add(m.id);

    if (m.burnTickDmg > 0) {
      if (m.divineShield) {
        m.divineShield = false;
      } else {
        const simBurnState =
          postBurnHeroShield === state.heroShield
            ? state
            : { ...state, heroShield: postBurnHeroShield };
        const { damage: effectiveBurnDmg } = computeEffectiveMonsterDamage(
          simBurnState,
          m,
          m.burnTickDmg,
          {
            dirX: 0,
            dirY: -1,
            skipSchoolCounter: true,
            isDotTick: true,
            attributionSource: 'fire',
          },
          Array.from(simLiving.values()),
        );
        m.hp = Math.max(0, m.hp - effectiveBurnDmg);
        if (m.hp <= 0) {
          simLiving.delete(m.id);
          continue;
        }
        if (m.isBoss && !m.phase2Triggered && m.hp <= m.maxHp * 0.5) {
          m.phase2Triggered = true;
          if ((m.bossStunnedTurns ?? 0) <= 0) {
            m.actionCd = 1;
          }
          if (m.kind === 'boss_minotaur') {
            m.berserkTriggered = true;
            m.atk = Math.round(m.atk * 1.2);
          } else if (m.kind === 'boss_pharaoh' && postBurnHeroShield > 0) {
            postBurnHeroShield = Math.floor(postBurnHeroShield * 0.5);
          }
        }
        if (!m.berserkTriggered && m.affixes?.includes('berserk') && m.hp <= m.maxHp * 0.5) {
          m.berserkTriggered = true;
          m.atk = Math.round(m.atk * 1.35);
          if (m.actionPeriod > 0 && m.actionCd > 1) {
            m.actionCd = Math.max(1, m.actionCd - 1);
          }
        }
        if (!m.berserkTriggered && m.kind === 'magma_beetle' && m.hp <= m.maxHp * 0.5) {
          m.berserkTriggered = true;
        }
      }
    }
    if (m.hp > 0) {
      m.burnTurns = Math.max(0, m.burnTurns - 1);
    }
  }

  const armedRangedIds: string[] = [];
  const rangedProjectiles: Array<{
    damage: number;
    durationMs: number;
    order: number;
    shieldBreakMult?: number;
  }> = [];
  const breachCandidates: Array<{
    id: string;
    row: number;
    order: number;
    damage: number;
    isWarded: boolean;
  }> = [];

  for (const origM of state.monsters) {
    const simMonster = simLiving.get(origM.id);
    if (
      !simMonster ||
      simMonster.hp <= 0 ||
      simMonster.frozenTurns > 0 ||
      (simMonster.bossStunnedTurns ?? 0) > 0
    ) {
      continue;
    }

    const isBurned = simMonster.burnTurns > 0 || burnedIdsThisTurn.has(simMonster.id);
    const isParalyzed = (simMonster.paralyzedTurns ?? 0) > 0;

    if (simMonster.actionPeriod > 0 && simMonster.actionCd <= 1) {
      if (
        simMonster.kind === 'archer' ||
        simMonster.kind === 'necromancer' ||
        simMonster.kind === 'frost_witch' ||
        simMonster.kind === 'blood_cultist'
      ) {
        const durationMs =
          simMonster.kind === 'archer' ? 420 : simMonster.kind === 'necromancer' ? 440 : 430;
        armedRangedIds.push(simMonster.id);
        rangedProjectiles.push({
          damage: mitigate(applyMonsterAilmentAtkMultiplier(simMonster.atk, isBurned, isParalyzed)),
          durationMs,
          order: rangedProjectiles.length,
        });
      } else if (simMonster.isBoss || simMonster.isMiniBoss) {
        const heroCol = Math.max(
          0,
          Math.min(BOARD.cols - 1, Math.floor((state.heroX - BOARD.left) / BOARD.tileSize)),
        );
        const fullSlam = applyMonsterAilmentAtkMultiplier(
          computeBossBoulderDamage(
            simMonster,
            chapter,
            simMonster.bossTurnCounter + 1,
            isEndless,
            state.heroMaxHp,
            state.mode === 'campaign',
          ),
          isBurned,
          isParalyzed,
        );
        const hasLockedSlam = Boolean(simMonster.bossSlamCols && simMonster.bossSlamCols.length > 0);
        armedRangedIds.push(simMonster.id);
        if (hasLockedSlam && simMonster.bossSlamCols) {
          const hitsHeroCol = simMonster.bossSlamCols.includes(heroCol);
          const rawHit = hitsHeroCol ? fullSlam : Math.max(1, Math.round(fullSlam * 0.25));
          rangedProjectiles.push({
            damage: mitigate(rawHit),
            durationMs: 460,
            order: rangedProjectiles.length,
          });
        } else {
          // Boss Signature Active Skill turn
          const skillRatio =
            simMonster.kind === 'boss_minotaur'
              ? 0.72
              : simMonster.kind === 'boss_golem' || simMonster.kind === 'boss_pharaoh'
                ? 0.7
                : simMonster.kind === 'boss_lich'
                  ? 0.64
                  : 0.68;
          rangedProjectiles.push({
            damage: mitigate(Math.max(1, Math.round(fullSlam * skillRatio))),
            durationMs: 440,
            order: rangedProjectiles.length,
            shieldBreakMult: simMonster.kind === 'boss_pharaoh' ? 2 : 1,
          });
        }
      }
    }

    if (simMonster.kind !== 'mimic_chest' && simMonster.row + simMonster.gridH >= 7) {
      const rawBreach = computeBreachDamage(
        simMonster,
        chapter,
        isEndless,
        state.mode === 'campaign',
      );
      breachCandidates.push({
        id: simMonster.id,
        row: simMonster.row,
        order: breachCandidates.length,
        damage: mitigate(applyMonsterAilmentAtkMultiplier(rawBreach, isBurned, isParalyzed)),
        isWarded: Boolean(simMonster.affixes?.includes('warded')),
      });
    }
  }

  rangedProjectiles.sort((a, b) => a.durationMs - b.durationMs || a.order - b.order);
  breachCandidates.sort((a, b) => b.row - a.row || a.order - b.order);
  const imminentBreachIds = breachCandidates.map((b) => b.id);

  let simEvade = Math.max(0, state.evadeCharges ?? 0);
  const postEvadeRanged: Array<{ damage: number; shieldBreakMult: number }> = [];
  for (const p of rangedProjectiles) {
    if (p.damage > 0 && simEvade > 0) {
      simEvade -= 1;
      postEvadeRanged.push({ damage: 0, shieldBreakMult: 1 });
    } else {
      postEvadeRanged.push({ damage: p.damage, shieldBreakMult: p.shieldBreakMult ?? 1 });
    }
  }
  const postEvadeBreach: Array<{ damage: number; isWarded: boolean }> = [];
  for (const b of breachCandidates) {
    if (b.damage > 0 && simEvade > 0) {
      simEvade -= 1;
      postEvadeBreach.push({ damage: 0, isWarded: b.isWarded });
    } else {
      postEvadeBreach.push({ damage: b.damage, isWarded: b.isWarded });
    }
  }

  const totalIncomingDamage =
    postEvadeRanged.reduce((sum, p) => sum + p.damage, 0) +
    postEvadeBreach.reduce((sum, b) => sum + b.damage, 0);

  const sim = {
    hp: state.heroHp,
    shield: postBurnHeroShield,
    clutchGate: state.clutchGateAvailable,
  };
  const hasAstralRobe = hasRelicGear(state, 'relic_robe_astral');
  const hasSecondWind = hasRunRelic(state, 'relic_second_wind');
  let simSecondWindUsed = Boolean(state.secondWindUsed);
  let astralRobeFrozeMarchers = false;
  let simEnemyTurnHpLoss = 0;
  const simTurnBudget = Math.floor(state.heroMaxHp * MAX_ENEMY_TURN_HP_LOSS_SHARE);

  const maybeTriggerSimSecondWind = (): void => {
    if (
      hasSecondWind &&
      !simSecondWindUsed &&
      sim.hp > 0 &&
      sim.hp < state.heroMaxHp * 0.3
    ) {
      simSecondWindUsed = true;
      const heal = Math.round(state.heroMaxHp * 0.3);
      const shield = Math.round(state.heroMaxHp * 0.2);
      sim.hp = Math.min(state.heroMaxHp, sim.hp + heal);
      sim.shield = Math.min(
        Math.floor(state.heroMaxHp * MAX_SHIELD_RATIO),
        sim.shield + shield,
      );
    }
  };

  for (const hit of postEvadeRanged) {
    const capped = clampToEnemyTurnBudget(
      hit.damage,
      sim.shield,
      simTurnBudget - simEnemyTurnHpLoss,
      hit.shieldBreakMult,
    );
    const res = simulateSingleHeroHit(sim, state.heroMaxHp, capped, hit.shieldBreakMult);
    simEnemyTurnHpLoss += Math.max(0, res.hpLoss);
    maybeTriggerSimSecondWind();
    if (res.clutchGateSaved && hasAstralRobe) {
      const nirvanaShield = Math.max(1, Math.round(state.heroMaxHp * 0.35));
      sim.shield = Math.min(Math.floor(state.heroMaxHp * MAX_SHIELD_RATIO), sim.shield + nirvanaShield);
      astralRobeFrozeMarchers = true;
    }
  }
  for (const bHit of postEvadeBreach) {
    if (astralRobeFrozeMarchers && !bHit.isWarded) continue;
    const capped = clampToEnemyTurnBudget(
      bHit.damage,
      sim.shield,
      simTurnBudget - simEnemyTurnHpLoss,
      1,
    );
    const res = simulateSingleHeroHit(sim, state.heroMaxHp, capped, 1);
    simEnemyTurnHpLoss += Math.max(0, res.hpLoss);
    maybeTriggerSimSecondWind();
    if (res.clutchGateSaved && hasAstralRobe) {
      const nirvanaShield = Math.max(1, Math.round(state.heroMaxHp * 0.35));
      sim.shield = Math.min(Math.floor(state.heroMaxHp * MAX_SHIELD_RATIO), sim.shield + nirvanaShield);
      astralRobeFrozeMarchers = true;
    }
  }

  return {
    totalIncomingDamage,
    afterShieldHpLoss: Math.max(0, state.heroHp - sim.hp),
    isLethal: sim.hp <= 0 && totalIncomingDamage > 0,
    armedRangedIds,
    imminentBreachIds,
  };
}

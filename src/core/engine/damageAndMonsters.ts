import { MONSTER_META, PET_META } from '../catalog';
import {
  BOARD,
  type BoardPropEntity,
  type CombatRunState,
  type DamageSourceKey,
  MAX_PET_LEVEL,
  type MonsterEntity,
  type MonsterKind,
  type SimBall,
  type Vec2,
  type WorldLootDrop,
  gridCellCenter,
} from '../contracts';
import { computeMageSchoolVsBossMultiplier, getDailyBountyById } from '../mageArsenalCatalog';
import {
  BALL_SPEED,
  BASELINE_HERO_ATK,
  type DamageOptions,
  ELITE_RELIC_DROP_COOLDOWN_WAVES,
  MAX_ACTIVE_BALLS_CAP,
  MAX_PRISM_DAMAGE_HITS,
  addManaCharge,
  applyShallowBounceGuard,
  canOccupyGrid,
  computeBossSlamColumns,
  computeXpToNext,
  getCounters,
  getEffectiveChapterConfig,
  getRunRelicCap,
  getRunRelicSlotCount,
  getSetCount,
  offerRunRelicChoice,
  computeRunRelicTargetMult,
  hasKeystone,
  hasOverlappingSolidProp,
  hasRelicGear,
  hasRunRelic,
  isPassThroughProp,
  isWithinTileRadius,
  nextRandom,
  pureHash,
  recordDamageAttribution,
  rectsOverlap,
  redirectSniperBall,
  MAX_SHIELD_RATIO,
  MAX_BOSS_DAMAGE_BONUS,
} from './engineTypesAndState';
import {
  createMonsterFromSpec,
  removePropWithLinkedPartner,
  spawnBoardPropDeterministic,
} from './propsAndWaves';

/** Regular kills per wave that grant full ult charge; later kills in the same wave grant half. */
const FULL_CHARGE_KILLS_PER_WAVE = 6;

export function applyFrostCrownIfFrozen(
  state: CombatRunState,
  target: MonsterEntity,
  baseDmg: number,
): number {
  return target.frozenTurns > 0 && hasRunRelic(state, 'relic_frost_crown')
    ? Math.max(1, Math.round(baseDmg * 1.3))
    : baseDmg;
}

export function applyFreezeToMonster(
  state: CombatRunState,
  target: MonsterEntity,
  turns: number,
  bypassFrostArmor = false,
  suppressOverload = false,
  pierceBossResist = false,
  resistAttributionSource: DamageSourceKey = 'ice',
): boolean {
  if (target.hp <= 0) return false;
  // v7.2: elite affix 'warded' is immune to freezing
  if (target.affixes?.includes('warded')) return false;
  if (target.frostArmorActive && !bypassFrostArmor) {
    target.frostArmorActive = false;
    return false;
  }
  const c = gridCellCenter(target.col, target.row, target.gridW, target.gridH);
  const isFreezeResistantClass = Boolean(target.isBoss || target.isMiniBoss || target.isElite);
  if (isFreezeResistantClass && (target.bossFreezeResistTurns ?? 0) > 0) {
    if (!pierceBossResist || (target.bossFreezeResistTurns ?? 0) >= 2) {
      if (target.isBoss || target.isMiniBoss) {
        shredBossBreakGauge(state, target, 8, 1);
      }
      const shatterBonusDmg = Math.max(
        1,
        Math.round(0.42 * state.baseBallAtk * state.atkMultiplier),
      );
      damageMonster(state, target, shatterBonusDmg, {
        hitX: c.x,
        hitY: c.y,
        skipSchoolCounter: true,
        attributionSource: resistAttributionSource,
      });
      return false;
    }
    target.frozenTurns = Math.max(target.frozenTurns, 1);
    target.bossFreezeResistTurns = target.isElite && !target.isBoss && !target.isMiniBoss ? 2 : 3;
    state.events.push({
      type: 'monster_frozen',
      monsterId: target.id,
      x: c.x,
      y: c.y,
    });
    return true;
  }
  target.frozenTurns = Math.max(target.frozenTurns, turns);
  if (target.isBoss || target.isMiniBoss) {
    target.bossFreezeResistTurns = 2;
  } else if (target.isElite) {
    target.bossFreezeResistTurns = 1;
  }
  state.events.push({
    type: 'monster_frozen',
    monsterId: target.id,
    x: c.x,
    y: c.y,
  });
  if (!suppressOverload && target.hp > 0 && target.kind === 'clockwork_automaton') {
    emitClockworkOverloadArc(state, target);
  }
  return true;
}

export function triggerTempestCrownShieldBreak(
  state: CombatRunState,
  target: MonsterEntity,
): void {
  if (!hasRelicGear(state, 'relic_crown_tempest')) return;
  const counters = getCounters(state);
  if (counters.tempestCrownGuard) return;
  counters.tempestCrownGuard = true;
  try {
    addManaCharge(state, 12);
    const living = target.hp > 0 ? target : state.monsters.find((m) => m.hp > 0) ?? null;
    if (living) {
      const tc = gridCellCenter(living.col, living.row, living.gridW, living.gridH);
      state.events.push({
        type: 'vfx_lightning',
        chain: [{ x: tc.x, y: BOARD.top }, tc],
      });
      const boltDmg = Math.max(1, Math.round(1.8 * state.baseBallAtk * state.atkMultiplier));
      damageMonster(state, living, boltDmg, {
        hitX: tc.x,
        hitY: tc.y,
        heavyHit: true,
        skipSchoolCounter: true,
        attributionSource: 'relic_proc',
      });
    }
  } finally {
    counters.tempestCrownGuard = false;
  }
}

/** Upper bound of the combined target-side vulnerability multipliers applied in damageMonster. */
export const MAX_TARGET_VULN_MULT = 3.0;

/** Upper bound of the combined stat × relic × mage × keystone × bounty break multiplier. */
export const MAX_BREAK_BONUS_MULT = 3.0;

export function shredBossBreakGauge(
  state: CombatRunState,
  monster: MonsterEntity,
  baseShred: number,
  extraMult = 1.0,
  isSpecialShred = false,
): void {
  if (
    monster.hp <= 0 ||
    (!monster.isBoss && !monster.isMiniBoss) ||
    typeof monster.breakGauge !== 'number' ||
    (monster.bossStunnedTurns ?? 0) > 0 ||
    monster.bossBreakImmune
  ) {
    return;
  }

  const statMult = Math.max(0.2, state.bossBreakMultiplier ?? 1);
  const hammerMult = hasRunRelic(state, 'relic_breaker_hammer') ? 1.6 : 1;
  const warderMult =
    state.activeMageId === 'storm_warder' && state.heroShield > 0
      ? state.mageStars >= 2
        ? 1.35
        : 1.3
      : 1;
  const overdriveMult =
    hasKeystone(state, 'keystone_overdrive') && state.flightElapsedMs >= 3200 ? 2.0 : 1;
  let bountyBreakMult = 1;
  if (state.mode === 'daily_bounty' && state.dailyBountyId) {
    const bounty = getDailyBountyById(state.dailyBountyId);
    if (state.activeMageId === bounty.featuredMageId) {
      bountyBreakMult = 1.5;
    }
  }
  const effectiveExtraMult = isSpecialShred && extraMult === 1.0 ? 2.0 : extraMult;

  // v7.1: relic/mage/keystone/stat break bonuses multiply but are capped as a group
  const bonusBreakMult = Math.min(
    MAX_BREAK_BONUS_MULT,
    statMult * hammerMult * warderMult * overdriveMult * bountyBreakMult,
  );
  const totalShred = baseShred * effectiveExtraMult * bonusBreakMult;
  monster.breakGauge = Math.max(0, Number((monster.breakGauge - totalShred).toFixed(2)));

  if (monster.breakGauge <= 0) {
    const counters = getCounters(state);
    const inActiveMarchLoop =
      state.phase === 'enemy_march' && counters.marchedMonsterIdsThisPhase.size > 0;
    monster.breakGauge = 0;
    monster.bossStunnedTurns = 1;
    monster.bossSlamCols = null;
    monster.actionCd = 1;
    monster.bossStunAppliedTurn =
      state.phase === 'aiming' ||
      (state.phase === 'enemy_march' && !inActiveMarchLoop) ||
      state.isFreeUltVolley
        ? state.turnsPlayed - 1
        : state.turnsPlayed;
    addManaCharge(state, 12);
    if (getSetCount(state, 'titan_breaker') >= 4) {
      addManaCharge(state, 15);
    }
    const center = gridCellCenter(monster.col, monster.row, monster.gridW, monster.gridH);
    state.events.push({
      type: 'boss_break_shattered',
      monsterId: monster.id,
      x: center.x,
      y: center.y,
    });
    triggerTempestCrownShieldBreak(state, monster);
  }
}

let resolvingEnemyAttackPhase = false;
/** Set by the enemy-attack resolver (burn ticks + monster actions run before `state.phase` flips). */
export function setResolvingEnemyAttackPhase(v: boolean): void {
  resolvingEnemyAttackPhase = v;
}
export function isResolvingEnemyAttackPhase(): boolean {
  return resolvingEnemyAttackPhase;
}

export function triggerBossPhase2Enrage(state: CombatRunState, boss: MonsterEntity): void {
  boss.phase2Triggered = true;
  // v7.0 Phase-2 Enrage: purge existing player-helping freebie props from the arena
  const FREEBIE_PROP_KINDS = new Set([
    'powder_keg',
    'prism_bumper',
    'clone_gate',
    'portal_in',
    'portal_out',
    'heal_crystal',
  ]);
  state.props = state.props.filter((p) => !FREEBIE_PROP_KINDS.has(p.kind));
  const center = gridCellCenter(boss.col, boss.row, boss.gridW, boss.gridH);
  state.events.push({
    type: 'boss_phase2_enrage',
    monsterId: boss.id,
    bossName: boss.name,
    x: center.x,
    y: center.y,
  });

  // Immediately ready next turn's 3-col slam threat if not stunned.
  // v7.1: if phase 2 starts during the enemy's own attack phase (e.g. a burn tick), don't lock a
  // slam that would land in that same phase without any warning — the boss telegraphs next turn.
  if ((boss.bossStunnedTurns ?? 0) <= 0) {
    boss.actionCd = 1;
    const inEnemyAttackPhase = state.phase === 'enemy_attack' || isResolvingEnemyAttackPhase();
    if (!inEnemyAttackPhase && (!boss.bossSlamCols || boss.bossSlamCols.length === 0)) {
      boss.bossSlamCols = computeBossSlamColumns(state.heroX);
    }
  }

  const chapter = getEffectiveChapterConfig(state);
  const summonActionCd = state.phase === 'shooting' ? 2 : 1;
  switch (boss.kind) {
    case 'boss_minotaur':
      boss.berserkTriggered = true;
      boss.atk = Math.round(boss.atk * 1.2);
      spawnBoardPropDeterministic(state, 'stone_pillar', 901, 2, 4, true);
      spawnBoardPropDeterministic(state, 'stone_pillar', 902, 2, 4, true);
      break;
    case 'boss_dragon':
      state.chilledBallPenalty = 1;
      spawnBoardPropDeterministic(state, 'ice_wall', 903, 2, 4, true);
      spawnBoardPropDeterministic(state, 'ice_wall', 904, 2, 4, true);
      if (state.monsters.length < 9) {
        const witch = createMonsterFromSpec(
          state,
          { kind: 'frost_witch', col: boss.col <= 2 ? BOARD.cols - 1 : 0, row: 1, actionCd: summonActionCd },
          state.wave,
          chapter,
          0,
          false,
        );
        if (witch) {
          state.monsters.push(witch);
        }
      }
      break;
    case 'boss_lich': {
      if (typeof boss.breakMax === 'number' && typeof boss.breakGauge === 'number') {
        boss.breakGauge = Math.min(boss.breakMax, boss.breakGauge + Math.round(boss.breakMax * 0.3));
      }
      for (let i = 0; i < 2 && state.monsters.length < 9; i += 1) {
        const escortKind: MonsterKind = i === 0 ? 'necromancer' : 'shaman';
        const summoned = createMonsterFromSpec(
          state,
          { kind: escortKind, col: i === 0 ? 0 : BOARD.cols - 1, row: 1, actionCd: summonActionCd },
          state.wave,
          chapter,
          i,
          false,
        );
        if (summoned) {
          state.monsters.push(summoned);
        }
      }
      break;
    }
    case 'boss_golem':
      boss.divineShield = true;
      if (typeof boss.breakMax === 'number' && typeof boss.breakGauge === 'number') {
        boss.breakGauge = Math.min(boss.breakMax, boss.breakGauge + Math.round(boss.breakMax * 0.35));
      }
      spawnBoardPropDeterministic(state, 'stone_pillar', 905, 2, 4, true);
      spawnBoardPropDeterministic(state, 'stone_pillar', 906, 2, 4, true);
      break;
    case 'boss_pharaoh':
    default: {
      boss.divineShield = true;
      if (state.heroShield > 0) {
        state.heroShield = Math.floor(state.heroShield * 0.5);
      }
      for (let i = 0; i < 2 && state.monsters.length < 9; i += 1) {
        const guard = createMonsterFromSpec(
          state,
          { kind: 'orc_shield', col: i === 0 ? 0 : BOARD.cols - 1, row: 2 },
          state.wave,
          chapter,
          i,
          false,
        );
        if (guard) {
          state.monsters.push(guard);
        }
      }
      break;
    }
  }
}

export function recordInfernoBlastAndMaybeFissure(state: CombatRunState): void {
  state.barrelExplosionsCount = (state.barrelExplosionsCount ?? 0) + 1;
  if (getSetCount(state, 'inferno_core') < 4) return;
  if (state.barrelExplosionsCount % 3 !== 0) return;

  const counters = getCounters(state);
  if (counters.infernoMeteorGuard) return;
  const alive = state.monsters.filter((m) => m.hp > 0);
  if (alive.length === 0) return;

  counters.infernoMeteorGuard = true;
  try {
    let bestTarget = alive[0]!;
    let bestNeighbors = -1;
    for (const candidate of alive) {
      const nCount = alive.filter(
        (other) => other.id !== candidate.id && isWithinTileRadius(candidate, other, 1),
      ).length;
      if (nCount > bestNeighbors) {
        bestNeighbors = nCount;
        bestTarget = candidate;
      }
    }
    const tc = gridCellCenter(bestTarget.col, bestTarget.row, bestTarget.gridW, bestTarget.gridH);
    state.events.push({
      type: 'vfx_explosion',
      x: tc.x,
      y: tc.y,
      radius: 155,
      color: 0xf97316,
    });
    const fissureDmg = Math.max(1, Math.round(1.8 * state.baseBallAtk * state.atkMultiplier));
    const targets = state.monsters.filter(
      (m) => m.hp > 0 && isWithinTileRadius(bestTarget, m, 1),
    );
    for (const t of targets) {
      shredBossBreakGauge(state, t, 10, 1);
      damageMonster(state, t, fissureDmg, {
        hitX: tc.x,
        hitY: tc.y,
        heavyHit: true,
        isAoE: true,
        attributionSource: 'relic_proc',
      });
    }
  } finally {
    counters.infernoMeteorGuard = false;
  }
}

export function trySpawnChainBloomMiniBall(
  state: CombatRunState,
  sourceBall: SimBall,
  spawnedClones: SimBall[],
): void {
  if (!hasKeystone(state, 'keystone_chain_bloom')) return;
  if (state.chainBloomUsedThisTurn) return;

  const activeCount = state.balls.reduce((acc, b) => acc + (b.active ? 1 : 0), 0);
  if (activeCount + state.launchQueue.length + spawnedClones.length >= MAX_ACTIVE_BALLS_CAP) {
    return;
  }

  state.chainBloomUsedThisTurn = true;
  const counters = getCounters(state);
  const speed = Math.hypot(sourceBall.vx, sourceBall.vy) || BALL_SPEED;
  const angle = Math.atan2(sourceBall.vy, sourceBall.vx) + (18 * Math.PI) / 180;
  const miniBall: SimBall = {
    id: counters.nextBallId++,
    kind: 'sniper',
    isMiniClone: true,
    x: sourceBall.x,
    y: sourceBall.y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    radius: 9,
    damage: Math.max(1, Math.round(sourceBall.damage * 0.65)),
    bounces: 0,
    shallowWallHits: 0,
    specialUsed: true,
    piercedIds: new Set<string>(),
    clonedGateIds: [...(sourceBall.clonedGateIds ?? [])],
    isCloneGateCopy: sourceBall.isCloneGateCopy || undefined,
    portalUses: sourceBall.portalUses ?? 0,
    returning: false,
    active: true,
  };
  redirectSniperBall(state, miniBall, false);
  applyShallowBounceGuard(miniBall);
  spawnedClones.push(miniBall);
}

export function triggerCompanionPetSupport(state: CombatRunState): void {
  if (!state.activePetId) return;
  const alive = state.monsters.filter((m) => m.hp > 0);
  if (alive.length === 0) return;

  const counters = getCounters(state);
  if (counters.lastPetSupportTurn === state.turnsPlayed) {
    return;
  }
  counters.lastPetSupportTurn = state.turnsPlayed;

  state.petCastCd -= 1;
  if (state.petCastCd > 0) {
    return;
  }
  state.petCastCd = 2;

  const petSide = state.heroX > BOARD.right - 84 ? -1 : 1;
  const startX = state.heroX + petSide * 56;
  const startY = BOARD.heroY - 18;
  const petLv = Math.max(1, Math.min(MAX_PET_LEVEL, state.petLevel || 1));
  // v7.2: ★5 pets' active skills hit 25% harder than ★4 pets'
  const petRarityMult = state.activePetId && PET_META[state.activePetId]?.rarity === 5 ? 1.25 : 1;
  const petLevelMult = (1 + (petLv - 1) * 0.06) * petRarityMult;
  const unitAtk = state.baseBallAtk * state.atkMultiplier * petLevelMult;

  switch (state.activePetId) {
    case 'ice_dragon': {
      const sortedFront = [...alive].sort((a, b) => {
        const bottomDiff = b.row + b.gridH - (a.row + a.gridH);
        if (bottomDiff !== 0) return bottomDiff;
        const ca = gridCellCenter(a.col, a.row, a.gridW, a.gridH);
        const cb = gridCellCenter(b.col, b.row, b.gridW, b.gridH);
        return Math.abs(ca.x - state.heroX) - Math.abs(cb.x - state.heroX);
      });
      const targets = sortedFront.slice(0, 2);
      if (petLv >= 5) {
        const extraRanged = alive.find((m) => m.isRanged && !targets.includes(m));
        if (extraRanged) {
          targets.push(extraRanged);
        }
      }
      const primaryCenter = gridCellCenter(
        targets[0]!.col,
        targets[0]!.row,
        targets[0]!.gridW,
        targets[0]!.gridH,
      );
      state.events.push({
        type: 'pet_cast_skill',
        petId: 'ice_dragon',
        startX,
        startY,
        targetX: primaryCenter.x,
        targetY: primaryCenter.y,
      });

      const dmg = Math.max(1, Math.round(1.8 * unitAtk));
      for (const t of targets) {
        const tc = gridCellCenter(t.col, t.row, t.gridW, t.gridH);
        damageMonster(state, t, dmg, {
          hitX: tc.x,
          hitY: tc.y,
          dirX: 0,
          dirY: -1,
          attributionSource: 'companion_pet',
        });
        if (t.hp > 0) {
          applyFreezeToMonster(state, t, 1, false, false, false, 'companion_pet');
        }
      }
      break;
    }

    case 'flame_fox': {
      let bestTarget = alive[0]!;
      let bestNeighbors = -1;
      for (const candidate of alive) {
        const neighborCount = alive.filter(
          (other) => other.id !== candidate.id && isWithinTileRadius(candidate, other, 1),
        ).length;
        if (
          neighborCount > bestNeighbors ||
          (neighborCount === bestNeighbors && candidate.row > bestTarget.row)
        ) {
          bestNeighbors = neighborCount;
          bestTarget = candidate;
        }
      }

      const tc = gridCellCenter(
        bestTarget.col,
        bestTarget.row,
        bestTarget.gridW,
        bestTarget.gridH,
      );
      state.events.push({
        type: 'pet_cast_skill',
        petId: 'flame_fox',
        startX,
        startY,
        targetX: tc.x,
        targetY: tc.y,
      });
      state.events.push({
        type: 'vfx_explosion',
        x: tc.x,
        y: tc.y,
        radius: 145,
        color: 0xf97316,
      });

      const blastDmg = Math.max(1, Math.round(2.4 * unitAtk));
      const burnDot = Math.max(1, Math.round(0.5 * unitAtk));
      const burnDur = petLv >= 10 ? 3 : 2;
      const blastTargets = state.monsters.filter(
        (m) => m.hp > 0 && isWithinTileRadius(bestTarget, m, 1),
      );
      for (const t of blastTargets) {
        if (petLv >= 5) {
          if (t.divineShield) {
            t.divineShield = false;
            triggerTempestCrownShieldBreak(state, t);
          }
          t.stoneSkinActive = false;
          t.hasFrontShield = false;
          shredBossBreakGauge(state, t, 22, 1);
        }
        t.burnTurns = Math.max(t.burnTurns, burnDur);
        t.burnTickDmg = Math.max(t.burnTickDmg, burnDot);
        damageMonster(state, t, blastDmg, {
          heavyHit: true,
          isFireDamage: true,
          isAoE: true,
          attributionSource: 'companion_pet',
        });
      }
      if (petLv >= 10) {
        for (const m of state.monsters) {
          if (m.hp <= 0) continue;
          const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
          const nearBlastCenter = Math.hypot(mc.x - tc.x, mc.y - tc.y) <= 1.6 * BOARD.tileSize;
          const nearAnyHit = blastTargets.some((bt) => {
            const bc = gridCellCenter(bt.col, bt.row, bt.gridW, bt.gridH);
            return Math.hypot(mc.x - bc.x, mc.y - bc.y) <= 1.6 * BOARD.tileSize;
          });
          if (nearBlastCenter || nearAnyHit) {
            m.burnTurns = Math.max(m.burnTurns, 2);
            m.burnTickDmg = Math.max(m.burnTickDmg, burnDot);
          }
        }
        if (state.props.length > 0) {
          const nearbyKegs = state.props.filter(
            (p) =>
              p.kind === 'powder_keg' &&
              isWithinTileRadius(bestTarget, { col: p.col, row: p.row, gridW: 1, gridH: 1 }, 2),
          );
          for (const keg of nearbyKegs) {
            if (state.props.includes(keg)) {
              detonatePowderKeg(state, keg);
            }
          }
        }
      }
      break;
    }

    case 'thunder_owl': {
      let bestTarget = alive[0]!;
      let bestScore = -Infinity;
      for (const m of alive) {
        let score = m.row * 12;
        if (m.isBoss || m.isMiniBoss) score += 620;
        else if (m.isRanged && m.actionCd <= 1) score += 560;
        else if (m.isRanged) score += 440;
        else if (m.isHealer) score += 390;
        if (score > bestScore) {
          bestScore = score;
          bestTarget = m;
        }
      }

      const tc = gridCellCenter(
        bestTarget.col,
        bestTarget.row,
        bestTarget.gridW,
        bestTarget.gridH,
      );
      const chainPts: Vec2[] = [{ x: startX, y: startY }, tc];
      state.events.push({
        type: 'pet_cast_skill',
        petId: 'thunder_owl',
        startX,
        startY,
        targetX: tc.x,
        targetY: tc.y,
      });

      const strikeDmg = Math.max(1, Math.round(2.8 * unitAtk));
      if (petLv >= 5) {
        bestTarget.superconductTurns = Math.max(bestTarget.superconductTurns ?? 0, 2);
      }
      bestTarget.paralyzedTurns = Math.max(bestTarget.paralyzedTurns ?? 0, 2);
      damageMonster(state, bestTarget, strikeDmg, {
        hitX: tc.x,
        hitY: tc.y,
        heavyHit: true,
        attributionSource: 'companion_pet',
      });

      if (petLv >= 5) {
        const secondary = state.monsters.find((m) => m.hp > 0 && m.id !== bestTarget.id);
        if (secondary) {
          const sc = gridCellCenter(
            secondary.col,
            secondary.row,
            secondary.gridW,
            secondary.gridH,
          );
          chainPts.push(sc);
          secondary.superconductTurns = Math.max(secondary.superconductTurns ?? 0, 2);
          secondary.paralyzedTurns = Math.max(secondary.paralyzedTurns ?? 0, 2);
          damageMonster(state, secondary, Math.max(1, Math.round(1.8 * unitAtk)), {
            hitX: sc.x,
            hitY: sc.y,
            attributionSource: 'companion_pet',
          });
        }
      }

      if (petLv >= 10) {
        addManaCharge(state, 6);
      }

      state.events.push({
        type: 'vfx_lightning',
        chain: chainPts,
      });
      break;
    }

    case 'gold_slime': {
      let closest = alive[0]!;
      let bestDist = Infinity;
      for (const m of alive) {
        const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
        const d = Math.hypot(mc.x - state.heroX, mc.y - BOARD.heroY);
        if (d < bestDist) {
          bestDist = d;
          closest = m;
        }
      }

      const tc = gridCellCenter(closest.col, closest.row, closest.gridW, closest.gridH);
      state.events.push({
        type: 'pet_cast_skill',
        petId: 'gold_slime',
        startX,
        startY,
        targetX: tc.x,
        targetY: tc.y,
      });

      const shieldRatio = petLv >= 10 ? 0.24 : 0.15;
      const shieldAmt = Math.max(1, Math.round(state.heroMaxHp * shieldRatio));
      const prevShield = state.heroShield;
      state.heroShield = Math.min(Math.floor(state.heroMaxHp * MAX_SHIELD_RATIO), state.heroShield + shieldAmt);
      const netShield = Math.max(0, state.heroShield - prevShield);
      let healAmt = 0;
      if (petLv >= 5 && state.heroHp < state.heroMaxHp) {
        healAmt = Math.min(state.heroMaxHp - state.heroHp, Math.round(state.heroMaxHp * 0.05));
        state.heroHp += healAmt;
      }
      if ((healAmt > 0 || netShield > 0) && getSetCount(state, 'verdant_pact') >= 4) {
        state.verdantThornTurn = true;
      }
      state.events.push({
        type: 'hero_healed',
        amount: healAmt,
        shieldGained: shieldAmt,
      });

      if (petLv >= 5) {
        const bonusGold = Math.max(8, Math.round(18 * (state.goldDropMultiplier || 1)));
        state.goldCollected += bonusGold;
        state.events.push({
          type: 'loot_spawned',
          drops: [
            {
              id: counters.nextLootId++,
              kind: 'gold_coin',
              spawnX: tc.x,
              spawnY: tc.y,
              value: bonusGold,
              staggerIndex: 0,
            },
          ],
        });
      }

      const zapDmg = Math.max(1, Math.round(1.5 * unitAtk));
      damageMonster(state, closest, zapDmg, {
        hitX: tc.x,
        hitY: tc.y,
        attributionSource: 'companion_pet',
      });
      break;
    }

    // ---------------- v7.2 pets ----------------
    case 'stone_gargoyle': {
      const front = [...alive].sort((a, b) => b.row - a.row)[0]!;
      const fc = gridCellCenter(front.col, front.row, front.gridW, front.gridH);
      state.events.push({ type: 'pet_cast_skill', petId: 'stone_gargoyle', startX, startY, targetX: fc.x, targetY: fc.y });
      const shieldAmt = Math.max(1, Math.round(state.heroMaxHp * (petLv >= 10 ? 0.18 : 0.12)));
      const prevShield = state.heroShield;
      state.heroShield = Math.min(Math.floor(state.heroMaxHp * MAX_SHIELD_RATIO), state.heroShield + shieldAmt);
      if (state.heroShield > prevShield && getSetCount(state, 'verdant_pact') >= 4) {
        state.verdantThornTurn = true;
      }
      state.events.push({ type: 'hero_healed', amount: 0, shieldGained: shieldAmt });
      // Lv.5: block the next enemy hit completely (stacks up to 1, 2 at Lv.10; never lowers higher stacks)
      if (petLv >= 5) {
        const prevEvade = state.evadeCharges ?? 0;
        const petCap = petLv >= 10 ? 2 : 1;
        state.evadeCharges = Math.max(prevEvade, Math.min(petCap, prevEvade + 1));
      }
      damageMonster(state, front, Math.max(1, Math.round(1.2 * unitAtk)), {
        hitX: fc.x,
        hitY: fc.y,
        heavyHit: true,
        attributionSource: 'companion_pet',
      });
      break;
    }
    case 'ember_bat': {
      const targets = [...alive].sort((a, b) => a.row - b.row).slice(0, petLv >= 10 ? 2 : 1);
      let dealt = 0;
      for (const t of targets) {
        const tc = gridCellCenter(t.col, t.row, t.gridW, t.gridH);
        state.events.push({ type: 'pet_cast_skill', petId: 'ember_bat', startX, startY, targetX: tc.x, targetY: tc.y });
        const before = t.hp;
        damageMonster(state, t, Math.max(1, Math.round(1.8 * unitAtk)), {
          hitX: tc.x,
          hitY: tc.y,
          isFireDamage: true,
          attributionSource: 'companion_pet',
        });
        dealt += Math.max(0, before - Math.max(0, t.hp));
        if (petLv >= 5 && t.hp > 0) {
          t.burnTurns = Math.max(t.burnTurns, 2);
          t.burnTickDmg = Math.max(t.burnTickDmg, Math.round(0.4 * unitAtk));
        }
      }
      const heal = Math.min(
        state.heroMaxHp - state.heroHp,
        Math.max(Math.round(state.heroMaxHp * 0.04), Math.round(dealt * 0.08)),
        Math.round(state.heroMaxHp * 0.1),
      );
      if (heal > 0 && state.heroHp > 0) {
        state.heroHp += heal;
        if (getSetCount(state, 'verdant_pact') >= 4) {
          state.verdantThornTurn = true;
        }
        state.events.push({ type: 'hero_healed', amount: heal, shieldGained: 0 });
      }
      break;
    }
    case 'star_slime': {
      const hits = petLv >= 10 ? 4 : 3;
      for (let i = 0; i < hits; i += 1) {
        const live = state.monsters.filter((m) => m.hp > 0);
        if (live.length === 0) break;
        const t = live[pureHash(state.seed, state.turnsPlayed, 601 + i) % live.length]!;
        const tc = gridCellCenter(t.col, t.row, t.gridW, t.gridH);
        state.events.push({ type: 'pet_cast_skill', petId: 'star_slime', startX, startY, targetX: tc.x, targetY: tc.y });
        damageMonster(state, t, Math.max(1, Math.round(1.4 * unitAtk)), {
          hitX: tc.x,
          hitY: tc.y,
          attributionSource: 'companion_pet',
        });
      }
      const shieldAmt = Math.max(1, Math.round(state.heroMaxHp * 0.1));
      const prevShield = state.heroShield;
      state.heroShield = Math.min(Math.floor(state.heroMaxHp * MAX_SHIELD_RATIO), state.heroShield + shieldAmt);
      const netShield = Math.max(0, state.heroShield - prevShield);
      let healAmt = 0;
      if (petLv >= 5 && state.heroHp < state.heroMaxHp) {
        healAmt = Math.min(state.heroMaxHp - state.heroHp, Math.round(state.heroMaxHp * 0.05));
        state.heroHp += healAmt;
      }
      if ((healAmt > 0 || netShield > 0) && getSetCount(state, 'verdant_pact') >= 4) {
        state.verdantThornTurn = true;
      }
      state.events.push({ type: 'hero_healed', amount: healAmt, shieldGained: shieldAmt });
      break;
    }
  }
}

function grantMonsterLootAndXp(state: CombatRunState, dead: MonsterEntity): void {
  const counters = getCounters(state);
  const center = gridCellCenter(dead.col, dead.row, dead.gridW, dead.gridH);
  const drops: WorldLootDrop[] = [];
  let stagger = 0;

  const xpCount = dead.isBoss ? 6 : dead.isMiniBoss ? 4 : dead.kind === 'mimic_chest' ? 3 : 2;
  const xpEach = dead.isBoss
    ? 50
    : dead.isMiniBoss
      ? 42
      : dead.kind === 'mimic_chest'
        ? 24
        : dead.kind === 'slime'
          ? 11
          : 15;
  for (let i = 0; i < xpCount; i += 1) {
    drops.push({
      id: counters.nextLootId++,
      kind: 'xp_gem',
      spawnX: center.x + (i - (xpCount - 1) * 0.5) * 14,
      spawnY: center.y,
      value: xpEach,
      staggerIndex: stagger++,
    });
  }

  const effectiveChap =
    state.mode === 'endless_tower'
      ? Math.max(1, Math.ceil(state.wave / 2))
      : Math.max(1, state.chapterId);
  const goldMult = Math.max(0.1, state.goldDropMultiplier || 1);
  const goldCount = dead.isBoss ? 8 : dead.isMiniBoss ? 4 : dead.kind === 'mimic_chest' ? 3 : 1;
  const rawGoldEach = dead.isBoss
    ? 25
    : dead.isMiniBoss
      ? 18
      : dead.kind === 'mimic_chest'
        ? 28 + effectiveChap * 5
        : 12 + effectiveChap * 3;
  const goldEach = Math.max(1, Math.round(rawGoldEach * goldMult));

  for (let i = 0; i < goldCount; i += 1) {
    drops.push({
      id: counters.nextLootId++,
      kind: 'gold_coin',
      spawnX: center.x + (i - (goldCount - 1) * 0.5) * 12,
      spawnY: center.y + 8,
      value: goldEach,
      staggerIndex: stagger++,
    });
    state.goldCollected += goldEach;
  }

  if (dead.kind === 'mimic_chest') {
    drops.push({
      id: counters.nextLootId++,
      kind: 'astral_crystal',
      spawnX: center.x,
      spawnY: center.y - 8,
      value: 1,
      staggerIndex: stagger++,
    });
    state.crystalsCollected += 1;
  }

  if (dead.isBoss || dead.isMiniBoss) {
    const chestGems = dead.isBoss ? 15 : 6;
    drops.push({
      id: counters.nextLootId++,
      kind: 'boss_chest',
      spawnX: center.x,
      spawnY: center.y - 6,
      value: chestGems,
      staggerIndex: stagger++,
    });
    state.gemsCollected += chestGems;

    const crystalVal = dead.isBoss ? 2 : 1;
    drops.push({
      id: counters.nextLootId++,
      kind: 'astral_crystal',
      spawnX: center.x + 16,
      spawnY: center.y - 10,
      value: crystalVal,
      staggerIndex: stagger++,
    });
    state.crystalsCollected += crystalVal;
  }

  state.events.push({ type: 'loot_spawned', drops });

  const totalXp = xpCount * xpEach;
  state.xp += totalXp;
  while (state.xp >= state.xpToNext) {
    state.xp -= state.xpToNext;
    state.level += 1;
    state.xpToNext = computeXpToNext(state.level);
    state.pendingLevelUps += 1;
    const levelHeal = Math.min(
      state.heroMaxHp - state.heroHp,
      Math.round(state.heroMaxHp * 0.1),
    );
    if (levelHeal > 0) {
      state.heroHp += levelHeal;
      if (getSetCount(state, 'verdant_pact') >= 4) {
        state.verdantThornTurn = true;
      }
      state.events.push({
        type: 'hero_healed',
        amount: levelHeal,
        shieldGained: 0,
      });
    }
    state.events.push({ type: 'xp_level_up', newLevel: state.level });
  }
}

function tryBlinkVoidAssassin(state: CombatRunState, monster: MonsterEntity): void {
  if (monster.hp <= 0 || !monster.blinkReady || monster.frozenTurns > 0) {
    return;
  }

  const propFreeCols: number[] = [];
  const allFreeCols: number[] = [];
  for (let c = 0; c <= BOARD.cols - monster.gridW; c += 1) {
    if (c === monster.col) continue;
    if (!canOccupyGrid(state.monsters, c, monster.row, monster.gridW, monster.gridH, monster.id)) {
      continue;
    }
    allFreeCols.push(c);
    const hasBlockingProp = state.props.some(
      (p) =>
        (!isPassThroughProp(p.kind) ||
          p.kind === 'spike_grate' ||
          p.kind === 'portal_in' ||
          p.kind === 'portal_out') &&
        rectsOverlap(c, monster.row, monster.gridW, monster.gridH, p.col, p.row, 1, 1),
    );
    if (!hasBlockingProp) {
      propFreeCols.push(c);
    }
  }

  const candidates = propFreeCols.length > 0 ? propFreeCols : allFreeCols;
  monster.blinkReady = false;
  if (candidates.length === 0) return;

  const fromCenter = gridCellCenter(monster.col, monster.row, monster.gridW, monster.gridH);
  const targetCol = candidates[Math.floor(nextRandom(state) * candidates.length)]!;
  monster.prevCol = monster.col;
  monster.prevRow = monster.row;
  monster.col = targetCol;
  const toCenter = gridCellCenter(monster.col, monster.row, monster.gridW, monster.gridH);

  state.events.push({
    type: 'monster_blinked',
    monsterId: monster.id,
    fromX: fromCenter.x,
    fromY: fromCenter.y,
    toX: toCenter.x,
    toY: toCenter.y,
  });

  resolveMonsterFootprintProps(state, monster.col, monster.row, monster.gridW, monster.gridH, monster);
}

export function tryRelocateVoidReaver(state: CombatRunState, monster: MonsterEntity): void {
  if (
    monster.hp <= 0 ||
    !monster.voidEvadeReady ||
    monster.frozenTurns > 0 ||
    monster.hp > monster.maxHp * 0.45
  ) {
    return;
  }

  const propFreeCols: number[] = [];
  const allFreeCols: number[] = [];
  for (let c = 0; c <= BOARD.cols - monster.gridW; c += 1) {
    if (c === monster.col) continue;
    if (!canOccupyGrid(state.monsters, c, monster.row, monster.gridW, monster.gridH, monster.id)) {
      continue;
    }
    allFreeCols.push(c);
    const hasBlockingProp = state.props.some(
      (p) =>
        (!isPassThroughProp(p.kind) ||
          p.kind === 'spike_grate' ||
          p.kind === 'portal_in' ||
          p.kind === 'portal_out') &&
        rectsOverlap(c, monster.row, monster.gridW, monster.gridH, p.col, p.row, 1, 1),
    );
    if (!hasBlockingProp) {
      propFreeCols.push(c);
    }
  }

  const candidates = propFreeCols.length > 0 ? propFreeCols : allFreeCols;
  monster.voidEvadeReady = false;
  if (candidates.length === 0) return;

  const fromCenter = gridCellCenter(monster.col, monster.row, monster.gridW, monster.gridH);
  const targetCol = candidates[Math.floor(nextRandom(state) * candidates.length)]!;
  monster.prevCol = monster.col;
  monster.prevRow = monster.row;
  monster.col = targetCol;
  const toCenter = gridCellCenter(monster.col, monster.row, monster.gridW, monster.gridH);

  state.events.push({
    type: 'monster_blinked',
    monsterId: monster.id,
    fromX: fromCenter.x,
    fromY: fromCenter.y,
    toX: toCenter.x,
    toY: toCenter.y,
  });

  resolveMonsterFootprintProps(state, monster.col, monster.row, monster.gridW, monster.gridH, monster);
}

export function emitClockworkOverloadArc(state: CombatRunState, source: MonsterEntity): void {
  const neighbors = state.monsters.filter(
    (other) => other.id !== source.id && other.hp > 0 && isWithinTileRadius(source, other, 1),
  );
  if (neighbors.length === 0) return;

  const sc = gridCellCenter(source.col, source.row, source.gridW, source.gridH);
  const chain: Vec2[] = [sc];
  const baseArcDmg = Math.max(1, Math.round(1.15 * state.baseBallAtk * state.atkMultiplier));
  for (const other of neighbors) {
    const oc = gridCellCenter(other.col, other.row, other.gridW, other.gridH);
    chain.push(oc);
    let targetDmg = baseArcDmg;
    if (other.divineShield) {
      other.divineShield = false;
      targetDmg = Math.round(targetDmg * 1.5);
      triggerTempestCrownShieldBreak(state, other);
    }
    shredBossBreakGauge(state, other, 4, 1);
    other.paralyzedTurns = Math.max(other.paralyzedTurns ?? 0, 2);
    damageMonster(state, other, applyFrostCrownIfFrozen(state, other, targetDmg), {
      hitX: oc.x,
      hitY: oc.y,
      skipSchoolCounter: true,
      attributionSource: 'reaction_superconduct',
    });
  }
  state.events.push({
    type: 'vfx_lightning',
    chain,
  });
}

export function computeEffectiveMonsterDamage(
  state: CombatRunState,
  monster: MonsterEntity,
  rawDamage: number,
  opts: DamageOptions = {},
  livingMonsters: readonly MonsterEntity[] = state.monsters,
): { damage: number; isSchoolCounter: boolean; isBreakBonus: boolean } {
  // Apply mage elemental school multiplier vs bosses (1.45x featured counter in daily_bounty, 1.25x standard counter)
  let schoolMult = 1.0;
  if (!opts.skipSchoolCounter && (monster.isBoss || monster.isMiniBoss)) {
    if (state.mode === 'daily_bounty' && state.dailyBountyId) {
      const bounty = getDailyBountyById(state.dailyBountyId);
      schoolMult =
        state.activeMageId === bounty.featuredMageId
          ? 1.45
          : computeMageSchoolVsBossMultiplier(
              state.activeMageId ?? 'arcane_apprentice',
              monster.kind,
            );
    } else {
      const enableSchoolCounter =
        state.mode === 'endless_tower' ||
        state.chapterId >= 2 ||
        (state.mageStars ?? 1) > 1 ||
        state.activeMageId !== 'arcane_apprentice';
      if (enableSchoolCounter) {
        schoolMult = computeMageSchoolVsBossMultiplier(
          state.activeMageId ?? 'arcane_apprentice',
          monster.kind,
        );
      }
    }
  }
  const isSchoolCounter = schoolMult > 1.0;

  const bossMult =
    (monster.isBoss || monster.isMiniBoss || monster.isElite) && state.bossDamageBonus > 0
      ? 1 + Math.min(MAX_BOSS_DAMAGE_BONUS, state.bossDamageBonus)
      : 1;
  const superconductMult =
    (monster.superconductTurns ?? 0) > 0
      ? hasRunRelic(state, 'relic_storm_coil')
        ? 1.4
        : 1.25
      : 1;
  const arcaneVulnMult = (monster.arcaneVulnTurns ?? 0) > 0 ? 1.3 : 1;
  const isBreakBonus = (monster.bossStunnedTurns ?? 0) > 0;
  const titanBreakBonus = getSetCount(state, 'titan_breaker') >= 4 ? 0.25 : 0;
  const breakStunMult = isBreakBonus
    ? (hasRunRelic(state, 'relic_breaker_hammer') ? 2.05 : 1.75) + titanBreakBonus
    : 1;
  const treantFireVulnMult =
    monster.kind === 'thorn_treant' && (monster.burnTurns > 0 || Boolean(opts.isFireDamage))
      ? 1.6
      : 1;
  const fireTier = state.ballTiers?.fire ?? 1;
  const fireBurnAuraMult =
    monster.burnTurns > 0 && fireTier >= 2 ? (fireTier >= 3 ? 1.25 : 1.15) : 1;
  // v7.1: conditional pet passives so the dragon / owl / slime match the fox's flat +14% ATK
  const petTargetMult =
    state.activePetId === 'ice_dragon' && monster.frozenTurns > 0
      ? 1.14
      : state.activePetId === 'thunder_owl' && monster.row <= 2
        ? 1.14
        : state.activePetId === 'gold_slime' && (state.heroShield ?? 0) > 0
          ? 1.12
          : 1;
  const iceTier = state.ballTiers?.ice ?? 1;
  const iceControlAuraMult =
    (monster.frozenTurns > 0 || isBreakBonus) && iceTier >= 2 ? (iceTier >= 3 ? 1.3 : 1.18) : 1;

  // v7.2 elite affixes: iron hide (non-crit -30%), phalanx aura (allies next to a phalanx elite -20%)
  const ironHideMult =
    monster.affixes?.includes('iron_hide') && !opts.isCrit && !opts.isFlankCrit && !opts.fromUltimate
      ? 0.7
      : 1;
  const phalanxMult = livingMonsters.some(
    (m) => m !== monster && m.hp > 0 && m.affixes?.includes('phalanx') && isWithinTileRadius(m, monster, 1),
  )
    ? 0.8
    : 1;

  // v7.2: gear element/mechanic bonuses by damage source, and the tide-caller staff on ultimates
  const gearSourceMult = computeGearSourceMult(state, opts);

  const damage = Math.max(
    1,
    Math.round(
      rawDamage *
        bossMult *
        gearSourceMult *
        ironHideMult *
        phalanxMult *
        petTargetMult *
        computeRunRelicTargetMult(state, monster) *
        // v7.1: target-side vulnerability/aura multipliers still multiply, but as a group they are
        // capped so rare full stacks can't explode (school × vuln × arcane × treant × auras ≤ 3.0)
        Math.min(
          MAX_TARGET_VULN_MULT,
          schoolMult *
            // superconduct and break-stun are both "vulnerable" windows: take the stronger, don't stack
            Math.max(superconductMult, breakStunMult) *
            arcaneVulnMult *
            treantFireVulnMult *
            fireBurnAuraMult *
            iceControlAuraMult,
        ),
    ),
  );
  return { damage, isSchoolCounter, isBreakBonus };
}

export function damageMonster(
  state: CombatRunState,
  monster: MonsterEntity,
  rawDamage: number,
  opts: DamageOptions = {},
): void {
  if (monster.hp <= 0) return;

  monster.hitThisTurn = true;
  const center = gridCellCenter(monster.col, monster.row, monster.gridW, monster.gridH);

  // Elite affix aegis_shield absorbs the first non-ultimate hit
  if (monster.divineShield && !opts.fromUltimate) {
    monster.divineShield = false;
    state.events.push({
      type: 'affix_triggered',
      monsterId: monster.id,
      affix: 'aegis_shield',
      x: center.x,
      y: center.y,
    });
    triggerTempestCrownShieldBreak(state, monster);
    return;
  }

  // v7.2: mech_wildfire — every non-ultimate, non-DoT hit on a burning enemy extends the burn by a turn (max 4)
  if (
    !opts.isDotTick &&
    state.ownedSkills?.mech_wildfire &&
    monster.burnTurns > 0 &&
    monster.burnTurns < 4 &&
    !opts.fromUltimate
  ) {
    monster.burnTurns += 1;
  }

  if (
    !opts.isDotTick &&
    monster.affixes?.includes('mana_drain') &&
    !opts.fromUltimate &&
    state.manaCharge > 0
  ) {
    state.manaCharge = Math.max(0, state.manaCharge - 2);
  }

  const { damage, isSchoolCounter, isBreakBonus } = computeEffectiveMonsterDamage(
    state,
    monster,
    rawDamage,
    opts,
  );
  const prevMonsterHp = monster.hp;
  const willKill = prevMonsterHp - damage <= 0;

  monster.hp = Math.max(0, prevMonsterHp - damage);
  const positiveHpDealt = Math.max(0, prevMonsterHp - monster.hp);
  if (positiveHpDealt > 0) {
    const sourceKey: DamageSourceKey =
      opts.attributionSource ?? (opts.fromUltimate ? 'mage_ultimate' : 'normal');
    if (opts.meltReactionShare && opts.meltReactionShare > 0 && opts.meltReactionShare < 1) {
      const meltAmt = Math.max(1, Math.round(positiveHpDealt * opts.meltReactionShare));
      const baseAmt = Math.max(0, positiveHpDealt - meltAmt);
      if (baseAmt > 0) {
        recordDamageAttribution(state, sourceKey, baseAmt);
      }
      recordDamageAttribution(state, 'reaction_melt', meltAmt);
    } else {
      recordDamageAttribution(state, sourceKey, positiveHpDealt);
    }
  }

  if (!opts.isDotTick) {
    state.combo += 1;
    if (state.combo > state.maxCombo) {
      state.maxCombo = state.combo;
    }
    state.lastComboHitMs = state.flightElapsedMs;

    // Stackable vampireHealStacks heals 3% max HP per stack every 16 combo hits
    const vampStacks = state.vampireHealStacks ?? (state.vampireComboHeal ? 1 : 0);
    if (vampStacks > 0 && state.combo > 0 && state.combo % 16 === 0 && state.heroHp > 0) {
      const rawHeal = Math.max(1, Math.round(state.heroMaxHp * 0.03 * vampStacks));
      const actualHeal = Math.min(state.heroMaxHp - state.heroHp, rawHeal);
      if (actualHeal > 0) {
        state.heroHp += actualHeal;
        if (getSetCount(state, 'verdant_pact') >= 4) {
          state.verdantThornTurn = true;
        }
        state.events.push({
          type: 'hero_healed',
          amount: actualHeal,
          shieldGained: 0,
        });
      }
    }

    // relic_ring_ouroboros strikes for 110% ATK every 15 combo hits and grants +3 mana (up to 2 mana procs/turn)
    if (
      hasRelicGear(state, 'relic_ring_ouroboros') &&
      state.combo > 0 &&
      state.combo % 15 === 0 &&
      !opts.skipSchoolCounter
    ) {
      if (state.combo <= 30) {
        addManaCharge(state, 3);
      }
      const aliveTarget =
        (monster.hp > 0 ? monster : null) ?? state.monsters.find((m) => m.hp > 0) ?? null;
      if (aliveTarget) {
        const ac = gridCellCenter(
          aliveTarget.col,
          aliveTarget.row,
          aliveTarget.gridW,
          aliveTarget.gridH,
        );
        state.events.push({
          type: 'vfx_lightning',
          chain: [{ x: ac.x, y: BOARD.top }, ac],
        });
        const boltDmg = Math.max(1, Math.round(1.1 * state.baseBallAtk * state.atkMultiplier));
        damageMonster(state, aliveTarget, boltDmg, {
          hitX: ac.x,
          hitY: ac.y,
          skipSchoolCounter: true,
          attributionSource: 'relic_proc',
        });
      }
    }

    // arcane_storm 4pc fires 3 homing missiles once per turn upon reaching 20 combo
    if (
      getSetCount(state, 'arcane_storm') >= 4 &&
      state.combo >= 20 &&
      !state.arcaneStormTriggeredThisTurn
    ) {
      state.arcaneStormTriggeredThisTurn = true;
      const missileDmg = Math.max(1, Math.round(0.85 * state.baseBallAtk * state.atkMultiplier));
      for (let i = 0; i < 3; i += 1) {
        const living = state.monsters
          .filter((cand) => cand.hp > 0)
          .sort((a, b) => {
            const score = (x: MonsterEntity) =>
              (x.isBoss || x.isMiniBoss ? 500 : 0) +
              (x.isElite ? 300 : 0) +
              (x.isRanged && x.actionCd <= 1 ? 350 : x.isRanged ? 220 : 0) +
              (x.isHealer ? 260 : 0) +
              x.row * 25;
            return score(b) - score(a);
          });
        if (living.length === 0) break;
        const target = living[i % living.length]!;
        const tc = gridCellCenter(target.col, target.row, target.gridW, target.gridH);
        state.events.push({
          type: 'vfx_lightning',
          chain: [{ x: state.heroX, y: BOARD.heroY - 30 }, tc],
        });
        damageMonster(state, target, missileDmg, {
          hitX: tc.x,
          hitY: tc.y,
          skipSchoolCounter: true,
          attributionSource: 'relic_proc',
        });
      }
    }
  }

  const hitStopTier: 'light' | 'heavy' | 'boss_kill' =
    willKill && (monster.isBoss || monster.isMiniBoss)
      ? 'boss_kill'
      : opts.isCrit || opts.isFlankCrit || opts.heavyHit || isSchoolCounter || isBreakBonus
        ? 'heavy'
        : 'light';

  state.events.push({
    type: 'monster_damaged',
    monsterId: monster.id,
    x: opts.hitX ?? center.x,
    y: opts.hitY ?? center.y,
    dirX: opts.dirX ?? 0,
    dirY: opts.dirY ?? -1,
    damage,
    isCrit: Boolean(opts.isCrit),
    isShieldBlocked: Boolean(opts.isShieldBlocked),
    isFlankCrit: Boolean(opts.isFlankCrit),
    isStoneReduced: Boolean(opts.isStoneReduced),
    isSchoolCounter,
    isBreakBonus,
    hitStopTier,
    combo: state.combo,
  });

  if (monster.hp <= 0) {
    handleMonsterDeath(state, monster, opts);
  } else {
    // Trigger Boss Phase 2 enrage when HP drops to <= 50% from any damage source
    if (
      monster.isBoss &&
      !monster.phase2Triggered &&
      monster.hp > 0 &&
      monster.hp <= monster.maxHp * 0.5
    ) {
      triggerBossPhase2Enrage(state, monster);
    }

    // Elite affix berserk boosts ATK by 35% and reduces actionCd below 50% HP
    if (
      !monster.berserkTriggered &&
      monster.affixes?.includes('berserk') &&
      monster.hp <= monster.maxHp * 0.5
    ) {
      monster.berserkTriggered = true;
      monster.atk = Math.round(monster.atk * 1.35);
      if (monster.actionPeriod > 0 && monster.actionCd > 1) {
        monster.actionCd = Math.max(1, monster.actionCd - 1);
      }
      state.events.push({
        type: 'affix_triggered',
        monsterId: monster.id,
        affix: 'berserk',
        x: center.x,
        y: center.y,
      });
    }

    if (
      monster.kind === 'magma_beetle' &&
      !monster.berserkTriggered &&
      monster.hp <= monster.maxHp * 0.5
    ) {
      monster.berserkTriggered = true;
      state.events.push({
        type: 'affix_triggered',
        monsterId: monster.id,
        affix: 'berserk',
        x: center.x,
        y: center.y,
      });
    }

    if (monster.blinkReady) {
      tryBlinkVoidAssassin(state, monster);
    }
  }
}

const FIRE_SOURCES = new Set(['fire', 'meteor', 'supernova', 'magma_drill', 'frostfire_orb', 'reaction_melt']);
const FROST_SOURCES = new Set(['ice', 'blizzard', 'frostfire_orb']);
const THUNDER_SOURCES = new Set(['lightning', 'blizzard', 'railgun_pulse', 'reaction_superconduct']);
const PIERCE_SOURCES = new Set(['drill', 'sniper', 'god_lance', 'magma_drill']);

/** v7.2: source-side gear multiplier (new element/pierce/pet affixes, sets, S-relics). */
function computeGearSourceMult(state: CombatRunState, opts: DamageOptions): number {
  const ex = state.gearExtras;
  let add = 0;
  const src = opts.attributionSource;
  if (ex && src) {
    if (FIRE_SOURCES.has(src) || opts.isFireDamage) add += ex.fire;
    if (FROST_SOURCES.has(src)) add += ex.frost;
    if (THUNDER_SOURCES.has(src)) add += ex.thunder;
    if (PIERCE_SOURCES.has(src)) add += ex.pierce;
    if (src === 'companion_pet') add += ex.pet;
  } else if (ex && opts.isFireDamage) {
    add += ex.fire;
  }
  let mult = 1 + add;
  if (opts.fromUltimate && hasRelicGear(state, 'relic_staff_tidecaller')) mult *= 1.15;
  return mult;
}

function nearestLiveMonster(state: CombatRunState, x: number, y: number): MonsterEntity | null {
  let best: MonsterEntity | null = null;
  let bestDist = Infinity;
  for (const m of state.monsters) {
    if (m.hp <= 0) continue;
    const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
    const d = Math.hypot(mc.x - x, mc.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = m;
    }
  }
  return best;
}

/** v7.2: on-kill effects of the mechanic skill cards (proc damage never chains into more procs). */
let mechanicProcDepth = 0;
function applyMechanicKillHooks(
  state: CombatRunState,
  dead: MonsterEntity,
  center: { x: number; y: number },
): void {
  const owned = state.ownedSkills ?? {};
  if (mechanicProcDepth > 0) return;
  const unitAtk = state.baseBallAtk * state.atkMultiplier;
  mechanicProcDepth += 1;
  try {
    // v7.2 mage ★5 on-kill passives
    if ((state.mageStars ?? 1) >= 5) {
      if (state.activeMageId === 'tide_siren' && dead.frozenTurns > 0 && state.heroHp > 0) {
        const heal = Math.min(state.heroMaxHp - state.heroHp, Math.round(state.heroMaxHp * 0.03));
        if (heal > 0) {
          state.heroHp += heal;
          if (getSetCount(state, 'verdant_pact') >= 4) {
            state.verdantThornTurn = true;
          }
          state.events.push({ type: 'hero_healed', amount: heal, shieldGained: 0 });
        }
      }
      if (state.activeMageId === 'bone_necromancer') {
        const live = state.monsters.filter((m) => m.hp > 0);
        if (live.length > 0) {
          const t = live[pureHash(state.seed, state.monstersKilled, 919) % live.length]!;
          damageMonster(state, t, Math.max(1, Math.round(unitAtk * 0.85)), {
            attributionSource: 'relic_proc',
          });
        }
        if (state.heroHp > 0 && state.heroHp < state.heroMaxHp) {
          const heal = Math.min(
            state.heroMaxHp - state.heroHp,
            Math.max(1, Math.round(state.heroMaxHp * 0.02)),
          );
          if (heal > 0) {
            state.heroHp += heal;
            if (getSetCount(state, 'verdant_pact') >= 4) {
              state.verdantThornTurn = true;
            }
            state.events.push({ type: 'hero_healed', amount: heal, shieldGained: 0 });
          }
        }
      }
    }
    if (owned.mech_pyre_feast && dead.burnTurns > 0) {
      addManaCharge(state, 4, false);
    }
    if (owned.mech_shatter && dead.frozenTurns > 0) {
      const dmg = Math.max(1, Math.round(unitAtk * 0.6));
      state.events.push({ type: 'vfx_explosion', x: center.x, y: center.y, radius: 100, color: 0x7dd3fc });
      for (const m of state.monsters.filter((t) => t.hp > 0 && isWithinTileRadius(dead, t, 1))) {
        damageMonster(state, m, dmg, { isAoE: true, attributionSource: 'relic_proc' });
      }
    }
    if (owned.mech_overload_chain && ((dead.paralyzedTurns ?? 0) > 0 || (dead.superconductTurns ?? 0) > 0)) {
      const target = nearestLiveMonster(state, center.x, center.y);
      if (target) damageMonster(state, target, Math.max(1, Math.round(unitAtk * 0.8)), { attributionSource: 'relic_proc' });
    }
    if (owned.mech_shrapnel) {
      const live = state.monsters.filter((m) => m.hp > 0);
      if (live.length > 0) {
        const target = live[pureHash(state.seed, state.monstersKilled, 733) % live.length]!;
        damageMonster(state, target, Math.max(1, Math.round(unitAtk * 0.45)), { attributionSource: 'relic_proc' });
      }
    }
  } finally {
    mechanicProcDepth -= 1;
  }
}

function handleMonsterDeath(
  state: CombatRunState,
  dead: MonsterEntity,
  opts?: DamageOptions,
): void {
  const idx = state.monsters.indexOf(dead);
  if (idx !== -1) {
    state.monsters.splice(idx, 1);
  } else {
    return;
  }

  const center = gridCellCenter(dead.col, dead.row, dead.gridW, dead.gridH);
  state.monstersKilled += 1;

  const mageKillManaAdd =
    (state.activeMageId === 'arcane_apprentice' && (state.mageStars ?? 1) >= 4 ? 2 : 0) +
    (state.activeMageId === 'bone_necromancer' ? 1 : 0);
  const baseManaDelta =
    (dead.isBoss
      ? 18
      : dead.isMiniBoss
        ? 10
        : dead.isSpawnedMinion
          ? 1
          : (state.waveKillChargeCount ?? 0) < FULL_CHARGE_KILLS_PER_WAVE
            ? 4
            : 2) +
    (state.manaOnKillBonus || 0) +
    mageKillManaAdd;
  // Kills dealt by the ultimate itself don't refund charge (prevents ult chaining)
  if (!opts?.fromUltimate && opts?.attributionSource !== 'mage_ultimate') {
    addManaCharge(state, baseManaDelta);
  }
  if (!dead.isBoss && !dead.isMiniBoss && !dead.isSpawnedMinion) {
    state.waveKillChargeCount = (state.waveKillChargeCount ?? 0) + 1;
  }

  state.events.push({
    type: 'monster_died',
    monsterId: dead.id,
    x: center.x,
    y: center.y,
    isBoss: dead.isBoss || dead.isMiniBoss,
    color: MONSTER_META[dead.kind].tintColor,
  });

  grantMonsterLootAndXp(state, dead);

  // Drop unowned run relics under per-run cap (3 campaign/bounty, 6 endless), max 1 drop per wave:
  // - Mini-Boss (all modes) and Endless Boss guarantee a drop when under cap.
  // - Regular elites use relaxed drop rates + a 3-wave cooldown so battles aren't spammed with modals.
  // - Campaign/Bounty final wave skips combat relic drops since the run ends immediately on clear.
  const allowRelicDrops =
    state.mode === 'endless_tower' || state.mode === 'daily_bounty' || state.chapterId >= 2;
  const isFinalNonEndlessWave =
    state.mode !== 'endless_tower' && state.wave >= state.maxWaves;
  const alreadyDroppedThisWave = state.lastRelicDropWave === state.wave;
  const underRelicCap = getRunRelicSlotCount(state) < getRunRelicCap(state);

  if (
    allowRelicDrops &&
    !isFinalNonEndlessWave &&
    !alreadyDroppedThisWave &&
    underRelicCap &&
    (dead.isBoss || dead.isMiniBoss || dead.isElite)
  ) {
    const isEndless = state.mode === 'endless_tower';
    const isGuaranteedBossDrop = dead.isMiniBoss || (dead.isBoss && isEndless);
    const wavesSinceLastDrop =
      typeof state.lastRelicDropWave === 'number'
        ? state.wave - state.lastRelicDropWave
        : Number.POSITIVE_INFINITY;
    const eliteEligible =
      Boolean(dead.isElite) &&
      !dead.isBoss &&
      !dead.isMiniBoss &&
      wavesSinceLastDrop >= ELITE_RELIC_DROP_COOLDOWN_WAVES;
    const eliteRelicChance = isEndless
      ? getSetCount(state, 'fortune_seeker') >= 4
        ? 0.4
        : state.activePetId === 'gold_slime' && state.petLevel >= 10
          ? 0.24
          : 0.14
      : getSetCount(state, 'fortune_seeker') >= 4
        ? 0.6
        : state.activePetId === 'gold_slime' && state.petLevel >= 10
          ? 0.35
          : 0.22;
    const rollDeterministic =
      (pureHash(state.seed, state.monstersKilled, state.wave) % 1000) / 1000;
    if (isGuaranteedBossDrop || (eliteEligible && rollDeterministic < eliteRelicChance)) {
      if (offerRunRelicChoice(state, state.monstersKilled, dead.isBoss)) {
        state.lastRelicDropWave = state.wave;
      }
    }
  }

  // shadow_stalker 4pc boosts active ball damage by +22% and heals 4% max HP on ranged/elite/boss kill
  if (
    getSetCount(state, 'shadow_stalker') >= 4 &&
    (dead.isRanged || dead.isElite || dead.isMiniBoss || dead.isBoss)
  ) {
    for (const b of state.balls) {
      if (b.active && !b.returning) {
        b.damage = Math.max(1, Math.round(b.damage * 1.22));
      }
    }
    if (state.heroHp > 0 && state.heroHp < state.heroMaxHp) {
      const stalkHeal = Math.min(
        state.heroMaxHp - state.heroHp,
        Math.max(1, Math.round(state.heroMaxHp * 0.04)),
      );
      if (stalkHeal > 0) {
        state.heroHp += stalkHeal;
        if (getSetCount(state, 'verdant_pact') >= 4) {
          state.verdantThornTurn = true;
        }
        state.events.push({
          type: 'hero_healed',
          amount: stalkHeal,
          shieldGained: 0,
        });
      }
    }
  }

  // v7.2: mechanic skill cards with on-kill effects
  applyMechanicKillHooks(state, dead, center);

  // v7.2: kill-heal affix and the bonelord robe
  if (state.heroHp > 0 && state.heroHp < state.heroMaxHp) {
    let healRatio = state.gearExtras?.killHeal ?? 0;
    if ((dead.isElite || dead.isMiniBoss || dead.isBoss) && hasRelicGear(state, 'relic_robe_bonelord')) {
      healRatio += 0.08;
    }
    const heal = Math.min(state.heroMaxHp - state.heroHp, Math.round(state.heroMaxHp * healRatio));
    if (heal > 0) {
      state.heroHp += heal;
      if (getSetCount(state, 'verdant_pact') >= 4) {
        state.verdantThornTurn = true;
      }
      state.events.push({ type: 'hero_healed', amount: heal, shieldGained: 0 });
    }
  }

  // v7.2: relic_frost_heart — killing a frozen enemy refunds 6 ult charge
  if (hasRunRelic(state, 'relic_frost_heart') && dead.frozenTurns > 0) {
    addManaCharge(state, 6, false);
  }

  // relic_vampire_fang heals 6% max HP on elite/boss kill or every 6 normal monster kills
  if (hasRunRelic(state, 'relic_vampire_fang') && state.heroHp > 0) {
    let triggerVamp = Boolean(dead.isElite || dead.isMiniBoss || dead.isBoss);
    if (!triggerVamp) {
      state.killsTowardVampireFang = (state.killsTowardVampireFang ?? 0) + 1;
      if (state.killsTowardVampireFang >= 6) {
        state.killsTowardVampireFang = 0;
        triggerVamp = true;
      }
    }
    if (triggerVamp && state.heroHp < state.heroMaxHp) {
      const vampHeal = Math.min(
        state.heroMaxHp - state.heroHp,
        Math.max(1, Math.round(state.heroMaxHp * 0.06)),
      );
      if (vampHeal > 0) {
        state.heroHp += vampHeal;
        if (getSetCount(state, 'verdant_pact') >= 4) {
          state.verdantThornTurn = true;
        }
        state.events.push({
          type: 'hero_healed',
          amount: vampHeal,
          shieldGained: 0,
        });
      }
    }
  }

  // frost_archmage ★3 shatters frozen enemies on death for 95% ATK AoE and +1 mana
  if (
    state.activeMageId === 'frost_archmage' &&
    state.mageStars >= 3 &&
    dead.frozenTurns > 0
  ) {
    addManaCharge(state, 1);
    const shatterDmg = Math.max(1, Math.round(0.95 * state.baseBallAtk * state.atkMultiplier));
    state.events.push({
      type: 'vfx_explosion',
      x: center.x,
      y: center.y,
      radius: 125,
      color: 0x38bdf8,
    });
    const frostNeighbors = state.monsters.filter(
      (m) => m.hp > 0 && isWithinTileRadius(dead, m, 1),
    );
    for (const target of frostNeighbors) {
      damageMonster(state, target, shatterDmg, {
        heavyHit: true,
        isAoE: true,
        attributionSource: 'mage_ultimate',
      });
    }
  }

  // frost_witch_mage ★3 shatters frozen enemies on death for 65% ATK frost-coffin AoE splash
  if (
    state.activeMageId === 'frost_witch_mage' &&
    (state.mageStars ?? 1) >= 3 &&
    dead.frozenTurns > 0
  ) {
    const coffinDmg = Math.max(1, Math.round(0.65 * state.baseBallAtk * state.atkMultiplier));
    state.events.push({
      type: 'vfx_explosion',
      x: center.x,
      y: center.y,
      radius: 115,
      color: 0x93c5fd,
    });
    const frostNeighbors = state.monsters.filter(
      (m) => m.hp > 0 && isWithinTileRadius(dead, m, 1),
    );
    for (const target of frostNeighbors) {
      damageMonster(state, target, coffinDmg, {
        heavyHit: true,
        isAoE: true,
        attributionSource: 'ice',
      });
    }
  }

  // relic_ember_tinder detonates burning enemies for 80% ATK AoE and spreads burn to the nearest survivor
  if (hasRunRelic(state, 'relic_ember_tinder') && dead.burnTurns > 0) {
    const tinderDmg = Math.max(1, Math.round(0.8 * state.baseBallAtk * state.atkMultiplier));
    state.events.push({
      type: 'vfx_explosion',
      x: center.x,
      y: center.y,
      radius: 115,
      color: 0xf97316,
    });
    const burnNeighbors = state.monsters.filter(
      (m) => m.hp > 0 && isWithinTileRadius(dead, m, 1),
    );
    for (const target of burnNeighbors) {
      damageMonster(state, target, tinderDmg, {
        heavyHit: true,
        isFireDamage: true,
        isAoE: true,
        attributionSource: 'relic_proc',
      });
    }
    let nearest: MonsterEntity | null = null;
    let bestDist = Infinity;
    for (const m of state.monsters) {
      if (m.hp <= 0) continue;
      const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
      const d = Math.hypot(mc.x - center.x, mc.y - center.y);
      if (d < bestDist) {
        bestDist = d;
        nearest = m;
      }
    }
    if (nearest) {
      nearest.burnTurns = Math.max(nearest.burnTurns, Math.max(1, dead.burnTurns));
      nearest.burnTickDmg = Math.max(
        nearest.burnTickDmg,
        dead.burnTickDmg || Math.round(0.45 * state.baseBallAtk * state.atkMultiplier),
      );
    }
  }

  // Elite affix split_brood spawns up to 2 mini-slimes on free adjacent cells upon death
  if (dead.affixes?.includes('split_brood')) {
    state.events.push({
      type: 'affix_triggered',
      monsterId: dead.id,
      affix: 'split_brood',
      x: center.x,
      y: center.y,
    });

    const counters = getCounters(state);
    const neighborOffsets: ReadonlyArray<readonly [number, number]> = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
      [0, 0],
    ];
    let spawnedBrood = 0;
    const maxBroodRow = Math.min(5, BOARD.rows - 2);
    for (const [dc, dr] of neighborOffsets) {
      if (spawnedBrood >= 2) break;
      const nc = dead.col + dc;
      const nr = Math.min(maxBroodRow, Math.max(0, dead.row + dr));
      if (!canOccupyGrid(state.monsters, nc, nr, 1, 1)) continue;
      if (hasOverlappingSolidProp(state.props, nc, nr, 1, 1)) continue;

      const seq = counters.nextMonsterSeq++;
      const broodHp = Math.max(1, Math.round(dead.maxHp * 0.24));
      const broodAtk = Math.max(1, Math.round((dead.atk || 80) * 0.6));
      state.monsters.push({
        id: `m_${state.wave}_${seq}_slime`,
        kind: 'slime',
        name: '分裂幼体',
        isBoss: false,
        isMiniBoss: false,
        col: nc,
        row: nr,
        gridW: 1,
        gridH: 1,
        hp: broodHp,
        maxHp: broodHp,
        atk: broodAtk,
        isRanged: false,
        hasFrontShield: false,
        isHealer: false,
        explodesOnDeath: false,
        actionCd: 0,
        actionPeriod: 0,
        bossSlamCols: null,
        bossTurnCounter: 0,
        frozenTurns: 0,
        burnTurns: 0,
        burnTickDmg: 0,
        prevCol: dead.col,
        prevRow: dead.row,
        spawnStaggerIndex: spawnedBrood,
      });
      spawnedBrood += 1;
    }
  }

  const chapter = getEffectiveChapterConfig(state);
  const pyroBlastRadiusMult = state.activeMageId === 'ember_pyromancer' ? 1.2 : 1.0;

  // Primary sand_scarab spawns a single 35% HP minion on non-AoE death if board population < 10
  if (
    dead.kind === 'sand_scarab' &&
    !dead.isSpawnedMinion &&
    !opts?.isAoE &&
    state.monsters.filter((m) => m.hp > 0).length < 10
  ) {
    const counters = getCounters(state);
    const scarabOffsets: ReadonlyArray<readonly [number, number]> = [
      [0, 0],
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    const maxScarabRow = Math.min(6, BOARD.rows - 2);
    for (const [dc, dr] of scarabOffsets) {
      const nc = dead.col + dc;
      const nr = Math.min(maxScarabRow, Math.max(0, dead.row + dr));
      if (!canOccupyGrid(state.monsters, nc, nr, 1, 1)) continue;
      if (hasOverlappingSolidProp(state.props, nc, nr, 1, 1)) continue;

      const seq = counters.nextMonsterSeq++;
      const minionHp = Math.max(1, Math.round(dead.maxHp * 0.35));
      const minionAtk = Math.max(1, Math.round((dead.atk || 80) * 0.65));
      state.monsters.push({
        id: `m_${state.wave}_${seq}_sand_scarab`,
        kind: 'sand_scarab',
        name: '幼生圣甲虫',
        isBoss: false,
        isMiniBoss: false,
        isSpawnedMinion: true,
        col: nc,
        row: nr,
        gridW: 1,
        gridH: 1,
        hp: minionHp,
        maxHp: minionHp,
        atk: minionAtk,
        isRanged: false,
        hasFrontShield: false,
        isHealer: false,
        explodesOnDeath: false,
        actionCd: 0,
        actionPeriod: 0,
        bossSlamCols: null,
        bossTurnCounter: 0,
        frozenTurns: 0,
        burnTurns: 0,
        burnTickDmg: 0,
        prevCol: dead.col,
        prevRow: dead.row,
        spawnStaggerIndex: 0,
      });
      break;
    }
  }

  if (dead.explodesOnDeath) {
    const blastUnit = Math.max(
      state.baseBallAtk * state.atkMultiplier,
      BASELINE_HERO_ATK * chapter.hpMult,
    );
    const isMagmaBeetle = dead.kind === 'magma_beetle';
    const blastDmg = Math.max(1, Math.round((isMagmaBeetle ? 2.2 : 5.5) * blastUnit));
    const beetleBurnDot = Math.max(1, Math.round(0.55 * state.baseBallAtk * state.atkMultiplier));
    state.events.push({
      type: 'vfx_explosion',
      x: center.x,
      y: center.y,
      radius: Math.round(
        (isMagmaBeetle ? 135 : state.modifierId === 'lava_ember' ? 175 : 145) * pyroBlastRadiusMult,
      ),
      color: 0xf97316,
    });

    const neighbors = state.monsters.filter((m) => m.hp > 0 && isWithinTileRadius(dead, m, 1));
    for (const target of neighbors) {
      if (isMagmaBeetle) {
        target.burnTurns = Math.max(target.burnTurns, 2);
        target.burnTickDmg = Math.max(target.burnTickDmg, beetleBurnDot);
        if (target.frostArmorActive) {
          target.frostArmorActive = false;
        }
      }
      const tc = gridCellCenter(target.col, target.row, target.gridW, target.gridH);
      const dx = tc.x - center.x;
      const dy = tc.y - center.y;
      const dist = Math.hypot(dx, dy) || 1;
      shredBossBreakGauge(state, target, isMagmaBeetle ? 10 : 14, 1, isMagmaBeetle);
      damageMonster(state, target, blastDmg, {
        hitX: tc.x,
        hitY: tc.y,
        dirX: dx / dist,
        dirY: dy / dist,
        heavyHit: true,
        isFireDamage: true,
        isAoE: true,
        skipSchoolCounter: true,
        attributionSource: 'board_prop',
      });
    }
  } else if (state.hasDeathBlast) {
    const novaDmg = Math.round(1.8 * state.baseBallAtk * state.atkMultiplier);
    state.events.push({
      type: 'vfx_explosion',
      x: center.x,
      y: center.y,
      radius: Math.round(120 * pyroBlastRadiusMult),
      color: 0xc084fc,
    });
    const neighbors = state.monsters.filter((m) => m.hp > 0 && isWithinTileRadius(dead, m, 1));
    for (const target of neighbors) {
      damageMonster(state, target, novaDmg, {
        heavyHit: true,
        isAoE: true,
        attributionSource: 'relic_proc',
      });
    }
  }
}

export function detonatePowderKeg(state: CombatRunState, prop: BoardPropEntity): void {
  removePropWithLinkedPartner(state, prop.id);
  const center = gridCellCenter(prop.col, prop.row, 1, 1);
  state.events.push({
    type: 'prop_triggered',
    propId: prop.id,
    kind: 'powder_keg',
    x: center.x,
    y: center.y,
  });

  const pyroRadiusMult = state.activeMageId === 'ember_pyromancer' ? 1.2 : 1.0;
  const pyroDmgMult =
    (state.activeMageId === 'ember_pyromancer' ? 1.25 : 1.0) *
    (getSetCount(state, 'inferno_core') >= 2 ? 1.22 : 1.0);
  const baseRadius = state.modifierId === 'lava_ember' ? 195 : 155;
  state.events.push({
    type: 'vfx_explosion',
    x: center.x,
    y: center.y,
    radius: Math.round(baseRadius * pyroRadiusMult),
    color: 0xf97316,
  });

  const blastDmg = Math.max(
    1,
    Math.round(4.8 * state.baseBallAtk * state.atkMultiplier * pyroDmgMult),
  );
  const burnDot = Math.max(
    1,
    Math.round(0.5 * state.baseBallAtk * state.atkMultiplier * pyroDmgMult),
  );
  const kegBox = { col: prop.col, row: prop.row, gridW: 1 as const, gridH: 1 as const };
  const targets = state.monsters.filter((m) => m.hp > 0 && isWithinTileRadius(kegBox, m, 1));

  for (const target of targets) {
    target.burnTurns = Math.max(target.burnTurns, 2);
    target.burnTickDmg = Math.max(target.burnTickDmg, burnDot);
    shredBossBreakGauge(state, target, 14, 2.0, true);
    const tc = gridCellCenter(target.col, target.row, target.gridW, target.gridH);
    const dx = tc.x - center.x;
    const dy = tc.y - center.y;
    const dist = Math.hypot(dx, dy) || 1;
    damageMonster(state, target, blastDmg, {
      hitX: tc.x,
      hitY: tc.y,
      dirX: dx / dist,
      dirY: dy / dist,
      heavyHit: true,
      isFireDamage: true,
      isAoE: true,
      attributionSource: 'board_prop',
    });
  }

  recordInfernoBlastAndMaybeFissure(state);
}

export function resolveMonsterFootprintProps(
  state: CombatRunState,
  col: number,
  row: number,
  gridW: 1 | 2,
  gridH: 1 | 2,
  marchingMonster?: MonsterEntity,
): void {
  if (!state.props || state.props.length === 0) return;
  const overlapping = state.props.filter((p) =>
    rectsOverlap(col, row, gridW, gridH, p.col, p.row, 1, 1),
  );
  for (const p of overlapping) {
    if (!state.props.includes(p)) continue;
    if (p.kind === 'spike_grate') {
      if (marchingMonster && marchingMonster.hp > 0) {
        const c = gridCellCenter(p.col, p.row, 1, 1);
        state.events.push({
          type: 'prop_triggered',
          propId: p.id,
          kind: 'spike_grate',
          x: c.x,
          y: c.y,
        });
        shredBossBreakGauge(state, marchingMonster, 14, 1);
        const spikeDmg = Math.max(1, Math.round(2.6 * state.baseBallAtk * state.atkMultiplier));
        damageMonster(state, marchingMonster, spikeDmg, {
          hitX: c.x,
          hitY: c.y,
          dirX: 0,
          dirY: -1,
          heavyHit: true,
          skipSchoolCounter: true,
          attributionSource: 'board_prop',
        });
      }
      continue;
    }
    if (isPassThroughProp(p.kind) && p.kind !== 'portal_in' && p.kind !== 'portal_out') {
      continue;
    }
    if (p.kind === 'powder_keg') {
      detonatePowderKeg(state, p);
    } else {
      const c = gridCellCenter(p.col, p.row, 1, 1);
      state.events.push({
        type: 'prop_triggered',
        propId: p.id,
        kind: p.kind,
        x: c.x,
        y: c.y,
      });
      removePropWithLinkedPartner(state, p.id);
    }
  }
}

export function resolvePropCollision(
  state: CombatRunState,
  ball: SimBall,
  prop: BoardPropEntity,
  spawnedClones: SimBall[],
  hitNy: number,
): void {
  const counters = getCounters(state);
  if (hasRunRelic(state, 'relic_prism_core')) {
    ball.hasPropCrit = true;
  }
  trySpawnChainBloomMiniBall(state, ball, spawnedClones);

  if (prop.kind === 'powder_keg') {
    detonatePowderKeg(state, prop);
    return;
  }

  const center = gridCellCenter(prop.col, prop.row, 1, 1);
  state.events.push({
    type: 'prop_triggered',
    propId: prop.id,
    kind: prop.kind,
    x: center.x,
    y: center.y,
  });

  if (prop.kind === 'prism_bumper') {
    const prevPrismHits = ball.prismHits ?? 0;
    ball.prismHits = prevPrismHits + 1;
    if (prevPrismHits < MAX_PRISM_DAMAGE_HITS) {
      const initialVolleyDmg = Math.max(1, Math.round(state.baseBallAtk * state.atkMultiplier));
      const maxSafeDmg = Math.max(ball.damage, initialVolleyDmg * 12);
      const prismMult =
        state.activeMageId === 'void_chronomancer'
          ? state.mageStars >= 2
            ? 2.0
            : 1.5
          : 1.22;
      ball.damage = Math.min(maxSafeDmg, Math.max(1, Math.round(ball.damage * prismMult)));
    } else if (hitNy >= -0.2) {
      const speed = Math.hypot(ball.vx, ball.vy) || BALL_SPEED;
      ball.vy = Math.max(260, Math.abs(ball.vy));
      const len = Math.hypot(ball.vx, ball.vy) || 1;
      ball.vx = (ball.vx / len) * speed;
      ball.vy = (ball.vy / len) * speed;
    }
    return;
  }

  if (prop.kind === 'heal_crystal') {
    const rawHeal = Math.max(1, Math.round(state.heroMaxHp * 0.04));
    const actualHeal = Math.min(Math.max(0, state.heroMaxHp - state.heroHp), rawHeal);
    const overflowShield = Math.max(0, rawHeal - actualHeal);
    const prevShield = state.heroShield;
    state.heroHp += actualHeal;
    if (overflowShield > 0) {
      state.heroShield = Math.min(Math.floor(state.heroMaxHp * MAX_SHIELD_RATIO), state.heroShield + overflowShield);
    }
    if ((actualHeal > 0 || state.heroShield > prevShield) && getSetCount(state, 'verdant_pact') >= 4) {
      state.verdantThornTurn = true;
    }
    state.events.push({
      type: 'hero_healed',
      amount: actualHeal,
      shieldGained: overflowShield,
    });
    addManaCharge(state, 4);

    prop.hp -= 1;
    if (prop.hp <= 0) {
      removePropWithLinkedPartner(state, prop.id);
    }
    return;
  }

  if (prop.kind === 'stone_pillar') {
    prop.hp -= 1;
    if (prop.hp <= 0) {
      removePropWithLinkedPartner(state, prop.id);
      addManaCharge(state, 5);

      const effectiveChap =
        state.mode === 'endless_tower'
          ? Math.max(1, Math.ceil(state.wave / 2))
          : Math.max(1, state.chapterId);
      const goldMult = Math.max(0.1, state.goldDropMultiplier || 1);
      const goldValue = Math.max(1, Math.round((15 + effectiveChap * 3) * goldMult));
      const drop: WorldLootDrop = {
        id: counters.nextLootId++,
        kind: 'gold_coin',
        spawnX: center.x,
        spawnY: center.y,
        value: goldValue,
        staggerIndex: 0,
      };
      state.goldCollected += goldValue;
      state.events.push({ type: 'loot_spawned', drops: [drop] });
    }
    return;
  }

  if (prop.kind === 'ice_wall') {
    ball.tempFrostEnchant = true;
    prop.hp -= 1;
    if (prop.hp <= 0) {
      removePropWithLinkedPartner(state, prop.id);
    }
    return;
  }

  if (prop.kind === 'blood_altar') {
    let lowest: MonsterEntity | null = null;
    for (const m of state.monsters) {
      if (m.hp <= 0) continue;
      if (!lowest || m.hp < lowest.hp || (m.hp === lowest.hp && m.row > lowest.row)) {
        lowest = m;
      }
    }
    if (lowest) {
      const mc = gridCellCenter(lowest.col, lowest.row, lowest.gridW, lowest.gridH);
      state.events.push({
        type: 'vfx_lightning',
        chain: [center, mc],
      });
      shredBossBreakGauge(state, lowest, 8, 1);
      const zapDmg = Math.max(1, Math.round(1.65 * state.baseBallAtk * state.atkMultiplier));
      damageMonster(state, lowest, applyFrostCrownIfFrozen(state, lowest, zapDmg), {
        hitX: mc.x,
        hitY: mc.y,
        skipSchoolCounter: true,
        attributionSource: 'board_prop',
      });
    }

    if (state.heroHp > 0) {
      const rawHeal = Math.max(1, Math.round(state.heroMaxHp * 0.02));
      const actualHeal = Math.min(Math.max(0, state.heroMaxHp - state.heroHp), rawHeal);
      const overflowShield = Math.max(0, rawHeal - actualHeal);
      const prevShield = state.heroShield;
      state.heroHp += actualHeal;
      if (overflowShield > 0) {
        state.heroShield = Math.min(Math.floor(state.heroMaxHp * MAX_SHIELD_RATIO), state.heroShield + overflowShield);
      }
      if ((actualHeal > 0 || state.heroShield > prevShield) && getSetCount(state, 'verdant_pact') >= 4) {
        state.verdantThornTurn = true;
      }
      state.events.push({
        type: 'hero_healed',
        amount: actualHeal,
        shieldGained: overflowShield,
      });
    }

    prop.hp -= 1;
    if (prop.hp <= 0) {
      removePropWithLinkedPartner(state, prop.id);
    }
    return;
  }

  if (prop.kind === 'star_mirror') {
    state.events.push({
      type: 'vfx_laser',
      x1: BOARD.left,
      y1: center.y,
      x2: BOARD.right,
      y2: center.y,
      isHorizontal: true,
    });
    const rowTargets = state.monsters.filter(
      (m) => m.hp > 0 && m.row <= prop.row && m.row + m.gridH - 1 >= prop.row,
    );
    const beamDmg = Math.max(1, Math.round(1.15 * state.baseBallAtk * state.atkMultiplier));
    for (const target of rowTargets) {
      const sentinelMult = target.kind === 'astral_sentinel' ? 1.6 : 1;
      shredBossBreakGauge(state, target, 6, 1, true);
      damageMonster(
        state,
        target,
        applyFrostCrownIfFrozen(state, target, Math.max(1, Math.round(beamDmg * sentinelMult))),
        {
          dirX: 1,
          dirY: 0,
          skipSchoolCounter: true,
          attributionSource: 'board_prop',
        },
      );
    }
    prop.hp -= 1;
    if (prop.hp <= 0) {
      removePropWithLinkedPartner(state, prop.id);
    }
    return;
  }

  if (prop.kind === 'tide_geyser') {
    const colTargets = state.monsters
      .filter((m) => m.hp > 0 && m.col <= prop.col && m.col + m.gridW - 1 >= prop.col)
      .sort((a, b) => a.row - b.row);
    const geyserDmg = Math.max(1, Math.round(0.95 * state.baseBallAtk * state.atkMultiplier));
    for (const target of colTargets) {
      if (!target.isBoss && !target.isMiniBoss && target.row > 0) {
        if (
          canOccupyGrid(
            state.monsters,
            target.col,
            target.row - 1,
            target.gridW,
            target.gridH,
            target.id,
          ) &&
          !hasOverlappingSolidProp(
            state.props,
            target.col,
            target.row - 1,
            target.gridW,
            target.gridH,
            true,
          )
        ) {
          target.prevCol = target.col;
          target.prevRow = target.row;
          target.row -= 1;
          resolveMonsterFootprintProps(
            state,
            target.col,
            target.row,
            target.gridW,
            target.gridH,
            target,
          );
        }
      }
      if (target.hp > 0) {
        shredBossBreakGauge(state, target, 6, 1);
        damageMonster(state, target, applyFrostCrownIfFrozen(state, target, geyserDmg), {
          dirX: 0,
          dirY: -1,
          skipSchoolCounter: true,
          attributionSource: 'board_prop',
        });
      }
    }
    prop.hp -= 1;
    if (prop.hp <= 0) {
      removePropWithLinkedPartner(state, prop.id);
    }
    return;
  }

  if (prop.kind === 'tesla_coil') {
    const nearestTwo = state.monsters
      .filter((m) => m.hp > 0)
      .map((m) => {
        const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
        return { m, mc, dist: Math.hypot(mc.x - center.x, mc.y - center.y) };
      })
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 2);
    if (nearestTwo.length > 0) {
      const chain: Vec2[] = [center];
      const coilDmg = Math.max(1, Math.round(0.95 * state.baseBallAtk * state.atkMultiplier));
      for (const item of nearestTwo) {
        if (item.m.hp <= 0) continue;
        chain.push(item.mc);
        let targetDmg = coilDmg;
        if (item.m.divineShield) {
          item.m.divineShield = false;
          targetDmg = Math.round(targetDmg * 1.5);
          triggerTempestCrownShieldBreak(state, item.m);
        }
        shredBossBreakGauge(state, item.m, 6, 1);
        item.m.paralyzedTurns = Math.max(item.m.paralyzedTurns ?? 0, 2);
        damageMonster(state, item.m, applyFrostCrownIfFrozen(state, item.m, targetDmg), {
          hitX: item.mc.x,
          hitY: item.mc.y,
          skipSchoolCounter: true,
          attributionSource: 'board_prop',
        });
        if (item.m.hp > 0 && item.m.kind === 'clockwork_automaton') {
          emitClockworkOverloadArc(state, item.m);
        }
      }
      state.events.push({ type: 'vfx_lightning', chain });
    }
    prop.hp -= 1;
    if (prop.hp <= 0) {
      removePropWithLinkedPartner(state, prop.id);
    }
  }
}

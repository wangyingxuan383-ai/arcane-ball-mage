import { SKILL_UPGRADES } from '../catalog';
import {
  BOARD,
  type BallKind,
  type CombatRunState,
  type MageHeroId,
  type MonsterEntity,
  type SkillSchoolTag,
  type RunRelicId,
  type SkillUpgradeDef,
} from '../contracts';
import { MAGE_HERO_META } from '../mageArsenalCatalog';
import {
  applyFreezeToMonster,
  damageMonster,
  detonatePowderKeg,
  resolveMonsterFootprintProps,
  shredBossBreakGauge,
} from './damageAndMonsters';
import { enterEnemyMarchPhase } from './enemyPhaseAndThreat';
import {
  BALL_SPEED,
  DEFAULT_LAUNCH_INTERVAL_MS,
  LAUNCH_ORIGIN_OFFSET_Y,
  buildDeterministicArcaneEvent,
  canOccupyGrid,
  checkAndTriggerSecondWind,
  enterBossDeathClimax,
  getCounters,
  getRunRelicCap,
  getRunRelicSlotCount,
  getSetCount,
  offerRunRelicChoice,
  applyRunRelicGrant,
  hasOverlappingSolidProp,
  hasRelicGear,
  hasRunRelic,
  nextRandom,
  pureHash,
  MAX_SHIELD_RATIO,
  BOSS_DAMAGE_OFFER_THRESHOLD,
} from './engineTypesAndState';
import {
  enterAimingPhase,
  spawnBoardPropDeterministic,
  spawnPortalPairDeterministic,
} from './propsAndWaves';

export { buildDeterministicArcaneEvent };

/** Base special ball kinds converted from normal balls and leveled Lv.1->Lv.3. */
const BASE_CONVERTIBLE_SPECIAL_BALLS: ReadonlySet<BallKind> = new Set([
  'lightning',
  'fire',
  'ice',
  'split',
  'laser_h',
  'laser_v',
  'drill',
  'blackhole',
  'sniper',
]);
/** Extra-ball cards stop being offered once the deck has grown this many balls over its starting size. */
const MAX_EXTRA_BALL_DECK_GROWTH = 6;
/** Big multi-ball cards can only be picked once per run. */
const ONCE_PER_RUN_SKILL_IDS: ReadonlySet<string> = new Set(['extra_volley', 'triple_volley']);
/** Max-HP cards are limited so HP doesn't snowball. */
const MAX_HP_SKILL_IDS: ReadonlySet<string> = new Set(['vital_surge', 'frost_glacier_wall']);
const MAX_HP_SKILL_PICK_LIMIT = 2;
/** Vampire combo-heal stacks are capped (skill roll + workshop events share this). */
const MAX_VAMPIRE_HEAL_STACKS = 2;
/** Evade charges are capped from every source. */
const MAX_EVADE_CHARGES = 3;

/** Adds evade charges up to MAX_EVADE_CHARGES (never removes charges already above the cap). */
function grantCappedEvadeCharges(state: CombatRunState, amount: number): void {
  const prev = state.evadeCharges ?? 0;
  state.evadeCharges = Math.max(prev, Math.min(MAX_EVADE_CHARGES, prev + amount));
}

function shuffleInPlace<T>(items: T[], state: CombatRunState): void {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRandom(state) * (i + 1));
    const tmp = items[i]!;
    items[i] = items[j]!;
    items[j] = tmp;
  }
}

/** v7.2: build-school weighting for skill drafts (was 1.45, picked skills only). */
const TOP_SCHOOL_WEIGHT = 1.8;

/** v7.2: which skill school each special ball feeds, so starter balls steer the draft too. */
const BALL_SCHOOL: Partial<Record<BallKind, SkillSchoolTag>> = {
  ice: 'frost',
  blizzard: 'frost',
  frostfire_orb: 'frost',
  fire: 'fire',
  meteor: 'fire',
  supernova: 'fire',
  magma_drill: 'fire',
  lightning: 'thunder',
  railgun_pulse: 'thunder',
  laser_h: 'thunder',
  laser_v: 'thunder',
  cross_laser: 'thunder',
  split: 'split',
  blackhole: 'split',
  drill: 'pierce',
  sniper: 'pierce',
  god_lance: 'pierce',
};

/** v7.2: the skill school that matches each mage's element (one extra vote for that school). */
const MAGE_SCHOOL_TO_SKILL_SCHOOL: Partial<Record<string, SkillSchoolTag>> = {
  frost_storm: 'frost',
  ember_blast: 'fire',
  shadow_pierce: 'pierce',
  holy_laser: 'thunder',
  astral_gravity: 'split',
};

const SKILL_RARITY_WEIGHT = { common: 1, rare: 0.7, legend: 0.4 } as const;

function skillDraftWeight(s: SkillUpgradeDef, topSchool: SkillSchoolTag | null): number {
  return (s.schoolTag && s.schoolTag === topSchool ? TOP_SCHOOL_WEIGHT : 1.0) * SKILL_RARITY_WEIGHT[s.rarity ?? 'common'];
}

function pickWeightedSkills(
  pool: SkillUpgradeDef[],
  count: number,
  topSchool: SkillSchoolTag | null,
  state: CombatRunState,
): SkillUpgradeDef[] {
  if (pool.length <= count) {
    const copy = [...pool];
    shuffleInPlace(copy, state);
    return copy.slice(0, count);
  }

  const available = [...pool];
  const picked: SkillUpgradeDef[] = [];
  const limit = Math.min(count, available.length);
  for (let k = 0; k < limit; k += 1) {
    let totalWeight = 0;
    for (const item of available) {
      totalWeight += skillDraftWeight(item, topSchool);
    }
    let roll = nextRandom(state) * totalWeight;
    let chosenIdx = available.length - 1;
    for (let i = 0; i < available.length; i += 1) {
      const w = skillDraftWeight(available[i]!, topSchool);
      roll -= w;
      if (roll <= 0) {
        chosenIdx = i;
        break;
      }
    }
    picked.push(available.splice(chosenIdx, 1)[0]!);
  }
  return picked;
}

/** Skill school a deck needs before that school's mechanic cards can show up. */
const MECHANIC_SCHOOL_BALLS: Partial<Record<SkillSchoolTag, readonly BallKind[]>> = {
  frost: ['ice', 'blizzard', 'frostfire_orb'],
  fire: ['fire', 'meteor', 'supernova', 'magma_drill', 'frostfire_orb'],
  thunder: ['lightning', 'blizzard', 'railgun_pulse', 'laser_h', 'laser_v', 'cross_laser'],
};

/**
 * v7.2: mechanic cards join the draft after the first 3 picks (early drafts stay about balls), once
 * each per run, and element cards need a matching ball in the deck so they are never dead picks.
 */
function isMechanicCardOfferable(state: CombatRunState, s: SkillUpgradeDef): boolean {
  if ((state.ownedSkills[s.id] ?? 0) >= 1) return false;
  const picks = Object.values(state.ownedSkills).reduce((a, n) => a + (n ?? 0), 0);
  if (picks < 3) return false;
  const need = s.schoolTag ? MECHANIC_SCHOOL_BALLS[s.schoolTag] : undefined;
  if (need && !need.some((k) => state.ballDeck.includes(k))) return false;
  if (s.id === 'mech_swarm_tactics' && state.ballDeck.filter((k) => k !== 'normal').length < 2) return false;
  return true;
}

export function rollSkillChoices(state: CombatRunState): SkillUpgradeDef[] {
  const schoolCounts: Partial<Record<SkillSchoolTag, number>> = {};
  for (const s of SKILL_UPGRADES) {
    const owned = state.ownedSkills[s.id] ?? 0;
    if (owned > 0 && s.schoolTag) {
      schoolCounts[s.schoolTag] = (schoolCounts[s.schoolTag] ?? 0) + owned;
    }
  }
  // v7.2: special balls in the deck and the mage's element count as half a pick each
  for (const kind of state.ballDeck) {
    const tag = BALL_SCHOOL[kind];
    if (tag) schoolCounts[tag] = (schoolCounts[tag] ?? 0) + 0.5;
  }
  const mageSchool = MAGE_HERO_META[state.activeMageId]?.school;
  // v7.2: the thunder totem shaman steers toward thunder even though its element is frost_storm
  const mageTag =
    state.activeMageId === 'totem_shaman'
      ? 'thunder'
      : mageSchool
        ? MAGE_SCHOOL_TO_SKILL_SCHOOL[mageSchool]
        : undefined;
  if (mageTag) schoolCounts[mageTag] = (schoolCounts[mageTag] ?? 0) + 0.75;
  let topSchool: SkillSchoolTag | null = null;
  let topCount = 0;
  for (const [tag, cnt] of Object.entries(schoolCounts) as Array<[SkillSchoolTag, number]>) {
    if (cnt > topCount) {
      topCount = cnt;
      topSchool = tag;
    }
  }

  const eligibleCombos: SkillUpgradeDef[] = [];
  const regularPool: SkillUpgradeDef[] = [];
  const ballDeckGrowth =
    state.ballDeck.length - (state.startingBallDeckSize ?? state.ballDeck.length);

  for (const s of SKILL_UPGRADES) {
    if (s.isAwakeningCombo) {
      if ((state.ownedSkills[s.id] ?? 0) >= 2) continue;
      if (!s.comboRequires) continue;
      if (!hasComboRequirements(state.ballDeck, s)) continue;
      eligibleCombos.push(s);
      continue;
    }

    if (s.ballGrant && !s.isAwakeningCombo && BASE_CONVERTIBLE_SPECIAL_BALLS.has(s.ballGrant)) {
      const currentTier = state.ballTiers?.[s.ballGrant] ?? (state.ballDeck.includes(s.ballGrant) ? 1 : 0);
      // v7.1: a maxed ball that was consumed by a fusion can be offered again (it re-enters the
      // deck at its kept tier) — fusions needing it were otherwise unreachable for the rest of the run
      if (currentTier >= 3 && state.ballDeck.includes(s.ballGrant)) continue;
    }
    if (s.enableDeathBlast && state.hasDeathBlast) continue;
    if (s.enableTurnShield && ((state.ownedSkills[s.id] ?? 0) >= 1 || (state.turnShieldRatio ?? 0) >= 0.24)) continue;
    if (s.vampireComboHeal && (state.vampireHealStacks ?? 0) >= MAX_VAMPIRE_HEAL_STACKS) continue;
    // v7.1: only pure crit cards hit the crit cap — a ball-granting card with a crit rider stays
    if (s.critAdd && !s.ballGrant && state.critRate >= 0.85) continue;
    if (s.bossDmgAdd && state.bossDamageBonus >= BOSS_DAMAGE_OFFER_THRESHOLD) continue;
    if (s.extraBalls && s.extraBalls > 0 && ballDeckGrowth >= MAX_EXTRA_BALL_DECK_GROWTH) continue;
    if (ONCE_PER_RUN_SKILL_IDS.has(s.id) && (state.ownedSkills[s.id] ?? 0) >= 1) continue;
    if (s.isMechanic && !isMechanicCardOfferable(state, s)) continue;
    if (MAX_HP_SKILL_IDS.has(s.id) && (state.ownedSkills[s.id] ?? 0) >= MAX_HP_SKILL_PICK_LIMIT) continue;
    // v7.1: a pure instant-heal card is a dead pick when the hero is (nearly) full
    if (isPureHealCard(s) && state.heroMaxHp > 0 && state.heroHp >= state.heroMaxHp * 0.9) continue;
    regularPool.push(s);
  }

  shuffleInPlace(eligibleCombos, state);

  // v7.2: a fusion matching the build's top school is always offered; other fusions show up
  // about 65% of the time, and the fusion card lands in a random slot instead of always first
  if (eligibleCombos.length > 0) {
    const matching = eligibleCombos.find((c) => c.schoolTag && c.schoolTag === topSchool);
    const prioritized = matching ?? eligibleCombos[0]!;
    if (matching || nextRandom(state) < 0.65) {
      const rest = [...eligibleCombos.filter((c) => c !== prioritized), ...regularPool];
      const others = pickWeightedSkills(rest, 2, topSchool, state);
      const slot = Math.floor(nextRandom(state) * (others.length + 1));
      others.splice(slot, 0, prioritized);
      return others;
    }
  }

  if (regularPool.length >= 3) {
    return pickWeightedSkills(regularPool, 3, topSchool, state);
  }

  // v7.1: when the filtered pool runs dry, pad ONLY with repeatable flat-damage cards instead of
  // ignoring every cap (which used to offer tier-3 balls, a second death nova, crit past the cap…)
  const picked = pickWeightedSkills(regularPool, regularPool.length, topSchool, state);
  const pickedIds = new Set(picked.map((s) => s.id));
  const repeatableFillers = SKILL_UPGRADES.filter(
    (s) =>
      !s.isAwakeningCombo &&
      !pickedIds.has(s.id) &&
      typeof s.atkMultAdd === 'number' &&
      s.atkMultAdd > 0 &&
      !s.ballGrant &&
      !s.enableDeathBlast &&
      !s.bossDmgAdd &&
      !ONCE_PER_RUN_SKILL_IDS.has(s.id),
  );
  return [...picked, ...pickWeightedSkills(repeatableFillers, 3 - picked.length, topSchool, state)];
}

/** v7.1: alternate ingredients — the railgun accepts either laser orientation. */
const COMBO_REQUIREMENT_ALTERNATES: Partial<Record<string, Partial<Record<BallKind, BallKind[]>>>> = {
  combo_railgun_pulse: { laser_h: ['laser_v'] },
};

/** The two balls a fusion would consume from this deck, or null when it can't be fused. */
function pickComboIngredients(
  deck: readonly BallKind[],
  def: SkillUpgradeDef,
): [BallKind, BallKind] | null {
  if (!def.comboRequires) return null;
  const alts = COMBO_REQUIREMENT_ALTERNATES[def.id] ?? {};
  const pool = [...deck];
  const picked: BallKind[] = [];
  for (const req of def.comboRequires) {
    const options = [req, ...(alts[req] ?? [])];
    const found = options.find((k) => pool.includes(k));
    if (!found) return null;
    pool.splice(pool.indexOf(found), 1);
    picked.push(found);
  }
  return [picked[0]!, picked[1]!];
}

export function hasComboRequirements(deck: readonly BallKind[], def: SkillUpgradeDef): boolean {
  return pickComboIngredients(deck, def) !== null;
}

function resolveComboConsumption(deck: readonly BallKind[], def: SkillUpgradeDef): BallKind[] {
  return pickComboIngredients(deck, def) ?? [...(def.comboRequires ?? [])];
}

function isPureHealCard(s: SkillUpgradeDef): boolean {
  return (
    typeof s.healRatio === 'number' &&
    s.healRatio > 0 &&
    !s.atkMultAdd &&
    !s.ballGrant &&
    !s.extraBalls &&
    !MAX_HP_SKILL_IDS.has(s.id)
  );
}

export function applySkillChoice(state: CombatRunState, skillId: string): boolean {
  const def =
    state.skillChoices.find((s) => s.id === skillId) ??
    SKILL_UPGRADES.find((s) => s.id === skillId);
  if (!def) return false;

  state.ownedSkills[def.id] = (state.ownedSkills[def.id] ?? 0) + 1;

  if (def.isAwakeningCombo && def.comboRequires) {
    const grantCount = def.ballGrant ? 1 : 0;
    let removalsAllowed = Math.max(0, state.ballDeck.length + grantCount - 3);
    for (const reqKind of resolveComboConsumption(state.ballDeck, def)) {
      if (removalsAllowed <= 0) break;
      const idx = state.ballDeck.indexOf(reqKind);
      if (idx !== -1) {
        state.ballDeck.splice(idx, 1);
        removalsAllowed -= 1;
      }
    }
  }

  if (def.ballGrant) {
    if (!def.isAwakeningCombo && BASE_CONVERTIBLE_SPECIAL_BALLS.has(def.ballGrant)) {
      if (!state.ballTiers) state.ballTiers = {};
      const prevTier = state.ballTiers[def.ballGrant] ?? (state.ballDeck.includes(def.ballGrant) ? 1 : 0);
      state.ballTiers[def.ballGrant] = Math.min(3, prevTier + 1);
      const normalIdx = state.ballDeck.indexOf('normal');
      if (normalIdx !== -1) {
        state.ballDeck[normalIdx] = def.ballGrant;
      } else if (!state.ballDeck.includes(def.ballGrant)) {
        state.ballDeck.push(def.ballGrant);
      }
    } else {
      state.ballDeck.push(def.ballGrant);
    }
  }
  if (def.extraBalls && def.extraBalls > 0) {
    for (let i = 0; i < def.extraBalls; i += 1) {
      state.ballDeck.push('normal');
    }
  }
  if (def.atkMultAdd) {
    state.atkMultiplier = Number((state.atkMultiplier + def.atkMultAdd).toFixed(4));
  }
  if (def.critAdd) {
    state.critRate = Math.min(0.95, Number((state.critRate + def.critAdd).toFixed(4)));
  }
  if (def.wallBounceDmgAdd) {
    state.wallBounceBonus = Number((state.wallBounceBonus + def.wallBounceDmgAdd).toFixed(4));
  }
  if (def.bossDmgAdd) {
    state.bossDamageBonus = Number((state.bossDamageBonus + def.bossDmgAdd).toFixed(4));
  }
  if (def.vampireComboHeal) {
    const prevStacks = state.vampireHealStacks ?? (state.vampireComboHeal ? 1 : 0);
    state.vampireComboHeal = true;
    state.vampireHealStacks = prevStacks + 1;
  }
  if (def.manaOnKillAdd) {
    state.manaOnKillBonus = (state.manaOnKillBonus || 0) + def.manaOnKillAdd;
  }

  let totalHealed = 0;
  let shieldGained = 0;
  if (def.maxHpAddRatio) {
    // Scale off run-start max HP so stacked max-HP cards add linearly instead of compounding
    const hpBoost = Math.round((state.baseHeroMaxHp ?? state.heroMaxHp) * def.maxHpAddRatio);
    const prevHp = state.heroHp;
    state.heroMaxHp += hpBoost;
    state.heroHp = Math.min(state.heroMaxHp, state.heroHp + hpBoost);
    totalHealed += Math.max(0, state.heroHp - prevHp);
  }
  if (def.healRatio) {
    const rawHeal = Math.round(state.heroMaxHp * def.healRatio);
    const actualHeal = Math.min(state.heroMaxHp - state.heroHp, rawHeal);
    state.heroHp += actualHeal;
    totalHealed += actualHeal;
  }
  if (def.enableDeathBlast) {
    state.hasDeathBlast = true;
  }
  if (def.enableTurnShield) {
    const prevRatio = state.turnShieldRatio ?? (state.hasTurnShield ? 0.12 : 0);
    state.hasTurnShield = true;
    state.turnShieldRatio = Number((prevRatio + 0.12).toFixed(4));
    const shieldAmt = Math.round(state.heroMaxHp * state.turnShieldRatio);
    const prevShield = state.heroShield;
    state.heroShield = Math.max(state.heroShield, shieldAmt);
    shieldGained = Math.max(0, state.heroShield - prevShield);
  }

  if (totalHealed > 0 || shieldGained > 0) {
    if (getSetCount(state, 'verdant_pact') >= 4) {
      state.verdantThornTurn = true;
    }
    state.events.push({
      type: 'hero_healed',
      amount: totalHealed,
      shieldGained,
    });
  }

  if (state.pendingLevelUps > 0) {
    state.pendingLevelUps -= 1;
  }

  if (state.pendingLevelUps > 0) {
    state.skillChoices = rollSkillChoices(state);
    state.phase = 'skill_picker';
    state.phaseElapsedMs = 0;
    state.phaseDurationMs = 0;
  } else if (state.phase === 'skill_picker') {
    state.skillChoices = [];
    enterAimingPhase(state);
  }
  return true;
}

export function castActiveMageNova(state: CombatRunState): boolean {
  if (state.manaCharge < 100 || (state.phase !== 'aiming' && state.phase !== 'shooting')) {
    return false;
  }

  const isOvercharged = state.manaCharge >= 200;
  const mageId: MageHeroId =
    state.activeMageId && MAGE_HERO_META[state.activeMageId]
      ? state.activeMageId
      : 'arcane_apprentice';
  const meta = MAGE_HERO_META[mageId];
  const starSteps = Math.max(0, (state.mageStars ?? 1) - 1);

  state.manaCharge = isOvercharged && hasRelicGear(state, 'relic_crown_solstice') ? 20 : 0;
  state.chilledBallPenalty = 0;

  // v7.2: S·潮汐咏唱权杖 — every ultimate grants a 20% max HP shield
  if (hasRelicGear(state, 'relic_staff_tidecaller')) {
    const tideShield = Math.max(1, Math.round(state.heroMaxHp * 0.2));
    const prevShield = state.heroShield;
    state.heroShield = Math.min(Math.floor(state.heroMaxHp * MAX_SHIELD_RATIO), state.heroShield + tideShield);
    if (state.heroShield > prevShield && getSetCount(state, 'verdant_pact') >= 4) {
      state.verdantThornTurn = true;
    }
    state.events.push({ type: 'hero_healed', amount: 0, shieldGained: tideShield });
  }

  if (hasRunRelic(state, 'relic_mana_chalice')) {
    const chaliceShield = Math.max(1, Math.round(state.heroMaxHp * 0.12));
    const prevShield = state.heroShield;
    state.heroShield = Math.min(Math.floor(state.heroMaxHp * MAX_SHIELD_RATIO), state.heroShield + chaliceShield);
    if (state.heroShield > prevShield && getSetCount(state, 'verdant_pact') >= 4) {
      state.verdantThornTurn = true;
    }
    state.events.push({
      type: 'hero_healed',
      amount: 0,
      shieldGained: chaliceShield,
    });
  }

  state.events.push({
    type: 'mage_active_nova',
    x: state.heroX,
    y: BOARD.heroY - 36,
  });
  state.events.push({
    type: 'mage_ultimate_cast',
    mageId,
    ultName: meta.ultName,
    isOvercharged,
  });

  // Apply baseline ultimate break shred to all bosses/mini-bosses (45 normal / 75 overcharged).
  // v7.1: late-game break gauges grow +18/chapter, so the ult shreds at least 9% / 15% of the gauge.
  for (const m of state.monsters) {
    if (m.hp > 0 && (m.isBoss || m.isMiniBoss)) {
      const gaugeMax = typeof m.breakMax === 'number' ? m.breakMax : 100;
      const baseBreakShred = isOvercharged
        ? Math.max(75, gaugeMax * 0.15)
        : Math.max(45, gaugeMax * 0.09);
      shredBossBreakGauge(state, m, baseBreakShred, 1);
    }
  }

  const unitAtk = state.baseBallAtk * state.atkMultiplier;
  const counters = getCounters(state);

  switch (mageId) {
    case 'arcane_apprentice': {
      state.events.push({
        type: 'vfx_explosion',
        x: BOARD.width * 0.5,
        y: BOARD.height * 0.44,
        radius: isOvercharged ? 360 : 320,
        color: 0x38bdf8,
      });

      const mult = (isOvercharged ? 4.0 : 2.55) + starSteps * 0.18;
      const novaDmg = Math.max(1, Math.round(mult * unitAtk));
      const hitSnapshot = [...state.monsters];
      for (const m of hitSnapshot) {
        if (m.hp <= 0) continue;
        damageMonster(state, m, novaDmg, {
          dirX: 0,
          dirY: -1,
          heavyHit: true,
          fromUltimate: true,
          isAoE: true,
          attributionSource: 'mage_ultimate',
        });
      }

      const pushSnapshot = [...state.monsters].sort((a, b) => a.row - b.row);
      for (const m of pushSnapshot) {
        if (m.hp <= 0) continue;
        applyFreezeToMonster(state, m, 1, true, false, isOvercharged, 'mage_ultimate');

        if (
          m.hp > 0 &&
          !m.isBoss &&
          !m.isMiniBoss &&
          m.row >= 3 &&
          canOccupyGrid(state.monsters, m.col, m.row - 1, m.gridW, m.gridH, m.id)
        ) {
          m.prevCol = m.col;
          m.prevRow = m.row;
          m.row -= 1;
          resolveMonsterFootprintProps(state, m.col, m.row, m.gridW, m.gridH, m);
        }
      }

      if (isOvercharged) {
        spawnBoardPropDeterministic(state, 'clone_gate', 701, 2, 4, true);
      }
      break;
    }

    case 'frost_archmage': {
      state.events.push({
        type: 'vfx_explosion',
        x: BOARD.width * 0.5,
        y: BOARD.height * 0.42,
        radius: isOvercharged ? 380 : 330,
        color: 0x0ea5e9,
      });

      const mult = (isOvercharged ? 4.75 : 3.35) + starSteps * 0.18;
      const stormDmg = Math.max(1, Math.round(mult * unitAtk));
      const snapshot = [...state.monsters];
      for (const m of snapshot) {
        if (m.hp <= 0) continue;
        damageMonster(state, m, stormDmg, {
          dirX: 0,
          dirY: -1,
          heavyHit: true,
          fromUltimate: true,
          isAoE: true,
          attributionSource: 'mage_ultimate',
        });
      }

      const freezeSnapshot = [...state.monsters];
      const freezeTurns = isOvercharged ? 2 : 1;
      for (const m of freezeSnapshot) {
        if (m.hp <= 0) continue;
        m.superconductTurns = Math.max(m.superconductTurns ?? 0, 2);
        applyFreezeToMonster(state, m, freezeTurns, true, false, isOvercharged, 'mage_ultimate');
      }

      if (isOvercharged) {
        state.overchargeTempLightning = true;
      }
      break;
    }

    case 'ember_pyromancer': {
      const flameWardGain = Math.max(1, Math.round(state.heroMaxHp * 0.16));
      const prevShield = state.heroShield;
      state.heroShield = Math.min(Math.floor(state.heroMaxHp * MAX_SHIELD_RATIO), state.heroShield + flameWardGain);
      if (state.heroShield > prevShield && getSetCount(state, 'verdant_pact') >= 4) {
        state.verdantThornTurn = true;
      }
      state.events.push({
        type: 'hero_healed',
        amount: 0,
        shieldGained: flameWardGain,
      });

      state.events.push({
        type: 'vfx_explosion',
        x: BOARD.width * 0.5,
        y: BOARD.height * 0.42,
        radius: isOvercharged ? 390 : 340,
        color: 0xf97316,
      });

      const activeKegs = state.props.filter((p) => p.kind === 'powder_keg');
      for (const keg of activeKegs) {
        if (state.props.includes(keg)) {
          detonatePowderKeg(state, keg);
        }
      }

      const mult = (isOvercharged ? 4.3 : 3.45) + starSteps * 0.2;
      const meteorDmg = Math.max(1, Math.round(mult * unitAtk));
      const pyroBurnMult = 1.25 * (getSetCount(state, 'inferno_core') >= 2 ? 1.22 : 1.0);
      const burnDot = Math.max(1, Math.round(0.65 * unitAtk * pyroBurnMult));
      const snapshot = [...state.monsters];
      for (const m of snapshot) {
        if (m.hp <= 0) continue;
        m.burnTurns = Math.max(m.burnTurns, 3);
        m.burnTickDmg = Math.max(m.burnTickDmg, burnDot);
        damageMonster(state, m, meteorDmg, {
          dirX: 0,
          dirY: 1,
          heavyHit: true,
          fromUltimate: true,
          isFireDamage: true,
          isAoE: true,
          attributionSource: 'mage_ultimate',
        });
      }

      if (isOvercharged) {
        const freeCount = Math.min(8, Math.max(5, state.ballDeck.length));
        // The ult is a free action. Never advance the wave from here: if the meteors cleared the board, the
        // shared tail below (aiming) or the landing of the current volley (shooting) runs the normal wave-clear path.
        if (state.phase === 'aiming') {
          if (state.monsters.length > 0) {
            const originX = Math.max(
              BOARD.left + BOARD.ballRadius + 6,
              Math.min(BOARD.right - BOARD.ballRadius - 6, state.heroX),
            );
            const originY = BOARD.heroY - LAUNCH_ORIGIN_OFFSET_Y;
            const shotDmg = Math.max(1, Math.round(unitAtk * 1.1));

            counters.launchedInVolley = freeCount;
            counters.totalInVolley = freeCount;
            counters.hourglassBonusStartIdx = Infinity;
            state.volleyLaunchedCount = freeCount;
            state.volleyTotalCount = freeCount;
            state.volleyHourglassStartIdx = null;
            state.balls = [];
            state.launchQueue = [];
            for (let i = 0; i < freeCount; i += 1) {
              const frac = freeCount > 1 ? i / (freeCount - 1) - 0.5 : 0;
              const rad = ((-90 + frac * 52) * Math.PI) / 180;
              state.balls.push({
                id: counters.nextBallId++,
                kind: 'meteor',
                isMiniClone: false,
                x: originX,
                y: originY,
                vx: Math.cos(rad) * BALL_SPEED,
                vy: Math.sin(rad) * BALL_SPEED,
                radius: BOARD.ballRadius,
                damage: shotDmg,
                bounces: 0,
                shallowWallHits: 0,
                specialUsed: false,
                piercedIds: new Set<string>(),
                clonedGateIds: [],
                returning: false,
                active: true,
              });
            }
            state.firstLandedBallX = state.heroX;
            state.flightElapsedMs = 0;
            state.phaseElapsedMs = 0;
            state.phaseDurationMs = 0;
            state.speedScale = state.userSpeedScale ?? 1;
            state.isFreeUltVolley = true;
            state.phase = 'shooting';
          }
        } else if (state.phase === 'shooting') {
          if (state.monsters.length > 0) {
            for (let i = 0; i < freeCount; i += 1) {
              state.launchQueue.push('meteor');
            }
            if (
              typeof state.volleyTotalCount === 'number' &&
              Number.isFinite(state.volleyTotalCount)
            ) {
              counters.totalInVolley = state.volleyTotalCount;
            }
            counters.totalInVolley += freeCount;
            state.volleyTotalCount = counters.totalInVolley;
          }
        }
      }
      break;
    }

    case 'shadow_trickster': {
      state.events.push({
        type: 'vfx_explosion',
        x: BOARD.width * 0.5,
        y: BOARD.height * 0.44,
        radius: 330,
        color: 0xa855f7,
      });

      const mult = (isOvercharged ? 4.1 : 2.9) + starSteps * 0.18;
      const slashDmg = Math.max(1, Math.round(mult * unitAtk));
      const snapshot = [...state.monsters];
      for (const m of snapshot) {
        if (m.hp <= 0) continue;
        m.stoneSkinActive = false;
        const backlineBonus = m.isRanged || m.isHealer ? 1.3 : 1.0;
        damageMonster(state, m, Math.round(slashDmg * backlineBonus), {
          dirX: 1,
          dirY: -0.5,
          isFlankCrit: true,
          heavyHit: true,
          fromUltimate: true,
          attributionSource: 'mage_ultimate',
        });
      }

      state.evadeCharges = Math.min(5, (state.evadeCharges ?? 0) + (isOvercharged ? 2 : 1));
      if (isOvercharged) {
        state.overchargePierceCrit = true;
      }
      break;
    }

    case 'storm_warder': {
      const shieldGain = Math.max(1, Math.round(state.heroMaxHp * 0.35));
      const prevShield = state.heroShield;
      state.heroShield = Math.min(Math.floor(state.heroMaxHp * MAX_SHIELD_RATIO), state.heroShield + shieldGain);
      if (state.heroShield > prevShield && getSetCount(state, 'verdant_pact') >= 4) {
        state.verdantThornTurn = true;
      }
      state.events.push({
        type: 'hero_healed',
        amount: 0,
        shieldGained: shieldGain,
      });

      state.events.push({
        type: 'vfx_laser',
        x1: BOARD.left,
        y1: BOARD.top + BOARD.tileSize * 2.5,
        x2: BOARD.right,
        y2: BOARD.top + BOARD.tileSize * 2.5,
        isHorizontal: true,
      });
      state.events.push({
        type: 'vfx_laser',
        x1: BOARD.width * 0.5,
        y1: BOARD.top,
        x2: BOARD.width * 0.5,
        y2: BOARD.bottom,
        isHorizontal: false,
      });

      const mult = (isOvercharged ? 4.0 : 2.95) + starSteps * 0.18;
      const holyDmg = Math.max(1, Math.round(mult * unitAtk));
      const snapshot = [...state.monsters];
      for (const m of snapshot) {
        if (m.hp <= 0) continue;
        m.paralyzedTurns = Math.max(m.paralyzedTurns ?? 0, 2);
        if (isOvercharged) {
          m.arcaneVulnTurns = Math.max(m.arcaneVulnTurns ?? 0, 2);
          shredBossBreakGauge(state, m, 25, 1);
        }
        damageMonster(state, m, holyDmg, {
          dirX: 0,
          dirY: -1,
          heavyHit: true,
          fromUltimate: true,
          attributionSource: 'mage_ultimate',
        });
      }
      break;
    }

    case 'void_chronomancer': {
      state.events.push({
        type: 'vfx_explosion',
        x: BOARD.width * 0.5,
        y: BOARD.height * 0.42,
        radius: 360,
        color: 0xc084fc,
      });

      const healRaw = Math.max(1, Math.round(state.heroMaxHp * 0.25));
      const actualHeal = Math.min(Math.max(0, state.heroMaxHp - state.heroHp), healRaw);
      state.heroHp += actualHeal;
      if (actualHeal > 0 && getSetCount(state, 'verdant_pact') >= 4) {
        state.verdantThornTurn = true;
      }
      state.events.push({
        type: 'hero_healed',
        amount: actualHeal,
        shieldGained: 0,
      });

      const mult = (isOvercharged ? 4.3 : 3.2) + starSteps * 0.18;
      const singularityDmg = Math.max(1, Math.round(mult * unitAtk));
      const snapshot = [...state.monsters];
      for (const m of snapshot) {
        if (m.hp <= 0) continue;
        if (!m.isBoss && !m.isMiniBoss && m.col !== 2 && m.col !== 3) {
          const stepCol = m.col < 2 ? 1 : -1;
          const targetCol = m.col + stepCol;
          if (
            canOccupyGrid(state.monsters, targetCol, m.row, m.gridW, m.gridH, m.id) &&
            !hasOverlappingSolidProp(state.props, targetCol, m.row, m.gridW, m.gridH, true)
          ) {
            m.prevCol = m.col;
            m.prevRow = m.row;
            m.col = targetCol;
            resolveMonsterFootprintProps(state, m.col, m.row, m.gridW, m.gridH, m);
          }
        }
        if (m.hp > 0) {
          damageMonster(state, m, singularityDmg, {
            dirX: 0,
            dirY: -1,
            heavyHit: true,
            fromUltimate: true,
            isAoE: true,
            attributionSource: 'mage_ultimate',
          });
        }
      }

      spawnBoardPropDeterministic(state, 'prism_bumper', 801, 2, 5, true);
      if (isOvercharged) {
        spawnBoardPropDeterministic(state, 'clone_gate', 802, 2, 4, true);
        spawnPortalPairDeterministic(state, 803, true);
      }
      break;
    }

    // ---------------- v7.2 new mages ----------------
    case 'tide_siren':
    case 'bone_necromancer':
    case 'totem_shaman':
    case 'frost_witch_mage': {
      castV72MageUltimate(state, mageId, isOvercharged, starSteps, unitAtk);
      break;
    }
  }

  if (state.wave >= state.maxWaves && state.monsters.length === 0) {
    enterBossDeathClimax(state);
  } else if (state.phase === 'aiming' && state.monsters.length === 0) {
    state.isFreeWaveAdvance = true;
    enterEnemyMarchPhase(state);
  } else if (state.phase === 'aiming' && state.pendingLevelUps > 0) {
    state.skillChoices = rollSkillChoices(state);
    state.phase = 'skill_picker';
    state.phaseElapsedMs = 0;
    state.phaseDurationMs = 0;
  }

  return true;
}

function transmuteNormalBallsInDeck(
  state: CombatRunState,
  targetKind: BallKind,
  count: number,
): void {
  let converted = 0;
  for (let i = 0; i < state.ballDeck.length && converted < count; i += 1) {
    if (state.ballDeck[i] === 'normal') {
      state.ballDeck[i] = targetKind;
      converted += 1;
    }
  }
  while (converted < count) {
    state.ballDeck.push(targetKind);
    converted += 1;
  }
}

function healHeroAndShieldFromEvent(
  state: CombatRunState,
  healRatio: number,
  shieldRatio: number,
): void {
  let actualHeal = 0;
  if (healRatio > 0 && state.heroHp > 0 && state.heroHp < state.heroMaxHp) {
    const rawHeal = Math.max(1, Math.round(state.heroMaxHp * healRatio));
    actualHeal = Math.min(state.heroMaxHp - state.heroHp, rawHeal);
    state.heroHp += actualHeal;
  }
  let shieldGain = 0;
  let netShield = 0;
  if (shieldRatio > 0 && state.heroHp > 0) {
    shieldGain = Math.max(1, Math.round(state.heroMaxHp * shieldRatio));
    const prevShield = state.heroShield;
    state.heroShield = Math.min(Math.floor(state.heroMaxHp * MAX_SHIELD_RATIO), state.heroShield + shieldGain);
    netShield = Math.max(0, state.heroShield - prevShield);
  }
  if (actualHeal > 0 || shieldGain > 0) {
    if ((actualHeal > 0 || netShield > 0) && getSetCount(state, 'verdant_pact') >= 4) {
      state.verdantThornTurn = true;
    }
    state.events.push({
      type: 'hero_healed',
      amount: actualHeal,
      shieldGained: shieldGain,
    });
  }
}

const V72_ULT_COLORS: Partial<Record<MageHeroId, number>> = {
  tide_siren: 0x22d3ee,
  bone_necromancer: 0x84cc16,
  totem_shaman: 0xeab308,
  frost_witch_mage: 0x93c5fd,
};

function ultHitAll(state: CombatRunState, dmg: number, pick?: (m: MonsterEntity) => number): void {
  for (const m of [...state.monsters]) {
    if (m.hp <= 0) continue;
    damageMonster(state, m, Math.max(1, Math.round(dmg * (pick ? pick(m) : 1))), {
      dirX: 0,
      dirY: -1,
      heavyHit: true,
      fromUltimate: true,
      isAoE: true,
      attributionSource: 'mage_ultimate',
    });
  }
}

/** v7.2: ultimates of Nyph / Mor / Ulu / Vera. */
function castV72MageUltimate(
  state: CombatRunState,
  mageId: MageHeroId,
  isOvercharged: boolean,
  starSteps: number,
  unitAtk: number,
): void {
  state.events.push({
    type: 'vfx_explosion',
    x: BOARD.width * 0.5,
    y: BOARD.height * 0.42,
    radius: isOvercharged ? 370 : 330,
    color: V72_ULT_COLORS[mageId] ?? 0xffffff,
  });
  const star = starSteps * 0.18;
  switch (mageId) {
    case 'tide_siren': {
      ultHitAll(state, ((isOvercharged ? 4.8 : 3.4) + star) * unitAtk);
      // tidal push: non-boss monsters washed back one row (toward the top); 200% overcharge freezes ALL living foes
      for (const m of [...state.monsters].sort((a, b) => a.row - b.row)) {
        if (m.hp <= 0) continue;
        if (isOvercharged) {
          applyFreezeToMonster(state, m, 1, true, false, true, 'mage_ultimate');
        }
        if (m.hp <= 0 || m.isBoss || m.isMiniBoss || m.row <= 0) continue;
        if (canOccupyGrid(state.monsters, m.col, m.row - 1, m.gridW, m.gridH, m.id)) {
          m.prevCol = m.col;
          m.prevRow = m.row;
          m.row -= 1;
          resolveMonsterFootprintProps(state, m.col, m.row, m.gridW, m.gridH, m);
        }
      }
      healHeroAndShieldFromEvent(state, 0, isOvercharged ? 0.25 : 0.15);
      break;
    }
    case 'bone_necromancer': {
      ultHitAll(state, ((isOvercharged ? 4.6 : 3.2) + star) * unitAtk, (m) =>
        m.maxHp > 0 && m.hp < m.maxHp * 0.3 ? 2 : 1,
      );
      if (isOvercharged) {
        for (const m of state.monsters) {
          if (m.hp > 0 && (m.isBoss || m.isMiniBoss)) {
            shredBossBreakGauge(state, m, Math.max(40, (m.breakMax ?? 100) * 0.4), 1);
          }
        }
      }
      break;
    }
    case 'totem_shaman': {
      ultHitAll(state, ((isOvercharged ? 4.2 : 2.9) + star) * unitAtk);
      for (const m of state.monsters) {
        if (m.hp <= 0) continue;
        m.paralyzedTurns = Math.max(m.paralyzedTurns ?? 0, 2);
        if (isOvercharged) m.superconductTurns = Math.max(m.superconductTurns ?? 0, 2);
      }
      if ((state.mageStars ?? 1) >= 5) healHeroAndShieldFromEvent(state, 0.15, 0);
      break;
    }
    case 'frost_witch_mage': {
      ultHitAll(state, ((isOvercharged ? 4.0 : 2.8) + star) * unitAtk);
      for (const m of [...state.monsters]) {
        if (m.hp <= 0) continue;
        if (!isOvercharged && (m.isBoss || m.isMiniBoss)) continue;
        applyFreezeToMonster(state, m, 2, true, false, isOvercharged, 'mage_ultimate');
      }
      break;
    }
    default:
      break;
  }
}

function getMageSignatureElementalBall(mageId: MageHeroId): BallKind {
  switch (mageId) {
    case 'tide_siren':
    case 'frost_witch_mage':
      return 'ice';
    case 'bone_necromancer':
      return 'drill';
    case 'totem_shaman':
      return 'lightning';
    case 'frost_archmage':
      return 'ice';
    case 'ember_pyromancer':
      return 'fire';
    case 'shadow_trickster':
      return 'drill';
    case 'storm_warder':
      return 'laser_h';
    case 'void_chronomancer':
      return 'blackhole';
    case 'arcane_apprentice':
    default:
      return 'lightning';
  }
}

export function resolveArcaneEventChoice(state: CombatRunState, choiceId: string): boolean {
  const pending = state.pendingArcaneEvent;
  if (!pending) {
    return false;
  }
  const matched = pending.choices.find((c) => c.id === choiceId);
  if (!matched) {
    return false;
  }
  state.lastArcaneEventToast = undefined;

  switch (choiceId) {
    case 'cull_normal_boost': {
      const normalIdx = state.ballDeck.indexOf('normal');
      if (normalIdx !== -1 && state.ballDeck.length > 1) {
        state.ballDeck.splice(normalIdx, 1);
      }
      state.atkMultiplier = Number((state.atkMultiplier + 0.22).toFixed(4));
      break;
    }

    case 'awaken_ball_fusion': {
      const comboPool: readonly BallKind[] = [
        'blizzard',
        'meteor',
        'cross_laser',
        'god_lance',
        'supernova',
        'frostfire_orb',
        'railgun_pulse',
        'magma_drill',
      ];
      const picked =
        comboPool[pureHash(state.seed, state.wave, state.ballDeck.length) % comboPool.length]!;
      state.ballDeck.push(picked);
      break;
    }

    case 'forge_random_relic': {
      const granted = offerRunRelicChoice(state, 311, false);
      if (!granted) {
        state.atkMultiplier = Number((state.atkMultiplier + 0.18).toFixed(4));
      }
      break;
    }

    case 'pact_mythic_relic': {
      const hpCost = Math.floor(state.heroHp * 0.18);
      state.heroHp = Math.max(1, state.heroHp - hpCost);
      checkAndTriggerSecondWind(state);
      const granted = offerRunRelicChoice(state, 411, true);
      const atkAdd = granted ? 0.18 : 0.36;
      state.atkMultiplier = Number((state.atkMultiplier + atkAdd).toFixed(4));
      break;
    }

    case 'pact_portal_gate': {
      const spawnedPortals = spawnPortalPairDeterministic(state, 501, true);
      if (!spawnedPortals) {
        for (const p of state.props) {
          if (p.kind === 'portal_in' || p.kind === 'portal_out') {
            p.turnsLeft = Math.max(p.turnsLeft, 5);
          }
        }
      }
      spawnBoardPropDeterministic(state, 'clone_gate', 502, 2, 4, true);
      state.manaCharge = Math.min(200, state.manaCharge + 50);
      break;
    }

    case 'pact_holy_spring': {
      state.chilledBallPenalty = 0;
      healHeroAndShieldFromEvent(state, 0.5, 0.2);
      break;
    }

    case 'obs_overcharge_now': {
      if (state.manaCharge >= 150) {
        state.atkMultiplier = Number((state.atkMultiplier + 0.14).toFixed(4));
      }
      state.manaCharge = 200;
      state.critRate = Math.min(0.95, Number((state.critRate + 0.12).toFixed(4)));
      break;
    }

    case 'obs_twin_special': {
      state.ballDeck.push('lightning', 'ice');
      break;
    }

    case 'obs_evade_cloak': {
      grantCappedEvadeCharges(state, 2);
      state.bossBreakMultiplier = Number(((state.bossBreakMultiplier ?? 1) + 0.3).toFixed(4));
      break;
    }

    case 'alc_transmute_frost': {
      transmuteNormalBallsInDeck(state, 'ice', 2);
      break;
    }

    case 'alc_transmute_fire': {
      transmuteNormalBallsInDeck(state, 'fire', 2);
      break;
    }

    case 'alc_transmute_storm': {
      transmuteNormalBallsInDeck(state, 'lightning', 2);
      break;
    }

    case 'mirror_clone_best': {
      const rankOrder: readonly BallKind[] = [
        'supernova',
        'god_lance',
        'frostfire_orb',
        'railgun_pulse',
        'magma_drill',
        'blizzard',
        'meteor',
        'cross_laser',
        'blackhole',
        'drill',
        'sniper',
        'laser_h',
        'laser_v',
        'split',
        'fire',
        'ice',
        'lightning',
      ];
      const best = rankOrder.find((kind) => state.ballDeck.includes(kind)) ?? 'lightning';
      state.ballDeck.push(best);
      break;
    }

    case 'mirror_split_infuse': {
      state.ballDeck.push('split');
      state.wallBounceBonus = Number((state.wallBounceBonus + 0.16).toFixed(4));
      break;
    }

    case 'mirror_calm_ward': {
      grantCappedEvadeCharges(state, 1);
      healHeroAndShieldFromEvent(state, 0.35, 0);
      break;
    }

    case 'titan_boss_slayer': {
      state.bossDamageBonus = Number((state.bossDamageBonus + 0.28).toFixed(4));
      break;
    }

    case 'titan_break_shred': {
      state.bossBreakMultiplier = Number(((state.bossBreakMultiplier ?? 1) + 0.45).toFixed(4));
      state.ballDeck.push('drill');
      break;
    }

    case 'titan_aegis_plate': {
      const hpBoost = Math.max(1, Math.round(state.heroMaxHp * 0.15));
      const prevHp = state.heroHp;
      state.heroMaxHp += hpBoost;
      state.heroHp = Math.min(state.heroMaxHp, state.heroHp + hpBoost);
      const shieldGain = Math.max(1, Math.round(state.heroMaxHp * 0.35));
      const prevShield = state.heroShield;
      state.heroShield = Math.min(Math.floor(state.heroMaxHp * MAX_SHIELD_RATIO), state.heroShield + shieldGain);
      if ((state.heroHp > prevHp || state.heroShield > prevShield) && getSetCount(state, 'verdant_pact') >= 4) {
        state.verdantThornTurn = true;
      }
      state.events.push({
        type: 'hero_healed',
        amount: hpBoost,
        shieldGained: shieldGain,
      });
      break;
    }

    case 'shadow_wall_edge': {
      state.wallBounceBonus = Number((state.wallBounceBonus + 0.24).toFixed(4));
      break;
    }

    case 'shadow_drill_gift': {
      state.ballDeck.push('drill');
      state.flankDamageBonus = Number(((state.flankDamageBonus ?? 0) + 0.22).toFixed(4));
      break;
    }

    case 'shadow_smoke_veil': {
      grantCappedEvadeCharges(state, 2);
      state.critRate = Math.min(0.95, Number((state.critRate + 0.08).toFixed(4)));
      break;
    }

    case 'cap_crit_overclock': {
      state.critRate = Math.min(0.95, Number((state.critRate + 0.12).toFixed(4)));
      state.atkMultiplier = Number((state.atkMultiplier + 0.14).toFixed(4));
      break;
    }

    case 'cap_lightning_charge': {
      if (state.manaCharge >= 150) {
        state.atkMultiplier = Number((state.atkMultiplier + 0.14).toFixed(4));
      }
      state.ballDeck.push('lightning');
      state.manaCharge = Math.min(200, state.manaCharge + 50);
      break;
    }

    case 'cap_tesla_turret': {
      spawnBoardPropDeterministic(state, 'tesla_coil', 601, 2, 5, true);
      healHeroAndShieldFromEvent(state, 0, 0.25);
      break;
    }

    case 'chalice_blood_fury': {
      const hpCost = Math.floor(state.heroHp * 0.2);
      state.heroHp = Math.max(1, state.heroHp - hpCost);
      checkAndTriggerSecondWind(state);
      state.atkMultiplier = Number((state.atkMultiplier + 0.25).toFixed(4));
      const prevStacks = state.vampireHealStacks ?? (state.vampireComboHeal ? 1 : 0);
      state.vampireComboHeal = true;
      state.vampireHealStacks = Math.min(MAX_VAMPIRE_HEAL_STACKS, prevStacks + 1);
      break;
    }

    case 'chalice_crimson_orb': {
      const hpCost = Math.floor(state.heroHp * 0.12);
      state.heroHp = Math.max(1, state.heroHp - hpCost);
      checkAndTriggerSecondWind(state);
      state.ballDeck.push('blackhole');
      state.critRate = Math.min(0.95, Number((state.critRate + 0.1).toFixed(4)));
      break;
    }

    case 'chalice_pure_draught': {
      state.chilledBallPenalty = 0;
      healHeroAndShieldFromEvent(state, 0.35, 0);
      break;
    }

    case 'loom_rapid_volley': {
      state.launchIntervalMs = Math.max(
        28,
        Math.round((state.launchIntervalMs || DEFAULT_LAUNCH_INTERVAL_MS) * 0.78),
      );
      state.ballDeck.push(getMageSignatureElementalBall(state.activeMageId));
      break;
    }

    case 'loom_sniper_prism': {
      state.ballDeck.push('sniper');
      spawnBoardPropDeterministic(state, 'prism_bumper', 611, 2, 5, true);
      spawnBoardPropDeterministic(state, 'prism_bumper', 612, 2, 5, true);
      break;
    }

    case 'loom_mana_weave': {
      state.ultChargeMultiplier = Number(((state.ultChargeMultiplier ?? 1) + 0.2).toFixed(4));
      state.manaCharge = Math.min(200, state.manaCharge + 20);
      healHeroAndShieldFromEvent(state, 0.25, 0);
      break;
    }

    case 'glacial_freeze_aegis': {
      state.freezeChanceBonus = Number(((state.freezeChanceBonus ?? 0) + 0.14).toFixed(4));
      state.waveStartShieldRatio = Number(((state.waveStartShieldRatio ?? 0) + 0.1).toFixed(4));
      break;
    }

    case 'glacial_ice_twin': {
      state.ballDeck.push('ice', 'ice');
      break;
    }

    case 'glacial_calm_heal': {
      state.chilledBallPenalty = 0;
      healHeroAndShieldFromEvent(state, 0.4, 0.25);
      break;
    }

    case 'hoard_gold_relic': {
      const counters = getCounters(state);
      const effectiveChap =
        state.mode === 'endless_tower'
          ? Math.max(1, Math.ceil(state.wave / 2))
          : Math.max(1, state.chapterId);
      const bonusGold = Math.max(
        50,
        Math.round((160 + effectiveChap * 25) * (state.goldDropMultiplier || 1)),
      );
      state.goldCollected += bonusGold;
      state.events.push({
        type: 'loot_spawned',
        drops: [
          {
            id: counters.nextLootId++,
            kind: 'gold_coin',
            spawnX: BOARD.width * 0.5,
            spawnY: BOARD.top + BOARD.tileSize * 2.5,
            value: bonusGold,
            staggerIndex: 0,
          },
        ],
      });
      const granted = offerRunRelicChoice(state, 621, false);
      if (!granted) {
        state.atkMultiplier = Number((state.atkMultiplier + 0.16).toFixed(4));
      }
      break;
    }

    case 'hoard_dragon_might': {
      state.atkMultiplier = Number((state.atkMultiplier + 0.16).toFixed(4));
      healHeroAndShieldFromEvent(state, 0, 0.25);
      break;
    }

    case 'hoard_laser_cross': {
      state.ballDeck.push('laser_h', 'laser_v');
      break;
    }

    default:
      if (!resolveV72EventChoice(state, choiceId)) return false;
      break;
  }

  state.pendingArcaneEvent = null;
  return true;
}

/** v7.2: price of the wandering merchant's wares in this run's collected gold. */
export function getMerchantPrice(state: CombatRunState): number {
  const ch = state.mode === 'endless_tower' ? Math.max(1, Math.ceil(state.wave / 2)) : Math.max(1, state.chapterId);
  return Math.round(120 + ch * 18);
}

/** Pay with run gold; returns the share of the price actually paid (0..1). */
function payRunGold(state: CombatRunState, price: number): number {
  const paid = Math.min(state.goldCollected, price);
  state.goldCollected -= paid;
  return price > 0 ? paid / price : 1;
}

const V72_SPECIAL_BALLS: readonly BallKind[] = ['lightning', 'fire', 'ice', 'laser_h', 'laser_v', 'split', 'drill', 'blackhole', 'sniper'];

function grantOrUpgradeBall(state: CombatRunState, kind: BallKind): void {
  if (!state.ballTiers) state.ballTiers = {};
  if (state.ballDeck.includes(kind)) {
    state.ballTiers[kind] = Math.min(3, (state.ballTiers[kind] ?? 1) + 1);
  } else {
    state.ballTiers[kind] = Math.max(1, state.ballTiers[kind] ?? 1);
  }
  const normalIdx = state.ballDeck.indexOf('normal');
  if (normalIdx !== -1) state.ballDeck[normalIdx] = kind;
  else state.ballDeck.push(kind);
}

function eventChapterScale(state: CombatRunState): number {
  return state.mode === 'endless_tower' ? Math.max(1, Math.ceil(state.wave / 2)) : Math.max(1, state.chapterId);
}

function resolveV72EventChoice(state: CombatRunState, choiceId: string): boolean {
  const coin = pureHash(state.seed, state.wave, state.turnsPlayed + 977) % 2 === 0;
  const ch = eventChapterScale(state);
  switch (choiceId) {
    case 'shop_buy_relic': {
      const share = payRunGold(state, getMerchantPrice(state));
      // short on gold: the merchant takes the rest as a blood price
      if (share < 1) {
        state.heroHp = Math.max(1, state.heroHp - Math.round(state.heroMaxHp * 0.12 * (1 - share)));
        checkAndTriggerSecondWind(state);
      }
      if (!offerRunRelicChoice(state, 707, false)) {
        state.atkMultiplier = Number((state.atkMultiplier + 0.16).toFixed(4));
      }
      return true;
    }
    case 'shop_buy_heal': {
      const share = payRunGold(state, Math.round(getMerchantPrice(state) * 0.6));
      healHeroAndShieldFromEvent(state, 0.4 * Math.max(0.5, share), 0);
      return true;
    }
    case 'shop_upgrade_ball': {
      payRunGold(state, Math.round(getMerchantPrice(state) * 0.8));
      const owned = V72_SPECIAL_BALLS.filter((k) => state.ballDeck.includes(k) && (state.ballTiers?.[k] ?? 1) < 3);
      const pool = owned.length > 0 ? owned : V72_SPECIAL_BALLS;
      grantOrUpgradeBall(state, pool[pureHash(state.seed, state.wave, 811) % pool.length]!);
      return true;
    }
    case 'gamble_power': {
      if (coin) {
        state.atkMultiplier = Number((state.atkMultiplier + 0.3).toFixed(4));
        state.lastArcaneEventToast = '🎲 命运眷顾！攻击 +30%';
      } else {
        state.heroHp = Math.max(1, state.heroHp - Math.round(state.heroMaxHp * 0.12));
        checkAndTriggerSecondWind(state);
        state.lastArcaneEventToast = '🎲 赌局失利！承受反噬伤害';
      }
      return true;
    }
    case 'gamble_relic': {
      if (coin) {
        if (offerRunRelicChoice(state, 719, true)) {
          state.lastArcaneEventToast = '🎲 命运眷顾！获得传说秘宝三选一';
        } else {
          state.atkMultiplier = Number((state.atkMultiplier + 0.2).toFixed(4));
          state.lastArcaneEventToast = '🎲 命运眷顾！秘宝已满，转为攻击 +20%';
        }
      } else {
        state.heroShield = 0;
        state.heroHp = Math.max(1, state.heroHp - Math.round(state.heroMaxHp * 0.1));
        checkAndTriggerSecondWind(state);
        state.lastArcaneEventToast = '🎲 赌局失利！承受反噬伤害';
      }
      return true;
    }
    case 'gamble_walk':
      healHeroAndShieldFromEvent(state, 0.1, 0);
      return true;
    case 'sac_ball_mythic': {
      const specials = state.ballDeck
        .map((k, i) => ({ k, i }))
        .filter((e) => e.k !== 'normal');
      if (specials.length > 0 && state.ballDeck.length > 1) {
        state.ballDeck.splice(specials[0]!.i, 1);
      } else if (state.ballDeck.length > 1) {
        state.ballDeck.splice(state.ballDeck.indexOf('normal'), 1);
      }
      if (!offerRunRelicChoice(state, 733, true)) {
        state.atkMultiplier = Number((state.atkMultiplier + 0.3).toFixed(4));
      }
      return true;
    }
    case 'sac_hp_power': {
      state.heroMaxHp = Math.max(1, Math.round(state.heroMaxHp * 0.85));
      state.heroHp = Math.min(state.heroHp, state.heroMaxHp);
      state.atkMultiplier = Number((state.atkMultiplier + 0.28).toFixed(4));
      checkAndTriggerSecondWind(state);
      return true;
    }
    case 'sac_mana_ball': {
      state.manaCharge = 0;
      grantOrUpgradeBall(state, V72_SPECIAL_BALLS[pureHash(state.seed, state.wave, 829) % V72_SPECIAL_BALLS.length]!);
      return true;
    }
    case 'vault_blood':
    case 'vault_hunger': {
      const relic: RunRelicId = choiceId === 'vault_blood' ? 'relic_blood_contract' : 'relic_hunger_blade';
      const granted =
        getRunRelicSlotCount(state) < getRunRelicCap(state) && applyRunRelicGrant(state, relic);
      if (!granted) {
        state.atkMultiplier = Number((state.atkMultiplier + 0.16).toFixed(4));
      }
      const rewardGems = Math.round((25 + Math.min(50, ch / 2)) * (granted ? 1 : 0.5));
      state.guaranteedEventGems =
        Math.max(0, Math.round(state.guaranteedEventGems ?? 0)) + rewardGems;
      return true;
    }
    case 'vault_leave': {
      state.goldCollected += Math.round((120 + Math.min(250, ch * 2.5)) * (state.goldDropMultiplier || 1));
      return true;
    }
    case 'font_fire':
      grantOrUpgradeBall(state, 'fire');
      return true;
    case 'font_frost':
      grantOrUpgradeBall(state, 'ice');
      return true;
    case 'font_thunder':
      grantOrUpgradeBall(state, 'lightning');
      return true;
    case 'train_crit':
      state.critRate = Math.min(0.95, Number((state.critRate + 0.1).toFixed(4)));
      return true;
    case 'train_wall':
      state.wallBounceBonus = Number((state.wallBounceBonus + 0.1).toFixed(4));
      return true;
    case 'train_boss':
      state.bossDamageBonus = Number((state.bossDamageBonus + 0.15).toFixed(4));
      return true;
    case 'hermit_heal':
      healHeroAndShieldFromEvent(state, 0.5, 0);
      return true;
    case 'hermit_vigor': {
      const boost = Math.round((state.baseHeroMaxHp ?? state.heroMaxHp) * 0.1);
      const prevHp = state.heroHp;
      state.heroMaxHp += boost;
      state.heroHp = Math.min(state.heroMaxHp, state.heroHp + boost);
      if (state.heroHp > prevHp && getSetCount(state, 'verdant_pact') >= 4) {
        state.verdantThornTurn = true;
      }
      return true;
    }
    case 'hermit_ward': {
      state.hasTurnShield = true;
      state.turnShieldRatio = Number(((state.turnShieldRatio ?? 0) + 0.06).toFixed(4));
      return true;
    }
    case 'well_fill':
      state.manaCharge = Math.min(200, state.manaCharge + 100);
      return true;
    case 'well_attune':
      state.ultChargeMultiplier = Number(((state.ultChargeMultiplier ?? 1) + 0.15).toFixed(4));
      return true;
    case 'well_hunt':
      state.manaOnKillBonus = (state.manaOnKillBonus || 0) + 2;
      return true;
    default:
      return false;
  }
}

import {
  type ChapterConfig,
  MONSTER_META,
  REALM_CONFIGS,
  getChapterById,
  getGearSlotSecondaryBonus,
} from '../catalog';
import {
  BOARD,
  type BallKind,
  type BoardPropEntity,
  type BoardPropKind,
  type ChapterModifierId,
  type CombatRunState,
  type DamageSourceKey,
  type EliteAffixId,
  type GearExtras,
  type GearSetId,
  type GearSlotId,
  MAX_PET_LEVEL,
  type MageHeroId,
  type MonsterEntity,
  type MonsterKind,
  type PendingArcaneEvent,
  type PersistentSave,
  type RelicGearId,
  type RunRelicId,
  type SimBall,
  type TalentKeystoneId,
  type Vec2,
  gridCellCenter,
} from '../contracts';
import {
  ALL_RUN_RELIC_IDS,
  ARCANE_WORKSHOP_EVENTS,
  MAGE_HERO_META,
  RUN_RELIC_META,
  computeEquippedSetCounts,
  getDailyBountyById,
} from '../mageArsenalCatalog';

export const FIXED_PHYSICS_DT = 1 / 240;
export const BALL_SPEED = 980;
export const RETURN_SLIDE_SPEED = 2400;
export const DEFAULT_LAUNCH_INTERVAL_MS = 65;
export const LAUNCH_ORIGIN_OFFSET_Y = 18;
export const MIN_AIM_SIN = Math.sin((10 * Math.PI) / 180);

export const MONSTER_HITBOX_INSET = 4;
export const MONSTER_CORNER_RADIUS = 8;
export const PASS_THROUGH_PROP_RADIUS = 34;
export const MAX_ACTIVE_BALLS_CAP = 28;
export const MAX_ACTIVE_PROPS = 5;
export const MAX_PORTAL_USES_PER_BALL = 2;
export const MAX_CLONE_GATE_TRIGGERS_PER_TURN = 10;
export const MAX_HOMING_REDIRECTS = 4;
export const MAX_PRISM_DAMAGE_HITS = 4;
export const WALL_DRIFT_BOUNCES = 60;
export const MAX_BALL_BOUNCES = 90;

export const BASELINE_HERO_ATK = 100;
export const BASELINE_HERO_MAX_HP = 1000;

export const HERO_CATCH_DURATION_MS = 260;
export const ENEMY_ATTACK_ACTIVE_MS = 620;
export const ENEMY_ATTACK_IDLE_MS = 80;
export const ENEMY_MARCH_DURATION_MS = 380;
export const BOSS_DEATH_CLIMAX_MS = 1250;
export const DEFEAT_CLIMAX_MS = 750;
export const VICTORY_CEREMONY_MS = 2350;
export const DEFEAT_SCREEN_MS = 850;

export const ALL_EQUIP_SLOTS: readonly GearSlotId[] = [
  'staff',
  'robe',
  'ring',
  'crown',
  'bracer',
  'boots',
];

export interface RunInternalCounters {
  nextBallId: number;
  nextProjectileId: number;
  nextLootId: number;
  nextMonsterSeq: number;
  nextPropSeq: number;
  lastPetSupportTurn: number;
  radiantAegisThunderTurn: number;
  tempestCrownGuard: boolean;
  launchedInVolley: number;
  totalInVolley: number;
  hourglassBonusStartIdx: number;
  infernoMeteorGuard: boolean;
  marchedMonsterIdsThisPhase: Set<string>;
  burnedMonsterIdsThisTurn: Set<string>;
  /** v7.1: HP lost during the current enemy turn (attack + march), for the per-turn damage cap. */
  enemyTurnHpLoss: number;
}

export interface WaveSpawnSpec {
  kind: MonsterKind;
  col: number;
  row: number;
  gridW?: 1 | 2;
  gridH?: 1 | 2;
  isBoss?: boolean;
  isMiniBoss?: boolean;
  isElite?: boolean;
  affixes?: EliteAffixId[];
  customName?: string;
  actionCd?: number;
}

export interface SweptHit {
  kind: 'wall_left' | 'wall_right' | 'wall_top' | 'floor' | 'monster' | 'prop';
  t: number;
  nx: number;
  ny: number;
  monster?: MonsterEntity;
  prop?: BoardPropEntity;
  pushOut?: number;
}

export interface DamageOptions {
  hitX?: number;
  hitY?: number;
  dirX?: number;
  dirY?: number;
  isCrit?: boolean;
  isShieldBlocked?: boolean;
  isFlankCrit?: boolean;
  isStoneReduced?: boolean;
  heavyHit?: boolean;
  fromUltimate?: boolean;
  skipSchoolCounter?: boolean;
  isFireDamage?: boolean;
  isAoE?: boolean;
  attributionSource?: DamageSourceKey;
  meltReactionShare?: number;
  isDotTick?: boolean;
}

export interface InitialRunLoadout {
  activePetId: CombatRunState['activePetId'];
  petLevel: number;
  activeMageId: MageHeroId;
  mageStars: 1 | 2 | 3 | 4 | 5;
  activeSetCounts: Partial<Record<GearSetId, number>>;
  activeRelicGearIds: RelicGearId[];
  activeKeystoneIds: TalentKeystoneId[];
  starterDeck: BallKind[];
  critRate: number;
  wallBounceBonus: number;
  bossDamageBonus: number;
  robeWaveHealRatio: number;
  manaCharge: number;
  waveStartShieldRatio: number;
  starterShield: number;
  modifierId: ChapterModifierId;
  goldDropMultiplier: number;
  freezeChanceBonus: number;
  reactionDamageBonus: number;
  flankDamageBonus: number;
  bossBreakMultiplier: number;
  ultChargeMultiplier: number;
  gearArmorReduction: number;
  gearElemDmgBonus: number;
  gearCritDmgBonus: number;
  extraWaveTacticalSteps: number;
  gearExtras: GearExtras;
  starterEvade: number;
  launchIntervalMs: number;
}

const runtimeCounters = new WeakMap<CombatRunState, RunInternalCounters>();

function finiteOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** v7.1: snapshot of the in-memory per-turn counters, for checkpoints. */
export function snapshotTurnCounters(
  state: CombatRunState,
): NonNullable<CombatRunState['persistedTurnCounters']> {
  const c = getCounters(state);
  return {
    enemyTurnHpLoss: c.enemyTurnHpLoss,
    marchedMonsterIds: Array.from(c.marchedMonsterIdsThisPhase),
    lastPetSupportTurn: c.lastPetSupportTurn,
    radiantAegisThunderTurn: c.radiantAegisThunderTurn,
  };
}

export function getCounters(state: CombatRunState): RunInternalCounters {
  let counters = runtimeCounters.get(state);
  if (!counters) {
    let maxBallId = 0;
    for (const b of state.balls) {
      if (b.id > maxBallId) maxBallId = b.id;
    }
    let maxProjId = 0;
    for (const p of state.enemyProjectiles) {
      if (p.id > maxProjId) maxProjId = p.id;
    }
    let maxMonsterSeq = 0;
    for (const m of state.monsters) {
      const parts = m.id.split('_');
      const seqNum = Number(parts[2]);
      if (Number.isFinite(seqNum) && seqNum > maxMonsterSeq) {
        maxMonsterSeq = seqNum;
      }
    }
    let maxPropSeq = 0;
    if (Array.isArray(state.props)) {
      for (const p of state.props) {
        const parts = p.id.split('_');
        const seqNum = Number(parts[2]);
        if (Number.isFinite(seqNum) && seqNum > maxPropSeq) {
          maxPropSeq = seqNum;
        }
      }
    }
    const restoredLaunched =
      typeof state.volleyLaunchedCount === 'number' &&
      Number.isFinite(state.volleyLaunchedCount) &&
      state.volleyLaunchedCount >= 0
        ? state.volleyLaunchedCount
        : 0;
    const restoredTotal =
      typeof state.volleyTotalCount === 'number' &&
      Number.isFinite(state.volleyTotalCount) &&
      state.volleyTotalCount >= 1
        ? state.volleyTotalCount
        : Math.max(
            1,
            restoredLaunched + (state.launchQueue?.length ?? 0),
            state.ballDeck?.length ?? 1,
          );
    const restoredHourglassStart =
      typeof state.volleyHourglassStartIdx === 'number' &&
      Number.isFinite(state.volleyHourglassStartIdx) &&
      state.volleyHourglassStartIdx >= 0
        ? state.volleyHourglassStartIdx
        : Infinity;

    counters = {
      nextBallId: maxBallId + 1,
      nextProjectileId: maxProjId + 1,
      nextLootId: state.monstersKilled * 10 + 1,
      nextMonsterSeq: Math.max(state.monstersKilled + state.monsters.length, maxMonsterSeq) + 1,
      nextPropSeq: Math.max(state.props?.length ?? 0, maxPropSeq) + 1,
      lastPetSupportTurn: finiteOr(state.persistedTurnCounters?.lastPetSupportTurn, -1),
      radiantAegisThunderTurn: finiteOr(state.persistedTurnCounters?.radiantAegisThunderTurn, -1),
      tempestCrownGuard: false,
      launchedInVolley: restoredLaunched,
      totalInVolley: restoredTotal,
      hourglassBonusStartIdx: restoredHourglassStart,
      infernoMeteorGuard: false,
      marchedMonsterIdsThisPhase: new Set<string>(
        Array.isArray(state.persistedTurnCounters?.marchedMonsterIds)
          ? state.persistedTurnCounters.marchedMonsterIds
          : [],
      ),
      burnedMonsterIdsThisTurn: new Set<string>(),
      enemyTurnHpLoss: Math.max(0, finiteOr(state.persistedTurnCounters?.enemyTurnHpLoss, 0)),
    };
    runtimeCounters.set(state, counters);
  }
  return counters;
}

export function getWaveTacticalSteps(activeMageId: MageHeroId, extraSteps = 0): number {
  return (activeMageId === 'arcane_apprentice' ? 2 : 1) + Math.max(0, Math.floor(extraSteps));
}

export function recordDamageAttribution(
  state: CombatRunState,
  source: DamageSourceKey,
  amount: number,
): void {
  if (!Number.isFinite(amount) || amount <= 0) return;
  const rounded = Math.round(amount);
  if (rounded <= 0) return;
  if (!state.damageBreakdown) {
    state.damageBreakdown = {};
  }
  state.damageBreakdown[source] = (state.damageBreakdown[source] ?? 0) + rounded;
}

export function pureHash(seed: number, a: number, b: number): number {
  let h = (seed ^ Math.imul(a + 1, 0x9e3779b9) ^ Math.imul(b + 1, 0x85ebca6b)) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

export function nextRandom(state: CombatRunState): number {
  let t = (state.rngState + 0x6d2b79f5) | 0;
  state.rngState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function hasRunRelic(state: CombatRunState, relicId: RunRelicId): boolean {
  return Array.isArray(state.runRelics) && state.runRelics.includes(relicId);
}

export function hasRelicGear(state: CombatRunState, relicId: RelicGearId): boolean {
  return Array.isArray(state.activeRelicGearIds) && state.activeRelicGearIds.includes(relicId);
}

export function hasKeystone(state: CombatRunState, keystoneId: TalentKeystoneId): boolean {
  return Array.isArray(state.activeKeystoneIds) && state.activeKeystoneIds.includes(keystoneId);
}

export function getSetCount(state: CombatRunState, setId: GearSetId): number {
  return state.activeSetCounts?.[setId] ?? 0;
}

export const ULT_CHARGE_EFFICIENCY_CAP = 1.85;
/** Hero shield can never exceed this fraction of max HP, so shields can't bank an extra health bar. */
export const MAX_SHIELD_RATIO = 0.6;
/** Upper bound on the combined per-turn shield refill ratio (skills + mage passives). */
export const MAX_TURN_SHIELD_REFILL_RATIO = 0.3;
/** Effective boss/elite damage bonus is capped at +100%. */
export const MAX_BOSS_DAMAGE_BONUS = 1.0;
/** Boss-damage skill cards stop being offered once the run's bonus reaches this. */
export const BOSS_DAMAGE_OFFER_THRESHOLD = 0.8;

export function addManaCharge(
  state: CombatRunState,
  baseDelta: number,
  applyEfficiency = true,
): void {
  if (baseDelta <= 0) return;
  // Total charge efficiency is capped so stacked affixes/sets/relics can't make the ult near-permanent
  const effMult = applyEfficiency
    ? Math.min(
        ULT_CHARGE_EFFICIENCY_CAP,
        (state.ultChargeMultiplier ?? 1) * (hasRunRelic(state, 'relic_mana_chalice') ? 1.35 : 1),
      )
    : 1;
  state.manaCharge = Math.min(200, Number((state.manaCharge + baseDelta * effMult).toFixed(2)));
}

/** v7.2: trigger relic_second_wind once per run whenever hero HP drops below 30% max HP while alive. */
export function checkAndTriggerSecondWind(state: CombatRunState): boolean {
  if (
    hasRunRelic(state, 'relic_second_wind') &&
    !state.secondWindUsed &&
    state.heroHp > 0 &&
    state.heroHp < state.heroMaxHp * 0.3
  ) {
    state.secondWindUsed = true;
    const prevHp = state.heroHp;
    const rawHeal = Math.round(state.heroMaxHp * 0.3);
    state.heroHp = Math.min(state.heroMaxHp, state.heroHp + rawHeal);
    const actualHeal = Math.max(0, state.heroHp - prevHp);

    const prevShield = state.heroShield;
    const rawShield = Math.round(state.heroMaxHp * 0.2);
    state.heroShield = Math.min(
      Math.floor(state.heroMaxHp * MAX_SHIELD_RATIO),
      state.heroShield + rawShield,
    );
    const netShield = Math.max(0, state.heroShield - prevShield);

    if ((actualHeal > 0 || netShield > 0) && getSetCount(state, 'verdant_pact') >= 4) {
      state.verdantThornTurn = true;
    }
    state.events.push({ type: 'hero_healed', amount: actualHeal, shieldGained: rawShield });
    return true;
  }
  return false;
}

export function isPassThroughProp(kind: BoardPropKind): boolean {
  return (
    kind === 'clone_gate' ||
    kind === 'portal_in' ||
    kind === 'portal_out' ||
    kind === 'spike_grate' ||
    kind === 'lava_vent' ||
    kind === 'vine_snare' ||
    kind === 'sand_vortex' ||
    kind === 'gravity_well'
  );
}

/**
 * v7.2: ball kinds a run relic needs to do anything. Relics whose balls are not in the deck are
 * left out of offers; relics matching owned balls are weighted up.
 */
export const RUN_RELIC_BALL_AFFINITY: Partial<Record<RunRelicId, readonly BallKind[]>> = {
  relic_storm_coil: ['lightning', 'blizzard', 'railgun_pulse'],
  relic_frost_crown: ['ice', 'blizzard', 'frostfire_orb'],
  relic_split_prism: ['split', 'meteor'],
  relic_ember_tinder: ['fire', 'meteor', 'supernova', 'frostfire_orb', 'magma_drill'],
};

function relicOfferWeight(state: CombatRunState, id: RunRelicId): number {
  const need = RUN_RELIC_BALL_AFFINITY[id];
  if (need && need.length > 0) {
    return need.some((k) => state.ballDeck.includes(k)) ? 2.2 : 0;
  }
  return 1;
}

/** Up to `count` distinct unowned relics, build-weighted and deterministic for the run seed. */
export function rollRunRelicCandidates(
  state: CombatRunState,
  salt: number,
  preferMythic = false,
  count = 3,
): RunRelicId[] {
  const owned = new Set(state.runRelics ?? []);
  for (const offer of state.pendingRelicChoices ?? []) for (const id of offer) owned.add(id);
  const unowned = ALL_RUN_RELIC_IDS.filter((id) => !owned.has(id));
  let weighted = unowned
    .map((id) => ({ id, w: relicOfferWeight(state, id) }))
    .filter((e) => e.w > 0);
  // never offer nothing just because the build lacks the right balls
  if (weighted.length === 0) weighted = unowned.map((id) => ({ id, w: 1 }));
  const picks: RunRelicId[] = [];
  let k = 0;
  // the first slot honours preferMythic (final bosses), the rest are open draws
  if (preferMythic) {
    const mythics = weighted.filter((e) => RUN_RELIC_META[e.id].rarity === 'mythic');
    if (mythics.length > 0) {
      const pick = mythics[pureHash(state.seed, state.wave + salt, 97) % mythics.length]!;
      picks.push(pick.id);
      weighted = weighted.filter((e) => e.id !== pick.id);
    }
  }
  while (picks.length < count && weighted.length > 0) {
    const total = weighted.reduce((a, e) => a + e.w, 0);
    const u = (pureHash(state.seed, state.wave + salt + k * 131, (state.runRelics?.length ?? 0) + k) % 100000) / 100000;
    let acc = 0;
    let idx = weighted.length - 1;
    for (let i = 0; i < weighted.length; i++) {
      acc += weighted[i]!.w / total;
      if (u < acc) {
        idx = i;
        break;
      }
    }
    picks.push(weighted[idx]!.id);
    weighted.splice(idx, 1);
    k += 1;
  }
  // non-cursed first so auto-pick never takes a cursed relic unless all candidates are cursed, then best build match
  return picks.sort((a, b) => {
    const aCursed = RUN_RELIC_META[a].rarity === 'cursed';
    const bCursed = RUN_RELIC_META[b].rarity === 'cursed';
    if (aCursed !== bCursed) return (aCursed ? 1 : 0) - (bCursed ? 1 : 0);
    return relicOfferWeight(state, b) - relicOfferWeight(state, a);
  });
}

/** Max run relics per campaign / daily-bounty run. */
export const CAMPAIGN_RUN_RELIC_CAP = 3;
/** Max run relics per Endless Tower run (higher cap for long multi-boss climbs). */
export const ENDLESS_RUN_RELIC_CAP = 6;
/** Minimum waves/floors between combat relic drops before another regular elite may drop one. */
export const ELITE_RELIC_DROP_COOLDOWN_WAVES = 3;

export function getRunRelicCap(state: Pick<CombatRunState, 'mode'>): number {
  return state.mode === 'endless_tower' ? ENDLESS_RUN_RELIC_CAP : CAMPAIGN_RUN_RELIC_CAP;
}

export function getRunRelicSlotCount(
  state: Pick<CombatRunState, 'runRelics' | 'pendingRelicChoices'>,
): number {
  return state.runRelics.length + (state.pendingRelicChoices?.length ?? 0);
}

/** Applies an owned run relic (on-gain effects included). Returns false if duplicate or at run cap. */
export function applyRunRelicGrant(state: CombatRunState, picked: RunRelicId): boolean {
  if (!Array.isArray(state.runRelics)) state.runRelics = [];
  if (state.runRelics.includes(picked)) return false;
  if (state.runRelics.length >= getRunRelicCap(state)) return false;
  state.runRelics.push(picked);
  state.events.push({
    type: 'relic_obtained',
    relicId: picked,
  });

  if (picked === 'relic_aegis_crest') {
    const shieldGain = Math.round(state.heroMaxHp * 0.12);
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
  }
  applyRunRelicOnGainHooks(state, picked);
  return true;
}

/** v7.2: on-gain hooks for the relics added in v7.2 (filled in where those relics are defined). */
export function applyRunRelicOnGainHooks(state: CombatRunState, picked: RunRelicId): void {
  switch (picked) {
    case 'relic_glass_cannon': {
      state.heroMaxHp = Math.max(1, Math.round(state.heroMaxHp * 0.8));
      state.heroHp = Math.min(state.heroHp, state.heroMaxHp);
      state.atkMultiplier = Number((state.atkMultiplier + 0.35).toFixed(4));
      checkAndTriggerSecondWind(state);
      break;
    }
    case 'relic_hunger_blade':
      state.atkMultiplier = Number((state.atkMultiplier + 0.4).toFixed(4));
      break;
    case 'relic_blood_contract':
      state.critRate = Math.min(1, state.critRate + 0.2);
      break;
    case 'relic_lucky_coin':
      state.goldDropMultiplier = Number(((state.goldDropMultiplier || 1) + 0.4).toFixed(4));
      break;
    default:
      break;
  }
}

/** v7.2: target-side damage multiplier from the v7.2 relics (applied with the pet multiplier). */
export function computeRunRelicTargetMult(state: CombatRunState, monster: MonsterEntity): number {
  const relics = Array.isArray(state.runRelics) ? state.runRelics : [];
  let mult = 1;
  if (relics.includes('relic_inferno_heart') && monster.burnTurns > 0) mult *= 1.22;
  if (
    relics.includes('relic_thunder_heart') &&
    ((monster.paralyzedTurns ?? 0) > 0 || (monster.superconductTurns ?? 0) > 0)
  ) {
    mult *= 1.22;
  }
  if (relics.includes('relic_guardian_heart') && state.heroShield > 0) mult *= 1.15;
  if (relics.includes('relic_boss_hunter') && (monster.isBoss || monster.isMiniBoss || monster.isElite)) {
    mult *= 1.25;
  }
  // v7.2: mechanic skill cards that scale off the target or hero state
  const owned = state.ownedSkills ?? {};
  if (owned.mech_deep_chill && monster.frozenTurns > 0) mult *= 1.25;
  if (owned.mech_wildfire && monster.burnTurns > 0) mult *= 1.18;
  if (owned.mech_static_field && ((monster.paralyzedTurns ?? 0) > 0 || (monster.superconductTurns ?? 0) > 0)) {
    mult *= 1.2;
  }
  if (owned.mech_swarm_tactics) {
    const specials = state.ballDeck.filter((k) => k !== 'normal').length;
    mult *= 1 + Math.min(0.32, specials * 0.04);
  }
  if (owned.mech_executioner && monster.maxHp > 0 && monster.hp < monster.maxHp * 0.3) mult *= 1.4;
  if (owned.mech_first_strike && monster.hp >= monster.maxHp) mult *= 1.3;
  if (owned.mech_shield_bash && state.heroShield > 0 && state.heroMaxHp > 0) {
    mult *= 1 + Math.min(0.3, state.heroShield / state.heroMaxHp);
  }
  if (owned.mech_last_stand && state.heroHp < state.heroMaxHp * 0.4) mult *= 1.35;
  // v7.2 sets / S-relics (target side)
  const hpRatio = monster.maxHp > 0 ? monster.hp / monster.maxHp : 1;
  if ((state.activeSetCounts?.storm_herald ?? 0) >= 4 && ((monster.paralyzedTurns ?? 0) > 0 || (monster.superconductTurns ?? 0) > 0)) {
    mult *= 1.25;
  }
  if ((state.activeSetCounts?.bone_reaper ?? 0) >= 4 && hpRatio < 0.3) mult *= 1.3;
  if (state.activeRelicGearIds?.includes('relic_bracer_executioner') && hpRatio < 0.35) mult *= 1.35;
  if (state.activeRelicGearIds?.includes('relic_crown_fortune')) mult *= 1.08;
  // v7.2 mage passives
  const stars = state.mageStars ?? 1;
  switch (state.activeMageId) {
    case 'tide_siren':
      if (stars >= 3 && monster.frozenTurns > 0) mult *= 1.2;
      break;
    case 'bone_necromancer':
      if (stars >= 3 && monster.maxHp > 0 && monster.hp < monster.maxHp * 0.5) mult *= 1.18;
      break;
    case 'totem_shaman':
      if (stars >= 3 && ((monster.paralyzedTurns ?? 0) > 0 || (monster.superconductTurns ?? 0) > 0)) mult *= 1.15;
      break;
    case 'frost_witch_mage':
      if (stars >= 5 && monster.frozenTurns > 0) mult *= 1.2;
      break;
    default:
      break;
  }
  if (relics.includes('relic_fission_core')) {
    const growth = Math.max(0, state.ballDeck.length - (state.startingBallDeckSize ?? state.ballDeck.length));
    mult *= 1 + Math.min(0.3, growth * 0.03);
  }
  return mult;
}

/**
 * v7.2: queue a 1-of-3 relic offer instead of granting a random relic. Returns false when the
 * run relic cap is reached (3 in campaign/bounty, 6 in endless) or every relic is already owned/offered.
 */
export function offerRunRelicChoice(
  state: CombatRunState,
  salt: number,
  preferMythic = false,
): boolean {
  if (getRunRelicSlotCount(state) >= getRunRelicCap(state)) return false;
  const candidates = rollRunRelicCandidates(state, salt, preferMythic, 3);
  if (candidates.length === 0) return false;
  if (!Array.isArray(state.pendingRelicChoices)) state.pendingRelicChoices = [];
  state.pendingRelicChoices.push(candidates);
  return true;
}

/** Resolve the head offer of the relic queue with one of its candidates. */
export function resolveRunRelicChoice(state: CombatRunState, relicId: RunRelicId): boolean {
  const head = state.pendingRelicChoices?.[0];
  if (!head || !head.includes(relicId)) return false;
  state.pendingRelicChoices!.shift();
  if (!applyRunRelicGrant(state, relicId)) {
    state.atkMultiplier = Number((state.atkMultiplier + 0.16).toFixed(4));
  }
  return true;
}

/** Headless / fire-through path: take the best-matching candidate of every queued offer. */
export function autoResolvePendingRelicChoices(state: CombatRunState): void {
  let guard = 0;
  while ((state.pendingRelicChoices?.length ?? 0) > 0 && guard < 20) {
    const head = state.pendingRelicChoices![0]!;
    if (head.length === 0) {
      state.pendingRelicChoices!.shift();
    } else {
      resolveRunRelicChoice(state, head[0]!);
    }
    guard += 1;
  }
}

/** @deprecated v7.2 — kept for old call sites/tests: grants the top candidate immediately. */
export function grantRunRelicDeterministic(
  state: CombatRunState,
  salt: number,
  preferMythic = false,
): RunRelicId | null {
  if (getRunRelicSlotCount(state) >= getRunRelicCap(state)) return null;
  const picked = rollRunRelicCandidates(state, salt, preferMythic, 1)[0];
  if (!picked) return null;
  return applyRunRelicGrant(state, picked) ? picked : null;
}

export function getEffectiveChapterConfig(
  state: CombatRunState,
  wave = state.wave,
): ChapterConfig {
  const base = getChapterById(state.mode === 'endless_tower' ? 0 : state.chapterId);
  if (state.mode === 'daily_bounty') {
    const bounty = getDailyBountyById(state.dailyBountyId ?? 'bounty_frost_dragon');
    const tier = state.dailyBountyTier ?? 1;
    const tierCfg = bounty.tierRewards[tier] ?? bounty.tierRewards[1];
    const realm = REALM_CONFIGS[Math.max(0, Math.min(REALM_CONFIGS.length - 1, bounty.realmId - 1))]!;
    const anchorChapter = Math.max(1, state.dailyBountyChapterAnchor ?? state.chapterId);
    const anchorCfg = getChapterById(anchorChapter);
    const baseHpMult = anchorChapter <= 1 ? 2.2 : anchorCfg.hpMult;
    const baseAtkMult = anchorChapter <= 1 ? 1.8 : anchorCfg.atkMult;
    const powerHpMult =
      typeof state.dailyBountyPowerMult === 'number' && Number.isFinite(state.dailyBountyPowerMult)
        ? Math.max(1.0, Math.min(2.6, state.dailyBountyPowerMult))
        : 1.0;
    const powerAtkMult = Number(
      Math.max(1.0, Math.min(2.0, Math.pow(powerHpMult, 0.72))).toFixed(2),
    );
    return {
      ...base,
      id: Math.max(2, anchorChapter),
      realmId: realm.id,
      realmName: realm.name,
      name: bounty.title,
      fullTitle: `每日悬赏 · ${bounty.name}`,
      boardBgPath: bounty.boardBgPath,
      dioramaBgPath: bounty.dioramaBgPath,
      maxWaves: 5,
      paceTag: `👑5波${tierCfg.label}`,
      modifierId: state.modifierId ?? bounty.modifierId,
      bossKind: bounty.bossKind,
      bossName: bounty.name,
      bossSpritePath: bounty.bossSpritePath,
      hpMult: Number((baseHpMult * tierCfg.hpScale * powerHpMult).toFixed(2)),
      atkMult: Number((baseAtkMult * tierCfg.atkScale * powerAtkMult).toFixed(2)),
    };
  }
  if (state.mode !== 'endless_tower') {
    return {
      ...base,
      modifierId: state.modifierId ?? base.modifierId,
    };
  }

  const w = Math.max(1, wave);
  const realmIdx = Math.floor((w - 1) / 5) % REALM_CONFIGS.length;
  const realm = REALM_CONFIGS[realmIdx]!;
  const hpMult = 1.45 + (w - 1) * 0.24 + Math.pow(w - 1, 1.48) * 0.048;
  const atkMult = 1.2 + (w - 1) * 0.095;
  const bossRotation: readonly MonsterKind[] = [
    'boss_minotaur',
    'boss_dragon',
    'boss_golem',
    'boss_pharaoh',
    'boss_lich',
  ];
  const bossKind = bossRotation[Math.floor((w - 1) / 5) % bossRotation.length]!;

  return {
    ...base,
    realmId: realm.id,
    realmName: realm.name,
    boardBgPath: realm.boardBgPath,
    dioramaBgPath: realm.dioramaBgPath,
    maxWaves: 999,
    modifierId: state.modifierId ?? base.modifierId,
    bossKind,
    bossName: MONSTER_META[bossKind].name,
    bossSpritePath: MONSTER_META[bossKind].spritePath,
    hpMult,
    atkMult,
  };
}

export function computeXpToNext(level: number): number {
  return Math.round(125 * (1 + (Math.max(1, level) - 1) * 0.28));
}

export function clampLandingX(x: number): number {
  return Math.max(BOARD.left + 32, Math.min(BOARD.right - 32, x));
}

export function normalizeAimVector(rawAimVec: Vec2): Vec2 {
  const len = Math.hypot(rawAimVec.x, rawAimVec.y);
  if (len < 1e-5) {
    return { x: 0, y: -1 };
  }
  let dx = rawAimVec.x / len;
  let dy = rawAimVec.y / len;

  if (dy > -MIN_AIM_SIN) {
    const signX = dx === 0 ? 1 : Math.sign(dx);
    dy = -MIN_AIM_SIN;
    dx = signX * Math.sqrt(Math.max(0, 1 - MIN_AIM_SIN * MIN_AIM_SIN));
  }
  const norm = Math.hypot(dx, dy);
  return { x: dx / norm, y: dy / norm };
}

export function rectsOverlap(
  c1: number,
  r1: number,
  w1: number,
  h1: number,
  c2: number,
  r2: number,
  w2: number,
  h2: number,
): boolean {
  return c1 < c2 + w2 && c1 + w1 > c2 && r1 < r2 + h2 && r1 + h1 > r2;
}

export function isWithinTileRadius(
  a: { col: number; row: number; gridW: 1 | 2; gridH: 1 | 2 },
  b: { col: number; row: number; gridW: 1 | 2; gridH: 1 | 2 },
  radiusTiles: number,
): boolean {
  const aLeft = a.col - radiusTiles;
  const aRight = a.col + a.gridW - 1 + radiusTiles;
  const aTop = a.row - radiusTiles;
  const aBottom = a.row + a.gridH - 1 + radiusTiles;

  const bLeft = b.col;
  const bRight = b.col + b.gridW - 1;
  const bTop = b.row;
  const bBottom = b.row + b.gridH - 1;

  return bLeft <= aRight && bRight >= aLeft && bTop <= aBottom && bBottom >= aTop;
}

export function isWithinFloatTileDistance(
  origin: MonsterEntity,
  target: MonsterEntity,
  radiusTiles: number,
): boolean {
  if (origin.id === target.id) return true;
  const c1 = gridCellCenter(origin.col, origin.row, origin.gridW, origin.gridH);
  const c2 = gridCellCenter(target.col, target.row, target.gridW, target.gridH);
  const extraHalfSpan =
    ((origin.gridW - 1 + target.gridW - 1 + origin.gridH - 1 + target.gridH - 1) * 0.25) *
    BOARD.tileSize;
  const distPx = Math.hypot(c2.x - c1.x, c2.y - c1.y);
  return distPx <= radiusTiles * BOARD.tileSize + extraHalfSpan + 2;
}

export function isCellOccupiedByMonster(
  monsters: MonsterEntity[],
  col: number,
  row: number,
): boolean {
  for (const m of monsters) {
    if (m.hp <= 0) continue;
    if (rectsOverlap(col, row, 1, 1, m.col, m.row, m.gridW, m.gridH)) {
      return true;
    }
  }
  return false;
}

export function canOccupyGrid(
  monsters: MonsterEntity[],
  col: number,
  row: number,
  gridW: 1 | 2,
  gridH: 1 | 2,
  ignoreId?: string,
): boolean {
  if (col < 0 || col + gridW > BOARD.cols || row < 0 || row + gridH > BOARD.rows - 1) {
    return false;
  }
  for (const m of monsters) {
    if (m.hp <= 0 || m.id === ignoreId) continue;
    if (rectsOverlap(col, row, gridW, gridH, m.col, m.row, m.gridW, m.gridH)) {
      return false;
    }
  }
  return true;
}

export function hasOverlappingSolidProp(
  props: BoardPropEntity[],
  col: number,
  row: number,
  gridW: 1 | 2,
  gridH: 1 | 2,
  allowPowderKeg = false,
): boolean {
  for (const p of props) {
    if (isPassThroughProp(p.kind)) continue;
    if (allowPowderKeg && p.kind === 'powder_keg') continue;
    if (rectsOverlap(col, row, gridW, gridH, p.col, p.row, 1, 1)) {
      return true;
    }
  }
  return false;
}

export function findSpawnCell(
  monsters: MonsterEntity[],
  prefCol: number,
  prefRow: number,
  gridW: 1 | 2,
  gridH: 1 | 2,
  props: BoardPropEntity[] = [],
): { col: number; row: number } | null {
  if (
    canOccupyGrid(monsters, prefCol, prefRow, gridW, gridH) &&
    !hasOverlappingSolidProp(props, prefCol, prefRow, gridW, gridH)
  ) {
    return { col: prefCol, row: prefRow };
  }
  const maxSpawnRow = Math.max(0, BOARD.rows - 2 - gridH);
  for (let row = 0; row <= maxSpawnRow; row += 1) {
    for (let offset = 0; offset <= BOARD.cols - gridW; offset += 1) {
      const col = (prefCol + offset) % (BOARD.cols - gridW + 1);
      if (
        canOccupyGrid(monsters, col, row, gridW, gridH) &&
        !hasOverlappingSolidProp(props, col, row, gridW, gridH)
      ) {
        return { col, row };
      }
    }
  }
  if (canOccupyGrid(monsters, prefCol, prefRow, gridW, gridH)) {
    return { col: prefCol, row: prefRow };
  }
  for (let row = 0; row <= maxSpawnRow; row += 1) {
    for (let offset = 0; offset <= BOARD.cols - gridW; offset += 1) {
      const col = (prefCol + offset) % (BOARD.cols - gridW + 1);
      if (canOccupyGrid(monsters, col, row, gridW, gridH)) {
        return { col, row };
      }
    }
  }
  return null;
}

export function forceClearBossFootprint(
  monsters: MonsterEntity[],
  targetCol: number,
  targetRow: number,
  gridW: 1 | 2,
  gridH: 1 | 2,
): { col: number; row: number } {
  const safeCol = Math.max(0, Math.min(BOARD.cols - gridW, targetCol));
  const safeRow = Math.max(0, Math.min(BOARD.rows - 2 - gridH, targetRow));

  const blockers = monsters.filter(
    (m) =>
      !m.isBoss &&
      !m.isMiniBoss &&
      rectsOverlap(safeCol, safeRow, gridW, gridH, m.col, m.row, m.gridW, m.gridH),
  );

  for (const blocker of blockers) {
    let relocated = false;
    outer: for (let r = BOARD.rows - 2 - blocker.gridH; r >= 0; r -= 1) {
      for (let c = 0; c <= BOARD.cols - blocker.gridW; c += 1) {
        if (rectsOverlap(safeCol, safeRow, gridW, gridH, c, r, blocker.gridW, blocker.gridH)) {
          continue;
        }
        if (canOccupyGrid(monsters, c, r, blocker.gridW, blocker.gridH, blocker.id)) {
          blocker.prevCol = blocker.col;
          blocker.prevRow = blocker.row;
          blocker.col = c;
          blocker.row = r;
          relocated = true;
          break outer;
        }
      }
    }
    if (!relocated) {
      const idx = monsters.indexOf(blocker);
      if (idx !== -1) monsters.splice(idx, 1);
    }
  }

  return { col: safeCol, row: safeRow };
}

export function computeBossSlamColumns(heroX: number): number[] {
  const heroCol = Math.max(
    0,
    Math.min(BOARD.cols - 1, Math.floor((heroX - BOARD.left) / BOARD.tileSize)),
  );
  const startCol = Math.max(0, Math.min(BOARD.cols - 3, heroCol - 1));
  return [startCol, startCol + 1, startCol + 2];
}

export function redirectSniperBall(
  state: CombatRunState,
  ball: SimBall,
  prioritizeBoss = false,
): void {
  if (state.monsters.length === 0) return;

  let bestTarget: MonsterEntity | null = null;
  let bestScore = -Infinity;

  for (const m of state.monsters) {
    if (m.hp <= 0) continue;
    let score = 0;
    if (prioritizeBoss && (m.isBoss || m.isMiniBoss)) score += 580;
    else if (m.isRanged && m.actionCd <= 1) score += 520;
    else if (m.isBoss || m.isMiniBoss) score += 340;
    else if (m.isHealer) score += 420;
    else if (m.isRanged) score += 360;
    score += (BOARD.rows - m.row) * 15;
    if (score > bestScore) {
      bestScore = score;
      bestTarget = m;
    }
  }

  if (!bestTarget) return;
  const center = gridCellCenter(
    bestTarget.col,
    bestTarget.row,
    bestTarget.gridW,
    bestTarget.gridH,
  );
  const dx = center.x - ball.x;
  const dy = center.y - ball.y;
  const dist = Math.hypot(dx, dy);
  if (dist > 1e-3) {
    const speed = Math.hypot(ball.vx, ball.vy) || BALL_SPEED;
    let nvx = (dx / dist) * speed;
    let nvy = (dy / dist) * speed;
    const minVy = speed * 0.22;
    if (Math.abs(nvy) < minVy) {
      const signY = nvy >= 0 ? 1 : -1;
      nvy = signY * minVy;
      const horizMag = Math.sqrt(Math.max(0, speed * speed - nvy * nvy));
      nvx = (nvx >= 0 ? 1 : -1) * horizMag;
    }
    if (ball.y <= BOARD.top + ball.radius + 1 && nvy < 0) {
      nvy = Math.abs(nvy);
    }
    if (ball.x <= BOARD.left + ball.radius + 1 && nvx < 0) {
      nvx = Math.abs(nvx);
    } else if (ball.x >= BOARD.right - ball.radius - 1 && nvx > 0) {
      nvx = -Math.abs(nvx);
    }
    const norm = Math.hypot(nvx, nvy) || 1;
    ball.vx = (nvx / norm) * speed;
    ball.vy = (nvy / norm) * speed;
  }
}

export function applyShallowBounceGuard(ball: SimBall): void {
  if (Math.abs(ball.vy) < 95) {
    ball.shallowWallHits += 1;
    if (ball.shallowWallHits >= 2) {
      ball.vy += (ball.vy >= 0 ? 1 : -1) * 85;
      const len = Math.hypot(ball.vx, ball.vy) || 1;
      ball.vx = (ball.vx / len) * BALL_SPEED;
      ball.vy = (ball.vy / len) * BALL_SPEED;
      ball.shallowWallHits = 0;
    }
  } else {
    ball.shallowWallHits = 0;
  }
}

export function applyVerticalColumnGuard(ball: SimBall): void {
  if (Math.abs(ball.vx) < 65) {
    const speed = Math.hypot(ball.vx, ball.vy) || BALL_SPEED;
    let dir = ball.id % 2 === 0 ? 1 : -1;
    if (ball.x <= BOARD.left + ball.radius + 24) {
      dir = 1;
    } else if (ball.x >= BOARD.right - ball.radius - 24) {
      dir = -1;
    }
    ball.vx += dir * 115;
    const len = Math.hypot(ball.vx, ball.vy) || 1;
    ball.vx = (ball.vx / len) * speed;
    ball.vy = (ball.vy / len) * speed;
  }
}

export function enterBossDeathClimax(state: CombatRunState): void {
  state.phase = 'boss_death_climax';
  state.phaseElapsedMs = 0;
  state.phaseDurationMs = BOSS_DEATH_CLIMAX_MS;
  state.balls = [];
  state.launchQueue = [];
  state.enemyProjectiles = [];
  state.events.push({
    type: 'vfx_explosion',
    x: BOARD.width * 0.5,
    y: BOARD.top + BOARD.tileSize * 2,
    radius: 210,
    color: 0xfbbf24,
  });
}

export function enterDefeatClimax(state: CombatRunState): void {
  state.heroHp = 0;
  state.phase = 'defeat_climax';
  state.phaseElapsedMs = 0;
  state.phaseDurationMs = DEFEAT_CLIMAX_MS;
  state.balls = [];
  state.launchQueue = [];
  state.enemyProjectiles = [];
}

export function buildDeterministicArcaneEvent(
  state: CombatRunState,
  wave: number,
): PendingArcaneEvent {
  const normalCount = state.ballDeck.filter((b) => b === 'normal').length;
  const canOfferDeckCull = normalCount >= 1 && state.ballDeck.length > 2;
  const canOfferTransmute = normalCount >= 2;
  const candidatePool = ARCANE_WORKSHOP_EVENTS.filter((ev) => {
    if (ev.eventId === 'workshop_deck_forge' && !canOfferDeckCull) return false;
    if (ev.eventId === 'alchemist_transmute' && !canOfferTransmute) return false;
    return true;
  });
  const pool = candidatePool.length > 0 ? candidatePool : ARCANE_WORKSHOP_EVENTS;
  const poolLen = pool.length;
  const primaryWave = state.mode === 'daily_bounty' ? 3 : state.maxWaves <= 6 ? 4 : 5;
  const primaryIdx = pureHash(state.seed, state.chapterId, primaryWave) % poolLen;
  let pickedIdx = primaryIdx;
  if (wave !== primaryWave && poolLen > 1) {
    const offset = 1 + (pureHash(state.seed, state.chapterId, wave) % (poolLen - 1));
    pickedIdx = (primaryIdx + offset) % poolLen;
  }
  const tpl = pool[pickedIdx]!;
  if (tpl.eventId === 'wandering_merchant') {
    const ch = state.mode === 'endless_tower' ? Math.max(1, Math.ceil(wave / 2)) : Math.max(1, state.chapterId);
    const price = Math.round(120 + ch * 18);
    const priced = [price, Math.round(price * 0.6), Math.round(price * 0.8)];
    return {
      eventId: tpl.eventId,
      wave,
      title: tpl.title,
      subtitle: `${tpl.subtitle}（当前持有 ${Math.round(state.goldCollected)} 金币）`,
      choices: [
        { ...tpl.choices[0], costChip: `💰${priced[0]}` },
        { ...tpl.choices[1], costChip: `💰${priced[1]}` },
        { ...tpl.choices[2], costChip: `💰${priced[2]}` },
      ],
    };
  }
  return {
    eventId: tpl.eventId,
    wave,
    title: tpl.title,
    subtitle: tpl.subtitle,
    choices: [
      { ...tpl.choices[0] },
      { ...tpl.choices[1] },
      { ...tpl.choices[2] },
    ],
  };
}

export function deriveInitialRunLoadout(
  save: PersistentSave,
  chapter: ChapterConfig,
  heroMaxHp: number,
): InitialRunLoadout {
  const staffTier = save.equipped?.staff?.tier ?? 0;
  const robeTier = save.equipped?.robe?.tier ?? 0;
  const ringTier = save.equipped?.ring?.tier ?? 0;
  const crownTier = save.equipped?.crown?.tier ?? 0;
  const bracerTier = save.equipped?.bracer?.tier ?? 0;
  const bootsTier = save.equipped?.boots?.tier ?? 0;

  const arsenalLv = Math.max(0, save.talents?.arsenal ?? 0);
  const precisionLv = Math.max(0, save.talents?.precision ?? 0);
  const ricochetLv = Math.max(0, save.talents?.ricochet ?? 0);
  const aegisLv = Math.max(0, save.talents?.aegis ?? 0);
  const manaFlowLv = Math.max(0, save.talents?.mana_flow ?? 0);
  const fortuneLv = Math.max(0, save.talents?.fortune ?? 0);
  const giantSlayerLv = Math.max(0, save.talents?.giant_slayer ?? 0);

  const rawPetId = save.activePetId ?? null;
  const rawPetLv = rawPetId ? (save.unlockedPets?.[rawPetId] ?? 0) : 0;
  const activePetId = rawPetId && rawPetLv > 0 ? rawPetId : null;
  const petLevel = activePetId ? Math.max(1, Math.min(MAX_PET_LEVEL, rawPetLv)) : 0;

  // Fallback to arcane_apprentice ★1 when loading legacy saves without mages roster
  const activeMageId: MageHeroId =
    save.activeMageId && MAGE_HERO_META[save.activeMageId]
      ? save.activeMageId
      : 'arcane_apprentice';
  const mageState = save.mages?.[activeMageId];
  const mageStars = (mageState?.stars ?? 1) as 1 | 2 | 3 | 4 | 5;
  const mageMeta = MAGE_HERO_META[activeMageId];
  const hasExplicitMageRoster = Boolean(save.mages);

  // Aggregate 6-slot inherent secondary traits, set bonuses, random affixes, S-grade relics, and keystones
  const activeSetCounts = computeEquippedSetCounts(save.equipped ?? {});
  const activeRelicGearIds: RelicGearId[] = [];
  const activeKeystoneIds: TalentKeystoneId[] = Array.isArray(save.unlockedKeystones)
    ? [...save.unlockedKeystones]
    : [];

  let affixCritAdd = 0;
  let affixWallBounceAdd = 0;
  let affixBossBreakAdd = 0;
  let affixReactionAdd = 0;
  let affixFlankAdd = 0;
  let affixUltChargeAdd = 0;
  let affixWaveShieldAdd = 0;

  let slotElemDmgAdd = 0;
  let slotArmorRedAdd = 0;
  let slotCritAdd = 0;
  let slotCritDmgAdd = 0;
  let slotUltChargeAdd = 0;
  let slotStarterManaAdd = 0;
  let slotWallBounceAdd = 0;
  let slotBossBreakAdd = 0;
  let slotWaveShieldAdd = 0;
  let extraWaveTacticalSteps = 0;
  const gearExtras: GearExtras = { fire: 0, frost: 0, thunder: 0, pierce: 0, pet: 0, killHeal: 0 };

  for (const slot of ALL_EQUIP_SLOTS) {
    const piece = save.equipped?.[slot];
    if (!piece) continue;
    const sec = getGearSlotSecondaryBonus(slot, piece.tier);
    slotElemDmgAdd += sec.elemDmgBonus ?? 0;
    slotArmorRedAdd += sec.armorReduction ?? 0;
    slotCritAdd += sec.critRate ?? 0;
    slotCritDmgAdd += sec.critDmgBonus ?? 0;
    slotUltChargeAdd += sec.ultCharge ?? 0;
    slotStarterManaAdd += sec.starterMana ?? 0;
    slotWallBounceAdd += sec.wallBounce ?? 0;
    slotBossBreakAdd += sec.bossBreak ?? 0;
    slotWaveShieldAdd += sec.waveShield ?? 0;
    extraWaveTacticalSteps += sec.extraTacticalSteps ?? 0;

    if (piece.relicId && !activeRelicGearIds.includes(piece.relicId)) {
      activeRelicGearIds.push(piece.relicId);
    }
    if (Array.isArray(piece.affixes)) {
      for (const af of piece.affixes) {
        switch (af.kind) {
          case 'crit_rate':
            affixCritAdd += af.value;
            break;
          case 'wall_bounce':
            affixWallBounceAdd += af.value;
            break;
          case 'boss_break':
            affixBossBreakAdd += af.value;
            break;
          case 'reaction_dmg':
            affixReactionAdd += af.value;
            break;
          case 'flank_dmg':
            affixFlankAdd += af.value;
            break;
          case 'ult_charge':
            affixUltChargeAdd += af.value;
            break;
          case 'wave_shield':
            affixWaveShieldAdd += af.value;
            break;
          case 'atk_pct':
            break;
          // v7.2 affixes
          case 'fire_dmg':
            gearExtras.fire += af.value;
            break;
          case 'frost_dmg':
            gearExtras.frost += af.value;
            break;
          case 'thunder_dmg':
            gearExtras.thunder += af.value;
            break;
          case 'pierce_dmg':
            gearExtras.pierce += af.value;
            break;
          case 'pet_dmg':
            gearExtras.pet += af.value;
            break;
          case 'kill_heal':
            gearExtras.killHeal += af.value;
            break;
        }
      }
    }
  }

  // v7.0: Pure starter deck of 5 normal balls; elemental balls come from upgrades, T3 staff, owl pet, or mage star kit
  const starterDeck: BallKind[] = ['normal', 'normal', 'normal', 'normal', 'normal'];
  if (bootsTier >= 3) {
    starterDeck.push('normal');
  }
  for (let i = 0; i < arsenalLv; i += 1) {
    starterDeck.push('normal');
  }
  if (staffTier >= 3) {
    starterDeck.push('lightning');
  }
  if (activePetId === 'thunder_owl') {
    starterDeck.push('lightning');
  }
  starterDeck.push(...mageMeta.getStarterExtraBalls(mageStars));

  if (activeRelicGearIds.includes('relic_boots_windwalker')) {
    extraWaveTacticalSteps += 1;
  }
  // v7.2 sets & S-relics
  if (activeRelicGearIds.includes('relic_boots_tide')) extraWaveTacticalSteps += 1;
  if ((activeSetCounts.storm_herald ?? 0) >= 2) gearExtras.thunder += 0.15;
  if ((activeSetCounts.bone_reaper ?? 0) >= 2) gearExtras.pierce += 0.15;
  if ((activeSetCounts.beast_bond ?? 0) >= 2) gearExtras.pet += 0.25;
  if ((activeSetCounts.beast_bond ?? 0) >= 4) gearExtras.pet += 0.5;
  if (activeRelicGearIds.includes('relic_ring_beastlord')) gearExtras.pet += 0.6;
  // keep kill heal from stacking into a second health bar
  gearExtras.killHeal = Math.min(0.012, gearExtras.killHeal);

  const mageCritAdd =
    activeMageId === 'shadow_trickster'
      ? 0.12
      : activeMageId === 'bone_necromancer'
        ? 0.1
        : 0;
  const setCritAdd = (activeSetCounts.shadow_stalker ?? 0) >= 2 ? 0.1 : 0;
  const phoenixRingCritAdd = activeRelicGearIds.includes('relic_ring_phoenix') ? 0.1 : 0;
  const critRate = Math.min(
    0.95,
    Number(
      (
        0.08 +
        slotCritAdd +
        (ringTier >= 3 ? 0.05 : 0) +
        (activePetId === 'thunder_owl' ? 0.08 : 0) +
        precisionLv * 0.02 +
        mageCritAdd +
        setCritAdd +
        phoenixRingCritAdd +
        affixCritAdd
      ).toFixed(4),
    ),
  );

  // v7.1: gear crit-damage bonus capped at +150% (crit hits ≤ 3.25×)
  const gearCritDmgBonus = Number(
    Math.min(
      1.5,
      slotCritDmgAdd + (activeRelicGearIds.includes('relic_ring_phoenix') ? 0.3 : 0),
    ).toFixed(4),
  );
  const gearElemDmgBonus = Number(slotElemDmgAdd.toFixed(4));
  const gearArmorReduction = Math.min(
    0.45,
    Number(
      (
        slotArmorRedAdd +
        ((activeSetCounts.verdant_pact ?? 0) >= 2 ? 0.06 : 0) +
        (activeRelicGearIds.includes('relic_robe_dragonscale') ? 0.1 : 0)
      ).toFixed(4),
    ),
  );

  // Gate arcane_apprentice ★1 wall bounce bonus on explicit v4+ mages roster to preserve legacy save baselines
  const apprenticeWallAdd =
    activeMageId === 'arcane_apprentice'
      ? mageStars >= 2
        ? 0.14
        : hasExplicitMageRoster
          ? 0.08
          : 0
      : 0;
  const stormSetWallAdd = (activeSetCounts.arcane_storm ?? 0) >= 2 ? 0.12 : 0;
  const wallBounceBonus = Number(
    (
      slotWallBounceAdd +
      (bracerTier >= 3 ? 0.08 : 0) +
      ricochetLv * 0.04 +
      apprenticeWallAdd +
      stormSetWallAdd +
      affixWallBounceAdd
    ).toFixed(4),
  );

  const bossDamageBonus = Number(
    (
      giantSlayerLv * 0.05 +
      // v7.1: the 首领削韧 affix only feeds bossBreakMultiplier (it used to count twice)
      ((activeSetCounts.titan_breaker ?? 0) >= 2 ? 0.12 : 0)
    ).toFixed(4),
  );
  const robeWaveHealRatio = Number(
    (
      (activeRelicGearIds.includes('relic_robe_astral') ? 0.1 : robeTier >= 3 ? 0.06 : 0) +
      ((activeSetCounts.verdant_pact ?? 0) >= 2 ? 0.04 : 0)
    ).toFixed(4),
  );

  const hasSolsticeCrown = activeRelicGearIds.includes('relic_crown_solstice');
  const chronoManaAdd = (activeSetCounts.chrono_weaver ?? 0) >= 2 ? 20 : 0;
  const rawBaseMana = manaFlowLv * 6 + slotStarterManaAdd + chronoManaAdd;
  const crownBoostedMana = crownTier >= 3 ? Math.max(40, rawBaseMana) : rawBaseMana;
  const manaCharge = hasSolsticeCrown
    ? Math.min(200, crownBoostedMana + 40)
    : Math.min(100, crownBoostedMana);

  const waveStartShieldRatio = Number(
    (
      slotWaveShieldAdd +
      ((activeSetCounts.radiant_aegis ?? 0) >= 2 ? 0.08 : 0) +
      (activeMageId === 'ember_pyromancer' ? 0.16 : 0) +
      (activeMageId === 'arcane_apprentice' && mageStars >= 3 ? 0.05 : 0) +
      (activeMageId === 'tide_siren' ? (mageStars >= 4 ? 0.12 : 0.08) : 0) +
      (activeMageId === 'totem_shaman' ? 0.06 : 0) +
      (activeMageId === 'frost_witch_mage' ? 0.06 : 0) +
      affixWaveShieldAdd
    ).toFixed(4),
  );
  const starterShield = Math.min(
    Math.floor(heroMaxHp * MAX_SHIELD_RATIO),
    (aegisLv > 0 ? Math.round(heroMaxHp * aegisLv * 0.04) : 0) +
      (waveStartShieldRatio > 0 ? Math.round(heroMaxHp * waveStartShieldRatio) : 0) +
      (activeRelicGearIds.includes('relic_boots_tide') ? Math.round(heroMaxHp * 0.08) : 0),
  );

  const modifierId = chapter.modifierId;
  const goldDropMultiplier = Number(
    (
      1 +
      fortuneLv * 0.06 +
      (activePetId === 'gold_slime' ? 0.25 : 0) +
      (modifierId === 'treasure_trove' ? 0.4 : 0) +
      ((activeSetCounts.fortune_seeker ?? 0) >= 2 ? 0.2 : 0) +
      (activeRelicGearIds.includes('relic_crown_fortune') ? 0.35 : 0)
    ).toFixed(4),
  );

  const freezeChanceBonus = Number(
    (
      (activeMageId === 'frost_archmage' ? 0.15 : 0) +
      (activeMageId === 'tide_siren' ? 0.1 : 0) +
      (activeMageId === 'frost_witch_mage' ? (mageStars >= 3 ? 0.14 : 0.08) : 0) +
      ((activeSetCounts.frost_soul ?? 0) >= 2 ? 0.12 : 0)
    ).toFixed(4),
  );

  const reactionDamageBonus = Number(
    (
      (activeMageId === 'frost_archmage' ? (mageStars >= 4 ? 0.35 : 0.2) : 0) +
      (activeMageId === 'ember_pyromancer' ? (mageStars >= 2 ? 0.4 : 0.25) : 0) +
      (activeMageId === 'totem_shaman' ? (mageStars >= 3 ? 0.3 : 0.2) : 0) +
      (activeMageId === 'tide_siren' ? (mageStars >= 4 ? 0.3 : 0.2) : 0) +
      (activeMageId === 'frost_witch_mage' ? (mageStars >= 4 ? 0.3 : 0.2) : 0) +
      ((activeSetCounts.inferno_core ?? 0) >= 2 ? 0.22 : 0) +
      (activeRelicGearIds.includes('relic_staff_frostfire') ? 0.4 : 0) +
      affixReactionAdd
    ).toFixed(4),
  );

  const flankDamageBonus = Number(
    (
      (activeMageId === 'shadow_trickster' ? (mageStars >= 2 ? 0.35 : 0.2) : 0) +
      (activeMageId === 'bone_necromancer' ? (mageStars >= 3 ? 0.3 : 0.2) : 0) +
      ((activeSetCounts.shadow_stalker ?? 0) >= 2 ? 0.2 : 0) +
      (activeRelicGearIds.includes('relic_boots_phantom') ? 0.25 : 0) +
      affixFlankAdd
    ).toFixed(4),
  );

  const bossBreakMultiplier = Number(
    (
      1 +
      slotBossBreakAdd +
      ((activeSetCounts.titan_breaker ?? 0) >= 2 ? 0.2 : 0) +
      (activeRelicGearIds.includes('relic_bracer_gravity') ? 0.25 : 0) +
      (activeMageId === 'ember_pyromancer' && mageStars >= 2 ? 0.25 : 0) +
      affixBossBreakAdd
    ).toFixed(4),
  );

  const ultChargeMultiplier = Number(
    (
      1 +
      slotUltChargeAdd +
      (activeMageId === 'void_chronomancer' ? (mageStars >= 2 ? 0.3 : 0.18) : 0) +
      ((activeSetCounts.arcane_storm ?? 0) >= 2 ? 0.18 : 0) +
      affixUltChargeAdd
    ).toFixed(4),
  );

  const starterEvade = activeMageId === 'shadow_trickster' && mageStars >= 3 ? 1 : 0;

  return {
    activePetId,
    petLevel,
    activeMageId,
    mageStars,
    activeSetCounts,
    activeRelicGearIds,
    activeKeystoneIds,
    starterDeck,
    critRate,
    wallBounceBonus,
    bossDamageBonus,
    robeWaveHealRatio,
    manaCharge,
    waveStartShieldRatio,
    starterShield,
    modifierId,
    goldDropMultiplier,
    freezeChanceBonus,
    reactionDamageBonus,
    flankDamageBonus,
    bossBreakMultiplier,
    ultChargeMultiplier,
    gearArmorReduction,
    gearElemDmgBonus,
    gearCritDmgBonus,
    extraWaveTacticalSteps,
    gearExtras,
    starterEvade,
    launchIntervalMs: mageMeta.launchIntervalMs,
  };
}

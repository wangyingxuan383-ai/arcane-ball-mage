import {
  type ChapterConfig,
  MONSTER_META,
  REALM_CONFIGS,
  SKILL_UPGRADES,
  computeHeroTotalStats,
  getChapterById,
} from './catalog';
import {
  type AimLinePreview,
  BOARD,
  type BallKind,
  type BattleMode,
  type BoardPropEntity,
  type BoardPropKind,
  type CombatRunState,
  type EliteAffixId,
  type EnemyProjectileEntity,
  type GearSetId,
  type GearSlotId,
  type IncomingThreatPreview,
  type MageHeroId,
  type MonsterEntity,
  type MonsterKind,
  type PendingArcaneEvent,
  type PersistentSave,
  type RelicGearId,
  type RunRelicId,
  type SimBall,
  type SkillUpgradeDef,
  type TalentKeystoneId,
  type Vec2,
  type WorldLootDrop,
  gridCellCenter,
  gridCellFeetPos,
} from './contracts';
import {
  ALL_RUN_RELIC_IDS,
  ARCANE_WORKSHOP_EVENTS,
  MAGE_HERO_META,
  RUN_RELIC_META,
  computeEquippedSetCounts,
  computeMageSchoolVsBossMultiplier,
} from './mageArsenalCatalog';

const FIXED_PHYSICS_DT = 1 / 240;
const BALL_SPEED = 980;
const RETURN_SLIDE_SPEED = 2400;
const DEFAULT_LAUNCH_INTERVAL_MS = 65;
const LAUNCH_ORIGIN_OFFSET_Y = 18;
const MIN_AIM_SIN = Math.sin((10 * Math.PI) / 180);

const MONSTER_HITBOX_INSET = 4;
const MONSTER_CORNER_RADIUS = 8;
const PASS_THROUGH_PROP_RADIUS = 34;
const MAX_ACTIVE_BALLS_CAP = 28;
const MAX_ACTIVE_PROPS = 5;

const BASELINE_HERO_ATK = 100;
const BASELINE_HERO_MAX_HP = 1000;

const HERO_CATCH_DURATION_MS = 260;
const ENEMY_ATTACK_ACTIVE_MS = 620;
const ENEMY_ATTACK_IDLE_MS = 80;
const ENEMY_MARCH_DURATION_MS = 380;
const BOSS_DEATH_CLIMAX_MS = 1250;
const DEFEAT_CLIMAX_MS = 750;
const VICTORY_CEREMONY_MS = 2350;
const DEFEAT_SCREEN_MS = 850;

const ALL_EQUIP_SLOTS: readonly GearSlotId[] = [
  'staff',
  'robe',
  'ring',
  'crown',
  'bracer',
  'boots',
];

interface InternalCounters {
  nextBallId: number;
  nextProjectileId: number;
  nextLootId: number;
  nextMonsterSeq: number;
  nextPropSeq: number;
  lastPetSupportTurn: number;
  launchedInVolley: number;
  totalInVolley: number;
  hourglassBonusStartIdx: number;
  infernoMeteorGuard: boolean;
  marchedMonsterIdsThisPhase: Set<string>;
}

const runtimeCounters = new WeakMap<CombatRunState, InternalCounters>();

function getCounters(state: CombatRunState): InternalCounters {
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
      lastPetSupportTurn: -1,
      launchedInVolley: restoredLaunched,
      totalInVolley: restoredTotal,
      hourglassBonusStartIdx: restoredHourglassStart,
      infernoMeteorGuard: false,
      marchedMonsterIdsThisPhase: new Set<string>(),
    };
    runtimeCounters.set(state, counters);
  }
  return counters;
}

function pureHash(seed: number, a: number, b: number): number {
  let h = (seed ^ Math.imul(a + 1, 0x9e3779b9) ^ Math.imul(b + 1, 0x85ebca6b)) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

function nextRandom(state: CombatRunState): number {
  let t = (state.rngState + 0x6d2b79f5) | 0;
  state.rngState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function hasRunRelic(state: CombatRunState, relicId: RunRelicId): boolean {
  return Array.isArray(state.runRelics) && state.runRelics.includes(relicId);
}

function hasRelicGear(state: CombatRunState, relicId: RelicGearId): boolean {
  return Array.isArray(state.activeRelicGearIds) && state.activeRelicGearIds.includes(relicId);
}

function hasKeystone(state: CombatRunState, keystoneId: TalentKeystoneId): boolean {
  return Array.isArray(state.activeKeystoneIds) && state.activeKeystoneIds.includes(keystoneId);
}

function getSetCount(state: CombatRunState, setId: GearSetId): number {
  return state.activeSetCounts?.[setId] ?? 0;
}

function addManaCharge(state: CombatRunState, baseDelta: number, applyEfficiency = true): void {
  if (baseDelta <= 0) return;
  const effMult = applyEfficiency
    ? (state.ultChargeMultiplier ?? 1) * (hasRunRelic(state, 'relic_mana_chalice') ? 1.35 : 1)
    : 1;
  const gain = Math.max(1, Math.round(baseDelta * effMult));
  state.manaCharge = Math.min(200, state.manaCharge + gain);
}

function isPassThroughProp(kind: BoardPropKind): boolean {
  return kind === 'clone_gate' || kind === 'portal_in' || kind === 'portal_out';
}

function grantRunRelicDeterministic(
  state: CombatRunState,
  salt: number,
  preferMythic = false,
): RunRelicId | null {
  if (!Array.isArray(state.runRelics)) {
    state.runRelics = [];
  }
  const unowned = ALL_RUN_RELIC_IDS.filter((id) => !state.runRelics.includes(id));
  if (unowned.length === 0) return null;

  const pool = preferMythic
    ? unowned.filter((id) => RUN_RELIC_META[id].rarity === 'mythic')
    : unowned;
  const effectivePool = pool.length > 0 ? pool : unowned;
  const picked =
    effectivePool[pureHash(state.seed, state.wave + salt, state.runRelics.length) % effectivePool.length]!;

  state.runRelics.push(picked);
  state.events.push({
    type: 'relic_obtained',
    relicId: picked,
  });

  if (picked === 'relic_aegis_crest') {
    const shieldGain = Math.round(state.heroMaxHp * 0.12);
    state.heroShield = Math.min(state.heroMaxHp * 2, state.heroShield + shieldGain);
    state.events.push({
      type: 'hero_healed',
      amount: 0,
      shieldGained: shieldGain,
    });
  }
  return picked;
}

function getEffectiveChapterConfig(state: CombatRunState, wave = state.wave): ChapterConfig {
  const base = getChapterById(state.mode === 'endless_tower' ? 0 : state.chapterId);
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

function computeXpToNext(level: number): number {
  return Math.round(125 * (1 + (Math.max(1, level) - 1) * 0.28));
}

function clampLandingX(x: number): number {
  return Math.max(BOARD.left + 32, Math.min(BOARD.right - 32, x));
}

function normalizeAimVector(rawAimVec: Vec2): Vec2 {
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

interface WaveSpawnSpec {
  kind: MonsterKind;
  col: number;
  row: number;
  gridW?: 1 | 2;
  gridH?: 1 | 2;
  isBoss?: boolean;
  isMiniBoss?: boolean;
  customName?: string;
  actionCd?: number;
}

function buildChapter1Blueprint(wave: number, chapter: ChapterConfig): WaveSpawnSpec[] {
  switch (wave) {
    case 1:
      return [
        { kind: 'slime', col: 1, row: 1 },
        { kind: 'slime', col: 3, row: 1 },
        { kind: 'slime', col: 4, row: 1 },
      ];
    case 2:
      return [
        { kind: 'fire_bat', col: 2, row: 1 },
        { kind: 'slime', col: 1, row: 1 },
        { kind: 'slime', col: 3, row: 1 },
        { kind: 'slime', col: 2, row: 0 },
      ];
    case 3:
      return [
        { kind: 'archer', col: 3, row: 0, actionCd: 1 },
        { kind: 'slime', col: 1, row: 1 },
        { kind: 'slime', col: 4, row: 1 },
      ];
    case 4:
      return [
        { kind: 'orc_shield', col: 2, row: 2 },
        { kind: 'archer', col: 2, row: 1, actionCd: 1 },
        { kind: 'slime', col: 0, row: 1 },
        { kind: 'slime', col: 5, row: 1 },
      ];
    case 5:
      return [
        { kind: 'fire_bat', col: 2, row: 2 },
        { kind: 'slime', col: 1, row: 1 },
        { kind: 'slime', col: 2, row: 1 },
        { kind: 'slime', col: 3, row: 1 },
        { kind: 'slime', col: 1, row: 2 },
        { kind: 'slime', col: 3, row: 2 },
      ];
    case 6:
      return [
        { kind: 'orc_shield', col: 1, row: 2 },
        { kind: 'orc_shield', col: 4, row: 2 },
        { kind: 'shaman', col: 2, row: 1, actionCd: 1 },
        { kind: 'slime', col: 3, row: 2 },
      ];
    case 7:
      return [
        { kind: 'orc_shield', col: 1, row: 2 },
        { kind: 'orc_shield', col: 4, row: 2 },
        { kind: 'archer', col: 1, row: 1, actionCd: 1 },
        { kind: 'archer', col: 4, row: 1, actionCd: 2 },
        { kind: 'fire_bat', col: 2, row: 2 },
      ];
    case 8:
      return [
        { kind: 'fire_bat', col: 3, row: 2 },
        { kind: 'slime', col: 1, row: 2 },
        { kind: 'slime', col: 2, row: 1 },
        { kind: 'slime', col: 3, row: 1 },
        { kind: 'slime', col: 4, row: 2 },
      ];
    case 9:
      return [
        { kind: 'necromancer', col: 4, row: 1, actionCd: 2 },
        { kind: 'archer', col: 1, row: 1, actionCd: 1 },
        { kind: 'orc_shield', col: 4, row: 2 },
        { kind: 'slime', col: 2, row: 2 },
      ];
    case 10:
      return [
        {
          kind: chapter.bossKind,
          col: 2,
          row: 1,
          gridW: 2,
          gridH: 2,
          isMiniBoss: true,
          customName: `${MONSTER_META[chapter.bossKind].name}·先锋`,
          actionCd: 2,
        },
        { kind: 'archer', col: 0, row: 1, actionCd: 1 },
        { kind: 'shaman', col: 5, row: 1, actionCd: 2 },
        { kind: 'fire_bat', col: 1, row: 2 },
      ];
    case 11:
      return [
        { kind: 'fire_bat', col: 2, row: 2 },
        { kind: 'slime', col: 0, row: 1 },
        { kind: 'slime', col: 1, row: 1 },
        { kind: 'slime', col: 2, row: 1 },
        { kind: 'slime', col: 3, row: 1 },
        { kind: 'slime', col: 1, row: 2 },
        { kind: 'slime', col: 3, row: 2 },
      ];
    case 12:
      return [
        { kind: 'necromancer', col: 1, row: 1, actionCd: 1 },
        { kind: 'orc_shield', col: 1, row: 2 },
        { kind: 'slime', col: 3, row: 2 },
        { kind: 'slime', col: 4, row: 2 },
      ];
    case 13:
      return [
        { kind: 'orc_shield', col: 2, row: 2 },
        { kind: 'orc_shield', col: 3, row: 2 },
        { kind: 'shaman', col: 2, row: 1, actionCd: 1 },
        { kind: 'archer', col: 5, row: 1, actionCd: 1 },
        { kind: 'fire_bat', col: 4, row: 2 },
      ];
    case 14:
      return [
        { kind: 'necromancer', col: 1, row: 1, actionCd: 1 },
        { kind: 'necromancer', col: 4, row: 1, actionCd: 2 },
        { kind: 'orc_shield', col: 2, row: 2 },
        { kind: 'slime', col: 0, row: 2 },
        { kind: 'slime', col: 5, row: 2 },
      ];
    case 15:
      return [
        { kind: 'fire_bat', col: 1, row: 2 },
        { kind: 'fire_bat', col: 3, row: 2 },
        { kind: 'fire_bat', col: 4, row: 2 },
        { kind: 'slime', col: 1, row: 1 },
        { kind: 'slime', col: 2, row: 1 },
        { kind: 'slime', col: 4, row: 1 },
      ];
    case 16:
      return [
        { kind: 'orc_shield', col: 1, row: 2 },
        { kind: 'orc_shield', col: 4, row: 2 },
        { kind: 'shaman', col: 1, row: 1, actionCd: 1 },
        { kind: 'necromancer', col: 4, row: 1, actionCd: 2 },
        { kind: 'archer', col: 2, row: 1, actionCd: 1 },
      ];
    case 17:
      return [
        { kind: 'necromancer', col: 3, row: 1, actionCd: 2 },
        { kind: 'archer', col: 0, row: 1, actionCd: 1 },
        { kind: 'archer', col: 5, row: 1, actionCd: 2 },
        { kind: 'orc_shield', col: 3, row: 2 },
        { kind: 'fire_bat', col: 2, row: 2 },
      ];
    case 18:
      return [
        { kind: 'orc_shield', col: 1, row: 2 },
        { kind: 'orc_shield', col: 4, row: 2 },
        { kind: 'necromancer', col: 1, row: 1, actionCd: 2 },
        { kind: 'shaman', col: 3, row: 1, actionCd: 1 },
        { kind: 'archer', col: 4, row: 1, actionCd: 1 },
        { kind: 'fire_bat', col: 2, row: 2 },
        { kind: 'fire_bat', col: 5, row: 2 },
      ];
    case 19:
      return [
        { kind: 'slime', col: 1, row: 1 },
        { kind: 'slime', col: 4, row: 1 },
      ];
    case 20:
    default:
      return [
        {
          kind: chapter.bossKind,
          col: 2,
          row: 1,
          gridW: 2,
          gridH: 2,
          isBoss: true,
          customName: chapter.bossName,
          actionCd: 2,
        },
        { kind: 'orc_shield', col: 0, row: 2 },
        { kind: 'archer', col: 5, row: 1, actionCd: 1 },
      ];
  }
}

function isCampaignMiniBossWave(wave: number, maxWaves: number): boolean {
  if (wave >= maxWaves) return false;
  if (maxWaves <= 15) return wave === 8;
  if (maxWaves <= 20) return wave === 10;
  if (maxWaves <= 25) return wave === 10 || wave === 18;
  return wave === 10 || wave === 20;
}

function buildDynamicWaveBlueprint(
  state: CombatRunState,
  wave: number,
  chapter: ChapterConfig,
): WaveSpawnSpec[] {
  const isEndless = state.mode === 'endless_tower';
  const chId = isEndless ? Math.max(4, Math.ceil(wave / 2)) : state.chapterId;

  if (isEndless && wave % 10 === 0) {
    const rangedEscort: MonsterKind = wave >= 20 ? 'frost_witch' : 'archer';
    const vanguardEscort: MonsterKind = wave >= 20 ? 'gargoyle' : 'orc_shield';
    return [
      {
        kind: chapter.bossKind,
        col: 2,
        row: 1,
        gridW: 2,
        gridH: 2,
        isBoss: true,
        customName: chapter.bossName,
        actionCd: 2,
      },
      { kind: vanguardEscort, col: 0, row: 1 },
      { kind: 'orc_shield', col: 1, row: 2 },
      { kind: rangedEscort, col: 5, row: 1, actionCd: 1 },
      ...(wave >= 20 ? [{ kind: 'shaman' as const, col: 4, row: 0, actionCd: 2 }] : []),
    ];
  }

  if (isEndless && wave % 10 === 5) {
    return [
      {
        kind: chapter.bossKind,
        col: 2,
        row: 1,
        gridW: 2,
        gridH: 2,
        isMiniBoss: true,
        customName: `${chapter.bossName}·先锋`,
        actionCd: 2,
      },
      { kind: 'orc_shield', col: 1, row: 2 },
      { kind: wave >= 15 ? 'frost_witch' : 'archer', col: 0, row: 1, actionCd: 1 },
      { kind: 'fire_bat', col: 5, row: 1 },
    ];
  }

  if (!isEndless && wave >= state.maxWaves) {
    const vanguardKind: MonsterKind =
      state.modifierId === 'shield_fortress' || chId >= 4 ? 'gargoyle' : 'orc_shield';
    const rangedKind: MonsterKind =
      state.modifierId === 'frost_vein' || chId >= 3 ? 'frost_witch' : 'archer';
    return [
      {
        kind: chapter.bossKind,
        col: 2,
        row: 1,
        gridW: 2,
        gridH: 2,
        isBoss: true,
        customName: chapter.bossName,
        actionCd: 2,
      },
      { kind: vanguardKind, col: 0, row: 2 },
      { kind: 'orc_shield', col: 1, row: 2 },
      { kind: rangedKind, col: 5, row: 1, actionCd: 1 },
      { kind: 'shaman', col: 4, row: 0, actionCd: 2 },
    ];
  }

  if (!isEndless && isCampaignMiniBossWave(wave, state.maxWaves)) {
    return [
      {
        kind: chapter.bossKind,
        col: 2,
        row: 1,
        gridW: 2,
        gridH: 2,
        isMiniBoss: true,
        customName: `${MONSTER_META[chapter.bossKind].name}·先锋`,
        actionCd: 2,
      },
      { kind: 'orc_shield', col: 1, row: 2 },
      { kind: chId >= 3 ? 'frost_witch' : 'archer', col: 0, row: 1, actionCd: 1 },
      { kind: 'shaman', col: 5, row: 0, actionCd: 2 },
    ];
  }

  if (!isEndless && wave === state.maxWaves - 1) {
    const specs: WaveSpawnSpec[] = [
      { kind: 'orc_shield', col: 1, row: 2 },
      { kind: 'slime', col: 2, row: 1 },
      { kind: chId >= 3 ? 'void_assassin' : 'fire_bat', col: 4, row: 1 },
      { kind: 'archer', col: 5, row: 0, actionCd: 1 },
    ];
    if (state.modifierId === 'treasure_trove') {
      specs.push({ kind: 'mimic_chest', col: 0, row: 0 });
    }
    return specs;
  }

  if (wave === 1) {
    const frontKind: MonsterKind =
      state.modifierId === 'shield_fortress' ? 'orc_shield' : chId >= 3 ? 'gargoyle' : 'orc_shield';
    return [
      { kind: frontKind, col: 1, row: 2 },
      { kind: 'slime', col: 3, row: 1 },
      { kind: chId >= 4 ? 'gargoyle' : 'slime', col: 4, row: 2 },
      { kind: 'archer', col: 2, row: 0, actionCd: 2 },
    ];
  }
  if (wave === 2) {
    return [
      { kind: 'orc_shield', col: 2, row: 2 },
      { kind: 'fire_bat', col: 3, row: 1 },
      { kind: 'slime', col: 1, row: 1 },
      { kind: chId >= 3 ? 'void_assassin' : 'fire_bat', col: 5, row: 1 },
      { kind: chId >= 2 ? 'frost_witch' : 'archer', col: 4, row: 0, actionCd: 1 },
    ];
  }

  const pattern = (wave + chId) % 8;
  const specs: WaveSpawnSpec[] = [];

  switch (pattern) {
    case 0:
      specs.push(
        { kind: chId >= 3 ? 'gargoyle' : 'orc_shield', col: 1, row: 2 },
        { kind: 'orc_shield', col: 4, row: 2 },
        { kind: chId >= 2 ? 'frost_witch' : 'archer', col: 2, row: 0, actionCd: 1 },
        { kind: 'shaman', col: 4, row: 0, actionCd: 2 },
        { kind: 'fire_bat', col: 3, row: 1 },
        { kind: chId >= 3 ? 'void_assassin' : 'slime', col: 0, row: 1 },
      );
      break;
    case 1:
      specs.push(
        { kind: 'orc_shield', col: 2, row: 2 },
        { kind: chId >= 2 ? 'gargoyle' : 'slime', col: 3, row: 2 },
        { kind: chId >= 2 ? 'void_assassin' : 'slime', col: 0, row: 1 },
        { kind: 'archer', col: 5, row: 0, actionCd: 1 },
        { kind: 'frost_witch', col: 1, row: 0, actionCd: 2 },
        { kind: 'fire_bat', col: 4, row: 1 },
      );
      break;
    case 2:
      specs.push(
        { kind: 'orc_shield', col: 1, row: 2 },
        { kind: chId >= 3 ? 'gargoyle' : 'orc_shield', col: 4, row: 2 },
        { kind: 'shaman', col: 2, row: 0, actionCd: 1 },
        { kind: chId >= 2 ? 'frost_witch' : 'archer', col: 5, row: 0, actionCd: 2 },
        { kind: 'void_assassin', col: 0, row: 1 },
      );
      break;
    case 3:
      specs.push(
        { kind: 'necromancer', col: 1, row: 0, actionCd: 1 },
        { kind: chId >= 2 ? 'gargoyle' : 'orc_shield', col: 1, row: 2 },
        { kind: 'orc_shield', col: 3, row: 2 },
        { kind: 'archer', col: 4, row: 0, actionCd: 2 },
        { kind: 'fire_bat', col: 2, row: 1 },
        { kind: 'fire_bat', col: 5, row: 1 },
      );
      break;
    case 4:
      specs.push(
        { kind: chId >= 2 ? 'gargoyle' : 'orc_shield', col: 2, row: 2 },
        { kind: 'slime', col: 3, row: 2 },
        { kind: 'fire_bat', col: 1, row: 1 },
        { kind: 'fire_bat', col: 4, row: 1 },
        { kind: chId >= 2 ? 'void_assassin' : 'slime', col: 0, row: 1 },
        { kind: 'frost_witch', col: 5, row: 0, actionCd: 1 },
      );
      break;
    case 5:
      specs.push(
        { kind: chId >= 2 ? 'frost_witch' : 'archer', col: 1, row: 0, actionCd: 1 },
        { kind: 'necromancer', col: 4, row: 0, actionCd: 2 },
        { kind: 'orc_shield', col: 2, row: 2 },
        { kind: 'orc_shield', col: 3, row: 2 },
        { kind: chId >= 3 ? 'void_assassin' : 'fire_bat', col: 5, row: 1 },
      );
      break;
    case 6:
      specs.push(
        { kind: chId >= 2 ? 'gargoyle' : 'orc_shield', col: 0, row: 2 },
        { kind: 'orc_shield', col: 5, row: 2 },
        { kind: 'slime', col: 2, row: 2 },
        { kind: 'shaman', col: 3, row: 0, actionCd: 1 },
        { kind: 'archer', col: 1, row: 0, actionCd: 2 },
        { kind: chId >= 2 ? 'void_assassin' : 'fire_bat', col: 4, row: 1 },
      );
      break;
    case 7:
    default:
      specs.push(
        { kind: 'archer', col: 0, row: 0, actionCd: 1 },
        { kind: chId >= 2 ? 'frost_witch' : 'archer', col: 5, row: 0, actionCd: 2 },
        { kind: 'orc_shield', col: 2, row: 2 },
        { kind: chId >= 3 ? 'gargoyle' : 'slime', col: 4, row: 2 },
        { kind: 'fire_bat', col: 3, row: 1 },
        { kind: 'shaman', col: 2, row: 0, actionCd: 2 },
      );
      break;
  }

  const shouldSpawnMimic =
    state.modifierId === 'treasure_trove'
      ? wave % 3 === 0
      : (isEndless && wave % 4 === 0) || (!isEndless && (wave === 6 || wave === 14 || wave === 22));
  if (shouldSpawnMimic) {
    specs.push({ kind: 'mimic_chest', col: (wave * 2 + 1) % BOARD.cols, row: 0 });
  }

  return specs;
}

function buildWaveBlueprint(
  state: CombatRunState,
  wave: number,
  chapter: ChapterConfig,
): WaveSpawnSpec[] {
  if (state.mode === 'campaign' && state.chapterId === 1) {
    return buildChapter1Blueprint(wave, chapter);
  }
  return buildDynamicWaveBlueprint(state, wave, chapter);
}

function rectsOverlap(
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

function isCellOccupiedByMonster(monsters: MonsterEntity[], col: number, row: number): boolean {
  for (const m of monsters) {
    if (m.hp <= 0) continue;
    if (rectsOverlap(col, row, 1, 1, m.col, m.row, m.gridW, m.gridH)) {
      return true;
    }
  }
  return false;
}

function canOccupyGrid(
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

function hasOverlappingSolidProp(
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

function findSpawnCell(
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

function forceClearBossFootprint(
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

function createPropEntity(
  state: CombatRunState,
  kind: BoardPropKind,
  col: number,
  row: number,
  linkedPropId?: string,
): BoardPropEntity {
  const counters = getCounters(state);
  const seq = counters.nextPropSeq++;
  const isMultiHit = kind === 'stone_pillar' || kind === 'heal_crystal';
  const isPortal = kind === 'portal_in' || kind === 'portal_out';
  const prismCoreBonus = hasRunRelic(state, 'relic_prism_core') ? 2 : 0;
  const baseTurns =
    kind === 'clone_gate' || kind === 'prism_bumper'
      ? 4 + prismCoreBonus
      : isPortal
        ? 4 + prismCoreBonus
        : kind === 'heal_crystal'
          ? 5
          : 6;

  return {
    id: `p_${state.wave}_${seq}_${kind}`,
    kind,
    col,
    row,
    hp: isPortal ? 99 : isMultiHit ? 3 : 1,
    maxHp: isPortal ? 99 : isMultiHit ? 3 : 1,
    turnsLeft: baseTurns,
    ...(linkedPropId ? { linkedPropId } : {}),
  };
}

function removePropWithLinkedPartner(state: CombatRunState, propId: string): void {
  const removed = state.props.find((p) => p.id === propId);
  if (!removed) return;
  const partnerId = removed.linkedPropId;
  state.props = state.props.filter(
    (p) => p.id !== propId && p.id !== partnerId && p.linkedPropId !== propId,
  );
}

function evictOldestPropSafely(state: CombatRunState): void {
  if (state.props.length === 0) return;
  const oldest = state.props[0];
  if (oldest) {
    removePropWithLinkedPartner(state, oldest.id);
  }
}

function spawnBoardPropOnFreeCell(
  state: CombatRunState,
  kind: BoardPropKind,
  minRow = 2,
  maxRow = 5,
  allowEvictOldest = false,
): BoardPropEntity | null {
  if (state.props.length >= MAX_ACTIVE_PROPS) {
    if (!allowEvictOldest) return null;
    evictOldestPropSafely(state);
  }

  const interiorCandidates: Array<{ col: number; row: number }> = [];
  const edgeCandidates: Array<{ col: number; row: number }> = [];

  for (let r = minRow; r <= maxRow; r += 1) {
    for (let c = 0; c < BOARD.cols; c += 1) {
      if (isCellOccupiedByMonster(state.monsters, c, r)) continue;
      if (state.props.some((p) => p.col === c && p.row === r)) continue;
      if (c >= 1 && c <= BOARD.cols - 2) {
        interiorCandidates.push({ col: c, row: r });
      } else {
        edgeCandidates.push({ col: c, row: r });
      }
    }
  }

  const pool = interiorCandidates.length > 0 ? interiorCandidates : edgeCandidates;
  if (pool.length === 0) return null;

  const picked = pool[Math.floor(nextRandom(state) * pool.length)]!;
  const prop = createPropEntity(state, kind, picked.col, picked.row);
  state.props.push(prop);
  return prop;
}

function spawnBoardPropDeterministic(
  state: CombatRunState,
  kind: BoardPropKind,
  salt: number,
  minRow = 2,
  maxRow = 5,
  allowEvictOldest = false,
): BoardPropEntity | null {
  if (state.props.length >= MAX_ACTIVE_PROPS) {
    if (!allowEvictOldest) return null;
    evictOldestPropSafely(state);
  }

  const interiorCandidates: Array<{ col: number; row: number }> = [];
  const edgeCandidates: Array<{ col: number; row: number }> = [];

  for (let r = minRow; r <= maxRow; r += 1) {
    for (let c = 0; c < BOARD.cols; c += 1) {
      if (isCellOccupiedByMonster(state.monsters, c, r)) continue;
      if (state.props.some((p) => p.col === c && p.row === r)) continue;
      if (c >= 1 && c <= BOARD.cols - 2) {
        interiorCandidates.push({ col: c, row: r });
      } else {
        edgeCandidates.push({ col: c, row: r });
      }
    }
  }

  const pool = interiorCandidates.length > 0 ? interiorCandidates : edgeCandidates;
  if (pool.length === 0) return null;

  const picked = pool[pureHash(state.seed, state.wave, salt) % pool.length]!;
  const prop = createPropEntity(state, kind, picked.col, picked.row);
  state.props.push(prop);
  return prop;
}

function spawnPortalPairDeterministic(
  state: CombatRunState,
  salt: number,
  allowEvictOldest = false,
): boolean {
  if (state.props.some((p) => p.kind === 'portal_in' && p.hp > 0)) {
    return false;
  }
  while (state.props.length > MAX_ACTIVE_PROPS - 2) {
    if (!allowEvictOldest || state.props.length === 0) return false;
    evictOldestPropSafely(state);
  }

  const outCandidates: Array<{ col: number; row: number }> = [];
  for (let r = 0; r <= 1; r += 1) {
    for (let c = 0; c < BOARD.cols; c += 1) {
      if (state.props.some((p) => p.col === c && p.row === r)) continue;
      if (!isCellOccupiedByMonster(state.monsters, c, r)) {
        outCandidates.push({ col: c, row: r });
      }
    }
  }
  if (outCandidates.length === 0) {
    for (let c = 0; c < BOARD.cols; c += 1) {
      if (state.props.some((p) => p.col === c && p.row === 2)) continue;
      if (!isCellOccupiedByMonster(state.monsters, c, 2)) {
        outCandidates.push({ col: c, row: 2 });
      }
    }
  }

  const inCandidates: Array<{ col: number; row: number }> = [];
  for (let r = 3; r <= 5; r += 1) {
    for (let c = 0; c < BOARD.cols; c += 1) {
      if (isCellOccupiedByMonster(state.monsters, c, r)) continue;
      if (state.props.some((p) => p.col === c && p.row === r)) continue;
      inCandidates.push({ col: c, row: r });
    }
  }

  if (outCandidates.length === 0 || inCandidates.length === 0) {
    return false;
  }

  const outPick = outCandidates[pureHash(state.seed, state.wave, salt) % outCandidates.length]!;
  const offsetPool = inCandidates.filter((cell) => cell.col !== outPick.col);
  const inPool = offsetPool.length > 0 ? offsetPool : inCandidates;
  const inPick = inPool[pureHash(state.seed, state.wave, salt + 37) % inPool.length]!;

  const outProp = createPropEntity(state, 'portal_out', outPick.col, outPick.row);
  const inProp = createPropEntity(state, 'portal_in', inPick.col, inPick.row, outProp.id);
  outProp.linkedPropId = inProp.id;

  state.props.push(inProp, outProp);
  return true;
}

function pickModifierPropKind(state: CombatRunState, slotOffset = 0): BoardPropKind {
  if (state.wave >= 3) {
    const roll = (state.wave + slotOffset) % 6;
    if (roll === 3 && !state.props.some((p) => p.kind === 'heal_crystal')) {
      return 'heal_crystal';
    }
  }

  const parity = (state.wave + slotOffset) % 2;
  switch (state.modifierId) {
    case 'storm_magnet':
      return state.props.filter((p) => p.kind === 'clone_gate').length >= 2
        ? 'prism_bumper'
        : 'clone_gate';
    case 'lava_ember':
      return 'powder_keg';
    case 'frost_vein':
    case 'prism_labyrinth':
      return parity === 0 ? 'prism_bumper' : 'stone_pillar';
    case 'treasure_trove':
      return parity === 0 ? 'powder_keg' : 'clone_gate';
    case 'shield_fortress':
      return parity === 0 ? 'prism_bumper' : 'clone_gate';
    case 'none':
    default:
      return parity === 0 ? 'prism_bumper' : 'powder_keg';
  }
}

function spawnWaveProps(state: CombatRunState, wave: number): void {
  // 灰烬炎术士 ★3 火药大师：每2波自动投掷炸药桶（排除Ch.1第1波序章基础断言）
  if (
    state.activeMageId === 'ember_pyromancer' &&
    state.mageStars >= 3 &&
    wave % 2 === 1 &&
    (state.mode === 'endless_tower' || state.chapterId >= 2 || wave >= 3)
  ) {
    spawnBoardPropDeterministic(state, 'powder_keg', 911 + wave, 2, 5, true);
  }

  // 次元罗盘遗物：每推进 2 波自动铺设空间虫洞对或圣泉水晶
  if (hasRunRelic(state, 'relic_portal_compass') && wave % 2 === 0) {
    if (!spawnPortalPairDeterministic(state, 610 + wave, true)) {
      spawnBoardPropDeterministic(state, 'heal_crystal', 611 + wave, 2, 5, true);
    }
  }

  // 严守兼容性红线：Ch.1 全程不刷自然机关；Ch.2 Wave 1 保持 props=[]，从 (Ch.2 && wave>=2) || Ch.3+ || 无尽魔塔起生成机关！
  const allowProps =
    state.mode === 'endless_tower' ||
    state.chapterId >= 3 ||
    (state.mode === 'campaign' && state.chapterId === 2 && wave >= 2);
  if (!allowProps) {
    return;
  }
  if (state.props.length >= MAX_ACTIVE_PROPS) {
    return;
  }

  const isFirstPropWave =
    wave === 1 || (state.mode === 'campaign' && state.chapterId === 2 && wave === 2);
  if (isFirstPropWave) {
    const initialCount =
      state.modifierId === 'prism_labyrinth' || state.modifierId === 'frost_vein' ? 2 : 1;
    for (let i = 0; i < initialCount && state.props.length < MAX_ACTIVE_PROPS; i += 1) {
      spawnBoardPropOnFreeCell(state, pickModifierPropKind(state, i), 2, 5, false);
    }
    return;
  }

  // Wave >= 3 起周期穿插空间虫洞对与圣泉水晶
  if (wave >= 3 && wave % 4 === 3 && !state.props.some((p) => p.kind === 'portal_in')) {
    if (spawnPortalPairDeterministic(state, 400 + wave, false)) {
      return;
    }
  }

  if (state.props.length === 0 || wave % 2 === 1) {
    spawnBoardPropOnFreeCell(state, pickModifierPropKind(state, 0), 2, 5, false);
  }
}

function buildDeterministicArcaneEvent(state: CombatRunState, wave: number): PendingArcaneEvent {
  const canOfferDeckCull = state.ballDeck.includes('normal') && state.ballDeck.length > 2;
  const candidatePool = canOfferDeckCull
    ? ARCANE_WORKSHOP_EVENTS
    : ARCANE_WORKSHOP_EVENTS.filter((ev) => ev.eventId !== 'workshop_deck_forge');
  const pool = candidatePool.length > 0 ? candidatePool : ARCANE_WORKSHOP_EVENTS;
  const poolLen = pool.length;
  const wave6Idx = pureHash(state.seed, state.chapterId, 6) % poolLen;
  let pickedIdx = wave6Idx;
  if (wave !== 6 && poolLen > 1) {
    const offset = 1 + (pureHash(state.seed, state.chapterId, wave) % (poolLen - 1));
    pickedIdx = (wave6Idx + offset) % poolLen;
  }
  const tpl = pool[pickedIdx]!;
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

function computeMonsterStats(
  spec: WaveSpawnSpec,
  wave: number,
  chapter: ChapterConfig,
  isEndless = false,
): { maxHp: number; atk: number; actionPeriod: number; defaultActionCd: number } {
  const isCh1Prologue = !isEndless && chapter.id === 1;
  const unitAtk = BASELINE_HERO_ATK * chapter.hpMult;
  const waveScale = isEndless
    ? 1
    : chapter.id === 1
      ? 1 + (Math.max(1, wave) - 1) * 0.1
      : 1 + (Math.max(1, wave) - 1) * 0.14 + Math.pow(Math.max(0, wave - 3), 1.45) * 0.035;
  const bossWaveFactor = isCh1Prologue ? 1 : 1 + Math.max(1, wave) * 0.045;

  if (spec.isBoss) {
    const bossHpMult = isCh1Prologue ? 110 : 125 * bossWaveFactor;
    return {
      maxHp: Math.round(bossHpMult * unitAtk),
      atk: Math.round(BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.34 : 0.36) * chapter.atkMult),
      actionPeriod: 2,
      defaultActionCd: 2,
    };
  }
  if (spec.isMiniBoss) {
    return {
      maxHp: Math.round(52 * unitAtk * bossWaveFactor),
      atk: Math.round(BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.28 : 0.3) * chapter.atkMult),
      actionPeriod: 2,
      defaultActionCd: 2,
    };
  }

  switch (spec.kind) {
    case 'slime':
      return {
        maxHp: Math.round(3.2 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.24 : 0.26) * chapter.atkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'fire_bat':
      return {
        maxHp: Math.round(2.6 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.38 : 0.4) * chapter.atkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'orc_shield':
      return {
        maxHp: Math.round(8.5 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.32 : 0.34) * chapter.atkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'archer':
      return {
        maxHp: Math.round(3.8 * unitAtk * waveScale),
        atk: Math.round(
          BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.11 : 0.135) * chapter.atkMult,
        ),
        actionPeriod: 2,
        defaultActionCd: 1,
      };
    case 'necromancer':
      return {
        maxHp: Math.round(3.8 * unitAtk * waveScale),
        atk: Math.round(
          BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.14 : 0.16) * chapter.atkMult,
        ),
        actionPeriod: 2,
        defaultActionCd: 1,
      };
    case 'shaman':
      return {
        maxHp: Math.round(3.8 * unitAtk * waveScale),
        atk: 0,
        actionPeriod: 2,
        defaultActionCd: 2,
      };
    case 'frost_witch':
      return {
        maxHp: Math.round(4.2 * unitAtk * waveScale),
        atk: Math.round(
          BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.12 : 0.145) * chapter.atkMult,
        ),
        actionPeriod: 2,
        defaultActionCd: 1,
      };
    case 'mimic_chest':
      return {
        maxHp: Math.round(6.0 * unitAtk * waveScale),
        atk: 0,
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'gargoyle':
      return {
        maxHp: Math.round(5.8 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.3 : 0.32) * chapter.atkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'void_assassin':
      return {
        maxHp: Math.round(4.0 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.3 : 0.32) * chapter.atkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'boss_minotaur':
    case 'boss_dragon':
    case 'boss_lich':
    case 'boss_golem':
    case 'boss_pharaoh': {
      const bossHpMult = isCh1Prologue ? 110 : 125 * bossWaveFactor;
      return {
        maxHp: Math.round(bossHpMult * unitAtk),
        atk: Math.round(BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.34 : 0.36) * chapter.atkMult),
        actionPeriod: 2,
        defaultActionCd: 2,
      };
    }
  }
}

function computeBossSlamColumns(heroX: number): number[] {
  const heroCol = Math.max(
    0,
    Math.min(BOARD.cols - 1, Math.floor((heroX - BOARD.left) / BOARD.tileSize)),
  );
  const secondCol = heroCol + 1 < BOARD.cols ? heroCol + 1 : Math.max(0, heroCol - 1);
  return heroCol <= secondCol ? [heroCol, secondCol] : [secondCol, heroCol];
}

function createMonsterFromSpec(
  state: CombatRunState,
  spec: WaveSpawnSpec,
  wave: number,
  chapter: ChapterConfig,
  staggerIdx: number,
  marchDropIn: boolean,
): MonsterEntity | null {
  const gridW: 1 | 2 = spec.gridW ?? 1;
  const gridH: 1 | 2 = spec.gridH ?? 1;
  const isBoss = Boolean(spec.isBoss);
  const isMiniBoss = Boolean(spec.isMiniBoss);
  let cell = findSpawnCell(state.monsters, spec.col, spec.row, gridW, gridH, state.props);
  if (!cell && (isBoss || isMiniBoss)) {
    cell = forceClearBossFootprint(state.monsters, spec.col, spec.row, gridW, gridH);
  }
  if (!cell) return null;

  if (state.props.length > 0) {
    const overlapped = state.props.filter(
      (p) =>
        p.kind !== 'clone_gate' &&
        rectsOverlap(cell.col, cell.row, gridW, gridH, p.col, p.row, 1, 1),
    );
    for (const p of overlapped) {
      removePropWithLinkedPartner(state, p.id);
    }
  }

  const counters = getCounters(state);
  const seq = counters.nextMonsterSeq++;
  const stats = computeMonsterStats(spec, wave, chapter, state.mode === 'endless_tower');
  const actionCd = spec.actionCd ?? stats.defaultActionCd;

  return {
    id: `m_${wave}_${seq}_${spec.kind}`,
    kind: spec.kind,
    name: spec.customName ?? MONSTER_META[spec.kind].name,
    isBoss,
    isMiniBoss,
    col: cell.col,
    row: cell.row,
    gridW,
    gridH,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    atk: stats.atk,
    isRanged:
      spec.kind === 'archer' || spec.kind === 'necromancer' || spec.kind === 'frost_witch',
    hasFrontShield: spec.kind === 'orc_shield',
    isHealer: spec.kind === 'shaman',
    explodesOnDeath: spec.kind === 'fire_bat',
    stoneSkinActive: spec.kind === 'gargoyle' ? false : undefined,
    blinkReady: spec.kind === 'void_assassin' ? true : undefined,
    escapeTurnsLeft: spec.kind === 'mimic_chest' ? 3 : undefined,
    ...(isBoss || isMiniBoss
      ? {
          breakMax: 100,
          breakGauge: 100,
          bossStunnedTurns: 0,
          phase2Triggered: false,
        }
      : {}),
    actionCd,
    actionPeriod: stats.actionPeriod,
    bossSlamCols:
      (isBoss || isMiniBoss) && actionCd <= 1 ? computeBossSlamColumns(state.heroX) : null,
    bossTurnCounter: 0,
    frozenTurns: 0,
    burnTurns: 0,
    burnTickDmg: 0,
    prevCol: cell.col,
    prevRow: marchDropIn ? Math.max(0, cell.row - 1) : cell.row,
    spawnStaggerIndex: staggerIdx,
  };
}

function spawnWave(state: CombatRunState, wave: number, marchDropIn: boolean): void {
  const chapter = getEffectiveChapterConfig(state, wave);
  if (state.mode === 'endless_tower') {
    state.realmId = chapter.realmId;
    state.boardBgPath = chapter.boardBgPath;
  }

  const blueprint = buildWaveBlueprint(state, wave, chapter);
  const isBossOrMiniWave = blueprint.some((s) => s.isBoss || s.isMiniBoss);
  if (isBossOrMiniWave || wave === 10 || wave === 20) {
    state.clutchGateAvailable = true;
  }

  let spawnedBossName: string | undefined;
  let stagger = 0;
  const spawnedInWave: MonsterEntity[] = [];
  for (const spec of blueprint) {
    const monster = createMonsterFromSpec(state, spec, wave, chapter, stagger, marchDropIn);
    if (monster) {
      state.monsters.push(monster);
      spawnedInWave.push(monster);
      stagger += 1;
      if (monster.isBoss || monster.isMiniBoss) {
        spawnedBossName = monster.name;
      }
    }
  }

  // 精英怪晋升：第2章 Wave 3+ 或 无尽魔塔 Wave 2+（排除关底巨型Boss波，小首领波可晋升小首领）
  const isEndless = state.mode === 'endless_tower';
  const allowAdvancedSystems = isEndless || state.chapterId >= 2;
  const hasColossalBoss = spawnedInWave.some((m) => m.isBoss);
  const hasMiniBoss = spawnedInWave.some((m) => m.isMiniBoss);
  const eliteWaveEligible =
    (isEndless && wave >= 2 && (wave % 2 === 0 || wave % 2 === 1)) ||
    (!isEndless && state.chapterId >= 2 && wave >= 3 && (wave % 2 === 1 || hasMiniBoss));

  if (allowAdvancedSystems && eliteWaveEligible && !hasColossalBoss) {
    const candidates = spawnedInWave.filter((m) => !m.isBoss && m.kind !== 'mimic_chest');
    if (candidates.length > 0) {
      const miniCandidate = candidates.find((m) => m.isMiniBoss);
      const elite =
        miniCandidate ??
        candidates[pureHash(state.seed, state.chapterId, wave) % candidates.length]!;
      elite.isElite = true;
      elite.maxHp = Math.round(elite.maxHp * 1.45);
      elite.hp = elite.maxHp;
      elite.atk = Math.round(elite.atk * 1.18);

      const affixPool: EliteAffixId[] = elite.isHealer
        ? ['aegis_shield', 'split_brood', 'vampiric']
        : elite.isMiniBoss
          ? ['aegis_shield', 'berserk', 'vampiric']
          : ['aegis_shield', 'berserk', 'split_brood', 'vampiric'];

      const canDoubleAffix = (!isEndless && state.chapterId >= 5) || wave >= 12;
      const affixCount = canDoubleAffix ? 1 + (pureHash(state.seed, wave, 71) % 2) : 1;
      const chosenAffixes: EliteAffixId[] = [];
      const poolCopy = [...affixPool];
      for (let i = 0; i < affixCount && poolCopy.length > 0; i += 1) {
        const idx = pureHash(state.seed, wave + i * 13, elite.col + elite.row * 7) % poolCopy.length;
        chosenAffixes.push(poolCopy.splice(idx, 1)[0]!);
      }
      elite.affixes = chosenAffixes;
      if (chosenAffixes.includes('aegis_shield')) {
        elite.divineShield = true;
      }
    }
  }

  // 圣兽级冰晶幼龙 (Lv.10+)：第2章+ 或无尽魔塔每波开局自动冻结最前排 1 名敌人并附加超导碎甲
  if (
    allowAdvancedSystems &&
    state.activePetId === 'ice_dragon' &&
    state.petLevel >= 10 &&
    spawnedInWave.length > 0
  ) {
    const frontmost = [...spawnedInWave].sort((a, b) => {
      const rowDiff = b.row + b.gridH - (a.row + a.gridH);
      if (rowDiff !== 0) return rowDiff;
      const ca = gridCellCenter(a.col, a.row, a.gridW, a.gridH);
      const cb = gridCellCenter(b.col, b.row, b.gridW, b.gridH);
      return Math.abs(ca.x - state.heroX) - Math.abs(cb.x - state.heroX);
    })[0]!;
    if (frontmost && frontmost.hp > 0) {
      frontmost.frozenTurns = Math.max(frontmost.frozenTurns, 1);
      frontmost.superconductTurns = Math.max(frontmost.superconductTurns ?? 0, 2);
      const fc = gridCellCenter(frontmost.col, frontmost.row, frontmost.gridW, frontmost.gridH);
      state.events.push({
        type: 'monster_frozen',
        monsterId: frontmost.id,
        x: fc.x,
        y: fc.y,
      });
    }
  }

  // 第2章+ 或无尽魔塔进入第 6 / 13 波（及无尽后续每7波）纯哈希触发弹珠工坊事件
  if (
    allowAdvancedSystems &&
    wave < state.maxWaves &&
    (wave === 6 || wave === 13 || (isEndless && wave > 13 && wave % 7 === 6))
  ) {
    state.pendingArcaneEvent = buildDeterministicArcaneEvent(state, wave);
  }

  spawnWaveProps(state, wave);

  const isHugeWave =
    isBossOrMiniWave ||
    (state.mode === 'campaign' && (wave === state.maxWaves || wave === state.maxWaves - 2));

  if (spawnedBossName !== undefined) {
    state.events.push({
      type: 'wave_banner',
      wave,
      isHugeWave,
      bossName: spawnedBossName,
    });
  } else {
    state.events.push({
      type: 'wave_banner',
      wave,
      isHugeWave,
    });
  }
}

function computeBossBoulderDamage(
  m: MonsterEntity,
  chapter: ChapterConfig,
  upcomingTurnCounter: number,
  isEndless = false,
): number {
  const isCh1Prologue = !isEndless && chapter.id === 1;
  const berserkMult = m.berserkTriggered ? 1.35 : 1;
  const phase2Mult = m.phase2Triggered ? 1.15 : 1;
  if (upcomingTurnCounter >= 14) {
    return Math.round(
      BASELINE_HERO_MAX_HP * 0.85 * chapter.atkMult * berserkMult * phase2Mult,
    );
  }
  if (m.isBoss) {
    return Math.round(
      BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.34 : 0.36) * chapter.atkMult * berserkMult * phase2Mult,
    );
  }
  return Math.round(
    BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.28 : 0.3) * chapter.atkMult * berserkMult,
  );
}

function computeBreachDamage(
  m: MonsterEntity,
  chapter: ChapterConfig,
  isEndless = false,
): number {
  if (m.kind === 'mimic_chest') {
    return 0;
  }
  const isCh1Prologue = !isEndless && chapter.id === 1;
  const berserkMult = m.berserkTriggered ? 1.35 : 1;
  const ch2Scale = isCh1Prologue ? 1 : 1.06;

  if (m.isBoss || m.isMiniBoss) {
    return Math.round(BASELINE_HERO_MAX_HP * 0.6 * chapter.atkMult * berserkMult);
  }
  if (m.kind === 'fire_bat') {
    return Math.round(BASELINE_HERO_MAX_HP * 0.38 * ch2Scale * chapter.atkMult * berserkMult);
  }
  if (m.kind === 'orc_shield') {
    return Math.round(BASELINE_HERO_MAX_HP * 0.32 * ch2Scale * chapter.atkMult * berserkMult);
  }
  if (m.kind === 'gargoyle' || m.kind === 'void_assassin') {
    return Math.round(BASELINE_HERO_MAX_HP * 0.3 * ch2Scale * chapter.atkMult * berserkMult);
  }
  return Math.round(BASELINE_HERO_MAX_HP * 0.24 * ch2Scale * chapter.atkMult * berserkMult);
}

function simulateSingleHeroHit(
  sim: { hp: number; shield: number; clutchGate: boolean },
  maxHp: number,
  rawDamage: number,
): { hpLoss: number; shieldBlocked: number; clutchGateSaved: boolean } {
  if (sim.hp <= 0 || rawDamage <= 0) {
    return { hpLoss: 0, shieldBlocked: 0, clutchGateSaved: false };
  }
  const shieldBlocked = Math.min(sim.shield, rawDamage);
  sim.shield -= shieldBlocked;
  const afterShield = rawDamage - shieldBlocked;

  const prevHp = sim.hp;
  let clutchGateSaved = false;
  if (afterShield >= prevHp) {
    if (prevHp >= maxHp * 0.5 && sim.clutchGate) {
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

function applyHeroHit(
  state: CombatRunState,
  rawDamage: number,
  hitX: number,
  hitY: number,
  cause?: 'ranged' | 'breach' | 'boss_slam' | 'frost',
): void {
  if (state.heroHp <= 0 || rawDamage <= 0) return;
  if (cause) {
    state.lastDamageCause = cause;
  }

  if ((state.evadeCharges ?? 0) > 0) {
    state.evadeCharges = Math.max(0, (state.evadeCharges ?? 0) - 1);
    state.events.push({
      type: 'hero_hit',
      x: hitX,
      y: hitY,
      damage: 0,
      shieldBlocked: rawDamage,
      clutchGateSaved: false,
    });
    return;
  }

  const sim = {
    hp: state.heroHp,
    shield: state.heroShield,
    clutchGate: state.clutchGateAvailable,
  };
  const result = simulateSingleHeroHit(sim, state.heroMaxHp, rawDamage);
  state.heroHp = sim.hp;
  state.heroShield = sim.shield;
  state.clutchGateAvailable = sim.clutchGate;

  state.events.push({
    type: 'hero_hit',
    x: hitX,
    y: hitY,
    damage: rawDamage - result.shieldBlocked,
    shieldBlocked: result.shieldBlocked,
    clutchGateSaved: result.clutchGateSaved,
  });

  // S·星穹涅槃法袍：绝境锁血触发时瞬间撑开 35% 最大生命圣盾并冰封全场 1 回合！
  if (result.clutchGateSaved && hasRelicGear(state, 'relic_robe_astral')) {
    const nirvanaShield = Math.max(1, Math.round(state.heroMaxHp * 0.35));
    state.heroShield = Math.min(state.heroMaxHp * 2, state.heroShield + nirvanaShield);
    state.events.push({
      type: 'hero_healed',
      amount: 0,
      shieldGained: nirvanaShield,
    });
    const counters = getCounters(state);
    for (const m of state.monsters) {
      if (m.hp <= 0) continue;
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
}

function enterBossDeathClimax(state: CombatRunState): void {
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

function enterDefeatClimax(state: CombatRunState): void {
  state.heroHp = 0;
  state.phase = 'defeat_climax';
  state.phaseElapsedMs = 0;
  state.phaseDurationMs = DEFEAT_CLIMAX_MS;
  state.balls = [];
  state.launchQueue = [];
  state.enemyProjectiles = [];
}

function shredBossBreakGauge(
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
    (monster.bossStunnedTurns ?? 0) > 0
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
  const effectiveExtraMult = isSpecialShred && extraMult === 1.0 ? 2.0 : extraMult;

  const totalShred =
    baseShred * effectiveExtraMult * statMult * hammerMult * warderMult * overdriveMult;
  monster.breakGauge = Math.max(0, Number((monster.breakGauge - totalShred).toFixed(2)));

  if (monster.breakGauge <= 0) {
    const counters = getCounters(state);
    const inActiveMarchLoop =
      state.phase === 'enemy_march' && counters.marchedMonsterIdsThisPhase.size > 0;
    monster.breakGauge = 0;
    monster.bossStunnedTurns = 1;
    monster.bossSlamCols = null;
    monster.actionCd = Math.max(2, monster.actionPeriod || 2);
    monster.bossStunAppliedTurn =
      state.phase === 'aiming' ||
      (state.phase === 'enemy_march' && !inActiveMarchLoop) ||
      state.isFreeUltVolley
        ? state.turnsPlayed - 1
        : state.turnsPlayed;
    addManaCharge(state, 25);
    const center = gridCellCenter(monster.col, monster.row, monster.gridW, monster.gridH);
    state.events.push({
      type: 'boss_break_shattered',
      monsterId: monster.id,
      x: center.x,
      y: center.y,
    });
  }
}

function triggerBossPhase2Enrage(state: CombatRunState, boss: MonsterEntity): void {
  boss.phase2Triggered = true;
  const center = gridCellCenter(boss.col, boss.row, boss.gridW, boss.gridH);
  state.events.push({
    type: 'boss_phase2_enrage',
    monsterId: boss.id,
    bossName: boss.name,
    x: center.x,
    y: center.y,
  });

  const chapter = getEffectiveChapterConfig(state);
  switch (boss.kind) {
    case 'boss_minotaur':
      spawnBoardPropDeterministic(state, 'powder_keg', 901, 2, 5, true);
      spawnBoardPropDeterministic(state, 'powder_keg', 902, 2, 5, true);
      break;
    case 'boss_dragon':
      state.chilledBallPenalty = 1;
      spawnBoardPropDeterministic(state, 'stone_pillar', 903, 2, 4, true);
      spawnBoardPropDeterministic(state, 'prism_bumper', 904, 2, 5, true);
      break;
    case 'boss_lich':
      for (let i = 0; i < 2 && state.monsters.length < 9; i += 1) {
        const escortKind: MonsterKind = i === 0 ? 'archer' : 'shaman';
        const summoned = createMonsterFromSpec(
          state,
          { kind: escortKind, col: i === 0 ? 0 : BOARD.cols - 1, row: 1, actionCd: 1 },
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
    case 'boss_golem':
      boss.divineShield = true;
      spawnBoardPropDeterministic(state, 'prism_bumper', 905, 2, 4, true);
      spawnBoardPropDeterministic(state, 'stone_pillar', 906, 2, 4, true);
      break;
    case 'boss_pharaoh':
    default: {
      spawnPortalPairDeterministic(state, 907, true);
      if (state.monsters.length < 9) {
        const mimic = createMonsterFromSpec(
          state,
          { kind: 'mimic_chest', col: (boss.col + 3) % BOARD.cols, row: 0 },
          state.wave,
          chapter,
          0,
          false,
        );
        if (mimic) {
          state.monsters.push(mimic);
        }
      }
      break;
    }
  }
}

function recordInfernoBlastAndMaybeFissure(state: CombatRunState): void {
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
      damageMonster(state, t, fissureDmg, { hitX: tc.x, hitY: tc.y, heavyHit: true });
    }
  } finally {
    counters.infernoMeteorGuard = false;
  }
}

function trySpawnChainBloomMiniBall(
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
    returning: false,
    active: true,
  };
  redirectSniperBall(state, miniBall, false);
  spawnedClones.push(miniBall);
}

function triggerCompanionPetSupport(state: CombatRunState): void {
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
  const petLv = Math.max(1, state.petLevel || 1);
  const petLevelMult = 1 + (petLv - 1) * 0.06;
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
        damageMonster(state, t, dmg, { hitX: tc.x, hitY: tc.y, dirX: 0, dirY: -1 });
        if (t.hp > 0) {
          t.frozenTurns = Math.max(t.frozenTurns, 1);
          state.events.push({
            type: 'monster_frozen',
            monsterId: t.id,
            x: tc.x,
            y: tc.y,
          });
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
          t.divineShield = false;
          t.stoneSkinActive = false;
          t.hasFrontShield = false;
          shredBossBreakGauge(state, t, 22, 1);
        }
        t.burnTurns = Math.max(t.burnTurns, burnDur);
        t.burnTickDmg = Math.max(t.burnTickDmg, burnDot);
        damageMonster(state, t, blastDmg, { heavyHit: true });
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
      damageMonster(state, bestTarget, strikeDmg, {
        hitX: tc.x,
        hitY: tc.y,
        heavyHit: true,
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
          damageMonster(state, secondary, Math.max(1, Math.round(1.8 * unitAtk)), {
            hitX: sc.x,
            hitY: sc.y,
          });
        }
      }

      if (petLv >= 10) {
        addManaCharge(state, 15);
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
      state.heroShield = Math.min(state.heroMaxHp * 2, state.heroShield + shieldAmt);
      let healAmt = 0;
      if (petLv >= 5 && state.heroHp < state.heroMaxHp) {
        healAmt = Math.min(state.heroMaxHp - state.heroHp, Math.round(state.heroMaxHp * 0.05));
        state.heroHp += healAmt;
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
      damageMonster(state, closest, zapDmg, { hitX: tc.x, hitY: tc.y });
      break;
    }
  }
}

function advanceWaveWithHeal(state: CombatRunState): void {
  state.wave += 1;

  let healedAmt = 0;
  let shieldGained = 0;

  if (state.robeWaveHealRatio > 0 && state.heroHp > 0 && state.heroHp < state.heroMaxHp) {
    const rawHeal = Math.max(1, Math.round(state.heroMaxHp * state.robeWaveHealRatio));
    healedAmt = Math.min(state.heroMaxHp - state.heroHp, rawHeal);
    state.heroHp += healedAmt;
  }

  let waveShieldRatio = state.waveStartShieldRatio ?? 0;
  if (hasRunRelic(state, 'relic_aegis_crest')) {
    waveShieldRatio += 0.12;
  }
  if (waveShieldRatio > 0 && state.heroHp > 0) {
    shieldGained = Math.max(1, Math.round(state.heroMaxHp * waveShieldRatio));
    state.heroShield = Math.min(state.heroMaxHp * 2, state.heroShield + shieldGained);
  }

  if (healedAmt > 0 || shieldGained > 0) {
    state.events.push({
      type: 'hero_healed',
      amount: healedAmt,
      shieldGained,
    });
  }

  // 暗影诡术师 ★3 残影替身：每 3 波自动获得 1 层暗影闪避
  if (state.activeMageId === 'shadow_trickster' && state.mageStars >= 3 && state.wave % 3 === 1) {
    state.evadeCharges = Math.min(4, (state.evadeCharges ?? 0) + 1);
  }

  spawnWave(state, state.wave, true);
}

function enterAimingPhase(state: CombatRunState): void {
  state.phase = 'aiming';
  state.phaseElapsedMs = 0;
  state.phaseDurationMs = 0;
  state.firstLandedBallX = null;
  state.flightElapsedMs = 0;
  state.speedScale = state.userSpeedScale ?? 1;
  state.combo = 0;
  state.arcaneStormTriggeredThisTurn = false;
  state.chainBloomUsedThisTurn = false;

  for (const m of state.monsters) {
    if (m.hp > 0 && m.kind === 'void_assassin') {
      m.blinkReady = true;
    }
  }

  if (state.hasTurnShield) {
    const shieldAmt = Math.round(state.heroMaxHp * 0.12);
    state.heroShield = Math.max(state.heroShield, shieldAmt);
    state.events.push({
      type: 'hero_healed',
      amount: 0,
      shieldGained: shieldAmt,
    });
  }

  if (state.wave >= state.maxWaves && state.monsters.length === 0 && state.heroHp > 0) {
    enterBossDeathClimax(state);
    return;
  }
  if (state.monsters.length === 0 && state.wave < state.maxWaves) {
    advanceWaveWithHeal(state);
  }
}

function shuffleInPlace<T>(items: T[], state: CombatRunState): void {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRandom(state) * (i + 1));
    const tmp = items[i]!;
    items[i] = items[j]!;
    items[j] = tmp;
  }
}

function rollSkillChoices(state: CombatRunState): SkillUpgradeDef[] {
  const eligibleCombos: SkillUpgradeDef[] = [];
  const regularPool: SkillUpgradeDef[] = [];

  for (const s of SKILL_UPGRADES) {
    if (s.isAwakeningCombo) {
      if ((state.ownedSkills[s.id] ?? 0) >= 2) continue;
      if (!s.comboRequires) continue;
      const [reqA, reqB] = s.comboRequires;
      if (!state.ballDeck.includes(reqA) || !state.ballDeck.includes(reqB)) continue;
      eligibleCombos.push(s);
      continue;
    }

    if (s.enableDeathBlast && state.hasDeathBlast) continue;
    if (s.enableTurnShield && state.hasTurnShield) continue;
    if (s.vampireComboHeal && state.vampireComboHeal) continue;
    if (s.critAdd && state.critRate >= 0.85) continue;
    regularPool.push(s);
  }

  shuffleInPlace(eligibleCombos, state);
  shuffleInPlace(regularPool, state);

  if (eligibleCombos.length > 0) {
    const prioritized = eligibleCombos[0]!;
    const rest = [...eligibleCombos.slice(1), ...regularPool];
    shuffleInPlace(rest, state);
    return [prioritized, ...rest.slice(0, 2)];
  }

  if (regularPool.length >= 3) {
    return regularPool.slice(0, 3);
  }

  const fallback = SKILL_UPGRADES.filter((s) => !s.isAwakeningCombo);
  shuffleInPlace(fallback, state);
  return fallback.slice(0, 3);
}

function isWithinTileRadius(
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
      (p) => !isPassThroughProp(p.kind) && p.col === c && p.row === monster.row,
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
  resolveMonsterFootprintProps(state, monster.col, monster.row, monster.gridW, monster.gridH);
  const toCenter = gridCellCenter(monster.col, monster.row, monster.gridW, monster.gridH);

  state.events.push({
    type: 'monster_blinked',
    monsterId: monster.id,
    fromX: fromCenter.x,
    fromY: fromCenter.y,
    toX: toCenter.x,
    toY: toCenter.y,
  });
}

function isWithinFloatTileDistance(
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

function damageMonster(
  state: CombatRunState,
  monster: MonsterEntity,
  rawDamage: number,
  opts: {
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
  } = {},
): void {
  if (monster.hp <= 0) return;

  monster.hitThisTurn = true;
  const center = gridCellCenter(monster.col, monster.row, monster.gridW, monster.gridH);

  // 精英词缀：🛡️ 秘法圣盾 (aegis_shield) 抵消首次非奥义弹珠伤害
  if (monster.divineShield && !opts.fromUltimate) {
    monster.divineShield = false;
    state.events.push({
      type: 'affix_triggered',
      monsterId: monster.id,
      affix: 'aegis_shield',
      x: center.x,
      y: center.y,
    });
    return;
  }

  // 法师元素学派对首领克制倍率（保护第1章 ★1 星辉学徒基础单测 100% 精确数值）
  let schoolMult = 1.0;
  if (!opts.skipSchoolCounter && (monster.isBoss || monster.isMiniBoss)) {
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
  const isSchoolCounter = schoolMult > 1.0;

  const bossMult =
    (monster.isBoss || monster.isMiniBoss || monster.isElite) && state.bossDamageBonus > 0
      ? 1 + state.bossDamageBonus
      : 1;
  const superconductMult =
    (monster.superconductTurns ?? 0) > 0
      ? hasRunRelic(state, 'relic_storm_coil')
        ? 1.4
        : 1.25
      : 1;
  const arcaneVulnMult = (monster.arcaneVulnTurns ?? 0) > 0 ? 1.3 : 1;
  const isBreakBonus = (monster.bossStunnedTurns ?? 0) > 0;
  const breakStunMult = isBreakBonus
    ? hasRunRelic(state, 'relic_breaker_hammer')
      ? 2.05
      : 1.75
    : 1;

  const damage = Math.max(
    1,
    Math.round(
      rawDamage * bossMult * schoolMult * superconductMult * arcaneVulnMult * breakStunMult,
    ),
  );
  const willKill = monster.hp - damage <= 0;

  monster.hp = Math.max(0, monster.hp - damage);
  state.combo += 1;
  if (state.combo > state.maxCombo) {
    state.maxCombo = state.combo;
  }
  state.lastComboHitMs = state.flightElapsedMs;

  // 汲魂魔印：每 25 连击回 3% 生命
  if (state.vampireComboHeal && state.combo > 0 && state.combo % 25 === 0 && state.heroHp > 0) {
    const rawHeal = Math.max(1, Math.round(state.heroMaxHp * 0.03));
    const actualHeal = Math.min(state.heroMaxHp - state.heroHp, rawHeal);
    if (actualHeal > 0) {
      state.heroHp += actualHeal;
      state.events.push({
        type: 'hero_healed',
        amount: actualHeal,
        shieldGained: 0,
      });
    }
  }

  // S·衔尾蛇噬魔戒：单回合每达成 15 连击，自动劈下 110% 攻击噬魔落雷并汲取 +6% 奥义魔力
  if (
    hasRelicGear(state, 'relic_ring_ouroboros') &&
    state.combo > 0 &&
    state.combo % 15 === 0 &&
    !opts.skipSchoolCounter
  ) {
    addManaCharge(state, 6);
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
      });
    }
  }

  // 星穹弹幕 4件套：单回合达 20 Hit 追射 3 发追踪奥术飞弹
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
      });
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
    handleMonsterDeath(state, monster);
  } else {
    // 首领半血二阶段狂怒变招（任意伤害源将首领血量压至 <= 50% 均触发）
    if (
      monster.isBoss &&
      !monster.phase2Triggered &&
      monster.hp > 0 &&
      monster.hp <= monster.maxHp * 0.5
    ) {
      triggerBossPhase2Enrage(state, monster);
    }

    // 精英词缀：🔥 血怒狂暴 (berserk) 半血以下攻击 ×1.35 并缩短蓄力冷却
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

    if (monster.blinkReady) {
      tryBlinkVoidAssassin(state, monster);
    }
  }
}

function handleMonsterDeath(state: CombatRunState, dead: MonsterEntity): void {
  const idx = state.monsters.indexOf(dead);
  if (idx !== -1) {
    state.monsters.splice(idx, 1);
  } else {
    return;
  }

  const center = gridCellCenter(dead.col, dead.row, dead.gridW, dead.gridH);
  state.monstersKilled += 1;

  const mageKillManaAdd =
    state.activeMageId === 'arcane_apprentice' && (state.mageStars ?? 1) >= 4 ? 4 : 0;
  const baseManaDelta =
    (dead.isBoss ? 50 : dead.isMiniBoss ? 30 : 12) +
    (state.manaOnKillBonus || 0) +
    mageKillManaAdd;
  addManaCharge(state, baseManaDelta);

  state.events.push({
    type: 'monster_died',
    monsterId: dead.id,
    x: center.x,
    y: center.y,
    isBoss: dead.isBoss || dead.isMiniBoss,
    color: MONSTER_META[dead.kind].tintColor,
  });

  grantMonsterLootAndXp(state, dead);

  // 击杀精英(45%概率，金灵Lv10提升至75%) 或 小首领/关底首领(100%概率) 掉落未拥有的局内秘术遗物
  const allowRelicDrops = state.mode === 'endless_tower' || state.chapterId >= 2;
  if (allowRelicDrops && (dead.isBoss || dead.isMiniBoss || dead.isElite)) {
    const eliteRelicChance =
      state.activePetId === 'gold_slime' && state.petLevel >= 10 ? 0.75 : 0.45;
    const rollDeterministic =
      (pureHash(state.seed, state.monstersKilled, state.wave) % 1000) / 1000;
    if (dead.isBoss || dead.isMiniBoss || rollDeterministic < eliteRelicChance) {
      grantRunRelicDeterministic(state, state.monstersKilled, dead.isBoss);
    }
  }

  // 暗影猎杀 4件套：击杀远程或精英怪时，本回合飞行弹珠增伤 +22% 并恢复 4% 生命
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
        state.events.push({
          type: 'hero_healed',
          amount: stalkHeal,
          shieldGained: 0,
        });
      }
    }
  }

  // 猩红圣爵遗物 (relic_vampire_fang)：击杀精英或每累计击杀 6 名普通怪恢复 6% 最大生命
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
        state.events.push({
          type: 'hero_healed',
          amount: vampHeal,
          shieldGained: 0,
        });
      }
    }
  }

  // 凛冬霜语者 ★3 冰晶爆散：冰冻敌人死亡时炸裂 95% 寒霜新星并回 8% 魔力
  if (
    state.activeMageId === 'frost_archmage' &&
    state.mageStars >= 3 &&
    dead.frozenTurns > 0
  ) {
    addManaCharge(state, 8);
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
      damageMonster(state, target, shatterDmg, { heavyHit: true });
    }
  }

  // 灰烬火种遗物 (relic_ember_tinder)：灼烧敌人死亡时爆燃 80% 范围伤并传染灼烧给最近敌人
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
      damageMonster(state, target, tinderDmg, { heavyHit: true });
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

  // 精英词缀：♻️ 魔胎分裂 (split_brood) 死亡在空邻格分裂最多 2 只迷你史莱姆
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

  if (dead.explodesOnDeath) {
    const blastUnit = Math.max(
      state.baseBallAtk * state.atkMultiplier,
      BASELINE_HERO_ATK * chapter.hpMult,
    );
    const blastDmg = Math.round(5.5 * blastUnit);
    state.events.push({
      type: 'vfx_explosion',
      x: center.x,
      y: center.y,
      radius: Math.round((state.modifierId === 'lava_ember' ? 175 : 145) * pyroBlastRadiusMult),
      color: 0xf97316,
    });

    const neighbors = state.monsters.filter((m) => m.hp > 0 && isWithinTileRadius(dead, m, 1));
    for (const target of neighbors) {
      const tc = gridCellCenter(target.col, target.row, target.gridW, target.gridH);
      const dx = tc.x - center.x;
      const dy = tc.y - center.y;
      const dist = Math.hypot(dx, dy) || 1;
      shredBossBreakGauge(state, target, 14, 1);
      damageMonster(state, target, blastDmg, {
        hitX: tc.x,
        hitY: tc.y,
        dirX: dx / dist,
        dirY: dy / dist,
        heavyHit: true,
        skipSchoolCounter: true,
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
      damageMonster(state, target, novaDmg, { heavyHit: true });
    }
  }
}

interface SweptHit {
  kind: 'wall_left' | 'wall_right' | 'wall_top' | 'floor' | 'monster' | 'prop';
  t: number;
  nx: number;
  ny: number;
  monster?: MonsterEntity;
  prop?: BoardPropEntity;
  pushOut?: number;
}

function rayVsExpandedRoundedRect(
  px: number,
  py: number,
  dx: number,
  dy: number,
  ballRadius: number,
  box: { col: number; row: number; gridW: 1 | 2; gridH: 1 | 2 },
): { t: number; nx: number; ny: number; pushOut: number } | null {
  const cellLeft = BOARD.left + box.col * BOARD.tileSize + MONSTER_HITBOX_INSET;
  const cellRight =
    BOARD.left + (box.col + box.gridW) * BOARD.tileSize - MONSTER_HITBOX_INSET;
  const cellTop = BOARD.top + box.row * BOARD.tileSize + MONSTER_HITBOX_INSET;
  const cellBottom =
    BOARD.top + (box.row + box.gridH) * BOARD.tileSize - MONSTER_HITBOX_INSET;

  const xMin = cellLeft + MONSTER_CORNER_RADIUS;
  const xMax = cellRight - MONSTER_CORNER_RADIUS;
  const yMin = cellTop + MONSTER_CORNER_RADIUS;
  const yMax = cellBottom - MONSTER_CORNER_RADIUS;
  const R = ballRadius + MONSTER_CORNER_RADIUS;

  const qx = Math.max(xMin, Math.min(xMax, px));
  const qy = Math.max(yMin, Math.min(yMax, py));
  const ox = px - qx;
  const oy = py - qy;
  const distSq = ox * ox + oy * oy;

  if (distSq < (R - 1e-4) * (R - 1e-4)) {
    const flushLeft = box.col <= 0;
    const flushRight = box.col + box.gridW >= BOARD.cols;
    const flushTop = box.row <= 0;

    let nx = 0;
    let ny = -1;
    let dist = Math.sqrt(distSq);
    if (dist > 1e-6) {
      nx = ox / dist;
      ny = oy / dist;
      if (flushLeft && nx < 0) {
        nx = 1;
        ny = 0;
      } else if (flushRight && nx > 0) {
        nx = -1;
        ny = 0;
      } else if (flushTop && ny < 0) {
        nx = 0;
        ny = 1;
      }
    } else {
      const dLeft = flushLeft ? Infinity : Math.abs(px - xMin);
      const dRight = flushRight ? Infinity : Math.abs(xMax - px);
      const dTop = flushTop ? Infinity : Math.abs(py - yMin);
      const dBottom = Math.abs(yMax - py);
      const minEdge = Math.min(dLeft, dRight, dTop, dBottom);
      if (minEdge === dBottom) {
        nx = 0;
        ny = 1;
      } else if (minEdge === dTop) {
        nx = 0;
        ny = -1;
      } else if (minEdge === dLeft) {
        nx = -1;
        ny = 0;
      } else {
        nx = 1;
        ny = 0;
      }
      dist = 0;
    }
    if (dx * nx + dy * ny < 0) {
      return { t: 0, nx, ny, pushOut: R - dist + 0.2 };
    }
    return null;
  }

  let bestT = 2;
  let bestNx = 0;
  let bestNy = 0;
  const seamEps = 1e-3;

  if (dx > 1e-9) {
    const t = (xMin - R - px) / dx;
    if (t >= 0 && t <= 1 && t < bestT) {
      const hy = py + t * dy;
      if (hy >= yMin - seamEps && hy <= yMax + seamEps) {
        bestT = t;
        bestNx = -1;
        bestNy = 0;
      }
    }
  } else if (dx < -1e-9) {
    const t = (xMax + R - px) / dx;
    if (t >= 0 && t <= 1 && t < bestT) {
      const hy = py + t * dy;
      if (hy >= yMin - seamEps && hy <= yMax + seamEps) {
        bestT = t;
        bestNx = 1;
        bestNy = 0;
      }
    }
  }

  if (dy > 1e-9) {
    const t = (yMin - R - py) / dy;
    if (t >= 0 && t <= 1 && t < bestT) {
      const hx = px + t * dx;
      if (hx >= xMin - seamEps && hx <= xMax + seamEps) {
        bestT = t;
        bestNx = 0;
        bestNy = -1;
      }
    }
  } else if (dy < -1e-9) {
    const t = (yMax + R - py) / dy;
    if (t >= 0 && t <= 1 && t < bestT) {
      const hx = px + t * dx;
      if (hx >= xMin - seamEps && hx <= xMax + seamEps) {
        bestT = t;
        bestNx = 0;
        bestNy = 1;
      }
    }
  }

  const a = dx * dx + dy * dy;
  if (a > 1e-12) {
    const corners: Array<{ kx: number; ky: number; sx: -1 | 1; sy: -1 | 1 }> = [
      { kx: xMin, ky: yMin, sx: -1, sy: -1 },
      { kx: xMax, ky: yMin, sx: 1, sy: -1 },
      { kx: xMin, ky: yMax, sx: -1, sy: 1 },
      { kx: xMax, ky: yMax, sx: 1, sy: 1 },
    ];

    for (const corner of corners) {
      const rx = px - corner.kx;
      const ry = py - corner.ky;
      const b = 2 * (rx * dx + ry * dy);
      if (b >= 0) continue;
      const c = rx * rx + ry * ry - R * R;
      const disc = b * b - 4 * a * c;
      if (disc < 0) continue;
      const t = (-b - Math.sqrt(disc)) / (2 * a);
      if (t >= 0 && t <= 1 && t < bestT) {
        const hx = px + t * dx;
        const hy = py + t * dy;
        const inQuadX = corner.sx < 0 ? hx <= corner.kx + seamEps : hx >= corner.kx - seamEps;
        const inQuadY = corner.sy < 0 ? hy <= corner.ky + seamEps : hy >= corner.ky - seamEps;
        if (inQuadX && inQuadY) {
          bestT = t;
          const invR = 1 / R;
          bestNx = (hx - corner.kx) * invR;
          bestNy = (hy - corner.ky) * invR;
        }
      }
    }
  }

  if (bestT <= 1) {
    const norm = Math.hypot(bestNx, bestNy) || 1;
    return { t: bestT, nx: bestNx / norm, ny: bestNy / norm, pushOut: 0 };
  }
  return null;
}

function findEarliestCollision(
  monsters: MonsterEntity[],
  props: BoardPropEntity[],
  px: number,
  py: number,
  dx: number,
  dy: number,
  ballRadius: number,
  piercedIds: Set<string>,
): SweptHit | null {
  let earliest: SweptHit | null = null;

  const consider = (candidate: SweptHit): void => {
    if (!earliest || candidate.t < earliest.t) {
      earliest = candidate;
    }
  };

  if (dx < -1e-9) {
    const minX = BOARD.left + ballRadius;
    const t = Math.max(0, (minX - px) / dx);
    if (px + dx <= minX && t <= 1) {
      consider({ kind: 'wall_left', t, nx: 1, ny: 0 });
    }
  } else if (dx > 1e-9) {
    const maxX = BOARD.right - ballRadius;
    const t = Math.max(0, (maxX - px) / dx);
    if (px + dx >= maxX && t <= 1) {
      consider({ kind: 'wall_right', t, nx: -1, ny: 0 });
    }
  }

  if (dy < -1e-9) {
    const minY = BOARD.top + ballRadius;
    const t = Math.max(0, (minY - py) / dy);
    if (py + dy <= minY && t <= 1) {
      consider({ kind: 'wall_top', t, nx: 0, ny: 1 });
    }
  } else if (dy > 1e-9) {
    const t = Math.max(0, (BOARD.heroY - py) / dy);
    if (py + dy >= BOARD.heroY && t <= 1) {
      consider({ kind: 'floor', t, nx: 0, ny: -1 });
    }
  }

  for (const m of monsters) {
    if (m.hp <= 0 || piercedIds.has(m.id)) continue;
    const mHit = rayVsExpandedRoundedRect(px, py, dx, dy, ballRadius, m);
    if (mHit) {
      consider({
        kind: 'monster',
        t: mHit.t,
        nx: mHit.nx,
        ny: mHit.ny,
        monster: m,
        pushOut: mHit.pushOut,
      });
    }
  }

  for (const prop of props) {
    if (prop.hp <= 0 || isPassThroughProp(prop.kind)) continue;
    if (isCellOccupiedByMonster(monsters, prop.col, prop.row)) continue;
    const pHit = rayVsExpandedRoundedRect(px, py, dx, dy, ballRadius, {
      col: prop.col,
      row: prop.row,
      gridW: 1,
      gridH: 1,
    });
    if (pHit) {
      consider({
        kind: 'prop',
        t: pHit.t,
        nx: pHit.nx,
        ny: pHit.ny,
        prop,
        pushOut: pHit.pushOut,
      });
    }
  }

  return earliest;
}

function redirectSniperBall(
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
    ball.vx = (dx / dist) * speed;
    ball.vy = (dy / dist) * speed;
  }
}

function checkPortalsAlongSegment(
  state: CombatRunState,
  ball: SimBall,
  segStartX: number,
  segStartY: number,
  segEndX: number,
  segEndY: number,
  spawnedClones: SimBall[],
): boolean {
  if (
    !ball.active ||
    ball.returning ||
    (ball.portalCooldownMs ?? 0) > 0 ||
    state.props.length === 0
  ) {
    return false;
  }

  const abx = segEndX - segStartX;
  const aby = segEndY - segStartY;
  const abLenSq = abx * abx + aby * aby;

  for (const prop of state.props) {
    if (prop.kind !== 'portal_in' || prop.hp <= 0) continue;

    const inCenter = gridCellCenter(prop.col, prop.row, 1, 1);
    let projT = 0;
    if (abLenSq > 1e-9) {
      projT = Math.max(
        0,
        Math.min(
          1,
          ((inCenter.x - segStartX) * abx + (inCenter.y - segStartY) * aby) / abLenSq,
        ),
      );
    }
    const closestX = segStartX + abx * projT;
    const closestY = segStartY + aby * projT;
    const dist = Math.hypot(inCenter.x - closestX, inCenter.y - closestY);
    const captureRadius = isCellOccupiedByMonster(state.monsters, prop.col, prop.row)
      ? BOARD.tileSize * 0.5 + ball.radius + 4
      : PASS_THROUGH_PROP_RADIUS;

    if (dist <= captureRadius) {
      const outProp =
        (prop.linkedPropId
          ? state.props.find((p) => p.id === prop.linkedPropId && p.hp > 0)
          : null) ?? state.props.find((p) => p.kind === 'portal_out' && p.hp > 0);
      if (!outProp) continue;

      let exitCol = outProp.col;
      let exitRow = outProp.row;
      if (isCellOccupiedByMonster(state.monsters, exitCol, exitRow)) {
        outerExit: for (let r = 0; r <= BOARD.rows - 2; r += 1) {
          for (let off = 0; off < BOARD.cols; off += 1) {
            const candidates =
              off === 0 ? [outProp.col] : [outProp.col - off, outProp.col + off];
            for (const c of candidates) {
              if (c < 0 || c >= BOARD.cols) continue;
              if (!isCellOccupiedByMonster(state.monsters, c, r)) {
                exitCol = c;
                exitRow = r;
                break outerExit;
              }
            }
          }
        }
      }

      const rawOutCenter = gridCellCenter(exitCol, exitRow, 1, 1);
      const outCenter = isCellOccupiedByMonster(state.monsters, exitCol, exitRow)
        ? { x: rawOutCenter.x, y: BOARD.top + ball.radius + 2 }
        : rawOutCenter;
      const speed = Math.hypot(ball.vx, ball.vy) || BALL_SPEED;
      const horizSign = exitCol >= 3 ? -1 : 1;
      const diagRad = (52 * Math.PI) / 180;

      ball.x = outCenter.x;
      ball.y = outCenter.y;
      ball.vx = horizSign * Math.cos(diagRad) * speed;
      ball.vy = Math.sin(diagRad) * speed;
      ball.portalCooldownMs = 180;
      ball.piercedIds.clear();

      if (hasRelicGear(state, 'relic_boots_phantom')) {
        const initialVolleyDmg = Math.max(1, Math.round(state.baseBallAtk * state.atkMultiplier));
        const maxSafeDmg = Math.max(ball.damage, initialVolleyDmg * 12);
        ball.damage = Math.min(maxSafeDmg, Math.max(1, Math.round(ball.damage * 1.22)));
        ball.hasPhantomCrit = true;
      }
      if (hasRunRelic(state, 'relic_prism_core')) {
        ball.hasPropCrit = true;
      }

      state.events.push({
        type: 'prop_triggered',
        propId: prop.id,
        kind: 'portal_in',
        x: inCenter.x,
        y: inCenter.y,
      });
      state.events.push({
        type: 'portal_teleported',
        fromX: inCenter.x,
        fromY: inCenter.y,
        toX: outCenter.x,
        toY: outCenter.y,
      });

      trySpawnChainBloomMiniBall(state, ball, spawnedClones);
      return true;
    }
  }
  return false;
}

function checkCloneGatesAlongSegment(
  state: CombatRunState,
  ball: SimBall,
  segStartX: number,
  segStartY: number,
  segEndX: number,
  segEndY: number,
  spawnedClones: SimBall[],
): void {
  if (!ball.active || ball.returning || state.props.length === 0) return;

  const abx = segEndX - segStartX;
  const aby = segEndY - segStartY;
  const abLenSq = abx * abx + aby * aby;

  for (const prop of state.props) {
    if (prop.kind !== 'clone_gate' || prop.hp <= 0) continue;
    if (ball.clonedGateIds?.includes(prop.id)) continue;

    const gateCenter = gridCellCenter(prop.col, prop.row, 1, 1);
    let projT = 0;
    if (abLenSq > 1e-9) {
      projT = Math.max(
        0,
        Math.min(
          1,
          ((gateCenter.x - segStartX) * abx + (gateCenter.y - segStartY) * aby) / abLenSq,
        ),
      );
    }
    const closestX = segStartX + abx * projT;
    const closestY = segStartY + aby * projT;
    const dist = Math.hypot(gateCenter.x - closestX, gateCenter.y - closestY);

    if (dist <= PASS_THROUGH_PROP_RADIUS) {
      if (!ball.clonedGateIds) {
        ball.clonedGateIds = [];
      }
      ball.clonedGateIds.push(prop.id);

      const initialVolleyDmg = Math.max(1, Math.round(state.baseBallAtk * state.atkMultiplier));
      const maxSafeDmg = Math.max(ball.damage, initialVolleyDmg * 12);

      if (hasRelicGear(state, 'relic_boots_phantom')) {
        ball.damage = Math.min(maxSafeDmg, Math.max(1, Math.round(ball.damage * 1.22)));
        ball.hasPhantomCrit = true;
      }
      if (hasRunRelic(state, 'relic_prism_core')) {
        ball.hasPropCrit = true;
      }

      state.events.push({
        type: 'prop_triggered',
        propId: prop.id,
        kind: 'clone_gate',
        x: gateCenter.x,
        y: gateCenter.y,
      });

      const activeBallsCount = state.balls.reduce((acc, b) => acc + (b.active ? 1 : 0), 0);
      const cloneCount = state.activeMageId === 'void_chronomancer' ? 2 : 1;
      const cloneAngles = cloneCount === 2 ? [10, -10] : [10];
      const cloneDmgMult =
        state.activeMageId === 'void_chronomancer' ? (state.mageStars >= 2 ? 2.0 : 1.5) : 1.0;
      const clonedDmg = Math.min(
        maxSafeDmg,
        Math.max(1, Math.round(ball.damage * cloneDmgMult)),
      );
      const speed = Math.hypot(ball.vx, ball.vy) || BALL_SPEED;
      const baseAngle = Math.atan2(ball.vy, ball.vx);
      const counters = getCounters(state);

      for (const degOffset of cloneAngles) {
        if (
          activeBallsCount + state.launchQueue.length + spawnedClones.length >=
          MAX_ACTIVE_BALLS_CAP
        ) {
          break;
        }
        const rotatedRad = baseAngle + (degOffset * Math.PI) / 180;
        const cloned: SimBall = {
          id: counters.nextBallId++,
          kind: ball.kind,
          isMiniClone: ball.isMiniClone,
          x: closestX,
          y: closestY,
          vx: Math.cos(rotatedRad) * speed,
          vy: Math.sin(rotatedRad) * speed,
          radius: ball.radius,
          damage: clonedDmg,
          bounces: ball.bounces,
          shallowWallHits: 0,
          specialUsed: false,
          piercedIds: new Set<string>(ball.piercedIds),
          clonedGateIds: [...ball.clonedGateIds],
          hasPropCrit: ball.hasPropCrit || undefined,
          hasPhantomCrit: ball.hasPhantomCrit || undefined,
          returning: false,
          active: true,
        };
        spawnedClones.push(cloned);
      }

      trySpawnChainBloomMiniBall(state, ball, spawnedClones);
    }
  }
}

function detonatePowderKeg(state: CombatRunState, prop: BoardPropEntity): void {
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
    });
  }

  recordInfernoBlastAndMaybeFissure(state);
}

function resolveMonsterFootprintProps(
  state: CombatRunState,
  col: number,
  row: number,
  gridW: 1 | 2,
  gridH: 1 | 2,
): void {
  if (!state.props || state.props.length === 0) return;
  const overlapping = state.props.filter(
    (p) => p.kind !== 'clone_gate' && rectsOverlap(col, row, gridW, gridH, p.col, p.row, 1, 1),
  );
  for (const p of overlapping) {
    if (!state.props.includes(p)) continue;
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

function resolvePropCollision(
  state: CombatRunState,
  ball: SimBall,
  prop: BoardPropEntity,
  spawnedClones: SimBall[],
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
    const initialVolleyDmg = Math.max(1, Math.round(state.baseBallAtk * state.atkMultiplier));
    const maxSafeDmg = Math.max(ball.damage, initialVolleyDmg * 12);
    const prismMult =
      state.activeMageId === 'void_chronomancer'
        ? state.mageStars >= 2
          ? 2.0
          : 1.5
        : 1.22;
    ball.damage = Math.min(maxSafeDmg, Math.max(1, Math.round(ball.damage * prismMult)));
    return;
  }

  if (prop.kind === 'heal_crystal') {
    const rawHeal = Math.max(1, Math.round(state.heroMaxHp * 0.04));
    const actualHeal = Math.min(Math.max(0, state.heroMaxHp - state.heroHp), rawHeal);
    const overflowShield = Math.max(0, rawHeal - actualHeal);
    state.heroHp += actualHeal;
    if (overflowShield > 0) {
      state.heroShield = Math.min(state.heroMaxHp * 2, state.heroShield + overflowShield);
    }
    state.events.push({
      type: 'hero_healed',
      amount: actualHeal,
      shieldGained: overflowShield,
    });
    addManaCharge(state, 8);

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
      addManaCharge(state, 12);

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
  }
}

function grantStormWarderLaserShield(state: CombatRunState): void {
  if (state.activeMageId === 'storm_warder' && state.mageStars >= 3 && state.heroHp > 0) {
    const shieldAmt = Math.max(1, Math.round(state.heroMaxHp * 0.015));
    state.heroShield = Math.min(state.heroMaxHp * 2, state.heroShield + shieldAmt);
  }
}

function applyFrostCrownIfFrozen(
  state: CombatRunState,
  target: MonsterEntity,
  baseDmg: number,
): number {
  return target.frozenTurns > 0 && hasRunRelic(state, 'relic_frost_crown')
    ? Math.max(1, Math.round(baseDmg * 1.3))
    : baseDmg;
}

function triggerBallSpecialEffects(
  state: CombatRunState,
  ball: SimBall,
  effectiveBallDmg: number,
  struck: MonsterEntity,
  preVx: number,
  preVy: number,
  spawnedClones: SimBall[],
): void {
  const struckCenter = gridCellCenter(struck.col, struck.row, struck.gridW, struck.gridH);
  const coilBonus = hasRunRelic(state, 'relic_storm_coil') ? 2 : 0;
  const pyroRadiusMult = state.activeMageId === 'ember_pyromancer' ? 1.2 : 1.0;
  const pyroBurnMult =
    (state.activeMageId === 'ember_pyromancer' ? 1.25 : 1.0) *
    (getSetCount(state, 'inferno_core') >= 2 ? 1.22 : 1.0);
  const splitAngles = hasRunRelic(state, 'relic_split_prism') ? [-28, 0, 28] : [-26, 26];

  // 凛冬霜语者 200% 超载：本回合全部发射魔球附带连锁闪电
  if (
    state.overchargeTempLightning &&
    ball.kind !== 'lightning' &&
    ball.kind !== 'blizzard'
  ) {
    const ocOthers = state.monsters
      .filter((m) => m.hp > 0 && m.id !== struck.id)
      .map((m) => {
        const c = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
        return { m, c, dist: Math.hypot(c.x - struckCenter.x, c.y - struckCenter.y) };
      })
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 2 + coilBonus);
    if (ocOthers.length > 0) {
      const chain: Vec2[] = [{ x: ball.x, y: ball.y }, struckCenter];
      const arcDmg = Math.max(1, Math.round(effectiveBallDmg * 0.45));
      for (const item of ocOthers) {
        chain.push(item.c);
        shredBossBreakGauge(state, item.m, 3.5, 1);
        damageMonster(state, item.m, applyFrostCrownIfFrozen(state, item.m, arcDmg), {
          hitX: item.c.x,
          hitY: item.c.y,
        });
      }
      state.events.push({ type: 'vfx_lightning', chain });
    }
  }

  switch (ball.kind) {
    case 'normal':
    case 'drill':
    case 'sniper':
    case 'god_lance':
      break;

    case 'lightning': {
      const maxChain = (state.modifierId === 'storm_magnet' ? 5 : 3) + coilBonus;
      const aliveOthers = state.monsters
        .filter((m) => m.hp > 0 && m.id !== struck.id)
        .map((m) => {
          const c = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
          return { m, c, dist: Math.hypot(c.x - struckCenter.x, c.y - struckCenter.y) };
        })
        .sort((a, b) => a.dist - b.dist)
        .slice(0, maxChain);

      const chain: Vec2[] = [{ x: ball.x, y: ball.y }, struckCenter];
      const shockDmg = Math.max(1, Math.round(effectiveBallDmg * 0.5));
      if (aliveOthers.length > 0) {
        for (const item of aliveOthers) {
          chain.push(item.c);
          shredBossBreakGauge(state, item.m, 3.5, 1);
          damageMonster(state, item.m, applyFrostCrownIfFrozen(state, item.m, shockDmg), {
            hitX: item.c.x,
            hitY: item.c.y,
          });
        }
      } else if (struck.hp > 0) {
        shredBossBreakGauge(state, struck, 3.5, 1);
        damageMonster(state, struck, applyFrostCrownIfFrozen(state, struck, shockDmg), {
          hitX: struckCenter.x,
          hitY: struckCenter.y,
        });
      }
      state.events.push({ type: 'vfx_lightning', chain });
      break;
    }

    case 'blizzard': {
      const firstStrike = !ball.specialUsed;
      ball.specialUsed = true;
      const struckWasFrozen = struck.frozenTurns > 0;
      const maxChain = (state.modifierId === 'storm_magnet' ? 6 : 4) + coilBonus;
      const extraFreeze =
        (state.activePetId === 'ice_dragon' ? 0.12 : 0) +
        (state.freezeChanceBonus ?? 0) +
        (hasRunRelic(state, 'relic_frost_crown') ? 0.15 : 0);
      const freezeChance = Math.min(
        0.92,
        (state.modifierId === 'frost_vein' ? 0.6 : 0.45) + extraFreeze,
      );

      if (struck.hp > 0 && (firstStrike || nextRandom(state) < freezeChance)) {
        struck.frozenTurns = Math.max(struck.frozenTurns, 1);
        state.events.push({
          type: 'monster_frozen',
          monsterId: struck.id,
          x: struckCenter.x,
          y: struckCenter.y,
        });
      }

      const aliveOthers = state.monsters
        .filter((m) => m.hp > 0 && m.id !== struck.id)
        .map((m) => {
          const c = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
          return { m, c, dist: Math.hypot(c.x - struckCenter.x, c.y - struckCenter.y) };
        })
        .sort((a, b) => a.dist - b.dist)
        .slice(0, maxChain);

      const chain: Vec2[] = [{ x: ball.x, y: ball.y }, struckCenter];
      const shockDmg = Math.max(1, Math.round(effectiveBallDmg * 0.65));
      if (aliveOthers.length > 0) {
        for (const item of aliveOthers) {
          chain.push(item.c);
          shredBossBreakGauge(state, item.m, 3.5, 1);
          damageMonster(state, item.m, applyFrostCrownIfFrozen(state, item.m, shockDmg), {
            hitX: item.c.x,
            hitY: item.c.y,
          });
          if (item.m.hp > 0 && nextRandom(state) < freezeChance) {
            item.m.frozenTurns = Math.max(item.m.frozenTurns, 1);
            state.events.push({
              type: 'monster_frozen',
              monsterId: item.m.id,
              x: item.c.x,
              y: item.c.y,
            });
          }
        }
      } else if (struck.hp > 0) {
        shredBossBreakGauge(state, struck, 3.5, 1);
        const struckShock =
          struckWasFrozen && hasRunRelic(state, 'relic_frost_crown')
            ? Math.max(1, Math.round(shockDmg * 1.3))
            : shockDmg;
        damageMonster(state, struck, struckShock, { hitX: struckCenter.x, hitY: struckCenter.y });
      }
      state.events.push({ type: 'vfx_lightning', chain });
      break;
    }

    case 'fire': {
      const firstBlast = !ball.specialUsed;
      ball.specialUsed = true;
      const splashRatio = (firstBlast ? 0.65 : 0.35) * pyroBurnMult;
      const splashDmg = Math.max(1, Math.round(effectiveBallDmg * splashRatio));
      const burnDot = Math.max(1, Math.round(effectiveBallDmg * 0.45 * pyroBurnMult));

      state.events.push({
        type: 'vfx_explosion',
        x: struckCenter.x,
        y: struckCenter.y,
        radius: Math.round((state.modifierId === 'lava_ember' ? 165 : 135) * pyroRadiusMult),
        color: 0xf97316,
      });

      if (struck.hp > 0) {
        struck.burnTurns = Math.max(struck.burnTurns, 2);
        struck.burnTickDmg = Math.max(struck.burnTickDmg, burnDot);
      }

      const areaTargets = state.monsters.filter(
        (m) => m.hp > 0 && m.id !== struck.id && isWithinTileRadius(struck, m, 1),
      );
      for (const target of areaTargets) {
        target.burnTurns = Math.max(target.burnTurns, 2);
        target.burnTickDmg = Math.max(target.burnTickDmg, burnDot);
        shredBossBreakGauge(state, target, firstBlast ? 4.0 : 2.0, 1, true);
        damageMonster(state, target, applyFrostCrownIfFrozen(state, target, splashDmg), {
          heavyHit: firstBlast,
        });
      }
      if (firstBlast) {
        recordInfernoBlastAndMaybeFissure(state);
      }
      break;
    }

    case 'meteor': {
      const firstBlast = !ball.specialUsed;
      ball.specialUsed = true;
      const splashRatio = (firstBlast ? 0.75 : 0.4) * pyroBurnMult;
      const splashDmg = Math.max(1, Math.round(effectiveBallDmg * splashRatio));
      const burnDot = Math.max(1, Math.round(effectiveBallDmg * 0.5 * pyroBurnMult));

      state.events.push({
        type: 'vfx_explosion',
        x: struckCenter.x,
        y: struckCenter.y,
        radius: Math.round((state.modifierId === 'lava_ember' ? 175 : 145) * pyroRadiusMult),
        color: 0xf97316,
      });

      if (struck.hp > 0) {
        struck.burnTurns = Math.max(struck.burnTurns, 2);
        struck.burnTickDmg = Math.max(struck.burnTickDmg, burnDot);
      }

      const areaTargets = state.monsters.filter(
        (m) => m.hp > 0 && m.id !== struck.id && isWithinTileRadius(struck, m, 1),
      );
      for (const target of areaTargets) {
        target.burnTurns = Math.max(target.burnTurns, 2);
        target.burnTickDmg = Math.max(target.burnTickDmg, burnDot);
        shredBossBreakGauge(state, target, firstBlast ? 4.0 : 2.0, 1, true);
        damageMonster(state, target, applyFrostCrownIfFrozen(state, target, splashDmg), {
          heavyHit: firstBlast,
        });
      }

      if (firstBlast) {
        recordInfernoBlastAndMaybeFissure(state);
      }

      if (firstBlast && !ball.isMiniClone) {
        const activeBallsCount = state.balls.reduce((acc, b) => acc + (b.active ? 1 : 0), 0);
        const counters = getCounters(state);
        const baseAngle = Math.atan2(ball.vy, ball.vx);
        const speed = Math.hypot(ball.vx, ball.vy) || BALL_SPEED;
        const cloneDmg = Math.max(1, Math.round(ball.damage * 0.6));

        for (const offsetDeg of splitAngles) {
          if (
            activeBallsCount + state.launchQueue.length + spawnedClones.length >=
            MAX_ACTIVE_BALLS_CAP
          ) {
            break;
          }
          const rad = baseAngle + (offsetDeg * Math.PI) / 180;
          spawnedClones.push({
            id: counters.nextBallId++,
            kind: 'fire',
            isMiniClone: true,
            x: ball.x,
            y: ball.y,
            vx: Math.cos(rad) * speed,
            vy: Math.sin(rad) * speed,
            radius: 9,
            damage: cloneDmg,
            bounces: 0,
            shallowWallHits: 0,
            specialUsed: false,
            piercedIds: new Set<string>(),
            returning: false,
            active: true,
          });
        }
      }
      break;
    }

    case 'ice': {
      const guaranteedFirst = !ball.specialUsed;
      ball.specialUsed = true;
      const extraFreeze =
        (state.activePetId === 'ice_dragon' ? 0.12 : 0) +
        (state.freezeChanceBonus ?? 0) +
        (hasRunRelic(state, 'relic_frost_crown') ? 0.15 : 0);
      const freezeChance = Math.min(
        0.9,
        (state.modifierId === 'frost_vein' ? 0.52 : 0.32) + extraFreeze,
      );
      if (struck.hp > 0 && (guaranteedFirst || nextRandom(state) < freezeChance)) {
        struck.frozenTurns = Math.max(struck.frozenTurns, 1);
        state.events.push({
          type: 'monster_frozen',
          monsterId: struck.id,
          x: struckCenter.x,
          y: struckCenter.y,
        });
      }
      break;
    }

    case 'laser_h': {
      grantStormWarderLaserShield(state);
      state.events.push({
        type: 'vfx_laser',
        x1: BOARD.left,
        y1: struckCenter.y,
        x2: BOARD.right,
        y2: struckCenter.y,
        isHorizontal: true,
      });
      const beamRowTop = struck.row;
      const beamRowBottom = struck.row + struck.gridH - 1;
      const rowTargets = state.monsters.filter(
        (m) =>
          m.hp > 0 &&
          m.id !== struck.id &&
          m.row <= beamRowBottom &&
          m.row + m.gridH - 1 >= beamRowTop,
      );
      const laserDmg = Math.max(1, Math.round(effectiveBallDmg * 0.65));
      for (const target of rowTargets) {
        shredBossBreakGauge(state, target, 2.5, 1, true);
        damageMonster(state, target, applyFrostCrownIfFrozen(state, target, laserDmg), {
          dirX: preVx >= 0 ? 1 : -1,
          dirY: 0,
        });
      }
      break;
    }

    case 'laser_v': {
      grantStormWarderLaserShield(state);
      state.events.push({
        type: 'vfx_laser',
        x1: struckCenter.x,
        y1: BOARD.top,
        x2: struckCenter.x,
        y2: BOARD.bottom,
        isHorizontal: false,
      });
      const beamColLeft = struck.col;
      const beamColRight = struck.col + struck.gridW - 1;
      const colTargets = state.monsters.filter(
        (m) =>
          m.hp > 0 &&
          m.id !== struck.id &&
          m.col <= beamColRight &&
          m.col + m.gridW - 1 >= beamColLeft,
      );
      const laserDmg = Math.max(1, Math.round(effectiveBallDmg * 0.65));
      for (const target of colTargets) {
        shredBossBreakGauge(state, target, 2.5, 1, true);
        damageMonster(state, target, applyFrostCrownIfFrozen(state, target, laserDmg), {
          dirX: 0,
          dirY: preVy >= 0 ? 1 : -1,
        });
      }
      break;
    }

    case 'cross_laser': {
      grantStormWarderLaserShield(state);
      state.events.push({
        type: 'vfx_laser',
        x1: BOARD.left,
        y1: struckCenter.y,
        x2: BOARD.right,
        y2: struckCenter.y,
        isHorizontal: true,
      });
      state.events.push({
        type: 'vfx_laser',
        x1: struckCenter.x,
        y1: BOARD.top,
        x2: struckCenter.x,
        y2: BOARD.bottom,
        isHorizontal: false,
      });

      const beamRowTop = struck.row;
      const beamRowBottom = struck.row + struck.gridH - 1;
      const beamColLeft = struck.col;
      const beamColRight = struck.col + struck.gridW - 1;

      const crossTargets = state.monsters.filter((m) => {
        if (m.hp <= 0 || m.id === struck.id) return false;
        const inRow = m.row <= beamRowBottom && m.row + m.gridH - 1 >= beamRowTop;
        const inCol = m.col <= beamColRight && m.col + m.gridW - 1 >= beamColLeft;
        return inRow || inCol;
      });
      const laserDmg = Math.max(1, Math.round(effectiveBallDmg * 0.8));
      for (const target of crossTargets) {
        shredBossBreakGauge(state, target, 3.0, 1, true);
        damageMonster(state, target, applyFrostCrownIfFrozen(state, target, laserDmg), {
          dirX: preVx >= 0 ? 1 : -1,
          dirY: preVy >= 0 ? 1 : -1,
          heavyHit: true,
        });
      }
      break;
    }

    case 'split': {
      if (!ball.specialUsed && !ball.isMiniClone) {
        ball.specialUsed = true;
        const activeBallsCount = state.balls.reduce((acc, b) => acc + (b.active ? 1 : 0), 0);
        const counters = getCounters(state);
        const baseAngle = Math.atan2(ball.vy, ball.vx);
        const speed = Math.hypot(ball.vx, ball.vy) || BALL_SPEED;
        const cloneDmg = Math.max(1, Math.round(ball.damage * 0.55));

        for (const offsetDeg of splitAngles) {
          if (
            activeBallsCount + state.launchQueue.length + spawnedClones.length >=
            MAX_ACTIVE_BALLS_CAP
          ) {
            break;
          }
          const rad = baseAngle + (offsetDeg * Math.PI) / 180;
          spawnedClones.push({
            id: counters.nextBallId++,
            kind: 'normal',
            isMiniClone: true,
            x: ball.x,
            y: ball.y,
            vx: Math.cos(rad) * speed,
            vy: Math.sin(rad) * speed,
            radius: 9,
            damage: cloneDmg,
            bounces: 0,
            shallowWallHits: 0,
            specialUsed: true,
            piercedIds: new Set<string>(),
            returning: false,
            active: true,
          });
        }
      }
      break;
    }

    case 'blackhole': {
      if (!ball.specialUsed) {
        ball.specialUsed = true;
        state.events.push({
          type: 'vfx_explosion',
          x: struckCenter.x,
          y: struckCenter.y,
          radius: 195,
          color: 0x9333ea,
        });

        const implosionDmg = Math.max(1, Math.round(effectiveBallDmg * 1.65));
        const vortexTargets = state.monsters.filter((m) => {
          if (m.hp <= 0) return false;
          const c = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
          return Math.hypot(c.x - struckCenter.x, c.y - struckCenter.y) <= 200;
        });

        for (const target of vortexTargets) {
          if (!target.isBoss && !target.isMiniBoss && target.col !== struck.col) {
            const stepCol = target.col < struck.col ? 1 : -1;
            const nextCol = target.col + stepCol;
            if (
              canOccupyGrid(
                state.monsters,
                nextCol,
                target.row,
                target.gridW,
                target.gridH,
                target.id,
              ) &&
              !hasOverlappingSolidProp(
                state.props,
                nextCol,
                target.row,
                target.gridW,
                target.gridH,
                true,
              )
            ) {
              target.prevCol = target.col;
              target.prevRow = target.row;
              target.col = nextCol;
              resolveMonsterFootprintProps(
                state,
                target.col,
                target.row,
                target.gridW,
                target.gridH,
              );
            }
          }
          shredBossBreakGauge(state, target, 5.0, 1, true);
          damageMonster(state, target, applyFrostCrownIfFrozen(state, target, implosionDmg), {
            heavyHit: true,
          });
        }
      }
      break;
    }

    case 'supernova': {
      if (!ball.specialUsed) {
        ball.specialUsed = true;
        state.events.push({
          type: 'vfx_explosion',
          x: struckCenter.x,
          y: struckCenter.y,
          radius: Math.round(185 * pyroRadiusMult),
          color: 0xfbbf24,
        });

        const solarDmg = Math.max(1, Math.round(effectiveBallDmg * 4.2 * pyroBurnMult));
        const burnDot = Math.max(1, Math.round(effectiveBallDmg * 0.65 * pyroBurnMult));
        const vortexTargets = state.monsters.filter((m) => {
          if (m.hp <= 0) return false;
          const c = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
          return Math.hypot(c.x - struckCenter.x, c.y - struckCenter.y) <= 210;
        });

        for (const target of vortexTargets) {
          if (!target.isBoss && !target.isMiniBoss && target.col !== struck.col) {
            const stepCol = target.col < struck.col ? 1 : -1;
            const nextCol = target.col + stepCol;
            if (
              canOccupyGrid(
                state.monsters,
                nextCol,
                target.row,
                target.gridW,
                target.gridH,
                target.id,
              ) &&
              !hasOverlappingSolidProp(
                state.props,
                nextCol,
                target.row,
                target.gridW,
                target.gridH,
                true,
              )
            ) {
              target.prevCol = target.col;
              target.prevRow = target.row;
              target.col = nextCol;
              resolveMonsterFootprintProps(
                state,
                target.col,
                target.row,
                target.gridW,
                target.gridH,
              );
            }
          }
          target.burnTurns = Math.max(target.burnTurns, 2);
          target.burnTickDmg = Math.max(target.burnTickDmg, burnDot);
          shredBossBreakGauge(state, target, 7.0, 1, true);
          damageMonster(state, target, applyFrostCrownIfFrozen(state, target, solarDmg), {
            heavyHit: true,
          });
        }
        recordInfernoBlastAndMaybeFissure(state);
      } else {
        const splashDmg = Math.max(1, Math.round(effectiveBallDmg * 0.45 * pyroBurnMult));
        const burnDot = Math.max(1, Math.round(effectiveBallDmg * 0.5 * pyroBurnMult));
        if (struck.hp > 0) {
          struck.burnTurns = Math.max(struck.burnTurns, 2);
          struck.burnTickDmg = Math.max(struck.burnTickDmg, burnDot);
        }
        const areaTargets = state.monsters.filter(
          (m) => m.hp > 0 && m.id !== struck.id && isWithinTileRadius(struck, m, 1),
        );
        for (const target of areaTargets) {
          target.burnTurns = Math.max(target.burnTurns, 2);
          target.burnTickDmg = Math.max(target.burnTickDmg, burnDot);
          shredBossBreakGauge(state, target, 2.5, 1, true);
          damageMonster(state, target, applyFrostCrownIfFrozen(state, target, splashDmg));
        }
      }
      break;
    }
  }
}

function applyShallowBounceGuard(ball: SimBall): void {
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

function stepSingleBallCCD(
  state: CombatRunState,
  ball: SimBall,
  dtSec: number,
  spawnedClones: SimBall[],
): void {
  if (!ball.active) return;

  if (!(ball.piercedIds instanceof Set)) {
    ball.piercedIds = new Set<string>();
  }

  if (ball.portalCooldownMs && ball.portalCooldownMs > 0) {
    ball.portalCooldownMs = Math.max(0, ball.portalCooldownMs - dtSec * 1000);
  }

  if (ball.returning) {
    const targetX = state.firstLandedBallX ?? state.heroX;
    const targetY = BOARD.heroY;
    const dx = targetX - ball.x;
    const dy = targetY - ball.y;
    const dist = Math.hypot(dx, dy);
    const maxStep = RETURN_SLIDE_SPEED * dtSec;
    if (dist <= maxStep + 1) {
      ball.x = targetX;
      ball.y = targetY;
      ball.active = false;
    } else {
      ball.x += (dx / dist) * maxStep;
      ball.y += (dy / dist) * maxStep;
    }
    return;
  }

  let remainingFraction = 1;
  let safetyBounces = 0;

  while (remainingFraction > 1e-5 && safetyBounces < 6 && ball.active && !ball.returning) {
    safetyBounces += 1;
    const segStartX = ball.x;
    const segStartY = ball.y;
    const stepDx = ball.vx * dtSec * remainingFraction;
    const stepDy = ball.vy * dtSec * remainingFraction;

    const hit = findEarliestCollision(
      state.monsters,
      state.props,
      ball.x,
      ball.y,
      stepDx,
      stepDy,
      ball.radius,
      ball.piercedIds,
    );

    if (!hit) {
      ball.x += stepDx;
      ball.y += stepDy;
      checkCloneGatesAlongSegment(
        state,
        ball,
        segStartX,
        segStartY,
        ball.x,
        ball.y,
        spawnedClones,
      );
      checkPortalsAlongSegment(
        state,
        ball,
        segStartX,
        segStartY,
        ball.x,
        ball.y,
        spawnedClones,
      );
      remainingFraction = 0;
      break;
    }

    ball.x += stepDx * hit.t;
    ball.y += stepDy * hit.t;
    checkCloneGatesAlongSegment(
      state,
      ball,
      segStartX,
      segStartY,
      ball.x,
      ball.y,
      spawnedClones,
    );
    if (
      checkPortalsAlongSegment(
        state,
        ball,
        segStartX,
        segStartY,
        ball.x,
        ball.y,
        spawnedClones,
      )
    ) {
      remainingFraction = 0;
      break;
    }
    remainingFraction *= 1 - hit.t;

    if (hit.kind === 'floor') {
      ball.y = BOARD.heroY;
      ball.vx = 0;
      ball.vy = 0;
      ball.returning = true;
      if (state.firstLandedBallX === null) {
        state.firstLandedBallX = clampLandingX(ball.x);
      }
      break;
    }

    if (hit.kind === 'wall_left' || hit.kind === 'wall_right' || hit.kind === 'wall_top') {
      ball.x += hit.nx * 0.15;
      ball.y += hit.ny * 0.15;

      const dot = ball.vx * hit.nx + ball.vy * hit.ny;
      if (dot < 0) {
        ball.vx -= 2 * dot * hit.nx;
        ball.vy -= 2 * dot * hit.ny;
      }

      ball.bounces += 1;
      ball.piercedIds.clear();
      applyShallowBounceGuard(ball);

      // 顶壁天花板折返背刺必暴标记（暗影诡术师 ★5 或 暗影背刺刃遗物）
      if (
        hit.kind === 'wall_top' &&
        ((state.activeMageId === 'shadow_trickster' && state.mageStars >= 5) ||
          hasRunRelic(state, 'relic_backstab_dagger'))
      ) {
        ball.topReboundPrimed = true;
      }

      if (state.wallBounceBonus > 0) {
        const initialVolleyDmg = Math.max(1, Math.round(state.baseBallAtk * state.atkMultiplier));
        const maxWallScaledDmg = Math.max(ball.damage, Math.round(initialVolleyDmg * 3.2));
        ball.damage = Math.min(
          maxWallScaledDmg,
          Math.max(1, Math.round(ball.damage * (1 + Math.min(0.35, state.wallBounceBonus)))),
        );
      }

      // S·雷铸龙鳞护腕：每颗弹珠首次撞击石墙反弹时迸射 85% 感电雷弧
      if (hasRelicGear(state, 'relic_bracer_thunder') && !ball.thunderBracerUsed) {
        ball.thunderBracerUsed = true;
        let closestMonster: MonsterEntity | null = null;
        let closestDist = Infinity;
        for (const m of state.monsters) {
          if (m.hp <= 0) continue;
          const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
          const d = Math.hypot(mc.x - ball.x, mc.y - ball.y);
          if (d < closestDist) {
            closestDist = d;
            closestMonster = m;
          }
        }
        if (closestMonster) {
          const mc = gridCellCenter(
            closestMonster.col,
            closestMonster.row,
            closestMonster.gridW,
            closestMonster.gridH,
          );
          state.events.push({
            type: 'vfx_lightning',
            chain: [{ x: ball.x, y: ball.y }, mc],
          });
          const bracerDmg = Math.max(
            1,
            Math.round(0.85 * state.baseBallAtk * state.atkMultiplier),
          );
          damageMonster(state, closestMonster, bracerDmg, { hitX: mc.x, hitY: mc.y });
        }
      }

      if (ball.kind === 'sniper' || ball.kind === 'god_lance') {
        redirectSniperBall(state, ball, ball.kind === 'god_lance');
      }

      state.events.push({
        type: 'wall_bounce',
        x: ball.x,
        y: ball.y,
        nx: hit.nx,
        ny: hit.ny,
        combo: state.combo,
      });

      if (ball.bounces > 360) {
        ball.vy = Math.max(Math.abs(ball.vy), 340);
        const len = Math.hypot(ball.vx, ball.vy) || 1;
        ball.vx = (ball.vx / len) * BALL_SPEED;
        ball.vy = (ball.vy / len) * BALL_SPEED;
      }
      continue;
    }

    if (hit.kind === 'prop' && hit.prop) {
      const push = Math.max(0.2, hit.pushOut ?? 0.2);
      ball.x += hit.nx * push;
      ball.y += hit.ny * push;

      const dot = ball.vx * hit.nx + ball.vy * hit.ny;
      if (dot < 0) {
        ball.vx -= 2 * dot * hit.nx;
        ball.vy -= 2 * dot * hit.ny;
      }
      const speed = Math.hypot(ball.vx, ball.vy) || 1;
      ball.vx = (ball.vx / speed) * BALL_SPEED;
      ball.vy = (ball.vy / speed) * BALL_SPEED;

      ball.bounces += 1;
      ball.piercedIds.clear();
      applyShallowBounceGuard(ball);

      resolvePropCollision(state, ball, hit.prop, spawnedClones);

      if (ball.bounces > 360) {
        ball.vy = Math.max(Math.abs(ball.vy), 340);
        const len = Math.hypot(ball.vx, ball.vy) || 1;
        ball.vx = (ball.vx / len) * BALL_SPEED;
        ball.vy = (ball.vy / len) * BALL_SPEED;
      }
      continue;
    }

    if (hit.kind === 'monster' && hit.monster) {
      const m = hit.monster;
      const preVx = ball.vx;
      const preVy = ball.vy;
      const mCenter = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
      const dyFromCenter = ball.y - mCenter.y;
      const tileHalf = m.gridH * BOARD.tileSize * 0.5;
      const isPiercingBall =
        ball.kind === 'drill' ||
        ball.kind === 'god_lance' ||
        Boolean(state.overchargePierceCrit) ||
        Boolean(ball.topReboundPrimed && preVy > 0);

      // 严格先快照前置冰冻/灼烧状态，杜绝极寒雷暴等单球自触发反应！
      const wasFrozen = m.frozenTurns > 0;
      const wasBurning = m.burnTurns > 0;
      const wasSuperconduct = (m.superconductTurns ?? 0) > 0;
      const reactionBonus = Math.max(0, state.reactionDamageBonus ?? 0);

      let dynamicBallMult = 1.0;
      if (state.activeMageId === 'storm_warder' && state.heroShield > 0) {
        const isBeamOrLightning =
          ball.kind === 'laser_h' ||
          ball.kind === 'laser_v' ||
          ball.kind === 'cross_laser' ||
          ball.kind === 'lightning' ||
          ball.kind === 'blizzard';
        if (state.mageStars >= 2) {
          dynamicBallMult *= 1.18;
          if (isBeamOrLightning) {
            dynamicBallMult *= 1.12;
          }
        } else if (isBeamOrLightning) {
          dynamicBallMult *= 1.3;
        }
      }
      if (hasKeystone(state, 'keystone_overdrive') && state.flightElapsedMs >= 3200) {
        dynamicBallMult *= 1.35;
      }

      const effectiveBallDmg = Math.max(1, Math.round(ball.damage * dynamicBallMult));
      const prevBurnTick = Math.max(1, m.burnTickDmg || Math.round(effectiveBallDmg * 0.45));

      const triggersMelt =
        wasFrozen &&
        (ball.kind === 'fire' || ball.kind === 'meteor' || ball.kind === 'supernova');
      const triggersSuperconduct =
        wasFrozen && (ball.kind === 'lightning' || ball.kind === 'blizzard');
      const triggersSwirl =
        wasBurning &&
        (ball.kind === 'blackhole' ||
          ball.kind === 'split' ||
          ball.kind === 'laser_h' ||
          ball.kind === 'laser_v' ||
          ball.kind === 'cross_laser');

      if (triggersSuperconduct && m.stoneSkinActive) {
        m.stoneSkinActive = false;
      }

      let dmg = ball.damage * dynamicBallMult;
      let isShieldBlocked = false;
      let isFlankCrit = false;
      const isCh1Prologue = state.mode === 'campaign' && state.chapterId === 1;
      const flankBonus = state.flankDamageBonus ?? 0;

      // 灰烬炎术士 ★1+ / 熔核劫火套火球直击增幅 + 永冻冰冠对冰冻加成
      if (ball.kind === 'fire' || ball.kind === 'meteor' || ball.kind === 'supernova') {
        if (state.activeMageId === 'ember_pyromancer') {
          dmg *= 1.25;
        }
        if (getSetCount(state, 'inferno_core') >= 2) {
          dmg *= 1.22;
        }
      }
      if (wasFrozen && hasRunRelic(state, 'relic_frost_crown')) {
        dmg *= 1.3;
      }

      if (m.hasFrontShield) {
        if (!isPiercingBall && preVy < 0 && dyFromCenter > tileHalf * 0.6) {
          isShieldBlocked = true;
          dmg *= 0.3;
        } else if (
          preVy > 0 ||
          (!isCh1Prologue &&
            ball.bounces > 0 &&
            Math.abs(hit.nx) > 0.65 &&
            dyFromCenter <= tileHalf * 0.45)
        ) {
          isFlankCrit = true;
          const baseFlankMult =
            state.modifierId === 'shield_fortress'
              ? 1.7
              : isCh1Prologue
                ? 1.3
                : 1.45;
          dmg *= baseFlankMult + flankBonus;
        }
      } else if (preVy > 0 && (flankBonus > 0 || ball.topReboundPrimed)) {
        isFlankCrit = true;
        dmg *= 1 + flankBonus;
      }

      if (isFlankCrit) {
        trySpawnChainBloomMiniBall(state, ball, spawnedClones);
      }

      const isStoneReduced = Boolean(m.stoneSkinActive && !isPiercingBall);
      if (isStoneReduced) {
        dmg *= 0.35;
      }

      if (ball.kind === 'drill') {
        dmg *= 1.15;
        ball.piercedIds.add(m.id);
        ball.x += (preVx / (Math.hypot(preVx, preVy) || 1)) * 0.5;
        ball.y += (preVy / (Math.hypot(preVx, preVy) || 1)) * 0.5;
      } else if (ball.kind === 'god_lance') {
        dmg *= m.isBoss || m.isMiniBoss ? 2.2 : 1.25;
        ball.piercedIds.add(m.id);
        ball.x += (preVx / (Math.hypot(preVx, preVy) || 1)) * 0.5;
        ball.y += (preVy / (Math.hypot(preVx, preVy) || 1)) * 0.5;
      } else {
        const push = Math.max(0.2, hit.pushOut ?? 0.2);
        ball.x += hit.nx * push;
        ball.y += hit.ny * push;

        const dot = ball.vx * hit.nx + ball.vy * hit.ny;
        if (dot < 0) {
          ball.vx -= 2 * dot * hit.nx;
          ball.vy -= 2 * dot * hit.ny;
        }
        const speed = Math.hypot(ball.vx, ball.vy) || 1;
        ball.vx = (ball.vx / speed) * BALL_SPEED;
        ball.vy = (ball.vy / speed) * BALL_SPEED;
        applyShallowBounceGuard(ball);
      }

      ball.bounces += 1;
      if (ball.bounces % 4 === 0) {
        addManaCharge(state, 1);
      }

      const frostMageCritAdd =
        state.activeMageId === 'frost_archmage' && (wasFrozen || wasSuperconduct)
          ? state.mageStars >= 2
            ? 0.2
            : 0.12
          : 0;
      const ocCritAdd = state.overchargePierceCrit ? 0.35 : 0;
      const riposteCritAdd = state.aegisRipostePrimed ? 0.2 : 0;
      const propCritAdd = ball.hasPropCrit ? 0.18 : 0;
      const phantomBootsCritAdd = ball.hasPhantomCrit ? 0.2 : 0;
      const effectiveCritRate = Math.min(
        0.98,
        state.critRate +
          frostMageCritAdd +
          ocCritAdd +
          riposteCritAdd +
          propCritAdd +
          phantomBootsCritAdd,
      );

      const guaranteedTopBackstab = Boolean(ball.topReboundPrimed && preVy > 0);
      if (guaranteedTopBackstab) {
        ball.topReboundPrimed = false;
      }

      const isCrit =
        !isShieldBlocked && (guaranteedTopBackstab || nextRandom(state) < effectiveCritRate);
      if (isCrit) {
        dmg *= 2.0;
      }

      // 首领星辰韧性条削减（在伤害结算前判定，一旦破防本击立即享受破防易伤！）
      const hasHeavyBreakModifier =
        isFlankCrit ||
        isPiercingBall ||
        ball.kind === 'laser_h' ||
        ball.kind === 'laser_v' ||
        ball.kind === 'cross_laser' ||
        ball.kind === 'fire' ||
        ball.kind === 'meteor' ||
        ball.kind === 'blackhole' ||
        ball.kind === 'supernova' ||
        triggersMelt ||
        triggersSuperconduct ||
        triggersSwirl;
      const dragonBreakMult = ball.isRelicDragonShot ? 2.0 : 1.0;
      shredBossBreakGauge(
        state,
        m,
        2.0,
        (hasHeavyBreakModifier ? 2.2 : 1.0) * dragonBreakMult,
      );

      // 💥 融化 (melt)：冰冻目标被火球/陨星/超新星命中 -> 1.8×(1+反应加成) 核爆并解除冰冻
      if (triggersMelt) {
        const preMelt = dmg;
        dmg *= 1.8 * (1 + reactionBonus);
        state.events.push({
          type: 'elemental_reaction',
          reaction: 'melt',
          x: mCenter.x,
          y: mCenter.y,
          bonusDamage: Math.max(1, Math.round(dmg - preMelt)),
        });
        recordInfernoBlastAndMaybeFissure(state);
      }

      const speedNorm = Math.hypot(preVx, preVy) || 1;
      damageMonster(state, m, dmg, {
        hitX: ball.x,
        hitY: ball.y,
        dirX: preVx / speedNorm,
        dirY: preVy / speedNorm,
        isCrit,
        isShieldBlocked,
        isFlankCrit,
        isStoneReduced,
        heavyHit:
          triggersMelt ||
          Boolean(ball.isRelicDragonShot) ||
          ball.kind === 'drill' ||
          ball.kind === 'god_lance' ||
          ball.kind === 'blackhole' ||
          ball.kind === 'supernova',
      });

      if (triggersMelt && m.hp > 0) {
        m.frozenTurns = 0;
      }

      // S·永恒双龙星杖：双龙巨弹命中释放星辰震荡波
      if (ball.isRelicDragonShot) {
        state.events.push({
          type: 'vfx_explosion',
          x: mCenter.x,
          y: mCenter.y,
          radius: 105,
          color: 0x38bdf8,
        });
        const dragonSplash = Math.max(1, Math.round(effectiveBallDmg * 0.5));
        const dragonNeighbors = state.monsters.filter(
          (other) => other.hp > 0 && other.id !== m.id && isWithinTileRadius(m, other, 1),
        );
        for (const other of dragonNeighbors) {
          shredBossBreakGauge(state, other, 3.0, 1);
          damageMonster(state, other, applyFrostCrownIfFrozen(state, other, dragonSplash), {
            heavyHit: true,
          });
        }
      }

      // 凛霜魂 4件套：命中冰冻或碎甲目标时，迸发 45% 攻击冰晶溅射周围
      if (getSetCount(state, 'frost_soul') >= 4 && (wasFrozen || wasSuperconduct)) {
        const shardDmg = Math.max(1, Math.round(0.45 * state.baseBallAtk * state.atkMultiplier));
        state.events.push({
          type: 'vfx_explosion',
          x: mCenter.x,
          y: mCenter.y,
          radius: 95,
          color: 0x7dd3fc,
        });
        const frostSplashTargets = state.monsters.filter(
          (other) => other.hp > 0 && other.id !== m.id && isWithinTileRadius(m, other, 1),
        );
        for (const other of frostSplashTargets) {
          damageMonster(state, other, applyFrostCrownIfFrozen(state, other, shardDmg));
        }
      }

      // ⚡ 超导 (superconduct)：震碎石像鬼石化，对 1.6 格内敌人造成 35% 磁暴伤并挂 2 回合碎甲易伤
      if (triggersSuperconduct) {
        const scDmg = Math.max(1, Math.round(effectiveBallDmg * 0.35 * (1 + reactionBonus)));
        if (m.hp > 0) {
          m.superconductTurns = Math.max(m.superconductTurns ?? 0, 2);
        }
        state.events.push({
          type: 'elemental_reaction',
          reaction: 'superconduct',
          x: mCenter.x,
          y: mCenter.y,
          bonusDamage: scDmg,
        });

        const scTargets = state.monsters.filter(
          (other) => other.hp > 0 && isWithinFloatTileDistance(m, other, 1.6),
        );
        for (const other of scTargets) {
          if (other.stoneSkinActive) {
            other.stoneSkinActive = false;
          }
          other.superconductTurns = Math.max(other.superconductTurns ?? 0, 2);
          shredBossBreakGauge(state, other, 3.0, 1);
          if (other.id !== m.id) {
            const oc = gridCellCenter(other.col, other.row, other.gridW, other.gridH);
            damageMonster(state, other, applyFrostCrownIfFrozen(state, other, scDmg), {
              hitX: oc.x,
              hitY: oc.y,
              heavyHit: true,
            });
          } else if (other.hp > 0) {
            damageMonster(state, other, applyFrostCrownIfFrozen(state, other, scDmg), {
              hitX: mCenter.x,
              hitY: mCenter.y,
            });
          }
        }
      }

      // 🌪️ 烈焰扩散 (swirl)：立即结算 1.5× 灼烧爆发，并向周围 1.8 格传染 2 回合灼烧
      if (triggersSwirl) {
        const swirlDmg = Math.max(1, Math.round(prevBurnTick * 1.5 * (1 + reactionBonus)));
        state.events.push({
          type: 'elemental_reaction',
          reaction: 'swirl',
          x: mCenter.x,
          y: mCenter.y,
          bonusDamage: swirlDmg,
        });

        if (m.hp > 0) {
          damageMonster(state, m, applyFrostCrownIfFrozen(state, m, swirlDmg), {
            hitX: mCenter.x,
            hitY: mCenter.y,
            heavyHit: true,
          });
        }

        const swirlNeighbors = state.monsters.filter(
          (other) =>
            other.hp > 0 && other.id !== m.id && isWithinFloatTileDistance(m, other, 1.8),
        );
        for (const other of swirlNeighbors) {
          other.burnTurns = Math.max(other.burnTurns, 2);
          other.burnTickDmg = Math.max(other.burnTickDmg, prevBurnTick);
        }
      }

      triggerBallSpecialEffects(
        state,
        ball,
        effectiveBallDmg,
        m,
        preVx,
        preVy,
        spawnedClones,
      );
    }
  }

  ball.x = Math.max(BOARD.left + ball.radius, Math.min(BOARD.right - ball.radius, ball.x));
  if (!ball.returning && ball.y < BOARD.top + ball.radius) {
    ball.y = BOARD.top + ball.radius;
    if (ball.vy < 0) ball.vy = -ball.vy;
  }
}

function spawnSingleLaunchBall(state: CombatRunState, kind: BallKind): void {
  const counters = getCounters(state);
  if (
    typeof state.volleyLaunchedCount === 'number' &&
    Number.isFinite(state.volleyLaunchedCount)
  ) {
    counters.launchedInVolley = state.volleyLaunchedCount;
  }
  if (
    typeof state.volleyTotalCount === 'number' &&
    Number.isFinite(state.volleyTotalCount)
  ) {
    counters.totalInVolley = state.volleyTotalCount;
  }
  if (state.volleyHourglassStartIdx !== undefined) {
    counters.hourglassBonusStartIdx =
      typeof state.volleyHourglassStartIdx === 'number' &&
      Number.isFinite(state.volleyHourglassStartIdx)
        ? state.volleyHourglassStartIdx
        : Infinity;
  }

  const launchedIdx = counters.launchedInVolley++;
  state.volleyLaunchedCount = counters.launchedInVolley;
  const isFirstOrLast =
    launchedIdx === 0 || launchedIdx === Math.max(0, counters.totalInVolley - 1);
  const isDragonShot = isFirstOrLast && hasRelicGear(state, 'relic_staff_eternal');

  const originX = Math.max(
    BOARD.left + BOARD.ballRadius + 4,
    Math.min(BOARD.right - BOARD.ballRadius - 4, state.heroX),
  );
  const originY = BOARD.heroY - LAUNCH_ORIGIN_OFFSET_Y;

  const baseDmg = Math.max(1, Math.round(state.baseBallAtk * state.atkMultiplier));
  const hourglassStart = counters.hourglassBonusStartIdx;
  const isHourglassBonusBall =
    launchedIdx >= hourglassStart && launchedIdx < hourglassStart + 3;
  const dmg = Math.max(
    1,
    Math.round(baseDmg * (isHourglassBonusBall ? 1.25 : 1) * (isDragonShot ? 1.35 : 1)),
  );

  state.balls.push({
    id: counters.nextBallId++,
    kind,
    isMiniClone: false,
    x: originX,
    y: originY,
    vx: state.launchAimDir.x * BALL_SPEED,
    vy: state.launchAimDir.y * BALL_SPEED,
    radius: isDragonShot ? 16 : BOARD.ballRadius,
    damage: dmg,
    bounces: 0,
    shallowWallHits: 0,
    specialUsed: false,
    piercedIds: new Set<string>(),
    clonedGateIds: [],
    isRelicDragonShot: isDragonShot || undefined,
    returning: false,
    active: true,
  });

  // 星辉学徒 ★3 幻影齐射：每次齐射每第 5 颗球自动伴飞分裂 1 颗奥术幻影球
  if (
    state.activeMageId === 'arcane_apprentice' &&
    state.mageStars >= 3 &&
    (launchedIdx + 1) % 5 === 0
  ) {
    const activeCount = state.balls.reduce((acc, b) => acc + (b.active ? 1 : 0), 0);
    if (activeCount + state.launchQueue.length < MAX_ACTIVE_BALLS_CAP) {
      const echoAngle =
        Math.atan2(state.launchAimDir.y, state.launchAimDir.x) + (11 * Math.PI) / 180;
      state.balls.push({
        id: counters.nextBallId++,
        kind: 'normal',
        isMiniClone: true,
        x: originX,
        y: originY,
        vx: Math.cos(echoAngle) * BALL_SPEED,
        vy: Math.sin(echoAngle) * BALL_SPEED,
        radius: 9,
        damage: Math.max(1, Math.round(baseDmg * 0.55)),
        bounces: 0,
        shallowWallHits: 0,
        specialUsed: true,
        piercedIds: new Set<string>(),
        returning: false,
        active: true,
      });
    }
  }

  state.events.push({
    type: 'mage_cast_ball',
    x: originX,
    y: originY,
    aimAngle: Math.atan2(state.launchAimDir.y, state.launchAimDir.x),
    kind,
  });
}

function enterEnemyAttackPhase(state: CombatRunState): boolean {
  const chapter = getEffectiveChapterConfig(state);
  const counters = getCounters(state);
  const isEndless = state.mode === 'endless_tower';

  const burningSnapshot = state.monsters.filter((m) => m.hp > 0 && m.burnTurns > 0);
  for (const m of burningSnapshot) {
    if (m.hp <= 0) continue;
    damageMonster(state, m, m.burnTickDmg, { dirX: 0, dirY: -1, skipSchoolCounter: true });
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

  const actingSnapshot = [...state.monsters];
  for (const m of actingSnapshot) {
    if (m.hp <= 0 || m.frozenTurns > 0 || (m.bossStunnedTurns ?? 0) > 0) continue;

    if (m.isBoss || m.isMiniBoss) {
      m.bossTurnCounter += 1;
    }

    if (m.actionPeriod <= 0) continue;

    if (m.actionCd <= 1) {
      const mCenter = gridCellCenter(m.col, m.row, m.gridW, m.gridH);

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
          damage: m.atk,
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
          damage: m.atk,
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
          damage: m.atk,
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
        const dodgedSlam = Boolean(hasLockedZone && lockedCols && !lockedCols.includes(heroCol));
        const slamCenterX =
          hasLockedZone && lockedCols
            ? BOARD.left +
              ((lockedCols[0]! + lockedCols[lockedCols.length - 1]! + 1) * 0.5) * BOARD.tileSize
            : targetHeroX;
        const boulderTargetX = dodgedSlam ? slamCenterX : targetHeroX;
        const slamDmg = dodgedSlam
          ? 0
          : computeBossBoulderDamage(m, chapter, m.bossTurnCounter, isEndless);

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

        if (m.kind === 'boss_golem') {
          const golemPropKind: BoardPropKind =
            nextRandom(state) < 0.5 ? 'stone_pillar' : 'prism_bumper';
          spawnBoardPropOnFreeCell(state, golemPropKind, 2, 4, true);
        } else if (m.kind === 'boss_pharaoh') {
          if (state.monsters.length < 10) {
            const summonKind: MonsterKind =
              nextRandom(state) < 0.45 ? 'mimic_chest' : 'orc_shield';
            const summonCol = Math.max(
              0,
              Math.min(BOARD.cols - 1, m.col + (nextRandom(state) < 0.5 ? -1 : m.gridW)),
            );
            const summoned = createMonsterFromSpec(
              state,
              { kind: summonKind, col: summonCol, row: Math.min(3, m.row + 1) },
              state.wave,
              chapter,
              0,
              false,
            );
            if (summoned) {
              state.monsters.push(summoned);
            }
          }
        }

        m.bossSlamCols = null;
      }

      // 精英词缀：🩸 噬魂汲取 (vampiric) 攻击时回血 12%
      if (m.affixes?.includes('vampiric') && m.kind !== 'shaman' && m.hp > 0 && m.hp < m.maxHp) {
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

      m.actionCd = m.actionPeriod;
      if (m.kind === 'boss_pharaoh' && m.actionPeriod <= 1) {
        m.bossSlamCols = computeBossSlamColumns(state.heroX);
      }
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
      const healAmount = Math.max(1, Math.round(ally.maxHp * 0.35));
      ally.hp = Math.min(ally.maxHp, ally.hp + healAmount);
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

  if (proj.kind === 'boss_boulder' && proj.damage <= 0) {
    state.events.push({
      type: 'vfx_explosion',
      x: proj.targetX,
      y: BOARD.bottom,
      radius: 115,
      color: 0xf97316,
    });
    return;
  }

  if (proj.chillsBall || proj.kind === 'frost_bolt') {
    state.chilledBallPenalty = 1;
  }

  const cause: 'ranged' | 'boss_slam' | 'frost' =
    proj.kind === 'boss_boulder'
      ? 'boss_slam'
      : proj.chillsBall || proj.kind === 'frost_bolt'
        ? 'frost'
        : 'ranged';
  applyHeroHit(state, proj.damage, proj.targetX, proj.targetY, cause);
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

function enterEnemyMarchPhase(state: CombatRunState): boolean {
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

    if (m.kind === 'void_assassin') {
      m.blinkReady = true;
    }

    // 首领破防瘫痪眩晕结算：本回合跳过行军，确保跨满一整轮玩家瞄准齐射后才重装满格韧性条！
    if ((m.bossStunnedTurns ?? 0) > 0) {
      const stunTurn = m.bossStunAppliedTurn;
      if (!state.isFreeWaveAdvance && (stunTurn === undefined || stunTurn < state.turnsPlayed)) {
        m.bossStunnedTurns = Math.max(0, (m.bossStunnedTurns ?? 0) - 1);
        if (m.bossStunnedTurns <= 0) {
          m.bossStunAppliedTurn = undefined;
          if (typeof m.breakMax === 'number') {
            m.breakGauge = m.breakMax;
          }
          if (
            (m.isBoss || m.isMiniBoss) &&
            m.actionPeriod > 0 &&
            m.actionCd <= 1 &&
            !m.bossSlamCols
          ) {
            m.bossSlamCols = computeBossSlamColumns(state.heroX);
          }
        }
      }
      continue;
    }

    if (m.frozenTurns > 0) {
      m.frozenTurns = Math.max(0, m.frozenTurns - 1);
      continue;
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
          resolveMonsterFootprintProps(state, m.col, m.row, m.gridW, m.gridH);
        }
      }
      continue;
    }

    const nextBottomRow = m.row + 1 + m.gridH - 1;
    if (nextBottomRow >= 7) {
      const breachDmg = computeBreachDamage(m, chapter, isEndless);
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

      applyHeroHit(state, breachDmg, state.heroX, BOARD.heroY - 30, 'breach');

      if (m.isBoss || m.isMiniBoss) {
        const recoilRow = Math.max(0, 7 - m.gridH - 1);
        if (canOccupyGrid(state.monsters, m.col, recoilRow, m.gridW, m.gridH, m.id)) {
          m.row = recoilRow;
        } else {
          m.row = Math.max(0, 7 - m.gridH);
        }
        resolveMonsterFootprintProps(state, m.col, m.row, m.gridW, m.gridH);
      } else {
        const idx = state.monsters.indexOf(m);
        if (idx !== -1) state.monsters.splice(idx, 1);
      }

      if (state.heroHp <= 0) {
        counters.marchedMonsterIdsThisPhase.clear();
        enterDefeatClimax(state);
        return true;
      }
      continue;
    }

    const blockedByOther = !canOccupyGrid(state.monsters, m.col, m.row + 1, m.gridW, m.gridH, m.id);
    if (!blockedByOther) {
      m.row += 1;
      resolveMonsterFootprintProps(state, m.col, m.row, m.gridW, m.gridH);

      if (
        m.berserkTriggered &&
        !m.isBoss &&
        !m.isMiniBoss &&
        m.row <= 3 &&
        canOccupyGrid(state.monsters, m.col, m.row + 1, m.gridW, m.gridH, m.id)
      ) {
        m.row += 1;
        resolveMonsterFootprintProps(state, m.col, m.row, m.gridW, m.gridH);
      }
    }

    // 🩸 噬魂汲取精英：本回合未受击行军时回血 12%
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

  if (state.wave >= state.maxWaves && state.monsters.length === 0 && state.heroHp > 0) {
    enterBossDeathClimax(state);
    return true;
  }

  if (state.wave < state.maxWaves) {
    const activeBossOrMini = state.monsters.find(
      (m) => (m.isBoss || m.isMiniBoss) && m.hp > 0,
    );
    const holdForBoss = Boolean(activeBossOrMini && activeBossOrMini.bossTurnCounter < 3);
    if (!holdForBoss) {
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

function applyTurnEndMageAndKeystoneEffects(state: CombatRunState): void {
  // 星界占星师 ★3 星盘造物：每过 3 回合自动在棋盘空位召唤 1 座折射棱镜或倍增门
  if (
    state.activeMageId === 'void_chronomancer' &&
    state.mageStars >= 3 &&
    state.turnsPlayed > 0 &&
    state.turnsPlayed % 3 === 0
  ) {
    const kind: BoardPropKind = state.turnsPlayed % 6 === 0 ? 'clone_gate' : 'prism_bumper';
    spawnBoardPropDeterministic(state, kind, 770 + state.turnsPlayed, 2, 5, false);
  }

  // 守护基石【圣盾反震】：回合结束若护盾未破，下回合全弹暴击+20% 并对前排怪物释放圣光震荡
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
        damageMonster(state, m, shockDmg, { dirX: 0, dirY: -1, skipSchoolCounter: true });
      }
    }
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

  const staffTier = save.equipped?.staff?.tier ?? 1;
  const robeTier = save.equipped?.robe?.tier ?? 1;
  const ringTier = save.equipped?.ring?.tier ?? 1;
  const crownTier = save.equipped?.crown?.tier ?? 1;
  const bracerTier = save.equipped?.bracer?.tier ?? 1;
  const bootsTier = save.equipped?.boots?.tier ?? 1;

  const arsenalLv = Math.max(0, save.talents?.arsenal ?? 0);
  const precisionLv = Math.max(0, save.talents?.precision ?? 0);
  const ricochetLv = Math.max(0, save.talents?.ricochet ?? 0);
  const aegisLv = Math.max(0, save.talents?.aegis ?? 0);
  const manaFlowLv = Math.max(0, save.talents?.mana_flow ?? 0);
  const fortuneLv = Math.max(0, save.talents?.fortune ?? 0);
  const giantSlayerLv = Math.max(0, save.talents?.giant_slayer ?? 0);

  const activePetId = save.activePetId ?? null;
  const petLevel = activePetId ? Math.max(1, save.unlockedPets?.[activePetId] ?? 1) : 1;

  // 出战秘术法师与星级配置（兼容旧单测空 mages 存档）
  const activeMageId: MageHeroId =
    save.activeMageId && MAGE_HERO_META[save.activeMageId]
      ? save.activeMageId
      : 'arcane_apprentice';
  const mageState = save.mages?.[activeMageId];
  const mageStars = (mageState?.stars ?? 1) as 1 | 2 | 3 | 4 | 5;
  const mageMeta = MAGE_HERO_META[activeMageId];
  const hasExplicitMageRoster = Boolean(save.mages);

  // 汇总 6 部位套装共鸣、随机洗练词条、S级传世神装与法则基石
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

  for (const slot of ALL_EQUIP_SLOTS) {
    const piece = save.equipped?.[slot];
    if (!piece) continue;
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
        }
      }
    }
  }

  const starterDeck: BallKind[] = [
    'normal',
    'normal',
    'normal',
    'normal',
    'lightning',
    'fire',
  ];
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

  const mageCritAdd = activeMageId === 'shadow_trickster' ? 0.12 : 0;
  const setCritAdd = (activeSetCounts.shadow_stalker ?? 0) >= 2 ? 0.1 : 0;
  const critRate = Math.min(
    0.95,
    Number(
      (
        0.08 +
        (ringTier >= 3 ? 0.1 : 0) +
        (activePetId === 'thunder_owl' ? 0.08 : 0) +
        precisionLv * 0.02 +
        mageCritAdd +
        setCritAdd +
        affixCritAdd
      ).toFixed(4),
    ),
  );

  // 星辉学徒 ★1 +8% 墙反增伤在正式 v4 存档（含 mages 字段）或升星后激活，保护旧单测无 mages 基准值
  const apprenticeWallAdd =
    activeMageId === 'arcane_apprentice' && (hasExplicitMageRoster || mageStars >= 2) ? 0.08 : 0;
  const stormSetWallAdd = (activeSetCounts.arcane_storm ?? 0) >= 2 ? 0.12 : 0;
  const wallBounceBonus = Number(
    (
      (bracerTier >= 3 ? 0.2 : 0) +
      ricochetLv * 0.04 +
      apprenticeWallAdd +
      stormSetWallAdd +
      affixWallBounceAdd
    ).toFixed(4),
  );

  const bossDamageBonus = Number((giantSlayerLv * 0.05 + affixBossBreakAdd * 0.35).toFixed(4));
  const robeWaveHealRatio = activeRelicGearIds.includes('relic_robe_astral')
    ? 0.1
    : robeTier >= 3
      ? 0.06
      : 0;

  const hasSolsticeCrown = activeRelicGearIds.includes('relic_crown_solstice');
  const rawBaseMana = 35 + manaFlowLv * 6;
  const crownBoostedMana = crownTier >= 3 ? Math.max(70, rawBaseMana) : rawBaseMana;
  const manaCharge = hasSolsticeCrown
    ? Math.min(200, crownBoostedMana + 50)
    : Math.min(100, crownBoostedMana);

  const waveStartShieldRatio = Number(
    (
      (activeMageId === 'storm_warder' ? 0.14 : 0) +
      affixWaveShieldAdd
    ).toFixed(4),
  );
  const starterShield =
    (aegisLv > 0 ? Math.round(heroStats.maxHp * aegisLv * 0.04) : 0) +
    (waveStartShieldRatio > 0 ? Math.round(heroStats.maxHp * waveStartShieldRatio) : 0);

  const modifierId = chapter.modifierId;
  const goldDropMultiplier = Number(
    (
      1 +
      fortuneLv * 0.06 +
      (activePetId === 'gold_slime' ? 0.25 : 0) +
      (modifierId === 'treasure_trove' ? 0.4 : 0)
    ).toFixed(4),
  );

  const freezeChanceBonus = Number(
    (
      (activeMageId === 'frost_archmage' ? 0.15 : 0) +
      ((activeSetCounts.frost_soul ?? 0) >= 2 ? 0.12 : 0)
    ).toFixed(4),
  );

  const reactionDamageBonus = Number(
    (
      (activeMageId === 'frost_archmage' ? (mageStars >= 4 ? 0.35 : 0.2) : 0) +
      (activeMageId === 'ember_pyromancer' ? (mageStars >= 2 ? 0.4 : 0.25) : 0) +
      ((activeSetCounts.inferno_core ?? 0) >= 2 ? 0.22 : 0) +
      affixReactionAdd
    ).toFixed(4),
  );

  const flankDamageBonus = Number(
    (
      (activeMageId === 'shadow_trickster' ? (mageStars >= 2 ? 0.35 : 0.2) : 0) +
      ((activeSetCounts.shadow_stalker ?? 0) >= 2 ? 0.2 : 0) +
      (activeRelicGearIds.includes('relic_boots_phantom') ? 0.25 : 0) +
      affixFlankAdd
    ).toFixed(4),
  );

  const bossBreakMultiplier = Number(
    (
      1 +
      (activeMageId === 'ember_pyromancer' && mageStars >= 2 ? 0.25 : 0) +
      affixBossBreakAdd
    ).toFixed(4),
  );

  const ultChargeMultiplier = Number(
    (
      1 +
      (activeMageId === 'void_chronomancer' ? (mageStars >= 2 ? 0.3 : 0.18) : 0) +
      ((activeSetCounts.arcane_storm ?? 0) >= 2 ? 0.18 : 0) +
      affixUltChargeAdd
    ).toFixed(4),
  );

  const starterEvade = activeMageId === 'shadow_trickster' && mageStars >= 3 ? 1 : 0;

  const state: CombatRunState = {
    seed: safeSeed,
    rngState: safeSeed | 0,
    mode,
    chapterId: chapter.id,
    realmId: chapter.realmId,
    chapterName: chapter.name,
    modifierId,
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
    heroShield: starterShield,
    baseBallAtk: heroStats.atk,
    atkMultiplier: 1.0,
    critRate,
    wallBounceBonus,
    bossDamageBonus,
    vampireComboHeal: false,
    manaOnKillBonus: 0,
    robeWaveHealRatio,
    goldDropMultiplier,
    clutchGateAvailable: true,
    chilledBallPenalty: 0,

    activeMageId,
    mageStars,
    activeSetCounts,
    activeRelicGearIds,
    activeKeystoneIds,
    runRelics: [],

    freezeChanceBonus,
    reactionDamageBonus,
    flankDamageBonus,
    bossBreakMultiplier,
    ultChargeMultiplier,
    waveStartShieldRatio,
    launchIntervalMs: mageMeta.launchIntervalMs,

    evadeCharges: starterEvade,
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
    volleyTotalCount: starterDeck.length,
    volleyHourglassStartIdx: null,
    pendingArcaneEvent: null,

    activePetId,
    petLevel,
    petCastCd: 2,

    level: 1,
    xp: 0,
    xpToNext: computeXpToNext(1),
    pendingLevelUps: 0,
    skillChoices: [],
    ownedSkills: {},

    manaCharge,
    ballDeck: starterDeck,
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

export function computeAimPreview(state: CombatRunState, rawAimVec: Vec2): AimLinePreview {
  const origin: Vec2 = {
    x: Math.max(
      BOARD.left + BOARD.ballRadius + 2,
      Math.min(BOARD.right - BOARD.ballRadius - 2, state.heroX),
    ),
    y: BOARD.heroY - LAUNCH_ORIGIN_OFFSET_Y,
  };
  const aimDir = normalizeAimVector(rawAimVec);
  const segments: Vec2[] = [origin];
  const emptyPierced = new Set<string>();
  const props = state.props ?? [];

  const maxPrimaryDist = 1400;
  const hit1 = findEarliestCollision(
    state.monsters,
    props,
    origin.x,
    origin.y,
    aimDir.x * maxPrimaryDist,
    aimDir.y * maxPrimaryDist,
    BOARD.ballRadius,
    emptyPierced,
  );

  if (!hit1) {
    segments.push({
      x: origin.x + aimDir.x * 420,
      y: origin.y + aimDir.y * 420,
    });
    return { origin, aimDir, segments };
  }

  let curPt: Vec2 = {
    x: origin.x + aimDir.x * maxPrimaryDist * hit1.t + hit1.nx * 0.2,
    y: origin.y + aimDir.y * maxPrimaryDist * hit1.t + hit1.ny * 0.2,
  };
  segments.push(curPt);

  const extraBounces = MAGE_HERO_META[state.activeMageId]?.aimExtraBounces ?? 0;
  const totalBounceSegs = 1 + Math.max(0, extraBounces);
  let curDir: Vec2 = { x: aimDir.x, y: aimDir.y };
  let lastHit: SweptHit | null = hit1;

  for (let b = 0; b < totalBounceSegs; b += 1) {
    if (!lastHit || lastHit.kind === 'floor') break;

    const dot = curDir.x * lastHit.nx + curDir.y * lastHit.ny;
    const rx = curDir.x - 2 * dot * lastHit.nx;
    const ry = curDir.y - 2 * dot * lastHit.ny;
    const norm = Math.hypot(rx, ry) || 1;
    curDir = { x: rx / norm, y: ry / norm };

    const isFinalBounceSeg = b === totalBounceSegs - 1;
    const segLen = isFinalBounceSeg ? 240 : 1150;

    const nextHit = findEarliestCollision(
      state.monsters,
      props,
      curPt.x,
      curPt.y,
      curDir.x * segLen,
      curDir.y * segLen,
      BOARD.ballRadius,
      emptyPierced,
    );

    if (nextHit) {
      curPt = {
        x: curPt.x + curDir.x * segLen * nextHit.t + nextHit.nx * 0.2,
        y: curPt.y + curDir.y * segLen * nextHit.t + nextHit.ny * 0.2,
      };
      segments.push(curPt);
      lastHit = nextHit;
    } else {
      segments.push({
        x: curPt.x + curDir.x * segLen,
        y: curPt.y + curDir.y * segLen,
      });
      lastHit = null;
    }
  }

  return { origin, aimDir, segments };
}

export function fireVolley(state: CombatRunState, rawAimVec: Vec2): boolean {
  if (state.phase !== 'aiming' || state.ballDeck.length === 0) {
    return false;
  }

  // 若无头单测或玩家未点弹珠工坊直接发射，自动清空挂起事件绝不卡死
  if (state.pendingArcaneEvent) {
    state.pendingArcaneEvent = null;
  }

  const counters = getCounters(state);
  for (const m of state.monsters) {
    m.hitThisTurn = false;
  }
  counters.launchedInVolley = 0;
  state.volleyLaunchedCount = 0;

  state.isFreeUltVolley = false;
  state.isFreeWaveAdvance = false;
  state.arcaneStormTriggeredThisTurn = false;
  state.chainBloomUsedThisTurn = false;

  const aimDir = normalizeAimVector(rawAimVec);
  state.phase = 'shooting';
  state.phaseElapsedMs = 0;
  state.phaseDurationMs = 0;
  state.flightElapsedMs = 0;
  state.speedScale = state.userSpeedScale ?? 1;
  state.combo = 0;
  state.firstLandedBallX = null;
  state.launchAimDir = aimDir;

  let volleyDeck = [...state.ballDeck];

  if (state.chilledBallPenalty > 0) {
    if (volleyDeck.length > 2) {
      const targetCount = Math.max(2, volleyDeck.length - state.chilledBallPenalty);
      volleyDeck = volleyDeck.slice(0, targetCount);
    }
    state.chilledBallPenalty = 0;
  }

  // ★5 满星秘术法师专属弹幕升格特效
  if (state.mageStars >= 5 && volleyDeck.length > 0) {
    switch (state.activeMageId) {
      case 'arcane_apprentice':
        volleyDeck[volleyDeck.length - 1] = 'god_lance';
        break;
      case 'frost_archmage':
        if (volleyDeck.length >= 6) volleyDeck[5] = 'blizzard';
        break;
      case 'ember_pyromancer':
        if (volleyDeck.length >= 6) volleyDeck[5] = 'meteor';
        break;
      case 'storm_warder':
        if (volleyDeck.length >= 6) volleyDeck[5] = 'cross_laser';
        break;
      case 'void_chronomancer':
        if (volleyDeck.length >= 6) volleyDeck[5] = 'supernova';
        break;
      case 'shadow_trickster':
        break;
    }
  }

  // 时光沙漏遗物：在寒霜减球结算后追加 +3 颗强化奥术球（伤害+25%）
  if (hasRunRelic(state, 'relic_chrono_hourglass') && (state.turnsPlayed + 1) % 3 === 0) {
    counters.hourglassBonusStartIdx = volleyDeck.length;
    state.volleyHourglassStartIdx = volleyDeck.length;
    volleyDeck.push('normal', 'normal', 'normal');
  } else {
    counters.hourglassBonusStartIdx = Infinity;
    state.volleyHourglassStartIdx = null;
  }

  counters.totalInVolley = volleyDeck.length;
  state.volleyTotalCount = volleyDeck.length;
  state.launchQueue = volleyDeck;
  state.launchTimerMs = 0;
  state.balls = [];

  const firstKind = state.launchQueue.shift();
  if (firstKind) {
    spawnSingleLaunchBall(state, firstKind);
  }
  return true;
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
        state.flightElapsedMs > 7000 ? 3 : state.flightElapsedMs > 4000 ? 2 : 1;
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

      if (state.flightElapsedMs > 22000) {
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

      const remainingProjectiles: EnemyProjectileEntity[] = [];
      for (const proj of state.enemyProjectiles) {
        proj.progress = Math.min(1, proj.progress + sliceMs / Math.max(1, proj.durationMs));
        proj.x = proj.startX + (proj.targetX - proj.startX) * proj.progress;
        proj.y = proj.startY + (proj.targetY - proj.startY) * proj.progress;

        if (proj.progress >= 1) {
          resolveProjectileArrival(state, proj);
          if (state.heroHp <= 0) {
            enterDefeatClimax(state);
            return;
          }
        } else {
          remainingProjectiles.push(proj);
        }
      }
      state.enemyProjectiles = remainingProjectiles;

      if (state.phaseElapsedMs >= state.phaseDurationMs) {
        for (const proj of state.enemyProjectiles) {
          resolveProjectileArrival(state, proj);
          if (state.heroHp <= 0) {
            enterDefeatClimax(state);
            return;
          }
        }
        state.enemyProjectiles = [];

        const enteredClimax = enterEnemyMarchPhase(state);
        if (enteredClimax) return;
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

export function applySkillChoice(state: CombatRunState, skillId: string): boolean {
  const def =
    state.skillChoices.find((s) => s.id === skillId) ??
    SKILL_UPGRADES.find((s) => s.id === skillId);
  if (!def) return false;

  state.ownedSkills[def.id] = (state.ownedSkills[def.id] ?? 0) + 1;

  if (def.ballGrant) {
    state.ballDeck.push(def.ballGrant);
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
    state.vampireComboHeal = true;
  }
  if (def.manaOnKillAdd) {
    state.manaOnKillBonus = (state.manaOnKillBonus || 0) + def.manaOnKillAdd;
  }

  let totalHealed = 0;
  let shieldGained = 0;
  if (def.maxHpAddRatio) {
    const hpBoost = Math.round(state.heroMaxHp * def.maxHpAddRatio);
    state.heroMaxHp += hpBoost;
    state.heroHp = Math.min(state.heroMaxHp, state.heroHp + hpBoost);
    totalHealed += hpBoost;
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
    state.hasTurnShield = true;
    const shieldAmt = Math.round(state.heroMaxHp * 0.12);
    state.heroShield = Math.max(state.heroShield, shieldAmt);
    shieldGained = shieldAmt;
  }

  if (totalHealed > 0 || shieldGained > 0) {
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

  state.manaCharge = isOvercharged && hasRelicGear(state, 'relic_crown_solstice') ? 45 : 0;
  state.chilledBallPenalty = 0;

  if (hasRunRelic(state, 'relic_mana_chalice')) {
    const chaliceShield = Math.max(1, Math.round(state.heroMaxHp * 0.12));
    state.heroShield = Math.min(state.heroMaxHp * 2, state.heroShield + chaliceShield);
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

  // 全流派奥义统一对首领韧性条造成重创削韧（普通 45 / 超载 75）
  const baseBreakShred = isOvercharged ? 75 : 45;
  for (const m of state.monsters) {
    if (m.hp > 0 && (m.isBoss || m.isMiniBoss)) {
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

      const mult = (isOvercharged ? 3.8 : 2.4) + starSteps * 0.16;
      const novaDmg = Math.max(1, Math.round(mult * unitAtk));
      const hitSnapshot = [...state.monsters];
      for (const m of hitSnapshot) {
        if (m.hp <= 0) continue;
        damageMonster(state, m, novaDmg, {
          dirX: 0,
          dirY: -1,
          heavyHit: true,
          fromUltimate: true,
        });
      }

      const pushSnapshot = [...state.monsters].sort((a, b) => a.row - b.row);
      for (const m of pushSnapshot) {
        if (m.hp <= 0) continue;
        m.frozenTurns = Math.max(m.frozenTurns, 1);
        const c = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
        state.events.push({
          type: 'monster_frozen',
          monsterId: m.id,
          x: c.x,
          y: c.y,
        });

        if (m.row > 0 && canOccupyGrid(state.monsters, m.col, m.row - 1, m.gridW, m.gridH, m.id)) {
          m.prevCol = m.col;
          m.prevRow = m.row;
          m.row -= 1;
          resolveMonsterFootprintProps(state, m.col, m.row, m.gridW, m.gridH);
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

      const mult = (isOvercharged ? 4.6 : 3.1) + starSteps * 0.18;
      const stormDmg = Math.max(1, Math.round(mult * unitAtk));
      const snapshot = [...state.monsters];
      for (const m of snapshot) {
        if (m.hp <= 0) continue;
        damageMonster(state, m, stormDmg, {
          dirX: 0,
          dirY: -1,
          heavyHit: true,
          fromUltimate: true,
        });
      }

      for (const m of state.monsters) {
        if (m.hp <= 0) continue;
        m.frozenTurns = Math.max(m.frozenTurns, 2);
        m.superconductTurns = Math.max(m.superconductTurns ?? 0, 2);
        const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
        state.events.push({
          type: 'monster_frozen',
          monsterId: m.id,
          x: mc.x,
          y: mc.y,
        });
      }

      if (isOvercharged) {
        state.overchargeTempLightning = true;
      }
      break;
    }

    case 'ember_pyromancer': {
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

      const mult = (isOvercharged ? 4.2 : 3.4) + starSteps * 0.2;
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
        });
      }

      if (isOvercharged) {
        const freeCount = Math.min(8, Math.max(5, state.ballDeck.length));
        if (state.phase === 'aiming') {
          if (state.monsters.length === 0 && state.wave < state.maxWaves) {
            advanceWaveWithHeal(state);
          }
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
          if (state.monsters.length === 0 && state.wave < state.maxWaves) {
            advanceWaveWithHeal(state);
          }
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
      state.heroShield = Math.min(state.heroMaxHp * 2, state.heroShield + shieldGain);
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

      const mult = (isOvercharged ? 3.9 : 2.8) + starSteps * 0.18;
      const holyDmg = Math.max(1, Math.round(mult * unitAtk));
      const snapshot = [...state.monsters];
      for (const m of snapshot) {
        if (m.hp <= 0) continue;
        if (isOvercharged) {
          m.arcaneVulnTurns = Math.max(m.arcaneVulnTurns ?? 0, 2);
          shredBossBreakGauge(state, m, 25, 1);
        }
        damageMonster(state, m, holyDmg, {
          dirX: 0,
          dirY: -1,
          heavyHit: true,
          fromUltimate: true,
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
            resolveMonsterFootprintProps(state, m.col, m.row, m.gridW, m.gridH);
          }
        }
        damageMonster(state, m, singularityDmg, {
          dirX: 0,
          dirY: -1,
          heavyHit: true,
          fromUltimate: true,
        });
      }

      spawnBoardPropDeterministic(state, 'prism_bumper', 801, 2, 5, true);
      if (isOvercharged) {
        spawnBoardPropDeterministic(state, 'clone_gate', 802, 2, 4, true);
        spawnPortalPairDeterministic(state, 803, true);
      }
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

export function recallVolleyEarly(state: CombatRunState): boolean {
  if (state.phase !== 'shooting') return false;

  state.launchQueue = [];
  if (state.firstLandedBallX === null) {
    const refBall = state.balls.find((b) => b.active);
    state.firstLandedBallX = clampLandingX(refBall ? refBall.x : state.heroX);
  }

  for (const ball of state.balls) {
    if (!ball.active) continue;
    ball.vx = 0;
    ball.vy = 0;
    ball.returning = true;
  }
  return true;
}

export function computeIncomingThreat(state: CombatRunState): IncomingThreatPreview {
  const chapter = getEffectiveChapterConfig(state);
  const isEndless = state.mode === 'endless_tower';
  const armedRangedIds: string[] = [];
  const imminentBreachIds: string[] = [];
  const rangedHits: number[] = [];
  const breachHits: number[] = [];

  for (const m of state.monsters) {
    if (m.hp <= 0 || m.frozenTurns > 0 || (m.bossStunnedTurns ?? 0) > 0) continue;

    if (m.actionPeriod > 0 && m.actionCd <= 1) {
      if (m.kind === 'archer' || m.kind === 'necromancer' || m.kind === 'frost_witch') {
        armedRangedIds.push(m.id);
        rangedHits.push(m.atk);
      } else if (m.isBoss || m.isMiniBoss) {
        const heroCol = Math.max(
          0,
          Math.min(BOARD.cols - 1, Math.floor((state.heroX - BOARD.left) / BOARD.tileSize)),
        );
        const hitsHeroCol =
          !m.bossSlamCols || m.bossSlamCols.length === 0 || m.bossSlamCols.includes(heroCol);
        if (hitsHeroCol) {
          armedRangedIds.push(m.id);
          rangedHits.push(
            computeBossBoulderDamage(m, chapter, m.bossTurnCounter + 1, isEndless),
          );
        }
      }
    }

    if (m.kind !== 'mimic_chest' && m.row + m.gridH >= 7) {
      imminentBreachIds.push(m.id);
      breachHits.push(computeBreachDamage(m, chapter, isEndless));
    }
  }

  let simEvade = Math.max(0, state.evadeCharges ?? 0);
  const postEvadeRanged: number[] = [];
  for (const d of rangedHits) {
    if (d > 0 && simEvade > 0) {
      simEvade -= 1;
      postEvadeRanged.push(0);
    } else {
      postEvadeRanged.push(d);
    }
  }
  const postEvadeBreach: number[] = [];
  for (const d of breachHits) {
    if (d > 0 && simEvade > 0) {
      simEvade -= 1;
      postEvadeBreach.push(0);
    } else {
      postEvadeBreach.push(d);
    }
  }

  const totalIncomingDamage =
    postEvadeRanged.reduce((sum, d) => sum + d, 0) +
    postEvadeBreach.reduce((sum, d) => sum + d, 0);
  const afterShieldHpLoss = Math.max(0, totalIncomingDamage - state.heroShield);

  const sim = {
    hp: state.heroHp,
    shield: state.heroShield,
    clutchGate: state.clutchGateAvailable,
  };
  const hasAstralRobe = hasRelicGear(state, 'relic_robe_astral');
  let astralRobeFrozeMarchers = false;
  for (const dmg of postEvadeRanged) {
    const res = simulateSingleHeroHit(sim, state.heroMaxHp, dmg);
    if (res.clutchGateSaved && hasAstralRobe) {
      const nirvanaShield = Math.max(1, Math.round(state.heroMaxHp * 0.35));
      sim.shield = Math.min(state.heroMaxHp * 2, sim.shield + nirvanaShield);
      astralRobeFrozeMarchers = true;
    }
  }
  if (!astralRobeFrozeMarchers) {
    for (const dmg of postEvadeBreach) {
      const res = simulateSingleHeroHit(sim, state.heroMaxHp, dmg);
      if (res.clutchGateSaved && hasAstralRobe) {
        const nirvanaShield = Math.max(1, Math.round(state.heroMaxHp * 0.35));
        sim.shield = Math.min(state.heroMaxHp * 2, sim.shield + nirvanaShield);
        break;
      }
    }
  }

  return {
    totalIncomingDamage,
    afterShieldHpLoss,
    isLethal: sim.hp <= 0 && totalIncomingDamage > 0,
    armedRangedIds,
    imminentBreachIds,
  };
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
      ];
      const picked =
        comboPool[pureHash(state.seed, state.wave, state.ballDeck.length) % comboPool.length]!;
      state.ballDeck.push(picked);
      break;
    }

    case 'forge_random_relic': {
      const granted = grantRunRelicDeterministic(state, 311, false);
      if (!granted) {
        state.atkMultiplier = Number((state.atkMultiplier + 0.18).toFixed(4));
      }
      break;
    }

    case 'pact_mythic_relic': {
      const hpCost = Math.floor(state.heroHp * 0.18);
      state.heroHp = Math.max(1, state.heroHp - hpCost);
      const granted = grantRunRelicDeterministic(state, 411, true);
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
      state.manaCharge = Math.min(200, state.manaCharge + 80);
      break;
    }

    case 'pact_holy_spring': {
      state.chilledBallPenalty = 0;
      const healRaw = Math.round(state.heroMaxHp * 0.5);
      const actualHeal = Math.min(Math.max(0, state.heroMaxHp - state.heroHp), healRaw);
      const shieldGain = Math.round(state.heroMaxHp * 0.2);
      state.heroHp += actualHeal;
      state.heroShield = Math.min(state.heroMaxHp * 2, state.heroShield + shieldGain);
      state.events.push({
        type: 'hero_healed',
        amount: actualHeal,
        shieldGained: shieldGain,
      });
      break;
    }

    case 'obs_overcharge_now': {
      state.manaCharge = 200;
      state.critRate = Math.min(0.95, Number((state.critRate + 0.12).toFixed(4)));
      break;
    }

    case 'obs_twin_special': {
      state.ballDeck.push('lightning', 'ice');
      break;
    }

    case 'obs_evade_cloak': {
      state.evadeCharges = (state.evadeCharges ?? 0) + 2;
      state.bossBreakMultiplier = Number(((state.bossBreakMultiplier ?? 1) + 0.3).toFixed(4));
      break;
    }

    default:
      return false;
  }

  state.pendingArcaneEvent = null;
  return true;
}

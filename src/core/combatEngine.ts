import {
  type ChapterConfig,
  MONSTER_META,
  REALM_CONFIGS,
  SKILL_UPGRADES,
  computeHeroTotalStats,
  getChapterById,
} from './catalog.ts';
import {
  type AimLinePreview,
  BOARD,
  type BallKind,
  type BattleMode,
  type BoardPropEntity,
  type BoardPropKind,
  type CombatRunState,
  type CommandCardType,
  type CraftEssenceId,
  type EliteAffixId,
  type EnemyProjectileEntity,
  type IncomingThreatPreview,
  type MonsterEntity,
  type MonsterKind,
  type PendingArcaneEvent,
  type PersistentSave,
  type ServantId,
  type SimBall,
  type SkillUpgradeDef,
  type Vec2,
  type WorldLootDrop,
  gridCellCenter,
  gridCellFeetPos,
} from './contracts.ts';
import {
  ARCANE_EVENT_POOL,
  CRAFT_ESSENCE_META,
  SERVANT_META,
  computeClassAffinityMultiplier,
} from './servantCatalog.ts';

const FIXED_PHYSICS_DT = 1 / 240;
const BALL_SPEED = 980;
const RETURN_SLIDE_SPEED = 2400;
const LAUNCH_INTERVAL_MS = 68;
const LAUNCH_ORIGIN_OFFSET_Y = 18;
const MIN_AIM_SIN = Math.sin((10 * Math.PI) / 180);

const MONSTER_HITBOX_INSET = 4;
const MONSTER_CORNER_RADIUS = 8;
const CLONE_GATE_TRIGGER_RADIUS = 34;
const MAX_ACTIVE_BALLS_CAP = 28;
const MAX_ACTIVE_PROPS = 3;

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

interface InternalCounters {
  nextBallId: number;
  nextProjectileId: number;
  nextLootId: number;
  nextMonsterSeq: number;
  nextPropSeq: number;
  lastPetSupportTurn: number;
  hitMonsterIdsThisTurn: Set<string>;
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
    counters = {
      nextBallId: maxBallId + 1,
      nextProjectileId: maxProjId + 1,
      nextLootId: state.monstersKilled * 10 + 1,
      nextMonsterSeq: Math.max(state.monstersKilled + state.monsters.length, maxMonsterSeq) + 1,
      nextPropSeq: Math.max(state.props?.length ?? 0, maxPropSeq) + 1,
      lastPetSupportTurn: -1,
      hitMonsterIdsThisTurn: new Set<string>(),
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

function getEffectiveCardType(state: CombatRunState): CommandCardType | null {
  if (state.servantCardType) return state.servantCardType;
  if (state.activeServantId && SERVANT_META[state.activeServantId]) {
    return SERVANT_META[state.activeServantId].cardType;
  }
  return null;
}

function isArtsResonanceBall(kind: BallKind): boolean {
  return (
    kind === 'ice' ||
    kind === 'laser_h' ||
    kind === 'laser_v' ||
    kind === 'blackhole' ||
    kind === 'blizzard' ||
    kind === 'cross_laser'
  );
}

function isBusterResonanceBall(kind: BallKind): boolean {
  return kind === 'fire' || kind === 'drill' || kind === 'meteor' || kind === 'supernova';
}

function addServantNp(state: CombatRunState, delta: number): void {
  if (delta <= 0) return;
  const cur = state.servantNpCharge ?? 0;
  state.servantNpCharge = Math.min(200, Number((cur + delta).toFixed(2)));
}

function nextRandom(state: CombatRunState): number {
  let t = (state.rngState + 0x6d2b79f5) | 0;
  state.rngState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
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
  const hpMult = 1 + (w - 1) * 0.16 + Math.pow(w - 1, 1.38) * 0.03;
  const atkMult = 1 + (w - 1) * 0.065;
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

  // Endless Colossal Boss every 10 waves (10, 20, 30...)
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

  // Endless Mini-Boss on Waves 5, 15, 25...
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

  // Campaign Final Boss Wave (15 / 20 / 25 / 30)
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

  // Campaign Mini-Boss Wave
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

  // Campaign pre-boss tactical regroup wave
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

  // Opening Wave 1 & Wave 2 pacing (Ch.2+ & Endless: solid 4-5 monster tactical formation)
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

  // Wave 3+: Rich 5~6 unit Frontline (Shield/Gargoyle/Slime) + Backline (Archer/Shaman/Witch/Necro) + Flank (Assassin/Bat)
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
    if (p.kind === 'clone_gate') continue;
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
): BoardPropEntity {
  const counters = getCounters(state);
  const seq = counters.nextPropSeq++;
  const isPillar = kind === 'stone_pillar';
  const isTimedGateOrPrism = kind === 'clone_gate' || kind === 'prism_bumper';
  return {
    id: `p_${state.wave}_${seq}_${kind}`,
    kind,
    col,
    row,
    hp: isPillar ? 3 : 1,
    maxHp: isPillar ? 3 : 1,
    turnsLeft: isTimedGateOrPrism ? 4 : 6,
  };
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
    state.props.shift();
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

function pickModifierPropKind(state: CombatRunState, slotOffset = 0): BoardPropKind {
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
    state.props.shift();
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

function spawnWaveProps(state: CombatRunState, wave: number): void {
  // 严守兼容性红线：Ch.1 全程不刷机关；Ch.2 Wave 1 保持 props=[]，从 (Ch.2 && wave>=2) || Ch.3+ || 无尽魔塔起生成机关！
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

  if (state.props.length === 0 || wave % 2 === 1) {
    spawnBoardPropOnFreeCell(state, pickModifierPropKind(state, 0), 2, 5, false);
  }
}

function buildDeterministicArcaneEvent(state: CombatRunState, wave: number): PendingArcaneEvent {
  const poolLen = ARCANE_EVENT_POOL.length;
  const wave6Idx = pureHash(state.seed, state.chapterId, 6) % poolLen;
  let pickedIdx = wave6Idx;
  if (wave !== 6 && poolLen > 1) {
    const offset = 1 + (pureHash(state.seed, state.chapterId, wave) % (poolLen - 1));
    pickedIdx = (wave6Idx + offset) % poolLen;
  }
  const tpl = ARCANE_EVENT_POOL[pickedIdx]!;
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
  const unitAtk = BASELINE_HERO_ATK * chapter.hpMult;
  const waveScale = isEndless ? 1 : 1 + (Math.max(1, wave) - 1) * 0.09;
  const bossWaveFactor = !isEndless && chapter.id === 1 ? 1 : 1 + Math.max(1, wave) * 0.04;

  if (spec.isBoss) {
    return {
      maxHp: Math.round(85 * unitAtk * bossWaveFactor),
      atk: Math.round(BASELINE_HERO_MAX_HP * 0.34 * chapter.atkMult),
      actionPeriod: 2,
      defaultActionCd: 2,
    };
  }
  if (spec.isMiniBoss) {
    return {
      maxHp: Math.round(38 * unitAtk * bossWaveFactor),
      atk: Math.round(BASELINE_HERO_MAX_HP * 0.28 * chapter.atkMult),
      actionPeriod: 2,
      defaultActionCd: 2,
    };
  }

  switch (spec.kind) {
    case 'slime':
      return {
        maxHp: Math.round(3.2 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * 0.24 * chapter.atkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'fire_bat':
      return {
        maxHp: Math.round(2.6 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * 0.38 * chapter.atkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'orc_shield':
      return {
        maxHp: Math.round(8.5 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * 0.32 * chapter.atkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'archer':
      return {
        maxHp: Math.round(3.8 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * 0.11 * chapter.atkMult),
        actionPeriod: 2,
        defaultActionCd: 1,
      };
    case 'necromancer':
      return {
        maxHp: Math.round(3.8 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * 0.14 * chapter.atkMult),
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
        atk: Math.round(BASELINE_HERO_MAX_HP * 0.12 * chapter.atkMult),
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
        atk: Math.round(BASELINE_HERO_MAX_HP * 0.3 * chapter.atkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'void_assassin':
      return {
        maxHp: Math.round(4.0 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * 0.3 * chapter.atkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'boss_minotaur':
    case 'boss_dragon':
    case 'boss_lich':
    case 'boss_golem':
    case 'boss_pharaoh':
      return {
        maxHp: Math.round(85 * unitAtk * bossWaveFactor),
        atk: Math.round(BASELINE_HERO_MAX_HP * 0.34 * chapter.atkMult),
        actionPeriod: 2,
        defaultActionCd: 2,
      };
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
    state.props = state.props.filter(
      (p) =>
        p.kind === 'clone_gate' ||
        !rectsOverlap(cell.col, cell.row, gridW, gridH, p.col, p.row, 1, 1),
    );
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

  // 第2章+ 或无尽魔塔 且 wave >= 3：奇数波次（或小首领波，排除巨型关底Boss波）晋升 1 只星蚀精英怪！
  const allowAdvancedSystems = state.mode === 'endless_tower' || state.chapterId >= 2;
  const hasColossalBoss = spawnedInWave.some((m) => m.isBoss);
  const hasMiniBoss = spawnedInWave.some((m) => m.isMiniBoss);
  if (allowAdvancedSystems && wave >= 3 && !hasColossalBoss && (wave % 2 === 1 || hasMiniBoss)) {
    const candidates = spawnedInWave.filter((m) => !m.isBoss && m.kind !== 'mimic_chest');
    if (candidates.length > 0) {
      const miniCandidate = candidates.find((m) => m.isMiniBoss);
      const elite =
        miniCandidate ??
        candidates[pureHash(state.seed, state.chapterId, wave) % candidates.length]!;
      elite.isElite = true;
      elite.maxHp = Math.round(elite.maxHp * 1.42);
      elite.hp = elite.maxHp;

      const affixPool: EliteAffixId[] = elite.isHealer
        ? ['aegis_shield', 'split_brood', 'vampiric']
        : elite.isMiniBoss
          ? ['aegis_shield', 'berserk', 'vampiric']
          : ['aegis_shield', 'berserk', 'split_brood', 'vampiric'];
      const pickedAffix =
        affixPool[pureHash(state.seed, wave, elite.col + elite.row * 7) % affixPool.length]!;
      elite.affixes = [pickedAffix];
      if (pickedAffix === 'aegis_shield') {
        elite.divineShield = true;
      }
    }
  }

  // 第2章+ 或无尽魔塔 进入第 6 波或第 13 波时，纯哈希生成奇遇祭坛事件（不消耗 rngState，不阻塞发射）
  if (allowAdvancedSystems && (wave === 6 || wave === 13) && wave < state.maxWaves) {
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
): number {
  const berserkMult = m.berserkTriggered ? 1.35 : 1;
  if (upcomingTurnCounter >= 14) {
    return Math.round(BASELINE_HERO_MAX_HP * 0.85 * chapter.atkMult * berserkMult);
  }
  if (m.isBoss) {
    return Math.round(BASELINE_HERO_MAX_HP * 0.34 * chapter.atkMult * berserkMult);
  }
  return Math.round(BASELINE_HERO_MAX_HP * 0.28 * chapter.atkMult * berserkMult);
}

function computeBreachDamage(m: MonsterEntity, chapter: ChapterConfig): number {
  if (m.kind === 'mimic_chest') {
    return 0;
  }
  const berserkMult = m.berserkTriggered ? 1.35 : 1;
  if (m.isBoss || m.isMiniBoss) {
    return Math.round(BASELINE_HERO_MAX_HP * 0.6 * chapter.atkMult * berserkMult);
  }
  if (m.kind === 'fire_bat') {
    return Math.round(BASELINE_HERO_MAX_HP * 0.38 * chapter.atkMult * berserkMult);
  }
  if (m.kind === 'orc_shield') {
    return Math.round(BASELINE_HERO_MAX_HP * 0.32 * chapter.atkMult * berserkMult);
  }
  if (m.kind === 'gargoyle' || m.kind === 'void_assassin') {
    return Math.round(BASELINE_HERO_MAX_HP * 0.3 * chapter.atkMult * berserkMult);
  }
  return Math.round(BASELINE_HERO_MAX_HP * 0.24 * chapter.atkMult * berserkMult);
}

function computeReducedHeroDamage(state: CombatRunState, rawDamage: number): number {
  if (rawDamage <= 0) return 0;
  const red = Math.max(0, Math.min(0.55, state.damageTakenReduction ?? 0));
  if (red <= 0) return rawDamage;
  return Math.max(1, Math.round(rawDamage * (1 - red)));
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

  const effectiveDmg = computeReducedHeroDamage(state, rawDamage);
  const sim = {
    hp: state.heroHp,
    shield: state.heroShield,
    clutchGate: state.clutchGateAvailable,
  };
  const result = simulateSingleHeroHit(sim, state.heroMaxHp, effectiveDmg);
  state.heroHp = sim.hp;
  state.heroShield = sim.shield;
  state.clutchGateAvailable = sim.clutchGate;

  state.events.push({
    type: 'hero_hit',
    x: hitX,
    y: hitY,
    damage: effectiveDmg - result.shieldBlocked,
    shieldBlocked: result.shieldBlocked,
    clutchGateSaved: result.clutchGateSaved,
  });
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
  const petLevelMult = 1 + Math.max(0, (state.petLevel || 1) - 1) * 0.06;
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
      const blastTargets = state.monsters.filter(
        (m) => m.hp > 0 && isWithinTileRadius(bestTarget, m, 1),
      );
      for (const t of blastTargets) {
        t.burnTurns = Math.max(t.burnTurns, 2);
        t.burnTickDmg = Math.max(t.burnTickDmg, burnDot);
        damageMonster(state, t, blastDmg, { heavyHit: true });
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
      state.events.push({
        type: 'pet_cast_skill',
        petId: 'thunder_owl',
        startX,
        startY,
        targetX: tc.x,
        targetY: tc.y,
      });
      state.events.push({
        type: 'vfx_lightning',
        chain: [{ x: startX, y: startY }, tc],
      });

      const strikeDmg = Math.max(1, Math.round(2.8 * unitAtk));
      damageMonster(state, bestTarget, strikeDmg, {
        hitX: tc.x,
        hitY: tc.y,
        heavyHit: true,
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

      const shieldAmt = Math.max(1, Math.round(state.heroMaxHp * 0.15));
      state.heroShield = Math.min(state.heroMaxHp, state.heroShield + shieldAmt);
      state.events.push({
        type: 'hero_healed',
        amount: 0,
        shieldGained: shieldAmt,
      });

      const zapDmg = Math.max(1, Math.round(1.5 * unitAtk));
      damageMonster(state, closest, zapDmg, { hitX: tc.x, hitY: tc.y });
      break;
    }
  }
}

function advanceWaveWithHeal(state: CombatRunState): void {
  state.wave += 1;
  if (state.robeWaveHealRatio > 0 && state.heroHp > 0 && state.heroHp < state.heroMaxHp) {
    const rawHeal = Math.max(1, Math.round(state.heroMaxHp * state.robeWaveHealRatio));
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
      (p) => p.kind !== 'clone_gate' && p.col === c && p.row === monster.row,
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
    fromNoblePhantasm?: boolean;
    skipClassAffinity?: boolean;
  } = {},
): void {
  if (monster.hp <= 0) return;

  const counters = getCounters(state);
  counters.hitMonsterIdsThisTurn.add(monster.id);
  const center = gridCellCenter(monster.col, monster.row, monster.gridW, monster.gridH);

  // 星蚀精英词缀：🛡️ 圣盾 (aegis_shield) 抵消首次非宝具伤害
  if (monster.divineShield && !opts.fromNoblePhantasm) {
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

  // 职阶克制倍率（严守第1章0破贞德基础单测零偏移红线）
  let classMult = 1.0;
  const svId = state.activeServantId;
  if (!opts.skipClassAffinity && svId && SERVANT_META[svId]) {
    const enableAffinity =
      state.mode === 'endless_tower' ||
      state.chapterId >= 2 ||
      (state.servantAscension ?? 0) > 0 ||
      svId !== 'ruler_jeanne';
    if (enableAffinity) {
      classMult = computeClassAffinityMultiplier(SERVANT_META[svId].servantClass, monster.kind);
    }
  }
  const isClassCounter = classMult >= 1.3;

  const bossMult =
    (monster.isBoss || monster.isMiniBoss || monster.isElite) && state.bossDamageBonus > 0
      ? 1 + state.bossDamageBonus
      : 1;
  const superconductMult = (monster.superconductTurns ?? 0) > 0 ? 1.25 : 1;
  const npVulnMult =
    (monster.npVulnerableTurns ?? 0) > 0
      ? state.activeServantId === 'lancer_valkyrie'
        ? 1.35
        : 1.3
      : 1;

  const damage = Math.max(
    1,
    Math.round(rawDamage * bossMult * classMult * superconductMult * npVulnMult),
  );
  const willKill = monster.hp - damage <= 0;

  monster.hp = Math.max(0, monster.hp - damage);
  state.combo += 1;
  if (state.combo > state.maxCombo) {
    state.maxCombo = state.combo;
  }
  state.lastComboHitMs = state.flightElapsedMs;

  // Quick 绿卡共鸣：每 15 连击叠 +5% 下回合暴击（上限 +25%）
  if (getEffectiveCardType(state) === 'quick' && state.combo >= 15) {
    const starsBonus = Math.min(0.25, Number((Math.floor(state.combo / 15) * 0.05).toFixed(4)));
    if (starsBonus > (state.quickStarCritBonus ?? 0)) {
      state.quickStarCritBonus = starsBonus;
    }
  }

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

  // 胧月 3破【月下汲魂】：每 20 连击回 3% 生命并 +8% NP
  if (
    state.activeServantId === 'assassin_kage' &&
    (state.servantAscension ?? 0) >= 3 &&
    state.combo > 0 &&
    state.combo % 20 === 0 &&
    state.heroHp > 0
  ) {
    addServantNp(state, 8);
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

  const hitStopTier: 'light' | 'heavy' | 'boss_kill' =
    willKill && (monster.isBoss || monster.isMiniBoss)
      ? 'boss_kill'
      : opts.isCrit || opts.isFlankCrit || opts.heavyHit || isClassCounter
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
    isClassCounter,
    hitStopTier,
    combo: state.combo,
  });

  if (monster.hp <= 0) {
    handleMonsterDeath(state, monster);
  } else {
    // 星蚀精英词缀：🔥 狂暴 (berserk) 半血以下攻击 ×1.35
    if (
      !monster.berserkTriggered &&
      monster.affixes?.includes('berserk') &&
      monster.hp <= monster.maxHp * 0.5
    ) {
      monster.berserkTriggered = true;
      monster.atk = Math.round(monster.atk * 1.35);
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

  const chronosManaMult = state.activeServantId === 'caster_chronos' ? 1.25 : 1;
  const manaDelta = Math.round(
    ((dead.isBoss ? 50 : dead.isMiniBoss ? 30 : 12) + (state.manaOnKillBonus || 0)) *
      chronosManaMult,
  );
  state.manaCharge = Math.min(100, state.manaCharge + manaDelta);

  // 英灵击杀充能：基础 +5（精英/小首领 +12，首领 +25）× npGainMultiplier；斯卡哈 3破杀精英/首领额外 +35
  const baseKillNp = dead.isBoss ? 25 : dead.isMiniBoss || dead.isElite ? 12 : 5;
  let totalKillNp = baseKillNp * (state.npGainMultiplier ?? 1);
  if (
    state.activeServantId === 'lancer_valkyrie' &&
    (state.servantAscension ?? 0) >= 3 &&
    (dead.isBoss || dead.isMiniBoss || dead.isElite)
  ) {
    totalKillNp += 35;
  }
  addServantNp(state, totalKillNp);

  state.events.push({
    type: 'monster_died',
    monsterId: dead.id,
    x: center.x,
    y: center.y,
    isBoss: dead.isBoss || dead.isMiniBoss,
    color: MONSTER_META[dead.kind].tintColor,
  });

  grantMonsterLootAndXp(state, dead);

  // 星蚀精英词缀：♻️ 分裂 (split_brood) 死亡在空邻格分裂最多 2 只迷你史莱姆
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
      radius: state.modifierId === 'lava_ember' ? 175 : 145,
      color: 0xf97316,
    });

    const neighbors = state.monsters.filter((m) => m.hp > 0 && isWithinTileRadius(dead, m, 1));
    for (const target of neighbors) {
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
        skipClassAffinity: true,
      });
    }
  } else if (state.hasDeathBlast) {
    const novaDmg = Math.round(1.8 * state.baseBallAtk * state.atkMultiplier);
    state.events.push({
      type: 'vfx_explosion',
      x: center.x,
      y: center.y,
      radius: 120,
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
    if (prop.hp <= 0 || prop.kind === 'clone_gate') continue;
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

    if (dist <= CLONE_GATE_TRIGGER_RADIUS) {
      if (!ball.clonedGateIds) {
        ball.clonedGateIds = [];
      }
      ball.clonedGateIds.push(prop.id);

      state.events.push({
        type: 'prop_triggered',
        propId: prop.id,
        kind: 'clone_gate',
        x: gateCenter.x,
        y: gateCenter.y,
      });

      const activeBallsCount = state.balls.reduce((acc, b) => acc + (b.active ? 1 : 0), 0);
      if (
        activeBallsCount + state.launchQueue.length + spawnedClones.length <
        MAX_ACTIVE_BALLS_CAP
      ) {
        const counters = getCounters(state);
        const speed = Math.hypot(ball.vx, ball.vy) || BALL_SPEED;
        const rotatedRad = Math.atan2(ball.vy, ball.vx) + (10 * Math.PI) / 180;
        spawnedClones.push({
          id: counters.nextBallId++,
          kind: ball.kind,
          isMiniClone: ball.isMiniClone,
          x: closestX,
          y: closestY,
          vx: Math.cos(rotatedRad) * speed,
          vy: Math.sin(rotatedRad) * speed,
          radius: ball.radius,
          damage: ball.damage,
          bounces: ball.bounces,
          shallowWallHits: 0,
          specialUsed: false,
          piercedIds: new Set<string>(ball.piercedIds),
          clonedGateIds: [...ball.clonedGateIds],
          returning: false,
          active: true,
        });
      }
    }
  }
}

function detonatePowderKeg(state: CombatRunState, prop: BoardPropEntity): void {
  const idx = state.props.indexOf(prop);
  if (idx !== -1) {
    state.props.splice(idx, 1);
  }
  const center = gridCellCenter(prop.col, prop.row, 1, 1);
  state.events.push({
    type: 'prop_triggered',
    propId: prop.id,
    kind: 'powder_keg',
    x: center.x,
    y: center.y,
  });
  const radius = state.modifierId === 'lava_ember' ? 195 : 155;
  state.events.push({
    type: 'vfx_explosion',
    x: center.x,
    y: center.y,
    radius,
    color: 0xf97316,
  });

  const blastDmg = Math.max(1, Math.round(4.8 * state.baseBallAtk * state.atkMultiplier));
  const burnDot = Math.max(1, Math.round(0.5 * state.baseBallAtk * state.atkMultiplier));
  const kegBox = { col: prop.col, row: prop.row, gridW: 1 as const, gridH: 1 as const };
  const targets = state.monsters.filter((m) => m.hp > 0 && isWithinTileRadius(kegBox, m, 1));

  for (const target of targets) {
    target.burnTurns = Math.max(target.burnTurns, 2);
    target.burnTickDmg = Math.max(target.burnTickDmg, burnDot);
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
      const idx = state.props.indexOf(p);
      if (idx !== -1) state.props.splice(idx, 1);
      const c = gridCellCenter(p.col, p.row, 1, 1);
      state.events.push({
        type: 'prop_triggered',
        propId: p.id,
        kind: p.kind,
        x: c.x,
        y: c.y,
      });
    }
  }
}

function resolvePropCollision(
  state: CombatRunState,
  ball: SimBall,
  prop: BoardPropEntity,
): void {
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
    ball.damage = Math.min(maxSafeDmg, Math.max(1, Math.round(ball.damage * 1.22)));
    return;
  }

  if (prop.kind === 'stone_pillar') {
    prop.hp -= 1;
    if (prop.hp <= 0) {
      const idx = state.props.indexOf(prop);
      if (idx !== -1) {
        state.props.splice(idx, 1);
      }
      state.manaCharge = Math.min(100, state.manaCharge + 12);

      const counters = getCounters(state);
      const effectiveChap =
        state.mode === 'endless_tower'
          ? Math.max(1, Math.ceil(state.wave / 2))
          : Math.max(1, state.chapterId);
      const goldMult = Math.max(0.1, state.goldDropMultiplier || 1);
      const goldValue = Math.max(
        1,
        Math.round((15 + effectiveChap * 3) * goldMult),
      );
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

function triggerBallSpecialEffects(
  state: CombatRunState,
  ball: SimBall,
  struck: MonsterEntity,
  preVx: number,
  preVy: number,
  spawnedClones: SimBall[],
): void {
  const struckCenter = gridCellCenter(struck.col, struck.row, struck.gridW, struck.gridH);

  switch (ball.kind) {
    case 'normal':
    case 'drill':
    case 'sniper':
    case 'god_lance':
      break;

    case 'lightning': {
      const maxChain = state.modifierId === 'storm_magnet' ? 5 : 3;
      const aliveOthers = state.monsters
        .filter((m) => m.hp > 0 && m.id !== struck.id)
        .map((m) => {
          const c = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
          return { m, c, dist: Math.hypot(c.x - struckCenter.x, c.y - struckCenter.y) };
        })
        .sort((a, b) => a.dist - b.dist)
        .slice(0, maxChain);

      const chain: Vec2[] = [{ x: ball.x, y: ball.y }, struckCenter];
      const shockDmg = Math.max(1, Math.round(ball.damage * 0.5));
      if (aliveOthers.length > 0) {
        for (const item of aliveOthers) {
          chain.push(item.c);
          damageMonster(state, item.m, shockDmg, { hitX: item.c.x, hitY: item.c.y });
        }
      } else if (struck.hp > 0) {
        damageMonster(state, struck, shockDmg, { hitX: struckCenter.x, hitY: struckCenter.y });
      }
      state.events.push({ type: 'vfx_lightning', chain });
      break;
    }

    case 'blizzard': {
      const firstStrike = !ball.specialUsed;
      ball.specialUsed = true;
      const maxChain = state.modifierId === 'storm_magnet' ? 6 : 4;
      const petFreezeBonus = state.activePetId === 'ice_dragon' ? 0.12 : 0;
      const jeanneFreezeBonus =
        state.activeServantId === 'ruler_jeanne' && (state.servantAscension ?? 0) >= 1 ? 0.12 : 0;
      const freezeChance = Math.min(
        0.9,
        (state.modifierId === 'frost_vein' ? 0.6 : 0.45) + petFreezeBonus + jeanneFreezeBonus,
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
      const shockDmg = Math.max(1, Math.round(ball.damage * 0.65));
      if (aliveOthers.length > 0) {
        for (const item of aliveOthers) {
          chain.push(item.c);
          damageMonster(state, item.m, shockDmg, { hitX: item.c.x, hitY: item.c.y });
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
        damageMonster(state, struck, shockDmg, { hitX: struckCenter.x, hitY: struckCenter.y });
      }
      state.events.push({ type: 'vfx_lightning', chain });
      break;
    }

    case 'fire': {
      const firstBlast = !ball.specialUsed;
      ball.specialUsed = true;
      const splashRatio = firstBlast ? 0.65 : 0.35;
      const splashDmg = Math.max(1, Math.round(ball.damage * splashRatio));
      const burnDot = Math.max(1, Math.round(ball.damage * 0.45));

      state.events.push({
        type: 'vfx_explosion',
        x: struckCenter.x,
        y: struckCenter.y,
        radius: state.modifierId === 'lava_ember' ? 165 : 135,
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
        damageMonster(state, target, splashDmg, { heavyHit: firstBlast });
      }
      break;
    }

    case 'meteor': {
      const firstBlast = !ball.specialUsed;
      ball.specialUsed = true;
      const splashRatio = firstBlast ? 0.75 : 0.4;
      const splashDmg = Math.max(1, Math.round(ball.damage * splashRatio));
      const burnDot = Math.max(1, Math.round(ball.damage * 0.5));

      state.events.push({
        type: 'vfx_explosion',
        x: struckCenter.x,
        y: struckCenter.y,
        radius: state.modifierId === 'lava_ember' ? 175 : 145,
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
        damageMonster(state, target, splashDmg, { heavyHit: firstBlast });
      }

      if (firstBlast && !ball.isMiniClone) {
        const activeBallsCount = state.balls.reduce((acc, b) => acc + (b.active ? 1 : 0), 0);
        const counters = getCounters(state);
        const baseAngle = Math.atan2(ball.vy, ball.vx);
        const speed = Math.hypot(ball.vx, ball.vy) || BALL_SPEED;
        const cloneDmg = Math.max(1, Math.round(ball.damage * 0.6));

        for (const offsetDeg of [-26, 26]) {
          if (activeBallsCount + state.launchQueue.length + spawnedClones.length >= MAX_ACTIVE_BALLS_CAP) {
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
      const petFreezeBonus = state.activePetId === 'ice_dragon' ? 0.12 : 0;
      const jeanneFreezeBonus =
        state.activeServantId === 'ruler_jeanne' && (state.servantAscension ?? 0) >= 1 ? 0.12 : 0;
      const freezeChance = Math.min(
        0.88,
        (state.modifierId === 'frost_vein' ? 0.52 : 0.32) + petFreezeBonus + jeanneFreezeBonus,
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
      const laserDmg = Math.max(1, Math.round(ball.damage * 0.65));
      for (const target of rowTargets) {
        damageMonster(state, target, laserDmg, { dirX: preVx >= 0 ? 1 : -1, dirY: 0 });
      }
      break;
    }

    case 'laser_v': {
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
      const laserDmg = Math.max(1, Math.round(ball.damage * 0.65));
      for (const target of colTargets) {
        damageMonster(state, target, laserDmg, { dirX: 0, dirY: preVy >= 0 ? 1 : -1 });
      }
      break;
    }

    case 'cross_laser': {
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
      const laserDmg = Math.max(1, Math.round(ball.damage * 0.8));
      for (const target of crossTargets) {
        damageMonster(state, target, laserDmg, {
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

        for (const offsetDeg of [-26, 26]) {
          if (activeBallsCount + state.launchQueue.length + spawnedClones.length >= MAX_ACTIVE_BALLS_CAP) {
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

        const implosionDmg = Math.max(1, Math.round(ball.damage * 1.65));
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
          damageMonster(state, target, implosionDmg, { heavyHit: true });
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
          radius: 185,
          color: 0xfbbf24,
        });

        const solarDmg = Math.max(1, Math.round(ball.damage * 4.2));
        const burnDot = Math.max(1, Math.round(ball.damage * 0.65));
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
          damageMonster(state, target, solarDmg, { heavyHit: true });
        }
      } else {
        const splashDmg = Math.max(1, Math.round(ball.damage * 0.45));
        const burnDot = Math.max(1, Math.round(ball.damage * 0.5));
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
          damageMonster(state, target, splashDmg);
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

      if (state.wallBounceBonus > 0) {
        const initialVolleyDmg = Math.max(1, Math.round(state.baseBallAtk * state.atkMultiplier));
        const maxWallScaledDmg = Math.max(ball.damage, Math.round(initialVolleyDmg * 3.2));
        ball.damage = Math.min(
          maxWallScaledDmg,
          Math.max(1, Math.round(ball.damage * (1 + Math.min(0.35, state.wallBounceBonus)))),
        );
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

      resolvePropCollision(state, ball, hit.prop);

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
      const isPiercingBall = ball.kind === 'drill' || ball.kind === 'god_lance';

      // 严格先快照前置冰冻/灼烧状态，杜绝极寒雷暴等单球自触发反应！
      const wasFrozen = m.frozenTurns > 0;
      const wasBurning = m.burnTurns > 0;
      const prevBurnTick = Math.max(1, m.burnTickDmg || Math.round(ball.damage * 0.45));
      const reactionBonus = Math.max(0, state.reactionDamageBonus ?? 0);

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

      let dmg = ball.damage;
      let isShieldBlocked = false;
      let isFlankCrit = false;
      const auroriaHalfArmor =
        state.activeServantId === 'saber_auroria' && (state.servantAscension ?? 0) >= 1;
      const isCh1Prologue = state.mode === 'campaign' && state.chapterId === 1;

      if (m.hasFrontShield && !isPiercingBall) {
        if (preVy < 0 && dyFromCenter > tileHalf * 0.6) {
          isShieldBlocked = true;
          dmg *= auroriaHalfArmor ? 0.65 : 0.3;
        } else if (
          preVy > 0 ||
          (!isCh1Prologue &&
            ball.bounces > 0 &&
            Math.abs(hit.nx) > 0.65 &&
            dyFromCenter <= tileHalf * 0.45)
        ) {
          isFlankCrit = true;
          dmg *=
            state.modifierId === 'shield_fortress'
              ? 1.7
              : isCh1Prologue
                ? 1.3
                : 1.45;
        }
      }

      const isStoneReduced = Boolean(m.stoneSkinActive && !isPiercingBall);
      if (isStoneReduced) {
        dmg *= auroriaHalfArmor ? 0.675 : 0.35;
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
        state.manaCharge = Math.min(100, state.manaCharge + 1);
      }

      // 弹珠命中回充英灵 NP（Arts 英灵发射蓝卡系魔球额外 ×1.35）
      let hitNp = 1.3 * (state.npGainMultiplier ?? 1);
      if (getEffectiveCardType(state) === 'arts' && isArtsResonanceBall(ball.kind)) {
        hitNp *= 1.35;
      }
      addServantNp(state, hitNp);

      const quickCritAdd =
        state.activeVolleyQuickCrit !== undefined
          ? state.activeVolleyQuickCrit
          : (state.quickStarCritBonus ?? 0);
      const gardenCritAdd = (state.chronoGardenTurns ?? 0) > 0 ? 0.35 : 0;
      const effectiveCritRate = Math.min(0.98, state.critRate + quickCritAdd + gardenCritAdd);
      const kageFullHpCrit =
        !isShieldBlocked &&
        state.activeServantId === 'assassin_kage' &&
        (state.servantAscension ?? 0) >= 1 &&
        m.hp >= m.maxHp;

      const isCrit =
        !isShieldBlocked && (kageFullHpCrit || nextRandom(state) < effectiveCritRate);
      if (isCrit) {
        const critMult =
          state.activeServantId === 'lancer_valkyrie' && (state.servantAscension ?? 0) >= 1
            ? 2.35
            : 2.0;
        dmg *= critMult;
      }

      // 💥 融化 (melt)：冰冻目标被火球/陨星/超新星命中 -> 1.8×(1+反应加成) 核爆并解除冰冻
      if (triggersMelt) {
        const preMelt = dmg;
        dmg *= 1.8 * (1 + reactionBonus);
        m.frozenTurns = 0;
        state.events.push({
          type: 'elemental_reaction',
          reaction: 'melt',
          x: mCenter.x,
          y: mCenter.y,
          bonusDamage: Math.max(1, Math.round(dmg - preMelt)),
        });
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
          ball.kind === 'drill' ||
          ball.kind === 'god_lance' ||
          ball.kind === 'blackhole' ||
          ball.kind === 'supernova',
      });

      // ⚡ 超导 (superconduct)：震碎石像鬼石化，对 1.6 格内敌人造成 35% 磁暴伤并挂 2 回合 +25% 易伤
      if (triggersSuperconduct) {
        const scDmg = Math.max(1, Math.round(ball.damage * 0.35 * (1 + reactionBonus)));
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
          if (other.id !== m.id) {
            const oc = gridCellCenter(other.col, other.row, other.gridW, other.gridH);
            damageMonster(state, other, scDmg, {
              hitX: oc.x,
              hitY: oc.y,
              heavyHit: true,
            });
          } else if (other.hp > 0) {
            damageMonster(state, other, scDmg, {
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
          damageMonster(state, m, swirlDmg, {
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

      triggerBallSpecialEffects(state, ball, m, preVx, preVy, spawnedClones);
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
  const originX = Math.max(
    BOARD.left + BOARD.ballRadius + 2,
    Math.min(BOARD.right - BOARD.ballRadius - 2, state.heroX),
  );
  const originY = BOARD.heroY - LAUNCH_ORIGIN_OFFSET_Y;

  let busterResonanceMult = 1;
  if (isBusterResonanceBall(kind)) {
    if (state.activeServantId === 'saber_auroria') {
      busterResonanceMult = 1.22;
    } else if (getEffectiveCardType(state) === 'buster') {
      busterResonanceMult = 1.18;
    }
  }
  const ocTurnMult = state.auroriaOcTurnBuff ? 1.35 : 1;
  const dmg = Math.max(
    1,
    Math.round(state.baseBallAtk * state.atkMultiplier * busterResonanceMult * ocTurnMult),
  );

  state.balls.push({
    id: counters.nextBallId++,
    kind,
    isMiniClone: false,
    x: originX,
    y: originY,
    vx: state.launchAimDir.x * BALL_SPEED,
    vy: state.launchAimDir.y * BALL_SPEED,
    radius: BOARD.ballRadius,
    damage: dmg,
    bounces: 0,
    shallowWallHits: 0,
    specialUsed: false,
    piercedIds: new Set<string>(),
    clonedGateIds: [],
    returning: false,
    active: true,
  });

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

  const burningSnapshot = state.monsters.filter((m) => m.hp > 0 && m.burnTurns > 0);
  for (const m of burningSnapshot) {
    if (m.hp <= 0) continue;
    m.burnTurns = Math.max(0, m.burnTurns - 1);
    damageMonster(state, m, m.burnTickDmg, { dirX: 0, dirY: -1, skipClassAffinity: true });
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
    if (m.hp <= 0 || m.frozenTurns > 0) continue;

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
        const slamDmg = dodgedSlam ? 0 : computeBossBoulderDamage(m, chapter, m.bossTurnCounter);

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

      // 星蚀精英词缀：🩸 汲取 (vampiric) 攻击时回血 10%
      if (m.affixes?.includes('vampiric') && m.kind !== 'shaman' && m.hp > 0 && m.hp < m.maxHp) {
        const vampHeal = Math.max(1, Math.round(m.maxHp * 0.1));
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

function enterEnemyMarchPhase(state: CombatRunState): boolean {
  const chapter = getEffectiveChapterConfig(state);
  const counters = getCounters(state);
  state.phase = 'enemy_march';
  state.phaseElapsedMs = 0;
  state.phaseDurationMs = ENEMY_MARCH_DURATION_MS;

  if (state.props.length > 0) {
    const decrementTurns = !state.isFreeWaveAdvance;
    state.props = state.props.filter((p) => {
      if (decrementTurns) {
        p.turnsLeft -= 1;
      }
      return p.hp > 0 && p.turnsLeft > 0;
    });
  }

  const sortedBottomUp = [...state.monsters].sort((a, b) => b.row - a.row);
  for (const m of sortedBottomUp) {
    if (m.hp <= 0) continue;
    m.prevCol = m.col;
    m.prevRow = m.row;

    if ((m.superconductTurns ?? 0) > 0) {
      m.superconductTurns = Math.max(0, (m.superconductTurns ?? 0) - 1);
    }
    if ((m.npVulnerableTurns ?? 0) > 0) {
      m.npVulnerableTurns = Math.max(0, (m.npVulnerableTurns ?? 0) - 1);
    }

    if (m.kind === 'void_assassin') {
      m.blinkReady = true;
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
      const breachDmg = computeBreachDamage(m, chapter);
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
        enterDefeatClimax(state);
        return true;
      }
      continue;
    }

    const blockedByOther = !canOccupyGrid(state.monsters, m.col, m.row + 1, m.gridW, m.gridH, m.id);
    if (!blockedByOther) {
      m.row += 1;
      resolveMonsterFootprintProps(state, m.col, m.row, m.gridW, m.gridH);

      // 🔥 狂暴精英后排疾步推进（停在安全预警行之前，保证红框预警100%可读）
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

    // 🩸 汲取精英：本回合未受击行军时回血 10%
    if (
      m.affixes?.includes('vampiric') &&
      !counters.hitMonsterIdsThisTurn.has(m.id) &&
      m.hp > 0 &&
      m.hp < m.maxHp
    ) {
      const vampHeal = Math.max(1, Math.round(m.maxHp * 0.1));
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

function applyTurnEndServantAndCeEffects(state: CombatRunState): void {
  state.auroriaOcTurnBuff = false;

  if ((state.chronoGardenTurns ?? 0) > 0) {
    state.chronoGardenTurns = Math.max(0, (state.chronoGardenTurns ?? 0) - 1);
  }

  let turnNpGain = 0;
  let rawHealRatio = 0;

  if (state.activeServantId === 'ruler_jeanne' && (state.servantAscension ?? 0) >= 3) {
    turnNpGain += 6;
  }
  if (state.activeServantId === 'caster_chronos' && (state.servantAscension ?? 0) >= 1) {
    turnNpGain += 10;
    rawHealRatio += 0.04;
  }
  if (state.equippedCeId === 'ce_prisma_cosmos') {
    const lb = state.equippedCeLimitBreak ?? 1;
    turnNpGain += CRAFT_ESSENCE_META.ce_prisma_cosmos.turnNpRegen(lb);
    if (lb >= 5) {
      rawHealRatio += 0.03;
    }
  }

  if (turnNpGain > 0) {
    addServantNp(state, turnNpGain);
  }

  if (rawHealRatio > 0 && state.heroHp > 0 && state.heroHp < state.heroMaxHp) {
    const rawHeal = Math.max(1, Math.round(state.heroMaxHp * rawHealRatio));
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
}

export function createCombatRun(
  chapterId: number,
  save: PersistentSave,
  mode?: BattleMode,
  seed?: number,
): CombatRunState;
export function createCombatRun(
  chapterId: number,
  save: PersistentSave,
  seed?: number,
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

  // FGO 契约英灵与概念礼装局内注入
  const activeServantId: ServantId | null =
    save.activeServantId && SERVANT_META[save.activeServantId] ? save.activeServantId : null;
  const ownedServant = activeServantId ? (save.servants?.[activeServantId] ?? null) : null;
  const servantAscension = (ownedServant?.ascension ?? 0) as 0 | 1 | 2 | 3 | 4;
  const servantNpLevel = (ownedServant?.npLevel ?? 1) as 1 | 2 | 3 | 4 | 5;
  const servantMeta = activeServantId ? SERVANT_META[activeServantId] : null;
  const servantCardType = servantMeta?.cardType;

  const equippedCe =
    save.equippedCeUid && Array.isArray(save.craftEssences)
      ? (save.craftEssences.find((c) => c.uid === save.equippedCeUid) ?? null)
      : null;
  const equippedCeId: CraftEssenceId | null =
    equippedCe && CRAFT_ESSENCE_META[equippedCe.ceId] ? equippedCe.ceId : null;
  const equippedCeLimitBreak = (equippedCe?.limitBreak ?? 1) as 1 | 2 | 3 | 4 | 5;
  const ceMeta = equippedCeId ? CRAFT_ESSENCE_META[equippedCeId] : null;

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
  if (ceMeta) {
    const extraCeBalls = ceMeta.extraNormalBalls(equippedCeLimitBreak);
    for (let i = 0; i < extraCeBalls; i += 1) {
      starterDeck.push('normal');
    }
  }
  if (activeServantId === 'archer_gilgamesh' && servantAscension >= 1) {
    starterDeck.push('drill', 'sniper');
  }

  let atkMultiplier = 1.0;
  if (activeServantId === 'archer_gilgamesh') {
    atkMultiplier += 0.15;
  }
  if (equippedCeId === 'ce_black_grail' && equippedCeLimitBreak >= 5) {
    atkMultiplier += 0.12;
  }
  atkMultiplier = Number(atkMultiplier.toFixed(4));

  const servantCritAdd = activeServantId === 'lancer_valkyrie' ? 0.15 : 0;
  const ceCritAdd = ceMeta ? ceMeta.critRateAdd(equippedCeLimitBreak) : 0;
  const critRate = Math.min(
    0.95,
    Number(
      (
        0.08 +
        (ringTier >= 3 ? 0.1 : 0) +
        (activePetId === 'thunder_owl' ? 0.08 : 0) +
        precisionLv * 0.02 +
        servantCritAdd +
        ceCritAdd
      ).toFixed(4),
    ),
  );

  const kageRicochetAdd =
    activeServantId === 'assassin_kage' && servantAscension >= 1 ? 0.18 : 0;
  const wallBounceBonus = Number(
    ((bracerTier >= 3 ? 0.2 : 0) + ricochetLv * 0.04 + kageRicochetAdd).toFixed(4),
  );

  const servantBossAdd =
    (activeServantId === 'lancer_valkyrie' ? 0.24 : 0) +
    (activeServantId === 'saber_auroria' && servantAscension >= 3 ? 0.2 : 0) +
    (activeServantId === 'archer_gilgamesh' && servantAscension >= 3 ? 0.32 : 0);
  const bossDamageBonus = Number((giantSlayerLv * 0.05 + servantBossAdd).toFixed(4));
  const robeWaveHealRatio = robeTier >= 3 ? 0.06 : 0;

  const baseMana = 35 + manaFlowLv * 6 + (activeServantId === 'caster_chronos' ? 10 : 0);
  const manaCharge = Math.min(100, crownTier >= 3 ? Math.max(70, baseMana) : baseMana);

  let starterShield = aegisLv > 0 ? Math.round(heroStats.maxHp * aegisLv * 0.04) : 0;
  if (activeServantId === 'ruler_jeanne' && servantAscension >= 3) {
    starterShield += Math.round(heroStats.maxHp * 0.18);
  }
  if (equippedCeId === 'ce_steel_training' && starterShield > 0) {
    starterShield = Math.round(starterShield * (equippedCeLimitBreak >= 5 ? 1.3 : 1.2));
  }

  const modifierId = chapter.modifierId;
  const gilGoldAdd = activeServantId === 'archer_gilgamesh' ? 0.3 : 0;
  const goldDropMultiplier = Number(
    (
      1 +
      fortuneLv * 0.06 +
      (activePetId === 'gold_slime' ? 0.25 : 0) +
      (modifierId === 'treasure_trove' ? 0.4 : 0) +
      gilGoldAdd
    ).toFixed(4),
  );

  const ceStartingNp = ceMeta ? ceMeta.startingNpAdd(equippedCeLimitBreak) : 0;
  const auroriaStartingNp =
    activeServantId === 'saber_auroria' && servantAscension >= 3 ? 30 : 0;
  const servantNpCharge = Math.min(200, ceStartingNp + auroriaStartingNp);
  const npDamageBonus = Number(
    (ceMeta ? ceMeta.npDamageAdd(equippedCeLimitBreak) : 0).toFixed(4),
  );
  const npGainMultiplier = activeServantId === 'caster_chronos' ? 1.4 : 1.0;
  const reactionDamageBonus = Number(
    (
      (activeServantId === 'assassin_kage' ? 0.32 : 0) +
      (ceMeta ? ceMeta.reactionDamageAdd(equippedCeLimitBreak) : 0)
    ).toFixed(4),
  );
  const damageTakenReduction = Math.min(
    0.55,
    Number(
      (
        (activeServantId === 'ruler_jeanne' ? 0.18 : 0) +
        (ceMeta ? ceMeta.damageReductionAdd(equippedCeLimitBreak) : 0)
      ).toFixed(4),
    ),
  );
  const evadeCharges = activeServantId === 'caster_chronos' && servantAscension >= 3 ? 1 : 0;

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
    atkMultiplier,
    critRate,
    wallBounceBonus,
    bossDamageBonus,
    vampireComboHeal: false,
    manaOnKillBonus: 0,
    robeWaveHealRatio,
    goldDropMultiplier,
    clutchGateAvailable: true,
    chilledBallPenalty: 0,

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

    activeServantId,
    servantAscension,
    servantNpLevel,
    servantCardType,
    equippedCeId,
    equippedCeLimitBreak,
    servantNpCharge,
    npDamageBonus,
    npGainMultiplier,
    reactionDamageBonus,
    damageTakenReduction,
    commandSealsLeft: 3,
    chronoGardenTurns: 0,
    evadeCharges,
    quickStarCritBonus: 0,
    pendingArcaneEvent: null,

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

  const p1: Vec2 = {
    x: origin.x + aimDir.x * maxPrimaryDist * hit1.t + hit1.nx * 0.2,
    y: origin.y + aimDir.y * maxPrimaryDist * hit1.t + hit1.ny * 0.2,
  };
  segments.push(p1);

  if (hit1.kind !== 'floor') {
    const dot = aimDir.x * hit1.nx + aimDir.y * hit1.ny;
    const rx = aimDir.x - 2 * dot * hit1.nx;
    const ry = aimDir.y - 2 * dot * hit1.ny;
    const bouncePreviewLen = 240;

    const hit2 = findEarliestCollision(
      state.monsters,
      props,
      p1.x,
      p1.y,
      rx * bouncePreviewLen,
      ry * bouncePreviewLen,
      BOARD.ballRadius,
      emptyPierced,
    );

    if (hit2) {
      segments.push({
        x: p1.x + rx * bouncePreviewLen * hit2.t,
        y: p1.y + ry * bouncePreviewLen * hit2.t,
      });
    } else {
      segments.push({
        x: p1.x + rx * bouncePreviewLen,
        y: p1.y + ry * bouncePreviewLen,
      });
    }
  }

  return { origin, aimDir, segments };
}

export function fireVolley(state: CombatRunState, rawAimVec: Vec2): boolean {
  if (state.phase !== 'aiming' || state.ballDeck.length === 0) {
    return false;
  }

  // 若无头单测或玩家未点奇遇祭坛直接发射，自动清空 pendingArcaneEvent 绝不卡死任何流程！
  if (state.pendingArcaneEvent) {
    state.pendingArcaneEvent = null;
  }

  const counters = getCounters(state);
  counters.hitMonsterIdsThisTurn.clear();
  state.activeVolleyQuickCrit = state.quickStarCritBonus ?? 0;
  state.isFreeNpVolley = false;
  state.isFreeWaveAdvance = false;
  state.quickStarCritBonus = 0;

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
  if ((state.chronoGardenTurns ?? 0) > 0) {
    volleyDeck.push('normal', 'normal', 'normal');
  }
  if (state.chilledBallPenalty > 0) {
    if (volleyDeck.length > 2) {
      const targetCount = Math.max(2, volleyDeck.length - state.chilledBallPenalty);
      volleyDeck = volleyDeck.slice(0, targetCount);
    }
    state.chilledBallPenalty = 0;
  }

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

      if (state.launchQueue.length > 0) {
        state.launchTimerMs += simSliceMs;
        while (state.launchQueue.length > 0 && state.launchTimerMs >= LAUNCH_INTERVAL_MS) {
          state.launchTimerMs -= LAUNCH_INTERVAL_MS;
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
        state.activeVolleyQuickCrit = undefined;
        if (state.isFreeNpVolley) {
          state.isFreeNpVolley = false;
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
          applyTurnEndServantAndCeEffects(state);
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

export function applySkillChoice(state: CombatRunState, skillId: string): void {
  const def =
    state.skillChoices.find((s) => s.id === skillId) ??
    SKILL_UPGRADES.find((s) => s.id === skillId);
  if (!def) return;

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
}

export function castActiveMageNova(state: CombatRunState): boolean {
  if (state.manaCharge < 100 || (state.phase !== 'aiming' && state.phase !== 'shooting')) {
    return false;
  }

  state.manaCharge = 0;
  state.events.push({
    type: 'mage_active_nova',
    x: state.heroX,
    y: BOARD.heroY - 36,
  });
  state.events.push({
    type: 'vfx_explosion',
    x: BOARD.width * 0.5,
    y: BOARD.height * 0.44,
    radius: 320,
    color: 0x38bdf8,
  });

  const novaDmg = Math.max(1, Math.round(2.4 * state.baseBallAtk * state.atkMultiplier));
  const hitSnapshot = [...state.monsters];
  for (const m of hitSnapshot) {
    if (m.hp <= 0) continue;
    damageMonster(state, m, novaDmg, { dirX: 0, dirY: -1, heavyHit: true });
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

export function recallVolleyEarly(state: CombatRunState): void {
  if (state.phase !== 'shooting') return;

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
}

export function computeIncomingThreat(state: CombatRunState): IncomingThreatPreview {
  const chapter = getEffectiveChapterConfig(state);
  const armedRangedIds: string[] = [];
  const imminentBreachIds: string[] = [];
  const rangedHits: number[] = [];
  const breachHits: number[] = [];

  for (const m of state.monsters) {
    if (m.hp <= 0 || m.frozenTurns > 0) continue;

    if (m.actionPeriod > 0 && m.actionCd <= 1) {
      if (m.kind === 'archer' || m.kind === 'necromancer' || m.kind === 'frost_witch') {
        armedRangedIds.push(m.id);
        rangedHits.push(computeReducedHeroDamage(state, m.atk));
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
            computeReducedHeroDamage(
              state,
              computeBossBoulderDamage(m, chapter, m.bossTurnCounter + 1),
            ),
          );
        }
      }
    }

    if (m.kind !== 'mimic_chest' && m.row + m.gridH >= 7) {
      imminentBreachIds.push(m.id);
      breachHits.push(computeReducedHeroDamage(state, computeBreachDamage(m, chapter)));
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
  for (const dmg of postEvadeRanged) {
    simulateSingleHeroHit(sim, state.heroMaxHp, dmg);
  }
  for (const dmg of postEvadeBreach) {
    simulateSingleHeroHit(sim, state.heroMaxHp, dmg);
  }

  return {
    totalIncomingDamage,
    afterShieldHpLoss,
    isLethal: sim.hp <= 0 && totalIncomingDamage > 0,
    armedRangedIds,
    imminentBreachIds,
  };
}

// ============================================================================
// v3.0 FGO 星界英灵真名宝具解放、御主三划令咒与奇遇神龛抉择
// ============================================================================

export function castNoblePhantasm(state: CombatRunState): boolean {
  if (state.phase !== 'aiming') {
    return false;
  }
  const charge = state.servantNpCharge ?? 0;
  if (charge < 100) {
    return false;
  }

  const svId: ServantId =
    state.activeServantId && SERVANT_META[state.activeServantId]
      ? state.activeServantId
      : 'ruler_jeanne';
  const meta = SERVANT_META[svId];
  const isOvercharged = charge >= 200;
  state.servantNpCharge = 0;

  state.events.push({
    type: 'servant_np_cast',
    servantId: svId,
    trueName: meta.npTrueName,
    isOvercharged,
  });

  const npLvIdx = Math.max(0, Math.min(4, (state.servantNpLevel ?? 1) - 1));
  const baseMult = meta.npBaseMultiplier[npLvIdx] ?? meta.npBaseMultiplier[0];
  const npDmgMult = 1 + (state.npDamageBonus ?? 0) + (isOvercharged ? 0.25 : 0);
  const unitAtk = state.baseBallAtk * state.atkMultiplier * npDmgMult;
  const baseNpDmg = Math.max(1, Math.round(baseMult * unitAtk));
  const counters = getCounters(state);

  switch (svId) {
    case 'ruler_jeanne': {
      state.chilledBallPenalty = 0;
      const shieldGain = Math.round(state.heroMaxHp * 0.4);
      state.heroShield = Math.min(state.heroMaxHp * 2, state.heroShield + shieldGain);
      let actualHeal = 0;
      if (isOvercharged && state.heroHp < state.heroMaxHp) {
        actualHeal = Math.min(
          state.heroMaxHp - state.heroHp,
          Math.round(state.heroMaxHp * 0.25),
        );
        state.heroHp += actualHeal;
      }
      state.events.push({
        type: 'hero_healed',
        amount: actualHeal,
        shieldGained: shieldGain,
      });

      const snapshot = [...state.monsters];
      for (const m of snapshot) {
        if (m.hp <= 0) continue;
        damageMonster(state, m, baseNpDmg, {
          dirX: 0,
          dirY: -1,
          heavyHit: true,
          fromNoblePhantasm: true,
        });
      }

      for (const m of state.monsters) {
        if (m.hp <= 0) continue;
        m.frozenTurns = Math.max(m.frozenTurns, 2);
        if (isOvercharged) {
          m.npVulnerableTurns = Math.max(m.npVulnerableTurns ?? 0, 3);
        }
        const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
        state.events.push({
          type: 'monster_frozen',
          monsterId: m.id,
          x: mc.x,
          y: mc.y,
        });
      }
      break;
    }

    case 'saber_auroria': {
      for (const m of state.monsters) {
        if (m.hp <= 0) continue;
        m.hasFrontShield = false;
        m.stoneSkinActive = false;
        m.divineShield = false;
      }
      state.events.push({
        type: 'vfx_explosion',
        x: BOARD.width * 0.5,
        y: BOARD.height * 0.42,
        radius: 340,
        color: 0xfbbf24,
      });

      const snapshot = [...state.monsters];
      for (const m of snapshot) {
        if (m.hp <= 0) continue;
        damageMonster(state, m, baseNpDmg, {
          dirX: 0,
          dirY: -1,
          isCrit: isOvercharged,
          heavyHit: true,
          fromNoblePhantasm: true,
        });
      }

      if (isOvercharged) {
        state.servantNpCharge = 40;
        state.auroriaOcTurnBuff = true;
      }
      break;
    }

    case 'archer_gilgamesh': {
      state.events.push({
        type: 'vfx_explosion',
        x: BOARD.width * 0.5,
        y: BOARD.top + 180,
        radius: 310,
        color: 0xf59e0b,
      });

      const snapshot = [...state.monsters];
      for (const m of snapshot) {
        if (m.hp <= 0) continue;
        damageMonster(state, m, baseNpDmg, {
          dirX: 0,
          dirY: 1,
          heavyHit: true,
          fromNoblePhantasm: true,
        });
      }

      if (isOvercharged) {
        spawnBoardPropDeterministic(state, 'clone_gate', 777, 2, 4, true);
      }

      if (state.monsters.length > 0) {
        const swordDmg = Math.max(1, Math.round(state.baseBallAtk * state.atkMultiplier * 1.15));
        const portalY = BOARD.top + 24;
        const swordCount = 8;
        state.balls = [];
        state.launchQueue = [];

        for (let i = 0; i < swordCount; i += 1) {
          const frac = (i + 0.5) / swordCount;
          const px = BOARD.left + 38 + frac * (BOARD.right - BOARD.left - 76);
          const spreadRad = ((frac - 0.5) * 34 * Math.PI) / 180;
          state.balls.push({
            id: counters.nextBallId++,
            kind: 'drill',
            isMiniClone: false,
            x: px,
            y: portalY,
            vx: Math.sin(spreadRad) * BALL_SPEED,
            vy: Math.cos(spreadRad) * BALL_SPEED,
            radius: BOARD.ballRadius,
            damage: swordDmg,
            bounces: 0,
            shallowWallHits: 0,
            specialUsed: false,
            piercedIds: new Set<string>(),
            clonedGateIds: [],
            returning: false,
            active: true,
          });
        }

        if (isOvercharged) {
          const lanceCritDmg = Math.max(1, Math.round(swordDmg * 2.0));
          for (let i = 0; i < 4; i += 1) {
            const frac = (i + 0.5) / 4;
            const px = BOARD.left + 72 + frac * (BOARD.right - BOARD.left - 144);
            const target = state.monsters[i % state.monsters.length]!;
            const tc = gridCellCenter(target.col, target.row, target.gridW, target.gridH);
            const dx = tc.x - px;
            const dy = Math.max(120, tc.y - portalY);
            const len = Math.hypot(dx, dy) || 1;
            state.balls.push({
              id: counters.nextBallId++,
              kind: 'god_lance',
              isMiniClone: false,
              x: px,
              y: portalY,
              vx: (dx / len) * BALL_SPEED,
              vy: (dy / len) * BALL_SPEED,
              radius: BOARD.ballRadius,
              damage: lanceCritDmg,
              bounces: 0,
              shallowWallHits: 0,
              specialUsed: false,
              piercedIds: new Set<string>(),
              clonedGateIds: [],
              returning: false,
              active: true,
            });
          }
        }

        state.firstLandedBallX = state.heroX;
        state.flightElapsedMs = 0;
        state.phaseElapsedMs = 0;
        state.phaseDurationMs = 0;
        state.speedScale = state.userSpeedScale ?? 1;
        state.activeVolleyQuickCrit = state.quickStarCritBonus ?? 0;
        state.isFreeNpVolley = true;
        state.phase = 'shooting';
      }
      break;
    }

    case 'caster_chronos': {
      state.chilledBallPenalty = 0;
      state.manaCharge = 100;
      state.chronoGardenTurns = Math.max(
        state.chronoGardenTurns ?? 0,
        isOvercharged ? 4 : 3,
      );
      if (isOvercharged) {
        state.evadeCharges = (state.evadeCharges ?? 0) + 2;
      }

      const rawHeal = Math.round(state.heroMaxHp * 0.3);
      const actualHeal = Math.min(state.heroMaxHp - state.heroHp, rawHeal);
      state.heroHp += actualHeal;
      state.events.push({
        type: 'hero_healed',
        amount: actualHeal,
        shieldGained: 0,
      });

      const snapshot = [...state.monsters];
      for (const m of snapshot) {
        if (m.hp <= 0) continue;
        damageMonster(state, m, baseNpDmg, {
          dirX: 0,
          dirY: -1,
          heavyHit: true,
          fromNoblePhantasm: true,
        });
      }
      break;
    }

    case 'lancer_valkyrie': {
      const alive = state.monsters.filter((m) => m.hp > 0);
      if (isOvercharged) {
        for (const m of alive) {
          if (m.isBoss || m.isMiniBoss || m.isElite || alive.length <= 3) {
            m.npVulnerableTurns = Math.max(m.npVulnerableTurns ?? 0, 3);
          }
        }
      }

      if (alive.length > 0) {
        const sorted = [...alive].sort((a, b) => {
          const rankA = a.isBoss ? 3 : a.isMiniBoss ? 2 : a.isElite ? 1 : 0;
          const rankB = b.isBoss ? 3 : b.isMiniBoss ? 2 : b.isElite ? 1 : 0;
          if (rankB !== rankA) return rankB - rankA;
          return b.hp - a.hp;
        });
        const primary = sorted[0]!;
        primary.hasFrontShield = false;
        primary.stoneSkinActive = false;
        primary.divineShield = false;
        const pc = gridCellCenter(primary.col, primary.row, primary.gridW, primary.gridH);

        state.events.push({
          type: 'vfx_lightning',
          chain: [{ x: state.heroX, y: BOARD.heroY - 36 }, pc],
        });
        state.events.push({
          type: 'vfx_explosion',
          x: pc.x,
          y: pc.y,
          radius: 190,
          color: 0xfb7185,
        });

        const splashTargets = state.monsters.filter(
          (m) => m.hp > 0 && m.id !== primary.id && isWithinFloatTileDistance(primary, m, 1.8),
        );

        damageMonster(state, primary, baseNpDmg, {
          hitX: pc.x,
          hitY: pc.y,
          dirX: 0,
          dirY: -1,
          isCrit: true,
          heavyHit: true,
          fromNoblePhantasm: true,
        });

        if (primary.hp > 0) {
          primary.frozenTurns = Math.max(primary.frozenTurns, 1);
          state.events.push({
            type: 'monster_frozen',
            monsterId: primary.id,
            x: pc.x,
            y: pc.y,
          });
        }

        const splashDmg = Math.max(1, Math.round(baseNpDmg * 0.38));
        for (const other of splashTargets) {
          if (other.hp <= 0) continue;
          const oc = gridCellCenter(other.col, other.row, other.gridW, other.gridH);
          damageMonster(state, other, splashDmg, {
            hitX: oc.x,
            hitY: oc.y,
            heavyHit: true,
            fromNoblePhantasm: true,
          });
          if (other.hp > 0) {
            other.frozenTurns = Math.max(other.frozenTurns, 1);
            state.events.push({
              type: 'monster_frozen',
              monsterId: other.id,
              x: oc.x,
              y: oc.y,
            });
          }
        }
      }
      break;
    }

    case 'assassin_kage': {
      const reactionBonus = Math.max(0, state.reactionDamageBonus ?? 0);
      const baseBurnDot = Math.max(1, Math.round(0.55 * state.baseBallAtk * state.atkMultiplier));
      const snapshot = [...state.monsters];

      for (const m of snapshot) {
        if (m.hp <= 0) continue;
        const wasBurning = m.burnTurns > 0;
        const prevTick = Math.max(m.burnTickDmg, baseBurnDot);
        const backlineTraitMult = m.isRanged || m.isHealer ? 1.5 : 1.0;
        const slashDmg = Math.max(1, Math.round(baseNpDmg * backlineTraitMult));
        const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);

        damageMonster(state, m, slashDmg, {
          hitX: mc.x,
          hitY: mc.y,
          dirX: 1,
          dirY: -0.4,
          heavyHit: true,
          fromNoblePhantasm: true,
        });

        if (wasBurning) {
          const swirlDmg = Math.max(1, Math.round(prevTick * 1.5 * (1 + reactionBonus)));
          state.events.push({
            type: 'elemental_reaction',
            reaction: 'swirl',
            x: mc.x,
            y: mc.y,
            bonusDamage: swirlDmg,
          });
          if (m.hp > 0) {
            damageMonster(state, m, swirlDmg, {
              hitX: mc.x,
              hitY: mc.y,
              heavyHit: true,
              fromNoblePhantasm: true,
            });
          }
        }
      }

      for (const m of state.monsters) {
        if (m.hp <= 0) continue;
        m.burnTurns = Math.max(m.burnTurns, 2);
        m.burnTickDmg = Math.max(m.burnTickDmg, baseBurnDot);
      }

      if (isOvercharged && state.monsters.length > 0) {
        const splitDmg = Math.max(1, Math.round(state.baseBallAtk * state.atkMultiplier));
        const originX = Math.max(
          BOARD.left + BOARD.ballRadius + 4,
          Math.min(BOARD.right - BOARD.ballRadius - 4, state.heroX),
        );
        const originY = BOARD.heroY - LAUNCH_ORIGIN_OFFSET_Y;
        state.balls = [];
        state.launchQueue = [];

        const anglesDeg = [-48, -24, 0, 24, 48];
        for (const deg of anglesDeg) {
          const rad = ((-90 + deg) * Math.PI) / 180;
          state.balls.push({
            id: counters.nextBallId++,
            kind: 'split',
            isMiniClone: false,
            x: originX,
            y: originY,
            vx: Math.cos(rad) * BALL_SPEED,
            vy: Math.sin(rad) * BALL_SPEED,
            radius: BOARD.ballRadius,
            damage: splitDmg,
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
        state.activeVolleyQuickCrit = state.quickStarCritBonus ?? 0;
        state.isFreeNpVolley = true;
        state.phase = 'shooting';
      }
      break;
    }
  }

  if (state.phase === 'aiming') {
    if (state.wave >= state.maxWaves && state.monsters.length === 0) {
      enterBossDeathClimax(state);
    } else if (state.monsters.length === 0) {
      state.isFreeWaveAdvance = true;
      enterEnemyMarchPhase(state);
    } else if (state.pendingLevelUps > 0) {
      state.skillChoices = rollSkillChoices(state);
      state.phase = 'skill_picker';
      state.phaseElapsedMs = 0;
      state.phaseDurationMs = 0;
    }
  }

  return true;
}

export function useCommandSeal(
  state: CombatRunState,
  sealKind: 'np_full' | 'heal_purify' | 'miracle_oc',
): boolean {
  if (state.heroHp <= 0 || (state.phase !== 'aiming' && state.phase !== 'shooting')) {
    return false;
  }
  const sealsLeft = state.commandSealsLeft ?? 0;
  const cost = sealKind === 'miracle_oc' ? 3 : 1;
  if (sealsLeft < cost) {
    return false;
  }

  state.commandSealsLeft = sealsLeft - cost;

  if (sealKind === 'np_full') {
    state.servantNpCharge = Math.min(200, (state.servantNpCharge ?? 0) + 100);
    state.events.push({
      type: 'vfx_explosion',
      x: state.heroX,
      y: BOARD.heroY - 36,
      radius: 96,
      color: 0x38bdf8,
    });
    return true;
  }

  if (sealKind === 'heal_purify') {
    const healAmt = Math.max(0, state.heroMaxHp - state.heroHp);
    state.heroHp = state.heroMaxHp;
    state.chilledBallPenalty = 0;
    state.clutchGateAvailable = true;
    const shieldGain = Math.round(state.heroMaxHp * 0.25);
    state.heroShield = Math.min(state.heroMaxHp * 2, state.heroShield + shieldGain);
    state.events.push({
      type: 'hero_healed',
      amount: healAmt,
      shieldGained: shieldGain,
    });
    return true;
  }

  // miracle_oc (3 划令咒：满血净化 + 200% Overcharge + 35%护盾 + 全场冰封2回合)
  const healAmt = Math.max(0, state.heroMaxHp - state.heroHp);
  state.heroHp = state.heroMaxHp;
  state.chilledBallPenalty = 0;
  state.clutchGateAvailable = true;
  state.servantNpCharge = 200;
  const shieldGain = Math.round(state.heroMaxHp * 0.35);
  state.heroShield = Math.min(state.heroMaxHp * 2, state.heroShield + shieldGain);

  state.events.push({
    type: 'hero_healed',
    amount: healAmt,
    shieldGained: shieldGain,
  });
  state.events.push({
    type: 'vfx_explosion',
    x: BOARD.width * 0.5,
    y: BOARD.height * 0.45,
    radius: 320,
    color: 0xfacc15,
  });

  for (const m of state.monsters) {
    if (m.hp <= 0) continue;
    m.frozenTurns = Math.max(m.frozenTurns, 2);
    const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
    state.events.push({
      type: 'monster_frozen',
      monsterId: m.id,
      x: mc.x,
      y: mc.y,
    });
  }

  return true;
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

  const jeanneHalfCost =
    state.activeServantId === 'ruler_jeanne' && (state.servantAscension ?? 0) >= 1 ? 0.5 : 1.0;

  switch (choiceId) {
    case 'blood_power': {
      const hpCost = Math.floor(state.heroHp * 0.22 * jeanneHalfCost);
      state.heroHp = Math.max(1, state.heroHp - hpCost);
      state.atkMultiplier = Number((state.atkMultiplier + 0.38).toFixed(4));
      state.critRate = Math.min(0.95, Number((state.critRate + 0.12).toFixed(4)));
      break;
    }

    case 'blood_awaken_ball': {
      const hpCost = Math.floor(state.heroHp * 0.18 * jeanneHalfCost);
      state.heroHp = Math.max(1, state.heroHp - hpCost);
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

    case 'blood_purify': {
      state.chilledBallPenalty = 0;
      const healAmt = Math.min(
        state.heroMaxHp - state.heroHp,
        Math.round(state.heroMaxHp * 0.25),
      );
      state.heroHp += healAmt;
      addServantNp(state, 35);
      state.events.push({
        type: 'hero_healed',
        amount: healAmt,
        shieldGained: 0,
      });
      break;
    }

    case 'anvil_transmute': {
      const replacements: BallKind[] = ['lightning', 'fire'];
      for (const newKind of replacements) {
        const normalIdx = state.ballDeck.indexOf('normal');
        if (normalIdx !== -1) {
          state.ballDeck[normalIdx] = newKind;
        } else {
          state.ballDeck.push(newKind);
        }
      }
      break;
    }

    case 'anvil_gates': {
      spawnBoardPropDeterministic(state, 'clone_gate', 101, 2, 5, true);
      spawnBoardPropDeterministic(state, 'clone_gate', 202, 2, 5, true);
      break;
    }

    case 'anvil_ricochet': {
      state.wallBounceBonus = Number((state.wallBounceBonus + 0.24).toFixed(4));
      const shieldGain = Math.round(state.heroMaxHp * 0.2);
      state.heroShield = Math.min(state.heroMaxHp * 2, state.heroShield + shieldGain);
      state.events.push({
        type: 'hero_healed',
        amount: 0,
        shieldGained: shieldGain,
      });
      break;
    }

    case 'leyline_overcharge': {
      const manaCost = Math.round(50 * jeanneHalfCost);
      state.manaCharge = Math.max(0, state.manaCharge - manaCost);
      state.servantNpCharge = 200;
      break;
    }

    case 'leyline_command_seal': {
      state.commandSealsLeft = 3;
      addServantNp(state, 50);
      break;
    }

    case 'leyline_relic_gift': {
      state.gemsCollected += 25;
      state.crystalsCollected += 2;
      break;
    }

    case 'gamble_mimics': {
      state.goldDropMultiplier = Number((state.goldDropMultiplier + 0.5).toFixed(4));
      state.ballDeck.push('normal', 'normal');
      const chapter = getEffectiveChapterConfig(state);
      for (let i = 0; i < 2; i += 1) {
        const prefCol = (state.wave + i * 3 + 1) % BOARD.cols;
        const mimic = createMonsterFromSpec(
          state,
          { kind: 'mimic_chest', col: prefCol, row: 0 },
          state.wave,
          chapter,
          i,
          false,
        );
        if (mimic) {
          state.monsters.push(mimic);
        }
      }
      break;
    }

    case 'gamble_kegs': {
      state.reactionDamageBonus = Number(((state.reactionDamageBonus ?? 0) + 0.45).toFixed(4));
      spawnBoardPropDeterministic(state, 'powder_keg', 301, 2, 5, true);
      spawnBoardPropDeterministic(state, 'powder_keg', 302, 2, 5, true);
      spawnBoardPropDeterministic(state, 'powder_keg', 303, 2, 5, true);
      break;
    }

    case 'gamble_safe': {
      state.manaCharge = 100;
      const healAmt = Math.min(
        state.heroMaxHp - state.heroHp,
        Math.round(state.heroMaxHp * 0.2),
      );
      state.heroHp += healAmt;
      state.events.push({
        type: 'hero_healed',
        amount: healAmt,
        shieldGained: 0,
      });
      break;
    }

    default:
      return false;
  }

  state.pendingArcaneEvent = null;
  return true;
}

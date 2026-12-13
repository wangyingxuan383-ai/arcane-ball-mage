import {
  type ChapterConfig,
  type ChapterWaveThemeId,
  summarizeEndlessCurses,
  getEndlessModifierForFloor,
  getEndlessWaveThemeForFloor,
  MONSTER_META,
  REALM_CONFIGS,
} from '../catalog';
import {
  BOARD,
  type BoardPropEntity,
  type BoardPropKind,
  type CombatRunState,
  type EliteAffixId,
  type MonsterEntity,
  type MonsterKind,
  gridCellCenter,
} from '../contracts';
import {
  type HandcraftedPropSpec,
  getHandcraftedWaveBlueprint,
} from '../handcraftedWaves';
import { getDailyBountyById } from '../mageArsenalCatalog';
import {
  BASELINE_HERO_ATK,
  BASELINE_HERO_MAX_HP,
  MAX_ACTIVE_PROPS,
  type WaveSpawnSpec,
  buildDeterministicArcaneEvent,
  checkAndTriggerSecondWind,
  enterBossDeathClimax,
  findSpawnCell,
  forceClearBossFootprint,
  getCounters,
  getEffectiveChapterConfig,
  getSetCount,
  getWaveTacticalSteps,
  hasRelicGear,
  hasRunRelic,
  isCellOccupiedByMonster,
  isPassThroughProp,
  nextRandom,
  pureHash,
  rectsOverlap,
  MAX_SHIELD_RATIO,
  MAX_TURN_SHIELD_REFILL_RATIO,
} from './engineTypesAndState';

export function createPropEntity(
  state: CombatRunState,
  kind: BoardPropKind,
  col: number,
  row: number,
  linkedPropId?: string,
  turnsLeftOverride?: number,
): BoardPropEntity {
  const counters = getCounters(state);
  const seq = counters.nextPropSeq++;
  const isThreeHit =
    kind === 'stone_pillar' ||
    kind === 'heal_crystal' ||
    kind === 'star_mirror' ||
    kind === 'tesla_coil';
  const isTwoHit = kind === 'ice_wall' || kind === 'blood_altar' || kind === 'tide_geyser';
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
  const propHp = isPortal ? 99 : isThreeHit ? 3 : isTwoHit ? 2 : 1;

  return {
    id: `p_${state.wave}_${seq}_${kind}`,
    kind,
    col,
    row,
    hp: propHp,
    maxHp: propHp,
    turnsLeft: turnsLeftOverride ?? baseTurns,
    triggersThisTurn: 0,
    ...(linkedPropId ? { linkedPropId } : {}),
  };
}

export function removePropWithLinkedPartner(state: CombatRunState, propId: string): void {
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

export function spawnBoardPropOnFreeCell(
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

export function spawnBoardPropDeterministic(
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

export function spawnPortalPairDeterministic(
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
  const outCenter = gridCellCenter(outPick.col, outPick.row, 1, 1);
  const horizSign = outPick.col >= 3 ? -1 : 1;
  const exitRad = (52 * Math.PI) / 180;
  const rayDx = horizSign * Math.cos(exitRad);
  const rayDy = Math.sin(exitRad);
  const existingGates = state.props.filter((p) => p.kind === 'clone_gate' && p.hp > 0);

  const offsetPool = inCandidates.filter((cell) => cell.col !== outPick.col);
  const safePool = offsetPool.filter((cell) => {
    const inCenter = gridCellCenter(cell.col, cell.row, 1, 1);
    const relX = inCenter.x - outCenter.x;
    const relY = inCenter.y - outCenter.y;
    const rayT = Math.max(0, relX * rayDx + relY * rayDy);
    const distToExitRay = Math.hypot(relX - rayDx * rayT, relY - rayDy * rayT);
    if (distToExitRay < 42) {
      return false;
    }

    const lineLen = Math.hypot(relX, relY);
    if (lineLen > 1e-5 && existingGates.length > 0) {
      for (const gate of existingGates) {
        const gateCenter = gridCellCenter(gate.col, gate.row, 1, 1);
        const cross = Math.abs(
          (gateCenter.x - outCenter.x) * relY - (gateCenter.y - outCenter.y) * relX,
        );
        if (cross / lineLen < 42) {
          return false;
        }
      }
    }
    return true;
  });

  const inPool =
    safePool.length > 0 ? safePool : offsetPool.length > 0 ? offsetPool : inCandidates;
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

export function spawnWaveProps(state: CombatRunState, wave: number): void {
  // ember_pyromancer ★3 spawns a powder keg every odd wave (excluding Ch.1 Wave 1 prologue baseline)
  if (
    state.activeMageId === 'ember_pyromancer' &&
    state.mageStars >= 3 &&
    wave % 2 === 1 &&
    (state.mode === 'endless_tower' ||
      state.mode === 'daily_bounty' ||
      state.chapterId >= 2 ||
      wave >= 3)
  ) {
    spawnBoardPropDeterministic(state, 'powder_keg', 911 + wave, 2, 5, true);
  }

  // relic_portal_compass spawns a portal pair (or heal crystal fallback) every even wave
  if (hasRunRelic(state, 'relic_portal_compass') && wave % 2 === 0) {
    if (!spawnPortalPairDeterministic(state, 610 + wave, true)) {
      spawnBoardPropDeterministic(state, 'heal_crystal', 611 + wave, 2, 5, true);
    }
  }

  // Skip natural prop spawns in Ch.1 and Ch.2 Wave 1 to keep onboarding waves uncluttered
  const allowProps =
    state.mode === 'endless_tower' ||
    state.mode === 'daily_bounty' ||
    state.chapterId >= 3 ||
    (state.mode === 'campaign' && state.chapterId === 2 && wave >= 2);
  if (!allowProps) {
    return;
  }
  if (state.props.length >= MAX_ACTIVE_PROPS) {
    return;
  }

  if (state.mode === 'daily_bounty' && wave >= state.maxWaves) {
    spawnPortalPairDeterministic(state, 520 + wave, false);
    spawnBoardPropDeterministic(state, 'powder_keg', 521 + wave, 3, 5, false);
  }

  const chapter = getEffectiveChapterConfig(state, wave);
  const sigPropKind = REALM_CONFIGS[Math.max(0, chapter.realmId - 1)]?.signaturePropKind;

  // Deterministically spawn the realm signature prop on ~40% of waves
  if (sigPropKind && (wave % 3 === 1 || wave % 7 === 2)) {
    spawnBoardPropOnFreeCell(state, sigPropKind, 2, 4, false);
    if (state.props.length >= MAX_ACTIVE_PROPS) {
      return;
    }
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

  // Periodically interleave portal pairs from Wave 3 onward when none is active
  if (wave >= 3 && wave % 4 === 3 && !state.props.some((p) => p.kind === 'portal_in')) {
    if (spawnPortalPairDeterministic(state, 400 + wave, false)) {
      return;
    }
  }

  if (state.props.length === 0 || wave % 2 === 1) {
    spawnBoardPropOnFreeCell(state, pickModifierPropKind(state, 0), 2, 5, false);
  }
}

function isCampaignMiniBossWave(wave: number, maxWaves: number): boolean {
  if (wave >= maxWaves || maxWaves <= 6) return false;
  if (maxWaves <= 12) return wave === 6;
  return wave === 8;
}

function buildDailyBountyWaveBlueprint(
  state: CombatRunState,
  wave: number,
  chapter: ChapterConfig,
): WaveSpawnSpec[] {
  const bounty = getDailyBountyById(state.dailyBountyId ?? 'bounty_frost_dragon');
  const sigKind: MonsterKind =
    REALM_CONFIGS[Math.max(0, bounty.realmId - 1)]?.signatureMonsterKind ?? 'jailer_warden';
  const sigIsBackline = sigKind === 'blood_cultist' || sigKind === 'tide_siren';
  const sigRow = sigIsBackline ? 0 : 2;
  const sigActionCd = sigIsBackline ? 2 : undefined;

  switch (wave) {
    case 1:
      return [
        {
          kind: sigKind,
          col: 1,
          row: sigRow,
          actionCd: sigActionCd,
          isElite: true,
          affixes: ['aegis_shield'],
        },
        { kind: 'orc_shield', col: 4, row: 2 },
        { kind: 'archer', col: 2, row: 0, actionCd: 1 },
        { kind: 'fire_bat', col: 3, row: 1 },
        { kind: 'slime', col: 0, row: 1 },
      ];
    case 2:
      return [
        {
          kind: 'gargoyle',
          col: 2,
          row: 2,
          isElite: true,
          affixes: ['berserk'],
        },
        { kind: sigKind, col: 4, row: sigRow, actionCd: sigActionCd },
        { kind: 'frost_witch', col: 1, row: 0, actionCd: 1 },
        { kind: 'void_assassin', col: 5, row: 1 },
        { kind: 'fire_bat', col: 3, row: 1 },
      ];
    case 3:
      return [
        {
          kind: sigKind,
          col: 2,
          row: sigRow,
          actionCd: sigActionCd,
          isElite: true,
          affixes: ['vampiric'],
        },
        { kind: 'orc_shield', col: 4, row: 2 },
        { kind: 'shaman', col: 1, row: 0, actionCd: 1 },
        { kind: 'archer', col: 5, row: 0, actionCd: 2 },
        { kind: 'fire_bat', col: 0, row: 1 },
      ];
    case 4:
      return [
        {
          kind: bounty.bossKind,
          col: 2,
          row: 1,
          gridW: 2,
          gridH: 2,
          isMiniBoss: true,
          isElite: true,
          affixes: ['berserk'],
          customName: `${bounty.name}·亲卫统领`,
          actionCd: 2,
        },
        { kind: 'orc_shield', col: 0, row: 2 },
        { kind: sigKind, col: 5, row: sigRow, actionCd: sigActionCd },
        { kind: 'frost_witch', col: 1, row: 0, actionCd: 1 },
      ];
    case 5:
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
        { kind: 'gargoyle', col: 0, row: 2 },
        { kind: sigKind, col: 1, row: sigRow, actionCd: sigActionCd },
        { kind: 'frost_witch', col: 5, row: 1, actionCd: 1 },
        { kind: 'shaman', col: 4, row: 0, actionCd: 2 },
      ];
  }
}

/** Small deterministic integer hash (no RNG state consumed — keeps runs reproducible). */
function waveHash(a: number, b: number): number {
  let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca6b)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  return h >>> 0;
}

const FORMATION_COUNT = 24;
const formationOrderCache = new Map<number, number[]>();

/**
 * v7.1: each chapter walks its own seeded permutation of the 24 formations, so waves inside a
 * chapter never repeat a formation and chapters c / c+8 no longer share identical wave lists.
 */
function getChapterFormation(chId: number, realmId: number, wave: number): number {
  const key = chId * 16 + realmId;
  let order = formationOrderCache.get(key);
  if (!order) {
    order = Array.from({ length: FORMATION_COUNT }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = waveHash(key, i) % (i + 1);
      const tmp = order[i]!;
      order[i] = order[j]!;
      order[j] = tmp;
    }
    formationOrderCache.set(key, order);
  }
  return order[(wave - 1 + FORMATION_COUNT) % FORMATION_COUNT]!;
}

/**
 * v7.1: re-weights a formation's roster toward the chapter's wave theme. Roughly half of the
 * eligible (non-signature) units in the theme's rows are swapped; swarm_tide also adds one extra
 * slime on a free mid-row cell. Deterministic per chapter+wave+unit.
 */
function applyChapterWaveTheme(
  specs: WaveSpawnSpec[],
  theme: ChapterWaveThemeId,
  ctx: {
    chId: number;
    wave: number;
    sigKind: MonsterKind;
    heavyVanguard: MonsterKind;
    eliteSniper: MonsterKind;
    realmSupport: MonsterKind;
  },
): void {
  const pick = (
    row: number,
  ): { kind: MonsterKind; actionCd?: number; chance: number } | null => {
    switch (theme) {
      case 'iron_phalanx':
        if (row >= 2) return { kind: ctx.heavyVanguard, chance: 70 };
        if (row === 1) return { kind: 'orc_shield', chance: 40 };
        return null;
      case 'sniper_nest':
        if (row === 0) return { kind: ctx.eliteSniper, actionCd: 1, chance: 70 };
        if (row === 1) return { kind: 'archer', actionCd: 2, chance: 40 };
        return null;
      case 'swarm_tide':
        if (row === 1) return { kind: 'fire_bat', chance: 60 };
        if (row >= 2) return { kind: 'slime', chance: 50 };
        return null;
      case 'shadow_raid':
        // assassins dive fast — keep the swap rate modest, and lighter before Ch.20
        if (row === 1) return { kind: 'void_assassin', chance: ctx.chId < 20 ? 35 : 55 };
        return null;
      case 'ritual_choir':
        if (row === 0) return { kind: ctx.realmSupport, actionCd: 2, chance: 60 };
        return null;
      default:
        return null;
    }
  };
  for (let i = 0; i < specs.length; i += 1) {
    const sp = specs[i]!;
    if (sp.isBoss || sp.isMiniBoss || sp.kind === ctx.sigKind || sp.kind === 'mimic_chest') continue;
    const rule = pick(sp.row);
    if (!rule || rule.kind === sp.kind) continue;
    if (waveHash(ctx.chId * 97 + ctx.wave, i + 11) % 100 >= rule.chance) continue;
    specs[i] = {
      ...sp,
      kind: rule.kind,
      // undefined → the new kind's own default action cadence
      actionCd: rule.actionCd,
    };
  }
  if (theme === 'swarm_tide') {
    const used = new Set(specs.map((sp) => `${sp.col},${sp.row}`));
    for (let k = 0; k < BOARD.cols; k += 1) {
      const col = (waveHash(ctx.chId, ctx.wave + 101) + k) % BOARD.cols;
      if (!used.has(`${col},1`)) {
        specs.push({ kind: 'slime', col, row: 1 });
        break;
      }
    }
  }
}

export function buildDynamicWaveBlueprint(
  state: CombatRunState,
  wave: number,
  chapter: ChapterConfig,
): WaveSpawnSpec[] {
  const specs = buildDynamicWaveBlueprintRaw(state, wave, chapter);
  if (state.mode === 'daily_bounty') return specs;
  if (state.mode === 'endless_tower') {
    // v7.1 endless curses: extra units on free top-row/mid-row cells
    const { extraKinds } = summarizeEndlessCurses(wave);
    const used = new Set(specs.map((sp) => `${sp.col},${sp.row}`));
    for (const sp of specs) {
      if ((sp.gridW ?? 1) === 2) {
        used.add(`${sp.col + 1},${sp.row}`);
        if ((sp.gridH ?? 1) === 2) {
          used.add(`${sp.col},${sp.row + 1}`);
          used.add(`${sp.col + 1},${sp.row + 1}`);
        }
      }
    }
    for (const kind of extraKinds) {
      const row = kind === 'shaman' ? 0 : 1;
      const base = waveHash(wave * 13 + row, extraKinds.length);
      for (let k = 0; k < BOARD.cols; k += 1) {
        const col = (base + k) % BOARD.cols;
        if (!used.has(`${col},${row}`)) {
          used.add(`${col},${row}`);
          specs.push({ kind, col, row, ...(kind === 'shaman' ? { actionCd: 2 } : {}) });
          break;
        }
      }
    }
  }
  // v7.1: chapter+wave seeded left/right mirror so the fixed opener / mini-boss / pre-boss layouts
  // don't always sit on the same side (bosses stay centred: 2-wide at col 2 mirrors onto itself)
  const chKey = state.mode === 'endless_tower' ? 1000 + wave : state.chapterId;
  let out = specs;
  // Fixed opener / pre-boss waves (all 1-wide units): chapter-seeded column rotation
  const isFixedLayoutWave =
    state.mode === 'campaign' && (wave === 1 || wave === 2 || wave === state.maxWaves - 1);
  if (isFixedLayoutWave && out.every((sp) => (sp.gridW ?? 1) === 1)) {
    const shift = waveHash(chKey * 17 + 3, wave) % BOARD.cols;
    if (shift !== 0) {
      out = out.map((sp) => ({ ...sp, col: (sp.col + shift) % BOARD.cols }));
    }
  }
  if ((waveHash(chKey * 31 + 7, wave) & 1) === 0) return out;
  return out.map((sp) => ({ ...sp, col: BOARD.cols - sp.col - (sp.gridW ?? 1) }));
}

function buildDynamicWaveBlueprintRaw(
  state: CombatRunState,
  wave: number,
  chapter: ChapterConfig,
): WaveSpawnSpec[] {
  if (state.mode === 'daily_bounty') {
    return buildDailyBountyWaveBlueprint(state, wave, chapter);
  }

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

  const sigKind: MonsterKind =
    REALM_CONFIGS[Math.max(0, chapter.realmId - 1)]?.signatureMonsterKind ?? 'jailer_warden';
  const sigIsBackline = sigKind === 'blood_cultist' || sigKind === 'tide_siren';
  const sigRow = sigIsBackline ? 0 : 2;
  const sigActionCd = sigIsBackline ? 2 : undefined;

  if (wave === 1) {
    const frontKind: MonsterKind =
      state.modifierId === 'shield_fortress'
        ? 'orc_shield'
        : chId >= 3 && !sigIsBackline
          ? sigKind
          : 'orc_shield';
    return [
      { kind: frontKind, col: 1, row: 2 },
      { kind: 'slime', col: 2, row: 1 },
      { kind: 'slime', col: 3, row: 1 },
      { kind: chId >= 4 ? 'gargoyle' : 'slime', col: 4, row: 2 },
      { kind: sigIsBackline && chId >= 3 ? sigKind : 'archer', col: 3, row: 0, actionCd: 2 },
    ];
  }
  if (wave === 2) {
    return [
      { kind: 'orc_shield', col: 1, row: 2 },
      {
        kind: chId >= 2 && !sigIsBackline ? sigKind : 'slime',
        col: 4,
        row: 2,
      },
      { kind: 'fire_bat', col: 2, row: 1 },
      { kind: 'slime', col: 3, row: 1 },
      { kind: chId >= 3 ? 'void_assassin' : 'fire_bat', col: 5, row: 1 },
      {
        kind: sigIsBackline ? sigKind : chId >= 2 ? 'frost_witch' : 'archer',
        col: 3,
        row: 0,
        actionCd: 2,
      },
    ];
  }

  // 24 realm-aware tactical formations across Ch.2..100 and Endless Tower
  const heavyVanguard: MonsterKind = chId >= 5 ? 'gargoyle' : 'orc_shield';
  const eliteSniper: MonsterKind = chId >= 2 ? 'frost_witch' : 'archer';
  const swiftFlanker: MonsterKind = chId >= 3 ? 'void_assassin' : 'fire_bat';
  const realmSupport: MonsterKind =
    chapter.realmId === 7 && chId >= 61
      ? 'tide_siren'
      : chapter.realmId === 5 && chId >= 41
        ? 'blood_cultist'
        : 'shaman';

  const pattern = getChapterFormation(chId, chapter.realmId, wave);
  const specs: WaveSpawnSpec[] = [];

  switch (pattern) {
    case 0: // 1. Pincer Shield Phalanx
      specs.push(
        { kind: sigKind, col: 1, row: sigRow, actionCd: sigActionCd },
        { kind: 'orc_shield', col: 4, row: 2 },
        { kind: eliteSniper, col: 2, row: 0, actionCd: 1 },
        { kind: realmSupport, col: 5, row: 0, actionCd: 2 },
        { kind: 'fire_bat', col: 3, row: 1 },
        { kind: swiftFlanker, col: 0, row: 1 },
      );
      break;
    case 1: // 2. Center Bastion & Wing Snipers
      specs.push(
        { kind: 'orc_shield', col: 2, row: 2 },
        { kind: sigKind, col: 3, row: sigRow, actionCd: sigActionCd },
        { kind: swiftFlanker, col: 0, row: 1 },
        { kind: 'archer', col: 5, row: 0, actionCd: 1 },
        { kind: eliteSniper, col: 1, row: 0, actionCd: 2 },
        { kind: 'fire_bat', col: 4, row: 1 },
      );
      break;
    case 2: // 3. Sanctuary Support Corridor
      specs.push(
        { kind: 'orc_shield', col: 1, row: 2 },
        { kind: sigKind, col: 4, row: sigRow, actionCd: sigActionCd },
        { kind: realmSupport, col: 2, row: 0, actionCd: 1 },
        { kind: eliteSniper, col: 5, row: 0, actionCd: 2 },
        { kind: swiftFlanker, col: 0, row: 1 },
      );
      break;
    case 3: // 4. Necromancer Summon Altar
      specs.push(
        { kind: 'necromancer', col: 0, row: 0, actionCd: 1 },
        { kind: sigKind, col: 3, row: sigRow, actionCd: sigActionCd },
        { kind: 'orc_shield', col: 1, row: 2 },
        { kind: 'archer', col: 4, row: 0, actionCd: 2 },
        { kind: 'fire_bat', col: 2, row: 1 },
        { kind: 'fire_bat', col: 5, row: 1 },
      );
      break;
    case 4: // 5. Gargoyle Demolition Wedge
      specs.push(
        { kind: heavyVanguard, col: 2, row: 2 },
        { kind: sigKind, col: 3, row: sigRow, actionCd: sigActionCd },
        { kind: 'fire_bat', col: 1, row: 1 },
        { kind: 'fire_bat', col: 4, row: 1 },
        { kind: swiftFlanker, col: 0, row: 1 },
        { kind: eliteSniper, col: 5, row: 0, actionCd: 1 },
      );
      break;
    case 5: // 6. Dual Caster Crossfire
      specs.push(
        { kind: eliteSniper, col: 1, row: 0, actionCd: 1 },
        { kind: 'necromancer', col: 4, row: 0, actionCd: 2 },
        { kind: 'orc_shield', col: 2, row: 2 },
        { kind: sigKind, col: 3, row: sigRow, actionCd: sigActionCd },
        { kind: swiftFlanker, col: 5, row: 1 },
      );
      break;
    case 6: // 7. Wide Flank Gatekeepers
      specs.push(
        { kind: sigKind, col: 0, row: sigRow, actionCd: sigActionCd },
        { kind: 'orc_shield', col: 5, row: 2 },
        { kind: 'slime', col: 2, row: 2 },
        { kind: realmSupport, col: 3, row: 0, actionCd: 1 },
        { kind: 'archer', col: 1, row: 0, actionCd: 2 },
        { kind: swiftFlanker, col: 4, row: 1 },
      );
      break;
    case 7: // 8. Twin Sniper Overwatch
      specs.push(
        { kind: 'archer', col: 0, row: 0, actionCd: 1 },
        { kind: eliteSniper, col: 5, row: 0, actionCd: 2 },
        { kind: 'orc_shield', col: 1, row: 2 },
        { kind: sigKind, col: 4, row: sigRow, actionCd: sigActionCd },
        { kind: 'fire_bat', col: 3, row: 1 },
        { kind: realmSupport, col: 2, row: 0, actionCd: 2 },
      );
      break;
    case 8: // 9. Left Echelon Blitz
      specs.push(
        { kind: 'orc_shield', col: 0, row: 2 },
        { kind: heavyVanguard, col: 1, row: 2 },
        { kind: sigKind, col: 2, row: sigRow, actionCd: sigActionCd },
        { kind: 'fire_bat', col: 3, row: 1 },
        { kind: 'archer', col: 4, row: 0, actionCd: 1 },
        { kind: eliteSniper, col: 5, row: 0, actionCd: 2 },
      );
      break;
    case 9: // 10. Right Echelon Blitz
      specs.push(
        { kind: eliteSniper, col: 0, row: 0, actionCd: 2 },
        { kind: 'archer', col: 1, row: 0, actionCd: 1 },
        { kind: 'fire_bat', col: 2, row: 1 },
        { kind: sigKind, col: 3, row: sigRow, actionCd: sigActionCd },
        { kind: heavyVanguard, col: 4, row: 2 },
        { kind: 'orc_shield', col: 5, row: 2 },
      );
      break;
    case 10: // 11. Center Ricochet Funnel
      specs.push(
        { kind: 'orc_shield', col: 0, row: 2 },
        { kind: 'orc_shield', col: 5, row: 2 },
        { kind: sigKind, col: 2, row: sigRow, actionCd: sigActionCd },
        { kind: 'fire_bat', col: 3, row: 2 },
        { kind: realmSupport, col: 1, row: 0, actionCd: 2 },
        { kind: eliteSniper, col: 4, row: 0, actionCd: 1 },
      );
      break;
    case 11: // 12. Volatile Bat Cluster
      specs.push(
        { kind: 'fire_bat', col: 2, row: 2 },
        { kind: 'fire_bat', col: 3, row: 1 },
        { kind: 'slime', col: 1, row: 1 },
        { kind: sigKind, col: 4, row: sigRow, actionCd: sigActionCd },
        { kind: heavyVanguard, col: 0, row: 2 },
        { kind: 'archer', col: 5, row: 0, actionCd: 1 },
      );
      break;
    case 12: // 13. Shadow Assassin Ambush
      specs.push(
        { kind: swiftFlanker, col: 1, row: 2 },
        { kind: swiftFlanker, col: 4, row: 1 },
        { kind: sigKind, col: 2, row: sigRow, actionCd: sigActionCd },
        { kind: 'orc_shield', col: 3, row: 2 },
        { kind: eliteSniper, col: 0, row: 0, actionCd: 1 },
        { kind: realmSupport, col: 5, row: 0, actionCd: 2 },
      );
      break;
    case 13: // 14. Iron Wall Citadel
      specs.push(
        { kind: 'orc_shield', col: 1, row: 2 },
        { kind: heavyVanguard, col: 2, row: 2 },
        { kind: 'orc_shield', col: 4, row: 2 },
        { kind: sigKind, col: 5, row: sigRow, actionCd: sigActionCd },
        { kind: 'archer', col: 3, row: 0, actionCd: 1 },
      );
      break;
    case 14: // 15. Frost & Shadow Backline
      specs.push(
        { kind: eliteSniper, col: 1, row: 0, actionCd: 1 },
        { kind: 'necromancer', col: 3, row: 0, actionCd: 2 },
        { kind: realmSupport, col: 5, row: 0, actionCd: 2 },
        { kind: sigKind, col: 0, row: sigRow, actionCd: sigActionCd },
        { kind: 'orc_shield', col: 2, row: 2 },
        { kind: 'fire_bat', col: 4, row: 1 },
      );
      break;
    case 15: // 16. Split Column Crossway
      specs.push(
        { kind: heavyVanguard, col: 1, row: 2 },
        { kind: 'slime', col: 1, row: 1 },
        { kind: sigKind, col: 4, row: sigRow, actionCd: sigActionCd },
        { kind: 'fire_bat', col: 4, row: 1 },
        { kind: 'archer', col: 0, row: 0, actionCd: 1 },
        { kind: eliteSniper, col: 5, row: 0, actionCd: 2 },
      );
      break;
    case 16: // 17. Spearhead Vanguard
      specs.push(
        { kind: sigKind, col: 2, row: sigRow, actionCd: sigActionCd },
        { kind: 'orc_shield', col: 3, row: 2 },
        { kind: 'slime', col: 1, row: 1 },
        { kind: 'slime', col: 4, row: 1 },
        { kind: 'archer', col: 0, row: 0, actionCd: 2 },
        { kind: eliteSniper, col: 5, row: 0, actionCd: 1 },
      );
      break;
    case 17: // 18. Healer Twin Guard
      specs.push(
        { kind: realmSupport, col: 2, row: 0, actionCd: 1 },
        { kind: 'shaman', col: 4, row: 0, actionCd: 2 },
        { kind: 'orc_shield', col: 1, row: 2 },
        { kind: sigKind, col: 3, row: sigRow, actionCd: sigActionCd },
        { kind: swiftFlanker, col: 5, row: 1 },
      );
      break;
    case 18: // 19. Checkerboard Skirmishers
      specs.push(
        { kind: 'slime', col: 0, row: 2 },
        { kind: 'fire_bat', col: 2, row: 2 },
        { kind: swiftFlanker, col: 4, row: 2 },
        { kind: sigKind, col: 1, row: sigRow, actionCd: sigActionCd },
        { kind: 'archer', col: 3, row: 0, actionCd: 1 },
        { kind: eliteSniper, col: 5, row: 0, actionCd: 2 },
      );
      break;
    case 19: // 20. Siege Pocket Formation
      specs.push(
        { kind: heavyVanguard, col: 3, row: 2 },
        { kind: 'orc_shield', col: 4, row: 2 },
        { kind: sigKind, col: 1, row: sigRow, actionCd: sigActionCd },
        { kind: 'necromancer', col: 2, row: 0, actionCd: 2 },
        { kind: 'fire_bat', col: 0, row: 1 },
        { kind: 'archer', col: 5, row: 0, actionCd: 1 },
      );
      break;
    case 20: // 21. Outer Rim Encircling
      specs.push(
        { kind: heavyVanguard, col: 0, row: 2 },
        { kind: sigKind, col: 5, row: sigRow, actionCd: sigActionCd },
        { kind: swiftFlanker, col: 1, row: 1 },
        { kind: 'fire_bat', col: 4, row: 1 },
        { kind: eliteSniper, col: 2, row: 0, actionCd: 1 },
        { kind: realmSupport, col: 3, row: 0, actionCd: 2 },
      );
      break;
    case 21: // 22. Arcane Battery Line
      specs.push(
        { kind: 'archer', col: 1, row: 0, actionCd: 1 },
        { kind: eliteSniper, col: 2, row: 0, actionCd: 2 },
        { kind: 'archer', col: 4, row: 0, actionCd: 2 },
        { kind: 'orc_shield', col: 0, row: 2 },
        { kind: sigKind, col: 3, row: sigRow, actionCd: sigActionCd },
        { kind: 'fire_bat', col: 5, row: 2 },
      );
      break;
    case 22: // 23. Dual Gargoyle Gate
      specs.push(
        { kind: heavyVanguard, col: 1, row: 2 },
        { kind: heavyVanguard, col: 4, row: 2 },
        { kind: sigKind, col: 2, row: sigRow, actionCd: sigActionCd },
        { kind: 'fire_bat', col: 3, row: 1 },
        { kind: realmSupport, col: 0, row: 0, actionCd: 2 },
        { kind: eliteSniper, col: 5, row: 0, actionCd: 1 },
      );
      break;
    case 23: // 24. Royal Realm Escort
    default:
      specs.push(
        { kind: sigKind, col: 2, row: sigRow, actionCd: sigActionCd },
        { kind: sigKind, col: 4, row: sigRow, actionCd: sigActionCd },
        { kind: 'orc_shield', col: 1, row: 2 },
        { kind: swiftFlanker, col: 0, row: 1 },
        { kind: eliteSniper, col: 3, row: 0, actionCd: 1 },
        { kind: realmSupport, col: 5, row: 0, actionCd: 2 },
      );
      break;
  }

  const themeId = isEndless ? getEndlessWaveThemeForFloor(wave) : chapter.waveThemeId;
  if (themeId && themeId !== 'none') {
    applyChapterWaveTheme(specs, themeId, {
      chId,
      wave,
      sigKind,
      heavyVanguard,
      eliteSniper,
      realmSupport,
    });
  }

  const shouldSpawnMimic =
    state.modifierId === 'treasure_trove'
      ? wave % 3 === 0
      : (isEndless && wave % 4 === 0) ||
        (state.mode === 'campaign' &&
          wave < state.maxWaves &&
          (wave === 4 || wave === 9 || wave === 13));
  if (shouldSpawnMimic) {
    specs.push({ kind: 'mimic_chest', col: (wave * 2 + 1) % BOARD.cols, row: 0 });
  }

  return specs;
}

export function buildWaveBlueprint(
  state: CombatRunState,
  wave: number,
  chapter: ChapterConfig,
): WaveSpawnSpec[] {
  return buildDynamicWaveBlueprint(state, wave, chapter);
}

/**
 * v6.1 difficulty reshape: enemies are tankier (waves take 2–3 volleys instead of being one-shot)
 * but hit softer per attack, so pressure builds up gradually and readably instead of
 * "trivial, trivial, suddenly dead". Piecewise-linear by chapter.
 */
const ENEMY_HP_SCALE_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [1, 0.68],
  [2, 0.86],
  [3, 0.78],
  [4, 0.96],
  // Base anchors sit below the 5th/10th campaign Boss milestone boost so normal chapters ramp smoothly
  // while every 5th (💀守关首领) and 10th (👑终章首领) chapter delivers a clear difficulty step-up.
  [5, 0.98],
  [6, 1.14],
  [8, 1.13],
  [10, 1.12],
  [15, 1.24],
  [20, 0.98],
  [25, 0.8],
  [30, 0.84],
  [35, 0.82],
  [40, 0.82],
  [50, 0.71],
  [53, 0.75],
  [60, 0.72],
  [65, 0.66],
  [66, 0.78],
  [70, 0.72],
  [74, 0.73],
  [75, 0.63],
  [90, 0.6],
  [100, 0.54],
];
// Derived so a typical enemy hit is the same share of the expected hero HP as in Ch.2 (no one-shots
// mid-game); challenge comes from tankier enemies and sustained attrition instead.
const ENEMY_ATK_SCALE_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [1, 0.72],
  [2, 0.74],
  [3, 0.65],
  [4, 0.69],
  [5, 0.64],
  [6, 0.65],
  [8, 0.66],
  [10, 0.58],
  [12, 0.63],
  [15, 0.68],
  [20, 0.58],
  [25, 0.56],
  [30, 0.56],
  [35, 0.58],
  [40, 0.62],
  [50, 0.59],
  [53, 0.64],
  [60, 0.7],
  [65, 0.72],
  [66, 0.8],
  [70, 0.78],
  [74, 0.82],
  [75, 0.76],
  [85, 0.79],
  [90, 0.77],
  [100, 0.73],
];

/** v7.2: campaign enemy boost from Ch.15 on (ramped in over Ch.12–15). */
const LATE_ENEMY_HP_BOOST = 1.32;
const LATE_ENEMY_ATK_BOOST = 1.12;
/** v7.2: endgame boost (ramped over Ch.45–75) answering the T4+/S-relic bonus affix slot. */
const ENDGAME_ENEMY_HP_BOOST = 1.2;
/** v7.2: endgame enemy ATK (same ramp) answering the collection bonus. */
const ENDGAME_ENEMY_ATK_BOOST = 1.18;

export type CampaignBossMilestoneTier = 'normal' | 'mid_boss' | 'realm_finale';

export interface CampaignBossMilestoneBoost {
  tier: CampaignBossMilestoneTier;
  waveHpMult: number;
  waveAtkMult: number;
  bossHpMult: number;
  bossBreakMult: number;
}

/**
 * Every 5th campaign chapter (💀12波守关首领) and every 10th campaign chapter (👑15波终章首领)
 * receives a dedicated Boss-chapter difficulty step-up so milestone Boss chapters genuinely feel
 * tougher than adjacent normal chapters (compensating for longer wave counts, extra workshop & relic).
 */
export function getCampaignBossMilestoneBoost(
  chapterId: number,
  isCampaign = true,
): CampaignBossMilestoneBoost {
  const ch = Math.max(1, Math.floor(chapterId));
  if (!isCampaign || ch < 5) {
    return { tier: 'normal', waveHpMult: 1, waveAtkMult: 1, bossHpMult: 1, bossBreakMult: 1 };
  }
  if (ch % 10 === 0) {
    return {
      tier: 'realm_finale',
      waveHpMult: 1.22,
      waveAtkMult: 1.13,
      bossHpMult: 1.26,
      bossBreakMult: 1.25,
    };
  }
  if (ch % 5 === 0) {
    return {
      tier: 'mid_boss',
      waveHpMult: 1.12,
      waveAtkMult: 1.07,
      bossHpMult: 1.16,
      bossBreakMult: 1.15,
    };
  }
  return { tier: 'normal', waveHpMult: 1, waveAtkMult: 1, bossHpMult: 1, bossBreakMult: 1 };
}

function samplePiecewise(anchors: ReadonlyArray<readonly [number, number]>, x: number): number {
  if (x <= anchors[0]![0]) return anchors[0]![1];
  for (let i = 0; i < anchors.length - 1; i += 1) {
    const [x0, y0] = anchors[i]!;
    const [x1, y1] = anchors[i + 1]!;
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / Math.max(1e-6, x1 - x0);
  }
  return anchors[anchors.length - 1]![1];
}

export function getEnemyDifficultyScales(
  chapterId: number,
  isEndless = false,
  isCampaign = !isEndless,
): { hp: number; atk: number } {
  // Endless tower scales by floor in getEffectiveChapterConfig; these anchors are per-chapter
  // corrections for the campaign curve, so endless uses the neutral Ch.2 correction on purpose.
  const ch = Math.max(1, chapterId);
  // v7.2: ★5 mages / pets / relics were buffed so rarity matters; mid/late campaign enemies get
  // matching extra toughness on the enemy side (never by trimming player stats)
  const lateRamp = isEndless ? 0 : Math.max(0, Math.min(1, (ch - 12) / 3));
  const endRamp = isEndless ? 0 : Math.max(0, Math.min(1, (ch - 45) / 30));
  const milestone = getCampaignBossMilestoneBoost(ch, isCampaign && !isEndless);
  return {
    hp:
      samplePiecewise(ENEMY_HP_SCALE_ANCHORS, isEndless ? Math.max(2, ch) : ch) *
      (1 + (LATE_ENEMY_HP_BOOST - 1) * lateRamp) *
      (1 + (ENDGAME_ENEMY_HP_BOOST - 1) * endRamp) *
      milestone.waveHpMult,
    atk:
      samplePiecewise(ENEMY_ATK_SCALE_ANCHORS, isEndless ? Math.max(2, ch) : ch) *
      (1 + (LATE_ENEMY_ATK_BOOST - 1) * lateRamp) *
      (1 + (ENDGAME_ENEMY_ATK_BOOST - 1) * Math.min(1, endRamp * 1.5)) *
      milestone.waveAtkMult,
  };
}

export function computeMonsterStats(
  spec: WaveSpawnSpec,
  wave: number,
  chapter: ChapterConfig,
  isEndless = false,
  isCampaign = !isEndless,
): { maxHp: number; atk: number; actionPeriod: number; defaultActionCd: number } {
  const raw = computeMonsterStatsBase(spec, wave, chapter, isEndless);
  const scales = getEnemyDifficultyScales(chapter.id, isEndless, isCampaign);
  const milestone = getCampaignBossMilestoneBoost(chapter.id, isCampaign && !isEndless);
  const bossEntityHpMult = spec.isBoss || spec.isMiniBoss ? milestone.bossHpMult : 1;
  const curse = isEndless ? summarizeEndlessCurses(wave) : null;
  return {
    ...raw,
    maxHp: Math.max(1, Math.round(raw.maxHp * scales.hp * bossEntityHpMult * (curse?.hpMult ?? 1))),
    atk: Math.max(1, Math.round(raw.atk * scales.atk * (curse?.atkMult ?? 1))),
  };
}

function computeMonsterStatsBase(
  spec: WaveSpawnSpec,
  wave: number,
  chapter: ChapterConfig,
  isEndless = false,
): { maxHp: number; atk: number; actionPeriod: number; defaultActionCd: number } {
  const isCh1Prologue = !isEndless && chapter.id === 1;
  const ch1HpScale = isCh1Prologue ? 2.16 : 1;
  const ch1AtkScale = isCh1Prologue ? 1.86 : 1;
  const effAtkMult = chapter.atkMult * ch1AtkScale;
  const unitAtk = BASELINE_HERO_ATK * chapter.hpMult * ch1HpScale;
  const waveScale = isEndless
    ? 1
    : chapter.id === 1
      ? 1 + (Math.max(1, wave) - 1) * 0.08
      : 1 +
        (Math.max(1, wave) - 1) * 0.085 +
        Math.min(1.35, Math.pow(Math.max(0, wave - 4), 1.15) * 0.042);
  const bossWaveFactor = isCh1Prologue ? 1 : 1 + Math.max(1, wave) * 0.045;

  if (spec.isBoss) {
    // v7.0: Pure starter has 5 normal balls & no pet, and Boss acts every turn -> 102x keeps W10 tense yet 100% clearable by skilled play
    const bossHpMult = isCh1Prologue ? 102 : 125 * bossWaveFactor;
    return {
      maxHp: Math.round(bossHpMult * unitAtk),
      atk: Math.round(BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.34 : 0.36) * effAtkMult),
      actionPeriod: 2,
      defaultActionCd: 2,
    };
  }
  if (spec.isMiniBoss) {
    return {
      maxHp: Math.round(52 * unitAtk * bossWaveFactor),
      atk: Math.round(BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.28 : 0.3) * effAtkMult),
      actionPeriod: 2,
      defaultActionCd: 2,
    };
  }

  switch (spec.kind) {
    case 'slime':
      return {
        maxHp: Math.round(2.9 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.24 : 0.26) * effAtkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'fire_bat':
      return {
        maxHp: Math.round(2.6 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.38 : 0.4) * effAtkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'orc_shield':
      return {
        maxHp: Math.round(8.5 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.32 : 0.34) * effAtkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'archer':
      return {
        maxHp: Math.round(3.8 * unitAtk * waveScale),
        atk: Math.round(
          BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.12 : 0.135) * effAtkMult,
        ),
        actionPeriod: 2,
        defaultActionCd: 1,
      };
    case 'necromancer':
      return {
        maxHp: Math.round(3.8 * unitAtk * waveScale),
        atk: Math.round(
          BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.14 : 0.16) * effAtkMult,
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
          BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.125 : 0.145) * effAtkMult,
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
        atk: Math.round(BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.3 : 0.32) * effAtkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'void_assassin':
      return {
        maxHp: Math.round(4.0 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.3 : 0.32) * effAtkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'jailer_warden':
      return {
        maxHp: Math.round(6.8 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * 0.31 * effAtkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'frost_revenant':
      return {
        maxHp: Math.round(6.2 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * 0.3 * effAtkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'magma_beetle':
      return {
        maxHp: Math.round(4.5 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * 0.34 * effAtkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'thorn_treant':
      return {
        maxHp: Math.round(7.0 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * 0.3 * effAtkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'blood_cultist':
      return {
        maxHp: Math.round(4.2 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * 0.145 * effAtkMult),
        actionPeriod: 2,
        defaultActionCd: 1,
      };
    case 'astral_sentinel':
      return {
        maxHp: Math.round(6.0 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * 0.31 * effAtkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'tide_siren':
      return {
        maxHp: Math.round(4.4 * unitAtk * waveScale),
        atk: 0,
        actionPeriod: 2,
        defaultActionCd: 2,
      };
    case 'sand_scarab':
      return {
        maxHp: Math.round(4.4 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * 0.29 * effAtkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'clockwork_automaton':
      return {
        maxHp: Math.round(6.4 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * 0.32 * effAtkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'void_reaver':
      return {
        maxHp: Math.round(5.4 * unitAtk * waveScale),
        atk: Math.round(BASELINE_HERO_MAX_HP * 0.34 * effAtkMult),
        actionPeriod: 0,
        defaultActionCd: 0,
      };
    case 'boss_minotaur':
    case 'boss_dragon':
    case 'boss_lich':
    case 'boss_golem':
    case 'boss_pharaoh': {
      const bossHpMult = isCh1Prologue ? 148 : 125 * bossWaveFactor;
      return {
        maxHp: Math.round(bossHpMult * unitAtk),
        atk: Math.round(BASELINE_HERO_MAX_HP * (isCh1Prologue ? 0.34 : 0.36) * effAtkMult),
        actionPeriod: 2,
        defaultActionCd: 1,
      };
    }
  }
}

export function createMonsterFromSpec(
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
        (!isPassThroughProp(p.kind) || p.kind === 'portal_in' || p.kind === 'portal_out') &&
        rectsOverlap(cell.col, cell.row, gridW, gridH, p.col, p.row, 1, 1),
    );
    for (const p of overlapped) {
      removePropWithLinkedPartner(state, p.id);
    }
  }

  const counters = getCounters(state);
  const seq = counters.nextMonsterSeq++;
  const isCampaign = state.mode === 'campaign';
  const stats = computeMonsterStats(spec, wave, chapter, state.mode === 'endless_tower', isCampaign);
  const isElite = Boolean(spec.isElite);
  const finalMaxHp = isElite ? Math.round(stats.maxHp * 1.45) : stats.maxHp;
  const finalAtk = isElite ? Math.round(stats.atk * 1.18) : stats.atk;
  const actionCd = isBoss || isMiniBoss ? 1 : (spec.actionCd ?? stats.defaultActionCd);
  const affixes = spec.affixes && spec.affixes.length > 0 ? [...spec.affixes] : undefined;

  const breakAnchorChapter =
    state.mode === 'daily_bounty'
      ? Math.max(1, state.dailyBountyChapterAnchor ?? state.chapterId)
      : state.mode === 'endless_tower'
        ? Math.max(4, Math.ceil(wave / 2))
        : Math.max(1, state.chapterId);
  const milestone = getCampaignBossMilestoneBoost(chapter.id, isCampaign);
  const scaledBossBreakMax = Math.round(
    (100 + Math.floor(Math.max(0, breakAnchorChapter - 1) * 18)) * milestone.bossBreakMult,
  );
  const finalBreakMax = isMiniBoss
    ? Math.max(65, Math.round(scaledBossBreakMax * 0.65))
    : scaledBossBreakMax;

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
    hp: finalMaxHp,
    maxHp: finalMaxHp,
    atk: finalAtk,
    isRanged:
      spec.kind === 'archer' ||
      spec.kind === 'necromancer' ||
      spec.kind === 'frost_witch' ||
      spec.kind === 'blood_cultist',
    hasFrontShield: spec.kind === 'orc_shield',
    isHealer: spec.kind === 'shaman' || spec.kind === 'tide_siren',
    explodesOnDeath: spec.kind === 'fire_bat' || spec.kind === 'magma_beetle',
    stoneSkinActive: spec.kind === 'gargoyle' ? false : undefined,
    blinkReady: spec.kind === 'void_assassin' ? true : undefined,
    escapeTurnsLeft: spec.kind === 'mimic_chest' ? 3 : undefined,
    frostArmorActive: spec.kind === 'frost_revenant' ? true : undefined,
    phaseParityHits: spec.kind === 'astral_sentinel' ? 0 : undefined,
    voidEvadeReady: spec.kind === 'void_reaver' ? true : undefined,
    ...(isElite ? { isElite: true } : {}),
    ...(affixes ? { affixes } : {}),
    ...(affixes?.includes('aegis_shield') ? { divineShield: true } : {}),
    ...(isBoss || isMiniBoss
      ? {
          breakMax: finalBreakMax,
          breakGauge: finalBreakMax,
          bossStunnedTurns: 0,
          phase2Triggered: false,
        }
      : {}),
    actionCd,
    actionPeriod: stats.actionPeriod,
    // Boss opens with signature active skill on Turn 1 and telegraphs 3-col slam for Turn 2
    bossSlamCols: null,
    bossTurnCounter: 0,
    frozenTurns: 0,
    burnTurns: 0,
    burnTickDmg: 0,
    prevCol: cell.col,
    prevRow: marchDropIn ? Math.max(0, cell.row - 1) : cell.row,
    spawnStaggerIndex: staggerIdx,
  };
}

function spawnHandcraftedProps(state: CombatRunState, propSpecs: HandcraftedPropSpec[]): void {
  const byPairKey = new Map<string, { inProp?: BoardPropEntity; outProp?: BoardPropEntity }>();
  for (const pSpec of propSpecs) {
    if (state.props.some((existing) => existing.col === pSpec.col && existing.row === pSpec.row)) {
      continue;
    }
    let targetCol = pSpec.col;
    let targetRow = pSpec.row;
    const needsFreeOfMonsters =
      !isPassThroughProp(pSpec.kind) || pSpec.kind === 'portal_in' || pSpec.kind === 'portal_out';
    if (needsFreeOfMonsters && isCellOccupiedByMonster(state.monsters, targetCol, targetRow)) {
      let bestCell: { col: number; row: number } | null = null;
      let bestDistSq = Infinity;
      for (let r = 0; r <= BOARD.rows - 2; r += 1) {
        for (let c = 0; c < BOARD.cols; c += 1) {
          if (isCellOccupiedByMonster(state.monsters, c, r)) continue;
          if (state.props.some((existing) => existing.col === c && existing.row === r)) continue;
          const distSq = (c - pSpec.col) * (c - pSpec.col) + (r - pSpec.row) * (r - pSpec.row);
          if (
            distSq < bestDistSq ||
            (distSq === bestDistSq &&
              Math.abs(r - pSpec.row) < Math.abs((bestCell?.row ?? 99) - pSpec.row))
          ) {
            bestDistSq = distSq;
            bestCell = { col: c, row: r };
          }
        }
      }
      if (!bestCell) {
        continue;
      }
      targetCol = bestCell.col;
      targetRow = bestCell.row;
    }
    const prop = createPropEntity(
      state,
      pSpec.kind,
      targetCol,
      targetRow,
      undefined,
      pSpec.turnsLeft,
    );
    state.props.push(prop);
    if (pSpec.pairKey) {
      const entry = byPairKey.get(pSpec.pairKey) ?? {};
      if (pSpec.kind === 'portal_in') entry.inProp = prop;
      if (pSpec.kind === 'portal_out') entry.outProp = prop;
      byPairKey.set(pSpec.pairKey, entry);
    }
  }
  for (const entry of byPairKey.values()) {
    if (entry.inProp && entry.outProp) {
      entry.inProp.linkedPropId = entry.outProp.id;
      entry.outProp.linkedPropId = entry.inProp.id;
    } else if (entry.inProp && !entry.outProp) {
      removePropWithLinkedPartner(state, entry.inProp.id);
    } else if (entry.outProp && !entry.inProp) {
      removePropWithLinkedPartner(state, entry.outProp.id);
    }
  }
}

function isArcaneWorkshopWave(state: CombatRunState, wave: number): boolean {
  if (state.mode === 'daily_bounty') {
    return wave === 3;
  }
  if (state.mode === 'endless_tower') {
    return wave >= 5 && (wave - 5) % 6 === 0;
  }
  if (state.chapterId < 2 || wave >= state.maxWaves) {
    return false;
  }
  if (state.maxWaves <= 6) {
    return wave === 4;
  }
  if (state.maxWaves <= 10) {
    return wave === 5;
  }
  if (state.maxWaves === 12) {
    return wave === 5 || wave === 9;
  }
  return wave === 5 || wave === 11;
}

export function spawnWave(state: CombatRunState, wave: number, marchDropIn: boolean): void {
  state.tacticalStepsLeft = getWaveTacticalSteps(
    state.activeMageId,
    state.extraWaveTacticalSteps ?? 0,
  );
  state.waveKillChargeCount = 0;
  if (state.mode === 'endless_tower') {
    state.modifierId = getEndlessModifierForFloor(wave);
  }
  const chapter = getEffectiveChapterConfig(state, wave);
  if (state.mode === 'endless_tower' || state.mode === 'daily_bounty') {
    state.realmId = chapter.realmId;
    state.boardBgPath = chapter.boardBgPath;
  }

  const handcrafted =
    state.mode === 'campaign'
      ? getHandcraftedWaveBlueprint(
          state.chapterId,
          chapter.stageIndexInRealm,
          chapter.realmId,
          wave,
          state.maxWaves,
          chapter.bossKind,
          chapter.bossName,
        )
      : null;

  if (handcrafted?.clearExistingProps) {
    state.props = [];
  }

  const blueprint: WaveSpawnSpec[] = handcrafted
    ? handcrafted.monsters
    : buildWaveBlueprint(state, wave, chapter);
  const isBossOrMiniWave = blueprint.some((s) => s.isBoss || s.isMiniBoss);
  if (
    isBossOrMiniWave ||
    wave === state.maxWaves ||
    (state.mode === 'endless_tower' && wave % 10 === 0)
  ) {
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

  // Promote one non-boss unit to elite from Ch.2 Wave 3+ or Endless Wave 2+ unless wave already defines one
  const isEndless = state.mode === 'endless_tower';
  const allowAdvancedSystems =
    isEndless || state.mode === 'daily_bounty' || state.chapterId >= 2;
  const hasColossalBoss = spawnedInWave.some((m) => m.isBoss);
  const hasMiniBoss = spawnedInWave.some((m) => m.isMiniBoss);
  const alreadyHasHandcraftedElite = spawnedInWave.some((m) => m.isElite);
  const eliteWaveEligible =
    (isEndless && wave >= 2) ||
    (state.mode === 'daily_bounty' && wave < state.maxWaves) ||
    (state.mode === 'campaign' &&
      state.chapterId >= 2 &&
      wave >= 3 &&
      (wave % 2 === 1 || hasMiniBoss));

  if (allowAdvancedSystems && eliteWaveEligible && !hasColossalBoss && !alreadyHasHandcraftedElite) {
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
        ? ['aegis_shield', 'split_brood', 'vampiric', 'warded', 'phalanx']
        : elite.isMiniBoss
          ? ['aegis_shield', 'berserk', 'vampiric', 'iron_hide', 'warded', 'mana_drain']
          : ['aegis_shield', 'berserk', 'split_brood', 'vampiric', 'iron_hide', 'warded', 'phalanx', 'mana_drain'];
      // v7.2: the newer affixes join from Ch.4 (and endless floor 8) so early elites stay readable
      if ((!isEndless && state.chapterId < 4) || (isEndless && wave < 8)) {
        for (const late of ['iron_hide', 'warded', 'phalanx', 'mana_drain'] as EliteAffixId[]) {
          const i = affixPool.indexOf(late);
          if (i !== -1) affixPool.splice(i, 1);
        }
      }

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

  // ice_dragon Lv.10+ freezes the frontmost enemy and applies superconduct at wave start in Ch.2+ / Endless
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
      if (!frontmost.affixes?.includes('warded')) {
        if (frontmost.frostArmorActive) {
          frontmost.frostArmorActive = false;
        } else {
          frontmost.frozenTurns = Math.max(frontmost.frozenTurns, 1);
          if (frontmost.isBoss || frontmost.isMiniBoss) {
            frontmost.bossFreezeResistTurns = 2;
          } else if (frontmost.isElite) {
            frontmost.bossFreezeResistTurns = 1;
          }
          const fc = gridCellCenter(frontmost.col, frontmost.row, frontmost.gridW, frontmost.gridH);
          state.events.push({
            type: 'monster_frozen',
            monsterId: frontmost.id,
            x: fc.x,
            y: fc.y,
          });
        }
      }
      frontmost.superconductTurns = Math.max(frontmost.superconductTurns ?? 0, 2);
    }
  }

  // Schedule deterministic arcane workshop events for compressed wave counts, Daily Bounty W3, and Endless
  if (allowAdvancedSystems && isArcaneWorkshopWave(state, wave)) {
    state.pendingArcaneEvent = buildDeterministicArcaneEvent(state, wave);
  }

  if (handcrafted) {
    spawnHandcraftedProps(state, handcrafted.props);
  } else {
    spawnWaveProps(state, wave);
  }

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

export function advanceWaveWithHeal(state: CombatRunState): void {
  state.wave += 1;

  let healedAmt = 0;
  let shieldGained = 0;
  let netShieldGained = 0;

  // v7.2: relic_hunger_blade (cursed) — every new wave costs 8% max HP before wave heal, never lethal
  if (hasRunRelic(state, 'relic_hunger_blade') && state.heroHp > 0) {
    if (state.heroHp > 1) {
      state.heroHp = Math.max(1, state.heroHp - Math.round(state.heroMaxHp * 0.08));
    }
    checkAndTriggerSecondWind(state);
  }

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
    const prevShield = state.heroShield;
    state.heroShield = Math.min(
      Math.floor(state.heroMaxHp * MAX_SHIELD_RATIO),
      state.heroShield + shieldGained,
    );
    netShieldGained = Math.max(0, state.heroShield - prevShield);
  }

  if (healedAmt > 0 || shieldGained > 0) {
    if ((healedAmt > 0 || netShieldGained > 0) && getSetCount(state, 'verdant_pact') >= 4) {
      state.verdantThornTurn = true;
    }
    state.events.push({
      type: 'hero_healed',
      amount: healedAmt,
      shieldGained,
    });
  }

  // shadow_trickster ★3 grants 1 evade charge (up to 3) every 3 waves
  if (state.activeMageId === 'shadow_trickster' && state.mageStars >= 3 && state.wave % 3 === 1) {
    // v7.1: never lowers charges already raised above 3 by the ultimate (cap 5)
    const prevEvade = state.evadeCharges ?? 0;
    state.evadeCharges = Math.max(prevEvade, Math.min(3, prevEvade + 1));
  }

  spawnWave(state, state.wave, true);
}

export function enterAimingPhase(state: CombatRunState): void {
  state.phase = 'aiming';
  state.phaseElapsedMs = 0;
  state.phaseDurationMs = 0;
  state.firstLandedBallX = null;
  state.flightElapsedMs = 0;
  state.speedScale = state.userSpeedScale ?? 1;
  state.combo = 0;
  state.arcaneStormTriggeredThisTurn = false;
  state.chainBloomUsedThisTurn = false;
  // v7.1: verdantThornTurn is no longer cleared here — heals/shields gained between volleys (wave
  // heal, clutch save) must empower the NEXT volley. It's consumed when the volley ends.
  state.windwalkerStepCritPrimed = false;

  for (const p of state.props) {
    p.triggersThisTurn = 0;
  }

  for (const m of state.monsters) {
    if (m.hp > 0 && m.kind === 'void_assassin') {
      m.blinkReady = true;
    }
  }

  const skillTurnShieldRatio = state.turnShieldRatio ?? (state.hasTurnShield ? 0.12 : 0);
  const warderTurnShieldRatio = state.activeMageId === 'storm_warder' ? 0.18 : 0;
  const pyroTurnShieldRatio =
    state.activeMageId === 'ember_pyromancer' &&
    state.monsters.some((m) => m.hp > 0 && m.burnTurns > 0)
      ? 0.08
      : 0;
  const dragonscaleTurnShieldRatio = hasRelicGear(state, 'relic_robe_dragonscale') ? 0.12 : 0;
  // Per-turn refill stacks from several sources; clamp so it can't refill most of an HP bar every turn
  const totalTurnShieldRatio = Math.min(
    MAX_TURN_SHIELD_REFILL_RATIO,
    skillTurnShieldRatio + warderTurnShieldRatio + pyroTurnShieldRatio + dragonscaleTurnShieldRatio,
  );
  if (totalTurnShieldRatio > 0 && state.heroHp > 0) {
    const shieldAmt = Math.round(state.heroMaxHp * totalTurnShieldRatio);
    if (shieldAmt > 0) {
      const prevShield = state.heroShield;
      state.heroShield = Math.max(state.heroShield, shieldAmt);
      const gained = Math.max(0, state.heroShield - prevShield);
      if (gained > 0 && getSetCount(state, 'verdant_pact') >= 4) {
        state.verdantThornTurn = true;
      }
      if (gained > 0 || state.hasTurnShield) {
        state.events.push({
          type: 'hero_healed',
          amount: 0,
          shieldGained: gained > 0 ? gained : shieldAmt,
        });
      }
    }
  }

  if (state.wave >= state.maxWaves && state.monsters.length === 0 && state.heroHp > 0) {
    enterBossDeathClimax(state);
    return;
  }
  if (state.monsters.length === 0 && state.wave < state.maxWaves) {
    advanceWaveWithHeal(state);
  }
}

import {
  type ChapterConfig,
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
import {
  BASELINE_HERO_ATK,
  BASELINE_HERO_MAX_HP,
  MAX_ACTIVE_PROPS,
  type WaveSpawnSpec,
  buildDeterministicArcaneEvent,
  computeBossSlamColumns,
  enterBossDeathClimax,
  findSpawnCell,
  forceClearBossFootprint,
  getCounters,
  getEffectiveChapterConfig,
  hasRunRelic,
  isCellOccupiedByMonster,
  isPassThroughProp,
  nextRandom,
  pureHash,
  rectsOverlap,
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
    (state.mode === 'endless_tower' || state.chapterId >= 2 || wave >= 3)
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
    state.chapterId >= 3 ||
    (state.mode === 'campaign' && state.chapterId === 2 && wave >= 2);
  if (!allowProps) {
    return;
  }
  if (state.props.length >= MAX_ACTIVE_PROPS) {
    return;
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
  if (maxWaves <= 25) return wave === 12;
  return wave === 12 || wave === 20;
}

export function buildDynamicWaveBlueprint(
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

  const pattern = (wave + chId) % 8;
  const specs: WaveSpawnSpec[] = [];

  switch (pattern) {
    case 0:
      specs.push(
        { kind: sigKind, col: 1, row: sigRow, actionCd: sigActionCd },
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
        { kind: sigKind, col: 3, row: sigRow, actionCd: sigActionCd },
        { kind: chId >= 2 ? 'void_assassin' : 'slime', col: 0, row: 1 },
        { kind: 'archer', col: 5, row: 0, actionCd: 1 },
        { kind: 'frost_witch', col: 1, row: 0, actionCd: 2 },
        { kind: 'fire_bat', col: 4, row: 1 },
      );
      break;
    case 2:
      specs.push(
        { kind: 'orc_shield', col: 1, row: 2 },
        { kind: sigKind, col: 4, row: sigRow, actionCd: sigActionCd },
        { kind: 'shaman', col: 2, row: 0, actionCd: 1 },
        { kind: chId >= 2 ? 'frost_witch' : 'archer', col: 5, row: 0, actionCd: 2 },
        { kind: 'void_assassin', col: 0, row: 1 },
      );
      break;
    case 3:
      specs.push(
        { kind: 'necromancer', col: 1, row: 0, actionCd: 1 },
        { kind: sigKind, col: 3, row: sigRow, actionCd: sigActionCd },
        { kind: 'orc_shield', col: 1, row: 2 },
        { kind: 'archer', col: 4, row: 0, actionCd: 2 },
        { kind: 'fire_bat', col: 2, row: 1 },
        { kind: 'fire_bat', col: 5, row: 1 },
      );
      break;
    case 4:
      specs.push(
        { kind: chId >= 2 ? 'gargoyle' : 'orc_shield', col: 2, row: 2 },
        { kind: sigKind, col: 3, row: sigRow, actionCd: sigActionCd },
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
        { kind: sigKind, col: 3, row: sigRow, actionCd: sigActionCd },
        { kind: chId >= 3 ? 'void_assassin' : 'fire_bat', col: 5, row: 1 },
      );
      break;
    case 6:
      specs.push(
        { kind: sigKind, col: 0, row: sigRow, actionCd: sigActionCd },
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
        { kind: sigKind, col: 4, row: sigRow, actionCd: sigActionCd },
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

export function buildWaveBlueprint(
  state: CombatRunState,
  wave: number,
  chapter: ChapterConfig,
): WaveSpawnSpec[] {
  if (state.mode === 'campaign' && state.chapterId === 1) {
    return buildChapter1Blueprint(wave, chapter);
  }
  return buildDynamicWaveBlueprint(state, wave, chapter);
}

export function computeMonsterStats(
  spec: WaveSpawnSpec,
  wave: number,
  chapter: ChapterConfig,
  isEndless = false,
): { maxHp: number; atk: number; actionPeriod: number; defaultActionCd: number } {
  const isCh1Prologue = !isEndless && chapter.id === 1;
  const ch1HpScale = isCh1Prologue ? 1.94 : 1;
  const ch1AtkScale = isCh1Prologue ? 1.78 : 1;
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
    const bossHpMult = isCh1Prologue ? 148 : 125 * bossWaveFactor;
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
        defaultActionCd: 2,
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
  const stats = computeMonsterStats(spec, wave, chapter, state.mode === 'endless_tower');
  const isElite = Boolean(spec.isElite);
  const finalMaxHp = isElite ? Math.round(stats.maxHp * 1.45) : stats.maxHp;
  const finalAtk = isElite ? Math.round(stats.atk * 1.18) : stats.atk;
  const actionCd = spec.actionCd ?? stats.defaultActionCd;
  const affixes = spec.affixes && spec.affixes.length > 0 ? [...spec.affixes] : undefined;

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

function spawnHandcraftedProps(state: CombatRunState, propSpecs: HandcraftedPropSpec[]): void {
  const byPairKey = new Map<string, { inProp?: BoardPropEntity; outProp?: BoardPropEntity }>();
  for (const pSpec of propSpecs) {
    if (state.props.some((existing) => existing.col === pSpec.col && existing.row === pSpec.row)) {
      continue;
    }
    const prop = createPropEntity(
      state,
      pSpec.kind,
      pSpec.col,
      pSpec.row,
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
    }
  }
}

export function spawnWave(state: CombatRunState, wave: number, marchDropIn: boolean): void {
  const chapter = getEffectiveChapterConfig(state, wave);
  if (state.mode === 'endless_tower') {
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
  const allowAdvancedSystems = isEndless || state.chapterId >= 2;
  const hasColossalBoss = spawnedInWave.some((m) => m.isBoss);
  const hasMiniBoss = spawnedInWave.some((m) => m.isMiniBoss);
  const alreadyHasHandcraftedElite = spawnedInWave.some((m) => m.isElite);
  const eliteWaveEligible =
    (isEndless && wave >= 2 && (wave % 2 === 0 || wave % 2 === 1)) ||
    (!isEndless && state.chapterId >= 2 && wave >= 3 && (wave % 2 === 1 || hasMiniBoss));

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
      if (frontmost.frostArmorActive) {
        frontmost.frostArmorActive = false;
      } else {
        frontmost.frozenTurns = Math.max(frontmost.frozenTurns, 1);
        const fc = gridCellCenter(frontmost.col, frontmost.row, frontmost.gridW, frontmost.gridH);
        state.events.push({
          type: 'monster_frozen',
          monsterId: frontmost.id,
          x: fc.x,
          y: fc.y,
        });
      }
      frontmost.superconductTurns = Math.max(frontmost.superconductTurns ?? 0, 2);
    }
  }

  // Schedule deterministic arcane workshop events at Waves 6 / 13 (and every 7 waves after 13 in Endless)
  if (
    allowAdvancedSystems &&
    wave < state.maxWaves &&
    (wave === 6 || wave === 13 || (isEndless && wave > 13 && wave % 7 === 6))
  ) {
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

  // shadow_trickster ★3 grants 1 evade charge (up to 4) every 3 waves
  if (state.activeMageId === 'shadow_trickster' && state.mageStars >= 3 && state.wave % 3 === 1) {
    state.evadeCharges = Math.min(4, (state.evadeCharges ?? 0) + 1);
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

  for (const p of state.props) {
    p.triggersThisTurn = 0;
  }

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

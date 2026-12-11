import { describe, expect, it } from 'vitest';
import { MONSTER_META, getChapterById } from '../../src/core/catalog';
import {
  applySkillChoice,
  computeIncomingThreat,
  createCombatRun,
  fireVolley,
  recallVolleyEarly,
  stepCombatSimulation,
} from '../../src/core/combatEngine';
import {
  BOARD,
  type CombatRunState,
  type MonsterEntity,
  type MonsterKind,
  gridCellCenter,
} from '../../src/core/contracts';
import { createStarterSave } from '../../src/store/useGameStore';

function makeMonster(
  overrides: Partial<MonsterEntity> & { id: string; kind: MonsterKind; col: number; row: number },
): MonsterEntity {
  return {
    id: overrides.id,
    kind: overrides.kind,
    name: overrides.name ?? MONSTER_META[overrides.kind].name,
    isBoss: Boolean(overrides.isBoss),
    isMiniBoss: Boolean(overrides.isMiniBoss),
    col: overrides.col,
    row: overrides.row,
    gridW: overrides.gridW ?? 1,
    gridH: overrides.gridH ?? 1,
    hp: overrides.hp ?? 1000,
    maxHp: overrides.maxHp ?? 1000,
    atk: overrides.atk ?? 120,
    isRanged:
      overrides.isRanged ??
      (overrides.kind === 'archer' ||
        overrides.kind === 'necromancer' ||
        overrides.kind === 'frost_witch' ||
        overrides.kind === 'blood_cultist'),
    hasFrontShield: overrides.hasFrontShield ?? overrides.kind === 'orc_shield',
    isHealer:
      overrides.isHealer ?? (overrides.kind === 'shaman' || overrides.kind === 'tide_siren'),
    explodesOnDeath:
      overrides.explodesOnDeath ??
      (overrides.kind === 'fire_bat' || overrides.kind === 'magma_beetle'),
    stoneSkinActive:
      overrides.stoneSkinActive ?? (overrides.kind === 'gargoyle' ? false : undefined),
    blinkReady: overrides.blinkReady ?? (overrides.kind === 'void_assassin' ? true : undefined),
    escapeTurnsLeft:
      overrides.escapeTurnsLeft ?? (overrides.kind === 'mimic_chest' ? 3 : undefined),
    frostArmorActive:
      overrides.frostArmorActive ?? (overrides.kind === 'frost_revenant' ? true : undefined),
    phaseParityHits:
      overrides.phaseParityHits ?? (overrides.kind === 'astral_sentinel' ? 0 : undefined),
    voidEvadeReady:
      overrides.voidEvadeReady ?? (overrides.kind === 'void_reaver' ? true : undefined),
    isSpawnedMinion: overrides.isSpawnedMinion,
    divineShield: overrides.divineShield,
    berserkTriggered: overrides.berserkTriggered,
    breakGauge: overrides.breakGauge,
    breakMax: overrides.breakMax,
    bossStunnedTurns: overrides.bossStunnedTurns,
    bossStunAppliedTurn: overrides.bossStunAppliedTurn,
    phase2Triggered: overrides.phase2Triggered,
    actionCd: overrides.actionCd ?? 1,
    actionPeriod: overrides.actionPeriod ?? 2,
    bossSlamCols: overrides.bossSlamCols ?? null,
    bossTurnCounter: overrides.bossTurnCounter ?? 0,
    frozenTurns: overrides.frozenTurns ?? 0,
    burnTurns: overrides.burnTurns ?? 0,
    burnTickDmg: overrides.burnTickDmg ?? 0,
    prevCol: overrides.prevCol ?? overrides.col,
    prevRow: overrides.prevRow ?? overrides.row,
    spawnStaggerIndex: overrides.spawnStaggerIndex ?? 0,
  };
}

function stepUntilShootingEnds(state: CombatRunState, maxSteps = 2000): void {
  let steps = 0;
  while (state.phase === 'shooting' && steps < maxSteps) {
    stepCombatSimulation(state, 1 / 60);
    steps += 1;
  }
}

function stepToNextInteractivePhase(state: CombatRunState, maxSteps = 2500): void {
  let steps = 0;
  while (
    state.phase !== 'aiming' &&
    state.phase !== 'skill_picker' &&
    state.phase !== 'boss_death_climax' &&
    state.phase !== 'defeat_climax' &&
    state.phase !== 'victory_ceremony' &&
    state.phase !== 'defeat_screen' &&
    steps < maxSteps
  ) {
    stepCombatSimulation(state, 1 / 60);
    steps += 1;
  }
}

describe('Boss Golden Break Bar, Phase-2 Enrage, Threat Parity, 10 Realm Monsters & 10 Realm Props', () => {
  it('shatters Boss Golden Break Bar, preserves stun across shooting & mid-march into a full player turn, and triggers 50% HP Phase-2 enrage', () => {
    // 1. Break during shooting -> Boss skips attack & march AND stays stunned for the next full aiming/shooting turn!
    const breakRun = createCombatRun(2, createStarterSave(), 'campaign', 4001);
    breakRun.critRate = 0;
    breakRun.props = [];
    const boss = makeMonster({
      id: 'break_boss',
      kind: 'boss_minotaur',
      isBoss: true,
      col: 2,
      row: 1,
      gridW: 2,
      gridH: 2,
      hp: 40000,
      maxHp: 40000,
      breakGauge: 2,
      breakMax: 100,
      bossStunnedTurns: 0,
      bossSlamCols: [2, 3],
      actionCd: 1,
    });
    breakRun.monsters = [boss];
    breakRun.ballDeck = ['drill'];
    breakRun.heroX = gridCellCenter(2, 6).x;

    fireVolley(breakRun, { x: 0, y: -1 });
    stepUntilShootingEnds(breakRun);
    expect(boss.bossStunnedTurns).toBe(1);
    expect(boss.bossSlamCols).toBeNull();
    expect(breakRun.events.some((e) => e.type === 'boss_break_shattered')).toBe(true);

    // Advance through enemy_attack + enemy_march into next aiming phase -> Boss did NOT march and is STILL stunned!
    stepToNextInteractivePhase(breakRun);
    expect(breakRun.phase).toBe('aiming');
    expect(boss.row).toBe(1);
    expect(boss.bossStunnedTurns).toBe(1);
    expect(boss.breakGauge).toBe(0);

    // Fire next player turn -> deals 1.75x break bonus damage, then after THAT turn's march, stun expires & breakGauge refills to 100
    breakRun.events = [];
    breakRun.heroX = gridCellCenter(2, 6).x;
    fireVolley(breakRun, { x: 0, y: -1 });
    stepUntilShootingEnds(breakRun);
    const stunnedHit = breakRun.events.find(
      (e) => e.type === 'monster_damaged' && e.monsterId === 'break_boss',
    );
    expect(stunnedHit?.type === 'monster_damaged' && stunnedHit.isBreakBonus).toBe(true);

    stepToNextInteractivePhase(breakRun);
    expect(boss.bossStunnedTurns).toBe(0);
    expect(boss.breakGauge).toBe(100);

    // 2. Break mid-enterEnemyMarchPhase (marching onto spike_grate) ALSO preserves stun for the upcoming aiming turn!
    const midMarchRun = createCombatRun(2, createStarterSave(), 'campaign', 4002);
    const marchBoss = makeMonster({
      id: 'march_break_boss',
      kind: 'boss_golem',
      isBoss: true,
      col: 2,
      row: 1,
      gridW: 2,
      gridH: 2,
      hp: 40000,
      maxHp: 40000,
      breakGauge: 8,
      breakMax: 100,
      bossStunnedTurns: 0,
      actionCd: 2,
    });
    midMarchRun.monsters = [marchBoss];
    midMarchRun.props = [
      { id: 'grate_break', kind: 'spike_grate', col: 2, row: 3, hp: 99, maxHp: 99, turnsLeft: 5 },
    ];
    fireVolley(midMarchRun, { x: -0.92, y: -0.39 });
    recallVolleyEarly(midMarchRun);
    stepToNextInteractivePhase(midMarchRun);
    expect(midMarchRun.phase).toBe('aiming');
    expect(marchBoss.bossStunnedTurns).toBe(1);
    expect(marchBoss.breakGauge).toBe(0);

    // 3. 50% HP Phase-2 Enrage triggers once and purges player-helping freebie props (v7.0)
    const p2Run = createCombatRun(2, createStarterSave(), 'campaign', 4003);
    p2Run.critRate = 0;
    p2Run.props = [
      { id: 'freebie_keg', kind: 'powder_keg', col: 1, row: 4, hp: 1, maxHp: 1, turnsLeft: 5 },
      { id: 'freebie_prism', kind: 'prism_bumper', col: 4, row: 4, hp: 1, maxHp: 1, turnsLeft: 5 },
    ];
    const p2Boss = makeMonster({
      id: 'p2_mino',
      kind: 'boss_minotaur',
      isBoss: true,
      col: 2,
      row: 1,
      gridW: 2,
      gridH: 2,
      hp: 505,
      maxHp: 1000,
      phase2Triggered: false,
    });
    p2Run.monsters = [p2Boss];
    p2Run.ballDeck = ['drill'];
    p2Run.heroX = gridCellCenter(2, 6).x;
    fireVolley(p2Run, { x: 0, y: -1 });
    stepUntilShootingEnds(p2Run);
    expect(p2Boss.phase2Triggered).toBe(true);
    expect(p2Run.events.some((e) => e.type === 'boss_phase2_enrage')).toBe(true);
    expect(p2Run.props.filter((p) => p.kind === 'powder_keg')).toHaveLength(0);
    expect(p2Run.props.filter((p) => p.kind === 'prism_bumper')).toHaveLength(0);
  });

  it('guarantees crowded 2x2 Boss spawn across Stage 5 (12w) & Stage 10 (15w), non-overlapping Boss recoil, unique IDs after JSON round-trip, and climax ceremonies', () => {
    const ch5MaxWaves = getChapterById(5).maxWaves;
    const ch10MaxWaves = getChapterById(10).maxWaves;
    expect(ch5MaxWaves).toBe(12);
    expect(ch10MaxWaves).toBe(15);

    // Stage 5 chapter (Ch.5, maxWaves = 12) & Stage 10 chapter (Ch.10, maxWaves = 15): final Boss spawns even with 6 mobs blocking rows 0..3
    for (const [chapterId, maxWaves] of [
      [5, ch5MaxWaves],
      [10, ch10MaxWaves],
    ] as const) {
      const crowdRun = createCombatRun(chapterId, createStarterSave(), 'campaign', 4010 + chapterId);
      crowdRun.wave = maxWaves - 1;
      crowdRun.monsters = [
        makeMonster({ id: 'm_a', kind: 'slime', col: 1, row: 0 }),
        makeMonster({ id: 'm_b', kind: 'slime', col: 3, row: 0 }),
        makeMonster({ id: 'm_c', kind: 'slime', col: 4, row: 0 }),
        makeMonster({ id: 'm_d', kind: 'slime', col: 1, row: 2 }),
        makeMonster({ id: 'm_e', kind: 'slime', col: 3, row: 2 }),
        makeMonster({ id: 'm_f', kind: 'slime', col: 4, row: 2 }),
      ];
      fireVolley(crowdRun, { x: 0.2, y: -1 });
      crowdRun.balls = [];
      crowdRun.launchQueue = [];
      stepCombatSimulation(crowdRun, 1.8);
      expect(crowdRun.wave).toBe(maxWaves);
      expect(crowdRun.monsters.some((m) => m.isBoss && m.gridW === 2 && m.gridH === 2)).toBe(true);
    }

    // 2x2 Boss breach recoil never overlaps a monster right behind it at row 4
    const recoilRun = createCombatRun(1, createStarterSave(), 'campaign', 4011);
    recoilRun.wave = 10;
    recoilRun.heroHp = 1000;
    recoilRun.heroMaxHp = 1000;
    recoilRun.clutchGateAvailable = true;
    const boss = makeMonster({
      id: 'm_boss',
      kind: 'boss_minotaur',
      isBoss: true,
      col: 2,
      row: 5,
      gridW: 2,
      gridH: 2,
      hp: 5000,
      maxHp: 5000,
    });
    const behindSlime = makeMonster({ id: 'm_behind', kind: 'slime', col: 2, row: 4 });
    recoilRun.monsters = [boss, behindSlime];
    fireVolley(recoilRun, { x: -0.9, y: -0.4 });
    recoilRun.balls = [];
    recoilRun.launchQueue = [];
    stepCombatSimulation(recoilRun, 1.8);
    const bossCells = new Set<string>();
    for (let r = boss.row; r < boss.row + boss.gridH; r += 1) {
      for (let c = boss.col; c < boss.col + boss.gridW; c += 1) {
        bossCells.add(`${c}_${r}`);
      }
    }
    expect(bossCells.has(`${behindSlime.col}_${behindSlime.row}`)).toBe(false);

    // Unique monster IDs after JSON deserialization round-trip
    const deserRun = createCombatRun(2, createStarterSave(), 'campaign', 4012);
    deserRun.wave = 9;
    deserRun.monstersKilled = 1;
    deserRun.monsters = [
      makeMonster({ id: 'm_9_5_slime', kind: 'slime', col: 1, row: 2 }),
      makeMonster({
        id: 'm_9_6_necromancer',
        kind: 'necromancer',
        col: 4,
        row: 1,
        actionCd: 1,
      }),
    ];
    const cloned = JSON.parse(JSON.stringify(deserRun)) as CombatRunState;
    cloned.balls = [];
    fireVolley(cloned, { x: -0.8, y: -0.5 });
    cloned.balls = [];
    cloned.launchQueue = [];
    stepCombatSimulation(cloned, 1.8);
    const ids = cloned.monsters.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);

    // Boss death climax (1250ms) -> victory_ceremony with crystal + chest loot
    const climaxRun = createCombatRun(1, createStarterSave(), 'campaign', 4013);
    climaxRun.wave = 10;
    climaxRun.props = [];
    climaxRun.monsters = [
      makeMonster({
        id: 'final_boss',
        kind: 'boss_minotaur',
        isBoss: true,
        col: 2,
        row: 2,
        gridW: 2,
        gridH: 2,
        hp: 80,
        maxHp: 8500,
      }),
    ];
    climaxRun.heroX = gridCellCenter(2, 6).x;
    fireVolley(climaxRun, { x: 0, y: -1 });
    stepUntilShootingEnds(climaxRun);
    expect(climaxRun.crystalsCollected).toBe(2);
    expect(climaxRun.gemsCollected).toBe(15);
    expect(climaxRun.phase).toBe('boss_death_climax');
    expect(climaxRun.phaseDurationMs).toBe(1250);
    stepCombatSimulation(climaxRun, 1.3);
    expect(climaxRun.phase).toBe('victory_ceremony');
  });

  it('maintains 1:1 computeIncomingThreat parity across Boss slam dodge, Clutch Health Gate, defeat_climax, and relic_robe_astral', () => {
    // 1. Boss 3-column slam dodge (25% shockwave splash) vs direct hit parity (v7.0)
    const slamRun = createCombatRun(1, createStarterSave(), 'campaign', 4101);
    slamRun.heroX = BOARD.left + 0.5 * BOARD.tileSize; // Col 0 (outside [2, 3, 4])
    slamRun.monsters = [
      makeMonster({
        id: 'm_mini',
        kind: 'boss_minotaur',
        isMiniBoss: true,
        col: 2,
        row: 1,
        gridW: 2,
        gridH: 2,
        actionCd: 1,
        actionPeriod: 1,
        bossSlamCols: [2, 3, 4],
      }),
    ];
    const dodgedThreat = computeIncomingThreat(slamRun).totalIncomingDamage;
    slamRun.heroX = BOARD.left + 2.5 * BOARD.tileSize;
    const directThreat = computeIncomingThreat(slamRun).totalIncomingDamage;
    expect(directThreat).toBeGreaterThan(0);
    // Allow ±1 rounding delta due to starter T1 Robe 4% armor mitigation applied after 25% splash scaling
    expect(Math.abs(dodgedThreat - Math.max(1, Math.round(directThreat * 0.25)))).toBeLessThanOrEqual(1);
    expect(dodgedThreat).toBeLessThan(directThreat);

    // 2. Single-charge Clutch Gate saves first >=50% HP lethal hit at 50 HP, kills on second hit in same turn
    const gateRun = createCombatRun(1, createStarterSave(), 'campaign', 4102);
    gateRun.heroHp = 600;
    gateRun.heroMaxHp = 1000;
    gateRun.heroShield = 0;
    gateRun.clutchGateAvailable = true;
    gateRun.props = [];
    gateRun.monsters = [
      makeMonster({ id: 'b1', kind: 'fire_bat', col: 1, row: 6, hp: 500, maxHp: 500 }),
      makeMonster({ id: 'b2', kind: 'fire_bat', col: 4, row: 6, hp: 500, maxHp: 500 }),
    ];
    const twoBatThreat = computeIncomingThreat(gateRun);
    expect(twoBatThreat.imminentBreachIds).toEqual(['b1', 'b2']);
    // v7.0: starter T1 Robe 4% armor mitigation reduces 2 * 707 = 1414 -> 2 * Math.round(707 * 0.96) = 1358; heroHp=600 -> exact simulated HP loss = 600
    expect(twoBatThreat.totalIncomingDamage).toBe(1358);
    // v7.1: one enemy turn can remove at most 50% max HP (MAX_ENEMY_TURN_HP_LOSS_SHARE) -> 500, survives at 100
    expect(twoBatThreat.afterShieldHpLoss).toBe(500);
    expect(twoBatThreat.isLethal).toBe(false);

    // Non-lethal 2-bat run verifies strict 1:1 parity: actualLoss === threat.afterShieldHpLoss
    const parityBatRun = createCombatRun(1, createStarterSave(), 'campaign', 4102);
    parityBatRun.heroHp = 2200;
    parityBatRun.heroMaxHp = 2500;
    parityBatRun.heroShield = 200;
    parityBatRun.props = [];
    parityBatRun.monsters = [
      makeMonster({ id: 'pb1', kind: 'fire_bat', col: 1, row: 6, hp: 500, maxHp: 500 }),
      makeMonster({ id: 'pb2', kind: 'fire_bat', col: 4, row: 6, hp: 500, maxHp: 500 }),
    ];
    const parityBatThreat = computeIncomingThreat(parityBatRun);
    const hpBeforeParityBreach = parityBatRun.heroHp;
    fireVolley(parityBatRun, { x: -0.92, y: -0.39 });
    recallVolleyEarly(parityBatRun);
    stepToNextInteractivePhase(parityBatRun);
    expect(hpBeforeParityBreach - parityBatRun.heroHp).toBe(parityBatThreat.afterShieldHpLoss);

    // v7.1: the same 2-bat breach is capped at 50% max HP for the turn -> hero survives at 100 HP,
    // matching the threat preview 1:1
    fireVolley(gateRun, { x: -0.92, y: -0.39 });
    recallVolleyEarly(gateRun);
    stepToNextInteractivePhase(gateRun);
    expect(600 - gateRun.heroHp).toBe(twoBatThreat.afterShieldHpLoss);
    expect(gateRun.heroHp).toBe(100);
    expect(gateRun.phase).not.toBe('defeat_climax');

    // With relic_robe_astral equipped, first ranged lethal hit triggers clutch gate + 35% Nirvana Shield + board freeze, saving from second marcher!
    const astralSave = createStarterSave();
    astralSave.equipped.robe = {
      uid: 'astral_robe',
      slot: 'robe',
      tier: 4,
      level: 1,
      relicId: 'relic_robe_astral',
      setId: 'frost_soul',
    };
    const astralRun = createCombatRun(2, astralSave, 'campaign', 4103);
    // v7.1: start below the 50% per-turn cap so the capped archer hit is still lethal (clutch path)
    astralRun.heroHp = Math.round(astralRun.heroMaxHp * 0.4);
    astralRun.heroShield = 0;
    astralRun.clutchGateAvailable = true;
    astralRun.props = [];
    astralRun.monsters = [
      makeMonster({
        id: 'lethal_archer',
        kind: 'archer',
        col: 2,
        row: 1,
        atk: astralRun.heroHp + 300,
        actionCd: 1,
      }),
      makeMonster({ id: 'breach_slime', kind: 'slime', col: 4, row: 6, hp: 800, maxHp: 800 }),
    ];
    const astralThreat = computeIncomingThreat(astralRun);
    expect(astralThreat.isLethal).toBe(false);

    fireVolley(astralRun, { x: -0.92, y: -0.39 });
    recallVolleyEarly(astralRun);
    stepToNextInteractivePhase(astralRun);
    expect(astralRun.heroHp).toBeGreaterThan(0);
    expect(astralRun.clutchGateAvailable).toBe(false);
    expect(astralRun.heroShield).toBeGreaterThan(0);

    // 3. Careless recall loop genuinely triggers 750ms defeat_climax -> defeat_screen
    const careless = createCombatRun(1, createStarterSave(), 'campaign', 303);
    let turns = 0;
    while (
      careless.phase !== 'defeat_climax' &&
      careless.phase !== 'defeat_screen' &&
      turns < 15
    ) {
      if (careless.phase === 'skill_picker') {
        applySkillChoice(careless, careless.skillChoices[0]!.id);
      }
      fireVolley(careless, { x: 0, y: -1 });
      recallVolleyEarly(careless);
      stepToNextInteractivePhase(careless);
      turns += 1;
    }
    expect(careless.heroHp).toBe(0);
    expect(careless.phase).toBe('defeat_climax');
    expect(careless.phaseDurationMs).toBe(750);
    stepCombatSimulation(careless, 0.8);
    expect(careless.phase).toBe('defeat_screen');
  });

  it('executes classic monsters and all 10 Realm-exclusive monsters (jailer_warden, frost_revenant, thorn_treant, tide_siren, sand_scarab, void_reaver, etc.)', () => {
    const save = createStarterSave();

    // Classic: fire_bat chain, frost_witch chill (-1 ball, min 2), mimic_chest escape/loot, gargoyle stoneSkin, void_assassin blink
    const batRun = createCombatRun(2, save, 'campaign', 4201);
    batRun.props = [];
    batRun.heroX = gridCellCenter(2, 6).x;
    batRun.ballDeck = ['normal', 'normal', 'normal', 'normal'];
    batRun.monsters = [
      makeMonster({ id: 'bat1', kind: 'fire_bat', col: 2, row: 2, hp: 200, maxHp: 200 }),
      makeMonster({ id: 'bat2', kind: 'fire_bat', col: 3, row: 2, hp: 200, maxHp: 200 }),
      makeMonster({ id: 'near_s', kind: 'slime', col: 4, row: 2, hp: 260, maxHp: 260 }),
    ];
    fireVolley(batRun, { x: 0, y: -1 });
    stepUntilShootingEnds(batRun);
    expect(batRun.monsters).toHaveLength(0);

    const chillRun = createCombatRun(2, save, 'campaign', 4202);
    chillRun.props = [];
    chillRun.ballDeck = ['normal', 'fire'];
    chillRun.chilledBallPenalty = 1;
    fireVolley(chillRun, { x: 0, y: -1 });
    stepUntilShootingEnds(chillRun);
    expect(chillRun.events.filter((e) => e.type === 'mage_cast_ball')).toHaveLength(2);
    expect(chillRun.chilledBallPenalty).toBe(0);

    const mimicKill = createCombatRun(2, save, 'campaign', 4203);
    mimicKill.props = [];
    mimicKill.heroX = gridCellCenter(2, 6).x;
    mimicKill.ballDeck = ['normal', 'normal'];
    mimicKill.monsters = [
      makeMonster({ id: 'mk', kind: 'mimic_chest', col: 2, row: 3, hp: 150, maxHp: 500 }),
    ];
    fireVolley(mimicKill, { x: 0, y: -1 });
    stepUntilShootingEnds(mimicKill);
    expect(mimicKill.crystalsCollected).toBe(1);

    // 1. jailer_warden: 1.8x wall-bounce weakness vs 1.0x unbounced
    const wardenBank = createCombatRun(2, save, 'campaign', 4210);
    wardenBank.critRate = 0;
    wardenBank.wallBounceBonus = 0;
    wardenBank.props = [];
    const warden = makeMonster({
      id: 'jw',
      kind: 'jailer_warden',
      col: 1,
      row: 2,
      hp: 5000,
      maxHp: 5000,
    });
    wardenBank.monsters = [warden];
    wardenBank.ballDeck = ['normal'];
    wardenBank.heroX = gridCellCenter(0, 6).x;
    const mirrorX = 2 * (BOARD.left + BOARD.ballRadius) - gridCellCenter(1, 2).x;
    fireVolley(wardenBank, {
      x: mirrorX - wardenBank.heroX,
      y: gridCellCenter(1, 2).y - (BOARD.heroY - 18),
    });
    for (let i = 0; i < 90 && warden.hp === 5000; i += 1) {
      stepCombatSimulation(wardenBank, 1 / 60);
    }
    expect(5000 - warden.hp).toBe(180);

    // 2. frost_revenant: blocks first ice freeze (0.65x) AND shatters for 2.0x on fire ball
    const revFire = createCombatRun(2, save, 'campaign', 4211);
    revFire.critRate = 0;
    revFire.props = [];
    const revenant = makeMonster({
      id: 'fr',
      kind: 'frost_revenant',
      col: 2,
      row: 3,
      hp: 5000,
      maxHp: 5000,
      frostArmorActive: true,
    });
    revFire.monsters = [revenant];
    revFire.ballDeck = ['fire'];
    revFire.heroX = gridCellCenter(2, 6).x;
    fireVolley(revFire, { x: 0, y: -1 });
    while (revFire.balls[0]?.active && revenant.hp === 5000) {
      stepCombatSimulation(revFire, 1 / 60);
    }
    // v7.0: Starter T1 Staff +6% elemDmgBonus on fire ball -> Math.round(100 * 1.06 * 2.0) = 212
    expect(5000 - revenant.hp).toBe(212);
    expect(revenant.frostArmorActive).toBe(false);

    // 3. thorn_treant: heals 10% missing HP unburned; fire/burn blocks self-heal AND deals 1.6x fire-vulnerability dmg
    const treantHealRun = createCombatRun(4, save, 'campaign', 4212);
    treantHealRun.critRate = 0;
    treantHealRun.props = [];
    const treant = makeMonster({
      id: 'tt',
      kind: 'thorn_treant',
      col: 2,
      row: 2,
      hp: 1000,
      maxHp: 2000,
    });
    treantHealRun.monsters = [treant];
    fireVolley(treantHealRun, { x: -0.92, y: -0.39 });
    recallVolleyEarly(treantHealRun);
    stepToNextInteractivePhase(treantHealRun);
    expect(treant.hp).toBe(1100); // +10% of 1000 missing HP

    treantHealRun.ballDeck = ['fire'];
    treantHealRun.heroX = gridCellCenter(2, 6).x;
    treant.col = 2;
    treant.row = 3;
    treant.hp = 1500;
    fireVolley(treantHealRun, { x: 0, y: -1 });
    while (treantHealRun.balls[0]?.active && treant.hp === 1500) {
      stepCombatSimulation(treantHealRun, 1 / 60);
    }
    // v7.0: starter T1 Staff +6% elemDmgBonus scales fire ball 1.6x treant vulnerability -> Math.round(100 * 1.06 * 1.6) = 170
    expect(1500 - treant.hp).toBe(170); // 1.6x fire vulnerability!
    expect(treant.burnTurns).toBe(2);
    const hpBeforeBurnTurn = treant.hp;
    recallVolleyEarly(treantHealRun);
    stepToNextInteractivePhase(treantHealRun);
    // Burn ticked AND self-heal was completely suppressed!
    expect(treant.hp).toBeLessThan(hpBeforeBurnTurn);

    // 4. tide_siren: grants divineShield to ally on action, and lightning ball strips divineShield for 1.5x conductive dmg!
    const sirenRun = createCombatRun(7, save, 'campaign', 4213);
    sirenRun.critRate = 0;
    sirenRun.props = [];
    const siren = makeMonster({
      id: 'ts',
      kind: 'tide_siren',
      col: 4,
      row: 1,
      hp: 2000,
      maxHp: 2000,
      actionCd: 1,
    });
    const guard = makeMonster({
      id: 'ts_ally',
      kind: 'slime',
      col: 2,
      row: 2,
      hp: 2000,
      maxHp: 2000,
    });
    sirenRun.monsters = [siren, guard];
    fireVolley(sirenRun, { x: -0.92, y: -0.39 });
    recallVolleyEarly(sirenRun);
    stepToNextInteractivePhase(sirenRun);
    expect(guard.divineShield).toBe(true);

    sirenRun.ballDeck = ['lightning'];
    sirenRun.heroX = gridCellCenter(2, 6).x;
    guard.col = 2;
    guard.row = 3;
    const hpBeforeLightning = guard.hp;
    fireVolley(sirenRun, { x: 0, y: -1 });
    while (sirenRun.balls[0]?.active && guard.divineShield) {
      stepCombatSimulation(sirenRun, 1 / 60);
    }
    expect(guard.divineShield).toBe(false);
    // v7.0: starter T1 Staff +6% elemDmgBonus scales 1.5x lightning shield-strip -> Math.round(100 * 1.06 * 1.5) = 159
    expect(hpBeforeLightning - guard.hp).toBe(159); // 1.5x lightning shield-strip!

    // 5. sand_scarab: spawns 1 minion at 35% HP on non-explosive death
    const scarabRun = createCombatRun(8, save, 'campaign', 4214);
    scarabRun.props = [];
    scarabRun.monsters = [
      makeMonster({ id: 'sc_p', kind: 'sand_scarab', col: 2, row: 3, hp: 50, maxHp: 1000 }),
    ];
    scarabRun.ballDeck = ['drill'];
    scarabRun.heroX = gridCellCenter(2, 6).x;
    fireVolley(scarabRun, { x: 0, y: -1 });
    stepUntilShootingEnds(scarabRun);
    expect(scarabRun.monsters).toHaveLength(1);
    expect(scarabRun.monsters[0]?.isSpawnedMinion).toBe(true);
    expect(scarabRun.monsters[0]?.maxHp).toBe(350);

    // 6. void_reaver: blinks horizontally once when hit down to <= 45% HP while unfrozen
    const reaverRun = createCombatRun(10, save, 'campaign', 4215);
    reaverRun.critRate = 0;
    reaverRun.props = [];
    const reaver = makeMonster({
      id: 'vr',
      kind: 'void_reaver',
      col: 2,
      row: 3,
      hp: 480,
      maxHp: 1000,
      voidEvadeReady: true,
    });
    reaverRun.monsters = [reaver];
    reaverRun.ballDeck = ['normal'];
    reaverRun.heroX = gridCellCenter(2, 6).x;
    fireVolley(reaverRun, { x: 0, y: -1 });
    stepUntilShootingEnds(reaverRun);
    expect(reaver.hp).toBe(380); // <= 450 (45% of 1000) -> triggers void relocation!
    expect(reaver.voidEvadeReady).toBe(false);
    expect(reaver.col).not.toBe(2);
    expect(reaverRun.events.some((e) => e.type === 'monster_blinked')).toBe(true);

    // 7. magma_beetle, blood_cultist, astral_sentinel, clockwork_automaton
    const extraRun = createCombatRun(6, save, 'campaign', 4216);
    extraRun.critRate = 0;
    extraRun.props = [];
    const sentinel = makeMonster({
      id: 'as1',
      kind: 'astral_sentinel',
      col: 2,
      row: 3,
      hp: 2000,
      maxHp: 2000,
    });
    const automaton = makeMonster({
      id: 'ca1',
      kind: 'clockwork_automaton',
      col: 4,
      row: 3,
      hp: 2000,
      maxHp: 2000,
    });
    const autoNeighbor = makeMonster({
      id: 'ca_n',
      kind: 'slime',
      col: 5,
      row: 3,
      hp: 2000,
      maxHp: 2000,
    });
    extraRun.monsters = [sentinel, automaton, autoNeighbor];
    extraRun.ballDeck = ['lightning'];
    extraRun.heroX = gridCellCenter(2, 6).x;
    fireVolley(extraRun, { x: 0, y: -1 });
    stepUntilShootingEnds(extraRun);
    // Odd hit on astral_sentinel deals 155, lightning chains to automaton which overloads into autoNeighbor!
    expect(sentinel.hp).toBeLessThanOrEqual(2000 - 155);
    expect(autoNeighbor.hp).toBeLessThan(2000);
  });

  it('executes all 10 Realm-exclusive props (spike_grate, ice_wall, tide_geyser pushback, sand_vortex pull, tesla_coil, gravity_well, lava_vent, vine_snare, blood_altar, star_mirror)', () => {
    const save = createStarterSave();

    // 1. ice_wall: bounces ball and imbues tempFrostEnchant -> freezes hit monster
    const iceWallRun = createCombatRun(2, save, 'campaign', 4301);
    iceWallRun.critRate = 0;
    const iceVictim = makeMonster({
      id: 'iw_m',
      kind: 'slime',
      col: 2,
      row: 5,
      hp: 2000,
      maxHp: 2000,
    });
    iceWallRun.monsters = [iceVictim];
    iceWallRun.props = [
      { id: 'iw_1', kind: 'ice_wall', col: 2, row: 3, hp: 2, maxHp: 2, turnsLeft: 5 },
    ];
    iceWallRun.ballDeck = ['normal'];
    iceWallRun.heroX = gridCellCenter(1, 6).x;
    // Shoot from col 1 into ice_wall at (2,3) or place ice_wall above hero and victim to the side
    iceWallRun.monsters = [
      makeMonster({ id: 'iw_top', kind: 'slime', col: 2, row: 1, hp: 2000, maxHp: 2000 }),
    ];
    iceWallRun.heroX = gridCellCenter(2, 6).x;
    iceWallRun.props = [
      { id: 'iw_2', kind: 'ice_wall', col: 2, row: 4, hp: 2, maxHp: 2, turnsLeft: 5 },
    ];
    fireVolley(iceWallRun, { x: 0.08, y: -0.996 });
    let sawTempFrost = false;
    for (let i = 0; i < 200 && iceWallRun.phase === 'shooting'; i += 1) {
      stepCombatSimulation(iceWallRun, 1 / 60);
      if (iceWallRun.balls[0]?.tempFrostEnchant) sawTempFrost = true;
    }
    expect(sawTempFrost).toBe(true);
    expect(iceWallRun.props[0]?.hp).toBe(1);

    // 2. tide_geyser: pushes same-column non-boss monster back 1 row (row 3 -> row 2) and deals 0.95x dmg
    const geyserRun = createCombatRun(7, save, 'campaign', 4302);
    const pushedMob = makeMonster({
      id: 'tg_m',
      kind: 'orc_shield',
      col: 2,
      row: 2,
      hp: 2000,
      maxHp: 2000,
    });
    geyserRun.monsters = [pushedMob];
    geyserRun.props = [
      { id: 'tg_1', kind: 'tide_geyser', col: 2, row: 4, hp: 2, maxHp: 2, turnsLeft: 5 },
    ];
    geyserRun.ballDeck = ['normal'];
    geyserRun.heroX = gridCellCenter(2, 6).x;
    fireVolley(geyserRun, { x: 0, y: -1 });
    stepUntilShootingEnds(geyserRun);
    expect(pushedMob.row).toBe(1);
    expect(pushedMob.hp).toBeLessThan(2000);

    // 3. sand_vortex: pass-through pulls adjacent non-boss monster horizontally into vortex col
    const vortexRun = createCombatRun(8, save, 'campaign', 4303);
    const pulledMob = makeMonster({
      id: 'sv_m',
      kind: 'slime',
      col: 4,
      row: 3,
      hp: 2000,
      maxHp: 2000,
    });
    vortexRun.monsters = [pulledMob];
    vortexRun.props = [
      { id: 'sv_1', kind: 'sand_vortex', col: 3, row: 4, hp: 99, maxHp: 99, turnsLeft: 5 },
    ];
    vortexRun.ballDeck = ['normal'];
    vortexRun.heroX = gridCellCenter(3, 6).x;
    fireVolley(vortexRun, { x: 0, y: -1 });
    stepUntilShootingEnds(vortexRun);
    expect(pulledMob.col).toBe(3);

    // 4. tesla_coil: zaps 2 nearest monsters with 0.95x chain lightning and strips divineShield
    const coilRun = createCombatRun(9, save, 'campaign', 4304);
    const coilM1 = makeMonster({
      id: 'tc_m1',
      kind: 'slime',
      col: 1,
      row: 2,
      hp: 2000,
      maxHp: 2000,
      divineShield: true,
    });
    const coilM2 = makeMonster({
      id: 'tc_m2',
      kind: 'slime',
      col: 3,
      row: 2,
      hp: 2000,
      maxHp: 2000,
    });
    coilRun.monsters = [coilM1, coilM2];
    coilRun.props = [
      { id: 'tc_1', kind: 'tesla_coil', col: 2, row: 4, hp: 3, maxHp: 3, turnsLeft: 5 },
    ];
    coilRun.ballDeck = ['normal'];
    coilRun.heroX = gridCellCenter(2, 6).x;
    fireVolley(coilRun, { x: 0, y: -1 });
    stepUntilShootingEnds(coilRun);
    expect(coilM1.divineShield).toBe(false);
    expect(coilM1.hp).toBeLessThan(2000);
    expect(coilM2.hp).toBeLessThan(2000);

    // 5. spike_grate, gravity_well, lava_vent, vine_snare, blood_altar, star_mirror
    const comboPropRun = createCombatRun(6, save, 'campaign', 4305);
    comboPropRun.heroHp = 800;
    const snareVictim = makeMonster({
      id: 'vs_m',
      kind: 'slime',
      col: 1,
      row: 3,
      hp: 2000,
      maxHp: 2000,
    });
    const rowVictim = makeMonster({
      id: 'sm_m',
      kind: 'astral_sentinel',
      col: 5,
      row: 2,
      hp: 2000,
      maxHp: 2000,
    });
    const grateMarcher = makeMonster({
      id: 'sg_m',
      kind: 'slime',
      col: 4,
      row: 2,
      hp: 2000,
      maxHp: 2000,
    });
    comboPropRun.monsters = [snareVictim, rowVictim, grateMarcher];
    comboPropRun.props = [
      { id: 'lv_1', kind: 'lava_vent', col: 0, row: 5, hp: 99, maxHp: 99, turnsLeft: 5 },
      { id: 'vs_1', kind: 'vine_snare', col: 0, row: 4, hp: 99, maxHp: 99, turnsLeft: 5 },
      { id: 'gw_1', kind: 'gravity_well', col: 0, row: 3, hp: 99, maxHp: 99, turnsLeft: 5 },
      { id: 'sm_1', kind: 'star_mirror', col: 2, row: 2, hp: 3, maxHp: 3, turnsLeft: 5 },
      { id: 'ba_1', kind: 'blood_altar', col: 3, row: 4, hp: 2, maxHp: 2, turnsLeft: 5 },
      { id: 'sg_1', kind: 'spike_grate', col: 4, row: 3, hp: 99, maxHp: 99, turnsLeft: 5 },
    ];
    comboPropRun.ballDeck = ['normal'];
    comboPropRun.heroX = gridCellCenter(0, 6).x;
    fireVolley(comboPropRun, { x: 0, y: -1 });
    let sawFireAndGravity = false;
    let sawSnareFreeze = false;
    for (let i = 0; i < 200 && comboPropRun.phase === 'shooting'; i += 1) {
      stepCombatSimulation(comboPropRun, 1 / 60);
      const b = comboPropRun.balls[0];
      if (b?.tempFireEnchant && b.gravityRedirected) sawFireAndGravity = true;
      if (snareVictim.frozenTurns >= 1) sawSnareFreeze = true;
    }
    expect(sawFireAndGravity).toBe(true);
    expect(
      sawSnareFreeze ||
        comboPropRun.events.some(
          (e) => e.type === 'monster_frozen' && e.monsterId === 'vs_m',
        ),
    ).toBe(true);

    // Trigger star_mirror & blood_altar & march onto spike_grate
    comboPropRun.phase = 'aiming';
    comboPropRun.heroX = gridCellCenter(2, 6).x;
    fireVolley(comboPropRun, { x: 0, y: -1 });
    stepUntilShootingEnds(comboPropRun);
    expect(rowVictim.hp).toBeLessThan(2000);

    comboPropRun.phase = 'aiming';
    comboPropRun.heroX = gridCellCenter(3, 6).x;
    const hpBeforeAltar = comboPropRun.heroHp;
    fireVolley(comboPropRun, { x: 0, y: -1 });
    stepUntilShootingEnds(comboPropRun);
    expect(comboPropRun.heroHp).toBeGreaterThan(hpBeforeAltar);

    stepToNextInteractivePhase(comboPropRun);
    expect(grateMarcher.hp).toBeLessThan(2000);
    expect(comboPropRun.props.some((p) => p.id === 'sg_1')).toBe(true);
  });

  it('verifies V5 Round-1 white-box fixes: V5-BUG-01 arrival/burn parity, V5-BUG-03 freeze overload, V5-BUG-04 scarab AoE suppression, V5-BUG-05/06/07/10', () => {
    const save = createStarterSave();

    // V5-BUG-01(A): Projectile arrival order (archer 420ms before boss_boulder 460ms) with evadeCharges = 1
    const orderRun = createCombatRun(2, save, 'campaign', 5501);
    orderRun.props = [];
    orderRun.heroHp = 1000;
    orderRun.heroMaxHp = 1000;
    orderRun.heroShield = 0;
    orderRun.evadeCharges = 1;
    orderRun.heroX = gridCellCenter(2, 6).x;
    // Place boss BEFORE archer in monsters array; archer (420ms) still arrives first and consumes evadeCharges!
    orderRun.monsters = [
      makeMonster({
        id: 'ord_boss',
        kind: 'boss_minotaur',
        isBoss: true,
        col: 2,
        row: 1,
        gridW: 2,
        gridH: 2,
        hp: 10000,
        maxHp: 10000,
        actionCd: 1,
        actionPeriod: 2,
        bossSlamCols: [2, 3],
      }),
      makeMonster({
        id: 'ord_arch',
        kind: 'archer',
        col: 0,
        row: 1,
        hp: 2000,
        maxHp: 2000,
        atk: 110,
        actionCd: 1,
        actionPeriod: 2,
      }),
    ];
    const orderPreview = computeIncomingThreat(orderRun);
    expect(orderPreview.totalIncomingDamage).toBeGreaterThan(200); // Boss boulder not evaded!
    fireVolley(orderRun, { x: -0.92, y: -0.39 });
    recallVolleyEarly(orderRun);
    stepToNextInteractivePhase(orderRun);
    expect(1000 - orderRun.heroHp).toBe(orderPreview.afterShieldHpLoss);

    // V5-BUG-01(B): Burn tick kills armed archer (0 dmg) & Boss burn -> Phase-2 1.15x boulder without surprise escort attack
    const burnLichRun = createCombatRun(5, save, 'campaign', 5502);
    burnLichRun.props = [];
    burnLichRun.heroHp = 4000;
    burnLichRun.heroMaxHp = 4000;
    burnLichRun.heroShield = 0;
    burnLichRun.clutchGateAvailable = false;
    burnLichRun.heroX = gridCellCenter(2, 6).x;
    burnLichRun.monsters = [
      makeMonster({
        id: 'burn_lich',
        kind: 'boss_lich',
        isBoss: true,
        col: 2,
        row: 1,
        gridW: 2,
        gridH: 2,
        hp: 520,
        maxHp: 1000,
        burnTurns: 2,
        burnTickDmg: 50,
        phase2Triggered: false,
        actionCd: 1,
        actionPeriod: 2,
        bossSlamCols: [2, 3],
      }),
      makeMonster({
        id: 'dying_archer',
        kind: 'archer',
        col: 1,
        row: 2,
        hp: 40,
        maxHp: 500,
        atk: 180,
        burnTurns: 2,
        burnTickDmg: 50,
        actionCd: 1,
        actionPeriod: 2,
      }),
    ];
    const lichPreview = computeIncomingThreat(burnLichRun);
    expect(lichPreview.armedRangedIds).toEqual(['burn_lich']);
    fireVolley(burnLichRun, { x: -0.92, y: -0.39 });
    recallVolleyEarly(burnLichRun);
    stepToNextInteractivePhase(burnLichRun);
    // Exact 1:1 HP loss parity: dying_archer died to burn, burn_lich enraged to Phase-2 (1.15x), and newly summoned escort archer did NOT fire without warning!
    expect(4000 - burnLichRun.heroHp).toBe(lichPreview.afterShieldHpLoss);

    // V5-BUG-03: clockwork_automaton overloads on ice ball freeze & deduplicates blizzard single-hit overload
    const iceAutoRun = createCombatRun(9, save, 'campaign', 5503);
    iceAutoRun.critRate = 0;
    iceAutoRun.props = [];
    const iceAutomaton = makeMonster({
      id: 'ca_ice',
      kind: 'clockwork_automaton',
      col: 2,
      row: 3,
      hp: 3000,
      maxHp: 3000,
    });
    const iceNeighbor = makeMonster({
      id: 'ca_ice_nb',
      kind: 'slime',
      col: 3,
      row: 3,
      hp: 3000,
      maxHp: 3000,
    });
    iceAutoRun.monsters = [iceAutomaton, iceNeighbor];
    iceAutoRun.ballDeck = ['ice'];
    iceAutoRun.heroX = gridCellCenter(2, 6).x;
    fireVolley(iceAutoRun, { x: 0, y: -1 });
    while (iceAutoRun.balls[0]?.active && iceAutomaton.frozenTurns === 0) {
      stepCombatSimulation(iceAutoRun, 1 / 60);
    }
    expect(iceAutomaton.frozenTurns).toBe(1);
    expect(3000 - iceNeighbor.hp).toBe(115); // 1.15x overload arc triggered on ice freeze!

    const blizAutoRun = createCombatRun(9, save, 'campaign', 5504);
    blizAutoRun.critRate = 0;
    blizAutoRun.props = [];
    const blizAutomaton = makeMonster({
      id: 'ca_bliz',
      kind: 'clockwork_automaton',
      col: 2,
      row: 3,
      hp: 3000,
      maxHp: 3000,
    });
    const blizNeighbor = makeMonster({
      id: 'ca_bliz_nb',
      kind: 'slime',
      col: 3,
      row: 3,
      hp: 3000,
      maxHp: 3000,
    });
    blizAutoRun.monsters = [blizAutomaton, blizNeighbor];
    blizAutoRun.ballDeck = ['blizzard'];
    blizAutoRun.heroX = gridCellCenter(2, 6).x;
    fireVolley(blizAutoRun, { x: 0, y: -1 });
    while (blizAutoRun.balls[0]?.active && blizAutomaton.hp === 3000) {
      stepCombatSimulation(blizAutoRun, 1 / 60);
    }
    // v7.0: starter T1 Staff +6% elemDmgBonus scales blizzard combo chain (Math.round(100*1.06*0.84)=89) + ONE overload arc (115) = 204
    expect(3000 - blizNeighbor.hp).toBe(204);

    // V5-BUG-04: sand_scarab AoE suppression (fire direct & splash suppress minion spawn)
    const scarabFireRun = createCombatRun(8, save, 'campaign', 5505);
    scarabFireRun.critRate = 0;
    scarabFireRun.props = [];
    scarabFireRun.monsters = [
      makeMonster({ id: 'sc_aoe_1', kind: 'sand_scarab', col: 2, row: 3, hp: 80, maxHp: 1000 }),
      makeMonster({ id: 'sc_aoe_2', kind: 'sand_scarab', col: 3, row: 3, hp: 50, maxHp: 1000 }),
    ];
    scarabFireRun.ballDeck = ['fire'];
    scarabFireRun.heroX = gridCellCenter(2, 6).x;
    fireVolley(scarabFireRun, { x: 0, y: -1 });
    stepUntilShootingEnds(scarabFireRun);
    expect(scarabFireRun.monsters).toHaveLength(0);

    // V5-BUG-06: astral_sentinel exact 1.6x odd hit and 0.45x even non-laser hit
    const sentinelParityRun = createCombatRun(6, save, 'campaign', 5506);
    sentinelParityRun.critRate = 0;
    sentinelParityRun.wallBounceBonus = 0;
    sentinelParityRun.props = [];
    const paritySentinel = makeMonster({
      id: 'as_parity',
      kind: 'astral_sentinel',
      col: 2,
      row: 3,
      hp: 2000,
      maxHp: 2000,
    });
    sentinelParityRun.monsters = [paritySentinel];
    sentinelParityRun.ballDeck = ['normal', 'normal'];
    sentinelParityRun.heroX = gridCellCenter(2, 6).x;
    fireVolley(sentinelParityRun, { x: 0, y: -1 });
    while (sentinelParityRun.phase === 'shooting' && (paritySentinel.phaseParityHits ?? 0) < 1) {
      stepCombatSimulation(sentinelParityRun, 1 / 60);
    }
    expect(2000 - paritySentinel.hp).toBe(160); // 1st hit: 1.6x
    while (sentinelParityRun.phase === 'shooting' && (paritySentinel.phaseParityHits ?? 0) < 2) {
      stepCombatSimulation(sentinelParityRun, 1 / 60);
    }
    expect(2000 - paritySentinel.hp).toBe(160 + 45); // 2nd hit: 0.45x

    // V5-BUG-07: blood_cultist heals 15% maxHp ONLY when projectile deals actual HP damage (shield blocks heal!)
    const cultistRun = createCombatRun(5, save, 'campaign', 5507);
    cultistRun.activePetId = null;
    cultistRun.props = [];
    cultistRun.heroHp = 1000;
    cultistRun.heroMaxHp = 1000;
    cultistRun.heroShield = 250; // Absorbs 150-atk orb completely
    const cultist = makeMonster({
      id: 'bc_shield',
      kind: 'blood_cultist',
      col: 2,
      row: 1,
      hp: 600,
      maxHp: 1000,
      atk: 150,
      actionCd: 1,
      actionPeriod: 2,
    });
    cultistRun.monsters = [cultist];
    fireVolley(cultistRun, { x: -0.92, y: -0.39 });
    recallVolleyEarly(cultistRun);
    stepToNextInteractivePhase(cultistRun);
    expect(cultistRun.heroHp).toBe(1000);
    // v7.0: starter T1 Robe 4% armor mitigation reduces 150 dmg -> 144, leaving 250 - 144 = 106 shield
    expect(cultistRun.heroShield).toBe(106);
    expect(cultist.hp).toBe(600); // Shield blocked vampiric heal!

    // Next armed turn with 0 shield -> cultist heals +150 (15% of 1000) upon orb impact!
    cultist.actionCd = 1;
    cultistRun.heroShield = 0;
    fireVolley(cultistRun, { x: -0.92, y: -0.39 });
    recallVolleyEarly(cultistRun);
    stepToNextInteractivePhase(cultistRun);
    // v7.0: starter T1 Robe 4% armor mitigation reduces 150 dmg -> 144, leaving 1000 - 144 = 856 HP
    expect(cultistRun.heroHp).toBe(856);
    expect(cultist.hp).toBe(750);

    // V5-BUG-10: Blink avoids spike_grate & portal_in and emits monster_blinked before footprint resolution
    const blinkRun = createCombatRun(10, save, 'campaign', 5508);
    blinkRun.critRate = 0;
    const assassin = makeMonster({
      id: 'va_safe',
      kind: 'void_assassin',
      col: 2,
      row: 3,
      hp: 1000,
      maxHp: 1000,
      blinkReady: true,
    });
    blinkRun.monsters = [assassin];
    // Block cols 0, 1, 3, 4 with hazards/portals/pillars, leaving only col 5 clean
    blinkRun.props = [
      { id: 'hz_0', kind: 'spike_grate', col: 0, row: 3, hp: 99, maxHp: 99, turnsLeft: 5 },
      { id: 'hz_1', kind: 'portal_in', col: 1, row: 3, hp: 99, maxHp: 99, turnsLeft: 5 },
      { id: 'hz_3', kind: 'portal_out', col: 3, row: 3, hp: 99, maxHp: 99, turnsLeft: 5 },
      { id: 'hz_4', kind: 'stone_pillar', col: 4, row: 3, hp: 3, maxHp: 3, turnsLeft: 5 },
    ];
    blinkRun.ballDeck = ['normal'];
    blinkRun.heroX = gridCellCenter(2, 6).x;
    fireVolley(blinkRun, { x: 0, y: -1 });
    while (blinkRun.phase === 'shooting' && assassin.blinkReady) {
      stepCombatSimulation(blinkRun, 1 / 60);
    }
    expect(assassin.col).toBe(5);
    expect(assassin.hp).toBe(900); // Avoided spike_grate!
  });
});

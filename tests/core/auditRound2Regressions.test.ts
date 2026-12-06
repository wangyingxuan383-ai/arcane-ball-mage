import { describe, expect, it } from 'vitest';
import { computePieceStat } from '../../src/core/catalog';
import {
  castActiveMageNova,
  computeIncomingThreat,
  createCombatRun,
  fireVolley,
  stepCombatSimulation,
} from '../../src/core/combatEngine';
import { BOARD, type MonsterEntity } from '../../src/core/contracts';
import { createStarterSave, useGameStore } from '../../src/store/useGameStore';

function makeDummyMob(id: string, col: number, row: number): MonsterEntity {
  return {
    id,
    kind: 'slime',
    name: '绿晶史莱姆',
    isBoss: false,
    isMiniBoss: false,
    col,
    row,
    gridW: 1,
    gridH: 1,
    hp: 400,
    maxHp: 400,
    atk: 120,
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
    prevCol: col,
    prevRow: row,
    spawnStaggerIndex: 0,
  };
}

describe('Audit Round 2 Regression Suite — Physics, Boss Spawn, Gear Math & Settlement', () => {
  it('guarantees Wave 20 Boss spawns even when 6 surviving mobs intersect every 2x2 block in rows 0..3 (#1)', () => {
    const run = createCombatRun(1, createStarterSave());
    run.wave = 19;
    run.monsters = [
      makeDummyMob('m_a', 1, 0),
      makeDummyMob('m_b', 3, 0),
      makeDummyMob('m_c', 4, 0),
      makeDummyMob('m_d', 1, 2),
      makeDummyMob('m_e', 3, 2),
      makeDummyMob('m_f', 4, 2),
    ];

    // Fire and immediately recall to march into Wave 20
    fireVolley(run, { x: 0.2, y: -1 });
    run.balls = [];
    run.launchQueue = [];
    stepCombatSimulation(run, 1.8);

    expect(run.wave).toBe(20);
    const boss = run.monsters.find((m) => m.isBoss);
    expect(boss).toBeDefined();
    expect(boss?.gridW).toBe(2);
    expect(boss?.gridH).toBe(2);
  });

  it('advances wave instead of stranding an empty board when castActiveMageNova clears Wave 1-19 in aiming (#5)', () => {
    const run = createCombatRun(1, createStarterSave());
    run.wave = 5;
    run.phase = 'aiming';
    run.manaCharge = 100;
    run.monsters = [makeDummyMob('m_low', 2, 2)];
    run.monsters[0]!.hp = 10;

    const casted = castActiveMageNova(run);
    expect(casted).toBe(true);
    expect(run.phase).not.toBe('aiming');

    stepCombatSimulation(run, 0.5);
    expect(run.wave).toBe(6);
    expect(run.monsters.length).toBeGreaterThan(0);
  });

  it('prevents 2x2 Boss breach recoil from overlapping a monster right behind it at row 4 (#6)', () => {
    const run = createCombatRun(1, createStarterSave());
    run.wave = 20;
    run.heroHp = 1000;
    run.heroMaxHp = 1000;
    run.clutchGateAvailable = true;

    const boss: MonsterEntity = {
      ...makeDummyMob('m_boss', 2, 5),
      kind: 'boss_minotaur',
      isBoss: true,
      gridW: 2,
      gridH: 2,
      hp: 5000,
      maxHp: 5000,
    };
    const behindSlime = makeDummyMob('m_behind', 2, 4);
    run.monsters = [boss, behindSlime];

    fireVolley(run, { x: -0.9, y: -0.4 });
    run.balls = [];
    run.launchQueue = [];
    stepCombatSimulation(run, 1.8);

    // Ensure zero cell overlap between Boss and behindSlime
    const bossCells = new Set<string>();
    for (let r = boss.row; r < boss.row + boss.gridH; r++) {
      for (let c = boss.col; c < boss.col + boss.gridW; c++) {
        bossCells.add(`${c}_${r}`);
      }
    }
    expect(bossCells.has(`${behindSlime.col}_${behindSlime.row}`)).toBe(false);
  });

  it('preserves userSpeedScale = 2 across fireVolley and subsequent turns (#7)', () => {
    const run = createCombatRun(1, createStarterSave());
    run.userSpeedScale = 2;
    run.speedScale = 2;

    fireVolley(run, { x: 0.1, y: -1 });
    expect(run.speedScale).toBe(2);

    run.balls = [];
    run.launchQueue = [];
    stepCombatSimulation(run, 1.8);
    expect(run.phase).toBe('aiming');
    expect(run.speedScale).toBe(2);
  });

  it('never generates duplicate monster IDs after deserializing a run where monsters breached (#8)', () => {
    const run = createCombatRun(1, createStarterSave());
    run.wave = 9;
    run.monstersKilled = 1; // low kill count because others breached
    const existing = makeDummyMob('m_9_5_slime', 1, 2);
    const necro: MonsterEntity = {
      ...makeDummyMob('m_9_6_necromancer', 4, 1),
      kind: 'necromancer',
      isRanged: true,
      actionCd: 1,
      actionPeriod: 2,
    };
    run.monsters = [existing, necro];

    // Simulate JSON round-trip (new object identity, fresh WeakMap counters)
    const cloned = JSON.parse(JSON.stringify(run)) as typeof run;
    cloned.balls = [];

    fireVolley(cloned, { x: -0.8, y: -0.5 });
    cloned.balls = [];
    cloned.launchQueue = [];
    stepCombatSimulation(cloned, 1.8);

    const ids = cloned.monsters.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('rewards dodging bossSlamCols with 0 boulder damage and accurate threat preview (#12)', () => {
    const run = createCombatRun(1, createStarterSave());
    run.wave = 10;
    run.heroX = BOARD.left + 0.5 * BOARD.tileSize; // Col 0 (safe!)
    const miniBoss: MonsterEntity = {
      ...makeDummyMob('m_mini', 2, 1),
      kind: 'boss_minotaur',
      isMiniBoss: true,
      gridW: 2,
      gridH: 2,
      actionCd: 1,
      actionPeriod: 2,
      bossSlamCols: [2, 3], // Locked onto cols 2 & 3
    };
    run.monsters = [miniBoss];

    const safeThreat = computeIncomingThreat(run);
    expect(safeThreat.totalIncomingDamage).toBe(0);

    // Move hero into Col 2 (inside slam zone) -> threat becomes > 0
    run.heroX = BOARD.left + 2.5 * BOARD.tileSize;
    const dangerThreat = computeIncomingThreat(run);
    expect(dangerThreat.totalIncomingDamage).toBeGreaterThan(0);
  });

  it('prevents wall-pinned 360-bounce micro-oscillation when a monster is flush against col 0 (#13)', () => {
    const run = createCombatRun(1, createStarterSave());
    const flushMob = makeDummyMob('m_flush0', 0, 2);
    flushMob.hp = 99999;
    flushMob.maxHp = 99999;
    run.monsters = [flushMob];
    run.phase = 'shooting';
    run.balls = [
      {
        id: 1,
        kind: 'normal',
        isMiniClone: false,
        x: BOARD.left + BOARD.ballRadius + 0.5,
        y: BOARD.top + 2.5 * BOARD.tileSize,
        vx: 420,
        vy: -860,
        radius: BOARD.ballRadius,
        damage: 100,
        bounces: 0,
        shallowWallHits: 0,
        specialUsed: false,
        piercedIds: new Set<string>(),
        returning: false,
        active: true,
      },
    ];

    stepCombatSimulation(run, 1 / 60);
    expect(run.balls[0]!.bounces).toBeLessThan(8);
  });

  it('inherits slot level on gear swaps/merges/chests and aligns Victory star/gem math (#9, #14)', () => {
    const baseSave = createStarterSave();
    baseSave.gold = 2000;
    baseSave.gems = 500;
    baseSave.equipped.staff = { uid: 'eq_staff_lv5', slot: 'staff', tier: 1, level: 5 };
    baseSave.inventory = [{ uid: 'bag_blue_staff', slot: 'staff', tier: 2, level: 1 }];

    useGameStore.setState({
      save: baseSave,
      settledRunInstanceId: null,
      runInstanceId: 77,
    });

    const beforeStat = computePieceStat(useGameStore.getState().save.equipped.staff);
    useGameStore.getState().equipInventoryItem('bag_blue_staff');
    const afterEq = useGameStore.getState().save.equipped.staff;
    expect(afterEq.tier).toBe(2);
    expect(afterEq.level).toBe(5);
    expect(computePieceStat(afterEq)).toBeGreaterThan(beforeStat);

    // Victory settlement parity: Ch.1 1-star (hpRatio = 0.20 < 0.35) awards exact promised 70 base gems
    const run = createCombatRun(1, useGameStore.getState().save);
    run.heroHp = 200;
    run.heroMaxHp = 1000;
    const summary1 = useGameStore.getState().settleBattleRun('victory', run);
    expect(summary1.earnedStars).toBe(1);
    expect(summary1.bonusGems).toBe(70);
  });

  it('skips collidable prop collision when a monster occupies the same cell and caps active balls < 28 across clone_gates', () => {
    const run = createCombatRun(3, createStarterSave(), 'campaign', 9901);
    const sameCellMob = makeDummyMob('m_same', 2, 4);
    sameCellMob.hp = 900;
    sameCellMob.maxHp = 900;
    run.monsters = [sameCellMob];
    run.props = [
      {
        id: 'p_1_1_prism_bumper',
        kind: 'prism_bumper',
        col: 2,
        row: 4,
        hp: 1,
        maxHp: 1,
        turnsLeft: 4,
      },
    ];
    run.heroX = BOARD.left + 2.5 * BOARD.tileSize;
    run.ballDeck = ['normal'];
    run.events = [];

    fireVolley(run, { x: 0, y: -1 });
    for (let i = 0; i < 400 && run.phase === 'shooting'; i += 1) {
      stepCombatSimulation(run, 1 / 60);
    }

    // Must hit the monster directly without firing prop_triggered on the overlapped prism_bumper
    expect(run.events.some((e) => e.type === 'monster_damaged' && e.monsterId === 'm_same')).toBe(
      true,
    );
    expect(run.events.some((e) => e.type === 'prop_triggered')).toBe(false);

    // Stress-test 3 clone_gates with 20-ball deck -> active balls strictly <= 28
    const gateStress = createCombatRun(3, createStarterSave(), 'campaign', 9902);
    gateStress.monsters = [];
    gateStress.ballDeck = Array.from({ length: 20 }, () => 'normal' as const);
    gateStress.heroX = BOARD.left + 2.5 * BOARD.tileSize;
    gateStress.props = [
      { id: 'cg_1', kind: 'clone_gate', col: 2, row: 4, hp: 1, maxHp: 1, turnsLeft: 4 },
      { id: 'cg_2', kind: 'clone_gate', col: 2, row: 3, hp: 1, maxHp: 1, turnsLeft: 4 },
      { id: 'cg_3', kind: 'clone_gate', col: 2, row: 2, hp: 1, maxHp: 1, turnsLeft: 4 },
    ];
    fireVolley(gateStress, { x: 0, y: -1 });
    let peakActive = 0;
    for (let i = 0; i < 1200 && gateStress.phase === 'shooting'; i += 1) {
      stepCombatSimulation(gateStress, 1 / 60);
      const activeNow = gateStress.balls.filter((b) => b.active).length;
      if (activeNow > peakActive) peakActive = activeNow;
    }
    expect(peakActive).toBeLessThanOrEqual(28);
  });
});

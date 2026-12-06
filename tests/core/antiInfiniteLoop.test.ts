import { describe, expect, it } from 'vitest';
import {
  buildExpectedSaveAtChapter,
  simulateBotRun,
} from '../../src/core/balanceBots';
import { MONSTER_META, computeHeroTotalStats } from '../../src/core/catalog';
import {
  createCombatRun,
  fireVolley,
  resolveArcaneEventChoice,
  stepCombatSimulation,
} from '../../src/core/combatEngine';
import {
  BOARD,
  type MonsterEntity,
  type MonsterKind,
  gridCellCenter,
} from '../../src/core/contracts';
import { buildDefaultMagesRecord, createStarterSave } from '../../src/store/useGameStore';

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
    hp: overrides.hp ?? 999999,
    maxHp: overrides.maxHp ?? 999999,
    atk: overrides.atk ?? 100,
    isRanged:
      overrides.isRanged ??
      (overrides.kind === 'archer' ||
        overrides.kind === 'necromancer' ||
        overrides.kind === 'frost_witch'),
    hasFrontShield: overrides.hasFrontShield ?? overrides.kind === 'orc_shield',
    isHealer: overrides.isHealer ?? overrides.kind === 'shaman',
    explodesOnDeath: overrides.explodesOnDeath ?? overrides.kind === 'fire_bat',
    actionCd: overrides.actionCd ?? 2,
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

describe('Anti-Infinite-Loop Physics & Portal/Clone Safeguards', () => {
  it('1. terminates collinear portal_out -> clone_gate (x2) -> portal_in loop cleanly with portalUses <= 2, bounded balls, and zero exponential stacking', () => {
    const save = createStarterSave();
    const mages = buildDefaultMagesRecord();
    mages.void_chronomancer = {
      id: 'void_chronomancer',
      unlocked: true,
      level: 15,
      stars: 3,
      shards: 0,
    };
    save.mages = mages;
    save.activeMageId = 'void_chronomancer';
    save.unlockedKeystones = ['keystone_chain_bloom'];
    save.equipped.boots = {
      uid: 'phantom_boots',
      slot: 'boots',
      tier: 4,
      level: 5,
      relicId: 'relic_boots_phantom',
      setId: 'shadow_stalker',
    };

    const state = createCombatRun(5, save, 'campaign', 20261207);
    state.heroX = gridCellCenter(3, 6).x;
    state.heroPrevX = state.heroX;
    state.ballDeck = ['split', 'meteor', 'split', 'meteor', 'normal', 'lightning'];

    // Keep an ultra-high-HP monster on a side column so board wipe never ends the volley early,
    // plus a target near the loop so split/meteor child balls also spawn inside the loop!
    state.monsters = [
      makeMonster({ id: 'anchor_tank', kind: 'orc_shield', col: 0, row: 5, hp: 5_000_000 }),
      makeMonster({ id: 'split_trigger', kind: 'slime', col: 4, row: 2, hp: 5_000_000 }),
    ];

    // Direct 52° collinear trap:
    // portal_out (col 1, row 0) -> shoots down-right 52° straight through clone_gate_1 (col 2, row 1)
    // and clone_gate_2 (col 2, row 2) directly into portal_in (col 3, row 3)!
    state.props = [
      {
        id: 'trap_portal_out',
        kind: 'portal_out',
        col: 1,
        row: 0,
        hp: 99,
        maxHp: 99,
        turnsLeft: 6,
        linkedPropId: 'trap_portal_in',
      },
      {
        id: 'trap_clone_gate_1',
        kind: 'clone_gate',
        col: 2,
        row: 1,
        hp: 1,
        maxHp: 1,
        turnsLeft: 6,
      },
      {
        id: 'trap_clone_gate_2',
        kind: 'clone_gate',
        col: 2,
        row: 2,
        hp: 1,
        maxHp: 1,
        turnsLeft: 6,
      },
      {
        id: 'trap_portal_in',
        kind: 'portal_in',
        col: 3,
        row: 3,
        hp: 99,
        maxHp: 99,
        turnsLeft: 6,
        linkedPropId: 'trap_portal_out',
      },
    ];

    const fired = fireVolley(state, { x: 0, y: -1 });
    expect(fired).toBe(true);

    const initialUnitDmg = Math.max(1, Math.round(state.baseBallAtk * state.atkMultiplier));
    let frames = 0;
    let peakActivePlusQueued = 0;
    let maxPortalUsesObserved = 0;
    let maxBallDamageObserved = 0;
    let sawPortalTeleport = false;

    while (state.phase === 'shooting' && frames < 2000) {
      stepCombatSimulation(state, 1 / 60);
      frames += 1;

      const activeCount = state.balls.filter((b) => b.active).length;
      const totalInFlight = activeCount + state.launchQueue.length;
      if (totalInFlight > peakActivePlusQueued) {
        peakActivePlusQueued = totalInFlight;
      }

      for (const b of state.balls) {
        const pUses = b.portalUses ?? 0;
        if (pUses > maxPortalUsesObserved) maxPortalUsesObserved = pUses;
        if (pUses > 0) sawPortalTeleport = true;
        if (b.damage > maxBallDamageObserved) maxBallDamageObserved = b.damage;

        expect(pUses).toBeLessThanOrEqual(2);
        expect(b.bounces).toBeLessThanOrEqual(90);
        expect(Number.isFinite(b.damage)).toBe(true);
      }

      for (const p of state.props) {
        if (p.kind === 'clone_gate') {
          expect(p.triggersThisTurn ?? 0).toBeLessThanOrEqual(10);
        }
      }
    }

    expect(sawPortalTeleport).toBe(true);
    expect(state.phase).not.toBe('shooting');
    expect(frames).toBeLessThan(2000);
    expect(maxPortalUsesObserved).toBeLessThanOrEqual(2);
    expect(peakActivePlusQueued).toBeLessThanOrEqual(28);
    expect(maxBallDamageObserved).toBeLessThanOrEqual(initialUnitDmg * 12);

    // Also verify spawnPortalPairDeterministic avoids the 52° exit ray and collinear clone_gate
    const spawnCheck = createCombatRun(4, createStarterSave(), 'campaign', 918273);
    spawnCheck.monsters = [];
    spawnCheck.props = [
      { id: 'existing_gate', kind: 'clone_gate', col: 2, row: 2, hp: 1, maxHp: 1, turnsLeft: 5 },
    ];
    spawnCheck.pendingArcaneEvent = {
      eventId: 'sanctuary_blood_pact',
      wave: 6,
      title: '祭坛',
      subtitle: '通道',
      choices: [
        {
          id: 'pact_portal_gate',
          title: '次元通道',
          costChip: '共鸣',
          rewardChip: '虫洞',
          icon: '🌌',
          variant: 'purple',
        },
        {
          id: 'pact_holy_spring',
          title: '圣泉',
          costChip: '祈祷',
          rewardChip: '回血',
          icon: '💚',
          variant: 'green',
        },
        {
          id: 'pact_mythic_relic',
          title: '契约',
          costChip: '献祭',
          rewardChip: '遗物',
          icon: '🩸',
          variant: 'crimson',
        },
      ],
    };
    resolveArcaneEventChoice(spawnCheck, 'pact_portal_gate');
    const pIn = spawnCheck.props.find((p) => p.kind === 'portal_in');
    const pOut = spawnCheck.props.find((p) => p.kind === 'portal_out');
    expect(pIn).toBeDefined();
    expect(pOut).toBeDefined();
    if (pIn && pOut) {
      const outC = gridCellCenter(pOut.col, pOut.row, 1, 1);
      const inC = gridCellCenter(pIn.col, pIn.row, 1, 1);
      const hSign = pOut.col >= 3 ? -1 : 1;
      const rDx = hSign * Math.cos((52 * Math.PI) / 180);
      const rDy = Math.sin((52 * Math.PI) / 180);
      const relX = inC.x - outC.x;
      const relY = inC.y - outC.y;
      const t = Math.max(0, relX * rDx + relY * rDy);
      const distToRay = Math.hypot(relX - rDx * t, relY - rDy * t);
      expect(distToRay).toBeGreaterThanOrEqual(42);
    }
  });

  it('2. terminates sniper + god_lance volley cleanly with bounces <= 90 when sole target at (col 5, row 1) is walled off by prism_bumpers', () => {
    const state = createCombatRun(4, createStarterSave(), 'campaign', 445566);
    state.heroX = gridCellCenter(1, 6).x;
    state.heroPrevX = state.heroX;
    state.ballDeck = ['sniper', 'god_lance', 'sniper', 'god_lance'];

    // Sole surviving monster tucked into (col 5, row 1) behind an indestructible prism_bumper fortress
    state.monsters = [
      makeMonster({
        id: 'walled_archer',
        kind: 'archer',
        col: 5,
        row: 1,
        hp: 9_000_000,
        actionCd: 1,
      }),
    ];
    state.props = [
      { id: 'pb_1', kind: 'prism_bumper', col: 4, row: 0, hp: 1, maxHp: 1, turnsLeft: 6 },
      { id: 'pb_2', kind: 'prism_bumper', col: 4, row: 1, hp: 1, maxHp: 1, turnsLeft: 6 },
      { id: 'pb_3', kind: 'prism_bumper', col: 4, row: 2, hp: 1, maxHp: 1, turnsLeft: 6 },
      { id: 'pb_4', kind: 'prism_bumper', col: 5, row: 2, hp: 1, maxHp: 1, turnsLeft: 6 },
      { id: 'pb_5', kind: 'prism_bumper', col: 5, row: 0, hp: 1, maxHp: 1, turnsLeft: 6 },
    ];

    const fired = fireVolley(state, { x: -0.92, y: -0.39 });
    expect(fired).toBe(true);

    let frames = 0;
    let maxBouncesObserved = 0;
    let maxRedirectsObserved = 0;

    while (state.phase === 'shooting' && frames < 1600) {
      stepCombatSimulation(state, 1 / 60);
      frames += 1;

      for (const b of state.balls) {
        if (b.bounces > maxBouncesObserved) maxBouncesObserved = b.bounces;
        if ((b.homingRedirects ?? 0) > maxRedirectsObserved) {
          maxRedirectsObserved = b.homingRedirects ?? 0;
        }
        expect(b.bounces).toBeLessThanOrEqual(90);
        expect(b.homingRedirects ?? 0).toBeLessThanOrEqual(4);
        expect(Number.isFinite(b.x)).toBe(true);
        expect(Number.isFinite(b.y)).toBe(true);
      }
    }

    expect(state.phase).not.toBe('shooting');
    expect(frames).toBeLessThan(1600);
    expect(maxBouncesObserved).toBeLessThanOrEqual(90);
    expect(maxRedirectsObserved).toBeLessThanOrEqual(4);
  });

  it('3. breaks pure vertical vx = 0 column traps between wall_top and a 2x2 Boss or prism_bumper via deterministic horizontal deflection', () => {
    // Subcase A: Trapped directly between wall_top ceiling and an ultra-high-HP 2x2 Boss
    const bossState = createCombatRun(1, createStarterSave(), 'campaign', 778899);
    bossState.monsters = [
      makeMonster({
        id: 'colossal_wall_boss',
        kind: 'boss_golem',
        isBoss: true,
        col: 2,
        row: 2,
        gridW: 2,
        gridH: 2,
        hp: 50_000_000,
      }),
    ];
    bossState.props = [];
    bossState.phase = 'shooting';
    bossState.balls = [
      {
        id: 1,
        kind: 'normal',
        isMiniClone: false,
        x: gridCellCenter(2, 1, 2, 1).x,
        y: BOARD.top + 45,
        vx: 0,
        vy: -980, // Pure vertical upward into wall_top above the 2x2 Boss!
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

    let sawHorizontalDeflectionBoss = false;
    let bossFrames = 0;
    while (bossState.phase === 'shooting' && bossFrames < 800) {
      stepCombatSimulation(bossState, 1 / 60);
      bossFrames += 1;
      const b = bossState.balls[0];
      if (b && b.active && !b.returning && Math.abs(b.vx) >= 65) {
        sawHorizontalDeflectionBoss = true;
      }
      if (b) {
        expect(b.bounces).toBeLessThanOrEqual(90);
      }
    }
    expect(sawHorizontalDeflectionBoss).toBe(true);
    expect(bossState.phase).not.toBe('shooting');
    expect(bossFrames).toBeLessThan(800);

    // Subcase B: Trapped directly between wall_top ceiling and an indestructible prism_bumper
    const prismTrapState = createCombatRun(3, createStarterSave(), 'campaign', 778900);
    prismTrapState.monsters = [
      makeMonster({ id: 'side_mob', kind: 'slime', col: 0, row: 5, hp: 5_000_000 }),
    ];
    prismTrapState.props = [
      { id: 'ceil_prism', kind: 'prism_bumper', col: 3, row: 2, hp: 1, maxHp: 1, turnsLeft: 6 },
    ];
    prismTrapState.phase = 'shooting';
    prismTrapState.balls = [
      {
        id: 2,
        kind: 'normal',
        isMiniClone: false,
        x: gridCellCenter(3, 1).x,
        y: BOARD.top + 45,
        vx: 0,
        vy: 980, // Pure vertical downward onto prism_bumper top face!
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

    let sawHorizontalDeflectionPrism = false;
    let prismFrames = 0;
    while (prismTrapState.phase === 'shooting' && prismFrames < 800) {
      stepCombatSimulation(prismTrapState, 1 / 60);
      prismFrames += 1;
      const b = prismTrapState.balls[0];
      if (b && b.active && !b.returning && Math.abs(b.vx) >= 65) {
        sawHorizontalDeflectionPrism = true;
      }
    }
    expect(sawHorizontalDeflectionPrism).toBe(true);
    expect(prismTrapState.phase).not.toBe('shooting');
    expect(prismFrames).toBeLessThan(800);
  });

  it('4. produces deterministic bot runs and monotonically scaling expected progression saves', () => {
    const ch1Save = buildExpectedSaveAtChapter(1);
    const ch5Save = buildExpectedSaveAtChapter(5);
    const ch20Save = buildExpectedSaveAtChapter(20);

    const s1 = computeHeroTotalStats(ch1Save);
    const s5 = computeHeroTotalStats(ch5Save);
    const s20 = computeHeroTotalStats(ch20Save);

    expect(s1).toEqual({ atk: 100, maxHp: 1000 });
    expect(s5.atk).toBeGreaterThan(s1.atk);
    expect(s5.maxHp).toBeGreaterThan(s1.maxHp);
    expect(s20.atk).toBeGreaterThan(s5.atk);
    expect(s20.maxHp).toBeGreaterThan(s5.maxHp);

    // Identical seed produces 100% identical BotRunSummary
    const medA = simulateBotRun(1, ch1Save, 'medium', 123456);
    const medB = simulateBotRun(1, ch1Save, 'medium', 123456);
    expect(medA).toEqual(medB);

    const lookA = simulateBotRun(1, ch1Save, 'lookahead', 123456);
    expect(lookA.win).toBe(true);
    expect(lookA.waveReached).toBe(10);
  });
});

import { describe, expect, it } from 'vitest';
import { BALL_META, MONSTER_META } from '../../src/core/catalog';
import {
  computeAimPreview,
  createCombatRun,
  fireVolley,
  recallVolleyEarly,
  stepCombatSimulation,
} from '../../src/core/combatEngine';
import {
  BOARD,
  type BallKind,
  type CombatRunState,
  type MonsterEntity,
  type MonsterKind,
  gridCellCenter,
} from '../../src/core/contracts';
import { buildDefaultMagesRecord, createStarterSave } from '../../src/store/useGameStore';

function makeMonster(
  overrides: Partial<MonsterEntity> & { id: string; kind: MonsterKind; col: number; row: number },
): MonsterEntity {
  return {
    ...overrides,
    id: overrides.id,
    kind: overrides.kind,
    name: overrides.name ?? MONSTER_META[overrides.kind].name,
    isBoss: Boolean(overrides.isBoss),
    isMiniBoss: Boolean(overrides.isMiniBoss),
    col: overrides.col,
    row: overrides.row,
    gridW: overrides.gridW ?? 1,
    gridH: overrides.gridH ?? 1,
    hp: overrides.hp ?? 500,
    maxHp: overrides.maxHp ?? 500,
    atk: overrides.atk ?? 110,
    isRanged:
      overrides.isRanged ??
      (overrides.kind === 'archer' ||
        overrides.kind === 'necromancer' ||
        overrides.kind === 'frost_witch'),
    hasFrontShield: overrides.hasFrontShield ?? overrides.kind === 'orc_shield',
    isHealer: overrides.isHealer ?? overrides.kind === 'shaman',
    explodesOnDeath: overrides.explodesOnDeath ?? overrides.kind === 'fire_bat',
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

function stepUntilShootingEnds(state: CombatRunState, maxSteps = 2500): number {
  let steps = 0;
  while (state.phase === 'shooting' && steps < maxSteps) {
    stepCombatSimulation(state, 1 / 60);
    steps += 1;
  }
  return steps;
}

function stepToNextInteractivePhase(state: CombatRunState, maxSteps = 3000): void {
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

describe('Physics & Swept Rounded-Rect CCD Domain Suite', () => {
  it('resolves 1,000 trajectories across shallow and steep angles with zero tunneling or infinite loops', () => {
    const save = createStarterSave();

    for (let i = 0; i < 1000; i += 1) {
      const state = createCombatRun(1, save, 'campaign', 1000 + i);
      state.ballDeck = ['normal'];
      state.props = [];
      state.monsters = [
        makeMonster({ id: 'm1', kind: 'orc_shield', col: 1, row: 2, hp: 5000, maxHp: 5000 }),
        makeMonster({ id: 'm2', kind: 'slime', col: 2, row: 2, hp: 5000, maxHp: 5000 }),
        makeMonster({
          id: 'm3',
          kind: 'boss_minotaur',
          col: 4,
          row: 1,
          gridW: 2,
          gridH: 2,
          isBoss: true,
          hp: 9000,
          maxHp: 9000,
        }),
      ];

      // Sweep from 2 degrees (ultra-shallow clamped to >= 10 deg) up to 178 degrees
      const deg = 2 + (176 * i) / 999;
      const rad = (deg * Math.PI) / 180;
      const aimVec = { x: Math.cos(rad), y: -Math.sin(rad) };

      const preview = computeAimPreview(state, aimVec);
      expect(preview.segments.length).toBeGreaterThanOrEqual(2);

      const fired = fireVolley(state, aimVec);
      expect(fired).toBe(true);

      let ticks = 0;
      while (state.phase === 'shooting' && ticks < 2000) {
        stepCombatSimulation(state, 1 / 60);
        ticks += 1;

        for (const b of state.balls) {
          if (!b.active) continue;
          expect(Number.isFinite(b.x)).toBe(true);
          expect(Number.isFinite(b.y)).toBe(true);
          expect(b.x).toBeGreaterThanOrEqual(BOARD.left + b.radius - 0.5);
          expect(b.x).toBeLessThanOrEqual(BOARD.right - b.radius + 0.5);
          if (!b.returning) {
            expect(b.y).toBeGreaterThanOrEqual(BOARD.top + b.radius - 0.5);
          }
        }
      }

      expect(state.phase).not.toBe('shooting');
      expect(ticks).toBeLessThan(2000);
      expect(state.firstLandedBallX).not.toBeNull();
      expect(state.firstLandedBallX!).toBeGreaterThanOrEqual(BOARD.left + 32);
      expect(state.firstLandedBallX!).toBeLessThanOrEqual(BOARD.right - 32);
    }
  }, 60_000);

  it('enforces shallow-angle nudges, flush wall-pin guard, auto 2x/3x escalation, userSpeedScale = 2, and aim-line parity', () => {
    const baseSave = createStarterSave();

    // 1. Shallow horizontal wall bounce nudge (|vy| >= 95 px/s)
    const shallowState = createCombatRun(1, baseSave, 42);
    shallowState.phase = 'shooting';
    shallowState.monsters = [];
    shallowState.props = [];
    shallowState.balls = [
      {
        id: 1,
        kind: 'normal',
        isMiniClone: false,
        x: BOARD.left + 40,
        y: BOARD.top + 180,
        vx: -979.5,
        vy: -20,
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
    let sawNudgedVy = false;
    for (let i = 0; i < 420 && shallowState.phase === 'shooting'; i += 1) {
      stepCombatSimulation(shallowState, 1 / 60);
      if (shallowState.balls[0] && Math.abs(shallowState.balls[0].vy) >= 95) {
        sawNudgedVy = true;
      }
    }
    expect(sawNudgedVy).toBe(true);
    expect(shallowState.phase).not.toBe('shooting');

    // 2. Wall-pinned micro-oscillation guard when monster is flush against col 0
    const pinRun = createCombatRun(1, baseSave, 43);
    pinRun.props = [];
    pinRun.monsters = [
      makeMonster({ id: 'm_flush0', kind: 'slime', col: 0, row: 2, hp: 99999, maxHp: 99999 }),
    ];
    pinRun.phase = 'shooting';
    pinRun.balls = [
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
    stepCombatSimulation(pinRun, 1 / 60);
    expect(pinRun.balls[0]!.bounces).toBeLessThan(8);

    // 3. Auto speedScale escalation past 4000ms (2x) and 7000ms (3x)
    const speedTest = createCombatRun(1, baseSave, 99);
    speedTest.phase = 'shooting';
    speedTest.flightElapsedMs = 4100;
    speedTest.balls = [
      {
        id: 2,
        kind: 'normal',
        isMiniClone: false,
        x: 330,
        y: 500,
        vx: 0,
        vy: -980,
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
    stepCombatSimulation(speedTest, 1 / 60);
    expect(speedTest.speedScale).toBe(2);
    speedTest.flightElapsedMs = 7100;
    stepCombatSimulation(speedTest, 1 / 60);
    expect(speedTest.speedScale).toBe(3);

    // 4. userSpeedScale = 2 persists across fireVolley and subsequent turns
    const userFastRun = createCombatRun(2, baseSave, 'campaign', 105);
    userFastRun.userSpeedScale = 2;
    userFastRun.speedScale = 2;
    fireVolley(userFastRun, { x: 0.1, y: -1 });
    expect(userFastRun.speedScale).toBe(2);
    userFastRun.balls = [];
    userFastRun.launchQueue = [];
    stepToNextInteractivePhase(userFastRun);
    expect(userFastRun.phase).toBe('aiming');
    expect(userFastRun.speedScale).toBe(2);

    // 5. Aim-line parity: Void Chronomancer gains +1 extra bounce segment over baseline
    const basePreview = computeAimPreview(createCombatRun(2, baseSave, 'campaign', 201), {
      x: 0.65,
      y: -0.75,
    });
    const lunaSave = createStarterSave();
    const mages = buildDefaultMagesRecord();
    mages.void_chronomancer = {
      id: 'void_chronomancer',
      unlocked: true,
      level: 1,
      stars: 1,
      shards: 0,
    };
    lunaSave.mages = mages;
    lunaSave.activeMageId = 'void_chronomancer';
    const lunaRun = createCombatRun(2, lunaSave, 'campaign', 201);
    lunaRun.monsters = [];
    lunaRun.props = [];
    const baseCleanRun = createCombatRun(2, baseSave, 'campaign', 201);
    baseCleanRun.monsters = [];
    baseCleanRun.props = [];
    expect(computeAimPreview(lunaRun, { x: 0.65, y: -0.75 }).segments.length).toBe(
      computeAimPreview(baseCleanRun, { x: 0.65, y: -0.75 }).segments.length + 1,
    );
    expect(basePreview.segments.length).toBeGreaterThanOrEqual(2);
  });

  it('resolves all 10 base special balls, 8 mythic combo balls, directional shields, and wallBounceBonus cap', () => {
    const comboBallKinds = (Object.keys(BALL_META) as BallKind[]).filter(
      (k) => BALL_META[k].isAwakeningCombo,
    );
    expect(comboBallKinds).toEqual([
      'blizzard',
      'meteor',
      'cross_laser',
      'god_lance',
      'supernova',
      'frostfire_orb',
      'railgun_pulse',
      'magma_drill',
    ]);
    expect(comboBallKinds).toHaveLength(8);
    function runSingleBall(
      kind: BallKind,
      monsters: MonsterEntity[],
      aimVec = { x: 0, y: -1 },
      heroX = gridCellCenter(2, 6).x,
    ): CombatRunState {
      const state = createCombatRun(1, createStarterSave(), 777);
      state.heroX = heroX;
      state.heroPrevX = heroX;
      state.critRate = 0;
      state.wallBounceBonus = 0;
      state.props = [];
      state.ballDeck = [kind];
      state.monsters = monsters;
      state.events = [];
      fireVolley(state, aimVec);
      stepUntilShootingEnds(state);
      return state;
    }

    // Directional orc_shield: 30% front block, 130% top/back flank, drill ignores shield (115 dmg)
    const frontBlocked = runSingleBall('normal', [
      makeMonster({ id: 'orc1', kind: 'orc_shield', col: 2, row: 3, hp: 1000, maxHp: 1000 }),
    ]);
    const blockedEv = frontBlocked.events.find(
      (e) => e.type === 'monster_damaged' && e.monsterId === 'orc1',
    );
    expect(blockedEv?.type === 'monster_damaged' && blockedEv.isShieldBlocked).toBe(true);
    expect(blockedEv?.type === 'monster_damaged' && blockedEv.damage).toBe(30);

    const flankState = createCombatRun(1, createStarterSave(), 888);
    flankState.critRate = 0;
    flankState.wallBounceBonus = 0;
    flankState.props = [];
    flankState.monsters = [
      makeMonster({ id: 'orc_flank', kind: 'orc_shield', col: 2, row: 4, hp: 1000, maxHp: 1000 }),
    ];
    flankState.phase = 'shooting';
    flankState.events = [];
    flankState.balls = [
      {
        id: 1,
        kind: 'normal',
        isMiniClone: false,
        x: gridCellCenter(2, 1).x,
        y: gridCellCenter(2, 1).y,
        vx: 0,
        vy: 980,
        radius: BOARD.ballRadius,
        damage: 100,
        bounces: 1,
        shallowWallHits: 0,
        specialUsed: false,
        piercedIds: new Set<string>(),
        returning: false,
        active: true,
      },
    ];
    stepUntilShootingEnds(flankState);
    const flankHit = flankState.events.find(
      (e) => e.type === 'monster_damaged' && e.monsterId === 'orc_flank',
    );
    expect(flankHit?.type === 'monster_damaged' && flankHit.isFlankCrit).toBe(true);
    expect(flankHit?.type === 'monster_damaged' && flankHit.damage).toBe(130);

    const drillState = runSingleBall('drill', [
      makeMonster({ id: 'orc_f', kind: 'orc_shield', col: 2, row: 4, hp: 1000, maxHp: 1000 }),
      makeMonster({ id: 'back_a', kind: 'archer', col: 2, row: 1, hp: 1000, maxHp: 1000 }),
    ]);
    const drillOrcHit = drillState.events.find(
      (e) => e.type === 'monster_damaged' && e.monsterId === 'orc_f',
    );
    expect(drillOrcHit?.type === 'monster_damaged' && drillOrcHit.isShieldBlocked).toBe(false);
    // v7.0: Starter T1 Staff carries inherent +6% elemDmgBonus on special balls -> Math.round(100 * 1.06 * 1.15) = 122
    expect(drillOrcHit?.type === 'monster_damaged' && drillOrcHit.damage).toBe(122);
    expect(
      drillState.events.some((e) => e.type === 'monster_damaged' && e.monsterId === 'back_a'),
    ).toBe(true);

    // Lightning, Fire + Burn tick, Ice freeze, Laser H/V, Split, Blackhole, Sniper
    const lightState = runSingleBall('lightning', [
      makeMonster({ id: 't1', kind: 'slime', col: 2, row: 3, hp: 900, maxHp: 900 }),
      makeMonster({ id: 't2', kind: 'slime', col: 4, row: 3, hp: 900, maxHp: 900 }),
    ]);
    expect(lightState.events.some((e) => e.type === 'vfx_lightning')).toBe(true);
    expect(lightState.monsters.find((m) => m.id === 't2')!.hp).toBeLessThan(900);

    const fireState = runSingleBall('fire', [
      makeMonster({ id: 'c1', kind: 'slime', col: 2, row: 3, hp: 900, maxHp: 900 }),
      makeMonster({ id: 'c2', kind: 'slime', col: 3, row: 3, hp: 900, maxHp: 900 }),
    ]);
    const adjFire = fireState.monsters.find((m) => m.id === 'c2')!;
    const hpAfterSplash = adjFire.hp;
    expect(adjFire.burnTurns).toBe(2);
    stepToNextInteractivePhase(fireState);
    expect(adjFire.hp).toBeLessThan(hpAfterSplash);

    const iceMob = makeMonster({
      id: 'ice_a',
      kind: 'archer',
      col: 2,
      row: 3,
      hp: 900,
      maxHp: 900,
      actionCd: 1,
    });
    const iceState = runSingleBall('ice', [iceMob]);
    expect(iceMob.frozenTurns).toBeGreaterThanOrEqual(1);
    const hpBeforeTurn = iceState.heroHp;
    stepToNextInteractivePhase(iceState);
    expect(iceState.heroHp).toBe(hpBeforeTurn);
    expect(iceMob.row).toBe(3);

    const hLaser = runSingleBall('laser_h', [
      makeMonster({ id: 'hl1', kind: 'slime', col: 2, row: 3, hp: 900, maxHp: 900 }),
      makeMonster({ id: 'hl2', kind: 'slime', col: 5, row: 3, hp: 900, maxHp: 900 }),
    ]);
    expect(hLaser.monsters.find((m) => m.id === 'hl2')!.hp).toBeLessThan(900);

    const vLaser = runSingleBall('laser_v', [
      makeMonster({ id: 'vl1', kind: 'slime', col: 2, row: 4, hp: 900, maxHp: 900 }),
      makeMonster({ id: 'vl2', kind: 'slime', col: 2, row: 1, hp: 900, maxHp: 900 }),
    ]);
    expect(vLaser.monsters.find((m) => m.id === 'vl2')!.hp).toBeLessThan(900);

    const bhSide = makeMonster({ id: 'bhs', kind: 'slime', col: 4, row: 3, hp: 900, maxHp: 900 });
    runSingleBall('blackhole', [
      makeMonster({ id: 'bhc', kind: 'slime', col: 2, row: 3, hp: 900, maxHp: 900 }),
      bhSide,
    ]);
    expect(bhSide.col).toBe(3);

    const sniperTarget = makeMonster({
      id: 'snp',
      kind: 'archer',
      col: 5,
      row: 0,
      hp: 900,
      maxHp: 900,
    });
    runSingleBall('sniper', [sniperTarget], { x: -0.85, y: -0.52 }, gridCellCenter(1, 6).x);
    expect(sniperTarget.hp).toBeLessThan(900);

    // 8 Mythic Awakening Combo Balls (blizzard, meteor, cross_laser, god_lance, supernova, frostfire_orb, railgun_pulse, magma_drill)
    const bliz = runSingleBall('blizzard', [
      makeMonster({ id: 'bz0', kind: 'slime', col: 2, row: 3, hp: 900, maxHp: 900 }),
      makeMonster({ id: 'bz1', kind: 'slime', col: 0, row: 2, hp: 900, maxHp: 900 }),
      makeMonster({ id: 'bz2', kind: 'slime', col: 1, row: 2, hp: 900, maxHp: 900 }),
      makeMonster({ id: 'bz3', kind: 'slime', col: 4, row: 2, hp: 900, maxHp: 900 }),
      makeMonster({ id: 'bz4', kind: 'slime', col: 5, row: 2, hp: 900, maxHp: 900 }),
    ]);
    expect(bliz.events.some((e) => e.type === 'vfx_lightning' && e.chain.length === 6)).toBe(true);

    const meteorRun = runSingleBall('meteor', [
      makeMonster({ id: 'mt0', kind: 'slime', col: 2, row: 3, hp: 1200, maxHp: 1200 }),
      makeMonster({ id: 'mt1', kind: 'slime', col: 3, row: 3, hp: 1200, maxHp: 1200 }),
    ]);
    expect(meteorRun.events.some((e) => e.type === 'vfx_explosion')).toBe(true);
    expect(meteorRun.monsters.find((m) => m.id === 'mt1')!.burnTurns).toBeGreaterThanOrEqual(1);

    const cross = runSingleBall('cross_laser', [
      makeMonster({ id: 'cm', kind: 'slime', col: 2, row: 3, hp: 900, maxHp: 900 }),
      makeMonster({ id: 'cr', kind: 'slime', col: 5, row: 3, hp: 900, maxHp: 900 }),
      makeMonster({ id: 'cc', kind: 'slime', col: 2, row: 0, hp: 900, maxHp: 900 }),
    ]);
    expect(cross.monsters.find((m) => m.id === 'cr')!.hp).toBeLessThan(900);
    expect(cross.monsters.find((m) => m.id === 'cc')!.hp).toBeLessThan(900);

    const lance = runSingleBall('god_lance', [
      makeMonster({ id: 'gls', kind: 'orc_shield', col: 2, row: 4, hp: 1000, maxHp: 1000 }),
      makeMonster({
        id: 'glb',
        kind: 'boss_golem',
        isBoss: true,
        col: 4,
        row: 1,
        gridW: 2,
        gridH: 2,
        hp: 9000,
        maxHp: 9000,
      }),
    ]);
    const bossLanceHit = lance.events.find(
      (e) => e.type === 'monster_damaged' && e.monsterId === 'glb',
    );
    // v7.0: starter T1 Staff +6% elemDmgBonus scales god_lance 2.8x boss hit -> Math.round(100 * 1.06 * 2.8) = 297
    expect(bossLanceHit?.type === 'monster_damaged' && bossLanceHit.damage).toBe(297);

    const snSide = makeMonster({ id: 'sns', kind: 'slime', col: 4, row: 3, hp: 2000, maxHp: 2000 });
    runSingleBall('supernova', [
      makeMonster({ id: 'snm', kind: 'slime', col: 2, row: 3, hp: 2000, maxHp: 2000 }),
      snSide,
    ]);
    expect(snSide.col).toBe(3);
    expect(snSide.burnTurns).toBe(2);

    const ffAdj = makeMonster({
      id: 'ff_adj',
      kind: 'frost_revenant',
      col: 3,
      row: 3,
      hp: 2000,
      maxHp: 2000,
      frostArmorActive: true,
    });
    const ffRun = runSingleBall('frostfire_orb', [
      makeMonster({ id: 'ff_main', kind: 'slime', col: 2, row: 3, hp: 2000, maxHp: 2000 }),
      ffAdj,
    ]);
    expect(ffRun.events.some((e) => e.type === 'vfx_explosion')).toBe(true);
    expect(ffAdj.hp).toBeLessThan(2000);
    expect(ffAdj.burnTurns).toBeGreaterThanOrEqual(1);
    expect(ffAdj.frostArmorActive).toBe(false);

    const rgRow = makeMonster({ id: 'rg_row', kind: 'slime', col: 5, row: 3, hp: 2000, maxHp: 2000 });
    const rgChain = makeMonster({ id: 'rg_chain', kind: 'slime', col: 1, row: 1, hp: 2000, maxHp: 2000 });
    const rgRun = runSingleBall('railgun_pulse', [
      makeMonster({ id: 'rg_main', kind: 'slime', col: 2, row: 3, hp: 2000, maxHp: 2000 }),
      rgRow,
      rgChain,
    ]);
    expect(rgRun.events.some((e) => e.type === 'vfx_laser' && e.isHorizontal)).toBe(true);
    expect(rgRun.events.some((e) => e.type === 'vfx_lightning')).toBe(true);
    expect(rgRow.hp).toBeLessThan(2000);
    expect(rgRow.superconductTurns).toBeGreaterThanOrEqual(2);
    expect(rgChain.hp).toBeLessThan(2000);

    const mdBack = makeMonster({ id: 'md_back', kind: 'archer', col: 2, row: 1, hp: 2000, maxHp: 2000 });
    const mdFront = makeMonster({ id: 'md_orc', kind: 'orc_shield', col: 2, row: 4, hp: 2000, maxHp: 2000 });
    const mdRun = runSingleBall('magma_drill', [mdFront, mdBack]);
    expect(mdRun.events.some((e) => e.type === 'vfx_explosion')).toBe(true);
    expect(mdFront.burnTurns).toBeGreaterThanOrEqual(2);
    expect(mdBack.hp).toBeLessThan(2000);

    // wallBounceBonus multi-wall scaling capped at <= 3.2x
    const bounceCapState = createCombatRun(1, createStarterSave(), 951);
    bounceCapState.wallBounceBonus = 0.5;
    bounceCapState.monsters = [];
    bounceCapState.props = [];
    bounceCapState.ballDeck = ['normal'];
    fireVolley(bounceCapState, { x: 0.92, y: -0.39 });
    let maxBallDmg = 100;
    for (let i = 0; i < 500 && bounceCapState.phase === 'shooting'; i += 1) {
      stepCombatSimulation(bounceCapState, 1 / 60);
      if (bounceCapState.balls[0] && bounceCapState.balls[0].damage > maxBallDmg) {
        maxBallDmg = bounceCapState.balls[0].damage;
      }
    }
    expect(maxBallDmg).toBeGreaterThan(100);
    expect(maxBallDmg).toBeLessThanOrEqual(320);
  });

  it('resolves classic board props, wormhole portals, monster-prop footprint rules, and <= 28 active ball caps', () => {
    const baseSave = createStarterSave();

    // 1. prism_bumper (+22% dmg), powder_keg (4.8x + lava_ember 195 radius), stone_pillar (3-hit break -> mana + gold)
    const prismState = createCombatRun(3, baseSave, 'campaign', 601);
    prismState.monsters = [];
    prismState.wallBounceBonus = 0;
    prismState.heroX = gridCellCenter(2, 6).x;
    prismState.ballDeck = ['normal'];
    prismState.props = [
      { id: 'p_prism', kind: 'prism_bumper', col: 2, row: 4, hp: 1, maxHp: 1, turnsLeft: 4 },
    ];
    fireVolley(prismState, { x: 0, y: -1 });
    let boostedDmg = 100;
    for (let i = 0; i < 300 && prismState.phase === 'shooting'; i += 1) {
      stepCombatSimulation(prismState, 1 / 60);
      if (prismState.balls[0] && prismState.balls[0].damage > boostedDmg) {
        boostedDmg = prismState.balls[0].damage;
      }
    }
    expect(boostedDmg).toBe(122);

    const kegState = createCombatRun(3, baseSave, 'campaign', 602);
    kegState.modifierId = 'lava_ember';
    kegState.heroX = gridCellCenter(2, 6).x;
    kegState.ballDeck = ['normal'];
    const victim = makeMonster({ id: 'kv', kind: 'slime', col: 3, row: 4, hp: 1000, maxHp: 1000 });
    kegState.monsters = [victim];
    kegState.props = [
      { id: 'p_keg', kind: 'powder_keg', col: 2, row: 4, hp: 1, maxHp: 1, turnsLeft: 5 },
    ];
    fireVolley(kegState, { x: 0, y: -1 });
    stepUntilShootingEnds(kegState);
    expect(victim.hp).toBe(520);
    expect(kegState.events.some((e) => e.type === 'vfx_explosion' && e.radius === 195)).toBe(true);

    const pillarState = createCombatRun(3, baseSave, 'campaign', 603);
    pillarState.monsters = [];
    pillarState.manaCharge = 20;
    pillarState.heroX = gridCellCenter(2, 6).x;
    pillarState.ballDeck = ['normal', 'normal', 'normal'];
    pillarState.props = [
      { id: 'p_pil', kind: 'stone_pillar', col: 2, row: 4, hp: 3, maxHp: 3, turnsLeft: 6 },
    ];
    fireVolley(pillarState, { x: 0, y: -1 });
    stepUntilShootingEnds(pillarState);
    expect(pillarState.props).toHaveLength(0);
    expect(pillarState.manaCharge).toBeGreaterThanOrEqual(25); // 20 + 5 pillar shatter charge
    expect(pillarState.goldCollected).toBeGreaterThan(0);

    // 2. Wormhole portal pair teleports ball behind frontline
    const portalRun = createCombatRun(3, baseSave, 'campaign', 604);
    portalRun.monsters = [
      makeMonster({ id: 'back_d', kind: 'slime', col: 0, row: 3, hp: 9999, maxHp: 9999 }),
    ];
    portalRun.props = [
      {
        id: 'p_in',
        kind: 'portal_in',
        col: 2,
        row: 5,
        hp: 99,
        maxHp: 99,
        turnsLeft: 5,
        linkedPropId: 'p_out',
      },
      { id: 'p_out', kind: 'portal_out', col: 4, row: 0, hp: 99, maxHp: 99, turnsLeft: 5 },
    ];
    portalRun.ballDeck = ['normal'];
    portalRun.heroX = BOARD.left + 2.5 * BOARD.tileSize;
    fireVolley(portalRun, { x: 0, y: -1 });
    stepUntilShootingEnds(portalRun, 120);
    expect(portalRun.events.some((e) => e.type === 'portal_teleported')).toBe(true);

    // 3. Monster occupying same cell skips collidable prop; marching onto keg/pillar resolves them
    const overlapRun = createCombatRun(3, baseSave, 'campaign', 9901);
    overlapRun.monsters = [
      makeMonster({ id: 'm_same', kind: 'slime', col: 2, row: 4, hp: 900, maxHp: 900 }),
    ];
    overlapRun.props = [
      { id: 'p_ov', kind: 'prism_bumper', col: 2, row: 4, hp: 1, maxHp: 1, turnsLeft: 4 },
    ];
    overlapRun.heroX = BOARD.left + 2.5 * BOARD.tileSize;
    overlapRun.ballDeck = ['normal'];
    overlapRun.events = [];
    fireVolley(overlapRun, { x: 0, y: -1 });
    stepUntilShootingEnds(overlapRun, 400);
    expect(
      overlapRun.events.some((e) => e.type === 'monster_damaged' && e.monsterId === 'm_same'),
    ).toBe(true);
    expect(overlapRun.events.some((e) => e.type === 'prop_triggered')).toBe(false);

    const marchPropRun = createCombatRun(3, baseSave, 'campaign', 3003);
    const marcher = makeMonster({ id: 'km', kind: 'slime', col: 2, row: 2, hp: 900, maxHp: 900 });
    marchPropRun.monsters = [
      marcher,
      makeMonster({ id: 'pm', kind: 'orc_shield', col: 4, row: 2, hp: 900, maxHp: 900 }),
    ];
    marchPropRun.props = [
      { id: 'keg_3', kind: 'powder_keg', col: 2, row: 3, hp: 1, maxHp: 1, turnsLeft: 5 },
      { id: 'pil_3', kind: 'stone_pillar', col: 4, row: 3, hp: 3, maxHp: 3, turnsLeft: 6 },
    ];
    fireVolley(marchPropRun, { x: -0.92, y: -0.39 });
    recallVolleyEarly(marchPropRun);
    stepToNextInteractivePhase(marchPropRun);
    expect(marchPropRun.props.find((p) => p.id === 'keg_3')).toBeUndefined();
    expect(marchPropRun.props.find((p) => p.id === 'pil_3')).toBeUndefined();
    expect(marcher.hp).toBeLessThan(900);

    // 4. Active + queued ball cap strictly <= 28 across triple clone_gates and meteor/split decks
    const gateStress = createCombatRun(3, baseSave, 'campaign', 9902);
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

    const meteorCap = createCombatRun(1, baseSave, 'campaign', 3005);
    meteorCap.props = [];
    meteorCap.heroX = gridCellCenter(2, 6).x;
    meteorCap.ballDeck = Array.from({ length: 27 }, (_, idx) =>
      idx % 2 === 0 ? 'meteor' : 'split',
    );
    meteorCap.monsters = [
      makeMonster({ id: 'cap_wall', kind: 'slime', col: 2, row: 3, hp: 50000, maxHp: 50000 }),
    ];
    fireVolley(meteorCap, { x: 0, y: -1 });
    let peakActivePlusQueued = 0;
    for (let i = 0; i < 900 && meteorCap.phase === 'shooting'; i += 1) {
      stepCombatSimulation(meteorCap, 1 / 60);
      const total = meteorCap.balls.filter((b) => b.active).length + meteorCap.launchQueue.length;
      if (total > peakActivePlusQueued) peakActivePlusQueued = total;
    }
    expect(peakActivePlusQueued).toBeLessThanOrEqual(28);
  });
});

import { describe, expect, it } from 'vitest';
import {
  CHAPTER_CONFIGS,
  GEAR_META,
  MONSTER_META,
  PET_META,
  REALM_CONFIGS,
  SKILL_UPGRADES,
  TALENT_META,
  TIER_META,
  computeHeroTotalStats,
  computePieceStat,
  getChapterById,
} from '../../src/core/catalog.ts';
import {
  applySkillChoice,
  castActiveMageNova,
  computeAimPreview,
  computeIncomingThreat,
  createCombatRun,
  fireVolley,
  recallVolleyEarly,
  stepCombatSimulation,
} from '../../src/core/combatEngine.ts';
import {
  BOARD,
  type BallKind,
  type CombatRunState,
  type GearSlotId,
  type MonsterEntity,
  type MonsterKind,
  type PersistentSave,
  type TalentNodeId,
  gridCellCenter,
} from '../../src/core/contracts.ts';

function makeStarterSave(): PersistentSave {
  const slots: GearSlotId[] = ['staff', 'robe', 'ring', 'crown', 'bracer', 'boots'];
  const equipped = {} as Record<GearSlotId, PersistentSave['equipped'][GearSlotId]>;
  for (const slot of slots) {
    equipped[slot] = {
      uid: `starter_${slot}`,
      slot,
      tier: 1,
      level: 1,
    };
  }
  const talents: Record<TalentNodeId, number> = {
    might: 0,
    vitality: 0,
    arsenal: 0,
    precision: 0,
    ricochet: 0,
    aegis: 0,
    mana_flow: 0,
    fortune: 0,
    giant_slayer: 0,
  };
  return {
    gold: 0,
    gems: 0,
    crystals: 0,
    unlockedChapter: 1,
    selectedChapter: 1,
    bestWaves: {},
    chapterStars: {},
    claimedStarMilestones: [],
    endlessBestWave: 0,
    equipped,
    inventory: [],
    activePetId: 'ice_dragon',
    unlockedPets: {
      ice_dragon: 1,
      flame_fox: 0,
      thunder_owl: 0,
      gold_slime: 0,
    },
    talents,
    tutorialStep: 'step1_drag_aim',
    soundMuted: false,
    hapticsEnabled: true,
  };
}

function makeDummyMonster(
  overrides: Partial<MonsterEntity> & { id: string; kind: MonsterKind; col: number; row: number },
): MonsterEntity {
  const isBoss = Boolean(overrides.isBoss);
  const isMiniBoss = Boolean(overrides.isMiniBoss);
  return {
    id: overrides.id,
    kind: overrides.kind,
    name: overrides.name ?? MONSTER_META[overrides.kind].name,
    isBoss,
    isMiniBoss,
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
    stoneSkinActive:
      overrides.stoneSkinActive ?? (overrides.kind === 'gargoyle' ? false : undefined),
    blinkReady: overrides.blinkReady ?? (overrides.kind === 'void_assassin' ? true : undefined),
    escapeTurnsLeft:
      overrides.escapeTurnsLeft ?? (overrides.kind === 'mimic_chest' ? 3 : undefined),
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

describe('Catalog & Progression Metadata', () => {
  it('defines 200 chapters across 10 realms, 15 monsters, 6 gear slots, 5 tiers, 4 pets, 9 talents, and 26 skill upgrades', () => {
    expect(CHAPTER_CONFIGS).toHaveLength(200);
    expect(REALM_CONFIGS).toHaveLength(10);
    expect(CHAPTER_CONFIGS[0]!.name).toBe('幽暗石牢');
    expect(getChapterById(0).maxWaves).toBe(999);

    expect(Object.keys(MONSTER_META)).toHaveLength(15);
    expect(Object.keys(GEAR_META)).toHaveLength(6);
    expect(Object.keys(TIER_META)).toHaveLength(5);
    expect(Object.keys(PET_META)).toHaveLength(4);
    expect(TALENT_META).toHaveLength(9);

    expect(SKILL_UPGRADES).toHaveLength(26);
    for (const skill of SKILL_UPGRADES) {
      expect(skill.title.length).toBeLessThanOrEqual(5);
      expect(skill.deltaChip.length).toBeLessThanOrEqual(8);
    }

    const save = makeStarterSave();
    const stats = computeHeroTotalStats(save);
    expect(stats.atk).toBe(100);
    expect(stats.maxHp).toBe(1000);

    const upgradedStaffStat = computePieceStat({
      uid: 'epic_staff',
      slot: 'staff',
      tier: 3,
      level: 5,
    });
    expect(upgradedStaffStat).toBeGreaterThan(computePieceStat(save.equipped.staff));
  });
});

describe('1,000-Angle Swept CCD Anti-Tunneling & Zero Infinite-Loop Stress Test', () => {
  it('resolves 1,000 trajectories across shallow and steep angles with zero tunneling or infinite loops', () => {
    const save = makeStarterSave();

    for (let i = 0; i < 1000; i += 1) {
      const state = createCombatRun(1, save, 'campaign', 1000 + i);
      state.ballDeck = ['normal'];
      state.monsters = [
        makeDummyMonster({ id: 'm1', kind: 'orc_shield', col: 1, row: 2, hp: 5000, maxHp: 5000 }),
        makeDummyMonster({ id: 'm2', kind: 'slime', col: 2, row: 2, hp: 5000, maxHp: 5000 }),
        makeDummyMonster({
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

      // Sweep from 2 degrees (ultra-shallow clamped to 10 deg) up to 178 degrees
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
  });

  it('nudges shallow horizontal wall bounces and triggers 2x/3x flight speed-up on long volleys', () => {
    const state = createCombatRun(1, makeStarterSave(), 42);
    state.phase = 'shooting';
    state.balls = [
      {
        id: 1,
        kind: 'normal',
        isMiniClone: false,
        x: BOARD.left + 40,
        y: BOARD.top + 180,
        vx: -979.5,
        vy: -20, // ultra shallow (< 95 px/s)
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
    state.monsters = [];

    // Step up to 7 seconds to cross > 4000ms threshold and verify shallow bounce resolves cleanly
    let sawNudgedVy = false;
    for (let i = 0; i < 420; i += 1) {
      if (state.phase !== 'shooting') break;
      stepCombatSimulation(state, 1 / 60);
      if (state.balls[0] && Math.abs(state.balls[0].vy) >= 95) {
        sawNudgedVy = true;
      }
    }
    expect(sawNudgedVy).toBe(true);
    expect(state.phase).not.toBe('shooting');

    // Verify auto speedScale escalation past 4000ms and 7000ms
    const speedTest = createCombatRun(1, makeStarterSave(), 99);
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
  });
});

describe('All 10 Base Special Ball Effects & Directional Shield Mechanics', () => {
  function runSingleBallAgainstSetup(
    kind: BallKind,
    monsters: MonsterEntity[],
    aimVec = { x: 0, y: -1 },
    heroX = gridCellCenter(2, 6).x,
  ): CombatRunState {
    const state = createCombatRun(1, makeStarterSave(), 777);
    state.heroX = heroX;
    state.heroPrevX = heroX;
    state.critRate = 0;
    state.ballDeck = [kind];
    state.monsters = monsters;
    state.events = [];
    fireVolley(state, aimVec);
    stepUntilShootingEnds(state);
    return state;
  }

  it('1. normal & 8. drill vs orc_shield directional front shield (30% block, 130% flank, drill ignore)', () => {
    const shieldFromBelow = runSingleBallAgainstSetup('normal', [
      makeDummyMonster({ id: 'orc1', kind: 'orc_shield', col: 2, row: 3, hp: 1000, maxHp: 1000 }),
    ]);
    const blockedHit = shieldFromBelow.events.find(
      (e) => e.type === 'monster_damaged' && e.monsterId === 'orc1',
    );
    expect(blockedHit?.type === 'monster_damaged' && blockedHit.isShieldBlocked).toBe(true);
    expect(blockedHit?.type === 'monster_damaged' && blockedHit.damage).toBe(30);

    // Bank off top ceiling first
    const flankState = createCombatRun(1, makeStarterSave(), 888);
    flankState.critRate = 0;
    flankState.monsters = [
      makeDummyMonster({ id: 'orc_flank', kind: 'orc_shield', col: 2, row: 4, hp: 1000, maxHp: 1000 }),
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
        vy: 980, // coming from top/back downward!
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

    // Drill ball ignores front shield AND pierces entire column
    const drillState = runSingleBallAgainstSetup('drill', [
      makeDummyMonster({ id: 'orc_front', kind: 'orc_shield', col: 2, row: 4, hp: 1000, maxHp: 1000 }),
      makeDummyMonster({ id: 'back_archer', kind: 'archer', col: 2, row: 1, hp: 1000, maxHp: 1000 }),
    ]);
    const drillHitsOnOrc = drillState.events.filter(
      (e) => e.type === 'monster_damaged' && e.monsterId === 'orc_front',
    );
    const drillHitsOnArcher = drillState.events.filter(
      (e) => e.type === 'monster_damaged' && e.monsterId === 'back_archer',
    );
    expect(drillHitsOnOrc.length).toBeGreaterThanOrEqual(1);
    expect(drillHitsOnArcher.length).toBeGreaterThanOrEqual(1);
    expect(
      drillHitsOnOrc[0]?.type === 'monster_damaged' && drillHitsOnOrc[0].isShieldBlocked,
    ).toBe(false);
    expect(drillHitsOnOrc[0]?.type === 'monster_damaged' && drillHitsOnOrc[0].damage).toBe(115);
  });

  it('2. lightning ball chains shock damage to nearby monsters and emits vfx_lightning', () => {
    const state = runSingleBallAgainstSetup('lightning', [
      makeDummyMonster({ id: 't1', kind: 'slime', col: 2, row: 3, hp: 900, maxHp: 900 }),
      makeDummyMonster({ id: 't2', kind: 'slime', col: 4, row: 3, hp: 900, maxHp: 900 }),
      makeDummyMonster({ id: 't3', kind: 'slime', col: 5, row: 2, hp: 900, maxHp: 900 }),
    ]);
    expect(state.events.some((e) => e.type === 'vfx_lightning')).toBe(true);
    const t2 = state.monsters.find((m) => m.id === 't2')!;
    const t3 = state.monsters.find((m) => m.id === 't3')!;
    expect(t2.hp).toBeLessThan(900);
    expect(t3.hp).toBeLessThan(900);
  });

  it('3. fire ball deals 3x3 AoE splash and applies 2-turn burn DoT in enemy_attack', () => {
    const state = runSingleBallAgainstSetup('fire', [
      makeDummyMonster({ id: 'center', kind: 'slime', col: 2, row: 3, hp: 900, maxHp: 900 }),
      makeDummyMonster({ id: 'adj', kind: 'slime', col: 3, row: 3, hp: 900, maxHp: 900 }),
    ]);
    expect(state.events.some((e) => e.type === 'vfx_explosion')).toBe(true);
    const adj = state.monsters.find((m) => m.id === 'adj')!;
    const hpAfterSplash = adj.hp;
    expect(hpAfterSplash).toBeLessThan(900);
    expect(adj.burnTurns).toBe(2);

    // Advance through hero_catch_move -> enemy_attack -> enemy_march -> aiming so burn ticks once
    stepToNextInteractivePhase(state);
    expect(adj.hp).toBeLessThan(hpAfterSplash);
    expect(adj.burnTurns).toBe(1);
  });

  it('4. ice ball freezes monster, skipping both ranged attack and downward march', () => {
    const archer = makeDummyMonster({
      id: 'ice_archer',
      kind: 'archer',
      col: 2,
      row: 3,
      hp: 900,
      maxHp: 900,
      atk: 110,
      actionCd: 1,
      actionPeriod: 2,
    });
    const state = runSingleBallAgainstSetup('ice', [archer]);
    expect(state.events.some((e) => e.type === 'monster_frozen')).toBe(true);
    expect(archer.frozenTurns).toBeGreaterThanOrEqual(1);

    const hpBeforeEnemyTurn = state.heroHp;
    stepToNextInteractivePhase(state);

    // Frozen archer must NOT damage hero AND must stay at row 3 (not march to row 4)!
    expect(state.heroHp).toBe(hpBeforeEnemyTurn);
    expect(archer.row).toBe(3);
    expect(archer.frozenTurns).toBe(0); // thawed after skipping 1 turn
  });

  it('5. laser_h and 6. laser_v sweep full row and column respectively', () => {
    const hState = runSingleBallAgainstSetup('laser_h', [
      makeDummyMonster({ id: 'h_hit', kind: 'slime', col: 2, row: 3, hp: 900, maxHp: 900 }),
      makeDummyMonster({ id: 'h_far', kind: 'slime', col: 5, row: 3, hp: 900, maxHp: 900 }),
    ]);
    expect(hState.events.some((e) => e.type === 'vfx_laser' && e.isHorizontal)).toBe(true);
    expect(hState.monsters.find((m) => m.id === 'h_far')!.hp).toBeLessThan(900);

    const vState = runSingleBallAgainstSetup('laser_v', [
      makeDummyMonster({ id: 'v_front', kind: 'slime', col: 2, row: 4, hp: 900, maxHp: 900 }),
      makeDummyMonster({ id: 'v_back', kind: 'slime', col: 2, row: 1, hp: 900, maxHp: 900 }),
    ]);
    expect(vState.events.some((e) => e.type === 'vfx_laser' && !e.isHorizontal)).toBe(true);
    expect(vState.monsters.find((m) => m.id === 'v_back')!.hp).toBeLessThan(900);
  });

  it('7. split, 9. blackhole, and 10. sniper trigger their signature behaviors', () => {
    // Split spawns 2 mini clones on first monster impact
    const splitState = createCombatRun(1, makeStarterSave(), 555);
    splitState.heroX = gridCellCenter(2, 6).x;
    splitState.ballDeck = ['split'];
    splitState.monsters = [
      makeDummyMonster({ id: 'sp1', kind: 'slime', col: 2, row: 4, hp: 2000, maxHp: 2000 }),
    ];
    fireVolley(splitState, { x: 0, y: -1 });
    let sawMiniClones = false;
    for (let i = 0; i < 600 && splitState.phase === 'shooting'; i += 1) {
      stepCombatSimulation(splitState, 1 / 60);
      if (splitState.balls.filter((b) => b.isMiniClone).length === 2) {
        sawMiniClones = true;
      }
    }
    expect(sawMiniClones).toBe(true);

    // Blackhole deals massive vortex damage and pulls adjacent monster horizontally inward
    const bhNeighbor = makeDummyMonster({
      id: 'bh_side',
      kind: 'slime',
      col: 4,
      row: 3,
      hp: 900,
      maxHp: 900,
    });
    const bhState = runSingleBallAgainstSetup('blackhole', [
      makeDummyMonster({ id: 'bh_center', kind: 'slime', col: 2, row: 3, hp: 900, maxHp: 900 }),
      bhNeighbor,
    ]);
    expect(bhNeighbor.hp).toBeLessThan(900);
    expect(bhNeighbor.col).toBe(3); // pulled 1 col closer to col 2!
    expect(bhState.events.some((e) => e.type === 'vfx_explosion' && e.radius >= 190)).toBe(true);

    // Sniper bounces off left wall and automatically redirects straight into backline archer at (5, 0)
    const backArcher = makeDummyMonster({
      id: 'sniper_target',
      kind: 'archer',
      col: 5,
      row: 0,
      hp: 900,
      maxHp: 900,
      actionCd: 1,
    });
    const sniperState = runSingleBallAgainstSetup(
      'sniper',
      [backArcher],
      { x: -0.85, y: -0.52 },
      gridCellCenter(1, 6).x,
    );
    expect(backArcher.hp).toBeLessThan(900);
    expect(
      sniperState.events.some(
        (e) => e.type === 'monster_damaged' && e.monsterId === 'sniper_target',
      ),
    ).toBe(true);
  });
});

describe('Fire Bat Explosive Barrel Chain & 20-Wave Sinusoidal Pacing', () => {
  it('detonates fire_bat on death for 5.5x AoE blast, wiping adjacent slimes and chaining fire_bats', () => {
    const state = createCombatRun(1, makeStarterSave(), 2026);
    state.heroX = gridCellCenter(2, 6).x;
    state.ballDeck = ['normal', 'normal', 'normal', 'normal'];
    state.monsters = [
      makeDummyMonster({ id: 'bat1', kind: 'fire_bat', col: 2, row: 2, hp: 260, maxHp: 260 }),
      makeDummyMonster({ id: 'bat2', kind: 'fire_bat', col: 3, row: 2, hp: 260, maxHp: 260 }),
      makeDummyMonster({ id: 'slime_near', kind: 'slime', col: 4, row: 2, hp: 320, maxHp: 320 }),
      makeDummyMonster({ id: 'slime_far', kind: 'slime', col: 0, row: 0, hp: 320, maxHp: 320 }),
    ];

    fireVolley(state, { x: 0, y: -1 });
    stepUntilShootingEnds(state);

    expect(state.monsters.find((m) => m.id === 'bat1')).toBeUndefined();
    expect(state.monsters.find((m) => m.id === 'bat2')).toBeUndefined();
    expect(state.monsters.find((m) => m.id === 'slime_near')).toBeUndefined();
    expect(state.monsters.find((m) => m.id === 'slime_far')).toBeDefined();
  });

  it('spawns Wave 1, Wave 2 (fire_bat), Wave 3 (armed archer) with zero props on Ch.1, plus Wave 10 Mini-Boss & Wave 20 Boss', () => {
    const state = createCombatRun(1, makeStarterSave(), 101);
    expect(state.wave).toBe(1);
    expect(state.props).toHaveLength(0);
    expect(state.ballDeck).toEqual(['normal', 'normal', 'normal', 'normal', 'lightning', 'fire']);
    expect(state.monsters).toHaveLength(3);
    expect(state.monsters.map((m) => m.col)).toEqual([1, 3, 4]);
    expect(state.monsters.every((m) => m.row === 1 && m.kind === 'slime')).toBe(true);

    // Clear Wave 1 and advance to Wave 2
    state.monsters = [];
    fireVolley(state, { x: 0, y: -1 });
    recallVolleyEarly(state);
    stepToNextInteractivePhase(state);
    expect(state.wave).toBe(2);
    expect(state.props).toHaveLength(0);
    expect(state.monsters.some((m) => m.kind === 'fire_bat')).toBe(true);

    // Clear Wave 2 and advance to Wave 3
    state.monsters = [];
    fireVolley(state, { x: 0, y: -1 });
    recallVolleyEarly(state);
    stepToNextInteractivePhase(state);
    expect(state.wave).toBe(3);
    expect(state.props).toHaveLength(0);
    const w3Archer = state.monsters.find((m) => m.kind === 'archer');
    expect(w3Archer).toBeDefined();
    expect(w3Archer!.actionCd).toBe(1);

    // Jump to Wave 9 and transition into Wave 10 Huge Wave + 2x2 Mini-Boss
    state.wave = 9;
    state.monsters = [];
    state.clutchGateAvailable = false;
    state.events = [];
    fireVolley(state, { x: 0, y: -1 });
    recallVolleyEarly(state);
    stepToNextInteractivePhase(state);

    expect(state.wave).toBe(10);
    expect(state.clutchGateAvailable).toBe(true);
    const miniBoss = state.monsters.find((m) => m.isMiniBoss);
    expect(miniBoss).toBeDefined();
    expect(miniBoss!.gridW).toBe(2);
    expect(miniBoss!.gridH).toBe(2);
    expect(
      state.events.some(
        (e) => e.type === 'wave_banner' && e.wave === 10 && e.isHugeWave && Boolean(e.bossName),
      ),
    ).toBe(true);
  });
});

describe('Real Defeat Calibration, Threat Prediction, Clutch Gate & Climax Choreography', () => {
  it('genuinely kills a careless player who recalls every shot, predicts lethal threat, and plays 750ms defeat_climax before defeat_screen', () => {
    const state = createCombatRun(1, makeStarterSave(), 303);
    let sawLethalPrediction = false;
    let turns = 0;

    while (
      state.phase !== 'defeat_climax' &&
      state.phase !== 'defeat_screen' &&
      turns < 15
    ) {
      if (state.phase === 'skill_picker') {
        applySkillChoice(state, state.skillChoices[0]!.id);
      }
      const threat = computeIncomingThreat(state);
      if (threat.isLethal) {
        sawLethalPrediction = true;
        expect(threat.totalIncomingDamage).toBeGreaterThan(0);
      }

      fireVolley(state, { x: 0, y: -1 });
      recallVolleyEarly(state);
      stepToNextInteractivePhase(state);
      turns += 1;
    }

    expect(turns).toBeLessThanOrEqual(10);
    expect(sawLethalPrediction).toBe(true);
    expect(state.heroHp).toBe(0);

    expect(state.phase).toBe('defeat_climax');
    expect(state.phaseDurationMs).toBe(750);

    stepCombatSimulation(state, 0.5);
    expect(state.phase).toBe('defeat_climax');

    stepCombatSimulation(state, 0.3);
    expect(state.phase).toBe('defeat_screen');
  });

  it('enforces single-charge Clutch Health Gate on first >=50% HP lethal hit and kills fairly on second hit in same turn', () => {
    const state = createCombatRun(1, makeStarterSave(), 404);
    state.heroHp = 600;
    state.clutchGateAvailable = true;
    state.monsters = [
      makeDummyMonster({ id: 'b1', kind: 'fire_bat', col: 1, row: 6, hp: 500, maxHp: 500 }),
      makeDummyMonster({ id: 'b2', kind: 'fire_bat', col: 4, row: 6, hp: 500, maxHp: 500 }),
    ];

    const threat = computeIncomingThreat(state);
    expect(threat.imminentBreachIds).toEqual(['b1', 'b2']);
    expect(threat.totalIncomingDamage).toBe(760);
    expect(threat.isLethal).toBe(true);

    state.monsters = [
      makeDummyMonster({
        id: 'boss_breach',
        kind: 'boss_minotaur',
        isBoss: true,
        col: 2,
        row: 5,
        gridW: 2,
        gridH: 2,
        hp: 8000,
        maxHp: 8000,
        actionCd: 2,
      }),
    ];
    const soloBossThreat = computeIncomingThreat(state);
    expect(soloBossThreat.totalIncomingDamage).toBe(600);
    expect(soloBossThreat.isLethal).toBe(false);

    fireVolley(state, { x: 0, y: -1 });
    recallVolleyEarly(state);
    stepToNextInteractivePhase(state);

    expect(state.heroHp).toBe(50);
    expect(state.clutchGateAvailable).toBe(false);
    expect(state.events.some((e) => e.type === 'hero_hit' && e.clutchGateSaved)).toBe(true);
  });

  it('enters boss_death_climax (1250ms) with firework explosions before victory_ceremony and drops astral_crystal + boss_chest', () => {
    const state = createCombatRun(1, makeStarterSave(), 909);

    state.pendingLevelUps = 2;
    state.phase = 'skill_picker';
    applySkillChoice(state, 'aegis_barrier');
    expect(state.phase).toBe('skill_picker');
    applySkillChoice(state, 'extra_volley');
    expect(state.phase).toBe('aiming');
    expect(state.hasTurnShield).toBe(true);
    expect(state.heroShield).toBe(120);
    expect(state.ballDeck.length).toBe(8);

    state.wave = 20;
    state.manaCharge = 100;
    state.monsters = [
      makeDummyMonster({
        id: 'final_boss',
        kind: 'boss_minotaur',
        isBoss: true,
        col: 2,
        row: 2,
        gridW: 2,
        gridH: 2,
        hp: 350,
        maxHp: 8500,
      }),
    ];

    const casted = castActiveMageNova(state);
    expect(casted).toBe(true);
    expect(state.manaCharge).toBe(0);
    expect(state.monsters[0]!.hp).toBe(110);
    expect(state.monsters[0]!.row).toBe(1);
    expect(state.monsters[0]!.frozenTurns).toBe(1);

    state.events = [];
    state.heroX = gridCellCenter(2, 6).x;
    fireVolley(state, { x: 0, y: -1 });
    stepUntilShootingEnds(state);

    expect(state.monsters).toHaveLength(0);
    expect(state.crystalsCollected).toBe(2);
    expect(state.gemsCollected).toBe(15);
    expect(state.phase).toBe('boss_death_climax');
    expect(state.phaseDurationMs).toBe(1250);

    stepCombatSimulation(state, 1.0);
    expect(state.phase).toBe('boss_death_climax');
    expect(state.events.filter((e) => e.type === 'vfx_explosion').length).toBeGreaterThanOrEqual(3);

    stepCombatSimulation(state, 0.3);
    expect(state.phase).toBe('victory_ceremony');
  });

  it('allows a skilled tactical player to beat all 20 sinusoidal waves of Chapter 1 through victory_ceremony', () => {
    const state = createCombatRun(1, makeStarterSave(), 20261206);
    let safetyTurns = 0;

    while (
      state.phase !== 'boss_death_climax' &&
      state.phase !== 'victory_ceremony' &&
      state.phase !== 'defeat_climax' &&
      state.phase !== 'defeat_screen' &&
      safetyTurns < 45
    ) {
      while (state.phase === 'skill_picker') {
        const preferred =
          state.skillChoices.find(
            (c) =>
              c.isAwakeningCombo ||
              c.id === 'extra_volley' ||
              c.id === 'ball_lightning' ||
              c.id === 'ball_drill' ||
              c.id === 'ball_fire' ||
              c.id === 'arcane_power' ||
              c.id === 'aegis_barrier',
          ) ?? state.skillChoices[0]!;
        applySkillChoice(state, preferred.id);
      }

      if (state.phase !== 'aiming') {
        stepToNextInteractivePhase(state);
        continue;
      }

      if (state.manaCharge >= 100 && state.monsters.length >= 2) {
        castActiveMageNova(state);
        if ((state.phase as string) === 'boss_death_climax') break;
      }

      let bestAimVec = { x: 0.22, y: -0.97 };
      let bestScore = -Infinity;

      const candidateVecs: Array<{ x: number; y: number }> = [];
      for (let deg = 18; deg <= 162; deg += 6) {
        const rad = (deg * Math.PI) / 180;
        candidateVecs.push({ x: Math.cos(rad), y: -Math.sin(rad) });
      }
      for (const m of state.monsters) {
        const c = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
        candidateVecs.push({ x: c.x - state.heroX, y: c.y - (BOARD.heroY - 18) });
      }

      for (const vec of candidateVecs) {
        const preview = computeAimPreview(state, vec);
        const p1 = preview.segments[1]!;
        const p2 = preview.segments[2] ?? p1;
        let score = 0;
        let hitsMonster = false;

        for (const m of state.monsters) {
          const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
          const halfW = m.gridW * BOARD.tileSize * 0.5 + 18;
          const halfH = m.gridH * BOARD.tileSize * 0.5 + 18;
          const hitP1 = Math.abs(p1.x - mc.x) <= halfW && Math.abs(p1.y - mc.y) <= halfH;
          const hitP2 = Math.abs(p2.x - mc.x) <= halfW && Math.abs(p2.y - mc.y) <= halfH;
          if (hitP1 || hitP2) {
            hitsMonster = true;
            score += 180;
            if (m.row + m.gridH >= 7) score += 500;
            if (m.explodesOnDeath) score += 320;
            if (m.isRanged && m.actionCd <= 1) score += 260;
            if (m.isHealer) score += 210;
            if (m.isBoss || m.isMiniBoss) score += 340;
            if (m.hasFrontShield && hitP1 && p1.y > mc.y + 20) {
              score -= 260;
            }
            if (hitP2 && p1.y < mc.y) {
              score += 160;
            }
          }
        }

        if (hitsMonster) {
          score += (BOARD.bottom - Math.min(p1.y, p2.y)) * 0.25;
        } else {
          score -= 500;
        }

        if (score > bestScore) {
          bestScore = score;
          bestAimVec = vec;
        }
      }

      fireVolley(state, bestAimVec);
      stepToNextInteractivePhase(state);
      safetyTurns += 1;
    }

    expect(state.heroHp).toBeGreaterThan(0);
    expect(state.wave).toBe(20);
    expect(state.phase).toBe('boss_death_climax');

    stepCombatSimulation(state, 1.3);
    expect(state.phase).toBe('victory_ceremony');
    expect(state.level).toBeGreaterThanOrEqual(5);
    expect(state.goldCollected).toBeGreaterThan(0);
  });
});

describe('200-Chapter Campaign, Endless Tower, Gear Awakenings, Talents & Modifiers', () => {
  it('supports 15/20/25/30-wave Campaign chapters and Endless Tower (maxWaves=999, realm bg rotation, W5 Mini-Boss & W10/W20 Boss continuing to W21+)', () => {
    const save = makeStarterSave();

    // Chapter 2 (stageIdx 2 -> 15 waves), Chapter 10 (25 waves), Chapter 20 (30 waves)
    expect(createCombatRun(2, save).maxWaves).toBe(15);
    expect(createCombatRun(10, save).maxWaves).toBe(25);
    expect(createCombatRun(20, save).maxWaves).toBe(30);

    // Endless Tower mode
    const endless = createCombatRun(0, save, 'endless_tower', 12345);
    expect(endless.mode).toBe('endless_tower');
    expect(endless.maxWaves).toBe(999);
    expect(endless.boardBgPath).toBe(REALM_CONFIGS[0]!.boardBgPath);

    // Jump to Wave 4 -> advance to Wave 5 Mini-Boss
    endless.wave = 4;
    endless.monsters = [];
    fireVolley(endless, { x: 0, y: -1 });
    recallVolleyEarly(endless);
    stepToNextInteractivePhase(endless);
    expect(endless.wave).toBe(5);
    expect(endless.monsters.some((m) => m.isMiniBoss && m.gridW === 2 && m.gridH === 2)).toBe(
      true,
    );

    // Advance from Wave 5 (clearing mini-boss) into Wave 6 -> realm rotates to Realm 2!
    endless.monsters = [];
    fireVolley(endless, { x: 0, y: -1 });
    recallVolleyEarly(endless);
    stepToNextInteractivePhase(endless);
    expect(endless.wave).toBe(6);
    expect(endless.realmId).toBe(2);
    expect(endless.boardBgPath).toBe(REALM_CONFIGS[1]!.boardBgPath);

    // Jump to Wave 19 -> advance into Wave 20 Colossal Boss, slay it, and verify run continues to Wave 21!
    endless.wave = 19;
    endless.monsters = [];
    fireVolley(endless, { x: 0, y: -1 });
    recallVolleyEarly(endless);
    stepToNextInteractivePhase(endless);
    expect(endless.wave).toBe(20);
    const w20Boss = endless.monsters.find((m) => m.isBoss);
    expect(w20Boss).toBeDefined();
    expect(w20Boss!.maxHp).toBeGreaterThan(25000); // Dynamic endless scaling > Ch.1 8500!

    // Kill W20 Boss and escorts in endless mode -> must NOT end at W20, must advance to W21!
    for (const m of endless.monsters) {
      m.hp = 1;
    }
    endless.manaCharge = 100;
    castActiveMageNova(endless);
    stepToNextInteractivePhase(endless);
    if (endless.phase === 'skill_picker') {
      while (endless.phase === 'skill_picker') {
        applySkillChoice(endless, endless.skillChoices[0]!.id);
      }
    }
    expect(endless.wave).toBe(21);
    expect(endless.phase).toBe('aiming');
    expect(endless.crystalsCollected).toBeGreaterThanOrEqual(2);
    expect(endless.gemsCollected).toBeGreaterThanOrEqual(15);
  });

  it('applies Epic+ Gear Awakenings (tier >= 3), all Talents, Pet Passives, and Robe wave-advance heal', () => {
    const save = makeStarterSave();
    save.equipped.staff.tier = 3;
    save.equipped.robe.tier = 3;
    save.equipped.ring.tier = 3;
    save.equipped.crown.tier = 3;
    save.equipped.bracer.tier = 3;
    save.equipped.boots.tier = 3;
    save.activePetId = 'thunder_owl';
    save.unlockedPets.thunder_owl = 2;
    save.talents.arsenal = 2;
    save.talents.precision = 3;
    save.talents.ricochet = 2;
    save.talents.aegis = 3;
    save.talents.fortune = 2;
    save.talents.giant_slayer = 4;

    // Find a treasure_trove chapter to verify +0.40 modifier gold stack too
    const troveChapter = CHAPTER_CONFIGS.find((c) => c.modifierId === 'treasure_trove')!;
    const state = createCombatRun(troveChapter.id, save, 'campaign', 77);

    // Starter deck: 6 base + 1 boots + 2 arsenal + 1 staff(lightning) + 1 thunder_owl(lightning) = 11 balls
    expect(state.ballDeck).toHaveLength(11);
    expect(state.ballDeck.filter((b) => b === 'lightning')).toHaveLength(3);
    expect(state.ballDeck.filter((b) => b === 'normal')).toHaveLength(7);

    // critRate: 0.08 + 0.10 (ring) + 0.08 (thunder_owl) + 0.06 (precision lv3) = 0.32
    expect(state.critRate).toBeCloseTo(0.32, 4);
    // wallBounceBonus: 0.20 (bracer) + 0.08 (ricochet lv2) = 0.28
    expect(state.wallBounceBonus).toBeCloseTo(0.28, 4);
    // bossDamageBonus: 4 * 0.05 = 0.20
    expect(state.bossDamageBonus).toBeCloseTo(0.2, 4);
    // crown Tier >= 3 -> manaCharge >= 70
    expect(state.manaCharge).toBe(70);
    // aegis lv3 -> 12% maxHp shield
    expect(state.heroShield).toBe(Math.round(state.heroMaxHp * 0.12));
    // fortune lv2 (+0.12) + treasure_trove (+0.40) = 1.52
    expect(state.goldDropMultiplier).toBeCloseTo(1.52, 4);

    // Verify Robe Tier >= 3 heals 6% maxHp on wave advance
    state.heroHp = Math.round(state.heroMaxHp * 0.5);
    const hpBeforeMarch = state.heroHp;
    state.monsters = [];
    fireVolley(state, { x: 0, y: -1 });
    recallVolleyEarly(state);
    stepToNextInteractivePhase(state);
    expect(state.wave).toBe(2);
    expect(state.heroHp).toBe(hpBeforeMarch + Math.round(state.heroMaxHp * 0.06));
  });
});

describe('4 Interactive Board Props (clone_gate, prism_bumper, powder_keg, stone_pillar)', () => {
  it('triggers clone_gate pass-through cloning once per ball per gate with +10° spread and <28 cap', () => {
    const state = createCombatRun(3, makeStarterSave(), 'campaign', 501);
    state.monsters = [];
    state.heroX = gridCellCenter(2, 6).x;
    state.ballDeck = ['lightning'];
    state.props = [
      {
        id: 'p_1_1_clone_gate',
        kind: 'clone_gate',
        col: 2,
        row: 3,
        hp: 1,
        maxHp: 1,
        turnsLeft: 4,
      },
    ];

    fireVolley(state, { x: 0, y: -1 });
    let maxActiveBalls = 0;
    for (let i = 0; i < 400 && state.phase === 'shooting'; i += 1) {
      stepCombatSimulation(state, 1 / 60);
      const active = state.balls.filter((b) => b.active).length;
      if (active > maxActiveBalls) maxActiveBalls = active;
    }

    expect(maxActiveBalls).toBe(2);
    expect(
      state.events.some((e) => e.type === 'prop_triggered' && e.kind === 'clone_gate'),
    ).toBe(true);
  });

  it('resolves prism_bumper (+22% dmg), powder_keg (4.8x blast + burn + lava_ember radius 195), and stone_pillar (3-hit break -> +12 mana + gold)', () => {
    // 1. prism_bumper
    const prismState = createCombatRun(3, makeStarterSave(), 'campaign', 601);
    prismState.monsters = [];
    prismState.heroX = gridCellCenter(2, 6).x;
    prismState.ballDeck = ['normal'];
    prismState.props = [
      {
        id: 'p_prism',
        kind: 'prism_bumper',
        col: 2,
        row: 4,
        hp: 1,
        maxHp: 1,
        turnsLeft: 4,
      },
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
    expect(
      prismState.events.some((e) => e.type === 'prop_triggered' && e.kind === 'prism_bumper'),
    ).toBe(true);

    // 2. powder_keg with lava_ember
    const kegState = createCombatRun(3, makeStarterSave(), 'campaign', 602);
    kegState.modifierId = 'lava_ember';
    kegState.heroX = gridCellCenter(2, 6).x;
    kegState.ballDeck = ['normal'];
    const victim = makeDummyMonster({
      id: 'keg_victim',
      kind: 'slime',
      col: 3,
      row: 4,
      hp: 1000,
      maxHp: 1000,
    });
    kegState.monsters = [victim];
    kegState.props = [
      {
        id: 'p_keg',
        kind: 'powder_keg',
        col: 2,
        row: 4,
        hp: 1,
        maxHp: 1,
        turnsLeft: 5,
      },
    ];
    fireVolley(kegState, { x: 0, y: -1 });
    stepUntilShootingEnds(kegState);
    expect(kegState.props).toHaveLength(0);
    expect(victim.hp).toBe(520); // 1000 - 4.8 * 100 = 520
    expect(victim.burnTurns).toBe(2);
    expect(
      kegState.events.some((e) => e.type === 'vfx_explosion' && e.radius === 195),
    ).toBe(true);

    // 3. stone_pillar breaks after 3 hits -> +12 manaCharge & gold_coin drop
    const pillarState = createCombatRun(3, makeStarterSave(), 'campaign', 603);
    pillarState.monsters = [];
    pillarState.manaCharge = 20;
    pillarState.heroX = gridCellCenter(2, 6).x;
    pillarState.ballDeck = ['normal', 'normal', 'normal'];
    pillarState.props = [
      {
        id: 'p_pillar',
        kind: 'stone_pillar',
        col: 2,
        row: 4,
        hp: 3,
        maxHp: 3,
        turnsLeft: 6,
      },
    ];
    fireVolley(pillarState, { x: 0, y: -1 });
    stepUntilShootingEnds(pillarState);
    expect(pillarState.props).toHaveLength(0);
    expect(pillarState.manaCharge).toBeGreaterThanOrEqual(32);
    expect(pillarState.goldCollected).toBeGreaterThan(0);
    expect(
      pillarState.events.some(
        (e) => e.type === 'loot_spawned' && e.drops.some((d) => d.kind === 'gold_coin'),
      ),
    ).toBe(true);
  });
});

describe('6 New Monsters & Bosses (frost_witch, mimic_chest, gargoyle, void_assassin, boss_golem, boss_pharaoh)', () => {
  it('frost_witch chills next volley (-1 ball, minimum 2 balls) and resets chilledBallPenalty', () => {
    const state = createCombatRun(2, makeStarterSave(), 'campaign', 701);
    state.ballDeck = ['normal', 'normal', 'normal', 'lightning']; // 4 balls
    state.monsters = [
      makeDummyMonster({
        id: 'fw1',
        kind: 'frost_witch',
        col: 5,
        row: 1,
        hp: 800,
        maxHp: 800,
        atk: 120,
        actionCd: 1,
      }),
    ];

    fireVolley(state, { x: -0.5, y: -0.86 });
    recallVolleyEarly(state);
    stepToNextInteractivePhase(state);

    expect(state.chilledBallPenalty).toBe(1);

    // Next volley launches 3 instead of 4, then resets chilledBallPenalty to 0
    state.events = [];
    fireVolley(state, { x: -0.5, y: -0.86 });
    stepUntilShootingEnds(state);
    const castEvents = state.events.filter((e) => e.type === 'mage_cast_ball');
    expect(castEvents).toHaveLength(3);
    expect(state.chilledBallPenalty).toBe(0);

    // Verify minimum 2 balls floor
    state.ballDeck = ['normal', 'fire'];
    state.chilledBallPenalty = 1;
    state.phase = 'aiming';
    state.events = [];
    fireVolley(state, { x: 0, y: -1 });
    stepUntilShootingEnds(state);
    expect(state.events.filter((e) => e.type === 'mage_cast_ball')).toHaveLength(2);
  });

  it('mimic_chest escapes harmlessly after 3 turns or drops 3x gold_coin + 1 astral_crystal when slain', () => {
    const escapeState = createCombatRun(2, makeStarterSave(), 'campaign', 702);
    escapeState.monsters = [
      makeDummyMonster({
        id: 'mimic_esc',
        kind: 'mimic_chest',
        col: 5,
        row: 6,
        hp: 900,
        maxHp: 900,
        escapeTurnsLeft: 1,
      }),
    ];
    const threat = computeIncomingThreat(escapeState);
    expect(threat.totalIncomingDamage).toBe(0);

    const hpBefore = escapeState.heroHp;
    fireVolley(escapeState, { x: -0.6, y: -0.8 });
    recallVolleyEarly(escapeState);
    stepToNextInteractivePhase(escapeState);

    expect(escapeState.heroHp).toBe(hpBefore);
    expect(escapeState.monsters.find((m) => m.id === 'mimic_esc')).toBeUndefined();
    expect(escapeState.crystalsCollected).toBe(0);

    // Slaying mimic_chest awards 3 gold_coins + 1 astral_crystal
    const killState = createCombatRun(2, makeStarterSave(), 'campaign', 703);
    killState.heroX = gridCellCenter(2, 6).x;
    killState.ballDeck = ['normal', 'normal'];
    killState.monsters = [
      makeDummyMonster({
        id: 'mimic_kill',
        kind: 'mimic_chest',
        col: 2,
        row: 3,
        hp: 150,
        maxHp: 600,
      }),
    ];
    fireVolley(killState, { x: 0, y: -1 });
    stepUntilShootingEnds(killState);

    expect(killState.crystalsCollected).toBe(1);
    const lootEv = killState.events.find((e) => e.type === 'loot_spawned');
    expect(lootEv?.type === 'loot_spawned' && lootEv.drops.filter((d) => d.kind === 'gold_coin')).toHaveLength(3);
  });

  it('gargoyle toggles stoneSkinActive (0.35x non-piercing dmg) and void_assassin blinks horizontally once per turn', () => {
    const state = createCombatRun(4, makeStarterSave(), 'campaign', 704);
    state.critRate = 0;
    state.props = [];
    state.heroX = gridCellCenter(2, 6).x;
    state.ballDeck = ['normal'];

    const gargoyle = makeDummyMonster({
      id: 'garg1',
      kind: 'gargoyle',
      col: 2,
      row: 3,
      hp: 1000,
      maxHp: 1000,
      stoneSkinActive: true,
    });
    state.monsters = [gargoyle];
    fireVolley(state, { x: 0, y: -1 });
    stepUntilShootingEnds(state);

    const gargHit = state.events.find(
      (e) => e.type === 'monster_damaged' && e.monsterId === 'garg1',
    );
    expect(gargHit?.type === 'monster_damaged' && gargHit.damage).toBe(35);

    // Step through enemy_march -> stoneSkinActive toggles to false!
    stepToNextInteractivePhase(state);
    expect(gargoyle.stoneSkinActive).toBe(false);

    // void_assassin blinks horizontally on first non-lethal hit while unfrozen
    const blinkState = createCombatRun(4, makeStarterSave(), 'campaign', 705);
    blinkState.critRate = 0;
    blinkState.props = [];
    blinkState.heroX = gridCellCenter(2, 6).x;
    blinkState.ballDeck = ['normal', 'normal'];
    const assassin = makeDummyMonster({
      id: 'va1',
      kind: 'void_assassin',
      col: 2,
      row: 3,
      hp: 800,
      maxHp: 800,
      blinkReady: true,
    });
    blinkState.monsters = [assassin];
    fireVolley(blinkState, { x: 0, y: -1 });
    stepUntilShootingEnds(blinkState);

    expect(assassin.col).not.toBe(2);
    expect(assassin.blinkReady).toBe(false);
    expect(blinkState.events.some((e) => e.type === 'monster_blinked')).toBe(true);
  });

  it('boss_golem spawns stone_pillar/prism_bumper in rows 2..4 and boss_pharaoh locks 2 slam cols & summons mimic_chest/orc_shield', () => {
    const golemState = createCombatRun(6, makeStarterSave(), 'campaign', 706);
    golemState.props = [];
    golemState.monsters = [
      makeDummyMonster({
        id: 'golem_boss',
        kind: 'boss_golem',
        isBoss: true,
        col: 2,
        row: 1,
        gridW: 2,
        gridH: 2,
        hp: 9000,
        maxHp: 9000,
        actionCd: 1,
        bossSlamCols: [2, 3],
      }),
    ];
    fireVolley(golemState, { x: -0.7, y: -0.7 });
    recallVolleyEarly(golemState);
    stepToNextInteractivePhase(golemState);
    expect(
      golemState.props.some(
        (p) =>
          (p.kind === 'stone_pillar' || p.kind === 'prism_bumper') &&
          p.row >= 2 &&
          p.row <= 4,
      ),
    ).toBe(true);

    // boss_pharaoh windup locks 2 cols, then attack summons mimic_chest or orc_shield
    const pharaohState = createCombatRun(8, makeStarterSave(), 'campaign', 707);
    pharaohState.props = [];
    const pharaoh = makeDummyMonster({
      id: 'pharaoh_boss',
      kind: 'boss_pharaoh',
      isBoss: true,
      col: 2,
      row: 1,
      gridW: 2,
      gridH: 2,
      hp: 9000,
      maxHp: 9000,
      actionCd: 2,
    });
    pharaohState.monsters = [pharaoh];

    // Turn 1: actionCd 2 -> 1, locks 2 bossSlamCols
    fireVolley(pharaohState, { x: -0.7, y: -0.7 });
    recallVolleyEarly(pharaohState);
    stepToNextInteractivePhase(pharaohState);
    expect(pharaoh.bossSlamCols).toHaveLength(2);

    // Turn 2: attacks & summons mimic_chest or orc_shield
    fireVolley(pharaohState, { x: -0.7, y: -0.7 });
    recallVolleyEarly(pharaohState);
    stepToNextInteractivePhase(pharaohState);
    expect(
      pharaohState.monsters.some((m) => m.kind === 'mimic_chest' || m.kind === 'orc_shield'),
    ).toBe(true);
  });
});

describe('5 Mythic Awakening Combo Balls, Passive Synergies & 4 Companion Pet Active Skills', () => {
  it('gates Awakening Combo cards behind comboRequires and prioritizes them when unlocked', () => {
    const state = createCombatRun(1, makeStarterSave(), 'campaign', 801);
    state.ballDeck = ['normal', 'lightning', 'fire'];
    state.pendingLevelUps = 1;
    state.turnsPlayed = 0;

    // Without matching pair, zero awakening combo cards can appear
    for (let i = 0; i < 20; i += 1) {
      state.phase = 'enemy_march';
      state.phaseElapsedMs = 380;
      state.phaseDurationMs = 380;
      state.pendingLevelUps = 1;
      stepCombatSimulation(state, 0.02);
      expect(state.skillChoices.some((s) => s.isAwakeningCombo)).toBe(false);
    }

    // Add 'ice' to pair with 'lightning' -> combo_blizzard MUST appear with priority!
    state.ballDeck.push('ice');
    state.phase = 'enemy_march';
    state.phaseElapsedMs = 380;
    state.phaseDurationMs = 380;
    state.pendingLevelUps = 1;
    stepCombatSimulation(state, 0.02);
    expect(state.skillChoices.some((s) => s.id === 'combo_blizzard')).toBe(true);
  });

  it('executes all 5 Mythic Awakening Combo Balls (blizzard, meteor, cross_laser, god_lance, supernova)', () => {
    function runComboBall(kind: BallKind, monsters: MonsterEntity[], aimVec = { x: 0, y: -1 }) {
      const s = createCombatRun(1, makeStarterSave(), 'campaign', 880);
      s.critRate = 0;
      s.heroX = gridCellCenter(2, 6).x;
      s.ballDeck = [kind];
      s.monsters = monsters;
      s.events = [];
      fireVolley(s, aimVec);
      stepUntilShootingEnds(s);
      return s;
    }

    // 1. blizzard: 4-target chain + freeze
    const bliz = runComboBall('blizzard', [
      makeDummyMonster({ id: 'b0', kind: 'slime', col: 2, row: 3, hp: 900, maxHp: 900 }),
      makeDummyMonster({ id: 'b1', kind: 'slime', col: 0, row: 2, hp: 900, maxHp: 900 }),
      makeDummyMonster({ id: 'b2', kind: 'slime', col: 1, row: 2, hp: 900, maxHp: 900 }),
      makeDummyMonster({ id: 'b3', kind: 'slime', col: 4, row: 2, hp: 900, maxHp: 900 }),
      makeDummyMonster({ id: 'b4', kind: 'slime', col: 5, row: 2, hp: 900, maxHp: 900 }),
    ]);
    expect(bliz.events.some((e) => e.type === 'vfx_lightning' && e.chain.length === 6)).toBe(true);
    expect(bliz.events.some((e) => e.type === 'monster_frozen')).toBe(true);

    // 2. meteor: 3x3 fire + burn + 2 mini 'fire' clones
    const meteorState = createCombatRun(1, makeStarterSave(), 'campaign', 881);
    meteorState.heroX = gridCellCenter(2, 6).x;
    meteorState.ballDeck = ['meteor'];
    meteorState.monsters = [
      makeDummyMonster({ id: 'mt1', kind: 'slime', col: 2, row: 3, hp: 2000, maxHp: 2000 }),
      makeDummyMonster({ id: 'mt2', kind: 'slime', col: 3, row: 3, hp: 2000, maxHp: 2000 }),
    ];
    fireVolley(meteorState, { x: 0, y: -1 });
    let sawFireClones = false;
    for (let i = 0; i < 600 && meteorState.phase === 'shooting'; i += 1) {
      stepCombatSimulation(meteorState, 1 / 60);
      if (meteorState.balls.filter((b) => b.isMiniClone && b.kind === 'fire').length === 2) {
        sawFireClones = true;
      }
    }
    expect(sawFireClones).toBe(true);
    expect(meteorState.monsters.find((m) => m.id === 'mt2')!.burnTurns).toBe(2);

    // 3. cross_laser: horizontal + vertical beams
    const cross = runComboBall('cross_laser', [
      makeDummyMonster({ id: 'c_mid', kind: 'slime', col: 2, row: 3, hp: 900, maxHp: 900 }),
      makeDummyMonster({ id: 'c_row', kind: 'slime', col: 5, row: 3, hp: 900, maxHp: 900 }),
      makeDummyMonster({ id: 'c_col', kind: 'slime', col: 2, row: 0, hp: 900, maxHp: 900 }),
    ]);
    expect(cross.events.some((e) => e.type === 'vfx_laser' && e.isHorizontal)).toBe(true);
    expect(cross.events.some((e) => e.type === 'vfx_laser' && !e.isHorizontal)).toBe(true);
    expect(cross.monsters.find((m) => m.id === 'c_row')!.hp).toBeLessThan(900);
    expect(cross.monsters.find((m) => m.id === 'c_col')!.hp).toBeLessThan(900);

    // 4. god_lance: pierces shield & stoneSkin + wall-bounce homes onto boss with 2.2x multiplier
    const lanceBoss = makeDummyMonster({
      id: 'gl_boss',
      kind: 'boss_golem',
      isBoss: true,
      col: 4,
      row: 1,
      gridW: 2,
      gridH: 2,
      hp: 9000,
      maxHp: 9000,
    });
    const shieldFront = makeDummyMonster({
      id: 'gl_shield',
      kind: 'orc_shield',
      col: 2,
      row: 4,
      hp: 1000,
      maxHp: 1000,
    });
    const lance = runComboBall('god_lance', [shieldFront, lanceBoss]);
    const shieldHit = lance.events.find(
      (e) => e.type === 'monster_damaged' && e.monsterId === 'gl_shield',
    );
    expect(shieldHit?.type === 'monster_damaged' && shieldHit.isShieldBlocked).toBe(false);
    const bossHit = lance.events.find(
      (e) => e.type === 'monster_damaged' && e.monsterId === 'gl_boss',
    );
    expect(bossHit?.type === 'monster_damaged' && bossHit.damage).toBe(220);

    // 5. supernova: pulls neighbor + 4.2x radius 185 solar blast + burn
    const snSide = makeDummyMonster({
      id: 'sn_side',
      kind: 'slime',
      col: 4,
      row: 3,
      hp: 2000,
      maxHp: 2000,
    });
    const sn = runComboBall('supernova', [
      makeDummyMonster({ id: 'sn_mid', kind: 'slime', col: 2, row: 3, hp: 2000, maxHp: 2000 }),
      snSide,
    ]);
    expect(snSide.col).toBe(3);
    expect(snSide.burnTurns).toBe(2);
    expect(snSide.hp).toBeLessThanOrEqual(2000 - 420);
    expect(sn.events.some((e) => e.type === 'vfx_explosion' && e.radius === 185)).toBe(true);
  });

  it('triggers all 4 Companion Pet active support skills every 2 turns and respects vampireComboHeal & wallBounceBonus cap', () => {
    const petIds = ['ice_dragon', 'flame_fox', 'thunder_owl', 'gold_slime'] as const;
    for (const petId of petIds) {
      const save = makeStarterSave();
      save.activePetId = petId;
      save.unlockedPets[petId] = 1;
      const state = createCombatRun(1, save, 'campaign', 920);
      state.petCastCd = 1; // Ready to cast on next turn entry!
      state.monsters = [
        makeDummyMonster({
          id: 'p_m1',
          kind: 'archer',
          col: 2,
          row: 3,
          hp: 1000,
          maxHp: 1000,
          actionCd: 2,
        }),
        makeDummyMonster({
          id: 'p_m2',
          kind: 'slime',
          col: 3,
          row: 3,
          hp: 1000,
          maxHp: 1000,
        }),
      ];
      state.events = [];

      fireVolley(state, { x: -0.8, y: -0.6 });
      recallVolleyEarly(state);
      stepToNextInteractivePhase(state);

      const petEv = state.events.find((e) => e.type === 'pet_cast_skill');
      expect(petEv).toBeDefined();
      expect(petEv?.type === 'pet_cast_skill' && petEv.petId).toBe(petId);
      expect(state.petCastCd).toBe(2);

      if (petId === 'gold_slime') {
        expect(state.heroShield).toBeGreaterThanOrEqual(Math.round(state.heroMaxHp * 0.15));
      }
    }

    // Verify vampireComboHeal heals 3% maxHp at 25 combo and wallBounceBonus caps at 3.2x
    const synState = createCombatRun(1, makeStarterSave(), 'campaign', 950);
    synState.vampireComboHeal = true;
    synState.wallBounceBonus = 0.5; // Clamped to +35% per bounce, total capped at 3.2x (320)
    synState.heroHp = 500;
    synState.monsters = [
      makeDummyMonster({ id: 'tank', kind: 'slime', col: 2, row: 3, hp: 5000, maxHp: 5000 }),
    ];
    synState.heroX = gridCellCenter(2, 6).x;
    synState.ballDeck = ['normal'];
    fireVolley(synState, { x: 0, y: -1 });
    synState.combo = 24; // Next hit reaches combo 25 -> +30 HP!
    stepUntilShootingEnds(synState);
    expect(synState.heroHp).toBe(530);

    // Verify wallBounceBonus multi-wall bounce scaling and 3.2x numeric cap
    const bounceCapState = createCombatRun(1, makeStarterSave(), 'campaign', 951);
    bounceCapState.wallBounceBonus = 0.5; // Clamped to +35% per wall bounce, capped at 320
    bounceCapState.monsters = [];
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
});

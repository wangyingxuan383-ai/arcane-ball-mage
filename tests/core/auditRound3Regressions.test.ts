import { describe, expect, it } from 'vitest';
import {
  CHAPTER_CONFIGS,
  MONSTER_META,
  computeHeroTotalStats,
} from '../../src/core/catalog.ts';
import {
  castActiveMageNova,
  createCombatRun,
  fireVolley,
  recallVolleyEarly,
  stepCombatSimulation,
} from '../../src/core/combatEngine.ts';
import {
  BOARD,
  type MonsterEntity,
  type MonsterKind,
  gridCellCenter,
} from '../../src/core/contracts.ts';
import { createStarterSave, useGameStore } from '../../src/store/useGameStore.ts';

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
    hp: overrides.hp ?? 400,
    maxHp: overrides.maxHp ?? 400,
    atk: overrides.atk ?? 100,
    isRanged: overrides.isRanged ?? false,
    hasFrontShield: overrides.hasFrontShield ?? false,
    isHealer: overrides.isHealer ?? false,
    explodesOnDeath: overrides.explodesOnDeath ?? false,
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

describe('Audit Round 3 Regressions (200-Chapter Catalog, Salvage Settlement, Pet/Nova Skill Picker & Prop Footprint)', () => {
  it('1. enforces 100% species-to-title fidelity across all 200 chapters including Chapter 1 boss_minotaur', () => {
    expect(CHAPTER_CONFIGS[0]!.bossKind).toBe('boss_minotaur');
    expect(CHAPTER_CONFIGS[0]!.bossName).toBe('熔火牛头督军');
    expect(CHAPTER_CONFIGS[0]!.bossSpritePath).toContain('sprite_boss_minotaur');

    const speciesKeywords: Record<string, RegExp> = {
      boss_minotaur: /(牛|督军)/,
      boss_dragon: /龙/,
      boss_lich: /(巫妖|魔导)/,
      boss_golem: /(巨像|机神|巨神|造物主)/,
      boss_pharaoh: /法老/,
    };

    for (const ch of CHAPTER_CONFIGS) {
      const matcher = speciesKeywords[ch.bossKind];
      expect(matcher).toBeDefined();
      expect(ch.bossName).toMatch(matcher!);
    }
  });

  it('2. salvages unsettled Endless Tower and Campaign loot on retryCurrentBattle and startBattle without double-counting settled runs', () => {
    const baseSave = createStarterSave();
    useGameStore.setState({
      save: baseSave,
      screen: 'home',
      activeRun: null,
      autoSavedRun: null,
      runInstanceId: 10,
      settledRunInstanceId: null,
      lastSettlement: null,
    });

    // Start Endless Tower, advance to Floor 10 with loot, then mid-run Retry -> must salvage Floor 1..9 rewards!
    useGameStore.getState().startEndlessTower();
    const endlessRun = useGameStore.getState().activeRun!;
    endlessRun.wave = 10; // 9 cleared floors -> 9*35=315 bonus gold, 30 gems, 2 crystals
    endlessRun.goldCollected = 200;
    endlessRun.gemsCollected = 15;
    endlessRun.crystalsCollected = 3;

    const goldBeforeRetry = useGameStore.getState().save.gold;
    const gemsBeforeRetry = useGameStore.getState().save.gems;
    const crystalsBeforeRetry = useGameStore.getState().save.crystals;

    useGameStore.getState().retryCurrentBattle();
    const afterRetrySave = useGameStore.getState().save;
    expect(afterRetrySave.gold).toBe(goldBeforeRetry + 200 + 9 * 35);
    expect(afterRetrySave.gems).toBe(gemsBeforeRetry + 15 + 30);
    expect(afterRetrySave.crystals).toBe(crystalsBeforeRetry + 3 + 2);
    expect(afterRetrySave.endlessBestWave).toBe(9);

    // Settled defeat run followed by retryCurrentBattle must NOT double-credit!
    const freshEndless = useGameStore.getState().activeRun!;
    freshEndless.wave = 6;
    freshEndless.goldCollected = 100;
    useGameStore.getState().settleBattleRun('defeat', freshEndless);
    const goldAfterSettle = useGameStore.getState().save.gold;
    useGameStore.getState().retryCurrentBattle();
    expect(useGameStore.getState().save.gold).toBe(goldAfterSettle);
  });

  it('3. triggers skill_picker & robeWaveHealRatio when Companion Pet or castActiveMageNova kills monsters for a level-up', () => {
    const save = createStarterSave();
    save.equipped.robe.tier = 3; // +6% wave advance heal
    save.activePetId = 'flame_fox';
    save.unlockedPets.flame_fox = 3;

    const petState = createCombatRun(1, save, 'campaign', 3001);
    petState.heroHp = 500;
    petState.xp = petState.xpToNext - 5;
    petState.petCastCd = 1;
    petState.wave = 10;
    petState.monsters = [
      makeMonster({
        id: 'low_miniboss',
        kind: 'boss_minotaur',
        isMiniBoss: true,
        col: 2,
        row: 2,
        gridW: 2,
        gridH: 2,
        hp: 40,
        maxHp: 3000,
        bossTurnCounter: 0, // holdForBoss = true during march, then pet slays it!
      }),
    ];

    fireVolley(petState, { x: -0.9, y: -0.43 });
    recallVolleyEarly(petState);
    for (let i = 0; i < 400 && petState.phase !== 'skill_picker' && petState.phase !== 'aiming'; i += 1) {
      stepCombatSimulation(petState, 1 / 60);
    }

    expect(petState.wave).toBe(11);
    expect(petState.heroHp).toBeGreaterThan(500); // robeWaveHealRatio triggered!
    expect(petState.phase).toBe('skill_picker');
    expect(petState.skillChoices).toHaveLength(3);

    // castActiveMageNova killing one monster while another survives also enters skill_picker
    const novaState = createCombatRun(1, createStarterSave(), 'campaign', 3002);
    novaState.manaCharge = 100;
    novaState.xp = novaState.xpToNext - 5;
    novaState.monsters = [
      makeMonster({ id: 'weak_m', kind: 'slime', col: 1, row: 2, hp: 50, maxHp: 300 }),
      makeMonster({ id: 'tank_m', kind: 'slime', col: 4, row: 2, hp: 2000, maxHp: 2000 }),
    ];
    castActiveMageNova(novaState);
    expect(novaState.phase).toBe('skill_picker');
    expect(novaState.skillChoices).toHaveLength(3);
  });

  it('4. detonates powder_keg and clears solid props when monsters march onto them, preventing monster-prop overlap', () => {
    const state = createCombatRun(3, createStarterSave(), 'campaign', 3003);
    const marcher = makeMonster({
      id: 'keg_marcher',
      kind: 'slime',
      col: 2,
      row: 2,
      hp: 900,
      maxHp: 900,
    });
    const pillarMarcher = makeMonster({
      id: 'pillar_marcher',
      kind: 'orc_shield',
      col: 4,
      row: 2,
      hp: 900,
      maxHp: 900,
    });
    state.monsters = [marcher, pillarMarcher];
    state.props = [
      { id: 'keg_at_3', kind: 'powder_keg', col: 2, row: 3, hp: 1, maxHp: 1, turnsLeft: 5 },
      { id: 'pillar_at_3', kind: 'stone_pillar', col: 4, row: 3, hp: 3, maxHp: 3, turnsLeft: 6 },
    ];

    fireVolley(state, { x: -0.92, y: -0.39 });
    recallVolleyEarly(state);
    for (let i = 0; i < 400 && state.phase !== 'aiming'; i += 1) {
      stepCombatSimulation(state, 1 / 60);
    }

    // Both props at row 3 were resolved (keg exploded hurting marcher; pillar crushed)
    expect(state.props.find((p) => p.id === 'keg_at_3')).toBeUndefined();
    expect(state.props.find((p) => p.id === 'pillar_at_3')).toBeUndefined();
    expect(marcher.hp).toBeLessThan(900);
    expect(marcher.burnTurns).toBeGreaterThan(0);
  });

  it('5. scales ice_dragon smoothly (+5%/lv), removes hidden thunder_owl atk mult, enforces <=28 active+queued ball cap on meteor/split, and scales endless gold', () => {
    const save = createStarterSave();
    expect(computeHeroTotalStats(save)).toEqual({ atk: 100, maxHp: 1000 });
    save.unlockedPets.ice_dragon = 2;
    expect(computeHeroTotalStats(save)).toEqual({ atk: 105, maxHp: 1050 });

    save.activePetId = 'thunder_owl';
    save.unlockedPets.thunder_owl = 1;
    expect(computeHeroTotalStats(save)).toEqual({ atk: 100, maxHp: 1000 });

    // Meteor / Split cap with heavy launchQueue never exceeds 28
    const capState = createCombatRun(1, createStarterSave(), 'campaign', 3005);
    capState.heroX = gridCellCenter(2, 6).x;
    capState.ballDeck = Array.from({ length: 27 }, (_, idx) =>
      idx % 2 === 0 ? 'meteor' : 'split',
    );
    capState.monsters = [
      makeMonster({ id: 'cap_wall', kind: 'slime', col: 2, row: 3, hp: 50000, maxHp: 50000 }),
    ];
    fireVolley(capState, { x: 0, y: -1 });
    let peakActivePlusQueued = 0;
    for (let i = 0; i < 900 && capState.phase === 'shooting'; i += 1) {
      stepCombatSimulation(capState, 1 / 60);
      const total =
        capState.balls.filter((b) => b.active).length + capState.launchQueue.length;
      if (total > peakActivePlusQueued) peakActivePlusQueued = total;
    }
    expect(peakActivePlusQueued).toBeLessThanOrEqual(28);

    // Endless Floor 40 slime drops significantly more gold than Floor 1 slime
    const floor1 = createCombatRun(0, createStarterSave(), 'endless_tower', 3006);
    floor1.heroX = gridCellCenter(2, 6).x;
    floor1.ballDeck = ['normal', 'normal'];
    floor1.monsters = [makeMonster({ id: 'e1', kind: 'slime', col: 2, row: 3, hp: 50, maxHp: 50 })];
    fireVolley(floor1, { x: 0, y: -1 });
    for (let i = 0; i < 200 && floor1.phase === 'shooting'; i += 1) {
      stepCombatSimulation(floor1, 1 / 60);
    }

    const floor40 = createCombatRun(0, createStarterSave(), 'endless_tower', 3007);
    floor40.wave = 40;
    floor40.heroX = gridCellCenter(2, 6).x;
    floor40.ballDeck = ['normal', 'normal'];
    floor40.monsters = [
      makeMonster({ id: 'e40', kind: 'slime', col: 2, row: 3, hp: 50, maxHp: 50 }),
    ];
    fireVolley(floor40, { x: 0, y: -1 });
    for (let i = 0; i < 200 && floor40.phase === 'shooting'; i += 1) {
      stepCombatSimulation(floor40, 1 / 60);
    }
    expect(floor40.goldCollected).toBeGreaterThan(floor1.goldCollected * 2);

    // Companion pet right-side cast origin check
    const rightPetState = createCombatRun(1, createStarterSave(), 'campaign', 3008);
    rightPetState.petCastCd = 1;
    rightPetState.heroX = 330;
    rightPetState.monsters = [
      makeMonster({ id: 'rp1', kind: 'slime', col: 2, row: 2, hp: 800, maxHp: 800 }),
    ];
    fireVolley(rightPetState, { x: 0, y: -1 });
    recallVolleyEarly(rightPetState);
    for (let i = 0; i < 400 && rightPetState.phase !== 'aiming'; i += 1) {
      stepCombatSimulation(rightPetState, 1 / 60);
    }
    const petCastEv = rightPetState.events.find((e) => e.type === 'pet_cast_skill');
    expect(petCastEv?.type === 'pet_cast_skill' && petCastEv.startX).toBeGreaterThan(
      BOARD.left,
    );
  });
});

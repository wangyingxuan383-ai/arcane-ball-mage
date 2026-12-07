import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildExpectedSaveAtChapter,
  simulateBotRun,
} from '../../src/core/balanceBots';
import {
  CHAPTER_CONFIGS,
  MONSTER_META,
  REALM_CONFIGS,
  SKILL_UPGRADES,
  computeHeroTotalStats,
  getChapterById,
} from '../../src/core/catalog';
import {
  applySkillChoice,
  createCombatRun,
  fireVolley,
  resolveArcaneEventChoice,
  stepCombatSimulation,
} from '../../src/core/combatEngine';
import {
  BOARD,
  CHAPTERS_PER_REALM,
  GEAR_TIER_MAX_LEVEL,
  type GearSlotId,
  type MonsterEntity,
  type MonsterKind,
  TOTAL_CAMPAIGN_CHAPTERS,
  gridCellCenter,
} from '../../src/core/contracts';
import { ARCANE_WORKSHOP_EVENTS } from '../../src/core/mageArsenalCatalog';
import {
  canAffordAnyGearUpgrade,
  countAffordableUpgrades,
  createStarterSave,
  getGearNotificationCount,
  useGameStore,
} from '../../src/store/useGameStore';

const ALL_SLOTS: readonly GearSlotId[] = [
  'staff',
  'robe',
  'ring',
  'crown',
  'bracer',
  'boots',
];

function makeTestMonster(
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
    atk: overrides.atk ?? 100,
    isRanged:
      overrides.isRanged ??
      (overrides.kind === 'archer' ||
        overrides.kind === 'necromancer' ||
        overrides.kind === 'frost_witch' ||
        overrides.kind === 'blood_cultist'),
    hasFrontShield: overrides.hasFrontShield ?? overrides.kind === 'orc_shield',
    isHealer:
      overrides.isHealer ??
      (overrides.kind === 'shaman' || overrides.kind === 'tide_siren'),
    explodesOnDeath:
      overrides.explodesOnDeath ??
      (overrides.kind === 'fire_bat' || overrides.kind === 'magma_beetle'),
    frostArmorActive:
      overrides.frostArmorActive ??
      (overrides.kind === 'frost_revenant' ? true : undefined),
    phaseParityHits:
      overrides.phaseParityHits ??
      (overrides.kind === 'astral_sentinel' ? 0 : undefined),
    voidEvadeReady:
      overrides.voidEvadeReady ??
      (overrides.kind === 'void_reaver' ? true : undefined),
    isSpawnedMinion: overrides.isSpawnedMinion,
    divineShield: overrides.divineShield,
    berserkTriggered: overrides.berserkTriggered,
    actionCd: overrides.actionCd ?? 1,
    actionPeriod: overrides.actionPeriod ?? 2,
    bossSlamCols: overrides.bossSlamCols ?? null,
    bossTurnCounter: overrides.bossTurnCounter ?? 0,
    frozenTurns: overrides.frozenTurns ?? 0,
    burnTurns: overrides.burnTurns ?? 0,
    burnTickDmg: overrides.burnTickDmg ?? 0,
    prevCol: overrides.col,
    prevRow: overrides.row,
    spawnStaggerIndex: 0,
  };
}

describe('v5 Balance Curve, Tier Caps, Ten-Realm Monsters/Props/Workshop & Bot Skill Differentiation', () => {
  beforeEach(() => {
    const fresh = createStarterSave();
    useGameStore.setState({
      save: fresh,
      screen: 'home',
      activeTab: 'adventure',
      activeRun: null,
      autoSavedRun: null,
      settledRunInstanceId: null,
      lastSettlement: null,
      freeChestAvailable: false,
      settingsOpen: false,
      codexOpen: false,
      quickInspectEntryId: null,
    });
  });

  it('enforces GEAR_TIER_MAX_LEVEL (10/20/30/45/80), Paragon scaling, and monotonic Ch.1..100 expected progression saves', () => {
    expect(GEAR_TIER_MAX_LEVEL).toEqual({
      1: 10,
      2: 20,
      3: 30,
      4: 45,
      5: 80,
    });

    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        gold: 500_000,
        inventory: [],
      },
    }));

    // Tier 1 staff starts at Lv.1 and must stop strictly at Lv.10 even when requesting 50 steps
    const upRes = useGameStore.getState().upgradeEquippedSlot('staff', 50);
    expect(upRes.ok).toBe(true);
    expect(upRes.newLevel).toBe(10);
    expect(upRes.stepsUpgraded).toBe(9);
    expect(useGameStore.getState().save.equipped.staff.level).toBe(10);

    const goldAfterCap = useGameStore.getState().save.gold;
    const cappedAttempt = useGameStore.getState().upgradeEquippedSlot('staff', 1);
    expect(cappedAttempt.ok).toBe(false);
    expect(cappedAttempt.newLevel).toBe(10);
    expect(cappedAttempt.stepsUpgraded).toBe(0);
    expect(useGameStore.getState().save.gold).toBe(goldAfterCap);

    // Cap every remaining equipped slot at its tier cap -> zero false red-dot notifications!
    for (const slot of ALL_SLOTS) {
      useGameStore.getState().upgradeEquippedSlot(slot, 99);
      const eq = useGameStore.getState().save.equipped[slot];
      expect(eq.level).toBe(GEAR_TIER_MAX_LEVEL[eq.tier]);
    }
    const cappedSave = useGameStore.getState().save;
    expect(canAffordAnyGearUpgrade(cappedSave)).toBe(false);
    expect(countAffordableUpgrades(cappedSave)).toBe(0);
    expect(getGearNotificationCount(cappedSave)).toBe(0);

    // Over-cap legacy gear (e.g. Lv.16 Tier-1 from v4 migration) is preserved and rejected cleanly
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        equipped: {
          ...s.save.equipped,
          ring: { uid: 'legacy_ring', slot: 'ring', tier: 1, level: 16 },
        },
      },
    }));
    const legacyRes = useGameStore.getState().upgradeEquippedSlot('ring', 1);
    expect(legacyRes.ok).toBe(false);
    expect(legacyRes.newLevel).toBe(16);
    expect(legacyRes.stepsUpgraded).toBe(0);

    // Expected saves across all 100 chapters strictly respect GEAR_TIER_MAX_LEVEL & scale monotonically
    let prevAtk = 0;
    let prevHp = 0;
    for (let ch = 1; ch <= 100; ch += 1) {
      const expSave = buildExpectedSaveAtChapter(ch, 'ember_pyromancer');
      for (const slot of ALL_SLOTS) {
        const piece = expSave.equipped[slot];
        expect(piece.level).toBeLessThanOrEqual(GEAR_TIER_MAX_LEVEL[piece.tier]);
      }
      const stats = computeHeroTotalStats(expSave);
      expect(stats.atk).toBeGreaterThanOrEqual(prevAtk);
      expect(stats.maxHp).toBeGreaterThanOrEqual(prevHp);
      prevAtk = stats.atk;
      prevHp = stats.maxHp;
    }
    const ch100Save = buildExpectedSaveAtChapter(100);
    expect(ch100Save.equipped.boots.relicId).toBe('relic_boots_phantom');
    expect(ch100Save.equipped.staff.tier).toBe(5);
    expect(ch100Save.paragonLevel ?? 0).toBeGreaterThan(0);
  });

  it('maintains strict 100-chapter curve monotonicity within all 10 realms and compressed 6-15 wave pacing', () => {
    expect(TOTAL_CAMPAIGN_CHAPTERS).toBe(100);
    expect(CHAPTER_CONFIGS).toHaveLength(100);
    expect(REALM_CONFIGS).toHaveLength(10);

    const starterStats = computeHeroTotalStats(createStarterSave());
    expect(starterStats).toEqual({ atk: 100, maxHp: 1000 });

    const ch1 = getChapterById(1);
    expect(ch1.maxWaves).toBe(10);
    expect(ch1.hpMult).toBe(1.0);
    expect(ch1.atkMult).toBe(1.0);

    // Monotonicity within each 10-stage realm AND globally across 1..100
    for (let r = 0; r < REALM_CONFIGS.length; r += 1) {
      const startIdx = r * CHAPTERS_PER_REALM;
      for (let s = 1; s < CHAPTERS_PER_REALM; s += 1) {
        const prev = CHAPTER_CONFIGS[startIdx + s - 1]!;
        const curr = CHAPTER_CONFIGS[startIdx + s]!;
        expect(curr.realmId).toBe(r + 1);
        expect(curr.hpMult).toBeGreaterThan(prev.hpMult);
        expect(curr.atkMult).toBeGreaterThan(prev.atkMult);
      }

      const stage3 = CHAPTER_CONFIGS[startIdx + 2]!;
      const stage5 = CHAPTER_CONFIGS[startIdx + 4]!;
      const stage10 = CHAPTER_CONFIGS[startIdx + 9]!;
      expect(stage3.maxWaves).toBe(6);
      expect(stage5.maxWaves).toBe(12);
      expect(stage10.maxWaves).toBe(15);
    }

    for (let i = 1; i < CHAPTER_CONFIGS.length; i += 1) {
      expect(CHAPTER_CONFIGS[i]!.hpMult).toBeGreaterThan(CHAPTER_CONFIGS[i - 1]!.hpMult);
      expect(CHAPTER_CONFIGS[i]!.atkMult).toBeGreaterThan(CHAPTER_CONFIGS[i - 1]!.atkMult);
    }
  });

  it('executes new Ten-Realm monster mechanics, board props, handcrafted waves, 42 school-weighted skills & 36 workshop choices', () => {
    const save = createStarterSave();

    // 1. Handcrafted Ch.1 Wave 1 spawns funnel formation (7 monsters)
    const ch1 = createCombatRun(1, save, 'campaign', 12345);
    expect(ch1.monsters.length).toBe(7);

    // 2. Jailer Warden takes 1.8x damage after wall bounce vs direct unbounced hit
    const wardenDirectRun = createCombatRun(2, save, 'campaign', 777);
    wardenDirectRun.critRate = 0;
    wardenDirectRun.props = [];
    const wardenA = makeTestMonster({
      id: 'w_direct',
      kind: 'jailer_warden',
      col: 2,
      row: 3,
      hp: 5000,
      maxHp: 5000,
    });
    wardenDirectRun.monsters = [wardenA];
    wardenDirectRun.ballDeck = ['normal'];
    wardenDirectRun.heroX = gridCellCenter(2, 6).x;
    fireVolley(wardenDirectRun, { x: 0, y: -1 });
    while (wardenDirectRun.balls[0]?.active && wardenA.hp === 5000) {
      stepCombatSimulation(wardenDirectRun, 1 / 60);
    }
    const directLoss = 5000 - wardenA.hp;
    expect(directLoss).toBe(100);

    const wardenBankRun = createCombatRun(2, save, 'campaign', 777);
    wardenBankRun.critRate = 0;
    wardenBankRun.wallBounceBonus = 0;
    wardenBankRun.props = [];
    const wardenB = makeTestMonster({
      id: 'w_bank',
      kind: 'jailer_warden',
      col: 1,
      row: 2,
      hp: 5000,
      maxHp: 5000,
    });
    wardenBankRun.monsters = [wardenB];
    wardenBankRun.ballDeck = ['normal'];
    wardenBankRun.heroX = gridCellCenter(0, 6).x;
    const bankTargetY = gridCellCenter(1, 2).y;
    const mirrorX = 2 * (BOARD.left + BOARD.ballRadius) - gridCellCenter(1, 2).x;
    fireVolley(wardenBankRun, {
      x: mirrorX - wardenBankRun.heroX,
      y: bankTargetY - (BOARD.heroY - 18),
    });
    for (let i = 0; i < 90 && wardenB.hp === 5000; i += 1) {
      stepCombatSimulation(wardenBankRun, 1 / 60);
    }
    const bankLoss = 5000 - wardenB.hp;
    expect(bankLoss).toBe(180);

    // 3. Frost Revenant blocks first freeze & shatters for 2.0x on fire ball
    const revRun = createCombatRun(2, save, 'campaign', 888);
    revRun.critRate = 0;
    revRun.props = [];
    const revenant = makeTestMonster({
      id: 'rev_1',
      kind: 'frost_revenant',
      col: 2,
      row: 3,
      hp: 5000,
      maxHp: 5000,
      frostArmorActive: true,
    });
    revRun.monsters = [revenant];
    revRun.ballDeck = ['ice'];
    revRun.heroX = gridCellCenter(2, 6).x;
    fireVolley(revRun, { x: 0, y: -1 });
    while (revRun.balls[0]?.active && revenant.hp === 5000) {
      stepCombatSimulation(revRun, 1 / 60);
    }
    // Non-fire hit reduced by 35% (65 dmg) and guaranteed first ice freeze blocked by frostArmorActive!
    expect(5000 - revenant.hp).toBe(65);
    expect(revenant.frozenTurns).toBe(0);
    expect(revenant.frostArmorActive).toBe(false);

    // 4. Sand Scarab spawns 1 minion at 35% HP on death, and minion does not split again
    const scarabRun = createCombatRun(2, save, 'campaign', 999);
    scarabRun.props = [];
    const scarab = makeTestMonster({
      id: 'scarab_parent',
      kind: 'sand_scarab',
      col: 2,
      row: 3,
      hp: 50,
      maxHp: 1000,
    });
    scarabRun.monsters = [scarab];
    scarabRun.ballDeck = ['drill'];
    scarabRun.heroX = gridCellCenter(2, 6).x;
    fireVolley(scarabRun, { x: 0, y: -1 });
    for (let i = 0; i < 40 && scarabRun.monsters[0]?.id === 'scarab_parent'; i += 1) {
      stepCombatSimulation(scarabRun, 1 / 60);
    }
    expect(scarabRun.monsters).toHaveLength(1);
    expect(scarabRun.monsters[0]?.kind).toBe('sand_scarab');
    expect(scarabRun.monsters[0]?.isSpawnedMinion).toBe(true);
    expect(scarabRun.monsters[0]?.maxHp).toBe(350);

    // 5. Spike Grate skewers marching monster without disappearing & Gravity Well boosts + redirects ball
    const propRun = createCombatRun(2, save, 'campaign', 1111);
    propRun.monsters = [
      makeTestMonster({
        id: 'marcher',
        kind: 'slime',
        col: 2,
        row: 2,
        hp: 2000,
        maxHp: 2000,
      }),
    ];
    propRun.props = [
      {
        id: 'grate_1',
        kind: 'spike_grate',
        col: 2,
        row: 3,
        hp: 99,
        maxHp: 99,
        turnsLeft: 4,
      },
      {
        id: 'gwell_1',
        kind: 'gravity_well',
        col: 0,
        row: 4,
        hp: 99,
        maxHp: 99,
        turnsLeft: 4,
      },
    ];
    propRun.ballDeck = ['normal'];
    propRun.heroX = gridCellCenter(0, 6).x;
    fireVolley(propRun, { x: 0, y: -1 });
    let sawGravityRedirect = false;
    for (let i = 0; i < 180 && propRun.phase !== 'aiming'; i += 1) {
      stepCombatSimulation(propRun, 1 / 30);
      if (propRun.balls[0]?.gravityRedirected) {
        sawGravityRedirect = true;
      }
    }
    expect(sawGravityRedirect).toBe(true);
    expect(propRun.props.some((p) => p.id === 'grate_1')).toBe(true);
    expect(propRun.monsters[0]!.hp).toBeLessThan(2000 - 200);

    // 6. All 45 SKILL_UPGRADES (including 8 Awakening Combos) apply cleanly & schoolTag weighting favors owned school
    expect(SKILL_UPGRADES).toHaveLength(45);
    for (const def of SKILL_UPGRADES) {
      expect(def.schoolTag).toBeDefined();
      const sRun = createCombatRun(2, save, 'campaign', 4242);
      expect(applySkillChoice(sRun, def.id)).toBe(true);
    }

    let frostOffered = 0;
    const baseFrostShare =
      SKILL_UPGRADES.filter((s) => !s.isAwakeningCombo && s.schoolTag === 'frost').length /
      SKILL_UPGRADES.filter((s) => !s.isAwakeningCombo).length;
    for (let i = 0; i < 160; i += 1) {
      const wRun = createCombatRun(2, save, 'campaign', 9000 + i * 37);
      wRun.ownedSkills = { ball_ice: 4 };
      wRun.pendingLevelUps = 2;
      applySkillChoice(wRun, 'ball_ice');
      for (const ch of wRun.skillChoices) {
        if (ch.schoolTag === 'frost') frostOffered += 1;
      }
    }
    expect(frostOffered / (160 * 3)).toBeGreaterThan(baseFrostShare * 1.15);

    // 7. All 12 ARCANE_WORKSHOP_EVENTS (36 choices) resolve cleanly
    expect(ARCANE_WORKSHOP_EVENTS).toHaveLength(12);
    let totalChoices = 0;
    for (const ev of ARCANE_WORKSHOP_EVENTS) {
      for (const choice of ev.choices) {
        totalChoices += 1;
        const eRun = createCombatRun(3, save, 'campaign', 5050 + totalChoices);
        eRun.heroHp = Math.round(eRun.heroMaxHp * 0.5);
        eRun.pendingArcaneEvent = { ...ev, wave: 6 };
        expect(resolveArcaneEventChoice(eRun, choice.id)).toBe(true);
        expect(eRun.pendingArcaneEvent).toBeNull();
      }
    }
    expect(totalChoices).toBe(36);
  });

  it(
    'enforces Ch.1 tactical skill check, mid-game skill ordering, and Ch.100 endgame multi-mage viability',
    () => {
      const seedsCount = 6;

      // Chapter 1 (10 waves): RandomBot <= 50%, MediumBot >= 75%, LookaheadBot = 100%
      const ch1Save = buildExpectedSaveAtChapter(1);
      let ch1RandomWins = 0;
      let ch1MediumWins = 0;
      let ch1LookaheadWins = 0;
      for (let s = 0; s < seedsCount; s += 1) {
        const runSeed = 20260000 + 1 * 1009 + s * 7919;
        if (simulateBotRun(1, ch1Save, 'random', runSeed).win) ch1RandomWins += 1;
        if (simulateBotRun(1, ch1Save, 'medium', runSeed).win) ch1MediumWins += 1;
        if (simulateBotRun(1, ch1Save, 'lookahead', runSeed).win) ch1LookaheadWins += 1;
      }
      const ch1RandRate = ch1RandomWins / seedsCount;
      const ch1MedRate = ch1MediumWins / seedsCount;
      const ch1LookRate = ch1LookaheadWins / seedsCount;

      expect(ch1RandRate).toBeLessThanOrEqual(0.5);
      expect(ch1MedRate).toBeGreaterThanOrEqual(0.75);
      expect(ch1RandRate).toBeLessThan(ch1MedRate);
      expect(ch1LookRate).toBe(1.0);

      // Mid-Realm Boss (Ch.5) & Realm-1 Finale Boss (Ch.10): non-degenerate skill ordering
      const ch5Save = buildExpectedSaveAtChapter(5);
      let ch5MedWins = 0;
      let ch5RandWins = 0;
      for (let s = 0; s < seedsCount; s += 1) {
        const runSeed = 20260000 + 5 * 1009 + s * 7919;
        if (simulateBotRun(5, ch5Save, 'random', runSeed).win) ch5RandWins += 1;
        if (simulateBotRun(5, ch5Save, 'medium', runSeed).win) ch5MedWins += 1;
      }
      const ch5MedRate = ch5MedWins / seedsCount;
      expect(ch5MedRate).toBeGreaterThanOrEqual(0.3);
      expect(ch5MedRate).toBeLessThanOrEqual(0.85);
      expect(ch5RandWins).toBeLessThan(ch5MedWins);

      const ch10Save = buildExpectedSaveAtChapter(10);
      let ch10MedWins = 0;
      let ch10LookWins = 0;
      for (let s = 0; s < seedsCount; s += 1) {
        const runSeed = 20260000 + 10 * 1009 + s * 7919;
        if (simulateBotRun(10, ch10Save, 'medium', runSeed).win) ch10MedWins += 1;
        if (simulateBotRun(10, ch10Save, 'lookahead', runSeed).win) ch10LookWins += 1;
      }
      const ch10MedRate = ch10MedWins / seedsCount;
      const ch10LookRate = ch10LookWins / seedsCount;
      expect(ch10MedRate).toBeGreaterThanOrEqual(0.25);
      expect(ch10MedRate).toBeLessThanOrEqual(0.75);
      expect(ch10LookRate).toBeGreaterThanOrEqual(ch10MedRate);

      // Ch.100 Endgame: Both Frost Archmage AND Ember Pyromancer (Kale) are viable (Medium >= 30%, Random < Medium <= Lookahead)
      for (const mageId of ['frost_archmage', 'ember_pyromancer'] as const) {
        const ch100MageSave = buildExpectedSaveAtChapter(100, mageId);
        let randW = 0;
        let medW = 0;
        let lookW = 0;
        for (let s = 0; s < seedsCount; s += 1) {
          const runSeed = 20260000 + 100 * 1009 + s * 7919;
          if (simulateBotRun(100, ch100MageSave, 'random', runSeed).win) randW += 1;
          if (simulateBotRun(100, ch100MageSave, 'medium', runSeed).win) medW += 1;
          if (simulateBotRun(100, ch100MageSave, 'lookahead', runSeed).win) lookW += 1;
        }
        expect(medW / seedsCount).toBeGreaterThanOrEqual(0.3);
        expect(randW).toBeLessThan(medW);
        expect(lookW).toBeGreaterThanOrEqual(medW);
      }
    },
    90_000,
  );
});

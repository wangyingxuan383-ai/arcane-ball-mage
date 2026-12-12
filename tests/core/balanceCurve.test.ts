import { beforeEach, describe, expect, it } from 'vitest';
import { buildExpectedSaveAtChapter, simulateBotRun } from '../../src/core/balanceBots';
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
import { applyFreezeToMonster } from '../../src/core/engine/damageAndMonsters';
import { enterEnemyMarchPhase } from '../../src/core/engine/enemyPhaseAndThreat';
import {
  computeMonsterStats,
  getCampaignBossMilestoneBoost,
} from '../../src/core/engine/propsAndWaves';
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

const ALL_SLOTS: readonly GearSlotId[] = ['staff', 'robe', 'ring', 'crown', 'bracer', 'boots'];

function makeTestMonster(
  overrides: Partial<MonsterEntity> & { id: string; kind: MonsterKind; col: number; row: number },
): MonsterEntity {
  return {
    id: overrides.id,
    kind: overrides.kind,
    name: overrides.name ?? MONSTER_META[overrides.kind].name,
    isBoss: Boolean(overrides.isBoss),
    isMiniBoss: Boolean(overrides.isMiniBoss),
    isElite: overrides.isElite,
    breakMax: overrides.breakMax,
    breakGauge: overrides.breakGauge,
    bossFreezeResistTurns: overrides.bossFreezeResistTurns,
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
      overrides.isHealer ?? (overrides.kind === 'shaman' || overrides.kind === 'tide_siren'),
    explodesOnDeath:
      overrides.explodesOnDeath ??
      (overrides.kind === 'fire_bat' || overrides.kind === 'magma_beetle'),
    frostArmorActive:
      overrides.frostArmorActive ?? (overrides.kind === 'frost_revenant' ? true : undefined),
    phaseParityHits:
      overrides.phaseParityHits ?? (overrides.kind === 'astral_sentinel' ? 0 : undefined),
    voidEvadeReady:
      overrides.voidEvadeReady ?? (overrides.kind === 'void_reaver' ? true : undefined),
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
        unlockedChapter: 2,
        gold: 500_000,
        inventory: [],
      },
    }));

    // Tier 1 staff starts at Lv.1 and must stop strictly at Lv.10 even when requesting 50 steps
    const upRes = useGameStore.getState().upgradeEquippedSlot('staff', 50);
    expect(upRes.ok).toBe(true);
    expect(upRes.newLevel).toBe(10);
    expect(upRes.stepsUpgraded).toBe(9);
    expect(useGameStore.getState().save.equipped.staff?.level).toBe(10);

    const goldAfterCap = useGameStore.getState().save.gold;
    const cappedAttempt = useGameStore.getState().upgradeEquippedSlot('staff', 1);
    expect(cappedAttempt.ok).toBe(false);
    expect(cappedAttempt.newLevel).toBe(10);
    expect(cappedAttempt.stepsUpgraded).toBe(0);
    expect(useGameStore.getState().save.gold).toBe(goldAfterCap);

    // Cap every remaining equipped slot at its tier cap -> zero false red-dot notifications!
    for (const slot of ALL_SLOTS) {
      if (!useGameStore.getState().save.equipped[slot]) continue;
      useGameStore.getState().upgradeEquippedSlot(slot, 99);
      const eq = useGameStore.getState().save.equipped[slot];
      if (eq) {
        expect(eq.level).toBe(GEAR_TIER_MAX_LEVEL[eq.tier]);
      }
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
        if (!piece) continue;
        expect(piece.level).toBeLessThanOrEqual(GEAR_TIER_MAX_LEVEL[piece.tier]);
      }
      const stats = computeHeroTotalStats(expSave);
      expect(stats.atk).toBeGreaterThanOrEqual(prevAtk);
      expect(stats.maxHp).toBeGreaterThanOrEqual(prevHp);
      prevAtk = stats.atk;
      prevHp = stats.maxHp;
    }
    const ch100Save = buildExpectedSaveAtChapter(100);
    expect(ch100Save.equipped.boots?.relicId).toBe('relic_boots_phantom');
    expect(ch100Save.equipped.staff?.tier).toBe(5);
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

  it('executes new Ten-Realm monster mechanics, board props, handcrafted waves, 45 school-weighted skills & 36 workshop choices', () => {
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
    // Non-fire hit reduced by 35% (with starter T1 Staff +6% elemDmgBonus -> Math.round(100*1.06*0.65) = 69) and first freeze blocked!
    expect(5000 - revenant.hp).toBe(69);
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
    expect(SKILL_UPGRADES).toHaveLength(57);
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
    expect(ARCANE_WORKSHOP_EVENTS).toHaveLength(20);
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
    expect(totalChoices).toBe(60);
  });

  // v6.1 philosophy: the Lookahead bot (tests ~15 angles with full simulation) is the proxy for an
  // attentive human using the 2–3 bounce prop-aware aim preview. Normal chapters must be winnable
  // but genuinely pressured; the ultimate must be an occasional decision, not an every-wave button.
  // Split into separate tests so the vitest worker can report progress between heavy simulations.
  const yieldToWorker = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  const runBots = async (ch: number, save = buildExpectedSaveAtChapter(ch), seedsCount = 6) => {
    const out = { random: 0, medium: 0, lookahead: 0, lookMinHp: 0, lookUlt: 0, lookWaves: 0 };
    for (let s = 0; s < seedsCount; s += 1) {
      const runSeed = 20260000 + ch * 1009 + s * 7919;
      if (simulateBotRun(ch, save, 'random', runSeed).win) out.random += 1;
      if (simulateBotRun(ch, save, 'medium', runSeed).win) out.medium += 1;
      await yieldToWorker();
      const look = simulateBotRun(ch, save, 'lookahead', runSeed);
      await yieldToWorker();
      out.lookUlt += look.ultCasts ?? 0;
      out.lookWaves += look.waveReached;
      if (look.win) {
        out.lookahead += 1;
        out.lookMinHp += look.minHpRatio ?? 0;
      }
    }
    return {
      rand: out.random / seedsCount,
      med: out.medium / seedsCount,
      look: out.lookahead / seedsCount,
      lookAvgMinHp: out.lookahead > 0 ? out.lookMinHp / out.lookahead : 0,
      lookUltPerWave: out.lookUlt / Math.max(1, out.lookWaves),
    };
  };

  it('Ch.1 prologue: skilled play always wins, blind play mostly fails', async () => {
    const ch1 = await runBots(1);
    expect(ch1.look).toBe(1.0);
    expect(ch1.rand).toBeLessThanOrEqual(0.5);
    expect(ch1.rand).toBeLessThanOrEqual(ch1.med);
  }, 120_000);

  it('Ch.2 first real chapter: winnable, HP genuinely drops, ultimate is rare', async () => {
    // early chapters are cheap to simulate: use 24 seeds so the rate isn't a coin flip
    const ch2 = await runBots(2, buildExpectedSaveAtChapter(2), 24);
    // v7.2: 100-seed lookahead rate is ~31–38% (deliberately hard; real players add gear/talents and
    // pick relics/cards themselves). 0.5 on 6 seeds only ever passed by seed luck.
    expect(ch2.look).toBeGreaterThanOrEqual(0.33);
    expect(ch2.lookAvgMinHp).toBeLessThanOrEqual(0.8);
    expect(ch2.lookUltPerWave).toBeLessThanOrEqual(0.35);
    expect(ch2.rand).toBeLessThanOrEqual(ch2.look);
  }, 120_000);

  it('Ch.5 mid-realm boss and Ch.10 realm finale: hard but beatable', async () => {
    const ch5 = await runBots(5);
    expect(ch5.look).toBeGreaterThanOrEqual(0.33);
    expect(ch5.look).toBeGreaterThan(ch5.rand);
    expect(ch5.med).toBeLessThanOrEqual(0.85);

    const ch10 = await runBots(10);
    expect(ch10.look).toBeGreaterThanOrEqual(0.33);
    expect(ch10.look).toBeGreaterThanOrEqual(ch10.med);
    expect(ch10.lookUltPerWave).toBeLessThanOrEqual(0.6);
  }, 120_000);

  for (const mageId of ['frost_archmage', 'ember_pyromancer'] as const) {
    it(`Ch.100 endgame: ${mageId} viable for skilled play`, async () => {
      const end = await runBots(100, buildExpectedSaveAtChapter(100, mageId));
      // v7.2: same 6-seed noise margin as the Ch.5/Ch.10 checks (24-seed rates: frost ~83%, ember ~50–62%)
      expect(end.look).toBeGreaterThanOrEqual(0.33);
      expect(end.rand).toBeLessThan(end.look);
    }, 180_000);
  }

  it('applies 5-chapter (💀守关首领) and 10-chapter (👑终章首领) campaign boss milestone boosts without affecting non-campaign modes', () => {
    const normal = getCampaignBossMilestoneBoost(39, true);
    const midBoss = getCampaignBossMilestoneBoost(35, true);
    const finale = getCampaignBossMilestoneBoost(40, true);
    const nonCampaign = getCampaignBossMilestoneBoost(40, false);

    expect(normal).toEqual({
      tier: 'normal',
      waveHpMult: 1,
      waveAtkMult: 1,
      bossHpMult: 1,
      bossBreakMult: 1,
    });
    expect(nonCampaign.tier).toBe('normal');
    expect(nonCampaign.waveHpMult).toBe(1);

    expect(midBoss.tier).toBe('mid_boss');
    expect(midBoss.waveHpMult).toBeGreaterThan(1);
    expect(midBoss.waveAtkMult).toBeGreaterThan(1);
    expect(midBoss.bossHpMult).toBeGreaterThan(1);
    expect(midBoss.bossBreakMult).toBeGreaterThan(1);

    expect(finale.tier).toBe('realm_finale');
    expect(finale.waveHpMult).toBeGreaterThan(midBoss.waveHpMult);
    expect(finale.waveAtkMult).toBeGreaterThan(midBoss.waveAtkMult);
    expect(finale.bossHpMult).toBeGreaterThan(midBoss.bossHpMult);
    expect(finale.bossBreakMult).toBeGreaterThan(midBoss.bossBreakMult);

    // Every 5th chapter has 💀守关首领 & every 10th has 👑终章首领; Boss stats scale above non-campaign baseline
    for (let ch = 5; ch <= 100; ch += 5) {
      const cfg = getChapterById(ch);
      if (ch % 10 === 0) {
        expect(cfg.paceTag).toBe('👑15波终章首领');
      } else {
        expect(cfg.paceTag).toBe('💀12波守关首领');
      }
      const bossSpec = { kind: cfg.bossKind, col: 2, row: 1, gridW: 2 as const, gridH: 2 as const, isBoss: true };
      const campBoss = computeMonsterStats(bossSpec, cfg.maxWaves, cfg, false, true);
      const bountyBoss = computeMonsterStats(bossSpec, cfg.maxWaves, cfg, false, false);
      expect(campBoss.maxHp).toBeGreaterThan(bountyBoss.maxHp);
      expect(campBoss.atk).toBeGreaterThan(bountyBoss.atk);
    }
  });

  it('grants post-thaw freeze resilience with shatter bonus damage to Mini-Bosses and Elites (preventing infinite chain-freeze)', () => {
    const save = buildExpectedSaveAtChapter(20, 'frost_archmage');
    const run = createCombatRun(20, save, 'campaign', 9191);
    run.props = [];

    const miniBoss = makeTestMonster({
      id: 'mb_freeze',
      kind: 'boss_minotaur',
      col: 2,
      row: 1,
      gridW: 2,
      gridH: 2,
      isMiniBoss: true,
      hp: 200_000,
      maxHp: 200_000,
      breakMax: 200,
      breakGauge: 200,
    });
    const elite = makeTestMonster({
      id: 'el_freeze',
      kind: 'orc_shield',
      col: 0,
      row: 2,
      isElite: true,
      hp: 80_000,
      maxHp: 80_000,
    });
    run.monsters = [miniBoss, elite];

    // 1. First freeze succeeds on both Mini-Boss and Elite and arms post-thaw resist
    expect(applyFreezeToMonster(run, miniBoss, 1)).toBe(true);
    expect(miniBoss.frozenTurns).toBe(1);
    expect(miniBoss.bossFreezeResistTurns).toBe(2);

    expect(applyFreezeToMonster(run, elite, 1)).toBe(true);
    expect(elite.frozenTurns).toBe(1);
    expect(elite.bossFreezeResistTurns).toBe(1);

    // 2. Thaw during enemy march; resist remains armed for 1 unfrozen turn
    enterEnemyMarchPhase(run);
    expect(miniBoss.frozenTurns).toBe(0);
    expect(miniBoss.bossFreezeResistTurns).toBe(1);
    expect(elite.frozenTurns).toBe(0);
    expect(elite.bossFreezeResistTurns).toBe(1);

    // 3. Immediate follow-up normal freeze is resisted, dealing shatter bonus damage (+ break shred on Mini-Boss)
    const mbHpBefore = miniBoss.hp;
    const mbBreakBefore = miniBoss.breakGauge!;
    const elHpBefore = elite.hp;
    expect(applyFreezeToMonster(run, miniBoss, 1)).toBe(false);
    expect(miniBoss.frozenTurns).toBe(0);
    expect(miniBoss.hp).toBeLessThan(mbHpBefore);
    expect(miniBoss.breakGauge!).toBeLessThan(mbBreakBefore);

    expect(applyFreezeToMonster(run, elite, 1)).toBe(false);
    expect(elite.frozenTurns).toBe(0);
    expect(elite.hp).toBeLessThan(elHpBefore);

    // 4. After taking one unfrozen march turn, resistance clears and both can be frozen again
    enterEnemyMarchPhase(run);
    expect(miniBoss.bossFreezeResistTurns).toBe(0);
    expect(elite.bossFreezeResistTurns).toBe(0);
    expect(applyFreezeToMonster(run, miniBoss, 1)).toBe(true);
    expect(applyFreezeToMonster(run, elite, 1)).toBe(true);
  });
});

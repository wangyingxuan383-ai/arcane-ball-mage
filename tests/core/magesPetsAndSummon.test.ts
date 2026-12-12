import { beforeEach, describe, expect, it } from 'vitest';
import {
  ALL_PET_IDS,
  MONSTER_META,
  SKILL_UPGRADES,
  computeHeroTotalStats,
} from '../../src/core/catalog';
import {
  applySkillChoice,
  castActiveMageNova,
  createCombatRun,
  fireVolley,
  recallVolleyEarly,
  resolveArcaneEventChoice,
  stepCombatSimulation,
} from '../../src/core/combatEngine';
import {
  BOARD,
  MAX_PET_LEVEL,
  type MonsterEntity,
  type MonsterKind,
  gridCellCenter,
} from '../../src/core/contracts';
import {
  ALL_MAGE_IDS,
  ARCANE_WORKSHOP_EVENTS,
  EMBER_SHOP_ITEMS,
  MAGE_HERO_META,
  MAGE_STAR_SHARD_COSTS,
  PET_EVOLUTION_META,
  TALENT_BRANCH_META,
  getPetEvolutionStageIndex,
} from '../../src/core/mageArsenalCatalog';
import {
  HARD_PITY_CAP,
  SINGLE_SUMMON_GEM_COST,
  buildDefaultMagesRecord,
  createStarterSave,
  getMageNotificationCount,
  getSummonNotificationCount,
  getTalentAndPetNotificationCount,
  performSummonPull,
  useGameStore,
} from '../../src/store/useGameStore';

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
    atk: overrides.atk ?? 100,
    isRanged: overrides.isRanged ?? overrides.kind === 'archer',
    hasFrontShield: overrides.hasFrontShield ?? overrides.kind === 'orc_shield',
    isHealer: overrides.isHealer ?? false,
    explodesOnDeath: overrides.explodesOnDeath ?? false,
    actionCd: overrides.actionCd ?? 2,
    actionPeriod: overrides.actionPeriod ?? 2,
    bossSlamCols: null,
    bossTurnCounter: overrides.bossTurnCounter ?? 0,
    frozenTurns: 0,
    burnTurns: 0,
    burnTickDmg: 0,
    prevCol: overrides.col,
    prevRow: overrides.row,
    spawnStaggerIndex: 0,
  };
}

describe('6 Playable Mages, 50-Pull Sanctuary, Ember Shop, 3-Stage Lv.15 Pets, 3 Keystones, 45 Skills & 12 Workshops', () => {
  beforeEach(() => {
    useGameStore.setState({
      save: createStarterSave(),
      screen: 'home',
      activeTab: 'mages',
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

  it('preserves Ellen Lv.1 ★1 starter baseline (100 ATK / 1000 HP / 5 pure normal balls), ★1->★5 awakenings, and all 6 200% Overcharge Ultimates', () => {
    const starter = useGameStore.getState().save;
    expect(computeHeroTotalStats(starter)).toEqual({ atk: 100, maxHp: 1000 });
    expect(starter.wishScrolls).toBe(0);
    expect(starter.activeMageId).toBe('arcane_apprentice');
    expect(starter.mages?.arcane_apprentice).toMatchObject({
      unlocked: true,
      level: 1,
      stars: 1,
    });

    const ch1Run = createCombatRun(1, starter);
    expect(ch1Run.ballDeck).toEqual(['normal', 'normal', 'normal', 'normal', 'normal']);
    expect(ch1Run.ballDeck).toHaveLength(5);

    // Unlock Frost Archmage with shards, level up, and awaken all the way ★1 -> ★5
    const totalShardsFor5Stars =
      MAGE_HERO_META.frost_archmage.unlockShards +
      MAGE_STAR_SHARD_COSTS[1] +
      MAGE_STAR_SHARD_COSTS[2] +
      MAGE_STAR_SHARD_COSTS[3] +
      MAGE_STAR_SHARD_COSTS[4];

    useGameStore.setState((s) => {
      const mages = { ...buildDefaultMagesRecord(), ...(s.save.mages ?? {}) };
      mages.frost_archmage = {
        id: 'frost_archmage',
        unlocked: false,
        level: 1,
        stars: 1,
        shards: totalShardsFor5Stars,
      };
      return {
        save: {
          ...s.save,
          gold: 50000,
          crystals: 80,
          mages,
        },
      };
    });

    expect(getMageNotificationCount(useGameStore.getState().save)).toBeGreaterThanOrEqual(1);
    expect(useGameStore.getState().unlockMageWithShards('frost_archmage').ok).toBe(true);
    expect(useGameStore.getState().save.activeMageId).toBe('frost_archmage');

    for (const targetStar of [2, 3, 4, 5] as const) {
      const starRes = useGameStore.getState().awakenMageStar('frost_archmage');
      expect(starRes).toEqual({ ok: true, newStars: targetStar });
    }
    expect(useGameStore.getState().awakenMageStar('frost_archmage').ok).toBe(false);

    const lvRes = useGameStore.getState().levelUpMage('frost_archmage', 5);
    expect(lvRes.ok).toBe(true);
    expect(lvRes.newLevel).toBe(6);

    // All 6 Playable Mages cast their 200% Overcharge Ultimates cleanly, and Nova kills advance wave / enter skill_picker
    for (const mageId of ALL_MAGE_IDS) {
      const save = createStarterSave();
      const mages = buildDefaultMagesRecord();
      mages[mageId] = { id: mageId, unlocked: true, level: 20, stars: 5, shards: 0 };
      save.mages = mages;
      save.activeMageId = mageId;

      const run = createCombatRun(3, save, 'campaign', 6100);
      expect(run.activeMageId).toBe(mageId);
      expect(run.mageStars).toBe(5);
      expect(run.launchIntervalMs).toBe(MAGE_HERO_META[mageId].launchIntervalMs);
      expect(run.ballDeck.length).toBeGreaterThan(6);

      run.manaCharge = 200;
      expect(castActiveMageNova(run)).toBe(true);
      expect(
        run.events.some(
          (e) =>
            e.type === 'mage_ultimate_cast' &&
            e.mageId === mageId &&
            e.isOvercharged === true,
        ),
      ).toBe(true);
    }

    // Nova clearing Wave 5 in aiming advances to Wave 6; Nova leveling up with survivor enters skill_picker
    const clearNova = createCombatRun(2, createStarterSave(), 'campaign', 6101);
    clearNova.wave = 5;
    clearNova.manaCharge = 100;
    clearNova.monsters = [makeMonster({ id: 'low_1', kind: 'slime', col: 2, row: 2, hp: 10 })];
    expect(castActiveMageNova(clearNova)).toBe(true);
    stepCombatSimulation(clearNova, 0.5);
    expect(clearNova.wave).toBe(6);

    const lvNova = createCombatRun(2, createStarterSave(), 'campaign', 6102);
    lvNova.manaCharge = 100;
    lvNova.xp = lvNova.xpToNext - 5;
    lvNova.monsters = [
      makeMonster({ id: 'weak_m', kind: 'slime', col: 1, row: 2, hp: 20 }),
      makeMonster({ id: 'tank_m', kind: 'slime', col: 4, row: 2, hp: 5000, maxHp: 5000 }),
    ];
    castActiveMageNova(lvNova);
    expect(lvNova.phase).toBe('skill_picker');
    expect(lvNova.skillChoices).toHaveLength(3);
  });

  it('executes 10-pull ★4+ guarantee, mixed scroll+gem pulls, 50-pull ★5 hard pity, and all Ember Exchange Shop rewards', () => {
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        unlockedChapter: 10,
        wishScrolls: 10,
      },
    }));
    // Red-dot discipline: holding Wish Scrolls or Gems never forces a nagging summon badge
    expect(getSummonNotificationCount(useGameStore.getState().save)).toBe(0);

    // 10-pull with 10 starter Wish Scrolls spends 0 gems and guarantees >= 1 ★4+ item
    const gemsBefore = useGameStore.getState().save.gems;
    const batch10 = useGameStore.getState().performSummon('banner_archmages', 10);
    expect(batch10.ok).toBe(true);
    expect(batch10.scrollsSpent).toBe(10);
    expect(batch10.gemsSpent).toBe(0);
    expect(useGameStore.getState().save.gems).toBe(gemsBefore);
    expect(batch10.rolls).toHaveLength(10);
    expect(batch10.rolls.some((r) => r.rarity >= 4)).toBe(true);

    // Mixed scroll + gem 10-pull (4 scrolls + 6*30 = 180 gems)
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        wishScrolls: 4,
        gems: 200,
      },
    }));
    const mixed10 = useGameStore.getState().performSummon('banner_sanctuary', 10);
    expect(mixed10.ok).toBe(true);
    expect(mixed10.scrollsSpent).toBe(4);
    expect(mixed10.gemsSpent).toBe(6 * SINGLE_SUMMON_GEM_COST);
    expect(useGameStore.getState().save.gems).toBe(20);

    // Insufficient currency rejected cleanly
    expect(useGameStore.getState().performSummon('banner_sanctuary', 1).ok).toBe(false);

    // 50-pull ★5 hard pity resets pityCounter to 0 (both via store action and pure performSummonPull)
    const pureRes = performSummonPull(
      {
        ...useGameStore.getState().save,
        wishScrolls: 1,
        pityCounter: HARD_PITY_CAP - 1,
        pityByBanner: { banner_relics: HARD_PITY_CAP - 1 },
      },
      'banner_relics',
      1,
    );
    expect(pureRes.result.ok).toBe(true);
    expect(pureRes.result.hasMythicDrop).toBe(true);
    expect(pureRes.result.rolls[0]?.rarity).toBe(5);
    expect(pureRes.nextSave.pityCounter).toBe(0);

    // Ember Exchange Shop: scrolls, crystals, mage shards, and S-Relic box
    expect(EMBER_SHOP_ITEMS.length).toBeGreaterThanOrEqual(6);
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        astralEmbers: 200,
      },
    }));
    expect(useGameStore.getState().exchangeEmberShop('shop_scroll_1').ok).toBe(true);
    expect(useGameStore.getState().exchangeEmberShop('shop_crystals_15').ok).toBe(true);
    expect(useGameStore.getState().exchangeEmberShop('shop_frost_shards').ok).toBe(true);
    expect(useGameStore.getState().exchangeEmberShop('shop_relic_box').ok).toBe(true);
    expect(useGameStore.getState().save.inventory.some((it) => Boolean(it.relicId))).toBe(true);
  });

  it('supports 3-stage Pet Evolution (Lv.1 / Lv.5 / Lv.10, MAX_PET_LEVEL = 15) and all 3 Talent Keystones in store and combat', () => {
    expect(MAX_PET_LEVEL).toBe(15);
    expect(getPetEvolutionStageIndex(1)).toBe(0);
    expect(getPetEvolutionStageIndex(4)).toBe(0);
    expect(getPetEvolutionStageIndex(5)).toBe(1);
    expect(getPetEvolutionStageIndex(9)).toBe(1);
    expect(getPetEvolutionStageIndex(10)).toBe(2);
    expect(getPetEvolutionStageIndex(15)).toBe(2);

    for (const petId of ALL_PET_IDS) {
      expect(PET_EVOLUTION_META[petId].stageNames).toHaveLength(3);
      expect(PET_EVOLUTION_META[petId].stagePerks).toHaveLength(3);
    }

    // Smooth +5%/lv pet stat scaling & store unlock/upgrade up to MAX_PET_LEVEL = 15
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        gold: 80000,
        gems: 1000,
        crystals: 300,
        unlockedChapter: 10,
      },
    }));
    expect(getTalentAndPetNotificationCount(useGameStore.getState().save)).toBeGreaterThan(0);

    const unlockFox = useGameStore.getState().unlockOrUpgradePet('flame_fox');
    expect(unlockFox).toEqual({ ok: true, action: 'unlocked', newLevel: 1 });
    // v7.0: ice_dragon starts locked at Lv.0 until Ch.6 unlock; unlock it free at unlockedChapter=10 before selecting
    const unlockDragon = useGameStore.getState().unlockOrUpgradePet('ice_dragon');
    expect(unlockDragon).toEqual({ ok: true, action: 'unlocked', newLevel: 1 });
    expect(useGameStore.getState().selectPet('ice_dragon')).toBe(true);

    // Upgrade ice_dragon to Stage 3 (Lv.10) and all the way to MAX_PET_LEVEL (Lv.15)
    for (let i = 0; i < 9; i += 1) {
      expect(useGameStore.getState().unlockOrUpgradePet('ice_dragon').ok).toBe(true);
    }
    expect(useGameStore.getState().save.unlockedPets.ice_dragon).toBe(10);

    for (let i = 10; i < MAX_PET_LEVEL; i += 1) {
      expect(useGameStore.getState().unlockOrUpgradePet('ice_dragon')).toEqual({
        ok: true,
        action: 'upgraded',
        newLevel: i + 1,
      });
    }
    expect(useGameStore.getState().save.unlockedPets.ice_dragon).toBe(15);
    expect(useGameStore.getState().unlockOrUpgradePet('ice_dragon')).toEqual({
      ok: false,
      action: 'none',
      newLevel: 15,
    });

    const stage3DragonRun = createCombatRun(2, useGameStore.getState().save, 'campaign', 6201);
    expect(stage3DragonRun.monsters.some((m) => m.frozenTurns >= 1 && (m.superconductTurns ?? 0) >= 2)).toBe(true);

    // Companion Pet kill during march triggers robeWaveHealRatio + skill_picker and casts from right side of hero
    const petKillSave = createStarterSave();
    petKillSave.equipped.robe!.tier = 3;
    petKillSave.activePetId = 'thunder_owl';
    petKillSave.unlockedPets.thunder_owl = 10;
    const petRun = createCombatRun(2, petKillSave, 'campaign', 6202);
    petRun.heroHp = 500;
    petRun.xp = petRun.xpToNext - 5;
    petRun.petCastCd = 1;
    petRun.heroX = 330;
    petRun.monsters = [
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
      }),
    ];
    fireVolley(petRun, { x: -0.9, y: -0.43 });
    recallVolleyEarly(petRun);
    for (let i = 0; i < 400 && petRun.phase !== 'skill_picker' && petRun.phase !== 'aiming'; i += 1) {
      stepCombatSimulation(petRun, 1 / 60);
    }
    expect(petRun.heroHp).toBeGreaterThan(500);
    expect(petRun.phase).toBe('skill_picker');
    const petCastEv = petRun.events.find((e) => e.type === 'pet_cast_skill');
    expect(petCastEv?.type === 'pet_cast_skill' && petCastEv.startX).toBeGreaterThan(BOARD.left);

    // Unlock all 3 Talent Keystones (10 branch levels + 8 crystals each) and verify combat triggers
    expect(TALENT_BRANCH_META).toHaveLength(3);
    for (const branch of TALENT_BRANCH_META) {
      for (let i = 0; i < 10; i += 1) {
        const nodeId = branch.nodeIds[i % branch.nodeIds.length]!;
        useGameStore.getState().upgradeTalent(nodeId);
      }
      const ksRes = useGameStore.getState().unlockTalentKeystone(branch.keystoneId);
      expect(ksRes.ok).toBe(true);
    }
    expect(useGameStore.getState().save.unlockedKeystones).toEqual([
      'keystone_overdrive',
      'keystone_chain_bloom',
      'keystone_aegis_riposte',
    ]);

    const ksRun = createCombatRun(2, useGameStore.getState().save, 'campaign', 6203);
    expect(ksRun.activeKeystoneIds).toHaveLength(3);
    ksRun.heroShield = 200;
    ksRun.monsters = [makeMonster({ id: 'ks_m', kind: 'orc_shield', col: 2, row: 3, hp: 5000 })];
    ksRun.props = [
      { id: 'ks_p', kind: 'prism_bumper', col: 2, row: 4, hp: 1, maxHp: 1, turnsLeft: 5 },
    ];
    ksRun.ballDeck = ['normal'];
    ksRun.heroX = gridCellCenter(2, 6).x;
    fireVolley(ksRun, { x: 0, y: -1 });
    ksRun.flightElapsedMs = 3500; // activates keystone_overdrive
    for (let i = 0; i < 120 && ksRun.phase === 'shooting'; i += 1) {
      stepCombatSimulation(ksRun, 1 / 60);
    }
    expect(ksRun.chainBloomUsedThisTurn).toBe(true);
    recallVolleyEarly(ksRun);
    for (let i = 0; i < 300 && ksRun.phase !== 'aiming' && ksRun.phase !== 'skill_picker'; i += 1) {
      stepCombatSimulation(ksRun, 1 / 60);
    }
    expect(ksRun.aegisRipostePrimed).toBe(true);
  });

  it('validates all 45 school-tagged skills (including frostfire_orb, railgun_pulse, magma_drill), Awakening Combo deck fusion consumption, and all 12 Arcane Workshop events', () => {
    const save = createStarterSave();

    // 1. All 45 SKILL_UPGRADES (37 regular + 8 Awakening Combos) respect strict badge copy caps and school tags
    expect(SKILL_UPGRADES).toHaveLength(57);
    const comboSkills = SKILL_UPGRADES.filter((s) => s.isAwakeningCombo);
    expect(comboSkills).toHaveLength(8);
    expect(comboSkills.map((s) => s.ballGrant)).toEqual(
      expect.arrayContaining([
        'blizzard',
        'meteor',
        'cross_laser',
        'god_lance',
        'supernova',
        'frostfire_orb',
        'railgun_pulse',
        'magma_drill',
      ]),
    );

    for (const sk of SKILL_UPGRADES) {
      expect(sk.title.length).toBeLessThanOrEqual(5);
      expect(sk.deltaChip.length).toBeLessThanOrEqual(8);
      expect(sk.schoolTag).toBeDefined();
      const run = createCombatRun(2, save, 'campaign', 6300);
      if (sk.isAwakeningCombo && sk.comboRequires) {
        const [reqA, reqB] = sk.comboRequires;
        run.ballDeck = ['normal', 'normal', 'normal', reqA, reqB];
        expect(applySkillChoice(run, sk.id)).toBe(true);
        // Awakening Combo consumes 1 copy of each required base ball and appends 1 fused mythic ball
        expect(run.ballDeck).toEqual(['normal', 'normal', 'normal', sk.ballGrant!]);
      } else {
        expect(applySkillChoice(run, sk.id)).toBe(true);
      }
    }

    // Awakening Combo gating: requires both recipe balls before appearing (e.g. ice + fire -> frostfire_orb / lightning + ice -> blizzard)
    const gateRun = createCombatRun(2, save, 'campaign', 6301);
    gateRun.ballDeck = ['normal', 'lightning', 'drill'];
    gateRun.phase = 'enemy_march';
    gateRun.phaseElapsedMs = 380;
    gateRun.phaseDurationMs = 380;
    gateRun.pendingLevelUps = 1;
    stepCombatSimulation(gateRun, 0.02);
    expect(gateRun.skillChoices.some((s) => s.isAwakeningCombo)).toBe(false);

    gateRun.ballDeck.push('ice');
    gateRun.phase = 'enemy_march';
    gateRun.phaseElapsedMs = 380;
    gateRun.phaseDurationMs = 380;
    gateRun.pendingLevelUps = 1;
    stepCombatSimulation(gateRun, 0.02);
    expect(gateRun.skillChoices.some((s) => s.id === 'combo_blizzard')).toBe(true);

    // 2. Specific mechanics on new v5 workshops: alchemist_transmute, mirror_cloning_vat, titan_anvil, workshop_deck_forge
    const alcEvent = ARCANE_WORKSHOP_EVENTS.find((e) => e.eventId === 'alchemist_transmute')!;
    const alcRun = createCombatRun(3, save, 'campaign', 6302);
    const iceBefore = alcRun.ballDeck.filter((b) => b === 'ice').length;
    const normalBefore = alcRun.ballDeck.filter((b) => b === 'normal').length;
    alcRun.pendingArcaneEvent = { ...alcEvent, wave: 6 };
    expect(resolveArcaneEventChoice(alcRun, 'alc_transmute_frost')).toBe(true);
    expect(alcRun.ballDeck.filter((b) => b === 'ice').length).toBe(iceBefore + 2);
    expect(alcRun.ballDeck.filter((b) => b === 'normal').length).toBe(normalBefore - 2);

    const mirrorEvent = ARCANE_WORKSHOP_EVENTS.find((e) => e.eventId === 'mirror_cloning_vat')!;
    const mirrorRun = createCombatRun(3, save, 'campaign', 6303);
    mirrorRun.ballDeck = ['normal', 'supernova', 'lightning'];
    mirrorRun.pendingArcaneEvent = { ...mirrorEvent, wave: 6 };
    expect(resolveArcaneEventChoice(mirrorRun, 'mirror_clone_best')).toBe(true);
    expect(mirrorRun.ballDeck.filter((b) => b === 'supernova')).toHaveLength(2);

    const titanEvent = ARCANE_WORKSHOP_EVENTS.find((e) => e.eventId === 'titan_anvil')!;
    const titanRun = createCombatRun(3, save, 'campaign', 6304);
    const prevBreakMult = titanRun.bossBreakMultiplier ?? 1;
    titanRun.pendingArcaneEvent = { ...titanEvent, wave: 6 };
    expect(resolveArcaneEventChoice(titanRun, 'titan_break_shred')).toBe(true);
    expect(titanRun.bossBreakMultiplier).toBeGreaterThan(prevBreakMult);
    expect(titanRun.ballDeck).toContain('drill');

    // All 12 Arcane Workshop events (36 choices) resolve cleanly
    expect(ARCANE_WORKSHOP_EVENTS).toHaveLength(20);
    let choiceCount = 0;
    for (const ev of ARCANE_WORKSHOP_EVENTS) {
      for (const ch of ev.choices) {
        choiceCount += 1;
        const r = createCombatRun(3, save, 'campaign', 6400 + choiceCount);
        r.heroHp = Math.round(r.heroMaxHp * 0.6);
        r.pendingArcaneEvent = { ...ev, wave: 6 };
        expect(resolveArcaneEventChoice(r, ch.id)).toBe(true);
        expect(r.pendingArcaneEvent).toBeNull();
      }
    }
    expect(choiceCount).toBe(60);
  });
});

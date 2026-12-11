import { strToU8, zlibSync } from 'fflate';
import { Container } from 'pixi.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type MusicSuiteId,
  resolveBattleMusicSuite,
  soundDirector,
} from '../../src/audio/SoundDirector';
import {
  MONSTER_META,
  TALENT_META,
  computeHeroTotalStats,
  getChapterById,
  getChapterWaveChestThresholds,
} from '../../src/core/catalog';
import { BALL_VISUAL_META } from '../../src/core/codexCatalog';
import {
  castActiveMageNova,
  computeAimPreview,
  createCombatRun,
  createDailyBountyCombatRun,
  fireVolley,
  performTacticalStep,
  stepCombatSimulation,
} from '../../src/core/combatEngine';
import {
  BOARD,
  type BoardPropEntity,
  type CombatRunState,
  GEAR_TIER_MAX_LEVEL,
  MAX_INVENTORY_CAPACITY,
  MAX_PET_LEVEL,
  type MonsterEntity,
  type MonsterKind,
  gridCellCenter,
} from '../../src/core/contracts';
import { spawnSingleLaunchBall } from '../../src/core/engine/ballPhysicsAndCcd';
import {
  ALL_MAGE_IDS,
  MAGE_HERO_META,
  computeMageBonusStats,
  getDailyBountyById,
  getLocalDayKey,
} from '../../src/core/mageArsenalCatalog';
import { CombatTextPool, type PooledCombatText } from '../../src/render/CombatTextPool';
import {
  LEGACY_SAVE_CODE_PREFIX,
  SAVE_CODE_PREFIX,
  computeFnv1aHex,
  exportSaveCode,
  migrateV5ToV6,
  previewSaveCode,
  enrichGearItemIfNeeded,
} from '../../src/store/savePersistence';
import {
  AUTOSAVE_RUN_KEY,
  PATROL_MAX_MINUTES,
  QUICK_PATROL_DAILY_LIMIT,
  QUICK_PATROL_GEM_COST,
  SWEEP_GEM_COST,
  countMergeableTriplets,
  createStarterSave,
  flushPendingSave,
  grantMageShardsWithOverflow,
  isParagonUnlocked,
  loadAutoSavedRun,
  performSummonPull,
  persistAutoSavedRun,
  sweepChapterState,
  useGameStore,
} from '../../src/store/useGameStore';

function installMockWindowStorage() {
  const backing = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return backing.size;
    },
    clear() {
      backing.clear();
    },
    getItem(key: string) {
      return backing.has(key) ? (backing.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(backing.keys())[index] ?? null;
    },
    removeItem(key: string) {
      backing.delete(key);
    },
    setItem(key: string, value: string) {
      backing.set(key, String(value));
    },
  };
  vi.stubGlobal('window', { localStorage: storage });
  vi.stubGlobal('localStorage', storage);
  return { backing, storage };
}

function resetStoreWithSave(customSave = createStarterSave()) {
  useGameStore.setState({
    save: customSave,
    screen: 'home',
    activeTab: 'adventure',
    activeRun: null,
    runInstanceId: 1,
    settledRunInstanceId: null,
    lastSettlement: null,
    autoSavedRun: null,
    hasSavedRun: false,
  });
}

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
    hp: overrides.hp ?? 600,
    maxHp: overrides.maxHp ?? 600,
    atk: overrides.atk ?? 100,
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

function makeProp(
  overrides: Partial<BoardPropEntity> & {
    id: string;
    kind: BoardPropEntity['kind'];
    col: number;
    row: number;
  },
): BoardPropEntity {
  return {
    ...overrides,
    id: overrides.id,
    kind: overrides.kind,
    col: overrides.col,
    row: overrides.row,
    hp: overrides.hp ?? 1,
    maxHp: overrides.maxHp ?? 1,
    turnsLeft: overrides.turnsLeft ?? 5,
  };
}

function stepUntilShootingEnds(state: CombatRunState, maxSteps = 2400): void {
  let steps = 0;
  while (state.phase === 'shooting' && steps < maxSteps) {
    stepCombatSimulation(state, 1 / 60);
    steps += 1;
  }
}

describe('v6.0 Economy, Safe Forge, Paragon, Patrol/Bounty, Tactical Aim, CombatTextPool & SoundDirector Suite', () => {
  afterEach(() => {
    flushPendingSave();
    soundDirector.stopBgm();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('1. Economy Anti-Exploit: awards clearGems/crystals/scrolls only once, 0 on same-star repeat (+gear & repeat gold), and +15 star-delta gems on 2★ -> 3★', () => {
    const save = createStarterSave();
    save.unlockedChapter = 3;
    save.selectedChapter = 2;
    save.equipped.ring = { uid: 'pre_ring', slot: 'ring', tier: 1, level: 1, setId: 'inferno_core' };
    save.equipped.crown = { uid: 'pre_crown', slot: 'crown', tier: 1, level: 1, setId: 'arcane_storm' };
    resetStoreWithSave(save);

    const ch2 = getChapterById(2);
    // 1st clear of Chapter 2 at 2★ (55% HP remaining -> >= 45% & < 80% => 2★)
    const firstRun = createCombatRun(2, useGameStore.getState().save, 'campaign', 6101);
    firstRun.wave = ch2.maxWaves;
    firstRun.monsters = [];
    firstRun.heroMaxHp = 1000;
    firstRun.heroHp = 550;
    firstRun.goldCollected = 0;
    firstRun.gemsCollected = 0;
    firstRun.crystalsCollected = 0;

    const gemsBefore1 = useGameStore.getState().save.gems;
    const crystalsBefore1 = useGameStore.getState().save.crystals;
    const scrollsBefore1 = useGameStore.getState().save.wishScrolls;

    const firstSummary = useGameStore.getState().settleBattleRun('victory', firstRun);
    expect(firstSummary.isFirstClear).toBe(true);
    expect(firstSummary.earnedStars).toBe(2);
    expect(firstSummary.bonusGems).toBe(ch2.clearGems + 15); // 2★ = clearGems + (2-1)*15
    expect(firstSummary.bonusCrystals).toBe(ch2.clearCrystals);
    // v7.0: Ch.2 first clear awards 0 scrolls (Ch.3 awards +5 starter scrolls for Ch.4 Summon Sanctuary unlock)
    expect(firstSummary.bonusScrolls).toBe(0);
    // v7.0: Ch.2 first clear gifts newly unlocked Crown milestone piece
    expect(firstSummary.droppedGear?.slot).toBe('crown');
    expect(useGameStore.getState().save.gems - gemsBefore1).toBe(ch2.clearGems + 15);
    expect(useGameStore.getState().save.crystals - crystalsBefore1).toBe(ch2.clearCrystals);
    expect((useGameStore.getState().save.wishScrolls ?? 0) - (scrollsBefore1 ?? 0)).toBe(0);

    // 2nd clear of Chapter 2 at same 2★ -> 0 gems, 0 crystals, 0 scrolls, grants droppedGear + 45% repeat gold
    useGameStore.setState({ runInstanceId: 2, settledRunInstanceId: null });
    const secondRun = createCombatRun(2, useGameStore.getState().save, 'campaign', 6102);
    secondRun.wave = ch2.maxWaves;
    secondRun.monsters = [];
    secondRun.heroMaxHp = 1000;
    secondRun.heroHp = 550;
    secondRun.goldCollected = 0;
    secondRun.gemsCollected = 0;
    secondRun.crystalsCollected = 0;

    const bagBefore2 = useGameStore.getState().save.inventory.length;
    const gemsBefore2 = useGameStore.getState().save.gems;
    const crystalsBefore2 = useGameStore.getState().save.crystals;
    const scrollsBefore2 = useGameStore.getState().save.wishScrolls;

    const secondSummary = useGameStore.getState().settleBattleRun('victory', secondRun);
    expect(secondSummary.isFirstClear).toBe(false);
    expect(secondSummary.earnedStars).toBe(2);
    expect(secondSummary.bonusGems).toBe(0);
    expect(secondSummary.bonusCrystals).toBe(0);
    expect(secondSummary.bonusScrolls).toBe(0);
    expect(secondSummary.bonusGold).toBe(Math.round((180 + 2 * 90) * 0.45));
    expect(secondSummary.droppedGear).toBeDefined();
    expect(useGameStore.getState().save.inventory.length).toBe(bagBefore2 + 1);
    expect(useGameStore.getState().save.gems).toBe(gemsBefore2);
    expect(useGameStore.getState().save.crystals).toBe(crystalsBefore2);
    expect(useGameStore.getState().save.wishScrolls).toBe(scrollsBefore2);

    // 3rd clear improving 2★ -> 3★ (90% HP remaining) -> awards ONLY +15 star-delta gems!
    useGameStore.setState({ runInstanceId: 3, settledRunInstanceId: null });
    const thirdRun = createCombatRun(2, useGameStore.getState().save, 'campaign', 6103);
    thirdRun.wave = ch2.maxWaves;
    thirdRun.monsters = [];
    thirdRun.heroMaxHp = 1000;
    thirdRun.heroHp = 900;
    thirdRun.goldCollected = 0;
    thirdRun.gemsCollected = 0;
    thirdRun.crystalsCollected = 0;

    const gemsBefore3 = useGameStore.getState().save.gems;
    const thirdSummary = useGameStore.getState().settleBattleRun('victory', thirdRun);
    expect(thirdSummary.isFirstClear).toBe(false);
    expect(thirdSummary.earnedStars).toBe(3);
    expect(thirdSummary.bonusGems).toBe(15);
    expect(thirdSummary.bonusCrystals).toBe(0);
    expect(thirdSummary.bonusScrolls).toBe(0);
    expect(thirdSummary.droppedGear).toBeDefined();
    expect(useGameStore.getState().save.gems - gemsBefore3).toBe(15);
  });

  it('2. MAX_PET_LEVEL = 15 & ★5 Shard Overflow: caps pet upgrades at 15, converts duplicate Lv.15 gacha pet to +12 astralEmbers, and redirects/converts ★5 mage shards', () => {
    expect(MAX_PET_LEVEL).toBe(15);

    const save = createStarterSave();
    save.unlockedChapter = 10;
    save.gold = 900_000;
    save.crystals = 5_000;
    save.wishScrolls = 200;
    save.unlockedPets = {
      ice_dragon: 14,
      flame_fox: 15,
      thunder_owl: 15,
      gold_slime: 15,
      stone_gargoyle: 0,
      ember_bat: 0,
      star_slime: 0,
    };
    resetStoreWithSave(save);

    const up15 = useGameStore.getState().unlockOrUpgradePet('ice_dragon');
    expect(up15).toEqual({ ok: true, action: 'upgraded', newLevel: 15 });
    const blocked16 = useGameStore.getState().unlockOrUpgradePet('ice_dragon');
    expect(blocked16).toEqual({ ok: false, action: 'none', newLevel: 15 });

    // v7.0: banner_sanctuary is the Pet Sanctuary banner (banner_relics is now PURE S-Relics)
    // Duplicate Lv.15 pet from gacha grants 4 base + 12 overflow = 16 astralEmbers and keeps Lv.15
    let pulledMaxedPet = false;
    for (let batch = 0; batch < 12 && !pulledMaxedPet; batch += 1) {
      const pullRes = useGameStore.getState().performSummon('banner_sanctuary', 10);
      expect(pullRes.ok).toBe(true);
      const petRoll = pullRes.rolls.find((r) => r.kind === 'pet');
      if (petRoll) {
        const expectedOverflow = petRoll.rarity === 5 ? 24 : 12;
        const expectedTotalEmbers = (petRoll.rarity === 5 ? 8 : 4) + expectedOverflow;
        expect(petRoll.petUpgradedTo).toBe(15);
        expect(petRoll.embersGranted).toBe(expectedTotalEmbers); // base + 12/lv duplicate max-cap overflow embers
        expect(petRoll.subLabel).toContain(`+${expectedOverflow}`);
        expect(useGameStore.getState().save.unlockedPets[petRoll.id as 'ice_dragon']).toBe(15);
        pulledMaxedPet = true;
      }
    }
    expect(pulledMaxedPet).toBe(true);

    // ★5 mage shard drop redirection: activeMageId at ★5 redirects chapter shard drop to non-maxed mage
    const redirectSave = createStarterSave();
    redirectSave.activeMageId = 'arcane_apprentice';
    redirectSave.mages = {
      ...redirectSave.mages,
      arcane_apprentice: {
        id: 'arcane_apprentice',
        unlocked: true,
        level: 20,
        stars: 5,
        shards: 0,
      },
      frost_archmage: {
        id: 'frost_archmage',
        unlocked: true,
        level: 10,
        stars: 2,
        shards: 0,
      },
    };
    redirectSave.chapterStars[1] = 3;
    resetStoreWithSave(redirectSave);

    const sweepRedirect = useGameStore.getState().sweepChapter(1);
    expect(sweepRedirect.ok).toBe(true);
    expect(sweepRedirect.targetMageId).not.toBe('arcane_apprentice');
    expect(useGameStore.getState().save.mages?.arcane_apprentice?.shards).toBe(0);
    expect(
      useGameStore.getState().save.mages?.[sweepRedirect.targetMageId]?.shards ?? 0,
    ).toBeGreaterThan(0);

    // When ALL mages are ★5, excess shards convert 1:1 to astralEmbers
    const allMaxSave = createStarterSave();
    allMaxSave.unlockedChapter = 10;
    allMaxSave.mages = {};
    for (const id of ALL_MAGE_IDS) {
      allMaxSave.mages[id] = { id, unlocked: true, level: 30, stars: 5, shards: 0 };
    }
    allMaxSave.chapterStars[4] = 3;

    const directOverflow = grantMageShardsWithOverflow(
      allMaxSave.mages,
      'arcane_apprentice',
      25,
    );
    expect(directOverflow.shardsAdded).toBe(0);
    expect(directOverflow.overflowEmbers).toBe(25);

    const sweepMaxState = sweepChapterState(allMaxSave, 4);
    expect(sweepMaxState.ok).toBe(true);
    expect(sweepMaxState.shardsGained).toBe(0);
    expect(sweepMaxState.overflowEmbersGained).toBe(5);
    expect((sweepMaxState.nextSave.astralEmbers ?? 0) - (allMaxSave.astralEmbers ?? 0)).toBe(5);
  });

  it('3. Anti-Save-Scumming & Seeded metaRngState: clears AUTOSAVE_RUN_KEY on lethal/defeat checkpoint and replays 10 summons + 3 reforges deterministically after ABM6- import', () => {
    const { storage } = installMockWindowStorage();
    const save = createStarterSave();
    save.unlockedChapter = 10;
    save.gems = 20_000;
    save.wishScrolls = 0;
    save.gold = 100_000;
    save.crystals = 500;
    save.metaRngState = 0x2468ace1;
    save.equipped.ring = {
      uid: 'rng_test_ring',
      slot: 'ring',
      tier: 4,
      level: 10,
      setId: 'arcane_storm',
      affixes: [{ kind: 'atk_pct', value: 0.08 }],
    };
    resetStoreWithSave(save);

    // Save a valid mid-run checkpoint first
    const liveRun = createCombatRun(1, useGameStore.getState().save, 'campaign', 6301);
    useGameStore.getState().saveMidRunCheckpoint(liveRun);
    expect(storage.getItem(AUTOSAVE_RUN_KEY)).not.toBeNull();
    expect(loadAutoSavedRun()).not.toBeNull();
    expect(useGameStore.getState().hasSavedRun).toBe(true);

    // Lethal heroHp <= 0 immediately clears AUTOSAVE_RUN_KEY
    const zeroHpRun = { ...liveRun, heroHp: 0, phase: 'enemy_attack' as const };
    useGameStore.getState().saveMidRunCheckpoint(zeroHpRun);
    expect(storage.getItem(AUTOSAVE_RUN_KEY)).toBeNull();
    expect(loadAutoSavedRun()).toBeNull();
    expect(useGameStore.getState().hasSavedRun).toBe(false);

    // Re-arm checkpoint, then defeat_climax immediately clears AUTOSAVE_RUN_KEY
    useGameStore.getState().saveMidRunCheckpoint(liveRun);
    expect(loadAutoSavedRun()).not.toBeNull();
    const defeatClimaxRun = { ...liveRun, heroHp: 10, phase: 'defeat_climax' as const };
    useGameStore.getState().saveMidRunCheckpoint(defeatClimaxRun);
    expect(storage.getItem(AUTOSAVE_RUN_KEY)).toBeNull();
    expect(loadAutoSavedRun()).toBeNull();
    expect(useGameStore.getState().hasSavedRun).toBe(false);

    // Export ABM6- code BEFORE performing 10 summons + 3 reforges
    const abm6Code = exportSaveCode(useGameStore.getState().save);
    expect(abm6Code.startsWith('ABM6-')).toBe(true);

    const runTenSummonsAndThreeReforges = () => {
      const pull = useGameStore.getState().performSummon('banner_archmages', 10);
      expect(pull.ok).toBe(true);
      expect(pull.rolls).toHaveLength(10);

      const reforgedSnapshots = [];
      for (let i = 0; i < 3; i += 1) {
        const started = useGameStore
          .getState()
          .startReforgePreview({ location: 'equipped', slot: 'ring' });
        expect(started.ok).toBe(true);
        const committed = useGameStore.getState().confirmReforgePreview(true);
        expect(committed.ok).toBe(true);
        reforgedSnapshots.push(committed.updated?.affixes ?? []);
      }

      return {
        summonSignature: pull.rolls.map((it) => ({
          kind: it.kind,
          name: it.name,
          spritePath: it.spritePath,
          rarity: it.rarity,
          isNew: it.isNew,
          isRateUp: it.isRateUp,
          isSparkFlip: it.isSparkFlip,
          shardsGranted: it.shardsGranted,
          embersGranted: it.embersGranted,
          subLabel: it.subLabel,
        })),
        droppedGearStats: useGameStore.getState().save.inventory.map((g) => ({
          slot: g.slot,
          tier: g.tier,
          setId: g.setId,
          relicId: g.relicId,
          affixes: g.affixes,
        })),
        reforgedSnapshots,
        finalRngState: useGameStore.getState().save.metaRngState,
      };
    };

    const runA = runTenSummonsAndThreeReforges();

    // Re-import the ABM6- save code and repeat 10 summons + 3 reforges
    const decoded = previewSaveCode(abm6Code);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    useGameStore.getState().importSaveSnapshot(decoded.save);

    const runB = runTenSummonsAndThreeReforges();
    expect(runB.summonSignature).toEqual(runA.summonSignature);
    expect(runB.droppedGearStats).toEqual(runA.droppedGearStats);
    expect(runB.reforgedSnapshots).toEqual(runA.reforgedSnapshots);
    expect(runB.finalRngState).toBe(runA.finalRngState);
  });

  it('4. Safe Forge, S-Relic Ascension & Paragon: previews keep/replace affixes, 1-step converts set, ascends T4 S-Relic to T5, and scales Paragon +1%/lv', () => {
    const save = createStarterSave();
    save.gold = 250_000;
    save.crystals = 600;
    save.relicAscendCores = 1;
    save.unlockedChapter = 50;
    save.equipped.staff = {
      uid: 's_staff_main',
      slot: 'staff',
      tier: 4,
      level: 45,
      relicId: 'relic_staff_eternal',
      setId: 'arcane_storm',
      affixes: [
        { kind: 'crit_rate', value: 0.05 },
        { kind: 'boss_break', value: 0.12 },
      ],
    };
    save.equipped.robe = {
      uid: 's_robe_main',
      slot: 'robe',
      tier: 4,
      level: 20,
      relicId: 'relic_robe_astral',
      setId: 'frost_soul',
      affixes: [{ kind: 'wave_shield', value: 0.1 }],
    };
    save.inventory = [
      {
        uid: 's_robe_dup_unlocked',
        slot: 'robe',
        tier: 4,
        level: 1,
        relicId: 'relic_robe_astral',
        setId: 'frost_soul',
        locked: false,
      },
    ];
    resetStoreWithSave(save);

    // Safe Forge: startReforgePreview -> confirmReforgePreview(false) keeps oldAffixes
    // v7.2: T4 relics carry 4 affixes — older 2-affix pieces are topped up when read
    const origAffixes = structuredClone(
      enrichGearItemIfNeeded(useGameStore.getState().save.equipped.staff!).affixes,
    );
    const preview1 = useGameStore
      .getState()
      .startReforgePreview({ location: 'equipped', slot: 'staff' });
    expect(preview1.ok).toBe(true);
    expect(preview1.preview?.oldAffixes).toEqual(origAffixes);
    expect(preview1.preview?.newAffixes.length).toBeGreaterThanOrEqual(2);

    const keptOld = useGameStore.getState().confirmReforgePreview(false);
    expect(keptOld.ok).toBe(true);
    expect(useGameStore.getState().save.pendingReforgePreview).toBeNull();
    expect(useGameStore.getState().save.equipped.staff?.affixes).toEqual(origAffixes);

    // Safe Forge: startReforgePreview -> confirmReforgePreview(true) applies newAffixes
    const preview2 = useGameStore
      .getState()
      .startReforgePreview({ location: 'equipped', slot: 'staff' });
    expect(preview2.ok).toBe(true);
    const candidateNewAffixes = structuredClone(preview2.preview!.newAffixes);
    const appliedNew = useGameStore.getState().confirmReforgePreview(true);
    expect(appliedNew.ok).toBe(true);
    expect(useGameStore.getState().save.pendingReforgePreview).toBeNull();
    expect(useGameStore.getState().save.equipped.staff?.affixes).toEqual(candidateNewAffixes);

    // 1-step targeted set conversion directly to 'inferno_core'
    const converted = useGameStore
      .getState()
      .convertGearSet({ location: 'equipped', slot: 'staff' }, 'inferno_core');
    expect(converted.ok).toBe(true);
    expect(useGameStore.getState().save.equipped.staff?.setId).toBe('inferno_core');

    // S-Relic Ascension #1: consumes 2 relicAscendCores (3-in-1 core substitution) to upgrade Tier 4 -> Tier 5 (Lv.80 cap)
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        relicAscendCores: 2,
      },
    }));
    const ascendCoreRes = useGameStore
      .getState()
      .ascendRelicGear({ location: 'equipped', slot: 'staff' });
    expect(ascendCoreRes.ok).toBe(true);
    expect(ascendCoreRes.consumedCore).toBe(true);
    expect(ascendCoreRes.consumedDuplicateUid).toBeNull();
    expect(useGameStore.getState().save.relicAscendCores).toBe(0);
    expect(useGameStore.getState().save.equipped.staff?.tier).toBe(5);
    expect(GEAR_TIER_MAX_LEVEL[5]).toBe(80);

    // S-Relic Ascension #2: with 1 core + 1 unlocked duplicate Tier 4 S-Relic -> 3-in-1 succeeds!
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        relicAscendCores: 1,
      },
    }));
    const ascendDupRes = useGameStore
      .getState()
      .ascendRelicGear({ location: 'equipped', slot: 'robe' });
    expect(ascendDupRes.ok).toBe(true);
    expect(ascendDupRes.consumedCore).toBe(true);
    expect(ascendDupRes.consumedDuplicateUid).toBe('s_robe_dup_unlocked');
    expect(useGameStore.getState().save.equipped.robe?.tier).toBe(5);
    expect(
      useGameStore.getState().save.inventory.some((i) => i.uid === 's_robe_dup_unlocked'),
    ).toBe(false);

    // Paragon Constellation: +1% ATK & MaxHP per rank
    const baseStats = computeHeroTotalStats(useGameStore.getState().save);
    const paragonUp = useGameStore.getState().upgradeParagon(4);
    expect(paragonUp.ok).toBe(true);
    expect(paragonUp.newLevel).toBe(4);
    const boostedStats = computeHeroTotalStats(useGameStore.getState().save);
    expect(boostedStats.atk).toBe(Math.round(baseStats.atk * (1 + 4 * 0.01)));
    expect(boostedStats.maxHp).toBe(Math.round(baseStats.maxHp * (1 + 4 * 0.01)));
  });

  it('5. Wave Milestone Chests, 3★ Quick Sweep, 12h Offline Patrol & Daily Elemental Boss Bounty (5 waves, 1.45× counter, featured shards)', () => {
    const todayKey = getLocalDayKey();
    const save = createStarterSave();
    save.unlockedChapter = 12;
    save.selectedChapter = 5;
    save.gems = 600;
    const ch5 = getChapterById(5);
    const [w1, w2, w3] = getChapterWaveChestThresholds(ch5.maxWaves);
    save.bestWaves[5] = w3;
    save.chapterStars[5] = 3;
    save.patrolState = {
      lastClaimAtMs: 1_000_000,
      quickPatrolDayKey: todayKey,
      quickPatrolsUsed: 0,
    };
    resetStoreWithSave(save);

    // Wave Milestone Chests: claim slots 1, 2, 3 once; duplicate claim rejected
    expect(w1).toBeLessThan(w2);
    expect(w2).toBeLessThanOrEqual(w3);
    const chest1 = useGameStore.getState().claimWaveMilestoneChest(5, 1);
    const chest3 = useGameStore.getState().claimWaveMilestoneChest(5, 3);
    expect(chest1.ok).toBe(true);
    expect(chest1.reward!.gold).toBeGreaterThan(0);
    expect(chest3.ok).toBe(true);
    expect(chest3.reward!.wishScrolls).toBe(1);
    const dupChest1 = useGameStore.getState().claimWaveMilestoneChest(5, 1);
    expect(dupChest1.ok).toBe(false);

    // 12h Offline Patrol: caps 20h elapsed at PATROL_MAX_MINUTES (720m = 12h)
    const twentyHoursLater = 1_000_000 + 20 * 60 * 60 * 1000;
    const patrolRes = useGameStore.getState().claimOfflinePatrol(twentyHoursLater);
    expect(patrolRes.ok).toBe(true);
    expect(patrolRes.elapsedMinutes).toBe(PATROL_MAX_MINUTES);
    expect(patrolRes.goldGained).toBeGreaterThan(0);
    expect(patrolRes.crystalsGained).toBeGreaterThan(0);
    expect(patrolRes.gearsDropped.length).toBeGreaterThanOrEqual(1);

    // Quick Patrol: 1st free (0 gems), 2nd & 3rd cost 50 gems, 4th blocked at QUICK_PATROL_DAILY_LIMIT (3)
    const qp1 = useGameStore.getState().claimQuickPatrol(twentyHoursLater);
    expect(qp1.ok).toBe(true);
    expect(qp1.costGems).toBe(0);
    const qp2 = useGameStore.getState().claimQuickPatrol(twentyHoursLater);
    const qp3 = useGameStore.getState().claimQuickPatrol(twentyHoursLater);
    expect(qp2.ok).toBe(true);
    expect(qp2.costGems).toBe(QUICK_PATROL_GEM_COST);
    expect(qp3.ok).toBe(true);
    const qp4 = useGameStore.getState().claimQuickPatrol(twentyHoursLater);
    expect(qp4.ok).toBe(false);
    expect(useGameStore.getState().save.patrolState?.quickPatrolsUsed).toBe(
      QUICK_PATROL_DAILY_LIMIT,
    );

    // 3★ Quick Sweep: blocked on un-3★ chapter, free for first 3 daily sweeps, 20 gems on 4th, 0 gems awarded
    const blockedSweep = useGameStore.getState().sweepChapter(6);
    expect(blockedSweep.ok).toBe(false);
    for (let i = 1; i <= 3; i += 1) {
      const sw = useGameStore.getState().sweepChapter(5);
      expect(sw.ok).toBe(true);
      expect(sw.costGems).toBe(0);
      expect(sw.goldGained).toBeGreaterThan(0);
      expect(sw.shardsGained).toBeGreaterThan(0);
      expect(sw.gearDropped).not.toBeNull();
    }
    const sw4 = useGameStore.getState().sweepChapter(5);
    expect(sw4.ok).toBe(true);
    expect(sw4.costGems).toBe(SWEEP_GEM_COST);

    // Daily Elemental Boss Bounty: 5 waves, 1.45× featured counter-mage damage, targeted featured mage shards
    const bounty = getDailyBountyById('bounty_frost_dragon'); // featuredMageId === 'ember_pyromancer'
    expect(bounty.featuredMageId).toBe('ember_pyromancer');

    const featuredSave = structuredClone(useGameStore.getState().save);
    featuredSave.mages = {
      ...featuredSave.mages,
      ember_pyromancer: {
        id: 'ember_pyromancer',
        unlocked: true,
        level: 1,
        stars: 1,
        shards: 0,
      },
      arcane_apprentice: {
        id: 'arcane_apprentice',
        unlocked: true,
        level: 1,
        stars: 1,
        shards: 0,
      },
    };
    featuredSave.activeMageId = 'ember_pyromancer';

    const neutralSave = structuredClone(featuredSave);
    neutralSave.activeMageId = 'arcane_apprentice';

    const bountyFeaturedRun = createDailyBountyCombatRun(
      featuredSave,
      { bountyId: 'bounty_frost_dragon', bountyTier: 3 },
      6501,
    );
    const bountyNeutralRun = createDailyBountyCombatRun(
      neutralSave,
      { bountyId: 'bounty_frost_dragon', bountyTier: 3 },
      6501,
    );
    expect(bountyFeaturedRun.mode).toBe('daily_bounty');
    expect(bountyFeaturedRun.maxWaves).toBe(5);

    const measureSingleNormalBossHit = (run: CombatRunState) => {
      run.critRate = 0;
      run.bossDamageBonus = 0;
      run.atkMultiplier = 1;
      run.baseBallAtk = 200;
      run.props = [];
      run.heroX = gridCellCenter(2, 6).x;
      run.ballDeck = ['normal'];
      const boss = makeMonster({
        id: 'bounty_boss',
        kind: bounty.bossKind,
        isBoss: true,
        col: 2,
        row: 2,
        gridW: 2,
        gridH: 2,
        hp: 50_000,
        maxHp: 50_000,
      });
      run.monsters = [boss];
      fireVolley(run, { x: 0, y: -1 });
      while (run.balls[0]?.active && boss.hp === 50_000) {
        stepCombatSimulation(run, 1 / 60);
      }
      return 50_000 - boss.hp;
    };

    const featuredDmg = measureSingleNormalBossHit(bountyFeaturedRun);
    const neutralDmg = measureSingleNormalBossHit(bountyNeutralRun);
    expect(featuredDmg).toBe(Math.round(neutralDmg * 1.45));

    // Settle Tier-3 Daily Bounty victory -> grants targeted ember_pyromancer shards + 1st-clear gems & relicAscendCore
    resetStoreWithSave(featuredSave);
    const settleBountyRun = createDailyBountyCombatRun(
      useGameStore.getState().save,
      { bountyId: 'bounty_frost_dragon', bountyTier: 3 },
      6502,
    );
    settleBountyRun.wave = 5;
    settleBountyRun.monsters = [];
    settleBountyRun.gemsCollected = 0;
    settleBountyRun.crystalsCollected = 0;

    const pyroShardsBefore = useGameStore.getState().save.mages?.ember_pyromancer?.shards ?? 0;
    const coresBefore = useGameStore.getState().save.relicAscendCores ?? 0;
    const bountySummary = useGameStore.getState().settleBattleRun('victory', settleBountyRun);
    expect(bountySummary.targetShardMageId).toBe('ember_pyromancer');
    expect(bountySummary.mageShardsGained).toBeGreaterThanOrEqual(8);
    expect(bountySummary.bonusGems).toBeGreaterThan(0);
    expect(bountySummary.ascendCoresGained).toBe(1);
    expect(
      (useGameStore.getState().save.mages?.ember_pyromancer?.shards ?? 0) - pyroShardsBefore,
    ).toBe(bountySummary.mageShardsGained);
    expect((useGameStore.getState().save.relicAscendCores ?? 0) - coresBefore).toBe(1);
  });

  it('6. Multi-Bounce Prop-Aware computeAimPreview, performTacticalStep & damageBreakdown attribution', () => {
    const save = createStarterSave();
    save.mages = {
      ...save.mages,
      void_chronomancer: {
        id: 'void_chronomancer',
        unlocked: true,
        level: 10,
        stars: 3,
        shards: 0,
      },
    };

    // Baseline mage (arcane_apprentice): >= 2 bounces (4 points = 3 segments) & 2 tactical step charges
    const baseRun = createCombatRun(1, save, 'campaign', 6601);
    baseRun.monsters = [];
    baseRun.props = [];
    expect(baseRun.tacticalStepsLeft).toBe(2);

    const basePreview = computeAimPreview(baseRun, { x: 0.62, y: -0.78 });
    expect(basePreview.segments.length).toBeGreaterThanOrEqual(4); // origin + 3 segment endpoints (>= 2 bounces)

    // void_chronomancer: >= 3 bounces (5 points = 4 segments) & 1 tactical step charge
    const voidSave = structuredClone(save);
    voidSave.activeMageId = 'void_chronomancer';
    const voidRun = createCombatRun(1, voidSave, 'campaign', 6602);
    voidRun.monsters = [];
    voidRun.props = [];
    expect(voidRun.tacticalStepsLeft).toBe(1);

    const voidPreview = computeAimPreview(voidRun, { x: 0.62, y: -0.78 });
    expect(voidPreview.segments.length).toBeGreaterThanOrEqual(5); // origin + 4 segment endpoints (>= 3 bounces)

    // Prop-aware overlays: clone_gate(2,5) -> 2 clone_split rays, portal_in(2,4) truncates primary ray -> portal_exit(4,0) at 52° hits powder_keg(2,2) -> 9 AoE cells
    baseRun.heroX = gridCellCenter(2, 6).x;
    baseRun.props = [
      makeProp({ id: 'cg_1', kind: 'clone_gate', col: 2, row: 5 }),
      makeProp({ id: 'p_in', kind: 'portal_in', col: 2, row: 4, linkedPropId: 'p_out' }),
      makeProp({ id: 'p_out', kind: 'portal_out', col: 4, row: 0 }),
      makeProp({ id: 'keg_1', kind: 'powder_keg', col: 2, row: 2 }),
    ];
    const propPreview = computeAimPreview(baseRun, { x: 0, y: -1 });
    expect(propPreview.segments).toHaveLength(2);
    expect(propPreview.segments[1]!.y).toBeCloseTo(gridCellCenter(2, 4).y, 1);
    expect(propPreview.secondaryRays.some((r) => r.kind === 'portal_exit')).toBe(true);
    expect(propPreview.secondaryRays.filter((r) => r.kind === 'clone_split')).toHaveLength(2);
    expect(propPreview.aoeCells.filter((c) => c.kind === 'powder_keg')).toHaveLength(9);

    // Occupied portal_out relocates exit origin to nearest unoccupied cell (3,0)
    baseRun.monsters = [makeMonster({ id: 'occ_portal', kind: 'slime', col: 4, row: 0 })];
    const relocatedPreview = computeAimPreview(baseRun, { x: 0, y: -1 });
    const relocatedExitRay = relocatedPreview.secondaryRays.find((r) => r.kind === 'portal_exit');
    expect(relocatedExitRay).toBeDefined();
    expect(relocatedExitRay!.from).toEqual(gridCellCenter(3, 0));
    baseRun.monsters = [];

    // gravity_well respects 34px unoccupied radius (expanding when occupied) and truncates primary segments on capture
    baseRun.props = [makeProp({ id: 'gw_1', kind: 'gravity_well', col: 2, row: 4 })];
    baseRun.heroX = gridCellCenter(2, 4).x - 50; // 50px left (> 34px unoccupied radius, would have falsely triggered old 68px!)
    const gwMissPreview = computeAimPreview(baseRun, { x: 0, y: -1 });
    expect(gwMissPreview.aoeCells.filter((c) => c.kind === 'gravity_well')).toHaveLength(0);

    baseRun.monsters = [makeMonster({ id: 'occ_gw', kind: 'slime', col: 2, row: 4 })];
    baseRun.heroX = gridCellCenter(2, 4).x; // slime blocks at y=545 (dist=54px > 34px, <= 62px occupied radius)
    const gwOccupiedPreview = computeAimPreview(baseRun, { x: 0, y: -1 });
    expect(gwOccupiedPreview.aoeCells.filter((c) => c.kind === 'gravity_well')).toHaveLength(1);
    baseRun.monsters = [];

    baseRun.heroX = gridCellCenter(2, 4).x - 20; // 20px <= 34px unoccupied radius
    const gwHitPreview = computeAimPreview(baseRun, { x: 0, y: -1 });
    expect(gwHitPreview.aoeCells.filter((c) => c.kind === 'gravity_well')).toHaveLength(1);
    expect(gwHitPreview.segments).toHaveLength(2);

    // relic_staff_eternal uses radius = 16 for origin.x clamping and wall collision tracing
    baseRun.props = [];
    baseRun.monsters = [];
    baseRun.heroX = BOARD.left;
    baseRun.activeRelicGearIds = [];
    const stdRadiusPreview = computeAimPreview(baseRun, { x: -0.7, y: -0.714 });
    expect(stdRadiusPreview.origin.x).toBe(BOARD.left + BOARD.ballRadius + 2);
    expect(stdRadiusPreview.segments[1]!.x).toBeCloseTo(BOARD.left + BOARD.ballRadius + 0.15, 2);

    baseRun.activeRelicGearIds = ['relic_staff_eternal'];
    const dragonRadiusPreview = computeAimPreview(baseRun, { x: -0.7, y: -0.714 });
    expect(dragonRadiusPreview.origin.x).toBe(BOARD.left + 16 + 2);
    expect(dragonRadiusPreview.segments[1]!.x).toBeCloseTo(BOARD.left + 16 + 0.15, 2);
    baseRun.activeRelicGearIds = [];
    baseRun.heroX = gridCellCenter(2, 6).x;

    baseRun.props = [makeProp({ id: 'sm_1', kind: 'star_mirror', col: 2, row: 3 })];
    const mirrorPreview = computeAimPreview(baseRun, { x: 0, y: -1 });
    expect(mirrorPreview.aoeCells.filter((c) => c.kind === 'star_mirror')).toHaveLength(6);

    // performTacticalStep: ±90px shifts within [BOARD.left + 45, BOARD.right - 45]
    baseRun.heroX = 330;
    baseRun.tacticalStepsLeft = 2;
    expect(performTacticalStep(baseRun, -1)).toBe(true);
    expect(baseRun.heroX).toBe(240);
    expect(baseRun.tacticalStepsLeft).toBe(1);
    expect(performTacticalStep(baseRun, 1)).toBe(true);
    expect(baseRun.heroX).toBe(330);
    expect(baseRun.tacticalStepsLeft).toBe(0);
    expect(performTacticalStep(baseRun, 1)).toBe(false); // 0 charges left

    voidRun.heroX = BOARD.left + 45;
    voidRun.tacticalStepsLeft = 1;
    expect(performTacticalStep(voidRun, -1)).toBe(false); // clamped at left boundary

    // damageBreakdown records positive attributed damage across ball hits, reactions, ultimates & board_prop
    const meterRun = createCombatRun(3, save, 'campaign', 6603);
    meterRun.critRate = 0;
    meterRun.heroX = gridCellCenter(2, 6).x;
    meterRun.ballDeck = ['ice', 'fire'];
    meterRun.monsters = [
      makeMonster({ id: 'm_react', kind: 'slime', col: 2, row: 3, hp: 9_000, maxHp: 9_000 }),
      makeMonster({ id: 'm_keg_target', kind: 'slime', col: 4, row: 2, hp: 9_000, maxHp: 9_000 }),
    ];
    meterRun.props = [makeProp({ id: 'keg_m', kind: 'powder_keg', col: 4, row: 3 })];

    // 1) Ice + Fire triggers ball hit damage + reaction_melt
    fireVolley(meterRun, { x: 0, y: -1 });
    stepUntilShootingEnds(meterRun);
    stepCombatSimulation(meterRun, 0.5);

    // 2) Cast Mage Ultimate -> records mage_ultimate
    meterRun.phase = 'aiming';
    meterRun.manaCharge = 100;
    expect(castActiveMageNova(meterRun)).toBe(true);

    // 3) Hit powder_keg -> records board_prop
    meterRun.phase = 'aiming';
    meterRun.heroX = gridCellCenter(4, 6).x;
    meterRun.ballDeck = ['normal'];
    fireVolley(meterRun, { x: 0, y: -1 });
    stepUntilShootingEnds(meterRun);

    const bd = meterRun.damageBreakdown ?? {};
    expect((bd.ice ?? 0) + (bd.fire ?? 0) + (bd.normal ?? 0)).toBeGreaterThan(0);
    expect(bd.reaction_melt ?? 0).toBeGreaterThan(0);
    expect(bd.mage_ultimate ?? 0).toBeGreaterThan(0);
    expect(bd.board_prop ?? 0).toBeGreaterThan(0);
  });

  it('7. CombatTextPool & SoundDirector: batches rapid hits within 120ms, evicts oldest ageMs slot (preserving pool[0]), decouples haptics from BGM/SFX mute, and maps all 6 BGM suites', () => {
    const layer = new Container();
    const textPool = new CombatTextPool(layer, 44);
    textPool.prewarm(64);

    const internalSlots = (textPool as unknown as { pool: PooledCombatText[] }).pool;
    expect(internalSlots).toHaveLength(64);

    // Rapid hits on same batchKey within 120ms accumulate into 1 active slot
    textPool.spawnDamageNumber({
      x: 220,
      y: 340,
      damage: 45,
      isCrit: false,
      isShieldBlocked: false,
      showDamageNumbers: true,
      batchKey: 'mob_alpha',
    });
    textPool.update(0.05); // 50ms (< 120ms window)
    textPool.spawnDamageNumber({
      x: 220,
      y: 340,
      damage: 80,
      isCrit: true,
      isShieldBlocked: false,
      showDamageNumbers: true,
      batchKey: 'mob_alpha',
    });

    const activeAfterBatch = internalSlots.filter((s) => s.active);
    expect(activeAfterBatch).toHaveLength(1);
    expect(activeAfterBatch[0]!.batchHits).toBe(2);
    expect(activeAfterBatch[0]!.accumulatedDamage).toBe(125);
    expect(activeAfterBatch[0]!.hasCritInBatch).toBe(true);
    expect(activeAfterBatch[0]!.node.text).toBe('125!');

    // After > 120ms elapsed since last hit, next hit spawns a separate slot
    textPool.update(0.15); // 150ms (> 120ms window)
    textPool.spawnDamageNumber({
      x: 220,
      y: 340,
      damage: 30,
      isCrit: false,
      isShieldBlocked: false,
      showDamageNumbers: true,
      batchKey: 'mob_alpha',
    });
    expect(internalSlots.filter((s) => s.active)).toHaveLength(2);

    // Fill all 64 slots, make pool[0] young (15ms) and pool[41] oldest (580ms), verify 65th spawn evicts pool[41] NOT pool[0]
    textPool.clear();
    for (let i = 0; i < 64; i += 1) {
      textPool.spawnDamageNumber({
        x: 120 + (i % 6) * 60,
        y: 200 + Math.floor(i / 6) * 40,
        damage: 10 + i,
        isCrit: false,
        isShieldBlocked: false,
        showDamageNumbers: true,
        batchKey: `fill_${i}`,
      });
      internalSlots[i]!.ageMs = 100 + i;
    }
    internalSlots[0]!.ageMs = 15;
    internalSlots[0]!.accumulatedDamage = 7777;
    internalSlots[0]!.node.text = '7777';
    internalSlots[41]!.ageMs = 580; // oldest slot in pool

    textPool.spawnDamageNumber({
      x: 300,
      y: 420,
      damage: 999,
      isCrit: false,
      isShieldBlocked: false,
      showDamageNumbers: true,
      batchKey: 'overflow_65th',
    });
    expect(internalSlots[0]!.accumulatedDamage).toBe(7777);
    expect(internalSlots[0]!.node.text).toBe('7777');
    expect(internalSlots[41]!.batchKey).toBe('overflow_65th');
    expect(internalSlots[41]!.accumulatedDamage).toBe(999);
    textPool.destroy();

    // SoundDirector: hapticsEnabled is completely decoupled from bgmMuted / sfxMuted
    const vibrateSpy = vi.fn(() => true);
    vi.stubGlobal('navigator', { vibrate: vibrateSpy });
    let fakeNow = 10_000;
    vi.spyOn(performance, 'now').mockImplementation(() => {
      fakeNow += 100;
      return fakeNow;
    });

    soundDirector.setAppForegroundState(true);
    soundDirector.setBgmMuted(true);
    soundDirector.setSfxMuted(true);
    soundDirector.setHapticsEnabled(true);
    expect(soundDirector.isBgmMuted()).toBe(true);
    expect(soundDirector.isSfxMuted()).toBe(true);
    expect(soundDirector.isMuted()).toBe(true);
    expect(soundDirector.isHapticsEnabled()).toBe(true);

    soundDirector.playButtonDown();
    expect(vibrateSpy).toHaveBeenCalledTimes(1);

    // Disabling haptics suppresses vibration even when both BGM and SFX are unmuted
    soundDirector.setBgmMuted(false);
    soundDirector.setSfxMuted(false);
    soundDirector.setHapticsEnabled(false);
    soundDirector.playButtonDown();
    expect(vibrateSpy).toHaveBeenCalledTimes(1);

    // 6 distinct MusicSuiteIds across lobby, realms 1..10, bosses, and daily_bounty
    soundDirector.setBgmMuted(true); // keep headless WebAudio idle while verifying suite routing
    soundDirector.setLobbyMusic();
    const lobbySuite = soundDirector.getActiveSuite();
    expect(lobbySuite).toBe('lobby');

    expect(resolveBattleMusicSuite(1, false, 'campaign')).toBe('crypt_dungeon');
    expect(resolveBattleMusicSuite(5, false, 'campaign')).toBe('crypt_dungeon');
    expect(resolveBattleMusicSuite(2, false, 'campaign')).toBe('frost_ocean');
    expect(resolveBattleMusicSuite(7, false, 'campaign')).toBe('frost_ocean');
    expect(resolveBattleMusicSuite(3, false, 'campaign')).toBe('lava_desert');
    expect(resolveBattleMusicSuite(8, false, 'campaign')).toBe('lava_desert');
    expect(resolveBattleMusicSuite(4, false, 'campaign')).toBe('forest_astral');
    expect(resolveBattleMusicSuite(6, false, 'campaign')).toBe('forest_astral');
    expect(resolveBattleMusicSuite(9, false, 'campaign')).toBe('forest_astral');
    expect(resolveBattleMusicSuite(10, false, 'campaign')).toBe('boss_climax');
    expect(resolveBattleMusicSuite(2, true, 'campaign')).toBe('boss_climax');
    expect(resolveBattleMusicSuite(1, false, 'daily_bounty')).toBe('boss_climax');

    const allSuites = new Set<MusicSuiteId>([
      lobbySuite!,
      resolveBattleMusicSuite(1, false, 'campaign'),
      resolveBattleMusicSuite(2, false, 'campaign'),
      resolveBattleMusicSuite(3, false, 'campaign'),
      resolveBattleMusicSuite(4, false, 'campaign'),
      resolveBattleMusicSuite(10, false, 'campaign'),
    ]);
    expect(allSuites.size).toBe(6);
  });

  it('8. Round 1 Audit Regressions: Safe Reforge guards, gachaRngState anti-save-scum isolation, Endgame Paragon gate, 80-slot caps, Cross-Midnight Bounty & integer mage stats', () => {
    installMockWindowStorage();

    // ------------------------------------------------------------------------
    // A. computeMageBonusStats integer rounding (Lv.28 & Lv.29 Celine) & Catalog Copy Sync
    // ------------------------------------------------------------------------
    const celineLv28 = computeMageBonusStats({
      id: 'frost_archmage',
      unlocked: true,
      level: 28,
      stars: 3,
      shards: 0,
    });
    const celineLv29 = computeMageBonusStats({
      id: 'frost_archmage',
      unlocked: true,
      level: 29,
      stars: 3,
      shards: 0,
    });
    expect(Number.isInteger(celineLv28.atk)).toBe(true);
    expect(Number.isInteger(celineLv28.hp)).toBe(true);
    expect(celineLv28.atk).toBe(622); // v7.2: Math.round(22 + 27*18.5 + 2*50 = 621.5)
    expect(Number.isInteger(celineLv29.atk)).toBe(true);
    expect(celineLv29.atk).toBe(640); // v7.2: 22 + 28*18.5 + 2*50

    expect(MAGE_HERO_META.arcane_apprentice.starNodes[2]).toContain('每第8球分裂奥术幻影球，过波+5%护盾');
    expect(MAGE_HERO_META.arcane_apprentice.starNodes[4]).toContain(
      '偶数回合齐射第6球升格为觉醒【弑神穿云箭】',
    );
    expect(MAGE_HERO_META.frost_archmage.ultNormalDesc).toContain('335%');
    expect(MAGE_HERO_META.frost_archmage.ultNormalDesc).toContain('全体冰封1回合');
    expect(MAGE_HERO_META.frost_archmage.ultOverchargeDesc).toContain('475%');
    expect(MAGE_HERO_META.frost_archmage.ultOverchargeDesc).toContain('全体冰封2回合');
    expect(MAGE_HERO_META.shadow_trickster.starNodes[2]).toContain(
      '开局及每 3 波自动获得 1 层暗影免伤闪避',
    );

    // ------------------------------------------------------------------------
    // B. Safe Reforge Integrity: equipped merge block, S-Relic ascend block, and overwrite block
    // ------------------------------------------------------------------------
    const forgeSave = createStarterSave();
    forgeSave.gold = 100_000;
    forgeSave.crystals = 500;
    forgeSave.relicAscendCores = 1;
    forgeSave.equipped.ring = {
      uid: 'eq_ring_t2',
      slot: 'ring',
      tier: 2,
      level: 5,
      setId: 'arcane_storm',
      affixes: [{ kind: 'crit_rate', value: 0.05 }],
    };
    forgeSave.equipped.staff = {
      uid: 'eq_relic_staff_t4',
      slot: 'staff',
      tier: 4,
      level: 20,
      relicId: 'relic_staff_eternal',
      setId: 'arcane_storm',
      affixes: [{ kind: 'atk_pct', value: 0.08 }],
    };
    forgeSave.inventory = [
      { uid: 'fodder_ring_1', slot: 'ring', tier: 2, level: 1 },
      { uid: 'fodder_ring_2', slot: 'ring', tier: 2, level: 1 },
    ];
    forgeSave.unlockedChapter = Math.max(forgeSave.unlockedChapter, 10);
    resetStoreWithSave(forgeSave);

    expect(countMergeableTriplets(useGameStore.getState().save)).toBe(1);
    const rf1 = useGameStore.getState().startReforgePreview({ location: 'equipped', slot: 'ring' });
    expect(rf1.ok).toBe(true);

    // Equipped item with active pendingReforgePreview is excluded from triplet count & blocked from merge
    expect(countMergeableTriplets(useGameStore.getState().save)).toBe(0);
    expect(useGameStore.getState().mergeThreeInOne().merged).toBe(false);
    expect(
      useGameStore.getState().mergeThreeInOne({ location: 'equipped', slot: 'ring' }).merged,
    ).toBe(false);

    // Starting another paid reforge while pendingReforgePreview is active is blocked (no silent overwrite)
    const goldAfterRf1 = useGameStore.getState().save.gold;
    const overwriteSame = useGameStore
      .getState()
      .startReforgePreview({ location: 'equipped', slot: 'ring' });
    const overwriteOther = useGameStore
      .getState()
      .startReforgePreview({ location: 'equipped', slot: 'staff' });
    expect(overwriteSame.ok).toBe(false);
    expect(overwriteOther.ok).toBe(false);
    expect(useGameStore.getState().save.gold).toBe(goldAfterRf1);
    expect(useGameStore.getState().save.pendingReforgePreview?.targetUid).toBe('eq_ring_t2');

    // Resolve ring preview, then start preview on equipped T4 S-Relic -> blocks ascendRelicGear
    expect(useGameStore.getState().confirmReforgePreview(false).ok).toBe(true);
    expect(
      useGameStore.getState().startReforgePreview({ location: 'equipped', slot: 'staff' }).ok,
    ).toBe(true);
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        relicAscendCores: 2,
      },
    }));
    const blockedAscend = useGameStore
      .getState()
      .ascendRelicGear({ location: 'equipped', slot: 'staff' });
    expect(blockedAscend.ok).toBe(false);
    expect(useGameStore.getState().save.equipped.staff?.tier).toBe(4);
    expect(useGameStore.getState().save.relicAscendCores).toBe(2);
    expect(useGameStore.getState().confirmReforgePreview(true).ok).toBe(true);
    expect(
      useGameStore.getState().ascendRelicGear({ location: 'equipped', slot: 'staff' }).ok,
    ).toBe(true);
    expect(useGameStore.getState().save.equipped.staff?.tier).toBe(5);

    // ------------------------------------------------------------------------
    // C. gachaRngState Isolation: free sweep, merge, and reforge do NOT alter 10-pull outcome
    // ------------------------------------------------------------------------
    const rngSave = createStarterSave();
    rngSave.unlockedChapter = 10;
    rngSave.chapterStars[2] = 3;
    rngSave.wishScrolls = 10;
    rngSave.gems = 5_000;
    rngSave.gold = 100_000;
    rngSave.crystals = 500;
    rngSave.equipped.ring = {
      uid: 'iso_ring_t2',
      slot: 'ring',
      tier: 2,
      level: 5,
      setId: 'frost_soul',
      affixes: [{ kind: 'crit_rate', value: 0.04 }],
    };
    rngSave.inventory = [
      { uid: 'iso_bag_1', slot: 'bracer', tier: 1, level: 1 },
      { uid: 'iso_bag_2', slot: 'bracer', tier: 1, level: 1 },
      { uid: 'iso_bag_3', slot: 'bracer', tier: 1, level: 1 },
    ];
    resetStoreWithSave(rngSave);

    const backupCode = exportSaveCode(useGameStore.getState().save);
    const baselinePull = useGameStore.getState().performSummon('banner_archmages', 10);
    expect(baselinePull.ok).toBe(true);
    const baselineSig = baselinePull.rolls.map((r) => `${r.kind}:${r.name}:${r.rarity}`);

    // Restore ABM6- save code, run free sweep + 3-in-1 merge + affix reforge (all mutate metaRngState)
    const restored = previewSaveCode(backupCode);
    expect(restored.ok).toBe(true);
    if (restored.ok) {
      useGameStore.getState().importSaveSnapshot(restored.save);
    }
    const metaBefore = useGameStore.getState().save.metaRngState;
    const gachaBefore = useGameStore.getState().save.gachaRngState;

    expect(useGameStore.getState().sweepChapter(2).ok).toBe(true);
    expect(useGameStore.getState().mergeThreeInOne().merged).toBe(true);
    expect(
      useGameStore.getState().startReforgePreview({ location: 'equipped', slot: 'ring' }).ok,
    ).toBe(true);
    expect(useGameStore.getState().confirmReforgePreview(true).ok).toBe(true);

    expect(useGameStore.getState().save.metaRngState).not.toBe(metaBefore);
    expect(useGameStore.getState().save.gachaRngState).toBe(gachaBefore);

    const afterMetaActionsPull = useGameStore.getState().performSummon('banner_archmages', 10);
    expect(afterMetaActionsPull.ok).toBe(true);
    expect(afterMetaActionsPull.rolls.map((r) => `${r.kind}:${r.name}:${r.rarity}`)).toEqual(
      baselineSig,
    );

    // ------------------------------------------------------------------------
    // D. Endgame isParagonUnlocked Gate: arsenal Lv.5 alone at Ch.4 stays locked; Lv.60 mage / Ch.50 / all talents unlock
    // ------------------------------------------------------------------------
    const paragonTestSave = createStarterSave();
    paragonTestSave.unlockedChapter = 4;
    paragonTestSave.gold = 200_000;
    paragonTestSave.crystals = 500;
    paragonTestSave.talents.arsenal = 5; // maxed 5-level arsenal alone
    expect(isParagonUnlocked(paragonTestSave)).toBe(false);
    resetStoreWithSave(paragonTestSave);
    expect(useGameStore.getState().upgradeParagon(1).ok).toBe(false);

    const lv60MageSave = structuredClone(paragonTestSave);
    lv60MageSave.mages!.arcane_apprentice!.level = 60;
    expect(isParagonUnlocked(lv60MageSave)).toBe(true);

    const ch50Save = structuredClone(paragonTestSave);
    ch50Save.unlockedChapter = 50;
    expect(isParagonUnlocked(ch50Save)).toBe(true);

    const allTalentsMaxSave = structuredClone(paragonTestSave);
    for (const meta of TALENT_META) {
      allTalentsMaxSave.talents[meta.id] = meta.maxLevel;
    }
    expect(isParagonUnlocked(allTalentsMaxSave)).toBe(true);

    // ------------------------------------------------------------------------
    // E. MAX_INVENTORY_CAPACITY = 80 enforced on claimStarMilestoneState & 5★ relic_gear summon
    // ------------------------------------------------------------------------
    const capSave = createStarterSave();
    capSave.chapterStars[1] = 3;
    capSave.autoSmeltTier1WhenFull = false;
    for (const slot of ['staff', 'robe', 'ring', 'crown', 'bracer', 'boots'] as const) {
      capSave.equipped[slot] = { uid: `high_eq_${slot}`, slot, tier: 5, level: 20 };
    }
    capSave.inventory = Array.from({ length: MAX_INVENTORY_CAPACITY }, (_, idx) => ({
      uid: `full_bag_${idx}`,
      slot: 'ring',
      tier: idx === 10 ? 1 : 2,
      level: 1,
      locked: idx !== 10,
    }));
    resetStoreWithSave(capSave);

    // Without autoSmeltTier1WhenFull, claiming star milestone at 80/80 bag fails cleanly without exceeding 80
    const blockedMs = useGameStore.getState().claimStarMilestone(3);
    expect(blockedMs.ok).toBe(false);
    expect(useGameStore.getState().save.claimedStarMilestones).not.toContain(3);
    expect(useGameStore.getState().save.inventory).toHaveLength(MAX_INVENTORY_CAPACITY);

    // Enabling autoSmeltTier1WhenFull smelts the 1 unlocked T1 item and claims milestone at exact 80/80
    useGameStore.getState().setAutoSmeltTier1(true);
    const claimedMs = useGameStore.getState().claimStarMilestone(3);
    expect(claimedMs.ok).toBe(true);
    expect(useGameStore.getState().save.claimedStarMilestones).toContain(3);
    expect(useGameStore.getState().save.inventory).toHaveLength(MAX_INVENTORY_CAPACITY);

    // 5★ relic_gear summon with 80/80 bag (1 unlocked T2 item + 79 locked items): auto-smelts T2 & stays <= 80
    let smeltRelicBagSave = structuredClone(capSave);
    smeltRelicBagSave.unlockedChapter = 10;
    smeltRelicBagSave.wishScrolls = 50;
    smeltRelicBagSave.inventory = Array.from({ length: MAX_INVENTORY_CAPACITY }, (_, idx) => ({
      uid: `summon_bag_${idx}`,
      slot: 'boots',
      tier: 2,
      level: 1,
      locked: idx !== 0,
    }));
    let hitRelicWithSmelt = false;
    for (let attempt = 0; attempt < 25 && !hitRelicWithSmelt; attempt += 1) {
      smeltRelicBagSave.pityCounter = 49;
      const pull = performSummonPull(smeltRelicBagSave, 'banner_relics', 1);
      smeltRelicBagSave = pull.nextSave;
      expect(smeltRelicBagSave.inventory.length).toBeLessThanOrEqual(MAX_INVENTORY_CAPACITY);
      if (pull.result.rolls[0]?.kind === 'relic_gear') {
        hitRelicWithSmelt = true;
        expect(smeltRelicBagSave.inventory).toHaveLength(MAX_INVENTORY_CAPACITY);
        expect(
          smeltRelicBagSave.inventory.some((it) => it.uid === pull.result.rolls[0]!.gearGranted?.uid),
        ).toBe(true);
      }
    }
    expect(hitRelicWithSmelt).toBe(true);

    // 5★ relic_gear summon when all 80 bag items are locked: converts overflow to +1200 gold, +8 crystals, +1 core
    let allLockedBagSave = structuredClone(capSave);
    allLockedBagSave.unlockedChapter = 10;
    allLockedBagSave.wishScrolls = 50;
    allLockedBagSave.relicAscendCores = 0;
    allLockedBagSave.inventory = Array.from({ length: MAX_INVENTORY_CAPACITY }, (_, idx) => ({
      uid: `locked_only_${idx}`,
      slot: 'staff',
      tier: 4,
      level: 1,
      locked: true,
      relicId: 'relic_staff_eternal',
    }));
    let hitRelicOverflowComp = false;
    for (let attempt = 0; attempt < 25 && !hitRelicOverflowComp; attempt += 1) {
      allLockedBagSave.pityCounter = 49;
      const goldBefore = allLockedBagSave.gold;
      const crystalsBefore = allLockedBagSave.crystals;
      const coresBefore = allLockedBagSave.relicAscendCores ?? 0;
      const pull = performSummonPull(allLockedBagSave, 'banner_relics', 1);
      allLockedBagSave = pull.nextSave;
      expect(allLockedBagSave.inventory).toHaveLength(MAX_INVENTORY_CAPACITY);
      if (pull.result.rolls[0]?.kind === 'relic_gear') {
        hitRelicOverflowComp = true;
        expect(allLockedBagSave.gold - goldBefore).toBe(1200);
        expect(allLockedBagSave.crystals - crystalsBefore).toBe(8);
        expect((allLockedBagSave.relicAscendCores ?? 0) - coresBefore).toBe(1);
      }
    }
    expect(hitRelicOverflowComp).toBe(true);

    // ------------------------------------------------------------------------
    // F. Cross-Midnight dailyBountyDayKey Protection & freeChestAvailable Midnight Rollover
    // ------------------------------------------------------------------------
    const todayKey = getLocalDayKey();
    const yesterdayKey = '2000-01-01';
    const midnightSave = createStarterSave();
    midnightSave.dailyChestDayKey = yesterdayKey;
    midnightSave.dailyBountyState = {
      dayKey: yesterdayKey,
      ticketsUsed: 1,
      clearedTiers: [1],
    };
    resetStoreWithSave(midnightSave);
    useGameStore.setState({ freeChestAvailable: false });

    // commitSave refreshes freeChestAvailable across midnight rollover
    useGameStore.getState().selectChapter(1);
    expect(useGameStore.getState().freeChestAvailable).toBe(true);

    // Daily Bounty started yesterday (Tier 3) settled after midnight does NOT consume today's tickets or lock today's tiers
    const crossMidnightRun = createDailyBountyCombatRun(
      useGameStore.getState().save,
      { bountyId: 'bounty_frost_dragon', bountyTier: 3, dayKey: yesterdayKey },
      6899,
    );
    expect(crossMidnightRun.dailyBountyDayKey).toBe(yesterdayKey);
    persistAutoSavedRun(crossMidnightRun);
    expect(loadAutoSavedRun()?.dailyBountyDayKey).toBe(yesterdayKey);

    crossMidnightRun.wave = 5;
    crossMidnightRun.monsters = [];
    const crossSummary = useGameStore.getState().settleBattleRun('victory', crossMidnightRun);
    expect(crossSummary.isFirstClear).toBe(true);
    expect(crossSummary.bonusGems).toBeGreaterThan(0);
    expect(crossSummary.ascendCoresGained).toBe(1);
    expect(useGameStore.getState().save.dailyBountyState).toEqual({
      dayKey: todayKey,
      ticketsUsed: 0,
      clearedTiers: [],
    });
  });

  it('9. Round 2 White-Box Regressions: unenriched Safe Reforge guards, migrateV5ToV6 80-cap & orphan preview cleanup, ABM6- RNG validation, clone_gate AoE clip & wall-edge origin.x parity', () => {
    installMockWindowStorage();

    // ------------------------------------------------------------------------
    // A. Final 4 Catalog & Codex Copy Syncs
    // ------------------------------------------------------------------------
    expect(MAGE_HERO_META.arcane_apprentice.ultNormalDesc).toContain('255%');
    expect(MAGE_HERO_META.ember_pyromancer.ultNormalDesc).toContain('345%');
    expect(MAGE_HERO_META.storm_warder.ultNormalDesc).toContain('295%');
    expect(BALL_VISUAL_META.god_lance.synergyTip).toContain('星辉学徒★5偶数回合第6球升格');

    // ------------------------------------------------------------------------
    // B. Safe Reforge on Unenriched T2+ Item + equipInventoryItem / convertGearSet Locks & Orphan Auto-Clear
    // ------------------------------------------------------------------------
    const reforgeGuardSave = createStarterSave();
    reforgeGuardSave.gold = 50_000;
    reforgeGuardSave.crystals = 300;
    // Unenriched T3 crown (affixes & setId omitted)
    reforgeGuardSave.equipped.crown = {
      uid: 'raw_unenriched_crown_t3',
      slot: 'crown',
      tier: 3,
      level: 8,
    };
    reforgeGuardSave.inventory = [
      {
        uid: 'bag_crown_t2',
        slot: 'crown',
        tier: 2,
        level: 4,
      },
    ];
    // Orphaned pendingReforgePreview pointing to a deleted item does NOT deadlock startReforgePreview
    reforgeGuardSave.pendingReforgePreview = {
      targetUid: 'orphaned_deleted_uid',
      slot: 'ring',
      oldAffixes: [{ kind: 'atk_pct', value: 0.05 }],
      newAffixes: [{ kind: 'crit_rate', value: 0.04 }],
    };
    reforgeGuardSave.unlockedChapter = Math.max(reforgeGuardSave.unlockedChapter, 10);
    resetStoreWithSave(reforgeGuardSave);

    const previewEquipped = useGameStore
      .getState()
      .startReforgePreview({ location: 'equipped', slot: 'crown' });
    expect(previewEquipped.ok).toBe(true);
    expect(previewEquipped.preview?.targetUid).toBe('raw_unenriched_crown_t3');
    expect(previewEquipped.preview?.oldAffixes.length).toBe(2);
    expect(useGameStore.getState().save.equipped.crown?.affixes).toEqual(
      previewEquipped.preview?.oldAffixes,
    );

    // Block displacing equipped pending item via equipInventoryItem and block convertGearSet
    const goldDuringEqPreview = useGameStore.getState().save.gold;
    const setDuringEqPreview = useGameStore.getState().save.equipped.crown?.setId;
    useGameStore.getState().equipInventoryItem('bag_crown_t2');
    expect(useGameStore.getState().save.equipped.crown?.uid).toBe('raw_unenriched_crown_t3');
    expect(useGameStore.getState().save.inventory.some((it) => it.uid === 'bag_crown_t2')).toBe(
      true,
    );

    const blockedEqConvert = useGameStore
      .getState()
      .convertGearSet({ location: 'equipped', slot: 'crown' });
    expect(blockedEqConvert.ok).toBe(false);
    expect(useGameStore.getState().save.gold).toBe(goldDuringEqPreview);
    expect(useGameStore.getState().save.equipped.crown?.setId).toBe(setDuringEqPreview);

    // Confirm Keep Old restores non-empty enriched oldAffixes
    const snapshotOldAffixes = structuredClone(previewEquipped.preview!.oldAffixes);
    expect(useGameStore.getState().confirmReforgePreview(false).ok).toBe(true);
    expect(useGameStore.getState().save.equipped.crown?.affixes).toEqual(snapshotOldAffixes);

    // Start preview on unenriched T2 bag item -> blocks equipInventoryItem & convertGearSet on that bag item
    const previewBag = useGameStore
      .getState()
      .startReforgePreview({ location: 'bag', uid: 'bag_crown_t2' });
    expect(previewBag.ok).toBe(true);
    expect(previewBag.preview?.oldAffixes.length).toBe(1);

    useGameStore.getState().equipInventoryItem('bag_crown_t2');
    expect(useGameStore.getState().save.equipped.crown?.uid).toBe('raw_unenriched_crown_t3');
    expect(useGameStore.getState().save.inventory.some((it) => it.uid === 'bag_crown_t2')).toBe(
      true,
    );
    expect(
      useGameStore.getState().convertGearSet({ location: 'bag', uid: 'bag_crown_t2' }).ok,
    ).toBe(false);
    expect(useGameStore.getState().confirmReforgePreview(true).ok).toBe(true);

    // ------------------------------------------------------------------------
    // C. migrateV5ToV6 Caps > 80 Legacy Inventory (Smelting Excess) & Clears Orphaned pendingReforgePreview
    // ------------------------------------------------------------------------
    const legacyOverflowSave = createStarterSave();
    legacyOverflowSave.gold = 1_000;
    legacyOverflowSave.crystals = 10;
    legacyOverflowSave.pendingReforgePreview = {
      targetUid: 'missing_legacy_preview_uid',
      slot: 'staff',
      oldAffixes: [{ kind: 'atk_pct', value: 0.06 }],
      newAffixes: [{ kind: 'crit_rate', value: 0.05 }],
    };
    const lockedItems = Array.from({ length: 75 }, (_, i) => ({
      uid: `mig_locked_${i}`,
      slot: 'ring' as const,
      tier: 2 as const,
      level: 3,
      locked: true,
    }));
    const relicItems = Array.from({ length: 5 }, (_, i) => ({
      uid: `mig_relic_${i}`,
      slot: 'staff' as const,
      tier: 4 as const,
      level: 10,
      relicId: 'relic_staff_eternal' as const,
    }));
    const excessT1Items = Array.from({ length: 12 }, (_, i) => ({
      uid: `mig_excess_t1_${i}`,
      slot: 'boots' as const,
      tier: 1 as const,
      level: 1,
    }));
    // Interleave excess T1 items ahead of locked/relic items to verify priority retention
    legacyOverflowSave.inventory = [...excessT1Items, ...lockedItems, ...relicItems];
    expect(legacyOverflowSave.inventory).toHaveLength(92);

    const migratedCapped = migrateV5ToV6(legacyOverflowSave);
    expect(migratedCapped.inventory).toHaveLength(MAX_INVENTORY_CAPACITY);
    expect(migratedCapped.pendingReforgePreview).toBeNull();
    // 12 excess T1 Lv.1 items smelted -> +45 gold & +1 crystal each
    expect(migratedCapped.gold).toBe(1_000 + 12 * 45);
    expect(migratedCapped.crystals).toBe(10 + 12 * 1);
    expect(migratedCapped.inventory.filter((it) => it.locked)).toHaveLength(75);
    expect(migratedCapped.inventory.filter((it) => it.relicId === 'relic_staff_eternal')).toHaveLength(5);

    // ------------------------------------------------------------------------
    // D. previewSaveCode Rejects Tampered ABM6- JSON Missing gachaRngState / metaRngState
    // ------------------------------------------------------------------------
    const buildSignedSaveCode = (prefix: string, payloadObj: Record<string, unknown>): string => {
      const compressed = zlibSync(strToU8(JSON.stringify(payloadObj)), { level: 9 });
      const checksum = computeFnv1aHex(compressed);
      return `${prefix}${checksum}.${Buffer.from(compressed).toString('base64url')}`;
    };

    const cleanV6Raw = JSON.parse(JSON.stringify(createStarterSave())) as Record<string, unknown>;
    delete cleanV6Raw.gachaRngState;
    const tamperedAbm6NoGacha = buildSignedSaveCode(SAVE_CODE_PREFIX, cleanV6Raw);
    const rejectedNoGacha = previewSaveCode(tamperedAbm6NoGacha);
    expect(rejectedNoGacha.ok).toBe(false);

    const zeroGachaRaw = {
      ...(JSON.parse(JSON.stringify(createStarterSave())) as Record<string, unknown>),
      gachaRngState: 0,
    };
    expect(previewSaveCode(buildSignedSaveCode(SAVE_CODE_PREFIX, zeroGachaRaw)).ok).toBe(false);

    const noMetaRaw = JSON.parse(JSON.stringify(createStarterSave())) as Record<string, unknown>;
    delete noMetaRaw.metaRngState;
    expect(previewSaveCode(buildSignedSaveCode(SAVE_CODE_PREFIX, noMetaRaw)).ok).toBe(false);

    // Legacy ABM5- without gachaRngState still migrates cleanly
    const legacyV5Raw: Record<string, unknown> = { ...cleanV6Raw, schemaVersion: 5 };
    delete legacyV5Raw.metaRngState;
    expect(previewSaveCode(buildSignedSaveCode(LEGACY_SAVE_CODE_PREFIX, legacyV5Raw)).ok).toBe(
      true,
    );

    // ------------------------------------------------------------------------
    // E. clone_gate Secondary Ray Clips at powder_keg (+9 AoE Cells) & spawnSingleLaunchBall Wall-Edge X Parity
    // ------------------------------------------------------------------------
    const aimRun = createCombatRun(1, createStarterSave(), 'campaign', 6901);
    aimRun.monsters = [];
    aimRun.activeRelicGearIds = [];
    // Aim at -68° passing within 24px of clone_gate(3,4) while primary bounces stop at stone_pillar(4,0)
    const aimRad = (-68 * Math.PI) / 180;
    const aimVec = { x: Math.cos(aimRad), y: Math.sin(aimRad) };
    aimRun.heroX = 215;

    // Without clone_gate, primary ray never hits powder_keg(4,3)
    aimRun.props = [
      makeProp({ id: 'stop_top', kind: 'stone_pillar', col: 4, row: 0, hp: 99, maxHp: 99 }),
      makeProp({ id: 'keg_side', kind: 'powder_keg', col: 4, row: 3 }),
    ];
    const withoutCloneGate = computeAimPreview(aimRun, aimVec);
    expect(withoutCloneGate.aoeCells.filter((c) => c.kind === 'powder_keg')).toHaveLength(0);

    // Adding clone_gate(3,4): +10° (-58°) secondary ray hits powder_keg(4,3), clips < 200px, and lights 9 AoE cells
    aimRun.props.push(makeProp({ id: 'cg_clip', kind: 'clone_gate', col: 3, row: 4 }));
    const withCloneGate = computeAimPreview(aimRun, aimVec);
    const splitRays = withCloneGate.secondaryRays.filter((r) => r.kind === 'clone_split');
    expect(splitRays).toHaveLength(2);
    const rayLengths = splitRays.map((r) => Math.hypot(r.to.x - r.from.x, r.to.y - r.from.y));
    expect(Math.min(...rayLengths)).toBeLessThan(160);
    expect(withCloneGate.aoeCells.filter((c) => c.kind === 'powder_keg')).toHaveLength(9);

    // Wall-edge origin.x 1:1 parity between computeAimPreview and spawnSingleLaunchBall (heroX = 0 & 999, ±relic_staff_eternal)
    for (const hasEternalStaff of [false, true]) {
      for (const edgeHeroX of [0, 999]) {
        const parityRun = createCombatRun(1, createStarterSave(), 'campaign', 6902);
        parityRun.monsters = [];
        parityRun.props = [];
        parityRun.heroX = edgeHeroX;
        parityRun.activeRelicGearIds = hasEternalStaff ? ['relic_staff_eternal'] : [];
        parityRun.balls = [];
        parityRun.volleyLaunchedCount = 0;
        parityRun.volleyTotalCount = 5;
        parityRun.launchAimDir = { x: 0, y: -1 };

        const preview = computeAimPreview(parityRun, { x: 0, y: -1 });
        spawnSingleLaunchBall(parityRun, 'normal');
        expect(parityRun.balls).toHaveLength(1);
        expect(parityRun.balls[0]!.x).toBe(preview.origin.x);
        expect(parityRun.balls[0]!.y).toBe(preview.origin.y);
      }
    }
  });
});

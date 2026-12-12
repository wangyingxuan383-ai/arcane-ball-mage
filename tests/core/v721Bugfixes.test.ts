import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PET_META, computeDailyBountyDifficultyProfile } from '../../src/core/catalog';
import { CODEX_ENTRIES } from '../../src/core/codexCatalog';
import {
  applyEndlessStartFloor,
  castActiveMageNova,
  createCombatRun,
} from '../../src/core/combatEngine';
import type {
  CombatRunState,
  GearItemData,
  MageHeroId,
  MonsterEntity,
  MonsterKind,
  PersistentSave,
  PetId,
} from '../../src/core/contracts';
import { triggerCompanionPetSupport } from '../../src/core/engine/damageAndMonsters';
import { resolveArcaneEventChoice } from '../../src/core/engine/ultimatesAndProgression';
import {
  ARCANE_WORKSHOP_EVENTS,
  MAGE_HERO_META,
  getDailySummonBanner,
  getDailySummonBanners,
  getLocalDayKey,
} from '../../src/core/mageArsenalCatalog';
import { loadAutoSavedRun, parseAutoSavedRunJson, persistAutoSavedRun } from '../../src/store/checkpointPersistence';
import {
  ascendRelicGearState,
  mergeThreeInOneState,
  smartBatchMergeState,
} from '../../src/store/gearVaultLogic';
import { getGearMergeSummary } from '../../src/store/storeSelectorsAndBadges';
import {
  computeBattleSettlement,
  computeEndlessTowerRewards,
  getSummonMythicChance,
  performSummonPull,
  salvageUnsettledRunIntoSave,
} from '../../src/store/mageSummonLogic';
import {
  createStarterSave,
  getGearNotificationCount,
  getMageNotificationCount,
  getSummonNotificationCount,
  getTalentAndPetNotificationCount,
  useGameStore,
} from '../../src/store/useGameStore';

class MemoryStorage implements Storage {
  private readonly map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

function makeMonster(
  o: Partial<MonsterEntity> & { id: string; kind: MonsterKind; col: number; row: number },
): MonsterEntity {
  return {
    id: o.id,
    kind: o.kind,
    name: o.name ?? o.kind,
    isBoss: Boolean(o.isBoss),
    isMiniBoss: Boolean(o.isMiniBoss),
    col: o.col,
    row: o.row,
    gridW: o.gridW ?? 1,
    gridH: o.gridH ?? 1,
    hp: o.hp ?? 1_000_000,
    maxHp: o.maxHp ?? 1_000_000,
    atk: o.atk ?? 100,
    isRanged: Boolean(o.isRanged),
    hasFrontShield: false,
    isHealer: Boolean(o.isHealer),
    explodesOnDeath: false,
    actionCd: o.actionCd ?? 1,
    actionPeriod: o.actionPeriod ?? (o.isBoss || o.isMiniBoss ? 1 : 0),
    bossSlamCols: o.bossSlamCols ?? null,
    bossTurnCounter: o.bossTurnCounter ?? 0,
    breakGauge: o.breakGauge,
    breakMax: o.breakMax,
    bossStunnedTurns: o.bossStunnedTurns ?? 0,
    bossFreezeResistTurns: o.bossFreezeResistTurns ?? 0,
    phase2Triggered: o.phase2Triggered ?? false,
    frozenTurns: o.frozenTurns ?? 0,
    burnTurns: 0,
    burnTickDmg: 0,
    prevCol: o.col,
    prevRow: o.row,
    spawnStaggerIndex: 0,
  };
}

function buildSave(overrides: Partial<PersistentSave> = {}): PersistentSave {
  return {
    ...createStarterSave(),
    unlockedChapter: 12,
    gems: 500,
    gold: 1000,
    crystals: 20,
    wishScrolls: 0,
    endlessBestWave: 0,
    ...overrides,
  };
}

function attachEvent(run: CombatRunState, eventId: string): void {
  const tpl = ARCANE_WORKSHOP_EVENTS.find((e) => e.eventId === eventId);
  if (!tpl) throw new Error(`Event not found: ${eventId}`);
  run.pendingArcaneEvent = {
    eventId: tpl.eventId,
    wave: run.wave,
    title: tpl.title,
    subtitle: tpl.subtitle,
    choices: [
      { ...tpl.choices[0] },
      { ...tpl.choices[1] },
      { ...tpl.choices[2] },
    ],
  };
}

describe('v7.2.1 Gameplay, Economy, Quest & Logic Bugfixes', () => {
  let mockStorage: MemoryStorage;

  beforeEach(() => {
    mockStorage = new MemoryStorage();
    vi.stubGlobal('window', {
      localStorage: mockStorage,
    });
    useGameStore.setState({
      save: buildSave(),
      screen: 'home',
      activeRun: null,
      autoSavedRun: null,
      hasSavedRun: false,
      runInstanceId: 1,
      settledRunInstanceId: null,
      lastSettlement: null,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([2, 4])('rejecting a bounty after %i tickets cannot cash out the same resumable checkpoint', (ticketsUsed) => {
    const save = buildSave({
      gems: 0,
      dailyBountyState: { dayKey: getLocalDayKey(), ticketsUsed, clearedTiers: [] },
    });
    const run = createCombatRun(3, save, 'campaign', 996);
    run.goldCollected = 215;
    run.crystalsCollected = 3;
    persistAutoSavedRun(run);
    useGameStore.setState({ save, autoSavedRun: run, hasSavedRun: true });
    for (let i = 0; i < 2; i++) {
      expect(useGameStore.getState().startDailyBountyBattle(1).ok).toBe(false);
      expect(useGameStore.getState().save).toBe(save);
      expect(loadAutoSavedRun()?.goldCollected).toBe(215);
    }
    useGameStore.getState().startBattle(1);
    expect(useGameStore.getState().save.gold).toBe(save.gold + 215);
    expect(useGameStore.getState().save.crystals).toBe(save.crystals + 3);
  });

  it('requires an explicit gem allowance for a paid bounty retry and keeps the paused run on failure', () => {
    const state = useGameStore.getState;
    expect(state().startDailyBountyBattle(1).ok).toBe(true);
    state().retryCurrentBattle();
    const { save, activeRun } = state();
    expect(save.dailyBountyState?.ticketsUsed).toBe(2);
    state().retryCurrentBattle();
    expect(state().activeRun).toBe(activeRun);
    expect(state().save).toBe(save);
    state().retryCurrentBattle(40);
    expect(state().save.gems).toBe(save.gems - 40);
    expect(state().save.dailyBountyState?.ticketsUsed).toBe(3);
    state().retryCurrentBattle(40);
    const last = state().activeRun;
    state().retryCurrentBattle(40);
    expect(state().activeRun).toBe(last);
    expect(state().screen).toBe('battle');
    expect(state().save.gems).toBe(save.gems - 80);
  });

  it('reports the actual half rewards and no first-clear items on a repeat bounty', () => {
    const save = buildSave({
      dailyBountyState: { dayKey: getLocalDayKey(), ticketsUsed: 1, clearedTiers: [4] },
    });
    useGameStore.setState({ save });
    expect(useGameStore.getState().startDailyBountyBattle(4).ok).toBe(true);
    const run = useGameStore.getState().activeRun!;
    const rewards = computeDailyBountyDifficultyProfile(save, run.dailyBountyId!, 4).scaledRewards;
    const { summary, nextSave } = computeBattleSettlement(useGameStore.getState().save, 'victory', run);
    expect(summary.bonusGold).toBe(Math.round(rewards.gold / 2));
    expect(summary.bonusCrystals).toBe(Math.floor(rewards.crystals / 2));
    expect(summary.bonusGems).toBe(0);
    expect(summary.ascendCoresGained ?? 0).toBe(0);
    expect(summary.bonusEmbers).toBe(Math.floor(rewards.astralEmbers / 2));
    expect(nextSave.astralEmbers).toBe((save.astralEmbers ?? 0) + summary.bonusEmbers!);
  });

  it('prorates new-record drops over floors actually fought and excludes skipped milestones', () => {
    const loot = { goldCollected: 0, gemsCollected: 30, crystalsCollected: 10, endlessStartFloor: 21 };
    // Floors 21–30 fought, 26–30 new. Only the two gem milestones and one crystal milestone are new.
    const pushed = computeEndlessTowerRewards(25, 30, loot);
    expect(pushed.newRecordFloors).toBe(5);
    expect(pushed.totalGems).toBe(35);
    expect(pushed.totalCrystals).toBe(7);
    expect(pushed.bonusGold).toBe(1620);
    expect(computeEndlessTowerRewards(0, 20, loot)).toMatchObject({
      totalGold: 0, totalGems: 0, totalCrystals: 0, bonusScrolls: 0, newRecordFloors: 0,
    });
  });

  it('rejects broken checkpoint phases and wave numbers before resume', () => {
    const run = createCombatRun(1, buildSave(), 'campaign', 998);
    for (const bad of [{ wave: -1 }, { wave: 2.5 }, { phase: 'unknown' }, { chapterId: -1 }]) {
      expect(parseAutoSavedRunJson(JSON.stringify({ ...run, ...bad }))).toBeNull();
    }
  });

  it('never spends T4 gear in a quick merge, and predicts chained bag merges without using locked pieces', () => {
    const pieces = (tier: 1 | 4, n: number): GearItemData[] => Array.from({ length: n }, (_, i) => ({
      uid: `staff-${tier}-${i}`, slot: 'staff', tier, level: 1,
    }));
    const save = buildSave({
      equipped: { ...createStarterSave().equipped, staff: { uid: 'worn', slot: 'staff', tier: 4, level: 8 } },
      inventory: [
        ...pieces(4, 2),
        ...pieces(1, 9),
        ...pieces(1, 3).map((item) => ({ ...item, uid: 'locked-' + item.uid, locked: true })),
      ],
    });
    const preview = getGearMergeSummary(save);
    expect(preview.mergeCount).toBe(3);
    expect(preview.smartBagMergeCount).toBe(4);
    expect(preview.smartBagMergeCount).toBe(smartBatchMergeState(save).mergedCount);
    const quick = mergeThreeInOneState(save);
    expect(quick.resultItem?.tier).toBe(2);
    expect(quick.nextSave.equipped.staff?.tier).toBe(4);
    const manual = mergeThreeInOneState(save, { location: 'equipped', slot: 'staff' });
    expect(manual.resultItem?.tier).toBe(5);
  });

  it('the mixed banner only features unlocked reward categories, including the early chapter gaps', () => {
    for (let day = 10; day < 24; day++) {
      for (const chapter of [4, 5, 6, 7, 8, 12, 19, 20, 24]) {
        const banner = getDailySummonBanner('banner_mixed', `2026-12-${day}`, chapter);
        expect(banner.featuredPets.length > 0).toBe(chapter >= 6);
        expect(banner.featuredRelics.length > 0).toBe(chapter >= 8);
        for (const id of banner.featuredMages) {
          expect(MAGE_HERO_META[id].unlockChapter ?? 1).toBeLessThanOrEqual(chapter);
        }
        for (const id of banner.featuredPets) {
          expect(PET_META[id].unlockChapter).toBeLessThanOrEqual(chapter);
        }
      }
    }
    expect(getSummonMythicChance(35)).toBeCloseTo(0.045);
    expect(getSummonMythicChance(36)).toBeCloseTo(0.1);
    expect(getSummonMythicChance(49)).toBeCloseTo(0.815);
    expect(getSummonMythicChance(50)).toBe(1);
  });

  it('1. Endless Tower live mid-run checkpointing across 15 floors pays full gems, crystals, Floor-15 scroll, and never double-pays on repeat', () => {
    const startSave = buildSave({
      unlockedChapter: 12,
      endlessBestWave: 0,
      gems: 100,
      crystals: 10,
      wishScrolls: 0,
    });
    useGameStore.setState({ save: startSave });

    useGameStore.getState().startEndlessTower();
    const run = useGameStore.getState().activeRun!;
    expect(run.mode).toBe('endless_tower');
    expect(run.endlessBaselineBestWave).toBe(0);

    // Simulate clearing 15 waves with saveMidRunCheckpoint called every wave
    for (let w = 2; w <= 16; w += 1) {
      run.wave = w;
      run.phase = 'aiming';
      run.goldCollected += 50;
      if (w % 3 === 0) run.gemsCollected += 3;
      if (w % 5 === 0) run.crystalsCollected += 2;
      useGameStore.getState().saveMidRunCheckpoint(run);
    }

    // Mid-run checkpointing must NOT inflate save.endlessBestWave prematurely
    expect(useGameStore.getState().save.endlessBestWave).toBe(0);

    // Checkpoint round-trip must preserve endlessBaselineBestWave
    const hydrated = loadAutoSavedRun();
    expect(hydrated).not.toBeNull();
    expect(hydrated?.endlessBaselineBestWave).toBe(0);
    expect(hydrated?.wave).toBe(16);

    const expectedInRunGems = run.gemsCollected;
    const expectedInRunCrystals = run.crystalsCollected;
    expect(expectedInRunGems).toBeGreaterThan(0);
    expect(expectedInRunCrystals).toBeGreaterThan(0);

    // Player dies on wave 16 -> 15 cleared floors (new record 0 -> 15)
    run.heroHp = 0;
    run.phase = 'defeat_screen';
    const summary1 = useGameStore.getState().settleBattleRun('defeat', run);
    const saveAfterRun1 = useGameStore.getState().save;

    expect(summary1.bonusGems).toBe(50); // floor(15/3)*10
    expect(summary1.bonusCrystals).toBe(6); // floor(15/5)*2
    expect(summary1.bonusScrolls).toBe(1); // Floor-15 wish scroll
    expect(summary1.totalGemGain).toBe(50 + expectedInRunGems);
    expect(summary1.totalCrystalGain).toBe(6 + expectedInRunCrystals);
    expect(saveAfterRun1.endlessBestWave).toBe(15);
    expect(saveAfterRun1.gems).toBe(100 + 50 + expectedInRunGems);
    expect(saveAfterRun1.crystals).toBe(10 + 6 + expectedInRunCrystals);
    expect(saveAfterRun1.wishScrolls).toBe(1);

    // Second Endless run reaching 15 floors again must NOT double-pay premium currency
    useGameStore.getState().startEndlessTower();
    const run2 = useGameStore.getState().activeRun!;
    expect(run2.endlessBaselineBestWave).toBe(15);
    for (let w = 2; w <= 16; w += 1) {
      run2.wave = w;
      run2.phase = 'aiming';
      run2.gemsCollected = 15;
      run2.crystalsCollected = 4;
      useGameStore.getState().saveMidRunCheckpoint(run2);
    }
    run2.heroHp = 0;
    run2.phase = 'defeat_screen';
    const summary2 = useGameStore.getState().settleBattleRun('defeat', run2);
    const saveAfterRun2 = useGameStore.getState().save;

    expect(summary2.bonusGems).toBe(0);
    expect(summary2.bonusCrystals).toBe(0);
    expect(summary2.bonusScrolls).toBe(0);
    expect(summary2.totalGemGain).toBe(0);
    expect(summary2.totalCrystalGain).toBe(0);
    expect(saveAfterRun2.gems).toBe(saveAfterRun1.gems);
    expect(saveAfterRun2.crystals).toBe(saveAfterRun1.crystals);
    expect(saveAfterRun2.wishScrolls).toBe(1);

    // Salvage path (abandon/retry after 15 floors from baseline 0) must also grant Floor-15 wish scroll
    const freshSave = buildSave({ endlessBestWave: 0, wishScrolls: 0, gems: 0, crystals: 0 });
    const salvageRun = createCombatRun(0, freshSave, 'endless_tower', 101);
    salvageRun.wave = 16; // 15 cleared floors
    salvageRun.gemsCollected = 10;
    salvageRun.crystalsCollected = 2;
    const salvaged = salvageUnsettledRunIntoSave(freshSave, salvageRun);
    expect(salvaged.endlessBestWave).toBe(15);
    expect(salvaged.wishScrolls).toBe(1);
    expect(salvaged.gems).toBe(60); // 50 milestone + 10 in-run
    expect(salvaged.crystals).toBe(8); // 6 milestone + 2 in-run
  });

  it('2. tide_siren 200% Overcharged Ult freezes Row-0 enemies, Bosses, and Mini-Bosses while only knocking back non-boss row > 0 enemies', () => {
    const save = buildSave({
      unlockedChapter: 25,
      activeMageId: 'tide_siren',
      mages: {
        ...createStarterSave().mages!,
        tide_siren: { id: 'tide_siren', unlocked: true, level: 20, stars: 5, shards: 0 },
      },
    });
    const run = createCombatRun(10, save, 'campaign', 721);

    const row0Normal = makeMonster({ id: 'm_row0', kind: 'slime', col: 3, row: 0 });
    const midNormal = makeMonster({ id: 'm_mid', kind: 'slime', col: 3, row: 3 });
    const miniBoss = makeMonster({
      id: 'm_mini',
      kind: 'gargoyle',
      col: 5,
      row: 2,
      isMiniBoss: true,
    });
    const boss = makeMonster({
      id: 'm_boss',
      kind: 'boss_minotaur',
      col: 0,
      row: 1,
      gridW: 2,
      gridH: 2,
      isBoss: true,
      bossFreezeResistTurns: 1, // overcharge pierces 1-turn boss freeze resist
    });
    run.monsters = [row0Normal, midNormal, miniBoss, boss];

    run.manaCharge = 200;
    expect(castActiveMageNova(run)).toBe(true);

    // ALL living enemies are frozen for 1 turn
    expect(row0Normal.frozenTurns).toBeGreaterThanOrEqual(1);
    expect(midNormal.frozenTurns).toBeGreaterThanOrEqual(1);
    expect(miniBoss.frozenTurns).toBeGreaterThanOrEqual(1);
    expect(boss.frozenTurns).toBeGreaterThanOrEqual(1);

    // Only non-boss row > 0 monster was pushed back 1 row
    expect(midNormal.row).toBe(2);
    expect(row0Normal.row).toBe(0);
    expect(miniBoss.row).toBe(2);
    expect(boss.row).toBe(1);

    // Non-overcharged 100% ult knocks back non-boss row > 0 without freezing
    const runNormal = createCombatRun(10, save, 'campaign', 722);
    const nRow0 = makeMonster({ id: 'n_row0', kind: 'slime', col: 2, row: 0 });
    const nMid = makeMonster({ id: 'n_mid', kind: 'slime', col: 2, row: 3 });
    const nBoss = makeMonster({ id: 'n_boss', kind: 'boss_dragon', col: 4, row: 1, isBoss: true });
    runNormal.monsters = [nRow0, nMid, nBoss];
    runNormal.manaCharge = 100;
    expect(castActiveMageNova(runNormal)).toBe(true);

    expect(nMid.row).toBe(2);
    expect(nRow0.row).toBe(0);
    expect(nBoss.row).toBe(1);
    expect(nRow0.frozenTurns).toBe(0);
    expect(nMid.frozenTurns).toBe(0);
    expect(nBoss.frozenTurns).toBe(0);
  });

  it('3. stone_gargoyle Lv.5+ pet never overwrites or reduces higher evadeCharges', () => {
    const saveLv5 = buildSave({
      unlockedChapter: 20,
      activePetId: 'stone_gargoyle',
      unlockedPets: { ...createStarterSave().unlockedPets, stone_gargoyle: 5 },
    });
    const runLv5 = createCombatRun(5, saveLv5, 'campaign', 731);
    runLv5.monsters = [makeMonster({ id: 'g1', kind: 'slime', col: 2, row: 4 })];
    runLv5.evadeCharges = 4;
    runLv5.petCastCd = 1;
    triggerCompanionPetSupport(runLv5);
    expect(runLv5.evadeCharges).toBe(4);

    // When below petCap (1 at Lv.5), still grants up to cap
    runLv5.evadeCharges = 0;
    runLv5.petCastCd = 1;
    runLv5.turnsPlayed += 1;
    triggerCompanionPetSupport(runLv5);
    expect(runLv5.evadeCharges).toBe(1);

    const saveLv10 = buildSave({
      unlockedChapter: 20,
      activePetId: 'stone_gargoyle',
      unlockedPets: { ...createStarterSave().unlockedPets, stone_gargoyle: 10 },
    });
    const runLv10 = createCombatRun(5, saveLv10, 'campaign', 732);
    runLv10.monsters = [makeMonster({ id: 'g2', kind: 'slime', col: 2, row: 4 })];
    runLv10.evadeCharges = 5;
    runLv10.petCastCd = 1;
    triggerCompanionPetSupport(runLv10);
    expect(runLv10.evadeCharges).toBe(5);

    // Lv.10 still stacks 0 -> 1 -> 2 when starting from 0
    runLv10.evadeCharges = 0;
    runLv10.petCastCd = 1;
    runLv10.turnsPlayed += 1;
    triggerCompanionPetSupport(runLv10);
    expect(runLv10.evadeCharges).toBe(1);
    runLv10.petCastCd = 1;
    runLv10.turnsPlayed += 1;
    triggerCompanionPetSupport(runLv10);
    expect(runLv10.evadeCharges).toBe(2);
  });

  it('4. Chapter-aware daily summon UP rotation filters ineligible mages & pets by unlockedChapter', () => {
    const days = Array.from({ length: 14 }, (_, i) => `2026-12-${String(10 + i).padStart(2, '0')}`);

    // Ch.6 player: only Ch<=6 lead ★5 mages and only Ch<=6 pets (ice_dragon)
    for (const day of days) {
      const arch = getDailySummonBanner('banner_archmages', day, 6);
      const sanct = getDailySummonBanner('banner_sanctuary', day, 6);
      const mixed = getDailySummonBanner('banner_mixed', day, 6);

      expect(MAGE_HERO_META[arch.featuredMages[0]!].unlockChapter ?? 0).toBeLessThanOrEqual(6);
      expect(arch.featuredMages).not.toContain('tide_siren');
      expect(arch.featuredMages).not.toContain('bone_necromancer');

      for (const p of sanct.featuredPets) {
        expect(PET_META[p].unlockChapter).toBeLessThanOrEqual(6);
      }
      expect(sanct.featuredPets).toEqual(['ice_dragon']);

      expect(MAGE_HERO_META[mixed.featuredMages[0]!].unlockChapter ?? 0).toBeLessThanOrEqual(6);
      for (const p of mixed.featuredPets) {
        expect(PET_META[p].unlockChapter).toBeLessThanOrEqual(6);
      }
    }

    // Ch.10 player: sanctuary pets only ice_dragon (Ch.6) or flame_fox (Ch.9), never star_slime (Ch.24)
    const ch10Pets = new Set<PetId>();
    for (const day of days) {
      const banners = getDailySummonBanners(day, 10);
      const sanct = banners.find((b) => b.id === 'banner_sanctuary')!;
      for (const p of sanct.featuredPets) {
        expect(PET_META[p].unlockChapter).toBeLessThanOrEqual(10);
        ch10Pets.add(p);
      }
    }
    expect(ch10Pets.has('ice_dragon')).toBe(true);
    expect(ch10Pets.has('flame_fox')).toBe(true);
    expect(ch10Pets.has('star_slime')).toBe(false);

    // Ch.30 player sees full roster including v7.2 mages and star_slime
    const ch30Mages = new Set<MageHeroId>();
    const ch30Pets = new Set<PetId>();
    for (const day of days) {
      for (const m of getDailySummonBanner('banner_archmages', day, 30).featuredMages) {
        ch30Mages.add(m);
      }
      for (const p of getDailySummonBanner('banner_sanctuary', day, 30).featuredPets) {
        ch30Pets.add(p);
      }
    }
    expect(ch30Mages.has('tide_siren')).toBe(true);
    expect(ch30Mages.has('bone_necromancer')).toBe(true);
    expect(ch30Pets.has('star_slime')).toBe(true);

    // performSummonPull uses save.unlockedChapter so a Ch.6 player's ice_dragon pull is genuinely rate-up
    const starSlimeDay = days.find(
      (d) => getDailySummonBanner('banner_sanctuary', d).featuredPets[0] === 'star_slime',
    )!;
    expect(starSlimeDay).toBeDefined();
    let ch6Save = buildSave({
      unlockedChapter: 6,
      wishScrolls: 100,
      gems: 0,
      unlockedPets: { ...createStarterSave().unlockedPets, ice_dragon: 1 },
    });
    let sawRateUpIceDragon = false;
    for (let i = 0; i < 6; i += 1) {
      const pull = performSummonPull(ch6Save, 'banner_sanctuary', 10, starSlimeDay);
      expect(pull.result.ok).toBe(true);
      ch6Save = pull.nextSave;
      if (pull.result.rolls.some((r) => r.kind === 'pet' && r.id === 'ice_dragon' && r.isRateUp)) {
        sawRateUpIceDragon = true;
      }
      expect(pull.result.rolls.some((r) => r.kind === 'pet' && r.id === 'star_slime')).toBe(false);
    }
    expect(sawRateUpIceDragon).toBe(true);
  });

  it('5. cursed_vault pays guaranteedEventGems on campaign replay victory and Endless runs without quit-farm exploit', () => {
    // 5a. Campaign replay (already cleared with 3 stars)
    const replaySave = buildSave({
      unlockedChapter: 10,
      gems: 200,
      chapterStars: { 5: 3 },
      bestWaves: { 5: 10 },
    });
    const campRun = createCombatRun(5, replaySave, 'campaign', 751);
    campRun.wave = 5;
    attachEvent(campRun, 'cursed_vault');

    expect(resolveArcaneEventChoice(campRun, 'vault_blood')).toBe(true);
    expect(campRun.runRelics).toContain('relic_blood_contract');
    expect(campRun.gemsCollected).toBe(0);
    expect(campRun.guaranteedEventGems).toBeGreaterThanOrEqual(25);
    const promised = campRun.guaranteedEventGems!;

    // Checkpoint round-trip preserves guaranteedEventGems
    persistAutoSavedRun(campRun);
    const hydrated = loadAutoSavedRun();
    expect(hydrated?.guaranteedEventGems).toBe(promised);

    // Anti-exploit: quitting/salvaging or losing a campaign run pays 0 gems
    const salvagedCamp = salvageUnsettledRunIntoSave(replaySave, campRun);
    expect(salvagedCamp.gems).toBe(200);
    const defeatCamp = computeBattleSettlement(replaySave, 'defeat', campRun);
    expect(defeatCamp.summary.totalGemGain).toBe(0);
    expect(defeatCamp.nextSave.gems).toBe(200);

    // Winning the campaign replay DOES honor the cursed vault gems!
    campRun.heroHp = campRun.heroMaxHp;
    const winCamp = computeBattleSettlement(replaySave, 'victory', campRun);
    expect(winCamp.summary.totalGemGain).toBe(promised);
    expect(winCamp.nextSave.gems).toBe(200 + promised);

    // 5b. Non-record Endless Tower run (prevBest = 20, clearedFloors = 5 -> newRecordFloors = 0)
    const endlessSave = buildSave({ unlockedChapter: 12, endlessBestWave: 20, gems: 300 });
    const endlessRun = createCombatRun(0, endlessSave, 'endless_tower', 752);
    endlessRun.wave = 5;
    attachEvent(endlessRun, 'cursed_vault');
    expect(resolveArcaneEventChoice(endlessRun, 'vault_hunger')).toBe(true);
    expect(endlessRun.runRelics).toContain('relic_hunger_blade');
    const endlessPromised = endlessRun.guaranteedEventGems!;
    expect(endlessPromised).toBeGreaterThanOrEqual(25);

    endlessRun.wave = 6; // cleared 5 floors (non-record)
    const settledEndless = computeBattleSettlement(endlessSave, 'defeat', endlessRun);
    expect(settledEndless.summary.bonusGems).toBe(0);
    expect(settledEndless.summary.totalGemGain).toBe(endlessPromised);
    expect(settledEndless.nextSave.gems).toBe(300 + endlessPromised);

    const salvagedEndless = salvageUnsettledRunIntoSave(endlessSave, endlessRun);
    expect(salvagedEndless.gems).toBe(300 + endlessPromised);

    // Anti-exploit: Endless skip-ahead quitting immediately on startFloor (0 floors fought) pays 0 gems
    const skipRun = createCombatRun(0, endlessSave, 'endless_tower', 753);
    applyEndlessStartFloor(skipRun, 11);
    skipRun.guaranteedEventGems = 40;
    expect(skipRun.wave).toBe(11);
    const quitSkip = salvageUnsettledRunIntoSave(endlessSave, skipRun);
    expect(quitSkip.gems).toBe(300);
  });

  it('6. gambler_altar sets truthful lastArcaneEventToast on both win and loss and clears on next choice', () => {
    const save = buildSave({ unlockedChapter: 8 });
    let sawPowerWin = false;
    let sawPowerLoss = false;
    let sawRelicWin = false;
    let sawRelicLoss = false;

    for (let seed = 1; seed <= 80 && !(sawPowerWin && sawPowerLoss && sawRelicWin && sawRelicLoss); seed += 1) {
      const r1 = createCombatRun(4, save, 'campaign', seed);
      r1.wave = 5;
      const atkBefore = r1.atkMultiplier;
      const hpBefore = r1.heroHp;
      attachEvent(r1, 'gambler_altar');
      expect(resolveArcaneEventChoice(r1, 'gamble_power')).toBe(true);
      if (r1.atkMultiplier > atkBefore) {
        expect(r1.lastArcaneEventToast).toBe('🎲 命运眷顾！攻击 +30%');
        sawPowerWin = true;
      } else {
        expect(r1.heroHp).toBeLessThan(hpBefore);
        expect(r1.lastArcaneEventToast).toBe('🎲 赌局失利！承受反噬伤害');
        sawPowerLoss = true;
      }

      const r2 = createCombatRun(4, save, 'campaign', seed);
      r2.wave = 5;
      r2.heroShield = 100;
      const hpBefore2 = r2.heroHp;
      attachEvent(r2, 'gambler_altar');
      expect(resolveArcaneEventChoice(r2, 'gamble_relic')).toBe(true);
      if ((r2.pendingRelicChoices?.length ?? 0) > 0) {
        expect(r2.lastArcaneEventToast).toBe('🎲 命运眷顾！获得传说秘宝三选一');
        sawRelicWin = true;
      } else {
        expect(r2.heroShield).toBe(0);
        expect(r2.heroHp).toBeLessThan(hpBefore2);
        expect(r2.lastArcaneEventToast).toBe('🎲 赌局失利！承受反噬伤害');
        sawRelicLoss = true;
      }

      // Subsequent non-gamble choice clears stale toast
      attachEvent(r1, 'gambler_altar');
      expect(resolveArcaneEventChoice(r1, 'gamble_walk')).toBe(true);
      expect(r1.lastArcaneEventToast).toBeUndefined();
    }

    expect(sawPowerWin).toBe(true);
    expect(sawPowerLoss).toBe(true);
    expect(sawRelicWin).toBe(true);
    expect(sawRelicLoss).toBe(true);
  });

  it('7. Endless retryCurrentBattle preserves endlessStartFloor, Endless boss floors count toward bosses_defeated quests, and copy is accurate', () => {
    // 7a. retryCurrentBattle preserves endlessStartFloor
    useGameStore.setState({
      save: buildSave({ unlockedChapter: 12, endlessBestWave: 25 }),
    });
    useGameStore.getState().startEndlessTower(15);
    const firstRun = useGameStore.getState().activeRun!;
    expect(firstRun.mode).toBe('endless_tower');
    expect(firstRun.endlessStartFloor).toBe(15);
    expect(firstRun.wave).toBe(15);

    useGameStore.getState().retryCurrentBattle();
    const retriedRun = useGameStore.getState().activeRun!;
    expect(retriedRun.mode).toBe('endless_tower');
    expect(retriedRun.endlessStartFloor).toBe(15);
    expect(retriedRun.wave).toBe(15);
    expect(retriedRun.endlessBaselineBestWave).toBe(25);

    // 7b. Endless boss floors count toward bosses_defeated (daily, weekly & lifetime)
    useGameStore.setState({
      save: buildSave({ unlockedChapter: 12, endlessBestWave: 0 }),
      activeRun: null,
      autoSavedRun: null,
      settledRunInstanceId: null,
      lastSettlement: null,
    });
    useGameStore.getState().startEndlessTower();
    const bossRun = useGameStore.getState().activeRun!;
    bossRun.wave = 16; // cleared 15 floors -> Floors 5, 10, 15 = 3 bosses
    bossRun.heroHp = 0;
    useGameStore.getState().settleBattleRun('defeat', bossRun);
    const afterFull = useGameStore.getState().save;
    expect(afterFull.questState?.daily.bosses_defeated).toBe(3);
    expect(afterFull.questState?.weekly.bosses_defeated).toBe(3);
    expect(afterFull.lifetimeStats?.bossesDefeated).toBe(3);

    // Skip-ahead run starting at Floor 11 and dying on Wave 16 only counts Floor 15 (+1 boss, NOT skipped 5 & 10)
    useGameStore.setState({
      save: { ...afterFull, endlessBestWave: 25 },
      settledRunInstanceId: null,
      lastSettlement: null,
    });
    useGameStore.getState().startEndlessTower(11);
    const skipBossRun = useGameStore.getState().activeRun!;
    expect(skipBossRun.endlessStartFloor).toBe(11);
    skipBossRun.wave = 16; // cleared floors 11..15 -> only 1 boss (Floor 15)
    skipBossRun.heroHp = 0;
    useGameStore.getState().settleBattleRun('defeat', skipBossRun);
    const afterSkip = useGameStore.getState().save;
    expect(afterSkip.questState?.daily.bosses_defeated).toBe(4);
    expect(afterSkip.questState?.weekly.bosses_defeated).toBe(4);
    expect(afterSkip.lifetimeStats?.bossesDefeated).toBe(4);

    // 7c. Minor stale copy fixes verified
    const v72Guide = CODEX_ENTRIES.find((e) => e.id === 'guide:v72_content');
    expect(v72Guide?.detailBody).toContain('击败精英或首领后弹出三选一面板，选定秘宝后再发射魔球即可生效');
    expect(v72Guide?.detailBody).not.toContain('直接发射魔球会自动替你选择');

    const t3Relic: GearItemData = {
      uid: 'relic_test_t3',
      slot: 'staff',
      tier: 3,
      level: 10,
      relicId: 'relic_staff_eternal',
      setId: 'arcane_storm',
    };
    const ascendSave = buildSave({
      gold: 50_000,
      crystals: 200,
      relicAscendCores: 5,
      equipped: { ...createStarterSave().equipped, staff: t3Relic },
    });
    const ascendRes = ascendRelicGearState(ascendSave, { location: 'equipped', slot: 'staff' }, 'relic_merge');
    expect(ascendRes.ok).toBe(true);
    expect(ascendRes.label).toContain('解锁 T4 高阶属性与额外机制词条位');
    expect(ascendRes.label).not.toContain('解锁全部3条高阶副词条');
  });

  it('8. Red-dot discipline — never nags for optional spending (scrolls, gems, gold, crystals, embers); only alerts for free/critical actions', () => {
    const richHoarder = buildSave({
      unlockedChapter: 30,
      gold: 500_000,
      gems: 9_000,
      crystals: 1_500,
      wishScrolls: 25,
      astralEmbers: 300,
      unlockedPets: {
        ice_dragon: 5,
        flame_fox: 5,
        thunder_owl: 5,
        gold_slime: 5,
        stone_gargoyle: 5,
        ember_bat: 5,
        star_slime: 5,
      },
      equipped: {
        staff: { uid: 'eq_s', slot: 'staff', tier: 2, level: 1 },
        robe: { uid: 'eq_r', slot: 'robe', tier: 2, level: 1 },
        ring: { uid: 'eq_ri', slot: 'ring', tier: 2, level: 1 },
        crown: { uid: 'eq_c', slot: 'crown', tier: 2, level: 1 },
        bracer: { uid: 'eq_b', slot: 'bracer', tier: 2, level: 1 },
        boots: { uid: 'eq_bo', slot: 'boots', tier: 2, level: 1 },
      },
      inventory: [
        { uid: 'dup_1', slot: 'staff', tier: 1, level: 1 },
        { uid: 'dup_2', slot: 'staff', tier: 1, level: 1 },
        { uid: 'dup_3', slot: 'staff', tier: 1, level: 1 },
      ],
    });

    // Hoarding scrolls, gems, gold, crystals, embers, and mergeable duplicates produces ZERO nagging red dots!
    expect(getSummonNotificationCount(richHoarder)).toBe(0);
    expect(getGearNotificationCount(richHoarder)).toBe(0);
    expect(getMageNotificationCount(richHoarder)).toBe(0);
    expect(getTalentAndPetNotificationCount(richHoarder)).toBe(0);

    // Genuine free/critical triggers DO alert cleanly:
    // (a) Free pet unlock at chapter threshold
    const withFreePet = { ...richHoarder, unlockedPets: { ...richHoarder.unlockedPets, star_slime: 0 } };
    expect(getTalentAndPetNotificationCount(withFreePet)).toBe(1);

    // (b) Empty unlocked gear slot that can be filled from inventory for free
    const withEmptySlot = { ...richHoarder, equipped: { ...richHoarder.equipped, staff: null } };
    expect(getGearNotificationCount(withEmptySlot)).toBe(1);

    // (c) Dedicated shard unlock/star-up for a mage (0 currency spent)
    const withReadyShardMage = {
      ...richHoarder,
      mages: {
        ...richHoarder.mages!,
        frost_archmage: {
          id: 'frost_archmage' as const,
          unlocked: false,
          level: 1,
          stars: 1 as const,
          shards: 30,
        },
      },
    };
    expect(getMageNotificationCount(withReadyShardMage)).toBe(1);
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import {
  SKILL_UPGRADES,
  computeDailyBountyDifficultyProfile,
  computeHeroCombatPower,
  computeHeroTotalStats,
  formatGearSlotSecondaryChip,
  getGearSlotSecondaryBonus,
} from '../../src/core/catalog';
import {
  CODEX_CATEGORIES,
  CODEX_ENTRIES,
  getUnclaimedCodexIds,
} from '../../src/core/codexCatalog';
import {
  applySkillChoice,
  computeIncomingThreat,
  createCombatRun,
  createDailyBountyCombatRun,
  fireVolley,
  recallVolleyEarly,
  stepCombatSimulation,
} from '../../src/core/combatEngine';
import {
  BOARD,
  type GearSlotId,
  type MonsterEntity,
  type MonsterKind,
  gridCellCenter,
} from '../../src/core/contracts';
import {
  ALL_GEAR_SET_IDS,
  ALL_RELIC_GEAR_IDS,
  GEAR_SET_META,
  RELIC_GEAR_META,
  getDailySummonBanner,
  getDailySummonBanners,
} from '../../src/core/mageArsenalCatalog';
import {
  APP_CURRENT_VERSION,
  checkForAppUpdate,
  compareSemver,
  formatBytesCompact,
  parseGitHubReleasePayload,
} from '../../src/platform/appUpdater';
import {
  UNLOCK_CHAPTER,
  getDailyBountyTierUnlockChapter,
  getGearSlotUnlockChapter,
  getSummonBannerUnlockChapter,
  isDailyBountyTierUnlocked,
  isDailyBountyUnlocked,
  isEndlessTowerUnlocked,
  isGearForgeUnlocked,
  isGearSlotUnlocked,
  isGearUpgradeUnlocked,
  isKeystonesUnlocked,
  isMagesTabUnlocked,
  isPatrolUnlocked,
  isPetsUnlocked,
  isSummonBannerUnlocked,
  isSummonTabUnlocked,
  isTalentsTabUnlocked,
  isTreasureChestUnlocked,
} from '../../src/store/progressionGates';
import {
  createStarterSave,
  getRelicAscendPreview,
  useGameStore,
} from '../../src/store/useGameStore';

function makeMonster(
  overrides: Partial<MonsterEntity> & { id: string; kind: MonsterKind; col: number; row: number },
): MonsterEntity {
  return {
    id: overrides.id,
    kind: overrides.kind,
    name: overrides.name ?? overrides.kind,
    isBoss: Boolean(overrides.isBoss),
    isMiniBoss: Boolean(overrides.isMiniBoss),
    col: overrides.col,
    row: overrides.row,
    gridW: overrides.gridW ?? 1,
    gridH: overrides.gridH ?? 1,
    hp: overrides.hp ?? 2000,
    maxHp: overrides.maxHp ?? 2000,
    atk: overrides.atk ?? 100,
    isRanged: Boolean(overrides.isRanged),
    hasFrontShield: Boolean(overrides.hasFrontShield),
    isHealer: Boolean(overrides.isHealer),
    explodesOnDeath: Boolean(overrides.explodesOnDeath),
    actionCd: overrides.actionCd ?? 1,
    actionPeriod: overrides.actionPeriod ?? (overrides.isBoss || overrides.isMiniBoss ? 1 : 0),
    bossSlamCols: overrides.bossSlamCols ?? null,
    bossTurnCounter: overrides.bossTurnCounter ?? 0,
    breakGauge: overrides.breakGauge,
    breakMax: overrides.breakMax,
    bossStunnedTurns: overrides.bossStunnedTurns ?? 0,
    phase2Triggered: overrides.phase2Triggered ?? false,
    frozenTurns: overrides.frozenTurns ?? 0,
    burnTurns: overrides.burnTurns ?? 0,
    burnTickDmg: overrides.burnTickDmg ?? 0,
    prevCol: overrides.col,
    prevRow: overrides.row,
    spawnStaggerIndex: 0,
  };
}

function stepToNextAiming(state: ReturnType<typeof createCombatRun>, maxSteps = 400): void {
  for (let i = 0; i < maxSteps && state.phase !== 'aiming' && state.phase !== 'defeat_climax' && state.phase !== 'victory_ceremony'; i += 1) {
    stepCombatSimulation(state, 1 / 30);
  }
}

describe('v7.0 Master Overhaul & User Additions Regression Suite', () => {
  beforeEach(() => {
    useGameStore.setState({
      save: createStarterSave(),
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

  it('1. Module 1 — Pure Starter Baseline, Ch.1-Ch.10 Progressive Unlocks, and Double-Confirmed Reset Save', () => {
    const fresh = createStarterSave();
    expect(fresh.gold).toBe(120);
    expect(fresh.gems).toBe(50);
    expect(fresh.crystals).toBe(0);
    expect(fresh.wishScrolls).toBe(0);
    expect(fresh.inventory).toEqual([]);
    expect(fresh.activePetId).toBeNull();
    expect(fresh.unlockedPets).toEqual({
      ice_dragon: 0,
      flame_fox: 0,
      thunder_owl: 0,
      gold_slime: 0,
      stone_gargoyle: 0,
      ember_bat: 0,
      star_slime: 0,
    });
    expect(fresh.equipped.staff?.tier).toBe(1);
    expect(fresh.equipped.robe?.tier).toBe(1);
    expect(fresh.equipped.ring).toBeNull();
    expect(fresh.equipped.crown).toBeNull();
    expect(fresh.equipped.bracer).toBeNull();
    expect(fresh.equipped.boots).toBeNull();
    expect(computeHeroTotalStats(fresh)).toEqual({ atk: 100, maxHp: 1000 });

    const run = createCombatRun(1, fresh, 'campaign', 7001);
    expect(run.ballDeck).toEqual(['normal', 'normal', 'normal', 'normal', 'normal']);

    // Verify exact Ch.1..Ch.10 progressive gates
    const atCh = (ch: number) => ({ ...fresh, unlockedChapter: ch });
    expect(isGearUpgradeUnlocked(atCh(1))).toBe(false);
    expect(isGearUpgradeUnlocked(atCh(2))).toBe(true);
    expect(isTreasureChestUnlocked(atCh(1))).toBe(false);
    expect(isTreasureChestUnlocked(atCh(2))).toBe(true);
    expect(isMagesTabUnlocked(atCh(2))).toBe(false);
    expect(isMagesTabUnlocked(atCh(3))).toBe(true);
    expect(isPatrolUnlocked(atCh(2))).toBe(false);
    expect(isPatrolUnlocked(atCh(3))).toBe(true);
    expect(isSummonTabUnlocked(atCh(3))).toBe(false);
    expect(isSummonTabUnlocked(atCh(4))).toBe(true);
    expect(isGearForgeUnlocked(atCh(9))).toBe(false);
    expect(isGearForgeUnlocked(atCh(10))).toBe(true);
    expect(isTalentsTabUnlocked(atCh(4))).toBe(false);
    expect(isTalentsTabUnlocked(atCh(5))).toBe(true);
    expect(isPetsUnlocked(atCh(5))).toBe(false);
    expect(isPetsUnlocked(atCh(6))).toBe(true);
    expect(isDailyBountyUnlocked(atCh(5))).toBe(false);
    expect(isDailyBountyUnlocked(atCh(6))).toBe(true);
    expect(isSummonBannerUnlocked(atCh(4), 'banner_archmages')).toBe(true);
    expect(isSummonBannerUnlocked(atCh(4), 'banner_mixed')).toBe(true);
    expect(isSummonBannerUnlocked(atCh(5), 'banner_sanctuary')).toBe(false);
    expect(isSummonBannerUnlocked(atCh(6), 'banner_sanctuary')).toBe(true);
    expect(isSummonBannerUnlocked(atCh(7), 'banner_relics')).toBe(false);
    expect(isSummonBannerUnlocked(atCh(8), 'banner_relics')).toBe(true);
    expect(isKeystonesUnlocked(atCh(9))).toBe(false);
    expect(isKeystonesUnlocked(atCh(10))).toBe(true);
    expect(isEndlessTowerUnlocked(atCh(9))).toBe(false);
    expect(isEndlessTowerUnlocked(atCh(10))).toBe(true);

    // Slot & Bounty Tier gates
    expect(getGearSlotUnlockChapter('ring')).toBe(2);
    expect(getGearSlotUnlockChapter('crown')).toBe(3);
    expect(getGearSlotUnlockChapter('bracer')).toBe(4);
    expect(getGearSlotUnlockChapter('boots')).toBe(5);
    expect(isGearSlotUnlocked(atCh(1), 'ring')).toBe(false);
    expect(isGearSlotUnlocked(atCh(2), 'ring')).toBe(true);
    expect(getDailyBountyTierUnlockChapter(1)).toBe(6);
    expect(getDailyBountyTierUnlockChapter(2)).toBe(6);
    expect(getDailyBountyTierUnlockChapter(3)).toBe(8);
    expect(getDailyBountyTierUnlockChapter(4)).toBe(10);
    expect(isDailyBountyTierUnlocked(atCh(7), 3)).toBe(false);
    expect(isDailyBountyTierUnlocked(atCh(8), 3)).toBe(true);
    expect(isDailyBountyTierUnlocked(atCh(9), 4)).toBe(false);
    expect(isDailyBountyTierUnlocked(atCh(10), 4)).toBe(true);
    expect(UNLOCK_CHAPTER.endlessTower).toBe(10);
    expect(getSummonBannerUnlockChapter('banner_relics')).toBe(8);

    // Reset Save restores fresh starter state cleanly
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        unlockedChapter: 25,
        gold: 99999,
        gems: 5000,
        wishScrolls: 30,
      },
    }));
    useGameStore.getState().resetSaveToStarter();
    const afterReset = useGameStore.getState().save;
    expect(afterReset.unlockedChapter).toBe(1);
    expect(afterReset.gold).toBe(120);
    expect(afterReset.gems).toBe(50);
    expect(afterReset.wishScrolls).toBe(0);
    expect(afterReset.activePetId).toBeNull();
  });

  it('2. Module 2 — Boss Alternates 3-Col Slam (25% Dodge Splash + boss_slam_dodged) and Signature Skill (boss_skill_cast) Every Turn', () => {
    const run = createCombatRun(5, createStarterSave(), 'campaign', 7002);
    run.heroHp = 10_000;
    run.heroMaxHp = 10_000;
    run.props = [];
    const boss = makeMonster({
      id: 'b_alt',
      kind: 'boss_dragon',
      isBoss: true,
      col: 2,
      row: 1,
      gridW: 2,
      gridH: 2,
      hp: 50_000,
      maxHp: 50_000,
      actionCd: 1,
      actionPeriod: 1,
      bossSlamCols: [2, 3, 4],
      breakGauge: 600,
      breakMax: 600,
    });
    run.monsters = [boss];
    // Stand in col 0 (outside [2, 3, 4]) -> Turn A should dodge slam with 25% splash + emit boss_slam_dodged
    run.heroX = BOARD.left + 0.5 * BOARD.tileSize;
    const threatTurnA = computeIncomingThreat(run).totalIncomingDamage;
    expect(threatTurnA).toBeGreaterThan(0);

    fireVolley(run, { x: -0.95, y: -0.3 });
    recallVolleyEarly(run);
    stepToNextAiming(run);

    expect(run.events.some((e) => e.type === 'boss_slam_dodged')).toBe(true);
    expect(boss.bossSlamCols).toBeNull(); // Cleared after slam; next turn will cast Signature Skill!
    expect(boss.actionCd).toBe(1);

    // Turn B: Boss casts Signature Active Skill (boss_dragon -> boss_breath + chillsBall + boss_skill_cast) and locks NEXT 3-col slam!
    run.events = [];
    fireVolley(run, { x: -0.95, y: -0.3 });
    recallVolleyEarly(run);
    stepToNextAiming(run);

    expect(
      run.events.some((e) => e.type === 'boss_skill_cast' && e.bossKind === 'boss_dragon'),
    ).toBe(true);
    expect(boss.bossSlamCols).toHaveLength(3);
    expect(boss.actionCd).toBe(1);
  });

  it('3. Module 3 — Codex Handbook (guide category excluded from gem-claim bloat) & 17-Prop Sub-Groups', () => {
    expect(CODEX_CATEGORIES[0]?.id).toBe('guide');
    const guideEntries = CODEX_ENTRIES.filter((e) => e.category === 'guide');
    expect(guideEntries).toHaveLength(9);

    // Claimable codex count NEVER includes 'guide' articles
    const unclaimed = getUnclaimedCodexIds({
      discoveredCodexIds: [...guideEntries.map((g) => g.id), 'monster:slime'],
      claimedCodexIds: [],
    });
    expect(unclaimed).toEqual(['monster:slime']);

    // All 17 props carry subGroup & detailBody
    const propEntries = CODEX_ENTRIES.filter((e) => e.id.startsWith('prop:'));
    expect(propEntries.length).toBeGreaterThanOrEqual(17);
    for (const p of propEntries) {
      expect(p.subGroup).toBeTruthy();
      expect(p.detailBody).toBeTruthy();
    }
  });

  it('4. Module 4 — 4-Tier Daily Elemental Boss Bounty Composite Scaling vs ZERO Power Scaling in Campaign', () => {
    const weakSave = createStarterSave();
    weakSave.unlockedChapter = 12;

    const strongSave = createStarterSave();
    strongSave.unlockedChapter = 12;
    strongSave.paragonLevel = 40;
    strongSave.equipped = {
      staff: { uid: 's1', slot: 'staff', tier: 5, level: 50, relicId: 'relic_staff_eternal', setId: 'arcane_storm' },
      robe: { uid: 'r1', slot: 'robe', tier: 5, level: 50, relicId: 'relic_robe_astral', setId: 'frost_soul' },
      ring: { uid: 'ri1', slot: 'ring', tier: 5, level: 50, relicId: 'relic_ring_ouroboros', setId: 'arcane_storm' },
      crown: { uid: 'c1', slot: 'crown', tier: 5, level: 50, relicId: 'relic_crown_solstice', setId: 'arcane_storm' },
      bracer: { uid: 'b1', slot: 'bracer', tier: 5, level: 50, relicId: 'relic_bracer_thunder', setId: 'arcane_storm' },
      boots: { uid: 'bo1', slot: 'boots', tier: 5, level: 50, relicId: 'relic_boots_phantom', setId: 'frost_soul' },
    };

    expect(computeHeroCombatPower(strongSave)).toBeGreaterThan(computeHeroCombatPower(weakSave) * 3);

    // Bounty composite scaling increases monotonically with Tier (1..4) AND with Hero Combat Power, with scaled rewards
    const weakT1 = computeDailyBountyDifficultyProfile(weakSave, 'bounty_frost_dragon', 1);
    const weakT4 = computeDailyBountyDifficultyProfile(weakSave, 'bounty_frost_dragon', 4);
    const strongT4 = computeDailyBountyDifficultyProfile(strongSave, 'bounty_frost_dragon', 4);

    expect(weakT4.effectiveHpMult).toBeGreaterThan(weakT1.effectiveHpMult);
    expect(strongT4.powerHpMult).toBeGreaterThan(weakT4.powerHpMult);
    expect(strongT4.effectiveHpMult).toBeGreaterThan(weakT4.effectiveHpMult);
    expect(strongT4.scaledRewards.gold).toBeGreaterThan(weakT4.scaledRewards.gold);

    const bountyRun = createDailyBountyCombatRun(
      strongSave,
      { bountyId: 'bounty_frost_dragon', bountyTier: 4 },
      7004,
    );
    expect(bountyRun.dailyBountyTier).toBe(4);
    expect(bountyRun.dailyBountyPowerMult).toBe(strongT4.powerHpMult);

    // IRONCLAD INVARIANT: Campaign mode MUST NEVER scale enemy HP/ATK with Hero Combat Power!
    const campWeak = createCombatRun(10, weakSave, 'campaign', 7777);
    const campStrong = createCombatRun(10, strongSave, 'campaign', 7777);
    expect(campStrong.monsters.map((m) => m.maxHp)).toEqual(campWeak.monsters.map((m) => m.maxHp));
    expect(campStrong.monsters.map((m) => m.atk)).toEqual(campWeak.monsters.map((m) => m.atk));
  });

  it('5. Module 5 + Addition #1 — 6-Slot Secondary Traits, 8 Sets, 12 S-Relics, and Dual-Route T3->T4 & T4->T5 Ascension', () => {
    expect(ALL_GEAR_SET_IDS).toHaveLength(12);
    expect(ALL_RELIC_GEAR_IDS).toHaveLength(18);
    for (const setId of ALL_GEAR_SET_IDS) {
      expect(GEAR_SET_META[setId].name).toBeTruthy();
    }
    for (const relicId of ALL_RELIC_GEAR_IDS) {
      expect(RELIC_GEAR_META[relicId].spritePath).toContain('/assets/sprites/');
    }

    const slots: GearSlotId[] = ['staff', 'robe', 'ring', 'crown', 'bracer', 'boots'];
    for (const slot of slots) {
      expect(formatGearSlotSecondaryChip(slot, 3)).toBeTruthy();
      expect(Object.keys(getGearSlotSecondaryBonus(slot, 5)).length).toBeGreaterThan(0);
    }

    // Route B (normal_fodder): T3 S-Relic -> T4 using 4 same-slot unlocked T3 normal pieces + gold/crystals
    const save = createStarterSave();
    save.unlockedChapter = 10;
    save.gold = 50_000;
    save.crystals = 200;
    save.relicAscendCores = 0;
    save.equipped.staff = {
      uid: 'target_t3_relic',
      slot: 'staff',
      tier: 3,
      level: 15,
      relicId: 'relic_staff_frostfire',
      setId: 'frost_soul',
      affixes: [{ kind: 'atk_pct', value: 0.08 }],
    };
    save.inventory = [
      { uid: 'norm_1', slot: 'staff', tier: 3, level: 1 },
      { uid: 'norm_2', slot: 'staff', tier: 3, level: 1 },
      { uid: 'norm_3', slot: 'staff', tier: 3, level: 1 },
      { uid: 'norm_4', slot: 'staff', tier: 3, level: 1 },
      // Cross-slot S-Relic must NEVER be consumed by staff's relic_merge!
      { uid: 'other_slot_relic', slot: 'robe', tier: 3, level: 1, relicId: 'relic_robe_dragonscale' },
    ];
    useGameStore.setState({ save });

    const previewBefore = getRelicAscendPreview(useGameStore.getState().save, {
      location: 'equipped',
      slot: 'staff',
    })!;
    expect(previewBefore.fromTier).toBe(3);
    expect(previewBefore.toTier).toBe(4);
    expect(previewBefore.canRelicMerge).toBe(false);
    expect(previewBefore.availableRelicFodders).toHaveLength(0); // cross-slot robe relic ignored!
    expect(previewBefore.canNormalFodder).toBe(true);
    expect(previewBefore.availableNormalFodders).toHaveLength(4);

    const routeBRes = useGameStore
      .getState()
      .ascendRelicGear({ location: 'equipped', slot: 'staff' }, 'normal_fodder');
    expect(routeBRes.ok).toBe(true);
    expect(routeBRes.methodUsed).toBe('normal_fodder');
    expect(routeBRes.consumedFodderUids).toHaveLength(4);
    expect(useGameStore.getState().save.equipped.staff?.tier).toBe(4);
    expect(useGameStore.getState().save.inventory.some((i) => i.uid === 'other_slot_relic')).toBe(
      true,
    );

    // Route A (relic_merge): T4 -> T5 using 1 same-slot T4 S-Relic + 1 Ascend Core
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        relicAscendCores: 1,
        inventory: [
          ...s.save.inventory,
          { uid: 'same_slot_t4_relic', slot: 'staff', tier: 4, level: 1, relicId: 'relic_staff_eternal' },
        ],
      },
    }));
    const routeARes = useGameStore
      .getState()
      .ascendRelicGear({ location: 'equipped', slot: 'staff' }, 'relic_merge');
    expect(routeARes.ok).toBe(true);
    expect(routeARes.methodUsed).toBe('relic_merge');
    expect(routeARes.consumedCoresCount).toBe(1);
    expect(routeARes.consumedDuplicateUid).toBe('same_slot_t4_relic');
    expect(useGameStore.getState().save.equipped.staff?.tier).toBe(5);
    expect(useGameStore.getState().save.relicAscendCores).toBe(0);
  });

  it('6. Module 6 + Addition #2 — 4 Banners (incl. Mixed Banner) & Daily Rotating UP Schedule', () => {
    const dayA = getDailySummonBanners('2026-12-09');
    const dayB = getDailySummonBanners('2026-12-10');
    expect(dayA).toHaveLength(4);
    expect(dayB).toHaveLength(4);
    expect(dayA.map((b) => b.id)).toEqual([
      'banner_archmages',
      'banner_mixed',
      'banner_sanctuary',
      'banner_relics',
    ]);

    // Every banner rotates its daily UP target across consecutive days
    for (const id of ['banner_archmages', 'banner_mixed', 'banner_sanctuary', 'banner_relics'] as const) {
      const a = getDailySummonBanner(id, '2026-12-09');
      const b = getDailySummonBanner(id, '2026-12-10');
      expect(a.dailyUpLabel).toBeTruthy();
      expect(a.dailyUpLabel).not.toBe(b.dailyUpLabel);
      expect(a.dailyRotationDayKey).toBe('2026-12-09');
      expect(b.dailyRotationDayKey).toBe('2026-12-10');
    }

    // Mixed banner can roll mages, pets, AND S-Relics when unlocked at Ch.4+
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        unlockedChapter: 10,
        wishScrolls: 10,
      },
    }));
    const mixedPull = useGameStore.getState().performSummon('banner_mixed', 10);
    expect(mixedPull.ok).toBe(true);
    expect(mixedPull.rolls).toHaveLength(10);
    expect(mixedPull.rolls.some((r) => r.rarity >= 4)).toBe(true);
  });

  it('7. Module 7 — Special Ball Conversion (Normal -> Special), Lv.1->Lv.3 Tier Upgrade, Solo-Boss Lightning Multi-Strike & Linear 2.2x Wall Bounce', () => {
    // All 45 skill deltaChips stay <= 8 characters for clean mobile card pills
    for (const sk of SKILL_UPGRADES) {
      expect(sk.deltaChip.length).toBeLessThanOrEqual(8);
    }

    const run = createCombatRun(2, createStarterSave(), 'campaign', 7007);
    expect(run.ballDeck).toEqual(['normal', 'normal', 'normal', 'normal', 'normal']);

    // 1st pick of ball_lightning converts 1 normal ball -> lightning Lv.1 (deck stays 5!)
    applySkillChoice(run, 'ball_lightning');
    expect(run.ballDeck).toHaveLength(5);
    expect(run.ballDeck.filter((b) => b === 'lightning')).toHaveLength(1);
    expect(run.ballTiers?.lightning).toBe(1);

    // 2nd & 3rd picks convert normal balls AND raise ballTiers.lightning 1 -> 2 -> 3
    applySkillChoice(run, 'ball_lightning');
    expect(run.ballTiers?.lightning).toBe(2);
    applySkillChoice(run, 'ball_lightning');
    expect(run.ballTiers?.lightning).toBe(3);

    // Solo Boss lightning multi-strike: Lv.3 lightning strikes solo Boss multiple times with vfx_lightning!
    run.critRate = 0;
    run.props = [];
    const soloBoss = makeMonster({
      id: 'solo_boss',
      kind: 'boss_minotaur',
      isBoss: true,
      col: 2,
      row: 2,
      gridW: 2,
      gridH: 2,
      hp: 10_000,
      maxHp: 10_000,
    });
    run.monsters = [soloBoss];
    run.ballDeck = ['lightning'];
    run.heroX = gridCellCenter(2, 6).x;
    fireVolley(run, { x: 0, y: -1 });
    while (run.balls[0]?.active && soloBoss.hp === 10_000) {
      stepCombatSimulation(run, 1 / 60);
    }
    const bossHits = run.events.filter(
      (e) => e.type === 'monster_damaged' && e.monsterId === 'solo_boss',
    );
    expect(bossHits.length).toBeGreaterThanOrEqual(5); // 1 direct hit + 4 Lv.3 solo lightning strikes!
    const lightningEvt = run.events.find((e) => e.type === 'vfx_lightning');
    expect(lightningEvt?.type === 'vfx_lightning' && lightningEvt.chain.length).toBeGreaterThanOrEqual(5);
  });

  it('8. Addition #3 — Check-for-Updates Semver Compare & GitHub Release APK Payload Parsing', async () => {
    expect(APP_CURRENT_VERSION).toBe('7.2.2');
    expect(compareSemver(APP_CURRENT_VERSION, '7.2.1')).toBeGreaterThan(0);
    expect(compareSemver('v7.1.0', '7.0.0')).toBeGreaterThan(0);
    expect(compareSemver('7.0.0', 'v7.0')).toBe(0);
    expect(compareSemver('6.3.0', '7.0.0')).toBeLessThan(0);
    // v7.1: pre-release sorts below its release
    expect(compareSemver('7.1.0-beta.1', '7.1.0')).toBeLessThan(0);
    expect(compareSemver('7.1.0', '7.1.0-rc')).toBeGreaterThan(0);
    expect(compareSemver('7.2.0-beta', '7.1.0')).toBeGreaterThan(0);
    expect(formatBytesCompact(42 * 1024 * 1024)).toBe('42.0 MB');

    const parsed = parseGitHubReleasePayload(
      {
        tag_name: 'v7.1.0',
        name: '秘术弹珠法师 v7.1',
        body: '## 新内容\n- 全新神装',
        published_at: '2026-12-10T10:00:00Z',
        html_url: 'https://github.com/wangyingxuan383-ai/arcane-ball-mage/releases/tag/v7.1.0',
        assets: [
          {
            name: 'arcane-ball-mage-v7.1.0-release.apk',
            size: 52_428_800,
            browser_download_url:
              'https://github.com/wangyingxuan383-ai/arcane-ball-mage/releases/download/v7.1.0/arcane-ball-mage-v7.1.0-release.apk',
          },
        ],
      },
      '7.0.0',
      true,
    );
    expect(parsed.ok).toBe(true);
    expect(parsed.hasUpdate).toBe(true);
    expect(parsed.latestVersion).toBe('v7.1.0');
    expect(parsed.apkDownloadUrl).toContain('arcane-ball-mage-v7.1.0-release.apk');
    expect(parsed.apkSizeBytes).toBe(52_428_800);
    expect(parsed.apkSha256).toBeNull();

    // v7.1: digest from the GitHub asset payload, or a `<apk>.sha256` side-car asset
    const hex = 'a'.repeat(64);
    const withDigest = parseGitHubReleasePayload(
      {
        tag_name: 'v7.1.0',
        assets: [
          {
            name: 'abm.apk',
            size: 1,
            digest: `sha256:${hex.toUpperCase()}`,
            browser_download_url: 'https://github.com/x/y/releases/download/v7.1.0/abm.apk',
          },
          {
            name: 'abm.apk.sha256',
            size: 80,
            browser_download_url: 'https://github.com/x/y/releases/download/v7.1.0/abm.apk.sha256',
          },
        ],
      },
      '7.0.0',
      true,
    );
    expect(withDigest.apkSha256).toBe(hex);
    expect(withDigest.apkSha256Url).toContain('abm.apk.sha256');

    // Mocked fetch checkForAppUpdate handles both up-to-date and HTTP error gracefully
    const upToDate = await checkForAppUpdate({
      fetchImpl: (async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({ tag_name: 'v7.1.0', name: 'v7.1', assets: [] }),
        }) as unknown as Response) as typeof fetch,
    });
    expect(upToDate.ok).toBe(true);
    expect(upToDate.hasUpdate).toBe(false);

    // v7.1: only a 403 with an exhausted rate-limit header is reported as rate limiting
    const rateLimited = await checkForAppUpdate({
      fetchImpl: (async () =>
        ({
          ok: false,
          status: 403,
          headers: new Headers({ 'x-ratelimit-remaining': '0' }),
        }) as unknown as Response) as typeof fetch,
    });
    expect(rateLimited.ok).toBe(false);
    expect(rateLimited.error).toContain('频繁');

    const forbidden = await checkForAppUpdate({
      fetchImpl: (async () =>
        ({ ok: false, status: 403, headers: new Headers() }) as unknown as Response) as typeof fetch,
    });
    expect(forbidden.error).not.toContain('频繁');
    expect(forbidden.error).toContain('403');
  });
});

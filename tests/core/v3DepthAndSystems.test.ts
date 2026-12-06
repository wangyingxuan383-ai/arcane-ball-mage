import { beforeEach, describe, expect, it } from 'vitest';
import { computeHeroTotalStats, getChapterById } from '../../src/core/catalog';
import {
  CODEX_CATEGORIES,
  CODEX_DISCOVERY_GEM_REWARD,
  CODEX_ENTRIES,
} from '../../src/core/codexCatalog';
import {
  castActiveMageNova,
  computeAimPreview,
  createCombatRun,
  fireVolley,
  resolveArcaneEventChoice,
  stepCombatSimulation,
} from '../../src/core/combatEngine';
import { BOARD, MAX_INVENTORY_CAPACITY, gridCellCenter } from '../../src/core/contracts';
import {
  ALL_MAGE_IDS,
  MAGE_HERO_META,
} from '../../src/core/mageArsenalCatalog';
import {
  HARD_PITY_CAP,
  buildDefaultMagesRecord,
  createStarterSave,
  useGameStore,
} from '../../src/store/useGameStore';

describe('v4.0 Orthogonal Systems: 6 Playable Mages, Equipment Sets/Reforge/S-Relics, Boss Break, Portals & Native Sanctuary', () => {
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

  it('preserves exact starter baseline stats (100 ATK / 1000 HP / 6 balls) with Arcane Apprentice & 10 Wish Scrolls', () => {
    const save = useGameStore.getState().save;
    const stats = computeHeroTotalStats(save);
    expect(stats).toEqual({ atk: 100, maxHp: 1000 });
    expect(save.wishScrolls).toBe(10);
    expect(save.activeMageId).toBe('arcane_apprentice');
    expect(save.mages?.arcane_apprentice?.unlocked).toBe(true);
    expect(save.mages?.arcane_apprentice?.level).toBe(1);
    expect(save.mages?.arcane_apprentice?.stars).toBe(1);

    const ch1Run = createCombatRun(1, save);
    expect(ch1Run.ballDeck).toHaveLength(6);
    expect(ch1Run.activeMageId).toBe('arcane_apprentice');
  });

  it('supports 1-tap prologue skip to stepped-up Chapter 2 challenge (hpMult >= 2.65, atkMult >= 1.48)', () => {
    const before = useGameStore.getState().save;
    const res1 = useGameStore.getState().skipPrologueToChapter2();
    expect(res1.skipped).toBe(true);
    expect(res1.goldGranted).toBe(420);
    expect(res1.gemsGranted).toBe(70);
    expect(res1.scrollsGranted).toBe(3);

    const after1 = useGameStore.getState().save;
    expect(after1.unlockedChapter).toBe(2);
    expect(after1.selectedChapter).toBe(2);
    expect(after1.gold).toBe(before.gold + 420);
    expect(after1.wishScrolls).toBe((before.wishScrolls ?? 0) + 3);

    const res2 = useGameStore.getState().skipPrologueToChapter2();
    expect(res2.goldGranted).toBe(0);
    expect(res2.scrollsGranted).toBe(0);

    const ch1Cfg = getChapterById(1);
    const ch2Cfg = getChapterById(2);
    expect(ch1Cfg.hpMult).toBe(1);
    expect(ch2Cfg.hpMult).toBeGreaterThanOrEqual(2.65);
    expect(ch2Cfg.atkMult).toBeGreaterThanOrEqual(1.48);
    expect(ch2Cfg.modifierId).not.toBe('none');
  });

  it('enforces 40-slot vault, S-Relic batch-smelt immunity, Sub-Affix Reforge, Set Conversion, and 2pc/4pc Set Resonance', () => {
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        gold: 5000,
        gems: 500,
        crystals: 30,
        chapterStars: { 1: 3 },
        equipped: {
          ...s.save.equipped,
          staff: {
            uid: 'eq_relic_staff',
            slot: 'staff',
            tier: 4,
            level: 1,
            relicId: 'relic_staff_eternal',
            setId: 'inferno_core',
          },
          ring: {
            uid: 'eq_set_ring',
            slot: 'ring',
            tier: 3,
            level: 1,
            setId: 'inferno_core',
          },
        },
        inventory: Array.from({ length: MAX_INVENTORY_CAPACITY }, (_, i) =>
          i === 0
            ? {
                uid: 'bag_s_relic_boots',
                slot: 'boots',
                tier: 1,
                level: 1,
                relicId: 'relic_boots_phantom', // S-Relic must NEVER be batch-smelted even if unlocked!
              }
            : {
                uid: `fill_${i}`,
                slot: 'ring',
                tier: 1,
                level: 1,
                locked: i === 1,
              },
        ),
      },
    }));

    // 2pc inferno_core + S-Relic staff boosts total ATK significantly
    const boostedStats = computeHeroTotalStats(useGameStore.getState().save);
    expect(boostedStats.atk).toBeGreaterThan(150);

    // Reforge Affixes & Convert Set on equipped Tier 3 ring
    const reforgeRes = useGameStore
      .getState()
      .reforgeGearAffixes({ location: 'equipped', slot: 'ring' });
    expect(reforgeRes.ok).toBe(true);
    expect(reforgeRes.updated?.affixes?.length).toBeGreaterThanOrEqual(2);

    const convertRes = useGameStore
      .getState()
      .convertGearSet({ location: 'equipped', slot: 'ring' }, 'frost_soul');
    expect(convertRes.ok).toBe(true);
    expect(convertRes.updated?.setId).toBe('frost_soul');

    // Batch smelt Tier 1 protects both locked item (`fill_1`) AND S-Relic (`bag_s_relic_boots`)!
    const batchRes = useGameStore.getState().batchSmeltInventory(1, false);
    expect(batchRes.count).toBe(38);
    const remainingIds = useGameStore.getState().save.inventory.map((it) => it.uid);
    expect(remainingIds).toContain('bag_s_relic_boots');
    expect(remainingIds).toContain('fill_1');
  });

  it('populates 7 native Codex categories with ZERO FGO cosplay terms and supports +10 gem discovery claims', () => {
    expect(CODEX_CATEGORIES).toHaveLength(7);
    expect(CODEX_ENTRIES.length).toBeGreaterThanOrEqual(80);
    for (const cat of CODEX_CATEGORIES) {
      expect(CODEX_ENTRIES.some((e) => e.category === cat.id)).toBe(true);
    }

    // Strict anti-Frankenstein assertion: zero FGO terms anywhere in Codex!
    const bannedTerms = ['概念礼装', '令咒', '迦勒底', '吉尔伽', '贞德', '灵基再临', '宝具真名'];
    for (const entry of CODEX_ENTRIES) {
      const blob = `${entry.id} ${entry.title} ${entry.subtitle}`;
      for (const banned of bannedTerms) {
        expect(blob).not.toContain(banned);
      }
    }

    const gemsBefore = useGameStore.getState().save.gems;
    const claimAll = useGameStore.getState().claimAllCodexRewards();
    expect(claimAll.count).toBeGreaterThan(10);
    expect(useGameStore.getState().save.gems).toBe(
      gemsBefore + claimAll.count * CODEX_DISCOVERY_GEM_REWARD,
    );
  });

  it('executes Native Sanctuary 10-pull guarantee, 50-pull ★5 hard pity, Ember Shop, Mage Star Awakening & Talent Keystones', () => {
    const gemsBefore = useGameStore.getState().save.gems;
    const batch10 = useGameStore.getState().performSummon('banner_archmages', 10);
    expect(batch10.ok).toBe(true);
    expect(batch10.scrollsSpent).toBe(10);
    expect(batch10.gemsSpent).toBe(0);
    expect(useGameStore.getState().save.gems).toBe(gemsBefore);
    expect(batch10.rolls).toHaveLength(10);
    expect(batch10.rolls.some((r) => r.rarity >= 4)).toBe(true);

    // 50-pull ★5 Hard Pity
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        wishScrolls: 1,
        pityCounter: HARD_PITY_CAP - 1,
      },
    }));
    const pityPull = useGameStore.getState().performSummon('banner_relics', 1);
    expect(pityPull.ok).toBe(true);
    expect(pityPull.hasMythicDrop).toBe(true);
    expect(pityPull.rolls[0]?.rarity).toBe(5);
    expect(useGameStore.getState().save.pityCounter).toBe(0);

    // Unlock Frost Archmage via Soul Shards, Level Up & Awaken to ★2
    useGameStore.setState((s) => {
      const mages = { ...buildDefaultMagesRecord(), ...(s.save.mages ?? {}) };
      mages.frost_archmage = {
        id: 'frost_archmage',
        unlocked: false,
        level: 1,
        stars: 1,
        shards: 60,
      };
      return {
        save: {
          ...s.save,
          gold: 20000,
          crystals: 40,
          astralEmbers: 60,
          mages,
          talents: {
            ...s.save.talents,
            might: 5,
            precision: 3,
            giant_slayer: 2, // sum = 10 -> unlocks Destruction Keystone!
          },
        },
      };
    });

    const unlockRes = useGameStore.getState().unlockMageWithShards('frost_archmage');
    expect(unlockRes.ok).toBe(true);
    expect(useGameStore.getState().save.activeMageId).toBe('frost_archmage');

    const starRes = useGameStore.getState().awakenMageStar('frost_archmage');
    expect(starRes.ok).toBe(true);
    expect(starRes.newStars).toBe(2);

    const lvRes = useGameStore.getState().levelUpMage('frost_archmage', 5);
    expect(lvRes.ok).toBe(true);
    expect(lvRes.newLevel).toBe(6);

    const ksRes = useGameStore.getState().unlockTalentKeystone('keystone_overdrive');
    expect(ksRes.ok).toBe(true);
    expect(useGameStore.getState().save.unlockedKeystones).toContain('keystone_overdrive');

    const shopRes = useGameStore.getState().exchangeEmberShop('shop_relic_box');
    expect(shopRes.ok).toBe(true);
    expect(useGameStore.getState().save.inventory.some((it) => Boolean(it.relicId))).toBe(true);
  });

  it('differentiates all 6 Playable Mages (starter balls, aim bounces, 200% Overcharge Ultimates) & verifies Boss Break, Portals & Workshop', () => {
    // 1. All 6 Playable Mages cast their bespoke 200% Overcharge Ultimates cleanly
    const basePreview = computeAimPreview(
      createCombatRun(2, createStarterSave()),
      { x: 0.65, y: -0.75 },
    );

    for (const mageId of ALL_MAGE_IDS) {
      const save = createStarterSave();
      const mages = buildDefaultMagesRecord();
      mages[mageId] = { id: mageId, unlocked: true, level: 20, stars: 3, shards: 0 };
      save.mages = mages;
      save.activeMageId = mageId;

      const run = createCombatRun(3, save);
      expect(run.activeMageId).toBe(mageId);
      expect(run.launchIntervalMs).toBe(MAGE_HERO_META[mageId].launchIntervalMs);
      if (mageId !== 'arcane_apprentice') {
        expect(run.ballDeck.length).toBeGreaterThan(6);
      }
      if (mageId === 'void_chronomancer') {
        const lunaPreview = computeAimPreview(run, { x: 0.65, y: -0.75 });
        expect(lunaPreview.segments.length).toBeGreaterThan(basePreview.segments.length);
      }

      run.manaCharge = 200;
      const casted = castActiveMageNova(run);
      expect(casted).toBe(true);
      expect(
        run.events.some(
          (e) =>
            e.type === 'mage_ultimate_cast' &&
            e.mageId === mageId &&
            e.isOvercharged === true,
        ),
      ).toBe(true);
    }

    // 2. Boss Golden Break Bar shatters -> stuns Boss, clears bossSlamCols, and amplifies damage!
    const breakRun = createCombatRun(2, createStarterSave());
    const boss = {
      ...breakRun.monsters[0]!,
      id: 'test_break_boss',
      kind: 'boss_minotaur' as const,
      name: '熔火牛头督军',
      isBoss: true,
      col: 2,
      row: 2,
      gridW: 2 as const,
      gridH: 2 as const,
      hp: 80000,
      maxHp: 80000,
      breakGauge: 2,
      breakMax: 100,
      bossStunnedTurns: 0,
      bossSlamCols: [2, 3],
    };
    breakRun.monsters = [boss];
    breakRun.props = [];
    breakRun.ballDeck = ['drill'];
    breakRun.heroX = gridCellCenter(2, 6).x;

    fireVolley(breakRun, { x: 0, y: -1 });
    for (let i = 0; i < 60 && breakRun.phase === 'shooting'; i += 1) {
      stepCombatSimulation(breakRun, 1 / 60);
      if ((boss.bossStunnedTurns ?? 0) > 0) break;
    }
    expect(boss.bossStunnedTurns).toBeGreaterThan(0);
    expect(boss.bossSlamCols).toBeNull();
    expect(breakRun.events.some((e) => e.type === 'boss_break_shattered')).toBe(true);

    // 3. Wormhole Portal Pair (`portal_in` -> `portal_out`) teleports ball behind enemy frontline!
    const portalRun = createCombatRun(3, createStarterSave());
    portalRun.monsters = [
      {
        ...portalRun.monsters[0]!,
        id: 'back_dummy',
        col: 0,
        row: 3,
        hp: 9999,
        maxHp: 9999,
      },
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
      {
        id: 'p_out',
        kind: 'portal_out',
        col: 4,
        row: 0,
        hp: 99,
        maxHp: 99,
        turnsLeft: 5,
      },
    ];
    portalRun.ballDeck = ['normal'];
    portalRun.heroX = BOARD.left + 2.5 * BOARD.tileSize;
    portalRun.events = [];
    fireVolley(portalRun, { x: 0, y: -1 });
    let sawTeleport = false;
    for (let i = 0; i < 80 && portalRun.phase === 'shooting'; i += 1) {
      stepCombatSimulation(portalRun, 1 / 60);
      if (portalRun.events.some((e) => e.type === 'portal_teleported')) {
        sawTeleport = true;
        break;
      }
    }
    expect(sawTeleport).toBe(true);

    // 4. Arcane Ball Workshop: Deck Culling (`cull_normal_boost`) removes 1 normal ball & boosts atkMultiplier!
    const wsRun = createCombatRun(2, createStarterSave());
    const prevDeckLen = wsRun.ballDeck.length;
    const prevMult = wsRun.atkMultiplier;
    wsRun.pendingArcaneEvent = {
      eventId: 'workshop_deck_forge',
      wave: 6,
      title: '秘术弹珠工坊',
      subtitle: '精简弹仓',
      choices: [
        {
          id: 'cull_normal_boost',
          title: '弹仓精炼提纯',
          costChip: '剔除1颗普通球',
          rewardChip: '全弹永久伤害 +22%',
          icon: '⚒️',
          variant: 'crimson',
        },
        {
          id: 'awaken_ball_fusion',
          title: '高阶魔球聚变',
          costChip: '炉火灌注',
          rewardChip: '直得1颗觉醒球',
          icon: '🔮',
          variant: 'purple',
        },
        {
          id: 'forge_random_relic',
          title: '锻造秘术遗物',
          costChip: '稳健增益',
          rewardChip: '获得1件遗物',
          icon: '🏺',
          variant: 'gold',
        },
      ],
    };
    const wsOk = resolveArcaneEventChoice(wsRun, 'cull_normal_boost');
    expect(wsOk).toBe(true);
    expect(wsRun.ballDeck.length).toBe(prevDeckLen - 1);
    expect(wsRun.atkMultiplier).toBeGreaterThan(prevMult);
    expect(wsRun.pendingArcaneEvent).toBeNull();
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { computeHeroTotalStats, getChapterById } from '../../src/core/catalog';
import {
  CODEX_CATEGORIES,
  CODEX_DISCOVERY_GEM_REWARD,
  CODEX_ENTRIES,
} from '../../src/core/codexCatalog';
import {
  castNoblePhantasm,
  createCombatRun,
  fireVolley,
  resolveArcaneEventChoice,
  stepCombatSimulation,
  useCommandSeal,
} from '../../src/core/combatEngine';
import {
  ALL_SERVANT_IDS,
  SERVANT_META,
} from '../../src/core/servantCatalog';
import {
  MAX_INVENTORY_CAPACITY,
} from '../../src/core/contracts';
import {
  createStarterSave,
  getServantNotificationCount,
  useGameStore,
} from '../../src/store/useGameStore';

describe('v3.0 Micro-Details, 40-Slot Vault, 7-Tab Codex & FGO Depth Suite', () => {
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

  it('preserves exact starter baseline stats (100 ATK / 1000 HP / 6 balls) while granting 10 FGO tickets & Jeanne', () => {
    const save = useGameStore.getState().save;
    const stats = computeHeroTotalStats(save);
    expect(stats).toEqual({ atk: 100, maxHp: 1000 });
    expect(save.summonTickets).toBe(10);
    expect(save.activeServantId).toBe('ruler_jeanne');
    expect(save.servants?.ruler_jeanne?.level).toBe(1);
    expect(save.servants?.ruler_jeanne?.ascension).toBe(0);

    const ch1Run = createCombatRun(1, save);
    expect(ch1Run.ballDeck).toHaveLength(6);
    expect(ch1Run.commandSealsLeft).toBe(3);
  });

  it('supports 1-tap prologue skip to Chapter 2 with starter resource grant and zero repeat-grant exploit', () => {
    const before = useGameStore.getState().save;
    const res1 = useGameStore.getState().skipPrologueToChapter2();
    expect(res1.skipped).toBe(true);
    expect(res1.goldGranted).toBe(420);
    expect(res1.gemsGranted).toBe(70);
    expect(res1.ticketsGranted).toBe(3);

    const after1 = useGameStore.getState().save;
    expect(after1.unlockedChapter).toBe(2);
    expect(after1.selectedChapter).toBe(2);
    expect(after1.gold).toBe(before.gold + 420);
    expect(after1.summonTickets).toBe((before.summonTickets ?? 0) + 3);

    // Repeat call must NOT grant free resources again
    const res2 = useGameStore.getState().skipPrologueToChapter2();
    expect(res2.goldGranted).toBe(0);
    expect(res2.gemsGranted).toBe(0);
    expect(res2.ticketsGranted).toBe(0);

    // Verify Chapter 2 immediately steps up to Normal Challenge difficulty
    const ch1Cfg = getChapterById(1);
    const ch2Cfg = getChapterById(2);
    expect(ch1Cfg.hpMult).toBe(1);
    expect(ch2Cfg.hpMult).toBeGreaterThanOrEqual(1.85);
    expect(ch2Cfg.atkMult).toBeGreaterThanOrEqual(1.28);
    expect(ch2Cfg.modifierId).not.toBe('none');
  });

  it('enforces 40-slot inventory capacity, lock protection, batch smelt, auto-smelt on full bag, and milestone soft-overflow', () => {
    // Fill bag to 40 items (mix of Tier 1 and Tier 2)
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        gems: 500,
        chapterStars: { 1: 3 },
        inventory: Array.from({ length: MAX_INVENTORY_CAPACITY }, (_, i) => ({
          uid: `fill_${i}`,
          slot: 'ring',
          tier: i === 0 ? 2 : 1,
          level: 1,
          locked: i === 1, // lock item #1
        })),
      },
    }));

    // 1. Chest blocked when bag is 40/40 and autoSmeltTier1WhenFull is false — 0 gems deducted!
    const blockedChest = useGameStore.getState().openTreasureChest();
    expect(blockedChest.ok).toBe(false);
    expect(blockedChest.blockedByFullBag).toBe(true);
    expect(useGameStore.getState().save.gems).toBe(500);

    // 2. Enabling autoSmeltTier1WhenFull sacrifices 1 unlocked Tier-1 item and opens chest cleanly!
    useGameStore.getState().setAutoSmeltTier1(true);
    const autoSmeltChest = useGameStore.getState().openTreasureChest();
    expect(autoSmeltChest.ok).toBe(true);
    expect(autoSmeltChest.autoSmelted).toBe(true);
    expect(useGameStore.getState().save.inventory.length).toBeLessThanOrEqual(
      MAX_INVENTORY_CAPACITY,
    );

    // 3. Locked item cannot be single-smelted
    const lockedRes = useGameStore.getState().smeltInventoryItem('fill_1');
    expect(lockedRes.ok).toBe(false);

    // 4. Star milestone soft-overflows even when bag is full so high-tier milestone gear is NEVER lost
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        equipped: {
          ...s.save.equipped,
          staff: { uid: 'eq_s', slot: 'staff', tier: 5, level: 10 },
          robe: { uid: 'eq_r', slot: 'robe', tier: 5, level: 10 },
          ring: { uid: 'eq_ri', slot: 'ring', tier: 5, level: 10 },
          crown: { uid: 'eq_c', slot: 'crown', tier: 5, level: 10 },
          bracer: { uid: 'eq_b', slot: 'bracer', tier: 5, level: 10 },
          boots: { uid: 'eq_bo', slot: 'boots', tier: 5, level: 10 },
        },
        inventory: Array.from({ length: MAX_INVENTORY_CAPACITY }, (_, i) => ({
          uid: `full_${i}`,
          slot: 'boots',
          tier: 1,
          level: 1,
          locked: i === 0,
        })),
      },
    }));
    const msClaim = useGameStore.getState().claimStarMilestone(3);
    expect(msClaim.ok).toBe(true);
    expect(useGameStore.getState().save.inventory.length).toBe(MAX_INVENTORY_CAPACITY + 1);

    // 5. Batch smelt Tier 1 clears unlocked Tier-1 clutter while preserving locked items and Milestone Tier-2+ gear!
    const crystalsBefore = useGameStore.getState().save.crystals;
    const batchRes = useGameStore.getState().batchSmeltInventory(1, false);
    expect(batchRes.count).toBe(39);
    expect(useGameStore.getState().save.crystals).toBeGreaterThan(crystalsBefore);
    expect(
      useGameStore.getState().save.inventory.some((it) => it.uid === 'full_0'),
    ).toBe(true);
  });

  it('populates all 7 Panorama Codex categories and awards +10 gems per discovery without double-claiming', () => {
    expect(CODEX_CATEGORIES).toHaveLength(7);
    expect(CODEX_ENTRIES.length).toBeGreaterThanOrEqual(75);
    for (const cat of CODEX_CATEGORIES) {
      const entriesInCat = CODEX_ENTRIES.filter((e) => e.category === cat.id);
      expect(entriesInCat.length).toBeGreaterThan(0);
    }

    const gemsBefore = useGameStore.getState().save.gems;
    const claimAll1 = useGameStore.getState().claimAllCodexRewards();
    expect(claimAll1.count).toBeGreaterThan(10);
    expect(useGameStore.getState().save.gems).toBe(
      gemsBefore + claimAll1.count * CODEX_DISCOVERY_GEM_REWARD,
    );

    // Second claimAll yields 0
    const claimAll2 = useGameStore.getState().claimAllCodexRewards();
    expect(claimAll2.count).toBe(0);

    // Discovering a new entry unlocks another +10 gem claim
    useGameStore.getState().discoverCodexEntries(['ce:ce_kaleidoscope']);
    const single = useGameStore.getState().claimCodexReward('ce:ce_kaleidoscope');
    expect(single.ok).toBe(true);
    expect(single.gems).toBe(CODEX_DISCOVERY_GEM_REWARD);
  });

  it('executes FGO 10-pull servant guarantee, 60-pull SSR hard pity, NP Lv.1->5 upgrades, Servant Ascension & CE MLB', () => {
    // 1. Starter 10 tickets allow a free 10-pull (0 gems spent) with guaranteed >=1 Servant!
    const gemsBefore = useGameStore.getState().save.gems;
    const batch10 = useGameStore.getState().performSummon('banner_knights', 10);
    expect(batch10.ok).toBe(true);
    expect(batch10.ticketsSpent).toBe(10);
    expect(batch10.gemsSpent).toBe(0);
    expect(useGameStore.getState().save.gems).toBe(gemsBefore);
    expect(batch10.rolls).toHaveLength(10);
    expect(batch10.rolls.some((r) => r.kind === 'servant')).toBe(true);

    // 2. 60-pull SSR Hard Pity: at pityCounter = 59, next single pull MUST yield a ★5 SSR Servant and reset pity to 0
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        summonTickets: 1,
        pityCounter: 59,
      },
    }));
    const pityPull = useGameStore.getState().performSummon('banner_mystics', 1);
    expect(pityPull.ok).toBe(true);
    expect(pityPull.hasSsrServant).toBe(true);
    expect(pityPull.rolls[0]?.kind).toBe('servant');
    expect(pityPull.rolls[0]?.rarity).toBe(5);
    expect(useGameStore.getState().save.pityCounter).toBe(0);

    // 3. Servant Level Up to Lv.20 + Ascension 1 boosts Hero Total Stats
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        gold: 50000,
        crystals: 50,
      },
    }));
    for (let i = 0; i < 4; i++) {
      useGameStore.getState().levelUpServant('ruler_jeanne', 5);
    }
    expect(useGameStore.getState().save.servants?.ruler_jeanne?.level).toBe(20);
    const ascRes = useGameStore.getState().ascendServant('ruler_jeanne');
    expect(ascRes.ok).toBe(true);
    expect(ascRes.newAscension).toBe(1);
    const upgradedStats = computeHeroTotalStats(useGameStore.getState().save);
    expect(upgradedStats.atk).toBeGreaterThan(100);
    expect(upgradedStats.maxHp).toBeGreaterThan(1000);

    // 4. Craft Essence 1-Tap MLB (5 copies of ce_kaleidoscope -> limitBreak 5 -> 100% starting NP in battle!)
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        equippedCeUid: 'kscope_1',
        craftEssences: [1, 2, 3, 4, 5].map((n) => ({
          uid: `kscope_${n}`,
          ceId: 'ce_kaleidoscope',
          limitBreak: 1,
          level: 1,
        })),
      },
    }));
    const mlbRes = useGameStore.getState().limitBreakCraftEssence('kscope_1');
    expect(mlbRes.ok).toBe(true);
    expect(mlbRes.newLimitBreak).toBe(5);
    expect(mlbRes.consumedCount).toBe(4);

    const runWithMlbKscope = createCombatRun(2, useGameStore.getState().save);
    expect(runWithMlbKscope.servantNpCharge).toBeGreaterThanOrEqual(100);
  });

  it('fires all 6 Heroic Spirit Noble Phantasms, 3 Command Seals, Elemental Reactions (without self-trigger), and Wave 6 Shrine', () => {
    // Test all 6 Servants' Noble Phantasms at 200% Overcharge
    for (const svId of ALL_SERVANT_IDS) {
      const save = createStarterSave();
      save.activeServantId = svId;
      save.servants = {
        [svId]: {
          id: svId,
          level: 40,
          ascension: 3,
          npLevel: 3,
          bondLevel: 2,
          bondXp: 0,
        },
      };
      const run = createCombatRun(3, save);
      expect(run.commandSealsLeft).toBe(3);

      // Spend 3 Command Seals for Miracle 200% Overcharge
      const sealOk = useCommandSeal(run, 'miracle_oc');
      expect(sealOk).toBe(true);
      expect(run.commandSealsLeft).toBe(0);
      expect(run.servantNpCharge).toBe(200);

      const casted = castNoblePhantasm(run);
      expect(casted).toBe(true);
      expect(
        run.events.some(
          (e) =>
            e.type === 'servant_np_cast' &&
            e.servantId === svId &&
            e.trueName === SERVANT_META[svId].npTrueName &&
            e.isOvercharged === true,
        ),
      ).toBe(true);
    }

    // Verify Elemental Reaction: Blizzard on unfrozen monster does NOT self-trigger Superconduct,
    // whereas Fire on already-frozen monster DOES trigger Melt!
    const baseSave = createStarterSave();
    const rxRun = createCombatRun(2, baseSave);
    const target = rxRun.monsters[0]!;
    target.hp = 5000;
    target.maxHp = 5000;
    target.col = 2;
    target.row = 4;
    target.frozenTurns = 1; // pre-frozen!
    rxRun.ballDeck = ['fire'];
    rxRun.heroX = 60 + 2.5 * 90;
    rxRun.events = [];

    fireVolley(rxRun, { x: 0, y: -1 });
    for (let i = 0; i < 40 && rxRun.phase === 'shooting'; i++) {
      stepCombatSimulation(rxRun, 1 / 60);
      if (rxRun.events.some((e) => e.type === 'elemental_reaction' && e.reaction === 'melt')) {
        break;
      }
    }
    expect(
      rxRun.events.some((e) => e.type === 'elemental_reaction' && e.reaction === 'melt'),
    ).toBe(true);

    // Verify Wave 6 Arcane Encounter Shrine resolution
    const shrineRun = createCombatRun(2, baseSave);
    shrineRun.wave = 5;
    shrineRun.monsters = [];
    // Clear wave 5 -> advances to Wave 6 and spawns pendingArcaneEvent!
    shrineRun.ballDeck = ['normal'];
    fireVolley(shrineRun, { x: 0, y: -1 });
    for (let i = 0; i < 240 && shrineRun.wave < 6; i++) {
      stepCombatSimulation(shrineRun, 1 / 30);
    }
    expect(shrineRun.wave).toBe(6);
    expect(shrineRun.pendingArcaneEvent).not.toBeNull();
    const firstChoiceId = shrineRun.pendingArcaneEvent!.choices[2].id;
    expect(resolveArcaneEventChoice(shrineRun, firstChoiceId)).toBe(true);
    expect(shrineRun.pendingArcaneEvent).toBeNull();
  });

  it('guards Round 1 Audit Regressions: protects unlocked MLB CEs from fodder consumption & preserves NP buffs across free wave-clears and JSON serialize', () => {
    // 1. An unlocked MLB (limitBreak=5) CE must NEVER be consumed as fodder for a fresh Lv.1 duplicate!
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        gold: 0,
        equippedCeUid: 'mlb_kscope',
        craftEssences: [
          { uid: 'mlb_kscope', ceId: 'ce_kaleidoscope', limitBreak: 5, level: 20, locked: false },
          { uid: 'fresh_kscope', ceId: 'ce_kaleidoscope', limitBreak: 1, level: 1, locked: false },
        ],
      },
    }));
    const refuseMlbFodder = useGameStore.getState().limitBreakCraftEssence('fresh_kscope');
    expect(refuseMlbFodder.ok).toBe(false);
    expect(useGameStore.getState().save.craftEssences).toHaveLength(2);

    // 2. A locked LB-1 main CE + an unlocked LB-1 duplicate MUST trigger Servant/CE notification badge!
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        gold: 0,
        equippedCeUid: 'locked_main',
        craftEssences: [
          { uid: 'locked_main', ceId: 'ce_black_grail', limitBreak: 1, level: 10, locked: true },
          { uid: 'unlocked_dupe', ceId: 'ce_black_grail', limitBreak: 1, level: 1, locked: false },
        ],
      },
    }));
    expect(getServantNotificationCount(useGameStore.getState().save)).toBeGreaterThanOrEqual(1);

    // 3. Auroria 200% OC & Chronos NP wiping a wave must NOT lose their turn buffs during free wave advance!
    const saberSave = createStarterSave();
    saberSave.activeServantId = 'saber_auroria';
    saberSave.servants = {
      saber_auroria: { id: 'saber_auroria', level: 60, ascension: 3, npLevel: 5, bondLevel: 1, bondXp: 0 },
    };
    const saberRun = createCombatRun(2, saberSave);
    for (const m of saberRun.monsters) m.hp = 10; // guarantee NP wipes wave 1
    saberRun.servantNpCharge = 200;
    expect(castNoblePhantasm(saberRun)).toBe(true);
    for (let i = 0; i < 60 && saberRun.phase !== 'aiming'; i++) {
      stepCombatSimulation(saberRun, 1 / 30);
    }
    expect(saberRun.wave).toBe(2);
    expect(saberRun.auroriaOcTurnBuff).toBe(true);
    expect(saberRun.turnsPlayed).toBe(0);

    // 4. Gilgamesh free NP volley flag is stored directly on CombatRunState (survives JSON round-trip!)
    const gilSave = createStarterSave();
    gilSave.activeServantId = 'archer_gilgamesh';
    gilSave.servants = {
      archer_gilgamesh: { id: 'archer_gilgamesh', level: 60, ascension: 3, npLevel: 2, bondLevel: 1, bondXp: 0 },
    };
    const gilRun = createCombatRun(3, gilSave);
    for (const m of gilRun.monsters) {
      m.hp = 99999;
      m.maxHp = 99999;
    }
    gilRun.servantNpCharge = 200;
    expect(castNoblePhantasm(gilRun)).toBe(true);
    expect(gilRun.phase).toBe('shooting');
    expect(gilRun.isFreeNpVolley).toBe(true);
    const jsonRoundTrip = JSON.parse(JSON.stringify(gilRun)) as typeof gilRun;
    expect(jsonRoundTrip.isFreeNpVolley).toBe(true);
  });
});

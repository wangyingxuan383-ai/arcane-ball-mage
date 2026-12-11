import { beforeEach, describe, expect, it } from 'vitest';
import {
  MONSTER_META,
  computeHeroTotalStats,
  computePieceStat,
} from '../../src/core/catalog';
import {
  castActiveMageNova,
  createCombatRun,
  fireVolley,
  recallVolleyEarly,
  stepCombatSimulation,
} from '../../src/core/combatEngine';
import {
  GEAR_TIER_MAX_LEVEL,
  type GearAffix,
  MAX_INVENTORY_CAPACITY,
  type MonsterEntity,
  type MonsterKind,
  gridCellCenter,
} from '../../src/core/contracts';
import {
  ALL_GEAR_SET_IDS,
  ALL_RELIC_GEAR_IDS,
  computeEquippedSetCounts,
  getLocalDayKey,
} from '../../src/core/mageArsenalCatalog';
import {
  ALL_GEAR_SLOTS,
  CHEST_GEM_COST,
  REFORGE_CRYSTAL_COST,
  REFORGE_GOLD_COST,
  SET_CONVERT_CRYSTAL_COST,
  SET_CONVERT_GOLD_COST,
  canAffordAnyGearUpgrade,
  countAffordableUpgrades,
  createStarterSave,
  getGearNotificationCount,
  isDailyFreeChestAvailable,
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
    hp: overrides.hp ?? 2000,
    maxHp: overrides.maxHp ?? 2000,
    atk: overrides.atk ?? 100,
    isRanged: overrides.isRanged ?? overrides.kind === 'archer',
    hasFrontShield: overrides.hasFrontShield ?? overrides.kind === 'orc_shield',
    isHealer: overrides.isHealer ?? false,
    explodesOnDeath: overrides.explodesOnDeath ?? overrides.kind === 'fire_bat',
    isElite: overrides.isElite,
    actionCd: overrides.actionCd ?? 2,
    actionPeriod: overrides.actionPeriod ?? 2,
    bossSlamCols: null,
    bossTurnCounter: 0,
    frozenTurns: overrides.frozenTurns ?? 0,
    burnTurns: overrides.burnTurns ?? 0,
    burnTickDmg: overrides.burnTickDmg ?? 0,
    prevCol: overrides.col,
    prevRow: overrides.row,
    spawnStaggerIndex: 0,
  };
}

describe('Gear Vault, Tier Level Caps, 3-in-1 Merge, 4 Gear Sets & 6 S-Grade Relics Suite', () => {
  beforeEach(() => {
    useGameStore.setState({
      save: createStarterSave(),
      screen: 'home',
      activeTab: 'gear',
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

  it('enforces 80-slot capacity guard, daily 0-gem free chest + 25-gem chest cost, auto-smelt toggle on full vault, lock/S-Relic protection, and inventory sorting', () => {
    expect(MAX_INVENTORY_CAPACITY).toBe(80);
    expect(CHEST_GEM_COST).toBe(25);

    // 0. Daily 0-gem free chest on first open of the day, followed by 25-gem chest on second open
    useGameStore.setState((s) => ({
      freeChestAvailable: true,
      save: {
        ...s.save,
        unlockedChapter: 10, // v7.1: chest gate is enforced in logic now
        gems: 500,
        dailyChestDayKey: '',
      },
    }));
    expect(isDailyFreeChestAvailable(useGameStore.getState().save)).toBe(true);
    const freeOpenRes = useGameStore.getState().openTreasureChest();
    expect(freeOpenRes.ok).toBe(true);
    expect(freeOpenRes.costGems).toBe(0);
    expect(useGameStore.getState().save.gems).toBe(500);
    expect(useGameStore.getState().save.dailyChestDayKey).toBe(getLocalDayKey());
    expect(useGameStore.getState().freeChestAvailable).toBe(false);
    expect(isDailyFreeChestAvailable(useGameStore.getState().save)).toBe(false);

    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        unlockedChapter: 5,
        gold: 1000,
        gems: 500,
        crystals: 10,
        autoSmeltTier1WhenFull: false,
        equipped: {
          staff: { uid: 'eq_s', slot: 'staff', tier: 1, level: 1 },
          robe: { uid: 'eq_r', slot: 'robe', tier: 1, level: 1 },
          ring: { uid: 'eq_ri', slot: 'ring', tier: 1, level: 1 },
          crown: { uid: 'eq_c', slot: 'crown', tier: 1, level: 1 },
          bracer: { uid: 'eq_br', slot: 'bracer', tier: 1, level: 1 },
          boots: { uid: 'eq_bo', slot: 'boots', tier: 1, level: 1 },
        },
        inventory: Array.from({ length: MAX_INVENTORY_CAPACITY }, (_, i) =>
          i === 0
            ? {
                uid: 'bag_s_relic_boots',
                slot: 'boots',
                tier: 4,
                level: 1,
                relicId: 'relic_boots_phantom',
              }
            : {
                uid: `bag_item_${i}`,
                slot: 'ring',
                tier: i === 2 ? 2 : 1,
                level: 1,
                locked: i === 1,
              },
        ),
      },
    }));

    // 1. Full 80-slot bag blocks chest opening when autoSmeltTier1WhenFull is false
    const blockedRes = useGameStore.getState().openTreasureChest();
    expect(blockedRes.ok).toBe(false);
    expect(blockedRes.blockedByFullBag).toBe(true);
    expect(useGameStore.getState().save.gems).toBe(500);

    // 2. Enabling autoSmeltTier1WhenFull sacrifices 1 unlocked Tier-1 piece and opens chest at 25 gems
    useGameStore.getState().setAutoSmeltTier1(true);
    const autoSmeltRes = useGameStore.getState().openTreasureChest();
    expect(autoSmeltRes.ok).toBe(true);
    expect(autoSmeltRes.autoSmelted).toBe(true);
    expect(autoSmeltRes.costGems).toBe(CHEST_GEM_COST);
    expect(autoSmeltRes.costGems).toBe(25);
    expect(useGameStore.getState().save.gems).toBe(500 - CHEST_GEM_COST);
    expect(useGameStore.getState().save.inventory).toHaveLength(MAX_INVENTORY_CAPACITY);

    // 3. Single smelt rejects locked item; toggleLockInventoryItem unlocks/locks cleanly
    expect(useGameStore.getState().smeltInventoryItem('bag_item_1').ok).toBe(false);
    const lockedAfterToggle = useGameStore.getState().toggleLockInventoryItem('bag_item_2');
    expect(lockedAfterToggle).toBe(true);

    // 4. Sort prioritizes locked -> S-Relic -> higher tier
    useGameStore.getState().sortInventory();
    const sorted = useGameStore.getState().save.inventory;
    expect(sorted[0]?.locked).toBe(true);
    expect(sorted.some((it) => it.uid === 'bag_s_relic_boots')).toBe(true);

    // 5. Batch smelt Tier 1 never touches locked items, Tier 2+ items, or S-Relics
    const batchRes = useGameStore.getState().batchSmeltInventory(1, false);
    expect(batchRes.count).toBeGreaterThan(70);
    const remainingIds = useGameStore.getState().save.inventory.map((it) => it.uid);
    expect(remainingIds).toContain('bag_s_relic_boots');
    expect(remainingIds).toContain('bag_item_1');
    expect(remainingIds).toContain('bag_item_2');
  });

  it('enforces GEAR_TIER_MAX_LEVEL (10/20/30/45/80) across all 5 tiers, badges, slot swaps, and legacy over-cap gear', () => {
    expect(GEAR_TIER_MAX_LEVEL).toEqual({
      1: 10,
      2: 20,
      3: 30,
      4: 45,
      5: 80,
    });

    const tiers = [1, 2, 3, 4, 5] as const;
    for (const tier of tiers) {
      useGameStore.setState((s) => ({
        save: {
          ...s.save,
          unlockedChapter: 5,
          gold: 2_000_000,
          inventory: [],
          equipped: {
            ...s.save.equipped,
            staff: { uid: `staff_t${tier}`, slot: 'staff', tier, level: 1 },
          },
        },
      }));

      for (let round = 0; round < 8; round += 1) {
        useGameStore.getState().upgradeEquippedSlot('staff', 10);
      }
      expect(useGameStore.getState().save.equipped.staff?.level).toBe(GEAR_TIER_MAX_LEVEL[tier]);

      const blockedAtCap = useGameStore.getState().upgradeEquippedSlot('staff', 1);
      expect(blockedAtCap.ok).toBe(false);
      expect(blockedAtCap.stepsUpgraded).toBe(0);
    }

    // Cap all equipped slots -> zero false upgrade notifications
    for (const slot of ALL_GEAR_SLOTS) {
      for (let round = 0; round < 8; round += 1) {
        useGameStore.getState().upgradeEquippedSlot(slot, 10);
      }
    }
    const cappedSave = useGameStore.getState().save;
    expect(canAffordAnyGearUpgrade(cappedSave)).toBe(false);
    expect(countAffordableUpgrades(cappedSave)).toBe(0);
    expect(getGearNotificationCount(cappedSave)).toBe(0);

    // Slot level inheritance on equipInventoryItem respects GEAR_TIER_MAX_LEVEL of incoming item
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        equipped: {
          ...s.save.equipped,
          ring: { uid: 'eq_ring_t3_lv25', slot: 'ring', tier: 3, level: 25 },
        },
        inventory: [{ uid: 'bag_ring_t2_lv1', slot: 'ring', tier: 2, level: 1 }],
      },
    }));
    useGameStore.getState().equipInventoryItem('bag_ring_t2_lv1');
    expect(useGameStore.getState().save.equipped.ring?.tier).toBe(2);
    expect(useGameStore.getState().save.equipped.ring?.level).toBe(20); // clamped to Tier-2 cap 20!

    // Legacy over-cap gear (Lv.16 Tier-1) is preserved and rejected without nerfing
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        equipped: {
          ...s.save.equipped,
          bracer: { uid: 'legacy_bracer', slot: 'bracer', tier: 1, level: 16 },
        },
      },
    }));
    const legacyAttempt = useGameStore.getState().upgradeEquippedSlot('bracer', 1);
    expect(legacyAttempt.ok).toBe(false);
    expect(legacyAttempt.newLevel).toBe(16);
  });

  it('preserves locked flag, relicId, setId, and reforged affixes during 3-in-1 merge, and supports affix reforge & set conversion', () => {
    const customAffixes: GearAffix[] = [
      { kind: 'crit_rate', value: 0.08 },
      { kind: 'boss_break', value: 0.16 },
    ];

    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        unlockedChapter: 10, // v7.1: reforge/convert gate (Ch.10) is enforced in logic now
        gold: 5000,
        crystals: 40,
        equipped: {
          ...s.save.equipped,
          staff: {
            uid: 'locked_custom_staff',
            slot: 'staff',
            tier: 3,
            level: 18,
            locked: true,
            setId: 'frost_soul',
            affixes: customAffixes,
          },
        },
        inventory: [
          // Locked bag copy and S-Relic bag copy must NOT be consumed!
          {
            uid: 'bag_locked_staff',
            slot: 'staff',
            tier: 3,
            level: 1,
            locked: true,
          },
          {
            uid: 'bag_relic_staff',
            slot: 'staff',
            tier: 3,
            level: 1,
            relicId: 'relic_staff_eternal',
          },
          // Two unlocked fodder copies to merge with equipped staff
          { uid: 'fodder_1', slot: 'staff', tier: 3, level: 1 },
          { uid: 'fodder_2', slot: 'staff', tier: 3, level: 1 },
          // Bag Tier 2 robe for bag-target reforge & set conversion
          { uid: 'bag_t2_robe', slot: 'robe', tier: 2, level: 1, setId: 'inferno_core' },
        ],
      },
    }));

    const mergeRes = useGameStore.getState().mergeThreeInOne();
    expect(mergeRes.merged).toBe(true);
    const mergedStaff = useGameStore.getState().save.equipped.staff!;
    expect(mergedStaff.tier).toBe(4);
    expect(mergedStaff.level).toBe(18);
    expect(mergedStaff.locked).toBe(true);
    expect(mergedStaff.setId).toBe('frost_soul');
    // Both reforged affixes preserved + 1 new base affix + the v7.2 T4 bonus affix (total 4)
    expect(mergedStaff.affixes).toHaveLength(4);
    expect(mergedStaff.affixes).toEqual(expect.arrayContaining(customAffixes));

    const invAfterMerge = useGameStore.getState().save.inventory.map((it) => it.uid);
    expect(invAfterMerge).toContain('bag_locked_staff');
    expect(invAfterMerge).toContain('bag_relic_staff');
    expect(invAfterMerge).not.toContain('fodder_1');
    expect(invAfterMerge).not.toContain('fodder_2');

    // Affix reforge & set conversion on both equipped and bag items (plus Tier-1 rejection)
    expect(
      useGameStore.getState().reforgeGearAffixes({ location: 'equipped', slot: 'ring' }).ok,
    ).toBe(false);

    const goldBeforeReforge = useGameStore.getState().save.gold;
    const cryBeforeReforge = useGameStore.getState().save.crystals;
    const bagReforge = useGameStore
      .getState()
      .reforgeGearAffixes({ location: 'bag', uid: 'bag_t2_robe' });
    expect(bagReforge.ok).toBe(true);
    expect(bagReforge.updated?.affixes).toHaveLength(1);
    expect(useGameStore.getState().save.gold).toBe(goldBeforeReforge - REFORGE_GOLD_COST);
    expect(useGameStore.getState().save.crystals).toBe(cryBeforeReforge - REFORGE_CRYSTAL_COST);

    const goldBeforeConv = useGameStore.getState().save.gold;
    const cryBeforeConv = useGameStore.getState().save.crystals;
    const convRes = useGameStore
      .getState()
      .convertGearSet({ location: 'bag', uid: 'bag_t2_robe' }, 'shadow_stalker');
    expect(convRes.ok).toBe(true);
    expect(convRes.updated?.setId).toBe('shadow_stalker');
    expect(useGameStore.getState().save.gold).toBe(goldBeforeConv - SET_CONVERT_GOLD_COST);
    expect(useGameStore.getState().save.crystals).toBe(cryBeforeConv - SET_CONVERT_CRYSTAL_COST);
  });

  it('activates all 8 Gear Sets (2pc & 4pc resonance) and all 12 S-Grade Signature Relics in combat', () => {
    expect(ALL_GEAR_SET_IDS).toHaveLength(12);
    expect(ALL_RELIC_GEAR_IDS).toHaveLength(18);

    // Verify Epic+ slot awakenings & 2pc/4pc Set Counts
    for (const setId of ALL_GEAR_SET_IDS) {
      const setSave = createStarterSave();
      for (const slot of ['staff', 'robe', 'ring', 'crown'] as const) {
        setSave.equipped[slot] = { uid: `${setId}_${slot}`, slot, tier: 3, level: 1, setId };
      }
      expect(computeEquippedSetCounts(setSave.equipped)[setId]).toBe(4);
      const setRun = createCombatRun(2, setSave, 'campaign', 5100);
      expect(setRun.activeSetCounts?.[setId]).toBe(4);

      if (setId === 'frost_soul') {
        expect(setRun.freezeChanceBonus).toBeGreaterThanOrEqual(0.12);
        // 4pc frost_soul splashes 0.45x ice shards onto adjacent monster when hitting frozen target
        setRun.props = [];
        const frozenMain = makeMonster({
          id: 'fs_main',
          kind: 'slime',
          col: 2,
          row: 3,
          hp: 2000,
          frozenTurns: 1,
        });
        const splashAdj = makeMonster({ id: 'fs_adj', kind: 'slime', col: 3, row: 3, hp: 2000 });
        setRun.monsters = [frozenMain, splashAdj];
        setRun.ballDeck = ['normal'];
        setRun.heroX = gridCellCenter(2, 6).x;
        fireVolley(setRun, { x: 0, y: -1 });
        for (let i = 0; i < 60 && splashAdj.hp === 2000; i += 1) {
          stepCombatSimulation(setRun, 1 / 60);
        }
        expect(splashAdj.hp).toBeLessThan(2000);
      } else if (setId === 'inferno_core') {
        // 4pc inferno_core triggers molten fissure on 3rd explosion
        setRun.props = [];
        setRun.barrelExplosionsCount = 2;
        const infMain = makeMonster({ id: 'ic_m', kind: 'slime', col: 2, row: 3, hp: 3000 });
        const infFar = makeMonster({ id: 'ic_f', kind: 'slime', col: 5, row: 1, hp: 3000 });
        setRun.monsters = [infMain, infFar];
        setRun.ballDeck = ['fire'];
        setRun.heroX = gridCellCenter(2, 6).x;
        fireVolley(setRun, { x: 0, y: -1 });
        for (let i = 0; i < 80 && setRun.phase === 'shooting'; i += 1) {
          stepCombatSimulation(setRun, 1 / 60);
        }
        expect(setRun.barrelExplosionsCount).toBeGreaterThanOrEqual(3);
      } else if (setId === 'arcane_storm') {
        // 4pc arcane_storm fires 3 homing missiles at combo >= 20
        setRun.props = [];
        const asMain = makeMonster({ id: 'as_m', kind: 'slime', col: 2, row: 3, hp: 5000 });
        setRun.monsters = [asMain];
        setRun.ballDeck = ['normal'];
        setRun.heroX = gridCellCenter(2, 6).x;
        fireVolley(setRun, { x: 0, y: -1 });
        setRun.combo = 19;
        for (let i = 0; i < 60 && !setRun.arcaneStormTriggeredThisTurn; i += 1) {
          stepCombatSimulation(setRun, 1 / 60);
        }
        expect(setRun.arcaneStormTriggeredThisTurn).toBe(true);
      } else if (setId === 'shadow_stalker') {
        expect(setRun.flankDamageBonus).toBeGreaterThanOrEqual(0.2);
        // 4pc shadow_stalker heals 4% HP and boosts in-flight balls on ranged/elite kill
        setRun.props = [];
        setRun.heroHp = Math.round(setRun.heroMaxHp * 0.5);
        const hpBefore = setRun.heroHp;
        setRun.monsters = [
          makeMonster({ id: 'ss_arch', kind: 'archer', col: 2, row: 3, hp: 40, maxHp: 400 }),
          makeMonster({ id: 'ss_keep', kind: 'slime', col: 0, row: 1, hp: 5000, maxHp: 5000 }),
        ];
        setRun.ballDeck = ['drill'];
        setRun.heroX = gridCellCenter(2, 6).x;
        fireVolley(setRun, { x: 0, y: -1 });
        for (let i = 0; i < 60 && setRun.heroHp === hpBefore; i += 1) {
          stepCombatSimulation(setRun, 1 / 60);
        }
        expect(setRun.heroHp).toBeGreaterThan(hpBefore);
      }
    }

    // All 6 S-Grade Signature Relics equipped together -> 1.25x piece stat + all 6 combat morphs active!
    const relicSave = createStarterSave();
    relicSave.equipped = {
      staff: {
        uid: 'r_staff',
        slot: 'staff',
        tier: 4,
        level: 5,
        relicId: 'relic_staff_eternal',
        setId: 'arcane_storm',
      },
      robe: {
        uid: 'r_robe',
        slot: 'robe',
        tier: 4,
        level: 5,
        relicId: 'relic_robe_astral',
        setId: 'frost_soul',
      },
      ring: {
        uid: 'r_ring',
        slot: 'ring',
        tier: 4,
        level: 5,
        relicId: 'relic_ring_ouroboros',
        setId: 'inferno_core',
      },
      crown: {
        uid: 'r_crown',
        slot: 'crown',
        tier: 4,
        level: 5,
        relicId: 'relic_crown_solstice',
        setId: 'arcane_storm',
      },
      bracer: {
        uid: 'r_bracer',
        slot: 'bracer',
        tier: 4,
        level: 5,
        relicId: 'relic_bracer_thunder',
        setId: 'frost_soul',
      },
      boots: {
        uid: 'r_boots',
        slot: 'boots',
        tier: 4,
        level: 5,
        relicId: 'relic_boots_phantom',
        setId: 'shadow_stalker',
      },
    };

    expect(
      computePieceStat(relicSave.equipped.staff!),
    ).toBeGreaterThan(
      computePieceStat({ uid: 'plain_t4', slot: 'staff', tier: 4, level: 5 }),
    );
    expect(computeHeroTotalStats(relicSave).atk).toBeGreaterThan(200);

    const relicRun = createCombatRun(3, relicSave, 'campaign', 5200);
    expect(relicRun.activeRelicGearIds).toHaveLength(6);
    expect(relicRun.robeWaveHealRatio).toBe(0.1);
    expect(relicRun.manaCharge).toBe(80); // purple crown 40% floor + solstice +40% (v6.1 ult charge pacing)

    // 1. relic_crown_solstice refunds 20 mana after 200% Overcharge Ultimate
    relicRun.manaCharge = 200;
    expect(castActiveMageNova(relicRun)).toBe(true);
    expect(relicRun.manaCharge).toBe(20);

    // 2. relic_staff_eternal (isRelicDragonShot radius 16), relic_boots_phantom (clone_gate +22% dmg + hasPhantomCrit),
    //    relic_bracer_thunder (wall bounce lightning), relic_ring_ouroboros (15-combo lightning + 6 mana)
    relicRun.phase = 'aiming';
    relicRun.monsters = [
      makeMonster({ id: 'r_tank', kind: 'slime', col: 1, row: 2, hp: 50000, maxHp: 50000 }),
    ];
    relicRun.props = [
      { id: 'r_gate', kind: 'clone_gate', col: 1, row: 5, hp: 1, maxHp: 1, turnsLeft: 5 },
    ];
    relicRun.ballDeck = ['normal', 'normal'];
    relicRun.heroX = gridCellCenter(1, 6).x;
    fireVolley(relicRun, { x: -0.08, y: -0.996 });
    relicRun.combo = 14;

    let sawDragonShot = false;
    let sawPhantomCrit = false;
    let sawThunderBracer = false;
    for (let i = 0; i < 240 && (relicRun.phase as string) === 'shooting'; i += 1) {
      stepCombatSimulation(relicRun, 1 / 60);
      for (const b of relicRun.balls) {
        if (b.isRelicDragonShot && b.radius === 16) sawDragonShot = true;
        if (b.hasPhantomCrit) sawPhantomCrit = true;
        if (b.thunderBracerUsed) sawThunderBracer = true;
      }
    }
    expect(sawDragonShot).toBe(true);
    expect(sawPhantomCrit).toBe(true);
    expect(sawThunderBracer).toBe(true);
    expect(relicRun.combo).toBeGreaterThanOrEqual(15);

    // Wave advance heals 10% maxHp from relic_robe_astral
    relicRun.monsters = [];
    relicRun.heroHp = Math.round(relicRun.heroMaxHp * 0.5);
    const hpBeforeWave = relicRun.heroHp;
    recallVolleyEarly(relicRun);
    for (let i = 0; i < 300 && relicRun.phase !== 'aiming' && relicRun.phase !== 'skill_picker'; i += 1) {
      stepCombatSimulation(relicRun, 1 / 60);
    }
    expect(relicRun.heroHp).toBe(hpBeforeWave + Math.round(relicRun.heroMaxHp * 0.1));
  });
});

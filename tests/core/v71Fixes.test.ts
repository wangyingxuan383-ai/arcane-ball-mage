import { beforeEach, describe, expect, it } from 'vitest';
import {
  CHAPTER_CONFIGS,
  CHAPTER_WAVE_THEME_ROTATION,
  getChapterById,
  summarizeEndlessCurses,
} from '../../src/core/catalog';
import { createCombatRun, stepCombatSimulation } from '../../src/core/combatEngine';
import { buildDynamicWaveBlueprint } from '../../src/core/engine/propsAndWaves';
import {
  type GearItemData,
  type MonsterEntity,
  type MonsterKind,
  type PersistentSave,
} from '../../src/core/contracts';
import { shredBossBreakGauge } from '../../src/core/engine/damageAndMonsters';
import {
  BOSS_ENRAGE_MAX_HERO_HP_SHARE,
  SHAMAN_BOSS_HEAL_SHARE,
  computeBossBoulderDamage,
} from '../../src/core/engine/enemyPhaseAndThreat';
import { rollSkillChoices } from '../../src/core/engine/ultimatesAndProgression';
import {
  ascendRelicGearState,
  getRelicAscendPreview,
  insertGearDropIntoInventory,
} from '../../src/store/gearVaultLogic';
import {
  computeBattleSettlement,
  performSummonPull,
  salvageUnsettledRunIntoSave,
} from '../../src/store/mageSummonLogic';
import {
  DAILY_BOUNTY_FREE_TICKETS,
  DAILY_BOUNTY_MAX_EXTRA_TICKETS,
  HARD_PITY_CAP,
  getBannerPity,
} from '../../src/store/storeSelectorsAndBadges';
import { createStarterSave, useGameStore } from '../../src/store/useGameStore';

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
    hp: o.hp ?? 2000,
    maxHp: o.maxHp ?? 2000,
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
    phase2Triggered: o.phase2Triggered ?? false,
    frozenTurns: 0,
    burnTurns: 0,
    burnTickDmg: 0,
    prevCol: o.col,
    prevRow: o.row,
    spawnStaggerIndex: 0,
  };
}

function saveAtChapter(ch: number): PersistentSave {
  return { ...createStarterSave(), unlockedChapter: ch, gems: 10_000, wishScrolls: 0 };
}

describe('v7.1 audit fixes', () => {
  beforeEach(() => {
    useGameStore.setState({
      save: createStarterSave(),
      screen: 'home',
      activeRun: null,
      autoSavedRun: null,
      settledRunInstanceId: null,
      lastSettlement: null,
    });
  });

  it('A1: boss-chest gems are only paid as gems on a first-clear victory', () => {
    const save = saveAtChapter(3);
    const run = createCombatRun(3, save, 'campaign', 4242);
    run.gemsCollected = 6;
    run.goldCollected = 0;

    const defeat = computeBattleSettlement(save, 'defeat', run);
    expect(defeat.summary.totalGemGain).toBe(0);
    expect(defeat.summary.totalGoldGain).toBeGreaterThanOrEqual(6 * 40);

    const quit = salvageUnsettledRunIntoSave(save, run);
    expect(quit.gems).toBe(save.gems);
    expect(quit.gold).toBe(save.gold + 6 * 40);

    run.heroHp = run.heroMaxHp;
    const win = computeBattleSettlement(save, 'victory', run);
    expect(win.summary.totalGemGain).toBeGreaterThanOrEqual(6);
  });

  it('A2: extra bounty tickets are capped per day', () => {
    const save = { ...saveAtChapter(10), gems: 100_000 };
    useGameStore.setState({ save });
    const total = DAILY_BOUNTY_FREE_TICKETS + DAILY_BOUNTY_MAX_EXTRA_TICKETS;
    for (let i = 0; i < total; i += 1) {
      const res = useGameStore.getState().startDailyBountyBattle(1);
      expect(res.ok).toBe(true);
      useGameStore.setState({ activeRun: null, autoSavedRun: null });
    }
    const blocked = useGameStore.getState().startDailyBountyBattle(1);
    expect(blocked.ok).toBe(false);
  });

  it('A3: pity is tracked per banner and legacy shared pity migrates to every banner', () => {
    const legacy = { ...saveAtChapter(10), pityCounter: 30, pityByBanner: undefined };
    expect(getBannerPity(legacy, 'banner_relics')).toBe(30);
    expect(getBannerPity(legacy, 'banner_archmages')).toBe(30);

    const after = performSummonPull(legacy, 'banner_mixed', 1).nextSave;
    expect(getBannerPity(after, 'banner_archmages')).toBe(30);
    expect(getBannerPity(after, 'banner_relics')).toBe(30);
    const mixed = getBannerPity(after, 'banner_mixed');
    expect(mixed === 31 || mixed === 0).toBe(true);
  });

  it('A4: a stunned-then-recovered boss cannot be re-broken until it has acted once', () => {
    const run = createCombatRun(5, saveAtChapter(5), 'campaign', 1);
    const boss = makeMonster({
      id: 'b',
      kind: 'boss_minotaur',
      isBoss: true,
      col: 2,
      row: 1,
      gridW: 2,
      gridH: 2,
      hp: 90_000,
      maxHp: 90_000,
      breakGauge: 100,
      breakMax: 100,
    });
    boss.bossBreakImmune = true;
    run.monsters = [boss];
    shredBossBreakGauge(run, boss, 500);
    expect(boss.breakGauge).toBe(100);
    expect(boss.bossStunnedTurns ?? 0).toBe(0);

    boss.bossBreakImmune = false;
    shredBossBreakGauge(run, boss, 500);
    expect(boss.bossStunnedTurns).toBe(1);
  });

  it('A6: the turn-14 enrage slam cannot one-shot the hero', () => {
    const boss = makeMonster({ id: 'b', kind: 'boss_minotaur', isBoss: true, col: 2, row: 1 });
    boss.berserkTriggered = true;
    boss.phase2Triggered = true;
    const heroMaxHp = 820;
    const dmg = computeBossBoulderDamage(boss, getChapterById(1), 14, false, heroMaxHp);
    expect(dmg).toBeLessThanOrEqual(Math.round(heroMaxHp * BOSS_ENRAGE_MAX_HERO_HP_SHARE));
  });

  it('A5: shaman heals on a boss are small and never lift it back over 50%', () => {
    const run = createCombatRun(5, saveAtChapter(5), 'campaign', 77);
    run.props = [];
    run.heroHp = 1_000_000;
    run.heroMaxHp = 1_000_000;
    const boss = makeMonster({
      id: 'boss',
      kind: 'boss_minotaur',
      isBoss: true,
      col: 2,
      row: 0,
      gridW: 2,
      gridH: 2,
      hp: 45_000,
      maxHp: 100_000,
      actionPeriod: 0,
      phase2Triggered: true,
    });
    const shaman = makeMonster({
      id: 'sh',
      kind: 'shaman',
      col: 5,
      row: 0,
      isHealer: true,
      actionCd: 1,
      actionPeriod: 2,
    });
    run.monsters = [boss, shaman];
    run.ballDeck = [];
    run.phase = 'hero_catch_move';
    run.phaseElapsedMs = 0;
    run.phaseDurationMs = 1;
    for (let i = 0; i < 200 && (run.phase as string) !== 'aiming'; i += 1) stepCombatSimulation(run, 1 / 30);
    expect(boss.hp).toBeLessThanOrEqual(50_000);
    expect(boss.hp).toBeLessThanOrEqual(45_000 + Math.round(100_000 * SHAMAN_BOSS_HEAL_SHARE));
  });

  it('A12: full bag never auto-smelts T3+ gear to make room', () => {
    const inv: GearItemData[] = Array.from({ length: 80 }, (_, i) => ({
      uid: `t3_${i}`,
      slot: 'staff',
      tier: 3,
      level: 1,
    }));
    const res = insertGearDropIntoInventory(inv, { uid: 'new_t4', slot: 'ring', tier: 4, level: 1 });
    expect(res.addedToBag).toBe(false);
    expect(res.nextInventory.map((g) => g.uid)).toEqual(inv.map((g) => g.uid));

    const relicSave: PersistentSave = {
      ...saveAtChapter(10),
      inventory: inv,
      pityByBanner: { banner_relics: HARD_PITY_CAP - 1 },
    };
    const pulled = performSummonPull(relicSave, 'banner_relics', 1).nextSave;
    const remainingT3 = pulled.inventory.filter((g) => g.uid.startsWith('t3_')).length;
    expect(remainingT3).toBe(80);
  });

  it('A15: the mixed banner gives no relics/pets before their chapter', () => {
    let save: PersistentSave = { ...saveAtChapter(4), gems: 1_000_000 };
    for (let i = 0; i < 40; i += 1) {
      save = { ...save, pityByBanner: { ...(save.pityByBanner ?? {}), banner_mixed: HARD_PITY_CAP - 1 } };
      const { result, nextSave } = performSummonPull(save, 'banner_mixed', 10);
      expect(result.ok).toBe(true);
      for (const r of result.rolls) {
        expect(r.kind).not.toBe('relic_gear');
        expect(r.kind).not.toBe('pet');
      }
      save = nextSave;
    }
  });

  it('A16: pure heal cards are not offered at full HP', () => {
    const run = createCombatRun(5, saveAtChapter(5), 'campaign', 99);
    run.heroHp = run.heroMaxHp;
    for (let i = 0; i < 80; i += 1) {
      const offers = rollSkillChoices(run);
      expect(offers).toHaveLength(3);
      expect(offers.some((s) => s.id === 'emergency_heal')).toBe(false);
    }
  });

  it('C1/C2: campaign waves are varied (no repeats inside a chapter, many distinct layouts)', () => {
    const all = new Set<string>();
    let total = 0;
    for (let c = 2; c <= 100; c += 1) {
      const run = createCombatRun(c, createStarterSave(), 'campaign', 1);
      const ch = getChapterById(c);
      const inChapter = new Set<string>();
      for (let w = 1; w <= run.maxWaves; w += 1) {
        const sig = buildDynamicWaveBlueprint(run, w, ch)
          .map((x) => `${x.kind}@${x.col},${x.row}`)
          .sort()
          .join('|');
        expect(inChapter.has(sig)).toBe(false);
        inChapter.add(sig);
        all.add(sig.replace(/boss_[a-z]+/g, 'BOSS'));
        total += 1;
      }
    }
    // v7.0 had 390 distinct layouts out of ~1040 waves
    expect(all.size).toBeGreaterThan(total * 0.5);
  });

  it('A14: S-Relic 3-in-1 can consume locked same-name duplicates only with explicit mode', () => {
    const save = createStarterSave();
    save.unlockedChapter = 10;
    save.gold = 1_000_000;
    save.crystals = 1_000_000;
    save.relicAscendCores = 0;
    const mk = (uid: string, locked: boolean) => ({
      uid,
      slot: 'staff' as const,
      tier: 3 as const,
      level: 5,
      relicId: 'relic_staff_eternal' as const,
      ...(locked ? { locked: true } : {}),
    });
    save.inventory = [mk('main', false), mk('dup1', true), mk('dup2', true)];
    const target = { location: 'bag' as const, uid: 'main' };
    const preview = getRelicAscendPreview(save, target)!;
    expect(preview.canRelicMerge).toBe(false);
    expect(preview.lockedDuplicateCount).toBe(2);
    expect(preview.canRelicMergeWithLocked).toBe(true);
    expect(ascendRelicGearState(save, target, 'relic_merge').ok).toBe(false);
    expect(ascendRelicGearState(save, target, 'auto').ok).toBe(false);
    const res = ascendRelicGearState(save, target, 'relic_merge_locked');
    expect(res.ok).toBe(true);
    expect(res.updated?.tier).toBe(4);
    expect(res.nextSave.inventory.map((it) => it.uid)).toEqual([res.updated!.uid]);
  });

  it('C3: wave themes cover every realm and re-weight formation waves', () => {
    for (let realm = 1; realm <= 10; realm += 1) {
      const themes = CHAPTER_CONFIGS.filter((c) => c.realmId === realm).map((c) => c.waveThemeId);
      const distinct = new Set(themes.filter((t) => t !== 'none'));
      expect(distinct.size).toBe(realm === 1 ? 3 : CHAPTER_WAVE_THEME_ROTATION.length);
    }
    // milestone / raid stages and onboarding chapters stay standard
    for (const c of CHAPTER_CONFIGS) {
      if ([1, 3, 5, 7, 10].includes(c.stageIndexInRealm) || c.id < 6) {
        expect(c.waveThemeId).toBe('none');
      }
    }
    // a sniper_nest chapter fields more ranged units than its unthemed twin
    const themed = CHAPTER_CONFIGS.find((c) => c.waveThemeId === 'sniper_nest' && c.id > 20)!;
    const countRanged = (theme: typeof themed.waveThemeId) => {
      const ch = { ...themed, waveThemeId: theme };
      const run = createCombatRun(themed.id, createStarterSave(), 'campaign', 1);
      let n = 0;
      for (let w = 3; w < run.maxWaves - 1; w += 1) {
        n += buildDynamicWaveBlueprint(run, w, ch).filter(
          (sp) => sp.kind === 'archer' || sp.kind === 'frost_witch',
        ).length;
      }
      return n;
    };
    expect(countRanged('sniper_nest')).toBeGreaterThan(countRanged('none'));
  });

  it('C4: realm 2+ campaign bosses summon their realm signature monster (realm echo)', () => {
    const run = createCombatRun(20, saveAtChapter(20), 'campaign', 91);
    expect(run.realmId).toBe(2);
    run.props = [];
    run.heroHp = 1_000_000;
    run.heroMaxHp = 1_000_000;
    const boss = makeMonster({
      id: 'boss',
      kind: 'boss_dragon',
      isBoss: true,
      col: 2,
      row: 0,
      gridW: 2,
      gridH: 2,
      hp: 90_000,
      maxHp: 100_000,
      actionCd: 0,
      actionPeriod: 1,
    });
    run.monsters = [boss];
    run.ballDeck = [];
    run.phase = 'hero_catch_move';
    run.phaseElapsedMs = 0;
    run.phaseDurationMs = 1;
    for (let i = 0; i < 200 && (run.phase as string) !== 'aiming'; i += 1) stepCombatSimulation(run, 1 / 30);
    expect(boss.bossSkillCasts).toBe(1);
    expect(run.monsters.some((m) => m.kind === 'frost_revenant')).toBe(true);
  });

  it('C5: endless curses stack every 5 floors and add capped extra units', () => {
    expect(summarizeEndlessCurses(5).stacks).toBe(0);
    expect(summarizeEndlessCurses(6).stacks).toBe(1);
    expect(summarizeEndlessCurses(6).hpMult).toBeCloseTo(1.12);
    const deep = summarizeEndlessCurses(100);
    expect(deep.stacks).toBe(19);
    expect(deep.extraKinds.length).toBe(3);
    const run = createCombatRun(1, saveAtChapter(20), 'endless_tower', 5);
    const ch = getChapterById(0);
    const shallow = buildDynamicWaveBlueprint(run, 11, ch).length;
    const cursed = buildDynamicWaveBlueprint(run, 21, ch);
    expect(cursed.some((sp) => sp.kind === 'void_assassin')).toBe(true);
    expect(shallow).toBeGreaterThan(0);
    const cells = cursed.map((sp) => `${sp.col},${sp.row}`);
    expect(new Set(cells).size).toBe(cells.length);
  });
});

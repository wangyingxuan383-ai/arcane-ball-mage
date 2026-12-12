import { describe, expect, it } from 'vitest';
import {
  applyEndlessStartFloor,
  createCombatRun,
  getEndlessSkipStartFloor,
} from '../../src/core/combatEngine';
import {
  getEndlessCurses,
  getEndlessModifierForFloor,
  ENDLESS_CURSE_CYCLE,
} from '../../src/core/catalog';
import {
  CAMPAIGN_RUN_RELIC_CAP,
  ENDLESS_RUN_RELIC_CAP,
  applyRunRelicGrant,
  autoResolvePendingRelicChoices,
  getRunRelicCap,
  offerRunRelicChoice,
  resolveRunRelicChoice,
  rollRunRelicCandidates,
} from '../../src/core/engine/engineTypesAndState';
import { damageMonster } from '../../src/core/engine/damageAndMonsters';
import { applyFreezeToMonster } from '../../src/core/engine/damageAndMonsters';
import { RUN_RELIC_META, ALL_RUN_RELIC_IDS } from '../../src/core/mageArsenalCatalog';
import { computeEndlessTowerRewards } from '../../src/store/mageSummonLogic';
import { createStarterSave } from '../../src/store/useGameStore';

describe('v7.2 in-run content', () => {
  it('J1: relic offers are deterministic, distinct, unowned and skip relics the deck cannot use', () => {
    const a = createCombatRun(3, createStarterSave(), 'campaign', 4242);
    const b = createCombatRun(3, createStarterSave(), 'campaign', 4242);
    a.ballDeck = ['normal', 'normal', 'normal', 'normal', 'normal'];
    b.ballDeck = [...a.ballDeck];
    const ca = rollRunRelicCandidates(a, 77);
    expect(ca).toEqual(rollRunRelicCandidates(b, 77));
    expect(new Set(ca).size).toBe(ca.length);
    expect(ca.length).toBe(3);
    // no lightning/ice/split/fire balls → their relics are never offered
    for (const id of ca) {
      expect(['relic_storm_coil', 'relic_frost_crown', 'relic_split_prism', 'relic_ember_tinder']).not.toContain(id);
    }
    expect(ALL_RUN_RELIC_IDS).toHaveLength(24);
    expect(ALL_RUN_RELIC_IDS.filter((id) => RUN_RELIC_META[id].rarity === 'cursed')).toHaveLength(3);
  });

  it('J1: queued offers resolve one at a time; firing through auto-picks', () => {
    const run = createCombatRun(3, createStarterSave(), 'campaign', 99);
    expect(offerRunRelicChoice(run, 1)).toBe(true);
    expect(offerRunRelicChoice(run, 2)).toBe(true);
    const first = run.pendingRelicChoices![0]!;
    const second = run.pendingRelicChoices![1]!;
    // the two offers never share a relic
    expect(first.some((id) => second.includes(id))).toBe(false);
    expect(resolveRunRelicChoice(run, second[0]!)).toBe(false); // not the head offer
    expect(resolveRunRelicChoice(run, first[1]!)).toBe(true);
    expect(run.runRelics).toEqual([first[1]]);
    autoResolvePendingRelicChoices(run);
    expect(run.pendingRelicChoices).toEqual([]);
    expect(run.runRelics).toEqual([first[1], second[0]]);
  });

  it('J1: glass cannon trades 20% max HP for +35% damage', () => {
    const run = createCombatRun(3, createStarterSave(), 'campaign', 5);
    const hp = run.heroMaxHp;
    const atk = run.atkMultiplier;
    run.pendingRelicChoices = [['relic_glass_cannon']];
    resolveRunRelicChoice(run, 'relic_glass_cannon');
    expect(run.heroMaxHp).toBe(Math.round(hp * 0.8));
    expect(run.atkMultiplier).toBeCloseTo(atk + 0.35, 4);
  });

  it('J2: iron hide cuts non-crit hits by 30%, warded elites cannot be frozen', () => {
    const run = createCombatRun(5, createStarterSave(), 'campaign', 7);
    const m = run.monsters[0]!;
    m.hp = m.maxHp = 100000;
    m.affixes = ['iron_hide'];
    damageMonster(run, m, 1000, {});
    const nonCrit = 100000 - m.hp;
    m.hp = 100000;
    damageMonster(run, m, 1000, { isCrit: true });
    const crit = 100000 - m.hp;
    expect(nonCrit).toBeLessThan(crit);
    expect(nonCrit / crit).toBeCloseTo(0.7, 1);
    m.affixes = ['warded'];
    expect(applyFreezeToMonster(run, m, 2)).toBe(false);
    expect(m.frozenTurns).toBe(0);
  });

  it('J2: endless rotates the sky modifier every 5 floors and has 8 distinct curses', () => {
    expect(getEndlessModifierForFloor(1)).toBe(getEndlessModifierForFloor(5));
    expect(getEndlessModifierForFloor(6)).not.toBe(getEndlessModifierForFloor(5));
    expect(ENDLESS_CURSE_CYCLE).toHaveLength(8);
    expect(new Set(ENDLESS_CURSE_CYCLE.map((c) => c.desc)).size).toBe(8);
    expect(getEndlessCurses(5)).toHaveLength(0);
    expect(getEndlessCurses(6)).toHaveLength(1);
  });

  it('J2: endless skip-ahead start: floor, level catch-up, relic offers, no gold for skipped floors', () => {
    expect(getEndlessSkipStartFloor(4)).toBe(1);
    expect(getEndlessSkipStartFloor(25)).toBe(20);
    const run = createCombatRun(0, createStarterSave(), 'endless_tower', 31337);
    applyEndlessStartFloor(run, 20);
    expect(run.wave).toBe(20);
    expect(run.endlessStartFloor).toBe(20);
    expect(run.level).toBe(16);
    expect(run.pendingLevelUps).toBe(15);
    expect(run.phase).toBe('skill_picker');
    expect(run.pendingRelicChoices).toHaveLength(4);
    expect(run.monsters.length).toBeGreaterThan(0);

    const fresh = computeEndlessTowerRewards(25, 22, { goldCollected: 0, gemsCollected: 0, crystalsCollected: 0 });
    const skipped = computeEndlessTowerRewards(25, 22, {
      goldCollected: 0,
      gemsCollected: 0,
      crystalsCollected: 0,
      endlessStartFloor: 20,
    });
    expect(skipped.bonusGold).toBeLessThan(fresh.bonusGold);
    expect(skipped.bonusGems).toBe(0); // no new record either way
  });

  it('enforces 3-relic cap in campaign/bounty, 6-relic cap in endless, per-wave dedupe, 3-wave elite cooldown, and skips final-wave victory drop', () => {
    const save = createStarterSave();

    // 1. Campaign & Daily Bounty cap = 3
    const campRun = createCombatRun(5, save, 'campaign', 1234);
    expect(getRunRelicCap(campRun)).toBe(CAMPAIGN_RUN_RELIC_CAP);
    expect(CAMPAIGN_RUN_RELIC_CAP).toBe(3);
    expect(offerRunRelicChoice(campRun, 1)).toBe(true);
    expect(offerRunRelicChoice(campRun, 2)).toBe(true);
    expect(offerRunRelicChoice(campRun, 3)).toBe(true);
    // 4th queued offer is rejected while already at 3 slots
    expect(offerRunRelicChoice(campRun, 4)).toBe(false);
    autoResolvePendingRelicChoices(campRun);
    expect(campRun.runRelics).toHaveLength(3);
    expect(offerRunRelicChoice(campRun, 5)).toBe(false);
    expect(applyRunRelicGrant(campRun, 'relic_lucky_coin')).toBe(false);
    expect(campRun.runRelics).toHaveLength(3);

    const bountyRun = createCombatRun(5, save, 'daily_bounty', 2345);
    expect(getRunRelicCap(bountyRun)).toBe(3);

    // 2. Endless cap = 6 (skip-ahead to floor 40 caps catch-up offers at 6 instead of 8)
    const endlessRun = createCombatRun(0, save, 'endless_tower', 3456);
    expect(getRunRelicCap(endlessRun)).toBe(ENDLESS_RUN_RELIC_CAP);
    expect(ENDLESS_RUN_RELIC_CAP).toBe(6);
    applyEndlessStartFloor(endlessRun, 40);
    expect(endlessRun.pendingRelicChoices).toHaveLength(6);
    expect(endlessRun.lastRelicDropWave).toBe(40);
    expect(offerRunRelicChoice(endlessRun, 99)).toBe(false);

    // 3. Per-wave dedupe & 3-wave elite cooldown on monster death
    const paceRun = createCombatRun(5, save, 'campaign', 5555);
    paceRun.wave = 6;
    paceRun.maxWaves = 12;
    paceRun.activeSetCounts = { fortune_seeker: 4 };
    const mini = {
      ...paceRun.monsters[0]!,
      id: 'mini_w6',
      isMiniBoss: true,
      isElite: false,
      isBoss: false,
      hp: 10,
      maxHp: 10,
    };
    const escortElite = {
      ...paceRun.monsters[0]!,
      id: 'elite_w6',
      isMiniBoss: false,
      isElite: true,
      isBoss: false,
      hp: 10,
      maxHp: 10,
    };
    paceRun.monsters = [mini, escortElite];
    damageMonster(paceRun, mini, 999, {});
    expect(paceRun.pendingRelicChoices).toHaveLength(1);
    expect(paceRun.lastRelicDropWave).toBe(6);

    // Same wave elite cannot drop a second relic
    damageMonster(paceRun, escortElite, 999, {});
    expect(paceRun.pendingRelicChoices).toHaveLength(1);

    // Wave 7 & 8 (within 3-wave cooldown) elites cannot drop either
    for (const cdWave of [7, 8]) {
      paceRun.wave = cdWave;
      const cdElite = {
        ...escortElite,
        id: `elite_w${cdWave}`,
        hp: 10,
        maxHp: 10,
      };
      paceRun.monsters = [cdElite];
      damageMonster(paceRun, cdElite, 999, {});
      expect(paceRun.pendingRelicChoices).toHaveLength(1);
    }

    // 4. Final-wave campaign boss kill skips useless post-victory relic offer
    const finalRun = createCombatRun(5, save, 'campaign', 7777);
    finalRun.wave = finalRun.maxWaves;
    const finalBoss = {
      ...finalRun.monsters[0]!,
      id: 'boss_final',
      isBoss: true,
      isMiniBoss: false,
      isElite: false,
      hp: 10,
      maxHp: 10,
    };
    finalRun.monsters = [finalBoss];
    damageMonster(finalRun, finalBoss, 999, {});
    expect(finalRun.pendingRelicChoices ?? []).toHaveLength(0);

    // Endless Floor 10 boss kill DOES drop a relic (since Endless continues past Floor 10)
    const endlessBossRun = createCombatRun(0, save, 'endless_tower', 8888);
    endlessBossRun.wave = 10;
    const endlessBoss = {
      ...endlessBossRun.monsters[0]!,
      id: 'endless_boss_10',
      isBoss: true,
      isMiniBoss: false,
      isElite: false,
      hp: 10,
      maxHp: 10,
    };
    endlessBossRun.monsters = [endlessBoss];
    damageMonster(endlessBossRun, endlessBoss, 999, {});
    expect(endlessBossRun.pendingRelicChoices).toHaveLength(1);
    expect(endlessBossRun.lastRelicDropWave).toBe(10);
  });
});

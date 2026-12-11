import { describe, expect, it } from 'vitest';
import { createDefaultStarterSave, exportSaveCode, previewSaveCode } from '../../src/store/savePersistence';
import {
  ACHIEVEMENTS,
  claimAchievement,
  claimActivityChest,
  claimLoginReward,
  claimQuest,
  countClaimableProgress,
  getDailyActivity,
  recordQuestProgress,
  rollQuestState,
  weekKeyFromDayKey,
} from '../../src/store/questLogic';
import { computeCollectionBonus } from '../../src/core/catalog';

const D1 = '2026-12-07'; // Monday
const D2 = '2026-12-08';
const NEXT_WEEK = '2026-12-14';

describe('v7.2 quests / achievements / login', () => {
  it('week key is the Monday of the week', () => {
    expect(weekKeyFromDayKey('2026-12-07')).toBe('2026-12-07');
    expect(weekKeyFromDayKey('2026-12-13')).toBe('2026-12-07');
    expect(weekKeyFromDayKey('2026-12-14')).toBe('2026-12-14');
  });

  it('daily progress, claims and activity chests; resets next day, weekly survives within week', () => {
    let s = createDefaultStarterSave();
    s = recordQuestProgress(s, 'battles_won', 2, D1);
    s = recordQuestProgress(s, 'monsters_killed', 60, D1);
    expect(claimQuest(s, 'd_boss', D1).ok).toBe(false);
    s = claimQuest(s, 'd_win', D1).nextSave;
    s = claimQuest(s, 'd_kill', D1).nextSave;
    expect(claimQuest(s, 'd_win', D1).ok).toBe(false); // no double claim
    expect(getDailyActivity(s.questState)).toBe(40);
    const gems = s.gems;
    const chest = claimActivityChest(s, 40, D1);
    expect(chest.ok).toBe(true);
    expect(chest.nextSave.gems).toBe(gems + 20);
    expect(claimActivityChest(chest.nextSave, 80, D1).ok).toBe(false);
    s = chest.nextSave;

    const rolled = rollQuestState(s.questState, D2);
    expect(rolled.daily).toEqual({});
    expect(rolled.claimedDaily).toEqual([]);
    expect(rolled.weekly.battles_won).toBe(2);
    expect(rollQuestState(s.questState, NEXT_WEEK).weekly).toEqual({});
    expect(s.lifetimeStats?.battlesWon).toBe(2);
    expect(s.lifetimeStats?.monstersKilled).toBe(60);
  });

  it('weekly quest pays its reward directly', () => {
    let s = createDefaultStarterSave();
    s = recordQuestProgress(s, 'summons', 20, D1);
    const scrolls = s.wishScrolls ?? 0;
    const r = claimQuest(s, 'w_summon', D2);
    expect(r.ok).toBe(true);
    expect(r.nextSave.wishScrolls).toBe(scrolls + 1);
  });

  it('login calendar: once per day, cycles through 7 days', () => {
    let s = createDefaultStarterSave();
    const gold = s.gold;
    const r1 = claimLoginReward(s, D1);
    expect(r1.ok).toBe(true);
    expect(r1.nextSave.gold).toBe(gold + 1000);
    expect(claimLoginReward(r1.nextSave, D1).ok).toBe(false);
    s = r1.nextSave;
    for (let d = 2; d <= 7; d += 1) {
      s = claimLoginReward(s, `2026-12-${String(6 + d).padStart(2, '0')}`).nextSave;
    }
    expect(s.loginState?.cycleDay).toBe(6);
    s = claimLoginReward(s, '2026-12-14').nextSave;
    expect(s.loginState?.cycleDay).toBe(0);
  });

  it('achievements: claim once when progress reaches target; badge count', () => {
    let s = createDefaultStarterSave();
    expect(claimAchievement(s, 'ach_kills_100').ok).toBe(false);
    s = recordQuestProgress(s, 'monsters_killed', 150, D1);
    expect(countClaimableProgress(s, D1)).toBeGreaterThanOrEqual(2); // achievement + login
    const r = claimAchievement(s, 'ach_kills_100');
    expect(r.ok).toBe(true);
    expect(claimAchievement(r.nextSave, 'ach_kills_100').ok).toBe(false);
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(40);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
  });

  it('new save fields survive export / import of a save code', () => {
    let s = createDefaultStarterSave();
    s = recordQuestProgress(s, 'battles_won', 3, D1);
    s = claimLoginReward(s, D1).nextSave;
    s = recordQuestProgress(s, 'monsters_killed', 120, D1);
    s = claimAchievement(s, 'ach_kills_100').nextSave;
    const res = previewSaveCode(exportSaveCode(s));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.save.questState?.daily.battles_won).toBe(3);
    expect(res.save.lifetimeStats?.monstersKilled).toBe(120);
    expect(res.save.claimedAchievementIds).toEqual(['ach_kills_100']);
    expect(res.save.loginState?.lastClaimDayKey).toBe(D1);
  });

  it('collection bonus counts non-starter mages, pets and S-relics', () => {
    const s = createDefaultStarterSave();
    const base = computeCollectionBonus(s);
    expect(base.mages).toBe(0);
    const more = {
      ...s,
      mages: { ...s.mages, tide_siren: { ...s.mages!.arcane_apprentice, unlocked: true } },
      unlockedPets: { ...s.unlockedPets, frost_wyrm: 1 },
    };
    const b = computeCollectionBonus(more as typeof s);
    expect(b.mages).toBe(1);
    expect(b.legendMages).toBe(1);
    expect(b.atkPct).toBeCloseTo(base.atkPct + 0.02, 4);
    expect(b.hpPct).toBeGreaterThan(base.hpPct);
  });
});

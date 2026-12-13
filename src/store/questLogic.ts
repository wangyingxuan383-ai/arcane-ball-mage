/**
 * v7.2 out-of-run progression: daily / weekly quests with activity chests, lifetime stats and
 * achievements, and a 7-day login calendar. Pure functions over PersistentSave so the store,
 * tests and save migration can all use them.
 */
import type {
  LifetimeStats,
  LoginCalendarState,
  PersistentSave,
  QuestMetric,
  QuestState,
} from '../core/contracts';
import { ALL_PET_IDS } from '../core/catalog';
import {
  ALL_MAGE_IDS,
  ALL_RELIC_GEAR_IDS,
  MAGE_HERO_META,
  getLocalDayKey,
} from '../core/mageArsenalCatalog';

export interface QuestReward {
  gold?: number;
  gems?: number;
  crystals?: number;
  wishScrolls?: number;
}

export interface QuestDef {
  id: string;
  metric: QuestMetric;
  target: number;
  title: string;
  icon: string;
  /** daily quests pay activity points; weekly quests pay a reward directly */
  activity?: number;
  reward?: QuestReward;
}

export const DAILY_QUESTS: readonly QuestDef[] = [
  { id: 'd_win', metric: 'battles_won', target: 2, title: '赢得 2 场战斗', icon: '⚔️', activity: 20 },
  { id: 'd_kill', metric: 'monsters_killed', target: 60, title: '击败 60 名魔物', icon: '💀', activity: 20 },
  { id: 'd_boss', metric: 'bosses_defeated', target: 1, title: '击败 1 名首领', icon: '👑', activity: 15 },
  { id: 'd_summon', metric: 'summons', target: 1, title: '进行 1 次召唤', icon: '🔮', activity: 15 },
  { id: 'd_upgrade', metric: 'upgrades', target: 2, title: '升级法师/圣兽/装备 2 次', icon: '⬆️', activity: 15 },
  { id: 'd_sweep', metric: 'sweeps', target: 1, title: '扫荡或领取巡逻 1 次', icon: '🧹', activity: 15 },
];

export const WEEKLY_QUESTS: readonly QuestDef[] = [
  { id: 'w_win', metric: 'battles_won', target: 12, title: '本周赢得 12 场战斗', icon: '⚔️', reward: { gems: 60 } },
  { id: 'w_kill', metric: 'monsters_killed', target: 800, title: '本周击败 800 名魔物', icon: '💀', reward: { gems: 60 } },
  { id: 'w_boss', metric: 'bosses_defeated', target: 8, title: '本周击败 8 名首领', icon: '👑', reward: { crystals: 20 } },
  { id: 'w_summon', metric: 'summons', target: 20, title: '本周召唤 20 次', icon: '🔮', reward: { wishScrolls: 1 } },
  { id: 'w_endless', metric: 'endless_floors', target: 15, title: '本周在无尽魔塔通过 15 层', icon: '🗼', reward: { gems: 60 } },
  { id: 'w_bounty', metric: 'bounties', target: 3, title: '本周完成 3 次每日悬赏', icon: '🎯', reward: { gems: 60 } },
];

export const ACTIVITY_CHESTS: readonly { at: number; reward: QuestReward }[] = [
  { at: 40, reward: { gold: 600, gems: 20 } },
  { at: 80, reward: { crystals: 10, gems: 20 } },
  { at: 100, reward: { wishScrolls: 1 } },
];

export const LOGIN_CALENDAR_REWARDS: readonly QuestReward[] = [
  { gold: 1000 },
  { gems: 30 },
  { crystals: 10 },
  { gold: 2000 },
  { gems: 50 },
  { crystals: 20 },
  { wishScrolls: 1 },
];

// ---------------------------------------------------------------------------
// keys & defaults
// ---------------------------------------------------------------------------

/** ISO-ish week key from a YYYY-MM-DD day key: the Monday of that week. */
export function weekKeyFromDayKey(dayKey: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey || '');
  if (!m) return '';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

export function createDefaultQuestState(dayKey = ''): QuestState {
  return {
    dayKey,
    weekKey: weekKeyFromDayKey(dayKey),
    daily: {},
    weekly: {},
    claimedDaily: [],
    claimedWeekly: [],
    claimedChests: [],
  };
}

export function createDefaultLifetimeStats(): LifetimeStats {
  return {
    battlesWon: 0,
    monstersKilled: 0,
    bossesDefeated: 0,
    summons: 0,
    upgrades: 0,
    relicsObtained: 0,
    endlessFloors: 0,
  };
}

export function createDefaultLoginState(): LoginCalendarState {
  return { lastClaimDayKey: '', cycleDay: 0 };
}

const nonNeg = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 200) : [];
const QUEST_METRICS: readonly QuestMetric[] = [
  'battles_won',
  'monsters_killed',
  'bosses_defeated',
  'summons',
  'upgrades',
  'sweeps',
  'endless_floors',
  'bounties',
];
const metricRecord = (v: unknown): Partial<Record<QuestMetric, number>> => {
  const out: Partial<Record<QuestMetric, number>> = {};
  if (!v || typeof v !== 'object') return out;
  for (const k of QUEST_METRICS) {
    const n = nonNeg((v as Record<string, unknown>)[k]);
    if (n > 0) out[k] = n;
  }
  return out;
};

export function sanitizeQuestState(raw: unknown): QuestState {
  if (!raw || typeof raw !== 'object') return createDefaultQuestState();
  const r = raw as Record<string, unknown>;
  const dayKey = typeof r.dayKey === 'string' ? r.dayKey : '';
  return {
    dayKey,
    weekKey: typeof r.weekKey === 'string' ? r.weekKey : weekKeyFromDayKey(dayKey),
    daily: metricRecord(r.daily),
    weekly: metricRecord(r.weekly),
    claimedDaily: strList(r.claimedDaily),
    claimedWeekly: strList(r.claimedWeekly),
    claimedChests: Array.isArray(r.claimedChests)
      ? r.claimedChests.filter((x): x is number => typeof x === 'number' && Number.isFinite(x))
      : [],
  };
}

export function sanitizeLifetimeStats(raw: unknown): LifetimeStats {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    battlesWon: nonNeg(r.battlesWon),
    monstersKilled: nonNeg(r.monstersKilled),
    bossesDefeated: nonNeg(r.bossesDefeated),
    summons: nonNeg(r.summons),
    upgrades: nonNeg(r.upgrades),
    relicsObtained: nonNeg(r.relicsObtained),
    endlessFloors: nonNeg(r.endlessFloors),
  };
}

export function sanitizeLoginState(raw: unknown): LoginCalendarState {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    lastClaimDayKey: typeof r.lastClaimDayKey === 'string' ? r.lastClaimDayKey : '',
    cycleDay: Math.min(6, nonNeg(r.cycleDay)),
  };
}

export function sanitizeAchievementIds(raw: unknown): string[] {
  return strList(raw).filter((id) => ACHIEVEMENTS.some((a) => a.id === id));
}

// ---------------------------------------------------------------------------
// rollover & progress
// ---------------------------------------------------------------------------

/** Resets daily (and weekly) progress when the day (week) key changed. */
export function rollQuestState(state: QuestState | undefined, dayKey: string): QuestState {
  const cur = state ?? createDefaultQuestState(dayKey);
  const weekKey = weekKeyFromDayKey(dayKey);
  let next = cur;
  if (cur.dayKey !== dayKey) {
    next = { ...next, dayKey, daily: {}, claimedDaily: [], claimedChests: [] };
  }
  if (cur.weekKey !== weekKey) {
    next = { ...next, weekKey, weekly: {}, claimedWeekly: [] };
  }
  return next;
}

const METRIC_TO_STAT: Partial<Record<QuestMetric, keyof LifetimeStats>> = {
  battles_won: 'battlesWon',
  monsters_killed: 'monstersKilled',
  bosses_defeated: 'bossesDefeated',
  summons: 'summons',
  upgrades: 'upgrades',
  endless_floors: 'endlessFloors',
};

/** Adds progress to daily + weekly quests and the lifetime counters. */
export function recordQuestProgress(
  save: PersistentSave,
  metric: QuestMetric,
  amount: number,
  dayKey: string,
): PersistentSave {
  const add = Math.max(0, Math.floor(amount));
  if (add <= 0) return save;
  const q = rollQuestState(save.questState, dayKey);
  const stats = sanitizeLifetimeStats(save.lifetimeStats);
  const statKey = METRIC_TO_STAT[metric];
  return {
    ...save,
    questState: {
      ...q,
      daily: { ...q.daily, [metric]: (q.daily[metric] ?? 0) + add },
      weekly: { ...q.weekly, [metric]: (q.weekly[metric] ?? 0) + add },
    },
    lifetimeStats: statKey ? { ...stats, [statKey]: stats[statKey] + add } : stats,
  };
}

export function bumpLifetimeStat(
  save: PersistentSave,
  key: keyof LifetimeStats,
  amount: number,
): PersistentSave {
  const add = Math.max(0, Math.floor(amount));
  if (add <= 0) return save;
  const stats = sanitizeLifetimeStats(save.lifetimeStats);
  return { ...save, lifetimeStats: { ...stats, [key]: stats[key] + add } };
}

export function getDailyActivity(state: QuestState | undefined): number {
  if (!state) return 0;
  return DAILY_QUESTS.filter((q) => state.claimedDaily.includes(q.id)).reduce(
    (a, q) => a + (q.activity ?? 0),
    0,
  );
}

function applyReward(save: PersistentSave, r: QuestReward): PersistentSave {
  return {
    ...save,
    gold: save.gold + (r.gold ?? 0),
    gems: save.gems + (r.gems ?? 0),
    crystals: save.crystals + (r.crystals ?? 0),
    wishScrolls: (save.wishScrolls ?? 0) + (r.wishScrolls ?? 0),
  };
}

export type ClaimResult = { ok: boolean; nextSave: PersistentSave; reward?: QuestReward };

export function claimQuest(save: PersistentSave, questId: string, dayKey: string): ClaimResult {
  const q = rollQuestState(save.questState, dayKey);
  const daily = DAILY_QUESTS.find((d) => d.id === questId);
  const weekly = WEEKLY_QUESTS.find((w) => w.id === questId);
  if (daily) {
    if (q.claimedDaily.includes(questId) || (q.daily[daily.metric] ?? 0) < daily.target) {
      return { ok: false, nextSave: save };
    }
    return {
      ok: true,
      nextSave: { ...save, questState: { ...q, claimedDaily: [...q.claimedDaily, questId] } },
    };
  }
  if (weekly) {
    if (q.claimedWeekly.includes(questId) || (q.weekly[weekly.metric] ?? 0) < weekly.target) {
      return { ok: false, nextSave: save };
    }
    const next = applyReward(
      { ...save, questState: { ...q, claimedWeekly: [...q.claimedWeekly, questId] } },
      weekly.reward ?? {},
    );
    return { ok: true, nextSave: next, reward: weekly.reward };
  }
  return { ok: false, nextSave: save };
}

export function claimActivityChest(save: PersistentSave, at: number, dayKey: string): ClaimResult {
  const q = rollQuestState(save.questState, dayKey);
  const chest = ACTIVITY_CHESTS.find((c) => c.at === at);
  if (!chest || q.claimedChests.includes(at) || getDailyActivity(q) < at) {
    return { ok: false, nextSave: save };
  }
  return {
    ok: true,
    nextSave: applyReward({ ...save, questState: { ...q, claimedChests: [...q.claimedChests, at] } }, chest.reward),
    reward: chest.reward,
  };
}

// ---------------------------------------------------------------------------
// login calendar
// ---------------------------------------------------------------------------

export function canClaimLogin(save: PersistentSave, dayKey: string): boolean {
  return sanitizeLoginState(save.loginState).lastClaimDayKey !== dayKey && Boolean(dayKey);
}

export function claimLoginReward(save: PersistentSave, dayKey: string): ClaimResult {
  if (!canClaimLogin(save, dayKey)) return { ok: false, nextSave: save };
  const st = sanitizeLoginState(save.loginState);
  const day = st.lastClaimDayKey ? (st.cycleDay + 1) % 7 : 0;
  const reward = LOGIN_CALENDAR_REWARDS[day]!;
  return {
    ok: true,
    nextSave: applyReward({ ...save, loginState: { lastClaimDayKey: dayKey, cycleDay: day } }, reward),
    reward,
  };
}

/** The cycle slot today's claim would pay (for the calendar UI). */
export function getNextLoginDay(save: PersistentSave): number {
  const st = sanitizeLoginState(save.loginState);
  return st.lastClaimDayKey ? (st.cycleDay + 1) % 7 : 0;
}

// ---------------------------------------------------------------------------
// achievements
// ---------------------------------------------------------------------------

export interface AchievementDef {
  id: string;
  title: string;
  icon: string;
  target: number;
  reward: QuestReward;
  progress: (save: PersistentSave) => number;
}

const stat = (k: keyof LifetimeStats) => (s: PersistentSave) => sanitizeLifetimeStats(s.lifetimeStats)[k];
const magesOwned = (s: PersistentSave) => ALL_MAGE_IDS.filter((id) => s.mages?.[id]?.unlocked).length;
const legendMagesOwned = (s: PersistentSave) =>
  ALL_MAGE_IDS.filter((id) => s.mages?.[id]?.unlocked && MAGE_HERO_META[id]?.rarity === 5).length;
const petsOwned = (s: PersistentSave) => ALL_PET_IDS.filter((id) => (s.unlockedPets?.[id] ?? 0) >= 1).length;
const VALID_RELIC_GEAR_IDS: ReadonlySet<string> = new Set<string>(ALL_RELIC_GEAR_IDS);
const sRelicsOwned = (s: PersistentSave) => {
  const ids = new Set<string>();
  for (const piece of Object.values(s.equipped ?? {})) {
    if (piece?.relicId && VALID_RELIC_GEAR_IDS.has(piece.relicId)) ids.add(piece.relicId);
  }
  for (const piece of s.inventory ?? []) {
    if (piece?.relicId && VALID_RELIC_GEAR_IDS.has(piece.relicId)) ids.add(piece.relicId);
  }
  for (const cid of s.discoveredCodexIds ?? []) {
    if (typeof cid === 'string' && cid.startsWith('relic_gear:')) {
      const rid = cid.slice('relic_gear:'.length);
      if (VALID_RELIC_GEAR_IDS.has(rid)) ids.add(rid);
    }
  }
  return ids.size;
};

function tiered(
  prefix: string,
  icon: string,
  label: (n: number) => string,
  targets: number[],
  gems: number[],
  progress: (s: PersistentSave) => number,
): AchievementDef[] {
  return targets.map((t, i) => ({
    id: `${prefix}_${t}`,
    title: label(t),
    icon,
    target: t,
    reward: i === targets.length - 1 ? { gems: gems[i]!, wishScrolls: 1 } : { gems: gems[i]! },
    progress,
  }));
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  ...tiered('ach_kills', '💀', (n) => `累计击败 ${n} 名魔物`, [100, 1000, 5000, 20000, 50000], [20, 40, 60, 80, 120], stat('monstersKilled')),
  ...tiered('ach_wins', '⚔️', (n) => `累计赢得 ${n} 场战斗`, [1, 10, 50, 200, 500], [10, 30, 50, 80, 120], stat('battlesWon')),
  ...tiered('ach_bosses', '👑', (n) => `累计击败 ${n} 名首领`, [1, 10, 50, 150], [20, 40, 70, 120], stat('bossesDefeated')),
  ...tiered('ach_summons', '🔮', (n) => `累计召唤 ${n} 次`, [10, 50, 200, 500], [20, 40, 70, 120], stat('summons')),
  ...tiered('ach_upgrades', '⬆️', (n) => `累计升级 ${n} 次`, [10, 100, 500], [20, 50, 100], stat('upgrades')),
  ...tiered('ach_relics', '🏺', (n) => `局内累计获得 ${n} 件秘宝`, [10, 50, 200], [20, 50, 100], stat('relicsObtained')),
  ...tiered('ach_endless', '🗼', (n) => `无尽魔塔最高到达第 ${n} 层`, [10, 20, 30, 50], [30, 50, 80, 120], (s) => s.endlessBestWave ?? 0),
  ...tiered('ach_chapter', '🗺️', (n) => `解锁第 ${n} 章`, [10, 20, 30, 50, 75, 100], [20, 30, 40, 60, 80, 150], (s) => s.unlockedChapter ?? 1),
  ...tiered('ach_mages', '🧙', (n) => `招募 ${n} 位法师`, [2, 4, 6, 8, 10], [20, 30, 50, 80, 120], magesOwned),
  ...tiered('ach_legend', '🌟', (n) => `招募 ${n} 位传说大魔导`, [1, 3, 5], [40, 80, 150], legendMagesOwned),
  ...tiered('ach_pets', '🐾', (n) => `契约 ${n} 只圣兽`, [1, 3, 5, 7], [20, 40, 70, 120], petsOwned),
  ...tiered('ach_srelic', '👑', (n) => `收集 ${n} 种 S 神装`, [1, 6, 12, 18], [30, 60, 100, 150], sRelicsOwned),
];

export function isAchievementClaimable(save: PersistentSave, id: string): boolean {
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (!a) return false;
  if ((save.claimedAchievementIds ?? []).includes(id)) return false;
  return a.progress(save) >= a.target;
}

export function claimAchievement(save: PersistentSave, id: string): ClaimResult {
  if (!isAchievementClaimable(save, id)) return { ok: false, nextSave: save };
  const a = ACHIEVEMENTS.find((x) => x.id === id)!;
  return {
    ok: true,
    nextSave: applyReward({ ...save, claimedAchievementIds: [...(save.claimedAchievementIds ?? []), id] }, a.reward),
    reward: a.reward,
  };
}

/** Number of things waiting to be claimed (lobby red dot). */
export function countClaimableProgress(save: PersistentSave, dayKey: string): number {
  const q = rollQuestState(save.questState, dayKey);
  let n = 0;
  for (const d of DAILY_QUESTS) if (!q.claimedDaily.includes(d.id) && (q.daily[d.metric] ?? 0) >= d.target) n += 1;
  for (const w of WEEKLY_QUESTS) if (!q.claimedWeekly.includes(w.id) && (q.weekly[w.metric] ?? 0) >= w.target) n += 1;
  const act = getDailyActivity(q);
  for (const c of ACTIVITY_CHESTS) if (!q.claimedChests.includes(c.at) && act >= c.at) n += 1;
  const claimed = new Set(save.claimedAchievementIds);
  for (const a of ACHIEVEMENTS) if (!claimed.has(a.id) && a.progress(save) >= a.target) n += 1;
  if (canClaimLogin(save, dayKey)) n += 1;
  return n;
}

export interface QuestTabBadgeFlags {
  daily: boolean;
  weekly: boolean;
  achievements: boolean;
  login: boolean;
}

export function getQuestTabBadgeFlags(
  save: PersistentSave,
  todayKey: string = getLocalDayKey(),
): QuestTabBadgeFlags {
  const q = rollQuestState(save.questState, todayKey);
  const act = getDailyActivity(q);
  const daily =
    DAILY_QUESTS.some((d) => !q.claimedDaily.includes(d.id) && (q.daily[d.metric] ?? 0) >= d.target) ||
    ACTIVITY_CHESTS.some((c) => !q.claimedChests.includes(c.at) && act >= c.at);
  const weekly = WEEKLY_QUESTS.some(
    (w) => !q.claimedWeekly.includes(w.id) && (q.weekly[w.metric] ?? 0) >= w.target,
  );
  const claimed = new Set(save.claimedAchievementIds);
  const achievements = ACHIEVEMENTS.some((a) => !claimed.has(a.id) && a.progress(save) >= a.target);
  const login = canClaimLogin(save, todayKey);
  return { daily, weekly, achievements, login };
}

export function formatQuestReward(r: QuestReward | undefined): string {
  if (!r) return '';
  const parts: string[] = [];
  if (r.gold) parts.push(`💰${r.gold}`);
  if (r.gems) parts.push(`💎${r.gems}`);
  if (r.crystals) parts.push(`🔷${r.crystals}`);
  if (r.wishScrolls) parts.push(`📜×${r.wishScrolls}`);
  return parts.join(' ');
}

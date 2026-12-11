import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn(async () => ({ value: null })),
    set: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
  },
}));

import { createCombatRun } from '../../src/core/combatEngine';
import { getCounters, snapshotTurnCounters } from '../../src/core/engine/engineTypesAndState';
import { getLocalDayKey } from '../../src/core/mageArsenalCatalog';
import {
  AUTOSAVE_RUN_KEY,
  CHECKPOINT_VERSION,
  MAX_CHECKPOINT_CRASHES,
  loadAutoSavedRun,
  noteCheckpointCrash,
  parseAutoSavedRunJson,
} from '../../src/store/checkpointPersistence';
import { smeltInventoryItemState } from '../../src/store/gearVaultLogic';
import { computeEndlessTowerRewards } from '../../src/store/mageSummonLogic';
import {
  LAST_GOOD_BACKUP_KEY,
  SAVE_STORAGE_KEY,
  createDefaultStarterSave,
  dedupeGearUids,
  loadSaveSyncFromLocalStorage,
  migrateSaveToLatest,
  serializeSaveSafely,
} from '../../src/store/savePersistence';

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

describe('v7.1 robustness: saves, checkpoints, clocks', () => {
  let storage: MemoryStorage;

  beforeEach(() => {
    storage = new MemoryStorage();
    vi.stubGlobal('window', { localStorage: storage });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('E1: a NaN currency is written as 0 and a null gold no longer wipes the save', () => {
    const save = { ...createDefaultStarterSave(), unlockedChapter: 37, gold: Number.NaN, gems: Infinity };
    const raw = serializeSaveSafely(save);
    const parsed = JSON.parse(raw) as { gold: number; gems: number };
    expect(parsed.gold).toBe(0);
    expect(parsed.gems).toBe(0);

    // legacy corrupted payload written by JSON.stringify(NaN) -> gold: null
    const legacy = JSON.parse(JSON.stringify({ ...createDefaultStarterSave(), unlockedChapter: 37 })) as Record<
      string,
      unknown
    >;
    legacy.gold = null;
    const migrated = migrateSaveToLatest(legacy);
    expect(migrated.ok).toBe(true);
    expect(migrated.save.unlockedChapter).toBe(37);
    expect(migrated.save.gold).toBe(0);
  });

  it('E1: an unreadable save falls back to the last save that loaded fine', () => {
    const good = { ...createDefaultStarterSave(), unlockedChapter: 22 };
    storage.setItem(SAVE_STORAGE_KEY, serializeSaveSafely(good));
    expect(loadSaveSyncFromLocalStorage().unlockedChapter).toBe(22);
    expect(storage.getItem(LAST_GOOD_BACKUP_KEY)).not.toBeNull();

    storage.setItem(SAVE_STORAGE_KEY, '{ not json');
    expect(loadSaveSyncFromLocalStorage().unlockedChapter).toBe(22);
  });

  it('E5: duplicate gear uids are re-numbered and smelting removes only one piece', () => {
    const save = createDefaultStarterSave();
    const dupA = { uid: 'dup', slot: 'ring' as const, tier: 1 as const, level: 1 };
    const dupB = { uid: 'dup', slot: 'ring' as const, tier: 1 as const, level: 2 };
    const fixed = dedupeGearUids({ ...save, inventory: [dupA, dupB] });
    const uids = fixed.inventory.map((g) => g.uid);
    expect(new Set(uids).size).toBe(2);

    // even without dedupe, smelting only removes the targeted object
    const res = smeltInventoryItemState({ ...save, unlockedChapter: 10, inventory: [dupA, dupB] }, 'dup');
    expect(res.ok).toBe(true);
    expect(res.nextSave.inventory).toHaveLength(1);
  });

  it('E5: a patrol claim time in the future is clamped to now on load', () => {
    const now = Date.now();
    const raw = JSON.parse(serializeSaveSafely(createDefaultStarterSave())) as Record<string, unknown>;
    raw.patrolState = { lastClaimAtMs: now + 30 * 86_400_000, quickPatrolDayKey: '', quickPatrolsUsed: 0 };
    const migrated = migrateSaveToLatest(raw);
    expect(migrated.save.patrolState!.lastClaimAtMs).toBeLessThanOrEqual(Date.now() + 1000);
  });

  it('E5: the real-clock day key never moves backwards (clock rewind cannot re-grant dailies)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 11, 12, 0, 0));
    expect(getLocalDayKey()).toBe('2026-12-11');
    vi.setSystemTime(new Date(2026, 11, 10, 12, 0, 0));
    expect(getLocalDayKey()).toBe('2026-12-11');
    // explicit timestamps (tests, previews) are unaffected
    expect(getLocalDayKey(new Date(2026, 11, 10, 12).getTime())).toBe('2026-12-10');
    // a high-water mark far in the future (mistaken clock) is dropped
    vi.setSystemTime(new Date(2026, 11, 1, 12, 0, 0));
    expect(getLocalDayKey()).toBe('2026-12-01');
  });

  it('E4: per-turn engine counters survive a checkpoint round trip', () => {
    const run = createCombatRun(12, createDefaultStarterSave(), 'campaign', 42);
    const c = getCounters(run);
    c.enemyTurnHpLoss = 333;
    c.marchedMonsterIdsThisPhase.add('m_1_7');
    c.lastPetSupportTurn = 4;
    const json = JSON.stringify({
      ...run,
      checkpointVersion: CHECKPOINT_VERSION,
      persistedTurnCounters: snapshotTurnCounters(run),
      balls: [],
      events: [],
    });
    const resumed = parseAutoSavedRunJson(json)!;
    expect(resumed).not.toBeNull();
    const rc = getCounters(resumed);
    expect(rc.enemyTurnHpLoss).toBe(333);
    expect(rc.marchedMonsterIdsThisPhase.has('m_1_7')).toBe(true);
    expect(rc.lastPetSupportTurn).toBe(4);
  });

  it('E4: older checkpoints get safe defaults; newer-than-known checkpoints are discarded', () => {
    const run = createCombatRun(3, createDefaultStarterSave(), 'campaign', 7);
    const legacy = JSON.parse(JSON.stringify({ ...run, balls: [], events: [] })) as Record<string, unknown>;
    delete legacy.enemyProjectiles;
    delete legacy.turnsPlayed;
    const resumed = parseAutoSavedRunJson(JSON.stringify(legacy))!;
    expect(resumed.enemyProjectiles).toEqual([]);
    expect(resumed.turnsPlayed).toBe(0);
    expect(() => getCounters(resumed)).not.toThrow();

    const future = { ...legacy, checkpointVersion: CHECKPOINT_VERSION + 1 };
    expect(parseAutoSavedRunJson(JSON.stringify(future))).toBeNull();
  });

  it('E3: a checkpoint that keeps crashing the battle is dropped instead of looping', () => {
    const run = createCombatRun(3, createDefaultStarterSave(), 'campaign', 9);
    storage.setItem(AUTOSAVE_RUN_KEY, JSON.stringify({ ...run, balls: [], events: [] }));
    expect(loadAutoSavedRun()).not.toBeNull();
    for (let i = 0; i < MAX_CHECKPOINT_CRASHES; i += 1) noteCheckpointCrash(run.turnsPlayed);
    expect(loadAutoSavedRun()).toBeNull();
    expect(storage.getItem(AUTOSAVE_RUN_KEY)).toBeNull();
  });

  it('G1: re-climbing endless floors pays gold only; premium rewards need a new record', () => {
    const run = { goldCollected: 100, gemsCollected: 20, crystalsCollected: 4 };
    const first = computeEndlessTowerRewards(0, 12, run);
    expect(first.totalGems).toBe(20 + 40);
    expect(first.totalCrystals).toBe(4 + 4);
    const repeat = computeEndlessTowerRewards(12, 12, run);
    expect(repeat.totalGems).toBe(0);
    expect(repeat.totalCrystals).toBe(0);
    expect(repeat.bonusScrolls).toBe(0);
    expect(repeat.totalGold).toBe(first.totalGold);
    // pushing 3 floors past the record pays only for the new ones
    const push = computeEndlessTowerRewards(12, 15, run);
    expect(push.bonusGems).toBe(10);
    expect(push.bonusScrolls).toBe(1);
    expect(push.totalGems).toBe(10 + 4);
  });
});

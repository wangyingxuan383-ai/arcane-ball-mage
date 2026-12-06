import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPrefsGet, mockPrefsSet } = vi.hoisted(() => ({
  mockPrefsGet: vi.fn<
    (opts: { key: string }) => Promise<{ value: string | null }>
  >(),
  mockPrefsSet: vi.fn<(opts: { key: string; value: string }) => Promise<void>>(),
}));

vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: mockPrefsGet,
    set: mockPrefsSet,
  },
}));

import {
  CURRENT_SAVE_VERSION,
  GEAR_TIER_MAX_LEVEL,
  TOTAL_CAMPAIGN_CHAPTERS,
} from '../../src/core/contracts';
import {
  CORRUPT_BACKUP_KEY,
  SAVE_CODE_PREFIX,
  SAVE_STORAGE_KEY,
  createDefaultStarterSave,
  detectRawSaveVersion,
  exportSaveCode,
  hydrateSaveFromNativePreferences,
  loadSaveSyncFromLocalStorage,
  migrateSaveToLatest,
  persistSaveDualLayer,
  previewSaveCode,
} from '../../src/store/savePersistence';
import {
  AUTOSAVE_RUN_KEY,
  hydrateStoreFromNativePreferences,
  useGameStore,
} from '../../src/store/useGameStore';
import v2LegacyFixture from '../fixtures/saves/v2_legacy.json';
import v3ServantFixture from '../fixtures/saves/v3_servant.json';
import v4MageFixture from '../fixtures/saves/v4_mage.json';

class MemoryLocalStorage implements Storage {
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

function mutateSingleChar(source: string, index: number): string {
  const current = source[index]!;
  let replacement = 'a';
  if (/^[0-9a-f]$/.test(current)) {
    replacement = current === 'a' ? 'b' : 'a';
  } else {
    replacement = current === 'A' ? 'B' : 'A';
  }
  return `${source.slice(0, index)}${replacement}${source.slice(index + 1)}`;
}

describe('Save Architecture v5 — Versioned Migration Chain, Checksummed Backup Codes & Dual-Layer Persistence', () => {
  let mockStorage: MemoryLocalStorage;
  const activeTimers = new Set<ReturnType<typeof setInterval>>();

  beforeEach(() => {
    mockStorage = new MemoryLocalStorage();
    vi.stubGlobal('window', {
      localStorage: mockStorage,
      setInterval: ((fn: () => void, ms?: number) => {
        const id = globalThis.setInterval(fn, ms);
        activeTimers.add(id);
        return id;
      }) as typeof window.setInterval,
      clearInterval: ((id: ReturnType<typeof setInterval>) => {
        activeTimers.delete(id);
        globalThis.clearInterval(id);
      }) as typeof window.clearInterval,
    });
    mockPrefsGet.mockReset();
    mockPrefsSet.mockReset();
  });

  afterEach(() => {
    for (const id of activeTimers) {
      globalThis.clearInterval(id);
    }
    activeTimers.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('detects raw save versions accurately across v2, v3, v4, and explicit schemaVersion clamps', () => {
    expect(detectRawSaveVersion(v2LegacyFixture as Record<string, unknown>)).toBe(2);
    expect(detectRawSaveVersion(v3ServantFixture as Record<string, unknown>)).toBe(3);
    expect(detectRawSaveVersion(v4MageFixture as Record<string, unknown>)).toBe(4);
    expect(detectRawSaveVersion({ schemaVersion: 5 })).toBe(5);
    expect(detectRawSaveVersion({ schemaVersion: 99 })).toBe(5);
    expect(detectRawSaveVersion({ schemaVersion: 0 })).toBe(1);
  });

  it('migrates v2_legacy -> v5 sequentially: preserves currencies, clamps chapter 145 -> 100, enriches Tier 2+ sets/affixes, and backfills seenTabUnlocks', () => {
    const result = migrateSaveToLatest(v2LegacyFixture);
    expect(result.ok).toBe(true);
    expect(result.fromVersion).toBe(2);

    const { save } = result;
    expect(save.schemaVersion).toBe(CURRENT_SAVE_VERSION);
    expect(save.schemaVersion).toBe(5);
    expect(typeof save.updatedAt).toBe('number');

    expect(save.gold).toBe(4850);
    expect(save.gems).toBe(920);
    expect(save.crystals).toBe(18);
    expect(save.wishScrolls).toBe(10);
    expect(save.astralEmbers).toBe(0);

    expect(save.unlockedChapter).toBe(TOTAL_CAMPAIGN_CHAPTERS);
    expect(save.unlockedChapter).toBe(100);
    expect(save.selectedChapter).toBe(100);

    // Stars within 1..100 preserved; out-of-range chapter 144 safely pruned
    expect(save.chapterStars[1]).toBe(3);
    expect(save.chapterStars[50]).toBe(2);
    expect(save.chapterStars[100]).toBe(3);
    expect(save.chapterStars[144]).toBeUndefined();

    // Tier 2+ gear deterministically receives setId and affixes; Tier 1 stays clean
    expect(save.equipped.staff.setId).toBeDefined();
    expect(save.equipped.staff.affixes?.length).toBe(2);
    expect(save.equipped.robe.setId).toBeDefined();
    expect(save.equipped.robe.affixes?.length).toBe(1);
    expect(save.equipped.ring.setId).toBeUndefined();

    // Returning player with unlockedChapter >= 2 gets seenTabUnlocks backfilled automatically
    expect(save.seenTabUnlocks).toEqual(['mages', 'summon', 'talents']);
    expect(save.ch1MasteryShown).toBe(true);
    expect(save.activeMageId).toBe('arcane_apprentice');
    expect(save.mages?.arcane_apprentice?.unlocked).toBe(true);
  });

  it('migrates v3_servant -> v5 sequentially: converts summonTickets -> wishScrolls and starlight -> astralEmbers cleanly', () => {
    const result = migrateSaveToLatest(v3ServantFixture);
    expect(result.ok).toBe(true);
    expect(result.fromVersion).toBe(3);

    const { save } = result;
    expect(save.schemaVersion).toBe(5);
    expect(save.gold).toBe(12400);
    expect(save.gems).toBe(1580);
    expect(save.crystals).toBe(42);
    expect(save.wishScrolls).toBe(14);
    expect(save.astralEmbers).toBe(45);
    expect(save.pityCounter).toBe(23);
    expect(save.totalSummons).toBe(73);
    expect(save.unlockedChapter).toBe(88);
    expect(save.selectedChapter).toBe(86);

    // Legacy v3 fields stripped cleanly
    const rawRec = save as unknown as Record<string, unknown>;
    expect('summonTickets' in rawRec).toBe(false);
    expect('starlight' in rawRec).toBe(false);
    expect('servants' in rawRec).toBe(false);

    // Tier 4 staff & locked bag boots enriched deterministically
    expect(save.equipped.staff.setId).toBeDefined();
    expect(save.equipped.staff.affixes?.length).toBe(3);
    expect(save.inventory[0]?.locked).toBe(true);
    expect(save.inventory[0]?.setId).toBeDefined();
    expect(save.seenTabUnlocks).toEqual(['mages', 'summon', 'talents']);
  });

  it('migrates v4_mage -> v5: clamps chapter 168 -> 100, preserves frost_archmage, and never nerfs over-cap legacy gear levels (Lv.16 Tier-1)', () => {
    const result = migrateSaveToLatest(v4MageFixture);
    expect(result.ok).toBe(true);
    expect(result.fromVersion).toBe(4);

    const { save } = result;
    expect(save.schemaVersion).toBe(5);
    expect(save.activeMageId).toBe('frost_archmage');
    expect(save.mages?.frost_archmage).toEqual({
      id: 'frost_archmage',
      unlocked: true,
      level: 28,
      stars: 3,
      shards: 15,
    });
    expect(save.wishScrolls).toBe(7);
    expect(save.astralEmbers).toBe(64);

    expect(save.unlockedChapter).toBe(100);
    expect(save.selectedChapter).toBe(100);
    expect(save.chapterStars[100]).toBe(2);
    expect(save.chapterStars[167]).toBeUndefined();

    // Over-cap legacy gear levels strictly preserved above GEAR_TIER_MAX_LEVEL
    expect(GEAR_TIER_MAX_LEVEL[1]).toBe(10);
    expect(save.equipped.staff.tier).toBe(1);
    expect(save.equipped.staff.level).toBe(16);
    expect(GEAR_TIER_MAX_LEVEL[2]).toBe(20);
    expect(save.equipped.ring.tier).toBe(2);
    expect(save.equipped.ring.level).toBe(24);
    expect(save.inventory[0]?.tier).toBe(1);
    expect(save.inventory[0]?.level).toBe(14);

    expect(save.seenTabUnlocks).toEqual(['mages', 'summon', 'talents']);
    expect(save.ch1MasteryShown).toBe(true);
    expect(save.discoveredCodexIds).toContain('mage:frost_archmage');
    expect(save.discoveredCodexIds).toContain('relic_gear:relic_robe_astral');
    expect(save.discoveredCodexIds).toContain('keystone:keystone_overdrive');
  });

  it('round-trips exportSaveCode -> previewSaveCode 100% losslessly for both starter and rich endgame saves', () => {
    const starter = createDefaultStarterSave();
    const starterCode = exportSaveCode(starter);
    expect(starterCode.startsWith(SAVE_CODE_PREFIX)).toBe(true);
    expect(starterCode).toMatch(/^ABM5-[0-9a-f]{8}\.[A-Za-z0-9\-_]+$/);

    const starterPreview = previewSaveCode(`  \n${starterCode}\t `);
    expect(starterPreview.ok).toBe(true);
    if (starterPreview.ok) {
      expect(starterPreview.save).toEqual(starter);
      expect(starterPreview.summary).toEqual({
        unlockedChapter: 1,
        activeMageId: 'arcane_apprentice',
        gold: 600,
        gems: 260,
        totalStars: 0,
      });
    }

    const richSave = migrateSaveToLatest(v4MageFixture).save;
    const richCode = exportSaveCode(richSave);
    const richPreview = previewSaveCode(richCode);
    expect(richPreview.ok).toBe(true);
    if (richPreview.ok) {
      expect(richPreview.save).toEqual(richSave);
      expect(richPreview.summary).toEqual({
        unlockedChapter: 100,
        activeMageId: 'frost_archmage',
        gold: 36500,
        gems: 2840,
        totalStars: 14, // 3 + 3 + 3 + 3 + 2 across chapters 1..100
      });
    }
  });

  it('rejects any single-character tampering in checksum or Base64URL payload cleanly with ok: false', () => {
    const save = migrateSaveToLatest(v4MageFixture).save;
    const validCode = exportSaveCode(save);
    const dotIndex = validCode.indexOf('.');
    expect(dotIndex).toBe(SAVE_CODE_PREFIX.length + 8);

    // Tamper checksum start and end characters
    const badChecksum1 = mutateSingleChar(validCode, SAVE_CODE_PREFIX.length);
    const badChecksum2 = mutateSingleChar(validCode, dotIndex - 1);
    expect(previewSaveCode(badChecksum1)).toEqual({
      ok: false,
      error: expect.any(String),
    });
    expect(previewSaveCode(badChecksum2)).toEqual({
      ok: false,
      error: expect.any(String),
    });

    // Tamper payload start, middle, and very last character
    const payloadStart = dotIndex + 1;
    const payloadMid = Math.floor((payloadStart + validCode.length) / 2);
    const payloadEnd = validCode.length - 1;

    for (const idx of [payloadStart, payloadMid, payloadEnd]) {
      const tampered = mutateSingleChar(validCode, idx);
      const res = previewSaveCode(tampered);
      expect(res.ok).toBe(false);
    }

    expect(previewSaveCode('')).toMatchObject({ ok: false });
    expect(previewSaveCode('ABM4-12345678.AAAA')).toMatchObject({ ok: false });
    expect(previewSaveCode('ABM5-nothex!!.AAAA')).toMatchObject({ ok: false });
  });

  it('backs up corrupt JSON or malformed save objects to CORRUPT_BACKUP_KEY and safely returns starter save', () => {
    const malformedJson = '{"gold":9999,"equipped":BROKEN_JSON';
    mockStorage.setItem(SAVE_STORAGE_KEY, malformedJson);

    const recovered1 = loadSaveSyncFromLocalStorage();
    expect(mockStorage.getItem(CORRUPT_BACKUP_KEY)).toBe(malformedJson);
    expect(recovered1.schemaVersion).toBe(5);
    expect(recovered1.gold).toBe(600);
    expect(recovered1.unlockedChapter).toBe(1);

    const invalidShapeJson = JSON.stringify({ gold: 'not_a_number', inventory: null });
    mockStorage.setItem(SAVE_STORAGE_KEY, invalidShapeJson);

    const recovered2 = loadSaveSyncFromLocalStorage();
    expect(mockStorage.getItem(CORRUPT_BACKUP_KEY)).toBe(invalidShapeJson);
    expect(recovered2.schemaVersion).toBe(5);
    expect(recovered2.gold).toBe(600);
  });

  it('syncs dual-layer storage with Capacitor Preferences and hydrates only newer or higher-chapter native saves', async () => {
    mockPrefsSet.mockResolvedValue();
    const localSave = {
      ...createDefaultStarterSave(),
      gold: 1500,
      unlockedChapter: 5,
      updatedAt: 1_700_000_000_000,
    };

    persistSaveDualLayer(localSave);
    expect(mockStorage.getItem(SAVE_STORAGE_KEY)).not.toBeNull();
    expect(mockPrefsSet).toHaveBeenCalledTimes(1);

    // Older native save with lower chapter -> ignored (returns null)
    const olderNative = {
      ...createDefaultStarterSave(),
      gold: 800,
      unlockedChapter: 3,
      updatedAt: 1_600_000_000_000,
    };
    mockPrefsGet.mockResolvedValueOnce({ value: JSON.stringify(olderNative) });

    const ignored = await hydrateSaveFromNativePreferences(localSave);
    expect(ignored).toBeNull();

    // Newer native save with higher chapter -> hydrated and synced back to localStorage
    const newerNative = {
      ...createDefaultStarterSave(),
      gold: 9200,
      unlockedChapter: 18,
      selectedChapter: 18,
      updatedAt: 1_800_000_000_000,
    };
    mockPrefsGet.mockResolvedValueOnce({ value: JSON.stringify(newerNative) });

    const hydrated = await hydrateSaveFromNativePreferences(localSave);
    expect(hydrated).not.toBeNull();
    expect(hydrated?.unlockedChapter).toBe(18);
    expect(hydrated?.gold).toBe(9200);

    const syncedLocal = JSON.parse(mockStorage.getItem(SAVE_STORAGE_KEY) ?? '{}') as {
      unlockedChapter?: number;
      gold?: number;
    };
    expect(syncedLocal.unlockedChapter).toBe(18);
    expect(syncedLocal.gold).toBe(9200);

    // Pure Node / unsupported environment rejections caught gracefully without throwing
    mockPrefsGet.mockRejectedValueOnce(new Error('Plugin unimplemented'));
    expect(await hydrateSaveFromNativePreferences(localSave)).toBeNull();
  });

  it('prevents async native hydration from overwriting user store mutations (V5-BUG-02) and atomically resets battle state on importSaveSnapshot (V5-BUG-08)', async () => {
    mockPrefsSet.mockResolvedValue();

    // V5-BUG-02: User mutates useGameStore BEFORE slow Capacitor Preferences.get resolves
    const bootSave = {
      ...createDefaultStarterSave(),
      gold: 600,
      unlockedChapter: 1,
      tutorialStep: 'step1_drag_aim' as const,
      updatedAt: 1_700_000_000_000,
    };
    useGameStore.setState({
      save: bootSave,
      screen: 'home',
      activeTab: 'adventure',
      activeRun: null,
      autoSavedRun: null,
    });

    let resolveNativeGet!: (val: { value: string | null }) => void;
    mockPrefsGet.mockReturnValueOnce(
      new Promise<{ value: string | null }>((resolve) => {
        resolveNativeGet = resolve;
      }),
    );

    const hydrationPromise = hydrateStoreFromNativePreferences(bootSave);

    // User mutates store while native Preferences read is still in-flight
    useGameStore.getState().skipTutorial();
    const mutatedSaveRef = useGameStore.getState().save;
    expect(mutatedSaveRef).not.toBe(bootSave);
    expect(mutatedSaveRef.tutorialStep).toBe('completed');

    // Slow native Preferences finally resolves with a higher chapter / newer timestamp
    const staleNativePayload = {
      ...createDefaultStarterSave(),
      gold: 99999,
      unlockedChapter: 30,
      selectedChapter: 30,
      tutorialStep: 'step1_drag_aim' as const,
      updatedAt: 1_950_000_000_000,
    };
    resolveNativeGet({ value: JSON.stringify(staleNativePayload) });

    const applied = await hydrationPromise;
    expect(applied).toBe(false);
    expect(useGameStore.getState().save).toBe(mutatedSaveRef);
    expect(useGameStore.getState().save.unlockedChapter).toBe(1);
    expect(useGameStore.getState().save.tutorialStep).toBe('completed');

    const persistedAfterRace = JSON.parse(mockStorage.getItem(SAVE_STORAGE_KEY) ?? '{}') as {
      unlockedChapter?: number;
      tutorialStep?: string;
    };
    expect(persistedAfterRace.unlockedChapter).toBe(1);
    expect(persistedAfterRace.tutorialStep).toBe('completed');

    // V5-BUG-08: importSaveSnapshot atomically clears activeRun + autoSavedRun and returns to home/adventure
    useGameStore.getState().startBattle(1);
    expect(useGameStore.getState().screen).toBe('battle');
    expect(useGameStore.getState().activeRun).not.toBeNull();
    expect(useGameStore.getState().autoSavedRun).not.toBeNull();
    expect(mockStorage.getItem(AUTOSAVE_RUN_KEY)).not.toBeNull();

    const importedSave = {
      ...migrateSaveToLatest(v4MageFixture).save,
      soundMuted: true,
      hapticsEnabled: false,
    };
    useGameStore.getState().importSaveSnapshot(importedSave);

    expect(useGameStore.getState().screen).toBe('home');
    expect(useGameStore.getState().activeTab).toBe('adventure');
    expect(useGameStore.getState().activeRun).toBeNull();
    expect(useGameStore.getState().autoSavedRun).toBeNull();
    expect(mockStorage.getItem(AUTOSAVE_RUN_KEY)).toBeNull();
    expect(useGameStore.getState().save.unlockedChapter).toBe(100);
    expect(useGameStore.getState().save.activeMageId).toBe('frost_archmage');
  });
});

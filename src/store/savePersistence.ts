import {
  createDefaultLifetimeStats,
  createDefaultLoginState,
  createDefaultQuestState,
  sanitizeAchievementIds,
  sanitizeLifetimeStats,
  sanitizeLoginState,
  sanitizeQuestState,
} from './questLogic';
import { Preferences } from '@capacitor/preferences';
import { strFromU8, strToU8, unzlibSync, zlibSync } from 'fflate';
import { ALL_PET_IDS, TALENT_META } from '../core/catalog';
import { getStarterDiscoveredCodexIds } from '../core/codexCatalog';
import {
  type BoardPropKind,
  CURRENT_SAVE_VERSION,
  type DailyBountyPersistenceState,
  type DailyBountyTier,
  type GearAffix,
  type GearAffixKind,
  type GearItemData,
  type GearSetId,
  type GearSlotId,
  type GearTier,
  MAX_INVENTORY_CAPACITY,
  MAX_PARAGON_LEVEL,
  MAX_PET_LEVEL,
  type MageHeroId,
  type OwnedMageState,
  type PatrolPersistenceState,
  type PendingReforgePreview,
  type PersistentSave,
  type PetId,
  type RelicGearId,
  type SweepPersistenceState,
  TOTAL_CAMPAIGN_CHAPTERS,
  type TalentKeystoneId,
  type TalentNodeId,
  type TutorialStepId,
} from '../core/contracts';
import {
  ALL_AFFIX_KINDS,
  ALL_GEAR_SET_IDS,
  ALL_MAGE_IDS,
  ALL_RELIC_GEAR_IDS,
  BASE_AFFIX_KINDS,
  BONUS_AFFIX_KINDS,
  GEAR_AFFIX_META,
  RELIC_GEAR_META,
  TALENT_BRANCH_META,
  getAffixCountForTier,
  getBaseAffixCountForTier,
  getBonusAffixCount,
  rollDeterministicAffixes,
  rollDeterministicSetId,
  roundAffixValue,
} from '../core/mageArsenalCatalog';

export const SAVE_STORAGE_KEY = 'arcane_ball_mage_save_v1';
export const CORRUPT_BACKUP_KEY = 'arcane_ball_mage_corrupt_backup';
/** v7.1: copy of the last save that loaded successfully — tried before falling back to a new save. */
export const LAST_GOOD_BACKUP_KEY = 'arcane_ball_mage_last_good_backup';
/** v7.1: copy of the save that was replaced by a save-code import (undo slot). */
export const PRE_IMPORT_BACKUP_KEY = 'arcane_ball_mage_pre_import_backup';

/** JSON.stringify(NaN/Infinity) writes `null`, which used to invalidate the whole save on load. */
export function serializeSaveSafely(save: unknown): string {
  return JSON.stringify(save, (_k, v: unknown) =>
    typeof v === 'number' && !Number.isFinite(v) ? 0 : v,
  );
}
export const SAVE_CODE_PREFIX = 'ABM6-';
export const LEGACY_SAVE_CODE_PREFIX = 'ABM5-';
export const SAVE_PERSIST_DEBOUNCE_MS = 150;
export const DEFAULT_META_RNG_SEED = 0x6d2b79f5;

const HARD_PITY_CAP = 50;
const INITIAL_PATROL_BACKDATE_MS = 0;

const ALL_GEAR_SLOTS: readonly GearSlotId[] = [
  'staff',
  'robe',
  'ring',
  'crown',
  'bracer',
  'boots',
];

const VALID_TUTORIAL_STEPS: readonly TutorialStepId[] = [
  'step1_drag_aim',
  'step2_bomb_bat',
  'step3_sniper_warning',
  'step4_skill_pick',
  'step5_gear_upgrade',
  'completed',
];

const VALID_BOUNTY_TIERS: readonly DailyBountyTier[] = [1, 2, 3, 4];

type SeenTabUnlockId =
  | 'mages'
  | 'summon'
  | 'talents'
  | 'pets'
  | 'bounty'
  | 'relic_banner'
  | 'forge'
  | 'endless';

const VALID_SEEN_TAB_UNLOCKS: readonly SeenTabUnlockId[] = [
  'mages',
  'summon',
  'talents',
  'pets',
  'bounty',
  'relic_banner',
  'forge',
  'endless',
];

const BASE64URL_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const BASE64URL_LOOKUP: ReadonlyMap<string, number> = new Map(
  Array.from(BASE64URL_ALPHABET).map((ch, idx) => [ch, idx]),
);

function getSafeLocalStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    const ls = window.localStorage;
    if (ls && typeof ls.getItem === 'function' && typeof ls.setItem === 'function') {
      return ls;
    }
  } catch {
    // Ignore SecurityError in sandboxed WebViews
  }
  return null;
}

export function hashUidString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function normalizeMetaRngState(raw?: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const u32 = Math.floor(raw) >>> 0;
    if (u32 !== 0) return u32;
  }
  return DEFAULT_META_RNG_SEED;
}

const SUMMON_BANNER_IDS_FOR_PITY = [
  'banner_archmages',
  'banner_mixed',
  'banner_sanctuary',
  'banner_relics',
] as const;

/** Validates the optional per-banner pity record; returns `{}` (field omitted) when absent/invalid. */
export function sanitizePityByBannerField(
  raw: unknown,
): { pityByBanner?: Partial<Record<(typeof SUMMON_BANNER_IDS_FOR_PITY)[number], number>> } {
  if (!raw || typeof raw !== 'object') return {};
  const rec = raw as Record<string, unknown>;
  const out: Partial<Record<(typeof SUMMON_BANNER_IDS_FOR_PITY)[number], number>> = {};
  let any = false;
  for (const id of SUMMON_BANNER_IDS_FOR_PITY) {
    const v = rec[id];
    if (typeof v === 'number' && Number.isFinite(v)) {
      out[id] = Math.max(0, Math.min(HARD_PITY_CAP - 1, Math.floor(v)));
      any = true;
    }
  }
  return any ? { pityByBanner: out } : {};
}

export function deriveDeterministicMetaRngSeed(prev: Partial<PersistentSave>): number {
  const payload = [
    prev.updatedAt ?? 0,
    prev.gold ?? 0,
    prev.gems ?? 0,
    prev.crystals ?? 0,
    prev.unlockedChapter ?? 1,
    prev.totalSummons ?? 0,
    prev.pityCounter ?? 0,
  ].join(':');
  const hashed = hashUidString(payload) >>> 0;
  return hashed !== 0 ? hashed : DEFAULT_META_RNG_SEED;
}

/**
 * Pure Mulberry32 PRNG for anti-save-scum meta progression (Reforge, Merge, Patrol, Sweep, Milestones, Shop).
 */
export function drawMetaRandom(stateValue?: number): { u: number; nextState: number } {
  const base = normalizeMetaRngState(stateValue);
  const stepped = (base + 0x6d2b79f5) >>> 0;
  const nextState = stepped !== 0 ? stepped : DEFAULT_META_RNG_SEED;
  let t = nextState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const u = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { u, nextState };
}

export const nextMetaRandom = drawMetaRandom;

export function deriveDefaultGachaRngSeed(rawMetaRng?: number): number {
  const baseMeta = normalizeMetaRngState(rawMetaRng);
  return ((baseMeta ^ 0x9e3779b9) >>> 0) || 0x85ebca6b;
}

export function normalizeGachaRngState(raw?: number, fallbackMetaRng?: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const u32 = Math.floor(raw) >>> 0;
    if (u32 !== 0) return u32;
  }
  return deriveDefaultGachaRngSeed(fallbackMetaRng);
}

/**
 * Isolated PRNG stream exclusively for Gacha Summons & Gem Treasure Chests so free/gold actions
 * (sweeps, patrols, merges, reforges) can never perturb gacha outcomes after save-code import.
 */
export function drawGachaRandom(save: {
  gachaRngState?: number;
  metaRngState?: number;
}): number {
  const cur = normalizeGachaRngState(save.gachaRngState, save.metaRngState);
  const { u, nextState } = drawMetaRandom(cur);
  save.gachaRngState = nextState;
  return u;
}

export function computeFnv1aHex(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i]!;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function uint8ToBase64Url(bytes: Uint8Array): string {
  let out = '';
  const len = bytes.length;
  let i = 0;
  while (i + 2 < len) {
    const b0 = bytes[i]!;
    const b1 = bytes[i + 1]!;
    const b2 = bytes[i + 2]!;
    out += BASE64URL_ALPHABET[b0 >> 2]!;
    out += BASE64URL_ALPHABET[((b0 & 0x03) << 4) | (b1 >> 4)]!;
    out += BASE64URL_ALPHABET[((b1 & 0x0f) << 2) | (b2 >> 6)]!;
    out += BASE64URL_ALPHABET[b2 & 0x3f]!;
    i += 3;
  }
  const rem = len - i;
  if (rem === 1) {
    const b0 = bytes[i]!;
    out += BASE64URL_ALPHABET[b0 >> 2]!;
    out += BASE64URL_ALPHABET[(b0 & 0x03) << 4]!;
  } else if (rem === 2) {
    const b0 = bytes[i]!;
    const b1 = bytes[i + 1]!;
    out += BASE64URL_ALPHABET[b0 >> 2]!;
    out += BASE64URL_ALPHABET[((b0 & 0x03) << 4) | (b1 >> 4)]!;
    out += BASE64URL_ALPHABET[(b1 & 0x0f) << 2]!;
  }
  return out;
}

function base64UrlToUint8(input: string): Uint8Array | null {
  const clean = input.replace(/=+$/, '');
  if (clean.length === 0 || clean.length % 4 === 1) {
    return null;
  }
  const fullGroups = Math.floor(clean.length / 4);
  const rem = clean.length % 4;
  const outLen = fullGroups * 3 + (rem === 2 ? 1 : rem === 3 ? 2 : 0);
  const out = new Uint8Array(outLen);

  let inIdx = 0;
  let outIdx = 0;
  for (let g = 0; g < fullGroups; g += 1) {
    const v0 = BASE64URL_LOOKUP.get(clean[inIdx]!);
    const v1 = BASE64URL_LOOKUP.get(clean[inIdx + 1]!);
    const v2 = BASE64URL_LOOKUP.get(clean[inIdx + 2]!);
    const v3 = BASE64URL_LOOKUP.get(clean[inIdx + 3]!);
    if (v0 === undefined || v1 === undefined || v2 === undefined || v3 === undefined) {
      return null;
    }
    out[outIdx] = (v0 << 2) | (v1 >> 4);
    out[outIdx + 1] = ((v1 & 0x0f) << 4) | (v2 >> 2);
    out[outIdx + 2] = ((v2 & 0x03) << 6) | v3;
    inIdx += 4;
    outIdx += 3;
  }

  if (rem === 2) {
    const v0 = BASE64URL_LOOKUP.get(clean[inIdx]!);
    const v1 = BASE64URL_LOOKUP.get(clean[inIdx + 1]!);
    if (v0 === undefined || v1 === undefined || (v1 & 0x0f) !== 0) {
      return null;
    }
    out[outIdx] = (v0 << 2) | (v1 >> 4);
  } else if (rem === 3) {
    const v0 = BASE64URL_LOOKUP.get(clean[inIdx]!);
    const v1 = BASE64URL_LOOKUP.get(clean[inIdx + 1]!);
    const v2 = BASE64URL_LOOKUP.get(clean[inIdx + 2]!);
    if (
      v0 === undefined ||
      v1 === undefined ||
      v2 === undefined ||
      (v2 & 0x03) !== 0
    ) {
      return null;
    }
    out[outIdx] = (v0 << 2) | (v1 >> 4);
    out[outIdx + 1] = ((v1 & 0x0f) << 4) | (v2 >> 2);
  }

  return out;
}

export function buildDefaultMagesRecord(): Record<MageHeroId, OwnedMageState> {
  return {
    arcane_apprentice: {
      id: 'arcane_apprentice',
      unlocked: true,
      level: 1,
      stars: 1,
      shards: 0,
    },
    frost_archmage: {
      id: 'frost_archmage',
      unlocked: false,
      level: 1,
      stars: 1,
      shards: 0,
    },
    ember_pyromancer: {
      id: 'ember_pyromancer',
      unlocked: false,
      level: 1,
      stars: 1,
      shards: 0,
    },
    shadow_trickster: {
      id: 'shadow_trickster',
      unlocked: false,
      level: 1,
      stars: 1,
      shards: 0,
    },
    storm_warder: {
      id: 'storm_warder',
      unlocked: false,
      level: 1,
      stars: 1,
      shards: 0,
    },
    void_chronomancer: {
      id: 'void_chronomancer',
      unlocked: false,
      level: 1,
      stars: 1,
      shards: 0,
    },
    tide_siren: {
      id: 'tide_siren',
      unlocked: false,
      level: 1,
      stars: 1,
      shards: 0,
    },
    bone_necromancer: {
      id: 'bone_necromancer',
      unlocked: false,
      level: 1,
      stars: 1,
      shards: 0,
    },
    totem_shaman: {
      id: 'totem_shaman',
      unlocked: false,
      level: 1,
      stars: 1,
      shards: 0,
    },
    frost_witch_mage: {
      id: 'frost_witch_mage',
      unlocked: false,
      level: 1,
      stars: 1,
      shards: 0,
    },
  };
}

const BASE_AFFIX_SET: ReadonlySet<GearAffixKind> = new Set(BASE_AFFIX_KINDS);

function sanitizeAffixes(rawAffixes: unknown): GearAffix[] | undefined {
  if (!Array.isArray(rawAffixes)) return undefined;
  const valid: GearAffix[] = [];
  const seenKinds = new Set<GearAffixKind>();
  for (const entry of rawAffixes) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    if (
      typeof rec.kind === 'string' &&
      ALL_AFFIX_KINDS.includes(rec.kind as GearAffixKind) &&
      !seenKinds.has(rec.kind as GearAffixKind) &&
      typeof rec.value === 'number' &&
      Number.isFinite(rec.value) &&
      rec.value > 0
    ) {
      const kind = rec.kind as GearAffixKind;
      seenKinds.add(kind);
      // v7.1: clamp absurd imported values (3x the natural roll cap) so combat math stays finite
      const cap = (GEAR_AFFIX_META[kind]?.maxVal ?? 1) * 3;
      valid.push({
        kind,
        value: Math.min(rec.value, cap),
      });
    }
  }
  return valid;
}

export function enrichGearItemIfNeeded(item: GearItemData, seedHint?: number): GearItemData {
  const seed = seedHint ?? hashUidString(item.uid);
  const isRelic = Boolean(item.relicId);
  const relicMeta = item.relicId ? RELIC_GEAR_META[item.relicId] : undefined;
  const setId = item.setId ?? relicMeta?.defaultSetId ?? rollDeterministicSetId(seed);
  if (item.tier <= 1 && !isRelic) {
    if (item.affixes !== undefined) {
      const { affixes: _dropped, ...rest } = item;
      return { ...rest, setId };
    }
    return item.setId === setId ? item : { ...item, setId };
  }

  const baseWanted = getBaseAffixCountForTier(item.tier, isRelic);
  const bonusWanted = getBonusAffixCount(item.tier);
  const wanted = getAffixCountForTier(item.tier, isRelic);

  const usedKinds = new Set<GearAffixKind>();
  const deduped: GearAffix[] = [];
  if (Array.isArray(item.affixes)) {
    for (const af of item.affixes) {
      if (
        !af ||
        !ALL_AFFIX_KINDS.includes(af.kind) ||
        usedKinds.has(af.kind) ||
        typeof af.value !== 'number' ||
        !Number.isFinite(af.value) ||
        af.value <= 0
      ) {
        continue;
      }
      usedKinds.add(af.kind);
      deduped.push({ kind: af.kind, value: af.value });
      if (deduped.length >= wanted) break;
    }
  }

  if (deduped.length === 0) {
    return {
      ...item,
      setId,
      affixes: rollDeterministicAffixes(item.tier, seed + 17, isRelic),
    };
  }

  const affixes = [...deduped];
  // v7.2: fill missing base slots from BASE_AFFIX_KINDS and missing bonus slots from BONUS_AFFIX_KINDS
  // at item.tier's scale without duplicating existing affix kinds
  if (affixes.length < wanted) {
    let baseHave = affixes.filter((a) => BASE_AFFIX_SET.has(a.kind)).length;
    let bonusHave = affixes.length - baseHave;
    const basePool = BASE_AFFIX_KINDS.filter((k) => !usedKinds.has(k));
    const bonusPool = BONUS_AFFIX_KINDS.filter((k) => !usedKinds.has(k));
    const tierScale = Math.min(1, (item.tier - 1) / 4 + (isRelic ? 0.22 : 0));
    let s = (Math.abs(Math.floor(seed + 101)) * 1664525 + 1013904223) >>> 0;
    const nextRand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0x100000000;
    };

    while (affixes.length < wanted) {
      let src: GearAffixKind[];
      if (baseHave < baseWanted && basePool.length > 0) {
        src = basePool;
      } else if (bonusHave < bonusWanted && bonusPool.length > 0) {
        src = bonusPool;
      } else if (basePool.length > 0) {
        src = basePool;
      } else if (bonusPool.length > 0) {
        src = bonusPool;
      } else {
        break;
      }
      const pickIdx = Math.floor(nextRand() * src.length);
      const kind = src.splice(pickIdx, 1)[0]!;
      usedKinds.add(kind);
      if (BASE_AFFIX_SET.has(kind)) {
        baseHave += 1;
      } else {
        bonusHave += 1;
      }
      const meta = GEAR_AFFIX_META[kind];
      const raw =
        meta.minVal + (meta.maxVal - meta.minVal) * (0.35 + 0.65 * nextRand() * tierScale);
      affixes.push({ kind, value: roundAffixValue(kind, raw) });
    }
  }

  return {
    ...item,
    setId,
    affixes,
  };
}

function sanitizeGearPieceNullable(
  rawPiece: unknown,
  fallbackSlot: GearSlotId,
  fallbackUid: string,
): GearItemData | null {
  if (rawPiece === null || rawPiece === undefined) {
    return null;
  }
  return sanitizeGearPiece(rawPiece, fallbackSlot, fallbackUid);
}

function sanitizeGearPiece(
  rawPiece: unknown,
  fallbackSlot: GearSlotId,
  fallbackUid: string,
): GearItemData {
  if (!rawPiece || typeof rawPiece !== 'object') {
    return { uid: fallbackUid, slot: fallbackSlot, tier: 1, level: 1 };
  }
  const rec = rawPiece as Record<string, unknown>;
  const uid = typeof rec.uid === 'string' && rec.uid.length > 0 ? rec.uid : fallbackUid;
  const slot: GearSlotId =
    typeof rec.slot === 'string' && ALL_GEAR_SLOTS.includes(rec.slot as GearSlotId)
      ? (rec.slot as GearSlotId)
      : fallbackSlot;
  const rawTier =
    typeof rec.tier === 'number' && Number.isFinite(rec.tier) ? Math.floor(rec.tier) : 1;
  const tier = Math.max(1, Math.min(5, rawTier)) as GearTier;
  // Intentionally preserve legacy over-cap gear levels above GEAR_TIER_MAX_LEVEL without nerfing;
  // v7.1: only absurd imported values (> 999) are clamped so combat math can't overflow
  const level =
    typeof rec.level === 'number' && Number.isFinite(rec.level)
      ? Math.max(1, Math.min(999, Math.floor(rec.level)))
      : 1;

  const piece: GearItemData = { uid, slot, tier, level };

  if (typeof rec.locked === 'boolean') {
    piece.locked = rec.locked;
  }
  if (
    typeof rec.relicId === 'string' &&
    ALL_RELIC_GEAR_IDS.includes(rec.relicId as RelicGearId)
  ) {
    piece.relicId = rec.relicId as RelicGearId;
  }
  if (typeof rec.setId === 'string' && ALL_GEAR_SET_IDS.includes(rec.setId as GearSetId)) {
    piece.setId = rec.setId as GearSetId;
  }
  const isRelic = Boolean(piece.relicId);
  const maxAffixes = getAffixCountForTier(tier, isRelic);
  if (maxAffixes > 0) {
    const parsedAffixes = sanitizeAffixes(rec.affixes);
    if (parsedAffixes && parsedAffixes.length > 0) {
      piece.affixes = parsedAffixes.slice(0, maxAffixes);
    }
  }

  return enrichGearItemIfNeeded(piece);
}

function sanitizePendingReforgePreview(raw: unknown): PendingReforgePreview | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  if (
    typeof rec.targetUid !== 'string' ||
    rec.targetUid.length === 0 ||
    typeof rec.slot !== 'string' ||
    !ALL_GEAR_SLOTS.includes(rec.slot as GearSlotId)
  ) {
    return null;
  }
  const oldAffixes = sanitizeAffixes(rec.oldAffixes);
  const newAffixes = sanitizeAffixes(rec.newAffixes);
  if (!newAffixes || newAffixes.length === 0) return null;
  return {
    targetUid: rec.targetUid,
    slot: rec.slot as GearSlotId,
    oldAffixes: oldAffixes ?? [],
    newAffixes,
  };
}

function sanitizeClaimedWaveChests(raw: unknown): Record<number, number[]> {
  const out: Record<number, number[]> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const ch = Number(key);
    if (
      !Number.isInteger(ch) ||
      ch < 1 ||
      ch > TOTAL_CAMPAIGN_CHAPTERS ||
      !Array.isArray(val)
    ) {
      continue;
    }
    const slots = Array.from(
      new Set(
        val.filter(
          (s): s is number =>
            typeof s === 'number' && Number.isInteger(s) && s >= 1 && s <= 3,
        ),
      ),
    ).sort((a, b) => a - b);
    if (slots.length > 0) {
      out[ch] = slots;
    }
  }
  return out;
}

function sanitizePatrolState(raw: unknown, fallbackNowMs: number): PatrolPersistenceState {
  const defaultLastClaim = fallbackNowMs - INITIAL_PATROL_BACKDATE_MS;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      lastClaimAtMs: defaultLastClaim,
      quickPatrolDayKey: '',
      quickPatrolsUsed: 0,
    };
  }
  const rec = raw as Record<string, unknown>;
  const lastClaimAtMs =
    typeof rec.lastClaimAtMs === 'number' &&
    Number.isFinite(rec.lastClaimAtMs) &&
    rec.lastClaimAtMs > 0
      ? Math.floor(rec.lastClaimAtMs)
      : defaultLastClaim;
  // v7.1: a claim time in the future (device clock was set forward) would freeze patrol income
  // until real time caught up — clamp it to now
  const lastClaimAtMsSafe =
    lastClaimAtMs > fallbackNowMs + 5 * 60_000 ? fallbackNowMs : lastClaimAtMs;
  const quickPatrolDayKey =
    typeof rec.quickPatrolDayKey === 'string' ? rec.quickPatrolDayKey : '';
  const quickPatrolsUsed =
    typeof rec.quickPatrolsUsed === 'number' && Number.isFinite(rec.quickPatrolsUsed)
      ? Math.max(0, Math.floor(rec.quickPatrolsUsed))
      : 0;
  return {
    lastClaimAtMs: lastClaimAtMsSafe,
    quickPatrolDayKey,
    quickPatrolsUsed,
  };
}

function sanitizeSweepState(raw: unknown): SweepPersistenceState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { dayKey: '', sweepsUsed: 0 };
  }
  const rec = raw as Record<string, unknown>;
  return {
    dayKey: typeof rec.dayKey === 'string' ? rec.dayKey : '',
    sweepsUsed:
      typeof rec.sweepsUsed === 'number' && Number.isFinite(rec.sweepsUsed)
        ? Math.max(0, Math.floor(rec.sweepsUsed))
        : 0,
  };
}

function sanitizeDailyBountyState(raw: unknown): DailyBountyPersistenceState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { dayKey: '', ticketsUsed: 0, clearedTiers: [] };
  }
  const rec = raw as Record<string, unknown>;
  const clearedTiers: DailyBountyTier[] = Array.isArray(rec.clearedTiers)
    ? Array.from(
        new Set(
          rec.clearedTiers.filter((t): t is DailyBountyTier =>
            VALID_BOUNTY_TIERS.includes(t as DailyBountyTier),
          ),
        ),
      ).sort((a, b) => a - b)
    : [];
  return {
    dayKey: typeof rec.dayKey === 'string' ? rec.dayKey : '',
    ticketsUsed:
      typeof rec.ticketsUsed === 'number' && Number.isFinite(rec.ticketsUsed)
        ? Math.max(0, Math.floor(rec.ticketsUsed))
        : 0,
    clearedTiers,
  };
}

export function createDefaultStarterSave(): PersistentSave {
  const now = Date.now();
  const initialMetaRng = deriveDeterministicMetaRngSeed({
    updatedAt: now,
    gold: 120,
    gems: 50,
    crystals: 0,
    unlockedChapter: 1,
    totalSummons: 0,
    pityCounter: 0,
  });
  const starter: PersistentSave = {
    schemaVersion: CURRENT_SAVE_VERSION,
    updatedAt: now,
    metaRngState: initialMetaRng,
    gachaRngState: deriveDefaultGachaRngSeed(initialMetaRng),
    gold: 120,
    gems: 50,
    crystals: 0,
    unlockedChapter: 1,
    selectedChapter: 1,
    bestWaves: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    chapterStars: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    claimedStarMilestones: [],
    claimedWaveChests: {},
    endlessBestWave: 0,
    equipped: {
      staff: enrichGearItemIfNeeded({
        uid: 'starter_eq_staff',
        slot: 'staff',
        tier: 1,
        level: 1,
        setId: 'arcane_storm',
      }),
      robe: enrichGearItemIfNeeded({
        uid: 'starter_eq_robe',
        slot: 'robe',
        tier: 1,
        level: 1,
        setId: 'frost_soul',
      }),
      ring: null,
      crown: null,
      bracer: null,
      boots: null,
    },
    inventory: [],
    autoSmeltTier1WhenFull: false,
    relicAscendCores: 0,
    pendingReforgePreview: null,
    activePetId: null,
    unlockedPets: {
      ice_dragon: 0,
      flame_fox: 0,
      thunder_owl: 0,
      gold_slime: 0,
      stone_gargoyle: 0,
      ember_bat: 0,
      star_slime: 0,
    },
    talents: {
      might: 0,
      vitality: 0,
      arsenal: 0,
      precision: 0,
      ricochet: 0,
      aegis: 0,
      mana_flow: 0,
      fortune: 0,
      giant_slayer: 0,
    },
    unlockedKeystones: [],
    paragonLevel: 0,
    activeMageId: 'arcane_apprentice',
    mages: buildDefaultMagesRecord(),
    wishScrolls: 0,
    astralEmbers: 0,
    pityCounter: 0,
    totalSummons: 0,
    questState: createDefaultQuestState(),
    lifetimeStats: createDefaultLifetimeStats(),
    claimedAchievementIds: [],
    loginState: createDefaultLoginState(),
    patrolState: {
      lastClaimAtMs: now - INITIAL_PATROL_BACKDATE_MS,
      quickPatrolDayKey: '',
      quickPatrolsUsed: 0,
    },
    sweepState: {
      dayKey: '',
      sweepsUsed: 0,
    },
    dailyChestDayKey: '',
    dailyBountyState: {
      dayKey: '',
      ticketsUsed: 0,
      clearedTiers: [],
    },
    discoveredCodexIds: [],
    claimedCodexIds: [],
    seenTabUnlocks: [],
    seenBattleProps: [],
    ch1MasteryShown: false,
    tutorialStep: 'step1_drag_aim',
    soundMuted: false,
    bgmMuted: false,
    sfxMuted: false,
    lowVfxMode: false,
    hapticsEnabled: true,
    showDamageNumbers: true,
    reducedScreenShake: false,
  };
  starter.discoveredCodexIds = getStarterDiscoveredCodexIds(starter);
  return starter;
}

export function detectRawSaveVersion(rawObj: Record<string, unknown>): 1 | 2 | 3 | 4 | 5 | 6 {
  if (typeof rawObj.schemaVersion === 'number' && Number.isFinite(rawObj.schemaVersion)) {
    return Math.max(
      1,
      Math.min(CURRENT_SAVE_VERSION, Math.floor(rawObj.schemaVersion)),
    ) as 1 | 2 | 3 | 4 | 5 | 6;
  }
  if (
    'metaRngState' in rawObj ||
    'patrolState' in rawObj ||
    'paragonLevel' in rawObj ||
    'dailyBountyState' in rawObj
  ) {
    return 6;
  }
  if ('seenTabUnlocks' in rawObj || 'ch1MasteryShown' in rawObj) {
    return 5;
  }
  if ('activeMageId' in rawObj || 'wishScrolls' in rawObj || 'astralEmbers' in rawObj) {
    return 4;
  }
  if ('summonTickets' in rawObj || 'starlight' in rawObj || 'servants' in rawObj) {
    return 3;
  }
  return 2;
}

export function migrateV2ToV3(raw: Record<string, unknown>): Record<string, unknown> {
  const rawPets =
    raw.unlockedPets && typeof raw.unlockedPets === 'object'
      ? (raw.unlockedPets as Record<string, unknown>)
      : {};

  return {
    ...raw,
    crystals:
      typeof raw.crystals === 'number' && Number.isFinite(raw.crystals)
        ? Math.max(0, Math.floor(raw.crystals))
        : 6,
    endlessBestWave:
      typeof raw.endlessBestWave === 'number' && Number.isFinite(raw.endlessBestWave)
        ? Math.max(0, Math.floor(raw.endlessBestWave))
        : 0,
    claimedStarMilestones: Array.isArray(raw.claimedStarMilestones)
      ? raw.claimedStarMilestones
      : [],
    unlockedPets: {
      ice_dragon:
        typeof rawPets.ice_dragon === 'number' && Number.isFinite(rawPets.ice_dragon)
          ? Math.max(1, Math.floor(rawPets.ice_dragon))
          : 1,
      flame_fox:
        typeof rawPets.flame_fox === 'number' && Number.isFinite(rawPets.flame_fox)
          ? Math.max(0, Math.floor(rawPets.flame_fox))
          : 0,
      thunder_owl:
        typeof rawPets.thunder_owl === 'number' && Number.isFinite(rawPets.thunder_owl)
          ? Math.max(0, Math.floor(rawPets.thunder_owl))
          : 0,
      gold_slime:
        typeof rawPets.gold_slime === 'number' && Number.isFinite(rawPets.gold_slime)
          ? Math.max(0, Math.floor(rawPets.gold_slime))
          : 0,
    },
    summonTickets:
      typeof raw.summonTickets === 'number' && Number.isFinite(raw.summonTickets)
        ? Math.max(0, Math.floor(raw.summonTickets))
        : 10,
    starlight:
      typeof raw.starlight === 'number' && Number.isFinite(raw.starlight)
        ? Math.max(0, Math.floor(raw.starlight))
        : 0,
    pityCounter:
      typeof raw.pityCounter === 'number' && Number.isFinite(raw.pityCounter)
        ? Math.max(0, Math.min(HARD_PITY_CAP - 1, Math.floor(raw.pityCounter)))
        : 0,
    ...sanitizePityByBannerField(raw.pityByBanner),
    totalSummons:
      typeof raw.totalSummons === 'number' && Number.isFinite(raw.totalSummons)
        ? Math.max(0, Math.floor(raw.totalSummons))
        : 0,
    schemaVersion: 3,
  };
}

export function migrateV3ToV4(raw: Record<string, unknown>): Record<string, unknown> {
  const wishScrolls =
    typeof raw.wishScrolls === 'number' && Number.isFinite(raw.wishScrolls)
      ? Math.max(0, Math.floor(raw.wishScrolls))
      : typeof raw.summonTickets === 'number' && Number.isFinite(raw.summonTickets)
        ? Math.max(0, Math.floor(raw.summonTickets))
        : 10;

  const astralEmbers =
    typeof raw.astralEmbers === 'number' && Number.isFinite(raw.astralEmbers)
      ? Math.max(0, Math.floor(raw.astralEmbers))
      : typeof raw.starlight === 'number' && Number.isFinite(raw.starlight)
        ? Math.max(0, Math.floor(raw.starlight))
        : 0;

  const rawEquipped =
    raw.equipped && typeof raw.equipped === 'object'
      ? (raw.equipped as Record<string, unknown>)
      : {};

  const enrichedEquipped: Record<GearSlotId, GearItemData> = {
    staff: sanitizeGearPiece(rawEquipped.staff, 'staff', 'starter_eq_staff'),
    robe: sanitizeGearPiece(rawEquipped.robe, 'robe', 'starter_eq_robe'),
    ring: sanitizeGearPiece(rawEquipped.ring, 'ring', 'starter_eq_ring'),
    crown: sanitizeGearPiece(rawEquipped.crown, 'crown', 'starter_eq_crown'),
    bracer: sanitizeGearPiece(rawEquipped.bracer, 'bracer', 'starter_eq_bracer'),
    boots: sanitizeGearPiece(rawEquipped.boots, 'boots', 'starter_eq_boots'),
  };

  const rawInventory = Array.isArray(raw.inventory) ? raw.inventory : [];
  const enrichedInventory: GearItemData[] = [];
  for (let i = 0; i < rawInventory.length; i += 1) {
    const it = rawInventory[i];
    if (!it || typeof it !== 'object') continue;
    const slotCandidate = (it as Record<string, unknown>).slot;
    const fallbackSlot: GearSlotId =
      typeof slotCandidate === 'string' && ALL_GEAR_SLOTS.includes(slotCandidate as GearSlotId)
        ? (slotCandidate as GearSlotId)
        : 'staff';
    enrichedInventory.push(sanitizeGearPiece(it, fallbackSlot, `migrated_bag_${i + 1}`));
  }

  const mages = buildDefaultMagesRecord();
  if (raw.mages && typeof raw.mages === 'object') {
    const rawMages = raw.mages as Record<string, unknown>;
    for (const mageId of ALL_MAGE_IDS) {
      const entry = rawMages[mageId];
      if (entry && typeof entry === 'object') {
        const mRec = entry as Record<string, unknown>;
        const rawLv =
          typeof mRec.level === 'number' && Number.isFinite(mRec.level)
            ? Math.floor(mRec.level)
            : 1;
        const rawStars =
          typeof mRec.stars === 'number' && Number.isFinite(mRec.stars)
            ? Math.floor(mRec.stars)
            : 1;
        const rawShards =
          typeof mRec.shards === 'number' && Number.isFinite(mRec.shards)
            ? Math.floor(mRec.shards)
            : 0;
        mages[mageId] = {
          id: mageId,
          unlocked: mageId === 'arcane_apprentice' ? true : Boolean(mRec.unlocked),
          level: Math.max(1, Math.min(60, rawLv)),
          stars: Math.max(1, Math.min(5, rawStars)) as 1 | 2 | 3 | 4 | 5,
          shards: Math.max(0, rawShards),
        };
      }
    }
  }

  const candidateMage = raw.activeMageId;
  const activeMageId: MageHeroId =
    typeof candidateMage === 'string' &&
    ALL_MAGE_IDS.includes(candidateMage as MageHeroId) &&
    mages[candidateMage as MageHeroId].unlocked
      ? (candidateMage as MageHeroId)
      : 'arcane_apprentice';

  const rest: Record<string, unknown> = { ...raw };
  delete rest.summonTickets;
  delete rest.starlight;
  delete rest.servants;
  delete rest.activeServantId;

  return {
    ...rest,
    equipped: enrichedEquipped,
    inventory: enrichedInventory,
    mages,
    activeMageId,
    wishScrolls,
    astralEmbers,
    unlockedKeystones: Array.isArray(raw.unlockedKeystones) ? raw.unlockedKeystones : [],
    claimedCodexIds: Array.isArray(raw.claimedCodexIds) ? raw.claimedCodexIds : [],
    schemaVersion: 4,
  };
}

function sanitizeChapterNumberMap(
  rawMap: unknown,
  clampStarRange = false,
): Record<number, number> {
  const out: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  if (!rawMap || typeof rawMap !== 'object') {
    return out;
  }
  for (const [key, val] of Object.entries(rawMap as Record<string, unknown>)) {
    const ch = Number(key);
    if (
      !Number.isInteger(ch) ||
      ch < 1 ||
      ch > TOTAL_CAMPAIGN_CHAPTERS ||
      typeof val !== 'number' ||
      !Number.isFinite(val)
    ) {
      continue;
    }
    out[ch] = clampStarRange
      ? Math.max(0, Math.min(3, Math.floor(val)))
      : Math.max(0, Math.floor(val));
  }
  return out;
}

export function migrateV4ToV5(raw: Record<string, unknown>): PersistentSave {
  const unlockedChapter =
    typeof raw.unlockedChapter === 'number' && Number.isFinite(raw.unlockedChapter)
      ? Math.max(1, Math.min(TOTAL_CAMPAIGN_CHAPTERS, Math.floor(raw.unlockedChapter)))
      : 1;

  const selectedChapter =
    typeof raw.selectedChapter === 'number' && Number.isFinite(raw.selectedChapter)
      ? Math.max(1, Math.min(unlockedChapter, Math.floor(raw.selectedChapter)))
      : 1;

  const bestWaves = sanitizeChapterNumberMap(raw.bestWaves, false);
  const chapterStars = sanitizeChapterNumberMap(raw.chapterStars, true);

  const rawEquipped =
    raw.equipped && typeof raw.equipped === 'object'
      ? (raw.equipped as Record<string, unknown>)
      : {};

  const equipped: Record<GearSlotId, GearItemData | null> = {
    staff: sanitizeGearPiece(rawEquipped.staff, 'staff', 'starter_eq_staff'),
    robe: sanitizeGearPiece(rawEquipped.robe, 'robe', 'starter_eq_robe'),
    ring: sanitizeGearPieceNullable(rawEquipped.ring, 'ring', 'starter_eq_ring'),
    crown: sanitizeGearPieceNullable(rawEquipped.crown, 'crown', 'starter_eq_crown'),
    bracer: sanitizeGearPieceNullable(rawEquipped.bracer, 'bracer', 'starter_eq_bracer'),
    boots: sanitizeGearPieceNullable(rawEquipped.boots, 'boots', 'starter_eq_boots'),
  };

  const rawInventory = Array.isArray(raw.inventory) ? raw.inventory : [];
  const inventory: GearItemData[] = [];
  for (let i = 0; i < rawInventory.length; i += 1) {
    const it = rawInventory[i];
    if (!it || typeof it !== 'object') continue;
    const slotCandidate = (it as Record<string, unknown>).slot;
    const fallbackSlot: GearSlotId =
      typeof slotCandidate === 'string' && ALL_GEAR_SLOTS.includes(slotCandidate as GearSlotId)
        ? (slotCandidate as GearSlotId)
        : 'staff';
    inventory.push(sanitizeGearPiece(it, fallbackSlot, `bag_gear_${i + 1}`));
  }

  const rawPets =
    raw.unlockedPets && typeof raw.unlockedPets === 'object'
      ? (raw.unlockedPets as Record<string, unknown>)
      : {};
  const legacyDefaultIceDragon =
    raw.activePetId === 'ice_dragon' || unlockedChapter >= 6 ? 1 : 0;
  const unlockedPets: Record<PetId, number> = {
    ice_dragon:
      typeof rawPets.ice_dragon === 'number' && Number.isFinite(rawPets.ice_dragon)
        ? Math.max(0, Math.floor(rawPets.ice_dragon))
        : legacyDefaultIceDragon,
    flame_fox:
      typeof rawPets.flame_fox === 'number' && Number.isFinite(rawPets.flame_fox)
        ? Math.max(0, Math.floor(rawPets.flame_fox))
        : 0,
    thunder_owl:
      typeof rawPets.thunder_owl === 'number' && Number.isFinite(rawPets.thunder_owl)
        ? Math.max(0, Math.floor(rawPets.thunder_owl))
        : 0,
    gold_slime:
      typeof rawPets.gold_slime === 'number' && Number.isFinite(rawPets.gold_slime)
        ? Math.max(0, Math.floor(rawPets.gold_slime))
        : 0,
    stone_gargoyle:
      typeof rawPets.stone_gargoyle === 'number' && Number.isFinite(rawPets.stone_gargoyle)
        ? Math.max(0, Math.floor(rawPets.stone_gargoyle))
        : 0,
    ember_bat:
      typeof rawPets.ember_bat === 'number' && Number.isFinite(rawPets.ember_bat)
        ? Math.max(0, Math.floor(rawPets.ember_bat))
        : 0,
    star_slime:
      typeof rawPets.star_slime === 'number' && Number.isFinite(rawPets.star_slime)
        ? Math.max(0, Math.floor(rawPets.star_slime))
        : 0,
  };

  const candidatePet = raw.activePetId;
  const firstUnlockedPet =
    ALL_PET_IDS.find((pid) => (unlockedPets[pid] ?? 0) >= 1) ?? null;
  const activePetId: PetId | null =
    candidatePet === null
      ? null
      : typeof candidatePet === 'string' &&
          ALL_PET_IDS.includes(candidatePet as PetId) &&
          (unlockedPets[candidatePet as PetId] ?? 0) >= 1
        ? (candidatePet as PetId)
        : firstUnlockedPet;

  const rawTalents =
    raw.talents && typeof raw.talents === 'object'
      ? (raw.talents as Record<string, unknown>)
      : {};
  const talents: Record<TalentNodeId, number> = {
    might: 0,
    vitality: 0,
    arsenal: 0,
    precision: 0,
    ricochet: 0,
    aegis: 0,
    mana_flow: 0,
    fortune: 0,
    giant_slayer: 0,
  };
  for (const tMeta of TALENT_META) {
    const val = rawTalents[tMeta.id];
    if (typeof val === 'number' && Number.isFinite(val)) {
      talents[tMeta.id] = Math.max(0, Math.min(tMeta.maxLevel, Math.floor(val)));
    }
  }

  const validKeystoneSet = new Set<TalentKeystoneId>(
    TALENT_BRANCH_META.map((b) => b.keystoneId),
  );
  const unlockedKeystones: TalentKeystoneId[] = Array.isArray(raw.unlockedKeystones)
    ? raw.unlockedKeystones.filter(
        (id): id is TalentKeystoneId =>
          typeof id === 'string' && validKeystoneSet.has(id as TalentKeystoneId),
      )
    : [];

  const mages = buildDefaultMagesRecord();
  if (raw.mages && typeof raw.mages === 'object') {
    const rawMages = raw.mages as Record<string, unknown>;
    for (const mageId of ALL_MAGE_IDS) {
      const entry = rawMages[mageId];
      if (entry && typeof entry === 'object') {
        const mRec = entry as Record<string, unknown>;
        const rawLv =
          typeof mRec.level === 'number' && Number.isFinite(mRec.level)
            ? Math.floor(mRec.level)
            : 1;
        const rawStars =
          typeof mRec.stars === 'number' && Number.isFinite(mRec.stars)
            ? Math.floor(mRec.stars)
            : 1;
        const rawShards =
          typeof mRec.shards === 'number' && Number.isFinite(mRec.shards)
            ? Math.floor(mRec.shards)
            : 0;
        mages[mageId] = {
          id: mageId,
          unlocked: mageId === 'arcane_apprentice' ? true : Boolean(mRec.unlocked),
          level: Math.max(1, Math.min(60, rawLv)),
          stars: Math.max(1, Math.min(5, rawStars)) as 1 | 2 | 3 | 4 | 5,
          shards: Math.max(0, rawShards),
        };
      }
    }
  }

  const candidateMage = raw.activeMageId;
  const activeMageId: MageHeroId =
    typeof candidateMage === 'string' &&
    ALL_MAGE_IDS.includes(candidateMage as MageHeroId) &&
    mages[candidateMage as MageHeroId].unlocked
      ? (candidateMage as MageHeroId)
      : 'arcane_apprentice';

  // Backfill seenTabUnlocks automatically for returning players (unlockedChapter >= 2)
  // while preserving explicit seenTabUnlocks arrays on v5/v6 round-trips.
  let seenTabUnlocks: SeenTabUnlockId[];
  if (Array.isArray(raw.seenTabUnlocks)) {
    const seenSet = new Set<SeenTabUnlockId>();
    for (const item of raw.seenTabUnlocks) {
      if (
        typeof item === 'string' &&
        VALID_SEEN_TAB_UNLOCKS.includes(item as SeenTabUnlockId)
      ) {
        seenSet.add(item as SeenTabUnlockId);
      }
    }
    seenTabUnlocks = Array.from(seenSet);
  } else {
    const inferred: SeenTabUnlockId[] = [];
    if (unlockedChapter >= 3) inferred.push('mages');
    if (unlockedChapter >= 4) inferred.push('summon');
    if (unlockedChapter >= 5) inferred.push('talents');
    if (unlockedChapter >= 6) inferred.push('pets', 'bounty');
    if (unlockedChapter >= 8) inferred.push('relic_banner');
    if (unlockedChapter >= 10) inferred.push('forge', 'endless');
    seenTabUnlocks = inferred;
  }

  const ch1MasteryShown =
    typeof raw.ch1MasteryShown === 'boolean' ? raw.ch1MasteryShown : unlockedChapter >= 2;

  const tutorialStep: TutorialStepId =
    typeof raw.tutorialStep === 'string' &&
    VALID_TUTORIAL_STEPS.includes(raw.tutorialStep as TutorialStepId)
      ? (raw.tutorialStep as TutorialStepId)
      : unlockedChapter >= 2
        ? 'completed'
        : 'step1_drag_aim';

  const updatedAt =
    typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) && raw.updatedAt > 0
      ? Math.floor(raw.updatedAt)
      : Date.now();

  const migratedSave: PersistentSave = {
    schemaVersion: 5,
    updatedAt,
    gold:
      typeof raw.gold === 'number' && Number.isFinite(raw.gold)
        ? Math.max(0, Math.floor(raw.gold))
        : 600,
    gems:
      typeof raw.gems === 'number' && Number.isFinite(raw.gems)
        ? Math.max(0, Math.floor(raw.gems))
        : 260,
    crystals:
      typeof raw.crystals === 'number' && Number.isFinite(raw.crystals)
        ? Math.max(0, Math.floor(raw.crystals))
        : 6,
    unlockedChapter,
    selectedChapter,
    bestWaves,
    chapterStars,
    claimedStarMilestones: Array.isArray(raw.claimedStarMilestones)
      ? raw.claimedStarMilestones.filter(
          (n): n is number => typeof n === 'number' && Number.isFinite(n),
        )
      : [],
    endlessBestWave:
      typeof raw.endlessBestWave === 'number' && Number.isFinite(raw.endlessBestWave)
        ? Math.max(0, Math.floor(raw.endlessBestWave))
        : 0,
    equipped,
    inventory,
    autoSmeltTier1WhenFull: Boolean(raw.autoSmeltTier1WhenFull),
    activePetId,
    unlockedPets,
    talents,
    unlockedKeystones,
    activeMageId,
    mages,
    wishScrolls:
      typeof raw.wishScrolls === 'number' && Number.isFinite(raw.wishScrolls)
        ? Math.max(0, Math.floor(raw.wishScrolls))
        : 10,
    astralEmbers:
      typeof raw.astralEmbers === 'number' && Number.isFinite(raw.astralEmbers)
        ? Math.max(0, Math.floor(raw.astralEmbers))
        : 0,
    pityCounter:
      typeof raw.pityCounter === 'number' && Number.isFinite(raw.pityCounter)
        ? Math.max(0, Math.min(HARD_PITY_CAP - 1, Math.floor(raw.pityCounter)))
        : 0,
    ...sanitizePityByBannerField(raw.pityByBanner),
    totalSummons:
      typeof raw.totalSummons === 'number' && Number.isFinite(raw.totalSummons)
        ? Math.max(0, Math.floor(raw.totalSummons))
        : 0,
    discoveredCodexIds: Array.isArray(raw.discoveredCodexIds)
      ? raw.discoveredCodexIds.filter((id): id is string => typeof id === 'string')
      : [],
    claimedCodexIds: Array.isArray(raw.claimedCodexIds)
      ? raw.claimedCodexIds.filter((id): id is string => typeof id === 'string')
      : [],
    seenTabUnlocks,
    ch1MasteryShown,
    tutorialStep,
    soundMuted: Boolean(raw.soundMuted),
    hapticsEnabled: typeof raw.hapticsEnabled === 'boolean' ? raw.hapticsEnabled : true,
    showDamageNumbers:
      typeof raw.showDamageNumbers === 'boolean' ? raw.showDamageNumbers : true,
    reducedScreenShake: Boolean(raw.reducedScreenShake),
  };

  migratedSave.discoveredCodexIds = getStarterDiscoveredCodexIds(migratedSave);
  return migratedSave;
}

function computeMigrationSmeltReward(item: GearItemData): { gold: number; crystals: number } {
  const lvBonus = Math.max(0, item.level - 1);
  const relicBonusCrystals = item.relicId ? 10 : 0;
  switch (item.tier) {
    case 1:
      return { gold: 45 + lvBonus * 35, crystals: 1 + relicBonusCrystals };
    case 2:
      return { gold: 110 + lvBonus * 50, crystals: 2 + relicBonusCrystals };
    case 3:
      return { gold: 260 + lvBonus * 70, crystals: 5 + relicBonusCrystals };
    case 4:
      return { gold: 600 + lvBonus * 95, crystals: 12 + relicBonusCrystals };
    case 5:
      return { gold: 1400 + lvBonus * 130, crystals: 28 + relicBonusCrystals };
  }
}

export function migrateV5ToV6(
  prev: PersistentSave,
  raw?: Record<string, unknown>,
): PersistentSave {
  const source = raw ?? (prev as unknown as Record<string, unknown>);
  let bonusEmbersFromOverflow = 0;
  let bonusGoldFromOverflow = 0;
  let bonusCrystalsFromOverflow = 0;

  // 1. Clamp unlockedPets[pid] > MAX_PET_LEVEL (15) to 15, refunding +(excessLevels * 12) astralEmbers
  const nextPets: Record<PetId, number> = { ...prev.unlockedPets };
  for (const pid of ALL_PET_IDS) {
    const lv = nextPets[pid] ?? 0;
    if (lv > MAX_PET_LEVEL) {
      const excessLevels = lv - MAX_PET_LEVEL;
      bonusEmbersFromOverflow += excessLevels * 12;
      nextPets[pid] = MAX_PET_LEVEL;
    }
  }

  // 2. For any mage at stars === 5 with shards > 0, convert leftover shards 1:1 into astralEmbers
  const baseMages = prev.mages ?? buildDefaultMagesRecord();
  const nextMages: Record<MageHeroId, OwnedMageState> = buildDefaultMagesRecord();
  for (const mageId of ALL_MAGE_IDS) {
    const m = baseMages[mageId] ?? nextMages[mageId];
    if (m.stars >= 5 && m.shards > 0) {
      bonusEmbersFromOverflow += m.shards;
      nextMages[mageId] = {
        ...m,
        stars: 5,
        shards: 0,
      };
    } else {
      nextMages[mageId] = { ...m };
    }
  }

  // 3. Deterministic non-zero uint32 metaRngState & isolated gachaRngState
  let metaRngState: number;
  if (
    typeof source.metaRngState === 'number' &&
    Number.isFinite(source.metaRngState) &&
    (Math.floor(source.metaRngState) >>> 0) !== 0
  ) {
    metaRngState = Math.floor(source.metaRngState) >>> 0;
  } else {
    metaRngState = deriveDeterministicMetaRngSeed(prev);
  }

  const gachaRngState =
    typeof source.gachaRngState === 'number' &&
    Number.isFinite(source.gachaRngState) &&
    (Math.floor(source.gachaRngState) >>> 0) !== 0
      ? Math.floor(source.gachaRngState) >>> 0
      : deriveDefaultGachaRngSeed(metaRngState);

  const paragonLevel =
    typeof source.paragonLevel === 'number' && Number.isFinite(source.paragonLevel)
      ? Math.max(0, Math.min(MAX_PARAGON_LEVEL, Math.floor(source.paragonLevel)))
      : 0;

  const relicAscendCores =
    typeof source.relicAscendCores === 'number' && Number.isFinite(source.relicAscendCores)
      ? Math.max(0, Math.floor(source.relicAscendCores))
      : 0;

  const sanitizedPendingReforge = sanitizePendingReforgePreview(source.pendingReforgePreview);
  const normalizedEquipped: Record<GearSlotId, GearItemData | null> = {
    staff: prev.equipped.staff
      ? enrichGearItemIfNeeded(prev.equipped.staff)
      : enrichGearItemIfNeeded({
          uid: 'starter_eq_staff',
          slot: 'staff',
          tier: 1,
          level: 1,
          setId: 'arcane_storm',
        }),
    robe: prev.equipped.robe
      ? enrichGearItemIfNeeded(prev.equipped.robe)
      : enrichGearItemIfNeeded({
          uid: 'starter_eq_robe',
          slot: 'robe',
          tier: 1,
          level: 1,
          setId: 'frost_soul',
        }),
    ring: prev.equipped.ring ? enrichGearItemIfNeeded(prev.equipped.ring) : null,
    crown: prev.equipped.crown ? enrichGearItemIfNeeded(prev.equipped.crown) : null,
    bracer: prev.equipped.bracer ? enrichGearItemIfNeeded(prev.equipped.bracer) : null,
    boots: prev.equipped.boots ? enrichGearItemIfNeeded(prev.equipped.boots) : null,
  };

  let normalizedInventory: GearItemData[] = Array.isArray(prev.inventory)
    ? prev.inventory.map((it) => enrichGearItemIfNeeded(it))
    : [];

  if (normalizedInventory.length > MAX_INVENTORY_CAPACITY) {
    const pendingTargetUid = sanitizedPendingReforge?.targetUid ?? null;
    const ranked = normalizedInventory
      .map((item, origIdx) => ({ item, origIdx }))
      .sort((a, b) => {
        const aIsPending = pendingTargetUid !== null && a.item.uid === pendingTargetUid;
        const bIsPending = pendingTargetUid !== null && b.item.uid === pendingTargetUid;
        if (aIsPending !== bIsPending) return aIsPending ? -1 : 1;
        if (Boolean(a.item.locked) !== Boolean(b.item.locked)) {
          return a.item.locked ? -1 : 1;
        }
        if (Boolean(a.item.relicId) !== Boolean(b.item.relicId)) {
          return a.item.relicId ? -1 : 1;
        }
        if (b.item.tier !== a.item.tier) return b.item.tier - a.item.tier;
        if (b.item.level !== a.item.level) return b.item.level - a.item.level;
        return a.origIdx - b.origIdx;
      });

    const kept = ranked.slice(0, MAX_INVENTORY_CAPACITY).map((entry) => entry.item);
    const excess = ranked.slice(MAX_INVENTORY_CAPACITY);
    for (const entry of excess) {
      const rw = computeMigrationSmeltReward(entry.item);
      bonusGoldFromOverflow += rw.gold;
      bonusCrystalsFromOverflow += rw.crystals;
    }
    normalizedInventory = kept;
  }

  let pendingReforgePreview: PendingReforgePreview | null = sanitizedPendingReforge;
  if (pendingReforgePreview) {
    const matchedTarget =
      Object.values(normalizedEquipped).find(
        (it) => it !== null && it.uid === pendingReforgePreview!.targetUid,
      ) ??
      normalizedInventory.find((it) => it.uid === pendingReforgePreview!.targetUid);
    if (!matchedTarget || (matchedTarget.tier < 2 && !matchedTarget.relicId)) {
      pendingReforgePreview = null;
    }
  }

  const claimedWaveChests = sanitizeClaimedWaveChests(source.claimedWaveChests);
  const patrolState = sanitizePatrolState(source.patrolState, Date.now());
  const sweepState = sanitizeSweepState(source.sweepState);
  const dailyChestDayKey =
    typeof source.dailyChestDayKey === 'string' ? source.dailyChestDayKey : '';
  const dailyBountyState = sanitizeDailyBountyState(source.dailyBountyState);
  // v7.2 out-of-run progression (optional fields; older saves start empty, backfilled from legacy records)
  const questState = sanitizeQuestState(source.questState);
  const lifetimeStats = sanitizeLifetimeStats(source.lifetimeStats);
  const clearedCount = Object.values(prev.chapterStars ?? {}).filter(
    (stars) => typeof stars === 'number' && stars > 0,
  ).length;
  lifetimeStats.summons = Math.max(
    lifetimeStats.summons,
    Math.max(0, Math.floor(prev.totalSummons ?? 0)),
  );
  lifetimeStats.battlesWon = Math.max(lifetimeStats.battlesWon, clearedCount);
  lifetimeStats.bossesDefeated = Math.max(lifetimeStats.bossesDefeated, clearedCount);
  const claimedAchievementIds = sanitizeAchievementIds(source.claimedAchievementIds);
  const loginState = sanitizeLoginState(source.loginState);
  const seenBattleProps: BoardPropKind[] = Array.isArray(source.seenBattleProps)
    ? Array.from(
        new Set(
          source.seenBattleProps.filter(
            (p): p is BoardPropKind => typeof p === 'string' && p.length > 0,
          ),
        ),
      )
    : [];

  const bgmMuted =
    typeof source.bgmMuted === 'boolean' ? source.bgmMuted : Boolean(prev.soundMuted);
  const sfxMuted =
    typeof source.sfxMuted === 'boolean' ? source.sfxMuted : Boolean(prev.soundMuted);
  const soundMuted =
    typeof source.bgmMuted === 'boolean' || typeof source.sfxMuted === 'boolean'
      ? Boolean(bgmMuted && sfxMuted)
      : Boolean(prev.soundMuted);
  const lowVfxMode = typeof source.lowVfxMode === 'boolean' ? source.lowVfxMode : false;

  const v6Save: PersistentSave = {
    ...prev,
    schemaVersion: CURRENT_SAVE_VERSION,
    metaRngState,
    gachaRngState,
    gold: prev.gold + bonusGoldFromOverflow,
    crystals: prev.crystals + bonusCrystalsFromOverflow,
    equipped: normalizedEquipped,
    inventory: normalizedInventory,
    claimedWaveChests,
    relicAscendCores,
    pendingReforgePreview,
    unlockedPets: nextPets,
    paragonLevel,
    mages: nextMages,
    astralEmbers: (prev.astralEmbers ?? 0) + bonusEmbersFromOverflow,
    patrolState,
    sweepState,
    dailyChestDayKey,
    dailyBountyState,
    questState,
    lifetimeStats,
    claimedAchievementIds,
    loginState,
    seenBattleProps,
    soundMuted,
    bgmMuted,
    sfxMuted,
    lowVfxMode,
  };

  v6Save.discoveredCodexIds = getStarterDiscoveredCodexIds(v6Save);
  return v6Save;
}

/**
 * v7.1: legacy/imported saves could hold several gear pieces sharing one uid (e.g. a starter staff
 * equipped plus a bag copy). Uid-based actions then hit every copy — re-uid the duplicates.
 */
export function dedupeGearUids(save: PersistentSave): PersistentSave {
  const seen = new Set<string>();
  let changed = false;
  let n = 0;
  const fresh = (uid: string): string => {
    let next = `${uid}_d${n}`;
    while (seen.has(next)) {
      n += 1;
      next = `${uid}_d${n}`;
    }
    n += 1;
    return next;
  };
  const equipped = { ...save.equipped };
  for (const slot of Object.keys(equipped) as (keyof typeof equipped)[]) {
    const piece = equipped[slot];
    if (!piece) continue;
    if (seen.has(piece.uid)) {
      equipped[slot] = { ...piece, uid: fresh(piece.uid) };
      changed = true;
    }
    seen.add(equipped[slot]!.uid);
  }
  const inventory = save.inventory.map((it) => {
    if (!seen.has(it.uid)) {
      seen.add(it.uid);
      return it;
    }
    changed = true;
    const next = { ...it, uid: fresh(it.uid) };
    seen.add(next.uid);
    return next;
  });
  return changed ? { ...save, equipped, inventory } : save;
}

export function migrateSaveToLatest(rawInput: unknown): {
  ok: boolean;
  save: PersistentSave;
  fromVersion: number;
  error?: string;
} {
  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    return {
      ok: false,
      save: createDefaultStarterSave(),
      fromVersion: 0,
      error: '存档数据并非有效对象',
    };
  }

  const rawObj0 = rawInput as Record<string, unknown>;
  // v7.1: a single corrupted currency (null / NaN) no longer discards the whole save — that field
  // falls back to 0 and the rest of the progress is kept.
  const rawObj: Record<string, unknown> =
    typeof rawObj0.gold === 'number' && Number.isFinite(rawObj0.gold)
      ? rawObj0
      : { ...rawObj0, gold: 0 };
  if (
    !rawObj.equipped ||
    typeof rawObj.equipped !== 'object' ||
    Array.isArray(rawObj.equipped) ||
    !Array.isArray(rawObj.inventory)
  ) {
    return {
      ok: false,
      save: createDefaultStarterSave(),
      fromVersion: 0,
      error: '存档核心字段缺失或已损坏',
    };
  }

  const fromVersion = detectRawSaveVersion(rawObj);
  let stage: Record<string, unknown> = { ...rawObj };

  if (fromVersion <= 2) {
    stage = migrateV2ToV3(stage);
  }
  if (fromVersion <= 3) {
    stage = migrateV3ToV4(stage);
  }
  const v5Save = migrateV4ToV5(stage);
  const finalSave = dedupeGearUids(migrateV5ToV6(v5Save, stage));

  return {
    ok: true,
    save: finalSave,
    fromVersion,
  };
}

export function loadSaveSyncFromLocalStorage(): PersistentSave {
  lastLoadWasFallback = true;
  const ls = getSafeLocalStorage();
  if (!ls) {
    return createDefaultStarterSave();
  }

  let raw: string | null = null;
  try {
    raw = ls.getItem(SAVE_STORAGE_KEY);
  } catch {
    return createDefaultStarterSave();
  }

  if (!raw) {
    return createDefaultStarterSave();
  }

  const parsedOk = tryParseAndMigrateRawSave(raw);
  if (parsedOk) {
    lastLoadWasFallback = false;
    try {
      ls.setItem(LAST_GOOD_BACKUP_KEY, raw);
    } catch {
      // Ignore storage quota errors
    }
    return parsedOk;
  }
  try {
    ls.setItem(CORRUPT_BACKUP_KEY, raw);
  } catch {
    // Ignore storage quota errors
  }
  // v7.1: fall back to the last save that loaded successfully before a brand-new save
  const backup = readBackupSave(LAST_GOOD_BACKUP_KEY);
  if (backup) lastLoadWasFallback = false;
  return backup ?? createDefaultStarterSave();
}

function tryParseAndMigrateRawSave(raw: string | null): PersistentSave | null {
  if (!raw) return null;
  try {
    const migrated = migrateSaveToLatest(JSON.parse(raw) as unknown);
    return migrated.ok ? migrated.save : null;
  } catch {
    return null;
  }
}

/** Reads and migrates a backup slot (last-good / pre-import). Returns null when absent or invalid. */
export function readBackupSave(key: string): PersistentSave | null {
  const ls = getSafeLocalStorage();
  if (!ls) return null;
  try {
    return tryParseAndMigrateRawSave(ls.getItem(key));
  } catch {
    return null;
  }
}

export function writeBackupSave(key: string, save: PersistentSave): void {
  const ls = getSafeLocalStorage();
  if (!ls) return;
  try {
    ls.setItem(key, serializeSaveSafely(save));
  } catch {
    // Ignore storage quota errors
  }
}

export async function readNativePreferencesSave(): Promise<PersistentSave | null> {
  try {
    const { value } = await Preferences.get({ key: SAVE_STORAGE_KEY });
    if (!value) {
      return null;
    }
    const parsed: unknown = JSON.parse(value);
    const rawObj =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    const rawTimestamp =
      rawObj &&
      typeof rawObj.updatedAt === 'number' &&
      Number.isFinite(rawObj.updatedAt) &&
      rawObj.updatedAt > 0
        ? Math.floor(rawObj.updatedAt)
        : 0;

    const migrated = migrateSaveToLatest(parsed);
    if (!migrated.ok) {
      return null;
    }

    return {
      ...migrated.save,
      updatedAt: rawTimestamp,
    };
  } catch {
    return null;
  }
}

export function syncSaveToLocalStorage(save: PersistentSave): void {
  const ls = getSafeLocalStorage();
  if (!ls) return;
  const stamped: PersistentSave = {
    ...save,
    schemaVersion: CURRENT_SAVE_VERSION,
    updatedAt:
      typeof save.updatedAt === 'number' && Number.isFinite(save.updatedAt) && save.updatedAt > 0
        ? Math.floor(save.updatedAt)
        : Date.now(),
  };
  try {
    ls.setItem(SAVE_STORAGE_KEY, serializeSaveSafely(stamped));
  } catch {
    // Ignore storage quota errors
  }
}

let pendingSaveSnapshot: PersistentSave | null = null;
let saveDebounceTimerId: ReturnType<typeof setTimeout> | null = null;
let lifecycleFlushBound = false;

function writeSaveToStorageLayersNow(save: PersistentSave): void {
  const stamped: PersistentSave = {
    ...save,
    schemaVersion: CURRENT_SAVE_VERSION,
    updatedAt: Date.now(),
  };
  const serialized = serializeSaveSafely(stamped);

  const ls = getSafeLocalStorage();
  if (ls) {
    try {
      ls.setItem(SAVE_STORAGE_KEY, serialized);
    } catch {
      // Ignore storage quota errors in restricted WebViews
    }
  }

  try {
    if (typeof Preferences?.set === 'function') {
      void Promise.resolve(
        Preferences.set({ key: SAVE_STORAGE_KEY, value: serialized }),
      ).catch(() => {});
    }
  } catch {
    // Ignore synchronous plugin errors in pure Node/test environments
  }
}

export function flushPendingSave(): void {
  if (saveDebounceTimerId !== null) {
    globalThis.clearTimeout(saveDebounceTimerId);
    saveDebounceTimerId = null;
  }
  if (!pendingSaveSnapshot) {
    return;
  }
  const snapshot = pendingSaveSnapshot;
  pendingSaveSnapshot = null;
  writeSaveToStorageLayersNow(snapshot);
}

function ensureSaveFlushLifecycleListeners(): void {
  if (lifecycleFlushBound) return;
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    lifecycleFlushBound = true;
    window.addEventListener('pagehide', () => {
      flushPendingSave();
    });
    window.addEventListener('arcane-app-visibility', (ev: Event) => {
      const detail = (ev as CustomEvent<boolean>).detail;
      if (detail === false) {
        flushPendingSave();
      }
    });
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden' || document.hidden) {
          flushPendingSave();
        }
      });
    }
  }
}

ensureSaveFlushLifecycleListeners();

/**
 * v7.1: true when the last `loadSaveSyncFromLocalStorage` had nothing usable and fell back to a
 * fresh starter save (e.g. the WebView wiped localStorage). Only then may a native copy with a
 * higher chapter win despite an older timestamp — otherwise an old native copy could undo a
 * deliberate reset / lower-chapter import whose async native write had not finished.
 */
let lastLoadWasFallback = false;
export function didLastLoadFallBackToStarter(): boolean {
  return lastLoadWasFallback;
}

export async function hydrateSaveFromNativePreferences(
  currentSave: PersistentSave | (() => PersistentSave),
  shouldApply: () => boolean = () => true,
): Promise<PersistentSave | null> {
  if (pendingSaveSnapshot !== null) {
    return null;
  }

  const ls = getSafeLocalStorage();
  let preAwaitRaw: string | null = null;
  if (ls) {
    try {
      preAwaitRaw = ls.getItem(SAVE_STORAGE_KEY);
    } catch {
      preAwaitRaw = null;
    }
  }

  const nativeSave = await readNativePreferencesSave();
  if (!nativeSave || pendingSaveSnapshot !== null) {
    return null;
  }

  // Abort if localStorage was mutated while awaiting Capacitor Preferences
  if (ls) {
    try {
      if (ls.getItem(SAVE_STORAGE_KEY) !== preAwaitRaw) {
        return null;
      }
    } catch {
      // Ignore storage read errors
    }
  }

  const liveSave = typeof currentSave === 'function' ? currentSave() : currentSave;
  const isNewerTimestamp = (nativeSave.updatedAt ?? 0) > (liveSave.updatedAt ?? 0);
  const isHigherProgress =
    lastLoadWasFallback && nativeSave.unlockedChapter > liveSave.unlockedChapter;

  if ((!isNewerTimestamp && !isHigherProgress) || !shouldApply()) {
    return null;
  }

  const appliedSave: PersistentSave =
    nativeSave.updatedAt && nativeSave.updatedAt > 0
      ? nativeSave
      : { ...nativeSave, updatedAt: Date.now() };
  syncSaveToLocalStorage(appliedSave);
  return appliedSave;
}

export function persistSaveDualLayer(
  save: PersistentSave,
  options?: { immediate?: boolean },
): void {
  ensureSaveFlushLifecycleListeners();
  pendingSaveSnapshot = save;

  if (options?.immediate) {
    flushPendingSave();
    return;
  }

  if (saveDebounceTimerId !== null) {
    globalThis.clearTimeout(saveDebounceTimerId);
  }
  saveDebounceTimerId = globalThis.setTimeout(() => {
    saveDebounceTimerId = null;
    flushPendingSave();
  }, SAVE_PERSIST_DEBOUNCE_MS);
}

function stripTransientSaveFields(save: PersistentSave): PersistentSave {
  const bgmMuted = save.bgmMuted ?? Boolean(save.soundMuted);
  const sfxMuted = save.sfxMuted ?? Boolean(save.soundMuted);
  const cleanMetaRng = normalizeMetaRngState(
    save.metaRngState ?? deriveDeterministicMetaRngSeed(save),
  );
  const cleanGachaRng = normalizeGachaRngState(save.gachaRngState, cleanMetaRng);
  return {
    schemaVersion: CURRENT_SAVE_VERSION,
    updatedAt:
      typeof save.updatedAt === 'number' && Number.isFinite(save.updatedAt) && save.updatedAt > 0
        ? Math.floor(save.updatedAt)
        : Date.now(),
    metaRngState: cleanMetaRng,
    gachaRngState: cleanGachaRng,
    gold: save.gold,
    gems: save.gems,
    crystals: save.crystals,
    unlockedChapter: save.unlockedChapter,
    selectedChapter: save.selectedChapter,
    bestWaves: save.bestWaves,
    chapterStars: save.chapterStars,
    claimedStarMilestones: save.claimedStarMilestones,
    claimedWaveChests: sanitizeClaimedWaveChests(save.claimedWaveChests),
    endlessBestWave: save.endlessBestWave,
    equipped: save.equipped,
    inventory: save.inventory,
    autoSmeltTier1WhenFull: Boolean(save.autoSmeltTier1WhenFull),
    relicAscendCores: Math.max(0, Math.floor(save.relicAscendCores ?? 0)),
    pendingReforgePreview: sanitizePendingReforgePreview(save.pendingReforgePreview),
    activePetId: save.activePetId,
    unlockedPets: save.unlockedPets,
    talents: save.talents,
    unlockedKeystones: save.unlockedKeystones ?? [],
    paragonLevel: Math.max(0, Math.min(MAX_PARAGON_LEVEL, Math.floor(save.paragonLevel ?? 0))),
    activeMageId: save.activeMageId ?? 'arcane_apprentice',
    mages: save.mages ?? buildDefaultMagesRecord(),
    wishScrolls: save.wishScrolls ?? 0,
    astralEmbers: save.astralEmbers ?? 0,
    pityCounter: save.pityCounter ?? 0,
    ...sanitizePityByBannerField(save.pityByBanner),
    totalSummons: save.totalSummons ?? 0,
    patrolState: sanitizePatrolState(save.patrolState, Date.now()),
    sweepState: sanitizeSweepState(save.sweepState),
    dailyChestDayKey: save.dailyChestDayKey ?? '',
    dailyBountyState: sanitizeDailyBountyState(save.dailyBountyState),
    questState: sanitizeQuestState(save.questState),
    lifetimeStats: sanitizeLifetimeStats(save.lifetimeStats),
    claimedAchievementIds: sanitizeAchievementIds(save.claimedAchievementIds),
    loginState: sanitizeLoginState(save.loginState),
    discoveredCodexIds: save.discoveredCodexIds ?? [],
    claimedCodexIds: save.claimedCodexIds ?? [],
    seenTabUnlocks: save.seenTabUnlocks ?? [],
    seenBattleProps: save.seenBattleProps ?? [],
    ch1MasteryShown: Boolean(save.ch1MasteryShown),
    tutorialStep: save.tutorialStep,
    soundMuted: Boolean(save.soundMuted),
    bgmMuted: Boolean(bgmMuted),
    sfxMuted: Boolean(sfxMuted),
    lowVfxMode: Boolean(save.lowVfxMode),
    hapticsEnabled: save.hapticsEnabled,
    showDamageNumbers: save.showDamageNumbers ?? true,
    reducedScreenShake: Boolean(save.reducedScreenShake),
  };
}

export function exportSaveCode(save: PersistentSave): string {
  const cleanSave = stripTransientSaveFields(save);
  const json = JSON.stringify(cleanSave);
  const compressed = zlibSync(strToU8(json), { level: 9 });
  const checksum = computeFnv1aHex(compressed);
  const payload = uint8ToBase64Url(compressed);
  return `${SAVE_CODE_PREFIX}${checksum}.${payload}`;
}

export type SaveCodePreviewResult =
  | {
      ok: true;
      save: PersistentSave;
      summary: {
        unlockedChapter: number;
        activeMageId: string;
        gold: number;
        gems: number;
        totalStars: number;
      };
    }
  | {
      ok: false;
      error: string;
    };

export function previewSaveCode(code: string): SaveCodePreviewResult {
  const trimmed = typeof code === 'string' ? code.trim() : '';
  if (!trimmed) {
    return { ok: false, error: '请粘贴存档码后再校验' };
  }

  let matchedPrefix: string | null = null;
  if (trimmed.startsWith(SAVE_CODE_PREFIX)) {
    matchedPrefix = SAVE_CODE_PREFIX;
  } else if (trimmed.startsWith(LEGACY_SAVE_CODE_PREFIX)) {
    matchedPrefix = LEGACY_SAVE_CODE_PREFIX;
  }

  if (!matchedPrefix) {
    return { ok: false, error: '存档码前缀无效（需以 ABM6- 或 ABM5- 开头）' };
  }

  const body = trimmed.slice(matchedPrefix.length);
  const dotIdx = body.indexOf('.');
  if (dotIdx !== 8 || body.indexOf('.', dotIdx + 1) !== -1) {
    return { ok: false, error: '存档码结构格式损坏' };
  }

  const expectedHex = body.slice(0, 8);
  const payload = body.slice(9);
  if (!/^[0-9a-f]{8}$/.test(expectedHex) || payload.length === 0) {
    return { ok: false, error: '存档码校验段格式无效' };
  }

  const compressed = base64UrlToUint8(payload);
  if (!compressed || compressed.length === 0) {
    return { ok: false, error: '存档码编码损坏或已被修改' };
  }

  // Verify 8-hex FNV-1a checksum BEFORE decompressing to reject tampered payloads cleanly
  const actualHex = computeFnv1aHex(compressed);
  if (actualHex !== expectedHex) {
    return { ok: false, error: '存档码校验失败，内容不完整或已被篡改' };
  }

  let jsonStr: string;
  try {
    const decompressed = unzlibSync(compressed);
    jsonStr = strFromU8(decompressed);
  } catch {
    return { ok: false, error: '存档码解压失败，数据已损坏' };
  }

  let rawParsed: unknown;
  try {
    rawParsed = JSON.parse(jsonStr);
  } catch {
    return { ok: false, error: '存档码内部 JSON 解析失败' };
  }

  if (matchedPrefix === SAVE_CODE_PREFIX) {
    if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
      return { ok: false, error: '存档码字段缺失或校验无效' };
    }
    const rawRec = rawParsed as Record<string, unknown>;
    const hasValidSchema = rawRec.schemaVersion === CURRENT_SAVE_VERSION;
    const hasValidGachaRng =
      typeof rawRec.gachaRngState === 'number' &&
      Number.isFinite(rawRec.gachaRngState) &&
      (rawRec.gachaRngState >>> 0) !== 0;
    const hasValidMetaRng =
      typeof rawRec.metaRngState === 'number' &&
      Number.isFinite(rawRec.metaRngState) &&
      (rawRec.metaRngState >>> 0) !== 0;
    if (!hasValidSchema || !hasValidGachaRng || !hasValidMetaRng) {
      return { ok: false, error: '存档码字段缺失或校验无效' };
    }
  }

  const migrated = migrateSaveToLatest(rawParsed);
  if (!migrated.ok) {
    return { ok: false, error: migrated.error ?? '存档数据结构无效' };
  }

  let totalStars = 0;
  for (const stars of Object.values(migrated.save.chapterStars)) {
    if (typeof stars === 'number' && stars > 0) {
      totalStars += stars;
    }
  }

  return {
    ok: true,
    save: migrated.save,
    summary: {
      unlockedChapter: migrated.save.unlockedChapter,
      activeMageId: migrated.save.activeMageId ?? 'arcane_apprentice',
      gold: migrated.save.gold,
      gems: migrated.save.gems,
      totalStars,
    },
  };
}

export const importSaveCode = previewSaveCode;

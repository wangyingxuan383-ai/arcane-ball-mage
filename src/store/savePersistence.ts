import { Preferences } from '@capacitor/preferences';
import { strFromU8, strToU8, unzlibSync, zlibSync } from 'fflate';
import { ALL_PET_IDS, TALENT_META } from '../core/catalog';
import { getStarterDiscoveredCodexIds } from '../core/codexCatalog';
import {
  CURRENT_SAVE_VERSION,
  type GearAffix,
  type GearAffixKind,
  type GearItemData,
  type GearSetId,
  type GearSlotId,
  type GearTier,
  type MageHeroId,
  type OwnedMageState,
  type PersistentSave,
  type PetId,
  type RelicGearId,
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
  RELIC_GEAR_META,
  TALENT_BRANCH_META,
  rollDeterministicAffixes,
  rollDeterministicSetId,
} from '../core/mageArsenalCatalog';

export const SAVE_STORAGE_KEY = 'arcane_ball_mage_save_v1';
export const CORRUPT_BACKUP_KEY = 'arcane_ball_mage_corrupt_backup';
export const SAVE_CODE_PREFIX = 'ABM5-';

const HARD_PITY_CAP = 50;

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

type SeenTabUnlockId = 'mages' | 'summon' | 'talents';

const VALID_SEEN_TAB_UNLOCKS: readonly SeenTabUnlockId[] = ['mages', 'summon', 'talents'];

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

function hashUidString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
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
  };
}

function sanitizeAffixes(rawAffixes: unknown): GearAffix[] | undefined {
  if (!Array.isArray(rawAffixes)) return undefined;
  const valid: GearAffix[] = [];
  for (const entry of rawAffixes) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    if (
      typeof rec.kind === 'string' &&
      ALL_AFFIX_KINDS.includes(rec.kind as GearAffixKind) &&
      typeof rec.value === 'number' &&
      Number.isFinite(rec.value) &&
      rec.value > 0
    ) {
      valid.push({
        kind: rec.kind as GearAffixKind,
        value: rec.value,
      });
    }
  }
  return valid;
}

export function enrichGearItemIfNeeded(item: GearItemData, seedHint?: number): GearItemData {
  if (item.tier <= 1 && !item.relicId) {
    return item;
  }
  const seed = seedHint ?? hashUidString(item.uid);
  const relicMeta = item.relicId ? RELIC_GEAR_META[item.relicId] : undefined;
  const setId = item.setId ?? relicMeta?.defaultSetId ?? rollDeterministicSetId(seed);
  const affixes =
    Array.isArray(item.affixes) && item.affixes.length > 0
      ? item.affixes
      : rollDeterministicAffixes(item.tier, seed + 17, Boolean(item.relicId));
  return {
    ...item,
    setId,
    affixes,
  };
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
  // Intentionally preserve legacy over-cap gear levels above GEAR_TIER_MAX_LEVEL without nerfing
  const level =
    typeof rec.level === 'number' && Number.isFinite(rec.level)
      ? Math.max(1, Math.floor(rec.level))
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
  const parsedAffixes = sanitizeAffixes(rec.affixes);
  if (parsedAffixes && parsedAffixes.length > 0) {
    piece.affixes = parsedAffixes;
  }

  return enrichGearItemIfNeeded(piece);
}

export function createDefaultStarterSave(): PersistentSave {
  const starter: PersistentSave = {
    schemaVersion: CURRENT_SAVE_VERSION,
    updatedAt: Date.now(),
    gold: 600,
    gems: 260,
    crystals: 6,
    unlockedChapter: 1,
    selectedChapter: 1,
    bestWaves: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    chapterStars: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    claimedStarMilestones: [],
    endlessBestWave: 0,
    equipped: {
      staff: { uid: 'starter_eq_staff', slot: 'staff', tier: 1, level: 1 },
      robe: { uid: 'starter_eq_robe', slot: 'robe', tier: 1, level: 1 },
      ring: { uid: 'starter_eq_ring', slot: 'ring', tier: 1, level: 1 },
      crown: { uid: 'starter_eq_crown', slot: 'crown', tier: 1, level: 1 },
      bracer: { uid: 'starter_eq_bracer', slot: 'bracer', tier: 1, level: 1 },
      boots: { uid: 'starter_eq_boots', slot: 'boots', tier: 1, level: 1 },
    },
    inventory: [
      { uid: 'starter_bag_staff_1', slot: 'staff', tier: 1, level: 1 },
      { uid: 'starter_bag_staff_2', slot: 'staff', tier: 1, level: 1 },
    ],
    autoSmeltTier1WhenFull: false,
    activePetId: 'ice_dragon',
    unlockedPets: {
      ice_dragon: 1,
      flame_fox: 0,
      thunder_owl: 0,
      gold_slime: 0,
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
    activeMageId: 'arcane_apprentice',
    mages: buildDefaultMagesRecord(),
    wishScrolls: 10,
    astralEmbers: 0,
    pityCounter: 0,
    totalSummons: 0,
    discoveredCodexIds: [],
    claimedCodexIds: [],
    seenTabUnlocks: [],
    ch1MasteryShown: false,
    tutorialStep: 'step1_drag_aim',
    soundMuted: false,
    hapticsEnabled: true,
    showDamageNumbers: true,
    reducedScreenShake: false,
  };
  starter.discoveredCodexIds = getStarterDiscoveredCodexIds(starter);
  return starter;
}

export function detectRawSaveVersion(rawObj: Record<string, unknown>): 1 | 2 | 3 | 4 | 5 {
  if (typeof rawObj.schemaVersion === 'number' && Number.isFinite(rawObj.schemaVersion)) {
    return Math.max(1, Math.min(5, Math.floor(rawObj.schemaVersion))) as 1 | 2 | 3 | 4 | 5;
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

  const equipped: Record<GearSlotId, GearItemData> = {
    staff: sanitizeGearPiece(rawEquipped.staff, 'staff', 'starter_eq_staff'),
    robe: sanitizeGearPiece(rawEquipped.robe, 'robe', 'starter_eq_robe'),
    ring: sanitizeGearPiece(rawEquipped.ring, 'ring', 'starter_eq_ring'),
    crown: sanitizeGearPiece(rawEquipped.crown, 'crown', 'starter_eq_crown'),
    bracer: sanitizeGearPiece(rawEquipped.bracer, 'bracer', 'starter_eq_bracer'),
    boots: sanitizeGearPiece(rawEquipped.boots, 'boots', 'starter_eq_boots'),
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
  const unlockedPets: Record<PetId, number> = {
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
  };

  const candidatePet = raw.activePetId;
  const activePetId: PetId =
    typeof candidatePet === 'string' &&
    ALL_PET_IDS.includes(candidatePet as PetId) &&
    (unlockedPets[candidatePet as PetId] ?? 0) >= 1
      ? (candidatePet as PetId)
      : 'ice_dragon';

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
  // while preserving explicit seenTabUnlocks arrays on v5 round-trips.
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
    seenTabUnlocks = unlockedChapter >= 2 ? ['mages', 'summon', 'talents'] : [];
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
    schemaVersion: CURRENT_SAVE_VERSION,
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

  const rawObj = rawInput as Record<string, unknown>;
  if (
    typeof rawObj.gold !== 'number' ||
    !Number.isFinite(rawObj.gold) ||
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
  const finalSave = migrateV4ToV5(stage);

  return {
    ok: true,
    save: finalSave,
    fromVersion,
  };
}

export function loadSaveSyncFromLocalStorage(): PersistentSave {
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

  try {
    const parsed: unknown = JSON.parse(raw);
    const migrated = migrateSaveToLatest(parsed);
    if (!migrated.ok) {
      try {
        ls.setItem(CORRUPT_BACKUP_KEY, raw);
      } catch {
        // Ignore storage quota errors
      }
      return migrated.save;
    }
    return migrated.save;
  } catch {
    try {
      ls.setItem(CORRUPT_BACKUP_KEY, raw);
    } catch {
      // Ignore storage quota errors
    }
    return createDefaultStarterSave();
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
    ls.setItem(SAVE_STORAGE_KEY, JSON.stringify(stamped));
  } catch {
    // Ignore storage quota errors
  }
}

export async function hydrateSaveFromNativePreferences(
  currentSave: PersistentSave | (() => PersistentSave),
): Promise<PersistentSave | null> {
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
  if (!nativeSave) {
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
  const isHigherProgress = nativeSave.unlockedChapter > liveSave.unlockedChapter;

  if (!isNewerTimestamp && !isHigherProgress) {
    return null;
  }

  const appliedSave: PersistentSave =
    nativeSave.updatedAt && nativeSave.updatedAt > 0
      ? nativeSave
      : { ...nativeSave, updatedAt: Date.now() };
  syncSaveToLocalStorage(appliedSave);
  return appliedSave;
}

export function persistSaveDualLayer(save: PersistentSave): void {
  const stamped: PersistentSave = {
    ...save,
    schemaVersion: CURRENT_SAVE_VERSION,
    updatedAt: Date.now(),
  };
  const serialized = JSON.stringify(stamped);

  const ls = getSafeLocalStorage();
  if (ls) {
    try {
      ls.setItem(SAVE_STORAGE_KEY, serialized);
    } catch {
      // Ignore storage quota errors in restricted WebViews
    }
  }

  try {
    void Preferences.set({ key: SAVE_STORAGE_KEY, value: serialized }).catch(() => {});
  } catch {
    // Ignore synchronous plugin errors in pure Node/test environments
  }
}

function stripTransientSaveFields(save: PersistentSave): PersistentSave {
  return {
    schemaVersion: CURRENT_SAVE_VERSION,
    updatedAt:
      typeof save.updatedAt === 'number' && Number.isFinite(save.updatedAt) && save.updatedAt > 0
        ? Math.floor(save.updatedAt)
        : Date.now(),
    gold: save.gold,
    gems: save.gems,
    crystals: save.crystals,
    unlockedChapter: save.unlockedChapter,
    selectedChapter: save.selectedChapter,
    bestWaves: save.bestWaves,
    chapterStars: save.chapterStars,
    claimedStarMilestones: save.claimedStarMilestones,
    endlessBestWave: save.endlessBestWave,
    equipped: save.equipped,
    inventory: save.inventory,
    autoSmeltTier1WhenFull: Boolean(save.autoSmeltTier1WhenFull),
    activePetId: save.activePetId,
    unlockedPets: save.unlockedPets,
    talents: save.talents,
    unlockedKeystones: save.unlockedKeystones ?? [],
    activeMageId: save.activeMageId ?? 'arcane_apprentice',
    mages: save.mages ?? buildDefaultMagesRecord(),
    wishScrolls: save.wishScrolls ?? 0,
    astralEmbers: save.astralEmbers ?? 0,
    pityCounter: save.pityCounter ?? 0,
    totalSummons: save.totalSummons ?? 0,
    discoveredCodexIds: save.discoveredCodexIds ?? [],
    claimedCodexIds: save.claimedCodexIds ?? [],
    seenTabUnlocks: save.seenTabUnlocks ?? [],
    ch1MasteryShown: Boolean(save.ch1MasteryShown),
    tutorialStep: save.tutorialStep,
    soundMuted: Boolean(save.soundMuted),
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
  if (!trimmed.startsWith(SAVE_CODE_PREFIX)) {
    return { ok: false, error: '存档码前缀无效（需以 ABM5- 开头）' };
  }

  const body = trimmed.slice(SAVE_CODE_PREFIX.length);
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

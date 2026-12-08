import { computeHeroTotalStats, getChapterById } from '../catalog';
import type { MageHeroId, PersistentSave } from '../contracts';
import { deriveInitialRunLoadout } from './engineTypesAndState';

/**
 * v6.2 overgear normalization ("战力压制").
 *
 * The campaign curve is calibrated against `buildExpectedSaveAtChapter` (a normal progression pace),
 * but real players routinely get far ahead of it via patrol, bounty, sweeps, chests and summons —
 * at which point gear/pets trivialize the content. At run start we compare the player's power to the
 * reference power for that chapter; any EXCESS is mostly mirrored onto the enemies:
 *   enemyHpScale  = (playerOffense / refOffense) ^ OVERGEAR_ABSORB
 *   enemyAtkScale = (playerDefense / refDefense) ^ OVERGEAR_ABSORB
 * With OVERGEAR_ABSORB = 0.8 a 2× overgeared player still keeps ~15% of the advantage, so upgrades
 * still feel good, but can't steamroll. Under-geared players are never helped or hurt (scale = 1).
 */
export const OVERGEAR_ABSORB = 0.8;
const OVERGEAR_DEADZONE = 1.05;
const OVERGEAR_MAX_SCALE = 8;

export interface PowerIndex {
  offense: number;
  defense: number;
}

export function computeSavePowerIndex(save: PersistentSave, chapterId: number): PowerIndex {
  const chapter = getChapterById(Math.max(1, chapterId));
  const stats = computeHeroTotalStats(save);
  const loadout = deriveInitialRunLoadout(save, chapter, stats.maxHp);
  const deck = Math.max(1, loadout.starterDeck.length);
  const offense =
    stats.atk *
    deck *
    (1 + Math.max(0, loadout.critRate)) *
    (1 + Math.max(0, loadout.wallBounceBonus) * 0.5);
  const defense = stats.maxHp + Math.max(0, loadout.starterShield);
  return { offense: Math.max(1, offense), defense: Math.max(1, defense) };
}

type ReferenceProvider = (chapterId: number, mageId?: MageHeroId) => PersistentSave;
let referenceProvider: ReferenceProvider | null = null;
const referenceCache = new Map<string, PowerIndex>();

/** Registered by balanceBots (avoids a static import cycle core-engine ⇄ balanceBots). */
export function registerReferenceSaveProvider(provider: ReferenceProvider): void {
  referenceProvider = provider;
  referenceCache.clear();
}

/** Reference power for a chapter, using the same active mage so mage choice is never penalized. */
export function getReferencePowerIndex(chapterId: number, mageId?: MageHeroId): PowerIndex | null {
  if (!referenceProvider) return null;
  const ch = Math.max(1, Math.floor(chapterId));
  const key = `${ch}:${mageId ?? 'default'}`;
  const cached = referenceCache.get(key);
  if (cached) return cached;
  const idx = computeSavePowerIndex(referenceProvider(ch, mageId), ch);
  referenceCache.set(key, idx);
  return idx;
}

function ratioToScale(ratio: number): number {
  if (!Number.isFinite(ratio) || ratio <= OVERGEAR_DEADZONE) return 1;
  return Math.min(OVERGEAR_MAX_SCALE, Math.pow(ratio, OVERGEAR_ABSORB));
}

export function computeOvergearEnemyScales(
  save: PersistentSave,
  chapterId: number,
): { hp: number; atk: number } {
  // Measure against the player's frontier (highest unlocked chapter), so replaying/farming old
  // chapters with appropriate gear still feels easy; only power beyond the frontier pace is absorbed.
  const frontier = Math.max(1, Math.floor(chapterId), Math.floor(save.unlockedChapter ?? 1));
  const ref = getReferencePowerIndex(frontier, save.activeMageId);
  if (!ref) return { hp: 1, atk: 1 };
  const player = computeSavePowerIndex(save, frontier);
  return {
    hp: Number(ratioToScale(player.offense / ref.offense).toFixed(3)),
    atk: Number(ratioToScale(player.defense / ref.defense).toFixed(3)),
  };
}

import { SUMMON_CATEGORY_CHAPTERS } from '../core/contracts';
import type {
  DailyBountyTier,
  GearSlotId,
  PersistentSave,
  SummonBannerId,
} from '../core/contracts';

// ============================================================================
// 《秘术弹珠法师》v7.0 前 12 章阶梯式解锁配置（单一真理来源）
// 老存档若已拥有对应槽位装备/法师/魔宠/天赋/抽卡记录，则自动保持解锁无损兼容
// ============================================================================

export const UNLOCK_CHAPTER = {
  gearUpgrade: 2,
  treasureChest: 2,
  slotRing: 2,
  mages: 3,
  patrol: 3,
  slotCrown: 3,
  summonArchmages: 4,
  summonMixed: 4,
  slotBracer: 4,
  talents: 5,
  slotBoots: 5,
  pets: SUMMON_CATEGORY_CHAPTERS.pets,
  dailyBounty: 6,
  summonSanctuary: SUMMON_CATEGORY_CHAPTERS.pets,
  summonRelics: SUMMON_CATEGORY_CHAPTERS.relics,
  dailyBountyTier3: 8,
  forgeReforge: 10,
  endlessTower: 10,
  dailyBountyTier4: 10,
  keystones: 10,
} as const;

export const GEAR_SLOT_UNLOCK_CHAPTER: Record<GearSlotId, number> = {
  staff: 1,
  robe: 1,
  ring: UNLOCK_CHAPTER.slotRing,
  crown: UNLOCK_CHAPTER.slotCrown,
  bracer: UNLOCK_CHAPTER.slotBracer,
  boots: UNLOCK_CHAPTER.slotBoots,
};

const ORDERED_GEAR_SLOTS: readonly GearSlotId[] = [
  'staff',
  'robe',
  'ring',
  'crown',
  'bracer',
  'boots',
];

export function getGearSlotUnlockChapter(slot: GearSlotId): number {
  return GEAR_SLOT_UNLOCK_CHAPTER[slot] ?? 1;
}

export function isGearSlotUnlocked(save: PersistentSave, slot: GearSlotId): boolean {
  if (save.equipped?.[slot]) return true;
  if (save.inventory?.some((it) => it.slot === slot)) return true;
  return (save.unlockedChapter ?? 1) >= getGearSlotUnlockChapter(slot);
}

export function getUnlockedGearSlots(save: PersistentSave): GearSlotId[] {
  const slots = ORDERED_GEAR_SLOTS.filter((slot) => isGearSlotUnlocked(save, slot));
  return slots.length > 0 ? slots : ['staff', 'robe'];
}

export function isGearUpgradeUnlocked(save: PersistentSave): boolean {
  if ((save.unlockedChapter ?? 1) >= UNLOCK_CHAPTER.gearUpgrade) return true;
  return Object.values(save.equipped ?? {}).some((p) => Boolean(p && p.level > 1));
}

export function isTreasureChestUnlocked(save: PersistentSave): boolean {
  return (save.unlockedChapter ?? 1) >= UNLOCK_CHAPTER.treasureChest;
}

export function isGearForgeUnlocked(save: PersistentSave): boolean {
  if ((save.unlockedChapter ?? 1) >= UNLOCK_CHAPTER.forgeReforge) return true;
  return Boolean(save.pendingReforgePreview);
}

export function isMagesTabUnlocked(save: PersistentSave): boolean {
  if ((save.unlockedChapter ?? 1) >= UNLOCK_CHAPTER.mages) return true;
  const unlockedCount = Object.values(save.mages ?? {}).filter((m) => Boolean(m?.unlocked)).length;
  return unlockedCount > 1;
}

export function isPatrolUnlocked(save: PersistentSave): boolean {
  return (save.unlockedChapter ?? 1) >= UNLOCK_CHAPTER.patrol;
}

export function isSummonTabUnlocked(save: PersistentSave): boolean {
  if ((save.unlockedChapter ?? 1) >= UNLOCK_CHAPTER.summonArchmages) return true;
  return (save.totalSummons ?? 0) > 0;
}

export function getSummonBannerUnlockChapter(bannerId: SummonBannerId): number {
  switch (bannerId) {
    case 'banner_archmages':
      return UNLOCK_CHAPTER.summonArchmages;
    case 'banner_mixed':
      return UNLOCK_CHAPTER.summonMixed;
    case 'banner_sanctuary':
      return UNLOCK_CHAPTER.summonSanctuary;
    case 'banner_relics':
      return UNLOCK_CHAPTER.summonRelics;
  }
}

export function isSummonBannerUnlocked(save: PersistentSave, bannerId: SummonBannerId): boolean {
  const req = getSummonBannerUnlockChapter(bannerId);
  if ((save.unlockedChapter ?? 1) >= req) return true;
  if ((bannerId === 'banner_archmages' || bannerId === 'banner_mixed') && (save.totalSummons ?? 0) > 0) {
    return true;
  }
  if (bannerId === 'banner_sanctuary' && isPetsUnlocked(save)) return true;
  if (bannerId === 'banner_relics') {
    const hasRelic =
      Object.values(save.equipped ?? {}).some((p) => Boolean(p?.relicId)) ||
      (save.inventory ?? []).some((p) => Boolean(p.relicId));
    if (hasRelic) return true;
  }
  return false;
}

export function isTalentsTabUnlocked(save: PersistentSave): boolean {
  if ((save.unlockedChapter ?? 1) >= UNLOCK_CHAPTER.talents) return true;
  if (Object.values(save.talents ?? {}).some((lv) => lv > 0)) return true;
  return isPetsUnlocked(save);
}

export function isPetsUnlocked(save: PersistentSave): boolean {
  if ((save.unlockedChapter ?? 1) >= UNLOCK_CHAPTER.pets) return true;
  return Object.values(save.unlockedPets ?? {}).some((lv) => lv > 0);
}

export function isKeystonesUnlocked(save: PersistentSave): boolean {
  if ((save.unlockedChapter ?? 1) >= UNLOCK_CHAPTER.keystones) return true;
  return (save.unlockedKeystones?.length ?? 0) > 0;
}

export function isDailyBountyUnlocked(save: PersistentSave): boolean {
  return (save.unlockedChapter ?? 1) >= UNLOCK_CHAPTER.dailyBounty;
}

export function getDailyBountyTierUnlockChapter(tier: DailyBountyTier): number {
  switch (tier) {
    case 1:
    case 2:
      return UNLOCK_CHAPTER.dailyBounty;
    case 3:
      return UNLOCK_CHAPTER.dailyBountyTier3;
    case 4:
      return UNLOCK_CHAPTER.dailyBountyTier4;
  }
}

export function isDailyBountyTierUnlocked(save: PersistentSave, tier: DailyBountyTier): boolean {
  return (save.unlockedChapter ?? 1) >= getDailyBountyTierUnlockChapter(tier);
}

export function isEndlessTowerUnlocked(save: PersistentSave): boolean {
  if ((save.unlockedChapter ?? 1) >= UNLOCK_CHAPTER.endlessTower) return true;
  return (save.endlessBestWave ?? 0) > 0;
}

export interface ProgressionMilestoneEntry {
  chapter: number;
  title: string;
  desc: string;
  icon: string;
}

export const PROGRESSION_ROADMAP: readonly ProgressionMilestoneEntry[] = [
  { chapter: 1, title: '秘术启程', desc: '法杖与法袍、基础弹射战斗与玩法指南', icon: '🔮' },
  { chapter: 2, title: '锻造与魔戒', desc: '开放装备强化、秘宝木箱与魔戒部位', icon: '💍' },
  { chapter: 3, title: '法师殿堂与巡逻', desc: '开放法师培养、12h星界巡逻、头冠部位与秘境词缀', icon: '🧙' },
  { chapter: 4, title: '星界祈愿·法师与万象池', desc: '开放纯法师池、万象混合池(每日轮换UP)、护腕部位与工坊奇遇', icon: '📜' },
  { chapter: 5, title: '秘术天赋树', desc: '开放9大天赋石板与战靴部位（6部位齐全）', icon: '✨' },
  { chapter: 6, title: '魔宠与每日悬赏', desc: '获赠冰晶幼龙，开启魔宠专精池与高难每日霸主悬赏', icon: '🐉' },
  { chapter: 8, title: '传世神装池', desc: '开放纯神装锻造池（18件S神装每日UP）与悬赏大师档', icon: '👑' },
  { chapter: 10, title: '深度锻造与无尽', desc: '开放洗练/套装转换炉、无尽魔塔、法则基石与炼狱悬赏', icon: '♾️' },
];

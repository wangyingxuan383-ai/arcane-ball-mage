import { create } from 'zustand';
import { soundDirector } from '../audio/SoundDirector';
import {
  ALL_PET_IDS,
  CHAPTER_CONFIGS,
  PET_META,
  STAR_MILESTONES,
  type StarMilestoneDef,
  TALENT_META,
  type TalentMetaDef,
  computePieceStat,
  getChapterById,
} from '../core/catalog';
import {
  CODEX_DISCOVERY_GEM_REWARD,
  CODEX_ENTRY_MAP,
  getStarterDiscoveredCodexIds,
  getUnclaimedCodexIds,
} from '../core/codexCatalog';
import { createCombatRun } from '../core/combatEngine';
import {
  type CodexCategoryId,
  type CombatRunState,
  type CraftEssenceId,
  type CraftEssenceInstance,
  type GearItemData,
  type GearSlotId,
  type GearTier,
  MAX_INVENTORY_CAPACITY,
  type OwnedServantState,
  type PersistentSave,
  type PetId,
  type ServantId,
  type SimBall,
  type SummonBannerId,
  type SummonRollItem,
  TOTAL_CAMPAIGN_CHAPTERS,
  type TalentNodeId,
  type TutorialStepId,
} from '../core/contracts';
import {
  ALL_CRAFT_ESSENCE_IDS,
  ALL_SERVANT_IDS,
  CRAFT_ESSENCE_META,
  SERVANT_META,
  SUMMON_BANNERS,
} from '../core/servantCatalog';

export const SAVE_STORAGE_KEY = 'arcane_ball_mage_save_v1';
export const AUTOSAVE_RUN_KEY = 'arcane_ball_mage_autosave_run_v1';
export const CHEST_GEM_COST = 100;
export const SINGLE_SUMMON_GEM_COST = 30;
export const TEN_SUMMON_GEM_COST = 300;
export const MAX_CE_CAPACITY = 60;

export const ALL_GEAR_SLOTS: readonly GearSlotId[] = [
  'staff',
  'robe',
  'ring',
  'crown',
  'bracer',
  'boots',
];

let uidCounter = 1;
function makeGearUid(prefix = 'gear'): string {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter.toString(36)}`;
}

export function createStarterSave(): PersistentSave {
  const baseStarter: PersistentSave = {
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
    // 2 extra Tier-1 staffs in bag => 1 equipped + 2 in bag = 3 Tier-1 Staffs ready for 1-Tap Rare Blue Merge!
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
    // v3.0 FGO 星界召唤与契约英灵初始配置（Lv.1/0破贞德提供+0/+0面板，100%保护首章基准测试，同时赠送10连呼符！）
    summonTickets: 10,
    starlight: 0,
    pityCounter: 0,
    totalSummons: 0,
    activeServantId: 'ruler_jeanne',
    servants: {
      ruler_jeanne: {
        id: 'ruler_jeanne',
        level: 1,
        ascension: 0,
        npLevel: 1,
        bondLevel: 1,
        bondXp: 0,
      },
    },
    craftEssences: [
      {
        uid: 'starter_ce_meridian',
        ceId: 'ce_dragon_meridian',
        limitBreak: 1,
        level: 1,
      },
    ],
    equippedCeUid: null,
    discoveredCodexIds: [],
    claimedCodexIds: [],
    tutorialStep: 'step1_drag_aim',
    soundMuted: false,
    hapticsEnabled: true,
    showDamageNumbers: true,
    reducedScreenShake: false,
  };
  baseStarter.discoveredCodexIds = getStarterDiscoveredCodexIds(baseStarter);
  return baseStarter;
}

export function getGearUpgradeCost(item: GearItemData): number {
  return 80 + (item.level - 1) * 65 + (item.tier - 1) * 30;
}

export function getGearSmeltReward(item: GearItemData): { gold: number; crystals: number } {
  const lvBonus = Math.max(0, item.level - 1);
  switch (item.tier) {
    case 1:
      return { gold: 45 + lvBonus * 35, crystals: 1 };
    case 2:
      return { gold: 110 + lvBonus * 50, crystals: 2 };
    case 3:
      return { gold: 260 + lvBonus * 70, crystals: 5 };
    case 4:
      return { gold: 600 + lvBonus * 95, crystals: 12 };
    case 5:
      return { gold: 1400 + lvBonus * 130, crystals: 28 };
  }
}

export function countMergeableTriplets(save: PersistentSave): number {
  let triplets = 0;
  const tiers: readonly GearTier[] = [1, 2, 3, 4];
  for (const slot of ALL_GEAR_SLOTS) {
    const eq = save.equipped[slot];
    for (const tier of tiers) {
      let count = eq.tier === tier ? 1 : 0;
      for (const inv of save.inventory) {
        if (!inv.locked && inv.slot === slot && inv.tier === tier) {
          count += 1;
        }
      }
      triplets += Math.floor(count / 3);
    }
  }
  return triplets;
}

export function countAffordableUpgrades(save: PersistentSave): number {
  let count = 0;
  for (const slot of ALL_GEAR_SLOTS) {
    if (save.gold >= getGearUpgradeCost(save.equipped[slot])) {
      count += 1;
    }
  }
  return count;
}

export function getBatchSmeltableItems(
  save: PersistentSave,
  maxTier: 1 | 2,
  keepMergeable = false,
): GearItemData[] {
  // Count unlocked slot+tier frequencies if player wants to preserve potential 3-in-1 triplets
  const freq = new Map<string, number>();
  if (keepMergeable) {
    for (const slot of ALL_GEAR_SLOTS) {
      const eq = save.equipped[slot];
      const key = `${slot}:${eq.tier}`;
      freq.set(key, (freq.get(key) ?? 0) + 1);
    }
    for (const it of save.inventory) {
      if (!it.locked) {
        const key = `${it.slot}:${it.tier}`;
        freq.set(key, (freq.get(key) ?? 0) + 1);
      }
    }
  }

  return save.inventory.filter((it) => {
    if (it.locked) return false;
    if (it.tier > maxTier) return false;
    const eq = save.equipped[it.slot];
    const inheritedCandidate: GearItemData = {
      ...it,
      level: Math.max(it.level, eq.level),
    };
    if (computePieceStat(inheritedCandidate) > computePieceStat(eq)) {
      return false;
    }
    if (keepMergeable && (freq.get(`${it.slot}:${it.tier}`) ?? 0) >= 3) {
      return false;
    }
    return true;
  });
}

export function getGearNotificationCount(save: PersistentSave): number {
  const merges = countMergeableTriplets(save);
  const upgrades = countAffordableUpgrades(save);
  const fullAlert = save.inventory.length >= MAX_INVENTORY_CAPACITY ? 1 : 0;
  return merges + (upgrades > 0 ? 1 : 0) + fullAlert;
}

export function getTotalEarnedStars(save: PersistentSave): number {
  let total = 0;
  for (const stars of Object.values(save.chapterStars)) {
    if (typeof stars === 'number' && stars > 0) {
      total += stars;
    }
  }
  return total;
}

export function getClaimableStarMilestones(save: PersistentSave): StarMilestoneDef[] {
  const totalStars = getTotalEarnedStars(save);
  const claimed = save.claimedStarMilestones ?? [];
  return STAR_MILESTONES.filter(
    (ms) => totalStars >= ms.starsRequired && !claimed.includes(ms.starsRequired),
  );
}

export function getPetUpgradeCost(level: number): { costGold: number; costCrystals: number } {
  const lv = Math.max(1, level);
  return {
    costGold: 180 * lv,
    costCrystals: 2 + Math.floor(lv / 2),
  };
}

export function getTalentUpgradeCost(
  meta: TalentMetaDef,
  level: number,
): { costGold: number; costCrystals: number } {
  const lv = Math.max(0, level);
  const costGold = meta.goldBaseCost + lv * 95;
  const costCrystals =
    meta.crystalEveryLevels > 0 && (lv + 1) % meta.crystalEveryLevels === 0
      ? 2 + Math.floor(lv / 3)
      : 0;
  return { costGold, costCrystals };
}

export function getTalentAndPetNotificationCount(save: PersistentSave): number {
  let petActions = 0;
  for (const pid of ALL_PET_IDS) {
    const lv = save.unlockedPets?.[pid] ?? 0;
    const meta = PET_META[pid];
    if (lv <= 0) {
      if (save.unlockedChapter >= meta.unlockChapter) {
        petActions += 1;
      }
    } else {
      const { costGold, costCrystals } = getPetUpgradeCost(lv);
      if (save.gold >= costGold && save.crystals >= costCrystals) {
        petActions += 1;
      }
    }
  }

  let hasAffordableTalent = false;
  for (const meta of TALENT_META) {
    const lv = save.talents?.[meta.id] ?? 0;
    if (lv >= meta.maxLevel) continue;
    const { costGold, costCrystals } = getTalentUpgradeCost(meta, lv);
    if (save.gold >= costGold && save.crystals >= costCrystals) {
      hasAffordableTalent = true;
      break;
    }
  }

  return petActions + (hasAffordableTalent ? 1 : 0);
}

// ============================================================================
// FGO 星界英灵等级上限、灵基再临与红点提示辅助函数
// ============================================================================

export function getServantLevelCap(ascension: number): number {
  const caps = [20, 40, 60, 70, 80] as const;
  return caps[Math.max(0, Math.min(4, Math.floor(ascension)))] ?? 20;
}

export function getServantLevelUpCost(level: number): number {
  return 90 + Math.max(0, level - 1) * 35;
}

export function getServantAscensionCost(
  currentAscension: number,
  rarity: 4 | 5,
): { costGold: number; costCrystals: number } {
  const step = Math.max(1, currentAscension + 1);
  return {
    costGold: step * (rarity === 5 ? 650 : 450),
    costCrystals: step * (rarity === 5 ? 4 : 3),
  };
}

export function getCeUpgradeCost(level: number): number {
  return 75 + Math.max(0, level - 1) * 40;
}

export function getServantNotificationCount(save: PersistentSave): number {
  let count = 0;
  const servants = save.servants ?? {};
  const activeId = save.activeServantId;
  if (activeId && servants[activeId]) {
    const sv = servants[activeId]!;
    const meta = SERVANT_META[sv.id];
    const cap = getServantLevelCap(sv.ascension);
    if (sv.level < cap && save.gold >= getServantLevelUpCost(sv.level)) {
      count += 1;
    } else if (sv.level >= cap && sv.ascension < 4) {
      const { costGold, costCrystals } = getServantAscensionCost(sv.ascension, meta.rarity);
      if (save.gold >= costGold && save.crystals >= costCrystals) {
        count += 1;
      }
    }
  }
  // Check if player has an unequipped CE while owning CEs, or duplicate CEs ready for MLB
  const ces = save.craftEssences ?? [];
  if (!save.equippedCeUid && ces.length > 0) {
    count += 1;
  }
  const ceGroups = new Map<CraftEssenceId, CraftEssenceInstance[]>();
  for (const c of ces) {
    const arr = ceGroups.get(c.ceId) ?? [];
    arr.push(c);
    ceGroups.set(c.ceId, arr);
  }
  for (const group of ceGroups.values()) {
    const hasUpgradeableBase = group.some((base) => {
      if (base.limitBreak >= 5) return false;
      return group.some(
        (other) => other.uid !== base.uid && !other.locked && other.limitBreak < 5,
      );
    });
    if (hasUpgradeableBase) {
      count += 1;
      break;
    }
  }
  return count;
}

export function getSummonNotificationCount(save: PersistentSave): number {
  const tickets = save.summonTickets ?? 0;
  if (tickets > 0) return Math.min(99, tickets);
  return save.gems >= TEN_SUMMON_GEM_COST ? 1 : 0;
}

export function getCodexNotificationCount(save: PersistentSave): number {
  return getUnclaimedCodexIds(save).length;
}

function loadSaveFromStorage(): PersistentSave {
  const fallback = createStarterSave();
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistentSave>;
    if (
      typeof parsed.gold !== 'number' ||
      typeof parsed.gems !== 'number' ||
      !parsed.equipped ||
      !Array.isArray(parsed.inventory)
    ) {
      return fallback;
    }

    const unlockedChapter = Math.max(
      1,
      Math.min(
        TOTAL_CAMPAIGN_CHAPTERS,
        typeof parsed.unlockedChapter === 'number' ? parsed.unlockedChapter : 1,
      ),
    );
    const selectedChapter = Math.max(
      1,
      Math.min(
        TOTAL_CAMPAIGN_CHAPTERS,
        typeof parsed.selectedChapter === 'number' ? parsed.selectedChapter : 1,
      ),
    );

    const hydratedPets: Record<PetId, number> = {
      ...fallback.unlockedPets,
      ...(parsed.unlockedPets ?? {}),
    };
    hydratedPets.ice_dragon = Math.max(1, hydratedPets.ice_dragon ?? 1);
    for (const pid of ALL_PET_IDS) {
      if (PET_META[pid].unlockChapter <= unlockedChapter) {
        hydratedPets[pid] = Math.max(1, hydratedPets[pid] ?? 0);
      }
    }

    const candidateActivePet = parsed.activePetId;
    const activePetId: PetId =
      candidateActivePet &&
      ALL_PET_IDS.includes(candidateActivePet) &&
      (hydratedPets[candidateActivePet] ?? 0) >= 1
        ? candidateActivePet
        : 'ice_dragon';

    const hydratedServants: Partial<Record<ServantId, OwnedServantState>> = {
      ...fallback.servants,
      ...(parsed.servants ?? {}),
    };
    if (!hydratedServants.ruler_jeanne) {
      hydratedServants.ruler_jeanne = {
        id: 'ruler_jeanne',
        level: 1,
        ascension: 0,
        npLevel: 1,
        bondLevel: 1,
        bondXp: 0,
      };
    }

    const candidateServant = parsed.activeServantId;
    const activeServantId: ServantId =
      candidateServant &&
      ALL_SERVANT_IDS.includes(candidateServant) &&
      hydratedServants[candidateServant]
        ? candidateServant
        : 'ruler_jeanne';

    const hydratedCes: CraftEssenceInstance[] = Array.isArray(parsed.craftEssences)
      ? parsed.craftEssences
      : fallback.craftEssences ?? [];

    const equippedCeUid =
      parsed.equippedCeUid && hydratedCes.some((c) => c.uid === parsed.equippedCeUid)
        ? parsed.equippedCeUid
        : null;

    const hydratedSave: PersistentSave = {
      ...fallback,
      ...parsed,
      crystals: typeof parsed.crystals === 'number' ? parsed.crystals : fallback.crystals,
      unlockedChapter,
      selectedChapter,
      bestWaves: { ...fallback.bestWaves, ...(parsed.bestWaves ?? {}) },
      chapterStars: { ...fallback.chapterStars, ...(parsed.chapterStars ?? {}) },
      claimedStarMilestones: Array.isArray(parsed.claimedStarMilestones)
        ? parsed.claimedStarMilestones
        : fallback.claimedStarMilestones,
      endlessBestWave:
        typeof parsed.endlessBestWave === 'number'
          ? parsed.endlessBestWave
          : fallback.endlessBestWave,
      equipped: {
        staff: parsed.equipped.staff ?? fallback.equipped.staff,
        robe: parsed.equipped.robe ?? fallback.equipped.robe,
        ring: parsed.equipped.ring ?? fallback.equipped.ring,
        crown: parsed.equipped.crown ?? fallback.equipped.crown,
        bracer: parsed.equipped.bracer ?? fallback.equipped.bracer,
        boots: parsed.equipped.boots ?? fallback.equipped.boots,
      },
      autoSmeltTier1WhenFull: Boolean(parsed.autoSmeltTier1WhenFull),
      activePetId,
      unlockedPets: hydratedPets,
      talents: {
        ...fallback.talents,
        ...(parsed.talents ?? {}),
      },
      summonTickets:
        typeof parsed.summonTickets === 'number'
          ? parsed.summonTickets
          : (fallback.summonTickets ?? 10),
      starlight: typeof parsed.starlight === 'number' ? parsed.starlight : 0,
      pityCounter: typeof parsed.pityCounter === 'number' ? parsed.pityCounter : 0,
      totalSummons: typeof parsed.totalSummons === 'number' ? parsed.totalSummons : 0,
      activeServantId,
      servants: hydratedServants,
      craftEssences: hydratedCes,
      equippedCeUid,
      claimedCodexIds: Array.isArray(parsed.claimedCodexIds) ? parsed.claimedCodexIds : [],
      soundMuted: Boolean(parsed.soundMuted),
      hapticsEnabled: typeof parsed.hapticsEnabled === 'boolean' ? parsed.hapticsEnabled : true,
      showDamageNumbers:
        typeof parsed.showDamageNumbers === 'boolean' ? parsed.showDamageNumbers : true,
      reducedScreenShake: Boolean(parsed.reducedScreenShake),
    };
    hydratedSave.discoveredCodexIds = getStarterDiscoveredCodexIds(hydratedSave);
    soundDirector.setConfig({
      muted: hydratedSave.soundMuted,
      haptics: hydratedSave.hapticsEnabled,
    });
    return hydratedSave;
  } catch {
    return fallback;
  }
}

function persistSaveToStorage(save: PersistentSave): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

interface SerializedBall extends Omit<SimBall, 'piercedIds'> {
  piercedIds: string[];
}

interface SerializedRunState extends Omit<CombatRunState, 'balls'> {
  balls: SerializedBall[];
}

function loadAutoSavedRun(): CombatRunState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(AUTOSAVE_RUN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SerializedRunState>;
    if (
      !parsed ||
      typeof parsed.chapterId !== 'number' ||
      typeof parsed.wave !== 'number' ||
      typeof parsed.heroHp !== 'number' ||
      parsed.heroHp <= 0 ||
      !Array.isArray(parsed.monsters) ||
      !Array.isArray(parsed.ballDeck) ||
      parsed.ballDeck.length === 0 ||
      parsed.phase === 'victory_ceremony' ||
      parsed.phase === 'defeat_screen' ||
      parsed.phase === 'defeat_climax' ||
      (parsed.phase === 'skill_picker' &&
        (!Array.isArray(parsed.skillChoices) || parsed.skillChoices.length === 0))
    ) {
      return null;
    }
    const chapterCfg = getChapterById(parsed.chapterId);
    const hydratedBalls: SimBall[] = Array.isArray(parsed.balls)
      ? parsed.balls.map((b) => ({
          ...b,
          piercedIds: new Set<string>(Array.isArray(b.piercedIds) ? b.piercedIds : []),
        }))
      : [];
    return {
      ...(parsed as SerializedRunState),
      mode: parsed.mode ?? (parsed.chapterId === 0 ? 'endless_tower' : 'campaign'),
      realmId: parsed.realmId ?? chapterCfg.realmId,
      modifierId: parsed.modifierId ?? chapterCfg.modifierId,
      maxWaves: parsed.maxWaves ?? chapterCfg.maxWaves,
      props: Array.isArray(parsed.props) ? parsed.props : [],
      wallBounceBonus: typeof parsed.wallBounceBonus === 'number' ? parsed.wallBounceBonus : 0,
      bossDamageBonus: typeof parsed.bossDamageBonus === 'number' ? parsed.bossDamageBonus : 0,
      vampireComboHeal: Boolean(parsed.vampireComboHeal),
      manaOnKillBonus: typeof parsed.manaOnKillBonus === 'number' ? parsed.manaOnKillBonus : 0,
      robeWaveHealRatio:
        typeof parsed.robeWaveHealRatio === 'number' ? parsed.robeWaveHealRatio : 0,
      goldDropMultiplier:
        typeof parsed.goldDropMultiplier === 'number' ? parsed.goldDropMultiplier : 1,
      chilledBallPenalty:
        typeof parsed.chilledBallPenalty === 'number' ? parsed.chilledBallPenalty : 0,
      activePetId: parsed.activePetId ?? 'ice_dragon',
      petLevel: typeof parsed.petLevel === 'number' ? parsed.petLevel : 1,
      petCastCd: typeof parsed.petCastCd === 'number' ? parsed.petCastCd : 2,
      crystalsCollected:
        typeof parsed.crystalsCollected === 'number' ? parsed.crystalsCollected : 0,
      activeServantId:
        parsed.activeServantId && ALL_SERVANT_IDS.includes(parsed.activeServantId)
          ? parsed.activeServantId
          : 'ruler_jeanne',
      servantAscension:
        typeof parsed.servantAscension === 'number' ? parsed.servantAscension : 0,
      servantNpLevel: typeof parsed.servantNpLevel === 'number' ? parsed.servantNpLevel : 1,
      servantCardType:
        parsed.servantCardType ??
        SERVANT_META[
          parsed.activeServantId && ALL_SERVANT_IDS.includes(parsed.activeServantId)
            ? parsed.activeServantId
            : 'ruler_jeanne'
        ].cardType,
      equippedCeId: parsed.equippedCeId ?? null,
      equippedCeLimitBreak:
        typeof parsed.equippedCeLimitBreak === 'number' ? parsed.equippedCeLimitBreak : 1,
      servantNpCharge: typeof parsed.servantNpCharge === 'number' ? parsed.servantNpCharge : 0,
      npDamageBonus: typeof parsed.npDamageBonus === 'number' ? parsed.npDamageBonus : 0,
      npGainMultiplier:
        typeof parsed.npGainMultiplier === 'number' ? parsed.npGainMultiplier : 1,
      reactionDamageBonus:
        typeof parsed.reactionDamageBonus === 'number' ? parsed.reactionDamageBonus : 0,
      damageTakenReduction:
        typeof parsed.damageTakenReduction === 'number' ? parsed.damageTakenReduction : 0.18,
      commandSealsLeft:
        typeof parsed.commandSealsLeft === 'number' ? parsed.commandSealsLeft : 3,
      chronoGardenTurns:
        typeof parsed.chronoGardenTurns === 'number' ? parsed.chronoGardenTurns : 0,
      evadeCharges: typeof parsed.evadeCharges === 'number' ? parsed.evadeCharges : 0,
      quickStarCritBonus:
        typeof parsed.quickStarCritBonus === 'number' ? parsed.quickStarCritBonus : 0,
      pendingArcaneEvent: parsed.pendingArcaneEvent ?? null,
      lastDamageCause: parsed.lastDamageCause,
      isFreeNpVolley: Boolean(parsed.isFreeNpVolley),
      isFreeWaveAdvance: Boolean(parsed.isFreeWaveAdvance),
      auroriaOcTurnBuff: Boolean(parsed.auroriaOcTurnBuff),
      activeVolleyQuickCrit:
        typeof parsed.activeVolleyQuickCrit === 'number' ? parsed.activeVolleyQuickCrit : 0,
      balls: hydratedBalls,
      events: [],
    };
  } catch {
    return null;
  }
}

function persistAutoSavedRun(run: CombatRunState | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!run || run.heroHp <= 0) {
      window.localStorage.removeItem(AUTOSAVE_RUN_KEY);
      return;
    }
    const serializable: SerializedRunState = {
      ...run,
      balls: run.balls.map((b) => ({
        ...b,
        piercedIds: Array.from(b.piercedIds),
      })),
      events: [],
    };
    window.localStorage.setItem(AUTOSAVE_RUN_KEY, JSON.stringify(serializable));
  } catch {
    // Ignore storage errors
  }
}

export interface SettlementSummary {
  earnedStars: 1 | 2 | 3;
  bonusGold: number;
  bonusGems: number;
  bonusCrystals: number;
  bonusTickets?: number;
  bondXpGained?: number;
  bondLeveledUp?: boolean;
  totalGoldGain: number;
  totalGemGain: number;
  totalCrystalGain: number;
}

export type LobbyTabId = 'adventure' | 'gear' | 'servants' | 'summon' | 'talents';

export type StarlightExchangeKey =
  | 'ticket_1'
  | 'crystal_5'
  | 'ce_kaleidoscope'
  | 'ssr_saber_auroria'
  | 'ssr_archer_gilgamesh'
  | 'ssr_caster_chronos';

export interface SummonBatchResult {
  ok: boolean;
  rolls: SummonRollItem[];
  ticketsSpent: number;
  gemsSpent: number;
  highestRarity: 3 | 4 | 5;
  hasSsrServant: boolean;
}

export interface GameStoreState {
  save: PersistentSave;
  screen: 'home' | 'battle';
  activeTab: LobbyTabId;
  activeRun: CombatRunState | null;
  runInstanceId: number;
  settledRunInstanceId: number | null;
  lastSettlement: SettlementSummary | null;
  autoSavedRun: CombatRunState | null;
  freeChestAvailable: boolean;

  // 全局弹层状态（设置面板 / 全景百科 / 任意元素悬浮快检）
  settingsOpen: boolean;
  codexOpen: boolean;
  codexCategory: CodexCategoryId;
  codexSelectedEntryId: string | null;
  codexSearchQuery: string;
  quickInspectEntryId: string | null;

  setActiveTab: (tab: LobbyTabId) => void;
  selectChapter: (chapterId: number) => void;
  skipPrologueToChapter2: () => {
    skipped: boolean;
    goldGranted: number;
    gemsGranted: number;
    ticketsGranted: number;
  };
  startBattle: (chapterId?: number) => void;
  startEndlessTower: () => void;
  resumeSavedBattle: () => void;
  retryCurrentBattle: () => void;
  returnToHome: (targetTab?: LobbyTabId) => void;
  saveMidRunCheckpoint: (run: CombatRunState) => void;
  settleBattleRun: (outcome: 'victory' | 'defeat', run: CombatRunState) => SettlementSummary;

  claimStarMilestone: (starsRequired: number) => {
    ok: boolean;
    milestone: StarMilestoneDef | null;
    item: GearItemData | null;
    autoEquipped: boolean;
  };
  claimAllStarMilestones: () => {
    claimedCount: number;
    totalGems: number;
    totalCrystals: number;
  };
  selectPet: (petId: PetId) => boolean;
  unlockOrUpgradePet: (petId: PetId) => {
    ok: boolean;
    action: 'unlocked' | 'upgraded' | 'none';
    newLevel: number;
  };
  upgradeTalent: (nodeId: TalentNodeId) => {
    ok: boolean;
    newLevel: number;
  };

  // 40 格装备阁、锁定保护、单件/批量熔炼、一键整理与连升5级闭环
  upgradeEquippedSlot: (
    slot: GearSlotId,
    maxSteps?: number,
  ) => { ok: boolean; cost: number; newLevel: number; stepsUpgraded: number };
  equipInventoryItem: (uid: string) => void;
  toggleLockInventoryItem: (uid: string) => boolean;
  smeltInventoryItem: (uid: string) => { ok: boolean; goldGain: number; crystalGain: number };
  batchSmeltInventory: (
    maxTier: 1 | 2,
    keepMergeable?: boolean,
  ) => { count: number; goldGain: number; crystalGain: number };
  sortInventory: () => void;
  setAutoSmeltTier1: (enabled: boolean) => void;
  mergeThreeInOne: () => { merged: boolean; resultItem: GearItemData | null };
  openTreasureChest: () => {
    ok: boolean;
    item: GearItemData | null;
    costGems: number;
    autoEquipped: boolean;
    deltaStat: number;
    blockedByFullBag?: boolean;
    autoSmelted?: boolean;
    smeltedReward?: { gold: number; crystals: number };
  };

  // FGO 星界召唤祭坛、保底与星芒兑换商店
  performSummon: (bannerId: SummonBannerId, count: 1 | 10) => SummonBatchResult;
  exchangeStarlight: (key: StarlightExchangeKey) => { ok: boolean; label: string };

  // 英灵灵基再临、升级与概念礼装满破养成
  selectServant: (servantId: ServantId) => boolean;
  levelUpServant: (
    servantId: ServantId,
    maxSteps?: 1 | 5,
  ) => { ok: boolean; newLevel: number; steps: number; goldSpent: number };
  ascendServant: (servantId: ServantId) => { ok: boolean; newAscension: number };
  equipCraftEssence: (uid: string | null) => void;
  toggleLockCraftEssence: (uid: string) => boolean;
  upgradeCraftEssence: (
    uid: string,
    maxSteps?: 1 | 5,
  ) => { ok: boolean; newLevel: number; goldSpent: number };
  limitBreakCraftEssence: (targetUid: string) => {
    ok: boolean;
    newLimitBreak: number;
    consumedCount: number;
  };

  // 万象百科与任意元素悬浮快检
  openCodex: (category?: CodexCategoryId, entryId?: string | null) => void;
  closeCodex: () => void;
  setCodexSearchQuery: (query: string) => void;
  openQuickInspect: (entryId: string) => void;
  closeQuickInspect: () => void;
  discoverCodexEntries: (entryIds: string[]) => void;
  claimCodexReward: (entryId: string) => { ok: boolean; gems: number };
  claimAllCodexRewards: () => { count: number; gems: number };

  // 设置与教学引导
  openSettings: () => void;
  closeSettings: () => void;
  advanceTutorial: (nextStep: TutorialStepId) => void;
  skipTutorial: () => void;
  replayTutorial: () => void;
  toggleMute: () => void;
  toggleHaptics: () => void;
  toggleDamageNumbers: () => void;
  toggleReducedShake: () => void;
}

function collectDiscoveredIdsFromRun(save: PersistentSave, run: CombatRunState): string[] {
  const set = new Set<string>(save.discoveredCodexIds ?? []);
  for (const b of run.ballDeck) {
    if (CODEX_ENTRY_MAP.has(`ball:${b}`)) set.add(`ball:${b}`);
  }
  for (const m of run.monsters) {
    if (CODEX_ENTRY_MAP.has(`monster:${m.kind}`)) set.add(`monster:${m.kind}`);
  }
  if (run.modifierId !== 'none' && CODEX_ENTRY_MAP.has(`modifier:${run.modifierId}`)) {
    set.add(`modifier:${run.modifierId}`);
  }
  const chapCfg = getChapterById(run.chapterId);
  if (CODEX_ENTRY_MAP.has(`monster:${chapCfg.bossKind}`)) {
    set.add(`monster:${chapCfg.bossKind}`);
  }
  for (const skId of Object.keys(run.ownedSkills)) {
    if (CODEX_ENTRY_MAP.has(`skill:${skId}`)) set.add(`skill:${skId}`);
  }
  return Array.from(set);
}

function salvageUnsettledRunIntoSave(
  save: PersistentSave,
  run: CombatRunState | null,
): PersistentSave {
  if (!run) return save;

  if (run.mode === 'endless_tower') {
    const clearedFloors = Math.max(0, run.wave - 1);
    const bonusGold = clearedFloors * 35;
    const bonusGems = Math.floor(clearedFloors / 3) * 10;
    const bonusCrystals = Math.floor(clearedFloors / 5) * 2;
    const goldGain = Math.max(0, Math.round((run.goldCollected ?? 0) + bonusGold));
    const gemGain = Math.max(0, Math.round((run.gemsCollected ?? 0) + bonusGems));
    const crystalGain = Math.max(0, Math.round((run.crystalsCollected ?? 0) + bonusCrystals));
    const nextEndlessBest = Math.max(save.endlessBestWave, clearedFloors);

    if (
      goldGain === 0 &&
      gemGain === 0 &&
      crystalGain === 0 &&
      nextEndlessBest === save.endlessBestWave
    ) {
      return save;
    }

    return {
      ...save,
      gold: save.gold + goldGain,
      gems: save.gems + gemGain,
      crystals: save.crystals + crystalGain,
      endlessBestWave: nextEndlessBest,
      discoveredCodexIds: collectDiscoveredIdsFromRun(save, run),
    };
  }

  const goldGain = Math.max(0, Math.round(run.goldCollected ?? 0));
  const gemGain = Math.max(0, Math.round(run.gemsCollected ?? 0));
  const crystalGain = Math.max(0, Math.round(run.crystalsCollected ?? 0));
  const clearedWave = Math.max(0, run.wave - 1);
  const prevBest = save.bestWaves[run.chapterId] ?? 0;
  const nextBest = Math.max(prevBest, clearedWave);

  if (goldGain === 0 && gemGain === 0 && crystalGain === 0 && nextBest === prevBest) {
    return save;
  }

  return {
    ...save,
    gold: save.gold + goldGain,
    gems: save.gems + gemGain,
    crystals: save.crystals + crystalGain,
    bestWaves: {
      ...save.bestWaves,
      [run.chapterId]: nextBest,
    },
    discoveredCodexIds: collectDiscoveredIdsFromRun(save, run),
  };
}

function pickRandomFrom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

const initialSave = loadSaveFromStorage();
const initialAutoSavedRun = loadAutoSavedRun();

export const useGameStore = create<GameStoreState>((set, get) => ({
  save: initialSave,
  screen: 'home',
  activeTab: 'adventure',
  activeRun: null,
  runInstanceId: 1,
  settledRunInstanceId: null,
  lastSettlement: null,
  autoSavedRun: initialAutoSavedRun,
  freeChestAvailable: false,

  settingsOpen: false,
  codexOpen: false,
  codexCategory: 'rules',
  codexSelectedEntryId: null,
  codexSearchQuery: '',
  quickInspectEntryId: null,

  setActiveTab: (tab) => {
    set({ activeTab: tab });
  },

  selectChapter: (chapterId) => {
    const maxChap = CHAPTER_CONFIGS.length || TOTAL_CAMPAIGN_CHAPTERS;
    const clamped = Math.max(1, Math.min(maxChap, chapterId));
    const nextSave: PersistentSave = {
      ...get().save,
      selectedChapter: clamped,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  skipPrologueToChapter2: () => {
    const { save } = get();
    const firstTimeSkip = save.unlockedChapter < 2;
    const goldGranted = firstTimeSkip ? 420 : 0;
    const gemsGranted = firstTimeSkip ? 70 : 0;
    const crystalsGranted = firstTimeSkip ? 2 : 0;
    const ticketsGranted = firstTimeSkip ? 3 : 0;

    persistAutoSavedRun(null);
    soundDirector.startBgm('lobby');

    const nextSave: PersistentSave = {
      ...save,
      gold: save.gold + goldGranted,
      gems: save.gems + gemsGranted,
      crystals: save.crystals + crystalsGranted,
      summonTickets: (save.summonTickets ?? 0) + ticketsGranted,
      unlockedChapter: Math.max(2, save.unlockedChapter),
      selectedChapter: 2,
      bestWaves: {
        ...save.bestWaves,
        1: Math.max(20, save.bestWaves[1] ?? 0),
      },
      chapterStars: {
        ...save.chapterStars,
        1: Math.max(1, save.chapterStars[1] ?? 0),
      },
      tutorialStep:
        save.tutorialStep === 'completed' ? 'completed' : 'step5_gear_upgrade',
    };

    persistSaveToStorage(nextSave);
    set({
      save: nextSave,
      screen: 'home',
      activeTab: 'adventure',
      activeRun: null,
      autoSavedRun: null,
    });

    return {
      skipped: true,
      goldGranted,
      gemsGranted,
      ticketsGranted,
    };
  },

  startBattle: (chapterId) => {
    const { save, activeRun, autoSavedRun, runInstanceId, settledRunInstanceId } = get();
    const unsettled =
      activeRun && settledRunInstanceId !== runInstanceId
        ? activeRun
        : !activeRun
          ? autoSavedRun
          : null;
    const salvagedSave = salvageUnsettledRunIntoSave(save, unsettled);
    const requested = chapterId ?? salvagedSave.selectedChapter;
    const playableChapter = Math.max(1, Math.min(requested, salvagedSave.unlockedChapter));
    const nextSave: PersistentSave =
      playableChapter !== salvagedSave.selectedChapter
        ? { ...salvagedSave, selectedChapter: playableChapter }
        : salvagedSave;
    if (nextSave !== save) {
      persistSaveToStorage(nextSave);
    }

    soundDirector.unlock();
    soundDirector.startBgm('battle');

    const freshRun = createCombatRun(playableChapter, nextSave);
    persistAutoSavedRun(freshRun);

    set({
      save: nextSave,
      screen: 'battle',
      activeRun: freshRun,
      autoSavedRun: freshRun,
      runInstanceId: runInstanceId + 1,
      settledRunInstanceId: null,
      lastSettlement: null,
      codexOpen: false,
      quickInspectEntryId: null,
      settingsOpen: false,
    });
  },

  startEndlessTower: () => {
    const { save, activeRun, autoSavedRun, runInstanceId, settledRunInstanceId } = get();

    const unsettled =
      activeRun && settledRunInstanceId !== runInstanceId
        ? activeRun
        : !activeRun
          ? autoSavedRun
          : null;
    const nextSave = salvageUnsettledRunIntoSave(save, unsettled);
    if (nextSave !== save) {
      persistSaveToStorage(nextSave);
    }

    soundDirector.unlock();
    soundDirector.startBgm('battle');

    const freshRun = createCombatRun(0, nextSave, 'endless_tower');
    persistAutoSavedRun(freshRun);

    set({
      save: nextSave,
      screen: 'battle',
      activeRun: freshRun,
      autoSavedRun: freshRun,
      runInstanceId: runInstanceId + 1,
      settledRunInstanceId: null,
      lastSettlement: null,
      codexOpen: false,
      quickInspectEntryId: null,
      settingsOpen: false,
    });
  },

  resumeSavedBattle: () => {
    const { autoSavedRun, runInstanceId } = get();
    if (!autoSavedRun) return;
    soundDirector.unlock();
    soundDirector.startBgm('battle');

    set({
      screen: 'battle',
      activeRun: autoSavedRun,
      runInstanceId: runInstanceId + 1,
      settledRunInstanceId: null,
      lastSettlement: null,
      codexOpen: false,
      quickInspectEntryId: null,
      settingsOpen: false,
    });
  },

  retryCurrentBattle: () => {
    const { activeRun, save, runInstanceId, settledRunInstanceId } = get();
    const unsettled = activeRun && settledRunInstanceId !== runInstanceId ? activeRun : null;
    const nextSave = salvageUnsettledRunIntoSave(save, unsettled);
    if (nextSave !== save) {
      persistSaveToStorage(nextSave);
    }

    soundDirector.unlock();
    soundDirector.startBgm('battle');

    const isEndless = activeRun?.mode === 'endless_tower' || activeRun?.chapterId === 0;
    const targetChapter = activeRun ? activeRun.chapterId : nextSave.selectedChapter;
    const freshRun = isEndless
      ? createCombatRun(0, nextSave, 'endless_tower')
      : createCombatRun(targetChapter, nextSave, 'campaign');
    persistAutoSavedRun(freshRun);

    set({
      save: nextSave,
      screen: 'battle',
      activeRun: freshRun,
      autoSavedRun: freshRun,
      runInstanceId: runInstanceId + 1,
      settledRunInstanceId: null,
      lastSettlement: null,
    });
  },

  returnToHome: (targetTab = 'adventure') => {
    soundDirector.startBgm('lobby');
    const saved = loadAutoSavedRun();
    set({
      screen: 'home',
      activeTab: targetTab,
      activeRun: null,
      autoSavedRun: saved,
      quickInspectEntryId: null,
    });
  },

  saveMidRunCheckpoint: (run) => {
    if (run.heroHp <= 0) return;
    if (run.phase !== 'aiming' && run.phase !== 'skill_picker') return;

    persistAutoSavedRun(run);
    const { save } = get();
    const clearedWave = Math.max(0, run.wave - 1);
    const nextDiscovered = collectDiscoveredIdsFromRun(save, run);
    const hasNewDiscovery = nextDiscovered.length > (save.discoveredCodexIds?.length ?? 0);

    if (run.mode === 'endless_tower') {
      if (clearedWave > save.endlessBestWave || hasNewDiscovery) {
        const nextSave: PersistentSave = {
          ...save,
          endlessBestWave: Math.max(save.endlessBestWave, clearedWave),
          discoveredCodexIds: nextDiscovered,
        };
        persistSaveToStorage(nextSave);
        set({ save: nextSave, autoSavedRun: run });
      } else {
        set({ autoSavedRun: run });
      }
      return;
    }

    const prevBest = save.bestWaves[run.chapterId] ?? 0;
    if (clearedWave > prevBest || hasNewDiscovery) {
      const nextSave: PersistentSave = {
        ...save,
        bestWaves: {
          ...save.bestWaves,
          [run.chapterId]: Math.max(prevBest, clearedWave),
        },
        discoveredCodexIds: nextDiscovered,
      };
      persistSaveToStorage(nextSave);
      set({ save: nextSave, autoSavedRun: run });
    } else {
      set({ autoSavedRun: run });
    }
  },

  settleBattleRun: (outcome, run) => {
    const { runInstanceId, settledRunInstanceId, lastSettlement, save } = get();
    if (settledRunInstanceId === runInstanceId && lastSettlement) {
      return lastSettlement;
    }

    persistAutoSavedRun(null);

    // 计算出战英灵羁绊成长（满条升阶奖励 +30💎 & +1🎫星轨呼符）
    const activeSvId = save.activeServantId;
    const nextServants: Partial<Record<ServantId, OwnedServantState>> = {
      ...(save.servants ?? {}),
    };
    let bondXpGained = 0;
    let bondLeveledUp = false;
    let bondBonusGems = 0;
    let bondBonusTickets = 0;

    if (activeSvId && nextServants[activeSvId]) {
      const sv = { ...nextServants[activeSvId]! };
      if (sv.bondLevel < 5) {
        bondXpGained =
          outcome === 'victory'
            ? 55 + Math.min(90, run.chapterId * 4)
            : Math.max(12, run.wave * 2);
        sv.bondXp += bondXpGained;
        while (sv.bondLevel < 5) {
          const threshold = Math.max(1, sv.bondLevel) * 140;
          if (sv.bondXp < threshold) break;
          sv.bondXp -= threshold;
          sv.bondLevel = Math.min(5, sv.bondLevel + 1);
          bondLeveledUp = true;
          bondBonusGems += 30;
          bondBonusTickets += 1;
        }
        if (sv.bondLevel >= 5) {
          sv.bondXp = 0;
        }
      }
      nextServants[activeSvId] = sv;
    }

    const nextDiscovered = collectDiscoveredIdsFromRun(save, run);

    if (run.mode === 'endless_tower') {
      const clearedFloors = Math.max(0, run.wave - (outcome === 'defeat' ? 1 : 0));
      const nextEndlessBest = Math.max(save.endlessBestWave, clearedFloors);
      const bonusGold = clearedFloors * 35;
      const bonusGems = Math.floor(clearedFloors / 3) * 10 + bondBonusGems;
      const bonusCrystals = Math.floor(clearedFloors / 5) * 2;
      const bonusTickets = (clearedFloors >= 15 ? 1 : 0) + bondBonusTickets;
      const totalGoldGain = Math.max(0, Math.round(run.goldCollected + bonusGold));
      const totalGemGain = Math.max(0, Math.round((run.gemsCollected ?? 0) + bonusGems));
      const totalCrystalGain = Math.max(
        0,
        Math.round((run.crystalsCollected ?? 0) + bonusCrystals),
      );
      const earnedStars: 1 | 2 | 3 =
        clearedFloors >= 20 ? 3 : clearedFloors >= 10 ? 2 : 1;

      const nextUnlockedPets: Record<PetId, number> = { ...save.unlockedPets };
      for (const pid of ALL_PET_IDS) {
        if (PET_META[pid].unlockChapter <= save.unlockedChapter) {
          nextUnlockedPets[pid] = Math.max(1, nextUnlockedPets[pid] ?? 0);
        }
      }

      const nextSave: PersistentSave = {
        ...save,
        gold: save.gold + totalGoldGain,
        gems: save.gems + totalGemGain,
        crystals: save.crystals + totalCrystalGain,
        summonTickets: (save.summonTickets ?? 0) + bonusTickets,
        endlessBestWave: nextEndlessBest,
        unlockedPets: nextUnlockedPets,
        servants: nextServants,
        discoveredCodexIds: nextDiscovered,
      };

      persistSaveToStorage(nextSave);

      const summary: SettlementSummary = {
        earnedStars,
        bonusGold,
        bonusGems,
        bonusCrystals,
        bonusTickets,
        bondXpGained,
        bondLeveledUp,
        totalGoldGain,
        totalGemGain,
        totalCrystalGain,
      };

      set({
        save: nextSave,
        autoSavedRun: null,
        settledRunInstanceId: runInstanceId,
        lastSettlement: summary,
      });

      return summary;
    }

    const chapterCfg = getChapterById(run.chapterId);
    const hpRatio = run.heroMaxHp > 0 ? run.heroHp / run.heroMaxHp : 0;
    const earnedStars: 1 | 2 | 3 =
      outcome === 'victory' ? (hpRatio >= 0.65 ? 3 : hpRatio >= 0.35 ? 2 : 1) : 1;

    const prevStars = save.chapterStars[run.chapterId] ?? 0;
    const isFirstClear = outcome === 'victory' && prevStars === 0;
    const bonusTickets =
      (isFirstClear ? (chapterCfg.stageIndexInRealm % 5 === 0 ? 2 : 1) : 0) + bondBonusTickets;

    const bonusGold = outcome === 'victory' ? 180 + run.chapterId * 90 : 0;
    const bonusGems =
      (outcome === 'victory' ? chapterCfg.clearGems + (earnedStars - 1) * 15 : 0) +
      bondBonusGems;
    const bonusCrystals = outcome === 'victory' ? chapterCfg.clearCrystals : 0;

    const totalGoldGain = Math.max(0, Math.round(run.goldCollected + bonusGold));
    const totalGemGain = Math.max(0, Math.round((run.gemsCollected ?? 0) + bonusGems));
    const totalCrystalGain = Math.max(
      0,
      Math.round((run.crystalsCollected ?? 0) + bonusCrystals),
    );

    const achievedWave = outcome === 'victory' ? run.maxWaves : Math.max(1, run.wave);
    const prevBestWave = save.bestWaves[run.chapterId] ?? 0;

    const nextUnlocked =
      outcome === 'victory'
        ? Math.min(TOTAL_CAMPAIGN_CHAPTERS, Math.max(save.unlockedChapter, run.chapterId + 1))
        : save.unlockedChapter;

    const nextUnlockedPets: Record<PetId, number> = { ...save.unlockedPets };
    for (const pid of ALL_PET_IDS) {
      if (PET_META[pid].unlockChapter <= nextUnlocked) {
        nextUnlockedPets[pid] = Math.max(1, nextUnlockedPets[pid] ?? 0);
      }
    }

    const previewNextGold = save.gold + totalGoldGain;
    const canUpgradeAnyAfter = ALL_GEAR_SLOTS.some(
      (slot) => previewNextGold >= getGearUpgradeCost(save.equipped[slot]),
    );
    const nextTutorial: TutorialStepId =
      save.tutorialStep !== 'completed' &&
      save.tutorialStep !== 'step5_gear_upgrade' &&
      (countMergeableTriplets(save) > 0 || canUpgradeAnyAfter)
        ? 'step5_gear_upgrade'
        : save.tutorialStep;

    const nextSave: PersistentSave = {
      ...save,
      gold: save.gold + totalGoldGain,
      gems: save.gems + totalGemGain,
      crystals: save.crystals + totalCrystalGain,
      summonTickets: (save.summonTickets ?? 0) + bonusTickets,
      unlockedChapter: nextUnlocked,
      unlockedPets: nextUnlockedPets,
      servants: nextServants,
      discoveredCodexIds: nextDiscovered,
      bestWaves: {
        ...save.bestWaves,
        [run.chapterId]: Math.max(prevBestWave, achievedWave),
      },
      chapterStars: {
        ...save.chapterStars,
        [run.chapterId]: outcome === 'victory' ? Math.max(prevStars, earnedStars) : prevStars,
      },
      tutorialStep: nextTutorial,
    };

    persistSaveToStorage(nextSave);

    const summary: SettlementSummary = {
      earnedStars,
      bonusGold,
      bonusGems,
      bonusCrystals,
      bonusTickets,
      bondXpGained,
      bondLeveledUp,
      totalGoldGain,
      totalGemGain,
      totalCrystalGain,
    };

    set({
      save: nextSave,
      autoSavedRun: null,
      settledRunInstanceId: runInstanceId,
      lastSettlement: summary,
    });

    return summary;
  },

  claimStarMilestone: (starsRequired) => {
    const { save } = get();
    const ms = STAR_MILESTONES.find((m) => m.starsRequired === starsRequired);
    if (
      !ms ||
      save.claimedStarMilestones.includes(starsRequired) ||
      getTotalEarnedStars(save) < ms.starsRequired
    ) {
      return { ok: false, milestone: null, item: null, autoEquipped: false };
    }

    const slot = ALL_GEAR_SLOTS[Math.floor(Math.random() * ALL_GEAR_SLOTS.length)] ?? 'staff';
    const dropped: GearItemData = {
      uid: makeGearUid(`star_${starsRequired}_${slot}_t${ms.guaranteedGearTier}`),
      slot,
      tier: ms.guaranteedGearTier,
      level: 1,
    };

    const currentEq = save.equipped[slot];
    const currentEqStat = computePieceStat(currentEq);
    const candidateAtSlotLevel: GearItemData = {
      ...dropped,
      level: Math.max(1, currentEq.level),
    };
    const candidateStat = computePieceStat(candidateAtSlotLevel);
    // 软溢出保护：星数里程碑奖励高阶神装绝不因 40/40 满包而吞没丢失！
    const nextInventory = [...save.inventory];

    let finalItem = dropped;
    let autoEquipped = false;
    let nextEquipped = save.equipped;

    if (candidateStat > currentEqStat) {
      nextInventory.unshift({ ...currentEq, level: 1 });
      nextEquipped = {
        ...save.equipped,
        [slot]: candidateAtSlotLevel,
      };
      finalItem = candidateAtSlotLevel;
      autoEquipped = true;
    } else {
      nextInventory.unshift(dropped);
    }

    const nextSave: PersistentSave = {
      ...save,
      gems: save.gems + ms.rewardGems,
      crystals: save.crystals + ms.rewardCrystals,
      claimedStarMilestones: [...save.claimedStarMilestones, starsRequired],
      equipped: nextEquipped,
      inventory: nextInventory,
    };

    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, milestone: ms, item: finalItem, autoEquipped };
  },

  claimAllStarMilestones: () => {
    const claimable = getClaimableStarMilestones(get().save);
    if (claimable.length === 0) {
      return { claimedCount: 0, totalGems: 0, totalCrystals: 0 };
    }
    let totalGems = 0;
    let totalCrystals = 0;
    let claimedCount = 0;
    for (const ms of claimable) {
      const res = get().claimStarMilestone(ms.starsRequired);
      if (res.ok && res.milestone) {
        claimedCount += 1;
        totalGems += res.milestone.rewardGems;
        totalCrystals += res.milestone.rewardCrystals;
      }
    }
    return { claimedCount, totalGems, totalCrystals };
  },

  selectPet: (petId) => {
    const { save } = get();
    if ((save.unlockedPets[petId] ?? 0) < 1) {
      return false;
    }
    if (save.activePetId === petId) {
      return true;
    }
    const nextSave: PersistentSave = {
      ...save,
      activePetId: petId,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return true;
  },

  unlockOrUpgradePet: (petId) => {
    const { save } = get();
    const meta = PET_META[petId];
    const curLv = save.unlockedPets[petId] ?? 0;

    if (curLv <= 0) {
      const gemCost = save.unlockedChapter >= meta.unlockChapter ? 0 : meta.unlockGems;
      if (save.gems < gemCost) {
        return { ok: false, action: 'none', newLevel: 0 };
      }
      const nextDiscovered = new Set(save.discoveredCodexIds ?? []);
      nextDiscovered.add(`pet:${petId}`);
      const nextSave: PersistentSave = {
        ...save,
        gems: save.gems - gemCost,
        activePetId: petId,
        unlockedPets: {
          ...save.unlockedPets,
          [petId]: 1,
        },
        discoveredCodexIds: Array.from(nextDiscovered),
      };
      persistSaveToStorage(nextSave);
      set({ save: nextSave });
      return { ok: true, action: 'unlocked', newLevel: 1 };
    }

    const { costGold, costCrystals } = getPetUpgradeCost(curLv);
    if (save.gold < costGold || save.crystals < costCrystals) {
      return { ok: false, action: 'none', newLevel: curLv };
    }

    const nextLv = curLv + 1;
    const nextSave: PersistentSave = {
      ...save,
      gold: save.gold - costGold,
      crystals: save.crystals - costCrystals,
      unlockedPets: {
        ...save.unlockedPets,
        [petId]: nextLv,
      },
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, action: 'upgraded', newLevel: nextLv };
  },

  upgradeTalent: (nodeId) => {
    const { save } = get();
    const meta = TALENT_META.find((t) => t.id === nodeId);
    const curLv = save.talents[nodeId] ?? 0;
    if (!meta || curLv >= meta.maxLevel) {
      return { ok: false, newLevel: curLv };
    }

    const { costGold, costCrystals } = getTalentUpgradeCost(meta, lvOrZero(curLv));
    if (save.gold < costGold || save.crystals < costCrystals) {
      return { ok: false, newLevel: curLv };
    }

    const nextLv = curLv + 1;
    const nextSave: PersistentSave = {
      ...save,
      gold: save.gold - costGold,
      crystals: save.crystals - costCrystals,
      talents: {
        ...save.talents,
        [nodeId]: nextLv,
      },
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, newLevel: nextLv };
  },

  upgradeEquippedSlot: (slot, maxSteps = 1) => {
    const { save } = get();
    let workingPiece = { ...save.equipped[slot] };
    const firstCost = getGearUpgradeCost(workingPiece);
    if (save.gold < firstCost) {
      return { ok: false, cost: firstCost, newLevel: workingPiece.level, stepsUpgraded: 0 };
    }

    const stepsLimit = Math.max(1, Math.min(10, Math.floor(maxSteps)));
    let goldLeft = save.gold;
    let totalSpent = 0;
    let stepsUpgraded = 0;

    for (let i = 0; i < stepsLimit; i++) {
      const stepCost = getGearUpgradeCost(workingPiece);
      if (goldLeft < stepCost) break;
      goldLeft -= stepCost;
      totalSpent += stepCost;
      workingPiece = {
        ...workingPiece,
        level: workingPiece.level + 1,
      };
      stepsUpgraded += 1;
    }

    const nextTutorial: TutorialStepId =
      save.tutorialStep === 'step5_gear_upgrade' && countMergeableTriplets(save) === 0
        ? 'completed'
        : save.tutorialStep;

    const nextSave: PersistentSave = {
      ...save,
      gold: goldLeft,
      equipped: {
        ...save.equipped,
        [slot]: workingPiece,
      },
      tutorialStep: nextTutorial,
    };

    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return {
      ok: true,
      cost: totalSpent,
      newLevel: workingPiece.level,
      stepsUpgraded,
    };
  },

  equipInventoryItem: (uid) => {
    const { save } = get();
    const idx = save.inventory.findIndex((it) => it.uid === uid);
    if (idx < 0) return;
    const picked = save.inventory[idx];
    if (!picked) return;

    const prevEquipped = save.equipped[picked.slot];
    const inheritedLevel = Math.max(picked.level, prevEquipped.level);
    const nextEquippedPiece: GearItemData = {
      ...picked,
      level: inheritedLevel,
    };
    const archivedPrev: GearItemData = {
      ...prevEquipped,
      level: Math.min(picked.level, prevEquipped.level),
    };
    const nextInventory = [...save.inventory];
    nextInventory.splice(idx, 1, archivedPrev);

    const nextSave: PersistentSave = {
      ...save,
      equipped: {
        ...save.equipped,
        [picked.slot]: nextEquippedPiece,
      },
      inventory: nextInventory,
    };

    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  toggleLockInventoryItem: (uid) => {
    const { save } = get();
    const idx = save.inventory.findIndex((it) => it.uid === uid);
    if (idx < 0) return false;
    const target = save.inventory[idx]!;
    const nextLocked = !target.locked;
    const nextInventory = [...save.inventory];
    nextInventory[idx] = { ...target, locked: nextLocked };
    const nextSave: PersistentSave = {
      ...save,
      inventory: nextInventory,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return nextLocked;
  },

  smeltInventoryItem: (uid) => {
    const { save } = get();
    const target = save.inventory.find((it) => it.uid === uid);
    if (!target || target.locked) {
      return { ok: false, goldGain: 0, crystalGain: 0 };
    }
    const reward = getGearSmeltReward(target);
    const nextSave: PersistentSave = {
      ...save,
      gold: save.gold + reward.gold,
      crystals: save.crystals + reward.crystals,
      inventory: save.inventory.filter((it) => it.uid !== uid),
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, goldGain: reward.gold, crystalGain: reward.crystals };
  },

  batchSmeltInventory: (maxTier, keepMergeable = false) => {
    const { save } = get();
    const candidates = getBatchSmeltableItems(save, maxTier, keepMergeable);
    if (candidates.length === 0) {
      return { count: 0, goldGain: 0, crystalGain: 0 };
    }
    const removeSet = new Set(candidates.map((c) => c.uid));
    let goldGain = 0;
    let crystalGain = 0;
    for (const item of candidates) {
      const rw = getGearSmeltReward(item);
      goldGain += rw.gold;
      crystalGain += rw.crystals;
    }
    const nextSave: PersistentSave = {
      ...save,
      gold: save.gold + goldGain,
      crystals: save.crystals + crystalGain,
      inventory: save.inventory.filter((it) => !removeSet.has(it.uid)),
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { count: candidates.length, goldGain, crystalGain };
  },

  sortInventory: () => {
    const { save } = get();
    const slotOrder: Record<GearSlotId, number> = {
      staff: 0,
      robe: 1,
      ring: 2,
      crown: 3,
      bracer: 4,
      boots: 5,
    };
    const sorted = [...save.inventory].sort((a, b) => {
      if (Boolean(a.locked) !== Boolean(b.locked)) {
        return a.locked ? -1 : 1;
      }
      if (b.tier !== a.tier) return b.tier - a.tier;
      if (slotOrder[a.slot] !== slotOrder[b.slot]) {
        return slotOrder[a.slot] - slotOrder[b.slot];
      }
      return b.level - a.level;
    });
    const nextSave: PersistentSave = {
      ...save,
      inventory: sorted,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  setAutoSmeltTier1: (enabled) => {
    const nextSave: PersistentSave = {
      ...get().save,
      autoSmeltTier1WhenFull: enabled,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  mergeThreeInOne: () => {
    const { save } = get();
    const tiers: readonly GearTier[] = [1, 2, 3, 4];

    for (const requireEquipped of [true, false]) {
      for (const slot of ALL_GEAR_SLOTS) {
        const eq = save.equipped[slot];
        for (const tier of tiers) {
          const eqMatches = eq.tier === tier;
          if (requireEquipped && !eqMatches) continue;

          const matchingBag = save.inventory.filter(
            (it) => !it.locked && it.slot === slot && it.tier === tier,
          );
          const totalCount = (eqMatches ? 1 : 0) + matchingBag.length;
          if (totalCount < 3) continue;

          const bagNeeded = eqMatches ? 2 : 3;
          const consumedBag = matchingBag.slice(0, bagNeeded);
          const consumedIds = new Set(consumedBag.map((it) => it.uid));

          const maxLevel = Math.max(
            eqMatches ? eq.level : 1,
            ...consumedBag.map((it) => it.level),
          );
          const nextTier = (tier + 1) as GearTier;
          let forgedItem: GearItemData = {
            uid: makeGearUid(`merged_${slot}_t${nextTier}`),
            slot,
            tier: nextTier,
            level: maxLevel,
          };

          let nextEquippedSlot = eq;
          const nextInventory = save.inventory.filter((it) => !consumedIds.has(it.uid));

          const forgedWithSlotLevel: GearItemData = {
            ...forgedItem,
            level: Math.max(forgedItem.level, eq.level),
          };

          if (eqMatches) {
            nextEquippedSlot = forgedItem;
          } else if (computePieceStat(forgedWithSlotLevel) > computePieceStat(eq)) {
            forgedItem = forgedWithSlotLevel;
            nextEquippedSlot = forgedWithSlotLevel;
            nextInventory.unshift({ ...eq, level: 1 });
          } else {
            nextInventory.unshift(forgedItem);
          }

          const nextTutorial: TutorialStepId =
            save.tutorialStep === 'step5_gear_upgrade' ? 'completed' : save.tutorialStep;

          const nextSave: PersistentSave = {
            ...save,
            equipped: {
              ...save.equipped,
              [slot]: nextEquippedSlot,
            },
            inventory: nextInventory,
            tutorialStep: nextTutorial,
          };

          persistSaveToStorage(nextSave);
          set({ save: nextSave });
          return { merged: true, resultItem: forgedItem };
        }
      }
    }

    return { merged: false, resultItem: null };
  },

  openTreasureChest: () => {
    const { save, freeChestAvailable } = get();
    const costGems = freeChestAvailable ? 0 : CHEST_GEM_COST;
    if (save.gems < costGems) {
      return { ok: false, item: null, costGems, autoEquipped: false, deltaStat: 0 };
    }

    // 40 格背包容量门禁检查：满仓时绝不暗扣宝石吞装备！
    const isBagFull = save.inventory.length >= MAX_INVENTORY_CAPACITY;
    if (isBagFull && !save.autoSmeltTier1WhenFull) {
      return {
        ok: false,
        item: null,
        costGems: 0,
        autoEquipped: false,
        deltaStat: 0,
        blockedByFullBag: true,
      };
    }

    // 若满仓且开启自动分解白绿装，先检查背包是否有可腾出空位的未锁定 1 阶绿装
    const workingInventory = [...save.inventory];
    let bonusSmeltGold = 0;
    let bonusSmeltCrystals = 0;
    if (isBagFull && save.autoSmeltTier1WhenFull) {
      const sacrificeIdx = workingInventory.findIndex((it) => !it.locked && it.tier === 1);
      if (sacrificeIdx < 0) {
        return {
          ok: false,
          item: null,
          costGems: 0,
          autoEquipped: false,
          deltaStat: 0,
          blockedByFullBag: true,
        };
      }
      const sacrificed = workingInventory.splice(sacrificeIdx, 1)[0]!;
      const rw = getGearSmeltReward(sacrificed);
      bonusSmeltGold += rw.gold;
      bonusSmeltCrystals += rw.crystals;
    }

    const slot = ALL_GEAR_SLOTS[Math.floor(Math.random() * ALL_GEAR_SLOTS.length)] ?? 'staff';
    const roll = Math.random();
    const tier: GearTier = roll < 0.52 ? 1 : roll < 0.88 ? 2 : 3;

    const dropped: GearItemData = {
      uid: makeGearUid(`chest_${slot}_t${tier}`),
      slot,
      tier,
      level: 1,
    };

    const currentEq = save.equipped[slot];
    const currentEqStat = computePieceStat(currentEq);
    const candidateAtSlotLevel: GearItemData = {
      ...dropped,
      level: Math.max(1, currentEq.level),
    };
    const candidateStat = computePieceStat(candidateAtSlotLevel);

    if (candidateStat > currentEqStat) {
      const archivedOld: GearItemData = {
        ...currentEq,
        level: 1,
      };
      workingInventory.unshift(archivedOld);
      const nextSave: PersistentSave = {
        ...save,
        gold: save.gold + bonusSmeltGold,
        crystals: save.crystals + bonusSmeltCrystals,
        gems: save.gems - costGems,
        equipped: {
          ...save.equipped,
          [slot]: candidateAtSlotLevel,
        },
        inventory: workingInventory,
      };
      persistSaveToStorage(nextSave);
      set({ save: nextSave, freeChestAvailable: false });
      return {
        ok: true,
        item: candidateAtSlotLevel,
        costGems,
        autoEquipped: true,
        deltaStat: candidateStat - currentEqStat,
        autoSmelted: bonusSmeltCrystals > 0,
        smeltedReward:
          bonusSmeltCrystals > 0
            ? { gold: bonusSmeltGold, crystals: bonusSmeltCrystals }
            : undefined,
      };
    }

    workingInventory.unshift(dropped);
    const nextSave: PersistentSave = {
      ...save,
      gold: save.gold + bonusSmeltGold,
      crystals: save.crystals + bonusSmeltCrystals,
      gems: save.gems - costGems,
      inventory: workingInventory,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave, freeChestAvailable: false });
    return {
      ok: true,
      item: dropped,
      costGems,
      autoEquipped: false,
      deltaStat: 0,
      autoSmelted: bonusSmeltCrystals > 0,
      smeltedReward:
        bonusSmeltCrystals > 0
          ? { gold: bonusSmeltGold, crystals: bonusSmeltCrystals }
          : undefined,
    };
  },

  // ==========================================================================
  // FGO 星界圣遗物召唤（呼符优先抵扣 + 60抽SSR硬保底 + 10连保底★4+英灵 + 银转金演出）
  // ==========================================================================
  performSummon: (bannerId, count) => {
    const { save } = get();
    const banner = SUMMON_BANNERS.find((b) => b.id === bannerId) ?? SUMMON_BANNERS[0]!;
    const availTickets = save.summonTickets ?? 0;

    let ticketsSpent = 0;
    let gemsSpent = 0;

    if (count === 1) {
      if (availTickets >= 1) {
        ticketsSpent = 1;
      } else if (save.gems >= SINGLE_SUMMON_GEM_COST) {
        gemsSpent = SINGLE_SUMMON_GEM_COST;
      } else {
        return {
          ok: false,
          rolls: [],
          ticketsSpent: 0,
          gemsSpent: 0,
          highestRarity: 3,
          hasSsrServant: false,
        };
      }
    } else {
      if (availTickets >= 10) {
        ticketsSpent = 10;
      } else {
        const neededGems = (10 - availTickets) * SINGLE_SUMMON_GEM_COST;
        if (save.gems >= neededGems) {
          ticketsSpent = availTickets;
          gemsSpent = neededGems;
        } else {
          return {
            ok: false,
            rolls: [],
            ticketsSpent: 0,
            gemsSpent: 0,
            highestRarity: 3,
            hasSsrServant: false,
          };
        }
      }
    }

    const ssrServantPool = ALL_SERVANT_IDS.filter((id) => SERVANT_META[id].rarity === 5);
    const srServantPool = ALL_SERVANT_IDS.filter((id) => SERVANT_META[id].rarity === 4);
    const ssrCePool = ALL_CRAFT_ESSENCE_IDS.filter((id) => CRAFT_ESSENCE_META[id].rarity === 5);
    const srCePool = ALL_CRAFT_ESSENCE_IDS.filter((id) => CRAFT_ESSENCE_META[id].rarity === 4);
    const rCePool = ALL_CRAFT_ESSENCE_IDS.filter((id) => CRAFT_ESSENCE_META[id].rarity === 3);

    const nextServants: Partial<Record<ServantId, OwnedServantState>> = {
      ...(save.servants ?? {}),
    };
    const nextCes: CraftEssenceInstance[] = [...(save.craftEssences ?? [])];
    const nextDiscovered = new Set<string>(save.discoveredCodexIds ?? []);

    let pity = save.pityCounter ?? 0;
    let starlightGain = 0;
    let hasAnyServantInBatch = false;
    let hasSsrServant = false;
    let highestRarity: 3 | 4 | 5 = 3;
    const rolls: SummonRollItem[] = [];

    for (let i = 0; i < count; i++) {
      pity += 1;
      const ssrServantChance =
        pity >= 60 ? 1.0 : pity >= 45 ? 0.03 + (pity - 44) * 0.045 : 0.03;
      const forceServantGuarantee = count === 10 && i === 9 && !hasAnyServantInBatch;

      const u = Math.random();
      let kind: 'servant' | 'ce';
      let rarity: 3 | 4 | 5;

      if (u < ssrServantChance) {
        kind = 'servant';
        rarity = 5;
      } else if (forceServantGuarantee || u < ssrServantChance + 0.095) {
        kind = 'servant';
        rarity = 4;
      } else if (u < ssrServantChance + 0.095 + 0.085) {
        kind = 'ce';
        rarity = 5;
      } else if (u < ssrServantChance + 0.095 + 0.085 + 0.24) {
        kind = 'ce';
        rarity = 4;
      } else {
        kind = 'ce';
        rarity = 3;
      }

      if (rarity > highestRarity) {
        highestRarity = rarity;
      }

      if (kind === 'servant') {
        hasAnyServantInBatch = true;
        if (rarity === 5) {
          pity = 0;
          hasSsrServant = true;
        }
        const rateUpList = rarity === 5 ? banner.featuredSsr : banner.featuredSr;
        const fullPool = rarity === 5 ? ssrServantPool : srServantPool;
        const useRateUp = rateUpList.length > 0 && Math.random() < 0.72;
        const svId = useRateUp ? pickRandomFrom(rateUpList) : pickRandomFrom(fullPool);
        const isRateUp = rateUpList.includes(svId);
        const isSparkFlip = Math.random() < 0.24;

        const existing = nextServants[svId];
        let isNew = false;
        let npUpgradedTo: number | undefined;
        let starlightGranted = 0;

        if (!existing) {
          isNew = true;
          starlightGranted = rarity === 5 ? 5 : 2;
          nextServants[svId] = {
            id: svId,
            level: 1,
            ascension: 0,
            npLevel: 1,
            bondLevel: 1,
            bondXp: 0,
          };
        } else if (existing.npLevel < 5) {
          const nextNp = (existing.npLevel + 1) as 1 | 2 | 3 | 4 | 5;
          npUpgradedTo = nextNp;
          starlightGranted = rarity === 5 ? 15 : 5;
          nextServants[svId] = {
            ...existing,
            npLevel: nextNp,
          };
        } else {
          starlightGranted = rarity === 5 ? 40 : 15;
        }

        starlightGain += starlightGranted;
        nextDiscovered.add(`servant:${svId}`);

        rolls.push({
          kind: 'servant',
          id: svId,
          rarity,
          isNew,
          isRateUp,
          isSparkFlip,
          npUpgradedTo,
          starlightGranted,
        });
      } else {
        const ceId =
          rarity === 5
            ? Math.random() < 0.7
              ? banner.featuredCe
              : pickRandomFrom(ssrCePool)
            : rarity === 4
              ? pickRandomFrom(srCePool)
              : pickRandomFrom(rCePool);
        const isNew = !nextCes.some((c) => c.ceId === ceId);
        const isRateUp = ceId === banner.featuredCe;
        let starlightGranted = rarity === 5 ? 8 : rarity === 4 ? 3 : 1;

        if (nextCes.length < MAX_CE_CAPACITY || rarity >= 4) {
          nextCes.unshift({
            uid: makeGearUid(`ce_${ceId}`),
            ceId,
            limitBreak: 1,
            level: 1,
          });
        } else {
          // ★3 礼装满仓自动转化为 +2 星芒圣晶
          starlightGranted += 2;
        }

        starlightGain += starlightGranted;
        nextDiscovered.add(`ce:${ceId}`);

        rolls.push({
          kind: 'ce',
          id: ceId,
          rarity,
          isNew,
          isRateUp,
          isSparkFlip: false,
          starlightGranted,
        });
      }
    }

    const nextSave: PersistentSave = {
      ...save,
      summonTickets: availTickets - ticketsSpent,
      gems: save.gems - gemsSpent,
      starlight: (save.starlight ?? 0) + starlightGain,
      pityCounter: pity,
      totalSummons: (save.totalSummons ?? 0) + count,
      servants: nextServants,
      craftEssences: nextCes,
      discoveredCodexIds: Array.from(nextDiscovered),
    };

    persistSaveToStorage(nextSave);
    set({ save: nextSave });

    return {
      ok: true,
      rolls,
      ticketsSpent,
      gemsSpent,
      highestRarity,
      hasSsrServant,
    };
  },

  exchangeStarlight: (key) => {
    const { save } = get();
    const curStarlight = save.starlight ?? 0;

    const costMap: Record<StarlightExchangeKey, number> = {
      ticket_1: 10,
      crystal_5: 12,
      ce_kaleidoscope: 45,
      ssr_saber_auroria: 80,
      ssr_archer_gilgamesh: 80,
      ssr_caster_chronos: 80,
    };
    const cost = costMap[key];
    if (curStarlight < cost) {
      return { ok: false, label: '星芒圣晶不足' };
    }

    const nextDiscovered = new Set<string>(save.discoveredCodexIds ?? []);
    let nextSave: PersistentSave = {
      ...save,
      starlight: curStarlight - cost,
    };
    let label = '';

    if (key === 'ticket_1') {
      nextSave = {
        ...nextSave,
        summonTickets: (save.summonTickets ?? 0) + 1,
      };
      label = '兑换成功：星轨呼符 +1';
    } else if (key === 'crystal_5') {
      nextSave = {
        ...nextSave,
        crystals: save.crystals + 5,
      };
      label = '兑换成功：秘术晶石 +5';
    } else if (key === 'ce_kaleidoscope') {
      nextDiscovered.add('ce:ce_kaleidoscope');
      nextSave = {
        ...nextSave,
        craftEssences: [
          {
            uid: makeGearUid('ce_shop_kaleidoscope'),
            ceId: 'ce_kaleidoscope',
            limitBreak: 1,
            level: 1,
          },
          ...(save.craftEssences ?? []),
        ],
        discoveredCodexIds: Array.from(nextDiscovered),
      };
      label = '兑换成功：★5 万华星盘';
    } else {
      const svId: ServantId =
        key === 'ssr_saber_auroria'
          ? 'saber_auroria'
          : key === 'ssr_archer_gilgamesh'
            ? 'archer_gilgamesh'
            : 'caster_chronos';
      const svMeta = SERVANT_META[svId];
      const nextServants = { ...(save.servants ?? {}) };
      const existing = nextServants[svId];
      if (!existing) {
        nextServants[svId] = {
          id: svId,
          level: 1,
          ascension: 0,
          npLevel: 1,
          bondLevel: 1,
          bondXp: 0,
        };
        label = `契约缔结：★5 ${svMeta.name}`;
      } else if (existing.npLevel < 5) {
        const nextNp = (existing.npLevel + 1) as 1 | 2 | 3 | 4 | 5;
        nextServants[svId] = { ...existing, npLevel: nextNp };
        label = `${svMeta.name} 宝具升至 Lv.${nextNp}!`;
      } else {
        return { ok: false, label: '该英灵宝具已达 Lv.5 满阶' };
      }
      nextDiscovered.add(`servant:${svId}`);
      nextSave = {
        ...nextSave,
        servants: nextServants,
        discoveredCodexIds: Array.from(nextDiscovered),
      };
    }

    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, label };
  },

  // ==========================================================================
  // 英灵灵基培养与概念礼装满破
  // ==========================================================================
  selectServant: (servantId) => {
    const { save } = get();
    if (!save.servants?.[servantId]) return false;
    const nextSave: PersistentSave = {
      ...save,
      activeServantId: servantId,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return true;
  },

  levelUpServant: (servantId, maxSteps = 1) => {
    const { save } = get();
    const sv = save.servants?.[servantId];
    if (!sv) return { ok: false, newLevel: 1, steps: 0, goldSpent: 0 };

    const cap = getServantLevelCap(sv.ascension);
    if (sv.level >= cap) {
      return { ok: false, newLevel: sv.level, steps: 0, goldSpent: 0 };
    }

    let curLv = sv.level;
    let goldLeft = save.gold;
    let goldSpent = 0;
    let steps = 0;

    for (let i = 0; i < maxSteps && curLv < cap; i++) {
      const cost = getServantLevelUpCost(curLv);
      if (goldLeft < cost) break;
      goldLeft -= cost;
      goldSpent += cost;
      curLv += 1;
      steps += 1;
    }

    if (steps === 0) {
      return { ok: false, newLevel: sv.level, steps: 0, goldSpent: 0 };
    }

    const nextSave: PersistentSave = {
      ...save,
      gold: goldLeft,
      servants: {
        ...(save.servants ?? {}),
        [servantId]: {
          ...sv,
          level: curLv,
        },
      },
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, newLevel: curLv, steps, goldSpent };
  },

  ascendServant: (servantId) => {
    const { save } = get();
    const sv = save.servants?.[servantId];
    if (!sv || sv.ascension >= 4) {
      return { ok: false, newAscension: sv?.ascension ?? 0 };
    }
    const cap = getServantLevelCap(sv.ascension);
    if (sv.level < cap) {
      return { ok: false, newAscension: sv.ascension };
    }
    const meta = SERVANT_META[servantId];
    const { costGold, costCrystals } = getServantAscensionCost(sv.ascension, meta.rarity);
    if (save.gold < costGold || save.crystals < costCrystals) {
      return { ok: false, newAscension: sv.ascension };
    }

    const nextAsc = (sv.ascension + 1) as 0 | 1 | 2 | 3 | 4;
    const nextSave: PersistentSave = {
      ...save,
      gold: save.gold - costGold,
      crystals: save.crystals - costCrystals,
      servants: {
        ...(save.servants ?? {}),
        [servantId]: {
          ...sv,
          ascension: nextAsc,
        },
      },
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, newAscension: nextAsc };
  },

  equipCraftEssence: (uid) => {
    const { save } = get();
    if (uid !== null && !(save.craftEssences ?? []).some((c) => c.uid === uid)) {
      return;
    }
    const nextSave: PersistentSave = {
      ...save,
      equippedCeUid: uid,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  toggleLockCraftEssence: (uid) => {
    const { save } = get();
    const ces = save.craftEssences ?? [];
    const idx = ces.findIndex((c) => c.uid === uid);
    if (idx < 0) return false;
    const target = ces[idx]!;
    const nextLocked = !target.locked;
    const nextCes = [...ces];
    nextCes[idx] = { ...target, locked: nextLocked };
    const nextSave: PersistentSave = {
      ...save,
      craftEssences: nextCes,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return nextLocked;
  },

  upgradeCraftEssence: (uid, maxSteps = 1) => {
    const { save } = get();
    const ces = save.craftEssences ?? [];
    const idx = ces.findIndex((c) => c.uid === uid);
    if (idx < 0) return { ok: false, newLevel: 1, goldSpent: 0 };
    const target = ces[idx]!;
    if (target.level >= 20) return { ok: false, newLevel: target.level, goldSpent: 0 };

    let curLv = target.level;
    let goldLeft = save.gold;
    let goldSpent = 0;

    for (let i = 0; i < maxSteps && curLv < 20; i++) {
      const cost = getCeUpgradeCost(curLv);
      if (goldLeft < cost) break;
      goldLeft -= cost;
      goldSpent += cost;
      curLv += 1;
    }

    if (curLv === target.level) {
      return { ok: false, newLevel: target.level, goldSpent: 0 };
    }

    const nextCes = [...ces];
    nextCes[idx] = { ...target, level: curLv };
    const nextSave: PersistentSave = {
      ...save,
      gold: goldLeft,
      craftEssences: nextCes,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, newLevel: curLv, goldSpent };
  },

  limitBreakCraftEssence: (targetUid) => {
    const { save } = get();
    const ces = save.craftEssences ?? [];
    const base = ces.find((c) => c.uid === targetUid);
    if (!base || base.limitBreak >= 5) {
      return { ok: false, newLimitBreak: base?.limitBreak ?? 1, consumedCount: 0 };
    }

    const neededLb = 5 - base.limitBreak;
    const fodder = ces
      .filter(
        (c) =>
          c.uid !== targetUid &&
          c.ceId === base.ceId &&
          !c.locked &&
          c.limitBreak < 5,
      )
      .sort((a, b) => {
        const aEq = save.equippedCeUid === a.uid ? 1 : 0;
        const bEq = save.equippedCeUid === b.uid ? 1 : 0;
        if (aEq !== bEq) return aEq - bEq;
        if (a.limitBreak !== b.limitBreak) return a.limitBreak - b.limitBreak;
        return a.level - b.level;
      });
    if (fodder.length === 0) {
      return { ok: false, newLimitBreak: base.limitBreak, consumedCount: 0 };
    }

    let gainedLb = 0;
    let maxLevel = base.level;
    const consumedUids = new Set<string>();
    let wasEquippedConsumed = false;

    for (const f of fodder) {
      if (gainedLb >= neededLb) break;
      consumedUids.add(f.uid);
      gainedLb += f.limitBreak;
      maxLevel = Math.max(maxLevel, f.level);
      if (save.equippedCeUid === f.uid) {
        wasEquippedConsumed = true;
      }
    }

    const newLb = Math.min(5, base.limitBreak + gainedLb) as 1 | 2 | 3 | 4 | 5;
    const nextCes = ces
      .filter((c) => !consumedUids.has(c.uid))
      .map((c) =>
        c.uid === targetUid ? { ...c, limitBreak: newLb, level: maxLevel } : c,
      );

    const nextSave: PersistentSave = {
      ...save,
      craftEssences: nextCes,
      equippedCeUid: wasEquippedConsumed ? targetUid : save.equippedCeUid,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, newLimitBreak: newLb, consumedCount: consumedUids.size };
  },

  // ==========================================================================
  // 万象百科图鉴与任意元素悬浮快检
  // ==========================================================================
  openCodex: (category, entryId = null) => {
    const resolvedEntry = entryId && CODEX_ENTRY_MAP.get(entryId);
    set({
      codexOpen: true,
      codexCategory: resolvedEntry ? resolvedEntry.category : (category ?? get().codexCategory),
      codexSelectedEntryId: entryId,
      quickInspectEntryId: null,
    });
  },

  closeCodex: () => {
    set({ codexOpen: false, codexSelectedEntryId: null });
  },

  setCodexSearchQuery: (query) => {
    set({ codexSearchQuery: query });
  },

  openQuickInspect: (entryId) => {
    if (!CODEX_ENTRY_MAP.has(entryId)) return;
    get().discoverCodexEntries([entryId]);
    set({ quickInspectEntryId: entryId });
  },

  closeQuickInspect: () => {
    set({ quickInspectEntryId: null });
  },

  discoverCodexEntries: (entryIds) => {
    const { save } = get();
    const curSet = new Set(save.discoveredCodexIds ?? []);
    let changed = false;
    for (const id of entryIds) {
      if (CODEX_ENTRY_MAP.has(id) && !curSet.has(id)) {
        curSet.add(id);
        changed = true;
      }
    }
    if (!changed) return;
    const nextSave: PersistentSave = {
      ...save,
      discoveredCodexIds: Array.from(curSet),
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  claimCodexReward: (entryId) => {
    const { save } = get();
    const discovered = save.discoveredCodexIds ?? [];
    const claimed = save.claimedCodexIds ?? [];
    if (!discovered.includes(entryId) || claimed.includes(entryId)) {
      return { ok: false, gems: 0 };
    }
    const nextSave: PersistentSave = {
      ...save,
      gems: save.gems + CODEX_DISCOVERY_GEM_REWARD,
      claimedCodexIds: [...claimed, entryId],
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { ok: true, gems: CODEX_DISCOVERY_GEM_REWARD };
  },

  claimAllCodexRewards: () => {
    const { save } = get();
    const unclaimed = getUnclaimedCodexIds(save);
    if (unclaimed.length === 0) return { count: 0, gems: 0 };
    const totalGems = unclaimed.length * CODEX_DISCOVERY_GEM_REWARD;
    const nextSave: PersistentSave = {
      ...save,
      gems: save.gems + totalGems,
      claimedCodexIds: Array.from(new Set([...(save.claimedCodexIds ?? []), ...unclaimed])),
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
    return { count: unclaimed.length, gems: totalGems };
  },

  // ==========================================================================
  // 设置中心与新手引导偏好
  // ==========================================================================
  openSettings: () => {
    set({ settingsOpen: true });
  },

  closeSettings: () => {
    set({ settingsOpen: false });
  },

  advanceTutorial: (nextStep) => {
    const { save } = get();
    if (save.tutorialStep === 'completed' || save.tutorialStep === nextStep) return;
    const nextSave: PersistentSave = {
      ...save,
      tutorialStep: nextStep,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  skipTutorial: () => {
    const { save } = get();
    if (save.tutorialStep === 'completed') return;
    const nextSave: PersistentSave = {
      ...save,
      tutorialStep: 'completed',
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  replayTutorial: () => {
    const { save, screen } = get();
    const nextSave: PersistentSave = {
      ...save,
      selectedChapter: 1,
      tutorialStep: 'step1_drag_aim',
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave, settingsOpen: false });
    if (screen === 'battle') {
      get().startBattle(1);
    }
  },

  toggleMute: () => {
    const { save } = get();
    const nextMuted = !save.soundMuted;
    soundDirector.setConfig({ muted: nextMuted, haptics: save.hapticsEnabled });
    const nextSave: PersistentSave = {
      ...save,
      soundMuted: nextMuted,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  toggleHaptics: () => {
    const { save } = get();
    const nextHaptics = !save.hapticsEnabled;
    soundDirector.setConfig({ muted: save.soundMuted, haptics: nextHaptics });
    const nextSave: PersistentSave = {
      ...save,
      hapticsEnabled: nextHaptics,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  toggleDamageNumbers: () => {
    const { save } = get();
    const nextShow = !(save.showDamageNumbers ?? true);
    const nextSave: PersistentSave = {
      ...save,
      showDamageNumbers: nextShow,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },

  toggleReducedShake: () => {
    const { save } = get();
    const nextReduced = !save.reducedScreenShake;
    const nextSave: PersistentSave = {
      ...save,
      reducedScreenShake: nextReduced,
    };
    persistSaveToStorage(nextSave);
    set({ save: nextSave });
  },
}));

function lvOrZero(v: number | undefined): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

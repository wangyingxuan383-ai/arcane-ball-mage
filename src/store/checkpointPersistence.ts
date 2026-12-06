import { ALL_PET_IDS, getChapterById } from '../core/catalog';
import type {
  CombatRunState,
  GearSetId,
  MageHeroId,
  PetId,
  RelicGearId,
  SimBall,
  TalentKeystoneId,
} from '../core/contracts';
import {
  ALL_MAGE_IDS,
  ALL_RELIC_GEAR_IDS,
  MAGE_HERO_META,
  TALENT_BRANCH_META,
} from '../core/mageArsenalCatalog';

export const AUTOSAVE_RUN_KEY = 'arcane_ball_mage_autosave_run_v1';

export interface SerializedBall extends Omit<SimBall, 'piercedIds'> {
  piercedIds: string[];
}

export interface SerializedRunState extends Omit<CombatRunState, 'balls'> {
  balls: SerializedBall[];
}

export function loadAutoSavedRun(): CombatRunState | null {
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
      parsed.phase === 'boss_death_climax' ||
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
          clonedGateIds: Array.isArray(b.clonedGateIds) ? [...b.clonedGateIds] : undefined,
          isCloneGateCopy: b.isCloneGateCopy ? true : undefined,
          portalUses:
            typeof b.portalUses === 'number' && Number.isFinite(b.portalUses) && b.portalUses > 0
              ? Math.floor(b.portalUses)
              : undefined,
          portalCooldownMs:
            typeof b.portalCooldownMs === 'number' &&
            Number.isFinite(b.portalCooldownMs) &&
            b.portalCooldownMs > 0
              ? b.portalCooldownMs
              : undefined,
          homingRedirects:
            typeof b.homingRedirects === 'number' &&
            Number.isFinite(b.homingRedirects) &&
            b.homingRedirects > 0
              ? Math.floor(b.homingRedirects)
              : undefined,
          prismHits:
            typeof b.prismHits === 'number' && Number.isFinite(b.prismHits) && b.prismHits > 0
              ? Math.floor(b.prismHits)
              : undefined,
          topReboundPrimed: b.topReboundPrimed ? true : undefined,
          isRelicDragonShot: b.isRelicDragonShot ? true : undefined,
          thunderBracerUsed: b.thunderBracerUsed ? true : undefined,
          hasPropCrit: b.hasPropCrit ? true : undefined,
          hasPhantomCrit: b.hasPhantomCrit ? true : undefined,
          tempFrostEnchant: b.tempFrostEnchant ? true : undefined,
          tempFireEnchant: b.tempFireEnchant ? true : undefined,
          gravityRedirected: b.gravityRedirected ? true : undefined,
        }))
      : [];

    const resolvedMageId: MageHeroId =
      parsed.activeMageId && ALL_MAGE_IDS.includes(parsed.activeMageId)
        ? parsed.activeMageId
        : 'arcane_apprentice';

    const rawSetCounts = parsed.activeSetCounts as Partial<Record<GearSetId, unknown>> | undefined;
    const activeSetCounts: Record<GearSetId, number> = {
      frost_soul:
        typeof rawSetCounts?.frost_soul === 'number' && Number.isFinite(rawSetCounts.frost_soul)
          ? rawSetCounts.frost_soul
          : 0,
      inferno_core:
        typeof rawSetCounts?.inferno_core === 'number' && Number.isFinite(rawSetCounts.inferno_core)
          ? rawSetCounts.inferno_core
          : 0,
      arcane_storm:
        typeof rawSetCounts?.arcane_storm === 'number' && Number.isFinite(rawSetCounts.arcane_storm)
          ? rawSetCounts.arcane_storm
          : 0,
      shadow_stalker:
        typeof rawSetCounts?.shadow_stalker === 'number' &&
        Number.isFinite(rawSetCounts.shadow_stalker)
          ? rawSetCounts.shadow_stalker
          : 0,
    };

    const activeRelicGearIds: RelicGearId[] = Array.isArray(parsed.activeRelicGearIds)
      ? parsed.activeRelicGearIds.filter((id): id is RelicGearId =>
          ALL_RELIC_GEAR_IDS.includes(id as RelicGearId),
        )
      : [];

    const validKeystoneIds = TALENT_BRANCH_META.map((b) => b.keystoneId);
    const activeKeystoneIds: TalentKeystoneId[] = Array.isArray(parsed.activeKeystoneIds)
      ? parsed.activeKeystoneIds.filter((id): id is TalentKeystoneId =>
          validKeystoneIds.includes(id as TalentKeystoneId),
        )
      : [];

    const resolvedActivePetId: PetId | null =
      parsed.activePetId === undefined
        ? 'ice_dragon'
        : parsed.activePetId === null
          ? null
          : ALL_PET_IDS.includes(parsed.activePetId)
            ? parsed.activePetId
            : 'ice_dragon';

    return {
      ...(parsed as SerializedRunState),
      mode: parsed.mode ?? (parsed.chapterId === 0 ? 'endless_tower' : 'campaign'),
      realmId: parsed.realmId ?? chapterCfg.realmId,
      modifierId: parsed.modifierId ?? chapterCfg.modifierId,
      maxWaves: parsed.maxWaves ?? chapterCfg.maxWaves,
      props: Array.isArray(parsed.props)
        ? parsed.props.map((p) => ({
            ...p,
            triggersThisTurn:
              typeof p.triggersThisTurn === 'number' &&
              Number.isFinite(p.triggersThisTurn) &&
              p.triggersThisTurn > 0
                ? Math.floor(p.triggersThisTurn)
                : 0,
          }))
        : [],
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
      activeMageId: resolvedMageId,
      mageStars:
        typeof parsed.mageStars === 'number'
          ? (Math.max(1, Math.min(5, parsed.mageStars)) as 1 | 2 | 3 | 4 | 5)
          : 1,
      activeSetCounts,
      activeRelicGearIds,
      activeKeystoneIds,
      runRelics: Array.isArray(parsed.runRelics) ? parsed.runRelics : [],
      freezeChanceBonus:
        typeof parsed.freezeChanceBonus === 'number' && Number.isFinite(parsed.freezeChanceBonus)
          ? parsed.freezeChanceBonus
          : 0,
      reactionDamageBonus:
        typeof parsed.reactionDamageBonus === 'number' &&
        Number.isFinite(parsed.reactionDamageBonus)
          ? parsed.reactionDamageBonus
          : 0,
      flankDamageBonus:
        typeof parsed.flankDamageBonus === 'number' && Number.isFinite(parsed.flankDamageBonus)
          ? parsed.flankDamageBonus
          : 0,
      bossBreakMultiplier:
        typeof parsed.bossBreakMultiplier === 'number' &&
        Number.isFinite(parsed.bossBreakMultiplier)
          ? parsed.bossBreakMultiplier
          : 1,
      ultChargeMultiplier:
        typeof parsed.ultChargeMultiplier === 'number' &&
        Number.isFinite(parsed.ultChargeMultiplier)
          ? parsed.ultChargeMultiplier
          : 1,
      waveStartShieldRatio:
        typeof parsed.waveStartShieldRatio === 'number' &&
        Number.isFinite(parsed.waveStartShieldRatio)
          ? parsed.waveStartShieldRatio
          : 0,
      launchIntervalMs:
        typeof parsed.launchIntervalMs === 'number' &&
        Number.isFinite(parsed.launchIntervalMs) &&
        parsed.launchIntervalMs > 0
          ? parsed.launchIntervalMs
          : MAGE_HERO_META[resolvedMageId].launchIntervalMs,
      activePetId: resolvedActivePetId,
      petLevel: typeof parsed.petLevel === 'number' ? parsed.petLevel : 1,
      petCastCd: typeof parsed.petCastCd === 'number' ? parsed.petCastCd : 2,
      crystalsCollected:
        typeof parsed.crystalsCollected === 'number' ? parsed.crystalsCollected : 0,
      evadeCharges: typeof parsed.evadeCharges === 'number' ? parsed.evadeCharges : 0,
      overchargeTempLightning: Boolean(parsed.overchargeTempLightning),
      overchargePierceCrit: Boolean(parsed.overchargePierceCrit),
      isFreeUltVolley: Boolean(parsed.isFreeUltVolley),
      isFreeWaveAdvance: Boolean(parsed.isFreeWaveAdvance),
      barrelExplosionsCount:
        typeof parsed.barrelExplosionsCount === 'number' &&
        Number.isFinite(parsed.barrelExplosionsCount)
          ? parsed.barrelExplosionsCount
          : 0,
      arcaneStormTriggeredThisTurn: Boolean(parsed.arcaneStormTriggeredThisTurn),
      chainBloomUsedThisTurn: Boolean(parsed.chainBloomUsedThisTurn),
      aegisRipostePrimed: Boolean(parsed.aegisRipostePrimed),
      killsTowardVampireFang:
        typeof parsed.killsTowardVampireFang === 'number' &&
        Number.isFinite(parsed.killsTowardVampireFang)
          ? parsed.killsTowardVampireFang
          : 0,
      volleyLaunchedCount:
        typeof parsed.volleyLaunchedCount === 'number' &&
        Number.isFinite(parsed.volleyLaunchedCount) &&
        parsed.volleyLaunchedCount >= 0
          ? Math.floor(parsed.volleyLaunchedCount)
          : parsed.phase === 'shooting'
            ? hydratedBalls.filter((b) => !b.isMiniClone).length
            : 0,
      volleyTotalCount:
        typeof parsed.volleyTotalCount === 'number' &&
        Number.isFinite(parsed.volleyTotalCount) &&
        parsed.volleyTotalCount >= 1
          ? Math.floor(parsed.volleyTotalCount)
          : Math.max(
              1,
              (parsed.phase === 'shooting'
                ? hydratedBalls.filter((b) => !b.isMiniClone).length
                : 0) + (Array.isArray(parsed.launchQueue) ? parsed.launchQueue.length : 0),
              parsed.ballDeck.length,
            ),
      volleyHourglassStartIdx:
        typeof parsed.volleyHourglassStartIdx === 'number' &&
        Number.isFinite(parsed.volleyHourglassStartIdx) &&
        parsed.volleyHourglassStartIdx >= 0
          ? Math.floor(parsed.volleyHourglassStartIdx)
          : null,
      userSpeedScale: parsed.userSpeedScale === 2 ? 2 : 1,
      pendingArcaneEvent: parsed.pendingArcaneEvent ?? null,
      lastDamageCause: parsed.lastDamageCause,
      balls: hydratedBalls,
      events: [],
    };
  } catch {
    return null;
  }
}

export function persistAutoSavedRun(run: CombatRunState | null): void {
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
        clonedGateIds: Array.isArray(b.clonedGateIds) ? [...b.clonedGateIds] : undefined,
        isCloneGateCopy: b.isCloneGateCopy ? true : undefined,
        portalUses: typeof b.portalUses === 'number' && b.portalUses > 0 ? b.portalUses : undefined,
        portalCooldownMs:
          typeof b.portalCooldownMs === 'number' && b.portalCooldownMs > 0
            ? b.portalCooldownMs
            : undefined,
        homingRedirects:
          typeof b.homingRedirects === 'number' && b.homingRedirects > 0
            ? b.homingRedirects
            : undefined,
        prismHits: typeof b.prismHits === 'number' && b.prismHits > 0 ? b.prismHits : undefined,
        tempFrostEnchant: b.tempFrostEnchant ? true : undefined,
        tempFireEnchant: b.tempFireEnchant ? true : undefined,
        gravityRedirected: b.gravityRedirected ? true : undefined,
      })),
      events: [],
    };
    window.localStorage.setItem(AUTOSAVE_RUN_KEY, JSON.stringify(serializable));
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

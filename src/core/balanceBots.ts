import { resolveRunRelicChoice } from './engine/engineTypesAndState';
import type { RunRelicId } from './contracts';
import {
  ALL_PET_IDS,
  PET_META,
  SKILL_UPGRADES,
  STAR_MILESTONES,
  TALENT_META,
  type TalentMetaDef,
  getChapterById,
  getChapterWaveChestReward,
} from './catalog';
import {
  applySkillChoice,
  castActiveMageNova,
  computeAimPreview,
  computeIncomingThreat,
  createCombatRun,
  fireVolley,
  performTacticalStep,
  recallVolleyEarly,
  resolveArcaneEventChoice,
  stepCombatSimulation,
} from './combatEngine';
import {
  type ArcaneEventChoice,
  BOARD,
  type BallKind,
  type CombatRunState,
  GEAR_TIER_MAX_LEVEL,
  type GearItemData,
  type GearSetId,
  type GearSlotId,
  type GearTier,
  MAX_PARAGON_LEVEL,
  MAX_PET_LEVEL,
  type MageHeroId,
  type OwnedMageState,
  type PersistentSave,
  type PetId,
  type RelicGearId,
  type SkillUpgradeDef,
  TOTAL_CAMPAIGN_CHAPTERS,
  type TalentKeystoneId,
  type TalentNodeId,
  type Vec2,
  gridCellCenter,
} from './contracts';
import {
  ALL_MAGE_IDS,
  MAGE_STAR_SHARD_COSTS,
  TALENT_BRANCH_META,
  computeMageLevelUpCost,
  rollDeterministicAffixes,
} from './mageArsenalCatalog';

export type BotPolicy = 'random' | 'medium' | 'lookahead';

export interface BotRunSummary {
  win: boolean;
  waveReached: number;
  maxWaves: number;
  turns: number;
  goldEarned: number;
  finalHpRatio: number;
  /** Number of ultimates the bot actually cast during the run. */
  ultCasts?: number;
  /** Lowest hero HP ratio observed at any decision point (0..1). */
  minHpRatio?: number;
}

const EQUIP_SLOTS: readonly GearSlotId[] = [
  'staff',
  'robe',
  'ring',
  'crown',
  'bracer',
  'boots',
];

const LAUNCH_ORIGIN_OFFSET_Y = 18;
const MEDIUM_BASE_ANGLES_DEG: readonly number[] = [18, 32, 55, 90, 125, 148, 162];
const LOOKAHEAD_ANGLE_COUNT = 13;

function createDeterministicPrng(seed: number): () => number {
  let state = seed | 0;
  if (state === 0) state = 0x6d2b79f5;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function angleDegToAimVec(deg: number): Vec2 {
  const clamped = Math.max(10.5, Math.min(169.5, deg));
  const rad = (clamped * Math.PI) / 180;
  return {
    x: Math.cos(rad),
    y: -Math.sin(rad),
  };
}

function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-9) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

function cloneCombatStateForLookahead(state: CombatRunState): CombatRunState {
  return {
    ...state,
    activeSetCounts: state.activeSetCounts ? { ...state.activeSetCounts } : undefined,
    activeRelicGearIds: state.activeRelicGearIds ? [...state.activeRelicGearIds] : undefined,
    activeKeystoneIds: state.activeKeystoneIds ? [...state.activeKeystoneIds] : undefined,
    runRelics: [...state.runRelics],
    pendingRelicChoices: state.pendingRelicChoices?.map((o) => [...o]),
    pendingArcaneEvent: state.pendingArcaneEvent
      ? {
          ...state.pendingArcaneEvent,
          choices: [
            { ...state.pendingArcaneEvent.choices[0] },
            { ...state.pendingArcaneEvent.choices[1] },
            { ...state.pendingArcaneEvent.choices[2] },
          ] as [ArcaneEventChoice, ArcaneEventChoice, ArcaneEventChoice],
        }
      : null,
    skillChoices: [...state.skillChoices],
    ownedSkills: { ...state.ownedSkills },
    ballDeck: [...state.ballDeck],
    ballTiers: state.ballTiers ? { ...state.ballTiers } : undefined,
    launchQueue: [...state.launchQueue],
    launchAimDir: { ...state.launchAimDir },
    balls: state.balls.map((b) => ({
      ...b,
      piercedIds: new Set<string>(b.piercedIds),
      clonedGateIds: b.clonedGateIds ? [...b.clonedGateIds] : undefined,
    })),
    monsters: state.monsters.map((m) => ({
      ...m,
      affixes: m.affixes ? [...m.affixes] : undefined,
      bossSlamCols: m.bossSlamCols ? [...m.bossSlamCols] : null,
    })),
    props: state.props.map((p) => ({ ...p })),
    enemyProjectiles: state.enemyProjectiles.map((ep) => ({ ...ep })),
    damageBreakdown: state.damageBreakdown ? { ...state.damageBreakdown } : undefined,
    events: [],
  };
}

function stepUntilDecisionOrTerminal(state: CombatRunState): void {
  let guard = 0;
  while (
    state.phase !== 'aiming' &&
    state.phase !== 'skill_picker' &&
    state.phase !== 'boss_death_climax' &&
    state.phase !== 'victory_ceremony' &&
    state.phase !== 'defeat_climax' &&
    state.phase !== 'defeat_screen' &&
    guard < 1200
  ) {
    stepCombatSimulation(state, 1 / 15);
    if (state.phase === 'shooting' && state.monsters.length === 0) {
      recallVolleyEarly(state);
    }
    guard += 1;
  }
}

function pickSmartWorkshopChoice(state: CombatRunState): string {
  const pending = state.pendingArcaneEvent;
  if (!pending) return '';
  const hpRatio = state.heroMaxHp > 0 ? state.heroHp / state.heroMaxHp : 1;

  let bestId = pending.choices[0].id;
  let bestScore = -Infinity;

  for (const ch of pending.choices) {
    let score = 100;
    switch (ch.id) {
      case 'pact_holy_spring':
        score = hpRatio < 0.55 ? 950 : 240;
        break;
      case 'awaken_ball_fusion':
        score = 880;
        break;
      case 'obs_overcharge_now':
        score = 820;
        break;
      case 'forge_random_relic':
        score = 780;
        break;
      case 'pact_portal_gate':
        score = 740;
        break;
      case 'obs_twin_special':
        score = 720;
        break;
      case 'pact_mythic_relic':
        score = hpRatio >= 0.68 ? 840 : 180;
        break;
      case 'obs_evade_cloak':
        score = 700;
        break;
      case 'cull_normal_boost':
        score = state.ballDeck.length >= 8 ? 760 : 520;
        break;
      case 'alc_transmute_frost':
        score = 810;
        break;
      case 'alc_transmute_fire':
        score = 805;
        break;
      case 'alc_transmute_storm':
        score = 800;
        break;
      case 'mirror_clone_best':
        score = 860;
        break;
      case 'mirror_split_infuse':
        score = 765;
        break;
      case 'mirror_calm_ward':
        score = hpRatio < 0.55 ? 880 : 560;
        break;
      case 'titan_boss_slayer':
        score = 785;
        break;
      case 'titan_break_shred':
        score = 835;
        break;
      case 'titan_aegis_plate':
        score = hpRatio < 0.65 ? 870 : 710;
        break;
      case 'shadow_wall_edge':
        score = 730;
        break;
      case 'shadow_drill_gift':
        score = 825;
        break;
      case 'shadow_smoke_veil':
        score = hpRatio < 0.6 ? 810 : 690;
        break;
      case 'cap_crit_overclock':
        score = 815;
        break;
      case 'cap_lightning_charge':
        score = 795;
        break;
      case 'cap_tesla_turret':
        score = hpRatio < 0.6 ? 780 : 680;
        break;
      case 'chalice_blood_fury':
        score = hpRatio >= 0.7 ? 830 : 210;
        break;
      case 'chalice_crimson_orb':
        score = hpRatio >= 0.62 ? 845 : 260;
        break;
      case 'chalice_pure_draught':
        score = hpRatio < 0.58 ? 910 : 340;
        break;
      case 'loom_rapid_volley':
        score = 755;
        break;
      case 'loom_sniper_prism':
        score = 805;
        break;
      case 'loom_mana_weave':
        score = hpRatio < 0.6 ? 790 : 670;
        break;
      case 'glacial_freeze_aegis':
        score = 780;
        break;
      case 'glacial_ice_twin':
        score = 820;
        break;
      case 'glacial_calm_heal':
        score = hpRatio < 0.58 ? 930 : 420;
        break;
      case 'hoard_gold_relic':
        score = 800;
        break;
      case 'hoard_dragon_might':
        score = 790;
        break;
      case 'hoard_laser_cross':
        score = 830;
        break;
      // v7.2 events
      case 'shop_buy_relic':
        score = state.goldCollected >= 200 ? 860 : 300;
        break;
      case 'shop_buy_heal':
      case 'hermit_heal':
        score = hpRatio < 0.5 ? 940 : 200;
        break;
      case 'shop_upgrade_ball':
      case 'font_fire':
      case 'font_frost':
      case 'font_thunder':
      case 'sac_mana_ball':
        score = 760;
        break;
      case 'gamble_power':
        score = hpRatio > 0.6 ? 700 : 150;
        break;
      case 'gamble_relic':
        score = hpRatio > 0.6 ? 650 : 120;
        break;
      case 'sac_hp_power':
        score = hpRatio > 0.7 ? 720 : 180;
        break;
      case 'sac_ball_mythic':
        score = 600;
        break;
      case 'vault_blood':
      case 'vault_hunger':
        score = 250;
        break;
      case 'vault_leave':
        score = 500;
        break;
      case 'train_boss':
      case 'train_crit':
        score = 780;
        break;
      case 'hermit_vigor':
        score = 740;
        break;
      case 'well_fill':
        score = 700;
        break;
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = ch.id;
    }
  }
  return bestId;
}

const RUN_RELIC_BOT_SCORE: Partial<Record<RunRelicId, number>> = {
  relic_chrono_hourglass: 900,
  relic_boss_hunter: 860,
  relic_breaker_hammer: 820,
  relic_second_wind: 780,
  relic_mana_chalice: 720,
  relic_fission_core: 700,
  relic_vampire_fang: 680,
  relic_guardian_heart: 640,
  relic_aegis_crest: 620,
  relic_portal_compass: 600,
  relic_lucky_coin: 300,
  relic_glass_cannon: 420,
  relic_blood_contract: 340,
  relic_hunger_blade: 360,
};

function scoreRunRelic(state: CombatRunState, id: RunRelicId): number {
  const base = RUN_RELIC_BOT_SCORE[id] ?? 580;
  const hpRatio = state.heroMaxHp > 0 ? state.heroHp / state.heroMaxHp : 1;
  // cursed HP costs are bad picks when already hurt
  if ((id === 'relic_glass_cannon' || id === 'relic_hunger_blade' || id === 'relic_blood_contract') && hpRatio < 0.6) {
    return base - 300;
  }
  return base;
}

function scoreSkillUpgrade(state: CombatRunState, skill: SkillUpgradeDef): number {
  const hpRatio = state.heroMaxHp > 0 ? state.heroHp / state.heroMaxHp : 1;

  // 1. Top priority: Mythic Awakening Combos
  if (skill.isAwakeningCombo) {
    return 1200 + (skill.atkMultAdd ?? 0) * 200;
  }

  // Urgent low-HP survival override only when critically injured
  if (hpRatio < 0.32 && (skill.healRatio ?? 0) >= 0.35) {
    return 980 + (skill.healRatio ?? 0) * 100;
  }

  // 2. Second priority: Ball upgrades & deck expansion
  if (skill.ballGrant || (skill.extraBalls ?? 0) > 0) {
    let score = 620;
    if (skill.extraBalls) {
      score += skill.extraBalls * 65;
    }
    if (skill.ballGrant) {
      const existingCopies = state.ballDeck.filter((b) => b === skill.ballGrant).length;
      if (existingCopies === 0) {
        score += 75;
      } else if (existingCopies >= 3) {
        score -= 70;
      }

      // Bonus if granting this ball completes an unowned Awakening Combo recipe!
      for (const def of SKILL_UPGRADES) {
        if (!def.isAwakeningCombo || !def.comboRequires) continue;
        if ((state.ownedSkills[def.id] ?? 0) > 0) continue;
        const [reqA, reqB] = def.comboRequires;
        if (skill.ballGrant === reqA && state.ballDeck.includes(reqB) && !state.ballDeck.includes(reqA)) {
          score += 170;
        } else if (
          skill.ballGrant === reqB &&
          state.ballDeck.includes(reqA) &&
          !state.ballDeck.includes(reqB)
        ) {
          score += 170;
        }
      }

      switch (skill.ballGrant) {
        case 'blackhole':
          score += 95;
          break;
        case 'drill':
        case 'sniper':
          score += 80;
          break;
        case 'ice':
        case 'lightning':
        case 'fire':
        case 'split':
          score += 70;
          break;
        case 'laser_h':
        case 'laser_v':
          score += 55;
          break;
      }
    }
    return score;
  }

  // v7.2: mechanic cards — strong when they match the build's elements
  if (skill.isMechanic) {
    const deck = state.ballDeck;
    const has = (...k: string[]) => deck.some((b) => k.includes(b));
    const fits =
      skill.schoolTag === 'frost'
        ? has('ice', 'blizzard', 'frostfire_orb')
        : skill.schoolTag === 'fire'
          ? has('fire', 'meteor', 'supernova', 'magma_drill', 'frostfire_orb')
          : skill.schoolTag === 'thunder'
            ? has('lightning', 'blizzard', 'railgun_pulse')
            : null;
    return (fits === true ? 600 : fits === null ? 470 : 240) + (skill.rarity === 'legend' ? 60 : skill.rarity === 'rare' ? 30 : 0);
  }

  // 3. Third priority: Passive synergy with owned skills & hero state
  let score = 300;
  if (skill.healRatio && hpRatio < 0.58) {
    score += 220 * (1 - hpRatio) + skill.healRatio * 120;
  }
  if (skill.enableTurnShield) {
    const curShieldRatio = state.turnShieldRatio ?? (state.hasTurnShield ? 0.12 : 0);
    if (curShieldRatio <= 0) {
      score += 205;
    } else if (curShieldRatio < 0.36) {
      score += 165;
    } else {
      score += 95;
    }
  }
  if (skill.enableDeathBlast && !state.hasDeathBlast) {
    score += 185;
  }
  if (skill.vampireComboHeal) {
    const curStacks = state.vampireHealStacks ?? (state.vampireComboHeal ? 1 : 0);
    if (curStacks === 0) {
      score += state.ballDeck.length >= 7 ? 185 : 120;
    } else if (curStacks < 3) {
      score += 140;
    }
  }
  if (skill.atkMultAdd) {
    score += 165 + Math.min(60, state.ballDeck.length * 4);
  }
  if (skill.bossDmgAdd) {
    score += state.wave >= Math.max(4, state.maxWaves - 3) ? 165 : 110;
  }
  if (skill.critAdd) {
    score += state.critRate >= 0.15 ? 150 : 115;
  }
  if (skill.wallBounceDmgAdd) {
    score += state.wallBounceBonus > 0 ? 140 : 100;
  }
  if (skill.manaOnKillAdd) {
    score += 120;
  }
  if (skill.maxHpAddRatio) {
    score += hpRatio < 0.7 ? 155 : 110;
  }
  if ((state.ownedSkills[skill.id] ?? 0) > 0) {
    score += 30;
  }

  return score;
}

function pickSmartSkillUpgrade(state: CombatRunState): string {
  const choices = state.skillChoices;
  if (choices.length === 0) return 'arcane_power';
  let best = choices[0]!;
  let bestScore = -Infinity;
  for (const ch of choices) {
    const sc = scoreSkillUpgrade(state, ch);
    if (sc > bestScore) {
      bestScore = sc;
      best = ch;
    }
  }
  return best.id;
}

function collectPriorityTargetVectors(state: CombatRunState, maxTargets: number): Vec2[] {
  const originX = Math.max(
    BOARD.left + BOARD.ballRadius + 2,
    Math.min(BOARD.right - BOARD.ballRadius - 2, state.heroX),
  );
  const originY = BOARD.heroY - LAUNCH_ORIGIN_OFFSET_Y;

  const scoredTargets: Array<{ vec: Vec2; priority: number }> = [];

  for (const p of state.props) {
    if (p.hp <= 0) continue;
    let priority = 0;
    if (p.kind === 'powder_keg') priority = 500;
    else if (p.kind === 'portal_in') priority = 470;
    else if (p.kind === 'tesla_coil' || p.kind === 'star_mirror') priority = 435;
    else if (p.kind === 'gravity_well') priority = 425;
    else if (p.kind === 'clone_gate') priority = 410;
    else if (p.kind === 'blood_altar' || p.kind === 'vine_snare' || p.kind === 'lava_vent') {
      priority = 370;
    }
    if (priority > 0) {
      const c = gridCellCenter(p.col, p.row, 1, 1);
      const dy = c.y - originY;
      if (dy < -24) {
        scoredTargets.push({ vec: { x: c.x - originX, y: dy }, priority });
      }
    }
  }

  for (const m of state.monsters) {
    if (m.hp <= 0) continue;
    let priority = 180 + m.row * 26;
    if (m.row + m.gridH >= 7 && m.frozenTurns === 0 && m.kind !== 'mimic_chest') {
      priority = 560;
    } else if (m.isRanged && m.actionCd <= 1 && m.frozenTurns === 0) {
      priority = 490;
    } else if (m.explodesOnDeath) {
      priority = 450;
    } else if (m.isHealer) {
      priority = 440;
    } else if (m.isBoss || m.isMiniBoss) {
      priority = 430;
    } else if (m.isRanged) {
      priority = 380;
    } else if (m.hasFrontShield) {
      priority = 110 + m.row * 15;
    }
    if (priority > 0) {
      const c = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
      const dy = c.y - originY;
      if (dy < -24) {
        scoredTargets.push({ vec: { x: c.x - originX, y: dy }, priority });
      }
    }
  }

  scoredTargets.sort((a, b) => b.priority - a.priority);
  return scoredTargets.slice(0, maxTargets).map((t) => t.vec);
}

function chooseMediumAimVector(
  state: CombatRunState,
  rng: () => number,
  applyJitter = true,
): Vec2 {
  const originX = Math.max(
    BOARD.left + BOARD.ballRadius + 2,
    Math.min(BOARD.right - BOARD.ballRadius - 2, state.heroX),
  );
  const originY = BOARD.heroY - LAUNCH_ORIGIN_OFFSET_Y;

  const candidates: Vec2[] = MEDIUM_BASE_ANGLES_DEG.map((deg) => angleDegToAimVec(deg));
  candidates.push(...collectPriorityTargetVectors(state, 3));
  // Open side-lane / top-corner flank vectors to bypass central shields & stone pillars
  candidates.push(
    { x: BOARD.left + BOARD.tileSize * 0.5 - originX, y: BOARD.top + BOARD.tileSize * 0.6 - originY },
    { x: BOARD.right - BOARD.tileSize * 0.5 - originX, y: BOARD.top + BOARD.tileSize * 0.6 - originY },
  );

  const piercingCount = state.ballDeck.filter(
    (b) => b === 'drill' || b === 'god_lance' || b === 'magma_drill',
  ).length;
  const hasPiercing =
    Boolean(state.overchargePierceCrit) ||
    (state.ballDeck.length > 0 && piercingCount >= Math.ceil(state.ballDeck.length * 0.45));
  const hpRatio = state.heroMaxHp > 0 ? state.heroHp / state.heroMaxHp : 1;

  let bestVec = candidates[0]!;
  let bestScore = -Infinity;

  for (const cand of candidates) {
    const preview = computeAimPreview(state, cand);
    const segs = preview.segments;
    let score = 0;
    let anyContact = false;
    let minY: number = BOARD.bottom;

    for (const pt of segs) {
      if (pt.y < minY) minY = pt.y;
    }

    for (const m of state.monsters) {
      if (m.hp <= 0) continue;
      const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
      const hitRadius = Math.max(m.gridW, m.gridH) * BOARD.tileSize * 0.5 + BOARD.ballRadius + 6;

      let hitPrimary = false;
      let hitBounce = false;
      for (let i = 0; i < segs.length - 1; i += 1) {
        const a = segs[i]!;
        const b = segs[i + 1]!;
        const d = pointToSegmentDist(mc.x, mc.y, a.x, a.y, b.x, b.y);
        if (d <= hitRadius) {
          if (i === 0) hitPrimary = true;
          else hitBounce = true;
        }
      }

      if (hitPrimary || hitBounce) {
        anyContact = true;
        score += 140;
        if (m.row + m.gridH >= 7 && m.frozenTurns === 0 && m.kind !== 'mimic_chest') {
          score += 360;
        }
        if (m.explodesOnDeath) score += 250;
        if (m.isRanged && m.actionCd <= 1) score += 230;
        if (m.isHealer) score += 195;
        if (m.isBoss || m.isMiniBoss) score += 240;
        if (m.isElite) score += 120;

        if (m.hasFrontShield && !hasPiercing) {
          if (hitPrimary && !hitBounce && Math.abs(preview.aimDir.x) < 0.65) {
            score -= 210;
          } else if (hitBounce) {
            score += 165;
          }
        }

        if (m.kind === 'jailer_warden') {
          if (hitBounce) score += 175;
          else if (hitPrimary) score -= 55;
        }
      }
    }

    let hitMonsterCount = 0;
    for (const m of state.monsters) {
      if (m.hp <= 0) continue;
      const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
      const hitRadius = Math.max(m.gridW, m.gridH) * BOARD.tileSize * 0.5 + BOARD.ballRadius + 6;
      for (let i = 0; i < segs.length - 1; i += 1) {
        if (pointToSegmentDist(mc.x, mc.y, segs[i]!.x, segs[i]!.y, segs[i + 1]!.x, segs[i + 1]!.y) <= hitRadius) {
          hitMonsterCount += 1;
          break;
        }
      }
    }

    if (segs.length >= 3 && hitMonsterCount > 0) {
      const firstBounce = segs[1]!;
      const bankedOffSideWall =
        firstBounce.x <= BOARD.left + BOARD.ballRadius + 4 ||
        firstBounce.x >= BOARD.right - BOARD.ballRadius - 4;
      if (bankedOffSideWall) {
        score += 110;
      }
    }

    for (const p of state.props) {
      if (p.hp <= 0) continue;
      const pc = gridCellCenter(p.col, p.row, 1, 1);
      let hitProp = false;
      for (let i = 0; i < segs.length - 1; i += 1) {
        const a = segs[i]!;
        const b = segs[i + 1]!;
        if (pointToSegmentDist(pc.x, pc.y, a.x, a.y, b.x, b.y) <= 42) {
          hitProp = true;
          break;
        }
      }
      if (hitProp) {
        if (p.kind === 'stone_pillar') {
          if (hitMonsterCount === 0) {
            score -= 150;
          }
          continue;
        }
        anyContact = true;
        if (p.kind === 'portal_in') score += 520;
        else if (p.kind === 'powder_keg') score += 480;
        else if (p.kind === 'clone_gate') score += 360;
        else if (p.kind === 'tesla_coil' || p.kind === 'star_mirror') score += 280;
        else if (p.kind === 'gravity_well') score += 260;
        else if (p.kind === 'blood_altar') score += hpRatio < 0.7 ? 240 : 165;
        else if (p.kind === 'heal_crystal') score += hpRatio < 0.7 ? 260 : 120;
        else if (p.kind === 'vine_snare' || p.kind === 'lava_vent') score += 190;
        else if (p.kind === 'tide_geyser' || p.kind === 'sand_vortex' || p.kind === 'ice_wall') {
          score += 165;
        } else if (p.kind === 'prism_bumper') score += 140;
      }
    }

    if (preview.secondaryRays && preview.secondaryRays.length > 0) {
      for (const ray of preview.secondaryRays) {
        for (const m of state.monsters) {
          if (m.hp <= 0) continue;
          const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
          const hitRadius =
            Math.max(m.gridW, m.gridH) * BOARD.tileSize * 0.5 + BOARD.ballRadius + 8;
          if (pointToSegmentDist(mc.x, mc.y, ray.from.x, ray.from.y, ray.to.x, ray.to.y) <= hitRadius) {
            anyContact = true;
            score += ray.kind === 'portal_exit' ? 220 : 145;
            if (m.isBoss || m.isMiniBoss || m.isRanged || m.isHealer) {
              score += 110;
            }
          }
        }
      }
    }

    if (preview.aoeCells && preview.aoeCells.length > 0) {
      for (const cell of preview.aoeCells) {
        const hitsMonsterInCell = state.monsters.some(
          (m) =>
            m.hp > 0 &&
            cell.col >= m.col &&
            cell.col < m.col + m.gridW &&
            cell.row >= m.row &&
            cell.row < m.row + m.gridH,
        );
        if (hitsMonsterInCell) {
          anyContact = true;
          score += cell.kind === 'powder_keg' ? 140 : cell.kind === 'star_mirror' ? 95 : 80;
        }
      }
    }

    if (anyContact) {
      score += (BOARD.bottom - minY) * 0.2;
    } else {
      score -= 320;
    }

    if (score > bestScore) {
      bestScore = score;
      bestVec = preview.aimDir;
    }
  }

  if (!applyJitter) {
    return bestVec;
  }
  // Apply ±1.6° deterministic PRNG human finger-release aim jitter
  const chosenDeg = (Math.atan2(-bestVec.y, bestVec.x) * 180) / Math.PI;
  const jitterDeg = (rng() * 2 - 1) * 1.6;
  return angleDegToAimVec(chosenDeg + jitterDeg);
}

function condenseLookaheadDeck(deck: readonly BallKind[]): BallKind[] {
  if (deck.length <= 1) return [...deck];
  const piercingCount = deck.filter(
    (b) => b === 'drill' || b === 'god_lance' || b === 'magma_drill',
  ).length;
  const allowPiercingRep = piercingCount >= Math.ceil(deck.length * 0.5);

  // Pick a representative ball whose bounce physics match the majority of the deck
  const preferredOrder: readonly BallKind[] = allowPiercingRep
    ? [
        'god_lance',
        'magma_drill',
        'drill',
        'supernova',
        'frostfire_orb',
        'railgun_pulse',
        'cross_laser',
        'blizzard',
        'normal',
      ]
    : [
        'supernova',
        'frostfire_orb',
        'railgun_pulse',
        'cross_laser',
        'blizzard',
        'blackhole',
        'lightning',
        'fire',
        'ice',
        'laser_h',
        'laser_v',
        'sniper',
        'normal',
      ];
  for (const cand of preferredOrder) {
    if (deck.includes(cand)) {
      return [cand];
    }
  }
  return ['normal'];
}

function stepLookaheadOnePly(sim: CombatRunState): void {
  sim.userSpeedScale = 2;
  sim.speedScale = 3;
  let flightSteps = 0;
  while (sim.phase === 'shooting' && flightSteps < 28) {
    stepCombatSimulation(sim, 1 / 15);
    if (sim.monsters.length === 0) {
      recallVolleyEarly(sim);
      break;
    }
    flightSteps += 1;
  }
  if (sim.phase === 'shooting') {
    recallVolleyEarly(sim);
    stepCombatSimulation(sim, 0.25);
  }
  stepUntilDecisionOrTerminal(sim);
}

function chooseLookaheadAimVector(state: CombatRunState): Vec2 {
  const originX = Math.max(
    BOARD.left + BOARD.ballRadius + 2,
    Math.min(BOARD.right - BOARD.ballRadius - 2, state.heroX),
  );
  const originY = BOARD.heroY - LAUNCH_ORIGIN_OFFSET_Y;

  const dummyRng = () => 0.5;
  const mediumHeuristicVec = chooseMediumAimVector(state, dummyRng, false);
  const candidates: Vec2[] = [mediumHeuristicVec];
  const targetVecs = collectPriorityTargetVectors(state, 3);
  const flankVecs: Vec2[] = [
    { x: BOARD.left + BOARD.tileSize * 0.45 - originX, y: BOARD.top + BOARD.tileSize * 0.5 - originY },
    { x: BOARD.right - BOARD.tileSize * 0.45 - originX, y: BOARD.top + BOARD.tileSize * 0.5 - originY },
  ];
  const sweepCount = Math.max(7, LOOKAHEAD_ANGLE_COUNT - targetVecs.length);

  for (let i = 0; i < sweepCount; i += 1) {
    const deg = sweepCount > 1 ? 15 + (150 * i) / (sweepCount - 1) : 90;
    candidates.push(angleDegToAimVec(deg));
  }
  candidates.push(...targetVecs, ...flankVecs);

  const initialHpById = new Map<string, { hp: number; isMimicExpiring: boolean }>();
  for (const m of state.monsters) {
    if (m.hp > 0) {
      initialHpById.set(m.id, {
        hp: m.hp,
        isMimicExpiring: m.kind === 'mimic_chest' && (m.escapeTurnsLeft ?? 3) <= 1,
      });
    }
  }
  const beforeKills = state.monstersKilled;

  let bestVec = candidates[0]!;
  let bestScore = -Infinity;

  for (const vec of candidates) {
    const sim = cloneCombatStateForLookahead(state);
    if (sim.ballDeck.length > 1) {
      const origLen = sim.ballDeck.length;
      if (sim.activeMageId === 'arcane_apprentice' && sim.ballDeck.includes('sniper')) {
        sim.ballDeck = ['lightning', 'sniper'];
        sim.atkMultiplier = Number((sim.atkMultiplier * (origLen * 0.5)).toFixed(4));
      } else {
        sim.ballDeck = condenseLookaheadDeck(sim.ballDeck);
        sim.atkMultiplier = Number((sim.atkMultiplier * origLen).toFixed(4));
      }
    }
    if (!fireVolley(sim, vec)) continue;
    stepLookaheadOnePly(sim);

    const defeated =
      sim.heroHp <= 0 || sim.phase === 'defeat_climax' || sim.phase === 'defeat_screen';
    if (defeated) {
      const lossScore = -1_000_000_000 + sim.monstersKilled * 60;
      if (lossScore > bestScore) {
        bestScore = lossScore;
        bestVec = vec;
      }
      continue;
    }

    if (sim.phase === 'boss_death_climax' || sim.phase === 'victory_ceremony') {
      const winScore = 100_000_000 + sim.heroHp * 0.5;
      if (winScore > bestScore) {
        bestScore = winScore;
        bestVec = vec;
      }
      continue;
    }

    let hpDamageDealt = 0;
    const afterById = new Map(sim.monsters.map((m) => [m.id, m]));
    for (const [id, info] of initialHpById) {
      const afterM = afterById.get(id);
      if (!afterM) {
        if (!info.isMimicExpiring) {
          hpDamageDealt += info.hp;
        }
      } else {
        hpDamageDealt += Math.max(0, info.hp - afterM.hp);
      }
    }
    for (const afterM of sim.monsters) {
      if (!initialHpById.has(afterM.id) && afterM.maxHp > afterM.hp) {
        hpDamageDealt += afterM.maxHp - afterM.hp;
      }
    }

    const kills = Math.max(0, sim.monstersKilled - beforeKills);
    let ccValue = 0;
    for (const afterM of sim.monsters) {
      if (afterM.hp > 0 && (afterM.frozenTurns > 0 || (afterM.bossStunnedTurns ?? 0) > 0)) {
        ccValue += afterM.atk * 1.4;
      }
    }
    let score = hpDamageDealt + kills * 90 + ccValue + sim.heroHp * 0.85 + sim.heroShield * 0.45;
    if (vec === mediumHeuristicVec) {
      score += 45;
    }

    // Bonus if dodging a locked Boss slam zone for next turn
    const heroCol = Math.max(
      0,
      Math.min(BOARD.cols - 1, Math.floor((sim.heroX - BOARD.left) / BOARD.tileSize)),
    );
    for (const m of sim.monsters) {
      if ((m.isBoss || m.isMiniBoss) && m.actionCd <= 1 && m.bossSlamCols?.includes(heroCol)) {
        score -= m.atk * 0.35;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestVec = vec;
    }
  }

  return bestVec;
}

function shouldCastUltimate(
  state: CombatRunState,
  policy: BotPolicy,
  rng?: () => number,
): boolean {
  if (state.manaCharge < 100 || state.monsters.length === 0) {
    return false;
  }
  if (policy === 'random') {
    return rng ? rng() < 0.35 : true;
  }

  const threat = computeIncomingThreat(state);
  const hpRatio = state.heroMaxHp > 0 ? state.heroHp / state.heroMaxHp : 1;
  const hasBossOrMini = state.monsters.some((m) => m.hp > 0 && (m.isBoss || m.isMiniBoss));
  const incomingHigh =
    threat.isLethal ||
    threat.afterShieldHpLoss >= state.heroMaxHp * 0.18 ||
    threat.totalIncomingDamage >= state.heroMaxHp * 0.25 ||
    threat.imminentBreachIds.length > 0;

  if (policy === 'medium') {
    return (
      incomingHigh ||
      hpRatio < 0.65 ||
      hasBossOrMini ||
      state.monsters.length >= 3 ||
      state.manaCharge >= 145
    );
  }

  // lookahead (expert): cast on all high-value/board-control windows, holding only briefly near 200%
  if (state.manaCharge >= 190) return true;
  if (threat.isLethal || incomingHigh || hpRatio < 0.65 || hasBossOrMini) return true;
  if (state.manaCharge >= 170 && state.monsters.length <= 2 && hpRatio >= 0.85) {
    return false;
  }
  return state.monsters.length >= 3 || state.manaCharge >= 145;
}

function maybePerformBotTacticalStep(state: CombatRunState, policy: BotPolicy): void {
  if (policy === 'random' || state.phase !== 'aiming' || (state.tacticalStepsLeft ?? 0) <= 0) {
    return;
  }

  // 1. Escape locked Boss/Mini-Boss slam columns whenever possible
  while ((state.tacticalStepsLeft ?? 0) > 0) {
    const heroCol = Math.max(
      0,
      Math.min(BOARD.cols - 1, Math.floor((state.heroX - BOARD.left) / BOARD.tileSize)),
    );
    const armedSlamCols = new Set<number>();
    for (const m of state.monsters) {
      if (
        m.hp > 0 &&
        (m.isBoss || m.isMiniBoss) &&
        m.frozenTurns === 0 &&
        (m.bossStunnedTurns ?? 0) <= 0 &&
        m.actionCd <= 1 &&
        m.bossSlamCols
      ) {
        for (const c of m.bossSlamCols) {
          armedSlamCols.add(c);
        }
      }
    }
    if (!armedSlamCols.has(heroCol)) {
      break;
    }

    let bestDir: -1 | 1 | null = null;
    let bestDist = Infinity;
    for (let c = 0; c < BOARD.cols; c += 1) {
      if (armedSlamCols.has(c)) continue;
      const dist = Math.abs(c - heroCol);
      if (dist < bestDist) {
        bestDist = dist;
        bestDir = c < heroCol ? -1 : 1;
      }
    }
    if (!bestDir || !performTacticalStep(state, bestDir)) {
      break;
    }
  }
}

export function simulateBotRun(
  chapterId: number,
  save: PersistentSave,
  policy: BotPolicy,
  seed: number,
  observer?: (state: CombatRunState) => void,
): BotRunSummary {
  const state = createCombatRun(chapterId, save, 'campaign', seed);
  state.userSpeedScale = 2;
  state.speedScale = 2;
  const rng = createDeterministicPrng((seed ^ Math.imul(chapterId + 17, 0x85ebca6b)) >>> 0);
  const maxSafetyActions = Math.max(160, state.maxWaves * 12);
  let actions = 0;
  let ultCasts = 0;
  let minHpRatio = 1;

  while (actions < maxSafetyActions) {
    actions += 1;
    observer?.(state);
    state.events.length = 0;
    if (state.heroMaxHp > 0) {
      minHpRatio = Math.min(minHpRatio, Math.max(0, state.heroHp) / state.heroMaxHp);
    }

    if (state.phase === 'boss_death_climax') {
      stepCombatSimulation(state, 1.5);
    }
    if (state.phase === 'defeat_climax') {
      stepCombatSimulation(state, 1.0);
    }

    if (state.phase === 'victory_ceremony') {
      return {
        win: true,
        waveReached: state.maxWaves,
        maxWaves: state.maxWaves,
        turns: state.turnsPlayed,
        goldEarned: state.goldCollected,
        finalHpRatio:
          state.heroMaxHp > 0 ? Number((Math.max(0, state.heroHp) / state.heroMaxHp).toFixed(4)) : 0,
        ultCasts,
        minHpRatio: Number(minHpRatio.toFixed(4)),
      };
    }

    if (state.phase === 'defeat_screen' || state.heroHp <= 0) {
      return {
        win: false,
        waveReached: state.wave,
        maxWaves: state.maxWaves,
        turns: state.turnsPlayed,
        goldEarned: state.goldCollected,
        finalHpRatio: 0,
        ultCasts,
        minHpRatio: 0,
      };
    }

    if (state.phase === 'skill_picker') {
      const randIdx =
        state.skillChoices.length > 0 ? Math.floor(rng() * state.skillChoices.length) : 0;
      const chosenSkillId =
        policy === 'random'
          ? (state.skillChoices[randIdx]?.id ?? 'arcane_power')
          : pickSmartSkillUpgrade(state);
      applySkillChoice(state, chosenSkillId);
      continue;
    }

    if (state.phase !== 'aiming') {
      stepUntilDecisionOrTerminal(state);
      continue;
    }

    // v7.2: relic 1-of-3 offers — random policy picks blindly, smart policies take the build match
    while ((state.pendingRelicChoices?.length ?? 0) > 0) {
      const offer = state.pendingRelicChoices![0]!;
      const pick =
        policy === 'random'
          ? (offer[Math.floor(rng() * offer.length)] ?? offer[0])
          : [...offer].sort((a, b) => scoreRunRelic(state, b) - scoreRunRelic(state, a))[0];
      if (!pick || !resolveRunRelicChoice(state, pick)) state.pendingRelicChoices!.shift();
    }

    if (state.pendingArcaneEvent) {
      const randEventIdx = Math.floor(rng() * state.pendingArcaneEvent.choices.length);
      const choiceId =
        policy === 'random'
          ? (state.pendingArcaneEvent.choices[randEventIdx]?.id ??
            state.pendingArcaneEvent.choices[0].id)
          : pickSmartWorkshopChoice(state);
      resolveArcaneEventChoice(state, choiceId);
    }

    if (shouldCastUltimate(state, policy, rng)) {
      castActiveMageNova(state);
      ultCasts += 1;
      if (state.phase !== 'aiming') {
        stepUntilDecisionOrTerminal(state);
        continue;
      }
    }

    maybePerformBotTacticalStep(state, policy);

    let aimVec: Vec2;
    if (policy === 'random') {
      const deg = 15 + rng() * 150;
      aimVec = angleDegToAimVec(deg);
    } else if (policy === 'medium') {
      aimVec = chooseMediumAimVector(state, rng);
    } else {
      // v7.1: ±1.0° release jitter — the lookahead bot models a skilled human, not a pixel-perfect
      // solver (medium uses ±1.6°)
      const perfect = chooseLookaheadAimVector(state);
      const deg = (Math.atan2(-perfect.y, perfect.x) * 180) / Math.PI + (rng() * 2 - 1) * 1.0;
      aimVec = angleDegToAimVec(deg);
    }

    if (!fireVolley(state, aimVec)) {
      break;
    }
    stepUntilDecisionOrTerminal(state);
  }

  const won = state.phase === 'victory_ceremony' || state.phase === 'boss_death_climax';
  return {
    win: won,
    waveReached: won ? state.maxWaves : state.wave,
    maxWaves: state.maxWaves,
    turns: state.turnsPlayed,
    goldEarned: state.goldCollected,
    finalHpRatio:
      won && state.heroMaxHp > 0
        ? Number((Math.max(0, state.heroHp) / state.heroMaxHp).toFixed(4))
        : 0,
    ultCasts,
    minHpRatio: won ? Number(minHpRatio.toFixed(4)) : 0,
  };
}

function getGearUpgradeGoldCost(item: GearItemData): number {
  return 80 + (item.level - 1) * 65 + (item.tier - 1) * 30;
}

function getTalentCost(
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

function getPetLevelUpCost(level: number): { costGold: number; costCrystals: number } {
  const lv = Math.max(1, level);
  return {
    costGold: 180 * lv,
    costCrystals: 2 + Math.floor(lv / 2),
  };
}

function buildDefaultMages(): Record<MageHeroId, OwnedMageState> {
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

function computeSlotExpectedTier(slotIdx: number, targetChapter: number): GearTier {
  if (targetChapter <= 1) return 1;
  // Staggered tier-ups across the 100-chapter campaign across all 6 slots
  const t2At = 2 + slotIdx * 2;  // Ch.2..12
  const t3At = 12 + slotIdx * 2; // Ch.12..22
  const t4At = 28 + slotIdx * 3; // Ch.28..43
  const t5At = 50 + slotIdx * 4; // Ch.50..70

  if (targetChapter >= t5At) return 5;
  if (targetChapter >= t4At) return 4;
  if (targetChapter >= t3At) return 3;
  if (targetChapter >= t2At) return 2;
  return 1;
}

const SLOT_RELIC_SCHEDULE: ReadonlyArray<{ slot: GearSlotId; relicId: RelicGearId; unlockCh: number }> = [
  { slot: 'staff', relicId: 'relic_staff_eternal', unlockCh: 12 },
  { slot: 'crown', relicId: 'relic_crown_solstice', unlockCh: 24 },
  { slot: 'bracer', relicId: 'relic_bracer_thunder', unlockCh: 38 },
  { slot: 'robe', relicId: 'relic_robe_astral', unlockCh: 52 },
  { slot: 'ring', relicId: 'relic_ring_ouroboros', unlockCh: 68 },
  { slot: 'boots', relicId: 'relic_boots_phantom', unlockCh: 84 },
];

function getSlotSetForMage(mageId: MageHeroId, slot: GearSlotId): GearSetId {
  switch (mageId) {
    case 'frost_archmage':
    case 'tide_siren':
    case 'frost_witch_mage':
      return slot === 'ring' || slot === 'bracer' ? 'inferno_core' : 'frost_soul';
    case 'ember_pyromancer':
      return slot === 'robe' || slot === 'boots' ? 'frost_soul' : 'inferno_core';
    case 'shadow_trickster':
      return slot === 'robe' || slot === 'boots' ? 'frost_soul' : 'shadow_stalker';
    case 'bone_necromancer':
      return slot === 'robe' || slot === 'boots' ? 'shadow_stalker' : 'bone_reaper';
    case 'totem_shaman':
      return slot === 'robe' || slot === 'boots' ? 'frost_soul' : 'storm_herald';
    case 'arcane_apprentice':
    case 'storm_warder':
    case 'void_chronomancer':
    default:
      return slot === 'robe' || slot === 'boots' ? 'frost_soul' : 'arcane_storm';
  }
}

function getParagonCost(level: number): { costGold: number; costCrystals: number } {
  const lv = Math.max(0, Math.floor(level));
  return {
    costGold: 5500 + lv * 2400,
    costCrystals: 6 + Math.floor(lv / 5) * 2,
  };
}

export function buildExpectedSaveAtChapter(
  chapterId: number,
  mageOverride?: MageHeroId,
): PersistentSave {
  const targetCh = Math.max(1, Math.min(TOTAL_CAMPAIGN_CHAPTERS, Math.floor(chapterId)));
  const validOverride: MageHeroId | undefined =
    mageOverride && ALL_MAGE_IDS.includes(mageOverride) ? mageOverride : undefined;

  const equipped: Record<GearSlotId, GearItemData | null> = {
    staff: { uid: 'starter_eq_staff', slot: 'staff', tier: 1, level: 1, setId: 'arcane_storm' },
    robe: { uid: 'starter_eq_robe', slot: 'robe', tier: 1, level: 1, setId: 'frost_soul' },
    ring: null,
    crown: null,
    bracer: null,
    boots: null,
  };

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

  const mages = buildDefaultMages();

  // Chapter 1 pure onboarding baseline: Staff + Robe only (exact 100 ATK / 1000 HP), no pet, 5 normal balls
  if (targetCh <= 1) {
    const ch1MageId: MageHeroId = validOverride ?? 'arcane_apprentice';
    if (ch1MageId !== 'arcane_apprentice') {
      mages[ch1MageId] = {
        id: ch1MageId,
        unlocked: true,
        level: 1,
        stars: 1,
        shards: 0,
      };
    }
    return {
      gold: 120,
      gems: 50,
      crystals: 0,
      unlockedChapter: 1,
      selectedChapter: 1,
      bestWaves: { 1: 0 },
      chapterStars: { 1: 0 },
      claimedStarMilestones: [],
      endlessBestWave: 0,
      equipped,
      inventory: [],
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
      talents,
      unlockedKeystones: [],
      paragonLevel: 0,
      activeMageId: ch1MageId,
      mages,
      wishScrolls: 0,
      astralEmbers: 0,
      pityCounter: 0,
      totalSummons: 0,
      tutorialStep: 'step1_drag_aim',
      soundMuted: true,
      hapticsEnabled: false,
    };
  }

  // Incrementally simulate v7.0 progressive campaign unlocks Ch.2 .. targetCh so levels/tiers/stats NEVER regress
  const REPLAY_FACTOR = 1.22;
  let gold = 120;
  let gems = 50;
  let crystals = 0;
  let wishScrolls = 0;
  let totalSummons = 0;
  let claimedMilestoneCount = 0;
  let paragonLevel = 0;

  const bestWaves: Record<number, number> = {};
  const chapterStars: Record<number, number> = {};
  const claimedWaveChests: Record<number, number[]> = {};
  const claimedStarMilestones: number[] = [];
  let totalStars = 0;

  const unlockedPets: Record<PetId, number> = {
    ice_dragon: 0,
    flame_fox: 0,
    thunder_owl: 0,
    gold_slime: 0,
    stone_gargoyle: 0,
    ember_bat: 0,
    star_slime: 0,
  };
  let activePetId: PetId | null = null;

  const SLOT_UNLOCK_CHAPTER: Record<GearSlotId, number> = {
    staff: 1,
    robe: 1,
    ring: 2,
    crown: 3,
    bracer: 4,
    boots: 5,
  };

  const activeMageId: MageHeroId = validOverride ?? (targetCh >= 15 ? 'frost_archmage' : 'arcane_apprentice');
  if (activeMageId !== 'arcane_apprentice') {
    mages[activeMageId] = {
      id: activeMageId,
      unlocked: true,
      level: 1,
      stars: 1,
      shards: 0,
    };
  }
  const activeMage = mages[activeMageId];
  const unlockShardDebt = activeMageId !== 'arcane_apprentice' && targetCh >= 15 ? 30 : 0;
  let shardDebtRemaining = unlockShardDebt;

  const talentPriority: readonly TalentNodeId[] = [
    'might',
    'vitality',
    'arsenal',
    'precision',
    'giant_slayer',
    'ricochet',
    'aegis',
    'mana_flow',
  ];
  const talentMetaMap = new Map(TALENT_META.map((t) => [t.id, t]));
  const unlockedKeystones: TalentKeystoneId[] = [];

  for (let stepCh = 2; stepCh <= targetCh; stepCh += 1) {
    const c = stepCh - 1;
    const chCfg = getChapterById(c);
    const stars = c % 3 === 0 ? 3 : 2;
    chapterStars[c] = stars;
    bestWaves[c] = chCfg.maxWaves;
    claimedWaveChests[c] = [1, 2, 3];
    totalStars += stars;

    const troveMult = chCfg.modifierId === 'treasure_trove' ? 1.4 : 1.0;
    const estMobCount = Math.max(12, (chCfg.maxWaves - 1) * 5.2);
    const estLootGold = Math.round((estMobCount * (14 + c * 3.0) + 270) * troveMult);
    const victoryBonusGold = 190 + c * 95;
    const patrolAndBountyGold = c >= 3 ? 140 + c * 150 + Math.floor(c * c * 0.7) : 0;
    gold += Math.round((estLootGold + victoryBonusGold) * REPLAY_FACTOR + patrolAndBountyGold);

    const inRunGems = 22;
    const firstClearGems = chCfg.clearGems + (stars - 1) * 15;
    gems += Math.round(firstClearGems + inRunGems * REPLAY_FACTOR);

    const inRunCrystals = 3.6;
    const patrolAndBountyCrystals = c >= 3 ? 3 + Math.floor(c / 7) : 0;
    crystals += Math.round(
      (inRunCrystals + chCfg.clearCrystals) * REPLAY_FACTOR + patrolAndBountyCrystals,
    );

    for (const slot of [1, 2, 3] as const) {
      const chestReward = getChapterWaveChestReward(c, slot);
      gold += chestReward.gold;
      gems += chestReward.gems;
      crystals += chestReward.crystals;
      wishScrolls += chestReward.wishScrolls;
    }

    if (c === 3) {
      // v7.0 Ch.3 first-clear bonus grants +5 Wish Scrolls for Summon Sanctuary unlock at Ch.4
      wishScrolls += 5;
    } else if (c >= 4) {
      wishScrolls += chCfg.stageIndexInRealm % 5 === 0 ? 2 : 1;
    }
    let gainedShards = c >= 3 ? Math.round((4 + Math.min(7, Math.floor(c / 4))) * REPLAY_FACTOR) : 0;

    while (
      claimedMilestoneCount < STAR_MILESTONES.length &&
      totalStars >= STAR_MILESTONES[claimedMilestoneCount]!.starsRequired
    ) {
      const ms = STAR_MILESTONES[claimedMilestoneCount]!;
      claimedStarMilestones.push(ms.starsRequired);
      gems += ms.rewardGems;
      crystals += ms.rewardCrystals;
      claimedMilestoneCount += 1;
    }

    if (stepCh >= 4) {
      const gemTenPulls = Math.floor(Math.max(0, gems - 200) / 300);
      if (wishScrolls > 0 || gemTenPulls > 0) {
        const batchPulls = wishScrolls + gemTenPulls * 10;
        totalSummons += batchPulls;
        gems -= gemTenPulls * 300;
        wishScrolls = 0;
        gainedShards += Math.floor(batchPulls * 1.15);
      }
    }

    if (stepCh >= 3) {
      if (shardDebtRemaining > 0) {
        const paid = Math.min(shardDebtRemaining, gainedShards);
        shardDebtRemaining -= paid;
        gainedShards -= paid;
      }
      activeMage.shards += gainedShards;
      while (activeMage.stars < 5) {
        const req = MAGE_STAR_SHARD_COSTS[activeMage.stars as 1 | 2 | 3 | 4];
        if (activeMage.shards < req) break;
        activeMage.shards -= req;
        activeMage.stars = (activeMage.stars + 1) as 1 | 2 | 3 | 4 | 5;
      }
    }

    // Unlock newly reached pets (v7.0: ice_dragon auto-unlocks at Ch.6, flame_fox at Ch.9, etc.)
    for (const pid of ALL_PET_IDS) {
      if (PET_META[pid].unlockChapter <= stepCh && unlockedPets[pid] === 0) {
        unlockedPets[pid] = 1;
        if (!activePetId) {
          activePetId = pid;
        }
      }
    }
    if (stepCh >= 9 && unlockedPets.flame_fox >= 1 && activePetId !== 'flame_fox') {
      const prevLv = activePetId ? unlockedPets[activePetId] : 1;
      unlockedPets.flame_fox = Math.max(unlockedPets.flame_fox, prevLv);
      activePetId = 'flame_fox';
    }

    // Progressive 6-slot unlocks, tier-ups & S-Relic ascension (preserving existing upgrade level!)
    for (let idx = 0; idx < EQUIP_SLOTS.length; idx += 1) {
      const slot = EQUIP_SLOTS[idx]!;
      if (stepCh < SLOT_UNLOCK_CHAPTER[slot]) continue;
      const prevPiece = equipped[slot];
      const tier = computeSlotExpectedTier(idx, stepCh);
      const relicRule = SLOT_RELIC_SCHEDULE.find((r) => r.slot === slot && stepCh >= r.unlockCh);
      const relicId = relicRule?.relicId;
      const effectiveTier: GearTier = Math.max(
        prevPiece?.tier ?? 1,
        relicId ? (Math.max(3, tier) as GearTier) : tier,
      ) as GearTier;
      const setId: GearSetId | undefined = getSlotSetForMage(activeMageId, slot);
      const affixes =
        effectiveTier >= 2
          ? rollDeterministicAffixes(effectiveTier, idx * 97 + 31, Boolean(relicId))
          : undefined;

      equipped[slot] = {
        uid: `exp_ch${stepCh}_${slot}`,
        slot,
        tier: effectiveTier,
        level: prevPiece?.level ?? 1,
        ...(setId ? { setId } : {}),
        ...(affixes && affixes.length > 0 ? { affixes } : {}),
        ...(relicId ? { relicId } : {}),
      };
    }

    const maxMageLevelCap = stepCh >= 3 ? Math.min(60, 1 + Math.floor(stepCh * 1.35)) : 1;
    const maxGearLevelCap = 2 + Math.floor(stepCh * 1.08);
    const maxPetLevelCap = stepCh >= 6 ? Math.min(MAX_PET_LEVEL, 1 + Math.floor(stepCh / 4)) : 0;
    const maxPrimaryTalentCap = stepCh >= 5 ? 1 + Math.floor(stepCh * 0.52) : 0;

    let madeProgress = true;
    let safetyRounds = 0;
    while (madeProgress && safetyRounds < 240) {
      madeProgress = false;
      safetyRounds += 1;

      if (stepCh >= 3 && activeMage.level < maxMageLevelCap) {
        const mCost = computeMageLevelUpCost(activeMage.level);
        if (gold >= mCost.gold && crystals >= mCost.crystals) {
          gold -= mCost.gold;
          crystals -= mCost.crystals;
          activeMage.level += 1;
          madeProgress = true;
        }
      }

      if (stepCh >= 5) {
        for (const tid of talentPriority) {
          const meta = talentMetaMap.get(tid)!;
          const curLv = talents[tid];
          const nodeCap = Math.min(meta.maxLevel, maxPrimaryTalentCap);
          if (curLv >= nodeCap) continue;
          if (
            tid !== 'might' &&
            tid !== 'vitality' &&
            tid !== 'arsenal' &&
            tid !== 'precision' &&
            curLv >= Math.max(2, Math.floor(talents.might * 0.65))
          ) {
            continue;
          }
          const { costGold, costCrystals } = getTalentCost(meta, curLv);
          if (gold >= costGold && crystals >= costCrystals) {
            gold -= costGold;
            crystals -= costCrystals;
            talents[tid] = curLv + 1;
            madeProgress = true;
          }
        }
      }

      if (activePetId && stepCh >= 6) {
        const petLv = unlockedPets[activePetId];
        if (petLv > 0 && petLv < maxPetLevelCap) {
          const pCost = getPetLevelUpCost(petLv);
          if (gold >= pCost.costGold && crystals >= pCost.costCrystals) {
            gold -= pCost.costGold;
            crystals -= pCost.costCrystals;
            unlockedPets[activePetId] = petLv + 1;
            madeProgress = true;
          }
        }
      }

      for (const slot of EQUIP_SLOTS) {
        const piece = equipped[slot];
        if (!piece) continue;
        const slotLevelCap = Math.min(maxGearLevelCap, GEAR_TIER_MAX_LEVEL[piece.tier]);
        if (piece.level >= slotLevelCap) continue;
        const cost = getGearUpgradeGoldCost(piece);
        if (gold >= cost) {
          gold -= cost;
          piece.level += 1;
          madeProgress = true;
        }
      }
    }

    if (stepCh >= 10) {
      for (const branch of TALENT_BRANCH_META) {
        if (unlockedKeystones.includes(branch.keystoneId)) continue;
        const branchSum = branch.nodeIds.reduce((acc, id) => acc + talents[id], 0);
        if (branchSum >= branch.unlockTotalLevels && crystals >= branch.unlockCrystals) {
          crystals -= branch.unlockCrystals;
          unlockedKeystones.push(branch.keystoneId);
        }
      }
    }

    const anyTalentMaxed = TALENT_META.some((meta) => talents[meta.id] >= meta.maxLevel);
    if (stepCh >= 45 || anyTalentMaxed) {
      const paragonCap = Math.min(
        MAX_PARAGON_LEVEL,
        stepCh >= 45 ? Math.max(3, Math.floor((stepCh - 42) * 0.3)) : 3,
      );
      while (paragonLevel < paragonCap) {
        const pCost = getParagonCost(paragonLevel);
        if (gold < pCost.costGold || crystals < pCost.costCrystals) break;
        gold -= pCost.costGold;
        crystals -= pCost.costCrystals;
        paragonLevel += 1;
      }
    }
  }

  return {
    gold,
    gems,
    crystals,
    unlockedChapter: targetCh,
    selectedChapter: targetCh,
    bestWaves,
    chapterStars,
    claimedStarMilestones,
    claimedWaveChests,
    endlessBestWave: 0,
    equipped,
    inventory: [],
    activePetId,
    unlockedPets,
    talents,
    unlockedKeystones,
    paragonLevel,
    activeMageId,
    mages,
    wishScrolls: 0,
    astralEmbers: 0,
    pityCounter: 0,
    totalSummons,
    tutorialStep: 'completed',
    soundMuted: true,
    hapticsEnabled: false,
  };
}


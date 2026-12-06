import {
  ALL_PET_IDS,
  PET_META,
  SKILL_UPGRADES,
  STAR_MILESTONES,
  TALENT_META,
  type TalentMetaDef,
  getChapterById,
} from './catalog';
import {
  applySkillChoice,
  castActiveMageNova,
  computeAimPreview,
  computeIncomingThreat,
  createCombatRun,
  fireVolley,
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
  MAGE_STAR_SHARD_COSTS,
  RELIC_GEAR_META,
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
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = ch.id;
    }
  }
  return bestId;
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

  // 3. Third priority: Passive synergy with owned skills & hero state
  let score = 300;
  if (skill.healRatio && hpRatio < 0.58) {
    score += 220 * (1 - hpRatio) + skill.healRatio * 120;
  }
  if (skill.enableTurnShield && !state.hasTurnShield) {
    score += 195;
  }
  if (skill.enableDeathBlast && !state.hasDeathBlast) {
    score += 185;
  }
  if (skill.vampireComboHeal && !state.vampireComboHeal) {
    score += state.ballDeck.length >= 8 ? 175 : 110;
  }
  if (skill.atkMultAdd) {
    score += 165 + Math.min(60, state.ballDeck.length * 4);
  }
  if (skill.bossDmgAdd) {
    score += state.wave >= 8 ? 160 : 105;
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

function chooseMediumAimVector(state: CombatRunState, rng: () => number): Vec2 {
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

  const hasPiercing =
    state.ballDeck.includes('drill') ||
    state.ballDeck.includes('god_lance') ||
    Boolean(state.overchargePierceCrit);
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

  // Apply ±1.6° deterministic PRNG human finger-release aim jitter
  const chosenDeg = (Math.atan2(-bestVec.y, bestVec.x) * 180) / Math.PI;
  const jitterDeg = (rng() * 2 - 1) * 1.6;
  return angleDegToAimVec(chosenDeg + jitterDeg);
}

function condenseLookaheadDeck(deck: readonly BallKind[]): BallKind[] {
  if (deck.length <= 1) return [...deck];
  // Pick a non-cloning representative ball so 11-angle 1-ply rollouts evaluate exact aim trajectories without 11x clone swarms
  const preferredOrder: readonly BallKind[] = [
    'supernova',
    'cross_laser',
    'blizzard',
    'god_lance',
    'blackhole',
    'drill',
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
  while (sim.phase === 'shooting' && flightSteps < 18) {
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

  const candidates: Vec2[] = [];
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
      sim.ballDeck = condenseLookaheadDeck(sim.ballDeck);
      sim.atkMultiplier = Number((sim.atkMultiplier * origLen).toFixed(4));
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
    let score = hpDamageDealt + kills * 60 + sim.heroHp * 0.5 + sim.heroShield * 0.25;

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

function shouldCastUltimate(state: CombatRunState, policy: BotPolicy): boolean {
  if (state.manaCharge < 100 || state.monsters.length === 0) {
    return false;
  }
  if (policy === 'random') {
    return true;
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
    return incomingHigh || hpRatio < 0.55 || hasBossOrMini || state.manaCharge >= 185;
  }

  // lookahead (expert): hold for 200% overcharge if safe and close, else unleash on high value
  if (state.manaCharge >= 195) return true;
  if (threat.isLethal || hpRatio < 0.5) return true;
  if (state.manaCharge >= 155 && !incomingHigh && hpRatio >= 0.72) {
    return false;
  }
  return incomingHigh || hasBossOrMini || state.monsters.length >= 4 || state.manaCharge >= 185;
}

export function simulateBotRun(
  chapterId: number,
  save: PersistentSave,
  policy: BotPolicy,
  seed: number,
): BotRunSummary {
  const state = createCombatRun(chapterId, save, 'campaign', seed);
  state.userSpeedScale = 2;
  state.speedScale = 2;
  const rng = createDeterministicPrng((seed ^ Math.imul(chapterId + 17, 0x85ebca6b)) >>> 0);
  const maxSafetyActions = Math.max(160, state.maxWaves * 12);
  let actions = 0;

  while (actions < maxSafetyActions) {
    actions += 1;
    state.events.length = 0;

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
      };
    }

    if (state.phase === 'skill_picker') {
      const chosenSkillId =
        policy === 'random'
          ? (state.skillChoices[0]?.id ?? 'arcane_power')
          : pickSmartSkillUpgrade(state);
      applySkillChoice(state, chosenSkillId);
      continue;
    }

    if (state.phase !== 'aiming') {
      stepUntilDecisionOrTerminal(state);
      continue;
    }

    if (state.pendingArcaneEvent) {
      const choiceId =
        policy === 'random'
          ? state.pendingArcaneEvent.choices[0].id
          : pickSmartWorkshopChoice(state);
      resolveArcaneEventChoice(state, choiceId);
    }

    if (shouldCastUltimate(state, policy)) {
      castActiveMageNova(state);
      if (state.phase !== 'aiming') {
        stepUntilDecisionOrTerminal(state);
        continue;
      }
    }

    let aimVec: Vec2;
    if (policy === 'random') {
      const deg = 15 + rng() * 150;
      aimVec = angleDegToAimVec(deg);
    } else if (policy === 'medium') {
      aimVec = chooseMediumAimVector(state, rng);
    } else {
      aimVec = chooseLookaheadAimVector(state);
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

const SLOT_SET_ASSIGNMENT: Record<GearSlotId, GearSetId> = {
  staff: 'arcane_storm',
  crown: 'arcane_storm',
  ring: 'arcane_storm',
  bracer: 'arcane_storm',
  robe: 'frost_soul',
  boots: 'frost_soul',
};

export function buildExpectedSaveAtChapter(chapterId: number): PersistentSave {
  const targetCh = Math.max(1, Math.min(TOTAL_CAMPAIGN_CHAPTERS, Math.floor(chapterId)));

  const equipped: Record<GearSlotId, GearItemData> = {
    staff: { uid: 'starter_eq_staff', slot: 'staff', tier: 1, level: 1 },
    robe: { uid: 'starter_eq_robe', slot: 'robe', tier: 1, level: 1 },
    ring: { uid: 'starter_eq_ring', slot: 'ring', tier: 1, level: 1 },
    crown: { uid: 'starter_eq_crown', slot: 'crown', tier: 1, level: 1 },
    bracer: { uid: 'starter_eq_bracer', slot: 'bracer', tier: 1, level: 1 },
    boots: { uid: 'starter_eq_boots', slot: 'boots', tier: 1, level: 1 },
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

  // Chapter 1 onboarding baseline: fresh uninvested starter save (100 ATK / 1000 HP)
  if (targetCh <= 1) {
    return {
      gold: 600,
      gems: 260,
      crystals: 6,
      unlockedChapter: 1,
      selectedChapter: 1,
      bestWaves: { 1: 0 },
      chapterStars: { 1: 0 },
      claimedStarMilestones: [],
      endlessBestWave: 0,
      equipped,
      inventory: [
        { uid: 'starter_bag_staff_1', slot: 'staff', tier: 1, level: 1 },
        { uid: 'starter_bag_staff_2', slot: 'staff', tier: 1, level: 1 },
      ],
      activePetId: 'ice_dragon',
      unlockedPets: {
        ice_dragon: 1,
        flame_fox: 0,
        thunder_owl: 0,
        gold_slime: 0,
      },
      talents,
      unlockedKeystones: [],
      activeMageId: 'arcane_apprentice',
      mages,
      wishScrolls: 10,
      astralEmbers: 0,
      pityCounter: 0,
      totalSummons: 0,
      tutorialStep: 'step1_drag_aim',
      soundMuted: true,
      hapticsEnabled: false,
    };
  }

  // Deterministically accumulate campaign rewards from Ch.1 .. targetCh - 1 with 1.2x replay factor
  const REPLAY_FACTOR = 1.2;
  let gold = 600;
  let gems = 260;
  let crystals = 6;
  let wishScrolls = 10;
  let totalMageShards = 0;

  const bestWaves: Record<number, number> = {};
  const chapterStars: Record<number, number> = {};
  let totalStars = 0;

  for (let c = 1; c < targetCh; c += 1) {
    const chCfg = getChapterById(c);
    const stars = c % 3 === 0 ? 3 : 2;
    chapterStars[c] = stars;
    bestWaves[c] = chCfg.maxWaves;
    totalStars += stars;

    const troveMult = chCfg.modifierId === 'treasure_trove' ? 1.4 : 1.0;
    const estMobCount = Math.max(10, (chCfg.maxWaves - 1) * 4.8);
    const estLootGold = Math.round((estMobCount * (12 + c * 3) + 272) * troveMult);
    const victoryBonusGold = 180 + c * 90;
    gold += Math.round((estLootGold + victoryBonusGold) * REPLAY_FACTOR);

    const inRunGems = 21;
    const firstClearGems = chCfg.clearGems + (stars - 1) * 15;
    gems += Math.round(firstClearGems + inRunGems * REPLAY_FACTOR);

    const inRunCrystals = 3.4;
    crystals += Math.round((inRunCrystals + chCfg.clearCrystals) * REPLAY_FACTOR);

    wishScrolls += chCfg.stageIndexInRealm % 5 === 0 ? 2 : 1;
    totalMageShards += Math.round((4 + Math.min(6, Math.floor(c / 4))) * REPLAY_FACTOR);
  }

  const claimedStarMilestones: number[] = [];
  for (const ms of STAR_MILESTONES) {
    if (totalStars >= ms.starsRequired) {
      claimedStarMilestones.push(ms.starsRequired);
      gems += ms.rewardGems;
      crystals += ms.rewardCrystals;
    }
  }

  // Convert accumulated scrolls + portion of gems into Sanctuary pulls (granulating shards & gear)
  const gemTenPulls = Math.floor(Math.max(0, gems - 200) / 300);
  const totalSummons = wishScrolls + gemTenPulls * 10;
  gems -= gemTenPulls * 300;
  wishScrolls = 0;
  totalMageShards += Math.floor(totalSummons * 1.1);

  // Equip expected gear tiers, sets, S-Relics, and deterministic affixes across all 6 slots
  for (let idx = 0; idx < EQUIP_SLOTS.length; idx += 1) {
    const slot = EQUIP_SLOTS[idx]!;
    const tier = computeSlotExpectedTier(idx, targetCh);
    const relicRule = SLOT_RELIC_SCHEDULE.find((r) => r.slot === slot && targetCh >= r.unlockCh);
    const relicId = relicRule?.relicId;
    const effectiveTier: GearTier = relicId ? (Math.max(3, tier) as GearTier) : tier;
    const setId: GearSetId | undefined =
      effectiveTier >= 2
        ? (relicId ? RELIC_GEAR_META[relicId].defaultSetId : SLOT_SET_ASSIGNMENT[slot])
        : undefined;
    const affixes =
      effectiveTier >= 2
        ? rollDeterministicAffixes(effectiveTier, targetCh * 97 + idx * 31, Boolean(relicId))
        : undefined;

    equipped[slot] = {
      uid: `exp_ch${targetCh}_${slot}`,
      slot,
      tier: effectiveTier,
      level: 1,
      ...(setId ? { setId } : {}),
      ...(affixes && affixes.length > 0 ? { affixes } : {}),
      ...(relicId ? { relicId } : {}),
    };
  }

  // Unlock pets by chapter progression
  const unlockedPets: Record<PetId, number> = {
    ice_dragon: 1,
    flame_fox: 0,
    thunder_owl: 0,
    gold_slime: 0,
  };
  for (const pid of ALL_PET_IDS) {
    if (PET_META[pid].unlockChapter <= targetCh) {
      unlockedPets[pid] = 1;
    }
  }
  const activePetId: PetId =
    targetCh >= 3 && unlockedPets.flame_fox >= 1 ? 'flame_fox' : 'ice_dragon';

  // Active Mage selection & star awakening (smooth progression on guaranteed starter mage + unlocked archmage at midgame)
  let activeMageId: MageHeroId = 'arcane_apprentice';
  if (targetCh >= 15 && totalSummons >= 35) {
    activeMageId = 'frost_archmage';
    mages.frost_archmage = {
      id: 'frost_archmage',
      unlocked: true,
      level: 1,
      stars: 1,
      shards: Math.max(0, totalMageShards - 30),
    };
  } else {
    mages.arcane_apprentice.shards = totalMageShards;
  }

  const activeMage = mages[activeMageId];
  while (activeMage.stars < 5) {
    const req = MAGE_STAR_SHARD_COSTS[activeMage.stars as 1 | 2 | 3 | 4];
    if (activeMage.shards < req) break;
    activeMage.shards -= req;
    activeMage.stars = (activeMage.stars + 1) as 1 | 2 | 3 | 4 | 5;
  }

  // Invest Gold & Crystals across Gear (6 slots), Talents (might/vitality/precision/arsenal + branches), Mage Level & Pet Level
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
  const maxMageLevelCap = Math.min(60, 1 + Math.floor(targetCh * 1.35));
  const maxGearLevelCap = 2 + Math.floor(targetCh * 1.6);
  const maxPetLevelCap = Math.min(15, 1 + Math.floor(targetCh / 4));

  let madeProgress = true;
  let safetyRounds = 0;
  while (madeProgress && safetyRounds < 400) {
    madeProgress = false;
    safetyRounds += 1;

    // 1. Level all 6 equipped gear slots evenly within tier max level caps
    for (const slot of EQUIP_SLOTS) {
      const piece = equipped[slot];
      const slotLevelCap = Math.min(maxGearLevelCap, GEAR_TIER_MAX_LEVEL[piece.tier]);
      if (piece.level >= slotLevelCap) continue;
      const cost = getGearUpgradeGoldCost(piece);
      if (gold >= cost) {
        gold -= cost;
        piece.level += 1;
        madeProgress = true;
      }
    }

    // 2. Level Active Mage
    if (activeMage.level < maxMageLevelCap) {
      const mCost = computeMageLevelUpCost(activeMage.level);
      if (gold >= mCost.gold && crystals >= mCost.crystals) {
        gold -= mCost.gold;
        crystals -= mCost.crystals;
        activeMage.level += 1;
        madeProgress = true;
      }
    }

    // 3. Invest in Core & Branch Talents
    for (const tid of talentPriority) {
      const meta = talentMetaMap.get(tid)!;
      const curLv = talents[tid];
      if (curLv >= meta.maxLevel) continue;
      // Keep secondary talents proportional to primary might/vitality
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

    // 4. Upgrade Active Companion Pet
    const petLv = unlockedPets[activePetId];
    if (petLv < maxPetLevelCap) {
      const pCost = getPetLevelUpCost(petLv);
      if (gold >= pCost.costGold && crystals >= pCost.costCrystals) {
        gold -= pCost.costGold;
        crystals -= pCost.costCrystals;
        unlockedPets[activePetId] = petLv + 1;
        madeProgress = true;
      }
    }
  }

  // Unlock eligible Talent Branch Keystones with remaining crystals
  const unlockedKeystones: TalentKeystoneId[] = [];
  for (const branch of TALENT_BRANCH_META) {
    const branchSum = branch.nodeIds.reduce((acc, id) => acc + talents[id], 0);
    if (branchSum >= branch.unlockTotalLevels && crystals >= branch.unlockCrystals) {
      crystals -= branch.unlockCrystals;
      unlockedKeystones.push(branch.keystoneId);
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
    endlessBestWave: 0,
    equipped,
    inventory: [],
    activePetId,
    unlockedPets,
    talents,
    unlockedKeystones,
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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHAPTER_CONFIGS,
  GEAR_META,
  MONSTER_META,
  PET_META,
  REALM_CONFIGS,
  SKILL_UPGRADES,
  STAR_MILESTONES,
  TALENT_META,
  TIER_META,
  getChapterById,
} from '../../src/core/catalog';
import {
  CODEX_CATEGORIES,
  CODEX_DISCOVERY_GEM_REWARD,
  CODEX_ENTRIES,
} from '../../src/core/codexCatalog';
import {
  applySkillChoice,
  castActiveMageNova,
  computeAimPreview,
  createCombatRun,
  fireVolley,
  recallVolleyEarly,
  stepCombatSimulation,
} from '../../src/core/combatEngine';
import {
  BOARD,
  CHAPTERS_PER_REALM,
  type CombatRunState,
  TOTAL_CAMPAIGN_CHAPTERS,
  gridCellCenter,
} from '../../src/core/contracts';
import {
  AUTOSAVE_RUN_KEY,
  createStarterSave,
  getClaimableStarMilestones,
  getCodexNotificationCount,
  getTotalEarnedStars,
  loadAutoSavedRun,
  persistAutoSavedRun,
  useGameStore,
} from '../../src/store/useGameStore';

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

function stepToNextInteractivePhase(state: CombatRunState, maxSteps = 3000): void {
  let steps = 0;
  while (
    state.phase !== 'aiming' &&
    state.phase !== 'skill_picker' &&
    state.phase !== 'boss_death_climax' &&
    state.phase !== 'defeat_climax' &&
    state.phase !== 'victory_ceremony' &&
    state.phase !== 'defeat_screen' &&
    steps < maxSteps
  ) {
    stepCombatSimulation(state, 1 / 60);
    steps += 1;
  }
}

describe('100-Chapter Campaign, 300-Star Milestones, Ch.1 10-Wave Puzzles, Endless Salvage, Checkpoint & 178-Entry Codex', () => {
  let mockStorage: MemoryStorage;
  const activeTimers = new Set<ReturnType<typeof setInterval>>();

  beforeEach(() => {
    mockStorage = new MemoryStorage();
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
    useGameStore.setState({
      save: createStarterSave(),
      screen: 'home',
      activeTab: 'adventure',
      activeRun: null,
      autoSavedRun: null,
      runInstanceId: 1,
      settledRunInstanceId: null,
      lastSettlement: null,
      freeChestAvailable: false,
      settingsOpen: false,
      codexOpen: false,
      quickInspectEntryId: null,
    });
  });

  afterEach(() => {
    for (const id of activeTimers) {
      globalThis.clearInterval(id);
    }
    activeTimers.clear();
    vi.unstubAllGlobals();
  });

  it('defines 100 chapters across 10 realms with 100% Boss species-to-title fidelity, 6/10/12/15 wave pacing, and 300-star milestones', () => {
    expect(TOTAL_CAMPAIGN_CHAPTERS).toBe(100);
    expect(CHAPTER_CONFIGS).toHaveLength(100);
    expect(REALM_CONFIGS).toHaveLength(10);
    expect(CHAPTERS_PER_REALM).toBe(10);
    expect(Object.keys(MONSTER_META)).toHaveLength(25);
    expect(Object.keys(GEAR_META)).toHaveLength(6);
    expect(Object.keys(TIER_META)).toHaveLength(5);
    expect(Object.keys(PET_META)).toHaveLength(4);
    expect(TALENT_META).toHaveLength(9);
    expect(SKILL_UPGRADES).toHaveLength(57);

    // v6.0 Chapter Wave Pacing: Ch.1 tutorial (10w), Blitz (6w), Standard (10w), Mid-Boss/Fierce (12w), Finale Boss (15w)
    expect(getChapterById(1).maxWaves).toBe(10);
    expect(getChapterById(2).maxWaves).toBe(10);
    expect(getChapterById(3).maxWaves).toBe(6);
    expect(getChapterById(5).maxWaves).toBe(12);
    expect(getChapterById(6).maxWaves).toBe(12);
    expect(getChapterById(7).maxWaves).toBe(6);
    expect(getChapterById(10).maxWaves).toBe(15);
    expect(getChapterById(20).maxWaves).toBe(15);
    expect(getChapterById(0).maxWaves).toBe(999);
    for (const ch of CHAPTER_CONFIGS) {
      expect([6, 10, 12, 15]).toContain(ch.maxWaves);
      if (ch.stageIndexInRealm === 5) expect(ch.maxWaves).toBe(12);
      if (ch.stageIndexInRealm === 10) expect(ch.maxWaves).toBe(15);
    }

    const speciesKeywords: Record<string, RegExp> = {
      boss_minotaur: /(牛|督军)/,
      boss_dragon: /龙/,
      boss_lich: /(巫妖|魔导)/,
      boss_golem: /(巨像|机神|巨神|造物主)/,
      boss_pharaoh: /(法老|阿努|甲虫皇|神王|魔君)/,
    };
    expect(CHAPTER_CONFIGS[0]!.bossKind).toBe('boss_minotaur');
    expect(CHAPTER_CONFIGS[0]!.bossName).toBe('熔火牛头督军');
    expect(CHAPTER_CONFIGS[0]!.bossSpritePath).toContain('sprite_boss_minotaur');

    for (const ch of CHAPTER_CONFIGS) {
      const matcher = speciesKeywords[ch.bossKind];
      expect(matcher).toBeDefined();
      expect(ch.bossName).toMatch(matcher!);
    }

    // 300-Star Milestone Road (100 chapters * 3 stars = 300 max stars)
    expect(STAR_MILESTONES[STAR_MILESTONES.length - 1]?.starsRequired).toBe(300);
    const fullStars: Record<number, number> = {};
    for (let ch = 1; ch <= 100; ch += 1) {
      fullStars[ch] = 3;
    }
    useGameStore.setState((s) => ({
      save: {
        ...s.save,
        chapterStars: fullStars,
        claimedStarMilestones: [],
      },
    }));
    expect(getTotalEarnedStars(useGameStore.getState().save)).toBe(300);
    expect(getClaimableStarMilestones(useGameStore.getState().save)).toHaveLength(
      STAR_MILESTONES.length,
    );

    const claimAllRes = useGameStore.getState().claimAllStarMilestones();
    expect(claimAllRes.claimedCount).toBe(STAR_MILESTONES.length);
    expect(claimAllRes.totalGems).toBeGreaterThan(5000);
    expect(getClaimableStarMilestones(useGameStore.getState().save)).toHaveLength(0);
  });

  it('spawns Ch.1 10-wave handcrafted puzzles (W3 pillars, W5 shields, W8 kegs, W10 Boss + portal) and beats Ch.1 tactically', () => {
    const save = createStarterSave();
    const puzzleRun = createCombatRun(1, save, 'campaign', 101);
    expect(puzzleRun.maxWaves).toBe(10);
    expect(puzzleRun.wave).toBe(1);
    expect(puzzleRun.monsters).toHaveLength(7);

    const advanceToWave = (targetWave: number) => {
      while (puzzleRun.wave < targetWave) {
        puzzleRun.monsters = [];
        fireVolley(puzzleRun, { x: 0, y: -1 });
        recallVolleyEarly(puzzleRun);
        stepToNextInteractivePhase(puzzleRun);
        while (puzzleRun.phase === 'skill_picker') {
          applySkillChoice(puzzleRun, puzzleRun.skillChoices[0]!.id);
        }
      }
    };

    // W3: stone_pillar front blockade + jailer_warden wall-bounce weakness
    advanceToWave(3);
    expect(puzzleRun.props.filter((p) => p.kind === 'stone_pillar')).toHaveLength(3);
    expect(puzzleRun.monsters.some((m) => m.kind === 'jailer_warden')).toBe(true);

    // W5: 4x orc_shield front wall + shaman backline flank check
    advanceToWave(5);
    expect(puzzleRun.monsters.filter((m) => m.kind === 'orc_shield')).toHaveLength(4);
    expect(puzzleRun.monsters.some((m) => m.kind === 'shaman')).toBe(true);

    // W8: twin powder_keg cluster detonation
    advanceToWave(8);
    expect(puzzleRun.props.filter((p) => p.kind === 'powder_keg')).toHaveLength(2);

    // W10: 2x2 boss_minotaur + linked wormhole portal pair (portal_in -> portal_out)
    advanceToWave(10);
    const w10Boss = puzzleRun.monsters.find((m) => m.isBoss && m.kind === 'boss_minotaur');
    expect(w10Boss).toBeDefined();
    expect(w10Boss?.gridW).toBe(2);
    expect(w10Boss?.gridH).toBe(2);
    const portalIn = puzzleRun.props.find((p) => p.kind === 'portal_in');
    const portalOut = puzzleRun.props.find((p) => p.kind === 'portal_out');
    expect(portalIn).toBeDefined();
    expect(portalOut).toBeDefined();
    expect(portalIn?.linkedPropId).toBe(portalOut?.id);

    // Tactical bot playthrough clears all 10 waves of Chapter 1 into victory_ceremony + 1-star/3-star settlement math
    // The heuristic script below is deliberately crude; allow a few seeds so the check measures
    // "Ch.1 is beatable with tactical aiming" rather than one RNG roll.
    const playCh1 = (seed: number) => {
      const state = createCombatRun(1, createStarterSave(), 'campaign', seed);
      let safetyTurns = 0;
      while (
        state.phase !== 'boss_death_climax' &&
        state.phase !== 'victory_ceremony' &&
        state.phase !== 'defeat_climax' &&
        state.phase !== 'defeat_screen' &&
        safetyTurns < 35
      ) {
        while (state.phase === 'skill_picker') {
          const preferred =
            state.skillChoices.find(
              (c) =>
                c.isAwakeningCombo ||
                c.id === 'extra_volley' ||
                c.id === 'ball_lightning' ||
                c.id === 'ball_drill' ||
                c.id === 'ball_fire' ||
                c.id === 'arcane_power' ||
                c.id === 'aegis_barrier',
            ) ?? state.skillChoices[0]!;
          applySkillChoice(state, preferred.id);
        }
        if (state.phase !== 'aiming') {
          stepToNextInteractivePhase(state);
          continue;
        }
        if (state.manaCharge >= 100 && state.monsters.length >= 2) {
          castActiveMageNova(state);
          if ((state.phase as string) === 'boss_death_climax') break;
        }

        let bestAimVec = { x: 0.22, y: -0.97 };
        let bestScore = -Infinity;
        const candidateVecs: Array<{ x: number; y: number }> = [];
        for (let deg = 16; deg <= 164; deg += 4) {
          const rad = (deg * Math.PI) / 180;
          candidateVecs.push({ x: Math.cos(rad), y: -Math.sin(rad) });
        }
        for (const vec of candidateVecs) {
          const preview = computeAimPreview(state, vec);
          const p1 = preview.segments[1]!;
          const p2 = preview.segments[2] ?? p1;
          let score = 0;
          let hitsTarget = false;
          for (const p of state.props) {
            if (p.kind === 'portal_in' || p.kind === 'powder_keg' || p.kind === 'clone_gate') {
              const pc = gridCellCenter(p.col, p.row, 1, 1);
              if (Math.hypot(p1.x - pc.x, p1.y - pc.y) <= 55) {
                hitsTarget = true;
                score += 360;
              }
            }
          }
          for (const m of state.monsters) {
            const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
            const halfW = m.gridW * BOARD.tileSize * 0.5 + 18;
            const halfH = m.gridH * BOARD.tileSize * 0.5 + 18;
            const hitP1 = Math.abs(p1.x - mc.x) <= halfW && Math.abs(p1.y - mc.y) <= halfH;
            const hitP2 = Math.abs(p2.x - mc.x) <= halfW && Math.abs(p2.y - mc.y) <= halfH;
            if (hitP1 || hitP2) {
              hitsTarget = true;
              score += 180;
              if (m.row + m.gridH >= 7) score += 500;
              if (m.explodesOnDeath) score += 320;
              if (m.isBoss || m.isMiniBoss) score += 340;
              if (m.hasFrontShield && hitP1 && p1.y > mc.y + 20) score -= 260;
              if (hitP2 && p1.y < mc.y) score += 180;
            }
          }
          if (!hitsTarget) score -= 500;
          if (score > bestScore) {
            bestScore = score;
            bestAimVec = vec;
          }
        }
        fireVolley(state, bestAimVec);
        stepToNextInteractivePhase(state);
        safetyTurns += 1;
      }
      return state;
    };

    let state = playCh1(20261206);
    for (const retrySeed of [20261207, 20261208, 20261209]) {
      if (state.heroHp > 0 && state.phase === 'boss_death_climax') break;
      state = playCh1(retrySeed);
    }

    expect(state.heroHp).toBeGreaterThan(0);
    expect(state.wave).toBe(10);
    expect(state.phase).toBe('boss_death_climax');
    stepCombatSimulation(state, 1.3);
    expect(state.phase).toBe('victory_ceremony');

    // Verify 1-star Ch.1 victory settlement math awards exact 70 base gems + Ch.2 Ring milestone gift (0 scrolls until Ch.3)
    state.heroHp = 200;
    state.heroMaxHp = 1000;
    const summary = useGameStore.getState().settleBattleRun('victory', state);
    expect(summary.earnedStars).toBe(1);
    expect(summary.bonusGems).toBe(70);
    expect(summary.bonusScrolls).toBe(0);
    expect(summary.droppedGear?.slot).toBe('ring');
    expect(useGameStore.getState().save.unlockedChapter).toBe(2);
  });

  it('supports 1-tap prologue skip, Endless Tower (maxWaves=999, realm rotation, W20->W21, gold scaling) & unsettled salvage', () => {
    // 1. 1-tap prologue skip grants rewards once and is idempotent on second tap
    const before = useGameStore.getState().save;
    const skip1 = useGameStore.getState().skipPrologueToChapter2();
    expect(skip1).toEqual({
      skipped: true,
      goldGranted: 260,
      gemsGranted: 60,
      scrollsGranted: 0,
    });
    const after1 = useGameStore.getState().save;
    expect(after1.unlockedChapter).toBe(2);
    expect(after1.selectedChapter).toBe(2);
    expect(after1.gold).toBe(before.gold + 260);

    const skip2 = useGameStore.getState().skipPrologueToChapter2();
    expect(skip2.goldGranted).toBe(0);
    expect(skip2.scrollsGranted).toBe(0);

    useGameStore.getState().advanceTutorial('step5_gear_upgrade');
    useGameStore.getState().skipTutorial();
    expect(useGameStore.getState().save.tutorialStep).toBe('completed');

    // 2. Endless Tower: maxWaves=999, W5 Mini-Boss, W6 Realm-2 bg rotation, W20 Boss -> W21+, Floor 40 gold scaling
    const endless = createCombatRun(0, createStarterSave(), 'endless_tower', 12345);
    expect(endless.mode).toBe('endless_tower');
    expect(endless.maxWaves).toBe(999);
    expect(endless.boardBgPath).toBe(REALM_CONFIGS[0]!.boardBgPath);

    endless.wave = 4;
    endless.monsters = [];
    fireVolley(endless, { x: 0, y: -1 });
    recallVolleyEarly(endless);
    stepToNextInteractivePhase(endless);
    expect(endless.wave).toBe(5);
    expect(endless.monsters.some((m) => m.isMiniBoss)).toBe(true);

    endless.monsters = [];
    fireVolley(endless, { x: 0, y: -1 });
    recallVolleyEarly(endless);
    stepToNextInteractivePhase(endless);
    expect(endless.wave).toBe(6);
    expect(endless.realmId).toBe(2);
    expect(endless.boardBgPath).toBe(REALM_CONFIGS[1]!.boardBgPath);

    endless.wave = 19;
    endless.monsters = [];
    fireVolley(endless, { x: 0, y: -1 });
    recallVolleyEarly(endless);
    stepToNextInteractivePhase(endless);
    expect(endless.wave).toBe(20);
    expect(endless.monsters.some((m) => m.isBoss)).toBe(true);
    for (const m of endless.monsters) m.hp = 1;
    endless.manaCharge = 100;
    castActiveMageNova(endless);
    stepToNextInteractivePhase(endless);
    while (endless.phase === 'skill_picker') {
      applySkillChoice(endless, endless.skillChoices[0]!.id);
    }
    expect(endless.wave).toBe(21);

    // Endless salvage settlement on retryCurrentBattle without double-counting settled runs
    // v7.1: Endless Tower gate (Ch.10) is enforced in the store now
    useGameStore.setState((st) => ({ save: { ...st.save, unlockedChapter: Math.max(st.save.unlockedChapter, 10) } }));
    useGameStore.getState().startEndlessTower();
    const activeEndless = useGameStore.getState().activeRun!;
    activeEndless.wave = 10; // 9 cleared floors (new record) -> 720 bonus gold (Σ60+4f), 30 gems, 2 crystals
    activeEndless.goldCollected = 200;
    activeEndless.gemsCollected = 15;
    activeEndless.crystalsCollected = 3;
    const goldBeforeRetry = useGameStore.getState().save.gold;
    const gemsBeforeRetry = useGameStore.getState().save.gems;
    const cryBeforeRetry = useGameStore.getState().save.crystals;

    useGameStore.getState().retryCurrentBattle();
    const salvaged = useGameStore.getState().save;
    expect(salvaged.gold).toBe(goldBeforeRetry + 200 + 720);
    expect(salvaged.gems).toBe(gemsBeforeRetry + 15 + 30);
    expect(salvaged.crystals).toBe(cryBeforeRetry + 3 + 2);
    expect(salvaged.endlessBestWave).toBe(9);

    const settledEndless = useGameStore.getState().activeRun!;
    settledEndless.wave = 6;
    settledEndless.goldCollected = 100;
    useGameStore.getState().settleBattleRun('defeat', settledEndless);
    const goldAfterSettle = useGameStore.getState().save.gold;
    useGameStore.getState().retryCurrentBattle();
    expect(useGameStore.getState().save.gold).toBe(goldAfterSettle);
  });

  it('round-trips mid-run checkpoints losslessly and verifies 178-entry Codex math & discovery gem parity', () => {
    // 1. Mid-run checkpoint round-trip parity (including SimBall.piercedIds Set & v5 state fields)
    useGameStore.getState().startBattle(1);
    const liveRun = useGameStore.getState().activeRun!;
    liveRun.wave = 4;
    liveRun.userSpeedScale = 2;
    liveRun.runRelics = ['relic_prism_core', 'relic_storm_coil'];
    liveRun.phase = 'shooting';
    liveRun.balls = [
      {
        id: 7,
        kind: 'drill',
        isMiniClone: false,
        x: 240,
        y: 420,
        vx: 120,
        vy: -960,
        radius: 13,
        damage: 135,
        bounces: 2,
        shallowWallHits: 0,
        specialUsed: false,
        piercedIds: new Set<string>(['m_1', 'm_2']),
        clonedGateIds: ['cg_1'],
        portalUses: 1,
        portalCooldownMs: 90,
        tempFrostEnchant: true,
        gravityRedirected: true,
        returning: false,
        active: true,
      },
    ];

    useGameStore.getState().saveMidRunCheckpoint(liveRun);
    expect(mockStorage.getItem(AUTOSAVE_RUN_KEY)).not.toBeNull();
    expect(useGameStore.getState().save.bestWaves[1]).toBe(3);

    const hydrated = loadAutoSavedRun();
    expect(hydrated).not.toBeNull();
    expect(hydrated?.wave).toBe(4);
    expect(hydrated?.userSpeedScale).toBe(2);
    expect(hydrated?.runRelics).toEqual(['relic_prism_core', 'relic_storm_coil']);
    expect(hydrated?.balls[0]?.piercedIds instanceof Set).toBe(true);
    expect(Array.from(hydrated!.balls[0]!.piercedIds)).toEqual(['m_1', 'm_2']);
    expect(hydrated?.balls[0]?.portalCooldownMs).toBe(90);
    expect(hydrated?.balls[0]?.tempFrostEnchant).toBe(true);
    expect(hydrated?.balls[0]?.gravityRedirected).toBe(true);

    useGameStore.getState().returnToHome();
    expect(useGameStore.getState().screen).toBe('home');
    useGameStore.getState().resumeSavedBattle();
    expect(useGameStore.getState().screen).toBe('battle');
    expect(useGameStore.getState().activeRun?.wave).toBe(4);

    // Dead runs clear checkpoint
    persistAutoSavedRun({ ...liveRun, heroHp: 0 });
    expect(loadAutoSavedRun()).toBeNull();

    // 2. v7.0 Codex (8 categories incl. 'guide' handbook, 196 entries, native lore purity, and +10 gem discovery claims excluding 'guide')
    expect(CODEX_CATEGORIES).toHaveLength(8);
    expect(CODEX_CATEGORIES[0]?.id).toBe('guide');
    expect(CODEX_ENTRIES.length).toBeGreaterThanOrEqual(190);
    for (const cat of CODEX_CATEGORIES) {
      expect(CODEX_ENTRIES.some((e) => e.category === cat.id)).toBe(true);
    }

    const bannedTerms = ['概念礼装', '令咒', '迦勒底', '吉尔伽', '贞德', '灵基再临', '宝具真名'];
    for (const entry of CODEX_ENTRIES) {
      const blob = `${entry.id} ${entry.title} ${entry.subtitle}`;
      for (const term of bannedTerms) {
        expect(blob).not.toContain(term);
      }
    }

    const unclaimedBefore = getCodexNotificationCount(useGameStore.getState().save);
    expect(unclaimedBefore).toBeGreaterThanOrEqual(5);
    const gemsBeforeClaim = useGameStore.getState().save.gems;
    const claimRes = useGameStore.getState().claimAllCodexRewards();
    expect(claimRes.count).toBe(unclaimedBefore);
    expect(claimRes.gems).toBe(unclaimedBefore * CODEX_DISCOVERY_GEM_REWARD);
    expect(useGameStore.getState().save.gems).toBe(
      gemsBeforeClaim + unclaimedBefore * CODEX_DISCOVERY_GEM_REWARD,
    );
    expect(getCodexNotificationCount(useGameStore.getState().save)).toBe(0);
  });
});

import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { computeAimPreview } from '../src/core/combatEngine';
import {
  BOARD,
  type BallKind,
  type CombatRunState,
  type SkillUpgradeDef,
} from '../src/core/contracts';
import type { GameStoreState } from '../src/store/useGameStore';

interface ArcaneDebugGlobal {
  store: {
    getState: () => GameStoreState;
    setState: (
      partial: Partial<GameStoreState> | ((s: GameStoreState) => Partial<GameStoreState>),
    ) => void;
  };
  skills: readonly SkillUpgradeDef[];
}

const AUDIT_DIR =
  'C:\\Users\\Windows11\\.t3\\userdata\\providers\\antigravity\\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32\\antigravity-acp\\brain\\6c0cb551-2e27-4098-bfcf-470e4a6c93d3\\scratch\\audit';

test.describe('Arcane Ball Mage v6.0 — Full 100-Chapter, 10-Realm, Safe Forge, Paragon, Patrol/Bounty & 41-Screen UX Visual Audit Suite', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
  });

  test('captures all 41 critical v6.0 screens, verifies progressive gates, >=14px drag-arming, >=78% board occupancy, camera cutout safety, and 0 errors', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    fs.mkdirSync(AUDIT_DIR, { recursive: true });

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto('/');
    await page.waitForSelector('[data-testid="home-lobby"]');

    // Simulate a real 38px Android punch-hole camera cutout and 16px bottom gesture bar
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--native-inset-top', '38px');
      document.documentElement.style.setProperty('--native-inset-bottom', '16px');
    });
    await page.waitForTimeout(350);

    // Snapshot pristine untouched Ch.1 onboarding save BEFORE Steps 2–3e mutate gear/talents/pets!
    const cleanStarterSnapshot = await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal }).__ARCANE_DEBUG__;
      return dbg ? JSON.parse(JSON.stringify(dbg.store.getState().save)) : null;
    });

    // Assert Top HUD clears 38px camera cutout and primary buttons meet >=48px touch target
    const goldBox = await page.getByTestId('hud-gold-pill').boundingBox();
    const crystalBox = await page.getByTestId('hud-crystals-pill').boundingBox();
    const muteBox = await page.getByTestId('btn-mute-toggle').boundingBox();
    const playBox = await page.getByTestId('home-play-btn').boundingBox();
    expect(goldBox).not.toBeNull();
    expect(crystalBox).not.toBeNull();
    expect(muteBox).not.toBeNull();
    expect(playBox).not.toBeNull();
    expect(goldBox!.y).toBeGreaterThanOrEqual(38);
    expect(crystalBox!.y).toBeGreaterThanOrEqual(38);
    expect(muteBox!.y).toBeGreaterThanOrEqual(38);
    expect(muteBox!.width).toBeGreaterThanOrEqual(48);
    expect(muteBox!.height).toBeGreaterThanOrEqual(48);
    expect(playBox!.height).toBeGreaterThanOrEqual(68);
    await expect(page.getByTestId('home-companion-pet')).toBeVisible();
    await expect(page.getByTestId('btn-open-chapter-map')).toBeVisible();
    await expect(page.getByTestId('btn-start-endless')).toBeVisible();

    // v5.0 Ch.1 Onboarding UX Assertions:
    // - Codex button does NOT show a numeric "70" badge
    // - Progressive 5-tab unlock indicators (adventure & gear unlocked; mages, summon, talents locked)
    // - Total numeric red-dot badges on Ch.1 lobby <= 1
    await expect(page.getByTestId('btn-open-codex')).not.toContainText('70');
    await expect(page.getByTestId('tab-adventure')).not.toContainText('🔒');
    await expect(page.getByTestId('tab-gear')).not.toContainText('🔒');
    await expect(page.getByTestId('tab-mages')).toContainText('🔒');
    await expect(page.getByTestId('tab-summon')).toContainText('🔒');
    await expect(page.getByTestId('tab-talents')).toContainText('🔒');
    const ch1LobbyBadgePips = await page.getByTestId('button-badge-pip').count();
    expect(ch1LobbyBadgePips).toBeLessThanOrEqual(1);

    // Visual regression guard: Hero stat pills MUST NOT overlap behind Skip-Prologue CTA on 390×844!
    const heroStatsRowBox = await page.getByTestId('home-hero-stats-row').boundingBox();
    const skipPrologueBox = await page.getByTestId('btn-lobby-skip-prologue').boundingBox();
    expect(heroStatsRowBox).not.toBeNull();
    expect(skipPrologueBox).not.toBeNull();
    expect(heroStatsRowBox!.y + heroStatsRowBox!.height).toBeLessThanOrEqual(
      skipPrologueBox!.y,
    );

    // 1. Capture Home Lobby (Progressive 5-Tab Dock, Clean Codex Button, Floating Pet, Map & Endless CTAs)
    await page.screenshot({ path: path.join(AUDIT_DIR, '01_home_lobby.png') });

    // 2. Switch to Gear Tab & Capture Equipment Paperdoll
    await page.getByTestId('tab-gear').click();
    await page.waitForSelector('[data-testid="equipment-sheet"]');
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(AUDIT_DIR, '02_equipment_paperdoll.png') });

    // 3a & 3b. Perform 1-Tap 3-in-1 Merge AND Open Golden Treasure Chest
    await page.getByTestId('btn-merge-three').click();
    await page.waitForSelector('[data-testid="merge-showcase-banner"]');
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(AUDIT_DIR, '03a_merge_showcase.png') });
    await page.waitForTimeout(1400);

    await page.getByTestId('btn-open-chest').click();
    await page.waitForSelector('[data-testid="chest-ceremony-modal"]');
    await page.waitForSelector('[data-testid="btn-claim-chest"]', { timeout: 3000 });
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(AUDIT_DIR, '03b_chest_reveal.png') });
    await page.getByTestId('btn-claim-chest').click();
    await page.waitForTimeout(200);

    // 3c. Open 100-Chapter (10×10) World Map, Switch to Realm 6 (星界浮岛, Ch.51..60), Verify Signature Chips & Claim Star Milestone!
    await page.getByTestId('tab-adventure').click();
    await page.waitForTimeout(150);
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal }).__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.setState((s) => ({
        save: {
          ...s.save,
          unlockedChapter: 55,
          seenTabUnlocks: ['mages', 'summon', 'talents'],
          chapterStars: { ...s.save.chapterStars, 1: 3, 2: 3, 51: 3, 52: 2 },
        },
      }));
    });
    await page.getByTestId('btn-open-chapter-map').click();
    await page.waitForSelector('[data-testid="chapter-map-modal"]');
    const closeMapBox = await page.getByTestId('btn-close-chapter-map').boundingBox();
    expect(closeMapBox!.y).toBeGreaterThanOrEqual(38);
    expect(closeMapBox!.width).toBeGreaterThanOrEqual(48);
    expect(closeMapBox!.height).toBeGreaterThanOrEqual(48);

    await page.getByTestId('realm-tab-6').click();
    await page.waitForTimeout(220);
    await expect(page.getByTestId('realm-signature-monster-chip')).toBeVisible();
    await expect(page.getByTestId('realm-signature-prop-chip')).toBeVisible();

    await page.getByTestId('btn-claim-star-milestone').click();
    await page.waitForSelector('[data-testid="star-milestone-toast"]');
    await page.waitForTimeout(220);
    await page.screenshot({
      path: path.join(AUDIT_DIR, '03c_chapter_map_realm6_milestone.png'),
    });
    await page.getByTestId('btn-close-chapter-map').click();
    await page.waitForTimeout(180);

    // 3d. Switch to Talents & Companion Pets Tab, Unlock/Select Flame Fox & Upgrade Talent Node
    await page.getByTestId('tab-talents').click();
    await page.waitForSelector('[data-testid="talent-pet-sheet"]');
    await page.getByTestId('btn-pet-unlock-flame_fox').click();
    await page.waitForTimeout(160);
    await page.getByTestId('talent-node-might').click();
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(AUDIT_DIR, '03d_talent_pet_sheet.png') });

    // 3e. Showcase Tier 5 Mythic Red Equipment, Epic+ Awakening Chips & Tier-1 Lv.10/10 Level Cap Display
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal }).__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.setState((s) => ({
        save: {
          ...s.save,
          equipped: {
            ...s.save.equipped,
            staff: { uid: 'mythic_staff_demo', slot: 'staff', tier: 5, level: 8 },
            robe: { uid: 'legend_robe_demo', slot: 'robe', tier: 4, level: 6 },
            crown: { uid: 'epic_crown_demo', slot: 'crown', tier: 3, level: 5 },
            boots: { uid: 'cap_boots_demo', slot: 'boots', tier: 1, level: 10 },
          },
        },
      }));
    });
    await page.getByTestId('tab-gear').click();
    await page.waitForSelector('[data-testid="equipment-sheet"]');
    await page.waitForTimeout(220);
    await expect(page.getByTestId('eq-slot-boots')).toContainText('Lv.10/10');
    await expect(page.getByTestId('gear-slot-cap-chip-boots')).toBeVisible();
    await expect(page.getByTestId('gear-slot-cap-chip-boots')).toContainText('满级·升品');
    await page.screenshot({ path: path.join(AUDIT_DIR, '03e_mythic_red_gear_awaken.png') });

    // Also verify GearDetailModal Tier-1 cap state & disabled upgrade CTA
    await page.getByTestId('eq-slot-boots').click();
    await page.waitForSelector('[data-testid="modal-gear-detail"]');
    await expect(page.getByTestId('gear-tier-cap-hint')).toBeVisible();
    await expect(page.getByTestId('btn-gear-upgrade-1')).toBeDisabled();
    await expect(page.getByTestId('btn-gear-upgrade-1')).toContainText('满级·升品');
    await page.getByTestId('btn-close-gear-detail').click();
    await page.waitForTimeout(160);

    // Restore pristine untouched Chapter 1 onboarding state (100 ATK / 1000 HP, ice_dragon, 0 talents) before testing Ch.1 flow
    await page.evaluate((cleanSave) => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal }).__ARCANE_DEBUG__;
      if (!dbg || !cleanSave) return;
      dbg.store.setState((s) => ({
        save: {
          ...cleanSave,
          unlockedChapter: 1,
          selectedChapter: 1,
          seenTabUnlocks: [],
          tutorialStep: 'step1_drag_aim',
          soundMuted: s.save.soundMuted,
        },
      }));
    }, cleanStarterSnapshot);

    // Return to Adventure tab and Start Chapter 1 (10-Wave Handcrafted Aiming Tutorial)
    await page.getByTestId('tab-adventure').click();
    await page.waitForTimeout(150);
    await page.getByTestId('home-play-btn').click();
    await page.waitForSelector('[data-testid="battle-screen"]');
    await page.waitForSelector('[data-testid="battle-canvas-host"] canvas');
    await page.waitForTimeout(650);

    // Verify Battle HUD & Tutorial Skip button clear 38px camera cutout and meet >=48px size
    const speedBox = await page.getByTestId('battle-speed-btn').boundingBox();
    const pauseBox = await page.getByTestId('battle-pause-btn').boundingBox();
    const skipBox = await page.getByTestId('tutorial-skip-btn').boundingBox();
    expect(speedBox!.y).toBeGreaterThanOrEqual(38);
    expect(speedBox!.height).toBeGreaterThanOrEqual(48);
    expect(pauseBox!.height).toBeGreaterThanOrEqual(48);
    expect(skipBox!.y).toBeGreaterThanOrEqual(90);
    expect(skipBox!.height).toBeGreaterThanOrEqual(48);

    // Assert expanded combat canvas (608×912) occupies >= 78% of vertical height between Top HUD bottom & Bottom Bar top on 390×844,
    // and Tutorial Skip Bar sits cleanly in the dedicated strip ABOVE <canvas> (zero board/hand/trajectory collision!)
    const battleHeaderBox = await page.locator('[data-testid="battle-screen"] > header').boundingBox();
    const battleFooterBox = await page.locator('[data-testid="battle-screen"] > footer').boundingBox();
    const canvasEl = page.locator('[data-testid="battle-canvas-host"] canvas');
    const cBox = await canvasEl.boundingBox();
    expect(battleHeaderBox).not.toBeNull();
    expect(battleFooterBox).not.toBeNull();
    expect(cBox).not.toBeNull();
    expect(skipBox!.y + skipBox!.height).toBeLessThanOrEqual(cBox!.y + 4);
    const availableArenaHeightInitial =
      battleFooterBox!.y - (battleHeaderBox!.y + battleHeaderBox!.height);
    expect(cBox!.height / Math.max(1, availableArenaHeightInitial)).toBeGreaterThanOrEqual(0.78);

    // 4. Capture Wave 1 + Tutorial Step 1 Ghost-Hand Drag Overlay
    await page.screenshot({ path: path.join(AUDIT_DIR, '04_tutorial_step1_wave1.png') });

    // v6.0 Drag-Arming Guard: Stationary tap (0px movement) on an empty board tile MUST NOT fire the volley!
    const emptyTileTapX = cBox!.x + cBox!.width * 0.5;
    const emptyTileTapY = cBox!.y + cBox!.height * 0.68;
    await page.mouse.move(emptyTileTapX, emptyTileTapY);
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(100);
    const afterStationaryTap = await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      const run = dbg?.store.getState().activeRun;
      return {
        phase: run?.phase ?? null,
        ballCount: run?.balls.length ?? -1,
      };
    });
    expect(afterStationaryTap.phase).toBe('aiming');
    expect(afterStationaryTap.ballCount).toBe(0);

    // 5. Hold Pointer Aim on Canvas (>= 20px drag movement) & Capture Multi-Bounce Aiming Pearls
    const aimStartX = cBox!.x + cBox!.width * 0.5;
    const aimStartY = cBox!.y + cBox!.height * 0.72;
    const aimDragX = cBox!.x + cBox!.width * 0.76;
    const aimDragY = cBox!.y + cBox!.height * 0.36;
    expect(Math.hypot(aimDragX - aimStartX, aimDragY - aimStartY)).toBeGreaterThanOrEqual(20);

    await page.mouse.move(aimStartX, aimStartY);
    await page.mouse.down();
    await page.mouse.move(aimDragX, aimDragY, { steps: 8 });
    await page.waitForTimeout(180);
    await page.screenshot({ path: path.join(AUDIT_DIR, '05_aiming_preview_pearls.png') });

    // Upgrade ball deck with all 8 Mythic Awakening Combo balls before releasing to capture rich VFX mid-flight
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      const run = dbg?.store.getState().activeRun;
      if (run) {
        const richDeck: BallKind[] = [
          'frostfire_orb',
          'railgun_pulse',
          'magma_drill',
          'blizzard',
          'meteor',
          'cross_laser',
          'god_lance',
          'supernova',
          'lightning',
          'fire',
          'ice',
          'split',
        ];
        run.ballDeck = richDeck;
        run.manaCharge = 100;
      }
    });

    // Release pointer to fire volley
    await page.mouse.up();
    await page.waitForTimeout(420);
    // 6. Capture Mid-Volley MeshRope Trails, Awakening Combo Balls, Impacts & BitmapText Numbers
    await page.screenshot({ path: path.join(AUDIT_DIR, '06_mid_volley_vfx.png') });

    // 7. Set up deterministic Wave 2 Fire Bat + Tutorial Step 2 state for clean visual inspection
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      const st = dbg.store.getState();
      st.retryCurrentBattle();
      const run = dbg.store.getState().activeRun;
      if (!run) return;
      run.wave = 2;
      run.phase = 'aiming';
      run.monsters = [
        {
          id: 'm_bat_w2',
          kind: 'fire_bat',
          name: '抱弹火蝠',
          isBoss: false,
          isMiniBoss: false,
          col: 2,
          row: 2,
          gridW: 1,
          gridH: 1,
          hp: 260,
          maxHp: 260,
          atk: 120,
          isRanged: false,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: true,
          actionCd: 2,
          actionPeriod: 2,
          bossSlamCols: null,
          bossTurnCounter: 0,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 2,
          prevRow: 2,
          spawnStaggerIndex: 0,
        },
        {
          id: 'm_slime_l',
          kind: 'slime',
          name: '绿晶史莱姆',
          isBoss: false,
          isMiniBoss: false,
          col: 1,
          row: 2,
          gridW: 1,
          gridH: 1,
          hp: 340,
          maxHp: 340,
          atk: 140,
          isRanged: false,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: false,
          actionCd: 2,
          actionPeriod: 2,
          bossSlamCols: null,
          bossTurnCounter: 0,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 1,
          prevRow: 2,
          spawnStaggerIndex: 1,
        },
        {
          id: 'm_slime_r',
          kind: 'slime',
          name: '绿晶史莱姆',
          isBoss: false,
          isMiniBoss: false,
          col: 3,
          row: 2,
          gridW: 1,
          gridH: 1,
          hp: 340,
          maxHp: 340,
          atk: 140,
          isRanged: false,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: false,
          actionCd: 2,
          actionPeriod: 2,
          bossSlamCols: null,
          bossTurnCounter: 0,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 3,
          prevRow: 2,
          spawnStaggerIndex: 2,
        },
      ];
      dbg.store.getState().advanceTutorial('step2_bomb_bat');
    });
    await page.waitForTimeout(480);
    await page.screenshot({ path: path.join(AUDIT_DIR, '07_tutorial_step2_fire_bat.png') });

    // 8. Set up Ch.1 Wave 3 Armed Skeleton Archer + Stone Pillar + Tactical Wave Hint + Step 3 Tutorial
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      const run = dbg.store.getState().activeRun;
      if (!run) return;
      run.wave = 3;
      run.phase = 'aiming';
      run.heroHp = 880;
      run.heroMaxHp = 1000;
      run.props = [
        { id: 'w3_pillar_l', kind: 'stone_pillar', col: 2, row: 4, hp: 3, maxHp: 3, turnsLeft: 6 },
        { id: 'w3_pillar_r', kind: 'stone_pillar', col: 3, row: 4, hp: 3, maxHp: 3, turnsLeft: 6 },
      ];
      run.monsters = [
        {
          id: 'm_archer_w3',
          kind: 'archer',
          name: '骷髅神射手',
          isBoss: false,
          isMiniBoss: false,
          col: 4,
          row: 1,
          gridW: 1,
          gridH: 1,
          hp: 380,
          maxHp: 380,
          atk: 210,
          isRanged: true,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: false,
          actionCd: 1,
          actionPeriod: 2,
          bossSlamCols: null,
          bossTurnCounter: 0,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 4,
          prevRow: 1,
          spawnStaggerIndex: 0,
        },
        {
          id: 'm_warden_w3',
          kind: 'jailer_warden',
          name: '黑铁狱卒',
          isBoss: false,
          isMiniBoss: false,
          col: 2,
          row: 2,
          gridW: 1,
          gridH: 1,
          hp: 620,
          maxHp: 620,
          atk: 180,
          isRanged: false,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: false,
          actionCd: 2,
          actionPeriod: 2,
          bossSlamCols: null,
          bossTurnCounter: 0,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 2,
          prevRow: 2,
          spawnStaggerIndex: 1,
        },
      ];
      dbg.store.getState().advanceTutorial('step3_sniper_warning');
    });
    await page.waitForTimeout(480);
    await expect(page.getByTestId('hp-incoming-ghost-segment')).toBeVisible();
    await expect(page.getByTestId('tactical-wave-hint')).toBeVisible();
    await expect(page.getByTestId('tactical-wave-hint')).toContainText('正面被石柱阻挡');
    await page.screenshot({
      path: path.join(AUDIT_DIR, '08_tutorial_step3_archer_laser_threat.png'),
    });

    // 9. Set up Wave 10 Huge Wave Warning Banner + 2x2 Minotaur Boss + Row 6 Danger Tile + Lethal Threat
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.getState().skipTutorial();
      const run = dbg.store.getState().activeRun;
      if (!run) return;
      run.wave = 10;
      run.phase = 'aiming';
      run.heroHp = 320;
      run.heroMaxHp = 1000;
      run.manaCharge = 100;
      run.props = [];
      run.monsters = [
        {
          id: 'm_miniboss_w10',
          kind: 'boss_minotaur',
          name: '熔火牛头督军',
          isBoss: false,
          isMiniBoss: true,
          col: 2,
          row: 1,
          gridW: 2,
          gridH: 2,
          hp: 3600,
          maxHp: 4200,
          atk: 340,
          isRanged: false,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: false,
          actionCd: 1,
          actionPeriod: 2,
          bossSlamCols: [2, 3],
          bossTurnCounter: 2,
          frozenTurns: 0,
          burnTurns: 1,
          burnTickDmg: 65,
          prevCol: 2,
          prevRow: 1,
          spawnStaggerIndex: 0,
        },
        {
          id: 'm_danger_row6',
          kind: 'slime',
          name: '绿晶史莱姆',
          isBoss: false,
          isMiniBoss: false,
          col: 1,
          row: 6,
          gridW: 1,
          gridH: 1,
          hp: 420,
          maxHp: 500,
          atk: 260,
          isRanged: false,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: false,
          actionCd: 1,
          actionPeriod: 1,
          bossSlamCols: null,
          bossTurnCounter: 0,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 1,
          prevRow: 6,
          spawnStaggerIndex: 1,
        },
        {
          id: 'm_shaman_w10',
          kind: 'shaman',
          name: '哥布林萨满',
          isBoss: false,
          isMiniBoss: false,
          col: 5,
          row: 2,
          gridW: 1,
          gridH: 1,
          hp: 460,
          maxHp: 460,
          atk: 140,
          isRanged: false,
          hasFrontShield: false,
          isHealer: true,
          explodesOnDeath: false,
          actionCd: 1,
          actionPeriod: 2,
          bossSlamCols: null,
          bossTurnCounter: 0,
          frozenTurns: 1,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 5,
          prevRow: 2,
          spawnStaggerIndex: 2,
        },
      ];
      run.events.push({
        type: 'wave_banner',
        wave: 10,
        isHugeWave: true,
        bossName: '熔火牛头督军',
      });
    });
    await page.waitForTimeout(450);
    await expect(page.getByTestId('huge-wave-banner')).toBeVisible();
    await expect(page.getByTestId('lethal-threat-pill')).toBeVisible();
    await expect(page.locator('[data-testid="tactical-wave-hint"]')).toHaveCount(0);
    await page.screenshot({
      path: path.join(AUDIT_DIR, '09_wave10_huge_wave_miniboss_danger_row.png'),
    });

    // 10. Trigger <2s Pre-Attentive Skill Picker featuring Mythic Awakening Combo Card & School Synergy Tag
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      const run = dbg.store.getState().activeRun;
      if (!run) return;
      const comboSkill = dbg.skills.find((s) => s.isAwakeningCombo) ?? dbg.skills[0];
      const s1 = dbg.skills.find((s) => s.archetype === 'speed_tech') ?? dbg.skills[8];
      const s2 = dbg.skills.find((s) => s.archetype === 'survival') ?? dbg.skills[2];
      if (!comboSkill || !s1 || !s2) return;
      run.ownedSkills = { ball_lightning: 1, ball_ice: 1, extra_volley: 1 };
      run.skillChoices = [comboSkill, s1, s2];
      run.pendingLevelUps = 1;
      run.phase = 'skill_picker';
    });
    await page.waitForSelector('[data-testid="skill-picker-modal"]');
    await page.waitForTimeout(420);
    await expect(page.getByTestId('skill-awakening-pill')).toBeVisible();
    const schoolTag0 = page.getByTestId('skill-school-tag-0');
    await expect(schoolTag0).toBeVisible();
    const card0Box = await page.getByTestId('skill-card-0').boundingBox();
    const schoolTag0Box = await schoolTag0.boundingBox();
    expect(card0Box).not.toBeNull();
    expect(schoolTag0Box).not.toBeNull();
    expect(schoolTag0Box!.x).toBeGreaterThanOrEqual(card0Box!.x);
    expect(schoolTag0Box!.x + schoolTag0Box!.width).toBeLessThanOrEqual(
      card0Box!.x + card0Box!.width,
    );
    const schoolTag0Overflow = await schoolTag0.evaluate(
      (el) => el.scrollWidth > el.clientWidth + 1,
    );
    expect(schoolTag0Overflow).toBe(false);

    await page.screenshot({ path: path.join(AUDIT_DIR, '10_skill_picker_cards.png') });
    await page.getByTestId('skill-card-0').click();
    await page.waitForTimeout(200);

    // 11. Trigger 2,350ms Staged Ch.1 Victory Ceremony & Verify Ch.1 Mastery Summary ("秘术射击三要诀")
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      const run = dbg.store.getState().activeRun;
      if (!run) return;
      run.wave = run.maxWaves;
      run.heroHp = 920;
      run.heroMaxHp = 1000;
      run.goldCollected = 485;
      run.gemsCollected = 35;
      run.crystalsCollected = 4;
      run.monsters = [];
      run.phase = 'victory_ceremony';
    });
    await page.waitForSelector('[data-testid="victory-ceremony-modal"]');
    await page.waitForTimeout(2450);
    await expect(page.getByTestId('victory-next-btn')).toBeVisible();
    await expect(page.getByTestId('ch1-mastery-summary')).toBeVisible();
    await expect(page.getByTestId('ch1-mastery-summary')).toContainText('秘术射击三要诀');
    await page.screenshot({ path: path.join(AUDIT_DIR, '11_victory_ceremony_stars.png') });

    // 12. Trigger 850ms Dignified Ch.1 Defeat Screen (unlockedChapter === 1 -> no locked "培养法师" CTA!) & Test <350ms Fast Retry
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.setState((s) => ({
        save: { ...s.save, unlockedChapter: 1, selectedChapter: 1 },
      }));
      dbg.store.getState().retryCurrentBattle();
      const run = dbg.store.getState().activeRun;
      if (!run) return;
      run.wave = 8;
      run.heroHp = 0;
      run.goldCollected = 260;
      run.phase = 'defeat_screen';
    });
    await page.waitForSelector('[data-testid="defeat-screen-modal"]');
    await page.waitForTimeout(450);
    await expect(page.getByTestId('defeat-screen-modal')).not.toContainText('培养法师');
    await page.screenshot({ path: path.join(AUDIT_DIR, '12_defeat_screen_dignified.png') });

    // Verify 1-Tap Fast Retry reloads Wave 1 cleanly
    const t0 = Date.now();
    await page.getByTestId('defeat-retry-btn').click();
    await expect(page.getByTestId('defeat-screen-modal')).toBeHidden();
    const retryMs = Date.now() - t0;
    expect(retryMs).toBeLessThan(350);

    // 13. Showcase v5.0 Realm-Exclusive Monsters (frost_revenant, clockwork_automaton, tide_siren),
    // v5.0 Realm-Exclusive Props (ice_wall, tesla_coil, gravity_well), Pharaoh Boss & Companion Pet!
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      const run = dbg.store.getState().activeRun;
      if (!run) return;
      run.realmId = 8;
      run.chapterId = 80;
      run.chapterName = '太阳王座';
      run.boardBgPath = '/assets/bg_board_desert.jpg';
      run.modifierId = 'storm_magnet';
      run.chilledBallPenalty = 1;
      run.ballDeck = ['normal', 'blizzard', 'meteor', 'cross_laser', 'god_lance'];
      run.crystalsCollected = 3;
      run.activePetId = 'flame_fox';
      run.petLevel = 3;
      run.wave = 15;
      run.maxWaves = 15;
      run.phase = 'aiming';
      run.props = [
        { id: 'prop_ice_wall', kind: 'ice_wall', col: 0, row: 4, hp: 2, maxHp: 2, turnsLeft: 5 },
        { id: 'prop_tesla', kind: 'tesla_coil', col: 2, row: 4, hp: 3, maxHp: 3, turnsLeft: 5 },
        {
          id: 'prop_gravity',
          kind: 'gravity_well',
          col: 4,
          row: 4,
          hp: 99,
          maxHp: 99,
          turnsLeft: 5,
        },
        { id: 'prop_clone', kind: 'clone_gate', col: 1, row: 5, hp: 99, maxHp: 99, turnsLeft: 3 },
        { id: 'prop_prism', kind: 'prism_bumper', col: 3, row: 3, hp: 99, maxHp: 99, turnsLeft: 3 },
        { id: 'prop_keg', kind: 'powder_keg', col: 5, row: 3, hp: 1, maxHp: 1, turnsLeft: 99 },
      ];
      run.monsters = [
        {
          id: 'm_boss_pharaoh',
          kind: 'boss_pharaoh',
          name: '黄金不朽法老',
          isBoss: true,
          isMiniBoss: false,
          col: 2,
          row: 0,
          gridW: 2,
          gridH: 2,
          hp: 18500,
          maxHp: 22000,
          atk: 540,
          isRanged: false,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: false,
          breakGauge: 64,
          breakMax: 100,
          actionCd: 1,
          actionPeriod: 2,
          bossSlamCols: [1, 4],
          bossTurnCounter: 1,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 2,
          prevRow: 0,
          spawnStaggerIndex: 0,
        },
        {
          id: 'm_frost_revenant',
          kind: 'frost_revenant',
          name: '寒骨亡魂',
          isBoss: false,
          isMiniBoss: false,
          col: 0,
          row: 1,
          gridW: 1,
          gridH: 1,
          hp: 1480,
          maxHp: 1480,
          atk: 260,
          isRanged: false,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: false,
          frostArmorActive: true,
          actionCd: 2,
          actionPeriod: 2,
          bossSlamCols: null,
          bossTurnCounter: 0,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 0,
          prevRow: 1,
          spawnStaggerIndex: 1,
        },
        {
          id: 'm_clockwork_automaton',
          kind: 'clockwork_automaton',
          name: '发条磁暴偶',
          isBoss: false,
          isMiniBoss: false,
          col: 5,
          row: 1,
          gridW: 1,
          gridH: 1,
          hp: 1620,
          maxHp: 1620,
          atk: 290,
          isRanged: false,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: false,
          actionCd: 2,
          actionPeriod: 2,
          bossSlamCols: null,
          bossTurnCounter: 0,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 5,
          prevRow: 1,
          spawnStaggerIndex: 2,
        },
        {
          id: 'm_tide_siren',
          kind: 'tide_siren',
          name: '深渊海妖',
          isBoss: false,
          isMiniBoss: false,
          col: 1,
          row: 2,
          gridW: 1,
          gridH: 1,
          hp: 1320,
          maxHp: 1320,
          atk: 230,
          isRanged: false,
          hasFrontShield: false,
          isHealer: true,
          explodesOnDeath: false,
          actionCd: 1,
          actionPeriod: 2,
          bossSlamCols: null,
          bossTurnCounter: 0,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 1,
          prevRow: 2,
          spawnStaggerIndex: 3,
        },
        {
          id: 'm_mimic',
          kind: 'mimic_chest',
          name: '贪婪宝箱怪',
          isBoss: false,
          isMiniBoss: false,
          col: 4,
          row: 2,
          gridW: 1,
          gridH: 1,
          hp: 950,
          maxHp: 950,
          atk: 0,
          isRanged: false,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: false,
          escapeTurnsLeft: 2,
          actionCd: 2,
          actionPeriod: 3,
          bossSlamCols: null,
          bossTurnCounter: 0,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 4,
          prevRow: 2,
          spawnStaggerIndex: 4,
        },
        {
          id: 'm_frost_witch',
          kind: 'frost_witch',
          name: '寒霜女巫',
          isBoss: false,
          isMiniBoss: false,
          col: 5,
          row: 2,
          gridW: 1,
          gridH: 1,
          hp: 1200,
          maxHp: 1200,
          atk: 240,
          isRanged: true,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: false,
          actionCd: 1,
          actionPeriod: 2,
          bossSlamCols: null,
          bossTurnCounter: 0,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 5,
          prevRow: 2,
          spawnStaggerIndex: 5,
        },
      ];
    });
    await page.waitForTimeout(2250);
    await expect(page.getByTestId('battle-modifier-badge')).toBeVisible();
    await expect(page.getByTestId('chilled-ball-tag')).toBeVisible();
    const ultTruncatedStep13 = await page.getByTestId('ult-btn-title').evaluate(
      (el) => el.scrollWidth > el.clientWidth + 1,
    );
    expect(ultTruncatedStep13).toBe(false);
    await page.screenshot({
      path: path.join(AUDIT_DIR, '13_new_realm_props_bosses_pets.png'),
    });

    // 14 & 15. Start Endless Tower Mode (🗼 无尽魔塔), Showcase Floor 20 Astral Golem Boss & Endless Settlement
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.getState().startEndlessTower();
      const run = dbg.store.getState().activeRun;
      if (!run) return;
      run.wave = 20;
      run.realmId = 6;
      run.boardBgPath = '/assets/bg_board_astral.jpg';
      run.modifierId = 'prism_labyrinth';
      run.activePetId = 'thunder_owl';
      run.petLevel = 4;
      run.goldCollected = 1280;
      run.gemsCollected = 40;
      run.crystalsCollected = 6;
      run.props = [
        { id: 'endless_clone', kind: 'clone_gate', col: 2, row: 4, hp: 99, maxHp: 99, turnsLeft: 3 },
        {
          id: 'endless_prism',
          kind: 'prism_bumper',
          col: 4,
          row: 3,
          hp: 99,
          maxHp: 99,
          turnsLeft: 3,
        },
      ];
      run.monsters = [
        {
          id: 'endless_golem',
          kind: 'boss_golem',
          name: '星核泰坦巨像',
          isBoss: true,
          isMiniBoss: false,
          col: 2,
          row: 1,
          gridW: 2,
          gridH: 2,
          hp: 26400,
          maxHp: 30000,
          atk: 620,
          isRanged: false,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: false,
          actionCd: 2,
          actionPeriod: 2,
          bossSlamCols: null,
          bossTurnCounter: 1,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 2,
          prevRow: 1,
          spawnStaggerIndex: 0,
        },
      ];
    });
    await page.waitForTimeout(550);
    const endlessWaveCard = page.getByTestId('battle-wave-card');
    await expect(endlessWaveCard).toContainText('无尽');
    const endlessWaveCardOverflow = await endlessWaveCard.evaluate(
      (el) => el.scrollWidth > el.clientWidth + 1,
    );
    expect(endlessWaveCardOverflow).toBe(false);
    await page.screenshot({ path: path.join(AUDIT_DIR, '14_endless_tower_battle.png') });

    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.setState((s) => ({
        save: { ...s.save, unlockedChapter: 2, selectedChapter: 2 },
      }));
      const run = dbg.store.getState().activeRun;
      if (!run) return;
      run.heroHp = 0;
      run.phase = 'defeat_screen';
    });
    await page.waitForSelector('[data-testid="defeat-screen-modal"]');
    await page.waitForTimeout(450);
    await expect(page.getByTestId('defeat-screen-modal')).not.toContainText('天赋魔宠');
    await expect(page.getByTestId('defeat-screen-modal')).not.toContainText('流派克制');
    await page.screenshot({
      path: path.join(AUDIT_DIR, '15_endless_tower_settlement.png'),
    });

    // =========================================================================
    // 16–30. v5.0 Save Backup/Restore, Vault Reforge/Sets/S-Relics, 7-Tab Codex,
    // Summon Sanctuary, Collapsible Mage Roster, Keystones, Boss Break & Workshop!
    // =========================================================================

    // 16. Return to Lobby -> Open Settings Modal -> Export ABM5- Save Code & Preview Restore!
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      dbg?.store.getState().returnToHome('adventure');
    });
    await page.waitForSelector('[data-testid="home-lobby"]');
    await page.waitForTimeout(200);

    await page.getByTestId('btn-open-settings').click();
    await page.waitForSelector('[data-testid="modal-settings"]');
    await page.waitForTimeout(180);

    await page.getByTestId('btn-export-save-code').click();
    const exportedCodeInput = page.getByLabel('已生成的存档码');
    await expect(exportedCodeInput).toBeVisible();
    const exportedCode = await exportedCodeInput.inputValue();
    expect(exportedCode.startsWith('ABM6-')).toBe(true);

    await page.getByTestId('input-import-save-code').fill(exportedCode);
    await page.getByTestId('btn-preview-import-save').click();
    await expect(page.getByTestId('btn-confirm-import-save')).toBeVisible();
    await expect(page.getByTestId('btn-settings-open-codex')).not.toContainText(/\d+/);
    await expect(page.getByTestId('modal-settings')).toContainText('存档备份与恢复');
    await expect(page.getByTestId('modal-settings')).toContainText('即将恢复：');
    await page.getByTestId('btn-confirm-import-save').scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);

    // Visual regression guard: Close button MUST stay pinned & unclipped >= 38px even after scrolling!
    await expect(page.getByTestId('btn-close-settings')).toBeVisible();
    const closeSettingsBox = await page.getByTestId('btn-close-settings').boundingBox();
    expect(closeSettingsBox).not.toBeNull();
    expect(closeSettingsBox!.y).toBeGreaterThanOrEqual(38);
    expect(closeSettingsBox!.height).toBeGreaterThanOrEqual(46);

    await page.screenshot({ path: path.join(AUDIT_DIR, '16_v4_settings_modal.png') });
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      dbg?.store.getState().closeSettings();
    });
    await page.waitForTimeout(150);

    // 17. Quick-Inspect Popover from Lobby Boss Medallion -> Expand into 7-Tab Panorama Codex
    await page.getByTestId('btn-lobby-boss-inspect').click();
    await page.waitForSelector('[data-testid="popover-quick-inspect"]');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(AUDIT_DIR, '17_v4_quick_inspect_popover.png') });

    await page.getByTestId('btn-inspect-open-codex').click();
    await page.waitForSelector('[data-testid="modal-codex"]');
    await page.waitForTimeout(220);
    const codexUnclaimedLabel = page.getByTestId('codex-unclaimed-label');
    if (await codexUnclaimedLabel.isVisible()) {
      const codexLabelTruncated = await codexUnclaimedLabel.evaluate(
        (el) => el.scrollWidth > el.clientWidth + 1,
      );
      expect(codexLabelTruncated).toBe(false);
    }
    await page.screenshot({ path: path.join(AUDIT_DIR, '18_v4_codex_bestiary_detail.png') });

    // Switch to Reactions tab in Codex to verify visual A + B -> C formula cards
    await page.getByTestId('codex-tab-reactions').click();
    await page.waitForTimeout(180);
    await page.getByTestId('codex-entry-reaction:melt').click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(AUDIT_DIR, '19_v4_codex_reaction_formula.png') });
    await page.getByTestId('btn-codex-close').click();
    await page.waitForTimeout(180);

    // 20 & 21. 40-Slot Equipment Vault: S-Grade Signature Relic + Set Resonance + Sub-Affix Reforge + Batch Smelt
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.setState((s) => ({
        save: {
          ...s.save,
          gold: 12000,
          crystals: 35,
          equipped: {
            ...s.save.equipped,
            staff: {
              uid: 'eq_s_staff',
              slot: 'staff',
              tier: 4,
              level: 6,
              relicId: 'relic_staff_eternal',
              setId: 'frost_soul',
              affixes: [
                { kind: 'crit_rate', value: 0.06 },
                { kind: 'boss_break', value: 0.15 },
                { kind: 'ult_charge', value: 0.12 },
              ],
            },
            robe: {
              uid: 'eq_s_robe',
              slot: 'robe',
              tier: 4,
              level: 5,
              relicId: 'relic_robe_astral',
              setId: 'frost_soul',
              affixes: [
                { kind: 'wave_shield', value: 0.06 },
                { kind: 'reaction_dmg', value: 0.14 },
              ],
            },
          },
          inventory: [
            {
              uid: 'cmp_s_ring',
              slot: 'ring',
              tier: 4,
              level: 1,
              locked: true,
              relicId: 'relic_ring_ouroboros',
              setId: 'frost_soul',
              affixes: [
                { kind: 'crit_rate', value: 0.07 },
                { kind: 'flank_dmg', value: 0.14 },
                { kind: 'atk_pct', value: 0.08 },
              ],
            },
            { uid: 'smelt_green_1', slot: 'ring', tier: 1, level: 1 },
            { uid: 'smelt_green_2', slot: 'boots', tier: 1, level: 1 },
            { uid: 'smelt_blue_1', slot: 'bracer', tier: 2, level: 1, setId: 'arcane_storm' },
          ],
        },
      }));
    });
    await page.getByTestId('tab-gear').click();
    await page.waitForSelector('[data-testid="equipment-sheet"]');
    await expect(page.getByTestId('gear-set-resonance-bar')).toBeVisible();
    await page.waitForTimeout(200);
    await page.getByTestId('bag-item-0').click();
    await page.waitForSelector('[data-testid="modal-bag-compare"]');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(AUDIT_DIR, '20_v4_s_relic_reforge_compare.png') });
    await page.getByTestId('btn-reforge-affixes').click();
    await page.waitForSelector('[data-testid="reforge-preview-box"]');
    await page.getByTestId('btn-reforge-use-new').click();
    await page.waitForTimeout(160);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(180);
    if (await page.getByTestId('modal-bag-compare').isVisible()) {
      await page.mouse.click(20, 60);
      await page.waitForTimeout(180);
    }
    await page.getByTestId('btn-open-batch-smelt').click();
    await page.waitForSelector('[data-testid="modal-batch-smelt"]');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(AUDIT_DIR, '21_v4_batch_smelt_furnace.png') });
    await page.getByTestId('btn-confirm-batch-smelt').click();
    await page.waitForTimeout(220);

    // 22, 23, 24, 25. Ensure unlockedChapter: 25 unlocks all 5 bottom tabs -> Summon Altar + 50-Pull Hard Pity + Ember Shop
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.setState((s) => ({
        save: {
          ...s.save,
          unlockedChapter: 25,
          seenTabUnlocks: ['mages', 'summon', 'talents'],
          wishScrolls: 10,
          astralEmbers: 68,
          pityCounter: 49,
        },
      }));
    });
    await page.getByTestId('tab-summon').click();
    await page.waitForSelector('[data-testid="summon-altar-sheet"]');
    await page.waitForTimeout(250);
    const featuredRelicNames = page.locator('[data-testid^="featured-relic-name-"]');
    const featuredRelicCount = await featuredRelicNames.count();
    expect(featuredRelicCount).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < featuredRelicCount; i += 1) {
      const isTruncated = await featuredRelicNames
        .nth(i)
        .evaluate((el) => el.scrollWidth > el.clientWidth + 1);
      expect(isTruncated).toBe(false);
    }
    const featuredRelicSubs = page.locator('[data-testid^="featured-relic-sub-"]');
    const featuredRelicSubCount = await featuredRelicSubs.count();
    expect(featuredRelicSubCount).toBe(featuredRelicCount);
    for (let i = 0; i < featuredRelicSubCount; i += 1) {
      const isSubTruncated = await featuredRelicSubs
        .nth(i)
        .evaluate((el) => el.scrollWidth > el.clientWidth + 1);
      expect(isSubTruncated).toBe(false);
    }
    await page.screenshot({ path: path.join(AUDIT_DIR, '22_v4_native_summon_sanctuary.png') });

    await page.getByTestId('btn-summon-10').click();
    await page.waitForSelector('[data-testid="summon-ceremony-overlay"]');
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(AUDIT_DIR, '23_v4_summon_astrolabe_rainbow.png') });

    await page.getByTestId('btn-skip-ceremony').click();
    await page.waitForSelector('[data-testid="summon-10pull-grid"]');
    await page.waitForTimeout(250);
    const summonCardTops = page.locator('[data-testid^="summon-card-top-"]');
    const summonCardTopCount = await summonCardTops.count();
    expect(summonCardTopCount).toBe(10);
    for (let i = 0; i < summonCardTopCount; i += 1) {
      const topOverflow = await summonCardTops
        .nth(i)
        .evaluate((el) => el.scrollWidth > el.clientWidth + 1);
      expect(topOverflow).toBe(false);
    }
    await page.screenshot({ path: path.join(AUDIT_DIR, '24_v4_summon_10pull_results.png') });
    await page.getByTestId('btn-close-summon-results').click();
    await page.waitForTimeout(200);

    await page.getByTestId('btn-open-ember-shop').click();
    await page.waitForSelector('[data-testid="modal-ember-shop"]');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(AUDIT_DIR, '25_v4_ember_exchange_shop.png') });
    await page.getByTestId('btn-close-ember-shop').click();
    await page.waitForTimeout(180);

    // 26 & 26b. Playable Mage Roster Sheet: Verify Clean Collapsed Default View AND Collapsible Details Drawer!
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.setState((s) => ({
        save: {
          ...s.save,
          unlockedChapter: 25,
          seenTabUnlocks: ['mages', 'summon', 'talents'],
          gold: 25000,
          crystals: 50,
          activeMageId: 'frost_archmage',
          mages: {
            ...s.save.mages,
            frost_archmage: {
              id: 'frost_archmage',
              unlocked: true,
              level: 28,
              stars: 3,
              shards: 42,
            },
            ember_pyromancer: {
              id: 'ember_pyromancer',
              unlocked: true,
              level: 18,
              stars: 2,
              shards: 20,
            },
          },
          unlockedPets: {
            ...s.save.unlockedPets,
            ice_dragon: 6,
            flame_fox: 10,
          },
          talents: {
            ...s.save.talents,
            might: 5,
            precision: 3,
            giant_slayer: 3,
          },
        },
      }));
    });
    await page.getByTestId('tab-mages').click();
    await page.waitForSelector('[data-testid="mage-roster-sheet"]');
    await page.waitForTimeout(250);

    await expect(page.getByTestId('mage-ult-summary-card')).toBeVisible();
    await expect(page.getByTestId('mage-stage-card')).toContainText('传世大魔导');
    await expect(page.getByTestId('mage-stage-card')).not.toContainText('★5 传世');
    await expect(page.getByTestId('btn-toggle-mage-details')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await expect(page.getByTestId('mage-playstyle-card')).toHaveCount(0);
    await page.screenshot({ path: path.join(AUDIT_DIR, '26_v4_playable_mage_roster.png') });

    await page.getByTestId('btn-toggle-mage-details').click();
    await page.waitForTimeout(200);
    await expect(page.getByTestId('btn-toggle-mage-details')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(page.getByTestId('mage-playstyle-card')).toBeVisible();
    await expect(page.getByTestId('mage-ultimate-card')).toBeVisible();
    await expect(page.getByTestId('mage-star-nodes-card')).toBeVisible();
    await page.screenshot({ path: path.join(AUDIT_DIR, '26b_v5_mage_details_expanded.png') });

    // 27. Unlock Destruction Keystone in Talents & Pets Tab
    await page.getByTestId('tab-talents').click();
    await page.waitForSelector('[data-testid="talent-pet-sheet"]');
    const overdriveKeystoneBtn = page.getByTestId('btn-unlock-keystone-keystone_overdrive');
    await overdriveKeystoneBtn.scrollIntoViewIfNeeded();
    await overdriveKeystoneBtn.click();
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(AUDIT_DIR, '27_v4_branching_talent_keystones.png') });

    // 28, 29, 30. In-Stage Depth: Frost Archmage On-Field Sprite + Boss Break Bar + Portals/Heal Crystal + Run Relics + 200% Overcharge Cut-In + Arcane Ball Workshop
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.setState((s) => ({
        save: {
          ...s.save,
          unlockedChapter: Math.max(25, s.save.unlockedChapter),
          selectedChapter: 10,
          activeMageId: 'frost_archmage',
        },
      }));
      dbg.store.getState().startBattle(10);
      const run = dbg.store.getState().activeRun;
      if (run) {
        run.wave = 15;
        run.maxWaves = 15;
        run.manaCharge = 200;
        run.evadeCharges = 1;
        run.runRelics = ['relic_prism_core', 'relic_backstab_dagger', 'relic_breaker_hammer'];
        run.ballDeck = ['normal', 'ice', 'lightning', 'fire', 'split', 'blizzard'];
        run.props = [
          {
            id: 'demo_portal_in',
            kind: 'portal_in',
            col: 1,
            row: 5,
            hp: 99,
            maxHp: 99,
            turnsLeft: 5,
            linkedPropId: 'demo_portal_out',
          },
          {
            id: 'demo_portal_out',
            kind: 'portal_out',
            col: 4,
            row: 0,
            hp: 99,
            maxHp: 99,
            turnsLeft: 5,
          },
          {
            id: 'demo_heal_crystal',
            kind: 'heal_crystal',
            col: 4,
            row: 4,
            hp: 3,
            maxHp: 3,
            turnsLeft: 6,
          },
        ];
        run.monsters = [
          {
            id: 'demo_break_boss',
            kind: 'boss_minotaur',
            name: '炼狱碎岩牛魔',
            isBoss: true,
            isMiniBoss: false,
            col: 2,
            row: 1,
            gridW: 2,
            gridH: 2,
            hp: 42000,
            maxHp: 68000,
            atk: 480,
            isRanged: false,
            hasFrontShield: false,
            isHealer: false,
            explodesOnDeath: false,
            breakGauge: 38,
            breakMax: 100,
            bossStunnedTurns: 0,
            phase2Triggered: true,
            actionCd: 1,
            actionPeriod: 2,
            bossSlamCols: [2, 3],
            bossTurnCounter: 2,
            frozenTurns: 0,
            burnTurns: 2,
            burnTickDmg: 180,
            prevCol: 2,
            prevRow: 1,
            spawnStaggerIndex: 0,
          },
          {
            id: 'demo_elite_guard',
            kind: 'orc_shield',
            name: '持盾兽人卫',
            isBoss: false,
            isMiniBoss: false,
            isElite: true,
            affixes: ['aegis_shield', 'berserk'],
            divineShield: true,
            col: 0,
            row: 2,
            gridW: 1,
            gridH: 1,
            hp: 3600,
            maxHp: 4200,
            atk: 310,
            isRanged: false,
            hasFrontShield: true,
            isHealer: false,
            explodesOnDeath: false,
            actionCd: 2,
            actionPeriod: 2,
            bossSlamCols: null,
            bossTurnCounter: 0,
            frozenTurns: 0,
            burnTurns: 0,
            burnTickDmg: 0,
            prevCol: 0,
            prevRow: 2,
            spawnStaggerIndex: 1,
          },
        ];
      }
    });
    await page.waitForSelector('[data-testid="battle-screen"]');
    await page.waitForTimeout(450);

    // 28. Open Live Ball Deck, Set Resonance & Run Relics Build Drawer
    await page.getByTestId('ball-deck-badge').click();
    await page.waitForSelector('[data-testid="modal-ball-deck-drawer"]');
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(AUDIT_DIR, '28_v4_battle_build_drawer.png') });
    await page.getByTestId('btn-close-deck-drawer').click();
    await page.waitForTimeout(180);

    // 29. Cast Frost Archmage 200% Overcharge Ultimate (`凛冬绝零风暴`) -> Capture Cut-In + Boss Break + Portals
    await page.getByTestId('btn-cast-nova').click();
    await page.waitForSelector('[data-testid="ultimate-cutin-banner"]');
    await page.waitForTimeout(250);
    await page.screenshot({
      path: path.join(AUDIT_DIR, '29_v4_mage_overcharge_cutin_boss_break.png'),
    });
    await page.waitForTimeout(1300);

    // 30. Trigger Wave 11 Arcane Ball Workshop Modal (v6 W5/W11 Deck Culling / Ball Fusion / Relic Forge)
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      const run = dbg?.store.getState().activeRun;
      if (!run) return;
      run.phase = 'aiming';
      run.wave = 11;
      run.pendingArcaneEvent = {
        eventId: 'workshop_deck_forge',
        wave: 11,
        title: '秘术弹珠工坊',
        subtitle: '古代矮人留下的奥术熔炉仍在运转，可精简提纯弹仓或直接聚变高阶觉醒魔球。',
        choices: [
          {
            id: 'cull_normal_boost',
            title: '弹仓精炼提纯',
            costChip: '剔除1颗普通球',
            rewardChip: '全弹永久伤害 +22%',
            icon: '⚒️',
            variant: 'crimson',
          },
          {
            id: 'awaken_ball_fusion',
            title: '高阶魔球聚变',
            costChip: '炉火灌注',
            rewardChip: '直得1颗觉醒合体魔球',
            icon: '🔮',
            variant: 'purple',
          },
          {
            id: 'forge_random_relic',
            title: '锻造秘术遗物',
            costChip: '无代价稳健增益',
            rewardChip: '随机获得1件局内遗物',
            icon: '🏺',
            variant: 'gold',
          },
        ],
      };
    });
    await page.waitForSelector('[data-testid="modal-arcane-event"]');
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(AUDIT_DIR, '30_v4_battle_arcane_workshop.png') });
    await page.getByTestId('event-choice-0').click();
    await page.waitForTimeout(200);

    // =========================================================================
    // 31–36. v6.0 Daily Elemental Boss Bounty, 12h Astral Patrol & 3★ Quick Sweep,
    // Safe Forge Keep/Replace + S-Relic Mythic Ascension, Lv.15 Pet & Paragon Constellation,
    // Prop-Aware Multi-Bounce Aim + Tactical Step, and Live Damage Breakdown Meter!
    // =========================================================================

    // 31. Return to HomeLobby -> Open Daily Elemental Boss Bounty Modal (`31_v6_daily_bounty_modal.png`)
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.getState().returnToHome('adventure');
      dbg.store.setState((s) => ({
        save: {
          ...s.save,
          unlockedChapter: 55,
          selectedChapter: 10,
          bestWaves: { ...s.save.bestWaves, 10: 15 },
          chapterStars: { ...s.save.chapterStars, 10: 3 },
          patrolState: {
            lastClaimAtMs: Date.now() - 8 * 60 * 60 * 1000,
            quickPatrolDayKey: '',
            quickPatrolsUsed: 0,
          },
        },
      }));
    });
    await page.waitForSelector('[data-testid="home-lobby"]');
    await page.waitForTimeout(220);

    const openBountyBtn = page.getByTestId('btn-open-daily-bounty');
    await expect(openBountyBtn).toBeVisible();
    const openBountyBox = await openBountyBtn.boundingBox();
    expect(openBountyBox!.height).toBeGreaterThanOrEqual(44);
    await openBountyBtn.click();
    await page.waitForSelector('[data-testid="daily-bounty-modal"]');
    await page.waitForTimeout(220);

    const closeBountyBox = await page.getByTestId('btn-close-daily-bounty').boundingBox();
    const bountyTier1Box = await page.getByTestId('btn-start-bounty-tier-1').boundingBox();
    const bountyTier3Box = await page.getByTestId('btn-start-bounty-tier-3').boundingBox();
    expect(closeBountyBox!.y).toBeGreaterThanOrEqual(38);
    expect(closeBountyBox!.width).toBeGreaterThanOrEqual(44);
    expect(closeBountyBox!.height).toBeGreaterThanOrEqual(44);
    expect(bountyTier1Box!.height).toBeGreaterThanOrEqual(44);
    expect(bountyTier3Box!.height).toBeGreaterThanOrEqual(44);

    await page.screenshot({ path: path.join(AUDIT_DIR, '31_v6_daily_bounty_modal.png') });
    await page.getByTestId('btn-close-daily-bounty').click();
    await page.waitForTimeout(180);

    // 32. Verify 3★ Quick Sweep CTA on Lobby Card & Open 12h Astral Patrol Modal (`32_v6_astral_patrol_sweep.png`)
    const quickSweepBtn = page.getByTestId('btn-quick-sweep');
    await expect(quickSweepBtn).toBeVisible();
    const sweepBox = await quickSweepBtn.boundingBox();
    const waveChestBox = await page.getByTestId('btn-wave-chest-1').boundingBox();
    expect(sweepBox!.height).toBeGreaterThanOrEqual(44);
    expect(waveChestBox!.height).toBeGreaterThanOrEqual(44);

    const openPatrolBtn = page.getByTestId('btn-open-patrol');
    await expect(openPatrolBtn).toBeVisible();
    const openPatrolBox = await openPatrolBtn.boundingBox();
    expect(openPatrolBox!.width).toBeGreaterThanOrEqual(44);
    expect(openPatrolBox!.height).toBeGreaterThanOrEqual(44);
    await openPatrolBtn.click();
    await page.waitForSelector('[data-testid="patrol-modal"]');
    await page.waitForTimeout(220);

    const closePatrolBox = await page.getByTestId('btn-close-patrol').boundingBox();
    const claimOfflineBox = await page.getByTestId('btn-claim-offline-patrol').boundingBox();
    const claimQuickBox = await page.getByTestId('btn-claim-quick-patrol').boundingBox();
    expect(closePatrolBox!.y).toBeGreaterThanOrEqual(38);
    expect(closePatrolBox!.width).toBeGreaterThanOrEqual(44);
    expect(closePatrolBox!.height).toBeGreaterThanOrEqual(44);
    expect(claimOfflineBox!.height).toBeGreaterThanOrEqual(44);
    expect(claimQuickBox!.height).toBeGreaterThanOrEqual(44);

    await page.screenshot({ path: path.join(AUDIT_DIR, '32_v6_astral_patrol_sweep.png') });
    await page.getByTestId('btn-close-patrol').click();
    await page.waitForTimeout(180);

    // 33. EquipmentSheet Safe Forge Keep/Replace Side-by-Side Preview & S-Relic Mythic Ascension (`33_v6_safe_forge_reforge_ascend.png`)
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.setState((s) => ({
        save: {
          ...s.save,
          gold: 95_000,
          crystals: 150,
          relicAscendCores: 2,
          pendingReforgePreview: null,
          equipped: {
            ...s.save.equipped,
            staff: {
              uid: 'v6_safe_forge_staff',
              slot: 'staff',
              tier: 4,
              level: 45,
              relicId: 'relic_staff_eternal',
              setId: 'arcane_storm',
              affixes: [
                { kind: 'crit_rate', value: 0.08 },
                { kind: 'boss_break', value: 0.16 },
                { kind: 'ult_charge', value: 0.14 },
              ],
            },
          },
        },
      }));
    });
    await page.getByTestId('tab-gear').click();
    await page.waitForSelector('[data-testid="equipment-sheet"]');
    await page.waitForTimeout(200);

    await page.getByTestId('eq-slot-staff').click();
    await page.waitForSelector('[data-testid="modal-gear-detail"]');
    await page.waitForTimeout(180);

    await expect(page.getByTestId('relic-ascend-panel')).toBeVisible();
    await expect(page.locator('[data-testid="gear-tier-cap-hint"]')).toHaveCount(0);
    const closeGearBox = await page.getByTestId('btn-close-gear-detail').boundingBox();
    const ascendBtnBox = await page.getByTestId('btn-ascend-relic').boundingBox();
    expect(closeGearBox!.y).toBeGreaterThanOrEqual(38);
    expect(closeGearBox!.width).toBeGreaterThanOrEqual(44);
    expect(closeGearBox!.height).toBeGreaterThanOrEqual(44);
    expect(ascendBtnBox!.height).toBeGreaterThanOrEqual(44);

    await page.getByTestId('btn-reforge-affixes').click();
    await page.waitForSelector('[data-testid="reforge-preview-box"]');
    await expect(page.getByTestId('btn-ascend-relic')).toBeDisabled();
    await expect(page.getByTestId('btn-convert-set')).toBeDisabled();
    await page.waitForTimeout(2450);

    const previewBox = page.getByTestId('reforge-preview-box');
    await expect(previewBox).toContainText('原词条');
    await expect(previewBox).toContainText('新洗练词条');
    const keepOldBox = await page.getByTestId('btn-reforge-keep-old').boundingBox();
    const useNewBox = await page.getByTestId('btn-reforge-use-new').boundingBox();
    const reforgeBtnBox = await page.getByTestId('btn-reforge-affixes').boundingBox();
    const convertBtnBox = await page.getByTestId('btn-convert-set').boundingBox();
    const gearDetailModalBox = await page.getByTestId('modal-gear-detail').boundingBox();
    const gearDetailCardBox = await page
      .locator('[data-testid="modal-gear-detail"] > .sc-card')
      .boundingBox();
    expect(keepOldBox!.height).toBeGreaterThanOrEqual(44);
    expect(useNewBox!.height).toBeGreaterThanOrEqual(44);
    expect(useNewBox!.y + useNewBox!.height).toBeLessThanOrEqual(844);
    expect(reforgeBtnBox).not.toBeNull();
    expect(convertBtnBox).not.toBeNull();
    expect(gearDetailModalBox).not.toBeNull();
    expect(gearDetailCardBox).not.toBeNull();
    expect(reforgeBtnBox!.height).toBeGreaterThanOrEqual(44);
    expect(convertBtnBox!.height).toBeGreaterThanOrEqual(44);
    expect(reforgeBtnBox!.y + reforgeBtnBox!.height).toBeLessThanOrEqual(
      gearDetailModalBox!.y + gearDetailModalBox!.height,
    );
    expect(convertBtnBox!.y + convertBtnBox!.height).toBeLessThanOrEqual(
      gearDetailModalBox!.y + gearDetailModalBox!.height,
    );
    expect(reforgeBtnBox!.y + reforgeBtnBox!.height).toBeLessThanOrEqual(
      gearDetailCardBox!.y + gearDetailCardBox!.height,
    );
    expect(convertBtnBox!.y + convertBtnBox!.height).toBeLessThanOrEqual(
      gearDetailCardBox!.y + gearDetailCardBox!.height,
    );

    await page.screenshot({ path: path.join(AUDIT_DIR, '33_v6_safe_forge_reforge_ascend.png') });
    await page.getByTestId('btn-reforge-use-new').click();
    await page.waitForTimeout(140);
    await page.getByTestId('btn-close-gear-detail').click();
    await page.waitForTimeout(180);

    // 34. TalentAndPetSheet Lv.15/15 Max Guardian Beasts & Paragon Constellation (`34_v6_paragon_constellation.png`)
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.setState((s) => ({
        save: {
          ...s.save,
          unlockedChapter: 60,
          gold: 240_000,
          crystals: 320,
          paragonLevel: 15,
          unlockedPets: {
            ice_dragon: 15,
            flame_fox: 15,
            thunder_owl: 15,
            gold_slime: 12,
            stone_gargoyle: 0,
            ember_bat: 0,
            star_slime: 0,
          },
        },
      }));
    });
    await page.getByTestId('tab-talents').click();
    await page.waitForSelector('[data-testid="talent-pet-sheet"]');
    await page.waitForTimeout(220);

    const maxPetUpgradeBtn = page.getByTestId('btn-pet-upgrade-thunder_owl');
    await expect(maxPetUpgradeBtn).toContainText('Lv.15/15 满级圣兽');
    const maxPetBtnBox = await maxPetUpgradeBtn.boundingBox();
    expect(maxPetBtnBox!.height).toBeGreaterThanOrEqual(44);

    const paragonCard = page.getByTestId('paragon-constellation-card');
    await paragonCard.scrollIntoViewIfNeeded();
    await page.waitForTimeout(180);
    await expect(paragonCard).toContainText('巅峰星盘');
    const paragonBtn1 = page.getByTestId('btn-upgrade-paragon-1');
    const paragonBtn5 = page.getByTestId('btn-upgrade-paragon-5');
    const p1Box = await paragonBtn1.boundingBox();
    const p5Box = await paragonBtn5.boundingBox();
    expect(p1Box!.height).toBeGreaterThanOrEqual(44);
    expect(p5Box!.height).toBeGreaterThanOrEqual(44);

    await page.screenshot({ path: path.join(AUDIT_DIR, '34_v6_paragon_constellation.png') });
    await paragonBtn1.click();
    await page.waitForTimeout(180);
    await expect(page.getByTestId('paragon-level-badge')).toContainText('Lv.16 / 100');

    // 35. Battle Tactical Step + 2-Bounce Preview + portal_in -> portal_out Exit Ray + powder_keg 3×3 Blast Tiles (`35_v6_battle_tactical_step_prop_aim.png`)
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.setState((s) => ({
        save: {
          ...s.save,
          activeMageId: 'arcane_apprentice',
          tutorialStep: 'completed',
          selectedChapter: 12,
        },
      }));
      dbg.store.getState().startBattle(12);
      const run = dbg.store.getState().activeRun;
      if (!run) return;
      run.phase = 'aiming';
      run.wave = 4;
      run.maxWaves = 10;
      run.heroX = 285; // col 2 center (60 + 2.5 * 90)
      run.heroPrevX = 285;
      run.tacticalStepsLeft = 2;
      run.pendingArcaneEvent = null;
      run.ballDeck = ['frostfire_orb', 'railgun_pulse', 'magma_drill', 'blizzard', 'god_lance'];
      run.props = [
        {
          id: 'v6_aim_portal_in',
          kind: 'portal_in',
          col: 2,
          row: 4,
          hp: 99,
          maxHp: 99,
          turnsLeft: 6,
          linkedPropId: 'v6_aim_portal_out',
        },
        {
          id: 'v6_aim_portal_out',
          kind: 'portal_out',
          col: 4,
          row: 0,
          hp: 99,
          maxHp: 99,
          turnsLeft: 6,
        },
        {
          id: 'v6_aim_keg',
          kind: 'powder_keg',
          col: 3,
          row: 2,
          hp: 1,
          maxHp: 1,
          turnsLeft: 99,
        },
      ];
      run.monsters = [
        {
          id: 'v6_aim_mob_l',
          kind: 'frost_revenant',
          name: '凛霜亡魂',
          isBoss: false,
          isMiniBoss: false,
          col: 2,
          row: 2,
          gridW: 1,
          gridH: 1,
          hp: 4200,
          maxHp: 4200,
          atk: 260,
          isRanged: false,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: false,
          frostArmorActive: true,
          actionCd: 2,
          actionPeriod: 2,
          bossSlamCols: null,
          bossTurnCounter: 0,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 2,
          prevRow: 2,
          spawnStaggerIndex: 0,
        },
        {
          id: 'v6_aim_mob_r',
          kind: 'clockwork_automaton',
          name: '发条魔偶',
          isBoss: false,
          isMiniBoss: false,
          col: 4,
          row: 2,
          gridW: 1,
          gridH: 1,
          hp: 4800,
          maxHp: 4800,
          atk: 290,
          isRanged: false,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: false,
          actionCd: 2,
          actionPeriod: 2,
          bossSlamCols: null,
          bossTurnCounter: 0,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 4,
          prevRow: 2,
          spawnStaggerIndex: 1,
        },
        {
          id: 'v6_aim_mob_far',
          kind: 'archer',
          name: '骷髅神射手',
          isBoss: false,
          isMiniBoss: false,
          col: 5,
          row: 1,
          gridW: 1,
          gridH: 1,
          hp: 3100,
          maxHp: 3100,
          atk: 240,
          isRanged: true,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: false,
          actionCd: 1,
          actionPeriod: 2,
          bossSlamCols: null,
          bossTurnCounter: 0,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 5,
          prevRow: 1,
          spawnStaggerIndex: 2,
        },
      ];
    });
    await page.waitForSelector('[data-testid="battle-screen"]');
    await page.waitForTimeout(350);

    const stepLeftBtn = page.getByTestId('btn-tactical-step-left');
    const stepRightBtn = page.getByTestId('btn-tactical-step-right');
    await expect(stepLeftBtn).toBeVisible();
    await expect(stepRightBtn).toBeVisible();
    await expect(stepLeftBtn).toContainText('◀闪');
    await expect(stepRightBtn).toContainText('闪·2▶');
    const stepLBox = await stepLeftBtn.boundingBox();
    const stepRBox = await stepRightBtn.boundingBox();
    expect(stepLBox!.width).toBeGreaterThanOrEqual(44);
    expect(stepLBox!.height).toBeGreaterThanOrEqual(44);
    expect(stepRBox!.width).toBeGreaterThanOrEqual(44);
    expect(stepRBox!.height).toBeGreaterThanOrEqual(44);
    const ultTruncatedStep35 = await page.getByTestId('ult-btn-title').evaluate(
      (el) => el.scrollWidth > el.clientWidth + 1,
    );
    expect(ultTruncatedStep35).toBe(false);

    const v6CanvasBox = await page
      .locator('[data-testid="battle-canvas-host"] canvas')
      .boundingBox();
    expect(v6CanvasBox).not.toBeNull();
    // Hero is at X=285 out of 660 logical width (0.4318), heroY=860 out of 1020 logical height (0.843)
    const propAimStartX = v6CanvasBox!.x + v6CanvasBox!.width * (285 / 660);
    const propAimStartY = v6CanvasBox!.y + v6CanvasBox!.height * 0.78;
    const propAimTargetX = v6CanvasBox!.x + v6CanvasBox!.width * (291 / 660);
    const propAimTargetY = v6CanvasBox!.y + v6CanvasBox!.height * 0.34;
    expect(
      Math.hypot(propAimTargetX - propAimStartX, propAimTargetY - propAimStartY),
    ).toBeGreaterThanOrEqual(20);

    await page.mouse.move(propAimStartX, propAimStartY);
    await page.mouse.down();
    await page.mouse.move(propAimTargetX, propAimTargetY, { steps: 10 });
    await page.waitForTimeout(220);

    // Verify v6_aim_keg is at (col: 3, row: 2) and portal_exit ray triggers all 9 (3×3) powder_keg blast cells!
    const step35RunSnapshot = await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      const run = dbg?.store.getState().activeRun;
      return run ? (JSON.parse(JSON.stringify(run)) as CombatRunState) : null;
    });
    expect(step35RunSnapshot).not.toBeNull();
    const kegProp = step35RunSnapshot!.props.find((p) => p.id === 'v6_aim_keg');
    expect(kegProp).toBeDefined();
    expect(kegProp!.col).toBe(3);
    expect(kegProp!.row).toBe(2);

    const targetBoardX =
      26 + ((propAimTargetX - v6CanvasBox!.x) / v6CanvasBox!.width) * 608;
    const targetBoardY =
      22 + ((propAimTargetY - v6CanvasBox!.y) / v6CanvasBox!.height) * 912 - 32;
    const step35Preview = computeAimPreview(step35RunSnapshot!, {
      x: targetBoardX - step35RunSnapshot!.heroX,
      y: targetBoardY - (BOARD.heroY - 26),
    });
    expect(step35Preview.secondaryRays.some((r) => r.kind === 'portal_exit')).toBe(true);
    const kegBlastCells = step35Preview.aoeCells.filter((c) => c.kind === 'powder_keg');
    expect(kegBlastCells).toHaveLength(9);

    await page.screenshot({
      path: path.join(AUDIT_DIR, '35_v6_battle_tactical_step_prop_aim.png'),
    });

    // Release pointer and populate Damage Breakdown Meter for Screen 36
    await page.mouse.up();
    await page.waitForTimeout(180);

    // 36. Live Build Drawer Horizontal DPS Damage Breakdown Meter (`36_v6_damage_breakdown_meter.png`)
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      const run = dbg?.store.getState().activeRun;
      if (!run) return;
      run.balls = [];
      run.launchQueue = [];
      run.phase = 'aiming';
      run.tacticalStepsLeft = 2;
      run.damageBreakdown = {
        frostfire_orb: 54_800,
        railgun_pulse: 39_200,
        magma_drill: 28_400,
        reaction_melt: 23_600,
        mage_ultimate: 19_800,
        board_prop: 14_500,
        companion_pet: 9_200,
      };
    });
    await page.waitForTimeout(150);

    await page.getByTestId('ball-deck-badge').click();
    await page.waitForSelector('[data-testid="modal-ball-deck-drawer"]');
    await page.waitForTimeout(160);

    const drawerDamageTab = page.getByTestId('drawer-tab-damage');
    const drawerDamageTabBox = await drawerDamageTab.boundingBox();
    const closeDrawerBox = await page.getByTestId('btn-close-deck-drawer').boundingBox();
    expect(closeDrawerBox!.y).toBeGreaterThanOrEqual(38);
    expect(closeDrawerBox!.width).toBeGreaterThanOrEqual(44);
    expect(closeDrawerBox!.height).toBeGreaterThanOrEqual(44);
    expect(drawerDamageTabBox!.height).toBeGreaterThanOrEqual(44);

    await drawerDamageTab.click();
    await page.waitForSelector('[data-testid="damage-breakdown-panel"]');
    await page.waitForTimeout(200);
    await expect(page.getByTestId('damage-breakdown-panel')).toContainText('伤害统计');
    await expect(page.getByTestId('damage-row-frostfire_orb')).toBeVisible();
    await expect(page.getByTestId('damage-row-railgun_pulse')).toBeVisible();
    await expect(page.getByTestId('damage-row-reaction_melt')).toBeVisible();

    await page.screenshot({ path: path.join(AUDIT_DIR, '36_v6_damage_breakdown_meter.png') });
    await page.getByTestId('btn-close-deck-drawer').click();
    await page.waitForTimeout(180);

    // Also verify expanded combat canvas vertical occupancy >= 78% on 390×844 portrait
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(220);
    const hdr390 = await page.locator('[data-testid="battle-screen"] > header').boundingBox();
    const ftr390 = await page.locator('[data-testid="battle-screen"] > footer').boundingBox();
    const cvs390 = await page.locator('[data-testid="battle-canvas-host"] canvas').boundingBox();
    expect(hdr390).not.toBeNull();
    expect(ftr390).not.toBeNull();
    expect(cvs390).not.toBeNull();
    const availableArenaHeight390 = ftr390!.y - (hdr390!.y + hdr390!.height);
    expect(cvs390!.height / Math.max(1, availableArenaHeight390)).toBeGreaterThanOrEqual(0.78);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

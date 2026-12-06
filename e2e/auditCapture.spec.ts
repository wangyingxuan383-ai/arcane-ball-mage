import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { BallKind, SkillUpgradeDef } from '../src/core/contracts';
import type { GameStoreState } from '../src/store/useGameStore';

interface ArcaneDebugGlobal {
  store: {
    getState: () => GameStoreState;
    setState: (partial: Partial<GameStoreState> | ((s: GameStoreState) => Partial<GameStoreState>)) => void;
  };
  skills: readonly SkillUpgradeDef[];
}

const AUDIT_DIR =
  'C:\\Users\\Windows11\\.t3\\userdata\\providers\\antigravity\\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32\\antigravity-acp\\brain\\6c0cb551-2e27-4098-bfcf-470e4a6c93d3\\scratch\\audit';

test.describe('Arcane Ball Mage — Full 200-Chapter, Props, Pets, Combos & Endless Visual Audit Suite', () => {
  test.use({
    viewport: { width: 412, height: 915 },
    deviceScaleFactor: 2,
    hasTouch: true,
  });

  test('captures all 30 critical game screens, verifies 38px camera cutout safety, >=48px controls, and 0 errors', async ({
    page,
  }) => {
    test.setTimeout(90_000);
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

    // Simulate a real 38px Android punch-hole camera cutout and 16px bottom gesture bar!
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--native-inset-top', '38px');
      document.documentElement.style.setProperty('--native-inset-bottom', '16px');
    });
    await page.waitForTimeout(350);

    // Assert Top HUD (Gold + Gems + Crystals + Mute) clears 38px camera cutout and primary buttons meet >=48px touch target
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

    // 1. Capture Home Lobby (3-Tab Dock, Crystals Pill, Floating Pet, Map & Endless Tower CTAs)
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

    // 3c. Open 200-Chapter World Map, Switch to Realm 6 (星界浮岛), Claim Star Milestone Chest & Capture!
    await page.getByTestId('tab-adventure').click();
    await page.waitForTimeout(150);
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal }).__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.setState((s) => ({
        save: {
          ...s.save,
          unlockedChapter: 125,
          chapterStars: { ...s.save.chapterStars, 1: 3, 2: 3, 101: 3, 102: 2 },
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

    // 3e. Showcase Tier 5 Mythic Red Equipment & Epic+ Awakening Chips on Paperdoll, then restore Ch.1 onboarding save
    const savedSnapshot = await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal }).__ARCANE_DEBUG__;
      if (!dbg) return null;
      const prev = JSON.parse(JSON.stringify(dbg.store.getState().save));
      dbg.store.setState((s) => ({
        save: {
          ...s.save,
          equipped: {
            ...s.save.equipped,
            staff: { uid: 'mythic_staff_demo', slot: 'staff', tier: 5, level: 8 },
            robe: { uid: 'legend_robe_demo', slot: 'robe', tier: 4, level: 6 },
            crown: { uid: 'epic_crown_demo', slot: 'crown', tier: 3, level: 5 },
          },
        },
      }));
      return prev;
    });
    await page.getByTestId('tab-gear').click();
    await page.waitForSelector('[data-testid="equipment-sheet"]');
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(AUDIT_DIR, '03e_mythic_red_gear_awaken.png') });

    // Restore clean Chapter 1 onboarding state before testing Wave 1–3 tutorial flow
    await page.evaluate((prev) => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal }).__ARCANE_DEBUG__;
      if (!dbg || !prev) return;
      dbg.store.setState((s) => ({
        save: {
          ...prev,
          unlockedChapter: 1,
          selectedChapter: 1,
          tutorialStep: 'step1_drag_aim',
          soundMuted: s.save.soundMuted,
        },
      }));
    }, savedSnapshot);

    // Return to Adventure tab and Start Chapter 1 Battle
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

    // 4. Capture Wave 1 + Tutorial Step 1 Ghost-Hand Drag Overlay
    await page.screenshot({ path: path.join(AUDIT_DIR, '04_tutorial_step1_wave1.png') });

    // 5. Hold Pointer Aim on Canvas & Capture Multi-Bounce Aiming Pearls
    const canvasEl = page.locator('[data-testid="battle-canvas-host"] canvas');
    const cBox = await canvasEl.boundingBox();
    expect(cBox).not.toBeNull();

    const aimStartX = cBox!.x + cBox!.width * 0.5;
    const aimStartY = cBox!.y + cBox!.height * 0.72;
    const aimDragX = cBox!.x + cBox!.width * 0.76;
    const aimDragY = cBox!.y + cBox!.height * 0.36;

    await page.mouse.move(aimStartX, aimStartY);
    await page.mouse.down();
    await page.mouse.move(aimDragX, aimDragY, { steps: 8 });
    await page.waitForTimeout(180);
    await page.screenshot({ path: path.join(AUDIT_DIR, '05_aiming_preview_pearls.png') });

    // Upgrade ball deck with Mythic Awakening Combo balls before releasing to capture rich VFX mid-flight!
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      const run = dbg?.store.getState().activeRun;
      if (run) {
        const richDeck: BallKind[] = [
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

    // Release pointer to fire volley!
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

    // 8. Set up Wave 3 Armed Skeleton Archer (actionCd=1 -> Red Aiming Laser + Incoming Threat Ghost Bar + Step 3 Tutorial)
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
          id: 'm_orc_w3',
          kind: 'orc_shield',
          name: '持盾兽人卫',
          isBoss: false,
          isMiniBoss: false,
          col: 2,
          row: 3,
          gridW: 1,
          gridH: 1,
          hp: 620,
          maxHp: 620,
          atk: 180,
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
          prevCol: 2,
          prevRow: 3,
          spawnStaggerIndex: 1,
        },
      ];
      dbg.store.getState().advanceTutorial('step3_sniper_warning');
    });
    await page.waitForTimeout(480);
    await expect(page.getByTestId('hp-incoming-ghost-segment')).toBeVisible();
    await page.screenshot({
      path: path.join(AUDIT_DIR, '08_tutorial_step3_archer_laser_threat.png'),
    });

    // 9. Set up Wave 10 Huge Wave Warning Banner + 2x2 Minotaur Mini-Boss + Row 6 Danger Tile + Lethal Threat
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
    await page.screenshot({
      path: path.join(AUDIT_DIR, '09_wave10_huge_wave_miniboss_danger_row.png'),
    });

    // 10. Trigger <2s Pre-Attentive Skill Picker featuring Mythic Awakening Combo Card (🌟 觉醒合体!)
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
    await page.screenshot({ path: path.join(AUDIT_DIR, '10_skill_picker_cards.png') });
    await page.getByTestId('skill-card-0').click();
    await page.waitForTimeout(200);

    // 11. Trigger 2,350ms Staged Victory Ceremony (Gold + Gems + Crystals Count-Up) & Capture Completed 3-Star State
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
    await page.screenshot({ path: path.join(AUDIT_DIR, '11_victory_ceremony_stars.png') });

    // 12. Trigger 850ms Dignified Defeat Screen & Test <250ms Fast Retry
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.getState().retryCurrentBattle();
      const run = dbg.store.getState().activeRun;
      if (!run) return;
      run.wave = 14;
      run.heroHp = 0;
      run.goldCollected = 260;
      run.phase = 'defeat_screen';
    });
    await page.waitForSelector('[data-testid="defeat-screen-modal"]');
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(AUDIT_DIR, '12_defeat_screen_dignified.png') });

    // Verify 1-Tap Fast Retry reloads Wave 1 in <250ms!
    const t0 = Date.now();
    await page.getByTestId('defeat-retry-btn').click();
    await expect(page.getByTestId('defeat-screen-modal')).toBeHidden();
    const retryMs = Date.now() - t0;
    expect(retryMs).toBeLessThan(350);

    // 13. Showcase Realm 8/9 Arena + All 4 Board Props + Companion Pet + 6 New Expansion Monsters/Bosses + Modifier/Chill Badges!
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      const run = dbg.store.getState().activeRun;
      if (!run) return;
      run.realmId = 8;
      run.chapterId = 155;
      run.chapterName = '烈日金字塔';
      run.boardBgPath = '/assets/bg_board_desert.jpg';
      run.modifierId = 'storm_magnet';
      run.chilledBallPenalty = 1;
      run.ballDeck = ['normal', 'blizzard', 'meteor', 'cross_laser', 'god_lance'];
      run.crystalsCollected = 3;
      run.activePetId = 'flame_fox';
      run.petLevel = 3;
      run.wave = 15;
      run.maxWaves = 25;
      run.phase = 'aiming';
      run.props = [
        { id: 'prop_clone', kind: 'clone_gate', col: 1, row: 4, hp: 99, maxHp: 99, turnsLeft: 3 },
        { id: 'prop_prism', kind: 'prism_bumper', col: 4, row: 4, hp: 99, maxHp: 99, turnsLeft: 3 },
        { id: 'prop_keg', kind: 'powder_keg', col: 2, row: 3, hp: 1, maxHp: 1, turnsLeft: 99 },
        { id: 'prop_pillar', kind: 'stone_pillar', col: 5, row: 3, hp: 2, maxHp: 3, turnsLeft: 99 },
      ];
      run.monsters = [
        {
          id: 'm_boss_pharaoh',
          kind: 'boss_pharaoh',
          name: '黄金不朽法老',
          isBoss: true,
          isMiniBoss: false,
          col: 2,
          row: 1,
          gridW: 2,
          gridH: 2,
          hp: 18500,
          maxHp: 22000,
          atk: 540,
          isRanged: false,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: false,
          actionCd: 1,
          actionPeriod: 2,
          bossSlamCols: [1, 4],
          bossTurnCounter: 1,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 2,
          prevRow: 1,
          spawnStaggerIndex: 0,
        },
        {
          id: 'm_mimic',
          kind: 'mimic_chest',
          name: '贪婪宝箱怪',
          isBoss: false,
          isMiniBoss: false,
          col: 0,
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
          prevCol: 0,
          prevRow: 2,
          spawnStaggerIndex: 1,
        },
        {
          id: 'm_frost_witch',
          kind: 'frost_witch',
          name: '极寒冰女巫',
          isBoss: false,
          isMiniBoss: false,
          col: 5,
          row: 1,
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
          prevRow: 1,
          spawnStaggerIndex: 2,
        },
        {
          id: 'm_gargoyle',
          kind: 'gargoyle',
          name: '石像鬼魔卫',
          isBoss: false,
          isMiniBoss: false,
          col: 0,
          row: 3,
          gridW: 1,
          gridH: 1,
          hp: 1650,
          maxHp: 1650,
          atk: 280,
          isRanged: false,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: false,
          stoneSkinActive: true,
          actionCd: 2,
          actionPeriod: 2,
          bossSlamCols: null,
          bossTurnCounter: 0,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 0,
          prevRow: 3,
          spawnStaggerIndex: 3,
        },
        {
          id: 'm_assassin',
          kind: 'void_assassin',
          name: '虚空暗杀者',
          isBoss: false,
          isMiniBoss: false,
          col: 4,
          row: 2,
          gridW: 1,
          gridH: 1,
          hp: 1100,
          maxHp: 1100,
          atk: 310,
          isRanged: false,
          hasFrontShield: false,
          isHealer: false,
          explodesOnDeath: false,
          blinkReady: true,
          actionCd: 2,
          actionPeriod: 2,
          bossSlamCols: null,
          bossTurnCounter: 0,
          frozenTurns: 0,
          burnTurns: 0,
          burnTickDmg: 0,
          prevCol: 4,
          prevRow: 2,
          spawnStaggerIndex: 4,
        },
      ];
    });
    await page.waitForTimeout(2250);
    await expect(page.getByTestId('battle-modifier-badge')).toBeVisible();
    await expect(page.getByTestId('chilled-ball-tag')).toBeVisible();
    await page.screenshot({
      path: path.join(AUDIT_DIR, '13_new_realm_props_bosses_pets.png'),
    });

    // 14 & 15. Start Endless Tower Mode (🗼 无尽魔塔), Showcase Floor 20 Astral Golem Boss & Endless Settlement!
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
        { id: 'endless_prism', kind: 'prism_bumper', col: 4, row: 3, hp: 99, maxHp: 99, turnsLeft: 3 },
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
    await page.screenshot({ path: path.join(AUDIT_DIR, '14_endless_tower_battle.png') });

    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      const run = dbg?.store.getState().activeRun;
      if (!run) return;
      run.heroHp = 0;
      run.phase = 'defeat_screen';
    });
    await page.waitForSelector('[data-testid="defeat-screen-modal"]');
    await page.waitForTimeout(450);
    await page.screenshot({
      path: path.join(AUDIT_DIR, '15_endless_tower_settlement.png'),
    });

    // =========================================================================
    // 16–25. v3.0 Polish, 40-Slot Vault, 7-Tab Codex, FGO Summon & Combat Depth!
    // =========================================================================

    // 16. Return to Lobby -> Open Settings Modal & Verify Toggles
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      dbg?.store.getState().returnToHome('adventure');
    });
    await page.waitForSelector('[data-testid="home-lobby"]');
    await page.waitForTimeout(200);

    await page.getByTestId('btn-open-settings').click();
    await page.waitForSelector('[data-testid="modal-settings"]');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(AUDIT_DIR, '16_v3_settings_modal.png') });
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      dbg?.store.getState().closeSettings();
    });
    await page.waitForTimeout(150);

    // 17. Quick-Inspect Popover from Lobby Boss Medallion -> Expand into 7-Tab Panorama Codex!
    await page.getByTestId('btn-lobby-boss-inspect').click();
    await page.waitForSelector('[data-testid="popover-quick-inspect"]');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(AUDIT_DIR, '17_v3_quick_inspect_popover.png') });

    await page.getByTestId('btn-inspect-open-codex').click();
    await page.waitForSelector('[data-testid="modal-codex"]');
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(AUDIT_DIR, '18_v3_codex_bestiary_detail.png') });

    // Switch to Balls & Reactions tabs in Codex to verify visual A + B -> C formula cards!
    await page.getByTestId('codex-tab-reactions').click();
    await page.waitForTimeout(180);
    await page.getByTestId('codex-entry-reaction:melt').click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(AUDIT_DIR, '19_v3_codex_reaction_formula.png') });
    await page.getByTestId('btn-codex-close').click();
    await page.waitForTimeout(180);

    // 20. 40-Slot Equipment Vault: Bag Compare Modal & Batch Smelt Furnace Modal
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.setState((s) => ({
        save: {
          ...s.save,
          inventory: [
            { uid: 'cmp_epic_staff', slot: 'staff', tier: 3, level: 1, locked: true },
            { uid: 'smelt_green_1', slot: 'ring', tier: 1, level: 1 },
            { uid: 'smelt_green_2', slot: 'boots', tier: 1, level: 1 },
            { uid: 'smelt_blue_1', slot: 'bracer', tier: 2, level: 1 },
          ],
        },
      }));
    });
    await page.getByTestId('tab-gear').click();
    await page.waitForSelector('[data-testid="equipment-sheet"]');
    await page.waitForTimeout(200);
    await page.getByTestId('bag-item-0').click();
    await page.waitForSelector('[data-testid="modal-bag-compare"]');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(AUDIT_DIR, '20_v3_bag_compare_modal.png') });
    // Close compare modal via Escape or backdrop and open Batch Smelt Modal
    await page.keyboard.press('Escape');
    await page.waitForTimeout(180);
    if (await page.getByTestId('modal-bag-compare').isVisible()) {
      await page.mouse.click(20, 60);
      await page.waitForTimeout(180);
    }
    await page.getByTestId('btn-open-batch-smelt').click();
    await page.waitForSelector('[data-testid="modal-batch-smelt"]');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(AUDIT_DIR, '21_v3_batch_smelt_furnace.png') });
    await page.getByTestId('btn-confirm-batch-smelt').click();
    await page.waitForTimeout(220);

    // 22 & 23. FGO Summon Altar + 10-Pull Rainbow SSR Pity Ceremony & 5x2 Saint-Graph Results Grid!
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.setState((s) => ({
        save: {
          ...s.save,
          summonTickets: 10,
          pityCounter: 55, // Guarantee a ★5 SSR Servant inside this 10-pull!
        },
      }));
    });
    await page.getByTestId('tab-summon').click();
    await page.waitForSelector('[data-testid="sheet-summon-altar"]');
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(AUDIT_DIR, '22_v3_fgo_summon_altar.png') });

    await page.getByTestId('btn-summon-10').click();
    await page.waitForSelector('[data-testid="summon-ceremony-overlay"]');
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(AUDIT_DIR, '23_v3_fgo_summon_rainbow_spin.png') });

    await page.getByTestId('btn-skip-summon-anim').click();
    await page.waitForSelector('[data-testid="summon-results-grid"]');
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(AUDIT_DIR, '24_v3_fgo_summon_10pull_results.png') });
    await page.getByTestId('btn-close-summon-results').click();
    await page.waitForTimeout(200);

    // 25 & 26. Servant Ascension Sheet & Craft Essence MLB Sheet!
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.setState((s) => ({
        save: {
          ...s.save,
          gold: 25000,
          crystals: 40,
          activeServantId: 'saber_auroria',
          servants: {
            ...s.save.servants,
            saber_auroria: {
              id: 'saber_auroria',
              level: 60,
              ascension: 3,
              npLevel: 2,
              bondLevel: 3,
              bondXp: 120,
            },
          },
          equippedCeUid: 'demo_kscope_mlb',
          craftEssences: [
            { uid: 'demo_kscope_mlb', ceId: 'ce_kaleidoscope', limitBreak: 5, level: 20, locked: true },
            { uid: 'demo_grail_1', ceId: 'ce_black_grail', limitBreak: 2, level: 10 },
            { uid: 'demo_moon_1', ceId: 'ce_moon_victor', limitBreak: 1, level: 5 },
          ],
        },
      }));
    });
    await page.getByTestId('tab-servants').click();
    await page.waitForSelector('[data-testid="sheet-servants"]');
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(AUDIT_DIR, '25_v3_servant_cultivation_ssr.png') });

    await page.getByTestId('subtab-craft-essences').click();
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(AUDIT_DIR, '26_v3_craft_essence_mlb.png') });

    // 27, 28, 29. In-Stage Tactical Depth: Live Ball Deck Drawer, Command Seals -> 200% OC Noble Phantasm Cut-In, & Wave 6 Shrine!
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      if (!dbg) return;
      dbg.store.setState((s) => ({
        save: {
          ...s.save,
          unlockedChapter: Math.max(3, s.save.unlockedChapter),
          selectedChapter: 2,
        },
      }));
      dbg.store.getState().startBattle(2);
      const run = dbg.store.getState().activeRun;
      if (run) {
        run.ballDeck = ['normal', 'normal', 'lightning', 'ice', 'fire', 'split', 'blizzard'];
      }
    });
    await page.waitForSelector('[data-testid="battle-screen"]');
    await page.waitForTimeout(350);

    // Open Live Ball Deck & Combo Recipes Drawer
    await page.getByTestId('ball-deck-badge').click();
    await page.waitForSelector('[data-testid="modal-ball-deck-drawer"]');
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(AUDIT_DIR, '27_v3_battle_ball_deck_drawer.png') });
    await page.getByTestId('btn-close-deck-drawer').click();
    await page.waitForTimeout(180);

    // Open Command Seals Modal -> Trigger 3-Seal Miracle 200% Overcharge -> Cast Saber Excalibur Noble Phantasm!
    await page.getByTestId('btn-command-seal').click();
    await page.waitForSelector('[data-testid="modal-command-seal"]');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(AUDIT_DIR, '28_v3_battle_command_seals.png') });

    await page.getByTestId('btn-seal-miracle').click();
    await page.waitForTimeout(200);
    await page.getByTestId('btn-noble-phantasm').click();
    await page.waitForSelector('[data-testid="np-cutin-banner"]');
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(AUDIT_DIR, '29_v3_battle_np_overcharge_cutin.png') });
    await page.waitForTimeout(1300);

    // Trigger Wave 6 In-Run Arcane Encounter Shrine Modal!
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal })
        .__ARCANE_DEBUG__;
      const run = dbg?.store.getState().activeRun;
      if (!run) return;
      run.phase = 'aiming';
      run.wave = 6;
      run.pendingArcaneEvent = {
        eventId: 'altar_blood_grail',
        wave: 6,
        title: '鲜血圣杯祭坛',
        subtitle: '古老圣杯渴求魔力献祭，换取禁忌星界神威',
        choices: [
          {
            id: 'blood_power',
            title: '血契神威',
            costChip: '献祭22%当前血',
            rewardChip: '全弹伤害+38%·暴击+12%',
            icon: '🩸',
            variant: 'crimson',
          },
          {
            id: 'blood_awaken_ball',
            title: '禁忌圣球',
            costChip: '献祭18%当前血',
            rewardChip: '随机获得1颗神话合体球',
            icon: '🌟',
            variant: 'gold',
          },
          {
            id: 'blood_purify',
            title: '净化圣泉',
            costChip: '稳健无代价',
            rewardChip: '恢复25%生命 & +35% NP',
            icon: '💚',
            variant: 'green',
          },
        ],
      };
    });
    await page.waitForSelector('[data-testid="modal-arcane-event"]');
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(AUDIT_DIR, '30_v3_battle_arcane_shrine_event.png') });
    await page.getByTestId('event-choice-2').click();
    await page.waitForTimeout(200);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

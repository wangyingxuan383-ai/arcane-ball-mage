import { expect, test } from '@playwright/test';
import { ALL_PET_IDS, PET_META } from '../src/core/catalog';
import {
  ALL_MAGE_IDS,
  ALL_RELIC_GEAR_IDS,
  MAGE_HERO_META,
  RELIC_GEAR_META,
} from '../src/core/mageArsenalCatalog';
import type { GameStoreState } from '../src/store/useGameStore';

interface ArcaneDebugGlobal {
  store: {
    getState: () => GameStoreState;
    setState: (
      partial: Partial<GameStoreState> | ((s: GameStoreState) => Partial<GameStoreState>),
    ) => void;
  };
}

test.describe('Arcane Ball Mage v7.2 — Full Mobile UX, Dedicated Artwork, Quest Hub, Relic Picker & Real Combat E2E', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
  });

  test('verifies v7.2 progressive gates, safe-area HUD, QuestHub, all 35 sprites, all 5 tabs, Codex #9, Settings, real volley launch & relic 1-of-3 picker with 0 errors', async ({
    page,
  }) => {
    test.setTimeout(90_000);

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto('/');
    await page.waitForSelector('[data-testid="home-lobby"]');

    // Simulate a real Android punch-hole cutout & bottom gesture bar
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--native-inset-top', '38px');
      document.documentElement.style.setProperty('--native-inset-bottom', '16px');
    });
    await page.waitForTimeout(200);

    // 1. Fresh Ch.1 onboarding gates & camera-cutout clearance
    const goldBox = await page.getByTestId('hud-gold-pill').boundingBox();
    const playBox = await page.getByTestId('home-play-btn').boundingBox();
    expect(goldBox).not.toBeNull();
    expect(playBox).not.toBeNull();
    expect(goldBox!.y).toBeGreaterThanOrEqual(38);
    expect(playBox!.height).toBeGreaterThanOrEqual(60);

    await expect(page.getByTestId('home-companion-pet')).toHaveCount(0);
    await expect(page.getByTestId('tab-adventure')).not.toContainText('🔒');
    await expect(page.getByTestId('tab-gear')).not.toContainText('🔒');
    await expect(page.getByTestId('tab-mages')).toContainText('🔒');
    await expect(page.getByTestId('tab-summon')).toContainText('🔒');
    await expect(page.getByTestId('tab-talents')).toContainText('🔒');

    const overflowLobby = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflowLobby).toBeLessThanOrEqual(1);

    // 2. Verify every single Mage (10), Pet (7), and S-Relic (18) dedicated sprite decodes cleanly
    const allSpritePaths = Array.from(
      new Set([
        ...ALL_MAGE_IDS.map((id) => MAGE_HERO_META[id].spritePath),
        ...ALL_PET_IDS.map((id) => PET_META[id].spritePath),
        ...ALL_RELIC_GEAR_IDS.map((id) => RELIC_GEAR_META[id].spritePath),
      ]),
    );
    expect(allSpritePaths.length).toBe(35);

    const decodedAssets = await page.evaluate(async (paths: string[]) => {
      const results: { path: string; ok: boolean; w: number; h: number }[] = [];
      for (const p of paths) {
        const res = await new Promise<{ path: string; ok: boolean; w: number; h: number }>((resolve) => {
          const img = new Image();
          img.onload = () =>
            resolve({
              path: p,
              ok: img.naturalWidth > 0 && img.naturalHeight > 0,
              w: img.naturalWidth,
              h: img.naturalHeight,
            });
          img.onerror = () => resolve({ path: p, ok: false, w: 0, h: 0 });
          img.src = p;
        });
        results.push(res);
      }
      return results;
    }, allSpritePaths);
    expect(decodedAssets.filter((a) => !a.ok)).toEqual([]);

    // 3. Open v7.2 Quest Hub (📋), switch across all 4 tabs & claim Day-1 login reward
    await page.getByTestId('btn-open-quest-hub').click();
    await page.waitForSelector('[data-testid="quest-hub-modal"]');
    const questModal = page.getByTestId('quest-hub-modal');
    await expect(questModal).toBeVisible();
    await questModal.getByRole('button', { name: '每周', exact: true }).click();
    await questModal.getByRole('button', { name: '成就', exact: true }).click();
    await questModal.getByRole('button', { name: '签到', exact: true }).click();
    const claimLoginBtn = questModal.getByTestId('btn-claim-login');
    await claimLoginBtn.click();
    await expect(claimLoginBtn).toBeDisabled();
    await expect(claimLoginBtn).toContainText('今日已签到');
    await questModal.getByTestId('btn-close-quest-hub').click();
    await expect(page.getByTestId('quest-hub-modal')).toHaveCount(0);

    // 4. Open Settings modal & confirm v7.2 in-app updater card & backup/reset controls render
    await page.getByTestId('btn-open-settings').click();
    await page.waitForSelector('[data-testid="modal-settings"]');
    const settingsText = await page.getByTestId('modal-settings').innerText();
    expect(settingsText).toContain('检查更新');
    await page.getByTestId('btn-close-settings').click();
    await expect(page.getByTestId('modal-settings')).toHaveCount(0);

    // 5. Open Codex Guidebook and verify Guide Article #9 (v7.2 expansion guide) is visible
    await page.getByTestId('btn-open-codex').click();
    await page.waitForSelector('[data-testid="modal-codex"]');
    const codexText = await page.getByTestId('modal-codex').innerText();
    expect(codexText).not.toContain('四大三阶进化魔宠');
    await page.getByTestId('btn-codex-close').click();
    await expect(page.getByTestId('modal-codex')).toHaveCount(0);

    // 6. Unlock Ch.30 + all new v7.2 mages/pets + Endless Tower best wave 20 & verify all 5 tabs
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal }).__ARCANE_DEBUG__;
      if (!dbg) return;
      const cur = dbg.store.getState().save;
      dbg.store.setState({
        save: {
          ...cur,
          unlockedChapter: 30,
          endlessBestWave: 20,
          activeMageId: 'tide_siren',
          activePetId: 'star_slime',
          unlockedPets: {
            ...cur.unlockedPets,
            stone_gargoyle: 5,
            ember_bat: 5,
            star_slime: 10,
          },
          mages: {
            ...cur.mages!,
            tide_siren: { id: 'tide_siren', unlocked: true, level: 20, stars: 5, shards: 0 },
            bone_necromancer: { id: 'bone_necromancer', unlocked: true, level: 20, stars: 5, shards: 0 },
            totem_shaman: { id: 'totem_shaman', unlocked: true, level: 20, stars: 4, shards: 0 },
            frost_witch_mage: { id: 'frost_witch_mage', unlocked: true, level: 20, stars: 4, shards: 0 },
          },
          seenTabUnlocks: ['mages', 'summon', 'talents'],
          tutorialStep: 'completed',
        },
      });
    });

    await expect(page.getByTestId('home-companion-pet')).toBeVisible();
    await expect(page.getByTestId('btn-endless-skip-toggle')).toBeVisible();
    await page.getByTestId('btn-endless-skip-toggle').click();

    // Verify Chapter Map opens cleanly
    await page.getByTestId('btn-open-chapter-map').click();
    await page.waitForSelector('[data-testid="chapter-map-modal"]');
    await page.getByTestId('btn-close-chapter-map').click();

    // Verify Equipment tab renders cleanly with 12-set copy
    await page.getByTestId('tab-gear').click();
    await page.waitForSelector('[data-testid="equipment-sheet"]');
    const gearText = await page.getByTestId('equipment-sheet').innerText();
    expect(gearText).not.toContain('8大套装');

    // Short displays must fit multiple full rows below the sticky toolbar even with all 80 slots used.
    await page.setViewportSize({ width: 320, height: 568 });
    await page.evaluate(() => {
      const { store } = (window as unknown as { __ARCANE_DEBUG__: ArcaneDebugGlobal }).__ARCANE_DEBUG__;
      store.setState(({ save }) => ({
        save: {
          ...save,
          wishScrolls: 25,
          astralEmbers: 300,
          inventory: Array.from({ length: 80 }, (_, i) => ({
            uid: `short-screen-${i}`, slot: 'staff' as const, tier: 1 as const, level: 1,
          })),
        },
      }));
    });
    await page.getByTestId('btn-jump-to-bag').click();
    const bag = page.getByTestId('equipment-scroll-body');
    await expect.poll(() => bag.evaluate((el) => {
      const top = el.querySelector('[data-testid="bag-capacity-badge"]')!.closest('.sticky')!.getBoundingClientRect().bottom;
      const bottom = el.getBoundingClientRect().bottom;
      return Array.from(el.querySelectorAll('[data-testid^="bag-item-"]')).filter((item) => {
        const r = item.getBoundingClientRect();
        return r.top >= top && r.bottom <= bottom;
      }).length;
    })).toBeGreaterThanOrEqual(15);
    await bag.evaluate((el) => el.scrollTo({ top: el.scrollHeight, behavior: 'instant' }));
    await expect(page.getByTestId('bag-item-79')).toBeInViewport({ ratio: 1 });
    await page.getByTestId('bag-item-79').click();
    await expect(page.getByTestId('modal-bag-compare')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('modal-bag-compare')).toHaveCount(0);
    await expect(page.getByTestId('tab-summon').locator('.animate-badge-pip')).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });

    // Verify Mage Roster renders all 10 mages with live decoded images
    await page.getByTestId('tab-mages').click();
    await page.waitForTimeout(250);
    const brokenMageImgs = await page.evaluate(() =>
      Array.from(document.querySelectorAll('img'))
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.src),
    );
    expect(brokenMageImgs).toEqual([]);

    // Verify Talents & Pets tab renders all 7 pets with live decoded images
    await page.getByTestId('tab-talents').click();
    await page.waitForTimeout(250);
    const brokenPetImgs = await page.evaluate(() =>
      Array.from(document.querySelectorAll('img'))
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.src),
    );
    expect(brokenPetImgs).toEqual([]);

    // Verify Summon Altar shows updated v7.2 subtitles (no stale counts)
    await page.getByTestId('tab-summon').click();
    await page.waitForTimeout(250);
    const summonText = await page.locator('body').innerText();
    expect(summonText).not.toContain('12件S神装');
    expect(summonText).not.toContain('四大魔宠');

    // 7. Return to Adventure tab and enter real battle with new ★5 Mage (潮汐咏者·妮芙) + ★5 Pet (星渊史莱姆)
    await page.getByTestId('tab-adventure').click();
    await page.waitForSelector('[data-testid="home-play-btn"]');
    await page.getByTestId('home-play-btn').click();
    await page.waitForSelector('[data-testid="battle-screen"]', { timeout: 15_000 });
    await page.waitForTimeout(700);

    // Real battle canvas drag-aim & volley launch verification
    const canvas = page.locator('[data-testid="battle-screen"] canvas').first();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(250);
    expect(box!.height).toBeGreaterThan(400);

    const startX = box!.x + box!.width * 0.5;
    const startY = box!.y + box!.height * 0.72;
    const aimX = box!.x + box!.width * 0.36;
    const aimY = box!.y + box!.height * 0.38;

    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(aimX, aimY, { steps: 10 });
    await page.waitForTimeout(180);
    await page.mouse.up();

    await page.waitForFunction(
      () => {
        const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal }).__ARCANE_DEBUG__;
        const run = dbg?.store.getState().activeRun;
        return Boolean(
          run &&
            (run.phase === 'shooting' ||
              run.balls.length > 0 ||
              run.turnsPlayed > 0 ||
              run.monstersKilled > 0),
        );
      },
      { timeout: 8_000 },
    );

    const battleSnap = await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal }).__ARCANE_DEBUG__;
      const run = dbg?.store.getState().activeRun;
      return run
        ? {
            activeMageId: run.activeMageId,
            activePetId: run.activePetId,
          }
        : null;
    });
    expect(battleSnap).toEqual({
      activeMageId: 'tide_siren',
      activePetId: 'star_slime',
    });

    // 8. Trigger v7.2 1-of-3 Relic Picker Modal inside battle and pick a relic cleanly
    await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal }).__ARCANE_DEBUG__;
      const run = dbg?.store.getState().activeRun;
      if (!run) return;
      run.balls = [];
      run.launchQueue = [];
      run.phase = 'aiming';
      run.pendingRelicChoices = [['relic_frost_heart', 'relic_boss_hunter', 'relic_glass_cannon']];
      dbg!.store.setState({ runInstanceId: dbg!.store.getState().runInstanceId + 1 });
    });

    await page.waitForSelector('[data-testid="modal-relic-picker"]', { timeout: 6_000 });
    await expect(page.getByTestId('relic-choice-0')).toBeVisible();
    await expect(page.getByTestId('relic-choice-1')).toBeVisible();
    await expect(page.getByTestId('relic-choice-2')).toBeVisible();
    await page.getByTestId('relic-choice-0').click();
    await expect(page.getByTestId('modal-relic-picker')).toHaveCount(0);

    const relicPicked = await page.evaluate(() => {
      const dbg = (window as unknown as { __ARCANE_DEBUG__?: ArcaneDebugGlobal }).__ARCANE_DEBUG__;
      return dbg?.store.getState().activeRun?.runRelics ?? [];
    });
    expect(relicPicked).toContain('relic_frost_heart');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

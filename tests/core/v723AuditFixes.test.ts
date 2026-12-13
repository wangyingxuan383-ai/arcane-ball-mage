import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getCodexEntryById } from '../../src/core/codexCatalog';
import {
  castActiveMageNova,
  computeIncomingThreat,
  createCombatRun,
  fireVolley,
  stepCombatSimulation,
} from '../../src/core/combatEngine';
import {
  MAX_INVENTORY_CAPACITY,
  gridCellCenter,
  type CombatRunState,
  type GearItemData,
  type MonsterEntity,
  type MonsterKind,
  type PersistentSave,
} from '../../src/core/contracts';
import {
  MAX_ENEMY_TURN_HP_LOSS_SHARE,
  enterEnemyAttackPhase,
  enterEnemyMarchPhase,
} from '../../src/core/engine/enemyPhaseAndThreat';
import {
  ULT_CHARGE_EFFICIENCY_CAP,
  addManaCharge,
  applyRunRelicGrant,
  computeRunRelicTargetMult,
  rollRunRelicCandidates,
} from '../../src/core/engine/engineTypesAndState';
import { advanceWaveWithHeal } from '../../src/core/engine/propsAndWaves';
import { MAGE_HERO_META, RUN_RELIC_META } from '../../src/core/mageArsenalCatalog';
import {
  APP_CURRENT_VERSION,
  parseGitHubReleasePayload,
} from '../../src/platform/appUpdater';
import { parseAutoSavedRunJson } from '../../src/store/checkpointPersistence';
import {
  insertGearDropIntoInventory,
  mergeThreeInOneState,
} from '../../src/store/gearVaultLogic';
import {
  performSummonPull,
  selectSmartMageShardRecipient,
} from '../../src/store/mageSummonLogic';
import { HARD_PITY_CAP } from '../../src/store/storeSelectorsAndBadges';
import {
  buildDefaultMagesRecord,
  createStarterSave,
} from '../../src/store/useGameStore';

function makeMonster(
  o: Partial<MonsterEntity> & { id: string; kind: MonsterKind; col: number; row: number },
): MonsterEntity {
  return {
    id: o.id,
    kind: o.kind,
    name: o.name ?? o.kind,
    isBoss: Boolean(o.isBoss),
    isMiniBoss: Boolean(o.isMiniBoss),
    isElite: Boolean(o.isElite),
    affixes: o.affixes,
    col: o.col,
    row: o.row,
    gridW: o.gridW ?? 1,
    gridH: o.gridH ?? 1,
    hp: o.hp ?? 100_000,
    maxHp: o.maxHp ?? 100_000,
    atk: o.atk ?? 200,
    isRanged: Boolean(o.isRanged),
    hasFrontShield: false,
    isHealer: Boolean(o.isHealer),
    explodesOnDeath: false,
    actionCd: o.actionCd ?? 1,
    actionPeriod: o.actionPeriod ?? (o.isBoss || o.isMiniBoss ? 1 : 0),
    bossSlamCols: o.bossSlamCols ?? null,
    bossTurnCounter: o.bossTurnCounter ?? 0,
    breakGauge: o.breakGauge,
    breakMax: o.breakMax,
    bossStunnedTurns: o.bossStunnedTurns ?? 0,
    bossFreezeResistTurns: o.bossFreezeResistTurns ?? 0,
    phase2Triggered: o.phase2Triggered ?? false,
    frozenTurns: o.frozenTurns ?? 0,
    paralyzedTurns: o.paralyzedTurns ?? 0,
    superconductTurns: o.superconductTurns ?? 0,
    burnTurns: o.burnTurns ?? 0,
    burnTickDmg: o.burnTickDmg ?? 0,
    prevCol: o.col,
    prevRow: o.row,
    spawnStaggerIndex: 0,
  };
}

function buildSave(overrides: Partial<PersistentSave> = {}): PersistentSave {
  return {
    ...createStarterSave(),
    unlockedChapter: 12,
    gems: 5000,
    gold: 5000,
    crystals: 200,
    wishScrolls: 10,
    ...overrides,
  };
}

describe('v7.2.3 deep audit regression suite', () => {
  it('keeps package.json, APP_CURRENT_VERSION, and android/app/build.gradle versionName 3-way synced', () => {
    const rootDir = resolve(__dirname, '../..');
    const pkg = JSON.parse(readFileSync(resolve(rootDir, 'package.json'), 'utf8')) as {
      version: string;
    };
    const gradle = readFileSync(resolve(rootDir, 'android/app/build.gradle'), 'utf8');
    const gradleVersionName = /versionName\s+"([^"]+)"/.exec(gradle)?.[1];
    const gradleVersionCode = Number(/versionCode\s+(\d+)/.exec(gradle)?.[1] ?? 0);

    expect(APP_CURRENT_VERSION).toBe(pkg.version);
    expect(gradleVersionName).toBe(pkg.version);
    expect(gradleVersionCode).toBeGreaterThanOrEqual(15);
  });

  it('scales fractional +1 mana charge up to ULT_CHARGE_EFFICIENCY_CAP = 1.85', () => {
    expect(ULT_CHARGE_EFFICIENCY_CAP).toBe(1.85);
    const run = createCombatRun(10, buildSave(), 101);
    run.manaCharge = 0;
    run.ultChargeMultiplier = 1.5;
    run.runRelics = ['relic_mana_chalice'];

    // 1.5 * 1.35 = 2.025 -> clamped to 1.85, retaining fractional precision
    addManaCharge(run, 1, true);
    expect(run.manaCharge).toBeCloseTo(1.85, 2);
  });

  it('clamps Pharaoh shieldBreakMult=2 slam damage within the 50%/turn max HP loss budget', () => {
    const run = createCombatRun(25, buildSave({ unlockedChapter: 26 }), 202);
    run.heroMaxHp = 1000;
    run.heroHp = 1000;
    run.heroShield = 100;
    run.heroX = 270;
    run.monsters = [
      makeMonster({
        id: 'pharaoh_1',
        kind: 'boss_pharaoh',
        isBoss: true,
        col: 2,
        row: 2,
        gridW: 2,
        gridH: 2,
        atk: 5000,
        actionCd: 1,
        bossSlamCols: [0, 1, 2, 3, 4, 5],
      }),
    ];

    enterEnemyAttackPhase(run);
    expect(run.heroHp).toBeGreaterThanOrEqual(
      Math.round(run.heroMaxHp * (1 - MAX_ENEMY_TURN_HP_LOSS_SHARE)),
    );
  });

  it('prevents burn DoT ticks from infinitely extending mech_wildfire, draining mana on mana_drain, or incrementing combo', () => {
    const run = createCombatRun(15, buildSave({ unlockedChapter: 16 }), 303);
    run.ownedSkills = { mech_wildfire: 1 };
    run.manaCharge = 50;
    run.combo = 4;
    const elite = makeMonster({
      id: 'elite_burn',
      kind: 'orc_shield',
      isElite: true,
      affixes: ['mana_drain'],
      col: 2,
      row: 3,
      hp: 5000,
      maxHp: 5000,
      burnTurns: 2,
      burnTickDmg: 150,
    });
    run.monsters = [elite];

    enterEnemyAttackPhase(run);
    expect(elite.burnTurns).toBe(1);
    expect(run.manaCharge).toBe(50);
    expect(run.combo).toBe(4);
  });

  it('triggers relic_second_wind on non-hit HP drops and matches computeIncomingThreat 1:1 on lethal breaches', () => {
    const runNonHit = createCombatRun(10, buildSave(), 404);
    runNonHit.heroMaxHp = 1000;
    runNonHit.heroHp = 230; // 230 / 800 = 28.75% < 30% after glass cannon -20% maxHp
    applyRunRelicGrant(runNonHit, 'relic_second_wind');
    applyRunRelicGrant(runNonHit, 'relic_glass_cannon');
    expect(runNonHit.secondWindUsed).toBe(true);
    expect(runNonHit.heroHp).toBe(230 + Math.round(800 * 0.3));

    const runBreach = createCombatRun(10, buildSave(), 405);
    runBreach.heroMaxHp = 1000;
    runBreach.heroHp = 450;
    runBreach.heroShield = 0;
    runBreach.robeWaveHealRatio = 0;
    runBreach.runRelics = ['relic_second_wind'];
    runBreach.secondWindUsed = false;
    runBreach.monsters = [
      makeMonster({
        id: 'breacher_1',
        kind: 'slime',
        col: 1,
        row: 7,
        hp: 500,
        maxHp: 500,
        atk: 300,
      }),
      makeMonster({
        id: 'anchor_stay',
        kind: 'slime',
        col: 4,
        row: 1,
        hp: 500,
        maxHp: 500,
        atk: 50,
      }),
    ];

    const preview = computeIncomingThreat(runBreach);
    const hpBefore = runBreach.heroHp;
    enterEnemyAttackPhase(runBreach);
    enterEnemyMarchPhase(runBreach);
    const actualNetHpLoss = Math.max(0, hpBefore - runBreach.heroHp);
    expect(runBreach.secondWindUsed).toBe(true);
    expect(preview.afterShieldHpLoss).toBe(actualNetHpLoss);
  });

  it('activates v7.2 mage kits: totem_shaman paralysis, bone_necromancer/tide_siren/frost_witch_mage ★5 awakenings & wave shield', () => {
    const mages = buildDefaultMagesRecord();
    for (const id of ['totem_shaman', 'bone_necromancer', 'tide_siren', 'frost_witch_mage'] as const) {
      mages[id] = { id, unlocked: true, stars: 5, shards: 0, level: 20 };
    }
    const baseSave = buildSave({ unlockedChapter: 25, mages });

    // 1) totem_shaman normal ball hit AND ultimate apply paralyzedTurns >= 2 and ★3+ target damage mult
    const shamanRun = createCombatRun(
      12,
      { ...baseSave, activeMageId: 'totem_shaman' },
      501,
    );
    shamanRun.ballDeck = ['normal'];
    shamanRun.monsters = [
      makeMonster({
        id: 'shaman_dummy',
        kind: 'orc_shield',
        col: 2,
        row: 5,
        hp: 100_000,
        maxHp: 100_000,
      }),
    ];
    shamanRun.props = [];
    shamanRun.heroX = gridCellCenter(2, 5).x;
    fireVolley(shamanRun, { x: 0, y: -1 });
    for (let i = 0; i < 60 && shamanRun.phase === 'shooting'; i += 1) {
      stepCombatSimulation(shamanRun, 1 / 60);
      if ((shamanRun.monsters[0]?.paralyzedTurns ?? 0) >= 2) break;
    }
    const target = shamanRun.monsters[0]!;
    expect(target.paralyzedTurns ?? 0).toBeGreaterThanOrEqual(2);
    expect(computeRunRelicTargetMult(shamanRun, target)).toBeGreaterThan(1.1);
    target.paralyzedTurns = 0;
    shamanRun.phase = 'aiming';
    shamanRun.manaCharge = 100;
    expect(castActiveMageNova(shamanRun)).toBe(true);
    expect(target.paralyzedTurns ?? 0).toBeGreaterThanOrEqual(2);

    // 2) bone_necromancer ★5 volley appends god_lance awakening ball
    const necroRun = createCombatRun(
      12,
      { ...baseSave, activeMageId: 'bone_necromancer' },
      502,
    );
    fireVolley(necroRun, { x: 0, y: -1 });
    const necroLaunchedKinds = [
      ...necroRun.balls.map((b) => b.kind),
      ...necroRun.launchQueue,
    ];
    expect(necroLaunchedKinds).toContain('god_lance');

    // 3) tide_siren ★5 volley appends blizzard awakening ball
    const sirenRun = createCombatRun(
      12,
      { ...baseSave, activeMageId: 'tide_siren' },
      503,
    );
    fireVolley(sirenRun, { x: 0, y: -1 });
    const sirenLaunchedKinds = [
      ...sirenRun.balls.map((b) => b.kind),
      ...sirenRun.launchQueue,
    ];
    expect(sirenLaunchedKinds).toContain('blizzard');

    // 4) frost_witch_mage grants 6% wave shield & ★5 even-turn frostfire_orb awakening
    const witchRun = createCombatRun(
      12,
      { ...baseSave, activeMageId: 'frost_witch_mage' },
      504,
    );
    witchRun.heroShield = 0;
    advanceWaveWithHeal(witchRun);
    expect(witchRun.heroShield).toBeGreaterThanOrEqual(Math.round(witchRun.heroMaxHp * 0.06));
    witchRun.turnsPlayed = 2; // even turnsPlayed cadence (same as arcane_apprentice)
    witchRun.phase = 'aiming';
    fireVolley(witchRun, { x: 0, y: -1 });
    const witchLaunchedKinds = [
      ...witchRun.balls.map((b) => b.kind),
      ...witchRun.launchQueue,
    ];
    expect(witchLaunchedKinds).toContain('frostfire_orb');
  });

  it('orders non-cursed relics ahead of cursed relics in rollRunRelicCandidates', () => {
    const run = createCombatRun(15, buildSave({ unlockedChapter: 16 }), 601);
    for (let salt = 1; salt <= 40; salt += 1) {
      const candidates = rollRunRelicCandidates(run, salt, false, 3);
      const firstCursedIdx = candidates.findIndex((id) => RUN_RELIC_META[id].rarity === 'cursed');
      if (firstCursedIdx >= 0) {
        for (let j = firstCursedIdx; j < candidates.length; j += 1) {
          expect(RUN_RELIC_META[candidates[j]!].rarity).toBe('cursed');
        }
      }
    }
  });

  it('displaces unlocked T1/T2 fodder on 80/80 full bag while protecting protectedUid', () => {
    const protectedItem: GearItemData = {
      uid: 'reforge_target_t1',
      slot: 'staff',
      tier: 1,
      level: 1,
    };
    const sacrificeItem: GearItemData = {
      uid: 'unlocked_t1_fodder',
      slot: 'robe',
      tier: 1,
      level: 1,
    };
    const lockedFillers: GearItemData[] = Array.from(
      { length: MAX_INVENTORY_CAPACITY - 2 },
      (_, idx) => ({
        uid: `locked_${idx}`,
        slot: 'ring',
        tier: 3,
        level: 5,
        locked: true,
      }),
    );
    const fullBag = [protectedItem, sacrificeItem, ...lockedFillers];
    expect(fullBag).toHaveLength(MAX_INVENTORY_CAPACITY);

    const incomingEpicSet: GearItemData = {
      uid: 'new_epic_set_t3',
      slot: 'crown',
      tier: 3,
      level: 1,
      setId: 'frost_soul',
    };

    const res = insertGearDropIntoInventory(fullBag, incomingEpicSet, false, protectedItem.uid);
    expect(res.addedToBag).toBe(true);
    expect(res.autoSmelted).toBe(true);
    expect(res.nextInventory).toHaveLength(MAX_INVENTORY_CAPACITY);
    expect(res.nextInventory.some((g) => g.uid === incomingEpicSet.uid)).toBe(true);
    expect(res.nextInventory.some((g) => g.uid === protectedItem.uid)).toBe(true);
    expect(res.nextInventory.some((g) => g.uid === sacrificeItem.uid)).toBe(false);
  });

  it('gates selectSmartMageShardRecipient by unlockChapter and grants ice_dragon on Ch.6-8 Pet Banner ★5 pity', () => {
    const mages = buildDefaultMagesRecord();
    mages.arcane_apprentice = {
      id: 'arcane_apprentice',
      unlocked: true,
      stars: 5,
      shards: 0,
      level: 20,
    };
    const earlyChapter = 5;
    for (let seed = 1; seed <= 25; seed += 1) {
      const picked = selectSmartMageShardRecipient(
        mages,
        'arcane_apprentice',
        seed * 7919,
        earlyChapter,
      );
      const unlockCh = MAGE_HERO_META[picked.targetMageId].unlockChapter ?? 0;
      expect(unlockCh).toBeLessThanOrEqual(earlyChapter);
    }

    // Ch.6-8 Pet Banner ★5 pity at HARD_PITY_CAP - 1 -> 75% pet branch rolls ice_dragon (+2 levels) instead of 0%
    let iceDragonPityHits = 0;
    for (let s = 1; s <= 12; s += 1) {
      const petPitySave = buildSave({
        unlockedChapter: 7,
        gems: 1000,
        gachaRngState: s * 104729,
        pityByBanner: {
          banner_sanctuary: HARD_PITY_CAP - 1,
        },
      });
      const pullRes = performSummonPull(petPitySave, 'banner_sanctuary', 1, '2026-12-13');
      expect(pullRes.result.ok).toBe(true);
      expect(pullRes.result.rolls).toHaveLength(1);
      const roll = pullRes.result.rolls[0]!;
      expect(roll.rarity).toBe(5);
      if (roll.kind === 'pet') {
        expect(roll.id).toBe('ice_dragon');
        expect(pullRes.nextSave.unlockedPets.ice_dragon).toBeGreaterThanOrEqual(2);
        iceDragonPityHits += 1;
      }
    }
    expect(iceDragonPityHits).toBeGreaterThanOrEqual(5);
  });

  it('allows manual 3-in-1 T4->T5 merge on a locked bag anchor and resolves set_gear:* codex aliases', () => {
    const anchor: GearItemData = {
      uid: 't4_locked_anchor',
      slot: 'staff',
      tier: 4,
      level: 15,
      locked: true,
      setId: 'frost_soul',
    };
    const fodderA: GearItemData = {
      uid: 't4_fodder_a',
      slot: 'staff',
      tier: 4,
      level: 1,
    };
    const fodderB: GearItemData = {
      uid: 't4_fodder_b',
      slot: 'staff',
      tier: 4,
      level: 1,
    };
    const save = buildSave({
      inventory: [anchor, fodderA, fodderB],
    });

    const merged = mergeThreeInOneState(save, anchor.uid);
    expect(merged.merged).toBe(true);
    expect(merged.resultItem).not.toBeNull();
    expect(merged.resultItem!.tier).toBe(5);
    expect(merged.resultItem!.locked).toBe(true);
    expect(merged.resultItem!.slot).toBe('staff');
    expect(merged.resultItem!.setId).toBe('frost_soul');
    // Auto-equipped into the unlocked staff slot while archiving the starter T1 staff
    expect(merged.nextSave.equipped.staff?.tier).toBe(5);
    expect(merged.nextSave.inventory).toHaveLength(1);

    const aliasedEntry = getCodexEntryById('set_gear:frost_soul');
    expect(aliasedEntry?.id).toBe('gear_set:frost_soul');
  });

  it('sanitizes NaN gearExtras and invalid ballTiers keys during checkpoint deserialization', () => {
    const run = createCombatRun(8, buildSave(), 707);
    const corrupted = JSON.parse(JSON.stringify(run)) as CombatRunState & {
      checkpointVersion: number;
    };
    corrupted.checkpointVersion = 2;
    (corrupted as unknown as Record<string, unknown>).gearExtras = {
      fire: 'NaN',
      frost: null,
      thunder: 0.25,
      pierce: 0,
      pet: 0,
      killHeal: 0,
    };
    (corrupted as unknown as Record<string, unknown>).ballTiers = {
      fire: 2,
      nonexistent_ball_kind: 99,
      ice: 'NaN',
    };

    const restored = parseAutoSavedRunJson(JSON.stringify(corrupted));
    expect(restored).not.toBeNull();
    expect(Number.isFinite(restored!.gearExtras!.fire)).toBe(true);
    expect(restored!.gearExtras!.fire).toBe(0);
    expect(restored!.gearExtras!.thunder).toBe(0.25);
    expect(restored!.ballTiers!.fire).toBe(2);
    expect('nonexistent_ball_kind' in (restored!.ballTiers ?? {})).toBe(false);
  });

  it('extracts semver from Chinese release titles and prefers *-release.apk in parseGitHubReleasePayload', () => {
    const parsed = parseGitHubReleasePayload(
      {
        name: '秘术弹珠法师 v9.1.0 正式版',
        body: '修复与优化',
        html_url: 'https://github.com/wangyingxuan383-ai/arcane-ball-mage/releases/tag/v9.1.0',
        assets: [
          {
            name: 'arcane-ball-mage-v9.1.0-debug.apk',
            size: 55_000_000,
            browser_download_url:
              'https://github.com/wangyingxuan383-ai/arcane-ball-mage/releases/download/v9.1.0/arcane-ball-mage-v9.1.0-debug.apk',
          },
          {
            name: 'arcane-ball-mage-v9.1.0-release.apk',
            size: 51_000_000,
            browser_download_url:
              'https://github.com/wangyingxuan383-ai/arcane-ball-mage/releases/download/v9.1.0/arcane-ball-mage-v9.1.0-release.apk',
          },
        ],
      },
      '7.2.2',
      true,
    );

    expect(parsed.hasUpdate).toBe(true);
    expect(parsed.latestVersion).toBe('v9.1.0');
    expect(parsed.apkFileName).toBe('arcane-ball-mage-v9.1.0-release.apk');
  });
});

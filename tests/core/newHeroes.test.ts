import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_PET_IDS, PET_META } from '../../src/core/catalog';
import { createCombatRun, castActiveMageNova } from '../../src/core/combatEngine';
import { damageMonster, triggerCompanionPetSupport } from '../../src/core/engine/damageAndMonsters';
import {
  ALL_GEAR_SET_IDS,
  ALL_MAGE_IDS,
  ALL_RELIC_GEAR_IDS,
  BASE_AFFIX_KINDS,
  BONUS_AFFIX_KINDS,
  MAGE_HERO_META,
  RELIC_GEAR_META,
  getDailySummonBanner,
  rollDeterministicAffixes,
  rollDeterministicSetId,
} from '../../src/core/mageArsenalCatalog';
import { MAGE_SPRITE_PATHS, PET_SPRITE_PATHS } from '../../src/render/GroundedPuppet';
import type { MageHeroId, PetId } from '../../src/core/contracts';
import { createStarterSave } from '../../src/store/useGameStore';

function saveWith(mage?: MageHeroId, pet?: PetId) {
  const save = createStarterSave();
  save.unlockedChapter = 30;
  if (mage) {
    save.mages = { ...save.mages!, [mage]: { id: mage, unlocked: true, level: 20, stars: 5, shards: 0 } };
    save.activeMageId = mage;
  }
  if (pet) {
    save.unlockedPets[pet] = 10;
    save.activePetId = pet;
  }
  return save;
}

describe('v7.2 new mages & pets', () => {
  for (const mage of ['tide_siren', 'bone_necromancer', 'totem_shaman', 'frost_witch_mage'] as MageHeroId[]) {
    it(`${mage}: starter balls and ultimate deal damage`, () => {
      const run = createCombatRun(5, saveWith(mage), 'campaign', 777);
      expect(run.activeMageId).toBe(mage);
      expect(run.ballDeck.some((k) => k !== 'normal')).toBe(true);
      for (const m of run.monsters) m.hp = m.maxHp = 1_000_000;
      run.manaCharge = 100;
      const before = run.monsters.reduce((a, m) => a + m.hp, 0);
      expect(castActiveMageNova(run)).toBe(true);
      const after = run.monsters.reduce((a, m) => a + m.hp, 0);
      expect(after).toBeLessThan(before);
    });
  }

  for (const pet of ['stone_gargoyle', 'ember_bat', 'star_slime'] as PetId[]) {
    it(`${pet}: active skill fires`, () => {
      const run = createCombatRun(5, saveWith(undefined, pet), 'campaign', 778);
      expect(run.activePetId).toBe(pet);
      for (const m of run.monsters) m.hp = m.maxHp = 1_000_000;
      run.heroHp = Math.round(run.heroMaxHp * 0.5);
      run.petCastCd = 1;
      const before = run.monsters.reduce((a, m) => a + m.hp, 0);
      triggerCompanionPetSupport(run);
      expect(run.monsters.reduce((a, m) => a + m.hp, 0)).toBeLessThan(before);
      expect(run.events.some((e) => e.type === 'pet_cast_skill')).toBe(true);
    });
  }
});


describe('v7.2 gear expansion', () => {
  it('T4+ gear keeps its original base affixes and adds one bonus affix from the new pool', () => {
    for (let seed = 1; seed < 40; seed += 1) {
      const t3 = rollDeterministicAffixes(3, seed);
      expect(t3.every((a) => BASE_AFFIX_KINDS.includes(a.kind))).toBe(true);
      const t5 = rollDeterministicAffixes(5, seed);
      expect(t5).toHaveLength(5);
      expect(t5.slice(0, 4).every((a) => BASE_AFFIX_KINDS.includes(a.kind))).toBe(true);
      expect(BONUS_AFFIX_KINDS).toContain(t5[4]!.kind);
      // random drops still roll the original 8 sets
      expect(ALL_GEAR_SET_IDS.slice(0, 8)).toContain(rollDeterministicSetId(seed));
    }
  });

  it('beastlord ring and executioner bracer raise the right damage', () => {
    const base = createCombatRun(5, saveWith(undefined, 'ember_bat'), 'campaign', 901);
    const m = base.monsters[0]!;
    m.hp = m.maxHp = 1_000_000;
    damageMonster(base, m, 1000, { attributionSource: 'companion_pet' });
    const plain = 1_000_000 - m.hp;

    const ringed = createCombatRun(5, saveWith(undefined, 'ember_bat'), 'campaign', 901);
    ringed.gearExtras = { fire: 0, frost: 0, thunder: 0, pierce: 0, pet: 0.6, killHeal: 0 };
    const m2 = ringed.monsters[0]!;
    m2.hp = m2.maxHp = 1_000_000;
    damageMonster(ringed, m2, 1000, { attributionSource: 'companion_pet' });
    expect((1_000_000 - m2.hp) / plain).toBeCloseTo(1.6, 1);

    ringed.activeRelicGearIds = ['relic_bracer_executioner'];
    m2.hp = 300_000; // below 35%
    damageMonster(ringed, m2, 1000, {});
    const lowHit = 300_000 - m2.hp;
    m2.hp = 900_000;
    damageMonster(ringed, m2, 1000, {});
    expect(lowHit / (900_000 - m2.hp)).toBeCloseTo(1.35, 1);
  });

  it('all 10 mages, 7 pets, and 18 S-relics use unique dedicated sprites on disk and rotate in daily UP', () => {
    const publicRoot = path.resolve(process.cwd(), 'public');

    const magePaths = ALL_MAGE_IDS.map((id) => MAGE_HERO_META[id].spritePath);
    expect(new Set(magePaths).size).toBe(ALL_MAGE_IDS.length);
    for (const id of ALL_MAGE_IDS) {
      expect(MAGE_SPRITE_PATHS[id]).toBe(MAGE_HERO_META[id].spritePath);
      expect(MAGE_HERO_META[id].spritePath).not.toMatch(/\/sprite_(tide_siren|necromancer|shaman|frost_witch)\.png$/);
      expect(fs.existsSync(path.join(publicRoot, MAGE_HERO_META[id].spritePath.replace(/^\//, '')))).toBe(true);
    }

    const petPaths = ALL_PET_IDS.map((id) => PET_META[id].spritePath);
    expect(new Set(petPaths).size).toBe(ALL_PET_IDS.length);
    for (const id of ALL_PET_IDS) {
      expect(PET_SPRITE_PATHS[id]).toBe(PET_META[id].spritePath);
      expect(PET_META[id].spritePath).toMatch(/^\/assets\/sprites\/pet_.*\.png$/);
      expect(fs.existsSync(path.join(publicRoot, PET_META[id].spritePath.replace(/^\//, '')))).toBe(true);
    }

    const relicPaths = ALL_RELIC_GEAR_IDS.map((id) => RELIC_GEAR_META[id].spritePath);
    expect(new Set(relicPaths).size).toBe(ALL_RELIC_GEAR_IDS.length);
    for (const id of ALL_RELIC_GEAR_IDS) {
      expect(RELIC_GEAR_META[id].tintFilter).toBeUndefined();
      expect(fs.existsSync(path.join(publicRoot, RELIC_GEAR_META[id].spritePath.replace(/^\//, '')))).toBe(true);
    }

    const featuredOver5Days = new Set<MageHeroId>();
    for (const dayKey of ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14']) {
      for (const m of getDailySummonBanner('banner_archmages', dayKey).featuredMages) {
        featuredOver5Days.add(m);
      }
    }
    for (const m of ['tide_siren', 'bone_necromancer', 'totem_shaman', 'frost_witch_mage'] as MageHeroId[]) {
      expect(featuredOver5Days.has(m)).toBe(true);
    }
  });
});

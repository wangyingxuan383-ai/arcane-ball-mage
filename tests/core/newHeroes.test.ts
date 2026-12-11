import { describe, expect, it } from 'vitest';
import { createCombatRun, castActiveMageNova } from '../../src/core/combatEngine';
import { triggerCompanionPetSupport } from '../../src/core/engine/damageAndMonsters';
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

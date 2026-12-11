import { describe, expect, it } from 'vitest';
import { ALL_PET_IDS, PET_META, computePieceStat } from '../../src/core/catalog';
import {
  ALL_MAGE_IDS,
  MAGE_HERO_META,
  computeMageBonusStats,
  getAffixCountForTier,
} from '../../src/core/mageArsenalCatalog';
import { getSummonableMageIds, getSummonablePetIds } from '../../src/store/mageSummonLogic';

describe('v7.2 rarity & summon gating', () => {
  it('H1: pets only drop once their own chapter is reached (or already owned), by rarity tier', () => {
    const ch6Four = getSummonablePetIds(6, {}, 4);
    const ch6Five = getSummonablePetIds(6, {}, 5);
    expect(ch6Four).toEqual(['ice_dragon']);
    expect(ch6Five).toEqual([]); // flame fox Ch.9, gold slime Ch.16 not yet
    expect(getSummonablePetIds(9, {}, 5)).toEqual(['flame_fox']);
    expect(getSummonablePetIds(9, { gold_slime: 3 }, 5).sort()).toEqual(['flame_fox', 'gold_slime']);
    for (const id of ALL_PET_IDS) {
      const meta = PET_META[id];
      expect(getSummonablePetIds(meta.unlockChapter - 1, {}, meta.rarity)).not.toContain(id);
      expect(getSummonablePetIds(meta.unlockChapter, {}, meta.rarity)).toContain(id);
    }
  });

  it('H1: mages with an unlockChapter stay out of pools until that chapter', () => {
    for (const id of ALL_MAGE_IDS) {
      const gate = MAGE_HERO_META[id].unlockChapter ?? 0;
      if (gate > 0) {
        expect(getSummonableMageIds(gate - 1, {})).not.toContain(id);
        expect(getSummonableMageIds(gate - 1, { [id]: { id, unlocked: true, level: 1, stars: 1, shards: 0 } })).toContain(id);
      }
      expect(getSummonableMageIds(gate, {})).toContain(id);
    }
  });

  it('H2: every ★5 mage out-stats every ★4 mage at the same level and stars', () => {
    const five = ALL_MAGE_IDS.filter((id) => MAGE_HERO_META[id].rarity === 5);
    const four = ALL_MAGE_IDS.filter((id) => MAGE_HERO_META[id].rarity === 4);
    for (const [level, stars] of [
      [1, 1],
      [20, 2],
      [40, 4],
      [60, 5],
    ] as const) {
      const st = (id: (typeof ALL_MAGE_IDS)[number]) =>
        computeMageBonusStats({ id, unlocked: true, level, stars, shards: 0 });
      const best4Atk = Math.max(...four.map((id) => st(id).atk));
      const best4Hp = Math.max(...four.map((id) => st(id).hp));
      for (const id of five) {
        expect(st(id).atk, `${id} atk L${level}`).toBeGreaterThanOrEqual(best4Atk);
        expect(st(id).hp, `${id} hp L${level}`).toBeGreaterThanOrEqual(best4Hp);
      }
    }
  });

  it('H4: an S-relic out-stats and out-affixes a normal piece of the same tier and level', () => {
    for (const tier of [3, 4, 5] as const) {
      const normal = computePieceStat({ uid: 'n', slot: 'staff', tier, level: 10 });
      const relic = computePieceStat({ uid: 'r', slot: 'staff', tier, level: 10, relicId: 'relic_staff_eternal' });
      expect(relic).toBeGreaterThan(normal);
      expect(getAffixCountForTier(tier, true)).toBeGreaterThanOrEqual(getAffixCountForTier(tier, false));
    }
    expect(getAffixCountForTier(5)).toBeGreaterThan(getAffixCountForTier(4));
  });
});

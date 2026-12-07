// Diagnostic: how hard is the campaign for a near-human (lookahead) player, and how often is the ult available?
import { simulateBotRun, buildExpectedSaveAtChapter, type BotPolicy } from '../src/core/balanceBots';

const chapters = (process.argv[2] ?? '1,2,3,5,8,10,12,15,20,25,30,50').split(',').map(Number);
const seeds = Number(process.argv[3] ?? 6);
const mage = (process.argv[4] ?? 'arcane_apprentice') as Parameters<typeof buildExpectedSaveAtChapter>[1];
const policies: BotPolicy[] = ['medium', 'lookahead'];

console.log(`mage=${mage} seeds=${seeds}`);
console.log('ch | waves | policy    | win%  | ult/run | ult/wave | turns/wave | minHP(win) | finalHP(win)');
for (const ch of chapters) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const save = (buildExpectedSaveAtChapter as any)(ch, mage);
  for (const policy of policies) {
    let wins = 0, ult = 0, turns = 0, waves = 0, minHp = 0, finHp = 0, maxWaves = 0;
    for (let s = 0; s < seeds; s += 1) {
      const r = simulateBotRun(ch, structuredClone(save), policy, 1000 + s * 7919 + ch);
      maxWaves = r.maxWaves;
      ult += r.ultCasts ?? 0;
      turns += r.turns;
      waves += r.waveReached;
      if (r.win) { wins += 1; minHp += r.minHpRatio ?? 0; finHp += r.finalHpRatio; }
    }
    const w = Math.max(1, wins);
    console.log(
      `${String(ch).padStart(3)} | ${String(maxWaves).padStart(5)} | ${policy.padEnd(9)} | ${((wins / seeds) * 100).toFixed(0).padStart(4)}% | ${(ult / seeds).toFixed(1).padStart(7)} | ${(ult / Math.max(1, waves)).toFixed(2).padStart(8)} | ${(turns / Math.max(1, waves)).toFixed(2).padStart(10)} | ${(minHp / w).toFixed(2).padStart(10)} | ${(finHp / w).toFixed(2).padStart(11)}`,
    );
  }
}

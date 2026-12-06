import {
  type BotPolicy,
  type BotRunSummary,
  buildExpectedSaveAtChapter,
  simulateBotRun,
} from '../src/core/balanceBots';
import { computeHeroTotalStats, getChapterById } from '../src/core/catalog';
import { TOTAL_CAMPAIGN_CHAPTERS } from '../src/core/contracts';

interface CliOptions {
  chapters: number[];
  seeds: number;
  policies: BotPolicy[];
}

function consumeListTokens(argv: string[], startIdx: number): { joined: string; nextIdx: number } {
  const parts: string[] = [];
  let idx = startIdx;
  while (idx < argv.length && !argv[idx]!.startsWith('--')) {
    parts.push(argv[idx]!);
    idx += 1;
  }
  return { joined: parts.join(','), nextIdx: idx - 1 };
}

function parseCliOptions(argv: string[]): CliOptions {
  let chapters = [1, 2, 3, 5, 10, 20, 50];
  let seeds = 6;
  let policies: BotPolicy[] = ['random', 'medium', 'lookahead'];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--chapters' && i + 1 < argv.length) {
      const { joined, nextIdx } = consumeListTokens(argv, i + 1);
      chapters = parseChaptersList(joined);
      i = nextIdx;
    } else if (arg.startsWith('--chapters=')) {
      chapters = parseChaptersList(arg.slice('--chapters='.length));
    } else if (arg === '--seeds' && argv[i + 1]) {
      const n = Number(argv[i + 1]);
      if (Number.isFinite(n) && n >= 1) seeds = Math.floor(n);
      i += 1;
    } else if (arg.startsWith('--seeds=')) {
      const n = Number(arg.slice('--seeds='.length));
      if (Number.isFinite(n) && n >= 1) seeds = Math.floor(n);
    } else if (arg === '--policies' && i + 1 < argv.length) {
      const { joined, nextIdx } = consumeListTokens(argv, i + 1);
      policies = parsePoliciesList(joined);
      i = nextIdx;
    } else if (arg.startsWith('--policies=')) {
      policies = parsePoliciesList(arg.slice('--policies='.length));
    }
  }

  return { chapters, seeds, policies };
}

function parseChaptersList(raw: string): number[] {
  const parsed = raw
    .split(/[\s,]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= TOTAL_CAMPAIGN_CHAPTERS)
    .map((n) => Math.floor(n));
  return parsed.length > 0 ? parsed : [1, 2, 3, 5, 10, 20, 50];
}

function parsePoliciesList(raw: string): BotPolicy[] {
  const valid: readonly BotPolicy[] = ['random', 'medium', 'lookahead'];
  const parsed = raw
    .split(/[\s,]+/)
    .map((s) => s.trim() as BotPolicy)
    .filter((p) => valid.includes(p));
  return parsed.length > 0 ? parsed : ['random', 'medium', 'lookahead'];
}

function formatAggregateCell(runs: BotRunSummary[]): string {
  if (runs.length === 0) return '-';
  const wins = runs.filter((r) => r.win).length;
  const winPct = Math.round((wins / runs.length) * 100);
  const avgWave = (runs.reduce((acc, r) => acc + r.waveReached, 0) / runs.length).toFixed(1);
  const maxWaves = runs[0]!.maxWaves;
  return `${String(winPct).padStart(3, ' ')}% (W${avgWave}/${maxWaves})`;
}

function main(): void {
  const startTimeMs = performance.now();
  const opts = parseCliOptions(process.argv.slice(2));

  console.log(
    `\n=== Arcane Ball Mage — Quantitative Balance Harness (${opts.seeds} seeds/policy) ===\n`,
  );
  console.log(
    '| Ch | Waves | Enemy (HP× / ATK×) | Expected Hero (ATK / HP) | Random Win% (Wave) | Medium Win% (Wave) | Lookahead Win% (Wave) | Med HP% | Med Turns |',
  );
  console.log(
    '|---:|------:|-------------------:|-------------------------:|-------------------:|-------------------:|----------------------:|--------:|----------:|',
  );

  for (const ch of opts.chapters) {
    const chCfg = getChapterById(ch);
    const save = buildExpectedSaveAtChapter(ch);
    const heroStats = computeHeroTotalStats(save);

    const byPolicy: Record<BotPolicy, BotRunSummary[]> = {
      random: [],
      medium: [],
      lookahead: [],
    };

    for (const policy of opts.policies) {
      for (let s = 0; s < opts.seeds; s += 1) {
        const runSeed = 20260000 + ch * 1009 + s * 7919;
        const result = simulateBotRun(ch, save, policy, runSeed);
        byPolicy[policy].push(result);
      }
    }

    const medRuns = byPolicy.medium;
    const avgMedHpPct =
      medRuns.length > 0
        ? `${Math.round((medRuns.reduce((acc, r) => acc + r.finalHpRatio, 0) / medRuns.length) * 100)}%`
        : '-';
    const avgMedTurns =
      medRuns.length > 0
        ? (medRuns.reduce((acc, r) => acc + r.turns, 0) / medRuns.length).toFixed(1)
        : '-';

    const chCell = String(ch).padStart(2, ' ');
    const wavesCell = String(chCfg.maxWaves).padStart(5, ' ');
    const enemyCell = `${chCfg.hpMult.toFixed(2)}× / ${chCfg.atkMult.toFixed(2)}×`.padStart(18, ' ');
    const heroCell = `${heroStats.atk} / ${heroStats.maxHp}`.padStart(24, ' ');
    const randCell = formatAggregateCell(byPolicy.random).padStart(18, ' ');
    const medCell = formatAggregateCell(byPolicy.medium).padStart(18, ' ');
    const lookCell = formatAggregateCell(byPolicy.lookahead).padStart(21, ' ');
    const hpCell = String(avgMedHpPct).padStart(7, ' ');
    const turnsCell = String(avgMedTurns).padStart(9, ' ');

    console.log(
      `| ${chCell} | ${wavesCell} | ${enemyCell} | ${heroCell} | ${randCell} | ${medCell} | ${lookCell} | ${hpCell} | ${turnsCell} |`,
    );
  }

  const elapsedSec = ((performance.now() - startTimeMs) / 1000).toFixed(2);
  console.log(`\nCompleted in ${elapsedSec}s.\n`);
}

main();

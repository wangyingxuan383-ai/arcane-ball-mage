import {
  type BotPolicy,
  type BotRunSummary,
  buildExpectedSaveAtChapter,
  simulateBotRun,
} from '../src/core/balanceBots';
import { computeHeroTotalStats, getChapterById } from '../src/core/catalog';
import { type MageHeroId, TOTAL_CAMPAIGN_CHAPTERS } from '../src/core/contracts';
import { ALL_MAGE_IDS, MAGE_HERO_META } from '../src/core/mageArsenalCatalog';

// v7.1: wider coverage across every realm band (was 8 chapters)
const DEFAULT_CHAPTERS: readonly number[] = [1, 2, 3, 5, 8, 10, 15, 20, 25, 35, 50, 65, 75, 90, 100];

interface CliOptions {
  chapters: number[];
  seeds: number;
  policies: BotPolicy[];
  mages: Array<MageHeroId | undefined>;
  assertGate: boolean;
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

function parseChaptersList(raw: string): number[] {
  const parsed = raw
    .split(/[\s,]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= TOTAL_CAMPAIGN_CHAPTERS)
    .map((n) => Math.floor(n));
  return parsed.length > 0 ? parsed : [...DEFAULT_CHAPTERS];
}

function parsePoliciesList(raw: string): BotPolicy[] {
  const valid: readonly BotPolicy[] = ['random', 'medium', 'lookahead'];
  const parsed = raw
    .split(/[\s,]+/)
    .map((s) => s.trim() as BotPolicy)
    .filter((p) => valid.includes(p));
  return parsed.length > 0 ? parsed : ['random', 'medium', 'lookahead'];
}

function parseMagesList(raw: string): Array<MageHeroId | undefined> {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === 'all') {
    return [...ALL_MAGE_IDS];
  }
  const parsed = raw
    .split(/[\s,]+/)
    .map((s) => s.trim() as MageHeroId)
    .filter((m) => ALL_MAGE_IDS.includes(m));
  return parsed.length > 0 ? parsed : [undefined];
}

function parseCliOptions(argv: string[]): CliOptions {
  let chapters = [...DEFAULT_CHAPTERS];
  let seeds = 12;
  let policies: BotPolicy[] = ['random', 'medium', 'lookahead'];
  let mages: Array<MageHeroId | undefined> = [undefined];
  let assertGate = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--assert') {
      assertGate = true;
    } else if (arg === '--chapters' && i + 1 < argv.length) {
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
    } else if ((arg === '--mages' || arg === '--mage') && i + 1 < argv.length) {
      const { joined, nextIdx } = consumeListTokens(argv, i + 1);
      mages = parseMagesList(joined);
      i = nextIdx;
    } else if (arg.startsWith('--mages=')) {
      mages = parseMagesList(arg.slice('--mages='.length));
    } else if (arg.startsWith('--mage=')) {
      mages = parseMagesList(arg.slice('--mage='.length));
    }
  }

  if (assertGate) {
    if (!policies.includes('random')) policies = ['random', ...policies];
    if (!policies.includes('lookahead')) policies = [...policies, 'lookahead'];
  }

  return { chapters, seeds, policies, mages, assertGate };
}

function formatAggregateCell(runs: BotRunSummary[]): string {
  if (runs.length === 0) return '-';
  const wins = runs.filter((r) => r.win).length;
  const winPct = Math.round((wins / runs.length) * 100);
  const avgWave = (runs.reduce((acc, r) => acc + r.waveReached, 0) / runs.length).toFixed(1);
  const maxWaves = runs[0]!.maxWaves;
  return `${String(winPct).padStart(3, ' ')}% (W${avgWave}/${maxWaves})`;
}

function runSuiteForMage(
  opts: CliOptions,
  mageOverride: MageHeroId | undefined,
  assertionFailures: string[],
): void {
  const headerLabel = mageOverride
    ? `${mageOverride} (${MAGE_HERO_META[mageOverride].name})`
    : 'Default Progression Curve (Allen -> Serin)';

  console.log(
    `\n=== Arcane Ball Mage v7.1 — Balance Harness [${headerLabel}] (${opts.seeds} seeds/policy) ===\n`,
  );
  console.log(
    '|  Ch | Waves | Enemy (HP× / ATK×) | Expected Hero (ATK / HP) | Paragon | Random Win% (Wave) | Medium Win% (Wave) | Lookahead Win% (Wave) | Med HP% | Med Turns | Look MinHP% |',
  );
  console.log(
    '|----:|------:|-------------------:|-------------------------:|--------:|-------------------:|-------------------:|----------------------:|--------:|----------:|------------:|',
  );

  for (const ch of opts.chapters) {
    const chCfg = getChapterById(ch);
    const save = buildExpectedSaveAtChapter(ch, mageOverride);
    const heroStats = computeHeroTotalStats(save);
    const paragonLv = save.paragonLevel ?? 0;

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

    if (opts.assertGate) {
      const lookRuns = byPolicy.lookahead;
      const randRuns = byPolicy.random;
      const lookWinRate =
        lookRuns.length > 0 ? lookRuns.filter((r) => r.win).length / lookRuns.length : 0;
      const randWinRate =
        randRuns.length > 0 ? randRuns.filter((r) => r.win).length / randRuns.length : 0;

      if (lookWinRate <= 0) {
        assertionFailures.push(
          `[${headerLabel}] Ch.${ch}: lookahead.winRate is ${(lookWinRate * 100).toFixed(1)}% (expected > 0%)`,
        );
      }
      // v7.1: upper bounds — a chapter is "too easy" if random spam wins at all past the prologue,
      // or a mid-skill (medium) bot cruises through it.
      const medRuns = byPolicy.medium;
      const medWinRate =
        medRuns.length > 0 ? medRuns.filter((r) => r.win).length / medRuns.length : 0;
      if (ch >= 2 && randWinRate > 0.34) {
        assertionFailures.push(
          `[${headerLabel}] Ch.${ch}: random.winRate is ${(randWinRate * 100).toFixed(1)}% (expected ≤ 34% past the prologue)`,
        );
      }
      if (ch >= 2 && medRuns.length > 0 && medWinRate > 0.85) {
        assertionFailures.push(
          `[${headerLabel}] Ch.${ch}: medium.winRate is ${(medWinRate * 100).toFixed(1)}% (expected ≤ 85%)`,
        );
      }
      // v7.1: pressure — a skilled (lookahead) player should still get hurt on the way to a win
      // (only enforced when lookahead wins reliably >= 75%, avoiding false positives on 1/4 high-roll CI wins)
      const lookWinRuns = lookRuns.filter((r) => r.win);
      if (ch >= 2 && lookWinRuns.length > 0 && lookWinRate >= 0.75) {
        const avgMin =
          lookWinRuns.reduce((acc, r) => acc + (r.minHpRatio ?? 1), 0) / lookWinRuns.length;
        if (avgMin > 0.9) {
          assertionFailures.push(
            `[${headerLabel}] Ch.${ch}: lookahead wins bottomed out at ${(avgMin * 100).toFixed(0)}% HP on average (expected ≤ 90% — no pressure)`,
          );
        }
      }
      if (randWinRate > lookWinRate + 0.01) {
        assertionFailures.push(
          `[${headerLabel}] Ch.${ch}: random.winRate (${(randWinRate * 100).toFixed(1)}%) exceeds lookahead.winRate + 1% (${(lookWinRate * 100).toFixed(1)}%)`,
        );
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

    // v7.1: lowest HP the lookahead bot hit during its WINS (pressure indicator; losses excluded)
    const lookWins = byPolicy.lookahead.filter((r) => r.win);
    const avgLookMinHp =
      lookWins.length > 0
        ? lookWins.reduce((acc, r) => acc + (r.minHpRatio ?? 1), 0) / lookWins.length
        : null;
    const chCell = String(ch).padStart(3, ' ');
    const wavesCell = String(chCfg.maxWaves).padStart(5, ' ');
    const enemyCell = `${chCfg.hpMult.toFixed(2)}× / ${chCfg.atkMult.toFixed(2)}×`.padStart(18, ' ');
    const heroCell = `${heroStats.atk} / ${heroStats.maxHp}`.padStart(24, ' ');
    const paragonCell = `P${paragonLv}`.padStart(7, ' ');
    const randCell = formatAggregateCell(byPolicy.random).padStart(18, ' ');
    const medCell = formatAggregateCell(byPolicy.medium).padStart(18, ' ');
    const lookCell = formatAggregateCell(byPolicy.lookahead).padStart(21, ' ');
    const hpCell = String(avgMedHpPct).padStart(7, ' ');
    const turnsCell = String(avgMedTurns).padStart(9, ' ');
    const lookMinCell = (avgLookMinHp === null ? '-' : `${Math.round(avgLookMinHp * 100)}%`).padStart(
      11,
      ' ',
    );

    console.log(
      `| ${chCell} | ${wavesCell} | ${enemyCell} | ${heroCell} | ${paragonCell} | ${randCell} | ${medCell} | ${lookCell} | ${hpCell} | ${turnsCell} | ${lookMinCell} |`,
    );
  }
}

function main(): void {
  const startTimeMs = performance.now();
  const opts = parseCliOptions(process.argv.slice(2));
  const assertionFailures: string[] = [];

  for (const mage of opts.mages) {
    runSuiteForMage(opts, mage, assertionFailures);
  }

  const elapsedSec = ((performance.now() - startTimeMs) / 1000).toFixed(2);
  console.log(`\nCompleted in ${elapsedSec}s.\n`);

  if (opts.assertGate) {
    if (assertionFailures.length > 0) {
      console.error(
        `[BALANCE ASSERTION FAILED] ${assertionFailures.length} cell(s) violated balance invariants:`,
      );
      for (const msg of assertionFailures) {
        console.error(`  - ${msg}`);
      }
      process.exit(1);
    }
    console.log(
      '[BALANCE ASSERTION PASSED] All cells: lookahead win > 0, random ≤ 34% / medium ≤ 85% past Ch.1, random ≤ lookahead + 1%, lookahead wins under pressure (avg min HP ≤ 90% when winRate ≥ 75%).',
    );
  }
}

main();

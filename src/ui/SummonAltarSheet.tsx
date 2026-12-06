import React, { useEffect, useMemo, useRef, useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import type {
  CraftEssenceId,
  ServantId,
  SummonBannerId,
  SummonRollItem,
} from '../core/contracts';
import {
  CRAFT_ESSENCE_META,
  SERVANT_CLASS_META,
  SERVANT_META,
  SUMMON_BANNERS,
} from '../core/servantCatalog';
import {
  SINGLE_SUMMON_GEM_COST,
  TEN_SUMMON_GEM_COST,
  type StarlightExchangeKey,
  type SummonBatchResult,
  useGameStore,
} from '../store/useGameStore';
import { CrystalIcon, GemIcon, NextIcon, StarlightIcon, TicketIcon } from './GameIcons';
import { JuicyButton } from './JuicyButton';
import { renderEmojiSafeText } from './emojiText';

const BANNER_SHORT_TABS: Record<SummonBannerId, { shortLabel: string; emoji: string }> = {
  banner_knights: { shortLabel: '誓约煌星', emoji: '🗡️' },
  banner_mystics: { shortLabel: '星晷幻夜', emoji: '🔮' },
  banner_standard: { shortLabel: '万象常驻', emoji: '🌟' },
};

type CeremonyPhase = 'idle' | 'spin' | 'spark_back' | 'climax_card' | 'results';

interface StarlightShopItemDef {
  key: StarlightExchangeKey;
  title: string;
  subChip: string;
  cost: number;
  rarity: 3 | 4 | 5;
  artPath?: string;
  emoji?: string;
  servantId?: ServantId;
  inspectId?: string;
}

const STARLIGHT_SHOP_ITEMS: readonly StarlightShopItemDef[] = [
  {
    key: 'ticket_1',
    title: '星轨呼符 ×1',
    subChip: '单次圣遗物召唤凭证',
    cost: 10,
    rarity: 4,
    emoji: '🎫',
  },
  {
    key: 'crystal_5',
    title: '秘术晶石 ×5',
    subChip: '灵基再临与魔宠突破核心',
    cost: 12,
    rarity: 4,
    emoji: '🔮',
  },
  {
    key: 'ce_kaleidoscope',
    title: '★5 万华星盘',
    subChip: '开局NP+75% (满破100%)',
    cost: 45,
    rarity: 5,
    artPath: CRAFT_ESSENCE_META.ce_kaleidoscope.artPath,
    inspectId: 'ce:ce_kaleidoscope',
  },
  {
    key: 'ssr_saber_auroria',
    title: '★5 奥萝娅·圣剑煌骑',
    subChip: '剑阶红卡光炮 · 破盾星剑',
    cost: 80,
    rarity: 5,
    artPath: SERVANT_META.saber_auroria.portraitPath,
    servantId: 'saber_auroria',
    inspectId: 'servant:saber_auroria',
  },
  {
    key: 'ssr_archer_gilgamesh',
    title: '★5 吉尔伽·星穹神王',
    subChip: '弓阶王财齐射 · 首领特攻',
    cost: 80,
    rarity: 5,
    artPath: SERVANT_META.archer_gilgamesh.portraitPath,
    servantId: 'archer_gilgamesh',
    inspectId: 'servant:archer_gilgamesh',
  },
  {
    key: 'ssr_caster_chronos',
    title: '★5 克洛诺娅·时之魔女',
    subChip: '术阶高速充能 · 幻术星庭',
    cost: 80,
    rarity: 5,
    artPath: SERVANT_META.caster_chronos.portraitPath,
    servantId: 'caster_chronos',
    inspectId: 'servant:caster_chronos',
  },
];

function pickClimaxRoll(rolls: SummonRollItem[]): SummonRollItem {
  if (rolls.length === 0) {
    return {
      kind: 'ce',
      id: 'ce_dragon_meridian',
      rarity: 3,
      isNew: false,
      isRateUp: false,
      isSparkFlip: false,
      starlightGranted: 1,
    };
  }
  let best = rolls[0]!;
  let bestScore = -1;
  for (const r of rolls) {
    const score =
      (r.kind === 'servant' ? 100 : 20) +
      r.rarity * 15 +
      (r.isSparkFlip ? 18 : 0) +
      (r.isNew ? 8 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = r;
    }
  }
  return best;
}

const ASTROLABE_TICKS = Array.from({ length: 36 }, (_, idx) => {
  const deg = idx * 10;
  const rad = ((deg - 90) * Math.PI) / 180;
  const isZodiac = idx % 3 === 0;
  const rOuter = isZodiac ? 128 : 124;
  const rInner = isZodiac ? 110 : 116;
  const rNode = 119;
  const rPoly = 108;
  return {
    idx,
    isZodiac,
    x1: +(140 + rInner * Math.cos(rad)).toFixed(2),
    y1: +(140 + rInner * Math.sin(rad)).toFixed(2),
    x2: +(140 + rOuter * Math.cos(rad)).toFixed(2),
    y2: +(140 + rOuter * Math.sin(rad)).toFixed(2),
    nx: +(140 + rNode * Math.cos(rad)).toFixed(2),
    ny: +(140 + rNode * Math.sin(rad)).toFixed(2),
    px: +(140 + rPoly * Math.cos(rad)).toFixed(2),
    py: +(140 + rPoly * Math.sin(rad)).toFixed(2),
  };
});

const ZODIAC_DODECAGON_POINTS = ASTROLABE_TICKS.filter((t) => t.isZodiac)
  .map((t) => `${t.px},${t.py}`)
  .join(' ');

const HEXAGRAM_VERTICES: ReadonlyArray<{ x: number; y: number }> = [
  { x: 140, y: 42 },
  { x: 224.87, y: 91 },
  { x: 224.87, y: 189 },
  { x: 140, y: 238 },
  { x: 55.13, y: 189 },
  { x: 55.13, y: 91 },
];

const SAINT_CORE_STAR_POINTS = Array.from({ length: 16 }, (_, idx) => {
  const rad = ((idx * 22.5 - 90) * Math.PI) / 180;
  const r = idx % 4 === 0 ? 35 : idx % 4 === 2 ? 23 : 10;
  return `${(140 + r * Math.cos(rad)).toFixed(2)},${(140 + r * Math.sin(rad)).toFixed(2)}`;
}).join(' ');

const ChaldeaAstrolabeCircle: React.FC<{ tier: 'blue' | 'gold' | 'rainbow' }> = ({ tier }) => {
  const ringStroke =
    tier === 'rainbow'
      ? 'url(#astrolabeRainbowGrad)'
      : tier === 'gold'
        ? 'url(#astrolabeGoldGrad)'
        : 'url(#astrolabeBlueGrad)';
  const coreFill =
    tier === 'rainbow'
      ? 'url(#coreRainbowRadial)'
      : tier === 'gold'
        ? 'url(#coreGoldRadial)'
        : 'url(#coreBlueRadial)';
  const accentColor =
    tier === 'rainbow' ? '#fdf2f8' : tier === 'gold' ? '#fef08a' : '#bae6fd';
  const glowClass =
    tier === 'rainbow'
      ? 'drop-shadow-[0_0_18px_rgba(244,114,182,0.9)]'
      : tier === 'gold'
        ? 'drop-shadow-[0_0_16px_rgba(250,204,21,0.88)]'
        : 'drop-shadow-[0_0_14px_rgba(56,189,248,0.85)]';

  return (
    <div className={`pointer-events-none relative h-68 w-68 ${glowClass}`}>
      {/* Shared SVG Gradient Definitions */}
      <svg aria-hidden="true" className="pointer-events-none absolute h-0 w-0">
        <defs>
          <linearGradient id="astrolabeBlueGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#e0f2fe" />
            <stop offset="45%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#818cf8" />
          </linearGradient>
          <linearGradient id="astrolabeGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fef9c3" />
            <stop offset="50%" stopColor="#facc15" />
            <stop offset="100%" stopColor="#f97316" />
          </linearGradient>
          <linearGradient id="astrolabeRainbowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fb7185" />
            <stop offset="28%" stopColor="#fde047" />
            <stop offset="56%" stopColor="#34d399" />
            <stop offset="80%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#e879f9" />
          </linearGradient>
          <radialGradient id="coreBlueRadial" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="42%" stopColor="#7dd3fc" />
            <stop offset="82%" stopColor="#0284c7" />
            <stop offset="100%" stopColor="#1e3a8a" stopOpacity="0.9" />
          </radialGradient>
          <radialGradient id="coreGoldRadial" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="40%" stopColor="#fef08a" />
            <stop offset="80%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#92400e" stopOpacity="0.92" />
          </radialGradient>
          <radialGradient id="coreRainbowRadial" cx="50%" cy="50%" r="58%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="32%" stopColor="#fef08a" />
            <stop offset="62%" stopColor="#f472b6" />
            <stop offset="86%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#7c3aed" stopOpacity="0.95" />
          </radialGradient>
        </defs>
      </svg>

      {/* LAYER 1: 12-Zodiac Celestial Degree Scale Ring (Clockwise 14s) */}
      <svg
        viewBox="0 0 280 280"
        style={{ animationDuration: '14s' }}
        className="animate-rays-spin absolute inset-0 h-full w-full"
      >
        <circle
          cx="140"
          cy="140"
          r="131"
          fill="rgba(8, 12, 30, 0.36)"
          stroke={ringStroke}
          strokeWidth="2.4"
        />
        <circle
          cx="140"
          cy="140"
          r="112"
          fill="none"
          stroke={ringStroke}
          strokeWidth="1.6"
          strokeDasharray="6 4"
          opacity="0.88"
        />
        <polygon
          points={ZODIAC_DODECAGON_POINTS}
          fill="none"
          stroke={ringStroke}
          strokeWidth="1.2"
          opacity="0.6"
        />
        {ASTROLABE_TICKS.map((t) => (
          <g key={t.idx}>
            <line
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={t.isZodiac ? accentColor : ringStroke}
              strokeWidth={t.isZodiac ? 2.4 : 1.2}
              strokeLinecap="round"
              opacity={t.isZodiac ? 0.98 : 0.65}
            />
            {t.isZodiac && (
              <circle
                cx={t.nx}
                cy={t.ny}
                r="3.2"
                fill={accentColor}
                stroke="#090d1f"
                strokeWidth="1"
              />
            )}
          </g>
        ))}
      </svg>

      {/* LAYER 2: Dual Sacred Chaldea Hexagrams (Counter-Clockwise 5.4s) */}
      <svg
        viewBox="0 0 280 280"
        style={{ animationDirection: 'reverse', animationDuration: '5.4s' }}
        className="animate-rays-spin absolute inset-0 h-full w-full"
      >
        <circle
          cx="140"
          cy="140"
          r="98"
          fill="none"
          stroke={ringStroke}
          strokeWidth="1.5"
          opacity="0.72"
        />
        {/* Primary Interlocking Equilateral Hexagram */}
        <polygon
          points="140,42 224.87,189 55.13,189"
          fill="none"
          stroke={ringStroke}
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <polygon
          points="140,238 224.87,91 55.13,91"
          fill="none"
          stroke={ringStroke}
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        {/* Secondary 30°-Rotated Inner Sacred Filigree Hexagram */}
        <polygon
          points="174,81.11 174,198.89 72,140"
          fill="none"
          stroke={accentColor}
          strokeWidth="1.4"
          opacity="0.68"
        />
        <polygon
          points="208,140 106,198.89 106,81.11"
          fill="none"
          stroke={accentColor}
          strokeWidth="1.4"
          opacity="0.68"
        />
        {/* 6 Hexagram Vertex Rune Gems */}
        {HEXAGRAM_VERTICES.map((v, i) => (
          <g key={i}>
            <circle cx={v.x} cy={v.y} r="5.2" fill="#090d1f" stroke={ringStroke} strokeWidth="2" />
            <circle cx={v.x} cy={v.y} r="2.4" fill="#ffffff" />
          </g>
        ))}
      </svg>

      {/* LAYER 3: Inner Arcane Orbit & Prismatic Saint Graph Core (Clockwise 2.5s) */}
      <svg
        viewBox="0 0 280 280"
        style={{ animationDuration: '2.5s' }}
        className="animate-rays-spin absolute inset-0 h-full w-full"
      >
        <circle cx="140" cy="140" r="48" fill={coreFill} opacity="0.28" />
        <circle
          cx="140"
          cy="140"
          r="52"
          fill="none"
          stroke={accentColor}
          strokeWidth="2.2"
          strokeDasharray="12 6 3 6"
        />
        <circle
          cx="140"
          cy="140"
          r="39"
          fill="rgba(7, 10, 24, 0.55)"
          stroke={ringStroke}
          strokeWidth="2.5"
        />
        {/* 8-Pointed Saint Quartz Star Core */}
        <polygon
          points={SAINT_CORE_STAR_POINTS}
          fill={coreFill}
          stroke="#ffffff"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <circle cx="140" cy="140" r="9.5" fill="#ffffff" opacity="0.95" />
        <circle cx="140" cy="140" r="5" fill={accentColor} />
      </svg>
    </div>
  );
};

export const SummonAltarSheet: React.FC = () => {
  const save = useGameStore((s) => s.save);
  const performSummon = useGameStore((s) => s.performSummon);
  const exchangeStarlight = useGameStore((s) => s.exchangeStarlight);
  const openQuickInspect = useGameStore((s) => s.openQuickInspect);

  const [bannerId, setBannerId] = useState<SummonBannerId>('banner_knights');
  const [ceremonyPhase, setCeremonyPhase] = useState<CeremonyPhase>('idle');
  const [sparkFlippedNow, setSparkFlippedNow] = useState(false);
  const [wasSkipped, setWasSkipped] = useState(false);
  const [lastBatch, setLastBatch] = useState<SummonBatchResult | null>(null);
  const [lastPullCount, setLastPullCount] = useState<1 | 10>(10);
  const [climaxRoll, setClimaxRoll] = useState<SummonRollItem | null>(null);

  const [shopOpen, setShopOpen] = useState(false);
  const [ratesOpen, setRatesOpen] = useState(false);
  const [shopToast, setShopToast] = useState<string | null>(null);

  const timersRef = useRef<number[]>([]);

  const clearCeremonyTimers = () => {
    for (const tid of timersRef.current) {
      window.clearTimeout(tid);
    }
    timersRef.current = [];
  };

  useEffect(() => {
    return () => clearCeremonyTimers();
  }, []);

  // Support Android Hardware Back gesture inside modals & ceremony
  useEffect(() => {
    if (ceremonyPhase === 'idle' && !shopOpen && !ratesOpen) return;
    const onBack = (ev: Event) => {
      ev.preventDefault();
      if (ceremonyPhase !== 'idle') {
        if (ceremonyPhase !== 'results') {
          clearCeremonyTimers();
          setWasSkipped(true);
          setCeremonyPhase('results');
        } else {
          clearCeremonyTimers();
          setCeremonyPhase('idle');
        }
        return;
      }
      if (shopOpen) setShopOpen(false);
      if (ratesOpen) setRatesOpen(false);
    };
    window.addEventListener('arcane-back-press', onBack);
    return () => window.removeEventListener('arcane-back-press', onBack);
  }, [ceremonyPhase, shopOpen, ratesOpen]);

  const banner = useMemo(
    () => SUMMON_BANNERS.find((b) => b.id === bannerId) ?? SUMMON_BANNERS[0]!,
    [bannerId],
  );

  const tickets = save.summonTickets ?? 0;
  const starlight = save.starlight ?? 0;
  const pity = save.pityCounter ?? 0;
  const pullsToHardPity = Math.max(1, 60 - pity);

  const canSummonOne = tickets >= 1 || save.gems >= SINGLE_SUMMON_GEM_COST;
  const tenNeededGems = Math.max(0, 10 - tickets) * SINGLE_SUMMON_GEM_COST;
  const canSummonTen = tickets >= 10 || save.gems >= tenNeededGems;

  const spinTier: 'blue' | 'gold' | 'rainbow' = useMemo(() => {
    if (!lastBatch) return 'blue';
    if (lastBatch.hasSsrServant) return 'rainbow';
    if (lastBatch.highestRarity >= 4) return 'gold';
    return 'blue';
  }, [lastBatch]);

  const enterClimaxReveal = (highlight: SummonRollItem) => {
    clearCeremonyTimers();
    if (highlight.isSparkFlip && highlight.kind === 'servant') {
      setSparkFlippedNow(false);
      setCeremonyPhase('spark_back');
      const tSpark = window.setTimeout(() => {
        setSparkFlippedNow(true);
        soundDirector.playSparkFlip();
      }, 420);
      const tCard = window.setTimeout(() => {
        setCeremonyPhase('climax_card');
        if (highlight.rarity === 5) {
          soundDirector.playNoblePhantasm();
        } else {
          soundDirector.playStarStamp(3);
        }
      }, 960);
      timersRef.current.push(tSpark, tCard);
    } else {
      setCeremonyPhase('climax_card');
      if (highlight.kind === 'servant' && highlight.rarity === 5) {
        soundDirector.playNoblePhantasm();
      } else if (highlight.rarity >= 4) {
        soundDirector.playStarStamp(3);
      } else {
        soundDirector.playButtonUp();
      }
    }
  };

  const handleSummonTrigger = (count: 1 | 10) => {
    soundDirector.unlock();
    const res = performSummon(banner.id, count);
    if (!res.ok || res.rolls.length === 0) {
      soundDirector.playButtonDown();
      return;
    }

    clearCeremonyTimers();
    const highlight = pickClimaxRoll(res.rolls);
    const tier: 'blue' | 'gold' | 'rainbow' = res.hasSsrServant
      ? 'rainbow'
      : res.highestRarity >= 4
        ? 'gold'
        : 'blue';

    setLastBatch(res);
    setLastPullCount(count);
    setClimaxRoll(highlight);
    setSparkFlippedNow(false);
    setWasSkipped(false);
    setCeremonyPhase('spin');
    soundDirector.playSummonSpin(tier);

    const tNext = window.setTimeout(() => {
      enterClimaxReveal(highlight);
    }, 980);
    timersRef.current.push(tNext);
  };

  const handleSkipCeremony = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    clearCeremonyTimers();
    soundDirector.playButtonUp();
    setWasSkipped(true);
    setCeremonyPhase('results');
  };

  const handleStageTap = () => {
    if (ceremonyPhase === 'spin' && climaxRoll) {
      enterClimaxReveal(climaxRoll);
    } else if (ceremonyPhase === 'spark_back') {
      clearCeremonyTimers();
      setSparkFlippedNow(true);
      setCeremonyPhase('climax_card');
      if (climaxRoll?.kind === 'servant' && climaxRoll.rarity === 5) {
        soundDirector.playNoblePhantasm();
      } else {
        soundDirector.playStarStamp(3);
      }
    } else if (ceremonyPhase === 'climax_card') {
      clearCeremonyTimers();
      soundDirector.playButtonUp();
      setWasSkipped(false);
      setCeremonyPhase('results');
    }
  };

  const handleCloseResults = () => {
    clearCeremonyTimers();
    setCeremonyPhase('idle');
  };

  const handleExchange = (item: StarlightShopItemDef) => {
    soundDirector.unlock();
    const res = exchangeStarlight(item.key);
    setShopToast(res.label);
    if (res.ok) {
      if (item.rarity === 5) {
        soundDirector.playVictoryFanfare();
      } else {
        soundDirector.playStarStamp(3);
      }
    } else {
      soundDirector.playButtonDown();
    }
    const tid = window.setTimeout(() => {
      setShopToast((prev) => (prev === res.label ? null : prev));
    }, 2200);
    timersRef.current.push(tid);
  };

  const handleInspectCard = (kind: 'servant' | 'ce', id: ServantId | CraftEssenceId) => {
    soundDirector.playButtonUp();
    openQuickInspect(`${kind}:${id}`);
  };

  const primaryShowcaseCards = useMemo(() => {
    const cards: Array<
      | { kind: 'servant'; id: ServantId; badge: string }
      | { kind: 'ce'; id: CraftEssenceId; badge: string }
    > = [];
    for (const ssrId of banner.featuredSsr) {
      cards.push({ kind: 'servant', id: ssrId, badge: '★5 UP' });
    }
    if (banner.id !== 'banner_standard') {
      for (const srId of banner.featuredSr) {
        cards.push({ kind: 'servant', id: srId, badge: '★4 UP' });
      }
    }
    cards.push({ kind: 'ce', id: banner.featuredCe, badge: '★5 礼装' });
    return cards.slice(0, 4);
  }, [banner]);

  return (
    <div
      data-testid="sheet-summon-altar"
      className="relative flex h-full min-h-0 w-full flex-col justify-between gap-1.5 overflow-hidden rounded-2xl border-[2.5px] border-[#120c24] bg-[#090d1f] p-2 shadow-[0_8px_24px_rgba(0,0,0,0.75)]"
    >
      {/* Immersive FGO Summon Altar Background + Cosmic Vignette */}
      <img
        src="/assets/bg_summon_altar.jpg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-88"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_26%,rgba(56,189,248,0.18)_0%,rgba(12,15,36,0.74)_60%,rgba(6,8,20,0.93)_100%)]"
      />

      {/* ====================================================================
          1. TOP CURRENCY & UTILITY BAR (Tickets / Gems / Starlight + Shop & Rates)
         ==================================================================== */}
      <div className="relative z-10 flex shrink-0 items-center justify-between gap-1">
        <div className="flex min-w-0 items-center gap-1">
          {/* 星轨呼符 */}
          <div className="flex items-center gap-1 whitespace-nowrap rounded-xl border border-amber-400/55 bg-[#141a33]/92 px-1.5 py-1 shadow-sm">
            <TicketIcon size={16} />
            <div className="flex flex-col leading-none">
              <span className="text-[8px] font-bold text-amber-200/85">星轨呼符</span>
              <span className="sc-pill-stroke text-[11px] text-amber-300">{tickets}</span>
            </div>
          </div>

          {/* 圣晶石 */}
          <div className="flex items-center gap-1 whitespace-nowrap rounded-xl border border-sky-400/50 bg-[#141a33]/92 px-1.5 py-1 shadow-sm">
            <GemIcon size={16} />
            <div className="flex flex-col leading-none">
              <span className="text-[8px] font-bold text-sky-200/85">圣晶石</span>
              <span className="sc-pill-stroke text-[11px] text-sky-300">
                {save.gems.toLocaleString()}
              </span>
            </div>
          </div>

          {/* 星芒圣晶 */}
          <div className="flex items-center gap-1 whitespace-nowrap rounded-xl border border-pink-400/55 bg-[#1b1433]/92 px-1.5 py-1 shadow-sm">
            <StarlightIcon size={16} />
            <div className="flex flex-col leading-none">
              <span className="text-[8px] font-bold text-pink-200/85">星芒圣晶</span>
              <span className="sc-pill-stroke text-[11px] text-pink-300">{starlight}</span>
            </div>
          </div>
        </div>

        {/* Utility Buttons: [🏪 星芒兑换] & [📊 概率公示] */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            data-testid="btn-starlight-shop"
            onClick={() => {
              soundDirector.playButtonUp();
              setShopOpen(true);
            }}
            className="relative flex min-h-[36px] cursor-pointer items-center gap-0.5 whitespace-nowrap rounded-xl border-2 border-[#120c22] bg-gradient-to-b from-[#ec4899] to-[#9d174d] px-2 py-1 text-[10px] shadow-[0_3px_0_#4a0823] after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] active:translate-y-0.5"
          >
            <span className="sc-emoji text-xs">🏪</span>
            <span className="sc-pill-stroke text-white">星芒兑换</span>
            {starlight >= 10 && (
              <span className="animate-badge-pip absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full border border-black bg-amber-300" />
            )}
          </button>

          <button
            type="button"
            data-testid="btn-summon-rates"
            onClick={() => {
              soundDirector.playButtonUp();
              setRatesOpen(true);
            }}
            className="relative flex min-h-[36px] cursor-pointer items-center gap-0.5 whitespace-nowrap rounded-xl border-2 border-[#120c22] bg-gradient-to-b from-[#3b4b6b] to-[#1e293b] px-2 py-1 text-[10px] shadow-[0_3px_0_#0b0f1c] after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] active:translate-y-0.5"
          >
            <span className="sc-emoji text-xs">📊</span>
            <span className="sc-pill-stroke text-slate-100">概率公示</span>
          </button>
        </div>
      </div>

      {/* ====================================================================
          2. 3 MAJOR SUMMON BANNER SWITCHER CAPSULES
         ==================================================================== */}
      <div className="relative z-10 grid shrink-0 grid-cols-3 gap-1.5">
        {SUMMON_BANNERS.map((b) => {
          const active = b.id === banner.id;
          const tabMeta = BANNER_SHORT_TABS[b.id];
          return (
            <button
              key={b.id}
              type="button"
              data-testid={`banner-tab-${b.id}`}
              onClick={() => {
                soundDirector.playButtonUp();
                setBannerId(b.id);
              }}
              className={`relative flex min-h-[38px] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 px-2 py-1 text-xs transition-all after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] active:scale-96 ${
                active
                  ? `border-[#ffe066] bg-gradient-to-r ${b.accentGradient} shadow-[0_3px_0_#0c0f20,0_0_12px_rgba(250,204,21,0.45)]`
                  : 'border-[#141a30] bg-[#131a30]/90 opacity-85'
              }`}
            >
              <span className="sc-emoji text-xs">{tabMeta.emoji}</span>
              <span className="sc-pill-stroke text-white">{tabMeta.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* ====================================================================
          3. VISUAL FOCAL POSTER AREA (3:4 Saint Graph & CE Lineup + QuickInspect)
         ==================================================================== */}
      <section className="relative z-10 flex min-h-0 flex-1 flex-col justify-between overflow-hidden rounded-2xl border-2 border-amber-300/60 bg-[#0d1329]/84 p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]">
        {/* Ambient Banner Art Header */}
        <div className="relative shrink-0 overflow-hidden rounded-xl border border-amber-300/40 bg-[#121936] px-2.5 py-1.5">
          <img
            src={banner.bannerArtPath}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-top opacity-38"
          />
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 bg-gradient-to-r ${banner.accentGradient} opacity-68`}
          />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="sc-pill-stroke shrink-0 whitespace-nowrap rounded-full border border-black bg-amber-500 px-1.5 py-0.5 text-[9px] leading-none text-white">
                  PICK UP!
                </span>
                <h2 className="sc-text-stroke truncate whitespace-nowrap text-xs text-amber-200">
                  {banner.title}
                </h2>
              </div>
              <p className="mt-0.5 truncate whitespace-nowrap text-[10px] font-extrabold text-white/95 drop-shadow">
                {banner.subtitle}
              </p>
            </div>
            <span className="sc-pill-stroke shrink-0 whitespace-nowrap rounded-lg bg-black/55 px-1.5 py-0.5 text-[9px] text-cyan-200">
              点立绘看宝具
            </span>
          </div>
        </div>

        {/* 4-Card 3:4 Featured Saint Graphs & Craft Essence Showcase */}
        <div className="my-1 grid grid-cols-4 gap-1.5">
          {primaryShowcaseCards.map((card) => {
            if (card.kind === 'servant') {
              const sv = SERVANT_META[card.id];
              const clsMeta = SERVANT_CLASS_META[sv.servantClass];
              const owned = save.servants?.[sv.id];
              const isSsr = sv.rarity === 5;
              return (
                <button
                  key={`up_sv_${sv.id}`}
                  type="button"
                  data-testid={`featured-card-servant-${sv.id}`}
                  onClick={() => handleInspectCard('servant', sv.id)}
                  className={`group relative flex aspect-[3/4] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border-2 p-1 text-left transition-transform active:scale-95 ${
                    isSsr
                      ? 'border-[#fde047] shadow-[0_0_12px_rgba(250,204,21,0.42)]'
                      : 'border-[#c084fc] shadow-[0_3px_0_#1e1038]'
                  }`}
                >
                  <img
                    src={sv.portraitPath}
                    alt={sv.name}
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070a18] via-[#070a18]/20 to-transparent"
                  />

                  {/* Top Row: Class Icon + UP Badge */}
                  <div className="relative z-10 flex w-full items-center justify-between gap-0.5">
                    <span className="flex h-5 w-5 items-center justify-center rounded-md border border-black/80 bg-black/70 text-[11px]">
                      <span className="sc-emoji">{clsMeta.icon}</span>
                    </span>
                    <span
                      className={`sc-pill-stroke whitespace-nowrap rounded px-1 py-0.5 text-[8px] leading-none ${
                        isSsr
                          ? 'bg-gradient-to-r from-amber-500 to-rose-500 text-white'
                          : 'bg-purple-600 text-amber-100'
                      }`}
                    >
                      {card.badge}
                    </span>
                  </div>

                  {/* Bottom Name + Rarity Stars + NP Status */}
                  <div className="relative z-10 flex flex-col gap-0.5">
                    <span className="text-[9px] leading-none font-black tracking-tighter text-amber-300 drop-shadow-[0_1px_2px_#000]">
                      {'★'.repeat(sv.rarity)}
                    </span>
                    <span className="sc-pill-stroke truncate whitespace-nowrap text-[10px] leading-tight text-white">
                      {sv.name.split('·')[0]}
                    </span>
                    <span className="sc-pill-stroke w-fit whitespace-nowrap rounded bg-black/70 px-1 py-0.5 text-[8px] leading-none text-cyan-200">
                      {owned ? `宝具Lv.${owned.npLevel}` : '未契约·点检视'}
                    </span>
                  </div>
                </button>
              );
            }

            const ce = CRAFT_ESSENCE_META[card.id];
            return (
              <button
                key={`up_ce_${ce.id}`}
                type="button"
                data-testid={`featured-card-ce-${ce.id}`}
                onClick={() => handleInspectCard('ce', ce.id)}
                className="group relative flex aspect-[3/4] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border-2 border-[#38bdf8] p-1 text-left shadow-[0_0_10px_rgba(56,189,248,0.35)] transition-transform active:scale-95"
              >
                <img
                  src={ce.artPath}
                  alt={ce.name}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070a18] via-[#070a18]/25 to-transparent"
                />
                <div className="relative z-10 flex w-full items-center justify-between">
                  <span className="flex h-5 w-5 items-center justify-center rounded-md border border-black/80 bg-black/70 text-[10px]">
                    <span className="sc-emoji">🎴</span>
                  </span>
                  <span className="sc-pill-stroke whitespace-nowrap rounded bg-sky-600 px-1 py-0.5 text-[8px] leading-none text-white">
                    {card.badge}
                  </span>
                </div>
                <div className="relative z-10 flex flex-col gap-0.5">
                  <span className="text-[9px] leading-none font-black text-amber-300 drop-shadow-[0_1px_2px_#000]">
                    {'★'.repeat(ce.rarity)}
                  </span>
                  <span className="sc-pill-stroke truncate whitespace-nowrap text-[10px] leading-tight text-white">
                    {ce.name}
                  </span>
                  <span className="sc-pill-stroke w-fit max-w-full truncate whitespace-nowrap rounded bg-black/75 px-0.5 py-0.5 text-[7.5px] leading-none tracking-tighter text-amber-200">
                    {ce.id === 'ce_kaleidoscope'
                      ? '满破NP+100%'
                      : ce.id === 'ce_black_grail'
                        ? '满破宝具+80%'
                        : ce.shortChip(5).replace('★满破 ', '')}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Extra SR Lineup Strip when Standard Banner is active so ALL featured SRs are 1-tap inspectable */}
        {banner.id === 'banner_standard' ? (
          <div className="grid shrink-0 grid-cols-3 gap-1">
            {banner.featuredSr.map((srId) => {
              const sv = SERVANT_META[srId];
              return (
                <button
                  key={`std_sr_${srId}`}
                  type="button"
                  data-testid={`featured-card-servant-${srId}`}
                  onClick={() => handleInspectCard('servant', srId)}
                  className="flex cursor-pointer items-center gap-1 overflow-hidden rounded-lg border border-purple-400/60 bg-[#161c38]/90 px-1.5 py-1 text-left active:scale-96"
                >
                  <img
                    src={sv.portraitPath}
                    alt={sv.name}
                    className="h-6 w-5 shrink-0 rounded object-cover object-top"
                  />
                  <div className="min-w-0 flex-1 leading-none">
                    <div className="sc-pill-stroke truncate whitespace-nowrap text-[9px] text-amber-200">
                      ★4 {sv.name.split('·')[0]}
                    </div>
                    <div className="mt-0.5 truncate whitespace-nowrap text-[8px] font-bold text-slate-300">
                      {sv.classLabel.split(' ')[0]}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          /* Featured SSR True Name Noble Phantasm Teaser Strip */
          <div className="flex shrink-0 items-center justify-between gap-1.5 rounded-xl border border-white/15 bg-black/50 px-2.5 py-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="sc-emoji text-xs">⚡</span>
              <span className="sc-pill-stroke truncate whitespace-nowrap text-[10px] text-amber-200">
                当期宝具：{SERVANT_META[banner.featuredSsr[0]!]?.npTrueName}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleInspectCard('servant', banner.featuredSsr[0]!)}
              className="sc-pill-stroke shrink-0 cursor-pointer whitespace-nowrap rounded-full border border-amber-300/60 bg-amber-600/80 px-2 py-0.5 text-[9px] text-white active:scale-95"
            >
              满破详情 ▸
            </button>
          </div>
        )}

        {/* 60-Pull SSR Hard Pity Flowing Progress Bar */}
        <div
          data-testid="summon-pity-bar"
          className="mt-1 shrink-0 rounded-xl border border-amber-400/50 bg-[#090d1c]/92 px-2.5 py-1.5"
        >
          <div className="mb-1 flex items-center justify-between gap-1 whitespace-nowrap">
            <span className="sc-pill-stroke text-[10px] text-amber-200">
              已垫 {pity}/60 抽 · 再抽 {pullsToHardPity} 次必得 ★5 SSR 英灵!
            </span>
            {pity >= 45 && (
              <span className="sc-pill-stroke rounded-full bg-rose-600 px-1.5 py-0.5 text-[8px] leading-none text-white">
                概率UP递增中!
              </span>
            )}
          </div>
          <div className="relative h-2.5 w-full overflow-hidden rounded-full border border-black bg-[#141b33] p-0.5">
            <div
              style={{ width: `${Math.min(100, Math.max(4, (pity / 60) * 100))}%` }}
              className="skill-card-sheen relative h-full rounded-full bg-gradient-to-r from-[#38bdf8] via-[#c084fc] to-[#fde047] transition-all duration-300"
            />
          </div>
        </div>
      </section>

      {/* ====================================================================
          4. BOTTOM DUAL 3D TACTILE SUMMON BUTTONS (min-h-[54px])
         ==================================================================== */}
      <div className="relative z-10 grid shrink-0 grid-cols-2 gap-2 pt-2">
        {/* Single Summon */}
        <JuicyButton
          data-testid="btn-summon-1"
          variant={tickets >= 1 ? 'blue' : canSummonOne ? 'purple' : 'slate'}
          size="md"
          disabled={!canSummonOne}
          onClick={() => handleSummonTrigger(1)}
          className="min-h-[54px] w-full"
          faceClassName="min-h-[48px] px-2 py-1 whitespace-nowrap"
          labelClassName="flex-col !gap-0.5 whitespace-nowrap"
        >
          <span className="inline-flex items-center gap-1 text-sm whitespace-nowrap">
            <span className="sc-emoji">✨</span>
            <span>单次召唤</span>
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[10px] whitespace-nowrap text-amber-200">
            {tickets >= 1 ? (
              <>
                <span className="sc-emoji">🎫</span>
                <span>×1 呼符召唤</span>
              </>
            ) : (
              <>
                <span className="sc-emoji">💎</span>
                <span>30 圣晶召唤</span>
              </>
            )}
          </span>
        </JuicyButton>

        {/* 10x Multi Summon with Guaranteed ★4+ Servant Ribbon */}
        <div className="relative">
          <span className="sc-pill-stroke pointer-events-none absolute -top-2 right-1.5 z-20 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-gradient-to-r from-[#f43f5e] to-[#d97706] px-2 py-0.5 text-[9px] leading-none text-white shadow-md">
            必得★4+英灵!
          </span>
          <JuicyButton
            data-testid="btn-summon-10"
            variant={canSummonTen ? 'gold' : 'slate'}
            size="md"
            disabled={!canSummonTen}
            onClick={() => handleSummonTrigger(10)}
            className="min-h-[54px] w-full"
            faceClassName="min-h-[48px] px-2 py-1 whitespace-nowrap"
            labelClassName="flex-col !gap-0.5 whitespace-nowrap"
          >
            <span className="inline-flex items-center gap-1 text-sm whitespace-nowrap">
              <span className="sc-emoji">🌈</span>
              <span>十连圣晶召唤</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5 text-[10px] whitespace-nowrap text-amber-100">
              {tickets >= 10 ? (
                <>
                  <span className="sc-emoji">🎫</span>
                  <span>×10 免费十连</span>
                </>
              ) : tickets > 0 ? (
                <>
                  <span className="sc-emoji">🎫</span>
                  <span>×{tickets}+</span>
                  <span className="sc-emoji">💎</span>
                  <span>{tenNeededGems} 混合抵扣</span>
                </>
              ) : (
                <>
                  <span className="sc-emoji">💎</span>
                  <span>{TEN_SUMMON_GEM_COST} 圣晶十连</span>
                </>
              )}
            </span>
          </JuicyButton>
        </div>
      </div>

      {/* ====================================================================
          5. FULL-SCREEN FGO ASTROLABE SUMMON CEREMONY OVERLAY (z-[75])
         ==================================================================== */}
      {ceremonyPhase !== 'idle' && lastBatch && (
        <div
          data-testid="summon-ceremony-overlay"
          onClick={ceremonyPhase !== 'results' ? handleStageTap : undefined}
          className="safe-shell fixed inset-0 z-[75] flex flex-col items-center justify-between overflow-hidden bg-[#050713]/96 px-3 py-3 backdrop-blur-md"
        >
          {/* Ambient Summon Altar Art + Dynamic Rarity Aura */}
          <img
            src="/assets/bg_summon_altar.jpg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
          />
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 ${
              spinTier === 'rainbow'
                ? 'bg-[radial-gradient(circle_at_50%_45%,rgba(244,114,182,0.34)_0%,rgba(250,204,21,0.22)_32%,rgba(6,8,20,0.92)_74%)]'
                : spinTier === 'gold'
                  ? 'bg-[radial-gradient(circle_at_50%_45%,rgba(250,204,21,0.32)_0%,rgba(14,18,40,0.92)_72%)]'
                  : 'bg-[radial-gradient(circle_at_50%_45%,rgba(56,189,248,0.28)_0%,rgba(6,9,22,0.94)_72%)]'
            }`}
          />

          {/* Top Bar: Ceremony Stage Title + Always-Available [⏭️ 跳过演出] */}
          <div className="relative z-20 flex w-full max-w-[420px] items-center justify-between">
            <div className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/20 bg-black/55 px-3 py-1">
              <span className="sc-emoji text-xs">
                {spinTier === 'rainbow' ? '🌈' : spinTier === 'gold' ? '✨' : '💠'}
              </span>
              <span className="sc-pill-stroke text-xs text-amber-200">
                {ceremonyPhase === 'results'
                  ? `星界召唤契约结算 (${lastBatch.rolls.length}连)`
                  : spinTier === 'rainbow'
                    ? '特异虹光反应 · ★5 SSR 降临!'
                    : spinTier === 'gold'
                      ? '璀璨金环共鸣 · 高阶圣遗物!'
                      : '迦勒底星轨法阵运转中'}
              </span>
            </div>

            {ceremonyPhase !== 'results' && (
              <button
                type="button"
                data-testid="btn-skip-summon-anim"
                onClick={handleSkipCeremony}
                className="flex min-h-[40px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-gradient-to-b from-[#475569] to-[#1e293b] px-3 py-1 text-xs shadow-[0_3px_0_#090d1a] active:scale-95"
              >
                <NextIcon size={16} />
                <span className="sc-pill-stroke text-white">跳过演出</span>
              </button>
            )}
          </div>

          {/* STAGE 1: Multi-Layer Sacred Geometry Chaldea Hexagram Astrolabe Spin */}
          {ceremonyPhase === 'spin' && (
            <div className="relative z-10 flex flex-1 flex-col items-center justify-center">
              <div className="relative flex h-72 w-72 items-center justify-center">
                {/* Conic Sunburst Rays */}
                <div
                  aria-hidden="true"
                  style={{
                    background:
                      spinTier === 'rainbow'
                        ? 'conic-gradient(from 0deg, #f43f5e, #f59e0b, #fde047, #34d399, #38bdf8, #a855f7, #ec4899, #f43f5e)'
                        : spinTier === 'gold'
                          ? 'conic-gradient(from 0deg, transparent, rgba(250,204,21,0.65), transparent, rgba(245,158,11,0.65), transparent)'
                          : 'conic-gradient(from 0deg, transparent, rgba(56,189,248,0.6), transparent, rgba(99,102,241,0.6), transparent)',
                  }}
                  className="animate-rays-spin feathered-sunburst pointer-events-none absolute h-80 w-80 opacity-80"
                />

                {/* Sacred Geometry Chaldea Dual-Hexagram & 12-Zodiac Astrolabe SVG */}
                <ChaldeaAstrolabeCircle tier={spinTier} />

                {/* Rainbow Golden Feathers & Lightning Accents for ★5 SSR Servant */}
                {spinTier === 'rainbow' && (
                  <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20">
                    <span className="sc-emoji absolute top-2 left-8 animate-bounce text-2xl">
                      🪶
                    </span>
                    <span className="sc-emoji absolute top-6 right-6 animate-pulse text-2xl">
                      ⚡
                    </span>
                    <span className="sc-emoji absolute bottom-6 left-6 animate-pulse text-2xl">
                      ⚡
                    </span>
                    <span className="sc-emoji absolute right-8 bottom-3 animate-bounce text-2xl">
                      🪶
                    </span>
                  </div>
                )}
              </div>

              <p className="sc-text-stroke mt-4 animate-pulse whitespace-nowrap text-sm text-amber-200">
                {spinTier === 'rainbow' ? (
                  <>
                    <span className="sc-emoji">🌈</span>{' '}
                    <span>七彩金羽雷光共鸣！神话英灵回应召唤！</span>
                  </>
                ) : (
                  '轻点屏幕加速圣遗物共鸣...'
                )}
              </p>
            </div>
          )}

          {/* STAGE 2A: Silver Class Card Spark-Flip Surprise! */}
          {ceremonyPhase === 'spark_back' && climaxRoll && (
            <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-3">
              <div
                className={`relative flex aspect-[3/4] w-52 flex-col items-center justify-center overflow-hidden rounded-2xl border-4 p-4 transition-all duration-300 ${
                  sparkFlippedNow
                    ? 'scale-108 border-[#fde047] bg-gradient-to-b from-[#fef08a] via-[#f59e0b] to-[#78350f] shadow-[0_0_48px_#facc15]'
                    : 'border-slate-300 bg-gradient-to-b from-[#94a3b8] via-[#475569] to-[#1e293b] shadow-[0_0_24px_rgba(148,163,184,0.65)]'
                }`}
              >
                <span className="sc-emoji text-6xl">
                  {climaxRoll.kind === 'servant'
                    ? SERVANT_CLASS_META[SERVANT_META[climaxRoll.id as ServantId].servantClass].icon
                    : '🎴'}
                </span>
                <span className="sc-title-stroke mt-3 whitespace-nowrap text-base text-white">
                  {climaxRoll.kind === 'servant'
                    ? SERVANT_META[climaxRoll.id as ServantId].classLabel
                    : '概念礼装'}
                </span>
                {sparkFlippedNow && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-amber-300/35">
                    <span className="sc-emoji animate-ping text-6xl">⚡</span>
                  </div>
                )}
              </div>

              <span className="sc-title-stroke whitespace-nowrap text-base text-amber-300">
                {sparkFlippedNow ? (
                  <>
                    <span className="sc-emoji">⚡</span>{' '}
                    <span>刺啦——金雷破茧！银卡蜕变璀璨金卡！</span>
                  </>
                ) : (
                  '圣遗物职阶灵基显像中...'
                )}
              </span>
            </div>
          )}

          {/* STAGE 2B: Climax 3D Saint Graph Reveal */}
          {ceremonyPhase === 'climax_card' && climaxRoll && (
            <div className="animate-card-reveal relative z-10 flex flex-1 flex-col items-center justify-center gap-2.5 px-2">
              {climaxRoll.kind === 'servant' ? (
                (() => {
                  const sv = SERVANT_META[climaxRoll.id as ServantId];
                  const clsMeta = SERVANT_CLASS_META[sv.servantClass];
                  return (
                    <>
                      <div
                        className={`relative aspect-[3/4] w-56 overflow-hidden rounded-2xl border-4 shadow-[0_14px_40px_rgba(0,0,0,0.85)] ${
                          sv.rarity === 5
                            ? 'border-[#fde047] ring-4 ring-pink-400/60'
                            : 'border-[#fbbf24]'
                        }`}
                      >
                        <img
                          src={sv.portraitPath}
                          alt={sv.name}
                          className="h-full w-full object-cover object-top"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070a18] via-transparent to-black/30"
                        />

                        {/* Top Badges: Class + NEW / NP Upgrade / Spark Flip */}
                        <div className="absolute top-2 right-2 left-2 flex items-center justify-between">
                          <span
                            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-black bg-gradient-to-r ${clsMeta.badgeBg} px-2 py-0.5 text-[10px]`}
                          >
                            <span className="sc-emoji">{clsMeta.icon}</span>
                            <span className="sc-pill-stroke text-white">{clsMeta.label}</span>
                          </span>

                          {climaxRoll.isNew ? (
                            <span className="sc-pill-stroke whitespace-nowrap rounded-full border border-black bg-gradient-to-r from-emerald-400 to-teal-600 px-2 py-0.5 text-[10px] text-white">
                              NEW 初次契约!
                            </span>
                          ) : climaxRoll.npUpgradedTo ? (
                            <span className="sc-pill-stroke whitespace-nowrap rounded-full border border-black bg-gradient-to-r from-amber-400 to-orange-600 px-2 py-0.5 text-[10px] text-white">
                              <span className="sc-emoji">⚡</span> 宝具升至 Lv.{climaxRoll.npUpgradedTo}!
                            </span>
                          ) : (
                            <span className="sc-pill-stroke inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-black bg-pink-600 px-2 py-0.5 text-[10px] text-white">
                              <span>满宝转化 +{climaxRoll.starlightGranted}</span>
                              <span className="sc-emoji">🌟</span>
                            </span>
                          )}
                        </div>

                        {/* Bottom Name & Stars */}
                        <div className="absolute right-2.5 bottom-2.5 left-2.5 flex flex-col">
                          <span className="text-sm font-black text-amber-300 drop-shadow-[0_2px_2px_#000]">
                            {'★'.repeat(sv.rarity)} {sv.rarity === 5 ? 'SSR' : 'SR'}
                          </span>
                          <span className="sc-title-stroke whitespace-nowrap text-lg text-white">
                            {sv.name}
                          </span>
                          <span className="sc-pill-stroke whitespace-nowrap text-xs text-cyan-200">
                            宝具 · {sv.npTrueName}
                          </span>
                        </div>
                      </div>

                      {/* Summon Quote Speech Bubble */}
                      <div className="max-w-[360px] rounded-2xl border-2 border-amber-300/70 bg-[#111834]/95 px-3.5 py-2 text-center shadow-lg">
                        <p className="text-xs font-bold text-amber-100">“{sv.summonQuote}”</p>
                      </div>
                    </>
                  );
                })()
              ) : (
                (() => {
                  const ce = CRAFT_ESSENCE_META[climaxRoll.id as CraftEssenceId];
                  return (
                    <>
                      <div className="relative aspect-[3/4] w-52 overflow-hidden rounded-2xl border-4 border-sky-300 shadow-[0_14px_36px_rgba(0,0,0,0.85)]">
                        <img src={ce.artPath} alt={ce.name} className="h-full w-full object-cover" />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070a18] via-transparent to-black/30"
                        />
                        <div className="absolute top-2 right-2 left-2 flex items-center justify-between">
                          <span className="sc-pill-stroke whitespace-nowrap rounded-full border border-black bg-sky-700 px-2 py-0.5 text-[10px] text-white">
                            概念礼装
                          </span>
                          {climaxRoll.isNew && (
                            <span className="sc-pill-stroke whitespace-nowrap rounded-full border border-black bg-emerald-500 px-2 py-0.5 text-[10px] text-white">
                              NEW 初次获得!
                            </span>
                          )}
                        </div>
                        <div className="absolute right-2.5 bottom-2.5 left-2.5 flex flex-col">
                          <span className="text-xs font-black text-amber-300">
                            {'★'.repeat(ce.rarity)}
                          </span>
                          <span className="sc-title-stroke whitespace-nowrap text-lg text-white">
                            {ce.name}
                          </span>
                          <span className="sc-pill-stroke whitespace-nowrap text-xs text-amber-200">
                            {ce.shortChip(1)}
                          </span>
                        </div>
                      </div>
                    </>
                  );
                })()
              )}

              <span className="sc-pill-stroke animate-pulse whitespace-nowrap text-xs text-sky-200">
                轻点任意处展开契约结算盘 ▸
              </span>
            </div>
          )}

          {/* STAGE 3: 5×2 Saint Portrait Settlement Tray (data-testid="summon-results-grid") */}
          {ceremonyPhase === 'results' && (
            <div className="relative z-10 my-1 flex min-h-0 w-full max-w-[412px] flex-1 flex-col justify-between gap-2">
              <div
                data-testid="summon-results-grid"
                className={
                  lastBatch.rolls.length === 1
                    ? 'flex flex-1 items-center justify-center'
                    : 'grid flex-1 grid-cols-5 content-center gap-1.5'
                }
              >
                {lastBatch.rolls.map((roll, idx) => {
                  const isServant = roll.kind === 'servant';
                  const sv = isServant ? SERVANT_META[roll.id as ServantId] : null;
                  const ce = !isServant ? CRAFT_ESSENCE_META[roll.id as CraftEssenceId] : null;
                  const artPath = sv ? sv.portraitPath : (ce?.artPath ?? '');
                  const title = sv ? sv.name.split('·')[0] : (ce?.name ?? '');

                  const frameClass =
                    roll.rarity === 5
                      ? isServant
                        ? 'border-[#fde047] ring-2 ring-pink-400 shadow-[0_0_14px_rgba(244,114,182,0.75)]'
                        : 'border-[#fde047] shadow-[0_0_10px_rgba(250,204,21,0.55)]'
                      : roll.rarity === 4
                        ? 'border-[#fbbf24] shadow-[0_2px_0_#78350f]'
                        : 'border-[#94a3b8] opacity-95';

                  return (
                    <button
                      key={`roll_${idx}_${roll.id}`}
                      type="button"
                      data-testid={`summon-result-card-${idx}`}
                      onClick={() => handleInspectCard(roll.kind, roll.id)}
                      className={`animate-summon-grid-card relative flex aspect-[3/4] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border-2 bg-[#10162d] p-1 text-left active:scale-95 ${frameClass} ${
                        lastBatch.rolls.length === 1 ? 'w-44' : 'w-full'
                      }`}
                      style={{ animationDelay: wasSkipped ? '0ms' : `${idx * 16}ms` }}
                    >
                      <img
                        src={artPath}
                        alt={title}
                        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-top"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060916] via-transparent to-black/35"
                      />

                      {/* Top Badges: NEW / NP Lv↑ / Starlight */}
                      <div className="relative z-10 flex w-full items-start justify-between gap-0.5">
                        {roll.isNew ? (
                          <span className="sc-pill-stroke whitespace-nowrap rounded bg-emerald-500 px-1 py-0.5 text-[7.5px] leading-none text-white">
                            NEW
                          </span>
                        ) : roll.npUpgradedTo ? (
                          <span className="sc-pill-stroke whitespace-nowrap rounded bg-amber-500 px-1 py-0.5 text-[7.5px] leading-none tracking-tighter text-white">
                            NP{roll.npUpgradedTo}↑
                          </span>
                        ) : (
                          <span className="flex h-4 w-4 items-center justify-center rounded bg-black/65 text-[9px]">
                            <span className="sc-emoji">
                              {sv ? SERVANT_CLASS_META[sv.servantClass].icon : '🎴'}
                            </span>
                          </span>
                        )}

                        {roll.starlightGranted > 0 && (
                          <span className="sc-pill-stroke whitespace-nowrap rounded bg-pink-700/90 px-0.5 py-0.5 text-[7.5px] leading-none tracking-tighter text-pink-100">
                            +{roll.starlightGranted}
                            <span className="sc-emoji">🌟</span>
                          </span>
                        )}
                      </div>

                      {/* Bottom Rarity & Name */}
                      <div className="relative z-10 flex flex-col">
                        <span className="text-[8px] leading-none font-black text-amber-300">
                          {'★'.repeat(roll.rarity)}
                        </span>
                        <span className="sc-pill-stroke truncate whitespace-nowrap text-[9px] leading-tight text-white">
                          {title}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="text-center">
                <span className="sc-pill-stroke whitespace-nowrap rounded-full bg-black/55 px-3 py-0.5 text-[10px] text-cyan-200">
                  点按任意卡牌可检视满破与真名宝具详情
                </span>
              </div>

              {/* Settlement Bottom Action Row */}
              <div className="grid shrink-0 grid-cols-2 gap-2.5">
                <JuicyButton
                  data-testid="btn-summon-again-10"
                  variant={
                    (lastPullCount === 1 ? canSummonOne : canSummonTen) ? 'gold' : 'slate'
                  }
                  size="md"
                  disabled={lastPullCount === 1 ? !canSummonOne : !canSummonTen}
                  onClick={() => handleSummonTrigger(lastPullCount)}
                  className="min-h-[50px] w-full"
                  faceClassName="px-2 whitespace-nowrap"
                  labelClassName="text-sm whitespace-nowrap"
                >
                  <span className="sc-emoji">🌈</span>
                  <span>{lastPullCount === 1 ? '再来单抽' : '再来十连'}</span>
                </JuicyButton>

                <JuicyButton
                  data-testid="btn-close-summon-results"
                  variant="green"
                  size="md"
                  onClick={handleCloseResults}
                  className="min-h-[50px] w-full"
                  faceClassName="px-2 whitespace-nowrap"
                  labelClassName="text-sm whitespace-nowrap"
                >
                  <span className="sc-emoji">✅</span>
                  <span>确认收下</span>
                </JuicyButton>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          6. STARLIGHT QUARTZ EXCHANGE SHOP MODAL (data-testid="modal-starlight-shop")
         ==================================================================== */}
      {shopOpen && (
        <div
          data-testid="modal-starlight-shop"
          onClick={() => setShopOpen(false)}
          className="safe-shell fixed inset-0 z-[70] flex items-center justify-center bg-black/80 px-3 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sc-card flex max-h-[85dvh] w-full max-w-[400px] flex-col gap-2 overflow-hidden p-3"
          >
            {/* Header */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <StarlightIcon size={20} />
                <h3 className="sc-title-stroke text-base text-pink-200">星芒圣晶兑换所</h3>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-pink-400/60 bg-black/55 px-2.5 py-0.5 text-xs">
                  <StarlightIcon size={14} />
                  <span className="sc-pill-stroke text-pink-300">{starlight}</span>
                </span>
                <button
                  type="button"
                  data-testid="btn-close-starlight-shop"
                  aria-label="关闭星芒兑换所"
                  onClick={() => setShopOpen(false)}
                  className="sc-pill-stroke flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-2xl border-2 border-[#120c22] bg-gradient-to-b from-[#ff5969] to-[#d9162d] text-sm text-white shadow-[0_3px_0_#590612] active:scale-95"
                >
                  ✕
                </button>
              </div>
            </div>

            <p className="whitespace-nowrap rounded-lg bg-black/40 px-2.5 py-1 text-[10px] font-bold text-amber-200">
              每次召唤与重复英灵均赠星芒圣晶，可直换 ★5 神话英灵！
            </p>

            {shopToast && (
              <div className="sc-pill-stroke rounded-xl border border-amber-300 bg-emerald-700/95 px-3 py-1 text-center text-xs text-white">
                {renderEmojiSafeText(shopToast)}
              </div>
            )}

            {/* 2-Column Exchange Grid */}
            <div className="grid grid-cols-2 gap-2 overflow-y-auto pr-0.5">
              {STARLIGHT_SHOP_ITEMS.map((item) => {
                const svState = item.servantId ? save.servants?.[item.servantId] : undefined;
                const isMaxNp = Boolean(svState && svState.npLevel >= 5);
                const affordable = starlight >= item.cost && !isMaxNp;

                return (
                  <div
                    key={item.key}
                    data-testid={`shop-item-${item.key}`}
                    className="flex flex-col justify-between gap-1.5 rounded-2xl border-2 border-[#141a33] bg-gradient-to-b from-[#232d4f] to-[#13192f] p-2"
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (item.inspectId) {
                            soundDirector.playButtonUp();
                            openQuickInspect(item.inspectId);
                          }
                        }}
                        className="relative flex h-12 w-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-amber-300/60 bg-[#0d1226]"
                      >
                        {item.artPath ? (
                          <img
                            src={item.artPath}
                            alt={item.title}
                            className="h-full w-full object-cover object-top"
                          />
                        ) : item.key === 'ticket_1' ? (
                          <TicketIcon size={24} />
                        ) : (
                          <CrystalIcon size={24} />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="sc-pill-stroke truncate whitespace-nowrap text-[11px] text-white">
                          {item.title}
                        </div>
                        <div className="mt-0.5 truncate whitespace-nowrap text-[9px] font-bold text-sky-200/90">
                          {svState
                            ? `已契约 · 宝具 Lv.${svState.npLevel}/5`
                            : item.subChip}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid={`btn-exchange-${item.key}`}
                      disabled={!affordable}
                      onClick={() => handleExchange(item)}
                      className={`flex min-h-[38px] w-full cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 border-[#120c22] px-2 py-1 text-xs shadow-[0_2px_0_#090d1a] active:scale-96 disabled:cursor-not-allowed disabled:opacity-65 ${
                        isMaxNp
                          ? 'bg-slate-700'
                          : affordable
                            ? 'bg-gradient-to-b from-[#f472b6] to-[#db2777]'
                            : 'bg-gradient-to-b from-[#475569] to-[#293446]'
                      }`}
                    >
                      {isMaxNp ? (
                        <span className="sc-pill-stroke text-amber-200">已满宝 Lv.5</span>
                      ) : (
                        <>
                          <StarlightIcon size={13} />
                          <span className="sc-pill-stroke text-white">{item.cost} 兑换</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          7. SUMMON RATES & PITY DETAILS MODAL (data-testid="modal-summon-rates")
         ==================================================================== */}
      {ratesOpen && (
        <div
          data-testid="modal-summon-rates"
          onClick={() => setRatesOpen(false)}
          className="safe-shell fixed inset-0 z-[70] flex items-center justify-center bg-black/80 px-3 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sc-card flex max-h-[84dvh] w-full max-w-[400px] flex-col gap-2.5 overflow-y-auto p-3.5"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="sc-emoji text-base">📊</span>
                <h3 className="sc-title-stroke text-base text-amber-200">
                  圣遗物召唤概率与保底法则
                </h3>
              </div>
              <button
                type="button"
                data-testid="btn-close-summon-rates"
                aria-label="关闭概率公示"
                onClick={() => setRatesOpen(false)}
                className="sc-pill-stroke flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-2xl border-2 border-[#120c22] bg-gradient-to-b from-[#ff5969] to-[#d9162d] text-sm text-white shadow-[0_3px_0_#590612] active:scale-95"
              >
                ✕
              </button>
            </div>

            {/* Rate Pills */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between rounded-xl border border-amber-400/60 bg-amber-950/45 px-2.5 py-1.5">
                <span className="sc-pill-stroke whitespace-nowrap text-xs text-amber-300">
                  ★5 SSR 星界英灵
                </span>
                <span className="sc-pill-stroke whitespace-nowrap text-xs text-white">
                  3.0% (当期UP占 72%)
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-purple-400/50 bg-purple-950/45 px-2.5 py-1.5">
                <span className="sc-pill-stroke whitespace-nowrap text-xs text-purple-200">
                  ★4 SR 星界英灵
                </span>
                <span className="sc-pill-stroke whitespace-nowrap text-xs text-white">
                  9.5% (十连必得★4+英灵)
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-sky-400/50 bg-sky-950/45 px-2.5 py-1.5">
                <span className="sc-pill-stroke whitespace-nowrap text-xs text-sky-200">
                  ★5 SSR 概念礼装
                </span>
                <span className="sc-pill-stroke whitespace-nowrap text-xs text-white">
                  8.5% (推荐礼装占 70%)
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-slate-500/45 bg-slate-900/60 px-2.5 py-1.5">
                <span className="sc-pill-stroke whitespace-nowrap text-xs text-slate-200">
                  ★4 / ★3 概念礼装
                </span>
                <span className="sc-pill-stroke whitespace-nowrap text-xs text-slate-300">
                  24.0% / 55.0%
                </span>
              </div>
            </div>

            {/* Pity & Spark Rules */}
            <div className="flex flex-col gap-1.5 rounded-xl border border-white/15 bg-black/45 p-2.5 text-[11px] font-bold text-slate-200">
              <div className="flex items-center gap-1.5">
                <span className="sc-emoji">🌈</span>
                <span>
                  <strong className="text-amber-300">60抽硬保底</strong>：第45抽起概率递增，第60抽100%必得★5英灵（跨卡池继承）。
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="sc-emoji">⚡</span>
                <span>
                  <strong className="text-sky-300">银转金异变</strong>：英灵降临时有概率触发银色职阶卡刺啦蜕变金卡演出！
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="sc-emoji">🌟</span>
                <span>
                  <strong className="text-pink-300">宝具升阶与星芒</strong>：重复英灵自动升宝具至Lv.5，并赠星芒圣晶直换SSR。
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

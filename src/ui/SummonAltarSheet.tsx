import React, { useEffect, useMemo, useRef, useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import { PET_META } from '../core/catalog';
import type {
  MageHeroId,
  PetId,
  RelicGearId,
  SummonBannerId,
  SummonRollItem,
} from '../core/contracts';
import {
  EMBER_SHOP_ITEMS,
  type EmberShopItemDef,
  GEAR_SET_META,
  MAGE_HERO_META,
  RELIC_GEAR_META,
  getDailySummonBanners,
  getLocalDayKey,
} from '../core/mageArsenalCatalog';
import {
  HARD_PITY_CAP,
  SINGLE_SUMMON_GEM_COST,
  TEN_SUMMON_GEM_COST,
  type SummonBatchResult,
  buildDefaultMagesRecord,
  getSummonBannerUnlockChapter,
  isSummonBannerUnlocked,
  useGameStore,
} from '../store/useGameStore';
import { getBannerPity } from '../store/storeSelectorsAndBadges';
import { getSummonablePetIds, getSummonMythicChance } from '../store/mageSummonLogic';
import {
  AstralEmberIcon,
  CrystalIcon,
  GemIcon,
  NextIcon,
  SoulShardIcon,
  WishScrollIcon,
} from './GameIcons';
import { JuicyButton } from './JuicyButton';
import { renderEmojiSafeText } from './emojiText';

type CeremonyPhase = 'idle' | 'spin' | 'spark_flip' | 'single_reveal' | 'results';

const BANNER_TAB_ICONS: Record<SummonBannerId, string> = {
  banner_archmages: '🧙',
  banner_mixed: '🌈',
  banner_sanctuary: '🐾',
  banner_relics: '⚔️',
};

const BANNER_SHORT_TITLE: Record<SummonBannerId, string> = {
  banner_archmages: '法师池',
  banner_mixed: '万象混池',
  banner_sanctuary: '魔宠圣殿',
  banner_relics: '神装秘库',
};

function buildHighlightQueue(rolls: SummonRollItem[]): SummonRollItem[] {
  if (rolls.length === 0) return [];
  const highlights = rolls.filter((r) => r.rarity >= 4 || r.isNew || r.isSparkFlip);
  if (highlights.length > 0) {
    return highlights.sort((a, b) => {
      if (b.rarity !== a.rarity) return b.rarity - a.rarity;
      if (Number(b.isNew) !== Number(a.isNew)) return Number(b.isNew) - Number(a.isNew);
      return Number(b.isSparkFlip) - Number(a.isSparkFlip);
    });
  }
  return [rolls[0]!];
}

function getRollKindBadge(roll: SummonRollItem): { label: string; bgClass: string } {
  if (roll.kind === 'mage') {
    if (roll.rarity === 5) {
      return {
        label: '★5 传世大魔导',
        bgClass: 'bg-gradient-to-r from-amber-500 to-rose-600 text-white',
      };
    }
    if (roll.rarity === 4) {
      return {
        label: '★4 史诗魔导',
        bgClass: 'bg-gradient-to-r from-purple-600 to-indigo-600 text-amber-100',
      };
    }
    return { label: '法师升星魂晶', bgClass: 'bg-sky-700 text-sky-100' };
  }
  if (roll.kind === 'relic_gear') {
    return {
      label: 'S级传世神装',
      bgClass: 'bg-gradient-to-r from-amber-500 to-orange-600 text-white',
    };
  }
  if (roll.kind === 'pet') {
    return {
      label: '契约元素魔宠',
      bgClass: 'bg-gradient-to-r from-teal-500 to-emerald-600 text-white',
    };
  }
  return {
    label: roll.rarity >= 4 ? '史诗共鸣套装' : '稀有套装部件',
    bgClass: roll.rarity >= 4 ? 'bg-purple-700 text-purple-100' : 'bg-slate-700 text-slate-100',
  };
}

function resolveRollInspectId(roll: SummonRollItem): string | null {
  if (roll.kind === 'mage') {
    const cleanId = roll.id.startsWith('shard_') ? roll.id.slice('shard_'.length) : roll.id;
    return `mage:${cleanId}`;
  }
  if (roll.kind === 'relic_gear') {
    return `relic_gear:${roll.id}`;
  }
  if (roll.kind === 'pet') {
    return `pet:${roll.id}`;
  }
  if (roll.kind === 'set_gear' && roll.gearGranted?.setId) {
    return `gear_set:${roll.gearGranted.setId}`;
  }
  return null;
}

const ASTROLABE_TICKS = Array.from({ length: 36 }, (_, idx) => {
  const deg = idx * 10;
  const rad = ((deg - 90) * Math.PI) / 180;
  const isMajor = idx % 3 === 0;
  const rOuter = isMajor ? 128 : 124;
  const rInner = isMajor ? 110 : 116;
  const rNode = 119;
  const rPoly = 108;
  return {
    idx,
    isMajor,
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

const CELESTIAL_DODECAGON_POINTS = ASTROLABE_TICKS.filter((t) => t.isMajor)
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

const ASTRAL_CORE_STAR_POINTS = Array.from({ length: 16 }, (_, idx) => {
  const rad = ((idx * 22.5 - 90) * Math.PI) / 180;
  const r = idx % 4 === 0 ? 35 : idx % 4 === 2 ? 23 : 10;
  return `${(140 + r * Math.cos(rad)).toFixed(2)},${(140 + r * Math.sin(rad)).toFixed(2)}`;
}).join(' ');

const ArcaneAstrolabeCircle: React.FC<{ tier: 'blue' | 'gold' | 'rainbow' }> = ({ tier }) => {
  const ringStroke =
    tier === 'rainbow'
      ? 'url(#arcaneAstrolabeRainbowGrad)'
      : tier === 'gold'
        ? 'url(#arcaneAstrolabeGoldGrad)'
        : 'url(#arcaneAstrolabeBlueGrad)';
  const coreFill =
    tier === 'rainbow'
      ? 'url(#arcaneCoreRainbowRadial)'
      : tier === 'gold'
        ? 'url(#arcaneCoreGoldRadial)'
        : 'url(#arcaneCoreBlueRadial)';
  const accentColor =
    tier === 'rainbow' ? '#fdf2f8' : tier === 'gold' ? '#fef08a' : '#bae6fd';
  const glowClass =
    tier === 'rainbow'
      ? 'drop-shadow-[0_0_20px_rgba(244,114,182,0.92)]'
      : tier === 'gold'
        ? 'drop-shadow-[0_0_16px_rgba(250,204,21,0.88)]'
        : 'drop-shadow-[0_0_14px_rgba(56,189,248,0.85)]';

  return (
    <div className={`pointer-events-none relative h-66 w-66 ${glowClass}`}>
      <svg aria-hidden="true" className="pointer-events-none absolute h-0 w-0">
        <defs>
          <linearGradient id="arcaneAstrolabeBlueGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#e0f2fe" />
            <stop offset="45%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#818cf8" />
          </linearGradient>
          <linearGradient id="arcaneAstrolabeGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fef9c3" />
            <stop offset="50%" stopColor="#facc15" />
            <stop offset="100%" stopColor="#f97316" />
          </linearGradient>
          <linearGradient id="arcaneAstrolabeRainbowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fb7185" />
            <stop offset="20%" stopColor="#f97316" />
            <stop offset="38%" stopColor="#fde047" />
            <stop offset="56%" stopColor="#34d399" />
            <stop offset="74%" stopColor="#38bdf8" />
            <stop offset="88%" stopColor="#818cf8" />
            <stop offset="100%" stopColor="#e879f9" />
          </linearGradient>
          <radialGradient id="arcaneCoreBlueRadial" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="42%" stopColor="#7dd3fc" />
            <stop offset="82%" stopColor="#0284c7" />
            <stop offset="100%" stopColor="#1e3a8a" stopOpacity="0.9" />
          </radialGradient>
          <radialGradient id="arcaneCoreGoldRadial" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="40%" stopColor="#fef08a" />
            <stop offset="80%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#92400e" stopOpacity="0.92" />
          </radialGradient>
          <radialGradient id="arcaneCoreRainbowRadial" cx="50%" cy="50%" r="58%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="30%" stopColor="#fef08a" />
            <stop offset="58%" stopColor="#f472b6" />
            <stop offset="82%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#7c3aed" stopOpacity="0.95" />
          </radialGradient>
        </defs>
      </svg>

      {/* RING 1: Outer 12-Constellation Degree Scale Ring (Clockwise 14s) */}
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
          points={CELESTIAL_DODECAGON_POINTS}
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
              stroke={t.isMajor ? accentColor : ringStroke}
              strokeWidth={t.isMajor ? 2.4 : 1.2}
              strokeLinecap="round"
              opacity={t.isMajor ? 0.98 : 0.65}
            />
            {t.isMajor && (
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

      {/* RING 2: Sacred Geometric Interlocking Arcane Hexagrams (Counter-Clockwise 5.4s) */}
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
        {HEXAGRAM_VERTICES.map((v, i) => (
          <g key={i}>
            <circle cx={v.x} cy={v.y} r="5.2" fill="#090d1f" stroke={ringStroke} strokeWidth="2" />
            <circle cx={v.x} cy={v.y} r="2.4" fill="#ffffff" />
          </g>
        ))}
      </svg>

      {/* RING 3: Inner Astral Orbit & Starlight Singularity Core (Clockwise 2.5s) */}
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
        <polygon
          points={ASTRAL_CORE_STAR_POINTS}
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
  const exchangeEmberShop = useGameStore((s) => s.exchangeEmberShop);
  const openQuickInspect = useGameStore((s) => s.openQuickInspect);

  const [selectedBannerId, setSelectedBannerId] = useState<SummonBannerId>('banner_archmages');
  const [ceremonyPhase, setCeremonyPhase] = useState<CeremonyPhase>('idle');
  const summonBusyRef = useRef(false);
  useEffect(() => {
    if (ceremonyPhase === 'idle' || ceremonyPhase === 'results') summonBusyRef.current = false;
  }, [ceremonyPhase]);
  const [sparkFlippedNow, setSparkFlippedNow] = useState(false);
  const [wasSkipped, setWasSkipped] = useState(false);
  const [lastBatch, setLastBatch] = useState<SummonBatchResult | null>(null);
  const [lastPullCount, setLastPullCount] = useState<1 | 10>(10);
  const [highlightQueue, setHighlightQueue] = useState<SummonRollItem[]>([]);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [bannerLockToast, setBannerLockToast] = useState<string | null>(null);

  const [shopOpen, setShopOpen] = useState(false);
  const [ratesOpen, setRatesOpen] = useState(false);
  const [shopToast, setShopToast] = useState<{ ok: boolean; text: string } | null>(null);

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

  // Support Android Hardware Back gesture inside modals & summoning ceremony
  useEffect(() => {
    if (ceremonyPhase === 'idle' && !shopOpen && !ratesOpen) return;
    const onBack = (ev: Event) => {
      const st = useGameStore.getState();
      if (ev.defaultPrevented || st.codexOpen || st.quickInspectEntryId || st.settingsOpen) return;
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
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !ev.repeat) onBack(ev);
    };
    window.addEventListener('arcane-back-press', onBack);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('arcane-back-press', onBack);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [ceremonyPhase, shopOpen, ratesOpen]);

  const todayKey = getLocalDayKey();
  const dailyBanners = useMemo(
    () => getDailySummonBanners(todayKey, save.unlockedChapter),
    [todayKey, save.unlockedChapter],
  );
  const banner = useMemo(
    () => dailyBanners.find((b) => b.id === selectedBannerId) ?? dailyBanners[0]!,
    [dailyBanners, selectedBannerId],
  );
  const bannerUnlocked = isSummonBannerUnlocked(save, banner.id);
  const bannerUnlockChapter = getSummonBannerUnlockChapter(banner.id);
  const climaxRoll = highlightQueue[highlightIdx] ?? null;

  const magesMap = useMemo(
    () => ({
      ...buildDefaultMagesRecord(),
      ...(save.mages ?? {}),
    }),
    [save.mages],
  );

  const wishScrolls = save.wishScrolls ?? 0;
  const astralEmbers = save.astralEmbers ?? 0;
  const pity = getBannerPity(save, selectedBannerId);
  const pullsToHardPity = Math.max(1, HARD_PITY_CAP - pity);
  const hasMythicPet = ratesOpen && banner.featuredPets.length > 0 &&
    getSummonablePetIds(save.unlockedChapter, save.unlockedPets, 5).length > 0;

  const canSummonOne = bannerUnlocked && (wishScrolls >= 1 || save.gems >= SINGLE_SUMMON_GEM_COST);
  const tenNeededGems = Math.max(0, 10 - wishScrolls) * SINGLE_SUMMON_GEM_COST;
  const canSummonTen = bannerUnlocked && (wishScrolls >= 10 || save.gems >= tenNeededGems);

  const spinTier: 'blue' | 'gold' | 'rainbow' = useMemo(() => {
    if (!lastBatch) return 'blue';
    if (lastBatch.hasMythicDrop) return 'rainbow';
    if (lastBatch.highestRarity >= 4) return 'gold';
    return 'blue';
  }, [lastBatch]);

  const totalBatchEmbers = useMemo(() => {
    if (!lastBatch) return 0;
    return lastBatch.rolls.reduce((sum, r) => sum + r.embersGranted, 0);
  }, [lastBatch]);

  const showBannerToast = (msg: string) => {
    setBannerLockToast(msg);
    const tid = window.setTimeout(() => {
      setBannerLockToast((prev) => (prev === msg ? null : prev));
    }, 2400);
    timersRef.current.push(tid);
  };

  const enterHighlightRevealAt = (queue: SummonRollItem[], idx: number) => {
    clearCeremonyTimers();
    const highlight = queue[idx];
    if (!highlight) {
      setWasSkipped(false);
      setCeremonyPhase('results');
      return;
    }
    setHighlightIdx(idx);
    if (highlight.isSparkFlip) {
      setSparkFlippedNow(false);
      setCeremonyPhase('spark_flip');
      const tSpark = window.setTimeout(() => {
        setSparkFlippedNow(true);
        soundDirector.playSparkFlip();
      }, 400);
      const tCard = window.setTimeout(() => {
        setCeremonyPhase('single_reveal');
        if (highlight.rarity === 5) {
          soundDirector.playVictoryFanfare();
        } else {
          soundDirector.playStarStamp(3);
        }
      }, 940);
      timersRef.current.push(tSpark, tCard);
    } else {
      setCeremonyPhase('single_reveal');
      if (highlight.rarity === 5) {
        soundDirector.playVictoryFanfare();
      } else if (highlight.rarity >= 4) {
        soundDirector.playStarStamp(3);
      } else {
        soundDirector.playButtonUp();
      }
    }
  };

  const handleSummonTrigger = (count: 1 | 10) => {
    // v7.1: a fast double tap could spend currency twice before the ceremony overlay rendered
    if (summonBusyRef.current || (ceremonyPhase !== 'idle' && ceremonyPhase !== 'results')) return;
    soundDirector.unlock();
    if (!bannerUnlocked) {
      soundDirector.playButtonDown();
      showBannerToast(`通关第 ${bannerUnlockChapter - 1} 章解锁【${banner.title}】`);
      return;
    }
    const res = performSummon(banner.id, count);
    if (!res.ok || res.rolls.length === 0) {
      soundDirector.playButtonDown();
      return;
    }
    summonBusyRef.current = true;

    clearCeremonyTimers();
    const queue = buildHighlightQueue(res.rolls);
    const tier: 'blue' | 'gold' | 'rainbow' = res.hasMythicDrop
      ? 'rainbow'
      : res.highestRarity >= 4
        ? 'gold'
        : 'blue';

    setLastBatch(res);
    setLastPullCount(count);
    setHighlightQueue(queue);
    setHighlightIdx(0);
    setSparkFlippedNow(false);
    setWasSkipped(false);
    setCeremonyPhase('spin');
    soundDirector.playSummonSpin(tier);

    const tNext = window.setTimeout(() => {
      enterHighlightRevealAt(queue, 0);
    }, 960);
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
    if (ceremonyPhase === 'spin' && highlightQueue.length > 0) {
      enterHighlightRevealAt(highlightQueue, 0);
    } else if (ceremonyPhase === 'spark_flip') {
      clearCeremonyTimers();
      setSparkFlippedNow(true);
      setCeremonyPhase('single_reveal');
      if (climaxRoll?.rarity === 5) {
        soundDirector.playVictoryFanfare();
      } else {
        soundDirector.playStarStamp(3);
      }
    } else if (ceremonyPhase === 'single_reveal') {
      if (highlightIdx + 1 < highlightQueue.length) {
        enterHighlightRevealAt(highlightQueue, highlightIdx + 1);
      } else {
        clearCeremonyTimers();
        soundDirector.playButtonUp();
        setWasSkipped(false);
        setCeremonyPhase('results');
      }
    }
  };

  const handleCloseResults = () => {
    clearCeremonyTimers();
    setCeremonyPhase('idle');
  };

  const handleExchangeEmberItem = (item: EmberShopItemDef) => {
    soundDirector.unlock();
    const res = exchangeEmberShop(item.id);
    setShopToast({ ok: res.ok, text: res.label });
    if (res.ok) {
      if (item.rewardKind === 'relic_random') {
        soundDirector.playVictoryFanfare();
      } else {
        soundDirector.playStarStamp(3);
      }
    } else {
      soundDirector.playButtonDown();
    }
    const tid = window.setTimeout(() => {
      setShopToast((prev) => (prev?.text === res.label ? null : prev));
    }, 2400);
    timersRef.current.push(tid);
  };

  const inspectFeaturedMage = (id: MageHeroId) => {
    soundDirector.playButtonUp();
    openQuickInspect(`mage:${id}`);
  };

  const inspectFeaturedRelic = (id: RelicGearId) => {
    soundDirector.playButtonUp();
    openQuickInspect(`relic_gear:${id}`);
  };

  const inspectFeaturedPet = (id: PetId) => {
    soundDirector.playButtonUp();
    openQuickInspect(`pet:${id}`);
  };

  return (
    <div
      data-testid="summon-altar-sheet"
      className="relative flex h-full min-h-0 w-full flex-col justify-between gap-1.5 overflow-hidden rounded-2xl border-[2.5px] border-[#120c24] bg-[#090d1f] p-2 shadow-[0_8px_24px_rgba(0,0,0,0.78)]"
    >
      {/* Painted Arcane Sanctuary Summon Altar Background */}
      <img
        src="/assets/bg_summon_altar.jpg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-88"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_26%,rgba(56,189,248,0.18)_0%,rgba(12,15,36,0.74)_60%,rgba(6,8,20,0.94)_100%)]"
      />

      {/* ====================================================================
          1. TOP BAR: 📜 秘术祈愿券 + ✨ 星辉余烬 (兑换所) + 📊 概率与保底公示 + 50抽★5硬保底条
         ==================================================================== */}
      <div className="relative z-10 flex shrink-0 flex-col gap-1.5">
        <div className="grid grid-cols-3 gap-1 [&>*]:justify-center [&>*]:px-1">
          {/* 📜 秘术祈愿券 */}
          <div
            data-testid="hud-wish-scrolls"
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-amber-400/60 bg-[#141a33]/94 px-2.5 py-1 shadow-sm"
          >
            <WishScrollIcon size={18} />
            <div className="flex flex-col leading-none">
              <span className="whitespace-nowrap text-[8.5px] font-bold text-amber-200/90">
                秘术祈愿券
              </span>
              <span className="sc-pill-stroke text-[11px] text-amber-300">{wishScrolls}</span>
            </div>
          </div>

          {/* ✨ 星辉余烬 -> Opens Ember Exchange Shop Modal */}
          <button
            type="button"
            data-testid="btn-open-ember-shop"
            onClick={() => {
              soundDirector.playButtonUp();
              setShopOpen(true);
            }}
            className="relative flex min-h-[44px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border-2 border-[#120c22] bg-gradient-to-b from-[#ec4899] to-[#9d174d] px-2.5 py-1 text-[10.5px] shadow-[0_3px_0_#4a0823] active:translate-y-0.5"
          >
            <AstralEmberIcon size={16} />
            <span className="sc-pill-stroke flex flex-col text-white">
              <span>星辉余烬</span>
              <span>{astralEmbers}</span>
            </span>
          </button>

          {/* 📊 概率与保底公示 */}
          <button
            type="button"
            data-testid="btn-summon-rates"
            onClick={() => {
              soundDirector.playButtonUp();
              setRatesOpen(true);
            }}
            className="relative flex min-h-[44px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-xl border-2 border-[#120c22] bg-gradient-to-b from-[#3b4b6b] to-[#1e293b] px-2.5 py-1 text-[10px] shadow-[0_3px_0_#0b0f1c] active:translate-y-0.5"
          >
            <span className="sc-emoji text-xs">📊</span>
            <span className="sc-pill-stroke text-slate-100">概率与保底</span>
          </button>
        </div>

        {/* 50-Pull ★5 Mythic Hard Pity Progress Bar */}
        <div
          data-testid="summon-pity-bar"
          className="rounded-xl border border-amber-400/55 bg-[#090d1c]/92 px-2.5 py-1.5"
        >
          <div className="mb-1 flex items-center justify-between gap-1 text-[10px]">
            <span className="sc-pill-stroke text-amber-300">
              <span className="sc-emoji">🌟</span> 50抽★5传世硬保底
            </span>
            <span className="sc-pill-stroke text-sky-200">
              距离必出★5还差 {pullsToHardPity} 抽 ({pity}/{HARD_PITY_CAP})
            </span>
          </div>
          <div className="relative h-2.5 w-full overflow-hidden rounded-full border border-black bg-[#141b33] p-0.5">
            <div
              style={{
                width: `${Math.min(100, Math.max(4, (pity / HARD_PITY_CAP) * 100))}%`,
              }}
              className="skill-card-sheen relative h-full rounded-full bg-gradient-to-r from-[#38bdf8] via-[#c084fc] to-[#fde047] transition-all duration-300"
            />
          </div>
        </div>
      </div>

      {/* ====================================================================
          2. 4 BANNER SWITCHER TABS (大魔导 | 万象混合 | 魔宠圣坛 | 纯神装池) + DAILY ROTATING UP
         ==================================================================== */}
      {bannerLockToast && (
        <div
          data-testid="summon-lock-toast"
          className="relative z-20 rounded-xl border border-amber-300/80 bg-[#1a1336]/95 px-2.5 py-1.5 text-center shadow"
        >
          <span className="sc-pill-stroke text-[11px] text-amber-200">
            {renderEmojiSafeText(bannerLockToast)}
          </span>
        </div>
      )}

      <div
        role="tablist"
        aria-label="星界祈愿圣坛主题切换"
        className="relative z-10 grid shrink-0 grid-cols-4 gap-1"
      >
        {dailyBanners.map((b) => {
          const active = b.id === banner.id;
          const isUnlocked = isSummonBannerUnlocked(save, b.id);
          return (
            <button
              key={b.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`banner-tab-${b.id}`}
              onClick={() => {
                soundDirector.unlock();
                if (!isUnlocked) {
                  soundDirector.playButtonDown();
                  const req = getSummonBannerUnlockChapter(b.id);
                  setBannerLockToast(`🔒 通关第 ${req - 1} 章解锁【${b.title}】（预览今日 UP 阵容）`);
                } else {
                  soundDirector.playButtonUp();
                  setBannerLockToast(null);
                }
                setSelectedBannerId(b.id);
              }}
              style={
                active
                  ? {
                      borderColor: '#fde047',
                      boxShadow: `0 3px 0 #0c0f20, 0 0 12px ${b.accentHex}75`,
                    }
                  : undefined
              }
              className={`relative flex min-h-[44px] cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-xl border-2 px-1 py-1 text-[10px] transition-all active:scale-96 ${
                active
                  ? 'bg-gradient-to-b from-[#2a3869] to-[#162042]'
                  : 'border-[#18203c] bg-[#121830]/90 opacity-85'
              } ${!isUnlocked ? 'opacity-75' : ''}`}
            >
              <span className="sc-emoji text-[11px]">
                {isUnlocked ? BANNER_TAB_ICONS[b.id] : '🔒'}
              </span>
              <span className="sc-pill-stroke text-white">{BANNER_SHORT_TITLE[b.id]}</span>
            </button>
          );
        })}
      </div>

      {/* ====================================================================
          3. UP SANCTUARY SHOWCASE STAGE (Daily Rotating UP: Mages + S-Relics + Pets + Sets)
         ==================================================================== */}
      <section key={banner.id} className="relative z-10 flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto rounded-2xl border-2 border-amber-300/55 bg-[#0c1228]/86 p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
        {/* Banner Title & Daily Rotating UP Headline */}
        <div
          style={{
            background: `linear-gradient(90deg, ${banner.accentHex}38 0%, rgba(16, 23, 50, 0.92) 100%)`,
          }}
          className="shrink-0 rounded-xl border border-amber-300/40 px-2.5 py-1.5"
        >
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="sc-pill-stroke shrink-0 rounded-full border border-black bg-amber-500 px-2 py-0.5 text-[9.5px] leading-none text-white">
                {renderEmojiSafeText(banner.badgeText)}
              </span>
              <h2 className="sc-text-stroke text-xs text-amber-200">{banner.title}</h2>
            </div>
            <span
              data-testid="banner-daily-up-badge"
              className="sc-pill-stroke shrink-0 whitespace-nowrap rounded-lg border border-amber-300/50 bg-black/55 px-1.5 py-0.5 text-[9px] text-amber-200"
            >
              每日轮换
            </span>
          </div>
          {banner.dailyUpLabel && (
            <div className="mt-1 flex items-center justify-between gap-1 rounded-lg bg-black/45 px-2 py-0.5 text-[9.5px]">
              <span className="sc-pill-stroke text-cyan-200">
                {renderEmojiSafeText(banner.dailyUpLabel)}
              </span>
              <span className="shrink-0 font-bold text-slate-300">{todayKey}</span>
            </div>
          )}
          <p className="mt-1 text-[10px] leading-snug font-extrabold text-white/95">
            {renderEmojiSafeText(banner.subtitle)}
          </p>
          {!bannerUnlocked && (
            <div
              data-testid="banner-locked-notice"
              className="mt-1.5 flex items-center justify-center gap-1 rounded-lg border border-rose-400/60 bg-rose-950/75 px-2 py-1 text-[10px]"
            >
              <span className="sc-emoji">🔒</span>
              <span className="sc-pill-stroke text-rose-100">
                通关第 {bannerUnlockChapter - 1} 章后正式开启本祈愿卡池
              </span>
            </div>
          )}
        </div>

        {/* UP Row A: Featured Playable Chibi Mages */}
        {banner.featuredMages.length > 0 && (
          <div className="shrink-0">
            <div className="mb-1 flex items-center justify-between px-0.5 text-[10px]">
              <span className="sc-pill-stroke text-amber-200">
                <span className="sc-emoji">🧙</span> 今日法师 UP
              </span>
              <span className="text-[9.5px] font-bold text-sky-200/90">重复自动转魂晶</span>
            </div>

            <div
              className={`grid gap-1.5 ${
                banner.featuredMages.length <= 2 ? 'grid-cols-2' : 'grid-cols-3'
              }`}
            >
              {banner.featuredMages.map((mageId) => {
                const mMeta = MAGE_HERO_META[mageId];
                const mState = magesMap[mageId];
                const isMythic = mMeta.rarity === 5;
                const isOwned = Boolean(mState?.unlocked);
                const unlockCh = mMeta.unlockChapter ?? 0;
                const isChapterLockedUp = unlockCh > save.unlockedChapter && !isOwned;

                return (
                  <button
                    key={`up_mage_${mageId}`}
                    type="button"
                    data-testid={`featured-mage-${mageId}`}
                    onClick={() => inspectFeaturedMage(mageId)}
                    className={`group relative flex cursor-pointer flex-col items-center justify-between overflow-hidden rounded-xl border-2 bg-gradient-to-b from-[#1a2448] to-[#0d1329] p-1.5 text-center transition-transform active:scale-96 ${
                      isMythic
                        ? 'border-[#fde047] shadow-[0_0_12px_rgba(250,204,21,0.35)]'
                        : 'border-[#c084fc]'
                    }`}
                  >
                    {/* Top Badges: Rarity UP + [?] */}
                    <div className="flex w-full items-center justify-between gap-1">
                      <span
                        className={`sc-pill-stroke rounded px-1 py-0.5 text-[8.5px] leading-none ${
                          isMythic
                            ? 'bg-gradient-to-r from-amber-500 to-rose-500 text-white'
                            : 'bg-purple-600 text-amber-100'
                        }`}
                      >
                        ★{mMeta.rarity} UP
                      </span>
                      <span className="flex h-5 w-5 items-center justify-center rounded-full border border-sky-300/75 bg-[#0b1228] text-[10px] font-black text-sky-200">
                        ?
                      </span>
                    </div>

                    {/* Chibi Mage Cutout Sprite */}
                    <div className="relative my-1 flex h-14 w-14 items-center justify-center">
                      <div
                        aria-hidden="true"
                        style={{ backgroundColor: mMeta.themeColorHex }}
                        className="pointer-events-none absolute h-10 w-10 rounded-full opacity-25 blur-md"
                      />
                      <img
                        src={mMeta.spritePath}
                        alt={mMeta.name}
                        className="animate-mage-breathe relative z-10 h-13 w-13 object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.8)]"
                      />
                    </div>

                    {/* Name & School / Owned / Chapter-Lock Status */}
                    <div className="flex w-full flex-col items-center gap-0.5 leading-tight">
                      <span className="sc-pill-stroke text-[10.5px] text-white">
                        {mMeta.shortName} · {mMeta.schoolLabel}
                      </span>
                      {isChapterLockedUp ? (
                        <span
                          data-testid={`featured-mage-lock-${mageId}`}
                          className="sc-pill-stroke whitespace-nowrap rounded-full border border-rose-400/70 bg-rose-950/90 px-1.5 py-0.5 text-[8.5px] leading-none text-rose-100"
                        >
                          🔒 第{unlockCh}章开放
                        </span>
                      ) : (
                        <span className="rounded bg-black/60 px-1.5 py-0.5 text-[8.5px] font-extrabold text-cyan-200">
                          {isOwned
                            ? `已入队 ★${mState?.stars ?? 1}`
                            : `魂晶 ${mState?.shards ?? 0}/${mMeta.unlockShards}`}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* UP Row B: Featured S-Grade Signature Relic Equipment + Companion Pets */}
        {(banner.featuredRelics.length > 0 || banner.featuredPets.length > 0) && (
          <div className="shrink-0">
            <div className="mb-1 flex items-center justify-between px-0.5 text-[10px]">
              <span className="sc-pill-stroke text-amber-200">
                <span className="sc-emoji">👑</span>{' '}
                {banner.featuredRelics.length > 0 && banner.featuredPets.length > 0
                  ? '今日 UP · S级传世神装 & 契约魔宠'
                  : banner.featuredRelics.length > 0
                    ? '今日 UP · S级传世神装 (T3紫阶起步)'
                    : '今日 UP · 契约魔宠'}
              </span>
              <span className="text-[9.5px] font-bold text-amber-300/90">点 [?] 检视详情</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {banner.featuredRelics.map((relicId) => {
                const rMeta = RELIC_GEAR_META[relicId];
                const isOwned =
                  save.equipped[rMeta.slot]?.relicId === relicId ||
                  save.inventory.some((g) => g.relicId === relicId);

                return (
                  <button
                    key={`up_relic_${relicId}`}
                    type="button"
                    data-testid={`featured-relic-${relicId}`}
                    onClick={() => inspectFeaturedRelic(relicId)}
                    className="relative flex cursor-pointer items-center gap-1.5 rounded-xl border-2 border-amber-400/70 bg-gradient-to-r from-[#2c1f12]/90 to-[#151b35]/95 px-2 py-2 text-left active:scale-96"
                  >
                    <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-300/60 bg-[#0b1024] p-0.5">
                      <img
                        src={rMeta.spritePath}
                        alt={rMeta.name}
                        style={rMeta.tintFilter ? { filter: rMeta.tintFilter } : undefined}
                        className="h-7.5 w-7.5 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]"
                      />
                      <span className="sc-pill-stroke absolute -top-1.5 -left-1 rounded bg-amber-500 px-1 text-[7px] leading-tight text-white">
                        S神装
                      </span>
                      {isOwned && (
                        <span className="sc-pill-stroke absolute -right-1 -bottom-1 rounded bg-emerald-600 px-1 text-[7px] leading-tight text-white">
                          已拥有
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 leading-tight">
                      <div
                        data-testid={`featured-relic-name-${relicId}`}
                        className="sc-pill-stroke truncate whitespace-nowrap text-[10.5px] leading-tight text-amber-200"
                      >
                        {rMeta.name}
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-1">
                        <span
                          data-testid={`featured-relic-sub-${relicId}`}
                          className="truncate whitespace-nowrap text-[9px] font-bold text-slate-200"
                        >
                          {rMeta.morphTitle}
                        </span>
                        <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border border-sky-300/70 bg-black/70 text-[9.5px] font-black text-sky-200">
                          ?
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}

              {banner.featuredPets.map((petId) => {
                const pMeta = PET_META[petId];
                const petLv = save.unlockedPets?.[petId] ?? 0;
                const isOwned = petLv > 0;
                const unlockCh = pMeta.unlockChapter ?? 0;
                const isChapterLockedUp = unlockCh > save.unlockedChapter && !isOwned;

                return (
                  <button
                    key={`up_pet_${petId}`}
                    type="button"
                    data-testid={`featured-pet-${petId}`}
                    onClick={() => inspectFeaturedPet(petId)}
                    className="relative flex cursor-pointer items-center gap-1.5 rounded-xl border-2 border-teal-400/65 bg-gradient-to-r from-[#112d2c]/90 to-[#141b34]/95 px-2 py-2 text-left active:scale-96"
                  >
                    <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-teal-300/60 bg-[#0b1024] p-0.5">
                      <img
                        src={pMeta.spritePath}
                        alt={pMeta.name}
                        className="h-7.5 w-7.5 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]"
                      />
                      <span className="sc-pill-stroke absolute -top-1.5 -left-1 rounded bg-teal-600 px-1 text-[7px] leading-tight text-white">
                        魔宠
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 leading-tight">
                      <div className="sc-pill-stroke truncate whitespace-nowrap text-[10.5px] leading-tight text-teal-200">
                        {pMeta.name}
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-1">
                        {isChapterLockedUp ? (
                          <span
                            data-testid={`featured-pet-lock-${petId}`}
                            className="sc-pill-stroke truncate whitespace-nowrap rounded-full border border-rose-400/70 bg-rose-950/90 px-1.5 py-0.5 text-[8px] leading-none text-rose-100"
                          >
                            🔒 第{unlockCh}章开放
                          </span>
                        ) : (
                          <span className="truncate whitespace-nowrap text-[9px] font-bold text-slate-200">
                            {isOwned ? `已契约 Lv.${petLv}` : pMeta.skillTitle}
                          </span>
                        )}
                        <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border border-sky-300/70 bg-black/70 text-[9.5px] font-black text-sky-200">
                          ?
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* UP Row C: Daily Rotating Featured Gear Sets (for Relic & Mixed Banners) */}
        {banner.featuredSets && banner.featuredSets.length > 0 && (
          <div className="shrink-0">
            <div className="mb-1 flex items-center justify-between px-0.5 text-[10px]">
              <span className="sc-pill-stroke text-cyan-200">
                <span className="sc-emoji">✨</span> 今日 UP 套装掉落加成 (12大套装收录)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {banner.featuredSets.map((setId) => {
                const sMeta = GEAR_SET_META[setId];
                return (
                  <button
                    key={`up_set_${setId}`}
                    type="button"
                    data-testid={`featured-set-${setId}`}
                    onClick={() => {
                      soundDirector.playButtonUp();
                      openQuickInspect(`gear_set:${setId}`);
                    }}
                    className={`flex min-h-[40px] cursor-pointer items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1 text-left active:scale-96 ${sMeta.badgeClass}`}
                  >
                    <span className="inline-flex min-w-0 items-center gap-1">
                      <span className="sc-emoji text-xs">{sMeta.icon}</span>
                      <span className="sc-pill-stroke truncate text-[10px] text-white">
                        {sMeta.name}
                      </span>
                    </span>
                    <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border border-sky-300/70 bg-black/70 text-[9.5px] font-black text-sky-200">
                      ?
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* ====================================================================
          4. BOTTOM ACTION DOCK: [祈愿 1 次] & [十连祈愿 · 必得★4+法师/神装/魔宠]
         ==================================================================== */}
      <div className="relative z-10 grid shrink-0 grid-cols-[1fr_1.58fr] gap-2 pt-0.5">
        {/* Single Summon */}
        <JuicyButton
          data-testid="btn-summon-1"
          variant={
            !bannerUnlocked
              ? 'slate'
              : wishScrolls >= 1
                ? 'blue'
                : canSummonOne
                  ? 'purple'
                  : 'slate'
          }
          size="md"
          disabled={!bannerUnlocked || !canSummonOne}
          onClick={() => handleSummonTrigger(1)}
          className="min-h-[56px] w-full"
          faceClassName="min-h-[50px] px-1! py-1"
          labelClassName="flex-col !gap-0.5"
        >
          <span className="inline-flex items-center gap-1 text-xs">
            <span className="sc-emoji">{bannerUnlocked ? '🔮' : '🔒'}</span>
            <span>{bannerUnlocked ? '祈愿 1 次' : `第${bannerUnlockChapter}章解锁`}</span>
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[10px] text-amber-200">
            {wishScrolls >= 1 ? (
              <>
                <span className="sc-emoji">📜</span>
                <span>×1 祈愿券</span>
              </>
            ) : (
              <>
                <GemIcon size={12} />
                <span>{SINGLE_SUMMON_GEM_COST} 宝石</span>
              </>
            )}
          </span>
        </JuicyButton>

        {/* Ten-Pull Summon */}
        <JuicyButton
          data-testid="btn-summon-10"
          variant={bannerUnlocked && canSummonTen ? 'gold' : 'slate'}
          size="md"
          disabled={!bannerUnlocked || !canSummonTen}
          onClick={() => handleSummonTrigger(10)}
          className="min-h-[56px] w-full"
          faceClassName="min-h-[50px] px-1! py-1"
          labelClassName="flex-col !gap-0.5"
        >
          <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11.5px] leading-tight">
            <span className="sc-emoji">{bannerUnlocked ? '🌈' : '🔒'}</span>
            <span className="whitespace-nowrap">
              {bannerUnlocked ? '十连祈愿 · 必得★4+秘宝' : `通关第 ${bannerUnlockChapter - 1} 章开启`}
            </span>
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5 text-[10px] text-amber-100">
            {wishScrolls >= 10 ? (
              <>
                <span className="sc-emoji">📜</span>
                <span>×10 祈愿券十连</span>
              </>
            ) : wishScrolls > 0 ? (
              <>
                <span className="sc-emoji">📜</span>
                <span>×{wishScrolls} +</span>
                <GemIcon size={12} />
                <span>{tenNeededGems} 混合祈愿</span>
              </>
            ) : (
              <>
                <GemIcon size={12} />
                <span>{TEN_SUMMON_GEM_COST} 宝石十连</span>
              </>
            )}
          </span>
        </JuicyButton>
      </div>

      {/* ====================================================================
          5. 4-STAGE ARCANE ASTROLABE SUMMONING CEREMONY OVERLAY (z-[75])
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

          {/* Top Bar: Ceremony Stage Banner + [⏭️ 跳过演出] */}
          <div className="relative z-20 flex w-full max-w-[420px] items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/60 px-3 py-1.5">
              <span className="sc-emoji text-xs">
                {spinTier === 'rainbow' ? '🌈' : spinTier === 'gold' ? '✨' : '🔮'}
              </span>
              <span className="sc-pill-stroke text-xs text-amber-200">
                {renderEmojiSafeText(
                  ceremonyPhase === 'results'
                    ? `星界圣坛祈愿结算 (+${totalBatchEmbers}✨余烬)`
                    : ceremonyPhase === 'spark_flip'
                      ? '⚡ 星轨异变·秘银化金！'
                      : spinTier === 'rainbow'
                        ? '七彩星穹共鸣 · ★5 传世降临！'
                        : spinTier === 'gold'
                          ? '璀璨金环共鸣 · 高阶秘宝现世！'
                          : '星界祈愿圣坛法阵运转中',
                )}
              </span>
            </div>

            {ceremonyPhase !== 'results' && (
              <button
                type="button"
                data-testid="btn-skip-ceremony"
                onClick={handleSkipCeremony}
                className="flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-gradient-to-b from-[#475569] to-[#1e293b] px-3 py-1.5 text-xs shadow-[0_3px_0_#090d1a] active:scale-95"
              >
                <NextIcon size={15} />
                <span className="sc-pill-stroke text-white">跳过演出</span>
              </button>
            )}
          </div>

          {/* STAGE 1: 3-Ring Sacred Geometric Astrolabe SVG Spin */}
          {ceremonyPhase === 'spin' && (
            <div className="relative z-10 flex flex-1 flex-col items-center justify-center">
              <div className="relative flex h-72 w-72 items-center justify-center">
                <div
                  aria-hidden="true"
                  style={{
                    background:
                      spinTier === 'rainbow'
                        ? 'conic-gradient(from 0deg, #f43f5e, #f97316, #fde047, #34d399, #38bdf8, #6366f1, #d946ef, #f43f5e)'
                        : spinTier === 'gold'
                          ? 'conic-gradient(from 0deg, transparent, rgba(250,204,21,0.65), transparent, rgba(245,158,11,0.65), transparent)'
                          : 'conic-gradient(from 0deg, transparent, rgba(56,189,248,0.6), transparent, rgba(99,102,241,0.6), transparent)',
                  }}
                  className="animate-rays-spin feathered-sunburst pointer-events-none absolute h-80 w-80 opacity-85"
                />

                <ArcaneAstrolabeCircle tier={spinTier} />

                {spinTier === 'rainbow' && (
                  <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20">
                    <span className="sc-emoji absolute top-2 left-8 animate-bounce text-2xl">
                      ✨
                    </span>
                    <span className="sc-emoji absolute top-6 right-6 animate-pulse text-2xl">
                      ⚡
                    </span>
                    <span className="sc-emoji absolute bottom-6 left-6 animate-pulse text-2xl">
                      ⚡
                    </span>
                    <span className="sc-emoji absolute right-8 bottom-3 animate-bounce text-2xl">
                      🌟
                    </span>
                  </div>
                )}
              </div>

              <p className="sc-text-stroke mt-4 animate-pulse text-center text-sm text-amber-200">
                {spinTier === 'rainbow' ? (
                  <>
                    <span className="sc-emoji">🌈</span>{' '}
                    <span>七彩虹光贯通星盘！传世大魔导/S神装回应祈愿！</span>
                  </>
                ) : (
                  '轻点星盘加速圣坛祈愿共鸣...'
                )}
              </p>
            </div>
          )}

          {/* STAGE 2: ⚡ 星轨异变·秘银化金 Spark Flip */}
          {ceremonyPhase === 'spark_flip' && climaxRoll && (
            <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-3">
              <div
                className={`relative flex aspect-[3/4] w-52 flex-col items-center justify-center overflow-hidden rounded-2xl border-4 p-4 transition-all duration-300 ${
                  sparkFlippedNow
                    ? 'scale-108 border-[#fde047] bg-gradient-to-b from-[#fef08a] via-[#f59e0b] to-[#78350f] shadow-[0_0_48px_#facc15]'
                    : 'border-slate-300 bg-gradient-to-b from-[#94a3b8] via-[#475569] to-[#1e293b] shadow-[0_0_24px_rgba(148,163,184,0.65)]'
                }`}
              >
                <span className="sc-emoji text-6xl">{sparkFlippedNow ? '🌟' : '🔮'}</span>
                <span className="sc-title-stroke mt-3 text-base text-white">
                  {sparkFlippedNow ? '秘银化金！' : '秘银星轨阵牌'}
                </span>
                {sparkFlippedNow && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-amber-300/35">
                    <span className="sc-emoji animate-ping text-6xl">⚡</span>
                  </div>
                )}
              </div>

              <span className="sc-title-stroke text-center text-base text-amber-300">
                {sparkFlippedNow ? (
                  <>
                    <span className="sc-emoji">⚡</span>{' '}
                    <span>星轨异变·秘银化金！璀璨金芒破茧而出！</span>
                  </>
                ) : (
                  '秘银阵纹剧烈震颤中...'
                )}
              </span>
            </div>
          )}

          {/* STAGE 3: Crisp Multi-Highlight Sequential Reveal Card */}
          {ceremonyPhase === 'single_reveal' && climaxRoll && (
            <div
              key={`reveal_${highlightIdx}_${climaxRoll.id}`}
              className="animate-card-reveal relative z-10 flex flex-1 flex-col items-center justify-center gap-3 px-2"
            >
              {highlightQueue.length > 1 && (
                <span
                  data-testid="summon-highlight-counter"
                  className="sc-pill-stroke rounded-full border border-amber-300/70 bg-black/70 px-3 py-1 text-xs text-amber-200 shadow"
                >
                  ✨ 高光揭晓 · 第 {highlightIdx + 1} / {highlightQueue.length} 张
                </span>
              )}
              {(() => {
                const kindBadge = getRollKindBadge(climaxRoll);
                return (
                  <div
                    data-testid="summon-single-reveal-card"
                    className={`relative flex w-64 flex-col items-center justify-between overflow-hidden rounded-3xl border-4 bg-gradient-to-b from-[#1a2448] via-[#111834] to-[#090d1e] p-4 shadow-[0_16px_44px_rgba(0,0,0,0.88)] ${
                      climaxRoll.rarity === 5
                        ? 'border-[#fde047] ring-4 ring-pink-400/60'
                        : climaxRoll.rarity === 4
                          ? 'border-[#fbbf24]'
                          : 'border-[#38bdf8]'
                    }`}
                  >
                    {/* Top Badges: Kind + NEW! / Spark Flip */}
                    <div className="flex w-full items-center justify-between gap-1">
                      <span
                        className={`sc-pill-stroke rounded-full border border-black px-2 py-0.5 text-[10px] ${kindBadge.bgClass}`}
                      >
                        {kindBadge.label}
                      </span>

                      <div className="flex items-center gap-1">
                        {climaxRoll.isSparkFlip && (
                          <span className="sc-pill-stroke rounded-full border border-black bg-amber-500 px-1.5 py-0.5 text-[9.5px] text-white">
                            <span className="sc-emoji">⚡</span> 秘银化金
                          </span>
                        )}
                        {climaxRoll.isNew && (
                          <span className="sc-pill-stroke rounded-full border border-black bg-emerald-500 px-2 py-0.5 text-[10px] text-white">
                            NEW!
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Center Cutout PNG Sprite with Radiant Pedestal Glow */}
                    <div className="relative my-3 flex h-36 w-36 items-center justify-center">
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-2 rounded-full blur-xl ${
                          climaxRoll.rarity === 5
                            ? 'bg-amber-400/35'
                            : climaxRoll.rarity === 4
                              ? 'bg-purple-400/30'
                              : 'bg-sky-400/25'
                        }`}
                      />
                      <img
                        src={climaxRoll.spritePath}
                        alt={climaxRoll.name}
                        className="animate-mage-breathe relative z-10 h-32 w-32 object-contain drop-shadow-[0_10px_16px_rgba(0,0,0,0.85)]"
                      />
                    </div>

                    {/* Bottom Info: Stars + Name + SubLabel + Embers Granted */}
                    <div className="flex w-full flex-col items-center gap-1 text-center">
                      <span className="text-sm font-black tracking-wider text-amber-300 drop-shadow-[0_2px_2px_#000]">
                        {'★'.repeat(climaxRoll.rarity)}
                      </span>
                      <h3 className="sc-title-stroke text-lg text-white">{climaxRoll.name}</h3>
                      <span className="sc-pill-stroke rounded-lg border border-white/15 bg-black/55 px-2.5 py-0.5 text-xs text-cyan-200">
                        {renderEmojiSafeText(climaxRoll.subLabel)}
                      </span>
                      <span className="sc-pill-stroke mt-1 inline-flex items-center gap-1 rounded-full border border-pink-400/60 bg-pink-950/80 px-2.5 py-0.5 text-[11px] text-pink-200">
                        <span>+{climaxRoll.embersGranted}</span>
                        <span className="sc-emoji">✨</span>
                        <span>余烬</span>
                      </span>
                    </div>
                  </div>
                );
              })()}

              <span className="sc-pill-stroke animate-pulse text-xs text-sky-200">
                {highlightIdx + 1 < highlightQueue.length
                  ? `轻点任意处揭晓下一张高光 (${highlightIdx + 2}/${highlightQueue.length}) ▸`
                  : '轻点任意处展开圣坛结算阵列 ▸'}
              </span>
            </div>
          )}

          {/* STAGE 4: 5×2 Ten-Pull Sanctuary Grid (data-testid="summon-10pull-grid") */}
          {ceremonyPhase === 'results' && (
            <div className="relative z-10 my-1 flex min-h-0 w-full max-w-[412px] flex-1 flex-col justify-between gap-2">
              <div
                data-testid="summon-10pull-grid"
                className={
                  lastBatch.rolls.length === 1
                    ? 'flex flex-1 items-center justify-center'
                    : 'grid flex-1 grid-cols-5 content-center gap-1.5'
                }
              >
                {lastBatch.rolls.map((roll, idx) => {
                  const inspectId = resolveRollInspectId(roll);
                  const frameClass =
                    roll.rarity === 5
                      ? 'border-[#fde047] ring-2 ring-pink-400 shadow-[0_0_14px_rgba(244,114,182,0.75)] bg-gradient-to-b from-[#2b2046] to-[#11162e]'
                      : roll.rarity === 4
                        ? 'border-[#c084fc] shadow-[0_2px_0_#3b0764] bg-gradient-to-b from-[#221b42] to-[#10162d]'
                        : 'border-[#475569] bg-[#10162d] opacity-95';

                  return (
                    <button
                      key={`roll_${idx}_${roll.id}`}
                      type="button"
                      data-testid={`summon-result-card-${idx}`}
                      onClick={() => {
                        if (inspectId) {
                          soundDirector.playButtonUp();
                          openQuickInspect(inspectId);
                        }
                      }}
                      style={{ animationDelay: wasSkipped ? '0ms' : `${idx * 18}ms` }}
                      className={`animate-summon-grid-card relative flex cursor-pointer flex-col items-center justify-between overflow-hidden rounded-xl border-2 text-center active:scale-95 ${frameClass} ${
                        lastBatch.rolls.length === 1
                          ? 'w-52 p-3'
                          : 'min-h-[112px] w-full px-1 py-1.5'
                      }`}
                    >
                      {/* Top Row: NEW / Spark / ★N + +X✨ */}
                      <div
                        data-testid={`summon-card-top-${idx}`}
                        className="flex w-full min-w-0 items-center justify-between gap-0.5 overflow-hidden"
                      >
                        {roll.isNew ? (
                          <span className="sc-pill-stroke shrink-0 whitespace-nowrap rounded bg-emerald-500 px-1 py-0.5 text-[7px] leading-none text-white">
                            NEW
                          </span>
                        ) : roll.isSparkFlip ? (
                          <span className="sc-pill-stroke shrink-0 whitespace-nowrap rounded bg-amber-600 px-1 py-0.5 text-[7px] leading-none text-white">
                            异变
                          </span>
                        ) : (
                          <span className="sc-pill-stroke shrink-0 whitespace-nowrap text-[8px] leading-none font-black text-amber-300">
                            ★{roll.rarity}
                          </span>
                        )}

                        <span className="sc-pill-stroke shrink-0 whitespace-nowrap rounded bg-pink-800/90 px-0.5 py-0.5 text-[7px] leading-none text-pink-100">
                          +{roll.embersGranted}
                          <span className="sc-emoji text-[6.5px]">✨</span>
                        </span>
                      </div>

                      {/* Cutout PNG Sprite + Obvious [?] Inspect Badge */}
                      <div className="relative flex items-center justify-center">
                        <img
                          src={roll.spritePath}
                          alt={roll.name}
                          className={`object-contain drop-shadow-[0_3px_5px_rgba(0,0,0,0.8)] ${
                            lastBatch.rolls.length === 1 ? 'my-2 h-24 w-24' : 'my-0.5 h-10 w-10'
                          }`}
                        />
                        {inspectId && (
                          <span
                            data-testid={`summon-card-inspect-${idx}`}
                            aria-hidden="true"
                            className="sc-pill-stroke absolute -right-1.5 -bottom-0.5 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-sky-200 bg-[#0d1836]/95 text-[9.5px] leading-none font-black text-sky-200 shadow"
                          >
                            ?
                          </span>
                        )}
                      </div>

                      {/* Bottom Name + SubLabel (Zero Ellipsis Truncation) */}
                      <div className="flex w-full flex-col items-center gap-0.5">
                        <span
                          className={`sc-pill-stroke w-full break-keep text-center leading-[1.14] text-white ${
                            lastBatch.rolls.length === 1 ? 'text-xs' : 'text-[8px]'
                          }`}
                        >
                          {renderEmojiSafeText(roll.name)}
                        </span>
                        <span
                          className={`w-full break-keep text-center leading-[1.12] font-bold text-cyan-200/90 ${
                            lastBatch.rolls.length === 1 ? 'text-[10.5px]' : 'text-[7px]'
                          }`}
                        >
                          {renderEmojiSafeText(roll.subLabel)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="text-center">
                <span className="sc-pill-stroke rounded-full border border-sky-400/40 bg-black/60 px-3 py-0.5 text-[10px] text-cyan-200">
                  点按任意带 [?] 标记的卡牌，立即检视技能、套装与神装详情
                </span>
              </div>

              {/* Settlement Bottom Action Row */}
              <div
                className={`grid shrink-0 gap-2 ${
                  lastPullCount === 1 ? 'grid-cols-3' : 'grid-cols-2'
                }`}
              >
                {lastPullCount === 1 && (
                  <JuicyButton
                    data-testid="btn-summon-again-1"
                    variant={canSummonOne ? 'blue' : 'slate'}
                    size="sm"
                    disabled={!canSummonOne}
                    onClick={() => handleSummonTrigger(1)}
                    className="min-h-[50px] w-full"
                    faceClassName="px-2"
                    labelClassName="text-xs"
                  >
                    <span className="sc-emoji">🔮</span>
                    <span>再来单抽</span>
                  </JuicyButton>
                )}

                <JuicyButton
                  data-testid="btn-summon-again-10"
                  variant={canSummonTen ? 'gold' : 'slate'}
                  size="md"
                  disabled={!canSummonTen}
                  onClick={() => handleSummonTrigger(10)}
                  className="min-h-[50px] w-full"
                  faceClassName="px-2"
                  labelClassName="text-xs"
                >
                  <span className="sc-emoji">🌈</span>
                  <span>再来十连</span>
                </JuicyButton>

                <JuicyButton
                  data-testid="btn-close-summon-results"
                  variant="green"
                  size="md"
                  onClick={handleCloseResults}
                  className="min-h-[50px] w-full"
                  faceClassName="px-2"
                  labelClassName="text-xs"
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
          6. EMBER EXCHANGE SHOP MODAL (data-testid="modal-ember-shop")
         ==================================================================== */}
      {shopOpen && (
        <div
          data-testid="modal-ember-shop"
          onClick={() => setShopOpen(false)}
          className="safe-modal-overlay fixed inset-0 z-[70] flex items-center justify-center bg-black/80 px-3 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sc-card flex max-h-full w-full max-w-[400px] flex-col gap-2 overflow-hidden p-3"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <AstralEmberIcon size={20} />
                <h3 className="sc-title-stroke text-base text-pink-200">星辉余烬圣殿</h3>
              </div>

              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-pink-400/60 bg-black/60 px-2.5 py-1 text-xs">
                  <AstralEmberIcon size={14} />
                  <span className="sc-pill-stroke text-pink-300">{astralEmbers}</span>
                </span>

                <JuicyButton
                  data-testid="btn-close-ember-shop"
                  variant="crimson"
                  size="icon"
                  aria-label="关闭星辉余烬圣殿"
                  onClick={() => setShopOpen(false)}
                  className="min-h-[46px] min-w-[46px] shrink-0"
                >
                  ✕
                </JuicyButton>
              </div>
            </div>

            <p className="rounded-lg bg-black/45 px-2.5 py-1 text-[10.5px] font-bold text-amber-200">
              每次祈愿均赠 <span className="sc-emoji">✨</span> 星辉余烬，可保底直换传世S神装圣匣与大魔导魂晶！
            </p>

            {shopToast && (
              <div
                data-testid="ember-shop-toast"
                className={`sc-pill-stroke rounded-xl border px-3 py-1.5 text-center text-xs text-white ${
                  shopToast.ok
                    ? 'border-amber-300 bg-emerald-700/95'
                    : 'border-rose-300 bg-rose-800/95'
                }`}
              >
                {renderEmojiSafeText(shopToast.text)}
              </div>
            )}

            {/* 2-Column 6-Item Ember Shop Grid */}
            <div className="grid grid-cols-2 gap-2 overflow-y-auto pr-0.5">
              {EMBER_SHOP_ITEMS.map((item) => {
                const affordable = astralEmbers >= item.costEmbers;
                const targetMageMeta = item.targetMageId
                  ? MAGE_HERO_META[item.targetMageId]
                  : null;
                const targetMageState = item.targetMageId ? magesMap[item.targetMageId] : null;

                const canInspectItem = Boolean(
                  item.targetMageId || item.rewardKind === 'relic_random',
                );
                const iconInner = targetMageMeta ? (
                  <>
                    <img
                      src={targetMageMeta.spritePath}
                      alt={item.title}
                      className="h-10 w-10 object-contain"
                    />
                    <span className="absolute -right-1 -bottom-1">
                      <SoulShardIcon size={14} />
                    </span>
                  </>
                ) : item.rewardKind === 'relic_random' ? (
                  <img
                    src={RELIC_GEAR_META.relic_staff_eternal.spritePath}
                    alt={item.title}
                    className="h-10 w-10 object-contain"
                  />
                ) : item.rewardKind === 'wish_scroll' ? (
                  <WishScrollIcon size={26} />
                ) : (
                  <CrystalIcon size={26} />
                );

                return (
                  <div
                    key={item.id}
                    data-testid={`ember-shop-item-${item.id}`}
                    className="flex flex-col justify-between gap-2 rounded-2xl border-2 border-[#182142] bg-gradient-to-b from-[#232d52] to-[#131930] p-2.5"
                  >
                    <div className="flex items-start gap-2">
                      {canInspectItem ? (
                        <button
                          type="button"
                          aria-label={`检视${item.title}详情`}
                          onClick={() => {
                            if (item.targetMageId) {
                              inspectFeaturedMage(item.targetMageId);
                            } else if (item.rewardKind === 'relic_random') {
                              inspectFeaturedRelic('relic_staff_eternal');
                            }
                          }}
                          className="relative flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-amber-300/60 bg-[#0c1126] p-1 active:scale-95"
                        >
                          {iconInner}
                        </button>
                      ) : (
                        <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-amber-300/60 bg-[#0c1126] p-1">
                          {iconInner}
                        </div>
                      )}

                      <div className="min-w-0 flex-1 leading-tight">
                        <div className="sc-pill-stroke text-[11px] text-white">
                          {renderEmojiSafeText(item.title)}
                        </div>
                        <div className="mt-1 text-[9.5px] leading-snug font-bold text-sky-200/90">
                          {targetMageState && targetMageMeta
                            ? `${
                                targetMageState.unlocked
                                  ? `已入队 ★${targetMageState.stars}`
                                  : `进度 ${targetMageState.shards}/${targetMageMeta.unlockShards}`
                              } · 持有${targetMageState.shards}`
                            : renderEmojiSafeText(item.subtitle)}
                        </div>
                      </div>
                    </div>

                    <JuicyButton
                      data-testid={`btn-exchange-${item.id}`}
                      variant={affordable ? 'purple' : 'slate'}
                      size="sm"
                      disabled={!affordable}
                      onClick={() => handleExchangeEmberItem(item)}
                      className="w-full"
                      faceClassName="min-h-[38px] px-2 py-1"
                      labelClassName="text-xs"
                    >
                      <AstralEmberIcon size={13} />
                      <span>{item.costEmbers} 余烬兑换</span>
                    </JuicyButton>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          7. SUMMON RATES & PITY RULES MODAL (data-testid="modal-summon-rates")
         ==================================================================== */}
      {ratesOpen && (
        <div
          data-testid="modal-summon-rates"
          onClick={() => setRatesOpen(false)}
          className="safe-modal-overlay fixed inset-0 z-[70] flex items-center justify-center bg-black/80 px-3 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sc-card flex max-h-full w-full max-w-[400px] flex-col gap-2.5 overflow-y-auto p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="sc-emoji text-base">📊</span>
                <h3 className="sc-title-stroke text-base text-amber-200">
                  星界祈愿概率与保底公示
                </h3>
              </div>

              <JuicyButton
                data-testid="btn-close-summon-rates"
                variant="crimson"
                size="icon"
                aria-label="关闭概率与保底公示"
                onClick={() => setRatesOpen(false)}
                className="min-h-[46px] min-w-[46px] shrink-0"
              >
                ✕
              </JuicyButton>
            </div>

            {/* Rate Breakdown */}
            <div className="flex flex-col gap-1.5 text-xs">
              <p data-testid="summon-next-mythic-rate" className="font-bold text-amber-200">
                {BANNER_SHORT_TITLE[banner.id]} · 下一抽 ★5 概率 {(getSummonMythicChance(pity + 1) * 100).toFixed(1)}%
              </p>
              <p className="text-slate-300">基础概率（未计入保底）</p>
              <div className="flex items-center justify-between rounded-xl border border-amber-400/65 bg-amber-950/45 px-2.5 py-1.5">
                <span className="sc-pill-stroke text-xs text-amber-300">
                  ★5 {[
                    banner.id !== 'banner_relics' && '大魔导',
                    banner.featuredRelics.length > 0 && 'S 神装',
                    hasMythicPet && '圣兽契约',
                  ].filter(Boolean).join(' / ')}
                </span>
                <span className="sc-pill-stroke text-xs text-white">4.5%</span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-purple-400/55 bg-purple-950/45 px-2.5 py-1.5">
                <span className="sc-pill-stroke text-xs text-purple-200">
                  ★4 {[
                    banner.id !== 'banner_relics' && '法师',
                    banner.featuredPets.length > 0 && '魔宠',
                    banner.featuredSets?.length && 'T3 套装',
                  ].filter(Boolean).join(' / ')}
                </span>
                <span className="sc-pill-stroke text-xs text-white">20.0%</span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-sky-400/50 bg-sky-950/45 px-2.5 py-1.5">
                <span className="sc-pill-stroke text-xs text-sky-200">
                  ★3 {banner.id === 'banner_relics' ? 'T2 套装'
                    : banner.id === 'banner_mixed' ? '魂晶 / T2 套装'
                    : banner.id === 'banner_sanctuary' ? '魂晶与晶石' : '魂晶'}
                </span>
                <span className="sc-pill-stroke text-xs text-slate-200">75.5%</span>
              </div>
            </div>

            {/* Pity, Spark Flip & Ember Rules */}
            <div className="flex flex-col gap-1.5 rounded-xl border border-white/15 bg-black/45 p-2.5 text-[11px] leading-snug font-bold text-slate-200">
              <div className="flex items-start gap-1.5">
                <span className="sc-emoji">🌟</span>
                <span>
                  <strong className="text-amber-300">每池独立保底。</strong>
                  第 36 抽起，★5 概率每抽增加 5.5 个百分点，第 {HARD_PITY_CAP} 抽必得 ★5。抽到 ★5 后重新计数。每次十连至少获得一件 ★4 或以上奖励。
                </span>
              </div>
              <div className="flex items-start gap-1.5">
                <span className="sc-emoji">⚡</span>
                <span>
                  <strong className="text-amber-300">每日 UP。</strong>
                  先确定星级和类别。有符合条件的 UP 目标时，法师、魔宠和 S 神装有 75% 的机会从 UP 中抽取，魂晶和套装为 65%。其余情况从包含 UP 的完整可用范围抽取。
                </span>
              </div>
              <div className="flex items-start gap-1.5">
                <span className="sc-emoji">✨</span>
                <span>
                  <strong className="text-pink-300">重复奖励。</strong>
                  重复的 ★5 / ★4 法师转化为 30 / 18 枚专属魂晶。每次祈愿均赠星辉余烬，可兑换随机 S 神装圣匣、进阶材料或指定法师魂晶。
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

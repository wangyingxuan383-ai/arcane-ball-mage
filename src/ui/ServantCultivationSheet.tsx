import React, { useEffect, useMemo, useRef, useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import type { CommandCardType, CraftEssenceInstance, ServantId } from '../core/contracts';
import {
  ALL_SERVANT_IDS,
  CRAFT_ESSENCE_META,
  SERVANT_CLASS_META,
  SERVANT_META,
  computeServantBonusStats,
} from '../core/servantCatalog';
import {
  getCeUpgradeCost,
  getServantAscensionCost,
  getServantLevelCap,
  getServantLevelUpCost,
  useGameStore,
} from '../store/useGameStore';
import { CodexBookIcon, CoinIcon, CrystalIcon, GemIcon, TicketIcon } from './GameIcons';
import { JuicyButton } from './JuicyButton';
import { renderEmojiSafeText } from './emojiText';

type SubTab = 'servants' | 'craft_essences';

const CARD_TYPE_VISUAL: Record<
  CommandCardType,
  { emoji: string; text: string; pillClass: string }
> = {
  buster: {
    emoji: '🔴',
    text: 'Buster 红卡强攻',
    pillClass: 'border-rose-400/70 bg-gradient-to-r from-rose-700 to-red-900 text-rose-100',
  },
  arts: {
    emoji: '🔵',
    text: 'Arts 蓝卡共鸣',
    pillClass: 'border-sky-400/70 bg-gradient-to-r from-blue-700 to-indigo-900 text-sky-100',
  },
  quick: {
    emoji: '🟢',
    text: 'Quick 绿卡暴击',
    pillClass: 'border-emerald-400/70 bg-gradient-to-r from-emerald-700 to-teal-900 text-emerald-100',
  },
};

function computeCeFlatStats(ce: CraftEssenceInstance): { atk: number; hp: number } {
  const meta = CRAFT_ESSENCE_META[ce.ceId];
  const steps = Math.max(0, ce.level - 1) + (ce.limitBreak - 1) * 2;
  return {
    atk: steps * meta.atkPerLevel,
    hp: steps * meta.hpPerLevel,
  };
}

function computeMultiStepServantCost(startLv: number, cap: number, maxSteps: number): {
  steps: number;
  totalCost: number;
} {
  let totalCost = 0;
  let steps = 0;
  for (let i = 0; i < maxSteps && startLv + i < cap; i++) {
    totalCost += getServantLevelUpCost(startLv + i);
    steps += 1;
  }
  return { steps, totalCost };
}

export const ServantCultivationSheet: React.FC = () => {
  const save = useGameStore((s) => s.save);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const selectServant = useGameStore((s) => s.selectServant);
  const levelUpServant = useGameStore((s) => s.levelUpServant);
  const ascendServant = useGameStore((s) => s.ascendServant);
  const equipCraftEssence = useGameStore((s) => s.equipCraftEssence);
  const toggleLockCraftEssence = useGameStore((s) => s.toggleLockCraftEssence);
  const upgradeCraftEssence = useGameStore((s) => s.upgradeCraftEssence);
  const limitBreakCraftEssence = useGameStore((s) => s.limitBreakCraftEssence);
  const openCodex = useGameStore((s) => s.openCodex);
  const openQuickInspect = useGameStore((s) => s.openQuickInspect);

  const [subTab, setSubTab] = useState<SubTab>('servants');
  const [selectedServantId, setSelectedServantId] = useState<ServantId>(
    save.activeServantId ?? 'ruler_jeanne',
  );
  const [selectedCeUid, setSelectedCeUid] = useState<string | null>(
    save.equippedCeUid ?? save.craftEssences?.[0]?.uid ?? null,
  );
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [ascendFlash, setAscendFlash] = useState(false);

  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const id of timers) {
        window.clearTimeout(id);
      }
    };
  }, []);

  const showBanner = (msg: string) => {
    setFeedbackBanner(msg);
    const tid = window.setTimeout(() => {
      setFeedbackBanner((prev) => (prev === msg ? null : prev));
    }, 2000);
    timersRef.current.push(tid);
  };

  const ces = useMemo(() => save.craftEssences ?? [], [save.craftEssences]);

  // Keep selectedCeUid valid when CEs are merged or newly summoned
  const resolvedSelectedCe = useMemo(() => {
    if (selectedCeUid) {
      const match = ces.find((c) => c.uid === selectedCeUid);
      if (match) return match;
    }
    if (save.equippedCeUid) {
      const eq = ces.find((c) => c.uid === save.equippedCeUid);
      if (eq) return eq;
    }
    return ces[0] ?? null;
  }, [ces, selectedCeUid, save.equippedCeUid]);

  const equippedCe = useMemo(
    () => (save.equippedCeUid ? (ces.find((c) => c.uid === save.equippedCeUid) ?? null) : null),
    [ces, save.equippedCeUid],
  );

  const ceTabBadgeCount = useMemo(() => {
    let badge = 0;
    if (!save.equippedCeUid && ces.length > 0) badge += 1;
    const groupedByCeId = new Map<string, CraftEssenceInstance[]>();
    for (const c of ces) {
      const list = groupedByCeId.get(c.ceId);
      if (list) {
        list.push(c);
      } else {
        groupedByCeId.set(c.ceId, [c]);
      }
    }
    for (const group of groupedByCeId.values()) {
      const canMergeGroup = group.some(
        (base) =>
          base.limitBreak < 5 &&
          group.some(
            (other) =>
              other.uid !== base.uid && !other.locked && other.limitBreak < 5,
          ),
      );
      if (canMergeGroup) {
        badge += 1;
      }
    }
    return badge;
  }, [ces, save.equippedCeUid]);

  // Selected Servant computations
  const svMeta = SERVANT_META[selectedServantId];
  const classMeta = SERVANT_CLASS_META[svMeta.servantClass];
  const cardVisual = CARD_TYPE_VISUAL[svMeta.cardType];
  const ownedSv = save.servants?.[selectedServantId] ?? null;
  const isDeployed = Boolean(ownedSv && save.activeServantId === selectedServantId);

  const curLevel = ownedSv?.level ?? 1;
  const curAscension = ownedSv?.ascension ?? 0;
  const curNpLevel = ownedSv?.npLevel ?? 1;
  const curBondLv = ownedSv?.bondLevel ?? 1;
  const curBondXp = ownedSv?.bondXp ?? 0;
  const bondThreshold = Math.max(1, curBondLv) * 140;
  const bondPct = curBondLv >= 5 ? 100 : Math.min(100, Math.round((curBondXp / bondThreshold) * 100));

  const levelCap = getServantLevelCap(curAscension);
  const bonusStats = computeServantBonusStats(ownedSv);
  const npMultiplier = svMeta.npBaseMultiplier[Math.max(0, Math.min(4, curNpLevel - 1))] ?? svMeta.npBaseMultiplier[0];

  const lv1Cost = getServantLevelUpCost(curLevel);
  const lv5Preview = computeMultiStepServantCost(curLevel, levelCap, 5);
  const ascCost = getServantAscensionCost(curAscension, svMeta.rarity);

  const canLv1 = Boolean(ownedSv && curLevel < levelCap && save.gold >= lv1Cost);
  const canLv5 = Boolean(ownedSv && curLevel < levelCap && save.gold >= lv1Cost);
  const canAscend = Boolean(
    ownedSv &&
      curLevel >= levelCap &&
      curAscension < 4 &&
      save.gold >= ascCost.costGold &&
      save.crystals >= ascCost.costCrystals,
  );

  // Handlers: Servants
  const handleSelectServantDeploy = () => {
    soundDirector.unlock();
    const ok = selectServant(selectedServantId);
    if (ok) {
      soundDirector.playStarStamp(2);
      showBanner(`已缔结出战契约：${svMeta.name}`);
    } else {
      soundDirector.playButtonDown();
    }
  };

  const handleServantLevelUp = (steps: 1 | 5) => {
    soundDirector.unlock();
    const res = levelUpServant(selectedServantId, steps);
    if (!res.ok) {
      soundDirector.playButtonDown();
      return;
    }
    soundDirector.playCoinZipper();
    showBanner(`${svMeta.name.split('·')[0]} 升至 Lv.${res.newLevel}!`);
  };

  const handleServantAscend = () => {
    soundDirector.unlock();
    const res = ascendServant(selectedServantId);
    if (!res.ok) {
      soundDirector.playButtonDown();
      return;
    }
    soundDirector.playNoblePhantasm();
    setAscendFlash(true);
    const nextCap = getServantLevelCap(res.newAscension);
    showBanner(`🌟 灵基再临 ${res.newAscension}破达成！等级上限解锁至 Lv.${nextCap}!`);
    const tid = window.setTimeout(() => setAscendFlash(false), 700);
    timersRef.current.push(tid);
  };

  // Handlers: Craft Essences
  const handleEquipToggleCe = (ce: CraftEssenceInstance) => {
    soundDirector.unlock();
    const isEq = save.equippedCeUid === ce.uid;
    equipCraftEssence(isEq ? null : ce.uid);
    soundDirector.playButtonUp();
    showBanner(
      isEq
        ? `已卸下概念礼装：${CRAFT_ESSENCE_META[ce.ceId].name}`
        : `已佩戴概念礼装：${CRAFT_ESSENCE_META[ce.ceId].name}`,
    );
  };

  const handleCeLevelUp = (ce: CraftEssenceInstance) => {
    soundDirector.unlock();
    const res = upgradeCraftEssence(ce.uid, 1);
    if (!res.ok) {
      soundDirector.playButtonDown();
      return;
    }
    soundDirector.playCoinZipper();
    showBanner(`${CRAFT_ESSENCE_META[ce.ceId].name} 强化至 Lv.${res.newLevel}!`);
  };

  const handleMlbCe = (ce: CraftEssenceInstance) => {
    soundDirector.unlock();
    const res = limitBreakCraftEssence(ce.uid);
    if (!res.ok) {
      soundDirector.playButtonDown();
      return;
    }
    if (res.newLimitBreak >= 5) {
      soundDirector.playVictoryFanfare();
      showBanner(`★ 最大解放达成！${CRAFT_ESSENCE_META[ce.ceId].name} 晋升满破！`);
    } else {
      soundDirector.playStarStamp(3);
      showBanner(
        `界限突破成功！消耗 ${res.consumedCount} 张同名卡升至 ${res.newLimitBreak - 1}破`,
      );
    }
  };

  return (
    <div
      data-testid="sheet-servants"
      className="relative flex h-full min-h-0 w-full flex-col justify-between gap-1.5 overflow-hidden"
    >
      {/* ====================================================================
          TOP SEGMENTED SWITCHER: [👑 星界英灵] | [🎴 概念礼装]
         ==================================================================== */}
      <div className="grid shrink-0 grid-cols-2 gap-2">
        <button
          type="button"
          data-testid="subtab-servants"
          onClick={() => {
            soundDirector.playButtonUp();
            setSubTab('servants');
          }}
          className={`flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl border-2 px-3 py-1.5 text-sm transition-all active:scale-97 ${
            subTab === 'servants'
              ? 'border-[#ffe066] bg-gradient-to-b from-[#d97706] to-[#92400e] shadow-[0_3px_0_#451a03]'
              : 'border-[#141a30] bg-[#161e38]/90 opacity-85'
          }`}
        >
          <span className="sc-emoji text-base">👑</span>
          <span className="sc-pill-stroke text-white">星界英灵</span>
          <span className="sc-pill-stroke rounded-full bg-black/45 px-1.5 py-0.5 text-[10px] text-amber-200">
            {Object.keys(save.servants ?? {}).length}/{ALL_SERVANT_IDS.length}
          </span>
        </button>

        <button
          type="button"
          data-testid="subtab-craft-essences"
          onClick={() => {
            soundDirector.playButtonUp();
            setSubTab('craft_essences');
          }}
          className={`relative flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl border-2 px-3 py-1.5 text-sm transition-all active:scale-97 ${
            subTab === 'craft_essences'
              ? 'border-[#38bdf8] bg-gradient-to-b from-[#0284c7] to-[#1e3a8a] shadow-[0_3px_0_#0f172a]'
              : 'border-[#141a30] bg-[#161e38]/90 opacity-85'
          }`}
        >
          <span className="sc-emoji text-base">🎴</span>
          <span className="sc-pill-stroke text-white">概念礼装</span>
          <span className="sc-pill-stroke rounded-full bg-black/45 px-1.5 py-0.5 text-[10px] text-sky-200">
            {ces.length}
          </span>
          {ceTabBadgeCount > 0 && (
            <span className="animate-badge-pip absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-[#120c22] bg-rose-600 px-1 text-[10px] font-black text-white">
              {ceTabBadgeCount}
            </span>
          )}
        </button>
      </div>

      {/* Feedback Toast Banner */}
      {feedbackBanner && (
        <div className="sc-pill-stroke pointer-events-none absolute top-12 right-3 left-3 z-30 rounded-xl border-2 border-amber-300 bg-[#121b38]/96 px-3 py-1.5 text-center text-xs text-amber-200 shadow-lg">
          {renderEmojiSafeText(feedbackBanner)}
        </div>
      )}

      {/* ====================================================================
          VIEW A: 星界英灵 (SPIRIT ORIGIN ASCENSION & NOBLE PHANTASM)
         ==================================================================== */}
      {subTab === 'servants' ? (
        <div className="flex min-h-0 flex-1 flex-col justify-between gap-1.5">
          {/* 1. 6-Servant Horizontal Avatar Selector */}
          <div className="sc-card grid shrink-0 grid-cols-6 gap-1 p-1.5">
            {ALL_SERVANT_IDS.map((id) => {
              const m = SERVANT_META[id];
              const st = save.servants?.[id];
              const isSelected = selectedServantId === id;
              const isAct = save.activeServantId === id && Boolean(st);

              return (
                <button
                  key={id}
                  type="button"
                  data-testid={`servant-slot-${id}`}
                  onClick={() => {
                    soundDirector.playButtonUp();
                    setSelectedServantId(id);
                  }}
                  className={`relative flex aspect-[4/5] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border-2 p-0.5 transition-transform active:scale-95 ${
                    isSelected
                      ? 'scale-103 border-[#fde047] ring-2 ring-amber-400/70'
                      : st
                        ? 'border-sky-400/55'
                        : 'border-slate-700 opacity-65'
                  }`}
                >
                  <img
                    src={m.portraitPath}
                    alt={m.name}
                    className={`pointer-events-none absolute inset-0 h-full w-full object-cover object-top ${
                      !st ? 'grayscale-65' : ''
                    }`}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/35"
                  />

                  {/* Top Crown / Lock */}
                  <div className="relative z-10 flex w-full items-center justify-between">
                    <span className="flex h-4 w-4 items-center justify-center rounded bg-black/70 text-[9px]">
                      <span className="sc-emoji">
                        {SERVANT_CLASS_META[m.servantClass].icon}
                      </span>
                    </span>
                    {isAct ? (
                      <span className="sc-pill-stroke whitespace-nowrap rounded bg-amber-500 px-1 py-0.2 text-[7px] leading-tight text-white">
                        <span className="sc-emoji">👑</span>出战中
                      </span>
                    ) : !st ? (
                      <span className="flex h-4 w-4 items-center justify-center rounded bg-black/75 text-[9px]">
                        <span className="sc-emoji">🔒</span>
                      </span>
                    ) : null}
                  </div>

                  {/* Bottom Level / Rarity */}
                  <div className="relative z-10 flex flex-col items-center">
                    <span className="sc-pill-stroke whitespace-nowrap text-[9px] leading-none text-amber-200">
                      {st ? `Lv.${st.level}` : `★${m.rarity}`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 2. Selected Servant Golden Saint Graph Stage + Skills & Noble Phantasm */}
          <section
            className={`sc-card flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-2 transition-all duration-300 ${
              ascendFlash ? 'ring-4 ring-amber-300 brightness-120' : ''
            }`}
          >
            {/* Upper Stage: Left 3:4 Portrait + Right Stats/Ascension/NP/Bond */}
            <div className="flex shrink-0 gap-2">
              {/* Left Column: 3:4 Saint Graph + Class + Card Color + Codex */}
              <div className="flex w-[112px] shrink-0 flex-col gap-1">
                <button
                  type="button"
                  onClick={() => {
                    soundDirector.playButtonUp();
                    openQuickInspect(`servant:${selectedServantId}`);
                  }}
                  className={`relative aspect-[3/4] w-full cursor-pointer overflow-hidden rounded-xl border-2 shadow-md active:scale-98 ${
                    svMeta.rarity === 5
                      ? 'border-[#fde047] shadow-[0_0_12px_rgba(250,204,21,0.4)]'
                      : 'border-[#c084fc]'
                  }`}
                >
                  <img
                    src={svMeta.portraitPath}
                    alt={svMeta.name}
                    className={`h-full w-full object-cover object-top ${
                      !ownedSv ? 'opacity-80 grayscale-35' : ''
                    }`}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#080c1d] via-transparent to-black/25"
                  />
                  <span className="absolute top-1 left-1 rounded bg-black/70 px-1 py-0.5 text-[9px] leading-none font-black text-amber-300">
                    {'★'.repeat(svMeta.rarity)}
                  </span>
                  {!ownedSv && (
                    <span className="sc-pill-stroke absolute top-1 right-1 whitespace-nowrap rounded bg-rose-600/95 px-1 py-0.5 text-[8px] leading-none text-white">
                      未拥有
                    </span>
                  )}
                  <div className="absolute right-1 bottom-1 left-1 flex items-center justify-between">
                    <span className="sc-pill-stroke truncate whitespace-nowrap text-[10px] text-white">
                      {svMeta.title}
                    </span>
                  </div>
                </button>

                {/* Command Card Color Pill */}
                <div
                  className={`flex items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-1.5 py-0.5 text-[9px] font-extrabold ${cardVisual.pillClass}`}
                >
                  <span className="sc-emoji text-[10px]">{cardVisual.emoji}</span>
                  <span>{cardVisual.text.split(' ')[0]}</span>
                </div>
              </div>

              {/* Right Column: Name, Class Counter, ATK/HP Bonus, Ascension Stars, NP Lv, Bond Heart */}
              <div className="flex min-w-0 flex-1 flex-col justify-between gap-1">
                {/* Title + [📖 图鉴] */}
                <div className="flex items-start justify-between gap-1">
                  <div className="min-w-0 flex-1">
                    <h2 className="sc-text-stroke truncate whitespace-nowrap text-sm text-amber-200">
                      {svMeta.name}
                    </h2>
                    <div
                      className={`mt-0.5 inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full border border-black/80 bg-gradient-to-r ${classMeta.badgeBg} px-2 py-0.5 text-[9px]`}
                    >
                      <span className="sc-emoji text-[10px]">{classMeta.icon}</span>
                      <span className="sc-pill-stroke truncate text-white">
                        {classMeta.label} · {classMeta.counterHint.split(' · ')[0]}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    data-testid="btn-servant-codex"
                    onClick={() => {
                      soundDirector.playButtonUp();
                      openCodex('arsenal', `servant:${selectedServantId}`);
                    }}
                    className="relative flex min-h-[28px] shrink-0 cursor-pointer items-center gap-0.5 whitespace-nowrap rounded-xl border-2 border-[#120c22] bg-[#2a1f52] px-2 py-1 text-[10px] shadow-[0_2px_0_#0d0a1c] after:absolute after:-inset-x-1 after:-inset-y-2 after:content-[''] active:scale-95"
                  >
                    <CodexBookIcon size={14} />
                    <span className="sc-pill-stroke text-amber-200">图鉴</span>
                  </button>
                </div>

                {/* Bonus ATK / HP & Level Pill */}
                <div className="grid grid-cols-3 gap-1">
                  <div className="flex flex-col items-center rounded-lg border border-white/10 bg-black/45 px-1.5 py-1">
                    <span className="text-[8px] font-bold text-slate-400">灵基等级</span>
                    <span className="sc-pill-stroke whitespace-nowrap text-xs text-white">
                      Lv.{curLevel}/{levelCap}
                    </span>
                  </div>
                  <div className="flex flex-col items-center rounded-lg border border-amber-400/25 bg-black/45 px-1.5 py-1">
                    <span className="text-[8px] font-bold text-amber-200/80">加成攻击</span>
                    <span className="sc-pill-stroke whitespace-nowrap text-xs text-amber-300">
                      +{bonusStats.atk}
                    </span>
                  </div>
                  <div className="flex flex-col items-center rounded-lg border border-emerald-400/25 bg-black/45 px-1.5 py-1">
                    <span className="text-[8px] font-bold text-emerald-200/80">加成生命</span>
                    <span className="sc-pill-stroke whitespace-nowrap text-xs text-emerald-300">
                      +{bonusStats.hp}
                    </span>
                  </div>
                </div>

                {/* Ascension Stars ✦✦✦✦ (0~4破) & NP Lv */}
                <div className="flex items-center justify-between gap-1 rounded-lg border border-white/10 bg-[#10162c]/90 px-2 py-1 whitespace-nowrap">
                  <div className="flex items-center gap-1">
                    <span className="text-[9px] font-bold text-slate-300">灵基</span>
                    <span className="text-xs leading-none font-black tracking-wider">
                      {[0, 1, 2, 3].map((idx) => (
                        <span
                          key={idx}
                          className={
                            idx < curAscension
                              ? 'text-amber-300 drop-shadow-[0_0_4px_#facc15]'
                              : 'text-slate-600'
                          }
                        >
                          ✦
                        </span>
                      ))}
                    </span>
                    <span className="sc-pill-stroke text-[9px] text-amber-200">
                      ({curAscension}/4破)
                    </span>
                  </div>

                  <span className="sc-pill-stroke rounded bg-purple-700/90 px-1.5 py-0.5 text-[9px] leading-none text-amber-200">
                    NP Lv.{curNpLevel}/5
                  </span>
                </div>

                {/* Bond Level Heart Bar */}
                <div className="rounded-lg border border-pink-400/30 bg-[#18122b]/90 px-2 py-1">
                  <div className="mb-0.5 flex items-center justify-between whitespace-nowrap text-[9px]">
                    <span className="sc-pill-stroke inline-flex items-center gap-0.5 text-pink-200">
                      <span className="sc-emoji text-[10px]">❤️</span>
                      <span>羁绊 Lv.{curBondLv}/5</span>
                    </span>
                    <span className="inline-flex items-center gap-0.5 font-bold text-amber-200">
                      <span>满槽赠 30</span>
                      <GemIcon size={10} />
                      <span>+1</span>
                      <TicketIcon size={10} />
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/70">
                    <div
                      style={{ width: `${Math.max(6, bondPct)}%` }}
                      className="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-300 transition-all duration-300"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Lower Stage: 3 Passive Skills (0破 / 1破 / 3破) + True Name Noble Phantasm */}
            <div className="flex flex-col gap-1">
              {/* Passive Skills Compact List */}
              <div className="grid grid-cols-1 gap-1">
                {/* Passive 0 */}
                <div className="flex items-center justify-between gap-1.5 rounded-xl border border-emerald-400/40 bg-[#111b33]/90 px-2 py-1">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 whitespace-nowrap">
                      <span className="sc-pill-stroke rounded bg-emerald-600 px-1 py-0.5 text-[8px] leading-none text-white">
                        固有技能
                      </span>
                      <span className="sc-pill-stroke text-[11px] text-amber-200">
                        {svMeta.passive0Name}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[10px] font-bold text-slate-200">
                      {svMeta.passive0Desc}
                    </p>
                  </div>
                </div>

                {/* Passive 1 (1破解锁) */}
                <div
                  className={`flex items-center justify-between gap-1.5 rounded-xl border px-2 py-1 ${
                    curAscension >= 1
                      ? 'border-sky-400/50 bg-[#111b33]/90'
                      : 'border-slate-700/80 bg-[#0d1324]/80 opacity-80'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 whitespace-nowrap">
                      <span
                        className={`sc-pill-stroke rounded px-1 py-0.5 text-[8px] leading-none text-white ${
                          curAscension >= 1 ? 'bg-sky-600' : 'bg-slate-600'
                        }`}
                      >
                        {curAscension >= 1 ? '✦ 1破已解锁' : '灵基1破解锁'}
                      </span>
                      <span className="sc-pill-stroke text-[11px] text-sky-200">
                        {svMeta.passive1Name}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[10px] font-bold text-slate-300">
                      {svMeta.passive1Desc}
                    </p>
                  </div>
                </div>

                {/* Passive 3 (3破觉醒) */}
                <div
                  className={`flex items-center justify-between gap-1.5 rounded-xl border px-2 py-1 ${
                    curAscension >= 3
                      ? 'border-amber-400/65 bg-[#221938]/90'
                      : 'border-slate-700/80 bg-[#0d1324]/80 opacity-80'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 whitespace-nowrap">
                      <span
                        className={`sc-pill-stroke rounded px-1 py-0.5 text-[8px] leading-none text-white ${
                          curAscension >= 3 ? 'bg-amber-600' : 'bg-slate-600'
                        }`}
                      >
                        {curAscension >= 3 ? '✦ 3破已觉醒' : '灵基3破觉醒'}
                      </span>
                      <span className="sc-pill-stroke text-[11px] text-purple-200">
                        {svMeta.passive3Name}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[10px] font-bold text-slate-300">
                      {svMeta.passive3Desc}
                    </p>
                  </div>
                </div>
              </div>

              {/* True Name Noble Phantasm Card */}
              <div className="rounded-xl border-2 border-amber-400/65 bg-gradient-to-r from-[#241842] via-[#1c2247] to-[#2c1a2e] p-2">
                <div className="flex items-center justify-between gap-1 whitespace-nowrap">
                  <div className="flex min-w-0 items-center gap-1">
                    <span className="sc-emoji text-xs">⚡</span>
                    <span className="sc-pill-stroke truncate text-xs text-amber-300">
                      宝具 · {svMeta.npTrueName}
                    </span>
                  </div>
                  <span className="sc-pill-stroke shrink-0 rounded-full bg-amber-500/90 px-2 py-0.5 text-[9px] leading-none text-white">
                    倍率 {Math.round(npMultiplier * 100)}%
                  </span>
                </div>
                <p className="mt-1 text-[10px] leading-snug font-bold text-slate-100">
                  {svMeta.npSummary}
                </p>
                <div className="mt-1 flex items-center gap-1 rounded-lg border border-amber-300/45 bg-black/50 px-2 py-0.5 text-[9px] font-extrabold text-amber-200">
                  <span className="sc-emoji shrink-0 text-[10px]">🌟</span>
                  <span className="leading-snug">{svMeta.npOverchargeDesc}</span>
                </div>
              </div>
            </div>
          </section>

          {/* 3. Bottom Cultivation & Deploy Action Bar */}
          <div className="sc-card flex shrink-0 flex-col gap-1.5 p-2">
            {!ownedSv ? (
              <div className="flex items-center justify-between gap-2">
                <span className="sc-pill-stroke whitespace-nowrap text-xs text-slate-300">
                  尚未缔结契约（支持全技能预览）
                </span>
                <JuicyButton
                  data-testid="btn-goto-summon-servant"
                  variant="gold"
                  size="sm"
                  onClick={() => setActiveTab('summon')}
                  className="shrink-0"
                  faceClassName="px-3.5 py-1.5 whitespace-nowrap"
                  labelClassName="text-xs whitespace-nowrap"
                >
                  <span className="sc-emoji">🌈</span>
                  <span>去召唤</span>
                </JuicyButton>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                {/* Deploy Row */}
                <div className="flex items-center justify-between gap-2">
                  {isDeployed ? (
                    <div className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border-2 border-emerald-400/70 bg-emerald-900/65 px-3 py-1">
                      <span className="sc-emoji text-xs">✅</span>
                      <span className="sc-pill-stroke text-xs text-emerald-200">
                        当前契约出战中
                      </span>
                    </div>
                  ) : (
                    <JuicyButton
                      data-testid="btn-select-servant"
                      variant="blue"
                      size="sm"
                      onClick={handleSelectServantDeploy}
                      className="w-full"
                      faceClassName="min-h-[38px] py-1 whitespace-nowrap"
                      labelClassName="text-xs whitespace-nowrap"
                    >
                      <span className="sc-emoji">⚔️</span>
                      <span>设为出战英灵</span>
                    </JuicyButton>
                  )}
                </div>

                {/* Level Up OR Spirit Origin Ascension Row */}
                {curLevel < levelCap ? (
                  <div className="grid grid-cols-2 gap-2">
                    <JuicyButton
                      data-testid="btn-servant-lv1"
                      variant={canLv1 ? 'green' : 'slate'}
                      size="sm"
                      disabled={!canLv1}
                      onClick={() => handleServantLevelUp(1)}
                      className="w-full"
                      faceClassName="min-h-[44px] px-2 py-1 whitespace-nowrap"
                      labelClassName="text-xs whitespace-nowrap gap-1"
                    >
                      <span className="sc-emoji">⬆️</span>
                      <span>强化 +1级</span>
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-black/45 px-1.5 py-0.5 text-[10px]">
                        <CoinIcon size={11} />
                        <span className="sc-pill-stroke text-amber-200">{lv1Cost}</span>
                      </span>
                    </JuicyButton>

                    <JuicyButton
                      data-testid="btn-servant-lv5"
                      variant={canLv5 ? 'gold' : 'slate'}
                      size="sm"
                      disabled={!canLv5}
                      onClick={() => handleServantLevelUp(5)}
                      className="w-full"
                      faceClassName="min-h-[44px] px-2 py-1 whitespace-nowrap"
                      labelClassName="text-xs whitespace-nowrap gap-1"
                    >
                      <span className="sc-emoji">⚡</span>
                      <span>连升 {lv5Preview.steps}级</span>
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-black/45 px-1.5 py-0.5 text-[10px]">
                        <CoinIcon size={11} />
                        <span className="sc-pill-stroke text-amber-100">
                          {lv5Preview.totalCost}
                        </span>
                      </span>
                    </JuicyButton>
                  </div>
                ) : curAscension < 4 ? (
                  <JuicyButton
                    data-testid="btn-servant-ascend"
                    variant={canAscend ? 'gold' : 'slate'}
                    size="md"
                    disabled={!canAscend}
                    onClick={handleServantAscend}
                    className={`w-full ${canAscend ? 'ring-2 ring-amber-300' : ''}`}
                    faceClassName="min-h-[46px] px-3 py-1.5 whitespace-nowrap"
                    labelClassName="text-xs whitespace-nowrap gap-1.5"
                  >
                    <span className="sc-emoji">🌟</span>
                    <span>灵基再临 ({curAscension + 1}破解锁上限与被动!)</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5 text-[10px]">
                      <CoinIcon size={11} />
                      <span className="sc-pill-stroke text-amber-200">{ascCost.costGold}</span>
                      <CrystalIcon size={11} />
                      <span className="sc-pill-stroke text-fuchsia-200">
                        {ascCost.costCrystals}
                      </span>
                    </span>
                  </JuicyButton>
                ) : (
                  <div className="flex min-h-[42px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border-2 border-amber-300 bg-gradient-to-r from-amber-900/70 via-purple-900/70 to-amber-900/70 px-3 py-1">
                    <span className="sc-emoji">👑</span>
                    <span className="sc-pill-stroke text-xs text-amber-200">
                      灵基再临 4破 · Lv.80 神话满级达成！
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ====================================================================
           VIEW B: 概念礼装 (CRAFT ESSENCES & MLB LIMIT BREAK)
          ==================================================================== */
        <div className="flex min-h-0 flex-1 flex-col justify-between gap-1.5">
          {/* 1. Top Equipped Craft Essence Slot */}
          <section className="sc-card shrink-0 p-2">
            {equippedCe ? (
              (() => {
                const eqMeta = CRAFT_ESSENCE_META[equippedCe.ceId];
                const eqStats = computeCeFlatStats(equippedCe);
                return (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <img
                        src={eqMeta.artPath}
                        alt={eqMeta.name}
                        className="h-13 w-10 shrink-0 rounded-lg border-2 border-[#fde047] object-cover shadow"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 whitespace-nowrap">
                          <span className="sc-pill-stroke rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] leading-none text-white">
                            当前佩戴礼装
                          </span>
                          <span className="sc-text-stroke truncate text-xs text-amber-200">
                            {eqMeta.name} Lv.{equippedCe.level}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate whitespace-nowrap text-[10px] font-extrabold text-sky-200">
                          {eqMeta.shortChip(equippedCe.limitBreak)}
                        </div>
                        <div className="mt-0.5 whitespace-nowrap text-[9px] font-bold text-emerald-300">
                          面板加成：+{eqStats.atk} 攻击 / +{eqStats.hp} 生命
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleEquipToggleCe(equippedCe)}
                      className="sc-pill-stroke relative shrink-0 cursor-pointer whitespace-nowrap rounded-xl border-2 border-[#120c22] bg-slate-700 px-2.5 py-1.5 text-[10px] text-slate-200 shadow-[0_2px_0_#090d1a] after:absolute after:-inset-x-1 after:-inset-y-2 after:content-[''] active:scale-95"
                    >
                      卸下
                    </button>
                  </div>
                );
              })()
            ) : (
              <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-dashed border-amber-400/75 bg-amber-950/30 px-2.5 py-2">
                <div className="flex items-center gap-1.5">
                  <span className="sc-emoji text-base">🎴</span>
                  <span className="sc-pill-stroke text-[11px] text-amber-200">
                    点击下方礼装立即佩戴，开局即享强力NP或宝具加成！
                  </span>
                </div>
              </div>
            )}
          </section>

          {/* 2. Middle 3:4 Tarot Craft Essence Card Grid */}
          <section className="sc-card flex min-h-0 flex-1 flex-col p-2">
            <div className="mb-1 flex items-center justify-between px-0.5 whitespace-nowrap">
              <span className="sc-pill-stroke text-xs text-slate-200">
                圣遗物礼装匣 ({ces.length}/60)
              </span>
              <span className="text-[10px] font-bold text-amber-200/90">
                同名未锁礼装可一键突破至 ★满破
              </span>
            </div>

            {ces.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2">
                <span className="text-xs font-bold text-slate-400">暂无概念礼装</span>
                <JuicyButton
                  variant="gold"
                  size="sm"
                  onClick={() => setActiveTab('summon')}
                  faceClassName="px-4 whitespace-nowrap"
                  labelClassName="text-xs whitespace-nowrap"
                >
                  <span className="sc-emoji">🌈</span>
                  <span>前往召唤祭坛</span>
                </JuicyButton>
              </div>
            ) : (
              <div className="grid flex-1 grid-cols-4 content-start gap-1.5 overflow-y-auto pr-0.5">
                {ces.map((ce) => {
                  const meta = CRAFT_ESSENCE_META[ce.ceId];
                  const isSel = resolvedSelectedCe?.uid === ce.uid;
                  const isEq = save.equippedCeUid === ce.uid;
                  const hasDupFodder =
                    ce.limitBreak < 5 &&
                    ces.some(
                      (other) =>
                        other.uid !== ce.uid &&
                        other.ceId === ce.ceId &&
                        !other.locked &&
                        other.limitBreak < 5,
                    );

                  return (
                    <button
                      key={ce.uid}
                      type="button"
                      data-testid={`ce-card-${ce.uid}`}
                      onClick={() => {
                        soundDirector.playButtonUp();
                        setSelectedCeUid(ce.uid);
                      }}
                      className={`relative flex aspect-[3/4] cursor-pointer flex-col justify-between overflow-hidden rounded-xl border-2 p-1 text-left transition-transform active:scale-95 ${
                        isSel
                          ? 'scale-103 border-[#fde047] ring-2 ring-amber-300'
                          : meta.rarity === 5
                            ? 'border-amber-400/75'
                            : meta.rarity === 4
                              ? 'border-purple-400/70'
                              : 'border-sky-400/55'
                      }`}
                    >
                      <img
                        src={meta.artPath}
                        alt={meta.name}
                        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070a18] via-transparent to-black/40"
                      />

                      {/* Top Row: Level + Lock / Equipped */}
                      <div className="relative z-10 flex w-full items-center justify-between gap-0.5">
                        <span className="sc-pill-stroke whitespace-nowrap rounded bg-black/75 px-1 py-0.5 text-[8px] leading-none text-white">
                          Lv.{ce.level}
                        </span>
                        <div className="flex items-center gap-0.5">
                          {ce.locked && (
                            <span className="rounded bg-black/70 px-0.5 text-[9px]">
                              <span className="sc-emoji">🔒</span>
                            </span>
                          )}
                          {isEq && (
                            <span className="sc-pill-stroke whitespace-nowrap rounded bg-emerald-600 px-1 py-0.5 text-[8px] leading-none text-white">
                              佩戴
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Bottom Row: Limit Break Diamonds ◆◆◆◆◆ or ★满破 + Name */}
                      <div className="relative z-10 flex flex-col gap-0.5">
                        {ce.limitBreak >= 5 ? (
                          <span className="sc-pill-stroke w-fit whitespace-nowrap rounded bg-gradient-to-r from-amber-500 to-rose-500 px-1 py-0.5 text-[8px] leading-none text-white">
                            ★满破
                          </span>
                        ) : (
                          <span className="text-[8px] leading-none font-black tracking-tight">
                            {[1, 2, 3, 4, 5].map((idx) => (
                              <span
                                key={idx}
                                className={
                                  idx <= ce.limitBreak ? 'text-cyan-300' : 'text-slate-600'
                                }
                              >
                                ◆
                              </span>
                            ))}
                          </span>
                        )}
                        <span className="sc-pill-stroke truncate whitespace-nowrap text-[9px] leading-tight text-white">
                          {meta.name}
                        </span>
                      </div>

                      {hasDupFodder && (
                        <span className="animate-badge-pip absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full border border-black bg-amber-300" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* 3. Selected Craft Essence Comparison & Action Bar */}
          {resolvedSelectedCe && (
            <section className="sc-card flex shrink-0 flex-col gap-1.5 p-2">
              {(() => {
                const selMeta = CRAFT_ESSENCE_META[resolvedSelectedCe.ceId];
                const isEquipped = save.equippedCeUid === resolvedSelectedCe.uid;
                const isMaxLv = resolvedSelectedCe.level >= 20;
                const isMlb = resolvedSelectedCe.limitBreak >= 5;
                const ceCost = getCeUpgradeCost(resolvedSelectedCe.level);
                const canCeLv = !isMaxLv && save.gold >= ceCost;
                const fodderCount =
                  resolvedSelectedCe.limitBreak < 5
                    ? ces.filter(
                        (c) =>
                          c.uid !== resolvedSelectedCe.uid &&
                          c.ceId === resolvedSelectedCe.ceId &&
                          !c.locked &&
                          c.limitBreak < 5,
                      ).length
                    : 0;
                const canMlb = fodderCount > 0 && !isMlb;

                return (
                  <>
                    {/* Current vs ★MLB Ultimate Comparison */}
                    <div className="flex items-center justify-between gap-1.5 rounded-xl border border-white/10 bg-black/45 px-2 py-1">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 whitespace-nowrap">
                          <span className="sc-pill-stroke text-xs text-amber-200">
                            {'★'.repeat(selMeta.rarity)} {selMeta.name}
                          </span>
                          <span className="sc-pill-stroke rounded bg-sky-800/90 px-1.5 py-0.5 text-[9px] leading-none text-sky-100">
                            当前：{selMeta.shortChip(resolvedSelectedCe.limitBreak)}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate whitespace-nowrap text-[10px] font-bold text-amber-300">
                          {resolvedSelectedCe.limitBreak >= 5
                            ? selMeta.detailDesc(5)
                            : `满破蜕变 ➔ ${selMeta.shortChip(5)}`}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          soundDirector.playButtonUp();
                          openQuickInspect(`ce:${resolvedSelectedCe.ceId}`);
                        }}
                        className="relative flex min-h-[28px] shrink-0 cursor-pointer items-center gap-0.5 whitespace-nowrap rounded-lg border border-white/20 bg-[#232c4d] px-2 py-1 text-[9px] font-black text-sky-200 after:absolute after:-inset-x-1 after:-inset-y-2 after:content-[''] active:scale-95"
                      >
                        <CodexBookIcon size={13} />
                        <span>详情</span>
                      </button>
                    </div>

                    {/* 2x2 Spacious Tactile Action Grid (Zero Horizontal Overflow on 412px) */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-1.5">
                        {/* [🔒 锁定] */}
                        <button
                          type="button"
                          data-testid="btn-lock-ce"
                          onClick={() => {
                            soundDirector.playButtonUp();
                            toggleLockCraftEssence(resolvedSelectedCe.uid);
                          }}
                          className={`flex min-h-[40px] shrink-0 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 border-[#120c22] px-3 py-1 text-xs shadow-[0_2px_0_#090d1a] active:scale-95 ${
                            resolvedSelectedCe.locked
                              ? 'bg-amber-600 text-white'
                              : 'bg-slate-700 text-slate-200'
                          }`}
                        >
                          <span className="sc-emoji text-xs">
                            {resolvedSelectedCe.locked ? '🔒' : '🔓'}
                          </span>
                          <span className="sc-pill-stroke text-xs">
                            {resolvedSelectedCe.locked ? '已锁定' : '锁定'}
                          </span>
                        </button>

                        {/* [⚡ 佩戴 / 卸下] */}
                        <button
                          type="button"
                          data-testid="btn-equip-ce"
                          onClick={() => handleEquipToggleCe(resolvedSelectedCe)}
                          className={`flex min-h-[40px] flex-1 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 border-[#120c22] px-3 py-1 text-xs shadow-[0_2px_0_#090d1a] active:scale-95 ${
                            isEquipped
                              ? 'bg-gradient-to-b from-slate-500 to-slate-700'
                              : 'bg-gradient-to-b from-[#38bdf8] to-[#0284c7]'
                          }`}
                        >
                          <span className="sc-emoji text-xs">⚡</span>
                          <span className="sc-pill-stroke text-xs text-white">
                            {isEquipped ? '卸下礼装' : '佩戴礼装'}
                          </span>
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        {/* [⬆️ 强化 +1级 / Lv.20 已满级 荣耀铭牌] */}
                        <button
                          type="button"
                          data-testid="btn-upgrade-ce"
                          disabled={!canCeLv}
                          onClick={() => handleCeLevelUp(resolvedSelectedCe)}
                          className={`flex min-h-[42px] w-full items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 px-2 py-1 text-xs shadow-[0_2px_0_#090d1a] ${
                            isMaxLv
                              ? 'cursor-default border-emerald-300/80 bg-gradient-to-b from-emerald-600/90 to-emerald-900/95 text-emerald-100 shadow-[0_2px_0_#022c22,inset_0_1px_0_rgba(167,243,208,0.35)]'
                              : canCeLv
                                ? 'cursor-pointer border-[#120c22] bg-gradient-to-b from-[#4ade80] to-[#16a34a] active:scale-95'
                                : 'cursor-not-allowed border-[#120c22] bg-gradient-to-b from-[#475569] to-[#293446] disabled:opacity-65'
                          }`}
                        >
                          {isMaxLv ? (
                            <>
                              <span className="sc-emoji text-xs">✨</span>
                              <span className="sc-pill-stroke text-xs text-emerald-100">
                                Lv.20 已满级
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="sc-emoji text-xs">⬆️</span>
                              <span className="sc-pill-stroke text-xs text-white">强化 +1级</span>
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-black/45 px-1.5 py-0.5 text-[10px]">
                                <CoinIcon size={11} />
                                <span className="sc-pill-stroke text-amber-200">{ceCost}</span>
                              </span>
                            </>
                          )}
                        </button>

                        {/* [🌟 一键满破合成 / ★满破达成 荣耀铭牌] */}
                        <button
                          type="button"
                          data-testid="btn-mlb-ce"
                          disabled={!canMlb}
                          onClick={() => handleMlbCe(resolvedSelectedCe)}
                          className={`relative flex min-h-[42px] w-full items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 px-2 py-1 text-xs shadow-[0_2px_0_#090d1a] ${
                            isMlb
                              ? 'cursor-default border-amber-300/80 bg-gradient-to-b from-amber-600/90 to-amber-900/95 text-amber-100 shadow-[0_2px_0_#451a03,inset_0_1px_0_rgba(253,230,138,0.45)]'
                              : canMlb
                                ? 'skill-card-sheen cursor-pointer border-[#120c22] bg-gradient-to-b from-[#fde047] via-[#f59e0b] to-[#d97706] ring-2 ring-amber-300 active:scale-95'
                                : 'cursor-not-allowed border-[#120c22] bg-gradient-to-b from-[#475569] to-[#293446] disabled:opacity-60'
                          }`}
                        >
                          <span className="sc-emoji text-xs">{isMlb ? '👑' : '🌟'}</span>
                          <span
                            className={`sc-pill-stroke text-xs ${
                              isMlb ? 'text-amber-100' : 'text-white'
                            }`}
                          >
                            {isMlb ? '★满破达成' : '一键满破合成'}
                          </span>
                          {canMlb && (
                            <span className="animate-badge-pip absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-[#120c22] bg-rose-600 px-1 text-[10px] font-black text-white">
                              {fodderCount}
                            </span>
                          )}
                        </button>
                      </div>
                    </div>
                  </>
                );
              })()}
            </section>
          )}
        </div>
      )}
    </div>
  );
};

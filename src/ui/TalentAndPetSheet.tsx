import React, { useEffect, useRef, useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import { ALL_PET_IDS, PET_META, TALENT_META } from '../core/catalog';
import type { PetId, TalentNodeId } from '../core/contracts';
import {
  getPetUpgradeCost,
  getTalentUpgradeCost,
  useGameStore,
} from '../store/useGameStore';
import { CoinIcon, CrystalIcon, GemIcon } from './GameIcons';

interface LackResourceToast {
  id: number;
  kind: 'crystal' | 'gold' | 'gem' | 'max';
  message: string;
}

export const TalentAndPetSheet: React.FC = () => {
  const save = useGameStore((s) => s.save);
  const selectPet = useGameStore((s) => s.selectPet);
  const unlockOrUpgradePet = useGameStore((s) => s.unlockOrUpgradePet);
  const upgradeTalent = useGameStore((s) => s.upgradeTalent);
  const openQuickInspect = useGameStore((s) => s.openQuickInspect);

  const [bouncingPet, setBouncingPet] = useState<PetId | null>(null);
  const [bouncingTalent, setBouncingTalent] = useState<TalentNodeId | null>(null);
  const [lackToast, setLackToast] = useState<LackResourceToast | null>(null);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const id of timers) {
        window.clearTimeout(id);
      }
    };
  }, []);

  const showLackToast = (kind: LackResourceToast['kind'], message: string) => {
    setLackToast({ id: Date.now(), kind, message });
    const tid = window.setTimeout(() => {
      setLackToast(null);
    }, 2500);
    timersRef.current.push(tid);
  };

  const triggerPetBounce = (petId: PetId) => {
    setBouncingPet(petId);
    const tid = window.setTimeout(() => {
      setBouncingPet((prev) => (prev === petId ? null : prev));
    }, 340);
    timersRef.current.push(tid);
  };

  const triggerTalentBounce = (nodeId: TalentNodeId) => {
    setBouncingTalent(nodeId);
    const tid = window.setTimeout(() => {
      setBouncingTalent((prev) => (prev === nodeId ? null : prev));
    }, 340);
    timersRef.current.push(tid);
  };

  const handleSelectPet = (petId: PetId) => {
    soundDirector.unlock();
    const ok = selectPet(petId);
    if (ok) {
      soundDirector.playButtonUp();
      triggerPetBounce(petId);
    } else {
      soundDirector.playButtonDown();
    }
  };

  const handleUnlockOrUpgradePet = (petId: PetId) => {
    soundDirector.unlock();
    const meta = PET_META[petId];
    const curLv = save.unlockedPets?.[petId] ?? 0;

    if (curLv <= 0) {
      const gemCost = save.unlockedChapter >= meta.unlockChapter ? 0 : meta.unlockGems;
      if (save.gems < gemCost) {
        soundDirector.playButtonDown();
        showLackToast(
          'gem',
          `圣晶石不足：通关第${meta.unlockChapter}章免费领，或点亮百科领宝石`,
        );
        return;
      }
    } else {
      const { costGold, costCrystals } = getPetUpgradeCost(curLv);
      if (save.crystals < costCrystals) {
        soundDirector.playButtonDown();
        showLackToast('crystal', '秘术晶石不足：可通过熔炼闲置装备或通关获取');
        return;
      }
      if (save.gold < costGold) {
        soundDirector.playButtonDown();
        showLackToast('gold', '金币不足：可通过熔炼闲置装备或挑战秘境获取');
        return;
      }
    }

    const res = unlockOrUpgradePet(petId);
    if (!res.ok) {
      soundDirector.playButtonDown();
      return;
    }
    if (res.action === 'unlocked') {
      soundDirector.playStarStamp(3);
    } else {
      soundDirector.playCoinZipper();
    }
    triggerPetBounce(petId);
  };

  const handleTalentTap = (nodeId: TalentNodeId) => {
    soundDirector.unlock();
    const meta = TALENT_META.find((t) => t.id === nodeId);
    const curLv = save.talents?.[nodeId] ?? 0;

    if (meta) {
      if (curLv >= meta.maxLevel) {
        soundDirector.playButtonDown();
        showLackToast('max', `「${meta.name}」已臻至满级感悟！`);
        return;
      }
      const { costGold, costCrystals } = getTalentUpgradeCost(meta, curLv);
      if (costCrystals > 0 && save.crystals < costCrystals) {
        soundDirector.playButtonDown();
        showLackToast('crystal', '秘术晶石不足：可通过熔炼闲置装备或通关获取');
        return;
      }
      if (save.gold < costGold) {
        soundDirector.playButtonDown();
        showLackToast('gold', '金币不足：可通过熔炼闲置装备或挑战秘境获取');
        return;
      }
    }

    const res = upgradeTalent(nodeId);
    if (!res.ok) {
      soundDirector.playButtonDown();
      return;
    }
    soundDirector.playCoinZipper();
    triggerTalentBounce(nodeId);
  };

  const totalTalentLevels = Object.values(save.talents ?? {}).reduce(
    (sum, lv) => sum + (typeof lv === 'number' ? lv : 0),
    0,
  );

  return (
    <div
      data-testid="talent-pet-sheet"
      className="relative flex h-full min-h-0 w-full flex-col justify-between gap-1.5 overflow-y-auto pb-1 pr-0.5"
    >
      {/* Top Non-Blocking Light Toast for Insufficient Crystals / Gold / Gems */}
      {lackToast && (
        <div
          key={lackToast.id}
          data-testid="resource-lack-toast"
          className={`animate-merge-pop pointer-events-none sticky top-1 z-30 mx-1 flex items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl border-2 px-3 py-1.5 text-xs shadow-[0_8px_22px_rgba(0,0,0,0.85)] ${
            lackToast.kind === 'crystal'
              ? 'border-fuchsia-300 bg-gradient-to-r from-[#581c87] via-[#7e22ce] to-[#581c87]'
              : lackToast.kind === 'gold'
                ? 'border-amber-300 bg-gradient-to-r from-[#92400e] to-[#b45309]'
                : lackToast.kind === 'gem'
                  ? 'border-sky-300 bg-gradient-to-r from-[#075985] to-[#0284c7]'
                  : 'border-emerald-300 bg-gradient-to-r from-[#065f46] to-[#059669]'
          }`}
        >
          {lackToast.kind === 'crystal' ? (
            <CrystalIcon size={15} />
          ) : lackToast.kind === 'gold' ? (
            <CoinIcon size={15} />
          ) : lackToast.kind === 'gem' ? (
            <GemIcon size={15} />
          ) : (
            <span className="sc-emoji text-xs">✨</span>
          )}
          <span className="sc-pill-stroke truncate text-white">{lackToast.message}</span>
        </div>
      )}

      {/* ====================================================================
          TOP CARD: 4 ELEMENTAL COMPANION PETS (🐾 随身魔宠)
         ==================================================================== */}
      <section className="sc-card flex shrink-0 flex-col gap-1 p-1.5">
        <div className="flex items-center justify-between px-0.5">
          <div className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className="sc-emoji text-xs">🦊</span>
            <h2 className="sc-pill-stroke text-xs text-amber-200">随身魔宠</h2>
          </div>
          <span className="sc-pill-stroke whitespace-nowrap rounded-full bg-black/45 px-2 py-0.5 text-[10px] leading-none text-sky-200">
            出战：{PET_META[save.activePetId]?.name ?? '冰晶幼龙'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {ALL_PET_IDS.map((petId) => {
            const meta = PET_META[petId];
            const lv = save.unlockedPets?.[petId] ?? 0;
            const isUnlocked = lv >= 1;
            const isActive = isUnlocked && save.activePetId === petId;
            const isFreeUnlock = !isUnlocked && save.unlockedChapter >= meta.unlockChapter;
            const canGemUnlock = !isUnlocked && save.gems >= meta.unlockGems;
            const { costGold, costCrystals } = getPetUpgradeCost(Math.max(1, lv));
            const canUpgrade =
              isUnlocked && save.gold >= costGold && save.crystals >= costCrystals;
            const isBouncing = bouncingPet === petId;

            return (
              <div
                key={petId}
                data-testid={`pet-card-${petId}`}
                className={`relative flex flex-col justify-between gap-1 rounded-2xl border-2 bg-gradient-to-b p-1.5 transition-transform duration-200 ${
                  isActive
                    ? 'border-[#ffe066] from-[#273c6b] to-[#15213d] shadow-[0_3px_0_#0b0f1e]'
                    : isUnlocked
                      ? 'border-[#38bdf8]/65 from-[#202c4d] to-[#131a30]'
                      : 'border-[#161c33] from-[#192038] to-[#101526] opacity-90'
                } ${isBouncing ? 'scale-105 brightness-120' : ''}`}
              >
                {/* Pet Sprite + Name + Compact Status Capsule + Top-Right [?] Quick Inspect Button */}
                <div className="flex items-center gap-1.5">
                  <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-black/70 bg-[#0d1326]/90 p-0.5">
                    <img
                      src={meta.spritePath}
                      alt={meta.name}
                      className={`h-9 w-9 object-contain drop-shadow-[0_3px_4px_rgba(0,0,0,0.75)] ${
                        isActive ? 'animate-mage-breathe' : ''
                      } ${!isUnlocked ? 'grayscale-40' : ''}`}
                    />
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="sc-pill-stroke truncate whitespace-nowrap text-xs leading-tight text-white">
                        {meta.name}
                      </span>

                      {/* [?] Quick Inspect Button (44×44px transparent hit area) */}
                      <button
                        type="button"
                        data-testid={`btn-pet-inspect-${petId}`}
                        aria-label={`查看${meta.name}详情`}
                        onClick={(e) => {
                          e.stopPropagation();
                          soundDirector.unlock();
                          soundDirector.playButtonUp();
                          openQuickInspect(`pet:${petId}`);
                        }}
                        className="sc-pill-stroke relative flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-full border border-[#120c22] bg-gradient-to-b from-[#6d28d9] to-[#4c1d95] text-[11px] leading-none text-amber-200 shadow after:absolute after:-inset-2.5 after:content-[''] active:scale-90"
                      >
                        ?
                      </button>
                    </div>

                    <div className="flex items-center">
                      {isActive ? (
                        <span className="sc-pill-stroke w-fit whitespace-nowrap rounded-full border border-[#120c22] bg-emerald-600 px-1.5 py-0.5 text-[9px] leading-none text-white">
                          出战中
                        </span>
                      ) : isUnlocked ? (
                        <span className="sc-pill-stroke w-fit whitespace-nowrap rounded-full border border-sky-400/40 bg-sky-950/75 px-1.5 py-0.5 text-[9px] leading-none text-sky-200">
                          已契约 · Lv.{lv}
                        </span>
                      ) : isFreeUnlock ? (
                        <span className="sc-pill-stroke w-fit whitespace-nowrap rounded-full border border-amber-300/85 bg-gradient-to-r from-amber-500 to-amber-700 px-1.5 py-0.5 text-[9px] leading-none text-amber-50 shadow-[0_0_8px_rgba(251,191,36,0.35)]">
                          可免费领!
                        </span>
                      ) : (
                        <span className="sc-pill-stroke w-fit whitespace-nowrap rounded-md bg-black/55 px-1.5 py-0.5 text-[9px] leading-none text-slate-300">
                          第{meta.unlockChapter}章解锁
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Full-Width Core Passive Chip + Per-Level Growth Formula + Active Skill Chip */}
                <div className="flex flex-col gap-0.5">
                  <span
                    data-testid={`pet-passive-chip-${petId}`}
                    className="sc-pill-stroke w-full whitespace-nowrap rounded-md border border-emerald-400/35 bg-black/45 px-1.5 py-0.5 text-[9.5px] leading-tight text-emerald-300"
                  >
                    {meta.passiveChip}
                  </span>
                  <span
                    data-testid={`pet-growth-chip-${petId}`}
                    className="sc-pill-stroke w-full truncate whitespace-nowrap rounded-md border border-cyan-400/35 bg-[#0e162e]/95 px-1.5 py-0.5 text-[9px] leading-tight text-amber-200"
                  >
                    Lv.{lv} · 每级+5%全属性 · +6%技伤
                  </span>
                  <span className="w-full truncate whitespace-nowrap text-[9.5px] leading-tight font-bold text-sky-200/95">
                    {meta.activeChip}
                  </span>
                </div>

                {/* 1-Tap Action Row: [出战] / [强化] / [解锁] (>=44px Commercial Touch Targets via after:-inset-y-1.5!) */}
                {isUnlocked ? (
                  <div className="flex items-center gap-1">
                    {!isActive && (
                      <button
                        type="button"
                        data-testid={`btn-pet-select-${petId}`}
                        onClick={() => handleSelectPet(petId)}
                        className="sc-pill-stroke relative flex min-h-[34px] shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-xl border-2 border-[#100c20] bg-gradient-to-b from-[#38bdf8] to-[#0284c7] px-2.5 py-0.5 text-[11px] text-white shadow-[0_2px_0_#082f49] after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] active:scale-95"
                      >
                        出战
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid={`btn-pet-upgrade-${petId}`}
                      onClick={() => handleUnlockOrUpgradePet(petId)}
                      className={`relative flex min-h-[34px] flex-1 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 border-[#100c20] px-1.5 py-0.5 text-[10px] shadow-[0_2px_0_#090d1a] transition-transform after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] active:scale-95 ${
                        canUpgrade
                          ? 'bg-gradient-to-b from-[#4ade80] to-[#16a34a]'
                          : 'bg-gradient-to-b from-[#475569] to-[#293446] opacity-85'
                      }`}
                    >
                      <span className="sc-pill-stroke text-white">强化</span>
                      <span className="inline-flex items-center gap-0.5">
                        <CoinIcon size={11} />
                        <span
                          className={`sc-pill-stroke ${
                            save.gold >= costGold ? 'text-amber-200' : 'text-rose-300'
                          }`}
                        >
                          {costGold}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-0.5">
                        <CrystalIcon size={11} />
                        <span
                          className={`sc-pill-stroke ${
                            save.crystals >= costCrystals
                              ? 'text-fuchsia-200'
                              : 'text-rose-300'
                          }`}
                        >
                          {costCrystals}
                        </span>
                      </span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid={`btn-pet-unlock-${petId}`}
                    onClick={() => handleUnlockOrUpgradePet(petId)}
                    className={`relative flex min-h-[34px] w-full cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 border-[#100c20] px-2 py-0.5 text-[11px] shadow-[0_2px_0_#090d1a] transition-transform after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] active:scale-95 ${
                      isFreeUnlock
                        ? 'bg-gradient-to-b from-[#4ade80] to-[#16a34a]'
                        : canGemUnlock
                          ? 'bg-gradient-to-b from-[#fde047] to-[#d97706]'
                          : 'bg-gradient-to-b from-[#475569] to-[#293446] opacity-85'
                    }`}
                  >
                    <span className="sc-pill-stroke text-white">解锁</span>
                    {isFreeUnlock ? (
                      <span className="sc-pill-stroke text-amber-100">免费领取!</span>
                    ) : (
                      <span className="inline-flex items-center gap-0.5">
                        <GemIcon size={12} />
                        <span className="sc-pill-stroke text-sky-100">
                          {meta.unlockGems}
                        </span>
                      </span>
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* ====================================================================
          BOTTOM CARD: 3x3 STAMPED VISUAL ARCANE TALENT STONE GRID (🌟 秘术石板)
         ==================================================================== */}
      <section className="sc-card flex shrink-0 flex-1 flex-col justify-between gap-1 p-1.5">
        <div className="flex items-center justify-between px-0.5">
          <div className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className="sc-emoji text-xs">🌟</span>
            <h2 className="sc-pill-stroke text-xs text-amber-200">秘术石板</h2>
          </div>
          <span className="sc-pill-stroke whitespace-nowrap rounded-full bg-purple-900/75 px-2 py-0.5 text-[10px] leading-none text-fuchsia-200">
            总感悟 Lv.{totalTalentLevels}
          </span>
        </div>

        <div className="grid flex-1 grid-cols-3 gap-1.5">
          {TALENT_META.map((meta) => {
            const lv = save.talents?.[meta.id] ?? 0;
            const isMax = lv >= meta.maxLevel;
            const { costGold, costCrystals } = getTalentUpgradeCost(meta, lv);
            const canAfford =
              !isMax && save.gold >= costGold && save.crystals >= costCrystals;
            const isBouncing = bouncingTalent === meta.id;
            const deltaText =
              lv > 0 ? meta.perLevelLabel(lv) : `每级${meta.perLevelLabel(1)}`;

            return (
              <button
                key={meta.id}
                type="button"
                data-testid={`talent-node-${meta.id}`}
                onClick={() => handleTalentTap(meta.id)}
                className={`relative flex cursor-pointer flex-col items-center justify-between gap-0.5 overflow-hidden rounded-2xl border-2 bg-gradient-to-b p-1.5 transition-transform duration-200 ${
                  isMax
                    ? 'border-[#ffe066] from-[#573d14] to-[#2c1d07]'
                    : lv > 0
                      ? 'border-[#a855f7]/80 from-[#2c2254] to-[#171230]'
                      : 'border-[#253052] from-[#1f2947] to-[#13192e]'
                } ${
                  isBouncing
                    ? 'scale-103 brightness-125'
                    : 'active:scale-95'
                }`}
              >
                {/* Top Row: Level Counter + Upgrade Pip */}
                <div className="flex w-full items-center justify-between">
                  <span className="sc-pill-stroke whitespace-nowrap rounded bg-black/45 px-1 py-0.5 text-[9px] leading-none text-slate-200">
                    Lv.{lv}/{meta.maxLevel}
                  </span>
                  {canAfford && (
                    <span className="animate-badge-pip flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[#120c22] bg-[#28d73c] text-[8px] font-black text-white">
                      ▲
                    </span>
                  )}
                </div>

                {/* Center Stamped Icon (<CoinIcon /> for fortune!) + Short Name */}
                <div className="flex flex-col items-center gap-0.5">
                  {meta.id === 'fortune' ? (
                    <CoinIcon size={18} />
                  ) : (
                    <span className="sc-emoji text-lg leading-none">{meta.icon}</span>
                  )}
                  <span className="sc-pill-stroke whitespace-nowrap text-[11px] leading-tight text-white">
                    {meta.name}
                  </span>
                </div>

                {/* Distinct Lv.0 Preview Slate Chip vs Lv.1+ Active Emerald Chip */}
                <span
                  className={`sc-pill-stroke whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[9px] leading-none ${
                    lv > 0
                      ? 'border-emerald-950 bg-gradient-to-b from-[#34d399] to-[#059669] text-white'
                      : 'border-amber-400/45 bg-[#12182d] text-amber-200'
                  }`}
                >
                  {deltaText}
                </span>

                {/* Single-Line Cost Bar (<CoinIcon /> / <CrystalIcon />) */}
                <div className="flex w-full items-center justify-center gap-1 whitespace-nowrap rounded-md bg-black/55 px-1 py-0.5 text-[9px] leading-none">
                  {isMax ? (
                    <span className="sc-pill-stroke text-amber-300">已满级</span>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-0.5">
                        <CoinIcon size={11} />
                        <span
                          className={`font-extrabold ${
                            save.gold >= costGold ? 'text-emerald-300' : 'text-slate-400'
                          }`}
                        >
                          {costGold}
                        </span>
                      </span>
                      {costCrystals > 0 && (
                        <span className="inline-flex items-center gap-0.5">
                          <CrystalIcon size={11} />
                          <span
                            className={`font-extrabold ${
                              save.crystals >= costCrystals
                                ? 'text-fuchsia-300'
                                : 'text-rose-400'
                            }`}
                          >
                            {costCrystals}
                          </span>
                        </span>
                      )}
                    </>
                  )}
                </div>

                {isBouncing && (
                  <span className="sc-pill-stroke pointer-events-none absolute top-1 right-1 z-20 whitespace-nowrap rounded-full border border-[#120c22] bg-emerald-600 px-1.5 py-0.5 text-[9px] leading-none text-white shadow">
                    +1级!
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};

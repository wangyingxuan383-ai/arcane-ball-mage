import React, { useEffect, useMemo, useRef, useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import { ALL_PET_IDS, PET_META, TALENT_META, type TalentMetaDef } from '../core/catalog';
import type {
  PetId,
  TalentBranchId,
  TalentKeystoneId,
  TalentNodeId,
} from '../core/contracts';
import {
  PET_EVOLUTION_META,
  TALENT_BRANCH_META,
  getPetEvolutionStageIndex,
} from '../core/mageArsenalCatalog';
import {
  getBranchTotalLevels,
  getPetUpgradeCost,
  getTalentUpgradeCost,
  useGameStore,
} from '../store/useGameStore';
import { CoinIcon, CrystalIcon, GemIcon } from './GameIcons';
import { renderEmojiSafeText } from './emojiText';

interface SheetToast {
  id: number;
  kind: 'crystal' | 'gold' | 'gem' | 'max' | 'keystone';
  message: string;
}

const BRANCH_SHORT_TITLE: Record<TalentBranchId, string> = {
  destruction: '毁灭系',
  trickery: '诡术系',
  guardian: '守护系',
};

const BRANCH_THEME_STYLES: Record<
  TalentBranchId,
  {
    headerClass: string;
    activeNodeClass: string;
    conduitLitClass: string;
    keystoneReadyClass: string;
    keystoneActiveClass: string;
  }
> = {
  destruction: {
    headerClass: 'border-orange-400/75 bg-gradient-to-b from-[#5c2110] to-[#321007] text-amber-200',
    activeNodeClass: 'border-orange-400/80 from-[#431d16] to-[#240e0b]',
    conduitLitClass: 'bg-gradient-to-b from-orange-400 to-amber-300 shadow-[0_0_6px_rgba(251,146,60,0.75)]',
    keystoneReadyClass:
      'border-[#ffe066] from-[#7c2d12] to-[#431407] shadow-[0_0_12px_rgba(249,115,22,0.45)]',
    keystoneActiveClass:
      'border-[#ffe066] from-[#9a3412] via-[#7c2d12] to-[#451a03] shadow-[0_0_14px_rgba(251,191,36,0.5)]',
  },
  trickery: {
    headerClass: 'border-sky-400/75 bg-gradient-to-b from-[#13385c] to-[#0b1f36] text-sky-200',
    activeNodeClass: 'border-sky-400/80 from-[#162f52] to-[#0d1b33]',
    conduitLitClass: 'bg-gradient-to-b from-sky-400 to-cyan-300 shadow-[0_0_6px_rgba(56,189,248,0.75)]',
    keystoneReadyClass:
      'border-[#ffe066] from-[#1e3a8a] to-[#0f172a] shadow-[0_0_12px_rgba(56,189,248,0.45)]',
    keystoneActiveClass:
      'border-[#ffe066] from-[#0369a1] via-[#1d4ed8] to-[#1e1b4b] shadow-[0_0_14px_rgba(56,189,248,0.5)]',
  },
  guardian: {
    headerClass: 'border-emerald-400/75 bg-gradient-to-b from-[#114a37] to-[#09291e] text-emerald-200',
    activeNodeClass: 'border-emerald-400/80 from-[#143d30] to-[#0b221b]',
    conduitLitClass: 'bg-gradient-to-b from-emerald-400 to-teal-300 shadow-[0_0_6px_rgba(52,211,153,0.75)]',
    keystoneReadyClass:
      'border-[#ffe066] from-[#065f46] to-[#064e3b] shadow-[0_0_12px_rgba(52,211,153,0.45)]',
    keystoneActiveClass:
      'border-[#ffe066] from-[#047857] via-[#065f46] to-[#022c22] shadow-[0_0_14px_rgba(52,211,153,0.5)]',
  },
};

export const TalentAndPetSheet: React.FC = () => {
  const save = useGameStore((s) => s.save);
  const selectPet = useGameStore((s) => s.selectPet);
  const unlockOrUpgradePet = useGameStore((s) => s.unlockOrUpgradePet);
  const upgradeTalent = useGameStore((s) => s.upgradeTalent);
  const unlockTalentKeystone = useGameStore((s) => s.unlockTalentKeystone);
  const openQuickInspect = useGameStore((s) => s.openQuickInspect);

  const [bouncingPet, setBouncingPet] = useState<PetId | null>(null);
  const [bouncingTalent, setBouncingTalent] = useState<TalentNodeId | null>(null);
  const [bouncingKeystone, setBouncingKeystone] = useState<TalentKeystoneId | null>(null);
  const [lackToast, setLackToast] = useState<SheetToast | null>(null);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const id of timers) {
        window.clearTimeout(id);
      }
    };
  }, []);

  const talentMetaMap = useMemo(() => {
    const map = new Map<TalentNodeId, TalentMetaDef>();
    for (const t of TALENT_META) {
      map.set(t.id, t);
    }
    return map;
  }, []);

  const showToast = (kind: SheetToast['kind'], message: string) => {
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

  const triggerKeystoneBounce = (ksId: TalentKeystoneId) => {
    setBouncingKeystone(ksId);
    const tid = window.setTimeout(() => {
      setBouncingKeystone((prev) => (prev === ksId ? null : prev));
    }, 450);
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
    const evoMeta = PET_EVOLUTION_META[petId];
    const curLv = save.unlockedPets?.[petId] ?? 0;

    if (curLv <= 0) {
      const gemCost = save.unlockedChapter >= meta.unlockChapter ? 0 : meta.unlockGems;
      if (save.gems < gemCost) {
        soundDirector.playButtonDown();
        showToast(
          'gem',
          `秘术宝石不足：通关第${meta.unlockChapter}章免费领，或点亮百科领宝石`,
        );
        return;
      }
    } else {
      const { costGold, costCrystals } = getPetUpgradeCost(curLv);
      if (save.crystals < costCrystals) {
        soundDirector.playButtonDown();
        showToast('crystal', '秘术晶石不足：可通过熔炼闲置装备或通关获取');
        return;
      }
      if (save.gold < costGold) {
        soundDirector.playButtonDown();
        showToast('gold', '金币不足：可通过熔炼闲置装备或挑战秘境获取');
        return;
      }
    }

    const prevStage = curLv > 0 ? getPetEvolutionStageIndex(curLv) : 0;
    const res = unlockOrUpgradePet(petId);
    if (!res.ok) {
      soundDirector.playButtonDown();
      return;
    }
    const nextStage = getPetEvolutionStageIndex(res.newLevel);
    if (res.action === 'unlocked') {
      soundDirector.playStarStamp(3);
      showToast('keystone', `契约成功：${evoMeta.stageNames[0]}已入列助战！`);
    } else if (nextStage > prevStage) {
      soundDirector.playStarStamp(3);
      showToast('keystone', `魔宠进化突破：【${evoMeta.stageNames[nextStage]}】觉醒！`);
    } else {
      soundDirector.playCoinZipper();
    }
    triggerPetBounce(petId);
  };

  const handleTalentTap = (nodeId: TalentNodeId) => {
    soundDirector.unlock();
    const meta = talentMetaMap.get(nodeId);
    const curLv = save.talents?.[nodeId] ?? 0;

    if (meta) {
      if (curLv >= meta.maxLevel) {
        soundDirector.playButtonDown();
        showToast('max', `「${meta.name}」已臻至满级感悟！`);
        return;
      }
      const { costGold, costCrystals } = getTalentUpgradeCost(meta, curLv);
      if (costCrystals > 0 && save.crystals < costCrystals) {
        soundDirector.playButtonDown();
        showToast('crystal', '秘术晶石不足：可通过熔炼闲置装备或通关获取');
        return;
      }
      if (save.gold < costGold) {
        soundDirector.playButtonDown();
        showToast('gold', '金币不足：可通过熔炼闲置装备或挑战秘境获取');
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

  const handleUnlockKeystone = (keystoneId: TalentKeystoneId) => {
    soundDirector.unlock();
    const branch = TALENT_BRANCH_META.find((b) => b.keystoneId === keystoneId);
    if (!branch) return;

    const branchLv = getBranchTotalLevels(save, branch.nodeIds);
    if (branchLv < branch.unlockTotalLevels) {
      soundDirector.playButtonDown();
      showToast(
        'max',
        `需${BRANCH_SHORT_TITLE[branch.id]}合计达 Lv.${branch.unlockTotalLevels}（当前 Lv.${branchLv}）`,
      );
      return;
    }
    if (save.crystals < branch.unlockCrystals) {
      soundDirector.playButtonDown();
      showToast('crystal', `秘术晶石不足：觉醒基石需 ${branch.unlockCrystals} 颗晶石`);
      return;
    }

    const res = unlockTalentKeystone(keystoneId);
    if (!res.ok) {
      soundDirector.playButtonDown();
      showToast('max', res.label);
      return;
    }
    soundDirector.playStarStamp(3);
    triggerKeystoneBounce(keystoneId);
    showToast('keystone', res.label);
  };

  const totalTalentLevels = Object.values(save.talents ?? {}).reduce(
    (sum, lv) => sum + (typeof lv === 'number' ? lv : 0),
    0,
  );
  const unlockedKeystones = save.unlockedKeystones ?? [];
  const activePetLv = Math.max(1, save.unlockedPets?.[save.activePetId] ?? 1);
  const activePetEvoName =
    PET_EVOLUTION_META[save.activePetId]?.stageNames[
      getPetEvolutionStageIndex(activePetLv)
    ] ?? PET_META[save.activePetId]?.name ?? '冰晶幼龙';

  return (
    <div
      data-testid="talent-pet-sheet"
      className="relative flex h-full min-h-0 w-full flex-col gap-1.5 overflow-y-auto pb-1 pr-0.5"
    >
      {/* Top Non-Blocking Light Toast for Insufficient Resources or Evolution / Keystone Milestones */}
      {lackToast && (
        <div
          key={lackToast.id}
          className="pointer-events-none fixed inset-x-4 top-[calc(var(--safe-inset-top)+54px)] z-50 flex justify-center"
        >
          <div
            data-testid="resource-lack-toast"
            className={`animate-merge-pop flex max-w-[388px] items-center justify-center gap-1.5 rounded-2xl border-2 px-3 py-1.5 text-center text-xs leading-snug shadow-[0_8px_22px_rgba(0,0,0,0.85)] ${
              lackToast.kind === 'keystone'
                ? 'border-[#ffe066] bg-gradient-to-r from-[#581c87] via-[#9333ea] to-[#b45309]'
                : lackToast.kind === 'crystal'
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
              <span className="sc-emoji shrink-0 text-xs">✨</span>
            )}
            <span className="sc-pill-stroke text-white">
              {renderEmojiSafeText(lackToast.message)}
            </span>
          </div>
        </div>
      )}

      {/* ====================================================================
          TOP CARD: 4 ELEMENTAL COMPANION PETS WITH 3-STAGE EVOLUTION (🐾 随身魔宠)
         ==================================================================== */}
      <section className="sc-card flex shrink-0 flex-col gap-1 p-1.5">
        <div className="flex items-center justify-between gap-1 px-0.5">
          <div className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className="sc-emoji text-xs">🦊</span>
            <h2 className="sc-pill-stroke text-xs text-amber-200">
              三阶进化魔宠
            </h2>
          </div>
          <span className="sc-pill-stroke truncate whitespace-nowrap rounded-full bg-black/45 px-2 py-0.5 text-[10px] leading-none text-sky-200">
            出战：{activePetEvoName}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {ALL_PET_IDS.map((petId) => {
            const meta = PET_META[petId];
            const evoMeta = PET_EVOLUTION_META[petId];
            const lv = save.unlockedPets?.[petId] ?? 0;
            const isUnlocked = lv >= 1;
            const stageIdx = getPetEvolutionStageIndex(Math.max(1, lv));
            const isActive = isUnlocked && save.activePetId === petId;
            const isFreeUnlock = !isUnlocked && save.unlockedChapter >= meta.unlockChapter;
            const canGemUnlock = !isUnlocked && save.gems >= meta.unlockGems;
            const { costGold, costCrystals } = getPetUpgradeCost(Math.max(1, lv));
            const canUpgrade =
              isUnlocked && save.gold >= costGold && save.crystals >= costCrystals;
            const isBouncing = bouncingPet === petId;

            const displayTitle = isUnlocked ? evoMeta.stageNames[stageIdx] : meta.name;
            const stageBadge =
              stageIdx === 2
                ? { emoji: '👑', text: '圣兽 Lv.10' }
                : stageIdx === 1
                  ? { emoji: '⚡', text: '觉醒 Lv.5' }
                  : { emoji: '🌱', text: '初生' };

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
                } ${isBouncing ? 'scale-104 brightness-120' : ''}`}
              >
                {/* Pet Sprite + Evolution Stage Title + [?] Quick Inspect (>=44x44px hit target) */}
                <div className="flex items-center gap-1.5">
                  <div
                    className={`relative flex h-9.5 w-9.5 shrink-0 items-center justify-center rounded-xl border bg-[#0d1326]/90 p-0.5 ${
                      isUnlocked && stageIdx === 2
                        ? 'border-amber-300 ring-1 ring-amber-400/60'
                        : isUnlocked && stageIdx === 1
                          ? 'border-purple-400/80'
                          : 'border-black/70'
                    }`}
                  >
                    <img
                      src={meta.spritePath}
                      alt={displayTitle}
                      className={`h-8.5 w-8.5 object-contain drop-shadow-[0_3px_4px_rgba(0,0,0,0.75)] ${
                        isActive ? 'animate-mage-breathe' : ''
                      } ${!isUnlocked ? 'grayscale-40' : ''}`}
                    />
                    {isUnlocked && (
                      <span className="sc-pill-stroke absolute -bottom-1 rounded bg-black/85 px-1 text-[8px] leading-none text-amber-200">
                        Lv.{lv}
                      </span>
                    )}
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="sc-pill-stroke truncate whitespace-nowrap text-[11px] leading-tight text-white">
                        {displayTitle}
                      </span>

                      {/* [?] Quick Inspect Button (>=44×44px transparent hit area) */}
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

                    <div className="flex flex-wrap items-center gap-1">
                      {isUnlocked ? (
                        <>
                          <span
                            data-testid={`pet-evo-stage-${petId}`}
                            className={`sc-pill-stroke inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[8.5px] leading-none ${
                              stageIdx === 2
                                ? 'border-amber-300 bg-gradient-to-r from-[#b45309] to-[#dc2626] text-amber-100'
                                : stageIdx === 1
                                  ? 'border-purple-300/80 bg-purple-800/90 text-purple-100'
                                  : 'border-sky-400/50 bg-sky-950/90 text-sky-200'
                            }`}
                          >
                            <span className="sc-emoji">{stageBadge.emoji}</span>
                            <span>{stageBadge.text}</span>
                          </span>
                          {isActive && (
                            <span className="sc-pill-stroke whitespace-nowrap rounded-full border border-[#120c22] bg-emerald-600 px-1.5 py-0.5 text-[8.5px] leading-none text-white">
                              出战中
                            </span>
                          )}
                        </>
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

                {/* Passive Chip + Concise Evolution Milestone Perk (Zero Horizontal Overflow!) */}
                <div className="flex flex-col gap-0.5">
                  <span
                    data-testid={`pet-passive-chip-${petId}`}
                    className="sc-pill-stroke w-full truncate whitespace-nowrap rounded-md border border-emerald-400/35 bg-black/45 px-1.5 py-0.5 text-[9px] leading-tight text-emerald-300"
                  >
                    {renderEmojiSafeText(`${meta.passiveChip} · 每级+5%`)}
                  </span>
                  <span
                    data-testid={`pet-growth-chip-${petId}`}
                    className={`min-h-[23px] w-full rounded-md border px-1.5 py-0.5 text-[8.5px] leading-[1.2] font-bold ${
                      isUnlocked && stageIdx === 2
                        ? 'border-amber-400/60 bg-[#2a1a08]/90 text-amber-200'
                        : 'border-cyan-400/30 bg-[#0e162e]/95 text-sky-200'
                    }`}
                  >
                    {!isUnlocked ? (
                      renderEmojiSafeText(evoMeta.stagePerks[0])
                    ) : stageIdx === 0 ? (
                      <>
                        <span className="sc-emoji">⚡</span>{' '}
                        {renderEmojiSafeText(evoMeta.stagePerks[1])}
                      </>
                    ) : stageIdx === 1 ? (
                      <>
                        <span className="sc-emoji">⚡</span>{' '}
                        {renderEmojiSafeText(evoMeta.stagePerks[2])}
                      </>
                    ) : (
                      <>
                        <span className="sc-emoji">✨</span>{' '}
                        {renderEmojiSafeText(evoMeta.stagePerks[2])}
                      </>
                    )}
                  </span>
                </div>

                {/* 1-Tap Action Row: [出战] / [强化] / [解锁] (>=44px Touch Targets) */}
                {isUnlocked ? (
                  <div className="flex items-center gap-1">
                    {!isActive && (
                      <button
                        type="button"
                        data-testid={`btn-pet-select-${petId}`}
                        onClick={() => handleSelectPet(petId)}
                        className="sc-pill-stroke relative flex min-h-[36px] min-w-[46px] shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-xl border-2 border-[#100c20] bg-gradient-to-b from-[#38bdf8] to-[#0284c7] px-2 py-0.5 text-[10.5px] text-white shadow-[0_2px_0_#082f49] after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] active:scale-95"
                      >
                        出战
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid={`btn-pet-upgrade-${petId}`}
                      onClick={() => handleUnlockOrUpgradePet(petId)}
                      className={`relative flex min-h-[36px] flex-1 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 border-[#100c20] px-1.5 py-0.5 text-[10px] shadow-[0_2px_0_#090d1a] transition-transform after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] active:scale-95 ${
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
                    className={`relative flex min-h-[36px] w-full cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 border-[#100c20] px-2 py-0.5 text-[10.5px] shadow-[0_2px_0_#090d1a] transition-transform after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] active:scale-95 ${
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
          BOTTOM CARD: 3-BRANCH CONNECTED ARCANE TALENT TREE & ULTIMATE KEYSTONES
         ==================================================================== */}
      <section className="sc-card flex shrink-0 flex-col gap-1.5 p-1.5">
        <div className="flex items-center justify-between gap-1 px-0.5">
          <div className="inline-flex items-center gap-1 whitespace-nowrap">
            <span className="sc-emoji text-xs">🌟</span>
            <h2 className="sc-pill-stroke text-xs text-amber-200">
              三系秘术石板 · 法则基石
            </h2>
          </div>
          <div className="flex items-center gap-1 whitespace-nowrap">
            <span className="sc-pill-stroke rounded-full bg-purple-900/75 px-2 py-0.5 text-[9.5px] leading-none text-fuchsia-200">
              总感悟 Lv.{totalTalentLevels}
            </span>
            <span className="sc-pill-stroke rounded-full bg-amber-900/80 px-2 py-0.5 text-[9.5px] leading-none text-amber-200">
              基石 {unlockedKeystones.length}/3
            </span>
          </div>
        </div>

        {/* 3 Vertical Connected Arcane Branch Columns */}
        <div className="grid grid-cols-3 gap-1.5">
          {TALENT_BRANCH_META.map((branch) => {
            const theme = BRANCH_THEME_STYLES[branch.id];
            const branchLv = getBranchTotalLevels(save, branch.nodeIds);
            const isKeystoneUnlocked = unlockedKeystones.includes(branch.keystoneId);
            const meetsLevelReq = branchLv >= branch.unlockTotalLevels;
            const canUnlockKeystone =
              !isKeystoneUnlocked &&
              meetsLevelReq &&
              save.crystals >= branch.unlockCrystals;
            const isKeystoneBouncing = bouncingKeystone === branch.keystoneId;

            return (
              <div
                key={branch.id}
                data-testid={`talent-branch-${branch.id}`}
                className="flex min-w-0 flex-col items-center"
              >
                {/* Branch Column Header */}
                <div
                  className={`mb-1 flex w-full items-center justify-between gap-0.5 whitespace-nowrap rounded-xl border px-1.5 py-1 ${theme.headerClass}`}
                >
                  <span className="inline-flex items-center gap-0.5 text-[10.5px] leading-none">
                    <span className="sc-emoji text-[10.5px]">{branch.icon}</span>
                    <span className="sc-pill-stroke">{BRANCH_SHORT_TITLE[branch.id]}</span>
                  </span>
                  <span className="sc-pill-stroke rounded bg-black/45 px-1 py-0.5 text-[8.5px] leading-none text-white">
                    Lv.{branchLv}
                  </span>
                </div>

                {/* 3 Vertically Connected Talent Slates */}
                {branch.nodeIds.map((nodeId, idx) => {
                  const meta = talentMetaMap.get(nodeId);
                  if (!meta) return null;
                  const lv = save.talents?.[meta.id] ?? 0;
                  const isMax = lv >= meta.maxLevel;
                  const { costGold, costCrystals } = getTalentUpgradeCost(meta, lv);
                  const canAfford =
                    !isMax && save.gold >= costGold && save.crystals >= costCrystals;
                  const isBouncing = bouncingTalent === meta.id;
                  const deltaText =
                    lv > 0 ? meta.perLevelLabel(lv) : `每级${meta.perLevelLabel(1)}`;
                  const nextNodeId = branch.nodeIds[idx + 1];
                  const nextNodeLv = nextNodeId ? (save.talents?.[nextNodeId] ?? 0) : 0;
                  const conduitLit = lv > 0 && (idx === 2 ? meetsLevelReq : nextNodeLv > 0 || lv >= 2);

                  return (
                    <React.Fragment key={meta.id}>
                      <button
                        type="button"
                        data-testid={`talent-node-${meta.id}`}
                        onClick={() => handleTalentTap(meta.id)}
                        className={`relative flex w-full cursor-pointer flex-col items-center justify-between gap-1 overflow-hidden rounded-2xl border-2 bg-gradient-to-b p-1.5 transition-transform duration-200 ${
                          isMax
                            ? 'border-[#ffe066] from-[#573d14] to-[#2c1d07]'
                            : lv > 0
                              ? theme.activeNodeClass
                              : 'border-[#253052] from-[#1f2947] to-[#13192e]'
                        } ${
                          isBouncing ? 'scale-103 brightness-125' : 'active:scale-95'
                        }`}
                      >
                        {/* Top Row: Level Counter + Upgrade Pip */}
                        <div className="flex w-full items-center justify-between">
                          <span className="sc-pill-stroke whitespace-nowrap rounded bg-black/45 px-1 py-0.5 text-[8.5px] leading-none text-slate-200">
                            Lv.{lv}/{meta.maxLevel}
                          </span>
                          {canAfford && (
                            <span className="animate-badge-pip flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[#120c22] bg-[#28d73c] text-[8px] font-black text-white">
                              ▲
                            </span>
                          )}
                        </div>

                        {/* Compact Horizontal Icon + Name */}
                        <div className="inline-flex max-w-full items-center justify-center gap-1 whitespace-nowrap">
                          {meta.id === 'fortune' ? (
                            <CoinIcon size={14} />
                          ) : (
                            <span className="sc-emoji text-sm leading-none">{meta.icon}</span>
                          )}
                          <span className="sc-pill-stroke truncate text-[10.5px] leading-tight text-white">
                            {meta.name}
                          </span>
                        </div>

                        {/* Lv.0 Preview Chip vs Lv.1+ Active Emerald Chip */}
                        <span
                          className={`sc-pill-stroke max-w-full truncate whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[8.5px] leading-none ${
                            lv > 0
                              ? 'border-emerald-950 bg-gradient-to-b from-[#34d399] to-[#059669] text-white'
                              : 'border-amber-400/45 bg-[#12182d] text-amber-200'
                          }`}
                        >
                          {deltaText}
                        </span>

                        {/* Single-Line Cost Bar (<CoinIcon /> / <CrystalIcon />) */}
                        <div className="flex w-full items-center justify-center gap-1 whitespace-nowrap rounded-md bg-black/55 px-1 py-0.5 text-[8.5px] leading-none">
                          {isMax ? (
                            <span className="sc-pill-stroke text-amber-300">已满级</span>
                          ) : (
                            <>
                              <span className="inline-flex items-center gap-0.5">
                                <CoinIcon size={10} />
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
                                  <CrystalIcon size={10} />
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
                          <span className="sc-pill-stroke pointer-events-none absolute top-1 right-1 z-20 whitespace-nowrap rounded-full border border-[#120c22] bg-emerald-600 px-1 py-0.5 text-[8.5px] leading-none text-white shadow">
                            +1级!
                          </span>
                        )}
                      </button>

                      {/* Vertical Arcane Conduit Line */}
                      <div
                        aria-hidden="true"
                        className={`w-[3px] rounded-full transition-colors duration-300 ${
                          idx === 2 ? 'h-2.5' : 'h-1.5'
                        } ${conduitLit ? theme.conduitLitClass : 'bg-[#1c2642]'}`}
                      />
                    </React.Fragment>
                  );
                })}

                {/* Ultimate Branch Keystone Card */}
                <div
                  data-testid={`keystone-card-${branch.keystoneId}`}
                  className={`relative flex w-full flex-col justify-between gap-1 rounded-2xl border-2 bg-gradient-to-b p-1.5 transition-transform duration-200 ${
                    isKeystoneUnlocked
                      ? theme.keystoneActiveClass
                      : canUnlockKeystone
                        ? theme.keystoneReadyClass
                        : 'border-[#253052] from-[#19213a] to-[#0f1426]'
                  } ${isKeystoneBouncing ? 'scale-105 brightness-125' : ''}`}
                >
                  {/* Top Row: Branch Level Progress + [?] Quick Inspect (>=44x44px hit box) */}
                  <div className="flex items-center justify-between gap-0.5">
                    <span
                      className={`sc-pill-stroke whitespace-nowrap rounded-full px-1.5 py-0.5 text-[8.5px] leading-none ${
                        isKeystoneUnlocked || meetsLevelReq
                          ? 'bg-emerald-600 text-white'
                          : 'bg-black/55 text-slate-300'
                      }`}
                    >
                      {isKeystoneUnlocked
                        ? '法则觉醒'
                        : `感悟 ${branchLv}/${branch.unlockTotalLevels}`}
                    </span>

                    <button
                      type="button"
                      data-testid={`btn-keystone-inspect-${branch.keystoneId}`}
                      aria-label={`查看${branch.keystoneName}基石详情`}
                      onClick={(e) => {
                        e.stopPropagation();
                        soundDirector.unlock();
                        soundDirector.playButtonUp();
                        openQuickInspect(`keystone:${branch.keystoneId}`);
                      }}
                      className="sc-pill-stroke relative flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#120c22] bg-gradient-to-b from-[#6d28d9] to-[#4c1d95] text-[10px] leading-none text-amber-200 shadow after:absolute after:-inset-2.5 after:content-[''] active:scale-90"
                    >
                      ?
                    </button>
                  </div>

                  {/* Keystone Icon + Name + Full Unclamped Perk */}
                  <div className="flex flex-col items-center gap-0.5 text-center">
                    <div className="inline-flex max-w-full items-center justify-center gap-0.5 whitespace-nowrap">
                      <span className="sc-emoji text-xs leading-none">{branch.keystoneIcon}</span>
                      <span className="sc-pill-stroke truncate text-[10.5px] leading-tight text-amber-200">
                        {branch.keystoneName}
                      </span>
                    </div>
                    <p className="text-[8.5px] leading-[1.25] font-bold text-slate-200/95">
                      {renderEmojiSafeText(branch.keystoneDesc)}
                    </p>
                  </div>

                  {/* 1-Tap Awaken Button (`🔮8 觉醒`) or Glowing `✨已激活` Badge */}
                  {isKeystoneUnlocked ? (
                    <div
                      data-testid={`keystone-active-badge-${branch.keystoneId}`}
                      className="sc-pill-stroke flex min-h-[36px] w-full items-center justify-center gap-0.5 whitespace-nowrap rounded-xl border border-[#ffe066] bg-gradient-to-r from-[#059669] via-[#10b981] to-[#047857] px-1.5 py-0.5 text-[10px] text-amber-100 shadow-[0_0_8px_rgba(16,185,129,0.5)]"
                    >
                      <span className="sc-emoji text-[10px]">✨</span>
                      <span>已激活</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid={`btn-unlock-keystone-${branch.keystoneId}`}
                      onClick={() => handleUnlockKeystone(branch.keystoneId)}
                      className={`relative flex min-h-[36px] w-full cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-xl border-2 border-[#100c20] px-1.5 py-0.5 text-[10px] shadow-[0_2px_0_#090d1a] transition-transform after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] active:scale-95 ${
                        canUnlockKeystone
                          ? 'bg-gradient-to-b from-[#c084fc] via-[#9333ea] to-[#6b21a8] ring-1 ring-[#ffe066]'
                          : 'bg-gradient-to-b from-[#475569] to-[#293446] opacity-85'
                      }`}
                    >
                      <CrystalIcon size={11} />
                      <span
                        className={`sc-pill-stroke ${
                          save.crystals >= branch.unlockCrystals
                            ? 'text-amber-100'
                            : 'text-rose-300'
                        }`}
                      >
                        {branch.unlockCrystals} 觉醒
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

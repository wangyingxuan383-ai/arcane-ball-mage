import React, { useEffect, useMemo, useRef, useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import {
  GEAR_META,
  TIER_META,
  computeHeroTotalStats,
  computePieceStat,
} from '../core/catalog';
import {
  MAX_INVENTORY_CAPACITY,
  type GearItemData,
  type GearSlotId,
  type GearTier,
} from '../core/contracts';
import {
  ALL_GEAR_SLOTS,
  CHEST_GEM_COST,
  countMergeableTriplets,
  getBatchSmeltableItems,
  getGearSmeltReward,
  getGearUpgradeCost,
  useGameStore,
} from '../store/useGameStore';
import { CodexBookIcon, CoinIcon, CrystalIcon, GemIcon } from './GameIcons';
import { JuicyButton } from './JuicyButton';

const LEFT_SLOTS: readonly GearSlotId[] = ['staff', 'bracer', 'ring'];
const RIGHT_SLOTS: readonly GearSlotId[] = ['crown', 'robe', 'boots'];

const SLOT_AWAKEN_SHORT: Record<GearSlotId, { emoji: string; label: string }> = {
  staff: { emoji: '⚡', label: '开局闪电球' },
  robe: { emoji: '💚', label: '过波回血6%' },
  ring: { emoji: '💥', label: '暴击+10%' },
  crown: { emoji: '❄️', label: '开局70%能量' },
  bracer: { emoji: '🔀', label: '墙反伤+20%' },
  boots: { emoji: '🔮', label: '开局魔球+1' },
};

const TIER_CARD_STYLES: Record<
  GearTier,
  { border: string; bg: string; badgeBg: string; rayColor: string }
> = {
  1: {
    border: 'border-[#2ad862] shadow-[0_3px_0_#0e5825,inset_0_1px_0_rgba(255,255,255,0.35)]',
    bg: 'from-[#1f4d33] to-[#122b1e]',
    badgeBg: 'bg-[#199e44]',
    rayColor: 'rgba(74, 222, 128, 0.34)',
  },
  2: {
    border: 'border-[#3ca6ff] shadow-[0_3px_0_#0d3f7a,inset_0_1px_0_rgba(255,255,255,0.4)]',
    bg: 'from-[#1d3e6e] to-[#112442]',
    badgeBg: 'bg-[#1b74d8]',
    rayColor: 'rgba(56, 189, 248, 0.38)',
  },
  3: {
    border: 'border-[#bc63ff] shadow-[0_3px_0_#4a1478,inset_0_1px_0_rgba(255,255,255,0.42)]',
    bg: 'from-[#42206e] to-[#23103d]',
    badgeBg: 'bg-[#862be2]',
    rayColor: 'rgba(192, 132, 252, 0.42)',
  },
  4: {
    border: 'border-[#ffbe18] shadow-[0_3px_0_#7c4600,inset_0_1px_0_rgba(255,255,255,0.5)]',
    bg: 'from-[#6b4612] to-[#382207]',
    badgeBg: 'bg-[#d97706]',
    rayColor: 'rgba(250, 204, 21, 0.45)',
  },
  5: {
    border: 'border-[#ff4d4f] shadow-[0_3px_0_#610b10,inset_0_1px_0_rgba(255,255,255,0.52)]',
    bg: 'from-[#7a161d] to-[#3b090e]',
    badgeBg: 'bg-[#dc2626]',
    rayColor: 'rgba(248, 113, 113, 0.48)',
  },
};

type ChestStage = 'idle' | 'drop' | 'rattle' | 'implode' | 'reveal';

interface VaultToast {
  id: number;
  tone: 'emerald' | 'amber' | 'rose' | 'purple';
  icon: string;
  text: string;
  goldGain?: number;
  crystalGain?: number;
}

function computeMultiStepUpgradePreview(
  item: GearItemData,
  goldAvailable: number,
  maxSteps: number,
): { steps: number; totalCost: number; targetLevel: number } {
  let simPiece = { ...item };
  let goldLeft = goldAvailable;
  let totalCost = 0;
  let steps = 0;

  for (let i = 0; i < maxSteps; i += 1) {
    const stepCost = getGearUpgradeCost(simPiece);
    if (goldLeft < stepCost) break;
    goldLeft -= stepCost;
    totalCost += stepCost;
    simPiece = { ...simPiece, level: simPiece.level + 1 };
    steps += 1;
  }

  if (steps === 0) {
    // Fallback preview of full 5-step cost when player cannot afford even +1
    let rawCost = 0;
    let p = { ...item };
    for (let i = 0; i < maxSteps; i += 1) {
      rawCost += getGearUpgradeCost(p);
      p = { ...p, level: p.level + 1 };
    }
    return { steps: maxSteps, totalCost: rawCost, targetLevel: item.level + maxSteps };
  }

  return { steps, totalCost, targetLevel: simPiece.level };
}

// ============================================================================
// SUB-MODAL 1: 已穿戴槽位详情与强化面板 (<GearDetailModal />)
// ============================================================================
interface GearDetailModalProps {
  slot: GearSlotId;
  item: GearItemData;
  gold: number;
  onClose: () => void;
  onOpenCodexInspect: (slot: GearSlotId) => void;
  onUpgrade: (slot: GearSlotId, steps: 1 | 5) => void;
  upgradeFlashText: string | null;
}

const GearDetailModal: React.FC<GearDetailModalProps> = ({
  slot,
  item,
  gold,
  onClose,
  onOpenCodexInspect,
  onUpgrade,
  upgradeFlashText,
}) => {
  const meta = GEAR_META[slot];
  const tierMeta = TIER_META[item.tier];
  const tierStyle = TIER_CARD_STYLES[item.tier];
  const curStat = computePieceStat(item);
  const nextStat = computePieceStat({ ...item, level: item.level + 1 });
  const statLabel = meta.statType === 'atk' ? '攻击力' : '生命上限';

  const cost1 = getGearUpgradeCost(item);
  const canAfford1 = gold >= cost1;
  const multi5 = computeMultiStepUpgradePreview(item, gold, 5);
  const fiveStepGain =
    computePieceStat({ ...item, level: multi5.targetLevel }) - curStat;
  const isEpicAwakened = item.tier >= 3;

  return (
    <div
      data-testid="modal-gear-detail"
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#060914]/86 px-3.5 pt-[max(calc(var(--safe-inset-top)+12px),44px)] pb-[max(var(--safe-inset-bottom),16px)] backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-merge-pop sc-card relative flex w-full max-w-[368px] flex-col gap-3 p-4"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              style={{ backgroundColor: tierMeta.colorHex }}
              className="sc-pill-stroke shrink-0 whitespace-nowrap rounded-full border-2 border-[#120c22] px-2.5 py-0.5 text-xs text-white"
            >
              {tierMeta.name}品阶
            </span>
            <h3 className="sc-title-stroke truncate whitespace-nowrap text-lg text-amber-200">
              {meta.name}
            </h3>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              data-testid="btn-gear-codex"
              onClick={() => onOpenCodexInspect(slot)}
              className="flex min-h-[44px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-xl border-2 border-[#120c22] bg-gradient-to-b from-[#6d28d9] to-[#4c1d95] px-2.5 py-1.5 text-xs shadow-[0_3px_0_#2e1065] transition-transform active:scale-95"
            >
              <CodexBookIcon size={16} />
              <span className="sc-pill-stroke text-amber-100">百科图鉴</span>
            </button>

            <JuicyButton
              data-testid="btn-close-gear-detail"
              variant="crimson"
              size="icon"
              aria-label="关闭装备详情"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px]"
            >
              ✕
            </JuicyButton>
          </div>
        </div>

        {/* Gear Showcase Card + Level & Stat Growth */}
        <div className="relative flex items-center gap-3.5 rounded-2xl border-2 border-[#11162b] bg-[#10162b]/90 p-3">
          <div
            className={`relative flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border-[2.5px] bg-gradient-to-b p-2 ${tierStyle.bg} ${tierStyle.border}`}
          >
            <img
              src={meta.iconPath}
              alt={meta.name}
              className="h-15 w-15 object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.75)]"
            />
            <span className="sc-pill-stroke absolute -bottom-2 whitespace-nowrap rounded-full border border-[#120c22] bg-[#0b1021] px-2 py-0.5 text-[10px] text-amber-300">
              Lv.{item.level}
            </span>
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex items-center justify-between gap-1 whitespace-nowrap">
              <span className="text-xs font-bold text-slate-300">当前主属性</span>
              <span className="sc-pill-stroke rounded-full border border-emerald-950 bg-emerald-600 px-2.5 py-0.5 text-xs text-white">
                +{curStat} {statLabel}
              </span>
            </div>

            <div className="flex items-center justify-between gap-1 whitespace-nowrap">
              <span className="text-xs font-bold text-slate-400">下级预览 (Lv.{item.level + 1})</span>
              <span className="sc-pill-stroke text-xs text-emerald-300">
                +{nextStat} (▲+{nextStat - curStat})
              </span>
            </div>

            <div className="flex items-center justify-between gap-1 whitespace-nowrap">
              <span className="text-[11px] font-bold text-slate-400">持有金币</span>
              <span className="inline-flex items-center gap-1 text-xs">
                <CoinIcon size={13} />
                <span className="sc-pill-stroke text-amber-300">{gold.toLocaleString()}</span>
              </span>
            </div>
          </div>

          {upgradeFlashText && (
            <span className="animate-merge-pop sc-pill-stroke pointer-events-none absolute -top-3 right-3 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-gradient-to-b from-[#4ade80] to-[#16a34a] px-3 py-0.5 text-xs text-white shadow-lg">
              {upgradeFlashText}
            </span>
          )}
        </div>

        {/* Epic Tier >= 3 Exclusive Awakening Affix Banner */}
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border-2 px-3 py-2.5 ${
            isEpicAwakened
              ? 'border-[#ffe066] bg-gradient-to-r from-[#581c87] via-[#7e22ce] to-[#b45309] shadow-[0_3px_12px_rgba(168,85,247,0.4)]'
              : 'border-[#222c4a] bg-[#131a30]/90'
          }`}
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="sc-emoji text-base">{isEpicAwakened ? '⚡' : '🔒'}</span>
            <span
              className={`sc-pill-stroke truncate whitespace-nowrap text-xs ${
                isEpicAwakened ? 'text-amber-200' : 'text-slate-300'
              }`}
            >
              {meta.epicAwakenChip}
            </span>
          </div>
          <span
            className={`sc-pill-stroke shrink-0 whitespace-nowrap rounded-full border border-[#120c22] px-2 py-0.5 text-[10px] ${
              isEpicAwakened
                ? 'bg-amber-400 text-white'
                : 'bg-slate-700 text-slate-300'
            }`}
          >
            {isEpicAwakened ? '已觉醒激活' : '升至紫阶解锁'}
          </span>
        </div>

        {/* Bottom Upgrade Action Buttons: [+1级] & [连升5级] */}
        <div className="grid grid-cols-2 gap-2.5 pt-0.5">
          <JuicyButton
            data-testid="btn-gear-upgrade-1"
            variant={canAfford1 ? 'green' : 'slate'}
            size="md"
            onClick={() => onUpgrade(slot, 1)}
            className="w-full"
            faceClassName="px-2 py-2 whitespace-nowrap"
            labelClassName="flex-col gap-0.5 text-xs whitespace-nowrap"
          >
            <span className="inline-flex items-center gap-1">
              <span className="sc-emoji text-xs">⬆️</span>
              <span>强化 +1级</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[11px]">
              <CoinIcon size={12} />
              <span className={canAfford1 ? 'text-amber-200' : 'text-rose-300'}>
                {cost1}
              </span>
            </span>
          </JuicyButton>

          <JuicyButton
            data-testid="btn-gear-upgrade-5"
            variant={canAfford1 ? 'gold' : 'slate'}
            size="md"
            onClick={() => onUpgrade(slot, 5)}
            className="w-full"
            faceClassName="px-2 py-2 whitespace-nowrap"
            labelClassName="flex-col gap-0.5 text-xs whitespace-nowrap"
          >
            <span className="inline-flex items-center gap-1">
              <span className="sc-emoji text-xs">⚡</span>
              <span>
                连升 5级{canAfford1 && multi5.steps < 5 ? ` (可升${multi5.steps}级)` : ''}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[11px]">
              <CoinIcon size={12} />
              <span className={canAfford1 ? 'text-amber-200' : 'text-rose-300'}>
                {multi5.totalCost}
              </span>
              {canAfford1 && fiveStepGain > 0 && (
                <span className="text-emerald-300">(+{fiveStepGain})</span>
              )}
            </span>
          </JuicyButton>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// SUB-MODAL 2: 背包物品对比 / 锁定 / 无损换装 / 单件熔炼 (<BagCompareModal />)
// ============================================================================
interface BagCompareModalProps {
  bagItem: GearItemData;
  equippedItem: GearItemData;
  onClose: () => void;
  onToggleLock: (uid: string) => void;
  onEquip: (uid: string) => void;
  onSmelt: (uid: string) => void;
}

const BagCompareModal: React.FC<BagCompareModalProps> = ({
  bagItem,
  equippedItem,
  onClose,
  onToggleLock,
  onEquip,
  onSmelt,
}) => {
  const meta = GEAR_META[bagItem.slot];
  const statLabel = meta.statType === 'atk' ? '攻击' : '生命';
  const inheritedLevel = Math.max(bagItem.level, equippedItem.level);
  const candidateInherited: GearItemData = { ...bagItem, level: inheritedLevel };

  const eqStat = computePieceStat(equippedItem);
  const candStat = computePieceStat(candidateInherited);
  const diffStat = candStat - eqStat;
  const smeltReward = getGearSmeltReward(bagItem);

  const eqStyle = TIER_CARD_STYLES[equippedItem.tier];
  const candStyle = TIER_CARD_STYLES[bagItem.tier];

  return (
    <div
      data-testid="modal-bag-compare"
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#060914]/86 px-3.5 pt-[max(calc(var(--safe-inset-top)+12px),44px)] pb-[max(var(--safe-inset-bottom),16px)] backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-merge-pop sc-card relative flex w-full max-w-[374px] flex-col gap-3 p-4"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="sc-emoji text-lg">⚖️</span>
            <h3 className="sc-title-stroke text-lg text-amber-200">
              装备对比 · {meta.name}
            </h3>
          </div>

          <JuicyButton
            data-testid="btn-close-bag-compare"
            variant="crimson"
            size="icon"
            aria-label="关闭装备对比"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px]"
          >
            ✕
          </JuicyButton>
        </div>

        {/* Side-by-Side Comparison: [当前穿戴] vs [候选装备 (无损继承等级)] */}
        <div className="grid grid-cols-2 gap-2.5">
          {/* Left: Currently Equipped */}
          <div className="flex flex-col items-center gap-1.5 rounded-2xl border-2 border-[#1c2542] bg-[#10162a]/92 p-2.5">
            <span className="sc-pill-stroke whitespace-nowrap rounded-full bg-slate-700/90 px-2.5 py-0.5 text-[10px] text-slate-200">
              当前穿戴
            </span>

            <div
              className={`flex h-16 w-16 items-center justify-center rounded-2xl border-2 bg-gradient-to-b p-2 ${eqStyle.bg} ${eqStyle.border}`}
            >
              <img
                src={meta.iconPath}
                alt={meta.name}
                className="h-12 w-12 object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.7)]"
              />
            </div>

            <span
              style={{ color: TIER_META[equippedItem.tier].colorHex }}
              className="sc-pill-stroke whitespace-nowrap text-xs"
            >
              {TIER_META[equippedItem.tier].name} · Lv.{equippedItem.level}
            </span>

            <span className="sc-pill-stroke whitespace-nowrap rounded-full border border-black/75 bg-[#1b2440] px-2.5 py-0.5 text-xs text-slate-100">
              +{eqStat} {statLabel}
            </span>

            <span
              className={`inline-flex max-w-full items-center gap-0.5 truncate whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] ${
                equippedItem.tier >= 3
                  ? 'bg-purple-700/85'
                  : 'bg-black/40'
              }`}
            >
              {equippedItem.tier >= 3 ? (
                <>
                  <span className="sc-emoji text-[10px]">⚡</span>
                  <span className="sc-pill-stroke text-amber-200">
                    {SLOT_AWAKEN_SHORT[equippedItem.slot].label}
                  </span>
                </>
              ) : (
                <span className="sc-pill-stroke text-slate-400">未达紫阶词条</span>
              )}
            </span>
          </div>

          {/* Right: Candidate with Lossless Slot Level Inheritance */}
          <div className="relative flex flex-col items-center gap-1.5 rounded-2xl border-2 border-amber-400/75 bg-[#151d38]/95 p-2.5">
            <div className="flex items-center gap-1 whitespace-nowrap">
              {bagItem.locked && <span className="sc-emoji text-xs">🔒</span>}
              <span className="sc-pill-stroke rounded-full bg-amber-600/90 px-2.5 py-0.5 text-[10px] text-amber-100">
                候选装备
              </span>
            </div>

            <div
              className={`flex h-16 w-16 items-center justify-center rounded-2xl border-2 bg-gradient-to-b p-2 ${candStyle.bg} ${candStyle.border}`}
            >
              <img
                src={meta.iconPath}
                alt={meta.name}
                className="h-12 w-12 object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.7)]"
              />
            </div>

            <span
              style={{ color: TIER_META[bagItem.tier].colorHex }}
              className="sc-pill-stroke whitespace-nowrap text-xs"
            >
              {TIER_META[bagItem.tier].name} · 继承Lv.{inheritedLevel}
            </span>

            {/* Real Inherited Stat + Green-Up / Red-Down Delta Capsule */}
            <div className="flex items-center gap-1 whitespace-nowrap">
              <span className="sc-pill-stroke rounded-full border border-black/75 bg-[#1b2440] px-2 py-0.5 text-xs text-white">
                +{candStat}
              </span>
              <span
                data-testid="bag-compare-delta-chip"
                className={`sc-pill-stroke rounded-full border border-[#120c22] px-2 py-0.5 text-[11px] ${
                  diffStat > 0
                    ? 'bg-emerald-600 text-white'
                    : diffStat < 0
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-600 text-slate-200'
                }`}
              >
                {diffStat > 0
                  ? `▲+${diffStat}`
                  : diffStat < 0
                    ? `▼${diffStat}`
                    : '=持平'}
              </span>
            </div>

            <span
              className={`inline-flex max-w-full items-center gap-0.5 truncate whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] ${
                bagItem.tier >= 3
                  ? 'bg-purple-700/85'
                  : 'bg-black/40'
              }`}
            >
              {bagItem.tier >= 3 ? (
                <>
                  <span className="sc-emoji text-[10px]">⚡</span>
                  <span className="sc-pill-stroke text-amber-200">
                    {SLOT_AWAKEN_SHORT[bagItem.slot].label}
                  </span>
                </>
              ) : (
                <span className="sc-pill-stroke text-slate-400">未达紫阶词条</span>
              )}
            </span>
          </div>
        </div>

        {/* Lossless Inheritance Note Strip */}
        <div className="flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#1e294b] bg-[#0e1428] px-3 py-1.5 text-[11px]">
          <span className="sc-emoji text-xs">✨</span>
          <span className="font-bold text-cyan-200">
            换装 100% 无损继承当前部位强化等级 (Lv.{inheritedLevel})
          </span>
        </div>

        {/* Action Row 1: [🔒 锁定/🔓 解锁] + [⚡ 无损换装] */}
        <div className="grid grid-cols-2 gap-2">
          <JuicyButton
            data-testid="btn-bag-lock"
            variant={bagItem.locked ? 'gold' : 'slate'}
            size="md"
            onClick={() => onToggleLock(bagItem.uid)}
            className="w-full"
            faceClassName="px-2.5 whitespace-nowrap"
            labelClassName="text-xs whitespace-nowrap"
          >
            <span className="sc-emoji">{bagItem.locked ? '🔓' : '🔒'}</span>
            <span>{bagItem.locked ? '解锁装备' : '锁定保护'}</span>
          </JuicyButton>

          <JuicyButton
            data-testid="btn-bag-equip"
            variant={diffStat >= 0 ? 'green' : 'blue'}
            size="md"
            onClick={() => onEquip(bagItem.uid)}
            className="w-full"
            faceClassName="px-2.5 whitespace-nowrap"
            labelClassName="text-xs whitespace-nowrap"
          >
            <span className="sc-emoji">⚡</span>
            <span>无损换装</span>
          </JuicyButton>
        </div>

        {/* Action Row 2: [🔥 熔炼 +X🪙 +Y🔮] (Disabled when locked to prevent accidental dismantle!) */}
        <JuicyButton
          data-testid="btn-bag-smelt"
          variant={bagItem.locked ? 'slate' : 'crimson'}
          size="md"
          disabled={Boolean(bagItem.locked)}
          onClick={() => onSmelt(bagItem.uid)}
          className="w-full"
          faceClassName="px-3 whitespace-nowrap"
          labelClassName="text-xs whitespace-nowrap gap-1.5"
        >
          <span className="sc-emoji">{bagItem.locked ? '🔒' : '🔥'}</span>
          <span>{bagItem.locked ? '已锁定防误拆' : '熔炼分解'}</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[11px]">
            <CoinIcon size={12} />
            <span className="text-amber-200">+{smeltReward.gold}</span>
            <CrystalIcon size={12} />
            <span className="text-fuchsia-200">+{smeltReward.crystals}</span>
          </span>
        </JuicyButton>
      </div>
    </div>
  );
};

// ============================================================================
// SUB-MODAL 3: 一键批量熔炼炉弹窗 (<BatchSmeltModal />)
// ============================================================================
interface BatchSmeltModalProps {
  maxTier: 1 | 2;
  keepMergeable: boolean;
  autoSmeltFull: boolean;
  fullBagAlert: boolean;
  candidates: GearItemData[];
  onChangeMaxTier: (tier: 1 | 2) => void;
  onToggleKeepMergeable: () => void;
  onToggleAutoSmeltFull: () => void;
  onConfirmSmelt: () => void;
  onClose: () => void;
}

const BatchSmeltModal: React.FC<BatchSmeltModalProps> = ({
  maxTier,
  keepMergeable,
  autoSmeltFull,
  fullBagAlert,
  candidates,
  onChangeMaxTier,
  onToggleKeepMergeable,
  onToggleAutoSmeltFull,
  onConfirmSmelt,
  onClose,
}) => {
  const previewRewards = useMemo(() => {
    let gold = 0;
    let crystals = 0;
    for (const item of candidates) {
      const rw = getGearSmeltReward(item);
      gold += rw.gold;
      crystals += rw.crystals;
    }
    return { gold, crystals };
  }, [candidates]);

  return (
    <div
      data-testid="modal-batch-smelt"
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#060914]/86 px-3.5 pt-[max(calc(var(--safe-inset-top)+12px),44px)] pb-[max(var(--safe-inset-bottom),16px)] backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-merge-pop sc-card relative flex w-full max-w-[374px] flex-col gap-2.5 p-4"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="sc-emoji text-lg">🔥</span>
            <h3 className="sc-title-stroke text-lg text-amber-200">秘术批量熔炼炉</h3>
          </div>

          <JuicyButton
            data-testid="btn-close-batch-smelt"
            variant="crimson"
            size="icon"
            aria-label="关闭熔炼炉"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px]"
          >
            ✕
          </JuicyButton>
        </div>

        {/* Full-Bag Blocked Chest Alert Banner (Zero Gem Deducted!) */}
        {fullBagAlert && (
          <div
            data-testid="full-bag-blocked-banner"
            className="flex items-center gap-2 rounded-2xl border-2 border-rose-400 bg-gradient-to-r from-[#7f1d1d] to-[#4c0519] px-3 py-2"
          >
            <span className="sc-emoji text-base">⚠️</span>
            <span className="sc-pill-stroke text-xs text-rose-100">
              背包已满 ({MAX_INVENTORY_CAPACITY}/{MAX_INVENTORY_CAPACITY})！未扣圣晶石，请先熔炼腾出空位
            </span>
          </div>
        )}

        {/* Tier Selector Segmented Buttons */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="btn-smelt-tier-1"
            onClick={() => {
              soundDirector.unlock();
              soundDirector.playButtonUp();
              onChangeMaxTier(1);
            }}
            className={`flex min-h-[44px] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 px-2.5 py-1.5 text-xs transition-transform active:scale-95 ${
              maxTier === 1
                ? 'border-[#4ade80] bg-gradient-to-b from-[#1f5c39] to-[#123522] shadow-[0_3px_0_#092014]'
                : 'border-[#182038] bg-[#12182c] opacity-80'
            }`}
          >
            <span className="sc-emoji text-xs">🟢</span>
            <span className="sc-pill-stroke text-emerald-200">仅优秀绿装</span>
          </button>

          <button
            type="button"
            data-testid="btn-smelt-tier-2"
            onClick={() => {
              soundDirector.unlock();
              soundDirector.playButtonUp();
              onChangeMaxTier(2);
            }}
            className={`flex min-h-[44px] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 px-2.5 py-1.5 text-xs transition-transform active:scale-95 ${
              maxTier === 2
                ? 'border-[#38bdf8] bg-gradient-to-b from-[#1d4b82] to-[#112a4d] shadow-[0_3px_0_#09182e]'
                : 'border-[#182038] bg-[#12182c] opacity-80'
            }`}
          >
            <span className="sc-emoji text-xs">🔵</span>
            <span className="sc-pill-stroke text-sky-200">绿装+稀有蓝装</span>
          </button>
        </div>

        {/* Protective Switches */}
        <div className="flex flex-col gap-2">
          <button
            type="button"
            data-testid="toggle-keep-mergeable"
            onClick={() => {
              soundDirector.unlock();
              soundDirector.playButtonUp();
              onToggleKeepMergeable();
            }}
            className="flex min-h-[46px] w-full cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-2xl border-2 border-[#18223d] bg-[#11182d] px-3 py-1.5 text-left transition-transform active:scale-98"
          >
            <span className="inline-flex items-center gap-1.5 text-xs">
              <span className="sc-emoji text-sm">✨</span>
              <span className="sc-pill-stroke text-slate-100">保留可三合一升阶装备</span>
            </span>
            <span
              className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full border-2 border-[#0d1020] p-0.5 transition-colors duration-200 ${
                keepMergeable ? 'bg-emerald-500' : 'bg-slate-700'
              }`}
            >
              <span
                style={{
                  transition: 'transform 320ms var(--spring-juicy)',
                  transform: keepMergeable ? 'translateX(22px)' : 'translateX(0px)',
                }}
                className="h-5 w-5 rounded-full border border-[#120c22] bg-white shadow"
              />
            </span>
          </button>

          <button
            type="button"
            data-testid="toggle-auto-smelt-full"
            onClick={() => {
              soundDirector.unlock();
              soundDirector.playButtonUp();
              onToggleAutoSmeltFull();
            }}
            className="flex min-h-[46px] w-full cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-2xl border-2 border-[#18223d] bg-[#11182d] px-3 py-1.5 text-left transition-transform active:scale-98"
          >
            <span className="inline-flex items-center gap-1.5 text-xs">
              <span className="sc-emoji text-sm">♻️</span>
              <span className="sc-pill-stroke text-slate-100">满包开箱自动熔炼绿装</span>
            </span>
            <span
              className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full border-2 border-[#0d1020] p-0.5 transition-colors duration-200 ${
                autoSmeltFull ? 'bg-emerald-500' : 'bg-slate-700'
              }`}
            >
              <span
                style={{
                  transition: 'transform 320ms var(--spring-juicy)',
                  transform: autoSmeltFull ? 'translateX(22px)' : 'translateX(0px)',
                }}
                className="h-5 w-5 rounded-full border border-[#120c22] bg-white shadow"
              />
            </span>
          </button>
        </div>

        {/* Real-Time Smelt Preview Panel */}
        <div className="flex flex-col gap-1.5 rounded-2xl border-2 border-[#1c2645] bg-[#0e1426]/95 p-3">
          <div className="flex items-center justify-between whitespace-nowrap text-xs">
            <span className="font-bold text-slate-300">可安全熔炼闲置装备</span>
            <span className="sc-pill-stroke rounded-full bg-purple-700/85 px-2.5 py-0.5 text-amber-200">
              共 {candidates.length} 件
            </span>
          </div>

          <div className="mt-0.5 flex items-center justify-around rounded-xl border border-[#1a223d] bg-[#141c34] py-2">
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <CoinIcon size={20} />
              <span className="sc-text-stroke text-sm text-amber-300">
                +{previewRewards.gold.toLocaleString()}
              </span>
            </div>
            <div className="h-4 w-[1.5px] bg-slate-700" />
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <CrystalIcon size={20} />
              <span className="sc-text-stroke text-sm text-fuchsia-300">
                +{previewRewards.crystals.toLocaleString()}
              </span>
            </div>
          </div>

          <span className="text-center text-[10px] font-bold text-emerald-300/95">
            🛡️ 已自动跳过🔒锁定装备与比当前穿戴更强的神装
          </span>
        </div>

        {/* Confirm Batch Smelt CTA */}
        <JuicyButton
          data-testid="btn-confirm-batch-smelt"
          variant={candidates.length > 0 ? 'crimson' : 'slate'}
          size="lg"
          disabled={candidates.length === 0}
          onClick={onConfirmSmelt}
          className="w-full"
          faceClassName="px-4 whitespace-nowrap"
          labelClassName="text-base whitespace-nowrap"
        >
          <span className="sc-emoji">🔥</span>
          <span>
            {candidates.length > 0
              ? `确认熔炼 (${candidates.length}件)`
              : '暂无符合条件装备'}
          </span>
        </JuicyButton>
      </div>
    </div>
  );
};

// ============================================================================
// MAIN COMPONENT: 40格装备阁与纸娃娃闭环 (<EquipmentSheet />)
// ============================================================================
export const EquipmentSheet: React.FC = () => {
  const save = useGameStore((s) => s.save);
  const freeChestAvailable = useGameStore((s) => s.freeChestAvailable);
  const upgradeEquippedSlot = useGameStore((s) => s.upgradeEquippedSlot);
  const mergeThreeInOne = useGameStore((s) => s.mergeThreeInOne);
  const openTreasureChest = useGameStore((s) => s.openTreasureChest);
  const equipInventoryItem = useGameStore((s) => s.equipInventoryItem);
  const toggleLockInventoryItem = useGameStore((s) => s.toggleLockInventoryItem);
  const smeltInventoryItem = useGameStore((s) => s.smeltInventoryItem);
  const batchSmeltInventory = useGameStore((s) => s.batchSmeltInventory);
  const sortInventory = useGameStore((s) => s.sortInventory);
  const setAutoSmeltTier1 = useGameStore((s) => s.setAutoSmeltTier1);
  const openQuickInspect = useGameStore((s) => s.openQuickInspect);

  const [bouncingSlot, setBouncingSlot] = useState<GearSlotId | null>(null);
  const [mergeShowcase, setMergeShowcase] = useState<GearItemData | null>(null);
  const [chestStage, setChestStage] = useState<ChestStage>('idle');
  const [chestReward, setChestReward] = useState<GearItemData | null>(null);
  const [chestAutoEquipped, setChestAutoEquipped] = useState(false);
  const [chestDeltaStat, setChestDeltaStat] = useState(0);
  const [chestAutoSmeltedInfo, setChestAutoSmeltedInfo] = useState<{
    gold: number;
    crystals: number;
  } | null>(null);

  // Vault sub-modals & feedback states
  const [detailSlot, setDetailSlot] = useState<GearSlotId | null>(null);
  const [detailUpgradeFlash, setDetailUpgradeFlash] = useState<string | null>(null);
  const [selectedBagUid, setSelectedBagUid] = useState<string | null>(null);
  const [batchSmeltOpen, setBatchSmeltOpen] = useState(false);
  const [batchMaxTier, setBatchMaxTier] = useState<1 | 2>(1);
  const [batchKeepMergeable, setBatchKeepMergeable] = useState(false);
  const [fullBagBlockedAlert, setFullBagBlockedAlert] = useState(false);
  const [vaultToast, setVaultToast] = useState<VaultToast | null>(null);

  const timersRef = useRef<number[]>([]);

  const clearAllTimers = () => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  };

  useEffect(() => {
    return () => clearAllTimers();
  }, []);

  const showToast = (
    tone: VaultToast['tone'],
    icon: string,
    text: string,
    goldGain?: number,
    crystalGain?: number,
  ) => {
    setVaultToast({ id: Date.now(), tone, icon, text, goldGain, crystalGain });
    const tid = window.setTimeout(() => {
      setVaultToast(null);
    }, 2300);
    timersRef.current.push(tid);
  };

  const triggerSlotBounce = (slot: GearSlotId) => {
    setBouncingSlot(slot);
    const tid = window.setTimeout(() => {
      setBouncingSlot((prev) => (prev === slot ? null : prev));
    }, 340);
    timersRef.current.push(tid);
  };

  // Intercept Android Hardware Back when any vault modal or chest ceremony is open
  useEffect(() => {
    if (
      chestStage === 'idle' &&
      detailSlot === null &&
      selectedBagUid === null &&
      !batchSmeltOpen
    ) {
      return;
    }
    const onBack = (ev: Event) => {
      ev.preventDefault();
      if (chestStage !== 'idle') {
        if (chestStage === 'drop' || chestStage === 'rattle') {
          triggerChestBurst();
        } else if (chestStage === 'reveal') {
          setChestStage('idle');
          setChestReward(null);
        }
        return;
      }
      if (detailSlot !== null) {
        setDetailSlot(null);
        return;
      }
      if (selectedBagUid !== null) {
        setSelectedBagUid(null);
        return;
      }
      if (batchSmeltOpen) {
        setBatchSmeltOpen(false);
        setFullBagBlockedAlert(false);
      }
    };
    window.addEventListener('arcane-back-press', onBack);
    return () => window.removeEventListener('arcane-back-press', onBack);
  });

  const heroStats = useMemo(() => computeHeroTotalStats(save), [save]);
  const mergeCount = useMemo(() => countMergeableTriplets(save), [save]);

  const awakenedSlots = useMemo(
    () => ALL_GEAR_SLOTS.filter((slot) => save.equipped[slot].tier >= 3),
    [save.equipped],
  );

  // Precompute which unlocked (slot, tier) pairs form a mergeable triplet
  const mergeableKeys = useMemo(() => {
    const keys = new Set<string>();
    const counts = new Map<string, number>();
    for (const piece of Object.values(save.equipped)) {
      if (piece.tier < 5) {
        const k = `${piece.slot}_${piece.tier}`;
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
    }
    for (const inv of save.inventory) {
      if (!inv.locked && inv.tier < 5) {
        const k = `${inv.slot}_${inv.tier}`;
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
    }
    counts.forEach((cnt, k) => {
      if (cnt >= 3) keys.add(k);
    });
    return keys;
  }, [save.equipped, save.inventory]);

  const selectedBagItem = useMemo(
    () =>
      selectedBagUid
        ? (save.inventory.find((it) => it.uid === selectedBagUid) ?? null)
        : null,
    [save.inventory, selectedBagUid],
  );

  const batchCandidates = useMemo(
    () => getBatchSmeltableItems(save, batchMaxTier, batchKeepMergeable),
    [save, batchMaxTier, batchKeepMergeable],
  );

  const handleSlotTap = (slot: GearSlotId) => {
    soundDirector.unlock();
    soundDirector.playButtonUp();
    setDetailUpgradeFlash(null);
    setDetailSlot(slot);
  };

  const handleDetailUpgrade = (slot: GearSlotId, steps: 1 | 5) => {
    soundDirector.unlock();
    const res = upgradeEquippedSlot(slot, steps);
    if (!res.ok) {
      soundDirector.playButtonDown();
      showToast('amber', '🪙', '金币不足：可一键熔炼闲置装备或挑战秘境获取');
      return;
    }
    soundDirector.playCoinZipper();
    triggerSlotBounce(slot);
    setDetailUpgradeFlash(`+${res.stepsUpgraded}级! Lv.${res.newLevel}`);
    const tid = window.setTimeout(() => {
      setDetailUpgradeFlash(null);
    }, 950);
    timersRef.current.push(tid);
  };

  const handleMergeClick = () => {
    const res = mergeThreeInOne();
    if (!res.merged || !res.resultItem) return;
    soundDirector.playStarStamp(3);
    setMergeShowcase(res.resultItem);
    const tid = window.setTimeout(() => {
      setMergeShowcase(null);
    }, 1500);
    timersRef.current.push(tid);
  };

  const triggerChestBurst = () => {
    clearAllTimers();
    setChestStage('implode');
    soundDirector.playButtonDown();
    const tReveal = window.setTimeout(() => {
      setChestStage('reveal');
      soundDirector.playVictoryFanfare();
    }, 95);
    timersRef.current.push(tReveal);
  };

  const handleOpenChestClick = () => {
    if (chestStage !== 'idle') return;
    const res = openTreasureChest();
    if (res.blockedByFullBag) {
      soundDirector.playWarningSiren();
      setFullBagBlockedAlert(true);
      setBatchSmeltOpen(true);
      showToast(
        'rose',
        '🎒',
        `战利品背包已满 (${MAX_INVENTORY_CAPACITY}/${MAX_INVENTORY_CAPACITY})！未扣宝石，请先清理`,
      );
      return;
    }
    if (!res.ok || !res.item) return;

    clearAllTimers();
    setChestReward(res.item);
    setChestAutoEquipped(res.autoEquipped);
    setChestDeltaStat(res.deltaStat);
    setChestAutoSmeltedInfo(res.autoSmelted && res.smeltedReward ? res.smeltedReward : null);
    setChestStage('drop');

    const tRattle = window.setTimeout(() => {
      setChestStage('rattle');
      soundDirector.playCoinZipper();
    }, 260);

    const tImplode = window.setTimeout(() => {
      setChestStage('implode');
      soundDirector.playButtonDown();
    }, 700);

    const tReveal = window.setTimeout(() => {
      setChestStage('reveal');
      soundDirector.playStarStamp(res.item && res.item.tier >= 3 ? 3 : 2);
    }, 795);

    timersRef.current.push(tRattle, tImplode, tReveal);
  };

  const handleBagToggleLock = (uid: string) => {
    soundDirector.unlock();
    soundDirector.playButtonUp();
    toggleLockInventoryItem(uid);
  };

  const handleBagEquip = (uid: string) => {
    const target = save.inventory.find((it) => it.uid === uid);
    soundDirector.unlock();
    soundDirector.playCoinZipper();
    equipInventoryItem(uid);
    setSelectedBagUid(null);
    if (target) {
      triggerSlotBounce(target.slot);
      showToast('emerald', '⚡', `已无损换装：${TIER_META[target.tier].name}${GEAR_META[target.slot].name}`);
    }
  };

  const handleBagSmelt = (uid: string) => {
    soundDirector.unlock();
    const res = smeltInventoryItem(uid);
    if (!res.ok) {
      soundDirector.playButtonDown();
      return;
    }
    soundDirector.playCoinZipper();
    setSelectedBagUid(null);
    showToast('purple', '🔥', '熔炼成功！', res.goldGain, res.crystalGain);
  };

  const handleConfirmBatchSmelt = () => {
    soundDirector.unlock();
    const res = batchSmeltInventory(batchMaxTier, batchKeepMergeable);
    if (res.count <= 0) {
      soundDirector.playButtonDown();
      return;
    }
    soundDirector.playCoinZipper();
    setBatchSmeltOpen(false);
    setFullBagBlockedAlert(false);
    showToast(
      'purple',
      '🔥',
      `爽快熔炼 ${res.count} 件闲置装备！`,
      res.goldGain,
      res.crystalGain,
    );
  };

  const handleSortBag = () => {
    soundDirector.unlock();
    soundDirector.playButtonUp();
    sortInventory();
    showToast('emerald', '↕️', '已按锁定与神装品阶整齐归位！');
  };

  const renderPaperdollSlot = (slot: GearSlotId) => {
    const item = save.equipped[slot];
    const meta = GEAR_META[slot];
    const tierStyle = TIER_CARD_STYLES[item.tier];
    const statVal = computePieceStat(item);
    const upgradeCost = getGearUpgradeCost(item);
    const canUpgrade = save.gold >= upgradeCost;
    const isBouncing = bouncingSlot === slot;
    const isPartOfMerge = mergeableKeys.has(`${item.slot}_${item.tier}`);

    return (
      <button
        key={slot}
        type="button"
        data-testid={`eq-slot-${slot}`}
        onClick={() => handleSlotTap(slot)}
        className={`relative flex h-[86px] w-[88px] cursor-pointer flex-col items-center justify-between rounded-2xl border-[2.5px] bg-gradient-to-b p-1.5 transition-transform duration-300 ${tierStyle.bg} ${tierStyle.border} ${
          isBouncing ? 'scale-112 brightness-125' : 'active:scale-95'
        }`}
      >
        <span
          data-testid={`gear-slot-${slot}`}
          className="flex h-full w-full flex-col items-center justify-between"
        >
          {/* Top Row: Level + Mythic Tag / Upgrade Arrow */}
          <span className="flex w-full items-center justify-between gap-0.5">
            <span className="sc-pill-stroke whitespace-nowrap rounded-md bg-black/45 px-1.5 py-0.5 text-[10px] leading-none">
              Lv.{item.level}
            </span>
            {canUpgrade ? (
              <span className="animate-badge-pip flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[#120c22] bg-[#28d73c] text-[9px] font-black text-white">
                ▲
              </span>
            ) : item.tier >= 5 ? (
              <span className="sc-pill-stroke whitespace-nowrap rounded-full border border-amber-300/80 bg-[#b91c1c] px-1 py-0.5 text-[8px] leading-none text-amber-200">
                神话
              </span>
            ) : null}
          </span>

          {/* Center Crisp Gear Icon + Overlaid Stat Chip */}
          <span className="relative flex items-center justify-center">
            <img
              src={meta.iconPath}
              alt={meta.name}
              className="h-9 w-9 object-contain drop-shadow-[0_3px_4px_rgba(0,0,0,0.68)]"
            />
            <span className="sc-pill-stroke pointer-events-none absolute -bottom-1.5 whitespace-nowrap rounded-full border border-black/80 bg-[#0d1326]/92 px-1.5 py-0.5 text-[10px] leading-none text-amber-200">
              +{statVal}
              {meta.statType === 'atk' ? '攻' : '血'}
            </span>
          </span>

          {/* Bottom Single-Line Gold Cost Pill */}
          <span className="mt-1 flex w-full items-center justify-center gap-1 whitespace-nowrap rounded-md bg-black/55 px-1 py-0.5 text-[10px] leading-none">
            <CoinIcon size={12} />
            <span
              className={`font-extrabold ${
                canUpgrade ? 'text-emerald-300' : 'text-slate-400'
              }`}
            >
              {upgradeCost}
            </span>
          </span>
        </span>

        {isPartOfMerge && (
          <span className="sc-pill-stroke pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#120c22] bg-purple-500 px-1.5 py-0.5 text-[9px] leading-none text-white shadow">
            可合成
          </span>
        )}

        {isBouncing && (
          <span className="sc-text-stroke pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 whitespace-nowrap text-xs text-emerald-300">
            强化!
          </span>
        )}
      </button>
    );
  };

  const bagCount = save.inventory.length;
  const isBagFull = bagCount >= MAX_INVENTORY_CAPACITY;
  const isBagNearFull = bagCount >= 35 && !isBagFull;
  const bagFillPct = Math.min(100, (bagCount / MAX_INVENTORY_CAPACITY) * 100);
  const bagDisplaySlots = Math.min(
    MAX_INVENTORY_CAPACITY,
    Math.max(15, Math.ceil(Math.max(1, bagCount) / 5) * 5),
  );

  const chestGemCostNow = freeChestAvailable ? 0 : CHEST_GEM_COST;
  const canAffordChest = save.gems >= chestGemCostNow;
  const chestRewardStat = chestReward ? computePieceStat(chestReward) : 0;
  const chestRewardCanMerge = chestReward
    ? mergeableKeys.has(`${chestReward.slot}_${chestReward.tier}`)
    : false;

  return (
    <div
      data-testid="equipment-sheet"
      className="relative flex h-full min-h-0 w-full flex-col justify-between gap-2 py-0.5"
    >
      {/* Floating Juicy Feedback Toast (Smelt / Equip / Sort / Full-Bag Alert) */}
      {vaultToast && (
        <div
          key={vaultToast.id}
          data-testid="smelt-feedback-toast"
          className={`animate-merge-pop pointer-events-none absolute top-1.5 left-2 right-2 z-40 flex items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl border-2 px-3 py-1.5 text-xs shadow-[0_8px_24px_rgba(0,0,0,0.85)] ${
            vaultToast.tone === 'rose'
              ? 'border-rose-300 bg-gradient-to-r from-[#9f1239] to-[#be123c]'
              : vaultToast.tone === 'amber'
                ? 'border-amber-300 bg-gradient-to-r from-[#92400e] to-[#b45309]'
                : vaultToast.tone === 'purple'
                  ? 'border-[#ffe066] bg-gradient-to-r from-[#581c87] via-[#7e22ce] to-[#581c87]'
                  : 'border-emerald-300 bg-gradient-to-r from-[#065f46] to-[#059669]'
          }`}
        >
          <span className="sc-emoji text-sm">{vaultToast.icon}</span>
          <span className="sc-pill-stroke truncate text-white">{vaultToast.text}</span>
          {typeof vaultToast.goldGain === 'number' && vaultToast.goldGain > 0 && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-black/40 px-1.5 py-0.5">
              <CoinIcon size={12} />
              <span className="sc-pill-stroke text-amber-200">+{vaultToast.goldGain}</span>
            </span>
          )}
          {typeof vaultToast.crystalGain === 'number' && vaultToast.crystalGain > 0 && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-black/40 px-1.5 py-0.5">
              <CrystalIcon size={12} />
              <span className="sc-pill-stroke text-fuchsia-200">
                +{vaultToast.crystalGain}
              </span>
            </span>
          )}
        </div>
      )}

      {/* Top Half: Visual Paperdoll (Left 3 Slots + Mage + Right 3 Slots) */}
      <div className="sc-card relative flex items-center justify-between px-2.5 py-2.5">
        <div className="flex flex-col gap-2">{LEFT_SLOTS.map(renderPaperdollSlot)}</div>

        {/* Center Mage Stage */}
        <div className="flex min-w-0 flex-1 flex-col items-center justify-center px-1">
          <div className="mb-1 flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-black/75 bg-gradient-to-b from-[#ff7a45] to-[#c93b14] px-2.5 py-0.5 text-xs">
              <span className="sc-emoji text-xs">⚔️</span>
              <span className="sc-pill-stroke">{heroStats.atk}</span>
            </span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-black/75 bg-gradient-to-b from-[#3ae368] to-[#139c38] px-2.5 py-0.5 text-xs">
              <span className="sc-emoji text-xs">❤️</span>
              <span className="sc-pill-stroke">{heroStats.maxHp}</span>
            </span>
          </div>

          {/* Active Epic+ Awakening Badges Below Center Mage's Stats */}
          {awakenedSlots.length > 0 && (
            <div
              data-testid="equipped-awakening-badges"
              className="mb-1 flex flex-wrap items-center justify-center gap-1"
            >
              {awakenedSlots.map((slot) => {
                const awaken = SLOT_AWAKEN_SHORT[slot];
                const pieceTier = save.equipped[slot].tier;
                return (
                  <span
                    key={slot}
                    title={GEAR_META[slot].epicAwakenChip}
                    className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-[#120c22] px-1.5 py-0.5 text-[9px] leading-none shadow-xs ${
                      pieceTier >= 5
                        ? 'bg-gradient-to-b from-[#ef4444] to-[#991b1b]'
                        : pieceTier >= 4
                          ? 'bg-gradient-to-b from-[#f59e0b] to-[#b45309]'
                          : 'bg-gradient-to-b from-[#a855f7] to-[#6b21a8]'
                    }`}
                  >
                    <span className="sc-emoji text-[9px]">{awaken.emoji}</span>
                    <span className="sc-pill-stroke text-amber-100">{awaken.label}</span>
                  </span>
                );
              })}
            </div>
          )}

          <div
            className={`relative flex w-28 items-end justify-center ${
              awakenedSlots.length > 0 ? 'h-30' : 'h-36'
            }`}
          >
            <div
              aria-hidden="true"
              className="absolute bottom-1.5 h-4 w-20 rounded-full bg-[#090b17]/75 blur-[1px]"
            />
            <img
              src="/assets/sprites/sprite_hero_mage.png"
              alt="秘术法师"
              className={`animate-mage-breathe relative z-10 w-auto object-contain drop-shadow-[0_8px_10px_rgba(0,0,0,0.65)] ${
                awakenedSlots.length > 0 ? 'h-27' : 'h-32'
              }`}
            />
          </div>

          <span className="mt-1 whitespace-nowrap rounded-full bg-black/40 px-2.5 py-0.5 text-[10px] font-bold text-amber-200/95">
            轻点槽位检视 · 强化觉醒
          </span>
        </div>

        <div className="flex flex-col gap-2">{RIGHT_SLOTS.map(renderPaperdollSlot)}</div>

        {/* 350ms 3-in-1 Merge Flash-and-Pop Showcase Overlay */}
        {mergeShowcase && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-[18px] bg-[#0b0f1f]/86 px-3 backdrop-blur-[3px]">
            <div
              data-testid="merge-showcase-banner"
              className="animate-merge-pop flex w-full items-center justify-center gap-3 rounded-2xl border-[3px] border-[#ffe066] bg-gradient-to-r from-[#53199e] via-[#7c2ae8] to-[#53199e] px-4 py-3.5 shadow-[0_12px_32px_rgba(0,0,0,0.88)]"
            >
              <img
                src={GEAR_META[mergeShowcase.slot].iconPath}
                alt=""
                className="h-14 w-14 object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.75)]"
              />
              <div className="flex flex-col">
                <span className="sc-text-stroke whitespace-nowrap text-base text-amber-200">
                  升阶成功 · {TIER_META[mergeShowcase.tier].name}
                  {GEAR_META[mergeShowcase.slot].name}!
                </span>
                <span className="sc-pill-stroke mt-0.5 whitespace-nowrap text-xs text-emerald-300">
                  +{computePieceStat(mergeShowcase)}{' '}
                  {GEAR_META[mergeShowcase.slot].statType === 'atk' ? '攻击力' : '生命上限'}
                </span>
                {mergeShowcase.tier >= 3 && (
                  <span className="mt-1 inline-flex w-fit items-center gap-1 whitespace-nowrap rounded-full border border-[#120c22] bg-amber-500 px-2 py-0.5 text-[10px]">
                    <span className="sc-emoji text-[10px]">⚡</span>
                    <span className="sc-pill-stroke text-white">
                      {GEAR_META[mergeShowcase.slot].epicAwakenChip}
                    </span>
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Center CTA Bar: 1-Tap 3-in-1 Merge + 100 Gem Treasure Chest */}
      <div className="grid grid-cols-2 gap-2.5">
        <JuicyButton
          data-testid="btn-merge-three"
          variant={mergeCount > 0 ? 'purple' : 'slate'}
          size="md"
          badgeCount={mergeCount}
          disabled={mergeCount === 0}
          onClick={handleMergeClick}
          className={`w-full ${mergeCount > 0 ? 'rounded-2xl ring-2 ring-amber-300/80' : ''}`}
          faceClassName="px-2.5 whitespace-nowrap"
          labelClassName="text-sm whitespace-nowrap"
        >
          <span className="sc-emoji">✨</span>
          <span>一键三合一</span>
        </JuicyButton>

        <JuicyButton
          data-testid="btn-open-chest"
          variant={canAffordChest ? 'gold' : 'slate'}
          size="md"
          disabled={!canAffordChest}
          onClick={handleOpenChestClick}
          className="w-full"
          faceClassName="px-2.5 whitespace-nowrap"
          labelClassName="text-sm whitespace-nowrap gap-1.5"
        >
          <img
            src="/assets/sprites/icon_chest_gold.png"
            alt=""
            aria-hidden="true"
            className="h-6 w-6 shrink-0 object-contain drop-shadow-[0_2px_3px_rgba(0,0,0,0.65)]"
          />
          <span>秘宝金箱</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-xs">
            <GemIcon size={13} />
            <span className="sc-pill-stroke text-sky-200">
              {chestGemCostNow === 0 ? '免费' : chestGemCostNow}
            </span>
          </span>
        </JuicyButton>
      </div>

      {/* Bottom 40-Slot Vault Bag Grid with Capacity Bar & Batch Smelt / Sort Controls */}
      <div className="sc-card flex min-h-0 flex-1 flex-col p-2.5">
        {/* Top Row: Explicit 40-Slot Capacity Pill + [🧹 一键熔炼] + [↕️ 整理] */}
        <div className="mb-1.5 flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span
                data-testid="bag-capacity-badge"
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${
                  isBagFull
                    ? 'border-rose-300 bg-rose-600 text-white shadow-[0_0_10px_rgba(244,63,94,0.6)]'
                    : isBagNearFull
                      ? 'border-amber-300 bg-amber-600/95 text-amber-100'
                      : 'border-black/70 bg-[#11182e] text-slate-200'
                }`}
              >
                <span className="sc-emoji text-xs">🎒</span>
                <span className="sc-pill-stroke">
                  战利品背包 {bagCount}/{MAX_INVENTORY_CAPACITY}
                </span>
                {isBagFull && (
                  <span className="sc-pill-stroke rounded bg-black/45 px-1 py-0.5 text-[9px] leading-none text-amber-200">
                    满仓
                  </span>
                )}
              </span>
            </div>

            {/* Visual 40-Slot Capacity Progress Strip */}
            <div className="h-1.5 w-full overflow-hidden rounded-full border border-black/80 bg-[#0b1020]">
              <div
                style={{ width: `${bagFillPct}%` }}
                className={`h-full rounded-full transition-all duration-300 ${
                  isBagFull
                    ? 'bg-gradient-to-r from-[#f43f5e] to-[#dc2626]'
                    : isBagNearFull
                      ? 'bg-gradient-to-r from-[#f59e0b] to-[#fde047]'
                      : 'bg-gradient-to-r from-[#38bdf8] to-[#34d399]'
                }`}
              />
            </div>
          </div>

          {/* Right Quick Vault Actions (>=44px Commercial Touch Targets!) */}
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              data-testid="btn-open-batch-smelt"
              onClick={() => {
                soundDirector.unlock();
                soundDirector.playButtonUp();
                setFullBagBlockedAlert(false);
                setBatchSmeltOpen(true);
              }}
              className={`flex min-h-[44px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-xl border-2 border-[#120c22] px-2.5 py-1.5 text-xs shadow-[0_3px_0_#0b0e1c] transition-transform active:scale-95 ${
                isBagFull || isBagNearFull
                  ? 'bg-gradient-to-b from-[#fb7185] to-[#e11d48] ring-2 ring-amber-300'
                  : 'bg-gradient-to-b from-[#a855f7] to-[#6d28d9]'
              }`}
            >
              <span className="sc-emoji text-xs">🧹</span>
              <span className="sc-pill-stroke text-white">一键熔炼</span>
            </button>

            <button
              type="button"
              data-testid="btn-sort-bag"
              onClick={handleSortBag}
              className="flex min-h-[44px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-xl border-2 border-[#120c22] bg-gradient-to-b from-[#475569] to-[#283347] px-2.5 py-1.5 text-xs shadow-[0_3px_0_#0b0e1c] transition-transform active:scale-95"
            >
              <span className="sc-emoji text-xs">↕️</span>
              <span className="sc-pill-stroke text-slate-100">整理</span>
            </button>
          </div>
        </div>

        {/* 5-Column Bag Grid */}
        <div className="grid flex-1 grid-cols-5 content-start gap-2 overflow-y-auto pr-0.5">
          {Array.from({ length: bagDisplaySlots }).map((_, idx) => {
            const item = save.inventory[idx];
            if (!item) {
              return (
                <div
                  key={`empty_${idx}`}
                  className="aspect-square rounded-xl border-2 border-[#0e1324] bg-[#101629]/75 shadow-inner"
                />
              );
            }
            const tierStyle = TIER_CARD_STYLES[item.tier];
            const meta = GEAR_META[item.slot];
            const highlightMerge = !item.locked && mergeableKeys.has(`${item.slot}_${item.tier}`);
            const curEq = save.equipped[item.slot];
            const isBetterThanEquipped =
              computePieceStat({ ...item, level: Math.max(item.level, curEq.level) }) >
              computePieceStat(curEq);

            return (
              <button
                key={item.uid}
                type="button"
                data-testid={`bag-item-${idx}`}
                onClick={() => {
                  soundDirector.unlock();
                  soundDirector.playButtonUp();
                  setSelectedBagUid(item.uid);
                }}
                className={`relative flex aspect-square cursor-pointer items-center justify-center rounded-xl border-2 bg-gradient-to-b p-1.5 transition-transform active:scale-92 ${tierStyle.bg} ${tierStyle.border} ${
                  highlightMerge ? 'ring-2 ring-amber-300' : ''
                }`}
              >
                <img
                  src={meta.iconPath}
                  alt={meta.name}
                  className="h-9 w-9 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]"
                />
                {item.locked ? (
                  <span
                    title="已锁定保护"
                    className="sc-emoji absolute top-0.5 left-0.5 rounded-full bg-black/65 px-0.5 text-[11px] leading-none"
                  >
                    🔒
                  </span>
                ) : (
                  <span className="sc-pill-stroke absolute top-0.5 left-1 text-[10px]">
                    Lv.{item.level}
                  </span>
                )}
                {item.locked && (
                  <span className="sc-pill-stroke absolute bottom-0.5 left-1 text-[9px] text-amber-200">
                    Lv.{item.level}
                  </span>
                )}
                {isBetterThanEquipped && (
                  <span className="sc-pill-stroke absolute right-0.5 bottom-0.5 whitespace-nowrap rounded bg-emerald-600 px-1 text-[9px] leading-tight text-white">
                    ▲更强
                  </span>
                )}
                {highlightMerge && (
                  <span className="animate-badge-pip absolute -top-1 -right-1 h-3 w-3 rounded-full border border-black bg-amber-300" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sub-Modal 1: Equipped Slot Detail & +1 / +5 Upgrade Modal */}
      {detailSlot !== null && (
        <GearDetailModal
          slot={detailSlot}
          item={save.equipped[detailSlot]}
          gold={save.gold}
          onClose={() => setDetailSlot(null)}
          onOpenCodexInspect={(slot) => {
            soundDirector.unlock();
            soundDirector.playButtonUp();
            openQuickInspect(`gear:${slot}`);
          }}
          onUpgrade={handleDetailUpgrade}
          upgradeFlashText={detailUpgradeFlash}
        />
      )}

      {/* Sub-Modal 2: Bag Item Side-by-Side Compare / Lock / Equip / Single Smelt Modal */}
      {selectedBagItem !== null && (
        <BagCompareModal
          bagItem={selectedBagItem}
          equippedItem={save.equipped[selectedBagItem.slot]}
          onClose={() => setSelectedBagUid(null)}
          onToggleLock={handleBagToggleLock}
          onEquip={handleBagEquip}
          onSmelt={handleBagSmelt}
        />
      )}

      {/* Sub-Modal 3: Batch Smelt Furnace Modal */}
      {batchSmeltOpen && (
        <BatchSmeltModal
          maxTier={batchMaxTier}
          keepMergeable={batchKeepMergeable}
          autoSmeltFull={Boolean(save.autoSmeltTier1WhenFull)}
          fullBagAlert={fullBagBlockedAlert}
          candidates={batchCandidates}
          onChangeMaxTier={setBatchMaxTier}
          onToggleKeepMergeable={() => setBatchKeepMergeable((prev) => !prev)}
          onToggleAutoSmeltFull={() =>
            setAutoSmeltTier1(!save.autoSmeltTier1WhenFull)
          }
          onConfirmSmelt={handleConfirmBatchSmelt}
          onClose={() => {
            setBatchSmeltOpen(false);
            setFullBagBlockedAlert(false);
          }}
        />
      )}

      {/* 4-Stage Starr-Drop / Treasure Chest Ceremony Modal */}
      {chestStage !== 'idle' && chestReward && (
        <div
          data-testid="chest-ceremony-modal"
          onClick={() => {
            if (chestStage === 'drop' || chestStage === 'rattle') {
              triggerChestBurst();
            }
          }}
          className="safe-shell fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#060914]/86 px-6 backdrop-blur-xs"
        >
          {/* Feathered Rotating Sunburst Rays Behind Both Chest & Reveal Card */}
          <div
            aria-hidden="true"
            style={{
              background: `conic-gradient(from 0deg, transparent 0deg, ${TIER_CARD_STYLES[chestReward.tier].rayColor} 26deg, transparent 52deg, ${TIER_CARD_STYLES[chestReward.tier].rayColor} 120deg, transparent 146deg, ${TIER_CARD_STYLES[chestReward.tier].rayColor} 214deg, transparent 240deg, ${TIER_CARD_STYLES[chestReward.tier].rayColor} 308deg, transparent 334deg)`,
            }}
            className="animate-rays-spin feathered-sunburst pointer-events-none absolute h-[520px] w-[520px]"
          />

          {chestStage !== 'reveal' ? (
            <div className="relative z-10 flex flex-col items-center">
              <div className="relative flex h-52 w-52 items-center justify-center">
                <img
                  src="/assets/sprites/icon_chest_gold.png"
                  alt="秘宝金箱"
                  className={`relative z-10 h-38 w-38 object-contain drop-shadow-[0_14px_24px_rgba(0,0,0,0.82)] ${
                    chestStage === 'drop'
                      ? 'animate-chest-drop'
                      : chestStage === 'rattle'
                        ? 'animate-chest-rattle'
                        : 'animate-chest-implode'
                  }`}
                />
              </div>
              <span className="mt-3 inline-flex items-center gap-1.5 whitespace-nowrap text-lg">
                <span className="sc-emoji">✨</span>
                <span className="sc-text-stroke text-amber-300">轻点开启秘宝!</span>
              </span>
            </div>
          ) : (
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-card-reveal relative z-10 flex w-full max-w-[306px] flex-col items-center rounded-3xl border-[3px] border-[#ffe066] bg-gradient-to-b from-[#2c385e] to-[#151b30] p-6 shadow-[0_16px_42px_rgba(0,0,0,0.88)]"
            >
              <span
                style={{ backgroundColor: TIER_META[chestReward.tier].colorHex }}
                className="sc-pill-stroke mb-3 whitespace-nowrap rounded-full border-2 border-[#120c22] px-4 py-1 text-sm"
              >
                {TIER_META[chestReward.tier].name}秘宝 · Lv.{chestReward.level}
              </span>

              <div
                className={`my-2 flex h-28 w-28 items-center justify-center rounded-2xl border-[3px] bg-gradient-to-b p-3 ${
                  TIER_CARD_STYLES[chestReward.tier].bg
                } ${TIER_CARD_STYLES[chestReward.tier].border}`}
              >
                <img
                  src={GEAR_META[chestReward.slot].iconPath}
                  alt={GEAR_META[chestReward.slot].name}
                  className="h-20 w-20 object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.72)]"
                />
              </div>

              <h3 className="sc-title-stroke mt-2 whitespace-nowrap text-2xl">
                {GEAR_META[chestReward.slot].name}
              </h3>

              <span className="sc-pill-stroke mt-2 whitespace-nowrap rounded-full border border-emerald-950 bg-emerald-600 px-4 py-1 text-sm text-white">
                +{chestRewardStat}{' '}
                {GEAR_META[chestReward.slot].statType === 'atk' ? '攻击力' : '生命上限'}
              </span>

              {chestReward.tier >= 3 && (
                <span
                  data-testid="chest-epic-awaken-chip"
                  className="mt-2 inline-flex items-center gap-1 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-gradient-to-b from-[#fbbf24] to-[#d97706] px-3 py-1 text-xs"
                >
                  <span className="sc-emoji text-xs">⚡</span>
                  <span className="sc-pill-stroke text-white">
                    {GEAR_META[chestReward.slot].epicAwakenChip}
                  </span>
                </span>
              )}

              {/* Contextual Comparison or Merge Hint Chip */}
              <span className="mt-2 inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-black/70 bg-[#10162a] px-3 py-1 text-xs">
                {chestAutoEquipped && chestDeltaStat > 0 ? (
                  <>
                    <span className="sc-emoji">⚡</span>
                    <span className="sc-pill-stroke text-emerald-300">
                      已自动换装 · 比原装备 +{chestDeltaStat}{' '}
                      {GEAR_META[chestReward.slot].statType === 'atk' ? '攻击' : '生命'}
                    </span>
                  </>
                ) : chestRewardCanMerge ? (
                  <>
                    <span className="sc-emoji">✨</span>
                    <span className="sc-pill-stroke text-purple-300">
                      已凑齐3件 · 可一键升阶!
                    </span>
                  </>
                ) : (
                  <>
                    <span className="sc-emoji">🎒</span>
                    <span className="sc-pill-stroke text-slate-300">
                      已收入行囊 · 满3件可升阶
                    </span>
                  </>
                )}
              </span>

              {chestAutoSmeltedInfo && (
                <span className="mt-1.5 inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-purple-400/50 bg-purple-950/80 px-2.5 py-0.5 text-[10px]">
                  <span className="sc-emoji text-[10px]">♻️</span>
                  <span className="sc-pill-stroke text-purple-200">满包自动熔炼绿装</span>
                  <CoinIcon size={11} />
                  <span className="sc-pill-stroke text-amber-200">+{chestAutoSmeltedInfo.gold}</span>
                  <CrystalIcon size={11} />
                  <span className="sc-pill-stroke text-fuchsia-200">+{chestAutoSmeltedInfo.crystals}</span>
                </span>
              )}

              <div className="mt-5 flex w-full flex-col gap-2">
                <JuicyButton
                  data-testid="btn-claim-chest"
                  variant="gold"
                  size="lg"
                  onClick={() => {
                    setChestStage('idle');
                    setChestReward(null);
                    setChestAutoSmeltedInfo(null);
                  }}
                  className="w-full"
                >
                  <span className="sc-emoji">✨</span>
                  <span>收下宝物</span>
                </JuicyButton>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

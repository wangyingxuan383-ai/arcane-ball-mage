import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import {
  GEAR_META,
  TIER_META,
  computeHeroTotalStats,
  computePieceStat,
  formatGearSlotSecondaryChip,
  getGearDisplayName,
  getGearIconPath,
} from '../core/catalog';
import {
  GEAR_TIER_MAX_LEVEL,
  MAX_INVENTORY_CAPACITY,
  type GearItemData,
  type GearSetId,
  type GearSlotId,
  type GearTier,
  type PendingReforgePreview,
} from '../core/contracts';
import {
  ALL_GEAR_SET_IDS,
  GEAR_SET_META,
  MAGE_HERO_META,
  RELIC_GEAR_META,
  computeEquippedSetCounts,
  formatGearAffixChip,
} from '../core/mageArsenalCatalog';
import {
  ALL_GEAR_SLOTS,
  CHEST_GEM_COST,
  REFORGE_CRYSTAL_COST,
  REFORGE_GOLD_COST,
  type RelicAscendMode,
  type RelicAscendPreview,
  SET_CONVERT_CRYSTAL_COST,
  SET_CONVERT_GOLD_COST,
  buildDefaultMagesRecord,
  enrichGearItemIfNeeded,
  getBatchSmeltableItems,
  getGearSlotUnlockChapter,
  getGearSmeltReward,
  getGearUpgradeCost,
  isDailyFreeChestAvailable,
  isGearForgeUnlocked,
  isGearSlotUnlocked,
  isGearUpgradeUnlocked,
  isMagesTabUnlocked,
  isSummonTabUnlocked,
  isTreasureChestUnlocked,
  useGameStore,
} from '../store/useGameStore';
import { getGearMergeSummary } from '../store/storeSelectorsAndBadges';
import { CodexBookIcon, CoinIcon, CrystalIcon, GemIcon } from './GameIcons';
import { JuicyButton } from './JuicyButton';
import { renderEmojiSafeText } from './emojiText';

const LEFT_SLOTS: readonly GearSlotId[] = ['staff', 'bracer', 'ring'];
const RIGHT_SLOTS: readonly GearSlotId[] = ['crown', 'robe', 'boots'];

const SLOT_AWAKEN_SHORT: Record<GearSlotId, { emoji: string; label: string }> = {
  staff: { emoji: '⚡', label: '开局闪电球' },
  robe: { emoji: '💚', label: '过波回血6%' },
  ring: { emoji: '💥', label: '暴击+10%' },
  crown: { emoji: '❄️', label: '开局40%能量' },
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
  const maxLv = GEAR_TIER_MAX_LEVEL[item.tier];
  const remainingCap = Math.max(0, maxLv - item.level);
  if (remainingCap === 0) {
    return { steps: 0, totalCost: 0, targetLevel: item.level };
  }
  const cappedSteps = Math.min(maxSteps, remainingCap);

  let simPiece = { ...item };
  let goldLeft = goldAvailable;
  let totalCost = 0;
  let steps = 0;

  for (let i = 0; i < cappedSteps; i += 1) {
    const stepCost = getGearUpgradeCost(simPiece);
    if (goldLeft < stepCost) break;
    goldLeft -= stepCost;
    totalCost += stepCost;
    simPiece = { ...simPiece, level: simPiece.level + 1 };
    steps += 1;
  }

  if (steps === 0) {
    let rawCost = 0;
    let p = { ...item };
    for (let i = 0; i < cappedSteps; i += 1) {
      rawCost += getGearUpgradeCost(p);
      p = { ...p, level: p.level + 1 };
    }
    return { steps: cappedSteps, totalCost: rawCost, targetLevel: item.level + cappedSteps };
  }

  return { steps, totalCost, targetLevel: simPiece.level };
}

// ============================================================================
// SHARED FURNACE PANEL: S神装形态法则 + 双路线神装升阶(T3➔T4➔T5) + 套装定向转换 + 安全洗练对比 + 三合一材料预览
// ============================================================================
interface GearSetAndAffixFurnaceProps {
  item: GearItemData;
  gold: number;
  crystals: number;
  setCounts: Record<GearSetId, number>;
  forgeUnlocked: boolean;
  forgeFlashTick: number;
  pendingReforgePreview: PendingReforgePreview | null;
  setPickerOpen: boolean;
  relicAscendPreview: RelicAscendPreview | null;
  mergeFodders: GearItemData[];
  onInspectSet: (setId: GearSetId) => void;
  onStartReforge: () => void;
  onConfirmReforge: (useNew: boolean) => void;
  onToggleSetPicker: (open: boolean) => void;
  onPickTargetSet: (desiredSetId: GearSetId) => void;
  onAscendRelic: (mode: RelicAscendMode) => void;
  onTargetedMerge: () => void;
}

const GearSetAndAffixFurnace: React.FC<GearSetAndAffixFurnaceProps> = ({
  item,
  gold,
  crystals,
  setCounts,
  forgeUnlocked,
  forgeFlashTick,
  pendingReforgePreview,
  setPickerOpen,
  relicAscendPreview,
  mergeFodders,
  onInspectSet,
  onStartReforge,
  onConfirmReforge,
  onToggleSetPicker,
  onPickTargetSet,
  onAscendRelic,
  onTargetedMerge,
}) => {
  const canForgeAffixes = item.tier >= 2 || Boolean(item.relicId);
  // v7.1: two-tap confirmation before a 3-in-1 consumes locked same-name duplicates
  const [lockedMergeArmed, setLockedMergeArmed] = useState(false);
  useEffect(() => {
    setLockedMergeArmed(false);
  }, [item.uid]);
  const needsLockedConfirm = Boolean(
    relicAscendPreview &&
      !relicAscendPreview.canRelicMerge &&
      relicAscendPreview.canRelicMergeWithLocked,
  );
  const richItem = useMemo(
    () => (canForgeAffixes ? enrichGearItemIfNeeded(item) : item),
    [canForgeAffixes, item],
  );
  const relicMeta = item.relicId ? RELIC_GEAR_META[item.relicId] : null;
  const setMeta = richItem.setId ? GEAR_SET_META[richItem.setId] : null;
  const equippedSetCount = richItem.setId ? (setCounts[richItem.setId] ?? 0) : 0;
  const affixes = richItem.affixes ?? [];

  const canAffordReforge = gold >= REFORGE_GOLD_COST && crystals >= REFORGE_CRYSTAL_COST;
  const canAffordConvert = gold >= SET_CONVERT_GOLD_COST && crystals >= SET_CONVERT_CRYSTAL_COST;
  const hasActiveReforgePreview = Boolean(pendingReforgePreview);
  const availableTargetSets = useMemo(
    () => ALL_GEAR_SET_IDS.filter((sid) => sid !== richItem.setId),
    [richItem.setId],
  );

  return (
    <div className={`flex flex-col ${hasActiveReforgePreview ? 'gap-1' : 'gap-1.5'}`}>
      {/* S-Grade Signature Relic Morph Banner */}
      {relicMeta && (
        <div
          data-testid="relic-morph-banner"
          className={`flex flex-col rounded-2xl border-2 border-[#ffe066] bg-gradient-to-r from-[#69121b] via-[#7c2d12] to-[#581c87] shadow-[0_4px_14px_rgba(245,158,11,0.35)] ${
            hasActiveReforgePreview ? 'gap-0.5 p-2' : 'gap-1 px-3 py-1.5'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <span className="sc-pill-stroke rounded-full border border-[#ffe066] bg-gradient-to-r from-[#dc2626] to-[#d97706] px-2 py-0.5 text-[10px] text-amber-100">
                S神装
              </span>
              <span className="sc-pill-stroke text-xs text-amber-200">
                {relicMeta.morphTitle}
              </span>
            </span>
            <span className="sc-pill-stroke whitespace-nowrap text-[10px] text-amber-300/95">
              专属弹道特效
            </span>
          </div>
          <p
            className={`font-bold text-amber-100/95 ${
              hasActiveReforgePreview
                ? 'text-[10.5px] leading-tight'
                : 'text-[11px] leading-snug'
            }`}
          >
            {relicMeta.morphDesc}
          </p>
        </div>
      )}

      {/* Dual-Route S-Relic Ascension Card: T3->T4 (Unlock 3 Affixes) & T4->T5 (Unlock Lv.80 Cap) */}
      {relicAscendPreview && relicAscendPreview.eligible && (
        <div
          data-testid="relic-ascend-panel"
          className={`flex flex-col rounded-2xl border-2 border-[#ffe066] bg-gradient-to-b from-[#3d111b] to-[#1f0a17] p-2 shadow-[0_4px_12px_rgba(220,38,38,0.3)] ${
            hasActiveReforgePreview ? 'gap-1' : 'gap-1.5'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
            <span className="sc-pill-stroke text-amber-200">
              {relicAscendPreview.toTier === 4
                ? '👑 神装升阶 (T3➔T4 · 解锁全部3条副词条)'
                : '👑 神话突破 (T4➔T5 · 解锁 Lv.80 上限)'}
            </span>
            <div className="flex flex-wrap items-center gap-1 whitespace-nowrap">
              <span className="sc-pill-stroke rounded-full border border-amber-300/60 bg-black/55 px-1.5 py-0.5 text-[9.5px] text-amber-300">
                神石:{relicAscendPreview.availableCores}
              </span>
              <span className="sc-pill-stroke rounded-full border border-purple-300/60 bg-purple-950/75 px-1.5 py-0.5 text-[9.5px] text-purple-200">
                T{relicAscendPreview.fromTier}神装:{relicAscendPreview.availableRelicFodders.length}
              </span>
              <span className="sc-pill-stroke rounded-full border border-emerald-400/60 bg-emerald-950/75 px-1.5 py-0.5 text-[9.5px] text-emerald-200">
                同部位普装:{relicAscendPreview.availableNormalFodders.length}/
                {relicAscendPreview.normalFodderNeeded}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {/* Route A: S-Relic 3-in-1 (Ascend Core substitutes 1:1) */}
            <JuicyButton
              data-testid="btn-ascend-relic-merge"
              variant={
                relicAscendPreview.canRelicMerge
                  ? 'gold'
                  : needsLockedConfirm
                    ? 'purple'
                    : 'slate'
              }
              size="sm"
              disabled={hasActiveReforgePreview}
              onClick={() => {
                if (!needsLockedConfirm) {
                  onAscendRelic('relic_merge');
                  return;
                }
                if (!lockedMergeArmed) {
                  setLockedMergeArmed(true);
                  return;
                }
                setLockedMergeArmed(false);
                onAscendRelic('relic_merge_locked');
              }}
              className="min-h-[48px] w-full"
              faceClassName="px-1.5 py-1"
              labelClassName="flex-col gap-0.5 text-[10.5px] leading-tight text-center"
            >
              <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
                <span className="sc-emoji text-xs">👑</span>
                <span>
                  {needsLockedConfirm
                    ? lockedMergeArmed
                      ? '再点确认：用锁定神装'
                      : `用锁定同名神装(${relicAscendPreview.lockedDuplicateCount})`
                    : '神装3合1 (神石可替)'}
                </span>
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-1.5 py-0.5 text-[9.5px]">
                <CoinIcon size={10} />
                <span className={gold >= relicAscendPreview.relicMergeGoldCost ? 'text-amber-200' : 'text-rose-300'}>
                  {relicAscendPreview.relicMergeGoldCost}
                </span>
                <CrystalIcon size={10} />
                <span className={crystals >= relicAscendPreview.relicMergeCrystalCost ? 'text-fuchsia-200' : 'text-rose-300'}>
                  {relicAscendPreview.relicMergeCrystalCost}
                </span>
              </span>
            </JuicyButton>

            {/* Route B: 4 Same-Slot Same-Tier Normal Gear + Materials */}
            <JuicyButton
              data-testid="btn-ascend-relic-fodder"
              variant={relicAscendPreview.canNormalFodder ? 'purple' : 'slate'}
              size="sm"
              disabled={hasActiveReforgePreview}
              onClick={() => onAscendRelic('normal_fodder')}
              className="min-h-[48px] w-full"
              faceClassName="px-1.5 py-1"
              labelClassName="flex-col gap-0.5 text-[10.5px] leading-tight text-center"
            >
              <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
                <span className="sc-emoji text-xs">⚒️</span>
                <span>
                  {relicAscendPreview.normalFodderNeeded}件同部位普装 (
                  {relicAscendPreview.availableNormalFodders.length}/
                  {relicAscendPreview.normalFodderNeeded})
                </span>
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-1.5 py-0.5 text-[9.5px]">
                <CoinIcon size={10} />
                <span className={gold >= relicAscendPreview.normalFodderGoldCost ? 'text-amber-200' : 'text-rose-300'}>
                  {relicAscendPreview.normalFodderGoldCost}
                </span>
                <CrystalIcon size={10} />
                <span className={crystals >= relicAscendPreview.normalFodderCrystalCost ? 'text-fuchsia-200' : 'text-rose-300'}>
                  {relicAscendPreview.normalFodderCrystalCost}
                </span>
              </span>
            </JuicyButton>
          </div>
        </div>
      )}

      {/* Individual 3-in-1 Merge Fodder Preview & CTA */}
      {mergeFodders.length === 2 && (
        <div
          data-testid="merge-fodder-preview"
          className="flex items-center justify-between gap-2 rounded-2xl border-2 border-purple-400/70 bg-gradient-to-r from-[#261447] via-[#1c1338] to-[#141933] px-2.5 py-2"
        >
          <div className="flex min-w-0 flex-col gap-1">
            <span className="sc-pill-stroke text-[10.5px] text-purple-200">
              三合一升品 · 将消耗以下 2 件闲置材料：
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {mergeFodders.map((fodder) => (
                <span
                  key={fodder.uid}
                  data-testid={`fodder-chip-${fodder.uid}`}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/20 bg-[#0b1022]/90 px-2 py-1 text-[10px]"
                >
                  <img
                    src={getGearIconPath(fodder)}
                    alt=""
                    aria-hidden="true"
                    className="h-4.5 w-4.5 object-contain"
                  />
                  <span
                    style={{ color: TIER_META[fodder.tier].colorHex }}
                    className="sc-pill-stroke"
                  >
                    {TIER_META[fodder.tier].name}
                  </span>
                  <span className="sc-pill-stroke text-slate-300">
                    Lv.{fodder.level}
                  </span>
                </span>
              ))}
            </div>
          </div>

          <JuicyButton
            data-testid="btn-targeted-merge"
            variant={hasActiveReforgePreview ? 'slate' : 'purple'}
            size="sm"
            disabled={hasActiveReforgePreview}
            onClick={onTargetedMerge}
            className="min-h-[44px] shrink-0 ring-1 ring-amber-300/80"
            faceClassName="px-2.5 py-1 whitespace-nowrap"
            labelClassName="text-xs whitespace-nowrap"
          >
            <span className="sc-emoji">✨</span>
            <span>三合一升品</span>
          </JuicyButton>
        </div>
      )}

      {/* Set Imprint + 2pc / 4pc Preview (Visible on T1+ gear whenever setId exists!) */}
      {setMeta && richItem.setId && (
        <div
          key={`set_${richItem.setId}_${forgeFlashTick}`}
          data-testid="gear-modal-set-block"
          className={`flex flex-col gap-1 rounded-2xl border-2 border-[#1e2a4a] bg-[#0f162c]/95 ${
            hasActiveReforgePreview ? 'p-2' : 'px-2.5 py-2'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-extrabold ${setMeta.badgeClass}`}
              >
                <span className="sc-emoji text-xs">{setMeta.icon}</span>
                <span>{setMeta.name}</span>
              </span>
              <span
                className={`sc-pill-stroke whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] ${
                  equippedSetCount >= 4
                    ? 'bg-amber-500 text-white'
                    : equippedSetCount >= 2
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-800 text-slate-300'
                }`}
              >
                已穿 {equippedSetCount}/4
              </span>
            </div>

            <button
              type="button"
              aria-label={`查看${setMeta.name}详情`}
              onClick={() => onInspectSet(richItem.setId!)}
              className="sc-pill-stroke relative flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#120c22] bg-gradient-to-b from-[#6d28d9] to-[#4c1d95] text-xs leading-none text-amber-200 shadow active:scale-90"
            >
              ?
            </button>
          </div>

          <div className="flex flex-col gap-0.5 text-[10.5px] leading-tight font-bold">
            <span
              className={
                equippedSetCount >= 2 ? 'text-emerald-300' : 'text-slate-400'
              }
            >
              {equippedSetCount >= 2 ? '✦ ' : '○ '}
              {setMeta.twoPieceDesc}
            </span>
            <span
              className={
                equippedSetCount >= 4 ? 'text-amber-300' : 'text-slate-400'
              }
            >
              {equippedSetCount >= 4 ? '✦ ' : '○ '}
              {setMeta.fourPieceDesc}
            </span>
          </div>
        </div>
      )}

      {!canForgeAffixes ? (
        <div className="flex items-center justify-center gap-1.5 rounded-xl border border-[#222c4a] bg-[#0e1428]/90 px-3 py-2 text-[11px] font-bold text-slate-400">
          <span className="sc-emoji text-xs">🔮</span>
          <span>升阶至稀有蓝装及以上解锁【战术副词条】（第10章开放安全洗练与套装转换）</span>
        </div>
      ) : (
        <>
          {/* 1~3 Tactical Sub-Affixes OR Keep-Old vs Replace Reforge Comparison Box */}
          {pendingReforgePreview ? (
            <div
              data-testid="reforge-preview-box"
              className="flex flex-col gap-1.5 rounded-2xl border-2 border-[#ffe066] bg-gradient-to-b from-[#231542] to-[#11162e] p-2 shadow-[0_0_14px_rgba(168,85,247,0.4)]"
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="sc-pill-stroke text-amber-200">
                  🔮 洗练结果对比（选择保留或替换）
                </span>
                <span className="rounded-full bg-purple-900/80 px-2 py-0.5 text-[9.5px] font-bold text-purple-200">
                  安全洗练保护中
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {/* Old Affixes */}
                <div className="flex flex-col gap-0.5 rounded-xl border border-slate-500/45 bg-[#0c1124]/90 px-2 py-1.5">
                  <span className="sc-pill-stroke text-[10.5px] text-slate-300">
                    原词条
                  </span>
                  <div className="flex flex-col gap-0.5">
                    {pendingReforgePreview.oldAffixes.map((af, idx) => (
                      <span
                        key={`old_${af.kind}_${idx}`}
                        className="sc-pill-stroke inline-flex items-center rounded-lg border border-slate-500/40 bg-slate-800/75 px-2 py-0.5 text-[10.5px] leading-tight text-slate-200"
                      >
                        {renderEmojiSafeText(formatGearAffixChip(af))}
                      </span>
                    ))}
                  </div>
                </div>

                {/* New Affixes */}
                <div className="flex flex-col gap-0.5 rounded-xl border border-amber-300/75 bg-[#1b1338]/95 px-2 py-1.5">
                  <span className="sc-pill-stroke text-[10.5px] text-amber-200">
                    新洗练词条
                  </span>
                  <div className="flex flex-col gap-0.5">
                    {pendingReforgePreview.newAffixes.map((af, idx) => (
                      <span
                        key={`new_${af.kind}_${idx}`}
                        className="sc-pill-stroke inline-flex items-center rounded-lg border border-amber-300/60 bg-gradient-to-r from-[#4c1d95] to-[#6d28d9] px-2 py-0.5 text-[10.5px] leading-tight text-cyan-200"
                      >
                        {renderEmojiSafeText(formatGearAffixChip(af))}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <JuicyButton
                  data-testid="btn-reforge-keep-old"
                  variant="slate"
                  size="sm"
                  onClick={() => onConfirmReforge(false)}
                  className="min-h-[44px] w-full"
                  faceClassName="px-2 py-1 whitespace-nowrap"
                  labelClassName="gap-1 text-xs whitespace-nowrap"
                >
                  <span className="sc-emoji">↩️</span>
                  <span>保留原词条</span>
                </JuicyButton>

                <JuicyButton
                  data-testid="btn-reforge-use-new"
                  variant="green"
                  size="sm"
                  onClick={() => onConfirmReforge(true)}
                  className="min-h-[44px] w-full"
                  faceClassName="px-2 py-1 whitespace-nowrap"
                  labelClassName="gap-1 text-xs whitespace-nowrap"
                >
                  <span className="sc-emoji">✅</span>
                  <span>替换新词条</span>
                </JuicyButton>
              </div>
            </div>
          ) : (
            <div
              key={`affix_${forgeFlashTick}`}
              data-testid="gear-modal-affixes"
              className="flex flex-col gap-1.5 rounded-2xl border-2 border-[#1e2a4a] bg-[#0f162c]/95 px-2.5 py-2"
            >
              <div className="flex items-center justify-between whitespace-nowrap text-[11px]">
                <span className="font-bold text-slate-300">
                  战术副词条 ({affixes.length}条)
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-fuchsia-300">
                  <CrystalIcon size={12} />
                  <span>持有晶石 {crystals}</span>
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {affixes.map((af, idx) => (
                  <span
                    key={`${af.kind}_${idx}`}
                    className="sc-pill-stroke inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-purple-400/55 bg-gradient-to-b from-[#311d5c] to-[#1d1138] px-2.5 py-0.5 text-[11px] text-cyan-200 shadow-xs"
                  >
                    {renderEmojiSafeText(formatGearAffixChip(af))}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Target-Set Picker for Set Conversion (All 8 Gear Sets!) */}
          {forgeUnlocked && setPickerOpen && (
            <div
              data-testid="set-convert-picker"
              className="flex flex-col gap-1.5 rounded-2xl border-2 border-sky-300/80 bg-[#0d1730]/96 p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="sc-pill-stroke text-xs text-sky-200">
                  🔄 选择目标共鸣套装 (12大套装任选)
                </span>
                <button
                  type="button"
                  data-testid="btn-close-set-picker"
                  onClick={() => onToggleSetPicker(false)}
                  className="sc-pill-stroke flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-slate-800/90 px-2.5 text-[11px] text-slate-200 active:scale-95"
                >
                  收起
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1">
                {availableTargetSets.map((sid) => {
                  const targetSetMeta = GEAR_SET_META[sid];
                  const cnt = setCounts[sid] ?? 0;
                  return (
                    <button
                      key={sid}
                      type="button"
                      data-testid={`btn-pick-set-${sid}`}
                      onClick={() => onPickTargetSet(sid)}
                      className={`flex min-h-[48px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border-2 px-1 py-1 transition-transform active:scale-95 ${targetSetMeta.badgeClass}`}
                    >
                      <span className="inline-flex items-center gap-0.5 whitespace-nowrap text-[10px]">
                        <span className="sc-emoji text-[10px]">{targetSetMeta.icon}</span>
                        <span className="sc-pill-stroke text-white">
                          {targetSetMeta.shortName}
                        </span>
                      </span>
                      <span className="sc-pill-stroke rounded-full bg-black/45 px-1 py-0.5 text-[8.5px] text-amber-200">
                        {cnt}/4
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Reforge Affixes & Convert Set Action Buttons (Gated at Ch.10 Safe Forge) */}
          {!forgeUnlocked ? (
            <div
              data-testid="safe-forge-locked-notice"
              className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-[#121830]/92 px-3 py-2 text-[11px] font-bold text-amber-200"
            >
              <span className="sc-emoji text-xs">🔒</span>
              <span>通关第 9 章解锁【安全洗练词条与套装定向转换】</span>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <JuicyButton
                data-testid="btn-reforge-affixes"
                variant={canAffordReforge ? 'purple' : 'slate'}
                size="sm"
                disabled={Boolean(pendingReforgePreview)}
                onClick={onStartReforge}
                className="min-h-[46px] w-full"
                faceClassName={
                  hasActiveReforgePreview
                    ? 'px-2 py-1 whitespace-nowrap'
                    : 'px-2 py-1.5 whitespace-nowrap'
                }
                labelClassName="flex-col gap-0.5 text-xs whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-1">
                  <span className="sc-emoji text-xs">🔮</span>
                  <span>{pendingReforgePreview ? '请先确认洗练' : '洗练词条'}</span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[10px]">
                  <CoinIcon size={11} />
                  <span className={gold >= REFORGE_GOLD_COST ? 'text-amber-200' : 'text-rose-300'}>
                    {REFORGE_GOLD_COST}
                  </span>
                  <CrystalIcon size={11} />
                  <span
                    className={
                      crystals >= REFORGE_CRYSTAL_COST ? 'text-fuchsia-200' : 'text-rose-300'
                    }
                  >
                    {REFORGE_CRYSTAL_COST}
                  </span>
                </span>
              </JuicyButton>

              <JuicyButton
                data-testid="btn-convert-set"
                variant={canAffordConvert ? 'blue' : 'slate'}
                size="sm"
                disabled={Boolean(pendingReforgePreview)}
                onClick={() => onToggleSetPicker(!setPickerOpen)}
                className="min-h-[46px] w-full"
                faceClassName={
                  hasActiveReforgePreview
                    ? 'px-2 py-1 whitespace-nowrap'
                    : 'px-2 py-1.5 whitespace-nowrap'
                }
                labelClassName="flex-col gap-0.5 text-xs whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-1">
                  <span className="sc-emoji text-xs">🔄</span>
                  <span>{setPickerOpen ? '选择上方套装' : '转换套装'}</span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[10px]">
                  <CoinIcon size={11} />
                  <span
                    className={gold >= SET_CONVERT_GOLD_COST ? 'text-amber-200' : 'text-rose-300'}
                  >
                    {SET_CONVERT_GOLD_COST}
                  </span>
                  <CrystalIcon size={11} />
                  <span
                    className={
                      crystals >= SET_CONVERT_CRYSTAL_COST ? 'text-fuchsia-200' : 'text-rose-300'
                    }
                  >
                    {SET_CONVERT_CRYSTAL_COST}
                  </span>
                </span>
              </JuicyButton>
            </div>
          )}
        </>
      )}
    </div>
  );
};

// ============================================================================
// SUB-MODAL 1: 已穿戴槽位详情、洗练转换与强化面板 (<GearDetailModal />)
// ============================================================================
interface GearDetailModalProps {
  slot: GearSlotId;
  item: GearItemData;
  gold: number;
  crystals: number;
  setCounts: Record<GearSetId, number>;
  upgradeUnlocked: boolean;
  forgeUnlocked: boolean;
  forgeFlashTick: number;
  pendingReforgePreview: PendingReforgePreview | null;
  setPickerOpen: boolean;
  relicAscendPreview: RelicAscendPreview | null;
  mergeFodders: GearItemData[];
  onClose: () => void;
  onOpenCodexInspect: (item: GearItemData) => void;
  onInspectSet: (setId: GearSetId) => void;
  onStartReforge: () => void;
  onConfirmReforge: (useNew: boolean) => void;
  onToggleSetPicker: (open: boolean) => void;
  onPickTargetSet: (desiredSetId: GearSetId) => void;
  onAscendRelic: (mode: RelicAscendMode) => void;
  onTargetedMerge: () => void;
  onUpgrade: (slot: GearSlotId, steps: 1 | 5) => void;
  upgradeFlashText: string | null;
}

const GearDetailModal: React.FC<GearDetailModalProps> = ({
  slot,
  item,
  gold,
  crystals,
  setCounts,
  upgradeUnlocked,
  forgeUnlocked,
  forgeFlashTick,
  pendingReforgePreview,
  setPickerOpen,
  relicAscendPreview,
  mergeFodders,
  onClose,
  onOpenCodexInspect,
  onInspectSet,
  onStartReforge,
  onConfirmReforge,
  onToggleSetPicker,
  onPickTargetSet,
  onAscendRelic,
  onTargetedMerge,
  onUpgrade,
  upgradeFlashText,
}) => {
  const meta = GEAR_META[slot];
  const displayName = getGearDisplayName(item);
  const iconPath = getGearIconPath(item);
  const tierMeta = TIER_META[item.tier];
  const tierStyle = TIER_CARD_STYLES[item.tier];
  const curStat = computePieceStat(item);
  const maxLv = GEAR_TIER_MAX_LEVEL[item.tier];
  const isAtTierCap = item.level >= maxLv;
  const isRelicAscendCap = Boolean(relicAscendPreview?.eligible);
  const hasActiveReforgePreview = Boolean(pendingReforgePreview);
  const nextTier = item.tier < 5 ? ((item.tier + 1) as GearTier) : null;
  const nextMax = nextTier ? GEAR_TIER_MAX_LEVEL[nextTier] : maxLv;
  const nextStat = computePieceStat({ ...item, level: item.level + 1 });
  const statLabel = meta.statType === 'atk' ? '攻击力' : '生命上限';

  const cost1 = getGearUpgradeCost(item);
  const canAfford1 = upgradeUnlocked && !isAtTierCap && gold >= cost1;
  const multi5 = computeMultiStepUpgradePreview(item, gold, 5);
  const fiveStepGain =
    computePieceStat({ ...item, level: multi5.targetLevel }) - curStat;
  const isEpicAwakened = item.tier >= 3;
  const secondaryTraitChip = formatGearSlotSecondaryChip(slot, item.tier);

  return (
    <div
      data-testid="modal-gear-detail"
      onClick={onClose}
      className="safe-modal-overlay fixed inset-0 z-[60] flex items-center justify-center bg-[#060914]/86 px-3 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`animate-modal-pop sc-card relative flex max-h-full w-full max-w-[376px] flex-col overflow-hidden ${
          hasActiveReforgePreview ? 'gap-1.5 p-2.5' : 'gap-2.5 p-3.5'
        }`}
      >
        {/* Modal Header */}
        <div className="flex shrink-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {item.relicId ? (
              <span className="sc-pill-stroke shrink-0 whitespace-nowrap rounded-full border-2 border-[#ffe066] bg-gradient-to-r from-[#dc2626] via-[#d97706] to-[#b91c1c] px-2 py-0.5 text-[11px] text-amber-100">
                S神装
              </span>
            ) : (
              <span
                style={{ backgroundColor: tierMeta.colorHex }}
                className="sc-pill-stroke shrink-0 whitespace-nowrap rounded-full border-2 border-[#120c22] px-2 py-0.5 text-[11px] text-white"
              >
                {tierMeta.name}品阶
              </span>
            )}
            <h3 className="sc-title-stroke truncate whitespace-nowrap text-base text-amber-200">
              {displayName}
            </h3>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              data-testid="btn-gear-codex"
              onClick={() => onOpenCodexInspect(item)}
              className="flex min-h-[44px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-xl border-2 border-[#120c22] bg-gradient-to-b from-[#6d28d9] to-[#4c1d95] px-2.5 py-1.5 text-xs shadow-[0_3px_0_#2e1065] transition-transform active:scale-95"
            >
              <CodexBookIcon size={15} />
              <span className="sc-pill-stroke text-amber-100">百科</span>
            </button>

            <JuicyButton
              data-testid="btn-close-gear-detail"
              variant="crimson"
              size="icon"
              aria-label="关闭装备详情"
              onClick={onClose}
              className="min-h-[46px] min-w-[46px] shrink-0"
            >
              ✕
            </JuicyButton>
          </div>
        </div>

        <div
          className={`flex min-h-0 flex-1 flex-col overflow-y-auto ${
            hasActiveReforgePreview ? 'gap-1.5' : 'gap-2.5'
          }`}
        >
          {/* Gear Showcase Card + Level & Stat Growth + 6-Slot Inherent Secondary Trait */}
          <div
            className={`relative flex items-center gap-3 rounded-2xl border-2 border-[#11162b] bg-[#10162b]/90 ${
              hasActiveReforgePreview ? 'p-2' : 'p-2.5'
            }`}
          >
            <div
              className={`relative flex shrink-0 items-center justify-center rounded-2xl border-[2.5px] bg-gradient-to-b ${
                hasActiveReforgePreview ? 'h-14 w-14 p-0.5' : 'h-17 w-17 p-1.5'
              } ${tierStyle.bg} ${tierStyle.border} ${
                item.relicId ? 'ring-2 ring-[#ffe066]' : ''
              }`}
            >
              <img
                src={iconPath}
                alt={displayName}
                className="h-13 w-13 object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.75)]"
              />
              <span className="sc-pill-stroke absolute -bottom-2 whitespace-nowrap rounded-full border border-[#120c22] bg-[#0b1021] px-2 py-0.5 text-[10px] text-amber-300">
                Lv.{item.level}/{maxLv}
              </span>
            </div>

            <div className={`flex min-w-0 flex-1 flex-col ${hasActiveReforgePreview ? 'gap-0.5' : 'gap-1'}`}>
              <div className="flex items-center justify-between gap-1 whitespace-nowrap">
                <span className="text-xs font-bold text-slate-300">当前主属性</span>
                <span className="sc-pill-stroke rounded-full border border-emerald-950 bg-emerald-600 px-2.5 py-0.5 text-xs text-white">
                  +{curStat} {statLabel}
                </span>
              </div>

              {/* 6-Slot Inherent Secondary Specialty Trait (scales T1 -> T5) */}
              <div className="flex items-center justify-between gap-1 whitespace-nowrap">
                <span className="text-[10.5px] font-bold text-slate-400">部位特化</span>
                <span
                  data-testid="gear-slot-secondary-chip"
                  className="sc-pill-stroke rounded-full border border-cyan-400/50 bg-cyan-950/80 px-2 py-0.5 text-[10.5px] text-cyan-200"
                >
                  {renderEmojiSafeText(secondaryTraitChip)}
                </span>
              </div>

              {isAtTierCap ? (
                <div className="flex items-center justify-between gap-1 whitespace-nowrap">
                  <span className="text-[11px] font-bold text-slate-400">当前上限</span>
                  <span className="sc-pill-stroke text-[11px] text-cyan-200">
                    {isRelicAscendCap
                      ? `Lv.${maxLv}/${maxLv}（升阶至 Lv.${nextMax}）`
                      : nextTier
                        ? `Lv.${maxLv}/${maxLv}（升品至 Lv.${nextMax}）`
                        : `已达满级 Lv.${maxLv}/${maxLv}`}
                  </span>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-1 whitespace-nowrap">
                  <span className="text-[11px] font-bold text-slate-400">
                    下级预览 (Lv.{item.level + 1}/{maxLv})
                  </span>
                  <span className="sc-pill-stroke text-xs text-emerald-300">
                    +{nextStat} (▲+{nextStat - curStat})
                  </span>
                </div>
              )}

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
            className={`flex items-center justify-between gap-2 rounded-2xl border-2 ${
              hasActiveReforgePreview ? 'px-2.5 py-1' : 'px-3 py-2'
            } ${
              isEpicAwakened
                ? 'border-[#ffe066] bg-gradient-to-r from-[#581c87] via-[#7e22ce] to-[#b45309] shadow-[0_3px_12px_rgba(168,85,247,0.4)]'
                : 'border-[#222c4a] bg-[#131a30]/90'
            }`}
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="sc-emoji text-sm">{isEpicAwakened ? '⚡' : '🔒'}</span>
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

          {/* S-Relic Morph + Dual-Route Ascension + Set Imprint + Safe Reforge & Set Picker Furnace */}
          <GearSetAndAffixFurnace
            item={item}
            gold={gold}
            crystals={crystals}
            setCounts={setCounts}
            forgeUnlocked={forgeUnlocked}
            forgeFlashTick={forgeFlashTick}
            pendingReforgePreview={pendingReforgePreview}
            setPickerOpen={setPickerOpen}
            relicAscendPreview={relicAscendPreview}
            mergeFodders={mergeFodders}
            onInspectSet={onInspectSet}
            onStartReforge={onStartReforge}
            onConfirmReforge={onConfirmReforge}
            onToggleSetPicker={onToggleSetPicker}
            onPickTargetSet={onPickTargetSet}
            onAscendRelic={onAscendRelic}
            onTargetedMerge={onTargetedMerge}
          />

          {/* Tier Max Level Cap Action Guidance */}
          {isAtTierCap && !isRelicAscendCap && (
            <div
              data-testid="gear-tier-cap-hint"
              className="flex items-center justify-center gap-1.5 rounded-xl border border-cyan-300/65 bg-gradient-to-r from-amber-950/85 via-[#132540]/95 to-cyan-950/85 px-3 py-2 text-center text-[11px] font-bold text-amber-200"
            >
              <span className="sc-emoji text-xs">✨</span>
              <span>
                {nextTier
                  ? `当前品质已满级（三合一升品可突破至 Lv.${nextMax}）`
                  : `当前神话品质已达最高等级 (Lv.${maxLv}/${maxLv})`}
              </span>
            </div>
          )}

          {/* Bottom Upgrade Action Buttons: [+1级] & [连升5级] (Gated at Ch.2) */}
          {!upgradeUnlocked ? (
            <div
              data-testid="gear-upgrade-locked-hint"
              className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/50 bg-[#121830]/92 px-3 py-2 text-center text-xs font-bold text-amber-200"
            >
              <span className="sc-emoji">🔒</span>
              <span>通关第 1 章解锁【装备金币强化】</span>
            </div>
          ) : isAtTierCap && isRelicAscendCap ? null : isAtTierCap ? (
            nextTier && !item.relicId && mergeFodders.length === 2 ? (
              <div className="pt-0.5">
                <JuicyButton
                  data-testid="btn-gear-cap-merge"
                  variant={hasActiveReforgePreview ? 'slate' : 'gold'}
                  size="md"
                  disabled={hasActiveReforgePreview}
                  onClick={onTargetedMerge}
                  className="w-full"
                  faceClassName="px-3 py-1.5 whitespace-nowrap"
                  labelClassName="flex-col gap-0.5 text-xs whitespace-nowrap"
                >
                  <span className="inline-flex items-center gap-1">
                    <span className="sc-emoji text-xs">✨</span>
                    <span>立即三合一升品</span>
                  </span>
                  <span className="rounded-full bg-black/45 px-2 py-0.5 text-[10px] text-amber-200">
                    突破等级上限至 Lv.{nextMax}
                  </span>
                </JuicyButton>
              </div>
            ) : null
          ) : (
            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <JuicyButton
                data-testid="btn-gear-upgrade-1"
                variant={canAfford1 ? 'green' : 'slate'}
                size="md"
                onClick={() => onUpgrade(slot, 1)}
                className="w-full"
                faceClassName="px-2 py-1.5 whitespace-nowrap"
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
                faceClassName="px-2 py-1.5 whitespace-nowrap"
                labelClassName="flex-col gap-0.5 text-xs whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-1">
                  <span className="sc-emoji text-xs">⚡</span>
                  <span>
                    连升 {multi5.steps < 5 ? `${multi5.steps}级` : '5级'}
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
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// SUB-MODAL 2: 背包物品对比 / 洗练转换 / 锁定 / 无损换装 / 单件熔炼 (<BagCompareModal />)
// ============================================================================
interface BagCompareModalProps {
  bagItem: GearItemData;
  equippedItem: GearItemData | null;
  gold: number;
  crystals: number;
  setCounts: Record<GearSetId, number>;
  forgeUnlocked: boolean;
  forgeFlashTick: number;
  pendingReforgePreview: PendingReforgePreview | null;
  setPickerOpen: boolean;
  relicAscendPreview: RelicAscendPreview | null;
  mergeFodders: GearItemData[];
  onClose: () => void;
  onOpenCodexInspect: (item: GearItemData) => void;
  onInspectSet: (setId: GearSetId) => void;
  onStartReforge: () => void;
  onConfirmReforge: (useNew: boolean) => void;
  onToggleSetPicker: (open: boolean) => void;
  onPickTargetSet: (desiredSetId: GearSetId) => void;
  onAscendRelic: (mode: RelicAscendMode) => void;
  onTargetedMerge: () => void;
  onToggleLock: (uid: string) => void;
  onEquip: (uid: string) => void;
  onSmelt: (uid: string) => void;
}

const BagCompareModal: React.FC<BagCompareModalProps> = ({
  bagItem,
  equippedItem,
  gold,
  crystals,
  setCounts,
  forgeUnlocked,
  forgeFlashTick,
  pendingReforgePreview,
  setPickerOpen,
  relicAscendPreview,
  mergeFodders,
  onClose,
  onOpenCodexInspect,
  onInspectSet,
  onStartReforge,
  onConfirmReforge,
  onToggleSetPicker,
  onPickTargetSet,
  onAscendRelic,
  onTargetedMerge,
  onToggleLock,
  onEquip,
  onSmelt,
}) => {
  const meta = GEAR_META[bagItem.slot];
  const statLabel = meta.statType === 'atk' ? '攻击' : '生命';
  const eqMaxLv = equippedItem ? GEAR_TIER_MAX_LEVEL[equippedItem.tier] : 0;
  const candMaxLv = GEAR_TIER_MAX_LEVEL[bagItem.tier];
  const inheritedLevel = equippedItem
    ? Math.min(candMaxLv, Math.max(bagItem.level, equippedItem.level))
    : Math.min(candMaxLv, bagItem.level);
  const candidateInherited: GearItemData = { ...bagItem, level: inheritedLevel };

  const eqStat = equippedItem ? computePieceStat(equippedItem) : 0;
  const candStat = computePieceStat(candidateInherited);
  const diffStat = candStat - eqStat;
  const smeltReward = getGearSmeltReward(bagItem);

  const eqStyle = equippedItem ? TIER_CARD_STYLES[equippedItem.tier] : null;
  const candStyle = TIER_CARD_STYLES[bagItem.tier];

  const eqDisplayName = equippedItem ? getGearDisplayName(equippedItem) : '';
  const candDisplayName = getGearDisplayName(bagItem);
  const eqIconPath = equippedItem ? getGearIconPath(equippedItem) : '';
  const candIconPath = getGearIconPath(bagItem);
  const candSecondaryChip = formatGearSlotSecondaryChip(bagItem.slot, bagItem.tier);

  return (
    <div
      data-testid="modal-bag-compare"
      onClick={onClose}
      className="safe-modal-overlay fixed inset-0 z-[60] flex items-center justify-center bg-[#060914]/86 px-3 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-pop sc-card relative flex max-h-full w-full max-w-[378px] flex-col gap-1.5 overflow-y-auto p-3"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
            <span className="sc-emoji shrink-0 text-base">⚖️</span>
            <h3 className="sc-title-stroke min-w-0 truncate text-base text-amber-200">
              装备对比 · {candDisplayName}
            </h3>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              data-testid="btn-bag-codex-inspect"
              aria-label={`查看${candDisplayName}百科详情`}
              onClick={() => onOpenCodexInspect(bagItem)}
              className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 border-[#120c22] bg-gradient-to-b from-[#6d28d9] to-[#4c1d95] px-2.5 py-1.5 text-xs shadow-[0_3px_0_#2e1065] transition-transform active:scale-95"
            >
              <CodexBookIcon size={15} />
              <span className="sc-pill-stroke text-amber-100">?</span>
            </button>

            <JuicyButton
              data-testid="btn-close-bag-compare"
              variant="crimson"
              size="icon"
              aria-label="关闭装备对比"
              onClick={onClose}
              className="min-h-[46px] min-w-[46px] shrink-0"
            >
              ✕
            </JuicyButton>
          </div>
        </div>

        {/* Side-by-Side Comparison: [当前穿戴/空置] vs [候选装备 (无损继承等级)] */}
        <div className="grid grid-cols-2 gap-2">
          {/* Left: Currently Equipped OR Empty Slot */}
          <div className="flex flex-col items-center justify-center gap-1 rounded-2xl border-2 border-[#1c2542] bg-[#10162a]/92 p-2">
            {equippedItem && eqStyle ? (
              <>
                <div className="flex items-center gap-1 whitespace-nowrap">
                  <span className="sc-pill-stroke rounded-full bg-slate-700/90 px-2 py-0.5 text-[10px] text-slate-200">
                    当前穿戴
                  </span>
                  {equippedItem.relicId && (
                    <span className="sc-pill-stroke rounded-full border border-[#ffe066] bg-[#dc2626] px-1.5 py-0.5 text-[9px] text-amber-100">
                      S神装
                    </span>
                  )}
                </div>

                <div
                  className={`relative flex h-14 w-14 items-center justify-center rounded-2xl border-2 bg-gradient-to-b p-1.5 ${eqStyle.bg} ${eqStyle.border} ${
                    equippedItem.relicId ? 'ring-1 ring-[#ffe066]' : ''
                  }`}
                >
                  <img
                    src={eqIconPath}
                    alt={eqDisplayName}
                    className="h-11 w-11 object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.7)]"
                  />
                  {equippedItem.setId && (
                    <span className="sc-emoji absolute -top-1 -right-1 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-black bg-[#0d1326] text-[10px]">
                      {GEAR_SET_META[equippedItem.setId].icon}
                    </span>
                  )}
                </div>

                <span
                  style={{ color: TIER_META[equippedItem.tier].colorHex }}
                  className="sc-pill-stroke max-w-full truncate whitespace-nowrap text-[11px]"
                >
                  {eqDisplayName} · Lv.{equippedItem.level}/{eqMaxLv}
                </span>

                <span className="sc-pill-stroke whitespace-nowrap rounded-full border border-black/75 bg-[#1b2440] px-2.5 py-0.5 text-xs text-slate-100">
                  +{eqStat} {statLabel}
                </span>

                <span className="sc-pill-stroke max-w-full truncate whitespace-nowrap rounded-full bg-cyan-950/80 px-2 py-0.5 text-[9px] text-cyan-200">
                  {renderEmojiSafeText(
                    formatGearSlotSecondaryChip(equippedItem.slot, equippedItem.tier),
                  )}
                </span>
              </>
            ) : (
              <>
                <span className="sc-pill-stroke rounded-full bg-slate-700/90 px-2 py-0.5 text-[10px] text-slate-200">
                  当前槽位空置
                </span>
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-dashed border-slate-600/80 bg-[#0b1020]">
                  <span className="sc-emoji text-2xl opacity-60">🛡️</span>
                </div>
                <span className="sc-pill-stroke text-[11px] text-slate-300">
                  {meta.name} · 待穿戴
                </span>
                <span className="text-[10px] font-bold text-emerald-300">穿戴立即生效</span>
              </>
            )}
          </div>

          {/* Right: Candidate with Lossless Slot Level Inheritance */}
          <div className="relative flex flex-col items-center gap-1 rounded-2xl border-2 border-amber-400/75 bg-[#151d38]/95 p-2">
            <div className="flex items-center gap-1 whitespace-nowrap">
              {bagItem.locked && <span className="sc-emoji text-xs">🔒</span>}
              <span className="sc-pill-stroke rounded-full bg-amber-600/90 px-2 py-0.5 text-[10px] text-amber-100">
                候选装备
              </span>
              {bagItem.relicId && (
                <span className="sc-pill-stroke rounded-full border border-[#ffe066] bg-gradient-to-r from-[#dc2626] to-[#d97706] px-1.5 py-0.5 text-[9px] text-amber-100">
                  S神装
                </span>
              )}
            </div>

            <div
              className={`relative flex h-14 w-14 items-center justify-center rounded-2xl border-2 bg-gradient-to-b p-1.5 ${candStyle.bg} ${candStyle.border} ${
                bagItem.relicId ? 'ring-2 ring-[#ffe066]' : ''
              }`}
            >
              <img
                src={candIconPath}
                alt={candDisplayName}
                className="h-11 w-11 object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.7)]"
              />
              {bagItem.setId && (
                <span className="sc-emoji absolute -top-1 -right-1 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-black bg-[#0d1326] text-[10px]">
                  {GEAR_SET_META[bagItem.setId].icon}
                </span>
              )}
            </div>

            <span
              style={{ color: TIER_META[bagItem.tier].colorHex }}
              className="sc-pill-stroke max-w-full truncate whitespace-nowrap text-[11px]"
            >
              {TIER_META[bagItem.tier].name} ·{' '}
              {equippedItem ? `继承Lv.${inheritedLevel}/${candMaxLv}` : `Lv.${inheritedLevel}/${candMaxLv}`}
            </span>

            {/* Real Inherited Stat + Green-Up / Red-Down Delta Capsule */}
            <div className="flex items-center gap-1 whitespace-nowrap">
              <span className="sc-pill-stroke rounded-full border border-black/75 bg-[#1b2440] px-2 py-0.5 text-xs text-white">
                +{candStat}
              </span>
              <span
                data-testid="bag-compare-delta-chip"
                className={`sc-pill-stroke rounded-full border border-[#120c22] px-1.5 py-0.5 text-[10.5px] ${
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

            <span className="sc-pill-stroke max-w-full truncate whitespace-nowrap rounded-full bg-cyan-950/80 px-2 py-0.5 text-[9px] text-cyan-200">
              {renderEmojiSafeText(candSecondaryChip)}
            </span>
          </div>
        </div>

        {/* Candidate Item S-Relic Morph + Dual-Route Ascension + Set Imprint + Safe Reforge & Set Picker */}
        <GearSetAndAffixFurnace
          item={bagItem}
          gold={gold}
          crystals={crystals}
          setCounts={setCounts}
          forgeUnlocked={forgeUnlocked}
          forgeFlashTick={forgeFlashTick}
          pendingReforgePreview={pendingReforgePreview}
          setPickerOpen={setPickerOpen}
          relicAscendPreview={relicAscendPreview}
          mergeFodders={mergeFodders}
          onInspectSet={onInspectSet}
          onStartReforge={onStartReforge}
          onConfirmReforge={onConfirmReforge}
          onToggleSetPicker={onToggleSetPicker}
          onPickTargetSet={onPickTargetSet}
          onAscendRelic={onAscendRelic}
          onTargetedMerge={onTargetedMerge}
        />

        {/* Lossless Inheritance Note Strip */}
        <div className="flex items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-[#1e294b] bg-[#0e1428] px-2.5 py-1 text-[10.5px]">
          <span className="sc-emoji text-xs">✨</span>
          <span className="font-bold text-cyan-200">
            {equippedItem
              ? `换装无损继承部位强化等级 (Lv.${inheritedLevel}/${candMaxLv})`
              : `穿戴到空置槽位即可立即生效 (Lv.${inheritedLevel}/${candMaxLv})`}
          </span>
        </div>

        {/* Action Row 1: [🔒 锁定/🔓 解锁] + [⚡ 无损换装/立即穿戴] */}
        <div className="grid grid-cols-2 gap-2">
          <JuicyButton
            data-testid="btn-bag-lock"
            variant={bagItem.locked ? 'gold' : 'slate'}
            size="sm"
            onClick={() => onToggleLock(bagItem.uid)}
            className="w-full"
            faceClassName="px-2.5 py-1.5 whitespace-nowrap"
            labelClassName="text-xs whitespace-nowrap"
          >
            <span
              className={
                bagItem.locked
                  ? 'inline-flex h-5 w-5 items-center justify-center rounded-full border border-black/80 bg-[#120c22]/85'
                  : 'inline-flex items-center justify-center'
              }
            >
              <span className="sc-emoji drop-shadow-[0_1.5px_2px_rgba(0,0,0,0.92)]">
                {bagItem.locked ? '🔓' : '🔒'}
              </span>
            </span>
            <span>{bagItem.locked ? '解锁装备' : '锁定保护'}</span>
          </JuicyButton>

          <JuicyButton
            data-testid="btn-bag-equip"
            variant={diffStat >= 0 || Boolean(bagItem.relicId) ? 'green' : 'blue'}
            size="sm"
            disabled={Boolean(pendingReforgePreview)}
            onClick={() => onEquip(bagItem.uid)}
            className="w-full"
            faceClassName="px-2.5 py-1.5 whitespace-nowrap"
            labelClassName="text-xs whitespace-nowrap"
          >
            <span className="sc-emoji">⚡</span>
            <span>{equippedItem ? '无损换装' : '立即穿戴'}</span>
          </JuicyButton>
        </div>

        {/* Action Row 2: [🔥 熔炼 +X🪙 +Y🔮] (Disabled when locked to prevent accidental dismantle!) */}
        <JuicyButton
          data-testid="btn-bag-smelt"
          variant={bagItem.locked ? 'slate' : 'crimson'}
          size="sm"
          disabled={Boolean(bagItem.locked)}
          onClick={() => onSmelt(bagItem.uid)}
          className="w-full"
          faceClassName="px-3 py-1.5 whitespace-nowrap"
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
      className="safe-modal-overlay fixed inset-0 z-[60] flex items-center justify-center bg-[#060914]/86 px-3.5 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-pop sc-card relative flex max-h-full w-full max-w-[374px] flex-col gap-2.5 overflow-y-auto p-4"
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
            className="min-h-[46px] min-w-[46px] shrink-0"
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
              背包已满 ({MAX_INVENTORY_CAPACITY}/{MAX_INVENTORY_CAPACITY})！未扣秘术宝石，请先熔炼腾出空位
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
            自动保留已锁定装备、S神装及属性更高的装备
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
// MAIN COMPONENT: 6部位套装共鸣·安全洗练·神装升阶·80格装备阁 (<EquipmentSheet />)
// ============================================================================
export const EquipmentSheet: React.FC = () => {
  const save = useGameStore((s) => s.save);
  const freeChestAvailable = useGameStore((s) => s.freeChestAvailable);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const upgradeEquippedSlot = useGameStore((s) => s.upgradeEquippedSlot);
  const mergeThreeInOne = useGameStore((s) => s.mergeThreeInOne);
  const getMergeFodderPreview = useGameStore((s) => s.getMergeFodderPreview);
  const smartBatchMerge = useGameStore((s) => s.smartBatchMerge);
  const openTreasureChest = useGameStore((s) => s.openTreasureChest);
  const equipInventoryItem = useGameStore((s) => s.equipInventoryItem);
  const toggleLockInventoryItem = useGameStore((s) => s.toggleLockInventoryItem);
  const smeltInventoryItem = useGameStore((s) => s.smeltInventoryItem);
  const batchSmeltInventory = useGameStore((s) => s.batchSmeltInventory);
  const sortInventory = useGameStore((s) => s.sortInventory);
  const setAutoSmeltTier1 = useGameStore((s) => s.setAutoSmeltTier1);
  const startReforgePreview = useGameStore((s) => s.startReforgePreview);
  const confirmReforgePreview = useGameStore((s) => s.confirmReforgePreview);
  const convertGearSet = useGameStore((s) => s.convertGearSet);
  const ascendRelicGear = useGameStore((s) => s.ascendRelicGear);
  const getRelicAscendPreview = useGameStore((s) => s.getRelicAscendPreview);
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
  const [setPickerOpen, setSetPickerOpen] = useState(false);
  const [batchSmeltOpen, setBatchSmeltOpen] = useState(false);
  const [batchMaxTier, setBatchMaxTier] = useState<1 | 2>(1);
  const [batchKeepMergeable, setBatchKeepMergeable] = useState(false);
  const [fullBagBlockedAlert, setFullBagBlockedAlert] = useState(false);
  const [vaultToast, setVaultToast] = useState<VaultToast | null>(null);
  const [forgeFlashTick, setForgeFlashTick] = useState(0);
  const [setsExpanded, setSetsExpanded] = useState(false);

  const timersRef = useRef<number[]>([]);
  const bagRef = useRef<HTMLDivElement>(null);

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearAllTimers();
  }, [clearAllTimers]);

  const showToast = useCallback(
    (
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
    },
    [],
  );

  const triggerSlotBounce = useCallback((slot: GearSlotId) => {
    setBouncingSlot(slot);
    const tid = window.setTimeout(() => {
      setBouncingSlot((prev) => (prev === slot ? null : prev));
    }, 340);
    timersRef.current.push(tid);
  }, []);

  const triggerChestBurst = useCallback(() => {
    clearAllTimers();
    setChestStage('implode');
    soundDirector.playButtonDown();
    const tReveal = window.setTimeout(() => {
      setChestStage('reveal');
      soundDirector.playVictoryFanfare();
    }, 95);
    timersRef.current.push(tReveal);
  }, [clearAllTimers]);

  const inspectedActiveUid =
    detailSlot !== null
      ? (save.equipped[detailSlot]?.uid ?? null)
      : selectedBagUid !== null
        ? selectedBagUid
        : null;
  const hasActiveModalReforgePreview = Boolean(
    inspectedActiveUid &&
      save.pendingReforgePreview &&
      save.pendingReforgePreview.targetUid === inspectedActiveUid,
  );

  // Intercept Android Hardware Back & Escape when any vault modal, sub-dialog, or chest ceremony is open
  useEffect(() => {
    if (
      chestStage === 'idle' &&
      detailSlot === null &&
      selectedBagUid === null &&
      !batchSmeltOpen &&
      !setPickerOpen
    ) {
      return;
    }
    const handleDismissLayer = (ev: Event) => {
      const st = useGameStore.getState();
      if (ev.defaultPrevented || st.quickInspectEntryId || st.settingsOpen || st.codexOpen) {
        return;
      }
      ev.preventDefault();
      if (setPickerOpen) {
        setSetPickerOpen(false);
        return;
      }
      if (hasActiveModalReforgePreview) {
        confirmReforgePreview(false);
        showToast('amber', '↩️', '已保留原副词条');
        return;
      }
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
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      handleDismissLayer(ev);
    };
    window.addEventListener('arcane-back-press', handleDismissLayer);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('arcane-back-press', handleDismissLayer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    batchSmeltOpen,
    chestStage,
    confirmReforgePreview,
    detailSlot,
    hasActiveModalReforgePreview,
    selectedBagUid,
    setPickerOpen,
    showToast,
    triggerChestBurst,
  ]);

  const activeMageId = save.activeMageId ?? 'arcane_apprentice';
  const activeMageMeta = MAGE_HERO_META[activeMageId] ?? MAGE_HERO_META.arcane_apprentice;
  const activeMageState = (save.mages ?? buildDefaultMagesRecord())[activeMageId];
  const activeMageStars = activeMageState?.stars ?? 1;
  const isMagesUnlocked = isMagesTabUnlocked(save);
  const isSummonUnlocked = isSummonTabUnlocked(save);
  const upgradeUnlocked = isGearUpgradeUnlocked(save);
  const chestUnlocked = isTreasureChestUnlocked(save);
  const forgeUnlocked = isGearForgeUnlocked(save);

  const heroStats = useMemo(() => computeHeroTotalStats(save), [save]);
  const setCounts = useMemo(() => computeEquippedSetCounts(save.equipped), [save.equipped]);
  const orderedSetIds = useMemo(
    () =>
      [...ALL_GEAR_SET_IDS].sort((a, b) => {
        const diff = (setCounts[b] ?? 0) - (setCounts[a] ?? 0);
        return diff !== 0 ? diff : ALL_GEAR_SET_IDS.indexOf(a) - ALL_GEAR_SET_IDS.indexOf(b);
      }),
    [setCounts],
  );
  const { mergeCount, smartBagMergeCount, mergeableKeys } = useMemo(
    () => getGearMergeSummary(save),
    [save],
  );

  const awakenedSlots = useMemo(
    () => ALL_GEAR_SLOTS.filter((slot) => (save.equipped[slot]?.tier ?? 0) >= 3),
    [save.equipped],
  );


  const selectedBagItem = useMemo(
    () =>
      selectedBagUid
        ? (save.inventory.find((it) => it.uid === selectedBagUid) ?? null)
        : null,
    [save.inventory, selectedBagUid],
  );

  const detailEquippedItem = detailSlot !== null ? (save.equipped[detailSlot] ?? null) : null;

  const detailMergeFodders = useMemo(
    () =>
      detailSlot !== null && detailEquippedItem
        ? getMergeFodderPreview({ location: 'equipped', slot: detailSlot })
        : [],
    [detailEquippedItem, detailSlot, getMergeFodderPreview, save],
  );

  const detailRelicAscendPreview = useMemo(
    () =>
      detailSlot !== null && detailEquippedItem?.relicId
        ? getRelicAscendPreview({ location: 'equipped', slot: detailSlot })
        : null,
    [detailEquippedItem, detailSlot, getRelicAscendPreview, save],
  );

  const bagMergeFodders = useMemo(
    () =>
      selectedBagItem !== null
        ? getMergeFodderPreview({ location: 'bag', uid: selectedBagItem.uid })
        : [],
    [getMergeFodderPreview, save, selectedBagItem],
  );

  const bagRelicAscendPreview = useMemo(
    () =>
      selectedBagItem?.relicId
        ? getRelicAscendPreview({ location: 'bag', uid: selectedBagItem.uid })
        : null,
    [getRelicAscendPreview, save, selectedBagItem],
  );

  const batchCandidates = useMemo(
    () => getBatchSmeltableItems(save, batchMaxTier, batchKeepMergeable),
    [save, batchMaxTier, batchKeepMergeable],
  );

  const handleSlotTap = (slot: GearSlotId) => {
    soundDirector.unlock();
    const piece = save.equipped[slot];
    if (!piece) {
      soundDirector.playButtonDown();
      const meta = GEAR_META[slot];
      if (!isGearSlotUnlocked(save, slot)) {
        const reqCh = getGearSlotUnlockChapter(slot);
        showToast('amber', '🔒', `通关第 ${reqCh - 1} 章解锁【${meta.name}】装备槽位`);
      } else {
        showToast('amber', '🛡️', `【${meta.name}】槽位已开启，通关冒险或开箱即可穿戴装备`);
      }
      return;
    }
    soundDirector.playButtonUp();
    setDetailUpgradeFlash(null);
    setSetPickerOpen(false);
    setDetailSlot(slot);
  };

  const handleDetailUpgrade = (slot: GearSlotId, steps: 1 | 5) => {
    soundDirector.unlock();
    if (!upgradeUnlocked) {
      soundDirector.playButtonDown();
      showToast('amber', '🔒', '通关第 1 章解锁【装备金币强化】');
      return;
    }
    const piece = save.equipped[slot];
    if (!piece) return;
    const maxLv = GEAR_TIER_MAX_LEVEL[piece.tier];
    if (piece.level >= maxLv) {
      soundDirector.playButtonDown();
      const nextMax =
        piece.tier < 5 ? GEAR_TIER_MAX_LEVEL[(piece.tier + 1) as GearTier] : maxLv;
      showToast(
        'amber',
        '✨',
        piece.tier < 5
          ? `当前品质已满级（升品可突破至 Lv.${nextMax}）`
          : `当前神话品质已达最高等级 (Lv.${maxLv}/${maxLv})`,
      );
      return;
    }
    const cappedSteps = Math.min(steps, maxLv - piece.level);
    const res = upgradeEquippedSlot(slot, cappedSteps);
    if (!res.ok) {
      soundDirector.playButtonDown();
      showToast('amber', '🪙', '金币不足：可一键熔炼闲置装备或挑战秘境获取');
      return;
    }
    soundDirector.playCoinZipper();
    triggerSlotBounce(slot);
    setDetailUpgradeFlash(`+${res.stepsUpgraded}级! Lv.${res.newLevel}/${maxLv}`);
    const tid = window.setTimeout(() => {
      setDetailUpgradeFlash(null);
    }, 950);
    timersRef.current.push(tid);
  };

  const handleStartReforgeTarget = (
    target: { location: 'equipped'; slot: GearSlotId } | { location: 'bag'; uid: string },
  ) => {
    soundDirector.unlock();
    if (!forgeUnlocked) {
      soundDirector.playButtonDown();
      showToast('amber', '🔒', '通关第 9 章解锁【安全洗练与套装定向转换】');
      return;
    }
    const targetUid =
      target.location === 'equipped' ? save.equipped[target.slot]?.uid : target.uid;
    if (!targetUid) return;
    if (save.pendingReforgePreview && save.pendingReforgePreview.targetUid !== targetUid) {
      confirmReforgePreview(false);
    }
    const latestSave = useGameStore.getState().save;
    if (latestSave.crystals < REFORGE_CRYSTAL_COST) {
      soundDirector.playButtonDown();
      showToast('purple', '🔮', '秘术晶石不足：可通过熔炼闲置装备或通关秘境获取');
      return;
    }
    if (latestSave.gold < REFORGE_GOLD_COST) {
      soundDirector.playButtonDown();
      showToast('amber', '🪙', '金币不足：可通过熔炼闲置装备或挑战秘境获取');
      return;
    }
    const res = startReforgePreview(target);
    if (!res.ok || !res.preview) {
      soundDirector.playButtonDown();
      return;
    }
    soundDirector.playStarStamp(2);
    setSetPickerOpen(false);
    setForgeFlashTick((n) => n + 1);
    showToast('purple', '🔮', '已洗练出新词条，请选择保留原词条或替换新词条');
  };

  const handleConfirmReforge = (
    useNew: boolean,
    slotForBounce?: GearSlotId,
  ) => {
    soundDirector.unlock();
    const res = confirmReforgePreview(useNew);
    if (!res.ok) {
      soundDirector.playButtonDown();
      return;
    }
    if (useNew) {
      soundDirector.playStarStamp(3);
      setForgeFlashTick((n) => n + 1);
      if (slotForBounce) {
        triggerSlotBounce(slotForBounce);
      }
      const summary = (res.updated?.affixes ?? []).map(formatGearAffixChip).join(' · ');
      showToast('emerald', '✅', `已替换新词条：${summary || '词条更新'}`);
    } else {
      soundDirector.playButtonUp();
      showToast('amber', '↩️', '已安全保留原有副词条');
    }
  };

  const handleConvertSetTarget = (
    target: { location: 'equipped'; slot: GearSlotId } | { location: 'bag'; uid: string },
    desiredSetId: GearSetId,
  ) => {
    soundDirector.unlock();
    if (!forgeUnlocked) {
      soundDirector.playButtonDown();
      showToast('amber', '🔒', '通关第 9 章解锁【套装定向转换】');
      return;
    }
    if (save.pendingReforgePreview) {
      soundDirector.playButtonDown();
      showToast('amber', '🔮', '请先确认当前洗练结果');
      return;
    }
    if (save.crystals < SET_CONVERT_CRYSTAL_COST) {
      soundDirector.playButtonDown();
      showToast('purple', '🔮', '秘术晶石不足：可通过熔炼闲置装备或通关秘境获取');
      return;
    }
    if (save.gold < SET_CONVERT_GOLD_COST) {
      soundDirector.playButtonDown();
      showToast('amber', '🪙', '金币不足：可通过熔炼闲置装备或挑战秘境获取');
      return;
    }
    const res = convertGearSet(target, desiredSetId);
    if (!res.ok || !res.updated?.setId) {
      soundDirector.playButtonDown();
      return;
    }
    soundDirector.playStarStamp(2);
    setSetPickerOpen(false);
    setForgeFlashTick((n) => n + 1);
    if (target.location === 'equipped') {
      triggerSlotBounce(target.slot);
    }
    const sm = GEAR_SET_META[res.updated.setId];
    showToast('emerald', sm.icon, `套装印记已定向转换为【${sm.name}】！`);
  };

  const handleAscendRelicTarget = (
    target: { location: 'equipped'; slot: GearSlotId } | { location: 'bag'; uid: string },
    mode: RelicAscendMode = 'auto',
  ) => {
    soundDirector.unlock();
    const targetPiece =
      target.location === 'equipped'
        ? save.equipped[target.slot]
        : save.inventory.find((it) => it.uid === target.uid);
    if (
      targetPiece &&
      save.pendingReforgePreview &&
      save.pendingReforgePreview.targetUid === targetPiece.uid
    ) {
      soundDirector.playButtonDown();
      showToast('amber', '🔮', '请先确认当前洗练结果');
      return;
    }
    const res = ascendRelicGear(target, mode);
    if (!res.ok || !res.updated) {
      soundDirector.playButtonDown();
      showToast('amber', '👑', res.label);
      return;
    }
    soundDirector.playVictoryFanfare();
    soundDirector.playStarStamp(3);
    setForgeFlashTick((n) => n + 1);
    if (target.location === 'equipped') {
      triggerSlotBounce(target.slot);
    }
    showToast('purple', '👑', res.label);
  };

  const handleTargetedMerge = (
    target: { location: 'equipped'; slot: GearSlotId } | { location: 'bag'; uid: string },
  ) => {
    soundDirector.unlock();
    const targetPiece =
      target.location === 'equipped'
        ? save.equipped[target.slot]
        : save.inventory.find((it) => it.uid === target.uid);
    if (
      targetPiece &&
      save.pendingReforgePreview &&
      save.pendingReforgePreview.targetUid === targetPiece.uid
    ) {
      soundDirector.playButtonDown();
      showToast('amber', '🔮', '请先确认当前洗练结果');
      return;
    }
    const res = mergeThreeInOne(target);
    if (!res.merged || !res.resultItem) {
      soundDirector.playButtonDown();
      return;
    }
    soundDirector.playStarStamp(3);
    setSetPickerOpen(false);
    if (target.location === 'equipped') {
      triggerSlotBounce(target.slot);
    } else {
      const stillInBag = useGameStore
        .getState()
        .save.inventory.some((it) => it.uid === res.resultItem!.uid);
      if (stillInBag) {
        setSelectedBagUid(res.resultItem.uid);
      } else {
        setSelectedBagUid(null);
        triggerSlotBounce(res.resultItem.slot);
      }
    }
    setMergeShowcase(res.resultItem);
    const tid = window.setTimeout(() => {
      setMergeShowcase(null);
    }, 1500);
    timersRef.current.push(tid);
    showToast(
      'purple',
      '✨',
      `三合一升品成功：${TIER_META[res.resultItem.tier].name}${getGearDisplayName(res.resultItem)}`,
    );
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

  const handleSmartBatchMerge = () => {
    soundDirector.unlock();
    const res = smartBatchMerge();
    if (res.mergedCount <= 0) {
      soundDirector.playButtonDown();
      showToast('amber', '✨', '背包中暂无满 3 件可批量合成的绿/蓝/紫装');
      return;
    }
    soundDirector.playVictoryFanfare();
    soundDirector.playStarStamp(3);
    showToast('purple', '✨', `一键智能合成完成：共升品 ${res.mergedCount} 件装备！`);
  };

  const handleOpenChestClick = () => {
    if (!chestUnlocked) {
      soundDirector.unlock();
      soundDirector.playButtonDown();
      showToast('amber', '🔒', '通关第 1 章解锁【秘宝金箱与每日免费开箱】');
      return;
    }
    if (chestStage !== 'idle') return;
    const res = openTreasureChest();
    if (res.blockedByFullBag) {
      soundDirector.playWarningSiren();
      setFullBagBlockedAlert(true);
      setBatchSmeltOpen(true);
      // The cleanup dialog already explains the blocked chest and the unchanged balance.
      setVaultToast(null);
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
    soundDirector.unlock();
    if (save.pendingReforgePreview) {
      soundDirector.playButtonDown();
      showToast('amber', '🔮', '请先确认当前洗练结果');
      return;
    }
    const target = save.inventory.find((it) => it.uid === uid);
    soundDirector.playCoinZipper();
    equipInventoryItem(uid);
    setSelectedBagUid(null);
    if (target) {
      triggerSlotBounce(target.slot);
      showToast('emerald', '⚡', `已无损换装：${getGearDisplayName(target)}`);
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
      `已熔炼 ${res.count} 件闲置装备`,
      res.goldGain,
      res.crystalGain,
    );
  };

  const handleSortBag = () => {
    soundDirector.unlock();
    soundDirector.playButtonUp();
    sortInventory();
    showToast('emerald', '↕️', '已按锁定状态与品质整理背包');
  };

  const renderPaperdollSlot = (slot: GearSlotId) => {
    const item = save.equipped[slot] ?? null;
    const meta = GEAR_META[slot];
    const slotUnlocked = isGearSlotUnlocked(save, slot);

    if (!item) {
      const reqCh = getGearSlotUnlockChapter(slot);
      return (
        <button
          key={slot}
          type="button"
          data-testid={`eq-slot-${slot}`}
          onClick={() => handleSlotTap(slot)}
          className={`relative flex h-[78px] w-[76px] cursor-pointer flex-col items-center justify-between rounded-2xl border-[2.5px] p-1 transition-transform active:scale-95 min-[360px]:w-[86px] ${
            slotUnlocked
              ? 'border-dashed border-sky-400/50 bg-[#10172b]/85'
              : 'border-[#1d253d] bg-[#0b1020]/90 opacity-75'
          }`}
        >
          <span
            data-testid={`gear-slot-${slot}`}
            className="flex h-full w-full flex-col items-center justify-between"
          >
            <span className="sc-pill-stroke w-full truncate rounded-md bg-black/50 px-1 py-0.5 text-center text-[8.5px] leading-none text-slate-300">
              {meta.name}
            </span>
            <span className="sc-emoji text-xl opacity-75">
              {slotUnlocked ? '🛡️' : '🔒'}
            </span>
            <span className="sc-pill-stroke w-full truncate rounded-md bg-black/55 px-1 py-0.5 text-center text-[8.5px] leading-none text-amber-200">
              {slotUnlocked ? '空槽·待穿戴' : `第${reqCh}章解锁`}
            </span>
          </span>
        </button>
      );
    }

    const displayName = getGearDisplayName(item);
    const iconPath = getGearIconPath(item);
    const tierStyle = TIER_CARD_STYLES[item.tier];
    const statVal = computePieceStat(item);
    const maxLv = GEAR_TIER_MAX_LEVEL[item.tier];
    const isAtTierCap = item.level >= maxLv;
    const upgradeCost = getGearUpgradeCost(item);
    const canUpgrade = upgradeUnlocked && !isAtTierCap && save.gold >= upgradeCost;
    const isBouncing = bouncingSlot === slot;
    const isPartOfMerge =
      !item.relicId &&
      item.uid !== save.pendingReforgePreview?.targetUid &&
      mergeableKeys.has(`${item.slot}_${item.tier}`);
    const showSetBadge = Boolean(item.setId);

    return (
      <button
        key={slot}
        type="button"
        data-testid={`eq-slot-${slot}`}
        onClick={() => handleSlotTap(slot)}
        className={`relative flex h-[78px] w-[76px] cursor-pointer flex-col items-center justify-between rounded-2xl border-[2.5px] bg-gradient-to-b p-1 transition-transform duration-300 min-[360px]:w-[86px] ${tierStyle.bg} ${tierStyle.border} ${
          item.relicId ? 'ring-2 ring-[#ffe066]/90' : ''
        } ${isBouncing ? 'scale-110 brightness-125' : 'active:scale-95'}`}
      >
        <span
          data-testid={`gear-slot-${slot}`}
          className="flex h-full w-full flex-col items-center justify-between"
        >
          {/* Top Row: Level/Cap + S神装 / Mythic / Upgrade Arrow */}
          <span className="flex w-full items-center justify-between gap-0.5">
            <span className="sc-pill-stroke whitespace-nowrap rounded-md bg-black/50 px-1 py-0.5 text-[9px] leading-none">
              Lv.{item.level}/{maxLv}
            </span>
            {item.relicId ? (
              <span className="sc-pill-stroke whitespace-nowrap rounded-full border border-[#ffe066] bg-gradient-to-r from-[#dc2626] via-[#d97706] to-[#dc2626] px-1 py-0.5 text-[8px] leading-none text-amber-100 shadow-[0_0_6px_rgba(251,191,36,0.5)]">
                S神装
              </span>
            ) : canUpgrade ? (
              <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-[#120c22] bg-[#28d73c] text-[8px] font-black text-white">
                ▲
              </span>
            ) : item.tier >= 5 ? (
              <span className="sc-pill-stroke whitespace-nowrap rounded-full border border-amber-300/80 bg-[#b91c1c] px-1 py-0.5 text-[8px] leading-none text-amber-200">
                神话
              </span>
            ) : null}
          </span>

          {/* Center Crisp Gear / S-Relic Icon + Set Icon Pip + Overlaid Stat Chip */}
          <span className="relative flex items-center justify-center">
            <img
              src={iconPath}
              alt={displayName}
              className="h-8.5 w-8.5 object-contain drop-shadow-[0_3px_4px_rgba(0,0,0,0.68)]"
            />
            {showSetBadge && item.setId && (
              <span
                title={GEAR_SET_META[item.setId].name}
                className="sc-emoji pointer-events-none absolute -top-1 -right-2.5 z-10 flex h-4 w-4 items-center justify-center rounded-full border border-black/80 bg-[#0d1326]/95 text-[9px] leading-none"
              >
                {GEAR_SET_META[item.setId].icon}
              </span>
            )}
            <span className="sc-pill-stroke pointer-events-none absolute -bottom-1.5 whitespace-nowrap rounded-full border border-black/80 bg-[#0d1326]/92 px-1.5 py-0.5 text-[9.5px] leading-none text-amber-200">
              +{statVal}
              {meta.statType === 'atk' ? '攻' : '血'}
            </span>
          </span>

          {/* Bottom Single-Line Gold Cost Pill or Tier Cap Prompt */}
          {!upgradeUnlocked ? (
            <span className="sc-pill-stroke mt-0.5 flex w-full items-center justify-center whitespace-nowrap rounded-md bg-black/55 px-1 py-0.5 text-[8.5px] leading-none text-slate-300">
              第2章强化
            </span>
          ) : isAtTierCap ? (
            <span
              data-testid={`gear-slot-cap-chip-${slot}`}
              className="sc-pill-stroke mt-0.5 flex w-full items-center justify-center whitespace-nowrap rounded-md border border-cyan-300/75 bg-gradient-to-r from-amber-600/95 via-amber-500/90 to-cyan-600/95 px-1 py-0.5 text-[9px] leading-none text-amber-100 shadow-xs"
            >
              {item.tier < 5 ? '满级·升品' : '已达满级'}
            </span>
          ) : (
            <span className="mt-0.5 flex w-full items-center justify-center gap-0.5 whitespace-nowrap rounded-md bg-black/55 px-1 py-0.5 text-[9.5px] leading-none">
              <CoinIcon size={11} />
              <span
                className={`font-extrabold ${
                  canUpgrade ? 'text-emerald-300' : 'text-slate-400'
                }`}
              >
                {upgradeCost}
              </span>
            </span>
          )}
        </span>

        {item.relicId && canUpgrade && (
          <span className="pointer-events-none absolute -top-1.5 -right-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[#120c22] bg-[#28d73c] text-[8px] font-black text-white">
            ▲
          </span>
        )}

        {isPartOfMerge && (
          <span className="sc-pill-stroke pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#120c22] bg-purple-500 px-1.5 py-0.5 text-[8.5px] leading-none text-white shadow">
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
  const isBagNearFull = bagCount >= MAX_INVENTORY_CAPACITY - 8 && !isBagFull;
  const bagFillPct = Math.min(100, (bagCount / MAX_INVENTORY_CAPACITY) * 100);
  const bagDisplaySlots =
    bagCount > MAX_INVENTORY_CAPACITY
      ? Math.ceil(bagCount / 5) * 5
      : Math.max(15, Math.ceil(Math.max(1, bagCount) / 5) * 5);

  const isFreeChestNow =
    chestUnlocked &&
    isDailyFreeChestAvailable(save) &&
    (freeChestAvailable || Boolean(save.dailyChestDayKey));
  const chestGemCostNow = isFreeChestNow ? 0 : CHEST_GEM_COST;
  const canAffordChest = chestUnlocked && save.gems >= chestGemCostNow;
  const chestRewardStat = chestReward ? computePieceStat(chestReward) : 0;
  const chestRewardCanMerge =
    chestReward && !chestReward.relicId
      ? mergeableKeys.has(`${chestReward.slot}_${chestReward.tier}`)
      : false;

  return (
    <div
      data-testid="equipment-sheet"
      className="relative h-full min-h-0 w-full"
    >
      {/* Floating Juicy Feedback Toast (Visible Above Open Modals Too via z-[90]!) */}
      {vaultToast && (
        <div
          key={vaultToast.id}
          data-testid="smelt-feedback-toast"
          className={`animate-merge-pop pointer-events-none fixed inset-x-3 top-[calc(var(--safe-inset-top)_+_48px)] z-[90] mx-auto flex max-w-[380px] flex-wrap items-center justify-center gap-1.5 rounded-2xl border-2 px-3 py-1.5 text-center text-xs leading-snug shadow-[0_8px_24px_rgba(0,0,0,0.88)] ${
            vaultToast.tone === 'rose'
              ? 'border-rose-300 bg-gradient-to-r from-[#9f1239] to-[#be123c]'
              : vaultToast.tone === 'amber'
                ? 'border-amber-300 bg-gradient-to-r from-[#92400e] to-[#b45309]'
                : vaultToast.tone === 'purple'
                  ? 'border-[#ffe066] bg-gradient-to-r from-[#581c87] via-[#7e22ce] to-[#581c87]'
                  : 'border-emerald-300 bg-gradient-to-r from-[#065f46] to-[#059669]'
          }`}
        >
          <span className="sc-pill-stroke text-center leading-snug text-white">
            <span className="sc-emoji mr-1 text-sm">{vaultToast.icon}</span>
            {renderEmojiSafeText(vaultToast.text)}
          </span>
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

      {/* Full-Page Smooth Scrollable Equipment Sheet (Paperdoll + Sets + Controls + Full 80-Slot Bag) */}
      <div
        data-testid="equipment-scroll-body"
        className="flex h-full min-h-0 w-full flex-col gap-1.5 overflow-x-hidden overflow-y-auto overscroll-contain scroll-smooth px-0.5 py-0.5 pb-4 motion-reduce:scroll-auto"
      >
      {/* Top Half: Visual Paperdoll (Left 3 Slots + Active Playable Mage + Right 3 Slots) */}
      <div className="sc-card relative flex shrink-0 items-center justify-between px-2 py-2">
        <div className="flex flex-col gap-1.5">{LEFT_SLOTS.map(renderPaperdollSlot)}</div>

        {/* Center Playable Mage Stage */}
        <div className="flex min-w-0 flex-1 flex-col items-center justify-center px-1">
          <div className="mb-1 flex flex-wrap items-center justify-center gap-1">
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-black/75 bg-gradient-to-b from-[#ff7a45] to-[#c93b14] px-2 py-0.5 text-[11px]">
              <span className="sc-emoji text-[11px]">⚔️</span>
              <span className="sc-pill-stroke">{heroStats.atk}</span>
            </span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-black/75 bg-gradient-to-b from-[#3ae368] to-[#139c38] px-2 py-0.5 text-[11px]">
              <span className="sc-emoji text-[11px]">❤️</span>
              <span className="sc-pill-stroke">{heroStats.maxHp}</span>
            </span>
          </div>

          {/* Active Epic+ Awakening Badges Below Center Mage's Stats */}
          {awakenedSlots.length > 0 && (
            <div
              data-testid="equipped-awakening-badges"
              className="mb-0.5 flex flex-wrap items-center justify-center gap-0.5"
            >
              {awakenedSlots.map((slot) => {
                const awaken = SLOT_AWAKEN_SHORT[slot];
                const pieceTier = save.equipped[slot]?.tier ?? 1;
                return (
                  <span
                    key={slot}
                    title={GEAR_META[slot].epicAwakenChip}
                    className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-[#120c22] px-1.5 py-0.5 text-[8.5px] leading-none shadow-xs ${
                      pieceTier >= 5
                        ? 'bg-gradient-to-b from-[#ef4444] to-[#991b1b]'
                        : pieceTier >= 4
                          ? 'bg-gradient-to-b from-[#f59e0b] to-[#b45309]'
                          : 'bg-gradient-to-b from-[#a855f7] to-[#6b21a8]'
                    }`}
                  >
                    <span className="sc-emoji text-[8.5px]">{awaken.emoji}</span>
                    <span className="sc-pill-stroke text-amber-100">{awaken.label}</span>
                  </span>
                );
              })}
            </div>
          )}

          {/* Tappable Dynamic Playable Mage Puppet + School Pill (-> Jump to Mages Tab) */}
          <button
            type="button"
            data-testid="btn-paperdoll-mage"
            onClick={() => {
              soundDirector.unlock();
              if (!isMagesUnlocked) {
                soundDirector.playButtonDown();
                showToast('amber', '🔒', '通关第 2 章解锁【法师殿堂】');
                return;
              }
              soundDirector.playButtonUp();
              setActiveTab('mages');
            }}
            className="group flex w-full cursor-pointer flex-col items-center active:scale-95"
          >
            <div
              className={`relative flex w-26 max-w-full items-end justify-center ${
                awakenedSlots.length > 0 ? 'h-24' : 'h-29'
              }`}
            >
              <div
                aria-hidden="true"
                className="absolute bottom-1 h-3.5 w-18 rounded-full bg-[#090b17]/75 blur-[1px]"
              />
              <img
                src={activeMageMeta.spritePath}
                alt={activeMageMeta.name}
                className={`animate-mage-breathe relative z-10 w-auto object-contain drop-shadow-[0_8px_10px_rgba(0,0,0,0.65)] ${
                  awakenedSlots.length > 0 ? 'h-22' : 'h-27'
                }`}
              />
            </div>

            <span
              style={{ borderColor: activeMageMeta.themeColorHex }}
              className="mt-0.5 inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full border bg-[#0e152b]/95 px-2 py-0.5 text-[10px] shadow-xs"
            >
              <span className="sc-emoji text-[10px]">{activeMageMeta.schoolBadgeIcon}</span>
              <span className="sc-pill-stroke truncate text-amber-100">
                {activeMageMeta.shortName}★{activeMageStars}·{activeMageMeta.schoolLabel}
              </span>
            </span>
          </button>
        </div>

        <div className="flex flex-col gap-1.5">{RIGHT_SLOTS.map(renderPaperdollSlot)}</div>

        {/* 350ms 3-in-1 Merge Flash-and-Pop Showcase Overlay */}
        {mergeShowcase && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-[18px] bg-[#0b0f1f]/86 px-3 backdrop-blur-[3px]">
            <div
              data-testid="merge-showcase-banner"
              className="animate-merge-pop flex w-full items-center justify-center gap-3 rounded-2xl border-[3px] border-[#ffe066] bg-gradient-to-r from-[#53199e] via-[#7c2ae8] to-[#53199e] px-4 py-3.5 shadow-[0_12px_32px_rgba(0,0,0,0.88)]"
            >
              <img
                src={getGearIconPath(mergeShowcase)}
                alt={getGearDisplayName(mergeShowcase)}
                className="h-14 w-14 shrink-0 object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.75)]"
              />
              <div className="flex min-w-0 flex-col">
                <span className="sc-text-stroke text-sm leading-tight break-keep text-amber-200">
                  升阶成功 · {TIER_META[mergeShowcase.tier].name}
                  {getGearDisplayName(mergeShowcase)}!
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

      {/* Center CTA Bar: 1-Tap 3-in-1 Merge + Daily Free / 25 Gem Treasure Chest */}
      <div className="grid shrink-0 grid-cols-[1fr_1.1fr_auto] gap-1.5">
        <JuicyButton
          data-testid="btn-merge-three"
          variant={mergeCount > 0 ? 'purple' : 'slate'}
          size="sm"
          disabled={mergeCount === 0}
          onClick={handleMergeClick}
          className={`min-h-[46px] w-full ${
            mergeCount > 0 ? 'rounded-2xl ring-2 ring-amber-300/80' : ''
          }`}
          faceClassName="px-1! py-1.5 whitespace-nowrap"
          labelClassName="text-xs whitespace-nowrap"
        >
          <span className="sc-emoji">✨</span>
          <span>{mergeCount > 0 ? `三合一 (${mergeCount})` : '一键三合一'}</span>
        </JuicyButton>

        <JuicyButton
          data-testid="btn-open-chest"
          variant={
            !chestUnlocked
              ? 'slate'
              : isFreeChestNow
                ? 'green'
                : canAffordChest
                  ? 'gold'
                  : 'slate'
          }
          size="sm"
          badgeDot={isFreeChestNow && save.unlockedChapter >= 2}
          disabled={chestUnlocked && !canAffordChest}
          onClick={handleOpenChestClick}
          className="min-h-[46px] w-full"
          faceClassName="px-1! py-1.5 whitespace-nowrap"
          labelClassName="text-xs whitespace-nowrap gap-1"
        >
          {!chestUnlocked ? (
            <>
              <span className="sc-emoji text-sm">🔒</span>
              <span>第2章开箱</span>
            </>
          ) : isFreeChestNow ? (
            <>
              <span className="sc-emoji text-sm">🎁</span>
              <span>免费开箱</span>
            </>
          ) : (
            <>
              <img
                src="/assets/sprites/icon_chest_gold.png"
                alt=""
                aria-hidden="true"
                className="h-5 w-5 shrink-0 object-contain drop-shadow-[0_2px_3px_rgba(0,0,0,0.65)]"
              />
              <span>开箱</span>
              <span className="inline-flex items-center gap-0.5 rounded-full bg-black/45 px-1.5 py-0.5 text-xs">
                <GemIcon size={12} />
                <span className="sc-pill-stroke text-sky-200">{chestGemCostNow}</span>
              </span>
            </>
          )}
        </JuicyButton>
        <JuicyButton
          data-testid="btn-jump-to-bag"
          aria-label={`查看背包，已使用 ${bagCount} 格`}
          variant="blue"
          size="sm"
          onClick={() => bagRef.current?.scrollIntoView({ block: 'start' })}
          faceClassName="px-2!"
          labelClassName="text-xs whitespace-nowrap"
        >
          背包 ↓
        </JuicyButton>
      </div>

      {/* Set Resonance Bar (12 Gear Sets — Sleek Collapsible Strip by Default, Expandable to 4×3 Grid) */}
      <div
        data-testid="gear-set-resonance-bar"
        className="sc-card flex shrink-0 flex-col gap-1 px-2 py-1.5"
      >
        <div className="flex items-center justify-between gap-1 px-0.5">
          <span className="sc-pill-stroke min-w-0 truncate whitespace-nowrap text-[10px] text-slate-200">
            {renderEmojiSafeText('✨ 12大套装共鸣')}
          </span>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              data-testid="btn-toggle-all-sets"
              aria-expanded={setsExpanded}
              onClick={() => {
                soundDirector.unlock();
                soundDirector.playButtonUp();
                setSetsExpanded((prev) => !prev);
              }}
              className="sc-pill-stroke relative inline-flex min-h-[24px] cursor-pointer items-center gap-0.5 whitespace-nowrap rounded-full border border-sky-300/60 bg-[#162140] px-2 py-0.5 text-[9.5px] text-sky-200 shadow-xs after:absolute after:-inset-x-0.5 after:-inset-y-3 after:content-[''] active:scale-95"
            >
              <span>{setsExpanded ? '收起 ▴' : '展开全部12套 ▾'}</span>
            </button>
            <button
              type="button"
              data-testid="btn-goto-summon-relics"
              onClick={() => {
                soundDirector.unlock();
                if (!isSummonUnlocked) {
                  soundDirector.playButtonDown();
                  showToast('amber', '🔒', '通关第 3 章解锁【星界祈愿】');
                  return;
                }
                soundDirector.playButtonUp();
                setActiveTab('summon');
              }}
              className="sc-pill-stroke relative inline-flex min-h-[24px] cursor-pointer items-center gap-0.5 whitespace-nowrap rounded-full border border-amber-300/80 bg-gradient-to-r from-[#6d28d9] via-[#9333ea] to-[#b45309] px-2 py-0.5 text-[9.5px] text-amber-100 shadow-xs after:absolute after:-inset-x-0.5 after:-inset-y-3 after:content-[''] active:scale-95"
            >
              <span className="sc-emoji text-[9.5px]">🔮</span>
              <span>神装祈愿 ›</span>
            </button>
          </div>
        </div>

        <div
          className={
            setsExpanded
              ? 'grid grid-cols-4 gap-1'
              : 'flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
          }
        >
          {orderedSetIds.map((setId) => {
            const setMeta = GEAR_SET_META[setId];
            const cnt = setCounts[setId] ?? 0;
            const is4Pc = cnt >= 4;
            const is2Pc = cnt >= 2 && cnt < 4;

            return (
              <button
                key={setId}
                type="button"
                data-testid={`gear-set-pill-${setId}`}
                onClick={() => {
                  soundDirector.unlock();
                  soundDirector.playButtonUp();
                  openQuickInspect(`gear_set:${setId}`);
                }}
                className={`relative flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-0.5 transition-transform after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] active:scale-95 ${
                  setsExpanded ? 'min-h-[40px]' : 'min-h-[38px] min-w-[82px] shrink-0'
                } ${
                  is4Pc
                    ? 'border-[#ffe066] bg-gradient-to-b from-[#78350f] to-[#451a03] shadow-[0_0_10px_rgba(251,191,36,0.45)]'
                    : is2Pc
                      ? `${setMeta.badgeClass} shadow-[0_0_8px_rgba(56,189,248,0.28)]`
                      : 'border-[#1a2340] bg-[#101629]/90 opacity-85'
                }`}
              >
                <span className="inline-flex items-center gap-0.5 whitespace-nowrap text-[9.5px] leading-none">
                  <span className="sc-emoji text-[9.5px]">{setMeta.icon}</span>
                  <span className="sc-pill-stroke text-white">
                    {setMeta.shortName} {cnt}/4
                  </span>
                </span>
                <span
                  className={`sc-pill-stroke whitespace-nowrap rounded-full px-1.5 py-0.5 text-[8px] leading-none ${
                    is4Pc
                      ? 'bg-amber-400 text-white'
                      : is2Pc
                        ? 'bg-emerald-500 text-white'
                        : 'bg-black/45 text-slate-300'
                  }`}
                >
                  {is4Pc ? '4件套激活!' : is2Pc ? '2件套激活' : '套装详情 ›'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom 80-Slot Vault Bag Grid with Sticky Controls & Full-Height Flow */}
      <div ref={bagRef} className="sc-card flex shrink-0 flex-col p-2">
        {/* Top Row: Sticky 80-Slot Capacity Pill + Quick Vault Actions */}
        <div className="sticky top-0 z-10 -mx-2 -mt-2 mb-1.5 flex flex-col gap-1.5 rounded-t-[18px] border-b border-white/10 bg-[#151d38]/95 px-2 pt-2 pb-1.5 backdrop-blur-xs">
          <div className="flex items-center justify-between gap-2">
            <span
              data-testid="bag-capacity-badge"
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] ${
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

            <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full border border-black/80 bg-[#0b1020]">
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

          {/* Quick Vault Actions Row: [✨ 一键智能合成] + [🧹 一键熔炼] + [↕️ 整理] (All >= 44px!) */}
          <div className="grid grid-cols-[1.3fr_1fr_auto] gap-1.5 max-[360px]:[&>button]:min-w-0 max-[360px]:[&>button]:gap-0.5 max-[360px]:[&>button]:px-1">
            <button
              type="button"
              data-testid="btn-smart-batch-merge"
              disabled={smartBagMergeCount === 0}
              onClick={handleSmartBatchMerge}
              className={`relative flex min-h-[44px] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 border-[#120c22] px-2 py-1 text-xs shadow-[0_3px_0_#0b0e1c] transition-transform active:scale-95 ${
                smartBagMergeCount > 0
                  ? 'bg-gradient-to-b from-[#38bdf8] via-[#2563eb] to-[#1d4ed8] ring-1 ring-amber-300'
                  : 'bg-gradient-to-b from-[#334155] to-[#1e293b] opacity-75'
              }`}
            >
              <span className="sc-emoji text-xs">✨</span>
              <span className="sc-pill-stroke text-white"><span className="max-[360px]:hidden">一键</span>智能合成</span>
              {smartBagMergeCount > 0 && (
                <span className="sc-pill-stroke rounded-full bg-amber-500 px-1.5 py-0.5 text-[9.5px] leading-none text-white">
                  {smartBagMergeCount}
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid="btn-open-batch-smelt"
              onClick={() => {
                soundDirector.unlock();
                soundDirector.playButtonUp();
                setFullBagBlockedAlert(false);
                setBatchSmeltOpen(true);
              }}
              className={`flex min-h-[44px] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 border-[#120c22] px-2 py-1 text-xs shadow-[0_3px_0_#0b0e1c] transition-transform active:scale-95 ${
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
              className="flex min-h-[44px] min-w-[68px] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 border-[#120c22] bg-gradient-to-b from-[#475569] to-[#283347] px-2.5 py-1 text-xs shadow-[0_3px_0_#0b0e1c] transition-transform active:scale-95"
            >
              <span className="sc-emoji text-xs">↕️</span>
              <span className="sc-pill-stroke text-slate-100">整理</span>
            </button>
          </div>
        </div>

        {/* 5-Column Bag Grid (Expands naturally inside full-page Equipment scroller) */}
        <div
          data-testid="equipment-bag-grid"
          className="grid grid-cols-5 content-start gap-1.5"
        >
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
            const displayName = getGearDisplayName(item);
            const iconPath = getGearIconPath(item);
            const highlightMerge =
              !item.locked &&
              !item.relicId &&
              item.uid !== save.pendingReforgePreview?.targetUid &&
              mergeableKeys.has(`${item.slot}_${item.tier}`);
            const curEq = save.equipped[item.slot] ?? null;
            const candInheritedLv = Math.min(
              GEAR_TIER_MAX_LEVEL[item.tier],
              Math.max(item.level, curEq?.level ?? 1),
            );
            const isBetterThanEquipped = !curEq
              ? isGearSlotUnlocked(save, item.slot)
              : computePieceStat({ ...item, level: candInheritedLv }) >
                computePieceStat(curEq);
            const showSetIcon = Boolean(item.setId);

            return (
              <button
                key={item.uid}
                type="button"
                data-testid={`bag-item-${idx}`}
                onClick={() => {
                  soundDirector.unlock();
                  soundDirector.playButtonUp();
                  setSetPickerOpen(false);
                  setSelectedBagUid(item.uid);
                }}
                className={`relative flex aspect-square cursor-pointer items-center justify-center rounded-xl border-2 bg-gradient-to-b p-1.5 transition-transform active:scale-92 ${tierStyle.bg} ${tierStyle.border} ${
                  item.relicId
                    ? 'ring-2 ring-[#ffe066]'
                    : highlightMerge
                      ? 'ring-2 ring-amber-300'
                      : ''
                }`}
              >
                <img
                  src={iconPath}
                  alt={displayName}
                  className="h-9 w-9 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]"
                />

                {/* Top-Left: Lock or Level */}
                {item.locked ? (
                  <span
                    title="已锁定保护"
                    className="sc-emoji absolute top-0.5 left-0.5 rounded-full bg-black/65 px-0.5 text-[10px] leading-none"
                  >
                    🔒
                  </span>
                ) : (
                  <span className="sc-pill-stroke absolute top-0.5 left-1 text-[9.5px] leading-none">
                    Lv.{item.level}
                  </span>
                )}

                {/* Top-Right: S神装 Micro-Badge or Merge Pip */}
                {item.relicId ? (
                  <span className="sc-pill-stroke absolute top-0.5 right-0.5 whitespace-nowrap rounded-full border border-[#ffe066] bg-gradient-to-r from-[#dc2626] via-[#d97706] to-[#dc2626] px-1 py-0.5 text-[7.5px] leading-none text-amber-100 shadow">
                    S神装
                  </span>
                ) : highlightMerge ? (
                  <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full border border-black bg-amber-300" />
                ) : null}

                {/* Bottom-Left: Set Icon or Locked Level */}
                {showSetIcon && item.setId ? (
                  <span
                    title={GEAR_SET_META[item.setId].name}
                    className="sc-emoji absolute bottom-0.5 left-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-black/80 bg-[#0d1326]/92 text-[9px] leading-none"
                  >
                    {GEAR_SET_META[item.setId].icon}
                  </span>
                ) : item.locked ? (
                  <span className="sc-pill-stroke absolute bottom-0.5 left-1 text-[9px] leading-none text-amber-200">
                    Lv.{item.level}
                  </span>
                ) : null}

                {/* Bottom-Right: Stronger Upgrade Indicator */}
                {isBetterThanEquipped && (
                  <span className="sc-pill-stroke absolute right-0.5 bottom-0.5 whitespace-nowrap rounded bg-emerald-600 px-1 text-[8.5px] leading-tight text-white">
                    {!curEq ? '▲可穿' : '▲更强'}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      </div>

      {/* Sub-Modal 1: Equipped Slot Detail, Safe Reforge / Set Picker / Dual-Route Relic Ascend & +1 / +5 Upgrade */}
      {detailSlot !== null && detailEquippedItem !== null && (
        <GearDetailModal
          slot={detailSlot}
          item={detailEquippedItem}
          gold={save.gold}
          crystals={save.crystals}
          setCounts={setCounts}
          upgradeUnlocked={upgradeUnlocked}
          forgeUnlocked={forgeUnlocked}
          forgeFlashTick={forgeFlashTick}
          pendingReforgePreview={
            save.pendingReforgePreview?.targetUid === detailEquippedItem.uid
              ? save.pendingReforgePreview
              : null
          }
          setPickerOpen={setPickerOpen}
          relicAscendPreview={detailRelicAscendPreview}
          mergeFodders={detailMergeFodders}
          onClose={() => {
            if (
              save.pendingReforgePreview &&
              save.pendingReforgePreview.targetUid === detailEquippedItem.uid
            ) {
              confirmReforgePreview(false);
              showToast('amber', '↩️', '已安全保留原有副词条');
            }
            setSetPickerOpen(false);
            setDetailSlot(null);
          }}
          onOpenCodexInspect={(eqItem) => {
            soundDirector.unlock();
            soundDirector.playButtonUp();
            openQuickInspect(
              eqItem.relicId ? `relic_gear:${eqItem.relicId}` : `gear:${eqItem.slot}`,
            );
          }}
          onInspectSet={(setId) => {
            soundDirector.unlock();
            soundDirector.playButtonUp();
            openQuickInspect(`gear_set:${setId}`);
          }}
          onStartReforge={() =>
            handleStartReforgeTarget({ location: 'equipped', slot: detailSlot })
          }
          onConfirmReforge={(useNew) => handleConfirmReforge(useNew, detailSlot)}
          onToggleSetPicker={setSetPickerOpen}
          onPickTargetSet={(desiredSetId) =>
            handleConvertSetTarget({ location: 'equipped', slot: detailSlot }, desiredSetId)
          }
          onAscendRelic={(mode) =>
            handleAscendRelicTarget({ location: 'equipped', slot: detailSlot }, mode)
          }
          onTargetedMerge={() =>
            handleTargetedMerge({ location: 'equipped', slot: detailSlot })
          }
          onUpgrade={handleDetailUpgrade}
          upgradeFlashText={detailUpgradeFlash}
        />
      )}

      {/* Sub-Modal 2: Bag Item Compare / Safe Reforge / Set Picker / Dual-Route Relic Ascend / Lock / Equip / Smelt */}
      {selectedBagItem !== null && (
        <BagCompareModal
          bagItem={selectedBagItem}
          equippedItem={save.equipped[selectedBagItem.slot] ?? null}
          gold={save.gold}
          crystals={save.crystals}
          setCounts={setCounts}
          forgeUnlocked={forgeUnlocked}
          forgeFlashTick={forgeFlashTick}
          pendingReforgePreview={
            save.pendingReforgePreview?.targetUid === selectedBagItem.uid
              ? save.pendingReforgePreview
              : null
          }
          setPickerOpen={setPickerOpen}
          relicAscendPreview={bagRelicAscendPreview}
          mergeFodders={bagMergeFodders}
          onClose={() => {
            if (
              save.pendingReforgePreview &&
              save.pendingReforgePreview.targetUid === selectedBagItem.uid
            ) {
              confirmReforgePreview(false);
              showToast('amber', '↩️', '已安全保留原有副词条');
            }
            setSetPickerOpen(false);
            setSelectedBagUid(null);
          }}
          onOpenCodexInspect={(item) => {
            soundDirector.unlock();
            soundDirector.playButtonUp();
            openQuickInspect(
              item.relicId ? `relic_gear:${item.relicId}` : `gear:${item.slot}`,
            );
          }}
          onInspectSet={(setId) => {
            soundDirector.unlock();
            soundDirector.playButtonUp();
            openQuickInspect(`gear_set:${setId}`);
          }}
          onStartReforge={() =>
            handleStartReforgeTarget({ location: 'bag', uid: selectedBagItem.uid })
          }
          onConfirmReforge={(useNew) => handleConfirmReforge(useNew)}
          onToggleSetPicker={setSetPickerOpen}
          onPickTargetSet={(desiredSetId) =>
            handleConvertSetTarget(
              { location: 'bag', uid: selectedBagItem.uid },
              desiredSetId,
            )
          }
          onAscendRelic={(mode) =>
            handleAscendRelicTarget({ location: 'bag', uid: selectedBagItem.uid }, mode)
          }
          onTargetedMerge={() =>
            handleTargetedMerge({ location: 'bag', uid: selectedBagItem.uid })
          }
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
          className="safe-shell fixed inset-0 z-[60] flex flex-col items-center justify-center bg-[#060914]/86 px-4 backdrop-blur-xs min-[360px]:px-6"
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
                <span className="sc-text-stroke text-amber-300">点击开启宝箱</span>
              </span>
            </div>
          ) : (
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-card-reveal relative z-10 flex max-h-full w-full max-w-[314px] flex-col items-center overflow-y-auto overscroll-contain rounded-3xl border-[3px] border-[#ffe066] bg-gradient-to-b from-[#2c385e] to-[#151b30] p-4 shadow-[0_16px_42px_rgba(0,0,0,0.88)] min-[360px]:p-6"
            >
              <span
                style={{ backgroundColor: TIER_META[chestReward.tier].colorHex }}
                className="sc-pill-stroke mb-3 whitespace-nowrap rounded-full border-2 border-[#120c22] px-4 py-1 text-sm"
              >
                {chestReward.relicId
                  ? `S级神装 · Lv.${chestReward.level}/${GEAR_TIER_MAX_LEVEL[chestReward.tier]}`
                  : `${TIER_META[chestReward.tier].name}装备 · Lv.${chestReward.level}/${GEAR_TIER_MAX_LEVEL[chestReward.tier]}`}
              </span>

              <div
                className={`my-2 flex h-28 w-28 items-center justify-center rounded-2xl border-[3px] bg-gradient-to-b p-3 ${
                  TIER_CARD_STYLES[chestReward.tier].bg
                } ${TIER_CARD_STYLES[chestReward.tier].border}`}
              >
                <img
                  src={getGearIconPath(chestReward)}
                  alt={getGearDisplayName(chestReward)}
                  className="h-20 w-20 object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.72)]"
                />
              </div>

              <h3 className="sc-title-stroke mt-2 max-w-full truncate whitespace-nowrap text-2xl">
                {getGearDisplayName(chestReward)}
              </h3>

              <span className="sc-pill-stroke mt-2 whitespace-nowrap rounded-full border border-emerald-950 bg-emerald-600 px-4 py-1 text-sm text-white">
                +{chestRewardStat}{' '}
                {GEAR_META[chestReward.slot].statType === 'atk' ? '攻击力' : '生命上限'}
              </span>

              {chestReward.setId && (
                <span
                  className={`mt-1.5 inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-3 py-0.5 text-xs font-extrabold ${GEAR_SET_META[chestReward.setId].badgeClass}`}
                >
                  <span className="sc-emoji text-xs">
                    {GEAR_SET_META[chestReward.setId].icon}
                  </span>
                  <span>{GEAR_SET_META[chestReward.setId].name}</span>
                </span>
              )}

              {chestReward.tier >= 3 && (
                <span
                  data-testid="chest-epic-awaken-chip"
                  className="mt-2 inline-flex max-w-full flex-wrap items-center justify-center gap-1 rounded-2xl border-2 border-[#120c22] bg-gradient-to-b from-[#fbbf24] to-[#d97706] px-3 py-1 text-center text-xs break-keep"
                >
                  <span className="sc-emoji text-xs">⚡</span>
                  <span className="sc-pill-stroke text-white">
                    {GEAR_META[chestReward.slot].epicAwakenChip}
                  </span>
                </span>
              )}

              {/* Contextual Comparison or Merge Hint Chip */}
              <span className="mt-2 inline-flex max-w-full flex-wrap items-center justify-center gap-1 rounded-2xl border border-black/70 bg-[#10162a] px-3 py-1 text-center text-xs break-keep">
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
                <span className="mt-1.5 inline-flex max-w-full flex-wrap items-center justify-center gap-1 rounded-2xl border border-purple-400/50 bg-purple-950/80 px-2.5 py-0.5 text-center text-[10px]">
                  <span className="sc-emoji text-[10px]">♻️</span>
                  <span className="sc-pill-stroke text-purple-200">满包自动熔炼绿装</span>
                  <CoinIcon size={11} />
                  <span className="sc-pill-stroke text-amber-200">
                    +{chestAutoSmeltedInfo.gold}
                  </span>
                  <CrystalIcon size={11} />
                  <span className="sc-pill-stroke text-fuchsia-200">
                    +{chestAutoSmeltedInfo.crystals}
                  </span>
                </span>
              )}

              <div className="mt-4 flex w-full flex-col gap-2">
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

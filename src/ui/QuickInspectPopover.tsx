import React, { useEffect, useMemo, useRef, useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import {
  CODEX_CATEGORIES,
  CODEX_DISCOVERY_GEM_REWARD,
  type CodexEntryDef,
  type CodexStatChip,
  getCodexEntryById,
} from '../core/codexCatalog';
import type { EliteAffixId } from '../core/contracts';
import { ELITE_AFFIX_META } from '../core/mageArsenalCatalog';
import { useGameStore } from '../store/useGameStore';
import { GemIcon } from './GameIcons';
import { JuicyButton } from './JuicyButton';
import { estimateVisualWidth, renderEmojiSafeText } from './emojiText';

const RARITY_POPOVER_THEME: Record<
  CodexEntryDef['rarityTier'],
  {
    label: string;
    border: string;
    cardBg: string;
    badge: string;
    socketBg: string;
    shadow: string;
  }
> = {
  common: {
    label: '基础',
    border: 'border-emerald-400/85',
    cardBg: 'from-[#1b2c3b]/98 via-[#142030]/98 to-[#0e1624]/98',
    badge: 'bg-gradient-to-b from-emerald-500 to-emerald-700 text-white',
    socketBg: 'from-emerald-400/28 via-emerald-900/20 to-[#0c1222]',
    shadow: 'shadow-[0_10px_28px_rgba(0,0,0,0.78),0_5px_0_#080c18]',
  },
  rare: {
    label: '稀有',
    border: 'border-sky-400/95',
    cardBg: 'from-[#182f4e]/98 via-[#12213a]/98 to-[#0d172b]/98',
    badge: 'bg-gradient-to-b from-sky-400 to-blue-700 text-white',
    socketBg: 'from-sky-400/32 via-blue-900/25 to-[#0c1326]',
    shadow: 'shadow-[0_10px_28px_rgba(0,0,0,0.78),0_5px_0_#080c18]',
  },
  epic: {
    label: '史诗',
    border: 'border-purple-400',
    cardBg: 'from-[#2c1e50]/98 via-[#1c1438]/98 to-[#110d26]/98',
    badge: 'bg-gradient-to-b from-purple-400 to-purple-800 text-white',
    socketBg: 'from-purple-400/36 via-purple-900/25 to-[#100c24]',
    shadow: 'shadow-[0_12px_32px_rgba(88,28,135,0.45),0_5px_0_#080c18]',
  },
  legendary: {
    label: '传说',
    border: 'border-amber-300',
    cardBg: 'from-[#3d2b18]/98 via-[#251d37]/98 to-[#131026]/98',
    badge: 'bg-gradient-to-b from-amber-400 to-amber-700 text-white',
    socketBg: 'from-amber-300/40 via-amber-800/20 to-[#141024]',
    shadow: 'shadow-[0_12px_32px_rgba(245,158,11,0.32),0_5px_0_#080c18]',
  },
  mythic: {
    label: '神话',
    border: 'border-rose-400 ring-2 ring-amber-300/65',
    cardBg: 'from-[#46172d]/98 via-[#29163b]/98 to-[#130e26]/98',
    badge: 'bg-gradient-to-r from-rose-500 via-amber-500 to-rose-600 text-white',
    socketBg: 'from-rose-400/45 via-amber-500/22 to-[#140e24]',
    shadow: 'shadow-[0_12px_34px_rgba(244,63,94,0.38),0_5px_0_#080c18]',
  },
};

const STAT_TONE_STYLE: Record<
  NonNullable<CodexStatChip['tone']>,
  { box: string; label: string; value: string }
> = {
  gold: {
    box: 'border-amber-400/60 bg-gradient-to-b from-amber-500/22 to-[#1a1528]',
    label: 'text-amber-200/85',
    value: 'text-amber-300',
  },
  cyan: {
    box: 'border-sky-400/60 bg-gradient-to-b from-sky-500/22 to-[#131d33]',
    label: 'text-sky-200/85',
    value: 'text-cyan-200',
  },
  emerald: {
    box: 'border-emerald-400/60 bg-gradient-to-b from-emerald-500/22 to-[#112426]',
    label: 'text-emerald-200/85',
    value: 'text-emerald-300',
  },
  rose: {
    box: 'border-rose-400/65 bg-gradient-to-b from-rose-500/24 to-[#261224]',
    label: 'text-rose-200/85',
    value: 'text-rose-300',
  },
  purple: {
    box: 'border-purple-400/60 bg-gradient-to-b from-purple-500/24 to-[#1e1333]',
    label: 'text-purple-200/85',
    value: 'text-fuchsia-200',
  },
};

const stripLeadEmoji = (s: string): string =>
  s.replace(/^[^\u4e00-\u9fa5A-Za-z0-9+×%-]+/u, '').trim();

export interface QuickInspectPopoverProps {
  onClose?: () => void;
}

export const QuickInspectPopover: React.FC<QuickInspectPopoverProps> = ({ onClose }) => {
  const quickInspectEntryId = useGameStore((s) => s.quickInspectEntryId);
  const save = useGameStore((s) => s.save);
  const activeRun = useGameStore((s) => s.activeRun);
  const openQuickInspect = useGameStore((s) => s.openQuickInspect);
  const closeQuickInspect = useGameStore((s) => s.closeQuickInspect);
  const openCodex = useGameStore((s) => s.openCodex);
  const discoverCodexEntries = useGameStore((s) => s.discoverCodexEntries);
  const claimCodexReward = useGameStore((s) => s.claimCodexReward);

  const [imgBroken, setImgBroken] = useState(false);
  const [claimedFlash, setClaimedFlash] = useState(false);
  const flashTimerRef = useRef<number | null>(null);

  const entry = useMemo(() => getCodexEntryById(quickInspectEntryId), [quickInspectEntryId]);

  const liveEliteAffixes = useMemo<EliteAffixId[]>(() => {
    if (!entry || !entry.id.startsWith('monster:') || !activeRun) return [];
    const kind = entry.id.slice('monster:'.length);
    const seen = new Set<EliteAffixId>();
    for (const m of activeRun.monsters) {
      if (m.hp > 0 && m.kind === kind && m.affixes?.length) {
        for (const af of m.affixes) {
          if (af in ELITE_AFFIX_META) {
            seen.add(af);
          }
        }
      }
    }
    return Array.from(seen);
  }, [activeRun, entry]);

  useEffect(() => {
    setImgBroken(false);
    setClaimedFlash(false);
  }, [quickInspectEntryId]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  // Ensure inspected entry is discovered so +10💎 reward is immediately claimable
  useEffect(() => {
    if (!entry) return;
    const discovered = save.discoveredCodexIds ?? [];
    if (!discovered.includes(entry.id)) {
      discoverCodexEntries([entry.id]);
    }
  }, [entry, save.discoveredCodexIds, discoverCodexEntries]);

  // Intercept Android Hardware Back & Escape before any lower z-index modal
  useEffect(() => {
    if (!quickInspectEntryId || !entry) return;

    const onBack = (ev: Event) => {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      closeQuickInspect();
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        closeQuickInspect();
      }
    };

    window.addEventListener('arcane-back-press', onBack, { capture: true });
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => {
      window.removeEventListener('arcane-back-press', onBack, { capture: true });
      window.removeEventListener('keydown', onKeyDown, { capture: true });
    };
  }, [quickInspectEntryId, entry, closeQuickInspect]);

  if (!quickInspectEntryId || !entry) {
    return null;
  }

  const rarity = RARITY_POPOVER_THEME[entry.rarityTier];
  const categoryMeta = CODEX_CATEGORIES.find((c) => c.id === entry.category);
  const isDiscovered = (save.discoveredCodexIds ?? []).includes(entry.id);
  const isClaimed = (save.claimedCodexIds ?? []).includes(entry.id);
  const canClaimReward = entry.category !== 'guide' && isDiscovered && !isClaimed;

  const isPortrait = entry.artAspect === 'portrait';
  const isPhotoCover = isPortrait || Boolean(entry.artPath?.endsWith('.jpg'));

  const useThreeCols =
    entry.statChips.length === 3 &&
    entry.statChips.every((c) => estimateVisualWidth(c.value) <= 12);

  const dedupedTags = entry.tags.filter((t) => {
    const core = stripLeadEmoji(t);
    if (!core) return false;
    if (entry.subtitle.includes(core)) return false;
    if (entry.statChips.some((c) => c.value.includes(core))) return false;
    return true;
  });

  const handleClose = () => {
    soundDirector.unlock();
    if (onClose) {
      onClose();
    } else {
      closeQuickInspect();
    }
  };

  const handleOpenInCodex = () => {
    soundDirector.unlock();
    openCodex(entry.category, entry.id);
  };

  const handleClaimReward = () => {
    soundDirector.unlock();
    const res = claimCodexReward(entry.id);
    if (res.ok && res.gems > 0) {
      soundDirector.playStarStamp(2);
      soundDirector.playCoinZipper();
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
      setClaimedFlash(true);
      flashTimerRef.current = window.setTimeout(() => {
        setClaimedFlash(false);
        flashTimerRef.current = null;
      }, 2000);
    }
  };

  return (
    <div
      data-testid="popover-quick-inspect"
      onClick={() => {
        soundDirector.unlock();
        soundDirector.playButtonUp();
        handleClose();
      }}
      className="safe-modal-overlay fixed inset-0 z-[86] mx-auto flex h-full w-full max-w-[480px] items-center justify-center overflow-x-hidden bg-[#050814]/78 px-3 backdrop-blur-[3px]"
    >
      {/* Centered Tactical Inspect Card (max-w-[376px]) */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={entry.title}
        data-testid="quick-inspect-card"
        onClick={(e) => e.stopPropagation()}
        className={`animate-chapter-switch flex max-h-full w-full max-w-[376px] flex-col gap-2 overflow-y-auto overflow-x-hidden rounded-3xl border-[2.5px] bg-gradient-to-b p-3 ${rarity.border} ${rarity.cardBg} ${rarity.shadow}`}
      >
        {/* 1. TOP HEADER: High-Res Avatar/Portrait + Title + Rarity/Tag Pills + [✕] */}
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            {entry.artPath && !imgBroken ? (
              <div
                className={`relative shrink-0 overflow-hidden rounded-2xl border-2 border-[#110c20] bg-gradient-to-b ${rarity.socketBg} ${
                  isPortrait ? 'h-[80px] w-[60px]' : 'h-16 w-16'
                }`}
              >
                <img
                  src={entry.artPath}
                  alt={entry.title}
                  onError={() => setImgBroken(true)}
                  className={
                    isPhotoCover
                      ? 'h-full w-full object-cover object-top'
                      : 'h-full w-full object-contain p-1 drop-shadow-[0_3px_4px_rgba(0,0,0,0.8)]'
                  }
                />
              </div>
            ) : (
              <div
                className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 border-[#110c20] bg-gradient-to-b text-3xl ${rarity.socketBg}`}
              >
                <span className="sc-emoji">{entry.icon}</span>
              </div>
            )}

            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-1">
                <span
                  className={`sc-pill-stroke whitespace-nowrap rounded-full border border-[#120c22] px-2 py-0.5 text-[10px] ${rarity.badge}`}
                >
                  {rarity.label}
                </span>
                {categoryMeta && (
                  <span className="sc-pill-stroke inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-white/15 bg-black/45 px-2 py-0.5 text-[10px] text-amber-200">
                    <span className="sc-emoji text-[10px]">{categoryMeta.icon}</span>
                    <span>{categoryMeta.label}</span>
                  </span>
                )}
              </div>

              <h3 className="sc-text-stroke text-base leading-tight break-keep text-white">
                {renderEmojiSafeText(entry.title)}
              </h3>

              <p className="text-xs font-bold leading-snug break-keep text-slate-200/95">
                {renderEmojiSafeText(entry.subtitle)}
              </p>
            </div>
          </div>

          <JuicyButton
            data-testid="btn-inspect-dismiss"
            variant="crimson"
            size="icon"
            aria-label="关闭检视"
            onClick={handleClose}
            className="min-h-[46px] min-w-[46px] shrink-0 whitespace-nowrap"
            faceClassName="whitespace-nowrap"
            labelClassName="whitespace-nowrap"
          >
            ✕
          </JuicyButton>
        </div>

        {/* Tag Pills Strip */}
        {dedupedTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            {dedupedTags.map((tag, idx) => (
              <span
                key={idx}
                className="sc-pill-stroke max-w-full truncate whitespace-nowrap rounded-full border border-sky-400/35 bg-[#101a33]/90 px-2.5 py-0.5 text-[10px] text-sky-200"
              >
                {renderEmojiSafeText(tag)}
              </span>
            ))}
          </div>
        )}

        {/* Clickable Live Elite Affix Pills when inspecting a living elite monster in activeRun */}
        {liveEliteAffixes.length > 0 && (
          <div
            data-testid="inspect-live-elite-affixes"
            className="flex flex-col gap-1.5 rounded-2xl border-2 border-amber-400/75 bg-gradient-to-r from-[#2c1538]/95 via-[#1f1636]/95 to-[#151c36]/95 p-2"
          >
            <span className="sc-pill-stroke text-[10.5px] text-amber-200">
              {renderEmojiSafeText('⚡ 当前在场精英词缀（点击检视词缀应对策略）')}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {liveEliteAffixes.map((af) => {
                const afMeta = ELITE_AFFIX_META[af];
                return (
                  <button
                    key={af}
                    type="button"
                    data-testid={`btn-inspect-elite-affix-${af}`}
                    onClick={() => {
                      soundDirector.unlock();
                      soundDirector.playButtonUp();
                      openQuickInspect(`affix:${af}`);
                    }}
                    className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1.5 rounded-xl border-2 border-amber-300/80 bg-[#121933]/95 px-2.5 py-1 text-left text-xs shadow transition-transform active:scale-95"
                  >
                    <span className="sc-emoji text-sm">{afMeta.icon}</span>
                    <span className="sc-pill-stroke text-amber-100">
                      {afMeta.name} · {afMeta.chip}
                    </span>
                    <span className="sc-pill-stroke flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border border-[#120c22] bg-purple-600 text-[9.5px] leading-none text-amber-200">
                      ?
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 2. COMPACT A + B ➔ C VISUAL FORMULA STRIP */}
        {entry.formula && (
          <div
            data-testid="inspect-formula-bar"
            className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1.15fr)] items-stretch gap-1 rounded-2xl border-2 border-[#120c22] bg-[#0a0f20]/95 p-2 shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)]"
          >
            <div className="flex min-w-0 flex-col items-center justify-center rounded-xl border border-white/10 bg-[#151e38] px-1.5 py-1 text-center">
              <span className="sc-emoji text-lg leading-none">{entry.formula.leftIcon}</span>
              <span className="mt-0.5 w-full break-keep text-center text-[10px] leading-tight font-extrabold text-slate-200">
                {renderEmojiSafeText(entry.formula.leftLabel)}
              </span>
            </div>

            <span className="sc-pill-stroke shrink-0 self-center text-xs text-amber-300">+</span>

            <div className="flex min-w-0 flex-col items-center justify-center rounded-xl border border-white/10 bg-[#151e38] px-1.5 py-1 text-center">
              <span className="sc-emoji text-lg leading-none">{entry.formula.rightIcon}</span>
              <span className="mt-0.5 w-full break-keep text-center text-[10px] leading-tight font-extrabold text-slate-200">
                {renderEmojiSafeText(entry.formula.rightLabel)}
              </span>
            </div>

            <span className="sc-pill-stroke shrink-0 self-center text-xs text-cyan-300">➔</span>

            <div className="flex min-w-0 flex-col items-center justify-center rounded-xl border-2 border-amber-400/75 bg-gradient-to-b from-amber-500/25 to-purple-900/50 px-1.5 py-1 text-center shadow-[0_0_10px_rgba(251,191,36,0.2)]">
              <span className="sc-emoji text-lg leading-none">{entry.formula.resultIcon}</span>
              <span className="mt-0.5 w-full break-keep text-center text-[10px] leading-tight font-black text-amber-200">
                {renderEmojiSafeText(entry.formula.resultLabel)}
              </span>
            </div>
          </div>
        )}

        {/* 3. STAT CHIPS CAPSULE GROUP */}
        {entry.statChips.length > 0 && (
          <div
            data-testid="inspect-stat-chips"
            className={`grid gap-1.5 ${useThreeCols ? 'grid-cols-3' : 'grid-cols-2'}`}
          >
            {entry.statChips.map((chip, idx) => {
              const tone = STAT_TONE_STYLE[chip.tone ?? 'cyan'];
              const spanFull =
                !useThreeCols &&
                entry.statChips.length % 2 === 1 &&
                idx === entry.statChips.length - 1;
              return (
                <div
                  key={idx}
                  className={`flex min-w-0 flex-col justify-between rounded-xl border px-2.5 py-1.5 ${tone.box} ${
                    spanFull ? 'col-span-2' : ''
                  }`}
                >
                  <span className={`truncate text-[10px] font-extrabold ${tone.label}`}>
                    {renderEmojiSafeText(chip.label)}
                  </span>
                  <span className={`sc-pill-stroke mt-0.5 text-xs leading-snug ${tone.value}`}>
                    {renderEmojiSafeText(chip.value)}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* 3.5 DETAILED MULTI-PARAGRAPH MECHANIC GUIDE */}
        {entry.detailBody && (
          <div
            data-testid="inspect-detail-body"
            className="max-h-36 overflow-y-auto rounded-xl border border-white/12 bg-[#0a1024]/85 px-2.5 py-2 text-[11px] font-semibold leading-relaxed whitespace-pre-line text-slate-200"
          >
            {renderEmojiSafeText(entry.detailBody)}
          </div>
        )}

        {/* 4. THREAT WARNING & TACTICAL COUNTER BANNERS */}
        {entry.threatBanner && (
          <div
            data-testid="inspect-threat-banner"
            className="flex items-start gap-2 rounded-xl border-2 border-rose-400/70 bg-gradient-to-r from-[#4c1022]/95 via-[#381228]/95 to-[#2b1228]/95 px-2.5 py-1.5"
          >
            <span className="sc-emoji mt-0.5 shrink-0 text-sm">⚠️</span>
            <div className="min-w-0 flex-1 text-xs font-extrabold leading-snug text-rose-100">
              <span className="sc-pill-stroke mr-1 text-amber-300">高危机制 ·</span>
              {renderEmojiSafeText(entry.threatBanner)}
            </div>
          </div>
        )}

        <div
          data-testid="inspect-counter-banner"
          className="flex items-start gap-2 rounded-xl border-2 border-emerald-400/70 bg-gradient-to-r from-[#0d332a]/95 via-[#0f2b3c]/95 to-[#122238]/95 px-2.5 py-1.5"
        >
          <span className="sc-emoji mt-0.5 shrink-0 text-sm">💡</span>
          <div className="min-w-0 flex-1 text-xs font-extrabold leading-snug text-emerald-100">
            <span className="sc-pill-stroke mr-1 text-emerald-300">战术反制 ·</span>
            {renderEmojiSafeText(entry.counterBanner)}
          </div>
        </div>

        {/* 5. ONE-TAP +10💎 STUDY REWARD (IF UNCLAIMED) OR CLAIMED FLASH */}
        {canClaimReward ? (
          <JuicyButton
            data-testid="btn-inspect-claim-reward"
            variant="gold"
            size="sm"
            onClick={handleClaimReward}
            className="w-full whitespace-nowrap"
            faceClassName="skill-card-sheen overflow-hidden py-1.5 whitespace-nowrap"
            labelClassName="text-xs whitespace-nowrap"
          >
            <span className="sc-emoji text-sm">✨</span>
            <span>顺手领取研读奖励 +{CODEX_DISCOVERY_GEM_REWARD}</span>
            <span className="sc-emoji text-sm">💎</span>
          </JuicyButton>
        ) : claimedFlash ? (
          <div
            data-testid="inspect-claimed-toast"
            className="animate-merge-pop flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border-2 border-amber-300 bg-gradient-to-r from-[#4c1d95] via-[#6d28d9] to-[#4c1d95] px-3 py-1.5 text-xs"
          >
            <GemIcon size={15} />
            <span className="sc-pill-stroke text-amber-200">
              +{CODEX_DISCOVERY_GEM_REWARD} 秘术宝石已收入囊中！
            </span>
          </div>
        ) : null}

        {/* 6. BOTTOM DUAL ACTION BUTTONS */}
        <div className="mt-0.5 grid grid-cols-[1.25fr_1fr] gap-2">
          <JuicyButton
            data-testid="btn-inspect-open-codex"
            variant="purple"
            size="sm"
            onClick={handleOpenInCodex}
            className="w-full whitespace-nowrap"
            faceClassName="px-2.5 py-1.5 whitespace-nowrap"
            labelClassName="text-xs whitespace-nowrap"
          >
            <span className="sc-emoji text-sm">📖</span>
            <span>在百科中展开</span>
          </JuicyButton>

          <JuicyButton
            data-testid="btn-inspect-close"
            variant="green"
            size="sm"
            onClick={handleClose}
            className="w-full whitespace-nowrap"
            faceClassName="px-3 py-1.5 whitespace-nowrap"
            labelClassName="text-xs whitespace-nowrap"
          >
            <span>明白</span>
          </JuicyButton>
        </div>
      </div>
    </div>
  );
};

export default QuickInspectPopover;

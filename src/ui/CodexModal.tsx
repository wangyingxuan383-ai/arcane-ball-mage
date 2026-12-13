import React, { useEffect, useMemo, useRef, useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import {
  CODEX_CATEGORIES,
  CODEX_DISCOVERY_GEM_REWARD,
  CODEX_ENTRIES,
  CODEX_ENTRY_MAP,
  type CodexEntryDef,
  type CodexStatChip,
  getUnclaimedCodexIds,
} from '../core/codexCatalog';
import type { CodexCategoryId } from '../core/contracts';
import { useGameStore } from '../store/useGameStore';
import { GemIcon } from './GameIcons';
import { JuicyButton } from './JuicyButton';
import { estimateVisualWidth, renderEmojiSafeText } from './emojiText';

const RARITY_STYLE: Record<
  CodexEntryDef['rarityTier'],
  {
    label: string;
    cardBorder: string;
    cardBg: string;
    badgeClass: string;
    socketBg: string;
    glowShadow: string;
  }
> = {
  common: {
    label: '基础',
    cardBorder: 'border-emerald-400/75',
    cardBg: 'from-[#1b2b38] to-[#111927]',
    badgeClass: 'bg-gradient-to-b from-emerald-500 to-emerald-700 text-white',
    socketBg: 'from-emerald-400/25 via-emerald-900/20 to-[#0c1222]',
    glowShadow: 'shadow-[0_4px_0_#090d19,inset_0_1px_0_rgba(255,255,255,0.14)]',
  },
  rare: {
    label: '稀有',
    cardBorder: 'border-sky-400/90',
    cardBg: 'from-[#182e4c] to-[#101b31]',
    badgeClass: 'bg-gradient-to-b from-sky-400 to-blue-700 text-white',
    socketBg: 'from-sky-400/30 via-blue-900/25 to-[#0c1326]',
    glowShadow: 'shadow-[0_4px_0_#090d19,inset_0_1px_0_rgba(125,211,252,0.22)]',
  },
  epic: {
    label: '史诗',
    cardBorder: 'border-purple-400/95',
    cardBg: 'from-[#2a1d4d] to-[#15102c]',
    badgeClass: 'bg-gradient-to-b from-purple-400 to-purple-800 text-white',
    socketBg: 'from-purple-400/35 via-purple-900/25 to-[#100c24]',
    glowShadow: 'shadow-[0_4px_0_#090d19,inset_0_1px_0_rgba(216,180,254,0.24)]',
  },
  legendary: {
    label: '传说',
    cardBorder: 'border-amber-300',
    cardBg: 'from-[#3b2a17] via-[#241c35] to-[#141126]',
    badgeClass: 'bg-gradient-to-b from-amber-400 to-amber-700 text-white',
    socketBg: 'from-amber-300/38 via-amber-800/20 to-[#141024]',
    glowShadow: 'shadow-[0_4px_0_#090d19,0_0_14px_rgba(251,191,36,0.18),inset_0_1px_0_rgba(253,224,71,0.3)]',
  },
  mythic: {
    label: '神话',
    cardBorder: 'border-rose-400 ring-1 ring-amber-300/60',
    cardBg: 'from-[#44162c] via-[#28163a] to-[#140f26]',
    badgeClass: 'bg-gradient-to-r from-rose-500 via-amber-500 to-rose-600 text-white',
    socketBg: 'from-rose-400/42 via-amber-500/20 to-[#140e24]',
    glowShadow: 'shadow-[0_4px_0_#090d19,0_0_16px_rgba(244,63,94,0.26),inset_0_1px_0_rgba(253,224,71,0.35)]',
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

interface EntryThumbProps {
  entry: CodexEntryDef;
  size: 'card' | 'detail';
  dimmed?: boolean;
}

const EntryThumb: React.FC<EntryThumbProps> = ({ entry, size, dimmed = false }) => {
  const [imgBroken, setImgBroken] = useState(false);
  const rarity = RARITY_STYLE[entry.rarityTier];

  useEffect(() => {
    setImgBroken(false);
  }, [entry.artPath]);

  const isPortrait = entry.artAspect === 'portrait';
  const isPhotoCover = isPortrait || Boolean(entry.artPath?.endsWith('.jpg'));

  if (entry.artPath && !imgBroken) {
    const dims =
      size === 'detail'
        ? isPortrait
          ? 'h-[84px] w-[63px]'
          : 'h-16 w-16'
        : isPortrait
          ? 'h-[60px] w-[45px]'
          : 'h-12 w-12';

    return (
      <div
        className={`relative shrink-0 overflow-hidden rounded-xl border-2 border-[#110c20] bg-gradient-to-b ${rarity.socketBg} ${dims} ${
          dimmed ? 'brightness-90 saturate-75' : ''
        }`}
      >
        <img
          src={entry.artPath}
          alt={entry.title}
          onError={() => setImgBroken(true)}
          className={
            isPhotoCover
              ? 'h-full w-full object-cover object-top'
              : 'h-full w-full object-contain p-1 drop-shadow-[0_3px_4px_rgba(0,0,0,0.78)]'
          }
        />
      </div>
    );
  }

  const orbDims = size === 'detail' ? 'h-16 w-16 text-3xl' : 'h-12 w-12 text-2xl';
  return (
    <div
      className={`relative flex shrink-0 items-center justify-center rounded-xl border-2 border-[#110c20] bg-gradient-to-b ${rarity.socketBg} ${orbDims} ${
        dimmed ? 'brightness-90 saturate-75' : ''
      }`}
    >
      <span className="sc-emoji">{entry.icon}</span>
    </div>
  );
};

const stripLeadEmoji = (s: string): string =>
  s.replace(/^[^\u4e00-\u9fa5A-Za-z0-9+×%-]+/u, '').trim();

function getDedupedEntryTags(entry: CodexEntryDef): string[] {
  return entry.tags.filter((t) => {
    const core = stripLeadEmoji(t);
    if (!core) return false;
    if (entry.subtitle.includes(core)) return false;
    if (entry.statChips.some((c) => c.value.includes(core))) return false;
    return true;
  });
}

function getConciseCardSubtitle(entry: CodexEntryDef): string {
  if (entry.id.startsWith('mage:')) {
    const segs = entry.subtitle.split(/\s*·\s*/);
    return segs[1] ?? entry.subtitle.replace(/^★+\s*/, '');
  }
  if (entry.id.startsWith('relic_gear:')) {
    const segs = entry.subtitle.split(/\s*·\s*/);
    return segs[1] ?? segs[0] ?? entry.subtitle;
  }
  if (entry.id.startsWith('keystone:')) {
    return entry.subtitle.replace(/^.*系(?=终极)/, '') || entry.subtitle;
  }
  if (entry.id.startsWith('prop:')) {
    return entry.subtitle.replace(/^第\d+界·/, '');
  }
  if (entry.id.startsWith('monster:')) {
    if (entry.subtitle.startsWith('2×2')) {
      return entry.subtitle.split(/\s*·\s*/)[0] || entry.subtitle;
    }
    return entry.subtitle;
  }
  if (entry.id.startsWith('skill:')) {
    return entry.subtitle;
  }
  if (entry.id.startsWith('event:') && entry.statChips[0]?.label) {
    return `可选：${entry.statChips[0].label}`;
  }
  const cleaned = entry.subtitle
    .replace(/^★+\s*/, '')
    .replace(/^2件：/, '2件 ')
    .replace(/^主属性：/, '主属性 ');
  return cleaned.split(/\s*(?:·|，|；|：|\s\+\s|并)\s*/)[0] || cleaned;
}

export interface CodexModalProps {
  onClose?: () => void;
}

export const CodexModal: React.FC<CodexModalProps> = ({ onClose }) => {
  const codexOpen = useGameStore((s) => s.codexOpen);
  const codexCategory = useGameStore((s) => s.codexCategory);
  const codexSelectedEntryId = useGameStore((s) => s.codexSelectedEntryId);
  const codexSearchQuery = useGameStore((s) => s.codexSearchQuery);
  const save = useGameStore((s) => s.save);

  const openCodex = useGameStore((s) => s.openCodex);
  const closeCodex = useGameStore((s) => s.closeCodex);
  const setCodexSearchQuery = useGameStore((s) => s.setCodexSearchQuery);
  const discoverCodexEntries = useGameStore((s) => s.discoverCodexEntries);
  const claimCodexReward = useGameStore((s) => s.claimCodexReward);
  const claimAllCodexRewards = useGameStore((s) => s.claimAllCodexRewards);

  const [rewardToast, setRewardToast] = useState<{ gems: number; count: number } | null>(null);
  const [guideAllCollapsed, setGuideAllCollapsed] = useState(false);
  const toastTimerRef = useRef<number | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!codexOpen) {
      setGuideAllCollapsed(false);
    }
  }, [codexOpen]);

  useEffect(() => {
    if (codexSelectedEntryId) {
      setGuideAllCollapsed(false);
    }
  }, [codexSelectedEntryId]);

  const handleClose = () => {
    soundDirector.unlock();
    if (onClose) {
      onClose();
    } else {
      closeCodex();
    }
  };

  // Close on Android Hardware Back press or Escape key (unless QuickInspectPopover is stacked on top)
  useEffect(() => {
    if (!codexOpen) return;

    const onBack = (ev: Event) => {
      const st = useGameStore.getState();
      if (ev.defaultPrevented || st.quickInspectEntryId || st.settingsOpen) return;
      ev.preventDefault();
      closeCodex();
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || ev.defaultPrevented) return;
      const st = useGameStore.getState();
      if (st.quickInspectEntryId || st.settingsOpen) return;
      ev.preventDefault();
      closeCodex();
    };

    window.addEventListener('arcane-back-press', onBack);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('arcane-back-press', onBack);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [codexOpen, closeCodex]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const discoveredSet = useMemo(
    () => new Set<string>(save.discoveredCodexIds ?? []),
    [save.discoveredCodexIds],
  );
  const claimedSet = useMemo(
    () => new Set<string>(save.claimedCodexIds ?? []),
    [save.claimedCodexIds],
  );
  const unclaimedIds = useMemo(() => getUnclaimedCodexIds(save), [save]);
  const unclaimedSet = useMemo(() => new Set<string>(unclaimedIds), [unclaimedIds]);

  const discoveredCount = useMemo(() => {
    let count = 0;
    for (const entry of CODEX_ENTRIES) {
      if (discoveredSet.has(entry.id)) count += 1;
    }
    return count;
  }, [discoveredSet]);

  const unclaimedByCategory = useMemo(() => {
    const counts: Record<CodexCategoryId, number> = {
      guide: 0,
      rules: 0,
      balls: 0,
      reactions: 0,
      bestiary: 0,
      mechanics: 0,
      roguelike: 0,
      arsenal: 0,
    };
    for (const id of unclaimedIds) {
      const entry = CODEX_ENTRY_MAP.get(id);
      if (entry) {
        counts[entry.category] += 1;
      }
    }
    return counts;
  }, [unclaimedIds]);

  const normalizedQuery = codexSearchQuery.trim().toLowerCase();

  const filteredEntries = useMemo(() => {
    if (!normalizedQuery) {
      return CODEX_ENTRIES.filter((entry) => entry.category === codexCategory);
    }
    const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
    return CODEX_ENTRIES.filter((entry) => {
      const haystack = [
        entry.title,
        entry.subtitle,
        entry.subGroup ?? '',
        entry.detailBody ?? '',
        entry.tags.join(' '),
        entry.counterBanner,
        entry.threatBanner ?? '',
        entry.formula
          ? `${entry.formula.leftLabel} ${entry.formula.rightLabel} ${entry.formula.resultLabel}`
          : '',
        entry.statChips.map((c) => `${c.label} ${c.value}`).join(' '),
      ]
        .join(' ')
        .toLowerCase();
      return tokens.every((tk) => haystack.includes(tk));
    });
  }, [codexCategory, normalizedQuery]);

  const selectedEntry = useMemo(() => {
    if (!codexSelectedEntryId) return null;
    const found = CODEX_ENTRY_MAP.get(codexSelectedEntryId) ?? null;
    if (!found) return null;
    if (normalizedQuery && !filteredEntries.some((e) => e.id === found.id)) {
      return null;
    }
    return found;
  }, [codexSelectedEntryId, normalizedQuery, filteredEntries]);

  // Zero-frustration discovery guarantee: opening or selecting an entry immediately illuminates it
  useEffect(() => {
    if (codexOpen && selectedEntry && !discoveredSet.has(selectedEntry.id)) {
      discoverCodexEntries([selectedEntry.id]);
    }
  }, [codexOpen, selectedEntry, discoveredSet, discoverCodexEntries]);

  // Scroll detail card cleanly into view whenever player selects an entry
  useEffect(() => {
    if (codexOpen && selectedEntry && scrollBodyRef.current) {
      scrollBodyRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [codexOpen, selectedEntry?.id]);

  if (!codexOpen) {
    return null;
  }

  const showRewardFlash = (gems: number, count: number) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setRewardToast({ gems, count });
    toastTimerRef.current = window.setTimeout(() => {
      setRewardToast(null);
      toastTimerRef.current = null;
    }, 2400);
  };

  const handleClaimAll = () => {
    soundDirector.unlock();
    const res = claimAllCodexRewards();
    if (res.gems > 0) {
      soundDirector.playVictoryFanfare();
      soundDirector.playCoinZipper();
      showRewardFlash(res.gems, res.count);
    }
  };

  const handleClaimSingle = (entryId: string) => {
    soundDirector.unlock();
    const res = claimCodexReward(entryId);
    if (res.ok && res.gems > 0) {
      soundDirector.playStarStamp(2);
      soundDirector.playCoinZipper();
      showRewardFlash(res.gems, 1);
    }
  };

  const handleSelectEntry = (entry: CodexEntryDef) => {
    soundDirector.unlock();
    const wasUndiscovered = !discoveredSet.has(entry.id);
    if (wasUndiscovered) {
      discoverCodexEntries([entry.id]);
      soundDirector.playPetCast();
    } else {
      soundDirector.playButtonUp();
    }
    openCodex(entry.category, entry.id);
  };

  const handleSwitchCategory = (catId: CodexCategoryId) => {
    soundDirector.unlock();
    soundDirector.playButtonUp();
    setGuideAllCollapsed(false);
    if (codexSearchQuery) {
      setCodexSearchQuery('');
    }
    openCodex(catId, null);
    scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  };

  const unclaimedCount = unclaimedIds.length;
  const selectedRarity = selectedEntry ? RARITY_STYLE[selectedEntry.rarityTier] : null;
  const selectedDedupedTags = selectedEntry ? getDedupedEntryTags(selectedEntry) : [];
  const isSelectedDiscovered = selectedEntry ? discoveredSet.has(selectedEntry.id) : false;
  const isSelectedUnclaimed =
    selectedEntry !== null &&
    selectedEntry.category !== 'guide' &&
    isSelectedDiscovered &&
    !claimedSet.has(selectedEntry.id);

  const groupedSections = useMemo(() => {
    if (normalizedQuery || codexCategory === 'guide') return null;
    if (!filteredEntries.some((e) => Boolean(e.subGroup))) return null;
    const map = new Map<string, CodexEntryDef[]>();
    for (const entry of filteredEntries) {
      const key = entry.subGroup ?? '其他词条';
      const arr = map.get(key);
      if (arr) arr.push(entry);
      else map.set(key, [entry]);
    }
    return Array.from(map.entries());
  }, [filteredEntries, normalizedQuery, codexCategory]);

  // Smart 2~3 column matrix layout for statChips so neither short nor detailed metrics overflow
  const selectedStatUseThreeCols =
    selectedEntry !== null &&
    selectedEntry.statChips.length === 3 &&
    selectedEntry.statChips.every((c) => estimateVisualWidth(c.value) <= 12);

  const renderEntryCard = (entry: CodexEntryDef) => {
    const rarity = RARITY_STYLE[entry.rarityTier];
    const isDiscovered = discoveredSet.has(entry.id);
    const isUnclaimed = entry.category !== 'guide' && unclaimedSet.has(entry.id);
    const isSelected = selectedEntry?.id === entry.id;
    const primaryTag = entry.tags[0] ?? rarity.label;

    return (
      <button
        key={entry.id}
        type="button"
        data-testid={`codex-entry-${entry.id}`}
        onClick={() => handleSelectEntry(entry)}
        className={`relative flex min-w-0 cursor-pointer flex-col justify-between gap-1.5 overflow-hidden rounded-2xl border-2 bg-gradient-to-b p-2 text-left transition-transform duration-150 active:scale-[0.98] ${rarity.cardBg} ${
          isSelected
            ? 'border-amber-300 ring-2 ring-amber-300/80 brightness-110'
            : rarity.cardBorder
        } ${rarity.glowShadow}`}
      >
        <div className="flex min-w-0 items-start gap-2">
          <EntryThumb entry={entry} size="card" dimmed={!isDiscovered} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex items-center justify-between gap-1">
              <span
                className={`sc-pill-stroke shrink-0 rounded-full border border-[#120c22] px-1.5 py-0.5 text-[9px] leading-none ${rarity.badgeClass}`}
              >
                {rarity.label}
              </span>
              {isUnclaimed && (
                <span className="animate-badge-pip pointer-events-none inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[#120c22] bg-gradient-to-b from-amber-300 to-amber-600 px-1.5 py-0.5 text-[9.5px] leading-none shadow">
                  <span className="sc-pill-stroke text-white">+{CODEX_DISCOVERY_GEM_REWARD}</span>
                  <span className="sc-emoji text-[9.5px]">💎</span>
                </span>
              )}
            </div>
            <span className="sc-pill-stroke text-[11px] leading-tight break-keep text-white">
              {renderEmojiSafeText(entry.title)}
            </span>
            <span className="line-clamp-1 text-[10px] font-bold leading-tight break-keep text-slate-300/95">
              {renderEmojiSafeText(primaryTag)}
            </span>
          </div>
        </div>

        {!isDiscovered && entry.category !== 'guide' ? (
          <div className="flex w-full items-center justify-center gap-1 rounded-xl border border-amber-300/80 bg-gradient-to-r from-amber-500/30 via-purple-600/35 to-amber-500/30 px-2 py-1">
            <span className="sc-emoji text-[11px]">🔍</span>
            <span className="sc-pill-stroke text-[10px] leading-tight break-keep text-amber-200">
              研读点亮 +{CODEX_DISCOVERY_GEM_REWARD}
            </span>
            <span className="sc-emoji text-[11px]">💎</span>
          </div>
        ) : (
          <div className="flex w-full items-center justify-between gap-1 rounded-xl border border-white/10 bg-black/35 px-2 py-1">
            <span className="min-w-0 flex-1 line-clamp-1 text-[10px] font-bold leading-tight break-keep text-cyan-200/90">
              {renderEmojiSafeText(getConciseCardSubtitle(entry))}
            </span>
            <span className="sc-pill-stroke shrink-0 text-[10px] text-amber-300">
              {isSelected ? '检视中' : '详情▸'}
            </span>
          </div>
        )}
      </button>
    );
  };

  return (
    <div
      data-testid="modal-codex"
      className="safe-shell fixed inset-0 z-[80] mx-auto flex h-full w-full max-w-[480px] flex-col gap-1.5 overflow-x-hidden bg-[#070b19]/96 px-3 backdrop-blur-md"
    >
      {/* 1. TOP HEADER BAR */}
      <header className="flex shrink-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="sc-emoji shrink-0 text-xl">📖</span>
          <h2 className="sc-title-stroke min-w-0 truncate text-base text-amber-200 min-[360px]:text-lg">
            万象秘术百科
          </h2>
          <span
            data-testid="codex-progress-pill"
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-gradient-to-b from-[#1e2949] to-[#121931] px-2.5 py-0.5 text-[11px] shadow-[0_2px_0_#090c18]"
          >
            <span className="sc-pill-stroke text-cyan-300">
              已点亮 {discoveredCount}/{CODEX_ENTRIES.length}
            </span>
          </span>
        </div>

        <JuicyButton
          data-testid="btn-codex-close"
          variant="crimson"
          size="icon"
          aria-label="关闭百科"
          onClick={handleClose}
          className="min-h-[46px] min-w-[46px] shrink-0 whitespace-nowrap"
          faceClassName="whitespace-nowrap"
          labelClassName="whitespace-nowrap"
        >
          ✕
        </JuicyButton>
      </header>

      {/* Sparkling Gem Claim Celebration Toast */}
      {rewardToast && (
        <div
          data-testid="codex-reward-toast"
          className="animate-merge-pop flex shrink-0 items-center justify-between gap-2 rounded-2xl border-2 border-amber-300 bg-gradient-to-r from-[#4c1d95] via-[#6d28d9] to-[#4c1d95] px-3 py-1.5 shadow-[0_4px_14px_rgba(168,85,247,0.55)]"
        >
          <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
            <span className="sc-emoji text-base">✨</span>
            <span className="sc-pill-stroke truncate text-xs text-amber-200">
              {rewardToast.count > 1
                ? `秘典共鸣！已领 ${rewardToast.count} 条图鉴嘉奖`
                : '研读点亮成功！获得首次探索嘉奖'}
            </span>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#120c22] bg-black/45 px-2.5 py-0.5 text-xs">
            <GemIcon size={14} />
            <span className="sc-pill-stroke text-sky-300">+{rewardToast.gems}</span>
          </span>
        </div>
      )}

      {/* One-Tap Claim All Amber Shimmer Banner */}
      {unclaimedCount > 0 && (
        <div className="flex shrink-0 items-center justify-between gap-1.5 rounded-2xl border-2 border-amber-400/80 bg-gradient-to-r from-[#3a2610]/95 via-[#2a1d3d]/95 to-[#1b2542]/95 px-2.5 py-1.5 shadow-[0_4px_0_#0b0e1c]">
          <div className="flex min-w-0 items-center gap-1.5">
            <GemIcon size={17} />
            <span
              data-testid="codex-unclaimed-label"
              className="sc-pill-stroke whitespace-nowrap text-[11.5px] text-amber-200"
            >
              待领宝石 · {unclaimedCount} 项
            </span>
          </div>
          <JuicyButton
            data-testid="btn-codex-claim-all"
            variant="gold"
            size="sm"
            onClick={handleClaimAll}
            className="shrink-0 whitespace-nowrap"
            faceClassName="skill-card-sheen overflow-hidden px-2.5 py-1 whitespace-nowrap"
            labelClassName="gap-1 text-xs whitespace-nowrap"
          >
            <span className="sc-emoji text-sm">🎁</span>
            <span>一键领钻 +{unclaimedCount * CODEX_DISCOVERY_GEM_REWARD}</span>
            <span className="sc-emoji text-sm">💎</span>
          </JuicyButton>
        </div>
      )}

      {/* 2. CROSS-CATEGORY REAL-TIME FUZZY SEARCH BAR */}
      <div className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-2xl border-2 border-[#120c22] bg-[#11182d] px-2.5 py-1.5 shadow-[inset_0_2px_4px_rgba(0,0,0,0.55),0_3px_0_#0a0d1a]">
        <span className="sc-emoji shrink-0 text-sm">🔍</span>
        <input
          type="text"
          data-testid="codex-search-input"
          value={codexSearchQuery}
          onChange={(e) => setCodexSearchQuery(e.target.value)}
          placeholder="搜索指南 / 魔球 / 首领 / 17种机关 / 12大套装 / 神装..."
          className="min-h-[36px] min-w-0 flex-1 bg-transparent text-xs font-bold text-slate-100 placeholder-slate-400/80 outline-none"
        />
        {codexSearchQuery.length > 0 && (
          <button
            type="button"
            data-testid="btn-codex-search-clear"
            onClick={() => {
              soundDirector.unlock();
              soundDirector.playButtonUp();
              setCodexSearchQuery('');
            }}
            className="sc-pill-stroke relative inline-flex min-h-[30px] shrink-0 cursor-pointer items-center gap-0.5 whitespace-nowrap rounded-full border border-[#120c22] bg-gradient-to-b from-slate-600 to-slate-800 px-2.5 py-0.5 text-[11px] text-slate-100 after:absolute after:-inset-2 after:content-[''] active:scale-95"
          >
            ✕ 清空
          </button>
        )}
      </div>

      {/* 3. 8-CATEGORY 4×2 CAPSULE TAB GRID (Zero Horizontal Overflow on 390px) */}
      <nav aria-label="百科分类" className="grid shrink-0 grid-cols-4 gap-1">
        {CODEX_CATEGORIES.map((cat) => {
          const isActive = !normalizedQuery && codexCategory === cat.id;
          const catUnclaimed = unclaimedByCategory[cat.id];
          return (
            <button
              key={cat.id}
              type="button"
              data-testid={`codex-tab-${cat.id}`}
              onClick={() => handleSwitchCategory(cat.id)}
              className={`relative flex min-h-[44px] min-w-0 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 px-1 py-1 transition-transform duration-150 active:scale-95 ${
                isActive
                  ? 'border-amber-300 bg-gradient-to-b from-[#4f359b] via-[#34226e] to-[#211549] shadow-[0_3px_0_#110a29,inset_0_1px_0_rgba(255,255,255,0.3)]'
                  : 'border-[#110c20] bg-gradient-to-b from-[#1e2744] to-[#13192e] opacity-90 shadow-[0_3px_0_#090c18]'
              }`}
            >
              <span className="sc-emoji text-xs leading-none">{cat.icon}</span>
              <span
                className={`sc-pill-stroke text-[11px] leading-tight ${
                  isActive ? 'text-amber-200' : 'text-slate-200'
                }`}
              >
                {cat.shortLabel}
              </span>
              {catUnclaimed > 0 && (
                <span
                  data-testid={`codex-tab-badge-${cat.id}`}
                  className="animate-badge-pip pointer-events-none absolute -top-1 -right-1 z-10 flex h-4 min-w-4 items-center justify-center rounded-full border border-[#120c22] bg-gradient-to-b from-[#ff5969] to-[#d9162d] px-1 text-[9px] font-black text-white shadow"
                >
                  {catUnclaimed}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Active Search Filter Scope Indicator */}
      {normalizedQuery.length > 0 && (
        <div className="flex shrink-0 items-center justify-between px-1 text-[11px]">
          <span className="sc-pill-stroke text-cyan-300">
            全馆跨 8 类检索 · 匹配 {filteredEntries.length} 条结果
          </span>
          <span className="text-[10px] font-bold text-slate-400">
            点击任意卡片即刻研读
          </span>
        </div>
      )}

      {/* 4. MAIN SCROLL STAGE: VISUAL DETAIL DRAWER + HANDBOOK / GROUPED / 2-COL GRID */}
      <div
        ref={scrollBodyRef}
        className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overflow-x-hidden pr-0.5 pb-2"
      >
        {/* SELECTED ENTRY STRUCTURED VISUAL DETAIL CARD */}
        {selectedEntry && selectedRarity && (codexCategory !== 'guide' || normalizedQuery.length > 0) && (
          <section
            key={selectedEntry.id}
            data-testid="codex-detail-card"
            className={`animate-chapter-switch flex shrink-0 flex-col gap-2 rounded-2xl border-[2.5px] bg-gradient-to-b p-2.5 ${selectedRarity.cardBorder} ${selectedRarity.cardBg} ${selectedRarity.glowShadow}`}
          >
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <EntryThumb entry={selectedEntry} size="detail" />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-1">
                    <span
                      className={`sc-pill-stroke whitespace-nowrap rounded-full border border-[#120c22] px-2 py-0.5 text-[10px] ${selectedRarity.badgeClass}`}
                    >
                      {selectedRarity.label}
                    </span>
                    {selectedDedupedTags.map((tag, idx) => (
                      <span
                        key={idx}
                        className="sc-pill-stroke rounded-full border border-white/15 bg-black/40 px-2 py-0.5 text-[10px] leading-tight break-keep text-sky-200"
                      >
                        {renderEmojiSafeText(tag)}
                      </span>
                    ))}
                  </div>
                  <h3 className="sc-text-stroke text-base leading-tight break-keep text-white">
                    {renderEmojiSafeText(selectedEntry.title)}
                  </h3>
                  <p className="text-xs font-bold leading-snug break-keep text-slate-200/95">
                    {renderEmojiSafeText(selectedEntry.subtitle)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                data-testid="btn-codex-collapse-detail"
                aria-label="收起详情"
                onClick={() => {
                  soundDirector.unlock();
                  soundDirector.playButtonUp();
                  openCodex(codexCategory, null);
                }}
                className="sc-pill-stroke flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-xl border-2 border-[#120c22] bg-[#1a223c] px-3 py-1 text-[11px] text-slate-200 shadow-[0_2px_0_#090c18] active:scale-95"
              >
                ▲ 收起
              </button>
            </div>

            {selectedEntry.formula && (
              <div
                data-testid="codex-detail-formula"
                className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1.15fr)] items-stretch gap-1 rounded-xl border-2 border-[#120c22] bg-[#0b1022]/90 p-2 shadow-[inset_0_2px_6px_rgba(0,0,0,0.6)]"
              >
                <div className="flex min-w-0 flex-col items-center justify-center rounded-lg border border-white/10 bg-[#151e38] px-1.5 py-1 text-center">
                  <span className="sc-emoji text-xl leading-none">
                    {selectedEntry.formula.leftIcon}
                  </span>
                  <span className="mt-1 w-full break-keep text-center text-[10px] leading-tight font-extrabold text-slate-200">
                    {renderEmojiSafeText(selectedEntry.formula.leftLabel)}
                  </span>
                </div>
                <span className="sc-pill-stroke shrink-0 self-center text-sm text-amber-300">+</span>
                <div className="flex min-w-0 flex-col items-center justify-center rounded-lg border border-white/10 bg-[#151e38] px-1.5 py-1 text-center">
                  <span className="sc-emoji text-xl leading-none">
                    {selectedEntry.formula.rightIcon}
                  </span>
                  <span className="mt-1 w-full break-keep text-center text-[10px] leading-tight font-extrabold text-slate-200">
                    {renderEmojiSafeText(selectedEntry.formula.rightLabel)}
                  </span>
                </div>
                <span className="sc-pill-stroke shrink-0 self-center text-sm text-cyan-300">➔</span>
                <div className="flex min-w-0 flex-col items-center justify-center rounded-lg border-2 border-amber-400/75 bg-gradient-to-b from-amber-500/25 to-purple-900/50 px-1.5 py-1 text-center shadow-[0_0_12px_rgba(251,191,36,0.22)]">
                  <span className="sc-emoji text-xl leading-none">
                    {selectedEntry.formula.resultIcon}
                  </span>
                  <span className="mt-1 w-full break-keep text-center text-[10px] leading-tight font-black text-amber-200">
                    {renderEmojiSafeText(selectedEntry.formula.resultLabel)}
                  </span>
                </div>
              </div>
            )}

            {selectedEntry.statChips.length > 0 && (
              <div
                data-testid="codex-detail-stats"
                className={`grid gap-1.5 ${
                  selectedStatUseThreeCols ? 'grid-cols-3' : 'grid-cols-2'
                }`}
              >
                {selectedEntry.statChips.map((chip, idx) => {
                  const tone = STAT_TONE_STYLE[chip.tone ?? 'cyan'];
                  const spanFull =
                    !selectedStatUseThreeCols &&
                    selectedEntry.statChips.length % 2 === 1 &&
                    idx === selectedEntry.statChips.length - 1;
                  return (
                    <div
                      key={idx}
                      className={`flex min-w-0 flex-col justify-between rounded-xl border px-2.5 py-1.5 ${tone.box} ${
                        spanFull ? 'col-span-2' : ''
                      }`}
                    >
                      <span className={`text-[10px] leading-tight font-extrabold break-keep ${tone.label}`}>
                        {renderEmojiSafeText(chip.label)}
                      </span>
                      <span className={`sc-pill-stroke mt-0.5 text-xs leading-snug break-keep ${tone.value}`}>
                        {renderEmojiSafeText(chip.value)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {selectedEntry.detailBody && (
              <div
                data-testid="codex-detail-body"
                className="rounded-xl border border-white/12 bg-[#0a1024]/85 px-2.5 py-2 text-[11.5px] font-semibold leading-relaxed whitespace-pre-line text-slate-200"
              >
                {renderEmojiSafeText(selectedEntry.detailBody)}
              </div>
            )}

            {selectedEntry.threatBanner && (
              <div
                data-testid="codex-detail-threat"
                className="flex items-start gap-2 rounded-xl border-2 border-rose-400/70 bg-gradient-to-r from-[#4c1022]/95 via-[#381228]/95 to-[#2b1228]/95 px-2.5 py-1.5 shadow-[inset_0_1px_0_rgba(251,113,133,0.25)]"
              >
                <span className="sc-emoji mt-0.5 shrink-0 text-sm">⚠️</span>
                <div className="min-w-0 flex-1 text-xs font-extrabold leading-snug text-rose-100">
                  <span className="sc-pill-stroke mr-1 text-amber-300">高危机制 ·</span>
                  {renderEmojiSafeText(selectedEntry.threatBanner)}
                </div>
              </div>
            )}

            <div
              data-testid="codex-detail-counter"
              className="flex items-start gap-2 rounded-xl border-2 border-emerald-400/70 bg-gradient-to-r from-[#0d332a]/95 via-[#0f2b3c]/95 to-[#122238]/95 px-2.5 py-1.5 shadow-[inset_0_1px_0_rgba(52,211,153,0.25)]"
            >
              <span className="sc-emoji mt-0.5 shrink-0 text-sm">💡</span>
              <div className="min-w-0 flex-1 text-xs font-extrabold leading-snug text-emerald-100">
                <span className="sc-pill-stroke mr-1 text-emerald-300">破局锦囊 ·</span>
                {renderEmojiSafeText(selectedEntry.counterBanner)}
              </div>
            </div>

            {isSelectedUnclaimed && (
              <JuicyButton
                data-testid="btn-codex-claim-single"
                variant="gold"
                size="sm"
                onClick={() => handleClaimSingle(selectedEntry.id)}
                className="w-full whitespace-nowrap"
                faceClassName="skill-card-sheen overflow-hidden py-1.5 whitespace-nowrap"
                labelClassName="text-xs whitespace-nowrap"
              >
                <span className="sc-emoji text-sm">✨</span>
                <span>领取首次研读奖励 +{CODEX_DISCOVERY_GEM_REWARD}</span>
                <span className="sc-emoji text-sm">💎</span>
              </JuicyButton>
            )}
          </section>
        )}

        {/* ENTRY LIST: HANDBOOK 1-COL ACCORDION / SUBGROUPED 2-COL / FLAT 2-COL */}
        {filteredEntries.length === 0 ? (
          <div className="sc-card flex flex-col items-center justify-center gap-2 px-4 py-8 text-center">
            <span className="sc-emoji text-3xl">🔭</span>
            <p className="sc-text-stroke text-sm text-slate-200">未找到匹配的秘术词条</p>
            <p className="text-xs font-bold text-slate-400">
              试试搜索「指南」「融化」「3列重击」「神装升阶」「虫洞」或清空关键词
            </p>
          </div>
        ) : !normalizedQuery && codexCategory === 'guide' ? (
          <div data-testid="codex-guide-list" className="flex flex-col gap-2">
            {filteredEntries.map((entry, idx) => {
              const rarity = RARITY_STYLE[entry.rarityTier];
              const isExpanded = selectedEntry
                ? selectedEntry.id === entry.id
                : !guideAllCollapsed && idx === 0;
              return (
                <article
                  key={entry.id}
                  data-testid={`codex-entry-${entry.id}`}
                  className={`flex flex-col overflow-hidden rounded-2xl border-2 bg-gradient-to-b transition-all ${rarity.cardBg} ${
                    isExpanded ? 'border-amber-300 shadow-[0_4px_14px_rgba(251,191,36,0.2)]' : rarity.cardBorder
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      soundDirector.unlock();
                      soundDirector.playButtonUp();
                      if (isExpanded) {
                        setGuideAllCollapsed(true);
                        openCodex('guide', null);
                      } else {
                        setGuideAllCollapsed(false);
                        openCodex('guide', entry.id);
                      }
                    }}
                    className="flex w-full cursor-pointer items-center justify-between gap-2.5 p-2.5 text-left"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#120c22] bg-black/35 text-2xl">
                        <span className="sc-emoji">{entry.icon}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="sc-pill-stroke text-xs leading-snug text-amber-200">
                          {renderEmojiSafeText(entry.title)}
                        </h3>
                        <p className="mt-0.5 line-clamp-2 text-[10.5px] font-bold leading-snug text-slate-300">
                          {renderEmojiSafeText(entry.subtitle)}
                        </p>
                      </div>
                    </div>
                    <span className="sc-pill-stroke shrink-0 rounded-lg border border-white/15 bg-black/40 px-2 py-1 text-[10px] text-cyan-200">
                      {isExpanded ? '▲ 收起' : '▼ 展开'}
                    </span>
                  </button>

                  {isExpanded && (
                    <div className="flex flex-col gap-2 border-t border-white/10 bg-[#0a1022]/85 px-2.5 py-2.5">
                      {entry.statChips.length > 0 && (
                        <div className="grid grid-cols-3 gap-1.5">
                          {entry.statChips.map((chip, cIdx) => {
                            const tone = STAT_TONE_STYLE[chip.tone ?? 'cyan'];
                            return (
                              <div key={cIdx} className={`rounded-xl border px-2 py-1 ${tone.box}`}>
                                <div className={`text-[9.5px] font-extrabold ${tone.label}`}>
                                  {renderEmojiSafeText(chip.label)}
                                </div>
                                <div className={`sc-pill-stroke mt-0.5 text-[10.5px] leading-tight ${tone.value}`}>
                                  {renderEmojiSafeText(chip.value)}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {entry.detailBody && (
                        <p className="whitespace-pre-line text-[11.5px] font-semibold leading-relaxed text-slate-200">
                          {renderEmojiSafeText(entry.detailBody)}
                        </p>
                      )}
                      <div className="flex items-start gap-1.5 rounded-xl border border-emerald-400/55 bg-emerald-950/60 px-2.5 py-1.5 text-[11px] font-bold text-emerald-100">
                        <span className="sc-emoji shrink-0">💡</span>
                        <span>{renderEmojiSafeText(entry.counterBanner)}</span>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        ) : groupedSections ? (
          <div className="flex flex-col gap-3">
            {groupedSections.map(([groupTitle, items]) => (
              <div key={groupTitle} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between rounded-xl border border-white/12 bg-[#131d38]/90 px-2.5 py-1">
                  <span className="sc-pill-stroke text-xs text-amber-200">
                    {renderEmojiSafeText(groupTitle)}
                  </span>
                  <span className="text-[10px] font-black text-cyan-300">
                    {items.length} 项
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {items.map((entry) => renderEntryCard(entry))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {filteredEntries.map((entry) => renderEntryCard(entry))}
          </div>
        )}
      </div>
    </div>
  );
};

export default CodexModal;

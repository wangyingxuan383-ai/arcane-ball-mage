import React, { useEffect, useMemo, useRef, useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import {
  CHAPTER_CONFIGS,
  CHAPTER_WAVE_THEME_META,
  MODIFIER_META,
  MONSTER_META,
  REALM_CONFIGS,
  STAR_MILESTONES,
  TIER_META,
  getChapterWaveChestReward,
  getChapterWaveChestThresholds,
  getGearDisplayName,
} from '../core/catalog';
import { BOARD_PROP_META } from '../core/codexCatalog';
import {
  CHAPTERS_PER_REALM,
  MAX_INVENTORY_CAPACITY,
  TOTAL_CAMPAIGN_CHAPTERS,
} from '../core/contracts';
import {
  MAGE_HERO_META,
  computeMageSchoolVsBossMultiplier,
  getLocalDayKey,
} from '../core/mageArsenalCatalog';
import {
  SWEEP_DAILY_LIMIT,
  SWEEP_FREE_DAILY,
  SWEEP_GEM_COST,
  SWEEP_MIN_STARS,
  getClaimableStarMilestones,
  getTotalEarnedStars,
  isWaveMilestoneChestClaimable,
  useGameStore,
} from '../store/useGameStore';
import { CrystalIcon, GemIcon, Star3DIcon } from './GameIcons';
import { JuicyButton } from './JuicyButton';
import { renderEmojiSafeText } from './emojiText';

export interface ChapterMapModalProps {
  onClose: () => void;
}

interface MilestoneToast {
  claimedCount: number;
  gems: number;
  crystals: number;
}

function splitPaceTag(paceTag: string): { emoji: string | null; label: string } {
  if (paceTag.startsWith('⚡')) return { emoji: '⚡', label: paceTag.slice('⚡'.length) };
  if (paceTag.startsWith('💀')) return { emoji: '💀', label: paceTag.slice('💀'.length) };
  if (paceTag.startsWith('👑')) return { emoji: '👑', label: paceTag.slice('👑'.length) };
  if (paceTag.startsWith('🎓')) return { emoji: '🎓', label: paceTag.slice('🎓'.length) };
  if (paceTag.startsWith('🧭')) return { emoji: '🧭', label: paceTag.slice('🧭'.length) };
  if (paceTag.startsWith('⚔️')) return { emoji: '⚔️', label: paceTag.slice('⚔️'.length) };
  return { emoji: null, label: paceTag };
}

export const ChapterMapModal: React.FC<ChapterMapModalProps> = ({ onClose }) => {
  const save = useGameStore((s) => s.save);
  const selectChapter = useGameStore((s) => s.selectChapter);
  const claimAllStarMilestones = useGameStore((s) => s.claimAllStarMilestones);
  const claimWaveMilestoneChest = useGameStore((s) => s.claimWaveMilestoneChest);
  const sweepChapter = useGameStore((s) => s.sweepChapter);
  const openQuickInspect = useGameStore((s) => s.openQuickInspect);

  const activeMageId = save.activeMageId ?? 'arcane_apprentice';
  const unlockedMageCount = useMemo(
    () => Object.values(save.mages ?? {}).filter((m) => m?.unlocked).length,
    [save.mages],
  );
  const showSchoolAffinity = save.unlockedChapter >= 4 || unlockedMageCount > 1;

  const initialRealmId = Math.max(
    1,
    Math.min(REALM_CONFIGS.length, Math.ceil(save.selectedChapter / CHAPTERS_PER_REALM)),
  );
  const [selectedRealmId, setSelectedRealmId] = useState<number>(initialRealmId);
  const [milestoneToast, setMilestoneToast] = useState<MilestoneToast | null>(null);
  const [mapActionToast, setMapActionToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const actionToastTimerRef = useRef<number | null>(null);
  const activeRealmBtnRef = useRef<HTMLButtonElement | null>(null);

  const showMapToast = (msg: string) => {
    setMapActionToast(msg);
    if (actionToastTimerRef.current !== null) {
      window.clearTimeout(actionToastTimerRef.current);
    }
    actionToastTimerRef.current = window.setTimeout(() => {
      setMapActionToast(null);
      actionToastTimerRef.current = null;
    }, 2500);
  };

  // Close on Android Hardware Back press or Escape key (yields if higher modal is open above)
  useEffect(() => {
    const canDismiss = (ev: Event) => {
      if (ev.defaultPrevented) return false;
      const st = useGameStore.getState();
      if (st.quickInspectEntryId || st.settingsOpen || st.codexOpen) {
        return false;
      }
      return true;
    };
    const onBack = (ev: Event) => {
      if (!canDismiss(ev)) return;
      ev.preventDefault();
      onClose();
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      if (!canDismiss(ev)) return;
      ev.preventDefault();
      onClose();
    };
    window.addEventListener('arcane-back-press', onBack);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('arcane-back-press', onBack);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    activeRealmBtnRef.current?.scrollIntoView({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, [selectedRealmId]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (actionToastTimerRef.current !== null) {
        window.clearTimeout(actionToastTimerRef.current);
      }
    };
  }, []);

  const todayKey = getLocalDayKey();
  const sweepsUsedToday =
    save.sweepState?.dayKey === todayKey ? Math.max(0, save.sweepState?.sweepsUsed ?? 0) : 0;
  const freeSweepsLeft = Math.max(0, SWEEP_FREE_DAILY - sweepsUsedToday);
  const sweepsLeftToday = Math.max(0, SWEEP_DAILY_LIMIT - sweepsUsedToday);

  const handleWaveChestTap = (
    e: React.MouseEvent,
    chapterId: number,
    slot: 1 | 2 | 3,
    reqWave: number,
  ) => {
    e.stopPropagation();
    soundDirector.unlock();
    const claimedList = save.claimedWaveChests?.[chapterId] ?? [];
    if (claimedList.includes(slot)) {
      soundDirector.playButtonUp();
      showMapToast(`第${chapterId}章 · 第${reqWave}波秘宝箱已领取`);
      return;
    }
    if (isWaveMilestoneChestClaimable(save, chapterId, slot)) {
      const res = claimWaveMilestoneChest(chapterId, slot);
      if (res.ok && res.reward) {
        soundDirector.playVictoryFanfare();
        soundDirector.playStarStamp(2);
        const scrollPart =
          res.reward.wishScrolls > 0 ? ` +${res.reward.wishScrolls}祈愿券` : '';
        showMapToast(
          `🎁 波次秘宝已领：+${res.reward.gold}金币 +${res.reward.gems}宝石 +${res.reward.crystals}晶石${scrollPart}`,
        );
      }
      return;
    }
    soundDirector.playButtonDown();
    const preview = getChapterWaveChestReward(chapterId, slot);
    const scrollPart = preview.wishScrolls > 0 ? ` +${preview.wishScrolls}祈愿券` : '';
    showMapToast(
      `第${chapterId}章达第${reqWave}波可领：+${preview.gold}金币 +${preview.gems}宝石 +${preview.crystals}晶石${scrollPart}`,
    );
  };

  const handleQuickSweepTap = (e: React.MouseEvent, chapterId: number) => {
    e.stopPropagation();
    soundDirector.unlock();
    if (sweepsLeftToday <= 0) {
      soundDirector.playButtonDown();
      showMapToast(`今日扫荡次数已用完 (${SWEEP_DAILY_LIMIT}/${SWEEP_DAILY_LIMIT})`);
      return;
    }
    if (freeSweepsLeft <= 0 && save.gems < SWEEP_GEM_COST) {
      soundDirector.playButtonDown();
      showMapToast(`秘术宝石不足（需 ${SWEEP_GEM_COST} 宝石）`);
      return;
    }
    const embersBefore = useGameStore.getState().save.astralEmbers ?? 0;
    const res = sweepChapter(chapterId);
    if (!res.ok) {
      soundDirector.playButtonDown();
      if (useGameStore.getState().save.inventory.length >= MAX_INVENTORY_CAPACITY) {
        showMapToast('背包已满 (80/80)，请先合成或熔炼装备后再扫荡');
      }
      return;
    }
    soundDirector.playCoinZipper();
    soundDirector.playStarStamp(3);
    const mageName = MAGE_HERO_META[res.targetMageId]?.shortName ?? '法师';
    const embersGained =
      res.overflowEmbersGained ??
      Math.max(0, (useGameStore.getState().save.astralEmbers ?? 0) - embersBefore);
    const shardOrEmberText =
      res.shardsGained === 0
        ? `星辉余烬+${embersGained}`
        : embersGained > 0
          ? `${mageName}魂晶+${res.shardsGained} · 星辉余烬+${embersGained}`
          : `${mageName}魂晶+${res.shardsGained}`;
    const gearText = res.gearDropped
      ? ` · ${TIER_META[res.gearDropped.tier].name}${getGearDisplayName(res.gearDropped)}`
      : '';
    showMapToast(
      `⚡ 第${chapterId}章扫荡：+${res.goldGained}金币 · ${shardOrEmberText}${gearText}`,
    );
  };

  const totalStars = useMemo(() => getTotalEarnedStars(save), [save]);
  const claimableMilestones = useMemo(() => getClaimableStarMilestones(save), [save]);
  const readyMilestone = claimableMilestones[0] ?? null;

  const targetMilestone = useMemo(() => {
    if (readyMilestone) return readyMilestone;
    const claimed = save.claimedStarMilestones ?? [];
    return (
      STAR_MILESTONES.find((m) => !claimed.includes(m.starsRequired)) ??
      STAR_MILESTONES[STAR_MILESTONES.length - 1]!
    );
  }, [readyMilestone, save.claimedStarMilestones]);

  const allMilestonesClaimed = useMemo(() => {
    const claimed = save.claimedStarMilestones ?? [];
    return STAR_MILESTONES.every((m) => claimed.includes(m.starsRequired));
  }, [save.claimedStarMilestones]);

  const selectedRealm = useMemo(
    () => REALM_CONFIGS.find((r) => r.id === selectedRealmId) ?? REALM_CONFIGS[0]!,
    [selectedRealmId],
  );

  const realmChapters = useMemo(() => {
    const startIdx = (selectedRealmId - 1) * CHAPTERS_PER_REALM;
    return CHAPTER_CONFIGS.slice(startIdx, startIdx + CHAPTERS_PER_REALM);
  }, [selectedRealmId]);

  const realmEarnedStars = useMemo(() => {
    let sum = 0;
    for (const ch of realmChapters) {
      sum += save.chapterStars[ch.id] ?? 0;
    }
    return sum;
  }, [realmChapters, save.chapterStars]);

  const maxTotalStars = TOTAL_CAMPAIGN_CHAPTERS * 3;
  const maxRealmStars = CHAPTERS_PER_REALM * 3;
  const sigMonsterMeta = MONSTER_META[selectedRealm.signatureMonsterKind];
  const sigPropMeta = BOARD_PROP_META[selectedRealm.signaturePropKind];

  const isRealmBossCountered =
    showSchoolAffinity &&
    computeMageSchoolVsBossMultiplier(activeMageId, selectedRealm.primaryBossKind) > 1;

  const handleClaimAllMilestones = () => {
    if (claimableMilestones.length < 1) return;
    soundDirector.unlock();
    const pendingBefore = claimableMilestones.length;
    const res = claimAllStarMilestones();
    if (res.claimedCount <= 0) {
      soundDirector.playButtonDown();
      if (useGameStore.getState().save.inventory.length >= MAX_INVENTORY_CAPACITY) {
        showMapToast('背包已满 (80/80)，请先合成或熔炼装备后再领星数秘宝');
      }
      return;
    }

    soundDirector.playVictoryFanfare();
    soundDirector.playStarStamp(3);
    if (
      res.claimedCount < pendingBefore &&
      useGameStore.getState().save.inventory.length >= MAX_INVENTORY_CAPACITY
    ) {
      showMapToast('背包已满 (80/80)，请先合成或熔炼装备后再领星数秘宝');
    }
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setMilestoneToast({
      claimedCount: res.claimedCount,
      gems: res.totalGems,
      crystals: res.totalCrystals,
    });
    toastTimerRef.current = window.setTimeout(() => {
      setMilestoneToast(null);
      toastTimerRef.current = null;
    }, 2600);
  };

  const handleNodeTap = (chapterId: number) => {
    soundDirector.unlock();
    soundDirector.playButtonUp();
    selectChapter(chapterId);
    onClose();
  };

  const progressPct = Math.min(
    100,
    (Math.min(totalStars, targetMilestone.starsRequired) /
      Math.max(1, targetMilestone.starsRequired)) *
      100,
  );

  return (
    <div
      data-testid="chapter-map-modal"
      className="safe-shell fixed inset-0 z-50 mx-auto flex h-full w-full max-w-[480px] flex-col gap-2 bg-[#070b19]/95 px-3 backdrop-blur-sm"
    >
      {/* Header Row: Title + Total Stars + >=48x48px Close Button */}
      <div className="flex items-center justify-between gap-1.5 min-[360px]:gap-2">
        <div className="flex min-w-0 items-center gap-1.5 min-[360px]:gap-2">
          <span className="sc-emoji shrink-0 text-lg min-[360px]:text-xl">🗺️</span>
          <h2 className="sc-title-stroke min-w-0 truncate text-base text-amber-200 min-[360px]:text-lg">
            十界征途地图
          </h2>
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-[#161f3a] px-2 py-0.5 text-xs min-[360px]:px-2.5">
            <Star3DIcon size={16} lit={true} uid="map_hdr_star" />
            <span className="sc-pill-stroke text-amber-300">
              {totalStars}/{maxTotalStars}
            </span>
          </span>
        </div>

        <JuicyButton
          data-testid="btn-close-chapter-map"
          variant="crimson"
          size="icon"
          aria-label="关闭地图"
          onClick={onClose}
          className="min-h-[48px] min-w-[48px] shrink-0"
        >
          ✕
        </JuicyButton>
      </div>

      {/* Top Star Milestone Chest Bar + [🎁 一键全领] */}
      <div className="sc-card relative flex flex-col gap-1.5 px-3 py-2">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <img
                  src="/assets/sprites/icon_chest_gold.png"
                  alt=""
                  aria-hidden="true"
                  className="h-4 w-4 object-contain"
                />
                <span className="sc-pill-stroke text-amber-200">
                  {allMilestonesClaimed
                    ? '全星秘宝已集齐!'
                    : claimableMilestones.length > 1
                      ? `星数之路 · 可领 ${claimableMilestones.length} 阶秘宝!`
                      : readyMilestone
                        ? `秘宝已达成 ${readyMilestone.starsRequired}`
                        : `下一秘宝 ${Math.min(totalStars, targetMilestone.starsRequired)}/${targetMilestone.starsRequired}`}
                </span>
                {!allMilestonesClaimed && claimableMilestones.length <= 1 && (
                  <Star3DIcon size={12} lit={true} uid="map_ms_star" />
                )}
              </span>

              {!allMilestonesClaimed && !readyMilestone && (
                <div className="flex items-center gap-1 whitespace-nowrap">
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-black/45 px-1.5 py-0.5 text-[10px]">
                    <GemIcon size={11} />
                    <span className="sc-pill-stroke text-sky-200">
                      +{targetMilestone.rewardGems}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-black/45 px-1.5 py-0.5 text-[10px]">
                    <CrystalIcon size={11} />
                    <span className="sc-pill-stroke text-fuchsia-200">
                      +{targetMilestone.rewardCrystals}
                    </span>
                  </span>
                  <span
                    style={{
                      backgroundColor: TIER_META[targetMilestone.guaranteedGearTier].colorHex,
                    }}
                    className="sc-pill-stroke rounded-full border border-[#120c22] px-1.5 py-0.5 text-[10px]"
                  >
                    {TIER_META[targetMilestone.guaranteedGearTier].name}装
                  </span>
                </div>
              )}
            </div>

            <div className="relative h-2.5 w-full overflow-hidden rounded-full border border-[#0b0e1b] bg-[#0a0e1d]">
              <div
                style={{ width: `${allMilestonesClaimed ? 100 : progressPct}%` }}
                className="h-full rounded-full bg-gradient-to-r from-[#f59e0b] via-[#fde047] to-[#34d399] transition-all duration-300"
              />
            </div>
          </div>

          {claimableMilestones.length >= 1 && (
            <JuicyButton
              data-testid="btn-claim-all-star-milestones"
              variant="gold"
              size="md"
              badgeCount={claimableMilestones.length}
              onClick={handleClaimAllMilestones}
              className="min-h-[48px] shrink-0 ring-2 ring-amber-300/85"
              faceClassName="px-3 py-1.5 whitespace-nowrap"
              labelClassName="text-xs whitespace-nowrap"
            >
              <span
                data-testid="btn-claim-star-milestone"
                className="inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span className="sc-emoji">🎁</span>
                <span>一键全领</span>
              </span>
            </JuicyButton>
          )}
        </div>

        {/* Celebratory Toast when claiming Star Milestones */}
        {milestoneToast && (
          <div
            data-testid="star-milestone-toast"
            className="animate-merge-pop flex items-center justify-between gap-2 rounded-xl border-2 border-[#ffe066] bg-gradient-to-r from-[#4c1d95] via-[#6d28d9] to-[#4c1d95] px-2.5 py-1.5"
          >
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="sc-emoji text-sm">🎁</span>
              <span className="sc-pill-stroke text-xs text-amber-200">
                已领 {milestoneToast.claimedCount} 阶星数秘宝与神装!
              </span>
            </div>
            <div className="flex items-center gap-1.5 whitespace-nowrap text-xs">
              <span className="inline-flex items-center gap-0.5">
                <GemIcon size={13} />
                <span className="sc-pill-stroke text-sky-200">+{milestoneToast.gems}</span>
              </span>
              <span className="inline-flex items-center gap-0.5">
                <CrystalIcon size={13} />
                <span className="sc-pill-stroke text-fuchsia-200">
                  +{milestoneToast.crystals}
                </span>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Horizontal Scrollable 10-Realm Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {REALM_CONFIGS.map((realm) => {
          const isSelected = realm.id === selectedRealmId;
          const realmFirstChap = (realm.id - 1) * CHAPTERS_PER_REALM + 1;
          const isRealmLocked = realmFirstChap > save.unlockedChapter;

          return (
            <button
              key={realm.id}
              ref={isSelected ? activeRealmBtnRef : null}
              type="button"
              data-testid={`realm-tab-${realm.id}`}
              onClick={() => {
                soundDirector.unlock();
                soundDirector.playButtonUp();
                setSelectedRealmId(realm.id);
              }}
              className={`flex min-h-[48px] shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-xl border-2 px-3 py-1.5 text-xs transition-transform active:scale-95 ${
                isSelected
                  ? 'border-amber-300 bg-gradient-to-b from-[#3b4f8c] to-[#1e2952] shadow-[0_3px_0_#0b0e1c]'
                  : isRealmLocked
                    ? 'border-[#141a2e] bg-[#12172a]/80 opacity-75'
                    : 'border-[#141a2e] bg-[#1a223b]'
              }`}
            >
              {isRealmLocked && <span className="sc-emoji text-[10px]">🔒</span>}
              <span
                className={`sc-pill-stroke ${
                  isSelected ? 'text-amber-200' : 'text-slate-200'
                }`}
              >
                第{realm.id}界 {realm.name}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Realm Painted Diorama Banner + Signature Monster & Prop Showcase */}
      <div className="sc-card relative flex min-h-[86px] shrink-0 items-center justify-between gap-2 overflow-hidden px-3.5 py-2">
        <img
          src={selectedRealm.dioramaBgPath}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-85"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#090d1ef2] via-[#0e152eb3] to-[#090d1ee0]"
        />

        <div className="relative z-10 flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-1.5 whitespace-nowrap">
            <span className="sc-title-stroke text-base text-amber-200">
              第{selectedRealm.id}界 · {selectedRealm.name}
            </span>
            <span className="sc-pill-stroke text-xs text-slate-200">
              第 {(selectedRealm.id - 1) * CHAPTERS_PER_REALM + 1}–
              {selectedRealm.id * CHAPTERS_PER_REALM} 章
            </span>
            <span className="inline-flex items-center gap-0.5 rounded-full bg-black/55 px-2 py-0.5 text-[11px]">
              <Star3DIcon size={13} lit={true} uid={`realm_star_${selectedRealm.id}`} />
              <span className="sc-pill-stroke text-amber-300">
                {realmEarnedStars}/{maxRealmStars}
              </span>
            </span>
            {isRealmBossCountered && (
              <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-300/80 bg-emerald-700/90 px-2 py-0.5 text-[10px]">
                <span className="sc-emoji text-[10px]">⚡</span>
                <span className="sc-pill-stroke text-amber-200">流派克制 1.25×</span>
              </span>
            )}
          </div>

          {/* Realm Signature Monster & Signature Prop Chips */}
          <div className="flex flex-wrap items-center gap-1.5 whitespace-nowrap">
            <button
              type="button"
              data-testid="realm-signature-monster-chip"
              onClick={(e) => {
                e.stopPropagation();
                soundDirector.unlock();
                soundDirector.playButtonUp();
                openQuickInspect(`monster:${selectedRealm.signatureMonsterKind}`);
              }}
              className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 rounded-full border border-sky-300/65 bg-[#0c142bd9] px-2.5 py-1 text-[10px] shadow transition-transform active:scale-95"
            >
              <img
                src={sigMonsterMeta.spritePath}
                alt=""
                aria-hidden="true"
                className="h-4 w-4 object-contain"
              />
              <span className="sc-pill-stroke text-sky-200">
                驻界魔物·{sigMonsterMeta.name}
              </span>
              <span className="sc-pill-stroke text-[9px] text-amber-300">?</span>
            </button>

            <button
              type="button"
              data-testid="realm-signature-prop-chip"
              onClick={(e) => {
                e.stopPropagation();
                soundDirector.unlock();
                soundDirector.playButtonUp();
                openQuickInspect(`prop:${selectedRealm.signaturePropKind}`);
              }}
              className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 rounded-full border border-amber-300/65 bg-[#1b1433d9] px-2.5 py-1 text-[10px] shadow transition-transform active:scale-95"
            >
              <span className="sc-emoji text-[10px] leading-none">{sigPropMeta.icon}</span>
              <span className="sc-pill-stroke text-amber-200">
                专属机关·{sigPropMeta.name}
              </span>
              <span className="sc-pill-stroke text-[9px] text-cyan-200">?</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          data-testid="btn-realm-boss-inspect"
          aria-label="查看本界主宰韧性弱点与二阶段反制"
          onClick={(e) => {
            e.stopPropagation();
            soundDirector.unlock();
            soundDirector.playButtonUp();
            openQuickInspect(`monster:${selectedRealm.primaryBossKind}`);
          }}
          className="relative z-10 flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center rounded-2xl border-2 border-amber-300/80 bg-[#0d1328]/85 p-1 transition-transform active:scale-95"
        >
          <img
            src={MONSTER_META[selectedRealm.primaryBossKind].spritePath}
            alt={selectedRealm.bossTitles[3]}
            className="h-12 w-12 object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.85)]"
          />
          <span className="sc-pill-stroke absolute -bottom-1 -right-1 rounded-full border border-[#120c22] bg-purple-600 px-1 text-[9px] leading-tight text-amber-200">
            ?
          </span>
        </button>
      </div>

      {/* Floating Wave Chest / Quick Sweep Feedback Toast */}
      {mapActionToast && (
        <div
          data-testid="map-action-toast"
          className="animate-merge-pop flex items-center justify-center rounded-xl border-2 border-amber-300 bg-[#141d3b]/95 px-3 py-1.5 text-center shadow-lg"
        >
          <span className="sc-pill-stroke text-xs text-amber-200">
            {renderEmojiSafeText(mapActionToast)}
          </span>
        </div>
      )}

      {/* 10-Stage Tactical Card List (Wave Chests + 3★ Quick Sweep + Boss & Modifier Quick Inspect!) */}
      <div className="sc-card min-h-0 flex-1 overflow-y-auto p-2.5">
        <div className="flex flex-col gap-2">
          {realmChapters.map((chap) => {
            const isLocked = chap.id > save.unlockedChapter;
            const isSelected = chap.id === save.selectedChapter;
            const stars = save.chapterStars[chap.id] ?? 0;
            const isRealmFinale = chap.stageIndexInRealm === CHAPTERS_PER_REALM;
            const isBossMilestone = chap.stageIndexInRealm % 5 === 0;
            const modMeta = MODIFIER_META[chap.modifierId];
            const paceParts = splitPaceTag(chap.paceTag);
            const isBossCountered =
              showSchoolAffinity &&
              computeMageSchoolVsBossMultiplier(activeMageId, chap.bossKind) > 1;
            const waveThresholds = getChapterWaveChestThresholds(chap.maxWaves);
            const claimedChests = save.claimedWaveChests?.[chap.id] ?? [];

            return (
              <div
                key={chap.id}
                role="button"
                tabIndex={0}
                data-testid={`chapter-node-${chap.id}`}
                onClick={() => handleNodeTap(chap.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleNodeTap(chap.id);
                  }
                }}
                className={`relative flex flex-col gap-1.5 rounded-2xl border-2 px-2.5 py-2 transition-transform active:scale-99 ${
                  isLocked
                    ? 'border-[#13182b] bg-gradient-to-b from-[#1b2238] to-[#111626] opacity-80'
                    : stars >= 3
                      ? 'border-[#facc15]/85 bg-gradient-to-b from-[#3d3319] to-[#221b0c]'
                      : 'border-[#38bdf8]/75 bg-gradient-to-b from-[#23355c] to-[#15203b]'
                } ${isSelected ? 'ring-2 ring-amber-300 brightness-112' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  {/* Left Column: Chapter Title + Stars + First/Repeat Clear Badge + Modifier + School Counter */}
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
                        <span className="sc-pill-stroke truncate text-sm text-white">
                          第{chap.id}章 · {chap.name}
                        </span>
                        {isBossMilestone && (
                          <span className="sc-emoji text-xs leading-none">
                            {isRealmFinale ? '👑' : '💀'}
                          </span>
                        )}
                      </div>

                      {/* Stars or Lock Pill */}
                      {isLocked ? (
                        <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full bg-black/50 px-2 py-0.5 text-[10px]">
                          <span className="sc-emoji text-[10px]">🔒</span>
                          <span className="sc-pill-stroke text-slate-400">未解锁</span>
                        </span>
                      ) : (
                        <div className="flex shrink-0 items-center gap-0.5">
                          {[1, 2, 3].map((sIdx) => (
                            <Star3DIcon
                              key={sIdx}
                              size={14}
                              lit={sIdx <= stars}
                              uid={`node_${chap.id}_${sIdx}`}
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    {/* First-Clear vs Repeat-Clear Economy Badge + Pace Tag + Modifier + School Counter */}
                    <div className="flex flex-wrap items-center gap-1 whitespace-nowrap">
                      {!isLocked && (
                        <span
                          className={`inline-flex items-center gap-0.5 rounded-full border border-black/75 px-2 py-0.5 text-[10px] ${
                            stars === 0
                              ? 'bg-sky-700/95 text-amber-200'
                              : 'bg-emerald-800/90 text-emerald-100'
                          }`}
                        >
                          <span className="sc-pill-stroke">
                            {stars === 0 ? '首通奖励' : '重刷掉落装备+金币'}
                          </span>
                          {stars === 0 && (
                            <>
                              <GemIcon size={10} />
                              <span className="sc-pill-stroke text-sky-100">
                                {chap.clearGems}
                              </span>
                            </>
                          )}
                        </span>
                      )}

                      <span
                        className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] ${
                          isRealmFinale
                            ? 'border-amber-300/90 bg-gradient-to-r from-rose-800/95 via-amber-700/95 to-rose-800/95 shadow'
                            : isBossMilestone
                              ? 'border-rose-400/85 bg-gradient-to-r from-purple-900/95 to-rose-800/95 shadow'
                              : 'border-black/70 bg-[#10172d]/90'
                        }`}
                      >
                        {paceParts.emoji && (
                          <span className="sc-emoji text-[10px]">{paceParts.emoji}</span>
                        )}
                        <span
                          className={`sc-pill-stroke ${
                            isRealmFinale
                              ? 'text-amber-100'
                              : isBossMilestone
                                ? 'text-rose-100'
                                : 'text-amber-200'
                          }`}
                        >
                          {paceParts.label}
                        </span>
                      </span>

                      {chap.modifierId !== 'none' ? (
                        <button
                          type="button"
                          data-testid={`chapter-modifier-inspect-${chap.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            soundDirector.unlock();
                            soundDirector.playButtonUp();
                            openQuickInspect(`modifier:${chap.modifierId}`);
                          }}
                          className={`relative inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-black/80 px-2.5 py-1 text-[10px] shadow transition-transform active:scale-95 ${modMeta.colorClass}`}
                        >
                          <span className="sc-emoji text-[10px]">{modMeta.icon}</span>
                          <span className="sc-pill-stroke">{modMeta.name}</span>
                          <span className="sc-pill-stroke rounded-full bg-black/40 px-1 text-[9px] text-amber-200">
                            ?
                          </span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 rounded-full border border-black/70 bg-slate-700/80 px-2 py-0.5 text-[10px]">
                          <span className="sc-emoji text-[10px]">⚔️</span>
                          <span className="sc-pill-stroke text-slate-200">标准秘境</span>
                        </span>
                      )}
                      {chap.waveThemeId !== 'none' && (
                        <button
                          type="button"
                          data-testid={`chapter-wavetheme-inspect-${chap.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            soundDirector.unlock();
                            soundDirector.playButtonUp();
                            openQuickInspect(`wavetheme:${chap.waveThemeId}`);
                          }}
                          className={`relative inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-black/80 px-2.5 py-1 text-[10px] shadow transition-transform active:scale-95 ${CHAPTER_WAVE_THEME_META[chap.waveThemeId].colorClass}`}
                        >
                          <span className="sc-emoji text-[10px]">
                            {CHAPTER_WAVE_THEME_META[chap.waveThemeId].icon}
                          </span>
                          <span className="sc-pill-stroke">
                            {CHAPTER_WAVE_THEME_META[chap.waveThemeId].name}
                          </span>
                        </button>
                      )}

                      {isBossCountered && (
                        <span
                          data-testid={`chapter-school-counter-${chap.id}`}
                          className="inline-flex items-center gap-0.5 rounded-full border border-amber-300/80 bg-emerald-700/90 px-2 py-0.5 text-[10px]"
                        >
                          <span className="sc-emoji text-[10px]">⚡</span>
                          <span className="sc-pill-stroke text-amber-200">
                            流派克制 1.25×
                          </span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right Column: Clickable Boss Avatar Badge (e.stopPropagation -> openQuickInspect) */}
                  <button
                    type="button"
                    data-testid={`chapter-boss-inspect-${chap.id}`}
                    aria-label={`检视首领${chap.bossName}韧性弱点与流派克制`}
                    onClick={(e) => {
                      e.stopPropagation();
                      soundDirector.unlock();
                      soundDirector.playButtonUp();
                      openQuickInspect(`monster:${chap.bossKind}`);
                    }}
                    className="relative flex min-h-[48px] min-w-[48px] shrink-0 cursor-pointer items-center justify-center rounded-2xl border-2 border-amber-400/80 bg-[#0d1224]/92 p-1 shadow-md transition-transform active:scale-92"
                  >
                    <img
                      src={chap.bossSpritePath}
                      alt={chap.bossName}
                      className="h-10 w-10 object-contain drop-shadow-[0_3px_5px_rgba(0,0,0,0.82)]"
                    />
                    <span className="sc-pill-stroke absolute -top-1.5 -right-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-[#120c22] bg-purple-600 text-[9px] leading-none text-amber-200">
                      ?
                    </span>
                  </button>
                </div>

                {/* Wave Milestone Chests (3 Slots) + 3★ Quick Sweep Row */}
                {!isLocked && (
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-white/10 pt-1.5">
                    <div className="grid min-w-0 flex-1 grid-cols-3 gap-1">
                      {([1, 2, 3] as const).map((slot) => {
                        const reqWave = waveThresholds[slot - 1] ?? chap.maxWaves;
                        const isClaimed = claimedChests.includes(slot);
                        const isClaimable = isWaveMilestoneChestClaimable(save, chap.id, slot);
                        const label = slot === 3 ? '通关箱' : `W${reqWave}箱`;

                        return (
                          <button
                            key={slot}
                            type="button"
                            data-testid={`btn-map-wave-chest-${chap.id}-${slot}`}
                            onClick={(e) => handleWaveChestTap(e, chap.id, slot, reqWave)}
                            className={`flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-xl border px-1.5 py-1 text-[10px] transition-transform active:scale-95 ${
                              isClaimable
                                ? 'border-[#ffe066] bg-gradient-to-b from-[#f59e0b] to-[#b45309] text-white shadow-[0_0_10px_rgba(251,191,36,0.45)]'
                                : isClaimed
                                  ? 'border-emerald-400/50 bg-emerald-950/65 text-emerald-200'
                                  : 'border-white/15 bg-[#0c1226]/85 text-slate-300'
                            }`}
                          >
                            <span className="sc-emoji text-[10px]">
                              {isClaimable ? '🎁' : isClaimed ? '✅' : '📦'}
                            </span>
                            <span className="sc-pill-stroke">
                              {isClaimable ? `领${label}` : label}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {stars >= SWEEP_MIN_STARS && (
                      <button
                        type="button"
                        title={stars < 3 ? '★★ 扫荡收益为 60%；胜利时剩余生命 ≥65% 可得 ★★★' : undefined}
                        data-testid={`btn-map-quick-sweep-${chap.id}`}
                        disabled={sweepsLeftToday <= 0}
                        onClick={(e) => handleQuickSweepTap(e, chap.id)}
                        className={`flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 border-[#120c22] px-2.5 py-1 text-[10.5px] shadow-[0_3px_0_#0b0e1c] transition-transform active:scale-95 ${
                          sweepsLeftToday <= 0
                            ? 'bg-slate-700 text-slate-300 opacity-75'
                            : 'bg-gradient-to-b from-[#fde047] via-[#f59e0b] to-[#d97706] text-white'
                        }`}
                      >
                        <span className="sc-emoji text-xs">⚡</span>
                        <span className="sc-pill-stroke">扫荡</span>
                        {sweepsLeftToday <= 0 ? (
                          <span className="sc-pill-stroke rounded-full bg-black/45 px-1.5 py-0.5 text-[9.5px] text-slate-200">
                            已满
                          </span>
                        ) : freeSweepsLeft > 0 ? (
                          <span className="sc-pill-stroke rounded-full bg-black/45 px-1.5 py-0.5 text-[9.5px] text-emerald-200">
                            免费{freeSweepsLeft}/{SWEEP_FREE_DAILY}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-black/45 px-1.5 py-0.5 text-[9.5px]">
                            <GemIcon size={10} />
                            <span className="sc-pill-stroke text-sky-200">
                              {SWEEP_GEM_COST}
                            </span>
                          </span>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

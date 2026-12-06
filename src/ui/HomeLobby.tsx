import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import {
  CHAPTER_CONFIGS,
  MODIFIER_META,
  PET_META,
  computeHeroTotalStats,
  getChapterById,
} from '../core/catalog';
import {
  CHAPTERS_PER_REALM,
  GEAR_TIER_MAX_LEVEL,
  TOTAL_CAMPAIGN_CHAPTERS,
} from '../core/contracts';
import {
  MAGE_HERO_META,
  computeMageSchoolVsBossMultiplier,
} from '../core/mageArsenalCatalog';
import { persistSaveDualLayer } from '../store/savePersistence';
import {
  ALL_GEAR_SLOTS,
  buildDefaultMagesRecord,
  countMergeableTriplets,
  getClaimableStarMilestones,
  getCodexNotificationCount,
  getGearNotificationCount,
  getGearUpgradeCost,
  getMageNotificationCount,
  getSummonNotificationCount,
  getTalentAndPetNotificationCount,
  getTotalEarnedStars,
  useGameStore,
} from '../store/useGameStore';
import {
  CodexBookIcon,
  CoinIcon,
  CrystalIcon,
  GemIcon,
  NextIcon,
  SettingsGearIcon,
  Star3DIcon,
  TicketIcon,
} from './GameIcons';
import { JuicyButton } from './JuicyButton';
import { renderEmojiSafeText } from './emojiText';

const ChapterMapModal = lazy(() =>
  import('./ChapterMapModal').then((m) => ({ default: m.ChapterMapModal })),
);
const EquipmentSheet = lazy(() =>
  import('./EquipmentSheet').then((m) => ({ default: m.EquipmentSheet })),
);
const MageHeroRosterSheet = lazy(() =>
  import('./MageHeroRosterSheet').then((m) => ({ default: m.MageHeroRosterSheet })),
);
const SummonAltarSheet = lazy(() =>
  import('./SummonAltarSheet').then((m) => ({ default: m.SummonAltarSheet })),
);
const TalentAndPetSheet = lazy(() =>
  import('./TalentAndPetSheet').then((m) => ({ default: m.TalentAndPetSheet })),
);

const SHEET_LOADING_FALLBACK = (
  <div className="flex h-full items-center justify-center text-xs text-slate-400">
    加载中...
  </div>
);

function splitPaceTag(paceTag: string): { emoji: string | null; label: string } {
  if (paceTag.startsWith('🎓')) return { emoji: '🎓', label: paceTag.slice('🎓'.length) };
  if (paceTag.startsWith('⚡')) return { emoji: '⚡', label: paceTag.slice('⚡'.length) };
  if (paceTag.startsWith('💀')) return { emoji: '💀', label: paceTag.slice('💀'.length) };
  if (paceTag.startsWith('👑')) return { emoji: '👑', label: paceTag.slice('👑'.length) };
  return { emoji: null, label: paceTag };
}

export const HomeLobby: React.FC = () => {
  const save = useGameStore((s) => s.save);
  const activeTab = useGameStore((s) => s.activeTab);
  const autoSavedRun = useGameStore((s) => s.autoSavedRun);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const selectChapter = useGameStore((s) => s.selectChapter);
  const skipPrologueToChapter2 = useGameStore((s) => s.skipPrologueToChapter2);
  const startBattle = useGameStore((s) => s.startBattle);
  const startEndlessTower = useGameStore((s) => s.startEndlessTower);
  const resumeSavedBattle = useGameStore((s) => s.resumeSavedBattle);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const openCodex = useGameStore((s) => s.openCodex);
  const openSettings = useGameStore((s) => s.openSettings);
  const openQuickInspect = useGameStore((s) => s.openQuickInspect);

  const [mageHopping, setMageHopping] = useState(false);
  const [sparkleBurst, setSparkleBurst] = useState(0);
  const [isMapModalOpen, setIsMapModalOpen] = useState(false);
  const [lobbyToast, setLobbyToast] = useState<string | null>(null);
  const hopTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (hopTimerRef.current !== null) window.clearTimeout(hopTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = (msg: string) => {
    setLobbyToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setLobbyToast(null);
    }, 2400);
  };

  const chapter = useMemo(
    () => getChapterById(Math.max(1, save.selectedChapter)),
    [save.selectedChapter],
  );

  const heroStats = useMemo(() => computeHeroTotalStats(save), [save]);
  const gearBadgeCount = useMemo(() => getGearNotificationCount(save), [save]);
  const mageBadgeCount = useMemo(() => getMageNotificationCount(save), [save]);
  const summonBadgeCount = useMemo(() => getSummonNotificationCount(save), [save]);
  const talentBadgeCount = useMemo(() => getTalentAndPetNotificationCount(save), [save]);
  const codexBadgeCount = useMemo(() => getCodexNotificationCount(save), [save]);
  const claimableMilestonesCount = useMemo(
    () => getClaimableStarMilestones(save).length,
    [save],
  );
  const totalStars = useMemo(() => getTotalEarnedStars(save), [save]);
  const realmStars = useMemo(() => {
    const startChap = (chapter.realmId - 1) * CHAPTERS_PER_REALM + 1;
    const endChap = chapter.realmId * CHAPTERS_PER_REALM;
    let sum = 0;
    for (let id = startChap; id <= endChap; id += 1) {
      sum += save.chapterStars[id] ?? 0;
    }
    return sum;
  }, [chapter.realmId, save.chapterStars]);

  // Progressive 5-Tab Unlock Gates
  const unlockedMageCount = useMemo(
    () => Object.values(save.mages ?? {}).filter((m) => m?.unlocked).length,
    [save.mages],
  );
  const isMagesUnlocked = save.unlockedChapter >= 2 || unlockedMageCount > 1;
  const isSummonUnlocked = save.unlockedChapter >= 3 || (save.totalSummons ?? 0) > 0;
  const isTalentsUnlocked = useMemo(
    () =>
      save.unlockedChapter >= 5 ||
      Object.values(save.talents ?? {}).some((lv) => lv > 0),
    [save.unlockedChapter, save.talents],
  );

  const effectiveTab =
    (activeTab === 'mages' && !isMagesUnlocked) ||
    (activeTab === 'summon' && !isSummonUnlocked) ||
    (activeTab === 'talents' && !isTalentsUnlocked)
      ? 'adventure'
      : activeTab;

  // Strict Red-Dot Budget (<= 1 red dot on Ch.1 onboarding; locked tabs NEVER show dots)
  const ch1GearActionable = useMemo(() => {
    if (save.unlockedChapter !== 1) return false;
    if (countMergeableTriplets(save) > 0) return true;
    return ALL_GEAR_SLOTS.some((slot) => {
      const piece = save.equipped[slot];
      return (
        piece.level < GEAR_TIER_MAX_LEVEL[piece.tier] &&
        save.gold >= getGearUpgradeCost(piece)
      );
    });
  }, [save]);

  const displayedGearBadge =
    save.unlockedChapter === 1 ? (ch1GearActionable ? 1 : 0) : gearBadgeCount;
  const displayedMageBadge =
    !isMagesUnlocked || save.unlockedChapter === 1 ? 0 : mageBadgeCount;
  const displayedSummonBadge =
    !isSummonUnlocked || save.unlockedChapter === 1 ? 0 : summonBadgeCount;
  const displayedTalentBadge =
    !isTalentsUnlocked || save.unlockedChapter === 1 ? 0 : talentBadgeCount;
  const displayedMapBadge = save.unlockedChapter === 1 ? 0 : claimableMilestonesCount;

  // First-Time Tab Unlock Celebration Toast (persisted in save.seenTabUnlocks)
  useEffect(() => {
    const seen = save.seenTabUnlocks ?? [];
    const newlyUnlocked: Array<'mages' | 'summon' | 'talents'> = [];
    if (save.unlockedChapter >= 2 && !seen.includes('mages')) {
      newlyUnlocked.push('mages');
    }
    if (save.unlockedChapter >= 3 && !seen.includes('summon')) {
      newlyUnlocked.push('summon');
    }
    if (save.unlockedChapter >= 5 && !seen.includes('talents')) {
      newlyUnlocked.push('talents');
    }
    if (newlyUnlocked.length === 0) return;

    const unlockLabels: Record<'mages' | 'summon' | 'talents', string> = {
      mages: '【法师殿堂】',
      summon: '【星界祈愿】',
      talents: '【魔宠与天赋】',
    };
    const labelText =
      newlyUnlocked.length === 1
        ? unlockLabels[newlyUnlocked[0]!]
        : newlyUnlocked.map((id) => unlockLabels[id]).join(' · ');

    showToast(`✨ 新系统开启：${labelText}已解锁`);
    useGameStore.setState((state) => {
      const prevSeen = state.save.seenTabUnlocks ?? [];
      const mergedSeen = Array.from(new Set([...prevSeen, ...newlyUnlocked]));
      const nextSave = {
        ...state.save,
        seenTabUnlocks: mergedSeen,
      };
      persistSaveDualLayer(nextSave);
      return { save: nextSave };
    });
  }, [save.unlockedChapter, save.seenTabUnlocks]);

  const handleTrySwitchTab = (
    tab: 'adventure' | 'mages' | 'summon' | 'gear' | 'talents',
  ) => {
    if (tab === 'mages' && !isMagesUnlocked) {
      soundDirector.unlock();
      soundDirector.playButtonDown();
      showToast('通关第 1 章解锁【法师殿堂】');
      return;
    }
    if (tab === 'summon' && !isSummonUnlocked) {
      soundDirector.unlock();
      soundDirector.playButtonDown();
      showToast('通关第 2 章解锁【星界祈愿】');
      return;
    }
    if (tab === 'talents' && !isTalentsUnlocked) {
      soundDirector.unlock();
      soundDirector.playButtonDown();
      showToast('通关第 4 章解锁【魔宠与天赋】');
      return;
    }
    setActiveTab(tab);
  };

  const activePetMeta = PET_META[save.activePetId] ?? PET_META.ice_dragon;
  const activePetLv = Math.max(1, save.unlockedPets?.[save.activePetId] ?? 1);

  const activeMageId = save.activeMageId ?? 'arcane_apprentice';
  const activeMageMeta = MAGE_HERO_META[activeMageId] ?? MAGE_HERO_META.arcane_apprentice;
  const defaultMages = useMemo(() => buildDefaultMagesRecord(), []);
  const mageState = save.mages?.[activeMageId] ?? defaultMages[activeMageId];

  const schoolVsBossMult = computeMageSchoolVsBossMultiplier(activeMageId, chapter.bossKind);
  const isSchoolCounter = schoolVsBossMult > 1;
  const showSchoolCounter =
    isSchoolCounter && !(save.unlockedChapter < 4 && unlockedMageCount <= 1);

  const bestWave = save.bestWaves[chapter.id] ?? 0;
  const earnedStars = save.chapterStars[chapter.id] ?? 0;
  const isChapterLocked = chapter.id > save.unlockedChapter;
  const isEndlessLocked = save.unlockedChapter < 2;
  const paceParts = splitPaceTag(chapter.paceTag);
  const modifierMeta = MODIFIER_META[chapter.modifierId];

  const handleMageTap = () => {
    soundDirector.unlock();
    soundDirector.playButtonUp();
    if (hopTimerRef.current !== null) {
      window.clearTimeout(hopTimerRef.current);
    }
    setMageHopping(false);
    window.requestAnimationFrame(() => {
      setMageHopping(true);
      setSparkleBurst((n) => n + 1);
    });
    hopTimerRef.current = window.setTimeout(() => {
      setMageHopping(false);
      hopTimerRef.current = null;
    }, 560);
  };

  const handleSkipPrologue = () => {
    const res = skipPrologueToChapter2();
    if (res.skipped) {
      soundDirector.playStarStamp(3);
      showToast(
        `已跳过序章前往第 2 章，发放奖励：+${res.goldGranted}金币 +${res.gemsGranted}宝石 +${res.scrollsGranted}祈愿券`,
      );
    }
  };

  return (
    <div
      data-testid="home-lobby"
      className="relative h-full w-full overflow-hidden bg-[#0a1022]"
    >
      {/* Painted Sky-Castle Background + Warm Atmospheric Vignette */}
      <img
        src="/assets/bg_home_skycastle.jpg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(255,228,150,0.14)_0%,rgba(12,17,38,0.52)_68%,rgba(7,10,24,0.85)_100%)]"
      />

      {/* Top Floating Toast Feedback */}
      {lobbyToast && (
        <div
          data-testid="lobby-toast"
          className="pointer-events-none fixed inset-x-4 top-[calc(var(--safe-inset-top)+56px)] z-50 flex justify-center"
        >
          <div className="animate-ribbon-slam rounded-2xl border-2 border-amber-300 bg-[#141b36]/95 px-4 py-2 text-center shadow-[0_8px_24px_rgba(0,0,0,0.85)]">
            <span className="sc-pill-stroke text-xs text-amber-200">
              {renderEmojiSafeText(lobbyToast)}
            </span>
          </div>
        </div>
      )}

      {/* Safe-Area 4-Zone Supercell Shell */}
      <div className="safe-shell relative z-10 flex h-full w-full flex-col justify-between gap-1.5">
        {/* ZONE 1: Top Safe-Area HUD (Interactive Currency Pills + Codex + Mute + Settings >=48px) */}
        <header className="flex items-center justify-between gap-1">
          <div className="flex min-w-0 items-center gap-1">
            {/* Gold Pill -> Quick jump to Gear */}
            <button
              type="button"
              data-testid="hud-gold-pill"
              onClick={() => handleTrySwitchTab('gear')}
              className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-full border-[2.5px] border-[#110c20] bg-gradient-to-b from-[#2b3556] to-[#171d33] px-2 py-1 shadow-[0_4px_0_#0b0e1c,inset_0_1px_0_rgba(255,255,255,0.2)] active:translate-y-0.5"
            >
              <CoinIcon size={16} />
              <span className="sc-text-stroke text-[11px] text-amber-300">
                {save.gold.toLocaleString()}
              </span>
            </button>

            {/* Gems Pill -> Quick jump to Summon Sanctuary */}
            <button
              type="button"
              data-testid="hud-gems-pill"
              onClick={() => handleTrySwitchTab('summon')}
              className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-full border-[2.5px] border-[#110c20] bg-gradient-to-b from-[#2b3556] to-[#171d33] px-2 py-1 shadow-[0_4px_0_#0b0e1c,inset_0_1px_0_rgba(255,255,255,0.2)] active:translate-y-0.5"
            >
              <GemIcon size={16} />
              <span className="sc-text-stroke text-[11px] text-sky-300">
                {save.gems.toLocaleString()}
              </span>
            </button>

            {/* Crystals Pill -> Quick jump to Mages */}
            <button
              type="button"
              data-testid="hud-crystals-pill"
              onClick={() => handleTrySwitchTab('mages')}
              className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-full border-[2.5px] border-[#110c20] bg-gradient-to-b from-[#342358] to-[#1b1233] px-2 py-1 shadow-[0_4px_0_#0b0e1c,inset_0_1px_0_rgba(255,255,255,0.2)] active:translate-y-0.5"
            >
              <CrystalIcon size={16} />
              <span className="sc-text-stroke text-[11px] text-fuchsia-300">
                {save.crystals.toLocaleString()}
              </span>
            </button>
          </div>

          {/* Top-Right Controls: Codex Book + Mute Toggle + Settings Gear (All >= 48x48px!) */}
          <div className="flex shrink-0 items-center gap-1">
            <JuicyButton
              data-testid="btn-open-codex"
              variant="purple"
              size="icon"
              badgeDot={codexBadgeCount > 0 && save.unlockedChapter >= 2}
              aria-label="秘术图鉴"
              onClick={() => openCodex('rules')}
              className="min-h-[48px] min-w-[48px] shrink-0"
            >
              <CodexBookIcon size={21} />
            </JuicyButton>

            <JuicyButton
              data-testid="btn-mute-toggle"
              variant="slate"
              size="icon"
              aria-label={save.soundMuted ? '开启音效' : '静音'}
              onClick={toggleMute}
              className="min-h-[48px] min-w-[48px] shrink-0"
            >
              <span className="sc-emoji text-base">{save.soundMuted ? '🔇' : '🔊'}</span>
            </JuicyButton>

            <JuicyButton
              data-testid="btn-open-settings"
              variant="slate"
              size="icon"
              aria-label="偏好设置"
              onClick={openSettings}
              className="min-h-[48px] min-w-[48px] shrink-0"
            >
              <SettingsGearIcon size={20} />
            </JuicyButton>
          </div>
        </header>

        {/* CENTER STAGE: Gear / Mages / Summon Sanctuary / Talents / Adventure Diorama */}
        {effectiveTab === 'gear' ? (
          <main className="min-h-0 flex-1">
            <Suspense fallback={SHEET_LOADING_FALLBACK}>
              <EquipmentSheet />
            </Suspense>
          </main>
        ) : effectiveTab === 'mages' ? (
          <main className="min-h-0 flex-1">
            <Suspense fallback={SHEET_LOADING_FALLBACK}>
              <MageHeroRosterSheet />
            </Suspense>
          </main>
        ) : effectiveTab === 'summon' ? (
          <main className="min-h-0 flex-1">
            <Suspense fallback={SHEET_LOADING_FALLBACK}>
              <SummonAltarSheet />
            </Suspense>
          </main>
        ) : effectiveTab === 'talents' ? (
          <main className="min-h-0 flex-1">
            <Suspense fallback={SHEET_LOADING_FALLBACK}>
              <TalentAndPetSheet />
            </Suspense>
          </main>
        ) : (
          <>
            {/* ZONE 2: Arcane Crest + 100-Chapter Diorama Carousel + Playable Mage & Companion Pet */}
            <main className="flex min-h-0 flex-1 flex-col items-center justify-evenly gap-1">
              {/* Studio Brand Crest + Wish Scrolls Quick Pill */}
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 whitespace-nowrap rounded-full border-[2.5px] border-[#140d26] bg-gradient-to-b from-[#28355e]/95 to-[#141c36]/95 px-3.5 py-0.5 shadow-[0_4px_0_#0a0e1d,inset_0_1px_0_rgba(255,235,160,0.35)]">
                  <span className="sc-emoji text-sm">🔮</span>
                  <h1 className="sc-title-stroke text-base tracking-widest text-amber-200">
                    秘术弹珠法师
                  </h1>
                </div>
                {isSummonUnlocked && (
                  <button
                    type="button"
                    data-testid="hud-tickets-pill"
                    onClick={() => handleTrySwitchTab('summon')}
                    className="relative flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-gradient-to-r from-[#b45309] to-[#d97706] px-2.5 py-0.5 shadow-[0_3px_0_#451a03] after:absolute after:-inset-x-1 after:-inset-y-3 after:content-[''] active:translate-y-0.5"
                  >
                    <span className="sc-emoji text-xs">📜</span>
                    <span className="sc-pill-stroke text-[11px] text-amber-100">
                      祈愿券 ×{save.wishScrolls ?? 0}
                    </span>
                  </button>
                )}
              </div>

              {/* Chapter Carousel Card + Realm Info & [🗺️ 章节地图] CTA */}
              <div className="flex w-full flex-col items-center gap-1.5">
                <div className="flex w-full items-center gap-1.5">
                  <JuicyButton
                    data-testid="chapter-prev"
                    variant="slate"
                    size="icon"
                    disabled={chapter.id <= 1}
                    aria-label="上一章"
                    onClick={() => selectChapter(chapter.id - 1)}
                    className="min-h-[52px] min-w-[48px] shrink-0"
                  >
                    ◀
                  </JuicyButton>

                  <div
                    key={chapter.id}
                    data-testid="chapter-card"
                    className="animate-chapter-switch sc-card relative flex-1 overflow-hidden p-2.5"
                  >
                    {/* Scenic Painted 16:9 Chapter Diorama Banner */}
                    <img
                      src={chapter.dioramaBgPath}
                      alt=""
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-80"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0d1226ed] via-[#121a3499] to-[#0d1226dc]"
                    />

                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex items-center gap-1.5">
                          <span className="sc-title-stroke truncate whitespace-nowrap text-base">
                            第 {chapter.id} 章 · {chapter.name}
                          </span>
                        </div>

                        {/* Star Rating + Clear Reward Chip */}
                        <div className="flex items-center gap-1 whitespace-nowrap">
                          {[1, 2, 3].map((idx) => (
                            <Star3DIcon
                              key={idx}
                              size={18}
                              lit={idx <= earnedStars}
                              uid={`ch_${chapter.id}_${idx}`}
                            />
                          ))}
                          {isChapterLocked ? (
                            <span className="ml-0.5 inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-black/80 bg-rose-600/95 px-2 py-0.5 text-[10px]">
                              <span className="sc-emoji">🔒</span>
                              <span className="sc-pill-stroke">未解锁</span>
                            </span>
                          ) : earnedStars > 0 ? (
                            <span className="ml-0.5 inline-flex items-center whitespace-nowrap rounded-full border border-black/80 bg-emerald-600/90 px-2 py-0.5 text-[10px]">
                              <span className="sc-pill-stroke text-emerald-100">已镇压 ✓</span>
                            </span>
                          ) : (
                            <span className="ml-0.5 inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-black/80 bg-sky-700/90 px-2 py-0.5 text-[10px]">
                              <span className="sc-pill-stroke text-sky-100">首通</span>
                              <GemIcon size={12} />
                              <span className="sc-pill-stroke text-amber-200">
                                {chapter.clearGems}
                              </span>
                              <TicketIcon size={12} />
                              <span className="sc-pill-stroke text-amber-100">
                                +{chapter.stageIndexInRealm % 5 === 0 ? 2 : 1}
                              </span>
                            </span>
                          )}
                        </div>

                        {/* Pace Tag + Clickable Chapter Modifier Pill + School Counter Badge */}
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-black/75 bg-[#151e38]/90 px-2 py-0.5 text-[10px]">
                            {paceParts.emoji && (
                              <span className="sc-emoji text-[10px]">{paceParts.emoji}</span>
                            )}
                            <span className="sc-pill-stroke text-amber-200">
                              {paceParts.label}
                            </span>
                          </span>

                          {chapter.modifierId !== 'none' && (
                            <button
                              type="button"
                              data-testid="btn-lobby-modifier-inspect"
                              onClick={() => openQuickInspect(`modifier:${chapter.modifierId}`)}
                              className={`relative inline-flex cursor-pointer items-center gap-0.5 whitespace-nowrap rounded-full border border-black/75 px-2 py-0.5 text-[10px] after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[''] active:scale-95 ${modifierMeta.colorClass}`}
                            >
                              <span className="sc-emoji text-[10px]">
                                {modifierMeta.icon}
                              </span>
                              <span className="sc-pill-stroke">{modifierMeta.name} ?</span>
                            </button>
                          )}

                          {showSchoolCounter && (
                            <span
                              data-testid="lobby-school-counter-badge"
                              className="inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-amber-300/80 bg-gradient-to-r from-emerald-700/95 to-teal-700/95 px-2 py-0.5 text-[10px] shadow"
                            >
                              <span className="sc-emoji text-[10px]">⚡</span>
                              <span className="sc-pill-stroke text-amber-200">
                                流派克制 1.25×
                              </span>
                            </span>
                          )}
                        </div>

                        {/* Best Wave Progress Bar */}
                        <div className="mt-0.5">
                          <div className="mb-0.5 flex items-center justify-between whitespace-nowrap text-[10px]">
                            <span className="sc-pill-stroke text-slate-200">
                              最佳波次 {bestWave}/{chapter.maxWaves}
                            </span>
                          </div>
                          <div className="relative h-2.5 w-full rounded-full border-2 border-[#0d1020] bg-[#0b0e1b] p-0.5">
                            <div
                              style={{
                                width: `${Math.min(100, (bestWave / Math.max(1, chapter.maxWaves)) * 100)}%`,
                              }}
                              className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] to-[#facc15] transition-all duration-300"
                            />
                            <span className="sc-emoji pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-[9px] leading-none">
                              💀
                            </span>
                            <span className="sc-emoji pointer-events-none absolute top-1/2 right-0 -translate-y-1/2 text-[10px] leading-none">
                              👑
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Interactive Boss Portrait Medallion + School Counter Indicator */}
                      <button
                        type="button"
                        data-testid="btn-lobby-boss-inspect"
                        aria-label={`查看首领${chapter.bossName}信息`}
                        onClick={() => openQuickInspect(`monster:${chapter.bossKind}`)}
                        className="flex shrink-0 cursor-pointer flex-col items-center border-0 bg-transparent p-0 active:scale-95"
                      >
                        <div className="relative flex h-15 w-15 items-center justify-center rounded-2xl border-2 border-amber-400/85 bg-[#0d1224]/88 p-1 shadow-md">
                          <img
                            src={chapter.bossSpritePath}
                            alt={chapter.bossName}
                            className="h-13 w-13 object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.78)]"
                          />
                          <span className="sc-pill-stroke absolute -top-2 -right-2 inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-black bg-purple-600 px-1.5 py-0.5 text-[9px] leading-none text-amber-200">
                            <span className="sc-emoji">👑</span>
                            <span>?</span>
                          </span>
                          {showSchoolCounter && (
                            <span className="sc-pill-stroke absolute -bottom-2 left-1/2 -translate-x-1/2 inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-black bg-emerald-600 px-1.5 py-0.5 text-[9px] leading-none text-amber-200">
                              <span className="sc-emoji">⚡</span>
                              <span>1.25×</span>
                            </span>
                          )}
                        </div>
                        <span className="sc-pill-stroke mt-1.5 max-w-[78px] truncate whitespace-nowrap text-[10px] text-amber-200">
                          {chapter.bossName}
                        </span>
                      </button>
                    </div>
                  </div>

                  <JuicyButton
                    data-testid="chapter-next"
                    variant="slate"
                    size="icon"
                    disabled={chapter.id >= (CHAPTER_CONFIGS.length || TOTAL_CAMPAIGN_CHAPTERS)}
                    aria-label="下一章"
                    onClick={() => selectChapter(chapter.id + 1)}
                    className="min-h-[52px] min-w-[48px] shrink-0"
                  >
                    ▶
                  </JuicyButton>
                </div>

                {/* Realm Progress Strip + [🗺️ 章节地图] Button */}
                <div className="flex w-full items-center justify-between gap-2 px-1">
                  <button
                    type="button"
                    onClick={() => setIsMapModalOpen(true)}
                    className="relative flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-[#131a32]/92 px-2.5 py-1 text-xs after:absolute after:-inset-x-1 after:-inset-y-2 after:content-[''] active:scale-95"
                  >
                    <span className="sc-pill-stroke text-sky-200">
                      第{chapter.realmId}界 · {chapter.realmName}
                    </span>
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-black/45 px-1.5 py-0.5 text-[10px]">
                      <Star3DIcon size={12} lit={true} uid="lobby_total_star" />
                      <span className="sc-pill-stroke text-amber-300">
                        {totalStars > realmStars
                          ? `${realmStars}/${CHAPTERS_PER_REALM * 3} · 总${totalStars}/${TOTAL_CAMPAIGN_CHAPTERS * 3}`
                          : `${realmStars}/${CHAPTERS_PER_REALM * 3}`}
                      </span>
                    </span>
                  </button>

                  <JuicyButton
                    data-testid="btn-open-chapter-map"
                    variant="blue"
                    size="sm"
                    badgeCount={displayedMapBadge}
                    onClick={() => setIsMapModalOpen(true)}
                    className="shrink-0"
                    faceClassName="px-3 py-1 whitespace-nowrap"
                    labelClassName="text-xs whitespace-nowrap"
                  >
                    <span className="sc-emoji">🗺️</span>
                    <span>章节地图</span>
                  </JuicyButton>
                </div>
              </div>

              {/* Central Interactive Diorama: Playable Mage Center Puppet + Single Companion Pet */}
              <div className="relative flex flex-col items-center justify-center">
                <div className="relative flex h-38 w-72 items-end justify-center">
                  {/* Center Stage: Active Playable Mage Puppet (Single Hero + Single Companion Pet!) */}
                  <button
                    type="button"
                    data-testid="home-hero-mage"
                    onClick={handleMageTap}
                    className="group relative flex h-38 w-44 cursor-pointer flex-col items-center justify-end border-0 bg-transparent p-0 outline-none"
                  >
                    <div
                      aria-hidden="true"
                      style={{ backgroundColor: `${activeMageMeta.themeColorHex}38` }}
                      className="pointer-events-none absolute bottom-3 h-28 w-28 rounded-full blur-xl transition-transform duration-300 group-active:scale-110"
                    />
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute bottom-1 h-4 rounded-full bg-[#070a16]/82 blur-[1.5px] transition-all duration-200 ${
                        mageHopping ? 'w-16 opacity-50' : 'w-24 opacity-85'
                      }`}
                    />
                    <img
                      src={activeMageMeta.spritePath}
                      alt={activeMageMeta.name}
                      className={`relative z-10 mb-1.5 h-33 w-auto object-contain drop-shadow-[0_10px_14px_rgba(0,0,0,0.72)] ${
                        mageHopping ? 'animate-mage-hop' : 'animate-mage-breathe'
                      }`}
                    />

                    {sparkleBurst > 0 && mageHopping && (
                      <div
                        key={sparkleBurst}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 z-30"
                      >
                        <span className="sc-emoji absolute top-2 left-4 animate-bounce text-xl">
                          {activeMageMeta.schoolBadgeIcon}
                        </span>
                        <span className="sc-emoji absolute top-0 right-4 animate-bounce text-xl">
                          ⚡
                        </span>
                        <span className="sc-pill-stroke absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-black bg-amber-500 px-2.5 py-0.5 text-xs text-white">
                          {activeMageMeta.ultName}!
                        </span>
                      </div>
                    )}
                  </button>

                  {/* Right: Single Companion Pet (Clickable -> Talents/Pet Sheet) */}
                  <button
                    type="button"
                    data-testid="home-companion-pet"
                    onClick={() => handleTrySwitchTab('talents')}
                    className="absolute right-0 bottom-3 z-20 flex cursor-pointer flex-col items-center border-0 bg-transparent p-0 active:scale-95"
                  >
                    <img
                      src={activePetMeta.spritePath}
                      alt={activePetMeta.name}
                      className={`h-16 w-16 object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.75)] ${
                        mageHopping ? 'animate-mage-hop' : 'animate-ghost-tap'
                      }`}
                    />
                    <span className="sc-pill-stroke relative z-10 -mt-0.5 whitespace-nowrap rounded-full border border-black/85 bg-[#121a34]/95 px-1.5 py-0.5 text-[9px] leading-none text-cyan-200 shadow-sm">
                      {activePetMeta.name} Lv.{activePetLv}
                    </span>
                  </button>
                </div>

                {/* Crisp Playable Mage Name + ★Stars + School Pill (Tapping switches to mages tab!) */}
                <button
                  type="button"
                  data-testid="home-active-mage-pill"
                  onClick={() => handleTrySwitchTab('mages')}
                  className="relative mt-0.5 inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-amber-300/75 bg-gradient-to-r from-[#172042]/95 via-[#241b4b]/95 to-[#172042]/95 px-3 py-0.5 shadow-[0_3px_0_#090c18] after:absolute after:-inset-x-1 after:-inset-y-2.5 after:content-[''] active:translate-y-0.5"
                >
                  <span className="sc-emoji text-xs">{activeMageMeta.schoolBadgeIcon}</span>
                  <span className="sc-pill-stroke text-xs text-white">
                    {activeMageMeta.name}
                  </span>
                  <span className="sc-pill-stroke rounded-full bg-amber-500/90 px-1.5 py-0.5 text-[10px] leading-none text-white">
                    ★{mageState.stars}
                  </span>
                  <span className="sc-pill-stroke rounded-full border border-sky-400/40 bg-sky-950/90 px-1.5 py-0.5 text-[10px] leading-none text-cyan-200">
                    {activeMageMeta.schoolLabel}
                  </span>
                </button>

                {/* Floating Interactive Hero Stat Pills (>=44px invisible touch targets) */}
                <div className="mt-1 flex items-center gap-2.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleTrySwitchTab('gear')}
                    className="relative flex cursor-pointer items-center gap-1 rounded-full border-2 border-[#100c20] bg-gradient-to-b from-[#332238] to-[#1c1324] px-3 py-0.5 shadow-[0_3px_0_#0b0e1c] after:absolute after:-inset-x-1 after:-inset-y-2.5 after:content-[''] active:translate-y-0.5"
                  >
                    <span className="sc-emoji text-xs">⚔️</span>
                    <span className="sc-pill-stroke text-xs text-amber-200">
                      攻击 {heroStats.atk}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTrySwitchTab('talents')}
                    className="relative flex cursor-pointer items-center gap-1 rounded-full border-2 border-[#100c20] bg-gradient-to-b from-[#1d392b] to-[#11231a] px-3 py-0.5 shadow-[0_3px_0_#0b0e1c] after:absolute after:-inset-x-1 after:-inset-y-2.5 after:content-[''] active:translate-y-0.5"
                  >
                    <span className="sc-emoji text-xs">❤️</span>
                    <span className="sc-pill-stroke text-xs text-emerald-300">
                      生命 {heroStats.maxHp}
                    </span>
                  </button>
                </div>
              </div>
            </main>

            {/* ZONE 3: Thumb Prime Zone (Prologue Skip / Resume Mid-Run + Giant Play + Endless Tower) */}
            <div className="flex flex-col items-center gap-1.5 px-2">
              {save.unlockedChapter === 1 && chapter.id === 1 && !autoSavedRun && (
                <button
                  type="button"
                  data-testid="btn-lobby-skip-prologue"
                  onClick={handleSkipPrologue}
                  className="relative flex min-h-[44px] w-full max-w-[360px] cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border-2 border-amber-300/80 bg-gradient-to-r from-[#78350f]/95 via-[#b45309]/95 to-[#78350f]/95 px-3 py-1 shadow-[0_3px_0_#271003] after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] active:translate-y-0.5"
                >
                  <NextIcon size={14} />
                  <span className="sc-pill-stroke text-xs text-amber-100">
                    熟悉弹射玩法？跳过序章前往第 2 章（领首通奖励）
                  </span>
                </button>
              )}

              {autoSavedRun && (
                <JuicyButton
                  data-testid="home-resume-btn"
                  variant="blue"
                  size="sm"
                  onClick={resumeSavedBattle}
                  className="w-full max-w-[360px]"
                  faceClassName="whitespace-nowrap"
                  labelClassName="text-sm whitespace-nowrap"
                >
                  <span className="sc-emoji">▶️</span>
                  <span>
                    {autoSavedRun.mode === 'endless_tower'
                      ? `继续无尽魔塔 · 第 ${autoSavedRun.wave} 层`
                      : `继续第 ${autoSavedRun.wave} 波 (第${autoSavedRun.chapterId}章)`}
                  </span>
                </JuicyButton>
              )}

              <JuicyButton
                data-testid="home-play-btn"
                variant={isChapterLocked ? 'slate' : 'gold'}
                size="xl"
                onClick={() =>
                  startBattle(isChapterLocked ? save.unlockedChapter : chapter.id)
                }
                className="h-[68px] w-full max-w-[360px]"
                faceClassName="h-full whitespace-nowrap"
                labelClassName="text-2xl tracking-wide whitespace-nowrap"
              >
                <span className="sc-emoji">⚔️</span>
                <span>
                  {isChapterLocked
                    ? `出战第 ${save.unlockedChapter} 章`
                    : chapter.id === 1 && save.unlockedChapter === 1
                      ? '开始序章引导'
                      : '开始冒险'}
                </span>
              </JuicyButton>

              <JuicyButton
                data-testid="btn-start-endless"
                variant={isEndlessLocked ? 'slate' : 'purple'}
                size="sm"
                onClick={() => {
                  if (isEndlessLocked) {
                    showToast('通关第 1 章后解锁【无尽魔塔】');
                    return;
                  }
                  startEndlessTower();
                }}
                className="w-full max-w-[360px]"
                faceClassName="px-3 py-1.5 whitespace-nowrap"
                labelClassName="text-xs whitespace-nowrap"
              >
                <span className="sc-emoji">{isEndlessLocked ? '🔒' : '🗼'}</span>
                <span>
                  {isEndlessLocked
                    ? '无尽魔塔（通关第 1 章解锁）'
                    : `无尽魔塔 · 最高 ${save.endlessBestWave} 层`}
                </span>
              </JuicyButton>
            </div>
          </>
        )}

        {/* ZONE 4: Native 5-Tab Bottom Dock (冒险 | 法师 | 祈愿 | 装备 | 天赋) */}
        <nav aria-label="主城导航" className="grid grid-cols-5 gap-1.5 pt-0.5">
          <JuicyButton
            data-testid="tab-adventure"
            variant={effectiveTab === 'adventure' ? 'blue' : 'slate'}
            size="md"
            onClick={() => handleTrySwitchTab('adventure')}
            className="min-h-[54px] w-full"
            faceClassName="flex-col gap-0.5 px-1 py-1 whitespace-nowrap"
            labelClassName="flex-col gap-0.5 text-[11px] leading-none whitespace-nowrap"
          >
            <span className="sc-emoji text-base leading-none">⚔️</span>
            <span>冒险</span>
          </JuicyButton>

          <JuicyButton
            data-testid="tab-mages"
            variant={effectiveTab === 'mages' ? 'gold' : 'slate'}
            size="md"
            badgeCount={displayedMageBadge}
            onClick={() => handleTrySwitchTab('mages')}
            className={`min-h-[54px] w-full ${!isMagesUnlocked ? 'opacity-80' : ''}`}
            faceClassName="flex-col gap-0.5 px-1 py-1 whitespace-nowrap"
            labelClassName={`flex-col gap-0.5 text-[11px] leading-none whitespace-nowrap ${
              !isMagesUnlocked ? 'text-slate-300' : ''
            }`}
          >
            <span className="sc-emoji text-base leading-none">
              {isMagesUnlocked ? '🧙' : '🔒'}
            </span>
            <span>法师</span>
          </JuicyButton>

          <JuicyButton
            data-testid="tab-summon"
            variant={effectiveTab === 'summon' ? 'crimson' : 'slate'}
            size="md"
            badgeCount={displayedSummonBadge}
            onClick={() => handleTrySwitchTab('summon')}
            className={`min-h-[54px] w-full ${!isSummonUnlocked ? 'opacity-80' : ''}`}
            faceClassName="flex-col gap-0.5 px-1 py-1 whitespace-nowrap"
            labelClassName={`flex-col gap-0.5 text-[11px] leading-none whitespace-nowrap ${
              !isSummonUnlocked ? 'text-slate-300' : ''
            }`}
          >
            <span className="sc-emoji text-base leading-none">
              {isSummonUnlocked ? '🔮' : '🔒'}
            </span>
            <span>祈愿</span>
          </JuicyButton>

          <JuicyButton
            data-testid="tab-gear"
            variant={effectiveTab === 'gear' ? 'purple' : 'slate'}
            size="md"
            badgeCount={displayedGearBadge}
            onClick={() => handleTrySwitchTab('gear')}
            className="min-h-[54px] w-full"
            faceClassName="flex-col gap-0.5 px-1 py-1 whitespace-nowrap"
            labelClassName="flex-col gap-0.5 text-[11px] leading-none whitespace-nowrap"
          >
            <span className="sc-emoji text-base leading-none">🛡️</span>
            <span>装备</span>
          </JuicyButton>

          <JuicyButton
            data-testid="tab-talents"
            variant={effectiveTab === 'talents' ? 'green' : 'slate'}
            size="md"
            badgeCount={displayedTalentBadge}
            onClick={() => handleTrySwitchTab('talents')}
            className={`min-h-[54px] w-full ${!isTalentsUnlocked ? 'opacity-80' : ''}`}
            faceClassName="flex-col gap-0.5 px-1 py-1 whitespace-nowrap"
            labelClassName={`flex-col gap-0.5 text-[11px] leading-none whitespace-nowrap ${
              !isTalentsUnlocked ? 'text-slate-300' : ''
            }`}
          >
            <span className="sc-emoji text-base leading-none">
              {isTalentsUnlocked ? '🐾' : '🔒'}
            </span>
            <span>天赋</span>
          </JuicyButton>
        </nav>
      </div>

      {/* 100-Chapter × 10-Realm Interactive Map & Star Milestone Chest Modal */}
      {isMapModalOpen && (
        <Suspense fallback={SHEET_LOADING_FALLBACK}>
          <ChapterMapModal onClose={() => setIsMapModalOpen(false)} />
        </Suspense>
      )}
    </div>
  );
};

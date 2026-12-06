import React, { useEffect, useMemo, useRef, useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import {
  CHAPTER_CONFIGS,
  MODIFIER_META,
  PET_META,
  computeHeroTotalStats,
  getChapterById,
} from '../core/catalog';
import { TOTAL_CAMPAIGN_CHAPTERS } from '../core/contracts';
import {
  MONSTER_CLASS_MAP,
  SERVANT_CLASS_META,
  SERVANT_META,
  computeClassAffinityMultiplier,
} from '../core/servantCatalog';
import {
  getClaimableStarMilestones,
  getCodexNotificationCount,
  getGearNotificationCount,
  getServantNotificationCount,
  getSummonNotificationCount,
  getTalentAndPetNotificationCount,
  getTotalEarnedStars,
  useGameStore,
} from '../store/useGameStore';
import { ChapterMapModal } from './ChapterMapModal';
import { EquipmentSheet } from './EquipmentSheet';
import {
  CodexBookIcon,
  CoinIcon,
  CrystalIcon,
  GemIcon,
  SettingsGearIcon,
  Star3DIcon,
  TicketIcon,
} from './GameIcons';
import { JuicyButton } from './JuicyButton';
import { ServantCultivationSheet } from './ServantCultivationSheet';
import { SummonAltarSheet } from './SummonAltarSheet';
import { TalentAndPetSheet } from './TalentAndPetSheet';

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
  const servantBadgeCount = useMemo(() => getServantNotificationCount(save), [save]);
  const summonBadgeCount = useMemo(() => getSummonNotificationCount(save), [save]);
  const talentBadgeCount = useMemo(() => getTalentAndPetNotificationCount(save), [save]);
  const codexBadgeCount = useMemo(() => getCodexNotificationCount(save), [save]);
  const claimableMilestonesCount = useMemo(
    () => getClaimableStarMilestones(save).length,
    [save],
  );
  const totalStars = useMemo(() => getTotalEarnedStars(save), [save]);

  const activePetMeta = PET_META[save.activePetId] ?? PET_META.ice_dragon;
  const activePetLv = Math.max(1, save.unlockedPets?.[save.activePetId] ?? 1);

  const activeSvId = save.activeServantId ?? 'ruler_jeanne';
  const activeSvMeta = SERVANT_META[activeSvId] ?? SERVANT_META.ruler_jeanne;
  const activeSvState = save.servants?.[activeSvId];

  const bossClass = MONSTER_CLASS_MAP[chapter.bossKind];
  const bossClassMeta = SERVANT_CLASS_META[bossClass];
  const affinityVsBoss = computeClassAffinityMultiplier(
    activeSvMeta.servantClass,
    chapter.bossKind,
  );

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
        `已跳过序章直达第2章！获赠 +${res.goldGranted}金币 +${res.gemsGranted}圣晶 +${res.ticketsGranted}呼符`,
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
            <span className="sc-pill-stroke text-xs text-amber-200">{lobbyToast}</span>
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
              onClick={() => setActiveTab('gear')}
              className="flex min-h-[42px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border-[2.5px] border-[#110c20] bg-gradient-to-b from-[#2b3556] to-[#171d33] px-2 py-1 shadow-[0_4px_0_#0b0e1c,inset_0_1px_0_rgba(255,255,255,0.2)] active:translate-y-0.5"
            >
              <CoinIcon size={16} />
              <span className="sc-text-stroke text-[11px] text-amber-300">
                {save.gold.toLocaleString()}
              </span>
            </button>

            {/* Gems Pill -> Quick jump to Summon Altar */}
            <button
              type="button"
              data-testid="hud-gems-pill"
              onClick={() => setActiveTab('summon')}
              className="flex min-h-[42px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border-[2.5px] border-[#110c20] bg-gradient-to-b from-[#2b3556] to-[#171d33] px-2 py-1 shadow-[0_4px_0_#0b0e1c,inset_0_1px_0_rgba(255,255,255,0.2)] active:translate-y-0.5"
            >
              <GemIcon size={16} />
              <span className="sc-text-stroke text-[11px] text-sky-300">
                {save.gems.toLocaleString()}
              </span>
            </button>

            {/* Crystals Pill -> Quick jump to Servants/Talents */}
            <button
              type="button"
              data-testid="hud-crystals-pill"
              onClick={() => setActiveTab('servants')}
              className="flex min-h-[42px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border-[2.5px] border-[#110c20] bg-gradient-to-b from-[#342358] to-[#1b1233] px-2 py-1 shadow-[0_4px_0_#0b0e1c,inset_0_1px_0_rgba(255,255,255,0.2)] active:translate-y-0.5"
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
              badgeCount={codexBadgeCount}
              aria-label="万象秘术百科"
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

        {/* CENTER STAGE: Gear / Servants / Summon Altar / Talents / Adventure Diorama */}
        {activeTab === 'gear' ? (
          <main className="min-h-0 flex-1">
            <EquipmentSheet />
          </main>
        ) : activeTab === 'servants' ? (
          <main className="min-h-0 flex-1">
            <ServantCultivationSheet />
          </main>
        ) : activeTab === 'summon' ? (
          <main className="min-h-0 flex-1">
            <SummonAltarSheet />
          </main>
        ) : activeTab === 'talents' ? (
          <main className="min-h-0 flex-1">
            <TalentAndPetSheet />
          </main>
        ) : (
          <>
            {/* ZONE 2: Arcane Crest + 200-Chapter Diorama Carousel + Mage, Servant & Companion Pet */}
            <main className="flex min-h-0 flex-1 flex-col items-center justify-evenly gap-1">
              {/* Studio Brand Crest + Summon Ticket Quick Pill */}
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 whitespace-nowrap rounded-full border-[2.5px] border-[#140d26] bg-gradient-to-b from-[#28355e]/95 to-[#141c36]/95 px-3.5 py-0.5 shadow-[0_4px_0_#0a0e1d,inset_0_1px_0_rgba(255,235,160,0.35)]">
                  <span className="sc-emoji text-sm">🔮</span>
                  <h1 className="sc-title-stroke text-base tracking-widest text-amber-200">
                    秘术弹珠法师
                  </h1>
                </div>
                <button
                  type="button"
                  data-testid="hud-tickets-pill"
                  onClick={() => setActiveTab('summon')}
                  className="relative flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-gradient-to-r from-[#b45309] to-[#d97706] px-2.5 py-0.5 shadow-[0_3px_0_#451a03] after:absolute after:-inset-x-1 after:-inset-y-3 after:content-[''] active:translate-y-0.5"
                >
                  <TicketIcon size={15} />
                  <span className="sc-pill-stroke text-[11px] text-amber-100">
                    ×{save.summonTickets ?? 0}
                  </span>
                </button>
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
                            </span>
                          )}
                        </div>

                        {/* Pace Tag + Clickable Chapter Modifier Pill */}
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
                              className={`inline-flex cursor-pointer items-center gap-0.5 whitespace-nowrap rounded-full border border-black/75 px-2 py-0.5 text-[10px] active:scale-95 ${modifierMeta.colorClass}`}
                            >
                              <span className="sc-emoji text-[10px]">
                                {modifierMeta.icon}
                              </span>
                              <span className="sc-pill-stroke">{modifierMeta.name} ?</span>
                            </button>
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

                      {/* Interactive Boss Portrait Medallion + Class Counter Indicator */}
                      <button
                        type="button"
                        data-testid="btn-lobby-boss-inspect"
                        onClick={() => openQuickInspect(`monster:${chapter.bossKind}`)}
                        className="flex shrink-0 cursor-pointer flex-col items-center border-0 bg-transparent p-0 active:scale-95"
                      >
                        <div className="relative flex h-15 w-15 items-center justify-center rounded-2xl border-2 border-amber-400/85 bg-[#0d1224]/88 p-1 shadow-md">
                          <img
                            src={chapter.bossSpritePath}
                            alt={chapter.bossName}
                            className="h-13 w-13 object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.78)]"
                          />
                          <span className="sc-pill-stroke absolute -top-2 -right-2 inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-black bg-rose-600 px-1.5 py-0.5 text-[9px] leading-none">
                            <span className="sc-emoji text-[9px]">{bossClassMeta.icon}</span>
                            <span>?</span>
                          </span>
                          {affinityVsBoss >= 1.3 && (
                            <span className="sc-pill-stroke absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-black bg-emerald-600 px-1.5 py-0.5 text-[9px] leading-none text-amber-200">
                              克制!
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
                    className="relative flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-[#131a32]/92 px-3 py-1 text-xs after:absolute after:-inset-x-1 after:-inset-y-2 after:content-[''] active:scale-95"
                  >
                    <span className="sc-pill-stroke text-sky-200">
                      第{chapter.realmId}界 · {chapter.realmName}
                    </span>
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-black/45 px-1.5 py-0.5 text-[10px]">
                      <Star3DIcon size={12} lit={true} uid="lobby_total_star" />
                      <span className="sc-pill-stroke text-amber-300">
                        {totalStars}/600
                      </span>
                    </span>
                  </button>

                  <JuicyButton
                    data-testid="btn-open-chapter-map"
                    variant="blue"
                    size="sm"
                    badgeCount={claimableMilestonesCount}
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

              {/* Central Interactive Diorama: Contracted Heroic Spirit (Left) + Chibi Mage + Companion Pet (Right) */}
              <div className="relative flex flex-col items-center justify-center">
                <div className="relative flex h-40 w-76 items-end justify-center">
                  {/* Left: Contracted FGO Heroic Spirit Saint-Graph Medallion */}
                  <button
                    type="button"
                    data-testid="home-active-servant"
                    onClick={() => setActiveTab('servants')}
                    className="absolute bottom-5 left-0 z-20 flex cursor-pointer flex-col items-center border-0 bg-transparent p-0 active:scale-95"
                  >
                    <div className="relative h-16 w-13 overflow-hidden rounded-xl border-2 border-amber-300 bg-[#121830] shadow-[0_6px_12px_rgba(0,0,0,0.75)]">
                      <img
                        src={activeSvMeta.portraitPath}
                        alt={activeSvMeta.name}
                        className="h-full w-full object-cover object-top"
                      />
                      <span className="sc-emoji absolute top-0.5 left-0.5 rounded-md bg-black/75 px-0.5 text-[10px] leading-none">
                        {activeSvMeta.classIcon}
                      </span>
                    </div>
                    <span className="sc-pill-stroke relative z-10 mt-0.5 whitespace-nowrap rounded-full border border-black/85 bg-[#1b1435]/95 px-1.5 py-0.5 text-[9px] leading-none text-amber-200 shadow-sm">
                      {activeSvMeta.name.split('·')[0]} Lv.{activeSvState?.level ?? 1}
                    </span>
                  </button>

                  {/* Center: Chibi Arcane Mage */}
                  <button
                    type="button"
                    data-testid="home-hero-mage"
                    onClick={handleMageTap}
                    className="group relative flex h-40 w-44 cursor-pointer flex-col items-center justify-end border-0 bg-transparent p-0 outline-none"
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-3 h-30 w-30 rounded-full bg-sky-400/22 blur-xl transition-transform duration-300 group-active:scale-110"
                    />
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute bottom-1.5 h-4 rounded-full bg-[#070a16]/82 blur-[1.5px] transition-all duration-200 ${
                        mageHopping ? 'w-16 opacity-50' : 'w-24 opacity-85'
                      }`}
                    />
                    <img
                      src="/assets/sprites/sprite_hero_mage.png"
                      alt="秘术弹珠法师"
                      className={`relative z-10 mb-2 h-34 w-auto object-contain drop-shadow-[0_10px_14px_rgba(0,0,0,0.68)] ${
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
                          ✨
                        </span>
                        <span className="sc-emoji absolute top-0 right-4 animate-bounce text-xl">
                          ⚡
                        </span>
                        <span className="sc-pill-stroke absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-black bg-amber-500 px-2.5 py-0.5 text-xs text-white">
                          魔力全开!
                        </span>
                      </div>
                    )}
                  </button>

                  {/* Right: Active Companion Pet (Clickable -> Talents/Pet Sheet) */}
                  <button
                    type="button"
                    data-testid="home-companion-pet"
                    onClick={() => setActiveTab('talents')}
                    className="absolute right-0 bottom-5 z-20 flex cursor-pointer flex-col items-center border-0 bg-transparent p-0 active:scale-95"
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

                {/* Floating Interactive Hero Stat Pills (>=44px invisible touch targets) */}
                <div className="mt-0.5 flex items-center gap-2.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => setActiveTab('gear')}
                    className="relative flex cursor-pointer items-center gap-1 rounded-full border-2 border-[#100c20] bg-gradient-to-b from-[#332238] to-[#1c1324] px-3 py-0.5 shadow-[0_3px_0_#0b0e1c] after:absolute after:-inset-x-1 after:-inset-y-2.5 after:content-[''] active:translate-y-0.5"
                  >
                    <span className="sc-emoji text-xs">⚔️</span>
                    <span className="sc-pill-stroke text-xs text-amber-200">
                      攻击 {heroStats.atk}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('talents')}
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
              {save.unlockedChapter < 2 && chapter.id === 1 && !autoSavedRun && (
                <button
                  type="button"
                  data-testid="btn-lobby-skip-prologue"
                  onClick={handleSkipPrologue}
                  className="relative flex min-h-[38px] w-full max-w-[360px] cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border-2 border-amber-300/80 bg-gradient-to-r from-[#78350f]/95 via-[#b45309]/95 to-[#78350f]/95 px-3 py-1 shadow-[0_3px_0_#271003] after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-[''] active:translate-y-0.5"
                >
                  <span className="sc-emoji text-xs">⏭️</span>
                  <span className="sc-pill-stroke text-xs text-amber-100">
                    熟悉玩法？一键跳过序章直入第2章（赠启动金+3呼符）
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
                    showToast('通关或跳过第1章序章后即刻解锁【无尽魔塔】！');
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
                    ? '无尽魔塔（通关或跳过第1章解锁）'
                    : `无尽魔塔 · 最高 ${save.endlessBestWave} 层`}
                </span>
              </JuicyButton>
            </div>
          </>
        )}

        {/* ZONE 4: Supercell 5-Tab Bottom Dock (73px each on 412px: 装备 | 英灵 | 冒险 | 召唤 | 养成) */}
        <nav aria-label="主城导航" className="grid grid-cols-5 gap-1.5 pt-0.5">
          <JuicyButton
            data-testid="tab-gear"
            variant={activeTab === 'gear' ? 'purple' : 'slate'}
            size="md"
            badgeCount={gearBadgeCount}
            onClick={() => setActiveTab('gear')}
            className="min-h-[54px] w-full"
            faceClassName="flex-col gap-0.5 px-1 py-1 whitespace-nowrap"
            labelClassName="flex-col gap-0.5 text-[11px] leading-none whitespace-nowrap"
          >
            <span className="sc-emoji text-base leading-none">🎒</span>
            <span>装备</span>
          </JuicyButton>

          <JuicyButton
            data-testid="tab-servants"
            variant={activeTab === 'servants' ? 'gold' : 'slate'}
            size="md"
            badgeCount={servantBadgeCount}
            onClick={() => setActiveTab('servants')}
            className="min-h-[54px] w-full"
            faceClassName="flex-col gap-0.5 px-1 py-1 whitespace-nowrap"
            labelClassName="flex-col gap-0.5 text-[11px] leading-none whitespace-nowrap"
          >
            <span className="sc-emoji text-base leading-none">👑</span>
            <span>英灵</span>
          </JuicyButton>

          <JuicyButton
            data-testid="tab-adventure"
            variant={activeTab === 'adventure' ? 'blue' : 'slate'}
            size="md"
            onClick={() => setActiveTab('adventure')}
            className="min-h-[54px] w-full"
            faceClassName="flex-col gap-0.5 px-1 py-1 whitespace-nowrap"
            labelClassName="flex-col gap-0.5 text-[11px] leading-none whitespace-nowrap"
          >
            <span className="sc-emoji text-base leading-none">⚔️</span>
            <span>冒险</span>
          </JuicyButton>

          <JuicyButton
            data-testid="tab-summon"
            variant={activeTab === 'summon' ? 'crimson' : 'slate'}
            size="md"
            badgeCount={summonBadgeCount}
            onClick={() => setActiveTab('summon')}
            className="min-h-[54px] w-full"
            faceClassName="flex-col gap-0.5 px-1 py-1 whitespace-nowrap"
            labelClassName="flex-col gap-0.5 text-[11px] leading-none whitespace-nowrap"
          >
            <span className="sc-emoji text-base leading-none">✨</span>
            <span>召唤</span>
          </JuicyButton>

          <JuicyButton
            data-testid="tab-talents"
            variant={activeTab === 'talents' ? 'green' : 'slate'}
            size="md"
            badgeCount={talentBadgeCount}
            onClick={() => setActiveTab('talents')}
            className="min-h-[54px] w-full"
            faceClassName="flex-col gap-0.5 px-1 py-1 whitespace-nowrap"
            labelClassName="flex-col gap-0.5 text-[11px] leading-none whitespace-nowrap"
          >
            <span className="sc-emoji text-base leading-none">🌟</span>
            <span>养成</span>
          </JuicyButton>
        </nav>
      </div>

      {/* 200-Chapter × 10-Realm Interactive Map & Star Milestone Chest Modal */}
      {isMapModalOpen && (
        <ChapterMapModal onClose={() => setIsMapModalOpen(false)} />
      )}
    </div>
  );
};

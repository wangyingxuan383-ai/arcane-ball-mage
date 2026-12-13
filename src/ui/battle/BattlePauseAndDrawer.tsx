import React, { useEffect, useMemo, useRef, useState } from 'react';
import { soundDirector } from '../../audio/SoundDirector';
import { DAMAGE_SOURCE_LABELS } from '../../core/catalog';
import { ALL_BALL_KINDS, BALL_VISUAL_META } from '../../core/codexCatalog';
import type {
  BallKind,
  CodexCategoryId,
  CombatRunState,
  DamageSourceKey,
  GearSetId,
  MageHeroId,
  PersistentSave,
} from '../../core/contracts';
import {
  ALL_GEAR_SET_IDS,
  GEAR_SET_META,
  MAGE_HERO_META,
  RELIC_GEAR_META,
  RUN_RELIC_META,
  TALENT_BRANCH_META,
  computeEquippedSetCounts,
} from '../../core/mageArsenalCatalog';
import { flushPendingSave } from '../../store/savePersistence';
import { getBountyEntry } from '../../store/storeSelectorsAndBadges';
import { useGameStore } from '../../store/useGameStore';
import { renderEmojiSafeText } from '../emojiText';
import { CodexBookIcon, RetryIcon, SettingsGearIcon } from '../GameIcons';
import { JuicyButton } from '../JuicyButton';

export function formatDamageAmount(raw: number): string {
  const val = Math.max(0, Math.round(Number.isFinite(raw) ? raw : 0));
  if (val >= 100_000_000) {
    return `${(val / 100_000_000).toFixed(2)}亿`;
  }
  if (val >= 10_000) {
    return `${(val / 10_000).toFixed(1)}万`;
  }
  return val.toLocaleString('en-US');
}

export interface DamageBreakdownPanelProps {
  damageBreakdown?: Partial<Record<DamageSourceKey, number>>;
  className?: string;
}

export const DamageBreakdownPanel: React.FC<DamageBreakdownPanelProps> = ({
  damageBreakdown,
  className = '',
}) => {
  const { entries, totalRaw, totalDisplay } = useMemo(() => {
    const list = (
      Object.entries(damageBreakdown ?? {}) as Array<[DamageSourceKey, number | undefined]>
    )
      .filter(
        ([key, val]) =>
          key in DAMAGE_SOURCE_LABELS &&
          typeof val === 'number' &&
          Number.isFinite(val) &&
          val > 0,
      )
      .map(([key, val]) => ({
        key,
        rawDamage: val!,
        damage: Math.max(1, Math.round(val!)),
        meta: DAMAGE_SOURCE_LABELS[key],
      }))
      .sort((a, b) => b.rawDamage - a.rawDamage);

    const sumRaw = list.reduce((acc, item) => acc + item.rawDamage, 0);
    const sumDisplay = list.reduce((acc, item) => acc + item.damage, 0);
    return { entries: list, totalRaw: sumRaw, totalDisplay: sumDisplay };
  }, [damageBreakdown]);

  return (
    <div
      data-testid="damage-breakdown-panel"
      className={`rounded-2xl border-2 border-[#0f1428] bg-[#0f162c] p-2.5 ${className}`}
    >
      <div className="mb-2 flex items-center justify-between gap-2 text-xs">
        <span className="sc-pill-stroke inline-flex items-center gap-1 text-amber-200">
          {renderEmojiSafeText('📊 伤害统计')}
        </span>
        {totalRaw > 0 && (
          <span className="sc-pill-stroke whitespace-nowrap text-[11px] text-cyan-200">
            总计 {formatDamageAmount(totalDisplay)}
          </span>
        )}
      </div>

      {entries.length === 0 || totalRaw <= 0 ? (
        <div className="rounded-xl border border-slate-700/60 bg-[#0b1020] py-4 text-center">
          <span className="sc-pill-stroke text-xs text-slate-400">尚无伤害记录</span>
        </div>
      ) : (
        <div className="flex max-h-[196px] flex-col gap-1.5 overflow-y-auto pr-0.5">
          {entries.map((entry) => {
            const pctNum = (entry.rawDamage / totalRaw) * 100;
            const pctStr = `${pctNum.toFixed(1)}%`;
            const barWidth = `${Math.max(3, Math.min(100, pctNum))}%`;
            return (
              <div
                key={entry.key}
                data-testid={`damage-row-${entry.key}`}
                className="flex flex-col gap-1 rounded-xl border border-[#1a2442] bg-[#141d38] px-2.5 py-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex min-w-0 items-center gap-1">
                    <span className="sc-emoji shrink-0 text-xs">{entry.meta.icon}</span>
                    <span className="sc-pill-stroke truncate text-white">
                      {entry.meta.label}
                    </span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
                    <span className="sc-pill-stroke text-amber-200">
                      {formatDamageAmount(entry.damage)}
                    </span>
                    <span className="sc-pill-stroke min-w-[40px] text-right text-[10px] text-cyan-200">
                      {pctStr}
                    </span>
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full border border-black/70 bg-[#080c18]">
                  <div
                    style={{
                      width: barWidth,
                      backgroundColor: entry.meta.colorHex,
                    }}
                    className="h-full rounded-full transition-all duration-200"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// All 8 Dual-Ball Awakening Combos (fusing refines deck by consuming 1 of each base ball!)
const COMBO_RECIPES: ReadonlyArray<{
  result: BallKind;
  reqA: BallKind;
  reqB: BallKind;
  skillTitle: string;
}> = [
  { result: 'blizzard', reqA: 'lightning', reqB: 'ice', skillTitle: '极寒雷暴' },
  { result: 'meteor', reqA: 'fire', reqB: 'split', skillTitle: '陨星子母' },
  { result: 'cross_laser', reqA: 'laser_h', reqB: 'laser_v', skillTitle: '圣十字光' },
  { result: 'god_lance', reqA: 'drill', reqB: 'sniper', skillTitle: '弑神穿云' },
  { result: 'supernova', reqA: 'blackhole', reqB: 'fire', skillTitle: '坍缩新星' },
  { result: 'frostfire_orb', reqA: 'ice', reqB: 'fire', skillTitle: '霜火融爆' },
  { result: 'railgun_pulse', reqA: 'lightning', reqB: 'laser_h', skillTitle: '磁轨脉冲' },
  { result: 'magma_drill', reqA: 'drill', reqB: 'fire', skillTitle: '熔芯破城' },
];

export function BattleRetryButton({
  run, save, onRetry, paused = false,
}: {
  run: CombatRunState;
  save: PersistentSave;
  onRetry: (maxBountyGemCost?: number) => void;
  paused?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const bounty = run.mode === 'daily_bounty' ? getBountyEntry(save) : null;
  const cost = bounty?.costGems ?? 0;
  const blocked = bounty?.exhausted || save.gems < cost;
  const testId = paused ? 'pause-retry-btn' : 'defeat-retry-btn';
  const label = bounty
    ? bounty.exhausted
      ? '今日讨伐次数已用完'
      : blocked
        ? `宝石不足 · 需 ${cost} 宝石`
        : `再次讨伐 · ${cost ? `${cost} 宝石` : '免费'}`
    : run.mode === 'endless_tower'
      ? `从第 ${run.endlessStartFloor ?? 1} 层再战`
      : paused ? '重新挑战第1波' : '再来一局';

  if (confirming && cost > 0 && !blocked) {
    return (
      <div className="mb-2 flex w-full gap-2">
        <JuicyButton size="sm" variant="slate" onClick={() => setConfirming(false)}>
          取消
        </JuicyButton>
        <JuicyButton
          data-testid="confirm-bounty-retry"
          size="sm"
          variant="gold"
          className="flex-1"
          onClick={() => {
            setConfirming(false);
            onRetry(cost);
          }}
        >
          确认花费 {cost} 宝石
        </JuicyButton>
      </div>
    );
  }

  return (
    <JuicyButton
      data-testid={testId}
      disabled={blocked}
      variant={blocked ? 'slate' : paused ? 'gold' : 'green'}
      size={paused ? 'md' : 'xl'}
      className={paused ? 'w-full' : 'mb-2.5 h-[62px] w-full'}
      faceClassName={paused ? '' : 'h-full'}
      labelClassName={bounty || run.mode === 'endless_tower' ? 'text-base' : ''}
      onClick={() => cost > 0 ? setConfirming(true) : onRetry(0)}
    >
      {!blocked && <RetryIcon size={paused ? 20 : 24} />}
      <span>{label}</span>
    </JuicyButton>
  );
}

export interface BattlePauseAndDrawerProps {
  activeRun: CombatRunState;
  save: PersistentSave;
  activeMageId: MageHeroId;
  isPaused: boolean;
  setIsPaused: React.Dispatch<React.SetStateAction<boolean>>;
  isDeckDrawerOpen: boolean;
  setIsDeckDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onOpenCodex: (category?: CodexCategoryId) => void;
  onOpenSettings: () => void;
  onOpenQuickInspect: (entryId: string) => void;
  onRetryBattle: (maxBountyGemCost?: number) => void;
  onToggleMute: () => void;
  onSaveCheckpoint: (run: CombatRunState) => void;
  onReturnToHome: (
    tab?: 'adventure' | 'mages' | 'summon' | 'gear' | 'talents',
  ) => void;
}

export const BattlePauseAndDrawer: React.FC<BattlePauseAndDrawerProps> = ({
  activeRun,
  save,
  activeMageId,
  isPaused,
  setIsPaused,
  isDeckDrawerOpen,
  setIsDeckDrawerOpen,
  onOpenCodex,
  onOpenSettings,
  onOpenQuickInspect,
  onRetryBattle,
  onToggleMute,
  onSaveCheckpoint,
  onReturnToHome,
}) => {
  const phase = activeRun.phase;
  const [drawerTab, setDrawerTab] = useState<'build' | 'damage'>('build');
  const [pauseShowDamage, setPauseShowDamage] = useState(false);

  // Deduplication timestamp so Android firing both arcane-app-visibility(false)
  // and document.visibilitychange within 120ms only saves checkpoint once!
  const lastBgSaveAtMsRef = useRef<number>(-1000);

  useEffect(() => {
    if (isDeckDrawerOpen) {
      setDrawerTab('build');
    }
  }, [isDeckDrawerOpen]);

  useEffect(() => {
    if (!isPaused) {
      setPauseShowDamage(false);
    }
  }, [isPaused]);

  // Auto-pause active combat if app goes to background & handle Android Hardware Back + Escape
  useEffect(() => {
    const saveCheckpointDeduped = (curRun: CombatRunState) => {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (nowMs - lastBgSaveAtMsRef.current < 120) {
        return;
      }
      lastBgSaveAtMsRef.current = nowMs;
      useGameStore.getState().saveMidRunCheckpoint(curRun);
      flushPendingSave();
    };

    const pauseIfActiveMotion = () => {
      const curRun = useGameStore.getState().activeRun;
      if (curRun) {
        saveCheckpointDeduped(curRun);
      }
      if (
        curRun &&
        (curRun.phase === 'shooting' ||
          curRun.phase === 'hero_catch_move' ||
          curRun.phase === 'enemy_attack' ||
          curRun.phase === 'enemy_march')
      ) {
        setIsPaused(true);
      }
    };

    const onVisChange = () => {
      if (document.hidden) pauseIfActiveMotion();
    };

    const onNativeVis = (ev: Event) => {
      const custom = ev as CustomEvent<boolean>;
      if (!custom.detail) pauseIfActiveMotion();
    };

    const onPageHide = () => {
      const curRun = useGameStore.getState().activeRun;
      if (curRun) {
        saveCheckpointDeduped(curRun);
      }
    };

    const onBack = (ev: Event) => {
      ev.preventDefault();
      if (isDeckDrawerOpen) {
        setIsDeckDrawerOpen(false);
        return;
      }
      const run = useGameStore.getState().activeRun;
      if (!run) return;
      if (run.phase === 'victory_ceremony' || run.phase === 'defeat_screen') {
        onReturnToHome('adventure');
        return;
      }
      // Never swallow Back silently during skill_picker or pendingArcaneEvent (Workshop)!
      // Toggle Pause overlay above them so the player can always resume or exit the stage.
      setIsPaused((prev) => !prev);
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || ev.defaultPrevented) return;
      const st = useGameStore.getState();
      if (st.quickInspectEntryId || st.codexOpen || st.settingsOpen) return;
      if (isDeckDrawerOpen) {
        setIsDeckDrawerOpen(false);
        return;
      }
      const run = st.activeRun;
      if (!run) return;
      if (run.phase === 'victory_ceremony' || run.phase === 'defeat_screen') {
        return;
      }
      setIsPaused((prev) => !prev);
    };

    document.addEventListener('visibilitychange', onVisChange);
    window.addEventListener('arcane-app-visibility', onNativeVis);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('arcane-back-press', onBack);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('arcane-app-visibility', onNativeVis);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('arcane-back-press', onBack);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isDeckDrawerOpen, onReturnToHome, setIsDeckDrawerOpen, setIsPaused]);

  // Auto-close transient tactical drawers if run enters skill picker, climax, or settlement
  useEffect(() => {
    if (
      phase === 'skill_picker' ||
      phase === 'victory_ceremony' ||
      phase === 'defeat_climax' ||
      phase === 'defeat_screen'
    ) {
      setIsDeckDrawerOpen(false);
    }
  }, [phase, setIsDeckDrawerOpen]);

  const shouldShowPause =
    isPaused && phase !== 'victory_ceremony' && phase !== 'defeat_screen';

  // Notify TutorialOverlay so ghost-hands never float above Pause or Build Drawer
  useEffect(() => {
    const modalActive = Boolean(shouldShowPause || isDeckDrawerOpen);
    window.dispatchEvent(
      new CustomEvent<boolean>('arcane-battle-modal-change', { detail: modalActive }),
    );
    return () => {
      window.dispatchEvent(
        new CustomEvent<boolean>('arcane-battle-modal-change', { detail: false }),
      );
    };
  }, [shouldShowPause, isDeckDrawerOpen]);

  const activeSetCounts: Record<GearSetId, number> = useMemo(() => {
    if (activeRun.activeSetCounts) {
      return {
        frost_soul: activeRun.activeSetCounts.frost_soul ?? 0,
        inferno_core: activeRun.activeSetCounts.inferno_core ?? 0,
        arcane_storm: activeRun.activeSetCounts.arcane_storm ?? 0,
        shadow_stalker: activeRun.activeSetCounts.shadow_stalker ?? 0,
        radiant_aegis: activeRun.activeSetCounts.radiant_aegis ?? 0,
        titan_breaker: activeRun.activeSetCounts.titan_breaker ?? 0,
        chrono_weaver: activeRun.activeSetCounts.chrono_weaver ?? 0,
        verdant_pact: activeRun.activeSetCounts.verdant_pact ?? 0,
        storm_herald: activeRun.activeSetCounts.storm_herald ?? 0,
        bone_reaper: activeRun.activeSetCounts.bone_reaper ?? 0,
        beast_bond: activeRun.activeSetCounts.beast_bond ?? 0,
        fortune_seeker: activeRun.activeSetCounts.fortune_seeker ?? 0,
      };
    }
    return computeEquippedSetCounts(save.equipped);
  }, [activeRun.activeSetCounts, save.equipped]);

  if (!isDeckDrawerOpen && !shouldShowPause) {
    return null;
  }

  const isDailyBountyMode = activeRun.mode === 'daily_bounty';
  const isAllAudioMuted = Boolean(
    (save.bgmMuted ?? save.soundMuted) && (save.sfxMuted ?? save.soundMuted),
  );
  const mageMeta = MAGE_HERO_META[activeMageId] ?? MAGE_HERO_META.arcane_apprentice;
  const runRelics = activeRun.runRelics ?? [];
  const activeSetEntries = ALL_GEAR_SET_IDS.filter((id) => activeSetCounts[id] >= 2);
  const activeRelicGears = activeRun.activeRelicGearIds ?? [];
  const activeKeystones = activeRun.activeKeystoneIds ?? save.unlockedKeystones ?? [];

  const deckCountMap = new Map<BallKind, number>();
  if (isDeckDrawerOpen) {
    for (const b of activeRun.ballDeck) {
      deckCountMap.set(b, (deckCountMap.get(b) ?? 0) + 1);
    }
  }

  return (
    <>
      {/* ====================================================================
          LIVE BALL DECK, SET RESONANCE, 8 AWAKENING COMBOS & DAMAGE METER DRAWER
         ==================================================================== */}
      {isDeckDrawerOpen && !shouldShowPause && (
        <div
          data-testid="modal-ball-deck-drawer"
          onClick={() => setIsDeckDrawerOpen(false)}
          className="safe-shell fixed inset-0 z-55 flex flex-col items-center justify-end bg-black/78 px-3 pb-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sc-card flex max-h-[82dvh] w-full max-w-[404px] flex-col gap-2.5 overflow-y-auto p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="sc-emoji text-lg">🔮</span>
                <h3 className="sc-title-stroke text-lg text-amber-200">
                  实时弹仓与战况总览
                </h3>
              </div>
              <JuicyButton
                data-testid="btn-close-deck-drawer"
                variant="crimson"
                size="icon"
                aria-label="关闭弹仓与构筑总览"
                onClick={() => setIsDeckDrawerOpen(false)}
                className="min-h-[46px] min-w-[46px] shrink-0"
              >
                ✕
              </JuicyButton>
            </div>

            {/* 2-Tab Switcher: [🔮 构筑与8合体] vs [📊 伤害统计] (each >= 44px) */}
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl border-2 border-[#0e1326] bg-[#0b1022] p-1">
              <button
                type="button"
                data-testid="drawer-tab-build"
                aria-pressed={drawerTab === 'build'}
                onClick={() => {
                  soundDirector.playButtonUp();
                  setDrawerTab('build');
                }}
                className={`flex min-h-[44px] cursor-pointer items-center justify-center gap-1 rounded-xl border px-2 py-1 text-xs transition-transform active:scale-97 ${
                  drawerTab === 'build'
                    ? 'border-amber-300 bg-gradient-to-b from-[#2b3968] to-[#1a2344] text-amber-200 shadow-md'
                    : 'border-transparent bg-transparent text-slate-300'
                }`}
              >
                <span className="sc-pill-stroke">
                  {renderEmojiSafeText('🔮 构筑与配方')}
                </span>
              </button>
              <button
                type="button"
                data-testid="drawer-tab-damage"
                aria-pressed={drawerTab === 'damage'}
                onClick={() => {
                  soundDirector.playButtonUp();
                  setDrawerTab('damage');
                }}
                className={`flex min-h-[44px] cursor-pointer items-center justify-center gap-1 rounded-xl border px-2 py-1 text-xs transition-transform active:scale-97 ${
                  drawerTab === 'damage'
                    ? 'border-cyan-300 bg-gradient-to-b from-[#1e3a5f] to-[#12243d] text-cyan-200 shadow-md'
                    : 'border-transparent bg-transparent text-slate-300'
                }`}
              >
                <span className="sc-pill-stroke">
                  {renderEmojiSafeText('📊 伤害统计')}
                </span>
              </button>
            </div>

            {drawerTab === 'damage' ? (
              <DamageBreakdownPanel damageBreakdown={activeRun.damageBreakdown} />
            ) : (
              <>
                {/* Current Owned Ball Deck Breakdown */}
                <div className="rounded-2xl border-2 border-[#0f1428] bg-[#111830] p-2.5">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="sc-pill-stroke text-sky-200">
                      当前连发弹仓（共 {activeRun.ballDeck.length} 颗 · 点击图标查详情）
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_BALL_KINDS.map((kind) => {
                      const cnt = deckCountMap.get(kind) ?? 0;
                      if (cnt <= 0) return null;
                      const meta = BALL_VISUAL_META[kind];
                      const ballTier = activeRun.ballTiers?.[kind] ?? 0;
                      return (
                        <button
                          key={kind}
                          type="button"
                          onClick={() => onOpenQuickInspect(`ball:${kind}`)}
                          className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 rounded-xl border border-sky-400/50 bg-[#1c2748] px-2.5 py-1 text-xs active:scale-95"
                        >
                          <span className="sc-emoji text-sm">{meta.icon}</span>
                          <span className="sc-pill-stroke text-white">{meta.name}</span>
                          {ballTier >= 1 && (
                            <span className="sc-pill-stroke rounded bg-purple-700/90 px-1 py-0.5 text-[9.5px] leading-none text-amber-200">
                              Lv.{ballTier}
                            </span>
                          )}
                          <span className="sc-pill-stroke text-amber-300">×{cnt}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Active Equipment Set Resonance, S-Grade Relics & Collected Run Relics */}
                <div className="rounded-2xl border-2 border-[#0f1428] bg-[#111830] p-2.5">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="sc-pill-stroke text-purple-200">
                      激活套装共鸣与局内秘术遗物（点击检视）
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {/* Active Mage Pill */}
                    <button
                      type="button"
                      onClick={() => onOpenQuickInspect(`mage:${activeMageId}`)}
                      className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 rounded-xl border border-amber-300/60 bg-[#231d42] px-2.5 py-1 text-xs active:scale-95"
                    >
                      <span className="sc-emoji text-sm">{mageMeta.schoolBadgeIcon}</span>
                      <span className="sc-pill-stroke text-amber-200">
                        {mageMeta.shortName} ★{activeRun.mageStars ?? 1}
                      </span>
                    </button>

                    {/* Active Equipment Sets (2pc / 4pc) */}
                    {activeSetEntries.map((setId) => {
                      const gs = GEAR_SET_META[setId];
                      const cnt = activeSetCounts[setId];
                      return (
                        <button
                          key={setId}
                          type="button"
                          onClick={() => onOpenQuickInspect(`gear_set:${setId}`)}
                          className={`inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1 text-xs active:scale-95 ${gs.badgeClass}`}
                        >
                          <span className="sc-emoji text-sm">{gs.icon}</span>
                          <span className="sc-pill-stroke">
                            {gs.shortName} {cnt >= 4 ? '4件' : '2件'}
                          </span>
                        </button>
                      );
                    })}

                    {/* Equipped S-Grade Signature Relics */}
                    {activeRelicGears.map((rgId) => {
                      const rg = RELIC_GEAR_META[rgId];
                      if (!rg) return null;
                      return (
                        <button
                          key={rgId}
                          type="button"
                          onClick={() => onOpenQuickInspect(`relic_gear:${rgId}`)}
                          className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 rounded-xl border border-rose-400/75 bg-rose-950/70 px-2.5 py-1 text-xs active:scale-95"
                        >
                          <span className="sc-emoji text-sm">👑</span>
                          <span className="sc-pill-stroke text-amber-200">{rg.name}</span>
                        </button>
                      );
                    })}

                    {/* Active Talent Keystones */}
                    {activeKeystones.map((ksId) => {
                      const br = TALENT_BRANCH_META.find((b) => b.keystoneId === ksId);
                      if (!br) return null;
                      return (
                        <button
                          key={ksId}
                          type="button"
                          onClick={() => onOpenQuickInspect(`keystone:${ksId}`)}
                          className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 rounded-xl border border-emerald-400/65 bg-emerald-950/65 px-2.5 py-1 text-xs active:scale-95"
                        >
                          <span className="sc-emoji text-sm">{br.keystoneIcon}</span>
                          <span className="sc-pill-stroke text-emerald-200">
                            {br.keystoneName}
                          </span>
                        </button>
                      );
                    })}

                    {/* Collected In-Run Relics */}
                    {runRelics.map((rId, idx) => {
                      const rl = RUN_RELIC_META[rId];
                      if (!rl) return null;
                      return (
                        <button
                          key={`${rId}_${idx}`}
                          type="button"
                          onClick={() => onOpenQuickInspect(`run_relic:${rId}`)}
                          className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 rounded-xl border border-amber-300/75 bg-purple-950/80 px-2.5 py-1 text-xs active:scale-95"
                        >
                          <span className="sc-emoji text-sm">{rl.icon}</span>
                          <span className="sc-pill-stroke text-amber-200">{rl.name}</span>
                        </button>
                      );
                    })}
                  </div>

                  {activeSetEntries.length === 0 &&
                    activeRelicGears.length === 0 &&
                    runRelics.length === 0 && (
                      <p className="mt-1.5 text-[11px] font-bold text-slate-400">
                        击败精英/首领或造访局内秘术工坊可获取局内秘术遗物！
                      </p>
                    )}
                </div>

                {/* All 8 Mythic Dual-Ball Awakening Combo Recipes */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex flex-col gap-0.5">
                    <span className="inline-flex items-center gap-1 text-xs">
                      <span className="sc-emoji text-xs">🌟</span>
                      <span className="sc-pill-stroke text-amber-300">
                        8大双球觉醒合体配方（集齐前置球后升级高概率刷出！）
                      </span>
                    </span>
                    <span className="sc-pill-stroke text-[10.5px] text-cyan-200">
                      融合精炼弹仓：合成时消耗各 1 颗前置球，提纯高伤觉醒弹幕
                    </span>
                  </div>
                  {COMBO_RECIPES.map((rc) => {
                    const hasA = (deckCountMap.get(rc.reqA) ?? 0) > 0;
                    const hasB = (deckCountMap.get(rc.reqB) ?? 0) > 0;
                    const hasResult = (deckCountMap.get(rc.result) ?? 0) > 0;
                    const metaA = BALL_VISUAL_META[rc.reqA];
                    const metaB = BALL_VISUAL_META[rc.reqB];
                    const metaRes = BALL_VISUAL_META[rc.result];

                    return (
                      <button
                        key={rc.result}
                        type="button"
                        data-testid={`combo-recipe-${rc.result}`}
                        onClick={() => onOpenQuickInspect(`ball:${rc.result}`)}
                        className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-1 rounded-xl border-2 px-2.5 py-1.5 text-left active:scale-98 ${
                          hasResult
                            ? 'border-amber-300 bg-amber-950/55'
                            : hasA && hasB
                              ? 'border-emerald-400 bg-emerald-950/45'
                              : 'border-[#18213e] bg-[#10162b]'
                        }`}
                      >
                        <div className="flex min-w-0 flex-wrap items-center gap-1 text-xs">
                          <span
                            className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-lg px-1.5 py-0.5 ${
                              hasA
                                ? 'bg-emerald-700/80 text-white'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            <span className="sc-emoji">{metaA.icon}</span>
                            <span className="sc-pill-stroke text-[10px]">{metaA.name}</span>
                          </span>
                          <span className="sc-pill-stroke text-slate-400">+</span>
                          <span
                            className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-lg px-1.5 py-0.5 ${
                              hasB
                                ? 'bg-emerald-700/80 text-white'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            <span className="sc-emoji">{metaB.icon}</span>
                            <span className="sc-pill-stroke text-[10px]">{metaB.name}</span>
                          </span>
                          <span className="sc-pill-stroke text-amber-300">➔</span>
                          <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
                            <span className="sc-emoji">{metaRes.icon}</span>
                            <span className="sc-pill-stroke text-amber-200">
                              {rc.skillTitle}
                            </span>
                          </span>
                        </div>
                        <span className="sc-pill-stroke shrink-0 text-[10px] whitespace-nowrap text-emerald-300">
                          {hasResult ? '已觉醒✓' : hasA && hasB ? '可刷出!' : '待收集'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          PAUSE MODAL (z-60 above Skill Picker z-30 & Workshop z-45 + Live Damage Meter!)
         ==================================================================== */}
      {shouldShowPause && (
        <div
          data-testid="pause-modal"
          className="safe-shell fixed inset-0 z-60 flex flex-col items-center justify-center bg-black/82 px-5"
        >
          <div className="sc-card flex max-h-[86dvh] w-full max-w-[352px] flex-col gap-2 overflow-y-auto p-4">
            <h3 className="sc-title-stroke text-center text-2xl">战斗暂停</h3>

            {/* Live Run Build Summary Card */}
            <div className="rounded-2xl border-2 border-[#10162b] bg-[#0f162c] p-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1">
                  <span className="sc-emoji text-xs">{mageMeta.schoolBadgeIcon}</span>
                  <span className="sc-pill-stroke text-amber-200">
                    {mageMeta.name} ★{activeRun.mageStars ?? 1}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="sc-emoji text-xs">🏺</span>
                  <span className="sc-pill-stroke text-sky-300">
                    遗物 ×{runRelics.length}
                  </span>
                </span>
              </div>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-center text-[10px]">
                <div className="rounded-lg bg-[#172242] py-1">
                  <span className="sc-pill-stroke text-amber-200">
                    伤害 ×{activeRun.atkMultiplier.toFixed(2)}
                  </span>
                </div>
                <div className="rounded-lg bg-[#172242] py-1">
                  <span className="sc-pill-stroke text-rose-200">
                    暴击 {Math.round(activeRun.critRate * 100)}%
                  </span>
                </div>
                <div className="rounded-lg bg-[#172242] py-1">
                  <span className="sc-pill-stroke text-cyan-200">
                    弹仓 {activeRun.ballDeck.length}颗
                  </span>
                </div>
              </div>
            </div>

            {/* Collapsible Live Damage Meter Toggle Inside Pause Menu (>= 44px) */}
            <button
              type="button"
              data-testid="pause-damage-toggle-btn"
              aria-expanded={pauseShowDamage}
              onClick={() => {
                soundDirector.playButtonUp();
                setPauseShowDamage((v) => !v);
              }}
              className="flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-xl border-2 border-cyan-400/50 bg-[#121c38] px-3 py-1.5 text-xs active:scale-98"
            >
              <span className="sc-pill-stroke text-cyan-200">
                {renderEmojiSafeText('📊 伤害统计（实时输出占比）')}
              </span>
              <span className="sc-pill-stroke text-amber-200">
                {pauseShowDamage ? '收起 ▴' : '展开 ▾'}
              </span>
            </button>

            {pauseShowDamage && (
              <DamageBreakdownPanel damageBreakdown={activeRun.damageBreakdown} />
            )}

            <JuicyButton
              data-testid="pause-resume-btn"
              variant="green"
              size="lg"
              onClick={() => setIsPaused(false)}
              className="w-full"
            >
              <span className="sc-emoji">▶️</span>
              <span>继续战斗</span>
            </JuicyButton>

            <div className="grid grid-cols-2 gap-2">
              <JuicyButton
                data-testid="pause-codex-btn"
                variant="purple"
                size="md"
                onClick={() => onOpenCodex('guide')}
                className="w-full"
                faceClassName="px-2 whitespace-nowrap"
                labelClassName="text-xs whitespace-nowrap"
              >
                <CodexBookIcon size={17} />
                <span>玩法指南</span>
              </JuicyButton>

              <JuicyButton
                data-testid="pause-settings-btn"
                variant="slate"
                size="md"
                onClick={() => onOpenSettings()}
                className="w-full"
                faceClassName="px-2 whitespace-nowrap"
                labelClassName="text-xs whitespace-nowrap"
              >
                <SettingsGearIcon size={17} />
                <span>偏好设置</span>
              </JuicyButton>
            </div>

            <BattleRetryButton run={activeRun} save={save} onRetry={onRetryBattle} paused />

            <JuicyButton
              data-testid="pause-mute-btn"
              variant="slate"
              size="md"
              onClick={onToggleMute}
              className="w-full"
            >
              <span className="sc-emoji">{isAllAudioMuted ? '🔇' : '🔊'}</span>
              <span>{isAllAudioMuted ? '全部声音：已静音' : '全部声音：已开启'}</span>
            </JuicyButton>

            <JuicyButton
              data-testid="pause-home-btn"
              variant="crimson"
              size="md"
              onClick={() => {
                onSaveCheckpoint(activeRun);
                setIsPaused(false);
                onReturnToHome('adventure');
              }}
              className="w-full"
            >
              <span className="sc-emoji">🏰</span>
              <span>{isDailyBountyMode ? '退出关卡回主城' : '退出关卡（暂存回主城）'}</span>
            </JuicyButton>
          </div>
        </div>
      )}
    </>
  );
};

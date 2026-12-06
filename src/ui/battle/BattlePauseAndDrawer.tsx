import React, { useEffect, useMemo } from 'react';
import { ALL_BALL_KINDS, BALL_VISUAL_META } from '../../core/codexCatalog';
import type {
  BallKind,
  CodexCategoryId,
  CombatRunState,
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
import { useGameStore } from '../../store/useGameStore';
import { CodexBookIcon, RetryIcon, SettingsGearIcon } from '../GameIcons';
import { JuicyButton } from '../JuicyButton';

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
];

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
  onRetryBattle: () => void;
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

  // Auto-pause active combat if app goes to background & handle Android Hardware Back + Escape
  useEffect(() => {
    const pauseIfActiveMotion = () => {
      const curRun = useGameStore.getState().activeRun;
      if (curRun) {
        useGameStore.getState().saveMidRunCheckpoint(curRun);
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
        useGameStore.getState().saveMidRunCheckpoint(curRun);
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
      if (run.phase === 'skill_picker' || run.pendingArcaneEvent) {
        return;
      }
      setIsPaused((prev) => !prev);
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      const st = useGameStore.getState();
      if (st.quickInspectEntryId || st.codexOpen || st.settingsOpen) return;
      if (isDeckDrawerOpen) {
        setIsDeckDrawerOpen(false);
        return;
      }
      const run = st.activeRun;
      if (!run) return;
      if (
        run.phase === 'victory_ceremony' ||
        run.phase === 'defeat_screen' ||
        run.phase === 'skill_picker' ||
        run.pendingArcaneEvent
      ) {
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

  const activeSetCounts: Record<GearSetId, number> = useMemo(() => {
    if (activeRun.activeSetCounts) {
      return {
        frost_soul: activeRun.activeSetCounts.frost_soul ?? 0,
        inferno_core: activeRun.activeSetCounts.inferno_core ?? 0,
        arcane_storm: activeRun.activeSetCounts.arcane_storm ?? 0,
        shadow_stalker: activeRun.activeSetCounts.shadow_stalker ?? 0,
      };
    }
    return computeEquippedSetCounts(save.equipped);
  }, [activeRun.activeSetCounts, save.equipped]);

  const shouldShowPause =
    isPaused && phase !== 'victory_ceremony' && phase !== 'defeat_screen';

  if (!isDeckDrawerOpen && !shouldShowPause) {
    return null;
  }

  const isEndlessMode = activeRun.mode === 'endless_tower';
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
          LIVE BALL DECK, SET RESONANCE, RUN RELICS & AWAKENING COMBO DRAWER
         ==================================================================== */}
      {isDeckDrawerOpen && (
        <div
          data-testid="modal-ball-deck-drawer"
          onClick={() => setIsDeckDrawerOpen(false)}
          className="safe-shell fixed inset-0 z-55 flex flex-col items-center justify-end bg-black/78 px-3 pb-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sc-card flex max-h-[82dvh] w-full max-w-[404px] flex-col gap-3 overflow-y-auto p-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="sc-emoji text-lg">🔮</span>
                <h3 className="sc-title-stroke text-lg text-amber-200">
                  实时弹仓与流派构筑总览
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
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => onOpenQuickInspect(`ball:${kind}`)}
                      className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 rounded-xl border border-sky-400/50 bg-[#1c2748] px-2.5 py-1 text-xs active:scale-95"
                    >
                      <span className="sc-emoji text-sm">{meta.icon}</span>
                      <span className="sc-pill-stroke text-white">{meta.name}</span>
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
                    击败精英/首领或造访第6/13波工坊可获取局内秘术遗物！
                  </p>
                )}
            </div>

            {/* 5 Mythic Dual-Ball Awakening Combo Recipes */}
            <div className="flex flex-col gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs">
                <span className="sc-emoji text-xs">🌟</span>
                <span className="sc-pill-stroke text-amber-300">
                  双球觉醒合体配方（集齐两种前置球后升级高概率刷出！）
                </span>
              </span>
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
                    onClick={() => onOpenQuickInspect(`ball:${rc.result}`)}
                    className={`flex min-h-[44px] cursor-pointer items-center justify-between rounded-xl border-2 px-2.5 py-1.5 text-left active:scale-98 ${
                      hasResult
                        ? 'border-amber-300 bg-amber-950/55'
                        : hasA && hasB
                          ? 'border-emerald-400 bg-emerald-950/45'
                          : 'border-[#18213e] bg-[#10162b]'
                    }`}
                  >
                    <div className="flex items-center gap-1 text-xs whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-0.5 rounded-lg px-1.5 py-0.5 ${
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
                        className={`inline-flex items-center gap-0.5 rounded-lg px-1.5 py-0.5 ${
                          hasB
                            ? 'bg-emerald-700/80 text-white'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        <span className="sc-emoji">{metaB.icon}</span>
                        <span className="sc-pill-stroke text-[10px]">{metaB.name}</span>
                      </span>
                      <span className="sc-pill-stroke text-amber-300">➔</span>
                      <span className="inline-flex items-center gap-0.5">
                        <span className="sc-emoji">{metaRes.icon}</span>
                        <span className="sc-pill-stroke text-amber-200">
                          {rc.skillTitle}
                        </span>
                      </span>
                    </div>
                    <span className="sc-pill-stroke text-[10px] whitespace-nowrap text-emerald-300">
                      {hasResult ? '已觉醒✓' : hasA && hasB ? '可刷出!' : '待收集'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          PAUSE MODAL (With Live Native Mage & Run Build Summary + Codex + Settings!)
         ==================================================================== */}
      {shouldShowPause && (
        <div
          data-testid="pause-modal"
          className="safe-shell fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/82 px-5 backdrop-blur-xs"
        >
          <div className="sc-card flex w-full max-w-[348px] flex-col gap-2.5 p-4">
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
                onClick={() => onOpenCodex('rules')}
                className="w-full"
                faceClassName="px-2 whitespace-nowrap"
                labelClassName="text-xs whitespace-nowrap"
              >
                <CodexBookIcon size={17} />
                <span>万象百科</span>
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

            <JuicyButton
              data-testid="pause-retry-btn"
              variant="gold"
              size="md"
              onClick={() => {
                setIsPaused(false);
                onRetryBattle();
              }}
              className="w-full"
            >
              <RetryIcon size={20} />
              <span>{isEndlessMode ? '重新挑战第1层' : '重新挑战第1波'}</span>
            </JuicyButton>

            <JuicyButton
              data-testid="pause-mute-btn"
              variant="slate"
              size="md"
              onClick={onToggleMute}
              className="w-full"
            >
              <span className="sc-emoji">{save.soundMuted ? '🔇' : '🔊'}</span>
              <span>{save.soundMuted ? '音效：已关闭' : '音效：已开启'}</span>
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
              <span>暂存并回主城</span>
            </JuicyButton>
          </div>
        </div>
      )}
    </>
  );
};

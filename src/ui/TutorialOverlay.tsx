import React, { useEffect, useMemo, useRef, useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import { GEAR_META } from '../core/catalog';
import { BOARD, GEAR_TIER_MAX_LEVEL, gridCellFeetPos } from '../core/contracts';
import {
  VIEW_CROP_X,
  VIEW_CROP_Y,
  VIEW_HEIGHT,
  VIEW_WIDTH,
} from '../render/DungeonStageRenderer';
import {
  ALL_GEAR_SLOTS,
  countMergeableTriplets,
  getGearUpgradeCost,
  isGearUpgradeUnlocked,
  useGameStore,
} from '../store/useGameStore';
import { NextIcon } from './GameIcons';

interface AnchorBox {
  centerX: number;
  topY: number;
  bottomY: number;
}

interface OverlayRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const TutorialOverlay: React.FC = () => {
  const save = useGameStore((s) => s.save);
  const screen = useGameStore((s) => s.screen);
  const activeTab = useGameStore((s) => s.activeTab);
  const activeRun = useGameStore((s) => s.activeRun);
  const settingsOpen = useGameStore((s) => s.settingsOpen);
  const codexOpen = useGameStore((s) => s.codexOpen);
  const quickInspectEntryId = useGameStore((s) => s.quickInspectEntryId);
  const skipTutorial = useGameStore((s) => s.skipTutorial);
  const skipPrologueToChapter2 = useGameStore((s) => s.skipPrologueToChapter2);

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [domAnchor, setDomAnchor] = useState<AnchorBox | null>(null);
  const [canvasBox, setCanvasBox] = useState<OverlayRect | null>(null);
  const [skipSlotTopY, setSkipSlotTopY] = useState<number | null>(null);
  const [hpBarBox, setHpBarBox] = useState<OverlayRect | null>(null);
  const [isActivelyAiming, setIsActivelyAiming] = useState(false);
  const [isBattleModalOpen, setIsBattleModalOpen] = useState(false);

  const step = save.tutorialStep;
  const mergeCount = useMemo(() => countMergeableTriplets(save), [save]);
  const affordableSlot = useMemo(
    () =>
      isGearUpgradeUnlocked(save)
        ? (ALL_GEAR_SLOTS.find((slot) => {
            const piece = save.equipped[slot];
            if (!piece) return false;
            return (
              piece.level < GEAR_TIER_MAX_LEVEL[piece.tier] &&
              save.gold >= getGearUpgradeCost(piece)
            );
          }) ?? null)
        : null,
    [save],
  );

  // Listen to active pointer aiming and Pause/Drawer modal visibility so tutorial graphics never collide
  useEffect(() => {
    const onAimChange = (ev: Event) => {
      const custom = ev as CustomEvent<boolean>;
      setIsActivelyAiming(Boolean(custom.detail));
    };
    const onBattleModalChange = (ev: Event) => {
      const custom = ev as CustomEvent<boolean>;
      setIsBattleModalOpen(Boolean(custom.detail));
    };
    window.addEventListener('arcane-aim-change', onAimChange);
    window.addEventListener('arcane-battle-modal-change', onBattleModalChange);
    return () => {
      window.removeEventListener('arcane-aim-change', onAimChange);
      window.removeEventListener('arcane-battle-modal-change', onBattleModalChange);
    };
  }, []);

  // Reset aiming & battle-modal flags if screen/phase changes
  useEffect(() => {
    if (screen !== 'battle') {
      setIsBattleModalOpen(false);
    }
    if (screen !== 'battle' || activeRun?.phase !== 'aiming') {
      setIsActivelyAiming(false);
    }
  }, [screen, activeRun?.phase]);

  // Determine which contextual ghost-hand guide to display right now
  let mode:
    | 'drag_aim'
    | 'bomb_bat'
    | 'sniper_warning'
    | 'skill_pick'
    | 'home_tab_gear'
    | 'gear_merge'
    | null = null;

  if (
    step !== 'completed' &&
    !settingsOpen &&
    !codexOpen &&
    !quickInspectEntryId &&
    !isBattleModalOpen
  ) {
    if (
      screen === 'battle' &&
      activeRun &&
      !activeRun.pendingArcaneEvent &&
      activeRun.mode === 'campaign' &&
      activeRun.chapterId === 1
    ) {
      if (
        activeRun.phase === 'skill_picker' &&
        (step === 'step4_skill_pick' || Object.keys(activeRun.ownedSkills).length === 0)
      ) {
        mode = 'skill_pick';
      } else if (activeRun.phase === 'aiming') {
        if (step === 'step1_drag_aim' && activeRun.wave === 1) {
          mode = 'drag_aim';
        } else if (step === 'step2_bomb_bat' && activeRun.wave === 2) {
          mode = 'bomb_bat';
        } else if (step === 'step3_sniper_warning' && activeRun.wave >= 3) {
          mode = 'sniper_warning';
        }
      }
    } else if (
      screen === 'home' &&
      step === 'step5_gear_upgrade' &&
      (mergeCount > 0 || affordableSlot !== null)
    ) {
      mode =
        activeTab === 'adventure'
          ? 'home_tab_gear'
          : activeTab === 'gear'
            ? 'gear_merge'
            : null;
    }
  }

  // Pixel-accurate measurement of the PixiJS <canvas>, HP bar, and DOM button targets!
  useEffect(() => {
    if (!mode) {
      setDomAnchor(null);
      setCanvasBox(null);
      setSkipSlotTopY(null);
      setHpBarBox(null);
      return;
    }

    const measureAll = () => {
      const rootEl = overlayRef.current;
      if (!rootEl) return;
      const rootRect = rootEl.getBoundingClientRect();

      const skipSlotEl = document.querySelector<HTMLElement>('[data-testid="tutorial-skip-slot"]');
      if (skipSlotEl) {
        const sr = skipSlotEl.getBoundingClientRect();
        if (sr.height > 0) {
          setSkipSlotTopY(sr.top - rootRect.top + 1);
        } else {
          setSkipSlotTopY(null);
        }
      } else {
        setSkipSlotTopY(null);
      }

      // 1. Measure actual PixiJS <canvas> (or host fallback before async Pixi boot)
      const canvasEl =
        document.querySelector<HTMLElement>('[data-testid="battle-canvas-host"] canvas') ??
        document.querySelector<HTMLElement>('[data-testid="battle-canvas-host"]');
      if (canvasEl) {
        const cr = canvasEl.getBoundingClientRect();
        if (cr.width > 0 && cr.height > 0) {
          setCanvasBox({
            left: cr.left - rootRect.left,
            top: cr.top - rootRect.top,
            width: cr.width,
            height: cr.height,
          });
        }
      }

      // 2. Measure actual Player HP bar for Step 3 spotlight ring
      const hpEl = document.querySelector<HTMLElement>('[data-testid="battle-hp-bar"]');
      if (hpEl) {
        const hr = hpEl.getBoundingClientRect();
        if (hr.width > 0 && hr.height > 0) {
          setHpBarBox({
            left: hr.left - rootRect.left,
            top: hr.top - rootRect.top,
            width: hr.width,
            height: hr.height,
          });
        }
      }

      // 3. Measure DOM button targets for Steps 4 & 5
      if (
        mode === 'skill_pick' ||
        mode === 'home_tab_gear' ||
        mode === 'gear_merge'
      ) {
        const targetSlot = affordableSlot ?? 'staff';
        const selector =
          mode === 'skill_pick'
            ? '[data-testid="skill-card-1"]'
            : mode === 'home_tab_gear'
              ? '[data-testid="tab-gear"]'
              : mergeCount > 0
                ? '[data-testid="btn-merge-three"]'
                : `[data-testid="eq-slot-${targetSlot}"], [data-testid="gear-slot-${targetSlot}"]`;
        const targetEl = document.querySelector<HTMLElement>(selector);
        if (targetEl) {
          const tr = targetEl.getBoundingClientRect();
          setDomAnchor({
            centerX: tr.left - rootRect.left + tr.width * 0.5,
            topY: tr.top - rootRect.top,
            bottomY: tr.bottom - rootRect.top,
          });
        } else {
          setDomAnchor(null);
        }
      }
    };

    measureAll();
    const t1 = window.setTimeout(measureAll, 120);
    const t2 = window.setTimeout(measureAll, 380);

    let ro: ResizeObserver | null = null;
    const hostEl = document.querySelector<HTMLElement>('[data-testid="battle-canvas-host"]');
    if (typeof ResizeObserver !== 'undefined' && hostEl) {
      ro = new ResizeObserver(measureAll);
      ro.observe(hostEl);
    }
    window.addEventListener('resize', measureAll);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      ro?.disconnect();
      window.removeEventListener('resize', measureAll);
    };
  }, [mode, mergeCount, affordableSlot, activeTab, activeRun?.wave]);

  if (!mode) {
    return null;
  }

  const handleCloseHintsOnly = () => {
    soundDirector.unlock();
    soundDirector.playButtonUp();
    skipTutorial();
  };

  const handleSkipPrologue = () => {
    soundDirector.unlock();
    soundDirector.playVictoryFanfare();
    skipPrologueToChapter2();
  };

  // Helper: convert exact BOARD (660x980) coordinates through cropped viewport (608x912) to overlay px!
  const boardToOverlayPx = (bx: number, by: number): { x: number; y: number } => {
    const normX = (bx - VIEW_CROP_X) / VIEW_WIDTH;
    const normY = (by - VIEW_CROP_Y) / VIEW_HEIGHT;
    if (!canvasBox) {
      return {
        x: normX * 412,
        y: 120 + normY * 600,
      };
    }
    return {
      x: canvasBox.left + normX * canvasBox.width,
      y: canvasBox.top + normY * canvasBox.height,
    };
  };

  // Step 2: Bullseye-center on Fire Bat's visual body (feet.y - 46)
  const fireBatPx = (() => {
    const bat = activeRun?.monsters.find((m) => m.kind === 'fire_bat' && m.hp > 0);
    if (!bat) {
      return boardToOverlayPx(
        BOARD.left + 2.5 * BOARD.tileSize,
        BOARD.top + 2.4 * BOARD.tileSize,
      );
    }
    const feet = gridCellFeetPos(bat.col, bat.row, bat.gridW, bat.gridH);
    return boardToOverlayPx(feet.x, feet.y - 46);
  })();

  // Step 3: Bullseye-center on Armed Skeleton Archer's visual body (feet.y - 44)
  const sniperPx = (() => {
    const archer =
      activeRun?.monsters.find((m) => m.isRanged && m.actionCd === 1 && m.hp > 0) ??
      activeRun?.monsters.find((m) => m.isRanged && m.hp > 0);
    if (!archer) {
      return boardToOverlayPx(
        BOARD.left + 4.5 * BOARD.tileSize,
        BOARD.top + 1.4 * BOARD.tileSize,
      );
    }
    const feet = gridCellFeetPos(archer.col, archer.row, archer.gridW, archer.gridH);
    return boardToOverlayPx(feet.x, feet.y - 44);
  })();

  // Unoccupied bottom stone threshold below the Mage's boots inside cropped viewport (y=22..934)
  const safeBannerY = boardToOverlayPx(BOARD.width * 0.5, 902).y;

  // Step 1 exact BOARD coordinates for 2-Bounce Trajectory Preview SVG
  const heroOriginX = activeRun?.heroX ?? BOARD.width * 0.5;
  const heroOriginY = BOARD.heroY - 28;
  const bounce1X = BOARD.right - BOARD.ballRadius;
  const bounce1Y = 448;
  const seg1Dx = Math.max(80, bounce1X - heroOriginX);
  const bounceSlope = Math.abs(bounce1Y - heroOriginY) / seg1Dx;
  const bounce2Y = BOARD.top + BOARD.ballRadius;
  const bounce2X = Math.max(
    BOARD.left + BOARD.ballRadius + 36,
    Math.round(bounce1X - (bounce1Y - bounce2Y) / bounceSlope),
  );
  const seg3StepX = Math.min(112, (bounce2X - (BOARD.left + BOARD.ballRadius)) * 0.58);
  const previewEndX = Math.round(bounce2X - seg3StepX);
  const previewEndY = Math.round(bounce2Y + seg3StepX * bounceSlope);
  const dragHandAnchor = boardToOverlayPx(heroOriginX - 8, heroOriginY - 36);

  const isBattleTutorialStep =
    mode === 'drag_aim' ||
    mode === 'bomb_bat' ||
    mode === 'sniper_warning' ||
    mode === 'skill_pick';

  const isBoardAimTutorialStep =
    mode === 'drag_aim' || mode === 'bomb_bat' || mode === 'sniper_warning';

  const hideWhileAiming = isActivelyAiming && isBoardAimTutorialStep;

  // Dock Skip Bar inside the dedicated 50px reserved slot ABOVE <main>/<canvas> so it never touches
  // row 0 HP bars, Step-1 Ghost-Hand, bounce trajectories, or Step-3 sniper lines!
  const skipBarTopStyle =
    isBoardAimTutorialStep && skipSlotTopY !== null
      ? `${Math.round(skipSlotTopY)}px`
      : isBoardAimTutorialStep && canvasBox
        ? `${Math.max(82, Math.round(canvasBox.top - 52))}px`
        : 'calc(var(--safe-inset-top) + 58px)';

  return (
    <div
      ref={overlayRef}
      data-testid={`tutorial-overlay-${mode}`}
      className="pointer-events-none fixed inset-0 z-40 mx-auto max-w-[480px] overflow-hidden"
    >
      {/* Dual-Choice Humane Skip Controls Docked in Empty Lower Board Margin (>=48px Touch Targets!) */}
      <div
        style={{ top: skipBarTopStyle }}
        className={`absolute right-3.5 left-3.5 z-40 flex items-center justify-end gap-2 transition-opacity duration-150 ${
          hideWhileAiming ? 'pointer-events-none opacity-0' : 'opacity-100'
        }`}
      >
        {isBattleTutorialStep && (
          <button
            type="button"
            data-testid="btn-tutorial-skip-prologue"
            onClick={handleSkipPrologue}
            className="pointer-events-auto flex min-h-[48px] cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-gradient-to-b from-[#ffe45e] via-[#f59e0b] to-[#d97706] px-3.5 py-2 text-xs shadow-[0_4px_0_#78350f,0_6px_16px_rgba(0,0,0,0.65)] ring-2 ring-amber-200/80 transition-transform active:scale-95"
          >
            <NextIcon size={15} />
            <span className="sc-pill-stroke text-white">跳过序章直入第2章</span>
          </button>
        )}

        <button
          type="button"
          data-testid="tutorial-skip-btn"
          onClick={handleCloseHintsOnly}
          className="sc-pill-stroke pointer-events-auto flex min-h-[48px] shrink-0 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-[#161e36f0] px-3.5 py-2 text-xs text-slate-100 shadow-[0_4px_0_#0b0e1c] transition-transform active:scale-95"
        >
          {isBattleTutorialStep ? '仅关闭提示 ✕' : '跳过指引 ✕'}
        </button>
      </div>

      {/* Auto-fading wrapper while player is actively dragging their live aim line! */}
      <div
        className={`absolute inset-0 transition-opacity duration-150 ${
          hideWhileAiming ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {/* STEP 1: Wave 1 Exact BOARD-Aligned >=14px Drag & 2-Bounce Trajectory Preview Demo */}
        {mode === 'drag_aim' && (
          <>
            {canvasBox && (
              <svg
                viewBox={`${VIEW_CROP_X} ${VIEW_CROP_Y} ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
                style={{
                  left: `${canvasBox.left}px`,
                  top: `${canvasBox.top}px`,
                  width: `${canvasBox.width}px`,
                  height: `${canvasBox.height}px`,
                }}
                className="absolute overflow-visible drop-shadow-[0_0_10px_rgba(96,225,255,0.85)]"
              >
                <defs>
                  <linearGradient id="tutBounceGrad" x1="0" y1="1" x2="1" y2="0">
                    <stop offset="0%" stopColor="#fde047" />
                    <stop offset="55%" stopColor="#38bdf8" />
                    <stop offset="100%" stopColor="#a5f3fc" stopOpacity="0.45" />
                  </linearGradient>
                </defs>
                <circle
                  cx={heroOriginX}
                  cy={heroOriginY}
                  r="42"
                  fill="rgba(56,189,248,0.14)"
                  stroke="#7dd3fc"
                  strokeWidth="4"
                  strokeDasharray="10 8"
                />
                <polyline
                  points={`${heroOriginX},${heroOriginY} ${bounce1X},${bounce1Y} ${bounce2X},${bounce2Y} ${previewEndX},${previewEndY}`}
                  fill="none"
                  stroke="url(#tutBounceGrad)"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray="16 16"
                />
                <circle cx={bounce1X} cy={bounce1Y} r="11" fill="#fde047" />
                <circle cx={bounce2X} cy={bounce2Y} r="10" fill="#38bdf8" stroke="#fde047" strokeWidth="3" />
              </svg>
            )}

            <div
              style={{
                left: `${dragHandAnchor.x}px`,
                top: `${dragHandAnchor.y}px`,
              }}
              className="animate-ghost-drag absolute flex flex-col items-center"
            >
              <span className="sc-emoji text-5xl">👆</span>
            </div>

            <div
              style={{ top: `${safeBannerY}px` }}
              className="absolute left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border-[2.5px] border-[#120c22] bg-gradient-to-b from-[#ffcf33] to-[#ea8c00] px-3.5 py-1.5 text-xs shadow-[0_4px_0_#7c4200,0_8px_20px_rgba(0,0,0,0.65)]"
            >
              <span className="sc-pill-stroke text-white">
                按住拖拽拉出反弹瞄准线，下滑取消
              </span>
            </div>
          </>
        )}

        {/* STEP 2: Wave 2 Fire Bat Bomb Barrel Pixel-Centered Target Reticle (Drag-to-Aim, never Tap!) */}
        {mode === 'bomb_bat' && (
          <>
            <div
              style={{ left: `${fireBatPx.x}px`, top: `${fireBatPx.y}px` }}
              className="absolute -translate-x-1/2 -translate-y-1/2"
            >
              <div className="animate-reticle flex h-20 w-20 items-center justify-center rounded-full border-[3.5px] border-dashed border-amber-300 bg-orange-500/18 shadow-[0_0_24px_rgba(251,146,60,0.88)]" />
            </div>

            <div
              style={{ top: `${safeBannerY}px` }}
              className="absolute left-1/2 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border-[2.5px] border-[#120c22] bg-gradient-to-b from-[#ff7847] to-[#d93814] px-3.5 py-1.5 text-xs shadow-[0_4px_0_#6e1705,0_8px_20px_rgba(0,0,0,0.68)]"
            >
              <span className="sc-emoji text-sm">💥</span>
              <span className="sc-pill-stroke text-white">
                拖拽拉线瞄准火蝠，殉爆炸翻周围怪群！
              </span>
            </div>
          </>
        )}

        {/* STEP 3: Wave 3 Red-Laser Sniper Pixel-Centered Reticle & Measured HP Bar Spotlight */}
        {mode === 'sniper_warning' && (
          <>
            <div
              style={{ left: `${sniperPx.x}px`, top: `${sniperPx.y}px` }}
              className="absolute -translate-x-1/2 -translate-y-1/2"
            >
              <div className="animate-reticle flex h-20 w-20 items-center justify-center rounded-full border-[3.5px] border-rose-400 bg-rose-500/22 shadow-[0_0_26px_rgba(244,63,94,0.92)]" />
            </div>

            <div
              style={{ top: `${safeBannerY}px` }}
              className="absolute left-1/2 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border-[2.5px] border-[#120c22] bg-gradient-to-b from-[#ff5969] to-[#c8192e] px-3.5 py-1.5 text-xs shadow-[0_4px_0_#6b0714,0_8px_20px_rgba(0,0,0,0.72)]"
            >
              <span className="sc-emoji text-sm">🎯</span>
              <span className="sc-pill-stroke text-white">
                拖拽拉线瞄准红线射手！优先消灭防冷箭
              </span>
            </div>

            {hpBarBox && (
              <div
                style={{
                  left: `${hpBarBox.left - 2}px`,
                  top: `${hpBarBox.top - 2}px`,
                  width: `${hpBarBox.width + 4}px`,
                  height: `${hpBarBox.height + 4}px`,
                }}
                className="animate-lethal-bar absolute rounded-2xl border-2 border-amber-300/95"
              />
            )}
          </>
        )}

        {/* STEP 4: First Skill Picker — Gentle Bouncing Hand Below Middle Card */}
        {mode === 'skill_pick' && (
          <div
            style={
              domAnchor
                ? { left: `${domAnchor.centerX}px`, top: `${domAnchor.bottomY + 8}px` }
                : { left: '50%', top: '67%' }
            }
            className="absolute flex -translate-x-1/2 flex-col items-center gap-1"
          >
            <div className="animate-ghost-tap">
              <span className="sc-emoji text-5xl">👆</span>
            </div>
            <div className="sc-pill-stroke whitespace-nowrap rounded-full border-[2.5px] border-[#120c22] bg-gradient-to-b from-[#3be268] to-[#139c38] px-4 py-1.5 text-sm text-white shadow-[0_4px_0_#07541c]">
              点选一张魔球升级卡
            </div>
          </div>
        )}

        {/* STEP 5A: Home Lobby -> Point to [🎒 装备] Left Tab */}
        {mode === 'home_tab_gear' && (
          <div
            style={
              domAnchor
                ? {
                    left: `${Math.max(88, domAnchor.centerX)}px`,
                    top: `${domAnchor.topY - 76}px`,
                  }
                : { left: '88px', bottom: 'calc(var(--safe-inset-bottom) + 66px)' }
            }
            className="absolute flex -translate-x-1/2 flex-col items-center gap-1"
          >
            <div className="sc-pill-stroke whitespace-nowrap rounded-full border-[2.5px] border-[#120c22] bg-gradient-to-b from-[#c468ff] to-[#7c22e0] px-3.5 py-1.5 text-xs text-white shadow-[0_4px_0_#430b85]">
              {mergeCount > 0 ? '点此三合一升蓝装！' : '点此强化装备战力！'}
            </div>
            <div className="animate-ghost-tap rotate-180">
              <span className="sc-emoji text-4xl">👆</span>
            </div>
          </div>
        )}

        {/* STEP 5B: Equipment Sheet -> Point to [✨ 一键三合一] CTA or Slot */}
        {mode === 'gear_merge' && (
          <div
            style={
              domAnchor
                ? { left: `${domAnchor.centerX}px`, top: `${domAnchor.bottomY + 6}px` }
                : { left: '26%', top: '49%' }
            }
            className="absolute flex -translate-x-1/2 flex-col items-center gap-1"
          >
            <div className="animate-ghost-tap">
              <span className="sc-emoji text-5xl">👆</span>
            </div>
            <div className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border-[2.5px] border-[#120c22] bg-gradient-to-b from-[#ffcf33] to-[#e68400] px-3.5 py-1.5 text-xs shadow-[0_4px_0_#7a4100]">
              {mergeCount > 0 && <span className="sc-emoji text-xs">✨</span>}
              <span className="sc-pill-stroke text-white">
                {mergeCount > 0
                  ? '一键三合一升阶！'
                  : `点${GEAR_META[affordableSlot ?? 'staff'].name}检视强化！`}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

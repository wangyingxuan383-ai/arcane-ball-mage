// ============================================================================
// 《秘术弹珠法师》PixiJS v8 九层工作室战斗舞台渲染器 (DungeonStageRenderer v6.0)
// 严格落实：
// 1. 9层解耦渲染栈 (背景 -> 地面永久焦痕 -> 四大无字预警+机关AoE层 -> 全局独立阴影 RenderLayer
//    -> Y轴脚底排序木偶层 -> MeshRope彗星拖尾弹道层 -> 加法混合爆裂VFX层
//    -> 预烘焙BitmapFont 120ms聚合跳字池 -> 四段双翼贝塞尔战利品磁吸层)
// 2. 15ms局部 / 60ms全局(100ms不应期保护) / 140ms首领慢镜顿帧 + 二次方创伤震屏 (shake = trauma^2)
// 3. >=14px 拖拽武装零误触状态机 + -32px 偏移准星 + y > BOARD.heroY + 16 宽裕松手取消区
// 4. 60FPS 静置 0Hz HUD 签名同步 + 零分配持久化 Set + >12球/低特效防过曝自适应衰减
// ============================================================================

import {
  Application,
  Assets,
  CanvasSource,
  Container,
  Graphics,
  MeshRope,
  Point,
  RenderLayer,
  Sprite,
  Text,
  Texture,
} from 'pixi.js';
import { soundDirector } from '../audio/SoundDirector';
import {
  type AimAoeHighlightCell,
  type AimLinePreview,
  type AimSecondaryRay,
  type BallKind,
  BOARD,
  type CombatRunState,
  gridCellCenter,
  gridCellFeetPos,
  type MageHeroId,
  type MonsterKind,
  type PetId,
  type SimBall,
  type SimVisualEvent,
  type Vec2,
  type WorldLootDrop,
} from '../core/contracts';
import {
  type BoardPropVisual,
  createBoardPropVisual,
  destroyBoardPropVisual,
  getBoardPropTargetZ,
  paintBoardPropVisual,
  PROP_TRIGGER_COLORS,
  resolvePropTriggerSoundKind,
} from './BoardPropPainter';
import { CombatTextPool, ensureCombatBitmapFonts } from './CombatTextPool';
import {
  CHEST_SPRITE_PATH,
  GroundedPuppet,
  HERO_SPRITE_PATH,
  MAGE_SPRITE_PATHS,
  MAGE_THEME_COLORS,
  MONSTER_SPRITE_PATHS,
  MONSTER_THEME_COLORS,
  PET_SPRITE_PATHS,
} from './GroundedPuppet';
import {
  clamp,
  clamp01,
  Easing,
  getWhiteSilhouetteTexture,
  lerp,
} from './SpringAndTween';

const WALL_TORCH_ANCHORS: readonly (readonly [number, number])[] = [
  [48, 258],
  [48, 438],
  [48, 618],
  [48, 792],
  [612, 258],
  [612, 438],
  [612, 618],
  [612, 792],
  [152, 58],
  [330, 58],
  [508, 58],
];

/** v7.1: minimum gap between throttled HUD syncs (~12Hz). */
const HUD_SYNC_INTERVAL_MS = 80;

export interface StageRendererBridge {
  computeAim: (state: CombatRunState, dir: Vec2) => AimLinePreview;
  onFireAim: (dir: Vec2) => void;
  onFrameStep: (dtSec: number) => void;
  onHudSync: () => void;
  onLootPieceArrived: (
    kind: 'xp_gem' | 'gold_coin' | 'boss_chest' | 'astral_crystal',
  ) => void;
  onAimStateChange?: (isAiming: boolean) => void;
  onInspectBoardEntity?: (entryId: string) => void;
  /** v7.1: the first seconds of the battle averaged a slow frame time (auto low-VFX probe) */
  onSlowFramesDetected?: (avgFrameMs: number) => void;
  /** v7.1: a throw inside the frame loop / renderer init / unrecovered WebGL context loss */
  onFatalError?: (error: unknown, where: 'tick' | 'init' | 'webglcontextlost') => void;
}

const BALL_THEME_COLORS: Record<BallKind, { core: number; glow: number; accent: number }> = {
  normal: { core: 0xffffff, glow: 0x38bdf8, accent: 0x0284c7 },
  fire: { core: 0xfef08a, glow: 0xf97316, accent: 0xef4444 },
  ice: { core: 0xffffff, glow: 0x7dd3fc, accent: 0x0ea5e9 },
  lightning: { core: 0xfef9c3, glow: 0xfacc15, accent: 0x38bdf8 },
  laser_h: { core: 0xffffff, glow: 0xf472b6, accent: 0xc026d3 },
  laser_v: { core: 0xffffff, glow: 0x2dd4bf, accent: 0x0d9488 },
  split: { core: 0xecfdf5, glow: 0x34d399, accent: 0x10b981 },
  drill: { core: 0xfef08a, glow: 0xfbbf24, accent: 0xd97706 },
  blackhole: { core: 0x1e1b4b, glow: 0xa855f7, accent: 0x6366f1 },
  sniper: { core: 0xfff1f2, glow: 0xf43f5e, accent: 0xfbbf24 },
  blizzard: { core: 0xe0f2fe, glow: 0x38bdf8, accent: 0xfacc15 },
  meteor: { core: 0xfef08a, glow: 0xf97316, accent: 0xdc2626 },
  cross_laser: { core: 0xffffff, glow: 0xf472b6, accent: 0x2dd4bf },
  god_lance: { core: 0xfef9c3, glow: 0xfbbf24, accent: 0xef4444 },
  supernova: { core: 0xffffff, glow: 0xa855f7, accent: 0xf97316 },
  frostfire_orb: { core: 0xe0f2fe, glow: 0x38bdf8, accent: 0xf97316 },
  railgun_pulse: { core: 0xffffff, glow: 0x22d3ee, accent: 0xa855f7 },
  magma_drill: { core: 0xfef08a, glow: 0xf97316, accent: 0xdc2626 },
};

const PET_THEME_COLORS: Record<PetId, number> = {
  ice_dragon: 0x38bdf8,
  flame_fox: 0xfb923c,
  thunder_owl: 0xfacc15,
  gold_slime: 0xfde047,
  stone_gargoyle: 0xa8a29e,
  ember_bat: 0xf97316,
  star_slime: 0xa78bfa,
};

// 紧凑舞台镜头视口裁剪（逻辑棋盘保持 660×980 零变更，预留充足顶底边距使棋盘屏占比 >= 80% 且首排头顶徽章零裁切）
export const VIEW_CROP_X = 26;
export const VIEW_CROP_Y = 22;
export const VIEW_WIDTH = BOARD.width - VIEW_CROP_X * 2; // 608 (x = 26..634，左右各留 34px 火把石墙)
export const VIEW_HEIGHT = 912; // y = 22..934 (顶部留 64px 石拱容纳首排首领/宝箱怪徽章，底部留足松手取消胶囊余量)

const TRAIL_POINTS_COUNT = 10;
const HUD_XP_TARGET: Vec2 = { x: 165, y: VIEW_CROP_Y + 10 };
const HUD_GOLD_TARGET: Vec2 = { x: 415, y: VIEW_CROP_Y + 10 };
const HUD_CRYSTAL_TARGET: Vec2 = { x: 475, y: VIEW_CROP_Y + 10 };

interface BallVisualSlot {
  container: Container;
  rope: MeshRope;
  /** Canvas-renderer fallback: pixi's canvas renderer has no mesh pipe, so the trail is drawn here. */
  trailGfx: Graphics | null;
  points: Point[];
  head: Graphics;
  spinRad: number;
  baseRopeAlpha: number;
  lastKind: BallKind | null;
  lastMini: boolean;
  lastDragon: boolean;
  lastFrostEnchant: boolean;
  lastFireEnchant: boolean;
  lastReturning: boolean;
}

interface DyingPuppetEntry {
  puppet: GroundedPuppet;
  x: number;
  y: number;
  isBoss: boolean;
  color: number;
}

interface ScorchDecal {
  graphic: Graphics;
  ageSec: number;
  lifeSec: number;
}

interface SparkBurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: number;
  ageMs: number;
  lifeMs: number;
  isSpike: boolean;
}

interface LaserBeamVfx {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: number;
  ageMs: number;
  lifeMs: number;
}

interface LightningChainVfx {
  chain: Vec2[];
  ageMs: number;
  lifeMs: number;
}

interface ShockwaveRingVfx {
  x: number;
  y: number;
  maxRadius: number;
  color: number;
  ageMs: number;
  lifeMs: number;
  filledFlash: boolean;
}

interface DeathShardParticle {
  graphic: Graphics;
  shadow: Graphics;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  vRot: number;
  ageMs: number;
  lifeMs: number;
}

interface SmokePoofParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  startR: number;
  endR: number;
  color: number;
  ageMs: number;
  lifeMs: number;
}

interface SoulWispVfx {
  startX: number;
  startY: number;
  phase: number;
  color: number;
  ageMs: number;
  lifeMs: number;
}

interface VacuumLootPiece {
  kind: WorldLootDrop['kind'];
  root: Container;
  visual: Container;
  shadow: Graphics;
  stage: 'bounce' | 'pause' | 'vacuum';
  stageElapsedMs: number;
  pauseTotalMs: number;
  startX: number;
  startY: number;
  landX: number;
  landY: number;
  ctrlX: number;
  ctrlY: number;
  targetX: number;
  targetY: number;
  z: number;
  spinSpeed: number;
  shadowDetached: boolean;
}

interface PetSkillBoltVfx {
  petId: PetId;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  color: number;
  ageMs: number;
  lifeMs: number;
}

interface BlinkStreakVfx {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  ageMs: number;
  lifeMs: number;
}

interface PortalWarpStreakVfx {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  ageMs: number;
  lifeMs: number;
}

interface MageUltimateShowcaseVfx {
  mageId: MageHeroId;
  isOvercharged: boolean;
  heroX: number;
  ageMs: number;
  lifeMs: number;
}

interface FloatingBannerCallout {
  container: Container;
  startY: number;
  ageMs: number;
  lifeMs: number;
}

export class DungeonStageRenderer {
  private readonly hostEl: HTMLElement;
  private bridge: StageRendererBridge;
  private state: CombatRunState | null = null;

  private app: Application | null = null;
  private initPromise: Promise<void> | null = null;
  private destroyed = false;
  private resizeObserver: ResizeObserver | null = null;

  // 根震屏容器与 9 大工作室分层
  private readonly cameraShakeRoot = new Container();
  private readonly arenaBackgroundLayer = new Container();
  private readonly floorPermanenceLayer = new Container();
  private readonly groundTelegraphLayer = new Container();
  private readonly groundShadowLayer = new RenderLayer();
  private readonly ySortedWorldLayer = new Container();
  private readonly projectileAndTrailLayer = new Container();
  private readonly impactVfxAdditiveLayer = new Container();
  private readonly floatingCombatTextLayer = new Container();
  private readonly screenVacuumLootLayer = new Container();

  // 第 1 层：地图背景与石砖倒角网格 + 红线底线
  private readonly fallbackBgGraphic = new Graphics();
  private readonly boardBgSprite = new Sprite(Texture.EMPTY);
  private readonly boardGridOverlay = new Graphics();
  private readonly dangerBaselineGlow = new Graphics();
  private currentBgPath = '';

  // 第 3 层：地面危险预警、狙击红白线、瞄准反射虚线、取消区提示
  private readonly telegraphGraphics = new Graphics();
  private readonly aimLineGraphics = new Graphics();
  private readonly cancelZoneContainer = new Container();
  private readonly cancelZoneBg = new Graphics();
  private cancelZoneLabel: Text | null = null;

  // 第 5 层：主角法师、随身魔宠、棋盘互动机关与怪物五层木偶池
  private heroPuppet: GroundedPuppet | null = null;
  private currentMageId: MageHeroId = 'arcane_apprentice';
  private petPuppet: GroundedPuppet | null = null;
  private currentPetId: PetId | null = null;
  private prevHeroRenderedX = BOARD.width * 0.5;
  private heroRunStepAccum = 0;
  private readonly catchBeaconGraphic = new Graphics();
  private readonly boardPropVisuals = new Map<string, BoardPropVisual>();
  private readonly monsterPuppets = new Map<string, GroundedPuppet>();
  private readonly monsterLastKnownKind = new Map<string, MonsterKind>();
  private readonly dyingPuppets: DyingPuppetEntry[] = [];

  // 第 6 层：弹珠与 MeshRope 拖尾对象池 + 敌方投射物画布
  private cometTrailTexture: Texture = Texture.WHITE;
  private cometTrailSlimTexture: Texture = Texture.WHITE;
  private readonly activeBallVisuals = new Map<number, BallVisualSlot>();
  private readonly freeBallVisualPool: BallVisualSlot[] = [];
  private readonly enemyProjectileGraphics = new Graphics();

  // 第 7 层：加法混合受击火花 / 激光 / 闪电链 / 魔宠光弹 / 暗影瞬移残影 / 虫洞折跃 / 冲击波 / 法师流派奥义 / 死亡五层爆散
  private readonly additiveDynamicGraphics = new Graphics();
  private readonly smokeAndWispGraphics = new Graphics();
  private readonly sparkParticles: SparkBurstParticle[] = [];
  private readonly laserBeams: LaserBeamVfx[] = [];
  private readonly lightningChains: LightningChainVfx[] = [];
  private readonly petSkillBolts: PetSkillBoltVfx[] = [];
  private readonly blinkStreaks: BlinkStreakVfx[] = [];
  private readonly portalWarpStreaks: PortalWarpStreakVfx[] = [];
  private readonly mageUltimateVfxList: MageUltimateShowcaseVfx[] = [];
  private readonly shockwaveRings: ShockwaveRingVfx[] = [];
  private readonly deathShards: DeathShardParticle[] = [];
  private readonly smokePoofs: SmokePoofParticle[] = [];
  private readonly soulWisps: SoulWispVfx[] = [];
  private readonly scorchDecals: ScorchDecal[] = [];

  // 第 8 层：预烘焙位图伤害跳字对象池 + 自由中文首领绝技/闪避横幅跳字池
  private readonly combatTextPool = new CombatTextPool(
    this.floatingCombatTextLayer,
    VIEW_CROP_Y + 22,
  );
  private readonly floatingBannerCallouts: FloatingBannerCallout[] = [];

  // 第 9 层：四段式战利品双翼贝塞尔磁吸与抵达星芒
  private readonly activeLootPieces: VacuumLootPiece[] = [];
  private readonly lootStarburstGraphics = new Graphics();

  // 纹理缓存
  private readonly textureCache = new Map<string, Texture>();

  // 视觉偏好设置、低特效防白盲模式与棋盘实体轻点检视回调
  private visualPrefs = {
    showDamageNumbers: true,
    reducedScreenShake: false,
  };
  private lowVfxMode = false;
  private meshRopeSupported = true;
  private inspectCallback: ((entryId: string) => void) | null = null;

  // 零分配持久化每帧临时集合（杜绝 60FPS new Set() GC 抖动）
  private readonly scratchAlivePropIds = new Set<string>();
  private readonly scratchAliveBallIds = new Set<number>();
  private readonly scratchSeenMonsterIds = new Set<string>();
  private readonly scratchAoeKeys = new Set<number>();
  private readonly scratchStarMirrorRows = new Set<number>();
  private readonly scratchGravityCenters = new Set<number>();

  // 瞄准指针交互与“轻点检视 / 拖拽 >= 14px 武装瞄准”零误触分流状态机
  private isDraggingAim = false;
  private aimArmedByDrag = false;
  private activePointerId: number | null = null;
  private isAimInCancelZone = false;
  private currentAimDir: Vec2 = { x: 0, y: -1 };
  private currentAimPreview: AimLinePreview | null = null;
  private pointerDownScreenX = 0;
  private pointerDownScreenY = 0;
  private pointerDownBoardPt: Vec2 | null = null;
  private pointerMaxDragCssPx = 0;
  private pointerStartedOnEntityId: string | null = null;
  private inspectOnlyPointerId: number | null = null;

  // 顿帧 (Hit-Stop)、首领击杀慢镜与二次方创伤震屏 (Trauma^2)
  private globalHitStopRemainingMs = 0;
  private hitStopRefractoryMs = 0;
  private bossKillSlowMoElapsedMs = -1;
  private readonly bossKillSlowMoTotalMs = 560;
  private bossClimaxFireworkTimerMs = 0;
  private cameraTrauma = 0;
  private shakeClockSec = 0;
  private visualClockSec = 0;
  private lastSyncedWave = -1;
  private lastSyncedChapter = -1;
  private lastHudSignature = '';
  private lastHudCriticalSig = '';
  private hudSyncCooldownMs = 0;

  public constructor(
    hostEl: HTMLElement,
    bridge: StageRendererBridge,
    initialState?: CombatRunState | null,
    options?: { lowVfxMode?: boolean },
  ) {
    this.hostEl = hostEl;
    this.bridge = bridge;
    this.lowVfxMode = Boolean(options?.lowVfxMode);
    if (initialState) {
      this.state = initialState;
    }
    this.initPromise = this.bootPixiGuarded();
  }

  public init(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.bootPixiGuarded();
    }
    return this.initPromise;
  }

  private bootPixiGuarded(): Promise<void> {
    return this.bootPixi().catch((err: unknown) => {
      if (this.destroyed) return;
      console.error('[DungeonStageRenderer] init failed', err);
      this.bridge.onFatalError?.(err, 'init');
    });
  }

  private faulted = false;
  private boundCanvas: HTMLCanvasElement | null = null;
  private contextLostRecoveryTimerId: ReturnType<typeof globalThis.setTimeout> | null = null;
  private perfProbe = { frames: 0, totalMs: 0, done: false };

  /** v7.1: average the real frame time over ~3s once the stage is live; report if it is slow. */
  private probeFramePerformance(rawDeltaSec: number): void {
    const probe = this.perfProbe;
    if (probe.done) return;
    const ms = rawDeltaSec * 1000;
    probe.frames += 1;
    if (probe.frames <= 20) return; // skip warm-up (texture uploads, shader compiles)
    probe.totalMs += Math.min(ms, 250);
    if (probe.totalMs >= 3000) {
      probe.done = true;
      const avg = probe.totalMs / (probe.frames - 20);
      if (avg > 22) this.bridge.onSlowFramesDetected?.(avg);
    }
  }

  private onTick(rawDeltaSec: number): void {
    if (this.faulted) return;
    try {
      this.probeFramePerformance(rawDeltaSec);
      if (this.pendingAimPointer) {
        const pt = this.pendingAimPointer;
        this.pendingAimPointer = null;
        if (this.aimArmedByDrag) this.updateAimFromPointer(pt.x, pt.y);
      }
      this.onTickInner(rawDeltaSec);
    } catch (err) {
      // v7.1: Pixi's ticker stops for good after a throw; surface it instead of freezing silently
      this.faulted = true;
      console.error('[DungeonStageRenderer] frame error', err);
      this.bridge.onFatalError?.(err, 'tick');
    }
  }

  public setBridge(bridge: StageRendererBridge): void {
    this.bridge = bridge;
  }

  public setState(state: CombatRunState | null): void {
    const isNewRun = this.state !== state;
    this.state = state;
    this.lastHudSignature = '';

    if (!state) {
      this.resetAimDrag();
      return;
    }

    if (
      isNewRun ||
      state.chapterId !== this.lastSyncedChapter ||
      (state.wave === 1 && this.lastSyncedWave > 1)
    ) {
      this.clearTransientBattleVisuals();
      this.clearFloorPermanence();
      this.prevHeroRenderedX = state.heroX;
      this.lastSyncedChapter = state.chapterId;
    }
    this.lastSyncedWave = state.wave;

    if (state.boardBgPath && state.boardBgPath !== this.currentBgPath) {
      void this.loadBoardBackground(state.boardBgPath);
    }

    const desiredMageId: MageHeroId = state.activeMageId ?? 'arcane_apprentice';
    if (this.heroPuppet && desiredMageId !== this.currentMageId) {
      this.currentMageId = desiredMageId;
      this.syncHeroMageTexture(desiredMageId);
    }
  }

  public bindState(state: CombatRunState | null): void {
    this.setState(state);
  }

  public getState(): CombatRunState | null {
    return this.state;
  }

  public setVisualPreferences(prefs: {
    showDamageNumbers: boolean;
    reducedScreenShake: boolean;
    lowVfxMode?: boolean;
  }): void {
    this.visualPrefs = {
      showDamageNumbers: prefs.showDamageNumbers,
      reducedScreenShake: prefs.reducedScreenShake,
    };
    if (typeof prefs.lowVfxMode === 'boolean') {
      this.lowVfxMode = prefs.lowVfxMode;
    }
  }

  public setLowVfxMode(enabled: boolean): void {
    this.lowVfxMode = Boolean(enabled);
    this.applyFrameCap();
  }

  /** v7.1: 60 FPS cap (120Hz phones used to render twice as often), 30 in low-VFX mode. */
  private applyFrameCap(): void {
    if (this.app) this.app.ticker.maxFPS = this.lowVfxMode ? 30 : 60;
  }

  private renderPaused = false;

  /**
   * v7.1: stop the Pixi ticker while a full-screen battle overlay (pause menu, skill picker,
   * workshop) hides the stage — it used to keep simulating/redrawing at full rate underneath.
   */
  public setRenderPaused(paused: boolean): void {
    this.renderPaused = paused;
    if (!this.app || this.destroyed) return;
    if (paused) {
      this.app.ticker.stop();
    } else if (!this.app.ticker.started) {
      this.app.ticker.start();
    }
  }

  public setInspectCallback(cb: ((entryId: string) => void) | null): void {
    this.inspectCallback = cb;
  }

  public triggerScreenShake(traumaDelta: number): void {
    this.cameraTrauma = clamp01(this.cameraTrauma + traumaDelta);
  }

  public clearFloorPermanence(): void {
    for (const decal of this.scorchDecals) {
      decal.graphic.destroy();
    }
    this.scorchDecals.length = 0;
  }

  public destroy(): void {
    this.destroyed = true;
    this.detachPointerListeners();

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    this.clearTransientBattleVisuals();
    this.clearFloorPermanence();
    this.combatTextPool.destroy();

    // 彻底释放已回收到对象池的 MeshRope 与离屏彗星纹理，杜绝多次进出关卡的 WebGL 显存泄漏
    for (const slot of this.freeBallVisualPool) {
      try {
        if (slot.trailGfx && !slot.rope.destroyed) slot.rope.destroy();
        slot.container.destroy({ children: true });
      } catch {
        // 忽略重复销毁
      }
    }
    this.freeBallVisualPool.length = 0;

    if (this.cometTrailTexture && this.cometTrailTexture !== Texture.WHITE) {
      try {
        this.cometTrailTexture.destroy(true);
      } catch {
        // 忽略重复销毁
      }
      this.cometTrailTexture = Texture.WHITE;
    }
    if (this.cometTrailSlimTexture && this.cometTrailSlimTexture !== Texture.WHITE) {
      try {
        this.cometTrailSlimTexture.destroy(true);
      } catch {
        // 忽略重复销毁
      }
      this.cometTrailSlimTexture = Texture.WHITE;
    }

    if (this.heroPuppet) {
      this.heroPuppet.destroy();
      this.heroPuppet = null;
    }

    if (this.petPuppet) {
      this.petPuppet.destroy();
      this.petPuppet = null;
      this.currentPetId = null;
    }

    if (this.app) {
      const appToDestroy = this.app;
      this.app = null;
      try {
        appToDestroy.destroy(true, { children: true });
      } catch {
        // 安全忽略销毁竞态
      }
    }

    if (!this.cameraShakeRoot.destroyed) {
      try {
        this.cameraShakeRoot.destroy({ children: true });
      } catch {
        // 安全忽略销毁竞态
      }
    }

    if (!this.screenVacuumLootLayer.destroyed) {
      try {
        this.screenVacuumLootLayer.destroy({ children: true });
      } catch {
        // 安全忽略销毁竞态
      }
    }

    this.textureCache.clear();
  }

  // ==========================================================================
  // 初始化 PixiJS v8 舞台与 9 层工作室场景图
  // ==========================================================================

  private async bootPixi(): Promise<void> {
    if (typeof window === 'undefined') return;

    ensureCombatBitmapFonts();

    const app = new Application();
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    await app.init({
      width: VIEW_WIDTH,
      height: VIEW_HEIGHT,
      backgroundAlpha: 1,
      backgroundColor: 0x0d0a1a,
      antialias: !this.lowVfxMode,
      autoDensity: true,
      resolution: dpr,
      powerPreference: 'high-performance',
    });

    if (this.destroyed) {
      app.destroy(true, { children: true });
      return;
    }

    this.app = app;
    // pixi 8.2x falls back to a Canvas2D renderer when neither WebGL nor WebGPU is available
    // (GPU-blocklisted WebViews, headless browsers). It has no mesh pipe: rendering a MeshRope
    // throws `validateRenderable` and blacks out the stage on the first shot.
    this.meshRopeSupported = (app.renderer as { name?: string }).name !== 'canvas';
    this.cometTrailTexture = this.buildCometRibbonTexture(28);
    this.cometTrailSlimTexture = this.buildCometRibbonTexture(13);

    // 配置画布居中自适应与禁滚动触控属性
    const canvas = app.canvas;
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    canvas.style.userSelect = 'none';
    (canvas.style as CSSStyleDeclaration & { webkitUserSelect?: string }).webkitUserSelect =
      'none';

    this.hostEl.style.position = this.hostEl.style.position || 'relative';
    this.hostEl.style.display = 'flex';
    this.hostEl.style.alignItems = 'center';
    this.hostEl.style.justifyContent = 'center';
    this.hostEl.style.overflow = 'hidden';
    this.hostEl.style.touchAction = 'none';
    this.hostEl.appendChild(canvas);

    this.fitCanvasToHost();
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.fitCanvasToHost());
      this.resizeObserver.observe(this.hostEl);
    }

    // 组装以逻辑中心 (330, 490) 为旋转枢轴、偏移 (-VIEW_CROP_X, -VIEW_CROP_Y) 的震屏根节点与 9 层严格顺序
    this.cameraShakeRoot.pivot.set(BOARD.width * 0.5, BOARD.height * 0.5);
    this.cameraShakeRoot.position.set(
      BOARD.width * 0.5 - VIEW_CROP_X,
      BOARD.height * 0.5 - VIEW_CROP_Y,
    );
    this.screenVacuumLootLayer.position.set(-VIEW_CROP_X, -VIEW_CROP_Y);

    this.ySortedWorldLayer.sortableChildren = true;
    this.impactVfxAdditiveLayer.blendMode = 'add';

    // Layer 1..8 挂入震屏世界根容器
    this.cameraShakeRoot.addChild(
      this.arenaBackgroundLayer,
      this.floorPermanenceLayer,
      this.groundTelegraphLayer,
      this.groundShadowLayer,
      this.ySortedWorldLayer,
      this.projectileAndTrailLayer,
      this.impactVfxAdditiveLayer,
      this.floatingCombatTextLayer,
    );

    // Layer 9 (飞向顶部 HUD 槽的四段战利品层) 独立于世界震屏，确保精准钻入胶囊！
    app.stage.addChild(this.cameraShakeRoot, this.screenVacuumLootLayer);

    this.setupLayer1Background();
    this.setupLayer3Telegraphs();
    this.setupLayer6And7Containers();
    this.combatTextPool.prewarm(64);
    this.screenVacuumLootLayer.addChild(this.lootStarburstGraphics);

    // 预加载全部角色/怪物/宝箱高清贴图并创建法师木偶
    await this.preloadCoreSprites();
    if (this.destroyed) return;

    this.ensureHeroPuppet();
    if (this.state?.boardBgPath) {
      void this.loadBoardBackground(this.state.boardBgPath);
    }

    this.attachPointerListeners();
    app.ticker.add((ticker) => {
      this.onTick(ticker.deltaMS / 1000);
    });
    this.applyFrameCap();
    if (this.renderPaused) app.ticker.stop();
  }

  private fitCanvasToHost(): void {
    if (!this.app) return;
    const rect = this.hostEl.getBoundingClientRect();
    const hostW = Math.max(1, rect.width || VIEW_WIDTH);
    const hostH = Math.max(1, rect.height || VIEW_HEIGHT);
    const scale = Math.min(hostW / VIEW_WIDTH, hostH / VIEW_HEIGHT);
    const cssW = Math.round(VIEW_WIDTH * scale);
    const cssH = Math.round(VIEW_HEIGHT * scale);
    // v7.1: render at the pixel density actually shown (CSS size × dpr) instead of a flat
    // 608×912×dpr backbuffer — on a 390px-wide phone that was ~2.4× the pixels on screen
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const wanted = Math.max(0.75, Math.min(2, (cssW * dpr) / VIEW_WIDTH));
    const nextRes = Math.round(wanted * 20) / 20;
    if (Math.abs(this.app.renderer.resolution - nextRes) >= 0.05) {
      this.app.renderer.resolution = nextRes;
      this.app.renderer.resize(VIEW_WIDTH, VIEW_HEIGHT);
    }
    this.app.canvas.style.width = `${cssW}px`;
    this.app.canvas.style.height = `${cssH}px`;
  }

  private setupLayer1Background(): void {
    this.fallbackBgGraphic
      .rect(0, 0, BOARD.width, BOARD.height)
      .fill({ color: 0x110d20 })
      .rect(
        BOARD.left,
        BOARD.top,
        BOARD.cols * BOARD.tileSize,
        BOARD.rows * BOARD.tileSize,
      )
      .fill({ color: 0x18142c, alpha: 0.75 });

    this.boardBgSprite.width = BOARD.width;
    this.boardBgSprite.height = BOARD.height;
    this.boardBgSprite.visible = false;

    // 6x8 地牢石砖微立体倒角线（精准贴合 60..600, 86..806）
    const g = this.boardGridOverlay;
    g.clear();
    const boardW = BOARD.cols * BOARD.tileSize;
    const boardH = BOARD.rows * BOARD.tileSize;

    for (let r = 0; r < BOARD.rows; r++) {
      for (let c = 0; c < BOARD.cols; c++) {
        const tx = BOARD.left + c * BOARD.tileSize;
        const ty = BOARD.top + r * BOARD.tileSize;
        const isOdd = (r + c) % 2 === 1;
        g.rect(tx + 1, ty + 1, BOARD.tileSize - 2, BOARD.tileSize - 2).fill({
          color: isOdd ? 0xffffff : 0x05030a,
          alpha: r === 7 ? 0.03 : isOdd ? 0.022 : 0.065,
        });
      }
    }

    for (let c = 0; c <= BOARD.cols; c++) {
      const x = BOARD.left + c * BOARD.tileSize;
      g.moveTo(x, BOARD.top)
        .lineTo(x, BOARD.bottom)
        .stroke({ color: 0xffffff, width: 1, alpha: 0.065 });
    }
    for (let r = 0; r <= BOARD.rows; r++) {
      const y = BOARD.top + r * BOARD.tileSize;
      g.moveTo(BOARD.left, y)
        .lineTo(BOARD.right, y)
        .stroke({ color: 0xffffff, width: 1, alpha: r === 6 ? 0.16 : 0.065 });
    }

    g.roundRect(BOARD.left - 2, BOARD.top - 2, boardW + 4, boardH + 4, 6).stroke({
      color: 0x090612,
      width: 3,
      alpha: 0.55,
    });

    this.arenaBackgroundLayer.addChild(
      this.fallbackBgGraphic,
      this.boardBgSprite,
      this.boardGridOverlay,
      this.dangerBaselineGlow,
    );
  }

  private setupLayer3Telegraphs(): void {
    this.cancelZoneBg
      .roundRect(-132, -20, 264, 40, 20)
      .fill({ color: 0x450a14, alpha: 0.94 })
      .stroke({ color: 0xff2d55, width: 2.6 });

    this.cancelZoneLabel = new Text({
      text: '⬇ 松手取消发射',
      style: {
        fontFamily: '"PingFang SC", "Microsoft YaHei", sans-serif',
        fontSize: 19,
        fontWeight: '900',
        fill: '#ffd7de',
        stroke: { color: '#1b0409', width: 4 },
      },
    });
    this.cancelZoneLabel.anchor.set(0.5, 0.5);

    this.cancelZoneContainer.addChild(this.cancelZoneBg, this.cancelZoneLabel);
    this.cancelZoneContainer.position.set(BOARD.width * 0.5, 898);
    this.cancelZoneContainer.visible = false;

    this.groundTelegraphLayer.addChild(
      this.telegraphGraphics,
      this.catchBeaconGraphic,
      this.aimLineGraphics,
      this.cancelZoneContainer,
    );
  }

  private setupLayer6And7Containers(): void {
    this.projectileAndTrailLayer.addChild(
      this.enemyProjectileGraphics,
      this.smokeAndWispGraphics,
    );
    this.impactVfxAdditiveLayer.addChild(this.additiveDynamicGraphics);
  }

  private async preloadCoreSprites(): Promise<void> {
    if (this.destroyed) return;
    // v7.1: block only on what this battle shows right away (hero, pet, chest, monsters on the
    // board, background); every other sprite streams in afterwards without delaying the first frame
    const st = this.state;
    const paths = new Set<string>([HERO_SPRITE_PATH, CHEST_SPRITE_PATH]);
    if (st?.activeMageId && MAGE_SPRITE_PATHS[st.activeMageId]) {
      paths.add(MAGE_SPRITE_PATHS[st.activeMageId]);
    }
    if (st?.activePetId && PET_SPRITE_PATHS[st.activePetId]) {
      paths.add(PET_SPRITE_PATHS[st.activePetId]);
    }
    for (const m of st?.monsters ?? []) {
      const p = MONSTER_SPRITE_PATHS[m.kind];
      if (p) paths.add(p);
    }
    if (st?.boardBgPath) {
      paths.add(st.boardBgPath);
    }
    const deferred = [
      ...Object.values(MONSTER_SPRITE_PATHS),
      ...Object.values(MAGE_SPRITE_PATHS),
      ...Object.values(PET_SPRITE_PATHS),
    ].filter((p) => !paths.has(p));

    await Promise.all(
      Array.from(paths).map(async (path) => {
        if (this.destroyed) return;
        try {
          const tex = await Assets.load<Texture>(path);
          if (this.destroyed || !tex) return;
          this.textureCache.set(path, tex);
        } catch {
          // 单张资源异常时使用安全白色纹理兜底，绝不阻塞游戏启动
        }
      }),
    );
    void this.streamRemainingSprites(deferred);
  }

  private async streamRemainingSprites(paths: string[]): Promise<void> {
    for (const path of new Set(paths)) {
      if (this.destroyed) return;
      if (this.textureCache.has(path)) continue;
      try {
        const tex = await Assets.load<Texture>(path);
        if (this.destroyed || !tex) return;
        this.textureCache.set(path, tex);
      } catch {
        // ignore: monsters fall back to lazy loading on spawn
      }
    }
  }

  private async loadBoardBackground(bgPath: string): Promise<void> {
    this.currentBgPath = bgPath;
    const cached = this.textureCache.get(bgPath);
    if (cached) {
      this.applyBoardBackgroundTexture(cached);
      return;
    }

    try {
      const tex = await Assets.load<Texture>(bgPath);
      if (this.destroyed || !tex) return;
      this.textureCache.set(bgPath, tex);
      if (this.currentBgPath === bgPath) {
        this.applyBoardBackgroundTexture(tex);
      }
    } catch {
      this.boardBgSprite.visible = false;
    }
  }

  private applyBoardBackgroundTexture(tex: Texture): void {
    this.boardBgSprite.texture = tex;
    this.boardBgSprite.width = BOARD.width;
    this.boardBgSprite.height = BOARD.height;
    this.boardBgSprite.visible = true;
  }

  private syncHeroMageTexture(mageId: MageHeroId): void {
    const spritePath = MAGE_SPRITE_PATHS[mageId] ?? HERO_SPRITE_PATH;
    const cached = this.textureCache.get(spritePath);
    if (cached && this.heroPuppet) {
      this.heroPuppet.setTexture(cached, getWhiteSilhouetteTexture(cached));
      return;
    }
    if (!this.textureCache.has(spritePath)) {
      void Assets.load<Texture>(spritePath)
        .then((loaded) => {
          if (this.destroyed || !loaded) return;
          this.textureCache.set(spritePath, loaded);
          if (this.heroPuppet && this.currentMageId === mageId) {
            this.heroPuppet.setTexture(loaded, getWhiteSilhouetteTexture(loaded));
          }
        })
        .catch(() => {});
    }
  }

  private ensureHeroPuppet(): void {
    const desiredMageId: MageHeroId = this.state?.activeMageId ?? 'arcane_apprentice';
    if (this.heroPuppet) {
      if (this.currentMageId !== desiredMageId) {
        this.currentMageId = desiredMageId;
        this.syncHeroMageTexture(desiredMageId);
      }
      return;
    }
    this.currentMageId = desiredMageId;
    const spritePath = MAGE_SPRITE_PATHS[desiredMageId] ?? HERO_SPRITE_PATH;
    const heroTex = this.textureCache.get(spritePath) ?? Texture.WHITE;
    const startX = this.state?.heroX ?? BOARD.width * 0.5;
    this.prevHeroRenderedX = startX;
    this.heroPuppet = new GroundedPuppet({
      texture: heroTex,
      shadowLayer: this.groundShadowLayer,
      worldX: startX,
      worldY: BOARD.heroY,
      displaySize: 98,
      shadowRadiusX: 28,
      shadowRadiusY: 10,
      isHero: true,
    });
    this.ySortedWorldLayer.addChild(this.heroPuppet.root);
    if (heroTex === Texture.WHITE) {
      this.syncHeroMageTexture(desiredMageId);
    }
  }

  // ==========================================================================
  // 指针拖拽瞄准与“轻点检视、拖拽瞄准”零误触手势 (-32px 拇指避让 + 取消区)
  // ==========================================================================

  private findInspectableEntityAtBoardPoint(
    boardX: number,
    boardY: number,
  ): string | null {
    const state = this.state;
    if (!state) return null;

    // 1. 优先命中场上存活的 MonsterEntity（含 2×2 巨型首领占地，向上留 14px 头顶像素裕度）
    let bestMonsterKind: MonsterKind | null = null;
    let bestDistSq = Number.POSITIVE_INFINITY;
    for (let i = 0; i < state.monsters.length; i++) {
      const m = state.monsters[i];
      if (!m || m.hp <= 0) continue;
      const x0 = BOARD.left + m.col * BOARD.tileSize;
      const x1 = BOARD.left + (m.col + m.gridW) * BOARD.tileSize;
      const y0 = BOARD.top + m.row * BOARD.tileSize - 14;
      const y1 = BOARD.top + (m.row + m.gridH) * BOARD.tileSize;
      if (boardX >= x0 && boardX <= x1 && boardY >= y0 && boardY <= y1) {
        const center = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
        const dx = boardX - center.x;
        const dy = boardY - center.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          bestMonsterKind = m.kind;
        }
      }
    }
    if (bestMonsterKind) {
      return `monster:${bestMonsterKind}`;
    }

    // 2. 命中场上存活的棋盘战术互动机关 BoardPropEntity（portal_in 与 portal_out 各自返回独立图鉴词条）
    for (let i = 0; i < state.props.length; i++) {
      const p = state.props[i];
      if (!p || p.hp <= 0) continue;
      const x0 = BOARD.left + p.col * BOARD.tileSize;
      const x1 = x0 + BOARD.tileSize;
      const y0 = BOARD.top + p.row * BOARD.tileSize;
      const y1 = y0 + BOARD.tileSize;
      if (boardX >= x0 && boardX <= x1 && boardY >= y0 && boardY <= y1) {
        return `prop:${p.kind}`;
      }
    }

    return null;
  }

  private readonly handlePointerDown = (ev: PointerEvent): void => {
    soundDirector.unlock();
    if (!this.state) return;

    const pt = this.clientToBoard(ev.clientX, ev.clientY);
    if (!pt || pt.y < 36) return;

    // 非瞄准阶段（如弹珠飞行途中）也支持轻点快检怪物/机关，绝不干扰弹道
    if (this.state.phase !== 'aiming') {
      if (
        this.state.phase !== 'skill_picker' &&
        this.state.phase !== 'victory_ceremony' &&
        this.state.phase !== 'defeat_screen'
      ) {
        const hitNonAim = this.findInspectableEntityAtBoardPoint(pt.x, pt.y);
        if (hitNonAim) {
          this.inspectOnlyPointerId = ev.pointerId;
          this.pointerDownScreenX = ev.clientX;
          this.pointerDownScreenY = ev.clientY;
          this.pointerDownBoardPt = pt;
          this.pointerMaxDragCssPx = 0;
          this.pointerStartedOnEntityId = hitNonAim;
        }
      }
      return;
    }

    if (this.isDraggingAim) return;

    const hitEntity = this.findInspectableEntityAtBoardPoint(pt.x, pt.y);

    // 零误触状态机：原地按下绝不武装发射！仅当拖拽位移 >= 14 CSS px 才唤醒瞄准线
    this.isDraggingAim = true;
    this.aimArmedByDrag = false;
    this.activePointerId = ev.pointerId;
    this.inspectOnlyPointerId = null;
    this.pointerDownScreenX = ev.clientX;
    this.pointerDownScreenY = ev.clientY;
    this.pointerDownBoardPt = pt;
    this.pointerMaxDragCssPx = 0;
    this.pointerStartedOnEntityId = hitEntity;
    this.currentAimPreview = null;
    this.isAimInCancelZone = false;
    this.cancelZoneContainer.visible = false;
  };

  private readonly handlePointerMove = (ev: PointerEvent): void => {
    if (
      this.inspectOnlyPointerId !== null &&
      ev.pointerId === this.inspectOnlyPointerId
    ) {
      const disp = Math.hypot(
        ev.clientX - this.pointerDownScreenX,
        ev.clientY - this.pointerDownScreenY,
      );
      if (disp > this.pointerMaxDragCssPx) {
        this.pointerMaxDragCssPx = disp;
      }
      return;
    }

    if (!this.isDraggingAim) return;
    if (this.activePointerId !== null && ev.pointerId !== this.activePointerId) return;
    if (!this.state || this.state.phase !== 'aiming') {
      this.resetAimDrag();
      return;
    }

    const dispCss = Math.hypot(
      ev.clientX - this.pointerDownScreenX,
      ev.clientY - this.pointerDownScreenY,
    );
    if (dispCss > this.pointerMaxDragCssPx) {
      this.pointerMaxDragCssPx = dispCss;
    }

    if (!this.aimArmedByDrag) {
      if (dispCss < 14) {
        return;
      }
      this.aimArmedByDrag = true;
      this.bridge.onAimStateChange?.(true);
    }

    // v7.1: coalesce pointer moves (120–240Hz touch panels) into one aim solve per frame; the
    // release handler still solves synchronously so the fired direction is exact
    this.pendingAimPointer = { x: ev.clientX, y: ev.clientY };
  };

  private pendingAimPointer: { x: number; y: number } | null = null;

  private readonly handlePointerUp = (ev: PointerEvent): void => {
    const inspectHandler =
      this.inspectCallback ?? this.bridge.onInspectBoardEntity ?? null;

    if (
      this.inspectOnlyPointerId !== null &&
      ev.pointerId === this.inspectOnlyPointerId
    ) {
      const totalDisp = Math.max(
        this.pointerMaxDragCssPx,
        Math.hypot(
          ev.clientX - this.pointerDownScreenX,
          ev.clientY - this.pointerDownScreenY,
        ),
      );
      const releasePt =
        this.clientToBoard(ev.clientX, ev.clientY) ?? this.pointerDownBoardPt;
      const hitEntity =
        (releasePt
          ? this.findInspectableEntityAtBoardPoint(releasePt.x, releasePt.y)
          : null) ?? this.pointerStartedOnEntityId;
      this.inspectOnlyPointerId = null;
      this.pointerStartedOnEntityId = null;
      this.pointerDownBoardPt = null;
      if (totalDisp < 14 && hitEntity && inspectHandler) {
        inspectHandler(hitEntity);
      }
      return;
    }

    if (!this.isDraggingAim) return;
    if (this.activePointerId !== null && ev.pointerId !== this.activePointerId) return;

    const totalDispCss = Math.max(
      this.pointerMaxDragCssPx,
      Math.hypot(
        ev.clientX - this.pointerDownScreenX,
        ev.clientY - this.pointerDownScreenY,
      ),
    );

    if (
      !this.aimArmedByDrag &&
      totalDispCss >= 14 &&
      this.state &&
      this.state.phase === 'aiming'
    ) {
      this.aimArmedByDrag = true;
      this.bridge.onAimStateChange?.(true);
      this.updateAimFromPointer(ev.clientX, ev.clientY);
    }

    // 未达到 14px 拖拽武装阈值（轻点空格、轻点怪物/机关、或原地长按）：绝不误射！
    if (!this.aimArmedByDrag) {
      const releasePt =
        this.clientToBoard(ev.clientX, ev.clientY) ?? this.pointerDownBoardPt;
      const hitEntity =
        (releasePt
          ? this.findInspectableEntityAtBoardPoint(releasePt.x, releasePt.y)
          : null) ?? this.pointerStartedOnEntityId;
      this.resetAimDrag();
      if (hitEntity && inspectHandler) {
        inspectHandler(hitEntity);
      }
      return;
    }

    if (this.state && this.state.phase === 'aiming') {
      this.updateAimFromPointer(ev.clientX, ev.clientY);
    }

    const shouldFire =
      Boolean(this.state && this.state.phase === 'aiming') &&
      this.aimArmedByDrag &&
      !this.isAimInCancelZone &&
      this.currentAimPreview !== null;
    const fireDir: Vec2 = { x: this.currentAimDir.x, y: this.currentAimDir.y };

    this.resetAimDrag();

    if (shouldFire) {
      this.bridge.onFireAim(fireDir);
      this.lastHudSignature = '';
      this.bridge.onHudSync();
    }
  };

  private readonly handlePointerCancel = (ev: PointerEvent): void => {
    if (
      this.inspectOnlyPointerId !== null &&
      ev.pointerId === this.inspectOnlyPointerId
    ) {
      this.inspectOnlyPointerId = null;
      if (!this.isDraggingAim) {
        this.pointerStartedOnEntityId = null;
        this.pointerDownBoardPt = null;
      }
      return;
    }

    if (this.activePointerId === null || ev.pointerId === this.activePointerId) {
      this.resetAimDrag();
    }
  };

  private readonly handleWebglContextLost = (ev: Event): void => {
    ev.preventDefault();
    if (this.destroyed || this.faulted) return;
    if (this.app?.ticker.started) {
      this.app.ticker.stop();
    }
    if (this.contextLostRecoveryTimerId !== null) {
      globalThis.clearTimeout(this.contextLostRecoveryTimerId);
    }
    this.contextLostRecoveryTimerId = globalThis.setTimeout(() => {
      this.contextLostRecoveryTimerId = null;
      if (this.destroyed || this.faulted) return;
      this.faulted = true;
      this.bridge.onFatalError?.(
        new Error('WebGL 渲染上下文丢失且未能自动恢复'),
        'webglcontextlost',
      );
    }, 2500);
  };

  private readonly handleWebglContextRestored = (): void => {
    if (this.contextLostRecoveryTimerId !== null) {
      globalThis.clearTimeout(this.contextLostRecoveryTimerId);
      this.contextLostRecoveryTimerId = null;
    }
    if (!this.destroyed && !this.faulted && !this.renderPaused && this.app && !this.app.ticker.started) {
      this.app.ticker.start();
    }
  };

  private attachPointerListeners(): void {
    if (!this.app) return;
    const canvas = this.app.canvas;
    this.boundCanvas = canvas;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('webglcontextlost', this.handleWebglContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleWebglContextRestored);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
  }

  private detachPointerListeners(): void {
    if (this.contextLostRecoveryTimerId !== null) {
      globalThis.clearTimeout(this.contextLostRecoveryTimerId);
      this.contextLostRecoveryTimerId = null;
    }
    const canvas = this.boundCanvas ?? this.app?.canvas ?? null;
    this.boundCanvas = null;
    if (canvas) {
      canvas.removeEventListener('pointerdown', this.handlePointerDown);
      canvas.removeEventListener('webglcontextlost', this.handleWebglContextLost);
      canvas.removeEventListener('webglcontextrestored', this.handleWebglContextRestored);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointermove', this.handlePointerMove);
      window.removeEventListener('pointerup', this.handlePointerUp);
      window.removeEventListener('pointercancel', this.handlePointerCancel);
    }
  }

  private resetAimDrag(): void {
    this.pendingAimPointer = null;
    const wasAimingNotified = this.isDraggingAim && this.aimArmedByDrag;
    this.isDraggingAim = false;
    this.aimArmedByDrag = false;
    this.activePointerId = null;
    this.isAimInCancelZone = false;
    this.currentAimPreview = null;
    this.pointerDownBoardPt = null;
    this.pointerStartedOnEntityId = null;
    this.cancelZoneContainer.visible = false;
    if (wasAimingNotified) {
      this.bridge.onAimStateChange?.(false);
    }
  }

  private clientToBoard(clientX: number, clientY: number): Vec2 | null {
    if (!this.app) return null;
    const rect = this.app.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    return {
      x: VIEW_CROP_X + ((clientX - rect.left) / rect.width) * VIEW_WIDTH,
      y: VIEW_CROP_Y + ((clientY - rect.top) / rect.height) * VIEW_HEIGHT,
    };
  }

  private updateAimFromPointer(clientX: number, clientY: number): void {
    if (!this.state || !this.app) return;
    const rect = this.app.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const boardX = VIEW_CROP_X + ((clientX - rect.left) / rect.width) * VIEW_WIDTH;
    const boardY = VIEW_CROP_Y + ((clientY - rect.top) / rect.height) * VIEW_HEIGHT;

    // 宽裕底部取消发射禁区：boardY > BOARD.heroY + 16 (878，56px 逻辑高度) 或手指滑出画布底边 (clientY >= rect.bottom - 8)
    if (boardY > BOARD.heroY + 16 || clientY >= rect.bottom - 8) {
      this.isAimInCancelZone = true;
      this.currentAimPreview = null;
      this.cancelZoneContainer.visible = true;
      return;
    }

    this.isAimInCancelZone = false;
    this.cancelZoneContainer.visible = false;

    // 瞄准落点向手指上方偏移 -32px，彻底避免拇指遮挡准星！
    const shiftedY = boardY - 32;
    const originX = this.state.heroX;
    const originY = BOARD.heroY - 26;

    let dx = boardX - originX;
    let dy = shiftedY - originY;

    // 限制最低仰角（距水平面 >= 11°），防止近水平无限死循环弹跳
    const minUpwardDy = -Math.max(18, Math.abs(dx) * 0.19);
    if (dy > minUpwardDy) {
      dy = minUpwardDy;
    }
    if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
      dx = 0;
      dy = -1;
    }

    const len = Math.hypot(dx, dy) || 1;
    const rawDir: Vec2 = { x: dx / len, y: dy / len };
    const preview = this.bridge.computeAim(this.state, rawDir);
    this.currentAimPreview = preview;
    this.currentAimDir = preview.aimDir;
  }

  private computeHudSignature(state: CombatRunState): string {
    let monsterSig = state.monsters.length;
    for (let i = 0; i < state.monsters.length; i++) {
      const m = state.monsters[i];
      if (!m) continue;
      monsterSig =
        (monsterSig * 31 +
          m.hp +
          m.actionCd * 17 +
          m.row * 43 +
          m.frozenTurns * 89 +
          Math.floor(m.breakGauge ?? 0) * 7 +
          (m.bossStunnedTurns ?? 0) * 59) |
        0;
    }
    return `${state.phase}|${state.wave}|${state.chapterId}|${state.modifierId}|${state.heroHp}|${state.heroMaxHp}|${state.heroShield}|${Math.floor(state.manaCharge)}|${state.combo}|${state.level}|${Math.floor(state.xp)}|${state.balls.length}|${state.ballDeck.length}|${state.chilledBallPenalty}|${state.tacticalStepsLeft ?? 0}|${state.pendingLevelUps}|${state.pendingArcaneEvent?.eventId ?? ''}|${state.goldCollected}|${state.crystalsCollected}|${state.evadeCharges ?? 0}|${state.runRelics.length}|${monsterSig}`;
  }

  // ==========================================================================
  // 主渲染帧循环 (60FPS 物理桥接 + 顿帧控制 + 全 9 层动态更新)
  // ==========================================================================

  private onTickInner(rawDeltaSec: number): void {
    if (this.destroyed || !this.app) return;

    const rawDtSec = clamp(rawDeltaSec, 0.001, 0.05);
    const rawDtMs = rawDtSec * 1000;
    this.shakeClockSec += rawDtSec;

    if (this.hitStopRefractoryMs > 0) {
      this.hitStopRefractoryMs = Math.max(0, this.hitStopRefractoryMs - rawDtMs);
    }

    // 计算全局顿帧与首领慢镜时间缩放
    let timeScale = 1;
    if (this.globalHitStopRemainingMs > 0) {
      this.globalHitStopRemainingMs = Math.max(
        0,
        this.globalHitStopRemainingMs - rawDtMs,
      );
      timeScale = 0;
    } else if (this.bossKillSlowMoElapsedMs >= 0) {
      this.bossKillSlowMoElapsedMs += rawDtMs;
      if (this.bossKillSlowMoElapsedMs <= 140) {
        // 140ms 首领最后一击定格超慢镜
        timeScale = 0.06;
      } else if (this.bossKillSlowMoElapsedMs < this.bossKillSlowMoTotalMs) {
        const p =
          (this.bossKillSlowMoElapsedMs - 140) /
          (this.bossKillSlowMoTotalMs - 140);
        timeScale = lerp(0.08, 1.0, Easing.quadOut(p));
      } else {
        this.bossKillSlowMoElapsedMs = -1;
        timeScale = 1;
      }
    }

    const simDtSec = rawDtSec * timeScale;
    this.visualClockSec += simDtSec > 0 ? simDtSec : rawDtSec * 0.2;

    const state = this.state;
    if (state) {
      if (state.boardBgPath && state.boardBgPath !== this.currentBgPath) {
        void this.loadBoardBackground(state.boardBgPath);
      }

      // 先消费帧间 UI 主动技能可能塞入的事件
      if (state.events.length > 0) {
        this.consumeVisualEvents(state.events, state);
        state.events.length = 0;
      }

      // 步进核心战斗引擎模拟
      if (simDtSec > 0) {
        this.bridge.onFrameStep(simDtSec);
      }

      // 消费本帧产生的全部战斗视觉与音效事件，并仅在 HUD 状态签名变更时触发 React 同步（瞄准静置 0Hz 重绘！）
      const hadEvents = state.events.length > 0;
      if (hadEvents) {
        this.consumeVisualEvents(state.events, state);
      }

      // v7.1: HUD sync is throttled to ~12Hz while numbers tick during a volley (React used to
      // re-render the whole BattleScreen every frame). Phase / wave / picker changes sync at once.
      const nextHudSig = this.computeHudSignature(state);
      if (nextHudSig !== this.lastHudSignature) {
        const critical = `${state.phase}|${state.wave}|${state.pendingLevelUps}|${state.pendingArcaneEvent?.eventId ?? ''}|${state.heroHp <= 0 ? 1 : 0}`;
        this.hudSyncCooldownMs -= rawDtMs;
        if (critical !== this.lastHudCriticalSig || this.hudSyncCooldownMs <= 0) {
          this.lastHudSignature = nextHudSig;
          this.lastHudCriticalSig = critical;
          this.hudSyncCooldownMs = HUD_SYNC_INTERVAL_MS;
          this.bridge.onHudSync();
        }
      } else {
        this.hudSyncCooldownMs -= rawDtMs;
      }

      if (hadEvents) {
        state.events.length = 0;
      }

      if (state.phase !== 'aiming' && this.isDraggingAim) {
        this.resetAimDrag();
      }

      // 关底魔王死亡高潮连环庆典烟花
      if (state.phase === 'boss_death_climax') {
        this.bossClimaxFireworkTimerMs -= rawDtMs;
        if (this.bossClimaxFireworkTimerMs <= 0) {
          this.bossClimaxFireworkTimerMs = 155;
          const fx = BOARD.left + 90 + Math.random() * (BOARD.cols * 90 - 180);
          const fy = BOARD.top + 80 + Math.random() * 340;
          const colors = [0xffd60a, 0x38bdf8, 0xff2d55, 0xa855f7, 0x4ade80];
          const c = colors[Math.floor(Math.random() * colors.length)] ?? 0xffd60a;
          this.spawnShockwaveRing(fx, fy, 92, c, 320, true);
          this.spawnDirectionalSparks(fx, fy, 0, -1, 14, c, Math.PI);
          soundDirector.playExplosion();
        }
      }
    }

    // 逐层更新全舞台动态演出
    this.updateDangerBaselineGlow();
    this.updateFloorPermanence(rawDtSec);
    this.updateGroundTelegraphsAndAim();
    this.updateBoardProps(rawDtSec);
    this.updateWorldPuppets(simDtSec, rawDtSec);
    this.updateBallsAndMeshRopes(simDtSec);
    this.updateEnemyProjectiles();
    this.updateAdditiveAndDeathVfx(simDtSec > 0 ? simDtSec : rawDtSec * 0.25, rawDtSec);
    this.combatTextPool.update(rawDtSec);
    this.updateFloatingBannerCallouts(rawDtSec);
    this.updateScreenVacuumLoot(rawDtSec);
    this.updateCameraTraumaShake(rawDtSec);
  }

  // ==========================================================================
  // 战斗事件流分发 (顿帧、纯白受击闪光、五声音阶、五层爆散、战利品喷泉)
  // ==========================================================================

  private consumeVisualEvents(events: SimVisualEvent[], state: CombatRunState): void {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev) continue;

      switch (ev.type) {
        case 'mage_cast_ball': {
          soundDirector.playBallCast();
          if (this.heroPuppet) {
            const tx = ev.x + Math.cos(ev.aimAngle) * 80;
            const ty = ev.y + Math.sin(ev.aimAngle) * 80;
            this.heroPuppet.triggerAttackLunge(tx, ty);
          }
          const col = BALL_THEME_COLORS[ev.kind].glow;
          this.spawnDirectionalSparks(
            ev.x,
            ev.y,
            Math.cos(ev.aimAngle),
            Math.sin(ev.aimAngle),
            5,
            col,
            0.55,
          );
          break;
        }

        case 'wall_bounce': {
          this.spawnDirectionalSparks(ev.x, ev.y, ev.nx, ev.ny, 5, 0x7dd3fc, 0.75);
          this.triggerScreenShake(0.025);
          break;
        }

        case 'prop_triggered': {
          const soundKind = resolvePropTriggerSoundKind(ev.kind);
          soundDirector.playPropTrigger(soundKind);
          if (ev.kind === 'ice_wall') {
            soundDirector.playFreeze();
          } else if (ev.kind === 'star_mirror' || ev.kind === 'tesla_coil') {
            soundDirector.playLaser();
          }

          const propVis = this.boardPropVisuals.get(ev.propId);
          if (propVis) {
            propVis.hitPulseMs = 180;
          }

          const propColor = PROP_TRIGGER_COLORS[ev.kind] ?? 0x38bdf8;
          const isKeg = ev.kind === 'powder_keg';
          const isSolidRock = ev.kind === 'stone_pillar' || ev.kind === 'spike_grate';
          this.spawnShockwaveRing(
            ev.x,
            ev.y,
            isKeg ? 96 : ev.kind === 'sand_vortex' || ev.kind === 'tide_geyser' ? 76 : 58,
            propColor,
            isKeg ? 260 : 215,
            !isSolidRock,
          );
          this.spawnDirectionalSparks(
            ev.x,
            ev.y,
            0,
            -1,
            isKeg ? 18 : 12,
            propColor,
            Math.PI,
          );
          if (ev.kind === 'heal_crystal' && state.phase !== 'enemy_march') {
            this.spawnCombatText(ev.x, ev.y - 34, '💚圣泉!', 'CombatHealFont', 0.92, true);
          }
          if (isKeg) {
            this.stampFloorScorch(ev.x, ev.y, 64, 0xf97316);
            this.spawnSmokeRing(ev.x, ev.y, 6, 36, 0x33273d);
            this.triggerScreenShake(0.26);
          } else {
            this.triggerScreenShake(0.06);
          }
          break;
        }

        case 'portal_teleported': {
          soundDirector.playPropTrigger('clone_gate');
          this.spawnShockwaveRing(ev.fromX, ev.fromY, 52, 0x38bdf8, 220, true);
          this.spawnShockwaveRing(ev.toX, ev.toY, 64, 0xfacc15, 250, true);
          this.spawnDirectionalSparks(ev.toX, ev.toY, 0, 1, 14, 0xc084fc, Math.PI * 0.7);
          this.portalWarpStreaks.push({
            fromX: ev.fromX,
            fromY: ev.fromY,
            toX: ev.toX,
            toY: ev.toY,
            ageMs: 0,
            lifeMs: 240,
          });
          this.spawnCombatText(ev.toX, ev.toY - 24, '虫洞折跃!', 'CombatArcaneFont', 0.88, true);
          this.triggerScreenShake(0.08);
          break;
        }

        case 'pet_cast_skill': {
          soundDirector.playPetCast();
          if (this.petPuppet) {
            this.petPuppet.triggerAttackLunge(ev.targetX, ev.targetY);
          }
          const petColor = PET_THEME_COLORS[ev.petId] ?? 0x38bdf8;
          this.petSkillBolts.push({
            petId: ev.petId,
            startX: ev.startX,
            startY: ev.startY,
            targetX: ev.targetX,
            targetY: ev.targetY,
            color: petColor,
            ageMs: 0,
            lifeMs: 260,
          });
          if (ev.petId === 'thunder_owl') {
            this.lightningChains.push({
              chain: [
                { x: ev.startX, y: ev.startY },
                { x: ev.targetX, y: ev.targetY },
              ],
              ageMs: 0,
              lifeMs: 220,
            });
          }
          this.spawnDirectionalSparks(
            ev.startX,
            ev.startY,
            ev.targetX - ev.startX,
            ev.targetY - ev.startY,
            8,
            petColor,
            0.7,
          );
          this.spawnShockwaveRing(ev.targetX, ev.targetY, 58, petColor, 240, true);
          this.spawnDirectionalSparks(ev.targetX, ev.targetY, 0, -1, 12, petColor, Math.PI);
          this.triggerScreenShake(0.12);
          break;
        }

        case 'monster_blinked': {
          soundDirector.playLaser();
          this.spawnSmokeRing(ev.fromX, ev.fromY - 24, 7, 26, 0xa855f7);
          this.spawnSmokeRing(ev.toX, ev.toY - 24, 7, 26, 0x7e22ce);
          this.spawnShockwaveRing(ev.fromX, ev.fromY - 24, 44, 0xc084fc, 190, true);
          this.spawnShockwaveRing(ev.toX, ev.toY - 24, 46, 0xa855f7, 210, false);
          this.spawnDirectionalSparks(
            ev.fromX,
            ev.fromY - 24,
            ev.toX - ev.fromX,
            ev.toY - ev.fromY,
            10,
            0xd8b4fe,
            0.85,
          );
          this.blinkStreaks.push({
            fromX: ev.fromX,
            fromY: ev.fromY - 26,
            toX: ev.toX,
            toY: ev.toY - 26,
            ageMs: 0,
            lifeMs: 195,
          });

          const blinkedPuppet = this.monsterPuppets.get(ev.monsterId);
          if (blinkedPuppet) {
            const blinkedMonster = state.monsters.find((m) => m.id === ev.monsterId);
            const destFeet = blinkedMonster
              ? gridCellFeetPos(
                  blinkedMonster.col,
                  blinkedMonster.row,
                  blinkedMonster.gridW,
                  blinkedMonster.gridH,
                )
              : { x: ev.toX, y: ev.toY };
            blinkedPuppet.startHopTo(destFeet.x, destFeet.y, 90, 6);
          }
          this.triggerScreenShake(0.08);
          break;
        }

        case 'monster_damaged': {
          const isHeavy = ev.hitStopTier !== 'light' || ev.isCrit || ev.isFlankCrit;
          soundDirector.playHitCombo(ev.combo, isHeavy, ev.isShieldBlocked);

          const puppet = this.monsterPuppets.get(ev.monsterId);
          if (puppet) {
            puppet.triggerHit(ev.dirX, ev.dirY, isHeavy, ev.isShieldBlocked);
          }

          // 分级顿帧：15ms 局部震颤 / 60ms 全局定格(100ms不应期) / 140ms 首领终结慢镜
          if (ev.hitStopTier === 'boss_kill') {
            this.globalHitStopRemainingMs = 70;
            this.bossKillSlowMoElapsedMs = 0;
            this.triggerScreenShake(0.72);
          } else if (ev.hitStopTier === 'heavy') {
            if (this.hitStopRefractoryMs <= 0) {
              this.globalHitStopRemainingMs = 60;
              this.hitStopRefractoryMs = 160; // 60ms 顿帧 + 100ms 冷却防连锁
            }
            this.triggerScreenShake(0.26);
          } else {
            this.triggerScreenShake(0.04);
          }

          // 沿弹道穿出方向喷射 3 层尖刺火花束
          const sparkColor = ev.isShieldBlocked
            ? 0x93c5fd
            : ev.isCrit || ev.isFlankCrit
              ? 0xffd60a
              : 0xffffff;
          this.spawnDirectionalSparks(
            ev.x,
            ev.y,
            ev.dirX,
            ev.dirY,
            isHeavy ? 12 : 7,
            sparkColor,
            0.62,
          );
          if (isHeavy) {
            this.spawnShockwaveRing(ev.x, ev.y, 44, sparkColor, 175, false);
          }

          // 同怪 120ms 窗口伤害累加跳字 + 首领血条高度防遮挡保护
          const hitMonster = state.monsters.find((m) => m.id === ev.monsterId);
          const bossHpSafeCeilingY =
            hitMonster && hitMonster.gridW === 2
              ? gridCellFeetPos(hitMonster.col, hitMonster.row, 2, 2).y - 132
              : undefined;
          this.combatTextPool.spawnDamageNumber({
            x: ev.x,
            y: ev.y - 16,
            damage: ev.damage,
            isCrit: ev.isCrit || ev.isFlankCrit,
            isShieldBlocked: ev.isShieldBlocked,
            showDamageNumbers: this.visualPrefs.showDamageNumbers,
            batchKey: ev.monsterId,
            isCrimsonCrit: ev.hitStopTier === 'boss_kill',
            minCeilingY: bossHpSafeCeilingY,
          });

          if (ev.isFlankCrit) {
            this.spawnCombatText(ev.x, ev.y - 52, 'FLANK!', 'CombatCritFont', 0.9, true);
          } else if (ev.isShieldBlocked) {
            this.spawnCombatText(ev.x, ev.y - 48, 'BLOCK', 'CombatBlockedFont', 0.88, true);
          } else if (ev.isStoneReduced) {
            this.spawnCombatText(ev.x, ev.y - 48, '石化', 'CombatBlockedFont', 0.88, true);
          }
          if (ev.isSchoolCounter) {
            this.spawnCombatText(
              ev.x + 20,
              ev.y - (ev.isFlankCrit ? 74 : 52),
              '克制!',
              'CombatCritFont',
              0.86,
              true,
            );
          } else if (ev.isBreakBonus) {
            this.spawnCombatText(
              ev.x - 18,
              ev.y - (ev.isFlankCrit ? 74 : 52),
              '破防!',
              'CombatCritFont',
              0.86,
              true,
            );
          }
          break;
        }

        case 'vfx_laser': {
          soundDirector.playLaser();
          this.laserBeams.push({
            x1: ev.x1,
            y1: ev.y1,
            x2: ev.x2,
            y2: ev.y2,
            color: ev.isHorizontal ? 0xf472b6 : 0x2dd4bf,
            ageMs: 0,
            lifeMs: 210,
          });
          this.triggerScreenShake(0.14);
          break;
        }

        case 'vfx_lightning': {
          soundDirector.playLaser();
          if (ev.chain.length >= 2) {
            this.lightningChains.push({
              chain: ev.chain.map((p) => ({ x: p.x, y: p.y })),
              ageMs: 0,
              lifeMs: 220,
            });
            for (const pt of ev.chain) {
              this.spawnShockwaveRing(pt.x, pt.y, 32, 0xfacc15, 160, false);
            }
          }
          this.triggerScreenShake(0.12);
          break;
        }

        case 'vfx_explosion': {
          soundDirector.playExplosion();
          this.stampFloorScorch(ev.x, ev.y, ev.radius * 0.72, ev.color);
          this.spawnShockwaveRing(ev.x, ev.y, ev.radius, ev.color, 290, true);
          this.spawnShockwaveRing(ev.x, ev.y, ev.radius * 0.68, 0xfef08a, 210, false);
          this.spawnDirectionalSparks(ev.x, ev.y, 0, -1, 18, ev.color, Math.PI);
          this.spawnSmokeRing(ev.x, ev.y, 6, ev.radius * 0.45, 0x33273d);
          this.triggerScreenShake(0.38);
          break;
        }

        case 'monster_frozen': {
          soundDirector.playFreeze();
          this.spawnShockwaveRing(ev.x, ev.y, 46, 0x7dd3fc, 240, true);
          this.spawnDirectionalSparks(ev.x, ev.y, 0, -1, 10, 0xe0f2fe, Math.PI);
          break;
        }

        case 'monster_died': {
          const puppet = this.monsterPuppets.get(ev.monsterId);
          const kind = this.monsterLastKnownKind.get(ev.monsterId);
          this.monsterLastKnownKind.delete(ev.monsterId);
          const themeColor =
            ev.color || (kind ? MONSTER_THEME_COLORS[kind] : 0x60a5fa);

          if (puppet) {
            this.monsterPuppets.delete(ev.monsterId);
            puppet.startDeathSwell();
            this.dyingPuppets.push({
              puppet,
              x: ev.x,
              y: ev.y,
              isBoss: ev.isBoss,
              color: themeColor,
            });
          } else {
            this.triggerFiveLayerDeathPop(ev.x, ev.y, ev.isBoss, themeColor);
          }

          if (ev.isBoss) {
            soundDirector.playExplosion();
            this.bossKillSlowMoElapsedMs = 0;
            this.triggerScreenShake(0.75);
          }
          break;
        }

        case 'loot_spawned': {
          for (const drop of ev.drops) {
            this.spawnVacuumLootPiece(drop);
          }
          break;
        }

        case 'monster_attack_windup': {
          const puppet = this.monsterPuppets.get(ev.monsterId);
          if (puppet) {
            puppet.triggerAttackLunge(ev.targetX, ev.targetY);
          }
          break;
        }

        case 'monster_healed': {
          this.spawnShockwaveRing(ev.x, ev.y, 38, 0x4ade80, 260, false);
          this.spawnCombatText(
            ev.x,
            ev.y - 28,
            `+${Math.round(ev.amount)}`,
            'CombatHealFont',
            0.92,
          );
          break;
        }

        case 'monsters_marched': {
          if (ev.dangerCount > 0) {
            soundDirector.playWarningSiren();
          }
          break;
        }

        case 'wave_banner': {
          if (ev.isHugeWave || ev.bossName) {
            soundDirector.playWarningSiren();
            this.triggerScreenShake(0.32);
          }
          break;
        }

        case 'hero_hit': {
          soundDirector.playHeroHurt();
          if (this.heroPuppet) {
            this.heroPuppet.triggerHit(0, 1, true, ev.damage <= 0 && ev.shieldBlocked > 0);
          }
          this.triggerScreenShake(ev.clutchGateSaved ? 0.68 : 0.52);
          this.spawnShockwaveRing(ev.x, ev.y - 34, 68, 0xff2d55, 260, true);
          this.spawnDirectionalSparks(ev.x, ev.y - 34, 0, -1, 14, 0xff453a, Math.PI);

          if (ev.damage > 0) {
            this.spawnCombatText(
              ev.x,
              ev.y - 68,
              `-${Math.round(ev.damage)}`,
              'CombatHurtFont',
              1.12,
            );
          } else if (ev.shieldBlocked > 0) {
            this.spawnCombatText(
              ev.x,
              ev.y - 68,
              `-${Math.round(ev.shieldBlocked)}`,
              'CombatBlockedFont',
              0.92,
            );
          } else {
            this.spawnCombatText(
              ev.x,
              ev.y - 68,
              '免伤!',
              'CombatArcaneFont',
              1.0,
              true,
            );
          }
          break;
        }

        case 'hero_healed': {
          if (ev.amount > 0) {
            this.spawnCombatText(
              state.heroX,
              BOARD.heroY - 72,
              `+${Math.round(ev.amount)}`,
              'CombatHealFont',
              1.02,
            );
          }
          this.spawnShockwaveRing(state.heroX, BOARD.heroY - 38, 62, 0x38bdf8, 280, false);
          break;
        }

        case 'mage_active_nova': {
          soundDirector.playFreeze();
          soundDirector.playExplosion();
          this.spawnShockwaveRing(ev.x, ev.y - 32, 380, 0x38bdf8, 420, true);
          this.spawnShockwaveRing(ev.x, ev.y - 32, 260, 0xfef08a, 320, false);
          this.spawnDirectionalSparks(ev.x, ev.y - 32, 0, -1, 24, 0x7dd3fc, Math.PI);
          this.triggerScreenShake(0.46);
          break;
        }

        case 'xp_level_up': {
          this.spawnShockwaveRing(state.heroX, BOARD.heroY - 38, 96, 0xffd60a, 340, true);
          break;
        }

        case 'mage_ultimate_cast': {
          // BattleScreen plays the primary ultimate fanfare; route only clean per-school accents without noisy mismatched explosions
          if (
            ev.mageId === 'frost_archmage' ||
            ev.mageId === 'tide_siren' ||
            ev.mageId === 'frost_witch_mage'
          ) {
            soundDirector.playFreeze();
          } else if (
            ev.mageId === 'storm_warder' ||
            ev.mageId === 'totem_shaman' ||
            ev.mageId === 'shadow_trickster'
          ) {
            soundDirector.playLaser();
          } else if (ev.mageId === 'ember_pyromancer') {
            soundDirector.playExplosion();
          } else {
            soundDirector.playPropTrigger('clone_gate');
          }

          if (this.heroPuppet) {
            this.heroPuppet.triggerAttackLunge(state.heroX, BOARD.top + 80);
          }

          this.globalHitStopRemainingMs = ev.isOvercharged ? 95 : 70;
          this.triggerScreenShake(ev.isOvercharged ? 0.84 : 0.64);

          const ultPrimaryColor = MAGE_THEME_COLORS[ev.mageId] ?? 0x38bdf8;
          this.mageUltimateVfxList.push({
            mageId: ev.mageId,
            isOvercharged: ev.isOvercharged,
            heroX: state.heroX,
            ageMs: 0,
            lifeMs: ev.isOvercharged ? 980 : 780,
          });

          this.spawnShockwaveRing(
            BOARD.width * 0.5,
            BOARD.height * 0.44,
            ev.isOvercharged ? 430 : 350,
            ultPrimaryColor,
            460,
            true,
          );
          this.spawnDirectionalSparks(
            state.heroX,
            BOARD.heroY - 40,
            0,
            -1,
            ev.isOvercharged ? 28 : 20,
            ultPrimaryColor,
            Math.PI * 0.85,
          );

          if (
            ev.mageId === 'ember_pyromancer' ||
            ev.mageId === 'storm_warder' ||
            ev.mageId === 'void_chronomancer' ||
            ev.mageId === 'totem_shaman' ||
            ev.mageId === 'bone_necromancer'
          ) {
            this.stampFloorScorch(
              BOARD.width * 0.5,
              BOARD.height * 0.45,
              112,
              ultPrimaryColor,
            );
          }

          this.spawnCombatText(
            BOARD.width * 0.5,
            148,
            ev.isOvercharged ? '⚡超载奥义!' : '✨秘术奥义!',
            'CombatCritFont',
            ev.isOvercharged ? 1.28 : 1.12,
            true,
          );
          break;
        }

        case 'boss_break_shattered': {
          soundDirector.playSparkFlip();
          this.globalHitStopRemainingMs = 80;
          this.triggerScreenShake(0.66);
          this.spawnShockwaveRing(ev.x, ev.y, 165, 0xfacc15, 360, true);
          this.spawnShockwaveRing(ev.x, ev.y, 115, 0x38bdf8, 280, false);
          this.spawnDirectionalSparks(ev.x, ev.y, 0, -1, 24, 0xfef08a, Math.PI);
          this.spawnCombatText(
            ev.x,
            ev.y - 48,
            '💥破防瘫痪!',
            'CombatCritFont',
            1.18,
            true,
          );
          break;
        }

        case 'boss_phase2_enrage': {
          soundDirector.playWarningSiren();
          this.triggerScreenShake(0.56);
          this.spawnShockwaveRing(ev.x, ev.y, 180, 0xff2d55, 380, true);
          this.spawnShockwaveRing(ev.x, ev.y, 125, 0xfacc15, 290, false);
          this.spawnDirectionalSparks(ev.x, ev.y, 0, -1, 22, 0xf97316, Math.PI);
          this.stampFloorScorch(ev.x, ev.y + 24, 92, 0xff2d55);
          this.spawnCombatText(
            ev.x,
            ev.y - 50,
            '🔥二阶狂怒!',
            'CombatHurtFont',
            1.15,
            true,
          );
          break;
        }

        case 'boss_slam_dodged': {
          soundDirector.playPropTrigger('prism_bumper');
          this.spawnShockwaveRing(ev.x, ev.y - 16, 92, 0x34d399, 300, true);
          this.spawnDirectionalSparks(ev.x, ev.y - 24, 0, -1, 14, 0x6ee7b7, Math.PI);
          this.spawnFloatingBannerCallout(
            ev.x,
            ev.y - 68,
            '⚡ 闪避重击！',
            0x34d399,
            0x064e3b,
          );
          break;
        }

        case 'boss_skill_cast': {
          soundDirector.playWarningSiren();
          this.triggerScreenShake(0.42);
          this.spawnShockwaveRing(ev.x, ev.y, 138, 0xfbbf24, 340, true);
          this.spawnShockwaveRing(ev.x, ev.y, 96, 0xf43f5e, 260, false);
          this.spawnDirectionalSparks(ev.x, ev.y, 0, -1, 18, 0xfef08a, Math.PI);
          this.spawnFloatingBannerCallout(
            ev.x,
            ev.y - 58,
            `👑 ${ev.skillLabel}`,
            0xfbbf24,
            0x7f1d1d,
          );
          break;
        }

        case 'relic_obtained': {
          soundDirector.playCoinZipper();
          this.spawnShockwaveRing(state.heroX, BOARD.heroY - 46, 86, 0xfacc15, 340, true);
          this.spawnDirectionalSparks(state.heroX, BOARD.heroY - 46, 0, -1, 14, 0xfef08a, Math.PI);
          this.spawnCombatText(
            state.heroX,
            BOARD.heroY - 82,
            '✨遗物!',
            'CombatCritFont',
            1.04,
            true,
          );
          break;
        }

        case 'elemental_reaction': {
          if (ev.reaction === 'melt') {
            this.spawnShockwaveRing(ev.x, ev.y, 92, 0xfb923c, 280, true);
            this.spawnShockwaveRing(ev.x, ev.y, 64, 0x7dd3fc, 220, false);
            this.spawnDirectionalSparks(ev.x, ev.y, 0, -1, 18, 0xfef08a, Math.PI);
            this.spawnSmokeRing(ev.x, ev.y, 6, 32, 0xe0f2fe);
            this.triggerScreenShake(0.28);
            this.spawnCombatText(
              ev.x,
              ev.y - 56,
              '💥融化!',
              'CombatReactionFont',
              1.06,
              true,
            );
          } else if (ev.reaction === 'superconduct') {
            this.spawnShockwaveRing(ev.x, ev.y, 118, 0x38bdf8, 300, true);
            this.spawnShockwaveRing(ev.x, ev.y, 82, 0xc084fc, 230, false);
            this.spawnDirectionalSparks(ev.x, ev.y, 0, -1, 18, 0x7dd3fc, Math.PI);
            this.triggerScreenShake(0.26);
            this.spawnCombatText(
              ev.x,
              ev.y - 56,
              '⚡超导碎甲!',
              'CombatArcaneFont',
              1.0,
              true,
            );
          } else {
            this.spawnShockwaveRing(ev.x, ev.y, 126, 0x34d399, 300, true);
            this.spawnShockwaveRing(ev.x, ev.y, 88, 0xf97316, 240, false);
            this.spawnDirectionalSparks(ev.x, ev.y, 0, -1, 16, 0x6ee7b7, Math.PI);
            this.triggerScreenShake(0.24);
            this.spawnCombatText(
              ev.x,
              ev.y - 56,
              '🌪️烈焰扩散!',
              'CombatReactionFont',
              0.98,
              true,
            );
          }
          break;
        }

        case 'affix_triggered': {
          if (ev.affix === 'aegis_shield') {
            soundDirector.playHitCombo(1, false, true);
            const puppet = this.monsterPuppets.get(ev.monsterId);
            if (puppet) {
              puppet.triggerHit(0, -1, false, true);
            }
            this.spawnShockwaveRing(ev.x, ev.y - 26, 62, 0xfde047, 250, true);
            this.spawnDirectionalSparks(ev.x, ev.y - 26, 0, -1, 14, 0xfef08a, Math.PI);
            this.spawnCombatText(
              ev.x,
              ev.y - 50,
              '🛡️圣盾抵消!',
              'CombatCritFont',
              0.96,
              true,
            );
          } else if (ev.affix === 'berserk') {
            soundDirector.playWarningSiren();
            this.spawnShockwaveRing(ev.x, ev.y - 26, 66, 0xff2d55, 280, true);
            this.spawnDirectionalSparks(ev.x, ev.y - 26, 0, -1, 14, 0xf97316, Math.PI);
            this.triggerScreenShake(0.18);
            this.spawnCombatText(
              ev.x,
              ev.y - 50,
              '🔥狂暴!',
              'CombatHurtFont',
              1.02,
              true,
            );
          } else if (ev.affix === 'split_brood') {
            this.spawnShockwaveRing(ev.x, ev.y - 22, 58, 0x34d399, 260, true);
            this.spawnSmokeRing(ev.x, ev.y - 22, 6, 28, 0x6ee7b7);
            this.spawnCombatText(
              ev.x,
              ev.y - 46,
              '分裂!',
              'CombatHealFont',
              0.96,
              true,
            );
          } else if (ev.affix === 'vampiric') {
            this.spawnShockwaveRing(ev.x, ev.y - 24, 48, 0xf43f5e, 240, false);
            this.spawnCombatText(
              ev.x,
              ev.y - 46,
              '汲取!',
              'CombatHurtFont',
              0.92,
              true,
            );
          } else if (ev.affix === 'iron_hide') {
            soundDirector.playHitCombo(1, false, true);
            this.spawnShockwaveRing(ev.x, ev.y - 24, 48, 0x94a3b8, 210, false);
            this.spawnDirectionalSparks(ev.x, ev.y - 24, 0, -1, 8, 0xcbd5e1, Math.PI);
            this.spawnCombatText(
              ev.x,
              ev.y - 48,
              '🛡️硬甲减伤!',
              'CombatBlockedFont',
              0.92,
              true,
            );
          } else if (ev.affix === 'warded') {
            soundDirector.playPropTrigger('prism_bumper');
            this.spawnShockwaveRing(ev.x, ev.y - 26, 56, 0x22d3ee, 240, true);
            this.spawnDirectionalSparks(ev.x, ev.y - 26, 0, -1, 12, 0x67e8f9, Math.PI);
            this.spawnCombatText(
              ev.x,
              ev.y - 48,
              '✨结界免冻!',
              'CombatArcaneFont',
              0.94,
              true,
            );
          } else if (ev.affix === 'phalanx') {
            soundDirector.playHitCombo(1, false, true);
            this.spawnShockwaveRing(ev.x, ev.y - 24, 56, 0xfbbf24, 230, false);
            this.spawnDirectionalSparks(ev.x, ev.y - 24, 0, -1, 8, 0xfef08a, Math.PI);
            this.spawnCombatText(
              ev.x,
              ev.y - 48,
              '🛡️方阵护卫!',
              'CombatBlockedFont',
              0.92,
              true,
            );
          } else if (ev.affix === 'mana_drain') {
            this.spawnShockwaveRing(ev.x, ev.y - 24, 50, 0xa855f7, 230, true);
            this.spawnDirectionalSparks(ev.x, ev.y - 24, 0, -1, 10, 0xd8b4fe, Math.PI);
            this.spawnCombatText(
              ev.x,
              ev.y - 48,
              '🌌噬魔-2!',
              'CombatArcaneFont',
              0.92,
              true,
            );
          }
          break;
        }
      }
    }
  }

  // ==========================================================================
  // Layer 1 & 2: 警戒红底线脉冲 & 地面永久焦痕池
  // ==========================================================================

  private lastAmbientRedrawSec = -1;

  private updateDangerBaselineGlow(): void {
    // v7.1: the ambient torch/mote/baseline layer is slow-moving — rebuild it at ~30Hz (15Hz in
    // low-VFX) instead of every frame
    const minGap = this.lowVfxMode ? 1 / 15 : 1 / 30;
    if (
      this.lastAmbientRedrawSec >= 0 &&
      this.visualClockSec - this.lastAmbientRedrawSec < minGap &&
      this.visualClockSec >= this.lastAmbientRedrawSec
    ) {
      return;
    }
    this.lastAmbientRedrawSec = this.visualClockSec;
    const g = this.dangerBaselineGlow;
    g.clear();

    // 1. 石墙火把暖光呼吸摇曳（仅在带明火火把的地牢/熔岩底图启用，避免在星界/沙漠等石框留下橙色圆印）
    const hasWallTorches =
      this.currentBgPath.includes('dungeon') || this.currentBgPath.includes('lava');
    if (hasWallTorches) {
      const torchAnchors = WALL_TORCH_ANCHORS;
      for (let i = 0; i < torchAnchors.length; i++) {
        const anchor = torchAnchors[i];
        if (!anchor) continue;
        const flicker =
          0.5 +
          0.5 *
            Math.sin(this.visualClockSec * (5.2 + (i % 3) * 1.1) + i * 1.37) *
            Math.cos(this.visualClockSec * 2.9 + i * 0.7);
        const r = 34 + flicker * 8;
        g.circle(anchor[0], anchor[1], r).fill({
          color: 0xff9f0a,
          alpha: 0.055 + flicker * 0.055,
        });
      }
    }

    const moteAccent = this.currentBgPath.includes('void')
      ? 0xc084fc
      : this.currentBgPath.includes('desert')
        ? 0xfacc15
        : this.currentBgPath.includes('ocean')
          ? 0x2dd4bf
          : 0x7dd3fc;
    const moteCount = this.lowVfxMode ? 0 : 14;
    for (let m = 0; m < moteCount; m++) {
      const cycle = (this.visualClockSec * (14 + (m % 4) * 4) + m * 61) % 680;
      const mx =
        BOARD.left +
        28 +
        ((m * 97) % (BOARD.cols * BOARD.tileSize - 56)) +
        Math.sin(this.visualClockSec * 1.4 + m) * 12;
      const my = BOARD.bottom - 20 - cycle;
      const fade = Math.sin((cycle / 680) * Math.PI);
      g.circle(mx, my, 1.8 + (m % 2) * 0.9).fill({
        color: m % 3 === 0 ? 0xfde047 : moteAccent,
        alpha: 0.24 * Math.max(0, fade),
      });
    }

    const hasImminentThreat = Boolean(
      this.state?.monsters.some(
        (m) =>
          m.kind !== 'mimic_chest' &&
          m.frozenTurns <= 0 &&
          (m.row === 6 || m.row + m.gridH - 1 === 6),
      ),
    );
    const pulse = 0.5 + 0.5 * Math.sin(this.visualClockSec * (hasImminentThreat ? 10 : 3.5));
    const alpha = hasImminentThreat ? lerp(0.55, 0.95, pulse) : lerp(0.24, 0.44, pulse);

    // 宽光晕带 + 高亮警戒底线 (BOARD.bottom = 806)
    g.rect(BOARD.left, BOARD.bottom - 5, BOARD.cols * BOARD.tileSize, 10).fill({
      color: 0xff2d55,
      alpha: alpha * 0.34,
    });
    g.moveTo(BOARD.left, BOARD.bottom)
      .lineTo(BOARD.right, BOARD.bottom)
      .stroke({ color: 0xff2d55, width: 3, alpha });
    g.moveTo(BOARD.left, BOARD.bottom)
      .lineTo(BOARD.right, BOARD.bottom)
      .stroke({ color: 0xffd6e0, width: 1.2, alpha: alpha * 0.8 });
  }

  private stampFloorScorch(x: number, y: number, radius: number, accentColor: number): void {
    // 限定焦痕在棋盘有效地面范围内
    const cx = clamp(x, BOARD.left + 24, BOARD.right - 24);
    const cy = clamp(y, BOARD.top + 24, BOARD.bottom - 12);

    while (this.scorchDecals.length >= 36) {
      const oldest = this.scorchDecals.shift();
      oldest?.graphic.destroy();
    }

    const g = new Graphics();
    const rx = clamp(radius * 0.65, 22, 68);
    const ry = rx * 0.52;

    g.ellipse(0, 0, rx, ry).fill({ color: 0x070510, alpha: 0.72 });
    g.ellipse(0, 0, rx * 0.62, ry * 0.62).fill({ color: accentColor, alpha: 0.18 });
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + Math.random() * 0.8;
      const dist = rx * (0.65 + Math.random() * 0.4);
      g.poly([
        Math.cos(ang) * dist,
        Math.sin(ang) * dist * 0.55,
        Math.cos(ang + 0.18) * (dist + 6),
        Math.sin(ang + 0.18) * (dist + 6) * 0.55,
        Math.cos(ang - 0.14) * (dist + 4),
        Math.sin(ang - 0.14) * (dist + 4) * 0.55,
      ]).fill({ color: 0x1e182e, alpha: 0.75 });
    }

    g.position.set(cx, cy);
    g.alpha = 0.32;
    this.floorPermanenceLayer.addChild(g);
    this.scorchDecals.push({ graphic: g, ageSec: 0, lifeSec: 18 });
  }

  private updateFloorPermanence(rawDtSec: number): void {
    for (let i = this.scorchDecals.length - 1; i >= 0; i--) {
      const d = this.scorchDecals[i];
      if (!d) continue;
      d.ageSec += rawDtSec;
      if (d.ageSec >= d.lifeSec) {
        d.graphic.destroy();
        this.scorchDecals.splice(i, 1);
      } else if (d.ageSec > d.lifeSec - 4) {
        d.graphic.alpha = 0.32 * ((d.lifeSec - d.ageSec) / 4);
      }
    }
  }

  // ==========================================================================
  // Layer 3: 四大无字危险预警 + 多段弹跳流光瞄准线
  // ==========================================================================

  private updateGroundTelegraphsAndAim(): void {
    const g = this.telegraphGraphics;
    g.clear();
    this.catchBeaconGraphic.clear();
    this.aimLineGraphics.clear();

    const state = this.state;
    if (!state) return;

    const pulseFast = 0.5 + 0.5 * Math.sin(this.visualClockSec * 11);
    const heroTargetX = state.heroX;
    const heroTargetY = BOARD.heroY - 38;

    // 1. 首球落地收回接球信标
    if (state.firstLandedBallX !== null && state.phase === 'shooting') {
      const bx = state.firstLandedBallX;
      const by = BOARD.heroY;
      const r = 16 + pulseFast * 4;
      this.catchBeaconGraphic
        .ellipse(bx, by, r, r * 0.42)
        .fill({ color: 0x38bdf8, alpha: 0.25 })
        .stroke({ color: 0x7dd3fc, width: 2, alpha: 0.85 });
    }

    // 1B. 空间虫洞配对微弱星轨虚线导引
    if (state.props && state.props.length > 1) {
      for (let pIdx = 0; pIdx < state.props.length; pIdx++) {
        const p = state.props[pIdx];
        if (!p || p.kind !== 'portal_in' || p.hp <= 0) continue;
        const outP =
          (p.linkedPropId
            ? state.props.find((o) => o.id === p.linkedPropId && o.hp > 0)
            : null) ?? state.props.find((o) => o.kind === 'portal_out' && o.hp > 0);
        if (!outP) continue;
        const cIn = gridCellCenter(p.col, p.row, 1, 1);
        const cOut = gridCellCenter(outP.col, outP.row, 1, 1);
        g.moveTo(cIn.x, cIn.y)
          .lineTo(cOut.x, cOut.y)
          .stroke({
            color: 0xa855f7,
            width: 2.2,
            alpha: lerp(0.14, 0.32, pulseFast),
          });
      }
    }

    let sniperLockCount = 0;

    for (let i = 0; i < state.monsters.length; i++) {
      const m = state.monsters[i];
      if (!m || m.hp <= 0 || m.frozenTurns > 0 || (m.bossStunnedTurns ?? 0) > 0) continue;

      // 2. 首领蓄力锁定高危轰炸列预警带 (bossSlamCols，v7.0 为3列重击) 或 招牌主动技能蓄能光环
      if (m.bossSlamCols && m.bossSlamCols.length > 0) {
        for (const col of m.bossSlamCols) {
          if (col < 0 || col >= BOARD.cols) continue;
          const cx = BOARD.left + col * BOARD.tileSize;
          const colH = BOARD.bottom - BOARD.top;
          g.rect(cx + 3, BOARD.top, BOARD.tileSize - 6, colH)
            .fill({ color: 0xff2d55, alpha: lerp(0.12, 0.28, pulseFast) })
            .stroke({ color: 0xff9f0a, width: 2, alpha: lerp(0.45, 0.9, pulseFast) });

          // 纵向流动警示箭头
          const arrowOffset = (this.visualClockSec * 140) % 90;
          for (let ay = BOARD.top + arrowOffset; ay < BOARD.bottom - 20; ay += 90) {
            const midX = cx + BOARD.tileSize * 0.5;
            g.poly([midX - 14, ay, midX + 14, ay, midX, ay + 16]).fill({
              color: 0xff453a,
              alpha: 0.42,
            });
          }
        }
      } else if (m.isBoss && m.actionCd <= 1) {
        const bc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
        const skillRingR = lerp(74, 86, pulseFast);
        g.circle(bc.x, bc.y + 8, skillRingR)
          .fill({ color: 0xf59e0b, alpha: lerp(0.08, 0.2, pulseFast) })
          .stroke({ color: 0xfde047, width: 3, alpha: lerp(0.5, 0.95, pulseFast) });
        g.circle(bc.x, bc.y + 8, skillRingR * 0.68).stroke({
          color: 0xf43f5e,
          width: 2,
          alpha: lerp(0.4, 0.85, pulseFast),
        });
      }

      // 3. Row 6 底线前高危红黄斜纹地砖 + 脉冲下压三角 ▼ (含 2x2 首领底沿踏入 row 6，排除无害宝箱怪)
      const bottomRow = m.row + m.gridH - 1;
      if (m.kind !== 'mimic_chest' && (m.row === 6 || bottomRow === 6)) {
        const tileX = BOARD.left + m.col * BOARD.tileSize;
        const tileY = BOARD.top + 6 * BOARD.tileSize;
        const tileW = m.gridW * BOARD.tileSize;
        const tileH = BOARD.tileSize;

        g.roundRect(tileX + 3, tileY + 3, tileW - 6, tileH - 6, 8)
          .fill({ color: 0xff2d55, alpha: lerp(0.22, 0.44, pulseFast) })
          .stroke({ color: 0xff9f0a, width: 3, alpha: lerp(0.75, 1.0, pulseFast) });

        // 45° 红橙斜纹警戒条
        const step = 22;
        for (let sx = -tileH; sx < tileW; sx += step) {
          const xStart = clamp(sx, 6, tileW - 6);
          const yStart = clamp(6 - sx, 6, tileH - 6);
          const xEnd = clamp(sx + tileH, 6, tileW - 6);
          const yEnd = clamp(tileH - 6 - (sx + tileH - (tileW - 6)), 6, tileH - 6);
          if (xEnd > xStart && yEnd > yStart) {
            g.moveTo(tileX + xStart, tileY + yStart)
              .lineTo(tileX + xEnd, tileY + yEnd)
              .stroke({ color: 0xff9f0a, width: 2.5, alpha: 0.38 });
          }
        }

        // 脚底前沿脉冲下压 ▼ 箭头
        const chevX = tileX + tileW * 0.5;
        const chevY = tileY + tileH - 6 + pulseFast * 6;
        g.poly([chevX - 13, chevY - 10, chevX + 13, chevY - 10, chevX, chevY + 6])
          .fill({ color: 0xff2d55, alpha: 0.96 })
          .stroke({ color: 0xfffbeb, width: 2 });
      }

      // 4. 远程射手 actionCd === 1 红白虚线激光锁定线 -> 直连法师胸口！
      if (m.isRanged && m.actionCd === 1) {
        sniperLockCount++;
        const puppet = this.monsterPuppets.get(m.id);
        const defaultFeet = gridCellFeetPos(m.col, m.row, m.gridW, m.gridH);
        const startX = puppet ? puppet.worldX : defaultFeet.x;
        const startY =
          (puppet ? puppet.worldY : defaultFeet.y) - (m.isBoss ? 86 : 42);

        this.drawDashedSniperSight(
          g,
          startX,
          startY,
          heroTargetX,
          heroTargetY,
          pulseFast,
        );
      }
    }

    // 若有狙击手锁定法师，在法师胸口绘制脉冲红白十字准星环
    if (sniperLockCount > 0) {
      const r = 17 + pulseFast * 4;
      g.circle(heroTargetX, heroTargetY, r).stroke({
        color: 0xff453a,
        width: 2.4,
        alpha: 0.9,
      });
      g.moveTo(heroTargetX - r - 5, heroTargetY)
        .lineTo(heroTargetX - r + 5, heroTargetY)
        .moveTo(heroTargetX + r - 5, heroTargetY)
        .lineTo(heroTargetX + r + 5, heroTargetY)
        .moveTo(heroTargetX, heroTargetY - r - 5)
        .lineTo(heroTargetX, heroTargetY - r + 5)
        .moveTo(heroTargetX, heroTargetY + r - 5)
        .lineTo(heroTargetX, heroTargetY + r + 5)
        .stroke({ color: 0xffffff, width: 2, alpha: 0.92 });
    }

    // 5. 玩家拖拽武装后的流光点阵多段反射瞄准线 + 机关联动分支射线 + 地面 AoE 覆盖高亮
    if (this.isDraggingAim && this.aimArmedByDrag && state.phase === 'aiming') {
      if (this.isAimInCancelZone) {
        this.aimLineGraphics
          .circle(state.heroX, BOARD.heroY - 26, 32 + pulseFast * 4)
          .fill({ color: 0xff2d55, alpha: 0.22 })
          .stroke({ color: 0xff2d55, width: 3.2, alpha: 0.94 });
      } else if (this.currentAimPreview && this.currentAimPreview.segments.length >= 2) {
        if (this.currentAimPreview.aoeCells && this.currentAimPreview.aoeCells.length > 0) {
          this.drawAimAoeTelegraphs(g, this.currentAimPreview.aoeCells, state, pulseFast);
        }
        this.drawGlowingAimTrajectory(this.currentAimPreview.segments);
        if (
          this.currentAimPreview.secondaryRays &&
          this.currentAimPreview.secondaryRays.length > 0
        ) {
          this.drawSecondaryAimRays(this.currentAimPreview.secondaryRays);
        }
      }
    }
  }

  private drawDashedSniperSight(
    g: Graphics,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    pulse: number,
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const totalLen = Math.hypot(dx, dy);
    if (totalLen < 8) return;

    const ux = dx / totalLen;
    const uy = dy / totalLen;

    // 底层柔和红光束
    g.moveTo(x1, y1)
      .lineTo(x2, y2)
      .stroke({ color: 0xff453a, width: 4.5, alpha: lerp(0.18, 0.36, pulse) });

    // 流动红白双层瞄准虚线段
    const dashLen = 14;
    const gapLen = 10;
    const period = dashLen + gapLen;
    const scroll = (this.visualClockSec * 72) % period;

    for (let d = -scroll; d < totalLen; d += period) {
      const s = Math.max(0, d);
      const e = Math.min(totalLen, d + dashLen);
      if (e <= s + 1) continue;

      const sx = x1 + ux * s;
      const sy = y1 + uy * s;
      const ex = x1 + ux * e;
      const ey = y1 + uy * e;

      g.moveTo(sx, sy)
        .lineTo(ex, ey)
        .stroke({ color: 0xff453a, width: 2.8, alpha: 0.92 });
      g.moveTo(sx, sy)
        .lineTo(ex, ey)
        .stroke({ color: 0xffffff, width: 1.2, alpha: lerp(0.65, 1.0, pulse) });
    }
  }

  private drawAimAoeTelegraphs(
    g: Graphics,
    aoeCells: AimAoeHighlightCell[],
    state: CombatRunState,
    pulse: number,
  ): void {
    this.scratchAoeKeys.clear();
    this.scratchStarMirrorRows.clear();
    this.scratchGravityCenters.clear();

    let kegCellCount = 0;
    let firstKegCell: AimAoeHighlightCell | null = null;
    for (let i = 0; i < aoeCells.length; i++) {
      const cell = aoeCells[i];
      if (!cell) continue;
      if (cell.kind === 'powder_keg') {
        kegCellCount++;
        if (!firstKegCell) firstKegCell = cell;
      } else if (cell.kind === 'star_mirror') {
        if (cell.row >= 0 && cell.row < BOARD.rows) {
          this.scratchStarMirrorRows.add(cell.row);
        }
      }
    }

    // 1. 炼金炸药桶 (powder_keg)：脉冲炽橙半透明 3×3 网格精确轰炸格高亮
    const drawKegTile = (col: number, row: number): void => {
      if (col < 0 || col >= BOARD.cols || row < 0 || row >= BOARD.rows) return;
      const key = 1000 + row * 16 + col;
      if (this.scratchAoeKeys.has(key)) return;
      this.scratchAoeKeys.add(key);

      const tx = BOARD.left + col * BOARD.tileSize;
      const ty = BOARD.top + row * BOARD.tileSize;
      const s = BOARD.tileSize;

      g.roundRect(tx + 2, ty + 2, s - 4, s - 4, 8)
        .fill({ color: 0xf97316, alpha: lerp(0.16, 0.3, pulse) })
        .stroke({ color: 0xfbbf24, width: 2.2, alpha: lerp(0.58, 0.94, pulse) });

      // 四角战术爆破瞄准折角
      const bLen = 12;
      g.moveTo(tx + 5, ty + 5 + bLen)
        .lineTo(tx + 5, ty + 5)
        .lineTo(tx + 5 + bLen, ty + 5)
        .moveTo(tx + s - 5 - bLen, ty + 5)
        .lineTo(tx + s - 5, ty + 5)
        .lineTo(tx + s - 5, ty + 5 + bLen)
        .moveTo(tx + 5, ty + s - 5 - bLen)
        .lineTo(tx + 5, ty + s - 5)
        .lineTo(tx + 5 + bLen, ty + s - 5)
        .moveTo(tx + s - 5 - bLen, ty + s - 5)
        .lineTo(tx + s - 5, ty + s - 5)
        .lineTo(tx + s - 5, ty + s - 5 - bLen)
        .stroke({ color: 0xfef08a, width: 1.8, alpha: lerp(0.55, 0.92, pulse) });
    };

    if (kegCellCount === 1 && firstKegCell) {
      const hasCenterKegProp = state.props.some(
        (p) =>
          p.hp > 0 &&
          p.kind === 'powder_keg' &&
          p.col === firstKegCell!.col &&
          p.row === firstKegCell!.row,
      );
      if (hasCenterKegProp) {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            drawKegTile(firstKegCell.col + dc, firstKegCell.row + dr);
          }
        }
      } else {
        drawKegTile(firstKegCell.col, firstKegCell.row);
      }
    } else if (kegCellCount > 1) {
      for (let i = 0; i < aoeCells.length; i++) {
        const cell = aoeCells[i];
        if (cell && cell.kind === 'powder_keg') {
          drawKegTile(cell.col, cell.row);
        }
      }
    }

    // 2. 分光星镜 (star_mirror)：贯穿整行的星辉青蓝激光预判光带
    const boardW = BOARD.cols * BOARD.tileSize;
    for (const row of this.scratchStarMirrorRows) {
      const rowTop = BOARD.top + row * BOARD.tileSize;
      const rowMidY = rowTop + BOARD.tileSize * 0.5;

      g.roundRect(BOARD.left + 2, rowTop + 8, boardW - 4, BOARD.tileSize - 16, 10)
        .fill({ color: 0x38bdf8, alpha: lerp(0.13, 0.24, pulse) })
        .stroke({ color: 0x7dd3fc, width: 2, alpha: lerp(0.52, 0.88, pulse) });

      g.rect(BOARD.left + 4, rowMidY - 7, boardW - 8, 14).fill({
        color: 0xe0f2fe,
        alpha: lerp(0.18, 0.34, pulse),
      });
      g.moveTo(BOARD.left + 6, rowMidY)
        .lineTo(BOARD.right - 6, rowMidY)
        .stroke({ color: 0xffffff, width: 2.4, alpha: lerp(0.62, 0.96, pulse) });

      // 流光星芒刻度
      const glintShift = (this.visualClockSec * 120) % BOARD.tileSize;
      for (let gx = BOARD.left + glintShift; gx < BOARD.right - 8; gx += BOARD.tileSize) {
        const sr = 5.5 + pulse * 2;
        g.poly([
          gx,
          rowMidY - sr,
          gx + sr * 0.3,
          rowMidY - sr * 0.3,
          gx + sr,
          rowMidY,
          gx + sr * 0.3,
          rowMidY + sr * 0.3,
          gx,
          rowMidY + sr,
          gx - sr * 0.3,
          rowMidY + sr * 0.3,
          gx - sr,
          rowMidY,
          gx - sr * 0.3,
          rowMidY - sr * 0.3,
        ]).fill({ color: 0xfef08a, alpha: 0.9 });
      }
    }

    // 3. 坍缩奇点井 (gravity_well)：柔和紫晶星轨牵引环高亮
    for (let i = 0; i < aoeCells.length; i++) {
      const cell = aoeCells[i];
      if (!cell || cell.kind !== 'gravity_well') continue;
      if (cell.col >= 0 && cell.col < BOARD.cols && cell.row >= 0 && cell.row < BOARD.rows) {
        const key = 2000 + cell.row * 16 + cell.col;
        if (!this.scratchAoeKeys.has(key)) {
          this.scratchAoeKeys.add(key);
          const tx = BOARD.left + cell.col * BOARD.tileSize;
          const ty = BOARD.top + cell.row * BOARD.tileSize;
          g.roundRect(tx + 4, ty + 4, BOARD.tileSize - 8, BOARD.tileSize - 8, 10).fill({
            color: 0x9333ea,
            alpha: lerp(0.08, 0.15, pulse),
          });
        }
      }

      const matchedWell = state.props.find(
        (p) =>
          p.hp > 0 &&
          p.kind === 'gravity_well' &&
          Math.abs(p.col - cell.col) <= 1 &&
          Math.abs(p.row - cell.row) <= 1,
      );
      const cxCol = matchedWell ? matchedWell.col : cell.col;
      const cxRow = matchedWell ? matchedWell.row : cell.row;
      const centerKey = cxRow * 16 + cxCol;
      if (!this.scratchGravityCenters.has(centerKey)) {
        this.scratchGravityCenters.add(centerKey);
        const wellCenter = gridCellCenter(cxCol, cxRow, 1, 1);
        const orbitR = BOARD.tileSize * 1.18;
        const innerR = BOARD.tileSize * 0.72;
        const spin = -this.visualClockSec * 2.2;

        g.circle(wellCenter.x, wellCenter.y, orbitR).fill({
          color: 0xa855f7,
          alpha: lerp(0.06, 0.12, pulse),
        });
        for (let k = 0; k < 6; k++) {
          const a0 = spin + (k * Math.PI) / 3;
          g.arc(wellCenter.x, wellCenter.y, orbitR, a0, a0 + 0.68).stroke({
            color: 0xc084fc,
            width: 2.4,
            alpha: lerp(0.42, 0.74, pulse),
            cap: 'round',
          });
          const a1 = -spin * 1.3 + (k * Math.PI) / 3;
          g.arc(wellCenter.x, wellCenter.y, innerR, a1, a1 + 0.62).stroke({
            color: 0xe879f9,
            width: 1.8,
            alpha: lerp(0.36, 0.64, pulse),
            cap: 'round',
          });
        }
      }
    }
  }

  private drawGlowingAimTrajectory(segments: Vec2[]): void {
    const g = this.aimLineGraphics;
    const first = segments[0];
    if (!first) return;

    // 法师脚底旋转奥术瞄准法阵环
    if (this.state) {
      const hx = this.state.heroX;
      const hy = BOARD.heroY - 4;
      const runeSpin = this.visualClockSec * 2.2;
      g.ellipse(hx, hy, 34, 14)
        .fill({ color: 0x38bdf8, alpha: 0.14 })
        .stroke({ color: 0x7dd3fc, width: 2.2, alpha: 0.85 });
      for (let rIdx = 0; rIdx < 6; rIdx++) {
        const a = runeSpin + (rIdx * Math.PI) / 3;
        g.circle(hx + Math.cos(a) * 34, hy + Math.sin(a) * 14, 2.8).fill({
          color: 0xfef08a,
          alpha: 0.92,
        });
      }
    }

    const bounceRadiusScales = [1.0, 0.84, 0.7, 0.58] as const;
    const bounceAlphaScales = [1.0, 0.82, 0.64, 0.48] as const;

    // 按反弹段阶梯递减绘制深色描边衬底与青蓝光带（第1、2、3跳主次层次分明）
    for (let i = 0; i < segments.length - 1; i++) {
      const a = segments[i];
      const b = segments[i + 1];
      if (!a || !b) continue;
      const tier = Math.min(i, 3);
      const rScale = bounceRadiusScales[tier] ?? 0.58;
      const aScale = bounceAlphaScales[tier] ?? 0.48;

      g.moveTo(a.x, a.y)
        .lineTo(b.x, b.y)
        .stroke({
          color: 0x090d1b,
          width: 10 * rScale,
          alpha: 0.44 * aScale,
          cap: 'round',
        });
      g.moveTo(a.x, a.y)
        .lineTo(b.x, b.y)
        .stroke({
          color: i === 0 ? 0x38bdf8 : i === 1 ? 0x7dd3fc : 0xc084fc,
          width: 6 * rScale,
          alpha: 0.36 * aScale,
          cap: 'round',
        });
    }

    // 沿多段折线匀速向前流动的高对比度宝珠串（第1/2/3次反弹珠径与透明度逐跳递减）
    const dotSpacing = 24;
    const scroll = (this.visualClockSec * 145) % dotSpacing;
    let accumDist = scroll;
    const impactPulse = 0.5 + 0.5 * Math.sin(this.visualClockSec * 10);

    for (let i = 0; i < segments.length - 1; i++) {
      const a = segments[i];
      const b = segments[i + 1];
      if (!a || !b) continue;

      const segDx = b.x - a.x;
      const segDy = b.y - a.y;
      const segLen = Math.hypot(segDx, segDy);
      if (segLen < 1) continue;

      const ux = segDx / segLen;
      const uy = segDy / segLen;
      const tier = Math.min(i, 3);
      const baseRScale = bounceRadiusScales[tier] ?? 0.58;
      const baseAScale = bounceAlphaScales[tier] ?? 0.48;
      const pearlColor = i === 0 ? 0x38bdf8 : i === 1 ? 0x7dd3fc : 0xd8b4fe;

      while (accumDist <= segLen) {
        const px = a.x + ux * accumDist;
        const py = a.y + uy * accumDist;
        const intraFade = 1 - 0.14 * clamp01(accumDist / Math.max(180, segLen));
        const rFade = baseRScale * intraFade;
        const aFade = baseAScale * intraFade;

        g.circle(px, py, 9.4 * rFade).fill({ color: pearlColor, alpha: 0.36 * aFade });
        g.circle(px, py, 6.4 * rFade).fill({ color: 0x090d1b, alpha: 0.9 * aFade });
        g.circle(px, py, 5.1 * rFade).fill({ color: pearlColor, alpha: 0.96 * aFade });
        g.circle(px, py, 3.4 * rFade).fill({ color: 0xffffff, alpha: aFade });
        accumDist += dotSpacing;
      }

      accumDist -= segLen;

      // 每一处反弹顶点绘制高对比度撞击双环 (Crisp Bounce Impact Rings)
      if (i < segments.length - 2) {
        const ringScale = bounceRadiusScales[Math.min(i, 2)] ?? 0.72;
        const baseRingR = 11.5 * ringScale;
        const ringColor = i === 0 ? 0xfef08a : i === 1 ? 0x7dd3fc : 0xe9d5ff;

        g.circle(b.x, b.y, baseRingR + 4 + impactPulse * 3).stroke({
          color: ringColor,
          width: 1.6,
          alpha: 0.42 * baseAScale,
        });
        g.circle(b.x, b.y, baseRingR + 1.5).stroke({
          color: 0x090d1b,
          width: 3.6,
          alpha: 0.82 * baseAScale,
        });
        g.circle(b.x, b.y, baseRingR)
          .fill({ color: ringColor, alpha: 0.24 * baseAScale })
          .stroke({ color: ringColor, width: 2.6, alpha: 0.95 * baseAScale });
        g.circle(b.x, b.y, 3.4 * ringScale).fill({
          color: 0xffffff,
          alpha: 0.96 * baseAScale,
        });
      }
    }

    // 末段终点高精度旋转秘术准星
    const endPt = segments[segments.length - 1];
    if (endPt) {
      const spin = this.visualClockSec * 3.2;
      const lastTier = Math.min(Math.max(0, segments.length - 2), 3);
      const endAlpha = bounceAlphaScales[lastTier] ?? 0.55;
      const r = lastTier === 0 ? 18 : 15;
      g.circle(endPt.x, endPt.y, r + 2).stroke({
        color: 0x090d1b,
        width: 3.6,
        alpha: 0.76 * endAlpha,
      });
      g.circle(endPt.x, endPt.y, r)
        .fill({ color: 0x38bdf8, alpha: 0.22 * endAlpha })
        .stroke({ color: 0x7dd3fc, width: 2.8, alpha: 0.96 * endAlpha });
      g.circle(endPt.x, endPt.y, 4.4).fill({ color: 0xffffff, alpha: endAlpha });

      for (let k = 0; k < 4; k++) {
        const ang = spin + (k * Math.PI) / 2;
        g.moveTo(endPt.x + Math.cos(ang) * (r - 5), endPt.y + Math.sin(ang) * (r - 5))
          .lineTo(endPt.x + Math.cos(ang) * (r + 6), endPt.y + Math.sin(ang) * (r + 6))
          .stroke({ color: 0xfef08a, width: 2.6, alpha: 0.95 * endAlpha });
      }
    }
  }

  private drawSecondaryAimRays(secondaryRays: AimSecondaryRay[]): void {
    const g = this.aimLineGraphics;
    const pulse = 0.5 + 0.5 * Math.sin(this.visualClockSec * 9);

    for (let i = 0; i < secondaryRays.length; i++) {
      const ray = secondaryRays[i];
      if (!ray) continue;

      const dx = ray.to.x - ray.from.x;
      const dy = ray.to.y - ray.from.y;
      const totalLen = Math.hypot(dx, dy);
      if (totalLen < 6) continue;

      const ux = dx / totalLen;
      const uy = dy / totalLen;
      const nx = -uy;
      const ny = ux;

      if (ray.kind === 'portal_exit') {
        // 空间虫洞出口预判射线：青紫双色流光虚线宝珠 + 虫洞涌出环 + 鲜明方向箭头
        g.moveTo(ray.from.x, ray.from.y)
          .lineTo(ray.to.x, ray.to.y)
          .stroke({ color: 0x090d1b, width: 8, alpha: 0.45, cap: 'round' });
        g.moveTo(ray.from.x, ray.from.y)
          .lineTo(ray.to.x, ray.to.y)
          .stroke({ color: 0xa855f7, width: 4.8, alpha: 0.36, cap: 'round' });

        g.circle(ray.from.x, ray.from.y, 12 + pulse * 2)
          .fill({ color: 0x22d3ee, alpha: 0.24 })
          .stroke({ color: 0xc084fc, width: 2.4, alpha: 0.92 });

        const dashLen = 14;
        const gapLen = 10;
        const period = dashLen + gapLen;
        const scroll = (this.visualClockSec * 125) % period;
        let segIdx = 0;

        for (let d = -scroll; d < totalLen - 8; d += period) {
          segIdx++;
          const s = Math.max(4, d);
          const e = Math.min(totalLen - 10, d + dashLen);
          if (e <= s + 1) continue;

          const sx = ray.from.x + ux * s;
          const sy = ray.from.y + uy * s;
          const ex = ray.from.x + ux * e;
          const ey = ray.from.y + uy * e;
          const dashColor = segIdx % 2 === 0 ? 0x22d3ee : 0xc084fc;

          g.moveTo(sx, sy)
            .lineTo(ex, ey)
            .stroke({ color: dashColor, width: 3.4, alpha: 0.92, cap: 'round' });

          const mx = (sx + ex) * 0.5;
          const my = (sy + ey) * 0.5;
          g.circle(mx, my, 4.4).fill({ color: 0x22d3ee, alpha: 0.92 });
          g.circle(mx, my, 2.3).fill({ color: 0xffffff, alpha: 0.98 });
        }

        // 终点高对比度青紫方向枪头箭头
        const tipX = ray.to.x;
        const tipY = ray.to.y;
        const arrowPts = [
          tipX + ux * 4,
          tipY + uy * 4,
          tipX - ux * 15 + nx * 9,
          tipY - uy * 15 + ny * 9,
          tipX - ux * 10,
          tipY - uy * 10,
          tipX - ux * 15 - nx * 9,
          tipY - uy * 15 - ny * 9,
        ];
        g.poly(arrowPts)
          .fill({ color: 0x22d3ee, alpha: 0.98 })
          .stroke({ color: 0x090d1b, width: 2.6, join: 'round' });
        g.poly([
          tipX + ux * 2,
          tipY + uy * 2,
          tipX - ux * 9 + nx * 4,
          tipY - uy * 9 + ny * 4,
          tipX - ux * 9 - nx * 4,
          tipY - uy * 9 - ny * 4,
        ]).fill({ color: 0xffffff, alpha: 0.96 });
      } else {
        // 秘术倍增门 (clone_split)：±10° 双子黄金分叉虚线射线 + 分裂星点与金矢头
        g.moveTo(ray.from.x, ray.from.y)
          .lineTo(ray.to.x, ray.to.y)
          .stroke({ color: 0x090d1b, width: 6.5, alpha: 0.42, cap: 'round' });
        g.moveTo(ray.from.x, ray.from.y)
          .lineTo(ray.to.x, ray.to.y)
          .stroke({ color: 0xf59e0b, width: 3.6, alpha: 0.28, cap: 'round' });

        g.poly([
          ray.from.x,
          ray.from.y - 7,
          ray.from.x + 7,
          ray.from.y,
          ray.from.x,
          ray.from.y + 7,
          ray.from.x - 7,
          ray.from.y,
        ])
          .fill({ color: 0xfef08a, alpha: 0.86 })
          .stroke({ color: 0x78350f, width: 1.5 });

        const dashLen = 12;
        const gapLen = 9;
        const period = dashLen + gapLen;
        const scroll = (this.visualClockSec * 118) % period;

        for (let d = -scroll; d < totalLen - 8; d += period) {
          const s = Math.max(6, d);
          const e = Math.min(totalLen - 8, d + dashLen);
          if (e <= s + 1) continue;

          const sx = ray.from.x + ux * s;
          const sy = ray.from.y + uy * s;
          const ex = ray.from.x + ux * e;
          const ey = ray.from.y + uy * e;

          g.moveTo(sx, sy)
            .lineTo(ex, ey)
            .stroke({ color: 0xfacc15, width: 3, alpha: 0.92, cap: 'round' });
          g.moveTo(sx, sy)
            .lineTo(ex, ey)
            .stroke({ color: 0xfef9c3, width: 1.3, alpha: 0.94, cap: 'round' });
        }

        const tipX = ray.to.x;
        const tipY = ray.to.y;
        g.poly([
          tipX + ux * 3,
          tipY + uy * 3,
          tipX - ux * 12 + nx * 7,
          tipY - uy * 12 + ny * 7,
          tipX - ux * 8,
          tipY - uy * 8,
          tipX - ux * 12 - nx * 7,
          tipY - uy * 12 - ny * 7,
        ])
          .fill({ color: 0xfef08a, alpha: 0.96 })
          .stroke({ color: 0x451a03, width: 2.2, join: 'round' });
      }
    }
  }

  // ==========================================================================
  // Layer 5A: 全 17 种棋盘战术互动机关渲染（委托 BoardPropPainter 程序化矢量绘制）
  // ==========================================================================

  private updateBoardProps(rawDtSec: number): void {
    const state = this.state;
    const rawMs = rawDtSec * 1000;
    const alivePropIds = this.scratchAlivePropIds;
    alivePropIds.clear();

    if (state && state.props && state.props.length > 0) {
      for (let i = 0; i < state.props.length; i++) {
        const prop = state.props[i];
        if (!prop || prop.hp <= 0) continue;
        alivePropIds.add(prop.id);

        let vis = this.boardPropVisuals.get(prop.id);
        const center = gridCellCenter(prop.col, prop.row, 1, 1);
        const targetZ = getBoardPropTargetZ(prop.kind, center.y);

        if (!vis) {
          vis = createBoardPropVisual(
            prop,
            center,
            this.groundShadowLayer,
            this.ySortedWorldLayer,
          );
          this.boardPropVisuals.set(prop.id, vis);
        } else {
          vis.root.position.set(center.x, center.y);
          vis.root.zIndex = targetZ;
        }

        if (vis.hitPulseMs > 0) {
          vis.hitPulseMs = Math.max(0, vis.hitPulseMs - rawMs);
          const p = vis.hitPulseMs / 180;
          const popScale = 1 + 0.18 * Math.sin(p * Math.PI);
          vis.graphic.scale.set(popScale, 1 / Math.max(0.85, popScale * 0.96));
        } else {
          vis.graphic.scale.set(1, 1);
        }

        paintBoardPropVisual(vis, prop, this.visualClockSec);
      }
    }

    for (const [id, vis] of this.boardPropVisuals) {
      if (!alivePropIds.has(id)) {
        destroyBoardPropVisual(vis, this.groundShadowLayer);
        this.boardPropVisuals.delete(id);
      }
    }
  }

  // ==========================================================================
  // Layer 5B: 法师、伴飞元素魔宠与全体怪物五层活体木偶同步 + 死亡蓄压沸腾衔接
  // ==========================================================================

  private syncCompanionPet(simDtSec: number, rawDtSec: number, heroRenderX: number): void {
    const state = this.state;
    const petId = state?.activePetId ?? null;

    if (!state || !petId) {
      if (this.petPuppet) {
        this.petPuppet.root.visible = false;
        this.petPuppet.groundShadow.visible = false;
      }
      return;
    }

    const petSide = heroRenderX > BOARD.right - 84 ? -1 : 1;
    const petX = heroRenderX + petSide * 56;
    const petY = BOARD.heroY + 4;
    const spritePath = PET_SPRITE_PATHS[petId];
    const cachedTex = this.textureCache.get(spritePath) ?? Texture.WHITE;

    if (!this.petPuppet) {
      this.petPuppet = new GroundedPuppet({
        texture: cachedTex,
        shadowLayer: this.groundShadowLayer,
        worldX: petX,
        worldY: petY,
        displaySize: 56,
        shadowRadiusX: 15,
        shadowRadiusY: 5.5,
        isPet: true,
        isFlying: true,
      });
      this.ySortedWorldLayer.addChild(this.petPuppet.root);
      this.currentPetId = petId;
      this.petPuppet.syncPetAura(PET_THEME_COLORS[petId]);
    } else if (this.currentPetId !== petId) {
      this.currentPetId = petId;
      this.petPuppet.setTexture(cachedTex, getWhiteSilhouetteTexture(cachedTex));
      this.petPuppet.syncPetAura(PET_THEME_COLORS[petId]);
    }

    if (cachedTex === Texture.WHITE && !this.textureCache.has(spritePath)) {
      void Assets.load<Texture>(spritePath)
        .then((loaded) => {
          if (this.destroyed || !loaded) return;
          this.textureCache.set(spritePath, loaded);
          if (this.petPuppet && this.currentPetId === petId) {
            this.petPuppet.setTexture(loaded, getWhiteSilhouetteTexture(loaded));
          }
        })
        .catch(() => {});
    }

    this.petPuppet.root.visible = true;
    this.petPuppet.groundShadow.visible = true;
    this.petPuppet.setWorldGroundPos(petX, petY);
    this.petPuppet.update(simDtSec, rawDtSec);
  }

  private updateWorldPuppets(simDtSec: number, rawDtSec: number): void {
    this.ensureHeroPuppet();
    const state = this.state;
    const heroRenderX = state ? state.heroX : this.prevHeroRenderedX;

    // 1. 更新主角秘术法师木偶（平滑跟跑 + 脚底烟尘 + 法杖瞄准星芒）
    if (this.heroPuppet && state) {
      const dx = state.heroX - this.prevHeroRenderedX;
      const absDx = Math.abs(dx);
      let runLift = 0;

      if (absDx > 0.4) {
        this.heroRunStepAccum += absDx;
        runLift = Math.abs(Math.sin(this.heroRunStepAccum * 0.11)) * 9;
        if (this.heroRunStepAccum >= 26) {
          this.heroRunStepAccum = 0;
          this.spawnSmokeRing(this.prevHeroRenderedX, BOARD.heroY, 2, 10, 0x94a3b8);
        }
      }
      this.prevHeroRenderedX = state.heroX;
      this.heroPuppet.setWorldGroundPos(state.heroX, BOARD.heroY, runLift);

      const desiredMageId: MageHeroId = state.activeMageId ?? 'arcane_apprentice';
      const mageThemeColor = MAGE_THEME_COLORS[desiredMageId] ?? 0x38bdf8;
      const aimAngle = Math.atan2(this.currentAimDir.y, this.currentAimDir.x);
      this.heroPuppet.syncHeroAura(
        aimAngle,
        this.isDraggingAim &&
          this.aimArmedByDrag &&
          !this.isAimInCancelZone &&
          state.phase === 'aiming',
        state.manaCharge / 100,
        state.heroShield > 0,
        state.evadeCharges ?? 0,
        mageThemeColor,
      );
      this.heroPuppet.update(simDtSec, rawDtSec);
    } else if (this.heroPuppet) {
      this.heroPuppet.update(simDtSec, rawDtSec);
    }

    // 1B. 更新左后侧伴飞元素魔宠木偶 (heroRenderX - 54, BOARD.heroY - 12)
    this.syncCompanionPet(simDtSec, rawDtSec, heroRenderX);

    // 2. 同步存活怪物木偶池（复用持久化 Set 杜绝每帧分配）
    const aliveIds = this.scratchSeenMonsterIds;
    aliveIds.clear();
    if (state) {
      for (let i = 0; i < state.monsters.length; i++) {
        const m = state.monsters[i];
        if (!m || m.hp <= 0) continue;
        aliveIds.add(m.id);
        this.monsterLastKnownKind.set(m.id, m.kind);

        let puppet = this.monsterPuppets.get(m.id);
        const targetFeet = gridCellFeetPos(m.col, m.row, m.gridW, m.gridH);

        if (!puppet) {
          const spritePath = MONSTER_SPRITE_PATHS[m.kind];
          const tex = this.textureCache.get(spritePath) ?? Texture.WHITE;
          const displaySize =
            m.gridW === 2 ? 184 : m.isMiniBoss ? 114 : m.isElite ? 98 : 88;
          const rx = m.gridW === 2 ? 58 : m.isMiniBoss ? 34 : m.isElite ? 30 : 26;
          const ry = Math.round(rx * 0.36);

          puppet = new GroundedPuppet({
            texture: tex,
            shadowLayer: this.groundShadowLayer,
            worldX: targetFeet.x,
            worldY: targetFeet.y,
            displaySize,
            shadowRadiusX: rx,
            shadowRadiusY: ry,
            isBoss: m.isBoss || m.isMiniBoss,
            isFlying: m.kind === 'fire_bat',
            spawnDelayMs: m.spawnStaggerIndex * 42,
          });
          this.monsterPuppets.set(m.id, puppet);
          this.ySortedWorldLayer.addChild(puppet.root);
          if (tex === Texture.WHITE && spritePath) {
            // v7.1: spawned before its sprite streamed in — swap the texture once it arrives
            const spawned = puppet;
            const monsterId = m.id;
            void Assets.load<Texture>(spritePath)
              .then((loaded) => {
                if (this.destroyed || !loaded) return;
                this.textureCache.set(spritePath, loaded);
                if (this.monsterPuppets.get(monsterId) === spawned) {
                  spawned.setTexture(loaded, getWhiteSilhouetteTexture(loaded));
                }
              })
              .catch(() => {});
          }
        } else {
          // 检测棋盘行军下压，触发抛物线跳跃与落地脚底烟尘！
          const dist = Math.hypot(
            targetFeet.x - puppet.worldX,
            targetFeet.y - puppet.worldY,
          );
          if (dist > 2) {
            puppet.startHopTo(targetFeet.x, targetFeet.y, 350, m.isBoss ? 22 : 16);
            this.spawnSmokeRing(targetFeet.x, targetFeet.y, 2, m.isBoss ? 22 : 11, 0x64748b);
          }
        }

        const inDangerRow =
          m.kind !== 'mimic_chest' && (m.row === 6 || m.row + m.gridH - 1 === 6);
        puppet.syncMonsterHud({
          hp: m.hp,
          maxHp: m.maxHp,
          frozenTurns: m.frozenTurns,
          burnTurns: m.burnTurns,
          hasFrontShield: m.hasFrontShield,
          actionCd: m.actionCd,
          inDangerRow,
          stoneSkinActive: m.stoneSkinActive,
          frostArmorActive: m.frostArmorActive,
          voidEvadeReady: m.voidEvadeReady,
          escapeTurnsLeft: m.escapeTurnsLeft,
          isElite: m.isElite,
          affixes: m.affixes,
          divineShield: m.divineShield,
          berserkTriggered: m.berserkTriggered,
          superconductTurns: m.superconductTurns,
          arcaneVulnTurns: m.arcaneVulnTurns,
          paralyzedTurns: m.paralyzedTurns,
          bossFreezeResistTurns: m.bossFreezeResistTurns,
          breakGauge: m.breakGauge,
          breakMax: m.breakMax,
          bossStunnedTurns: m.bossStunnedTurns,
          phase2Triggered: m.phase2Triggered,
        });
        puppet.update(simDtSec, rawDtSec);
      }
    }

    // 清理未经过死亡事件而直接移除的怪物木偶
    for (const [id, puppet] of this.monsterPuppets) {
      if (!aliveIds.has(id)) {
        puppet.destroy();
        this.monsterPuppets.delete(id);
        this.monsterLastKnownKind.delete(id);
      }
    }
    for (const id of this.monsterLastKnownKind.keys()) {
      if (!aliveIds.has(id)) {
        this.monsterLastKnownKind.delete(id);
      }
    }

    // 3. 推进正在执行 110ms 蓄压沸腾 (0.84x -> 1.25x) 的濒死木偶，到点瞬间触发五层爆散！
    for (let i = this.dyingPuppets.length - 1; i >= 0; i--) {
      const entry = this.dyingPuppets[i];
      if (!entry) continue;
      const readyToPop = entry.puppet.update(simDtSec, rawDtSec);
      if (readyToPop) {
        entry.puppet.destroy();
        this.dyingPuppets.splice(i, 1);
        this.triggerFiveLayerDeathPop(entry.x, entry.y, entry.isBoss, entry.color);
      }
    }
  }

  // ==========================================================================
  // Layer 6: 10 类特效魔球 + MeshRope 彗星丝带拖尾池 + 敌方远程箭矢/治疗波
  // ==========================================================================

  private buildCometRibbonTexture(heightPx = 28): Texture {
    if (typeof document === 'undefined') return Texture.WHITE;
    const w = 128;
    const h = Math.max(6, Math.round(heightPx));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return Texture.WHITE;

    // 纵向柔化边缘 + 横向从头部(x=0)至尾部(x=w)锥形渐隐
    const imgData = ctx.createImageData(w, h);
    const data = imgData.data;
    for (let y = 0; y < h; y++) {
      const ny = Math.abs((y + 0.5) / h - 0.5) * 2; // 0(中心) -> 1(边缘)
      const crossFade = Math.pow(Math.max(0, 1 - ny), 1.8);
      for (let x = 0; x < w; x++) {
        const u = x / (w - 1); // 0(球头) -> 1(彗尾末端)
        const taperWidth = lerp(1.0, 0.15, u);
        const withinTaper = ny <= taperWidth ? Math.pow(1 - ny / taperWidth, 1.5) : 0;
        const alongFade = Math.pow(1 - u, 1.65);
        const alpha = clamp01(crossFade * withinTaper * alongFade);

        const idx = (y * w + x) * 4;
        data[idx] = 255;
        data[idx + 1] = 255;
        data[idx + 2] = 255;
        data[idx + 3] = Math.round(alpha * 235);
      }
    }
    ctx.putImageData(imgData, 0, 0);

    return new Texture({
      source: new CanvasSource({
        resource: canvas,
        scaleMode: 'linear',
        transparent: true,
      }),
      label: `comet_ribbon_trail_${h}`,
    });
  }

  private acquireBallVisual(ball: SimBall): BallVisualSlot {
    let slot = this.freeBallVisualPool.pop();
    if (!slot) {
      const points: Point[] = [];
      for (let i = 0; i < TRAIL_POINTS_COUNT; i++) {
        points.push(new Point(ball.x, ball.y));
      }
      const rope = new MeshRope({
        texture: this.cometTrailTexture,
        points,
        width: 24,
      });
      rope.blendMode = 'add';

      const head = new Graphics();
      const container = new Container();
      let trailGfx: Graphics | null = null;
      if (this.meshRopeSupported) {
        container.addChild(rope, head);
      } else {
        trailGfx = new Graphics();
        container.addChild(trailGfx, head);
      }

      slot = {
        container,
        rope,
        trailGfx,
        points,
        head,
        spinRad: Math.random() * Math.PI * 2,
        baseRopeAlpha: 0.9,
        lastKind: null,
        lastMini: false,
        lastDragon: false,
        lastFrostEnchant: false,
        lastFireEnchant: false,
        lastReturning: false,
      };
    } else {
      for (const pt of slot.points) {
        pt.set(ball.x, ball.y);
      }
    }

    slot.container.visible = true;
    this.projectileAndTrailLayer.addChild(slot.container);
    return slot;
  }

  private decorateBallHead(slot: BallVisualSlot, ball: SimBall): void {
    const r = ball.isMiniClone ? ball.radius * 0.84 : ball.radius;
    const theme = BALL_THEME_COLORS[ball.kind];
    const isDragon = Boolean(ball.isRelicDragonShot);
    const hasFrost = Boolean(ball.tempFrostEnchant);
    const hasFire = Boolean(ball.tempFireEnchant);
    this.drawBallHead(slot.head, ball.kind, r, isDragon, hasFrost, hasFire);

    slot.rope.tint = isDragon
      ? 0xfbbf24
      : hasFire
        ? 0xf97316
        : hasFrost
          ? 0x7dd3fc
          : theme.glow;
    slot.baseRopeAlpha = ball.returning ? 0.45 : isDragon ? 0.98 : 0.9;
    slot.rope.alpha = slot.baseRopeAlpha;
    slot.lastKind = ball.kind;
    slot.lastMini = ball.isMiniClone;
    slot.lastDragon = isDragon;
    slot.lastFrostEnchant = hasFrost;
    slot.lastFireEnchant = hasFire;
    slot.lastReturning = ball.returning;
  }

  private drawBallHead(
    g: Graphics,
    kind: BallKind,
    r: number,
    isDragon = false,
    hasFrostEnchant = false,
    hasFireEnchant = false,
  ): void {
    g.clear();
    const theme = BALL_THEME_COLORS[kind];

    // 永恒双龙圣物齐射光冕
    if (isDragon) {
      g.circle(0, 0, r * 1.98).fill({ color: 0xfbbf24, alpha: 0.28 });
      g.circle(0, 0, r * 1.72).stroke({ color: 0x38bdf8, width: 2.2, alpha: 0.9 });
    }
    if (hasFrostEnchant) {
      g.circle(0, 0, r * 1.65).stroke({ color: 0x7dd3fc, width: 2.2, alpha: 0.9 });
    }
    if (hasFireEnchant) {
      g.circle(0, 0, r * 1.78).stroke({ color: 0xf97316, width: 2.2, alpha: 0.9 });
    }

    // 外层发光晕环
    g.circle(0, 0, r * 1.52).fill({ color: theme.glow, alpha: 0.36 });

    switch (kind) {
      case 'fire': {
        g.circle(0, 0, r * 1.12).fill({ color: 0xef4444 });
        g.poly([-r * 1.3, 0, 0, -r * 0.85, r * 0.9, 0, 0, r * 0.85]).fill({
          color: 0xf97316,
        });
        g.circle(0, 0, r * 0.65).fill({ color: 0xfef08a });
        break;
      }

      case 'ice': {
        g.circle(0, 0, r).fill({ color: 0x38bdf8 });
        for (let i = 0; i < 6; i++) {
          const ang = (i * Math.PI) / 3;
          g.moveTo(0, 0)
            .lineTo(Math.cos(ang) * r * 1.25, Math.sin(ang) * r * 1.25)
            .stroke({ color: 0xe0f2fe, width: 2.5 });
        }
        g.circle(0, 0, r * 0.45).fill({ color: 0xffffff });
        break;
      }

      case 'lightning': {
        g.circle(0, 0, r).fill({ color: 0xfacc15 });
        g.poly([
          -r * 0.3, -r * 1.1,
          r * 0.4, -r * 0.15,
          -r * 0.05, -r * 0.15,
          r * 0.3, r * 1.1,
          -r * 0.4, r * 0.15,
          r * 0.05, r * 0.15,
        ]).fill({ color: 0xffffff });
        break;
      }

      case 'laser_h': {
        g.circle(0, 0, r * 0.95).fill({ color: 0xe879f9 });
        g.roundRect(-r * 1.45, -3, r * 2.9, 6, 3).fill({ color: 0xffffff });
        break;
      }

      case 'laser_v': {
        g.circle(0, 0, r * 0.95).fill({ color: 0x2dd4bf });
        g.roundRect(-3, -r * 1.45, 6, r * 2.9, 3).fill({ color: 0xffffff });
        break;
      }

      case 'drill': {
        // 钻头朝 +X 绘制，每帧按速度向量实时旋转
        g.poly([r * 1.45, 0, -r * 0.9, -r * 0.88, -r * 0.55, 0, -r * 0.9, r * 0.88])
          .fill({ color: 0xfbbf24 })
          .stroke({ color: 0x78350f, width: 2 });
        g.poly([r * 1.1, 0, -r * 0.35, -r * 0.45, -r * 0.35, r * 0.45]).fill({
          color: 0xfef9c3,
        });
        break;
      }

      case 'blackhole': {
        g.circle(0, 0, r * 1.24).stroke({ color: 0xa855f7, width: 3.2, alpha: 0.92 });
        g.circle(0, 0, r * 0.88).fill({ color: 0x090514 });
        g.circle(r * 0.3, -r * 0.3, r * 0.22).fill({ color: 0xe9d5ff, alpha: 0.85 });
        break;
      }

      case 'sniper': {
        g.poly([r * 1.4, 0, -r * 0.95, -r * 0.78, -r * 0.45, 0, -r * 0.95, r * 0.78])
          .fill({ color: 0xf43f5e })
          .stroke({ color: 0xfef08a, width: 1.8 });
        g.circle(0, 0, r * 0.36).fill({ color: 0xffffff });
        break;
      }

      case 'split': {
        g.circle(0, 0, r * 0.95).fill({ color: 0x10b981 });
        g.circle(-r * 0.32, 0, r * 0.42).fill({ color: 0xd1fae5 });
        g.circle(r * 0.32, 0, r * 0.42).fill({ color: 0xd1fae5 });
        break;
      }

      // --- 5 种双球觉醒合体魔球 ---
      case 'blizzard': {
        // 极寒雷暴：冰蓝晶核 + 六棱冰针 + 亮黄闪电雷冠环
        g.circle(0, 0, r * 1.32).stroke({ color: 0xfacc15, width: 2.6, alpha: 0.95 });
        for (let i = 0; i < 6; i++) {
          const ang = (i * Math.PI) / 3;
          g.moveTo(0, 0)
            .lineTo(Math.cos(ang) * r * 1.46, Math.sin(ang) * r * 1.46)
            .stroke({ color: i % 2 === 0 ? 0xfacc15 : 0x7dd3fc, width: 2.6 });
        }
        g.circle(0, 0, r * 1.02)
          .fill({ color: 0x38bdf8 })
          .stroke({ color: 0x0284c7, width: 2 });
        g.poly([
          -r * 0.28, -r * 0.95,
          r * 0.38, -r * 0.12,
          -r * 0.04, -r * 0.12,
          r * 0.28, r * 0.95,
          -r * 0.38, r * 0.12,
          r * 0.04, r * 0.12,
        ]).fill({ color: 0xfacc15 });
        g.circle(0, 0, r * 0.44).fill({ color: 0xe0f2fe });
        break;
      }

      case 'meteor': {
        // 陨星子母：双子伴飞火环 + 熔赤岩核 + 炽金耀斑
        g.ellipse(0, 0, r * 1.56, r * 0.64).stroke({
          color: 0xdc2626,
          width: 2.8,
          alpha: 0.92,
        });
        g.circle(-r * 1.52, 0, r * 0.36).fill({ color: 0xfef08a });
        g.circle(r * 1.52, 0, r * 0.36).fill({ color: 0xfef08a });
        g.circle(0, 0, r * 1.08)
          .fill({ color: 0xdc2626 })
          .stroke({ color: 0x7f1d1d, width: 2 });
        g.circle(0, 0, r * 0.78).fill({ color: 0xf97316 });
        g.circle(-r * 0.16, -r * 0.16, r * 0.48).fill({ color: 0xfef08a });
        break;
      }

      case 'cross_laser': {
        // 圣十字光：品红+青绿正交四芒圣十字星 + 纯白棱晶核心
        g.roundRect(-r * 1.65, -3.5, r * 3.3, 7, 3.5).fill({ color: 0xf472b6 });
        g.roundRect(-3.5, -r * 1.65, 7, r * 3.3, 3.5).fill({ color: 0x2dd4bf });
        g.poly([0, -r * 1.05, r * 1.05, 0, 0, r * 1.05, -r * 1.05, 0])
          .fill({ color: 0xf472b6, alpha: 0.85 })
          .stroke({ color: 0x2dd4bf, width: 2.2 });
        g.roundRect(-r * 1.3, -1.8, r * 2.6, 3.6, 1.8).fill({ color: 0xffffff });
        g.roundRect(-1.8, -r * 1.3, 3.6, r * 2.6, 1.8).fill({ color: 0xffffff });
        g.circle(0, 0, r * 0.5).fill({ color: 0xffffff });
        break;
      }

      case 'god_lance': {
        // 弑神穿云箭：朝 +X 修长黄金神枪头 + 赤红破甲双翼 + 白金枪脊
        g.poly([
          r * 1.75, 0,
          -r * 0.2, -r * 0.98,
          -r * 1.15, -r * 0.65,
          -r * 0.65, 0,
          -r * 1.15, r * 0.65,
          -r * 0.2, r * 0.98,
        ])
          .fill({ color: 0xef4444 })
          .stroke({ color: 0x450a0a, width: 2 });
        g.poly([r * 1.78, 0, -r * 0.45, -r * 0.56, -r * 0.2, 0, -r * 0.45, r * 0.56])
          .fill({ color: 0xfbbf24 })
          .stroke({ color: 0x78350f, width: 1.6 });
        g.poly([r * 1.45, 0, -r * 0.2, -r * 0.25, -r * 0.2, r * 0.25]).fill({
          color: 0xfef9c3,
        });
        break;
      }

      case 'supernova': {
        // 坍缩新星：八芒烈日日冕环 + 紫晶引力环 + 奇点纯白恒星核
        for (let i = 0; i < 8; i++) {
          const ang = (i * Math.PI) / 4;
          const nextAng = ang + Math.PI / 8;
          const prevAng = ang - Math.PI / 8;
          g.poly([
            Math.cos(ang) * r * 1.62,
            Math.sin(ang) * r * 1.62,
            Math.cos(nextAng) * r * 1.05,
            Math.sin(nextAng) * r * 1.05,
            Math.cos(prevAng) * r * 1.05,
            Math.sin(prevAng) * r * 1.05,
          ]).fill({ color: i % 2 === 0 ? 0xf97316 : 0xa855f7 });
        }
        g.circle(0, 0, r * 1.18)
          .fill({ color: 0x3b0764 })
          .stroke({ color: 0xa855f7, width: 2.8 });
        g.circle(0, 0, r * 0.82).stroke({ color: 0xf97316, width: 2.4 });
        g.circle(0, 0, r * 0.56).fill({ color: 0xffffff });
        break;
      }

      case 'frostfire_orb': {
        // 霜火融爆球：冰青+熔橙太极双生异色魔核 + 冰焰交织棱芒
        g.circle(0, 0, r * 1.32).stroke({ color: 0xfef08a, width: 2.2, alpha: 0.9 });
        for (let i = 0; i < 6; i++) {
          const ang = (i * Math.PI) / 3;
          g.moveTo(0, 0)
            .lineTo(Math.cos(ang) * r * 1.48, Math.sin(ang) * r * 1.48)
            .stroke({
              color: i % 2 === 0 ? 0x38bdf8 : 0xf97316,
              width: 2.6,
              cap: 'round',
            });
        }
        g.arc(0, 0, r * 1.04, -Math.PI * 0.5, Math.PI * 0.5)
          .lineTo(0, 0)
          .closePath()
          .fill({ color: 0xf97316 });
        g.arc(0, 0, r * 1.04, Math.PI * 0.5, Math.PI * 1.5)
          .lineTo(0, 0)
          .closePath()
          .fill({ color: 0x38bdf8 });
        g.circle(0, 0, r * 1.04).stroke({ color: 0x0f172a, width: 2 });
        g.circle(-r * 0.34, -r * 0.2, r * 0.34).fill({ color: 0xe0f2fe });
        g.circle(r * 0.34, r * 0.2, r * 0.34).fill({ color: 0xfef08a });
        g.poly([0, -r * 0.52, r * 0.24, 0, 0, r * 0.52, -r * 0.24, 0]).fill({
          color: 0xffffff,
        });
        break;
      }

      case 'railgun_pulse': {
        // 磁轨脉冲球：朝 +X 超导双磁轨翼 + 电弧青紫等离子梭核
        g.roundRect(-r * 1.25, -r * 1.05, r * 2.2, r * 0.36, 3)
          .fill({ color: 0xa855f7 })
          .stroke({ color: 0x1e1b4b, width: 1.5 });
        g.roundRect(-r * 1.25, r * 0.69, r * 2.2, r * 0.36, 3)
          .fill({ color: 0xa855f7 })
          .stroke({ color: 0x1e1b4b, width: 1.5 });
        g.poly([r * 1.72, 0, -r * 0.55, -r * 0.62, -r * 1.1, 0, -r * 0.55, r * 0.62])
          .fill({ color: 0x22d3ee })
          .stroke({ color: 0xc084fc, width: 2 });
        g.poly([r * 1.38, 0, -r * 0.35, -r * 0.32, -r * 0.35, r * 0.32]).fill({
          color: 0xffffff,
        });
        break;
      }

      case 'magma_drill': {
        // 熔芯破城钻：朝 +X 锯齿赤金破甲钻头 + 熔岩尾翼与白炽钻尖
        g.poly([
          r * 1.72, 0,
          r * 0.35, -r * 0.82,
          -r * 1.05, -r * 1.02,
          -r * 0.68, 0,
          -r * 1.05, r * 1.02,
          r * 0.35, r * 0.82,
        ])
          .fill({ color: 0xdc2626 })
          .stroke({ color: 0x450a0a, width: 2.2, join: 'round' });
        g.poly([r * 1.58, 0, -r * 0.42, -r * 0.58, -r * 0.18, 0, -r * 0.42, r * 0.58])
          .fill({ color: 0xf97316 })
          .stroke({ color: 0x7c2d12, width: 1.5 });
        g.moveTo(-r * 0.3, -r * 0.48)
          .lineTo(r * 0.45, 0)
          .lineTo(-r * 0.3, r * 0.48)
          .stroke({ color: 0xfbbf24, width: 2.4, cap: 'round', join: 'round' });
        g.poly([r * 1.42, 0, r * 0.25, -r * 0.24, r * 0.25, r * 0.24]).fill({
          color: 0xfef08a,
        });
        break;
      }

      case 'normal':
      default: {
        g.circle(0, 0, r)
          .fill({ color: 0x38bdf8 })
          .stroke({ color: 0xe0f2fe, width: 2 });
        g.circle(-r * 0.26, -r * 0.26, r * 0.42).fill({ color: 0xffffff, alpha: 0.92 });
        break;
      }
    }
  }

  /** Tapered polyline stand-in for the MeshRope comet trail on the Canvas2D renderer. */
  private drawCanvasFallbackTrail(slot: BallVisualSlot, slim: boolean): void {
    const g = slot.trailGfx;
    if (!g) return;
    g.clear();
    const pts = slot.points;
    const color = slot.rope.tint;
    const baseWidth = slim ? 12 : 22;
    const n = pts.length;
    for (let p = 1; p < n; p++) {
      const a = pts[p - 1];
      const c = pts[p];
      if (!a || !c) continue;
      const t = 1 - p / n;
      g.moveTo(a.x, a.y)
        .lineTo(c.x, c.y)
        .stroke({ width: Math.max(1, baseWidth * t), color, alpha: slot.rope.alpha * t, cap: 'round' });
    }
  }

  private updateBallsAndMeshRopes(simDtSec: number): void {
    const state = this.state;
    const seenIds = this.scratchAliveBallIds;
    seenIds.clear();

    if (state) {
      const attenuateDensity = this.lowVfxMode || state.balls.length > 12;
      let activeRank = 0;

      for (let i = 0; i < state.balls.length; i++) {
        const b = state.balls[i];
        if (!b || !b.active) continue;
        seenIds.add(b.id);

        let slot = this.activeBallVisuals.get(b.id);
        if (!slot) {
          slot = this.acquireBallVisual(b);
          this.activeBallVisuals.set(b.id, slot);
        }

        const isDragon = Boolean(b.isRelicDragonShot);
        const hasFrost = Boolean(b.tempFrostEnchant);
        const hasFire = Boolean(b.tempFireEnchant);
        if (
          slot.lastKind !== b.kind ||
          slot.lastMini !== b.isMiniClone ||
          slot.lastDragon !== isDragon ||
          slot.lastFrostEnchant !== hasFrost ||
          slot.lastFireEnchant !== hasFire ||
          slot.lastReturning !== b.returning
        ) {
          this.decorateBallHead(slot, b);
        }

        // 高密度齐射 (>12球) 或低特效模式下：次级弹珠彗尾宽度与透明度自动衰减 ×0.48，杜绝全屏加法过曝白盲！
        const isSecondaryBall =
          activeRank > 0 || Boolean(b.isMiniClone) || Boolean(b.isCloneGateCopy);
        activeRank++;
        if (attenuateDensity && isSecondaryBall) {
          if (slot.rope.texture !== this.cometTrailSlimTexture) {
            slot.rope.texture = this.cometTrailSlimTexture;
          }
          slot.rope.alpha = slot.baseRopeAlpha * 0.48;
        } else {
          if (slot.rope.texture !== this.cometTrailTexture) {
            slot.rope.texture = this.cometTrailTexture;
          }
          slot.rope.alpha = slot.baseRopeAlpha;
        }

        // 更新 MeshRope 10 节点丝滑彗星轨迹
        const pts = slot.points;
        if (simDtSec > 0) {
          for (let p = pts.length - 1; p >= 1; p--) {
            const curr = pts[p];
            const prev = pts[p - 1];
            if (curr && prev) {
              curr.set(lerp(curr.x, prev.x, 0.78), lerp(curr.y, prev.y, 0.78));
            }
          }
          const headPt = pts[0];
          if (headPt) {
            headPt.set(b.x, b.y);
          }
        }
        if (slot.trailGfx) {
          this.drawCanvasFallbackTrail(slot, attenuateDensity && isSecondaryBall);
        }

        slot.head.position.set(b.x, b.y);
        if (
          b.kind === 'drill' ||
          b.kind === 'sniper' ||
          b.kind === 'god_lance' ||
          b.kind === 'railgun_pulse' ||
          b.kind === 'magma_drill'
        ) {
          slot.head.rotation = Math.atan2(b.vy, b.vx);
        } else if (
          b.kind === 'ice' ||
          b.kind === 'blackhole' ||
          b.kind === 'split' ||
          b.kind === 'blizzard' ||
          b.kind === 'meteor' ||
          b.kind === 'supernova' ||
          b.kind === 'frostfire_orb'
        ) {
          slot.spinRad += simDtSec * 9.5;
          slot.head.rotation = slot.spinRad;
        } else {
          slot.head.rotation = 0;
        }
      }
    }

    // 回收已落地的弹珠视觉槽位至对象池
    for (const [id, slot] of this.activeBallVisuals) {
      if (!seenIds.has(id)) {
        slot.container.visible = false;
        this.projectileAndTrailLayer.removeChild(slot.container);
        this.freeBallVisualPool.push(slot);
        this.activeBallVisuals.delete(id);
      }
    }
  }

  private updateEnemyProjectiles(): void {
    const g = this.enemyProjectileGraphics;
    g.clear();
    const state = this.state;
    if (!state || state.enemyProjectiles.length === 0) return;

    for (let i = 0; i < state.enemyProjectiles.length; i++) {
      const p = state.enemyProjectiles[i];
      if (!p) continue;
      const t = clamp01(p.progress);
      const ang = Math.atan2(p.targetY - p.startY, p.targetX - p.startX);
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);

      if (p.kind === 'heal_beam') {
        // 哥布林萨满翠绿治疗光束与上升十字光点
        g.moveTo(p.startX, p.startY - 32)
          .lineTo(p.targetX, p.targetY - 32)
          .stroke({ color: 0x4ade80, width: 9 * (1 - t * 0.5), alpha: 0.42 });
        g.moveTo(p.startX, p.startY - 32)
          .lineTo(p.targetX, p.targetY - 32)
          .stroke({ color: 0xdcfce7, width: 3, alpha: 0.92 });
        g.circle(p.x, p.y - 32, 11).fill({ color: 0x4ade80, alpha: 0.85 });
        continue;
      }

      if (p.kind === 'fire_arrow') {
        // 旋转破空烈焰箭矢
        const tipX = p.x + cos * 16;
        const tipY = p.y + sin * 16;
        const tailX = p.x - cos * 18;
        const tailY = p.y - sin * 18;
        const nx = -sin;
        const ny = cos;

        g.moveTo(tailX - cos * 14, tailY - sin * 14)
          .lineTo(tipX, tipY)
          .stroke({ color: 0xf97316, width: 7, alpha: 0.45, cap: 'round' });
        g.moveTo(tailX, tailY)
          .lineTo(tipX, tipY)
          .stroke({ color: 0xfef08a, width: 3.2, cap: 'round' });
        g.poly([
          tipX + cos * 5,
          tipY + sin * 5,
          tipX - cos * 9 + nx * 6,
          tipY - sin * 9 + ny * 6,
          tipX - cos * 9 - nx * 6,
          tipY - sin * 9 - ny * 6,
        ]).fill({ color: 0xff2d55 });
      } else if (p.kind === 'frost_bolt') {
        // 寒霜女巫冰蓝棱晶破魔冰枪头
        const tipX = p.x + cos * 18;
        const tipY = p.y + sin * 18;
        const tailX = p.x - cos * 18;
        const tailY = p.y - sin * 18;
        const nx = -sin;
        const ny = cos;

        g.moveTo(tailX - cos * 14, tailY - sin * 14)
          .lineTo(tipX, tipY)
          .stroke({ color: 0x38bdf8, width: 8.5, alpha: 0.42, cap: 'round' });
        g.moveTo(tailX, tailY)
          .lineTo(tipX, tipY)
          .stroke({ color: 0xe0f2fe, width: 3.2, cap: 'round' });
        g.poly([
          tipX + cos * 6,
          tipY + sin * 6,
          p.x + nx * 7.5,
          p.y + ny * 7.5,
          tailX + cos * 4,
          tailY + sin * 4,
          p.x - nx * 7.5,
          p.y - ny * 7.5,
        ])
          .fill({ color: 0x38bdf8 })
          .stroke({ color: 0x0284c7, width: 2 });
        g.poly([
          tipX + cos * 3,
          tipY + sin * 3,
          p.x + nx * 3.6,
          p.y + ny * 3.6,
          p.x - cos * 5,
          p.y - sin * 5,
          p.x - nx * 3.6,
          p.y - ny * 3.6,
        ]).fill({ color: 0xffffff });
      } else if (p.kind === 'shadow_orb') {
        // 死灵师 / 巫妖暗紫追踪魔球
        g.circle(p.x - cos * 10, p.y - sin * 10, 13).fill({
          color: 0x9333ea,
          alpha: 0.38,
        });
        g.circle(p.x, p.y, 12)
          .fill({ color: 0x1e1b4b })
          .stroke({ color: 0xc084fc, width: 3 });
        g.circle(p.x, p.y, 5).fill({ color: 0xf5d0fe });
      } else if (p.kind === 'boss_magma') {
        // 熔岩牛魔王招牌技：裂地熔岩火球
        const arcLift = 4 * t * (1 - t) * 68;
        g.ellipse(p.x, p.y, 22, 9).fill({ color: 0x450a0a, alpha: 0.5 });
        const by = p.y - arcLift;
        g.circle(p.x - cos * 12, by - sin * 12, 22).fill({ color: 0xf97316, alpha: 0.34 });
        g.circle(p.x, by, 19)
          .fill({ color: 0xdc2626 })
          .stroke({ color: 0xfde047, width: 3.5 });
        g.circle(p.x, by, 9).fill({ color: 0xfef9c3 });
      } else if (p.kind === 'boss_breath') {
        // 极寒骨龙招牌技：极寒龙息冰晶弹
        const nx = -sin;
        const ny = cos;
        g.moveTo(p.x - cos * 30, p.y - sin * 30)
          .lineTo(p.x + cos * 18, p.y + sin * 18)
          .stroke({ color: 0x38bdf8, width: 16, alpha: 0.34, cap: 'round' });
        g.poly([
          p.x + cos * 22,
          p.y + sin * 22,
          p.x + nx * 13,
          p.y + ny * 13,
          p.x - cos * 20,
          p.y - sin * 20,
          p.x - nx * 13,
          p.y - ny * 13,
        ])
          .fill({ color: 0x0ea5e9 })
          .stroke({ color: 0xe0f2fe, width: 3 });
        g.circle(p.x, p.y, 6).fill({ color: 0xffffff });
      } else if (p.kind === 'boss_laser') {
        // 磁暴泰坦招牌技：过载星核射线弹
        g.moveTo(p.x - cos * 36, p.y - sin * 36)
          .lineTo(p.x + cos * 22, p.y + sin * 22)
          .stroke({ color: 0x22d3ee, width: 14, alpha: 0.42, cap: 'round' });
        g.moveTo(p.x - cos * 26, p.y - sin * 26)
          .lineTo(p.x + cos * 22, p.y + sin * 22)
          .stroke({ color: 0xf0abfc, width: 7, alpha: 0.9, cap: 'round' });
        g.moveTo(p.x - cos * 18, p.y - sin * 18)
          .lineTo(p.x + cos * 20, p.y + sin * 20)
          .stroke({ color: 0xffffff, width: 3, cap: 'round' });
        g.circle(p.x + cos * 16, p.y + sin * 16, 8)
          .fill({ color: 0xffffff })
          .stroke({ color: 0x22d3ee, width: 2.5 });
      } else if (p.kind === 'boss_sunray') {
        // 太阳法老招牌技：耀日神罚破盾矛 (2× 破盾)
        const nx = -sin;
        const ny = cos;
        g.circle(p.x, p.y, 22).fill({ color: 0xfacc15, alpha: 0.3 });
        g.moveTo(p.x - cos * 34, p.y - sin * 34)
          .lineTo(p.x + cos * 24, p.y + sin * 24)
          .stroke({ color: 0xf59e0b, width: 11, alpha: 0.65, cap: 'round' });
        g.poly([
          p.x + cos * 26,
          p.y + sin * 26,
          p.x - cos * 8 + nx * 11,
          p.y - sin * 8 + ny * 11,
          p.x - cos * 20,
          p.y - sin * 20,
          p.x - cos * 8 - nx * 11,
          p.y - sin * 8 - ny * 11,
        ])
          .fill({ color: 0xfef08a })
          .stroke({ color: 0xd97706, width: 2.8 });
        g.circle(p.x, p.y, 6).fill({ color: 0xffffff });
      } else {
        // 首领高抛巨岩/陨石 (带抛物线腾空与地面落点阴影)
        const arcLift = 4 * t * (1 - t) * 95;
        g.ellipse(p.x, p.y, 24, 10).fill({ color: 0x090612, alpha: 0.48 });
        const by = p.y - arcLift;
        g.circle(p.x, by, 24).fill({ color: 0xf97316, alpha: 0.42 });
        g.circle(p.x, by, 18)
          .fill({ color: 0x7c2d12 })
          .stroke({ color: 0xfbbf24, width: 3.5 });
        g.circle(p.x - 4, by - 4, 6).fill({ color: 0xfef08a });
      }
    }
  }

  // ==========================================================================
  // Layer 7: 加法混合受击尖刺火花、贯穿激光、闪电链、五层死亡爆散与升天幽魂
  // ==========================================================================

  private spawnDirectionalSparks(
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    count: number,
    color: number,
    coneHalfAngleRad: number,
  ): void {
    const highBallDensity = (this.state?.balls.length ?? 0) > 12;
    const sparkScale = this.lowVfxMode ? 0.25 : highBallDensity ? 0.5 : 1;
    const effectiveCount = Math.max(1, Math.round(count * sparkScale));
    const maxCap = this.lowVfxMode ? 64 : highBallDensity ? 120 : 220;

    const baseAng = Math.atan2(dirY, dirX);
    for (let i = 0; i < effectiveCount; i++) {
      if (this.sparkParticles.length >= maxCap) break;
      const ang = baseAng + (Math.random() * 2 - 1) * coneHalfAngleRad;
      const spd = 160 + Math.random() * 320;
      this.sparkParticles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 3.5 + Math.random() * 4.5,
        color,
        ageMs: 0,
        lifeMs: 130 + Math.random() * 110,
        isSpike: i % 2 === 0,
      });
    }
  }

  private spawnShockwaveRing(
    x: number,
    y: number,
    maxRadius: number,
    color: number,
    lifeMs: number,
    filledFlash: boolean,
  ): void {
    if (this.shockwaveRings.length >= 48) return;
    this.shockwaveRings.push({
      x,
      y,
      maxRadius,
      color,
      ageMs: 0,
      lifeMs,
      filledFlash,
    });
  }

  private spawnSmokeRing(
    x: number,
    y: number,
    count: number,
    spreadRadius: number,
    color: number,
  ): void {
    for (let i = 0; i < count; i++) {
      if (this.smokePoofs.length >= 90) break;
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.6;
      const spd = 28 + Math.random() * 55;
      this.smokePoofs.push({
        x: x + Math.cos(ang) * (spreadRadius * 0.25),
        y: y + Math.sin(ang) * (spreadRadius * 0.18),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.6 - 18,
        startR: 7 + Math.random() * 6,
        endR: 18 + Math.random() * 12,
        color,
        ageMs: 0,
        lifeMs: 320 + Math.random() * 140,
      });
    }
  }

  /**
   * 完整五层蓄压爆散死亡演出 (5-Layer Death Pop)：
   * 1. 核心纯白爆闪 + 2. 扩散冲击波环 + 3. 7颗带假Z轴重力弹跳落地的旋转碎块
   * + 4. 卡通烟雾团 + 5. 蜿蜒升天的小幽魂 + 地面浅淡永久残迹
   */
  private triggerFiveLayerDeathPop(
    x: number,
    y: number,
    isBoss: boolean,
    themeColor: number,
  ): void {
    const centerY = y - (isBoss ? 52 : 28);

    // 地面永久焦痕印记
    this.stampFloorScorch(x, y, isBoss ? 86 : 44, themeColor);

    // Layer 1 & 2: 核心闪光盘 + 扩散冲击波环
    this.spawnShockwaveRing(
      x,
      centerY,
      isBoss ? 145 : 68,
      themeColor,
      isBoss ? 360 : 250,
      true,
    );
    this.spawnDirectionalSparks(
      x,
      centerY,
      0,
      -1,
      isBoss ? 22 : 12,
      themeColor,
      Math.PI,
    );

    // Layer 3: 7 颗（首领 12 颗）假 Z 轴重力弹跳旋转多边形碎块
    const shardCount = isBoss ? 12 : 7;
    for (let i = 0; i < shardCount; i++) {
      if (this.deathShards.length >= 84) break;
      const ang = (i / shardCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const spd = (isBoss ? 120 : 78) + Math.random() * 95;
      const r = (isBoss ? 9 : 6) + Math.random() * 4;

      const shardG = new Graphics();
      shardG
        .poly([-r, -r * 0.6, r * 0.8, -r * 0.9, r, r * 0.7, -r * 0.5, r * 0.85])
        .fill({ color: i % 3 === 0 ? 0xffffff : themeColor })
        .stroke({ color: 0x120d1d, width: 1.8 });

      const shadowG = new Graphics();
      shadowG.ellipse(0, 0, r * 0.95, r * 0.42).fill({ color: 0x0a0d1c, alpha: 0.45 });

      this.projectileAndTrailLayer.addChild(shadowG, shardG);
      this.groundShadowLayer.attach(shadowG);

      this.deathShards.push({
        graphic: shardG,
        shadow: shadowG,
        x,
        y,
        z: isBoss ? 36 : 20,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.58,
        vz: 185 + Math.random() * 145,
        vRot: (Math.random() < 0.5 ? -1 : 1) * (8 + Math.random() * 10),
        ageMs: 0,
        lifeMs: 660 + Math.random() * 180,
      });
    }

    // Layer 4: 5 团扩散卡通烟雾
    this.spawnSmokeRing(x, centerY, isBoss ? 8 : 5, isBoss ? 48 : 24, 0xd8b4fe);

    // Layer 5: 袅袅蜿蜒升天的小幽魂 (Soul Wisp)
    this.soulWisps.push({
      startX: x,
      startY: centerY,
      phase: Math.random() * Math.PI * 2,
      color: themeColor,
      ageMs: 0,
      lifeMs: 740,
    });
  }

  private updateAdditiveAndDeathVfx(vfxDtSec: number, rawDtSec: number): void {
    const dtMs = vfxDtSec * 1000;
    const rawMs = rawDtSec * 1000;
    const addG = this.additiveDynamicGraphics;
    const smokeG = this.smokeAndWispGraphics;
    addG.clear();
    smokeG.clear();

    const capAdditiveGlare = this.lowVfxMode || (this.state?.balls.length ?? 0) > 12;

    // 1. 冲击波环与核心白光爆闪（高密度 >12 球或低特效模式下钳制加法混合 alpha <= 0.38 防白盲！）
    for (let i = this.shockwaveRings.length - 1; i >= 0; i--) {
      const ring = this.shockwaveRings[i];
      if (!ring) continue;
      ring.ageMs += rawMs;
      if (ring.ageMs >= ring.lifeMs) {
        this.shockwaveRings.splice(i, 1);
        continue;
      }
      const p = clamp01(ring.ageMs / ring.lifeMs);
      const radius = ring.maxRadius * Easing.expoOutN(p);
      const alpha = 1 - p;

      if (ring.filledFlash && p < 0.36) {
        const flashA = 1 - p / 0.36;
        const rawFlashAlpha = flashA * 0.85;
        addG
          .circle(ring.x, ring.y, ring.maxRadius * 0.52 * (0.6 + p))
          .fill({
            color: 0xffffff,
            alpha: capAdditiveGlare ? Math.min(0.38, rawFlashAlpha) : rawFlashAlpha,
          });
      }
      const rawRingAlpha = alpha * 0.92;
      addG.circle(ring.x, ring.y, Math.max(2, radius)).stroke({
        color: ring.color,
        width: Math.max(1.5, 8 * (1 - p)),
        alpha: capAdditiveGlare ? Math.min(0.38, rawRingAlpha) : rawRingAlpha,
      });
    }

    // 2. 全行/全列霓虹贯穿激光束
    for (let i = this.laserBeams.length - 1; i >= 0; i--) {
      const beam = this.laserBeams[i];
      if (!beam) continue;
      beam.ageMs += rawMs;
      if (beam.ageMs >= beam.lifeMs) {
        this.laserBeams.splice(i, 1);
        continue;
      }
      const p = clamp01(beam.ageMs / beam.lifeMs);
      const inv = 1 - p;
      addG
        .moveTo(beam.x1, beam.y1)
        .lineTo(beam.x2, beam.y2)
        .stroke({ color: beam.color, width: 28 * inv, alpha: 0.55 * inv, cap: 'round' });
      addG
        .moveTo(beam.x1, beam.y1)
        .lineTo(beam.x2, beam.y2)
        .stroke({ color: 0xffffff, width: 10 * inv, alpha: 0.98 * inv, cap: 'round' });
    }

    // 3. 多段折线跳跃闪电链
    for (let i = this.lightningChains.length - 1; i >= 0; i--) {
      const lc = this.lightningChains[i];
      if (!lc) continue;
      lc.ageMs += rawMs;
      if (lc.ageMs >= lc.lifeMs) {
        this.lightningChains.splice(i, 1);
        continue;
      }
      const inv = 1 - clamp01(lc.ageMs / lc.lifeMs);

      for (let s = 0; s < lc.chain.length - 1; s++) {
        const a = lc.chain[s];
        const b = lc.chain[s + 1];
        if (!a || !b) continue;

        const steps = 6;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;

        const polyPts: Vec2[] = [{ x: a.x, y: a.y }];
        for (let k = 1; k < steps; k++) {
          const frac = k / steps;
          const jitter = (Math.random() * 2 - 1) * 14;
          polyPts.push({
            x: a.x + dx * frac + nx * jitter,
            y: a.y + dy * frac + ny * jitter,
          });
        }
        polyPts.push({ x: b.x, y: b.y });

        const firstPt = polyPts[0];
        if (!firstPt) continue;

        addG.moveTo(firstPt.x, firstPt.y);
        for (let k = 1; k < polyPts.length; k++) {
          const pt = polyPts[k];
          if (pt) addG.lineTo(pt.x, pt.y);
        }
        addG.stroke({ color: 0x38bdf8, width: 9 * inv, alpha: 0.65 * inv });

        addG.moveTo(firstPt.x, firstPt.y);
        for (let k = 1; k < polyPts.length; k++) {
          const pt = polyPts[k];
          if (pt) addG.lineTo(pt.x, pt.y);
        }
        addG.stroke({ color: 0xfef9c3, width: 3.2 * inv, alpha: 0.98 * inv });
      }
    }

    // 3B. 伴飞魔宠自动施法元素流光飞弹束
    for (let i = this.petSkillBolts.length - 1; i >= 0; i--) {
      const bolt = this.petSkillBolts[i];
      if (!bolt) continue;
      bolt.ageMs += rawMs;
      if (bolt.ageMs >= bolt.lifeMs) {
        this.petSkillBolts.splice(i, 1);
        continue;
      }
      const p = clamp01(bolt.ageMs / bolt.lifeMs);
      const inv = 1 - p;
      const headT = clamp01(p * 1.45);
      const tailT = clamp01((p - 0.28) * 1.4);

      const hx = lerp(bolt.startX, bolt.targetX, headT);
      const hy = lerp(bolt.startY, bolt.targetY, headT);
      const tx = lerp(bolt.startX, bolt.targetX, tailT);
      const ty = lerp(bolt.startY, bolt.targetY, tailT);

      addG
        .moveTo(tx, ty)
        .lineTo(hx, hy)
        .stroke({ color: bolt.color, width: 16 * inv, alpha: 0.62 * inv, cap: 'round' });
      addG
        .moveTo(tx, ty)
        .lineTo(hx, hy)
        .stroke({ color: 0xffffff, width: 6.5 * inv, alpha: 0.96 * inv, cap: 'round' });
      addG.circle(hx, hy, 11 * (0.7 + 0.3 * inv)).fill({ color: bolt.color, alpha: 0.72 * inv });
      addG.circle(hx, hy, 5.5 * (0.7 + 0.3 * inv)).fill({ color: 0xffffff, alpha: 0.98 * inv });
    }

    // 3C. 暗影刺客极速瞬移紫黑残影流光斩
    for (let i = this.blinkStreaks.length - 1; i >= 0; i--) {
      const bs = this.blinkStreaks[i];
      if (!bs) continue;
      bs.ageMs += rawMs;
      if (bs.ageMs >= bs.lifeMs) {
        this.blinkStreaks.splice(i, 1);
        continue;
      }
      const p = clamp01(bs.ageMs / bs.lifeMs);
      const inv = 1 - p;
      smokeG
        .moveTo(bs.fromX, bs.fromY)
        .lineTo(bs.toX, bs.toY)
        .stroke({ color: 0x3b0764, width: 24 * inv, alpha: 0.58 * inv, cap: 'round' });
      addG
        .moveTo(bs.fromX, bs.fromY)
        .lineTo(bs.toX, bs.toY)
        .stroke({ color: 0xa855f7, width: 14 * inv, alpha: 0.72 * inv, cap: 'round' });
      addG
        .moveTo(lerp(bs.fromX, bs.toX, p * 0.35), lerp(bs.fromY, bs.toY, p * 0.35))
        .lineTo(bs.toX, bs.toY)
        .stroke({ color: 0xf5d0fe, width: 4.5 * inv, alpha: 0.96 * inv, cap: 'round' });
    }

    // 3D. 星界虫洞折跃时空弧光丝带
    for (let i = this.portalWarpStreaks.length - 1; i >= 0; i--) {
      const pw = this.portalWarpStreaks[i];
      if (!pw) continue;
      pw.ageMs += rawMs;
      if (pw.ageMs >= pw.lifeMs) {
        this.portalWarpStreaks.splice(i, 1);
        continue;
      }
      const p = clamp01(pw.ageMs / pw.lifeMs);
      const inv = 1 - p;
      const midX = (pw.fromX + pw.toX) * 0.5 + Math.sin(p * Math.PI * 2) * 28;
      const midY = (pw.fromY + pw.toY) * 0.5 - 32;
      addG
        .moveTo(pw.fromX, pw.fromY)
        .quadraticCurveTo(midX, midY, pw.toX, pw.toY)
        .stroke({ color: 0xa855f7, width: 16 * inv, alpha: 0.52 * inv, cap: 'round' });
      addG
        .moveTo(pw.fromX, pw.fromY)
        .quadraticCurveTo(midX, midY, pw.toX, pw.toY)
        .stroke({ color: 0x38bdf8, width: 8 * inv, alpha: 0.78 * inv, cap: 'round' });
      addG
        .moveTo(pw.fromX, pw.fromY)
        .quadraticCurveTo(midX, midY, pw.toX, pw.toY)
        .stroke({ color: 0xfef08a, width: 3 * inv, alpha: 0.96 * inv, cap: 'round' });
    }

    // 3E. 6 位秘术法师全屏奥义超新星 PixiJS v8 演出 (星穹矩阵 / 永冻冰封界 / 炎狱天火雨 / 千影瞬狱斩 / 天罚神雷十字 / 坍缩奇点回溯)
    for (let i = this.mageUltimateVfxList.length - 1; i >= 0; i--) {
      const ult = this.mageUltimateVfxList[i];
      if (!ult) continue;
      ult.ageMs += rawMs;
      if (ult.ageMs >= ult.lifeMs) {
        this.mageUltimateVfxList.splice(i, 1);
        continue;
      }
      const p = clamp01(ult.ageMs / ult.lifeMs);
      const envelope = p < 0.18 ? p / 0.18 : 1 - (p - 0.18) / 0.82;
      const alpha = clamp01(envelope);
      const cx = BOARD.width * 0.5;
      const cy = BOARD.height * 0.44;

      switch (ult.mageId) {
        case 'arcane_apprentice': {
          // 星界大奥术师 · 星穹矩阵超新星：通天星蓝黄金奥术光柱 + 六芒星奥术法阵
          const maxW = ult.isOvercharged ? 268 : 196;
          const beamW =
            maxW * (0.45 + 0.55 * Math.sin(Math.min(1, p * 1.4) * Math.PI * 0.5)) * alpha;
          const beamTop = 0;
          const beamBot = BOARD.heroY - 30;
          addG
            .rect(ult.heroX - beamW * 0.5, beamTop, beamW, beamBot - beamTop)
            .fill({ color: 0x38bdf8, alpha: 0.42 * alpha });
          addG
            .rect(ult.heroX - beamW * 0.28, beamTop, beamW * 0.56, beamBot - beamTop)
            .fill({ color: 0xfbbf24, alpha: 0.72 * alpha });
          addG
            .rect(ult.heroX - beamW * 0.12, beamTop, beamW * 0.24, beamBot - beamTop)
            .fill({ color: 0xffffff, alpha: 0.94 * alpha });
          const hexR = (ult.isOvercharged ? 236 : 192) * Easing.expoOutN(Math.min(1, p * 2.1));
          addG
            .circle(cx, cy, hexR)
            .stroke({ color: 0x38bdf8, width: 5 * alpha, alpha: 0.85 * alpha });
          for (let k = 0; k < 6; k++) {
            const a1 = p * 1.2 + (k * Math.PI) / 3;
            const a2 = a1 + (Math.PI * 2) / 3;
            addG
              .moveTo(cx + Math.cos(a1) * hexR, cy + Math.sin(a1) * hexR)
              .lineTo(cx + Math.cos(a2) * hexR, cy + Math.sin(a2) * hexR)
              .stroke({ color: 0xfef08a, width: 3.2 * alpha, alpha: 0.88 * alpha });
          }
          break;
        }

        case 'frost_archmage': {
          // 极寒冰皇女 · 绝对零度·永冻冰封界：全场六棱极寒结界 + 八方冰川棱刺绽放
          const frostR = (ult.isOvercharged ? 262 : 224) * Easing.expoOutN(Math.min(1, p * 2.2));
          addG
            .circle(cx, cy, frostR)
            .stroke({ color: 0x38bdf8, width: 6 * alpha, alpha: 0.88 * alpha });
          if (ult.isOvercharged) {
            addG
              .circle(cx, cy, frostR * 0.82)
              .stroke({ color: 0xfacc15, width: 4 * alpha, alpha: 0.84 * alpha });
          }
          for (let k = 0; k < 8; k++) {
            const ang = (k * Math.PI) / 4 + p * 0.35;
            const tipR = frostR * 1.08;
            const sideAng1 = ang + 0.12;
            const sideAng2 = ang - 0.12;
            addG
              .poly([
                cx + Math.cos(ang) * tipR,
                cy + Math.sin(ang) * tipR,
                cx + Math.cos(sideAng1) * frostR * 0.36,
                cy + Math.sin(sideAng1) * frostR * 0.36,
                cx + Math.cos(sideAng2) * frostR * 0.36,
                cy + Math.sin(sideAng2) * frostR * 0.36,
              ])
              .fill({ color: k % 2 === 0 ? 0x7dd3fc : 0xe0f2fe, alpha: 0.56 * alpha });
          }
          break;
        }

        case 'ember_pyromancer': {
          // 烬炎爆破师 · 炎狱末日天火雨：顶排赤金裂隙门 + 漫天熔岩陨星轰炸
          const gateCount = ult.isOvercharged ? 8 : 6;
          for (let gIdx = 0; gIdx < gateCount; gIdx++) {
            const gx =
              BOARD.left + 42 + (gIdx / (gateCount - 1)) * (BOARD.right - BOARD.left - 84);
            const gy = 108 + (gIdx % 2) * 34;
            const gateR = (28 + (gIdx % 3) * 4) * (0.7 + 0.3 * Math.sin(p * 8 + gIdx));
            addG
              .ellipse(gx, gy, gateR, gateR * 0.52)
              .stroke({ color: 0xf97316, width: 4, alpha: 0.88 * alpha });
            addG
              .ellipse(gx, gy, gateR * 0.62, gateR * 0.32)
              .fill({ color: 0xfbbf24, alpha: 0.55 * alpha });

            const meteorProgress = clamp01(p * 1.65 - gIdx * 0.08);
            if (meteorProgress > 0 && meteorProgress < 1) {
              const tx = gx + (gIdx % 2 === 0 ? 1 : -1) * 58;
              const ty = BOARD.bottom - 50 - (gIdx % 3) * 90;
              const sx = lerp(gx, tx, meteorProgress);
              const sy = lerp(gy, ty, meteorProgress);
              const tailX = lerp(gx, tx, Math.max(0, meteorProgress - 0.28));
              const tailY = lerp(gy, ty, Math.max(0, meteorProgress - 0.28));
              addG
                .moveTo(tailX, tailY)
                .lineTo(sx, sy)
                .stroke({ color: 0xef4444, width: 14, alpha: 0.72 * alpha, cap: 'round' });
              addG
                .moveTo(tailX, tailY)
                .lineTo(sx, sy)
                .stroke({ color: 0xfef08a, width: 5, alpha: 0.96 * alpha, cap: 'round' });
              addG.circle(sx, sy, 9 * alpha).fill({ color: 0xffffff, alpha: 0.92 * alpha });
            }
          }
          break;
        }

        case 'shadow_trickster': {
          // 暗影幻刃师 · 千影瞬狱背刺阵：紫翡残月蚀环 + 纵横交错次元暗影风刃斩
          const moonR = (ult.isOvercharged ? 156 : 136) * Easing.expoOutN(Math.min(1, p * 2));
          addG
            .circle(cx, cy, moonR)
            .stroke({ color: 0xa855f7, width: 6 * alpha, alpha: 0.84 * alpha });
          const slashCount = ult.isOvercharged ? 9 : 7;
          for (let sIdx = 0; sIdx < slashCount; sIdx++) {
            const ang = sIdx * 0.83 + p * 1.4;
            const halfLen = 246;
            const oy = cy + ((sIdx % 5) - 2) * 72;
            const x1 = cx - Math.cos(ang) * halfLen;
            const y1 = oy - Math.sin(ang) * halfLen * 0.45;
            const x2 = cx + Math.cos(ang) * halfLen;
            const y2 = oy + Math.sin(ang) * halfLen * 0.45;
            const slashColor = sIdx % 2 === 0 ? 0xa855f7 : 0x10b981;
            addG
              .moveTo(x1, y1)
              .lineTo(x2, y2)
              .stroke({ color: slashColor, width: 12 * alpha, alpha: 0.58 * alpha, cap: 'round' });
            addG
              .moveTo(x1, y1)
              .lineTo(x2, y2)
              .stroke({ color: 0xffffff, width: 3.5 * alpha, alpha: 0.95 * alpha, cap: 'round' });
          }
          break;
        }

        case 'storm_warder': {
          // 雷霆圣盾使 · 天罚神雷圣裁十字：正交黄金雷霆圣十字巨束 + 分叉狂雷圣盾环
          const ringR = (ult.isOvercharged ? 260 : 224) * Easing.expoOutN(Math.min(1, p * 2));
          const crossW = (ult.isOvercharged ? 36 : 26) * alpha;
          addG
            .circle(cx, cy, ringR)
            .stroke({ color: 0xfacc15, width: 7 * alpha, alpha: 0.88 * alpha });
          addG
            .circle(cx, cy, ringR * 0.68)
            .stroke({ color: 0x2dd4bf, width: 4.5 * alpha, alpha: 0.82 * alpha });
          addG
            .roundRect(cx - crossW * 0.5, BOARD.top - 10, crossW, BOARD.bottom - BOARD.top + 20, 12)
            .fill({ color: 0xfef08a, alpha: 0.68 * alpha });
          addG
            .roundRect(BOARD.left - 10, cy - crossW * 0.5, BOARD.right - BOARD.left + 20, crossW, 12)
            .fill({ color: 0x2dd4bf, alpha: 0.68 * alpha });
          addG
            .circle(ult.heroX, BOARD.heroY - 40, 88 * alpha)
            .stroke({ color: 0xfacc15, width: 5.5 * alpha, alpha: 0.92 * alpha });
          break;
        }

        case 'tide_siren': {
          // 潮汐咏者·妮芙 · 深渊潮涌：层叠扩散深海青蓝潮汐环 + 翻涌浪冠弧带与白沫水珠
          const maxTideR = (ult.isOvercharged ? 276 : 236) * Easing.expoOutN(Math.min(1, p * 2.1));
          for (let ringIdx = 0; ringIdx < 3; ringIdx++) {
            const rScale = 1 - ringIdx * 0.24;
            const ringR = Math.max(12, maxTideR * rScale);
            const ringColor = ringIdx % 2 === 0 ? 0x22d3ee : 0x38bdf8;
            addG
              .circle(cx, cy, ringR)
              .stroke({ color: ringColor, width: (6.5 - ringIdx * 1.4) * alpha, alpha: 0.88 * alpha });
          }
          if (ult.isOvercharged) {
            addG
              .circle(cx, cy, maxTideR * 0.88)
              .stroke({ color: 0xe0f2fe, width: 3.6 * alpha, alpha: 0.84 * alpha });
          }
          const waveBands = ult.isOvercharged ? 5 : 4;
          for (let wIdx = 0; wIdx < waveBands; wIdx++) {
            const bandProgress = clamp01(p * 1.45 - wIdx * 0.11);
            if (bandProgress <= 0) continue;
            const wy = lerp(BOARD.heroY - 56, BOARD.top + 54, Easing.quadOut(bandProgress));
            const halfSpan = lerp(110, (BOARD.right - BOARD.left) * 0.48, bandProgress);
            const crestH = (26 + (wIdx % 2) * 10) * (1 - bandProgress * 0.35);
            const bandAlpha = alpha * (1 - bandProgress * 0.35);
            addG
              .moveTo(cx - halfSpan, wy + crestH * 0.4)
              .quadraticCurveTo(cx, wy - crestH, cx + halfSpan, wy + crestH * 0.4)
              .stroke({ color: wIdx % 2 === 0 ? 0x22d3ee : 0x38bdf8, width: 11 * bandAlpha, alpha: 0.66 * bandAlpha, cap: 'round' });
            addG
              .moveTo(cx - halfSpan * 0.84, wy + crestH * 0.24)
              .quadraticCurveTo(cx, wy - crestH * 0.92, cx + halfSpan * 0.84, wy + crestH * 0.24)
              .stroke({ color: 0xe0f2fe, width: 3.8 * bandAlpha, alpha: 0.94 * bandAlpha, cap: 'round' });
          }
          const arcCount = ult.isOvercharged ? 8 : 6;
          for (let k = 0; k < arcCount; k++) {
            const a0 = p * 2.4 + (k * Math.PI * 2) / arcCount;
            const arcR = maxTideR * (0.62 + (k % 2) * 0.28);
            addG
              .arc(cx, cy, arcR, a0, a0 + 0.78)
              .stroke({ color: k % 2 === 0 ? 0x22d3ee : 0x38bdf8, width: 5 * alpha, alpha: 0.84 * alpha, cap: 'round' });
            const tipX = cx + Math.cos(a0 + 0.78) * arcR;
            const tipY = cy + Math.sin(a0 + 0.78) * arcR;
            addG.circle(tipX, tipY, 5.2 * alpha).fill({ color: 0xffffff, alpha: 0.92 * alpha });
          }
          break;
        }

        case 'bone_necromancer': {
          // 亡语死灵师·莫尔 · 亡灵狂潮：翠绿幽冥冥魂漩涡 + 放射状森白噬魂骨枪穿刺
          const vortexR = (ult.isOvercharged ? 258 : 220) * Easing.expoOutN(Math.min(1, p * 2.15));
          const spin = p * Math.PI * 2.3;
          addG
            .circle(cx, cy, vortexR * 0.36)
            .fill({ color: 0x1a2e05, alpha: 0.76 * alpha })
            .stroke({ color: 0x84cc16, width: 4.5 * alpha, alpha: 0.9 * alpha });
          addG
            .circle(cx, cy, vortexR * 0.86)
            .stroke({ color: 0x84cc16, width: 5 * alpha, alpha: 0.82 * alpha });
          const armCount = 6;
          for (let arm = 0; arm < armCount; arm++) {
            const baseA = spin + (arm * Math.PI * 2) / armCount;
            addG
              .arc(cx, cy, vortexR * (0.5 + (arm % 2) * 0.22), baseA, baseA + 1.15)
              .stroke({ color: arm % 2 === 0 ? 0x84cc16 : 0xa3e635, width: 6.5 * alpha, alpha: 0.84 * alpha, cap: 'round' });
            const wispR = vortexR * (0.54 + 0.26 * Math.sin(p * 5 + arm));
            const wx = cx + Math.cos(-spin * 1.2 + arm * 1.05) * wispR;
            const wy = cy + Math.sin(-spin * 1.2 + arm * 1.05) * wispR;
            addG.circle(wx, wy, 7.5 * alpha).fill({ color: 0xa3e635, alpha: 0.75 * alpha });
            addG.circle(wx, wy, 3.6 * alpha).fill({ color: 0xf7fee7, alpha: 0.96 * alpha });
          }
          const lanceCount = ult.isOvercharged ? 12 : 10;
          for (let k = 0; k < lanceCount; k++) {
            const ang = (k * Math.PI * 2) / lanceCount + p * 0.28;
            const innerR = vortexR * 0.28;
            const tipR = vortexR * (k % 2 === 0 ? 1.14 : 0.94);
            const wingAng = 0.085;
            const midR = lerp(innerR, tipR, 0.36);
            addG
              .poly([
                cx + Math.cos(ang) * tipR,
                cy + Math.sin(ang) * tipR,
                cx + Math.cos(ang + wingAng) * midR,
                cy + Math.sin(ang + wingAng) * midR,
                cx + Math.cos(ang) * innerR,
                cy + Math.sin(ang) * innerR,
                cx + Math.cos(ang - wingAng) * midR,
                cy + Math.sin(ang - wingAng) * midR,
              ])
              .fill({ color: k % 2 === 0 ? 0xa3e635 : 0x84cc16, alpha: 0.78 * alpha })
              .stroke({ color: 0xecfccb, width: 1.8 * alpha, alpha: 0.92 * alpha, join: 'round' });
          }
          break;
        }

        case 'totem_shaman': {
          // 雷霆图腾·乌鲁 · 雷霆图腾：中央琥珀金雷神图腾巨柱 + 脉冲电磁震荡波环与狂雷奔涌
          const maxRingR = (ult.isOvercharged ? 270 : 232) * Easing.expoOutN(Math.min(1, p * 2.1));
          for (let rIdx = 0; rIdx < 3; rIdx++) {
            const pulseOffset = ((p * 2.2 + rIdx * 0.33) % 1);
            const ringR = Math.max(24, maxRingR * (0.32 + 0.68 * pulseOffset));
            const ringAlpha = alpha * (1 - pulseOffset * 0.55);
            addG
              .circle(cx, cy, ringR)
              .stroke({
                color: rIdx % 2 === 0 ? 0xeab308 : 0xfef08a,
                width: (6.5 - rIdx * 1.3) * ringAlpha,
                alpha: 0.9 * ringAlpha,
              });
          }
          const pillarH = (ult.isOvercharged ? 270 : 226) * Math.min(1, p * 3.2);
          const pillarW = (ult.isOvercharged ? 58 : 48) * (0.75 + 0.25 * alpha);
          const py0 = cy + 68 - pillarH;
          addG
            .roundRect(cx - pillarW * 0.5, py0, pillarW, pillarH, 10)
            .fill({ color: 0xeab308, alpha: 0.62 * alpha })
            .stroke({ color: 0xfef08a, width: 4 * alpha, alpha: 0.95 * alpha });
          addG
            .roundRect(cx - pillarW * 0.24, py0 + 10, pillarW * 0.48, Math.max(12, pillarH - 20), 6)
            .fill({ color: 0xfef08a, alpha: 0.86 * alpha });
          // 图腾双翼雷冠与符文横梁
          const wingY = py0 + pillarH * 0.24;
          const wingSpan = pillarW * 1.45;
          addG
            .poly([
              cx - wingSpan, wingY - 12,
              cx - pillarW * 0.5, wingY - 4,
              cx - pillarW * 0.5, wingY + 14,
              cx - wingSpan * 0.82, wingY + 8,
            ])
            .fill({ color: 0xfef08a, alpha: 0.86 * alpha });
          addG
            .poly([
              cx + wingSpan, wingY - 12,
              cx + pillarW * 0.5, wingY - 4,
              cx + pillarW * 0.5, wingY + 14,
              cx + wingSpan * 0.82, wingY + 8,
            ])
            .fill({ color: 0xfef08a, alpha: 0.86 * alpha });
          const boltCount = ult.isOvercharged ? 8 : 6;
          for (let b = 0; b < boltCount; b++) {
            const ang = (b * Math.PI * 2) / boltCount + p * 0.5;
            const ux = Math.cos(ang);
            const uy = Math.sin(ang);
            const nx = -uy;
            const ny = ux;
            const r1 = 36;
            const r2 = maxRingR * 0.54;
            const r3 = maxRingR * 0.96;
            const jag = (b % 2 === 0 ? 1 : -1) * 16;
            addG
              .moveTo(cx + ux * r1, cy + uy * r1)
              .lineTo(cx + ux * r2 + nx * jag, cy + uy * r2 + ny * jag)
              .lineTo(cx + ux * r3, cy + uy * r3)
              .stroke({ color: b % 2 === 0 ? 0xfef08a : 0xeab308, width: 4.4 * alpha, alpha: 0.92 * alpha, cap: 'round', join: 'round' });
          }
          break;
        }

        case 'frost_witch_mage': {
          // 霜咒女巫·薇拉 · 霜咒冰棺：冰蓝六边形霜咒冰棺法阵 + 晶莹冰棺棱柱与环绕冰晶碎片
          const sealR = (ult.isOvercharged ? 260 : 222) * Easing.expoOutN(Math.min(1, p * 2.2));
          const rot = p * 0.42;
          const outerHex: number[] = [];
          const innerHex: number[] = [];
          for (let k = 0; k < 6; k++) {
            const ang = rot + (k * Math.PI) / 3 - Math.PI * 0.5;
            outerHex.push(cx + Math.cos(ang) * sealR, cy + Math.sin(ang) * sealR);
            const inAng = -rot * 0.8 + (k * Math.PI) / 3;
            innerHex.push(cx + Math.cos(inAng) * sealR * 0.64, cy + Math.sin(inAng) * sealR * 0.64);
          }
          addG
            .poly(outerHex)
            .fill({ color: 0x93c5fd, alpha: 0.14 * alpha })
            .stroke({ color: 0x93c5fd, width: 5.5 * alpha, alpha: 0.9 * alpha, join: 'round' });
          addG
            .poly(innerHex)
            .stroke({ color: 0xe0f2fe, width: 3.4 * alpha, alpha: 0.88 * alpha, join: 'round' });
          for (let k = 0; k < 3; k++) {
            const ang = rot + (k * Math.PI) / 3 - Math.PI * 0.5;
            addG
              .moveTo(cx - Math.cos(ang) * sealR, cy - Math.sin(ang) * sealR)
              .lineTo(cx + Math.cos(ang) * sealR, cy + Math.sin(ang) * sealR)
              .stroke({ color: 0xe0f2fe, width: 2.2 * alpha, alpha: 0.64 * alpha });
          }
          // 中央六棱霜咒冰棺封印晶椁
          const coffinH = (ult.isOvercharged ? 136 : 114) * Easing.expoOutN(Math.min(1, p * 2.6));
          const coffinW = coffinH * 0.44;
          addG
            .poly([
              cx, cy - coffinH,
              cx + coffinW, cy - coffinH * 0.36,
              cx + coffinW * 0.76, cy + coffinH * 0.72,
              cx, cy + coffinH,
              cx - coffinW * 0.76, cy + coffinH * 0.72,
              cx - coffinW, cy - coffinH * 0.36,
            ])
            .fill({ color: 0x93c5fd, alpha: 0.34 * alpha })
            .stroke({ color: 0xe0f2fe, width: 4.2 * alpha, alpha: 0.96 * alpha, join: 'round' });
          const shardCount = ult.isOvercharged ? 12 : 9;
          for (let s = 0; s < shardCount; s++) {
            const sAng = -p * 1.1 + (s * Math.PI * 2) / shardCount;
            const dist = sealR * (0.76 + (s % 3) * 0.16);
            const sx = cx + Math.cos(sAng) * dist;
            const sy = cy + Math.sin(sAng) * dist;
            const sr = (13 + (s % 2) * 5) * alpha;
            const perp = sAng + Math.PI * 0.5;
            addG
              .poly([
                sx + Math.cos(sAng) * sr,
                sy + Math.sin(sAng) * sr,
                sx + Math.cos(perp) * sr * 0.42,
                sy + Math.sin(perp) * sr * 0.42,
                sx - Math.cos(sAng) * sr * 0.75,
                sy - Math.sin(sAng) * sr * 0.75,
                sx - Math.cos(perp) * sr * 0.42,
                sy - Math.sin(perp) * sr * 0.42,
              ])
              .fill({ color: s % 2 === 0 ? 0xe0f2fe : 0x93c5fd, alpha: 0.88 * alpha })
              .stroke({ color: 0xffffff, width: 1.4 * alpha, alpha: 0.92 * alpha });
          }
          break;
        }

        case 'void_chronomancer':
        default: {
          // 虚空占星师 · 坍缩奇点·时空回溯：旋转紫金星盘魔术阵 + 奇点吸积盘 + 十二刻度回溯指针
          const outerR = (ult.isOvercharged ? 252 : 222) * Easing.expoOutN(Math.min(1, p * 2.2));
          const rot = -p * Math.PI * 1.15;
          addG
            .circle(cx, cy, outerR * 0.34)
            .fill({ color: 0x3b0764, alpha: 0.72 * alpha });
          addG
            .circle(cx, cy, outerR)
            .stroke({ color: 0xc084fc, width: 5.5, alpha: 0.86 * alpha });
          addG
            .circle(cx, cy, outerR * 0.74)
            .stroke({ color: 0x38bdf8, width: 3.2, alpha: 0.8 * alpha });
          for (let k = 0; k < 12; k++) {
            const ang = rot + (k / 12) * Math.PI * 2;
            addG
              .moveTo(cx + Math.cos(ang) * outerR * 0.74, cy + Math.sin(ang) * outerR * 0.74)
              .lineTo(cx + Math.cos(ang) * outerR, cy + Math.sin(ang) * outerR)
              .stroke({ color: 0xf5d0fe, width: k % 3 === 0 ? 4 : 2, alpha: 0.86 * alpha });
          }
          const minAng = -Math.PI * 0.5 - p * Math.PI * 2.6;
          const hrAng = -Math.PI * 0.5 - p * Math.PI * 0.65;
          addG
            .moveTo(cx, cy)
            .lineTo(cx + Math.cos(minAng) * outerR * 0.68, cy + Math.sin(minAng) * outerR * 0.68)
            .stroke({ color: 0xffffff, width: 4.5, alpha: 0.92 * alpha, cap: 'round' });
          addG
            .moveTo(cx, cy)
            .lineTo(cx + Math.cos(hrAng) * outerR * 0.44, cy + Math.sin(hrAng) * outerR * 0.44)
            .stroke({ color: 0xfde047, width: 6, alpha: 0.92 * alpha, cap: 'round' });
          break;
        }
      }
    }

    // 4. 三层穿出方向尖刺受击火花
    for (let i = this.sparkParticles.length - 1; i >= 0; i--) {
      const sp = this.sparkParticles[i];
      if (!sp) continue;
      sp.ageMs += dtMs;
      if (sp.ageMs >= sp.lifeMs) {
        this.sparkParticles.splice(i, 1);
        continue;
      }
      const p = clamp01(sp.ageMs / sp.lifeMs);
      const drag = Math.pow(0.08, vfxDtSec);
      sp.vx *= drag;
      sp.vy *= drag;
      sp.x += sp.vx * vfxDtSec;
      sp.y += sp.vy * vfxDtSec;

      const alpha = 1 - p;
      if (sp.isSpike) {
        const spd = Math.hypot(sp.vx, sp.vy) || 1;
        const ux = sp.vx / spd;
        const uy = sp.vy / spd;
        const nx = -uy;
        const ny = ux;
        const tailLen = sp.size * 3.6 * (1 - p * 0.5);
        const halfW = sp.size * 0.55 * (1 - p);

        addG
          .poly([
            sp.x + ux * sp.size,
            sp.y + uy * sp.size,
            sp.x - ux * tailLen + nx * halfW,
            sp.y - uy * tailLen + ny * halfW,
            sp.x - ux * tailLen - nx * halfW,
            sp.y - uy * tailLen - ny * halfW,
          ])
          .fill({ color: sp.color, alpha });
      } else {
        addG.circle(sp.x, sp.y, sp.size * (1 - p * 0.6)).fill({
          color: sp.color,
          alpha,
        });
      }
    }

    // 5. 假 Z 轴重力弹跳死亡碎块
    for (let i = this.deathShards.length - 1; i >= 0; i--) {
      const sh = this.deathShards[i];
      if (!sh) continue;
      sh.ageMs += dtMs;
      if (sh.ageMs >= sh.lifeMs) {
        try {
          this.groundShadowLayer.detach(sh.shadow);
        } catch {
          // 忽略已移除状态
        }
        sh.shadow.destroy();
        sh.graphic.destroy();
        this.deathShards.splice(i, 1);
        continue;
      }

      sh.vz -= 980 * vfxDtSec;
      sh.x += sh.vx * vfxDtSec;
      sh.y += sh.vy * vfxDtSec;
      sh.z += sh.vz * vfxDtSec;

      if (sh.z <= 0) {
        sh.z = 0;
        sh.vz = Math.abs(sh.vz) * 0.52;
        sh.vx *= 0.72;
        sh.vy *= 0.72;
      }

      const fade = sh.ageMs > sh.lifeMs * 0.7 ? 1 - (sh.ageMs - sh.lifeMs * 0.7) / (sh.lifeMs * 0.3) : 1;
      sh.graphic.position.set(sh.x, sh.y - sh.z);
      sh.graphic.rotation += sh.vRot * vfxDtSec;
      sh.graphic.alpha = clamp01(fade);

      sh.shadow.position.set(sh.x, sh.y);
      const sScale = clamp(1 - sh.z / 95, 0.45, 1);
      sh.shadow.scale.set(sScale);
      sh.shadow.alpha = 0.45 * clamp01(fade);
    }

    // 6. 卡通烟雾团与蜿蜒升天小幽魂
    for (let i = this.smokePoofs.length - 1; i >= 0; i--) {
      const sm = this.smokePoofs[i];
      if (!sm) continue;
      sm.ageMs += rawMs;
      if (sm.ageMs >= sm.lifeMs) {
        this.smokePoofs.splice(i, 1);
        continue;
      }
      const p = clamp01(sm.ageMs / sm.lifeMs);
      sm.x += sm.vx * rawDtSec;
      sm.y += sm.vy * rawDtSec;
      const r = lerp(sm.startR, sm.endR, Easing.quadOut(p));
      smokeG.circle(sm.x, sm.y, r).fill({
        color: sm.color,
        alpha: 0.45 * (1 - p),
      });
    }

    for (let i = this.soulWisps.length - 1; i >= 0; i--) {
      const wisp = this.soulWisps[i];
      if (!wisp) continue;
      wisp.ageMs += rawMs;
      if (wisp.ageMs >= wisp.lifeMs) {
        this.soulWisps.splice(i, 1);
        continue;
      }
      const p = clamp01(wisp.ageMs / wisp.lifeMs);
      const wy = wisp.startY - Easing.quadOut(p) * 76;
      const wx = wisp.startX + Math.sin(p * Math.PI * 3.5 + wisp.phase) * 11;
      const alpha = (1 - p) * 0.86;

      // 蜿蜒灵体小尾巴 + 纯白发光魂核
      smokeG
        .poly([wx - 6, wy + 2, wx + 6, wy + 2, wx - Math.sin(p * 11) * 4, wy + 18])
        .fill({ color: wisp.color, alpha: alpha * 0.68 });
      smokeG.circle(wx, wy, 7.5 * (1 - p * 0.3)).fill({ color: 0xffffff, alpha });
      smokeG.circle(wx - 2.2, wy - 1, 1.5).fill({ color: 0x120d1d, alpha });
      smokeG.circle(wx + 2.2, wy - 1, 1.5).fill({ color: 0x120d1d, alpha });
    }
  }

  // ==========================================================================
  // Layer 8: 预烘焙高 DPI 描边位图跳字对象池（委托 CombatTextPool 管理）
  // ==========================================================================

  private spawnCombatText(
    x: number,
    y: number,
    text: string,
    fontFamily: string,
    baseScale: number,
    isMechanismCallout = false,
  ): void {
    this.combatTextPool.spawn(
      x,
      y,
      text,
      fontFamily,
      baseScale,
      this.visualPrefs.showDamageNumbers,
      isMechanismCallout,
    );
  }

  // ==========================================================================
  // Layer 9: 四段式战利品磁吸曲线 (重力双跳 -> 180ms 悬浮闪光 -> 双翼二次贝塞尔 -> 抵达星芒)
  // ==========================================================================

  private spawnVacuumLootPiece(drop: WorldLootDrop): void {
    const root = new Container();
    const visual = new Container();
    const shadow = new Graphics();
    shadow.ellipse(0, 0, drop.kind === 'boss_chest' ? 18 : 10, 5).fill({
      color: 0x0a0d1c,
      alpha: 0.5,
    });

    if (drop.kind === 'boss_chest') {
      const chestTex = this.textureCache.get(CHEST_SPRITE_PATH) ?? Texture.WHITE;
      const halo = new Graphics();
      halo.circle(0, 0, 26).fill({ color: 0xffd60a, alpha: 0.34 });
      const sp = new Sprite(chestTex);
      sp.anchor.set(0.5, 0.5);
      const scale = 46 / Math.max(1, chestTex.height);
      sp.scale.set(scale);
      visual.addChild(halo, sp);
    } else if (drop.kind === 'gold_coin') {
      const g = new Graphics();
      g.circle(0, 0, 11)
        .fill({ color: 0xfbbf24 })
        .stroke({ color: 0x78350f, width: 2.2 });
      g.circle(0, 0, 7.5).stroke({ color: 0xfef08a, width: 1.8 });
      g.roundRect(-2, -4.5, 4, 9, 1.5).fill({ color: 0xfffbeb });
      visual.addChild(g);
    } else if (drop.kind === 'astral_crystal') {
      // astral_crystal 星界紫青双色切面秘术晶石
      const g = new Graphics();
      g.circle(0, 0, 17).fill({ color: 0xa855f7, alpha: 0.34 });
      g.poly([0, -15, 11, -6, 11, 6, 0, 15, -11, 6, -11, -6])
        .fill({ color: 0x9333ea })
        .stroke({ color: 0x1e1b4b, width: 2.2 });
      g.poly([0, -13, 9, -4, 0, 2, -9, -4]).fill({ color: 0x38bdf8, alpha: 0.9 });
      g.poly([0, -8, 5, 0, 0, 8, -5, 0]).fill({ color: 0xf5d0fe });
      g.circle(0, -2, 2.6).fill({ color: 0xffffff });
      visual.addChild(g);
    } else {
      // xp_gem 秘术蓝晶菱石
      const g = new Graphics();
      g.poly([0, -13, 10, 0, 0, 13, -10, 0])
        .fill({ color: 0x38bdf8 })
        .stroke({ color: 0x0c4a6e, width: 2 });
      g.poly([0, -8, 5, 0, 0, 8, -5, 0]).fill({ color: 0xe0f2fe });
      visual.addChild(g);
    }

    root.addChild(shadow, visual);
    this.groundShadowLayer.attach(shadow);
    this.screenVacuumLootLayer.addChild(root);

    // Stage 1 径向抛洒落点
    const ang =
      (drop.staggerIndex * 2.39996 + Math.random() * 0.6) % (Math.PI * 2);
    const scatterDist =
      drop.kind === 'boss_chest' ? 18 : 26 + (drop.staggerIndex % 4) * 11;
    const landX = clamp(
      drop.spawnX + Math.cos(ang) * scatterDist,
      BOARD.left + 20,
      BOARD.right - 20,
    );
    const landY = clamp(
      drop.spawnY + Math.sin(ang) * scatterDist * 0.68,
      BOARD.top + 30,
      BOARD.bottom - 10,
    );

    const hudTarget =
      drop.kind === 'xp_gem'
        ? HUD_XP_TARGET
        : drop.kind === 'astral_crystal'
          ? HUD_CRYSTAL_TARGET
          : HUD_GOLD_TARGET;
    const wingSign = drop.staggerIndex % 2 === 0 ? -1 : 1;
    const wingSpread = 92 + (drop.staggerIndex % 3) * 32;
    const ctrlX = clamp(
      lerp(landX, hudTarget.x, 0.36) + wingSign * wingSpread,
      VIEW_CROP_X + 20,
      VIEW_CROP_X + VIEW_WIDTH - 20,
    );
    const ctrlY = lerp(landY, hudTarget.y, 0.48) + 45;

    root.position.set(drop.spawnX, drop.spawnY);

    this.activeLootPieces.push({
      kind: drop.kind,
      root,
      visual,
      shadow,
      stage: 'bounce',
      stageElapsedMs: 0,
      pauseTotalMs: 180 + drop.staggerIndex * 22,
      startX: drop.spawnX,
      startY: drop.spawnY,
      landX,
      landY,
      ctrlX,
      ctrlY,
      targetX: hudTarget.x,
      targetY: hudTarget.y,
      z: 0,
      spinSpeed: (Math.random() < 0.5 ? -1 : 1) * 6.5,
      shadowDetached: false,
    });
  }

  private updateScreenVacuumLoot(rawDtSec: number): void {
    const rawMs = rawDtSec * 1000;
    this.lootStarburstGraphics.clear();

    for (let i = this.activeLootPieces.length - 1; i >= 0; i--) {
      const piece = this.activeLootPieces[i];
      if (!piece) continue;
      piece.stageElapsedMs += rawMs;

      if (piece.stage === 'bounce') {
        // Stage 1 (340ms): 假 Z 轴重力双跳落地 (0..220ms 第一跳 38px, 220..340ms 第二跳 12px)
        const p = clamp01(piece.stageElapsedMs / 340);
        const gx = lerp(piece.startX, piece.landX, Easing.quadOut(p));
        const gy = lerp(piece.startY, piece.landY, Easing.quadOut(p));

        if (piece.stageElapsedMs <= 220) {
          const b1 = piece.stageElapsedMs / 220;
          piece.z = 4 * b1 * (1 - b1) * 38;
        } else {
          const b2 = (piece.stageElapsedMs - 220) / 120;
          piece.z = 4 * b2 * (1 - b2) * 12;
        }

        piece.root.position.set(gx, gy);
        piece.visual.position.set(0, -piece.z);
        piece.shadow.scale.set(clamp(1 - piece.z / 75, 0.55, 1));

        if (piece.stageElapsedMs >= 340) {
          piece.stage = 'pause';
          piece.stageElapsedMs = 0;
        }
      } else if (piece.stage === 'pause') {
        // Stage 2 (180ms + 22ms*idx): 悬浮微升闪光停顿，让眼睛看清满地宝物！
        const p = clamp01(piece.stageElapsedMs / Math.max(180, piece.pauseTotalMs));
        piece.z = Easing.quadOut(Math.min(1, piece.stageElapsedMs / 180)) * 11;
        piece.visual.position.set(0, -piece.z);
        const glintScale = 1 + 0.16 * Math.sin(p * Math.PI);
        piece.visual.scale.set(glintScale);

        // 十字高光闪烁星芒
        if (piece.stageElapsedMs < 165) {
          const sx = piece.landX;
          const sy = piece.landY - piece.z;
          this.lootStarburstGraphics
            .moveTo(sx - 12, sy)
            .lineTo(sx + 12, sy)
            .moveTo(sx, sy - 12)
            .lineTo(sx, sy + 12)
            .stroke({ color: 0xffffff, width: 2, alpha: 0.85 });
        }

        if (piece.stageElapsedMs >= piece.pauseTotalMs) {
          piece.stage = 'vacuum';
          piece.stageElapsedMs = 0;
          if (!piece.shadowDetached) {
            piece.shadowDetached = true;
            piece.shadow.visible = false;
            try {
              this.groundShadowLayer.detach(piece.shadow);
            } catch {
              // 忽略已解绑状态
            }
          }
        }
      } else {
        // Stage 3 (410ms): 双翼二次贝塞尔加速磁吸弧 u(tau) = 0.15*tau + 0.85*tau^3
        const tau = clamp01(piece.stageElapsedMs / 410);
        const u = 0.15 * tau + 0.85 * tau * tau * tau;
        const inv = 1 - u;

        const bx =
          inv * inv * piece.landX +
          2 * inv * u * piece.ctrlX +
          u * u * piece.targetX;
        const by =
          inv * inv * (piece.landY - 11) +
          2 * inv * u * piece.ctrlY +
          u * u * piece.targetY;

        piece.root.position.set(bx, by);
        piece.visual.position.set(0, 0);
        piece.visual.rotation += piece.spinSpeed * rawDtSec;
        piece.visual.scale.set(lerp(1.12, 0.78, u));

        // 飞行尾迹流光小尾巴
        const lootColor =
          piece.kind === 'xp_gem'
            ? 0x38bdf8
            : piece.kind === 'astral_crystal'
              ? 0xc084fc
              : 0xffd60a;
        this.lootStarburstGraphics.circle(bx, by, 7 * (1 - u * 0.4)).fill({
          color: lootColor,
          alpha: 0.44,
        });

        if (tau >= 1) {
          // Stage 4: 抵达顶部胶囊星芒爆闪 + 触发回调脉冲 + 金币拉链上扬音效
          this.spawnShockwaveRing(
            piece.targetX,
            piece.targetY + 8,
            28,
            lootColor,
            180,
            true,
          );
          soundDirector.playCoinZipper();
          this.bridge.onLootPieceArrived(piece.kind);

          piece.root.destroy({ children: true });
          this.activeLootPieces.splice(i, 1);
        }
      }
    }
  }

  // ==========================================================================
  // Squirrel Eiserloh 二次方创伤相机震屏 (shake = trauma^2)
  // ==========================================================================

  private updateCameraTraumaShake(rawDtSec: number): void {
    if (this.cameraTrauma > 0) {
      this.cameraTrauma = Math.max(0, this.cameraTrauma - 1.85 * rawDtSec);
      const shakeScale = this.visualPrefs.reducedScreenShake ? 0.25 : 1;
      const shake = this.cameraTrauma * this.cameraTrauma * shakeScale;
      const t = this.shakeClockSec;
      const ox =
        14 * shake * (Math.sin(t * 67.3) * 0.65 + Math.cos(t * 113.7) * 0.35);
      const oy =
        14 * shake * (Math.cos(t * 73.1) * 0.65 + Math.sin(t * 127.9) * 0.35);
      const rot = 0.016 * shake * Math.sin(t * 89.5);

      this.cameraShakeRoot.position.set(
        BOARD.width * 0.5 - VIEW_CROP_X + ox,
        BOARD.height * 0.5 - VIEW_CROP_Y + oy,
      );
      this.cameraShakeRoot.rotation = rot;
    } else {
      this.cameraShakeRoot.position.set(
        BOARD.width * 0.5 - VIEW_CROP_X,
        BOARD.height * 0.5 - VIEW_CROP_Y,
      );
      this.cameraShakeRoot.rotation = 0;
    }
  }

  private spawnFloatingBannerCallout(
    x: number,
    y: number,
    label: string,
    accentColor: number,
    fillColor: number,
  ): void {
    if (this.destroyed || !this.app) return;
    const container = new Container();
    const clampedX = clamp(x, BOARD.left + 90, BOARD.right - 90);
    const clampedY = clamp(y, VIEW_CROP_Y + 46, BOARD.heroY - 36);
    container.position.set(clampedX, clampedY);

    const text = new Text({
      text: label,
      style: {
        fontFamily: 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
        fontSize: 22,
        fontWeight: '900',
        fill: 0xfffbeb,
        stroke: { color: 0x090d1a, width: 4.5 },
        align: 'center',
      },
    });
    text.anchor.set(0.5);

    const padX = 14;
    const padY = 6;
    const w = Math.max(96, text.width + padX * 2);
    const h = Math.max(34, text.height + padY * 2);
    const bg = new Graphics();
    bg.roundRect(-w * 0.5, -h * 0.5, w, h, h * 0.5)
      .fill({ color: fillColor, alpha: 0.92 })
      .stroke({ color: accentColor, width: 3, alpha: 0.98 });

    container.addChild(bg, text);
    this.floatingCombatTextLayer.addChild(container);
    this.floatingBannerCallouts.push({
      container,
      startY: clampedY,
      ageMs: 0,
      lifeMs: 1350,
    });
  }

  private updateFloatingBannerCallouts(dtSec: number): void {
    if (this.floatingBannerCallouts.length === 0) return;
    const dtMs = dtSec * 1000;
    for (let i = this.floatingBannerCallouts.length - 1; i >= 0; i--) {
      const item = this.floatingBannerCallouts[i]!;
      item.ageMs += dtMs;
      const p = clamp01(item.ageMs / item.lifeMs);
      if (p >= 1) {
        if (item.container.parent) {
          item.container.parent.removeChild(item.container);
        }
        item.container.destroy({ children: true });
        this.floatingBannerCallouts.splice(i, 1);
        continue;
      }
      const scale = p < 0.14 ? lerp(0.55, 1.12, p / 0.14) : p < 0.28 ? lerp(1.12, 1.0, (p - 0.14) / 0.14) : 1.0;
      item.container.scale.set(scale);
      item.container.y = item.startY - Easing.quadOut(p) * 34;
      item.container.alpha = p > 0.72 ? clamp01(1 - (p - 0.72) / 0.28) : 1;
    }
  }

  private clearTransientBattleVisuals(): void {
    this.resetAimDrag();
    this.globalHitStopRemainingMs = 0;
    this.hitStopRefractoryMs = 0;
    this.bossKillSlowMoElapsedMs = -1;
    this.cameraTrauma = 0;

    for (const vis of this.boardPropVisuals.values()) {
      destroyBoardPropVisual(vis, this.groundShadowLayer);
    }
    this.boardPropVisuals.clear();

    for (const puppet of this.monsterPuppets.values()) {
      puppet.destroy();
    }
    this.monsterPuppets.clear();
    this.monsterLastKnownKind.clear();

    for (const entry of this.dyingPuppets) {
      entry.puppet.destroy();
    }
    this.dyingPuppets.length = 0;

    for (const [id, slot] of this.activeBallVisuals) {
      slot.container.visible = false;
      this.projectileAndTrailLayer.removeChild(slot.container);
      this.freeBallVisualPool.push(slot);
      this.activeBallVisuals.delete(id);
    }

    for (const sh of this.deathShards) {
      try {
        this.groundShadowLayer.detach(sh.shadow);
      } catch {
        // 忽略
      }
      sh.shadow.destroy();
      sh.graphic.destroy();
    }
    this.deathShards.length = 0;

    for (const piece of this.activeLootPieces) {
      if (!piece.shadowDetached) {
        try {
          this.groundShadowLayer.detach(piece.shadow);
        } catch {
          // 忽略
        }
      }
      piece.root.destroy({ children: true });
    }
    this.activeLootPieces.length = 0;

    this.sparkParticles.length = 0;
    this.laserBeams.length = 0;
    this.lightningChains.length = 0;
    this.petSkillBolts.length = 0;
    this.blinkStreaks.length = 0;
    this.portalWarpStreaks.length = 0;
    this.mageUltimateVfxList.length = 0;
    this.shockwaveRings.length = 0;
    this.smokePoofs.length = 0;
    this.soulWisps.length = 0;

    for (const item of this.floatingBannerCallouts) {
      if (item.container.parent) {
        item.container.parent.removeChild(item.container);
      }
      item.container.destroy({ children: true });
    }
    this.floatingBannerCallouts.length = 0;

    this.combatTextPool.clear();
  }
}

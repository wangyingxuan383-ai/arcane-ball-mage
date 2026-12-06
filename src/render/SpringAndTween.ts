// ============================================================================
// 《秘术弹珠法师》帧率无关阻尼谐振弹簧、缓动曲线与零滤镜纯白剪影缓存
// ============================================================================

import { CanvasSource, Texture } from 'pixi.js';

export function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

export function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * 工作室级缓动函数集（严格归一化 f(0)=0, f(1)=1）
 */
export const Easing = {
  quadOut(t: number): number {
    const x = clamp01(t);
    return 1 - (1 - x) * (1 - x);
  },

  cubicOut(t: number): number {
    const x = clamp01(t);
    const inv = 1 - x;
    return 1 - inv * inv * inv;
  },

  expoOutN(t: number): number {
    const x = clamp01(t);
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const norm = 1 - Math.pow(2, -10);
    return (1 - Math.pow(2, -10 * x)) / norm;
  },

  backOut(t: number, overshoot = 1.70158): number {
    const x = clamp01(t);
    const c3 = overshoot + 1;
    const xm1 = x - 1;
    return 1 + c3 * xm1 * xm1 * xm1 + overshoot * xm1 * xm1;
  },

  elasticOut(t: number): number {
    const x = clamp01(t);
    if (x === 0 || x === 1) return x;
    const c4 = (2 * Math.PI) / 3;
    return Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * c4) + 1;
  },
} as const;

/**
 * 帧率无关半隐式欧拉阻尼谐振弹簧 (Semi-Implicit Damped Harmonic Oscillator)
 * 强制钳制 dt <= 0.033s 并内部二阶子步积分，确保高刚度果冻回弹永不发散
 */
export class Spring1D {
  public value: number;
  public target: number;
  public velocity = 0;
  public omega: number;
  public zeta: number;

  public constructor(initial = 0, omega = 38, zeta = 0.26) {
    this.value = initial;
    this.target = initial;
    this.omega = omega;
    this.zeta = zeta;
  }

  public setTarget(target: number): void {
    this.target = target;
  }

  public snap(value: number): void {
    this.value = value;
    this.target = value;
    this.velocity = 0;
  }

  public displace(deltaValue: number): void {
    this.value += deltaValue;
  }

  public impulse(deltaVelocity: number): void {
    this.velocity += deltaVelocity;
  }

  public step(dtSec: number): number {
    const clampedDt = clamp(dtSec, 0, 0.033);
    if (clampedDt <= 0) return this.value;

    // 二分微步确保 omega 高达 45 时在 30FPS 下依然 100% 稳定收敛
    const subSteps = 2;
    const h = clampedDt / subSteps;
    const w = this.omega;
    const z = this.zeta;
    const w2 = w * w;
    const twoZW = 2 * z * w;

    for (let i = 0; i < subSteps; i++) {
      const accel = -w2 * (this.value - this.target) - twoZW * this.velocity;
      this.velocity += accel * h;
      this.value += this.velocity * h;
    }

    if (
      Math.abs(this.value - this.target) < 0.0002 &&
      Math.abs(this.velocity) < 0.002
    ) {
      this.value = this.target;
      this.velocity = 0;
    }

    return this.value;
  }
}

const silhouetteCache = new WeakMap<Texture, Texture>();

/**
 * 预烘焙纯白剪影纹理缓存 (0-Filter Batched Hit Flash)：
 * 使用离屏 Canvas `source-in` 合成将原精灵的 Alpha 通道原样映射为纯白 `#ffffff`，
 * 使 30 颗弹珠同屏高频触发白闪 + 绯红残影时保持单一渲染批次满帧 60FPS！
 */
export function getWhiteSilhouetteTexture(baseTex: Texture): Texture {
  if (!baseTex || baseTex === Texture.WHITE || baseTex === Texture.EMPTY) {
    return Texture.WHITE;
  }

  const cached = silhouetteCache.get(baseTex);
  if (cached && !cached.destroyed) {
    return cached;
  }

  if (typeof document === 'undefined') {
    return Texture.WHITE;
  }

  const source = baseTex.source;
  const resource = source?.resource as CanvasImageSource | undefined;
  if (!resource) {
    return Texture.WHITE;
  }

  const res = source.resolution || 1;
  const frame = baseTex.frame;
  const sx = Math.max(0, Math.round(frame.x * res));
  const sy = Math.max(0, Math.round(frame.y * res));
  const sw = Math.max(1, Math.round(frame.width * res));
  const sh = Math.max(1, Math.round(frame.height * res));

  try {
    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return Texture.WHITE;
    }

    ctx.clearRect(0, 0, sw, sh);
    ctx.drawImage(resource, sx, sy, sw, sh, 0, 0, sw, sh);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, sw, sh);
    ctx.globalCompositeOperation = 'source-over';

    const silSource = new CanvasSource({
      resource: canvas,
      resolution: res,
      scaleMode: 'linear',
      transparent: true,
    });
    const silTex = new Texture({
      source: silSource,
      label: `${baseTex.label ?? 'sprite'}_white_silhouette`,
    });

    silhouetteCache.set(baseTex, silTex);
    return silTex;
  } catch {
    return Texture.WHITE;
  }
}

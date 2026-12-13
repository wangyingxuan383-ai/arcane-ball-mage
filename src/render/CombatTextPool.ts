// ============================================================================
// 《秘术弹珠法师》预烘焙高 DPI 位图跳字对象池 (CombatTextPool v6.0)
// 职责：
// 1. 预安装描边投影 BitmapFont（严禁包含 \uFE0F 变体选择符以防宽度偏移）
// 2. 自动剥离 Emoji 变体选择符 (\uFE0F)
// 3. 64 槽位零 GC 复用 + 满池最老槽位 (max ageMs) 安全驱逐（绝不破坏 pool[0]）
// 4. 同怪 120ms 窗口伤害数字自动累加聚合 + 暴击金/绯红升格与微弹跳刷新
// 5. 机制徽章与伤害数字分层退避防重叠，保护首领血条清晰可读
// ============================================================================

import { BitmapFont, BitmapText, Container } from 'pixi.js';
import { clamp, clamp01, Easing, lerp } from './SpringAndTween';

export interface PooledCombatText {
  node: BitmapText;
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseScale: number;
  ageMs: number;
  lifeMs: number;
  minY: number;
  isMechanismCallout: boolean;
  batchKey: string | null;
  accumulatedDamage: number;
  timeSinceLastBatchHitMs: number;
  batchHits: number;
  hasCritInBatch: boolean;
  hasCrimsonInBatch: boolean;
  allBlockedInBatch: boolean;
  popPulseMs: number;
}

export interface DamageNumberSpawnOptions {
  x: number;
  y: number;
  damage: number;
  isCrit: boolean;
  isShieldBlocked: boolean;
  showDamageNumbers: boolean;
  batchKey?: string;
  isCrimsonCrit?: boolean;
  minCeilingY?: number;
}

const DAMAGE_BATCH_WINDOW_MS = 120;

let bitmapFontsInstalled = false;

export function ensureCombatBitmapFonts(): void {
  if (bitmapFontsInstalled || typeof document === 'undefined') return;
  bitmapFontsInstalled = true;

  const fontFamilyStack =
    '"Arial Black", "Segoe UI Black", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  // 注意：绝不包含 \uFE0F 变体选择符，防止 PixiJS BitmapFont 按码点拆分产生空字符宽度偏移
  const charSet =
    '0123456789+-xX×%!.ABCDEFGHIJKLMNOPQRSTUVWXYZ逃融化超导碎甲烈焰扩散圣盾抵消狂暴分裂汲取克制石化过载免伤破防瘫痪狂怒二阶虫洞圣泉超载双龙折返遗物圣裁奥义秘术折跃麻痹抗性霜火磁轨熔芯硬减结界冻方阵护卫噬魔玄铁统御免疫💥⚡🔥🌪🛡✨💚🌌 ';

  const variants: ReadonlyArray<{
    name: string;
    fill: string;
    fontSize: number;
    strokeWidth: number;
  }> = [
    { name: 'CombatDamageFont', fill: '#ffffff', fontSize: 34, strokeWidth: 6 },
    { name: 'CombatCritFont', fill: '#ffe047', fontSize: 42, strokeWidth: 7 },
    { name: 'CombatMegaCritFont', fill: '#ff5e4d', fontSize: 44, strokeWidth: 7 },
    { name: 'CombatHealFont', fill: '#4ade80', fontSize: 34, strokeWidth: 6 },
    { name: 'CombatHurtFont', fill: '#ff453a', fontSize: 38, strokeWidth: 6 },
    { name: 'CombatBlockedFont', fill: '#cbd5e1', fontSize: 28, strokeWidth: 5 },
    { name: 'CombatReactionFont', fill: '#fb923c', fontSize: 36, strokeWidth: 6 },
    { name: 'CombatArcaneFont', fill: '#7dd3fc', fontSize: 36, strokeWidth: 6 },
  ];

  for (const v of variants) {
    BitmapFont.install({
      name: v.name,
      chars: charSet,
      resolution: 2,
      padding: 8,
      style: {
        fontFamily: fontFamilyStack,
        fontSize: v.fontSize,
        fontWeight: '900',
        fill: v.fill,
        stroke: {
          color: '#120d1d',
          width: v.strokeWidth,
          join: 'round',
        },
        dropShadow: {
          color: '#07040e',
          alpha: 0.94,
          angle: Math.PI * 0.5,
          blur: 0,
          distance: 4,
        },
      },
    });
  }
}

export function stripEmojiVariationSelectors(text: string): string {
  return text.replace(/\uFE0F/g, '');
}

export class CombatTextPool {
  private readonly layer: Container;
  private readonly minTopY: number;
  private readonly pool: PooledCombatText[] = [];

  public constructor(layer: Container, minTopY: number) {
    this.layer = layer;
    this.minTopY = minTopY;
  }

  public prewarm(size = 64): void {
    for (let i = 0; i < size; i++) {
      const node = new BitmapText({
        text: '0',
        style: {
          fontFamily: 'CombatDamageFont',
        },
      });
      node.anchor.set(0.5, 0.5);
      node.visible = false;
      this.layer.addChild(node);
      this.pool.push({
        node,
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        baseScale: 1,
        ageMs: 0,
        lifeMs: 660,
        minY: this.minTopY,
        isMechanismCallout: false,
        batchKey: null,
        accumulatedDamage: 0,
        timeSinceLastBatchHitMs: 0,
        batchHits: 0,
        hasCritInBatch: false,
        hasCrimsonInBatch: false,
        allBlockedInBatch: false,
        popPulseMs: 0,
      });
    }
  }

  /**
   * 获取空闲槽位；若对象池全部处于激活态，则安全驱逐最老槽位 (最大 ageMs)，绝不硬编码覆盖 pool[0]！
   */
  private acquireSlot(): PooledCombatText | undefined {
    for (let i = 0; i < this.pool.length; i++) {
      const candidate = this.pool[i];
      if (candidate && !candidate.active) {
        return candidate;
      }
    }

    let oldestSlot: PooledCombatText | undefined;
    let maxAgeMs = -1;
    for (let i = 0; i < this.pool.length; i++) {
      const candidate = this.pool[i];
      if (candidate && candidate.ageMs > maxAgeMs) {
        maxAgeMs = candidate.ageMs;
        oldestSlot = candidate;
      }
    }
    return oldestSlot;
  }

  private resolveVerticalSeparation(slot: PooledCombatText, floorMinY: number): void {
    for (let pass = 0; pass < 4; pass++) {
      let adjusted = false;
      for (let i = 0; i < this.pool.length; i++) {
        const other = this.pool[i];
        if (
          other &&
          other !== slot &&
          other.active &&
          other.ageMs < 380 &&
          Math.abs(other.x - slot.x) < 116 &&
          Math.abs(other.y - slot.y) < 36
        ) {
          // 机制徽章始终向伤害数字上方错位，普通数字则在安全高度内错开
          const stepY = slot.isMechanismCallout ? -40 : -36;
          const nextY = Math.max(floorMinY, other.y + stepY);
          if (Math.abs(nextY - slot.y) > 0.5) {
            slot.y = nextY;
            adjusted = true;
          }
        }
      }
      if (!adjusted) break;
    }
  }

  /**
   * 怪物受击专用 120ms 窗口伤害累加跳字：
   * 同一怪物在 120ms 内连续受多颗弹珠命中时，原位累加整数伤害 (+25 -> +58 -> +142)，
   * 微刷新果冻弹跳并在任一命中暴击时自动升格为暴击金/炽绯红字体！
   */
  public spawnDamageNumber(opts: DamageNumberSpawnOptions): void {
    if (!opts.showDamageNumbers) {
      return;
    }

    const roundedDmg = Math.max(0, Math.round(opts.damage));
    const batchKey = opts.batchKey ?? null;
    const ceilingY = Math.max(this.minTopY, opts.minCeilingY ?? this.minTopY);

    if (batchKey) {
      for (let i = 0; i < this.pool.length; i++) {
        const existing = this.pool[i];
        if (
          existing &&
          existing.active &&
          !existing.isMechanismCallout &&
          existing.batchKey === batchKey &&
          existing.timeSinceLastBatchHitMs <= DAMAGE_BATCH_WINDOW_MS
        ) {
          existing.accumulatedDamage += roundedDmg;
          existing.timeSinceLastBatchHitMs = 0;
          existing.batchHits += 1;
          if (opts.isCrit) {
            existing.hasCritInBatch = true;
          }
          if (opts.isCrimsonCrit) {
            existing.hasCrimsonInBatch = true;
          }
          if (!opts.isShieldBlocked) {
            existing.allBlockedInBatch = false;
          }

          const fontFamily = existing.allBlockedInBatch
            ? 'CombatBlockedFont'
            : existing.hasCritInBatch
              ? existing.hasCrimsonInBatch || existing.batchHits >= 4
                ? 'CombatMegaCritFont'
                : 'CombatCritFont'
              : 'CombatDamageFont';

          const baseScale = existing.allBlockedInBatch
            ? 0.82
            : existing.hasCritInBatch
              ? Math.min(1.28, 1.16 + Math.min(4, existing.batchHits - 1) * 0.03)
              : Math.min(1.08, 0.94 + Math.min(4, existing.batchHits - 1) * 0.03);

          const nextLabel = existing.hasCritInBatch
            ? `${existing.accumulatedDamage}!`
            : `${existing.accumulatedDamage}`;

          existing.baseScale = baseScale;
          existing.popPulseMs = 115;
          existing.lifeMs = Math.min(1320, Math.max(existing.lifeMs, existing.ageMs + 480));
          existing.vy = clamp(existing.vy - 24, -88, -18);

          existing.node.style.fontFamily = fontFamily;
          existing.node.text = nextLabel;
          existing.node.alpha = 1;
          return;
        }
      }
    }

    const slot = this.acquireSlot();
    if (!slot) return;

    const fontFamily = opts.isShieldBlocked
      ? 'CombatBlockedFont'
      : opts.isCrit
        ? opts.isCrimsonCrit
          ? 'CombatMegaCritFont'
          : 'CombatCritFont'
        : 'CombatDamageFont';
    const baseScale = opts.isShieldBlocked ? 0.8 : opts.isCrit ? 1.16 : 0.94;
    const cleanText = opts.isCrit ? `${roundedDmg}!` : `${roundedDmg}`;

    slot.active = true;
    slot.ageMs = 0;
    slot.lifeMs = 660;
    slot.minY = ceilingY;
    slot.isMechanismCallout = false;
    slot.batchKey = batchKey;
    slot.accumulatedDamage = roundedDmg;
    slot.timeSinceLastBatchHitMs = 0;
    slot.batchHits = 1;
    slot.hasCritInBatch = opts.isCrit;
    slot.hasCrimsonInBatch = Boolean(opts.isCrimsonCrit);
    slot.allBlockedInBatch = opts.isShieldBlocked;
    slot.popPulseMs = 0;

    slot.x = opts.x + (Math.random() * 2 - 1) * 12;
    slot.y = Math.max(ceilingY, opts.y + (Math.random() * 2 - 1) * 5);
    this.resolveVerticalSeparation(slot, ceilingY);

    slot.vx = (Math.random() * 2 - 1) * 36;
    slot.vy = -106 - Math.random() * 22;
    slot.baseScale = baseScale;

    slot.node.style.fontFamily = fontFamily;
    slot.node.text = cleanText;
    slot.node.position.set(slot.x, slot.y);
    slot.node.scale.set(0.35 * baseScale);
    slot.node.alpha = 1;
    slot.node.visible = true;
  }

  public spawn(
    x: number,
    y: number,
    text: string,
    fontFamily: string,
    baseScale: number,
    showDamageNumbers: boolean,
    isMechanismCallout = false,
  ): void {
    if (!showDamageNumbers && !isMechanismCallout) {
      return;
    }

    const cleanText = stripEmojiVariationSelectors(text);
    if (!cleanText) return;

    const slot = this.acquireSlot();
    if (!slot) return;

    slot.active = true;
    slot.ageMs = 0;
    slot.lifeMs = isMechanismCallout ? 760 : 660;
    slot.minY = this.minTopY;
    slot.isMechanismCallout = isMechanismCallout;
    slot.batchKey = null;
    slot.accumulatedDamage = 0;
    slot.timeSinceLastBatchHitMs = 999;
    slot.batchHits = 0;
    slot.hasCritInBatch = false;
    slot.hasCrimsonInBatch = false;
    slot.allBlockedInBatch = false;
    slot.popPulseMs = 0;

    slot.x = x + (Math.random() * 2 - 1) * (isMechanismCallout ? 8 : 12);
    slot.y = Math.max(this.minTopY, y + (Math.random() * 2 - 1) * 5);
    this.resolveVerticalSeparation(slot, this.minTopY);

    slot.vx = (Math.random() * 2 - 1) * (isMechanismCallout ? 24 : 38);
    slot.vy = (isMechanismCallout ? -96 : -124) - Math.random() * 22;
    slot.baseScale = baseScale;

    slot.node.style.fontFamily = fontFamily;
    slot.node.text = cleanText;
    slot.node.position.set(slot.x, slot.y);
    slot.node.scale.set(0.35 * baseScale);
    slot.node.alpha = 1;
    slot.node.visible = true;
  }

  public update(rawDtSec: number): void {
    const rawMs = rawDtSec * 1000;
    for (let i = 0; i < this.pool.length; i++) {
      const item = this.pool[i];
      if (!item || !item.active) continue;

      item.ageMs += rawMs;
      item.timeSinceLastBatchHitMs += rawMs;
      if (item.popPulseMs > 0) {
        item.popPulseMs = Math.max(0, item.popPulseMs - rawMs);
      }

      if (item.ageMs >= item.lifeMs) {
        item.active = false;
        item.batchKey = null;
        item.node.visible = false;
        continue;
      }

      // 抛物线弹道（带顶部安全边界钳制，防止连击累加跳字冲入首领头顶血条）
      const gravity = item.isMechanismCallout ? 235 : 295;
      item.vy += gravity * rawDtSec;
      item.x += item.vx * rawDtSec;
      item.y = Math.max(item.minY, item.y + item.vy * rawDtSec);
      item.node.position.set(item.x, item.y);

      // 0.35 -> 1.35 -> 1.0 果冻超调弹出缩放 + 连击累加微回弹脉冲
      let scaleMult = 1;
      if (item.ageMs <= 85) {
        scaleMult = lerp(0.35, 1.35, Easing.quadOut(item.ageMs / 85));
      } else if (item.ageMs <= 175) {
        scaleMult = lerp(1.35, 1.0, Easing.quadOut((item.ageMs - 85) / 90));
      }
      if (item.popPulseMs > 0) {
        const pulseRatio = item.popPulseMs / 115;
        scaleMult *= 1 + 0.2 * Math.sin(pulseRatio * Math.PI);
      }
      item.node.scale.set(scaleMult * item.baseScale);

      const fadeStartMs = item.lifeMs - 200;
      if (item.ageMs > fadeStartMs) {
        item.node.alpha = clamp01(1 - (item.ageMs - fadeStartMs) / 200);
      } else {
        item.node.alpha = 1;
      }
    }
  }

  public clear(): void {
    for (const item of this.pool) {
      item.active = false;
      item.batchKey = null;
      item.node.visible = false;
    }
  }

  public destroy(): void {
    this.clear();
    this.pool.length = 0;
  }
}

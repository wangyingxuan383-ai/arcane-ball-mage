// ============================================================================
// 《秘术弹珠法师》预烘焙高 DPI 位图跳字对象池 (CombatTextPool)
// 职责：
// 1. 预安装 7 套描边投影 BitmapFont（严禁包含 \uFE0F 变体选择符以防宽度偏移）
// 2. 自动剥离 Emoji 变体选择符 (\uFE0F)
// 3. 64 槽位零 GC 复用 + 4 趟纵向防重叠错位退避 + 0.35->1.35->1.0 果冻回弹抛物线
// ============================================================================

import { BitmapFont, BitmapText, Container } from 'pixi.js';
import { clamp01, Easing, lerp } from './SpringAndTween';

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
}

let bitmapFontsInstalled = false;

export function ensureCombatBitmapFonts(): void {
  if (bitmapFontsInstalled || typeof document === 'undefined') return;
  bitmapFontsInstalled = true;

  const fontFamilyStack =
    '"Arial Black", "Segoe UI Black", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  // 注意：绝不包含 \uFE0F 变体选择符，防止 PixiJS BitmapFont 按码点拆分产生空字符宽度偏移
  const charSet =
    '0123456789+-xX×%!.ABCDEFGHIJKLMNOPQRSTUVWXYZ逃融化超导碎甲烈焰扩散圣盾抵消狂暴分裂汲取克制石化过载免伤破防瘫痪狂怒二阶虫洞圣泉超载双龙折返遗物圣裁奥义秘术折跃入口出口穿刺冰墙火附定身斩杀星光冲退聚怪落雷制导💥⚡🔥🌪🛡✨💚🌌 ';

  const variants: ReadonlyArray<{
    name: string;
    fill: string;
    fontSize: number;
    strokeWidth: number;
  }> = [
    { name: 'CombatDamageFont', fill: '#ffffff', fontSize: 34, strokeWidth: 6 },
    { name: 'CombatCritFont', fill: '#ffe047', fontSize: 42, strokeWidth: 7 },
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
      });
    }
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

    let slot: PooledCombatText | undefined;
    for (let i = 0; i < this.pool.length; i++) {
      const candidate = this.pool[i];
      if (candidate && !candidate.active) {
        slot = candidate;
        break;
      }
    }
    if (!slot) {
      slot = this.pool[0];
    }
    if (!slot) return;

    slot.active = true;
    slot.ageMs = 0;
    slot.lifeMs = isMechanismCallout ? 760 : 660;
    slot.x = x + (Math.random() * 2 - 1) * (isMechanismCallout ? 8 : 14);
    slot.y = y + (Math.random() * 2 - 1) * 6;

    // 4 趟纵向错位防堆叠退避算法
    for (let pass = 0; pass < 4; pass++) {
      let adjusted = false;
      for (let i = 0; i < this.pool.length; i++) {
        const other = this.pool[i];
        if (
          other &&
          other !== slot &&
          other.active &&
          other.ageMs < 360 &&
          Math.abs(other.x - slot.x) < 120 &&
          Math.abs(other.y - slot.y) < 38
        ) {
          const nextY = Math.max(this.minTopY, other.y - 40);
          if (nextY !== slot.y) {
            slot.y = nextY;
            adjusted = true;
          }
        }
      }
      if (!adjusted) break;
    }

    slot.vx = (Math.random() * 2 - 1) * (isMechanismCallout ? 28 : 44);
    slot.vy = (isMechanismCallout ? -148 : -135) - Math.random() * 30;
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
      if (item.ageMs >= item.lifeMs) {
        item.active = false;
        item.node.visible = false;
        continue;
      }

      // 抛物线弹道
      item.vy += 320 * rawDtSec;
      item.x += item.vx * rawDtSec;
      item.y += item.vy * rawDtSec;
      item.node.position.set(item.x, item.y);

      // 0.35 -> 1.35 -> 1.0 果冻超调弹出缩放
      let scaleMult = 1;
      if (item.ageMs <= 85) {
        scaleMult = lerp(0.35, 1.35, Easing.quadOut(item.ageMs / 85));
      } else if (item.ageMs <= 175) {
        scaleMult = lerp(1.35, 1.0, Easing.quadOut((item.ageMs - 85) / 90));
      }
      item.node.scale.set(scaleMult * item.baseScale);

      if (item.ageMs > 460) {
        item.node.alpha = clamp01(1 - (item.ageMs - 460) / (item.lifeMs - 460));
      } else {
        item.node.alpha = 1;
      }
    }
  }

  public clear(): void {
    for (const item of this.pool) {
      item.active = false;
      item.node.visible = false;
    }
  }

  public destroy(): void {
    this.clear();
    this.pool.length = 0;
  }
}

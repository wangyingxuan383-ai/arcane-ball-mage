// ============================================================================
// 《秘术弹珠法师》全 17 种棋盘战术互动机关程序化内源符文绘制器 (BoardPropPainter v6.0)
// 1. 彻底移除程序员调试浮字标签（冰墙/落雷/制导/穿刺/火附/定身/斩杀/星光等）
// 2. 全量替换为直接镌刻于机关本体的高精度内源奥术符文徽记 (Diegetic Arcane Sigils)
// 3. 仅在多耐久可击碎实体机关上保留紧凑数字耐久角标 (3 / 2 / 1)
// ============================================================================

import { BitmapText, Container, Graphics, RenderLayer } from 'pixi.js';
import type { BoardPropEntity, BoardPropKind, Vec2 } from '../core/contracts';
import { clamp } from './SpringAndTween';

export interface BoardPropVisual {
  id: string;
  kind: BoardPropKind;
  root: Container;
  shadow: Graphics;
  graphic: Graphics;
  badgeText: BitmapText | null;
  lastBadgeHp: number;
  hitPulseMs: number;
}

export const PROP_TRIGGER_COLORS: Record<BoardPropKind, number> = {
  prism_bumper: 0x38bdf8,
  powder_keg: 0xf97316,
  clone_gate: 0x38bdf8,
  stone_pillar: 0x94a3b8,
  portal_in: 0x38bdf8,
  portal_out: 0xa855f7,
  heal_crystal: 0x34d399,
  spike_grate: 0xe2e8f0,
  ice_wall: 0x7dd3fc,
  lava_vent: 0xf97316,
  vine_snare: 0x34d399,
  blood_altar: 0xf43f5e,
  star_mirror: 0xfde047,
  tide_geyser: 0x2dd4bf,
  sand_vortex: 0xfacc15,
  tesla_coil: 0x38bdf8,
  gravity_well: 0xc084fc,
};

export const PASS_THROUGH_FLOOR_PROPS: ReadonlySet<BoardPropKind> = new Set<BoardPropKind>([
  'spike_grate',
  'lava_vent',
  'vine_snare',
  'sand_vortex',
  'gravity_well',
]);

// 仅多击可碎实体机关显示紧凑剩余耐久数字角标 (2 / 3 -> 1)
export const BREAKABLE_SOLID_PROPS: ReadonlySet<BoardPropKind> = new Set<BoardPropKind>([
  'stone_pillar',
  'heal_crystal',
  'ice_wall',
  'blood_altar',
  'star_mirror',
  'tide_geyser',
  'tesla_coil',
]);

const DURABILITY_PILL_X = 22;
const DURABILITY_PILL_Y = 20;

function hasNumericDurabilityPill(prop: BoardPropEntity): boolean {
  return (
    BREAKABLE_SOLID_PROPS.has(prop.kind) &&
    prop.hp >= 1 &&
    prop.maxHp >= 2 &&
    prop.maxHp <= 10
  );
}

function drawDurabilityPillBg(g: Graphics, prop: BoardPropEntity): void {
  if (!hasNumericDurabilityPill(prop)) return;
  const borderColor =
    prop.hp <= 1 ? 0xff453a : (PROP_TRIGGER_COLORS[prop.kind] ?? 0xfacc15);
  g.roundRect(DURABILITY_PILL_X - 12, DURABILITY_PILL_Y - 9, 24, 18, 9)
    .fill({ color: 0x090d1b, alpha: 0.94 })
    .stroke({ color: borderColor, width: 2 });
}

function syncDurabilityBadgeText(vis: BoardPropVisual, prop: BoardPropEntity): void {
  if (!vis.badgeText) return;
  if (!hasNumericDurabilityPill(prop)) {
    vis.badgeText.visible = false;
    return;
  }
  vis.badgeText.visible = true;
  if (vis.lastBadgeHp !== prop.hp) {
    vis.lastBadgeHp = prop.hp;
    vis.badgeText.text = String(prop.hp);
    vis.badgeText.style.fontFamily = prop.hp <= 1 ? 'CombatHurtFont' : 'CombatCritFont';
  }
}

export function getBoardPropTargetZ(kind: BoardPropKind, centerY: number): number {
  return PASS_THROUGH_FLOOR_PROPS.has(kind) ? centerY - 36 : centerY + 18;
}

export function resolvePropTriggerSoundKind(kind: BoardPropKind): BoardPropKind {
  if (kind === 'powder_keg') {
    return 'powder_keg';
  }
  if (
    kind === 'clone_gate' ||
    kind === 'portal_in' ||
    kind === 'portal_out' ||
    kind === 'gravity_well' ||
    kind === 'sand_vortex'
  ) {
    return 'clone_gate';
  }
  if (
    kind === 'prism_bumper' ||
    kind === 'heal_crystal' ||
    kind === 'ice_wall' ||
    kind === 'star_mirror' ||
    kind === 'tesla_coil' ||
    kind === 'vine_snare' ||
    kind === 'lava_vent'
  ) {
    return 'prism_bumper';
  }
  return 'stone_pillar';
}

export function createBoardPropVisual(
  prop: BoardPropEntity,
  center: Vec2,
  shadowLayer: RenderLayer,
  worldLayer: Container,
): BoardPropVisual {
  const root = new Container();
  const shadow = new Graphics();
  const graphic = new Graphics();
  let badgeText: BitmapText | null = null;

  root.addChild(shadow, graphic);
  shadowLayer.attach(shadow);

  if (BREAKABLE_SOLID_PROPS.has(prop.kind)) {
    try {
      badgeText = new BitmapText({
        text: String(Math.max(1, prop.hp)),
        style: {
          fontFamily: prop.hp <= 1 ? 'CombatHurtFont' : 'CombatCritFont',
          fontSize: 14,
        },
      });
      badgeText.anchor.set(0.5, 0.5);
      badgeText.position.set(DURABILITY_PILL_X, DURABILITY_PILL_Y - 0.5);
      badgeText.visible = hasNumericDurabilityPill(prop);
      root.addChild(badgeText);
    } catch {
      badgeText = null;
    }
  }

  root.position.set(center.x, center.y);
  root.zIndex = getBoardPropTargetZ(prop.kind, center.y);
  worldLayer.addChild(root);

  return {
    id: prop.id,
    kind: prop.kind,
    root,
    shadow,
    graphic,
    badgeText,
    lastBadgeHp: hasNumericDurabilityPill(prop) ? prop.hp : -1,
    hitPulseMs: 0,
  };
}

export function destroyBoardPropVisual(
  vis: BoardPropVisual,
  shadowLayer: RenderLayer,
): void {
  try {
    shadowLayer.detach(vis.shadow);
  } catch {
    // 忽略已解绑状态
  }
  vis.root.destroy({ children: true });
}

export function paintBoardPropVisual(
  vis: BoardPropVisual,
  prop: BoardPropEntity,
  t: number,
): void {
  const g = vis.graphic;
  const sh = vis.shadow;
  g.clear();
  sh.clear();

  switch (prop.kind) {
    case 'clone_gate': {
      // 左右双底座接地阴影
      sh.ellipse(-35, 18, 12, 5.5)
        .fill({ color: 0x0a0d1c, alpha: 0.5 })
        .ellipse(35, 18, 12, 5.5)
        .fill({ color: 0x0a0d1c, alpha: 0.5 })
        .ellipse(0, 16, 28, 5)
        .fill({ color: 0x0ea5e9, alpha: 0.18 });

      const pulse = 0.5 + 0.5 * Math.sin(t * 6.5 + prop.col);

      // 1. 中央横向流光霓虹能量膜 (-34..+34)
      g.roundRect(-34, -12, 68, 22, 8).fill({
        color: 0x38bdf8,
        alpha: 0.18 + 0.12 * pulse,
      });

      for (let wIdx = 0; wIdx < 3; wIdx++) {
        const baseY = (wIdx - 1) * 5;
        const waveColor = wIdx === 1 ? 0xffffff : wIdx === 0 ? 0x7dd3fc : 0x22d3ee;
        const waveWidth = wIdx === 1 ? 2.8 : 1.8;
        g.moveTo(-33, baseY);
        for (let s = 1; s <= 8; s++) {
          const sx = -33 + (s / 8) * 66;
          const sy =
            baseY + Math.sin(t * 9.5 + s * 0.95 + wIdx * 1.4) * (wIdx === 1 ? 2.6 : 3.4);
          g.lineTo(sx, sy);
        }
        g.stroke({ color: waveColor, width: waveWidth, alpha: wIdx === 1 ? 0.95 : 0.72 });
      }

      // 2. 左右边缘双子青金符文方尖塔 (-35 & +35)
      for (const side of [-1, 1] as const) {
        const px = side * 35;
        g.roundRect(px - 8, 8, 16, 11, 3)
          .fill({ color: 0x1e293b })
          .stroke({ color: 0x090d1b, width: 2.2 });
        g.moveTo(px - 6, 10)
          .lineTo(px + 6, 10)
          .stroke({ color: 0xfbbf24, width: 2 });

        g.roundRect(px - 6, -24, 12, 34, 3)
          .fill({ color: 0x0f172a })
          .stroke({ color: 0x38bdf8, width: 1.8 });
        g.rect(px - 5, -10, 10, 4).fill({ color: 0xfacc15 });
        g.rect(px - 5, 0, 10, 3).fill({ color: 0xfacc15, alpha: 0.85 });

        const bob = Math.sin(t * 5.2 + side) * 2;
        const cy = -30 + bob;
        g.circle(px, cy, 8.5).fill({ color: 0x38bdf8, alpha: 0.34 });
        g.poly([px, cy - 7, px + 5.5, cy, px, cy + 7, px - 5.5, cy])
          .fill({ color: 0x7dd3fc })
          .stroke({ color: 0xfef08a, width: 1.8 });
      }

      // 3. 门楣内源双生幻球奥术纹章（替代旧文字标签，直觉传达一分为二复制！）
      const archY = -24;
      const splitOffset = 5.4 + pulse * 1.2;
      g.roundRect(-19, archY - 9, 38, 18, 9)
        .fill({ color: 0x090d1b, alpha: 0.92 })
        .stroke({ color: 0xfacc15, width: 2 });
      g.circle(-splitOffset, archY, 5.2)
        .fill({ color: 0x38bdf8, alpha: 0.92 })
        .stroke({ color: 0xffffff, width: 1.4 });
      g.circle(splitOffset, archY, 5.2)
        .fill({ color: 0xfacc15, alpha: 0.92 })
        .stroke({ color: 0xffffff, width: 1.4 });
      g.poly([0, archY - 4, 3, archY, 0, archY + 4, -3, archY]).fill({
        color: 0xffffff,
        alpha: 0.95,
      });
      break;
    }

    case 'prism_bumper': {
      const hoverY = Math.sin(t * 3.8 + prop.col * 1.1) * 3.5;
      const shadowScale = clamp(1 - hoverY / 45, 0.72, 1.05);
      sh.ellipse(0, 30, 23 * shadowScale, 8.5 * shadowScale).fill({
        color: 0x0a0d1c,
        alpha: 0.48,
      });

      const ringSpin = t * 1.8;
      g.circle(0, hoverY, 30).fill({ color: 0x38bdf8, alpha: 0.14 });
      for (let k = 0; k < 4; k++) {
        const a0 = ringSpin + (k * Math.PI) / 2;
        const arcColor = k % 2 === 0 ? 0x38bdf8 : 0xf472b6;
        g.arc(0, hoverY, 31, a0, a0 + 0.92).stroke({
          color: arcColor,
          width: 2.8,
          alpha: 0.88,
          cap: 'round',
        });
      }

      const spin = t * 1.15 + prop.row * 0.5;
      const r = 26;
      const verts: number[] = [];
      for (let k = 0; k < 8; k++) {
        const ang = spin + (k * Math.PI) / 4;
        const rad = k % 2 === 0 ? r : r * 0.82;
        verts.push(Math.cos(ang) * rad, hoverY + Math.sin(ang) * rad);
      }
      g.poly(verts)
        .fill({ color: 0x06b6d4 })
        .stroke({ color: 0x0f172a, width: 3.2, join: 'round' });

      for (let k = 0; k < 8; k++) {
        const a1 = spin + (k * Math.PI) / 4;
        const a2 = spin + ((k + 1) * Math.PI) / 4;
        const r1 = k % 2 === 0 ? r - 1.5 : r * 0.82 - 1.5;
        const r2 = (k + 1) % 2 === 0 ? r - 1.5 : r * 0.82 - 1.5;
        g.poly([
          0,
          hoverY,
          Math.cos(a1) * r1,
          hoverY + Math.sin(a1) * r1,
          Math.cos(a2) * r2,
          hoverY + Math.sin(a2) * r2,
        ]).fill({
          color: k % 2 === 0 ? 0x67e8f9 : 0xf472b6,
          alpha: k % 4 === 0 ? 0.88 : 0.72,
        });
      }

      const innerR = 11;
      g.poly([
        Math.cos(spin) * innerR,
        hoverY + Math.sin(spin) * innerR,
        Math.cos(spin + Math.PI * 0.5) * innerR,
        hoverY + Math.sin(spin + Math.PI * 0.5) * innerR,
        Math.cos(spin + Math.PI) * innerR,
        hoverY + Math.sin(spin + Math.PI) * innerR,
        Math.cos(spin + Math.PI * 1.5) * innerR,
        hoverY + Math.sin(spin + Math.PI * 1.5) * innerR,
      ])
        .fill({ color: 0xffffff, alpha: 0.94 })
        .stroke({ color: 0xe0f2fe, width: 1.6 });
      break;
    }

    case 'powder_keg': {
      sh.ellipse(0, 26, 26, 10).fill({ color: 0x0a0d1c, alpha: 0.56 });

      g.moveTo(-20, -20)
        .quadraticCurveTo(-27, 2, -20, 24)
        .quadraticCurveTo(0, 29, 20, 24)
        .quadraticCurveTo(27, 2, 20, -20)
        .quadraticCurveTo(0, -25, -20, -20)
        .closePath()
        .fill({ color: 0xb91c1c })
        .stroke({ color: 0x14080c, width: 3.2, join: 'round' });

      g.moveTo(-14, -19)
        .quadraticCurveTo(-20, 2, -14, 22)
        .stroke({ color: 0xef4444, width: 4, alpha: 0.55, cap: 'round' });
      g.moveTo(-7, -21)
        .quadraticCurveTo(-9, 2, -7, 24)
        .moveTo(7, -21)
        .quadraticCurveTo(9, 2, 7, 24)
        .stroke({ color: 0x450a0a, width: 1.8, alpha: 0.75 });

      for (const hy of [-11, 12] as const) {
        g.roundRect(-24, hy - 3.5, 48, 7, 3)
          .fill({ color: 0x334155 })
          .stroke({ color: 0x0f172a, width: 2 });
        g.circle(-14, hy, 2).fill({ color: 0xfbbf24 });
        g.circle(0, hy, 2.2).fill({ color: 0xfbbf24 });
        g.circle(14, hy, 2).fill({ color: 0xfbbf24 });
      }

      // 桶腹内源爆裂八芒星火纹章
      g.poly([0, -9, 9, 1, 0, 11, -9, 1])
        .fill({ color: 0xf97316 })
        .stroke({ color: 0x450a0a, width: 2 });
      g.poly([0, -5, 4.5, 1, 0, 7, -4.5, 1]).fill({ color: 0xfef08a });

      g.ellipse(0, -20, 19, 5.5)
        .fill({ color: 0x7f1d1d })
        .stroke({ color: 0x14080c, width: 2.2 });

      g.moveTo(0, -20)
        .quadraticCurveTo(4, -31, 12, -34)
        .stroke({ color: 0xd6d3d1, width: 2.8, cap: 'round' });

      const sparkFlicker = 0.75 + 0.45 * Math.abs(Math.sin(t * 24 + prop.col * 2));
      const sx = 12;
      const sy = -34;
      g.circle(sx, sy, 10 * sparkFlicker).fill({ color: 0xf97316, alpha: 0.45 });
      for (let k = 0; k < 6; k++) {
        const ang = t * 11 + (k * Math.PI) / 3;
        const ray = (5.5 + (k % 2) * 3.5) * sparkFlicker;
        g.moveTo(sx, sy)
          .lineTo(sx + Math.cos(ang) * ray, sy + Math.sin(ang) * ray)
          .stroke({ color: 0xfacc15, width: 2.2, cap: 'round' });
      }
      g.circle(sx, sy, 3.6).fill({ color: 0xffffff });
      break;
    }

    case 'portal_in': {
      // 空间虫洞入口：青紫向内坍缩漩涡 + 四向内敛星标箭头（无文字浮签）
      sh.ellipse(0, 26, 28, 10).fill({ color: 0x0a0d1c, alpha: 0.48 });
      const spin = -t * 3.4;
      const pulse = 0.5 + 0.5 * Math.sin(t * 6 + prop.col);

      g.circle(0, 0, 34 + pulse * 2).fill({ color: 0x38bdf8, alpha: 0.16 });
      g.circle(0, 0, 29)
        .fill({ color: 0x1e1b4b, alpha: 0.92 })
        .stroke({ color: 0x38bdf8, width: 3.2, alpha: 0.95 });
      g.circle(0, 0, 22).stroke({ color: 0xa855f7, width: 2.4, alpha: 0.88 });

      for (let k = 0; k < 4; k++) {
        const a0 = spin + (k * Math.PI) / 2;
        g.arc(0, 0, 18, a0, a0 + 1.05).stroke({
          color: k % 2 === 0 ? 0x7dd3fc : 0xd8b4fe,
          width: 3,
          alpha: 0.92,
          cap: 'round',
        });
        // 向内吸入脉冲星矢符文
        const chevAng = (k * Math.PI) / 2 + Math.PI * 0.25;
        const rIn = 14 + (1 - pulse) * 4;
        const tipX = Math.cos(chevAng) * rIn;
        const tipY = Math.sin(chevAng) * rIn;
        const baseR = rIn + 7;
        g.poly([
          tipX,
          tipY,
          Math.cos(chevAng - 0.24) * baseR,
          Math.sin(chevAng - 0.24) * baseR,
          Math.cos(chevAng + 0.24) * baseR,
          Math.sin(chevAng + 0.24) * baseR,
        ]).fill({ color: 0x7dd3fc, alpha: 0.92 });
      }
      g.circle(0, 0, 9.5)
        .fill({ color: 0x070412 })
        .stroke({ color: 0x67e8f9, width: 2.2 });
      g.circle(0, 0, 3.4).fill({ color: 0xe0f2fe, alpha: 0.85 });
      break;
    }

    case 'portal_out': {
      // 空间虫洞出口：金紫向外喷涌裂隙 + 斜下方喷射导流双层枪矢纹章（无文字浮签）
      sh.ellipse(0, 26, 28, 10).fill({ color: 0x0a0d1c, alpha: 0.48 });
      const spin = t * 3.8;
      const pulse = 0.5 + 0.5 * Math.sin(t * 6.5 + prop.col);

      g.circle(0, 0, 34 + pulse * 2).fill({ color: 0xfacc15, alpha: 0.16 });
      g.circle(0, 0, 28)
        .fill({ color: 0x2e1065, alpha: 0.92 })
        .stroke({ color: 0xfacc15, width: 3.2, alpha: 0.96 });
      g.circle(0, 0, 21).stroke({ color: 0xc084fc, width: 2.4, alpha: 0.88 });

      for (let k = 0; k < 4; k++) {
        const a0 = spin + (k * Math.PI) / 2;
        g.arc(0, 0, 17, a0, a0 + 1.05).stroke({
          color: k % 2 === 0 ? 0xfef08a : 0xe9d5ff,
          width: 3,
          alpha: 0.94,
          cap: 'round',
        });
      }
      g.circle(0, 0, 9.5).fill({ color: 0xfacc15, alpha: 0.96 });
      g.circle(0, 0, 5.2).fill({ color: 0xffffff });

      // 醒目内源斜向喷射导流双箭头纹章
      const dirSign = prop.col >= 3 ? -1 : 1;
      const arrowX = dirSign * (17 + pulse * 3.5);
      const arrowY = 17 + pulse * 3.5;
      g.poly([
        arrowX + dirSign * 7,
        arrowY + 7,
        arrowX - dirSign * 6,
        arrowY + 2,
        arrowX + dirSign * 2,
        arrowY - 6,
      ])
        .fill({ color: 0xfef08a, alpha: 0.98 })
        .stroke({ color: 0x1e1b4b, width: 1.8, join: 'round' });
      break;
    }

    case 'heal_crystal': {
      const hoverY = Math.sin(t * 3.6 + prop.col) * 3.5;
      sh.ellipse(0, 28, 25, 9.5).fill({ color: 0x0a0d1c, alpha: 0.52 });

      g.roundRect(-22, 15, 44, 12, 4)
        .fill({ color: 0x334155 })
        .stroke({ color: 0x0f172a, width: 2.5 });
      g.ellipse(0, 15, 18, 5).fill({ color: 0x10b981, alpha: 0.42 });

      const glowPulse = 0.5 + 0.5 * Math.sin(t * 5.2);
      g.circle(0, hoverY - 4, 29 + glowPulse * 3).fill({
        color: 0x34d399,
        alpha: 0.2 + 0.1 * glowPulse,
      });

      for (const side of [-1, 1] as const) {
        g.poly([
          side * 8,
          hoverY + 12,
          side * 20,
          hoverY - 4,
          side * 15,
          hoverY - 16,
          side * 5,
          hoverY - 2,
        ])
          .fill({ color: 0x059669 })
          .stroke({ color: 0x064e3b, width: 2 });
      }

      const mainPts = [
        0,
        hoverY - 31,
        14,
        hoverY - 12,
        10,
        hoverY + 14,
        0,
        hoverY + 18,
        -10,
        hoverY + 14,
        -14,
        hoverY - 12,
      ];
      g.poly(mainPts)
        .fill({ color: 0x10b981 })
        .stroke({ color: 0x022c22, width: 2.8, join: 'round' });
      g.poly([0, hoverY - 31, 0, hoverY + 18, -10, hoverY + 14, -14, hoverY - 12]).fill({
        color: 0x6ee7b7,
        alpha: 0.65,
      });

      // 晶心内源圣泉十字纹章
      const cy = hoverY - 7;
      g.roundRect(-7, cy - 2.4, 14, 4.8, 1.5).fill({ color: 0xffffff, alpha: 0.96 });
      g.roundRect(-2.4, cy - 7, 4.8, 14, 1.5).fill({ color: 0xffffff, alpha: 0.96 });

      for (let k = 0; k < Math.min(3, Math.max(1, prop.hp)); k++) {
        const ang = t * 2.4 + (k * Math.PI * 2) / Math.max(1, Math.min(3, prop.hp));
        const cx = Math.cos(ang) * 24;
        const oy = hoverY - 6 + Math.sin(ang) * 12;
        g.roundRect(cx - 4, oy - 1.3, 8, 2.6, 1).fill({ color: 0xd1fae5 });
        g.roundRect(cx - 1.3, oy - 4, 2.6, 8, 1).fill({ color: 0xd1fae5 });
      }

      drawDurabilityPillBg(g, prop);
      break;
    }

    case 'spike_grate': {
      // 第1界·地刺铁栅：锻铁铆钉格栅底盘 + 9枚寒芒精钢尖刺 + 中央穿刺双矛内源纹章
      sh.roundRect(-34, -30, 68, 60, 8).fill({ color: 0x060812, alpha: 0.54 });
      const glint = 0.5 + 0.5 * Math.sin(t * 5.2 + prop.col + prop.row);

      g.roundRect(-33, -29, 66, 58, 7)
        .fill({ color: 0x1e293b })
        .stroke({ color: 0x090d1b, width: 3 });
      g.roundRect(-28, -24, 56, 48, 4).fill({ color: 0x0b1020 });

      for (const barX of [-15, 0, 15] as const) {
        g.rect(barX - 2, -24, 4, 48).fill({ color: 0x334155 });
      }
      for (const barY of [-13, 0, 13] as const) {
        g.rect(-28, barY - 2, 56, 4).fill({ color: 0x475569 });
      }

      // 格栅斜向寒铁交叉矛纹（内源穿刺符号）
      g.moveTo(-20, 18)
        .lineTo(20, -18)
        .moveTo(20, 18)
        .lineTo(-20, -18)
        .stroke({ color: 0x64748b, width: 2, alpha: 0.65 });

      for (const [rx, ry] of [
        [-29, -25],
        [29, -25],
        [-29, 25],
        [29, 25],
      ] as const) {
        g.circle(rx, ry, 2.4).fill({ color: 0xfbbf24 });
      }

      // 9 枚立体双切面精钢尖刺（完整显露，零文字遮挡）
      for (const sy of [-12, 2, 16] as const) {
        for (const sx of [-16, 0, 16] as const) {
          const isCenter = sx === 0 && sy === 2;
          const tipLift = (isCenter ? 14 : 11.5) + glint * 2.2;
          const halfBase = isCenter ? 6.4 : 5.4;
          g.poly([sx, sy - tipLift, sx + halfBase, sy + 4, sx - halfBase, sy + 4])
            .fill({ color: 0x94a3b8 })
            .stroke({ color: 0x0f172a, width: 1.7, join: 'round' });
          g.poly([sx, sy - tipLift, sx, sy + 4, sx - halfBase, sy + 4]).fill({
            color: 0xf8fafc,
            alpha: 0.94,
          });
          g.circle(sx, sy - tipLift, isCenter ? 2 : 1.5).fill({
            color: 0xffffff,
            alpha: 0.76 + 0.24 * glint,
          });
        }
      }
      break;
    }

    case 'ice_wall': {
      // 第2界·极寒冰墙：多切面冰川晶障 + 晶壁中央镌刻发光六棱霜晶奥术符文
      sh.ellipse(0, 26, 33, 10.5).fill({ color: 0x0a0d1c, alpha: 0.52 });
      const pulse = 0.5 + 0.5 * Math.sin(t * 4.4 + prop.col);

      g.ellipse(0, 20, 32, 8).fill({ color: 0x38bdf8, alpha: 0.24 + 0.1 * pulse });

      for (const side of [-1, 1] as const) {
        const pts = [
          side * 10,
          20,
          side * 31,
          18,
          side * 28,
          -10,
          side * 18,
          -24,
          side * 8,
          -8,
        ];
        g.poly(pts)
          .fill({ color: 0x0284c7, alpha: 0.9 })
          .stroke({ color: 0x082f49, width: 2.5, join: 'round' });
        g.poly([side * 18, -24, side * 28, -10, side * 16, 16]).fill({
          color: 0x7dd3fc,
          alpha: 0.58,
        });
      }

      const mainWall = [-18, 21, -22, -8, -8, -31, 7, -28, 22, -9, 18, 21];
      g.poly(mainWall)
        .fill({ color: 0x38bdf8, alpha: 0.92 })
        .stroke({ color: 0x082f49, width: 3, join: 'round' });
      g.poly([-18, 21, -22, -8, -8, -31, 0, -29, -2, 21]).fill({
        color: 0xbae6fd,
        alpha: 0.68,
      });

      // 内源发光六棱霜晶符文 (Glowing Frost Crystal Rune)
      const ry = -3;
      g.poly([0, ry - 14, 11, ry, 0, ry + 14, -11, ry]).fill({
        color: 0x0369a1,
        alpha: 0.72,
      });
      for (let k = 0; k < 6; k++) {
        const ang = (k * Math.PI) / 3;
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        g.moveTo(0, ry)
          .lineTo(cos * 11.5, ry + sin * 11.5)
          .stroke({ color: 0xffffff, width: 2.2, alpha: 0.96, cap: 'round' });
        const branchR = 7;
        const bx = cos * branchR;
        const by = ry + sin * branchR;
        g.moveTo(bx + Math.cos(ang + 0.65) * 4, by + Math.sin(ang + 0.65) * 4)
          .lineTo(bx, by)
          .lineTo(bx + Math.cos(ang - 0.65) * 4, by + Math.sin(ang - 0.65) * 4)
          .stroke({ color: 0xe0f2fe, width: 1.6, alpha: 0.92, cap: 'round' });
      }
      g.poly([0, ry - 4.2, 3.4, ry, 0, ry + 4.2, -3.4, ry]).fill({ color: 0xffffff });

      if (prop.hp < prop.maxHp) {
        g.moveTo(-13, -17)
          .lineTo(-4, -8)
          .lineTo(-8, 6)
          .lineTo(6, 14)
          .stroke({ color: 0xfef08a, width: 2.4, cap: 'round', join: 'round' });
      }

      for (let k = 0; k < 3; k++) {
        const ang = t * 2.2 + (k * Math.PI * 2) / 3;
        const sx = Math.cos(ang) * 29;
        const sy = Math.sin(ang) * 10 - 4;
        g.poly([sx, sy - 4, sx + 3, sy, sx, sy + 4, sx - 3, sy]).fill({
          color: 0xe0f2fe,
          alpha: 0.92,
        });
      }

      drawDurabilityPillBg(g, prop);
      break;
    }

    case 'lava_vent': {
      // 第3界·熔岩喷口：玄武岩火山裂谷 + 中央升腾三舌赤金熔火冠冕纹章 (Magma Flame Crest)
      sh.ellipse(0, 6, 35, 22).fill({ color: 0x07040d, alpha: 0.62 });
      const pulse = 0.5 + 0.5 * Math.sin(t * 6.8 + prop.row);

      const rimPts = [
        -34,
        4,
        -28,
        -16,
        -10,
        -24,
        12,
        -23,
        30,
        -14,
        34,
        5,
        24,
        21,
        0,
        25,
        -25,
        20,
      ];
      g.poly(rimPts)
        .fill({ color: 0x271c26 })
        .stroke({ color: 0x09050c, width: 3.2, join: 'round' });
      g.poly([-28, -16, -10, -24, 12, -23, 22, -13, 0, -10, -20, -10]).fill({
        color: 0x443342,
        alpha: 0.72,
      });

      g.ellipse(0, 2, 24, 14)
        .fill({ color: 0xb91c1c })
        .stroke({ color: 0x450a0a, width: 2.2 });
      g.ellipse(0, 2, 18 + pulse * 2, 10 + pulse * 1.2).fill({
        color: 0xf97316,
        alpha: 0.92,
      });

      // 内源三舌熔火冠冕徽记 (Magma Flame Crest)
      const crestLift = pulse * 2.8;
      g.poly([
        0,
        -20 - crestLift,
        7,
        -7 - crestLift * 0.5,
        13,
        -13 - crestLift * 0.6,
        12,
        4,
        0,
        9,
        -12,
        4,
        -13,
        -13 - crestLift * 0.6,
        -7,
        -7 - crestLift * 0.5,
      ])
        .fill({ color: 0xef4444 })
        .stroke({ color: 0x450a0a, width: 2, join: 'round' });

      g.poly([
        0,
        -15 - crestLift,
        5,
        -4,
        8.5,
        -8,
        8,
        3,
        0,
        7,
        -8,
        3,
        -8.5,
        -8,
        -5,
        -4,
      ]).fill({ color: 0xf97316 });

      g.poly([0, -9 - crestLift * 0.8, 4.5, 1, 0, 5.5, -4.5, 1]).fill({
        color: 0xfef08a,
      });

      for (let b = 0; b < 3; b++) {
        const cyc = (t * (1.8 + b * 0.35) + b * 0.33) % 1;
        const bx = (b - 1) * 13 + Math.sin(t * 4 + b) * 2.5;
        const by = 4 - cyc * 24;
        const br = (1 - cyc * 0.65) * 3.8;
        g.circle(bx, by, br).fill({ color: 0xfef08a, alpha: 0.88 * (1 - cyc) });
      }
      break;
    }

    case 'vine_snare': {
      // 第4界·缠绕藤网：翡翠交织荆棘藤阵 + 8枚弯钩毒刺 + 翠绿缚足菱结符文 (Emerald Vine Thorns)
      sh.ellipse(0, 4, 34, 22).fill({ color: 0x06120e, alpha: 0.5 });
      const sway = Math.sin(t * 3.8 + prop.col) * 2.2;
      const pulse = 0.5 + 0.5 * Math.sin(t * 5.2 + prop.row);

      g.ellipse(0, 0, 31, 22).fill({ color: 0x10b981, alpha: 0.14 + 0.08 * pulse });

      g.ellipse(0, 0, 28, 19).stroke({ color: 0x064e3b, width: 6.5 });
      g.ellipse(0, 0, 28, 19).stroke({ color: 0x10b981, width: 3.6 });
      g.ellipse(0, 0, 17, 11.5).stroke({ color: 0x047857, width: 4.5 });
      g.ellipse(0, 0, 17, 11.5).stroke({ color: 0x34d399, width: 2.2 });

      g.moveTo(-26, -12)
        .quadraticCurveTo(0, sway, 26, 12)
        .moveTo(-26, 12)
        .quadraticCurveTo(0, -sway, 26, -12)
        .stroke({ color: 0x6ee7b7, width: 2.5, cap: 'round' });

      // 8 枚高对比度翡翠绯尖荆棘倒刺
      for (let k = 0; k < 8; k++) {
        const ang = (k * Math.PI) / 4 + 0.2;
        const tx = Math.cos(ang) * 26.5;
        const ty = Math.sin(ang) * 18.2;
        const outX = tx + Math.cos(ang + 0.18) * 7.5;
        const outY = ty + Math.sin(ang + 0.18) * 6.2;
        g.poly([
          outX,
          outY,
          tx - Math.sin(ang) * 3.4,
          ty + Math.cos(ang) * 3.4,
          tx + Math.sin(ang) * 3.4,
          ty - Math.cos(ang) * 3.4,
        ])
          .fill({ color: k % 2 === 0 ? 0xf43f5e : 0x34d399 })
          .stroke({ color: 0x022c22, width: 1.4 });
      }

      // 中央缚足菱锁晶核
      g.poly([0, -9, 9, 0, 0, 9, -9, 0])
        .fill({ color: 0x064e3b })
        .stroke({ color: 0x6ee7b7, width: 2.2 });
      g.circle(0, 0, 3.6).fill({ color: 0xecfdf5 });
      break;
    }

    case 'blood_altar': {
      // 第5界·猩红祭坛：哥特黑曜圣爵 + 悬浮绯金断头斩杀残月纹章 (Crimson Execution Crescent)
      sh.ellipse(0, 27, 28, 10).fill({ color: 0x0a0612, alpha: 0.58 });
      const pulse = 0.5 + 0.5 * Math.sin(t * 5.6 + prop.col);
      const bob = Math.sin(t * 3.8) * 2.5;

      g.ellipse(0, 21, 27 + pulse * 2, 8.5)
        .fill({ color: 0xe11d48, alpha: 0.2 + 0.1 * pulse })
        .stroke({ color: 0xf43f5e, width: 1.8, alpha: 0.8 });

      g.roundRect(-23, 14, 46, 12, 4)
        .fill({ color: 0x1e1b2e })
        .stroke({ color: 0x090612, width: 2.6 });
      g.poly([-16, 15, -12, -6, 12, -6, 16, 15])
        .fill({ color: 0x2e1028 })
        .stroke({ color: 0x090612, width: 2.6, join: 'round' });
      g.moveTo(0, -4)
        .lineTo(0, 13)
        .stroke({ color: 0xf43f5e, width: 2.2, alpha: 0.9 });

      const cupY = -11 + bob;
      g.poly([-15, cupY - 7, 15, cupY - 7, 9, cupY + 6, -9, cupY + 6])
        .fill({ color: 0x9f1239 })
        .stroke({ color: 0xfbbf24, width: 2.2, join: 'round' });
      g.ellipse(0, cupY - 7, 14, 4.2)
        .fill({ color: 0xff2d55 })
        .stroke({ color: 0xfef08a, width: 1.5 });

      // 内源猩红斩杀新月刃徽记 (Crimson Execution Crescent)
      const cresY = cupY - 21;
      g.circle(0, cresY, 13 + pulse * 2).fill({ color: 0xf43f5e, alpha: 0.26 });
      const crescentPts: number[] = [];
      const outerR = 12;
      const innerR = 9.2;
      const innerOffsetX = 4.6;
      const innerOffsetY = -1.6;
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * 0.28 + (i / 10) * Math.PI * 1.44;
        crescentPts.push(Math.cos(a) * outerR, cresY + Math.sin(a) * outerR);
      }
      for (let i = 10; i >= 0; i--) {
        const a = Math.PI * 0.36 + (i / 10) * Math.PI * 1.28;
        crescentPts.push(
          innerOffsetX + Math.cos(a) * innerR,
          cresY + innerOffsetY + Math.sin(a) * innerR,
        );
      }
      g.poly(crescentPts)
        .fill({ color: 0xff2d55 })
        .stroke({ color: 0xfef08a, width: 1.8, join: 'round' });
      g.poly([4, cresY - 5, 7, cresY - 1, 4, cresY + 3, 1, cresY - 1]).fill({
        color: 0xffffff,
        alpha: 0.95,
      });

      drawDurabilityPillBg(g, prop);
      break;
    }

    case 'star_mirror': {
      // 第6界·分光星镜：黄金星盘底座 + 镜心璀璨八芒棱星纹章 (8-Point Prism Star)
      sh.ellipse(0, 27, 27, 9.5).fill({ color: 0x0a0d1c, alpha: 0.52 });
      const hoverY = Math.sin(t * 3.6 + prop.row) * 3;
      const pulse = 0.5 + 0.5 * Math.sin(t * 6.2 + prop.col);

      g.ellipse(0, 21, 24, 7.5)
        .fill({ color: 0x1e293b })
        .stroke({ color: 0xfacc15, width: 2.2 });

      g.moveTo(-35, hoverY - 3)
        .lineTo(35, hoverY - 3)
        .stroke({ color: 0x38bdf8, width: 4.5, alpha: 0.26 + 0.18 * pulse, cap: 'round' });

      const cy = hoverY - 3;
      g.circle(0, cy, 28).fill({ color: 0x38bdf8, alpha: 0.18 + 0.1 * pulse });
      g.poly([-19, cy + 16, -22, cy - 6, 6, cy - 24, 22, cy - 12, 19, cy + 12, -4, cy + 22])
        .fill({ color: 0xd97706 })
        .stroke({ color: 0x1e1b4b, width: 2.8, join: 'round' });
      g.poly([-15, cy + 12, -18, cy - 5, 5, cy - 19, 18, cy - 9, 14, cy + 9, -3, cy + 17])
        .fill({ color: 0x1d4ed8 })
        .stroke({ color: 0xfef08a, width: 2, join: 'round' });

      // 内源八芒棱晶星纹章 (8-Point Prism Star)
      const rMajor = 13.5 + pulse * 2;
      const rMinor = 9.5 + pulse * 1.2;
      const rValley = 3.6;
      const starPts: number[] = [];
      for (let k = 0; k < 16; k++) {
        const ang = (k * Math.PI) / 8;
        const rad = k % 2 === 1 ? rValley : k % 4 === 0 ? rMajor : rMinor;
        starPts.push(Math.cos(ang) * rad, cy + Math.sin(ang) * rad);
      }
      g.poly(starPts)
        .fill({ color: 0xfef08a, alpha: 0.96 })
        .stroke({ color: 0x38bdf8, width: 1.5, join: 'round' });
      g.circle(0, cy, 3.6).fill({ color: 0xffffff });

      drawDurabilityPillBg(g, prop);
      break;
    }

    case 'tide_geyser': {
      // 第7界·潮汐水柱：深海珊瑚喷口 + 冲天双层碧涛推浪纹章
      sh.ellipse(0, 24, 30, 11).fill({ color: 0x07131c, alpha: 0.52 });
      const spin = t * 4.2;
      const pulse = 0.5 + 0.5 * Math.sin(t * 6.4 + prop.col);

      g.ellipse(0, 12, 29, 14)
        .fill({ color: 0x0f766e })
        .stroke({ color: 0x042f2e, width: 3 });
      g.ellipse(0, 11, 21, 9.5)
        .fill({ color: 0x083344 })
        .stroke({ color: 0x2dd4bf, width: 2.2 });

      for (let k = 0; k < 3; k++) {
        const a0 = spin + (k * Math.PI * 2) / 3;
        g.arc(0, 6, 17, a0, a0 + 1.25).stroke({
          color: k % 2 === 0 ? 0x5eead4 : 0xbae6fd,
          width: 3,
          alpha: 0.9,
          cap: 'round',
        });
      }

      const jetH = 26 + pulse * 6;
      g.poly([-11, 12, -6, 12 - jetH, 0, 6 - jetH, 6, 12 - jetH, 11, 12]).fill({
        color: 0x2dd4bf,
        alpha: 0.85,
      });
      g.poly([-5, 11, -2.5, 14 - jetH, 2.5, 14 - jetH, 5, 11]).fill({
        color: 0xf0fdfa,
        alpha: 0.92,
      });

      // 双层向上冲退海浪箭头纹章
      for (const offset of [0, 9] as const) {
        const chevY = -14 - pulse * 4 + offset;
        g.poly([
          0,
          chevY - 8,
          10,
          chevY + 2,
          5,
          chevY + 2,
          0,
          chevY - 3,
          -5,
          chevY + 2,
          -10,
          chevY + 2,
        ])
          .fill({ color: offset === 0 ? 0xffffff : 0x99f6e4, alpha: 0.96 })
          .stroke({ color: 0x083344, width: 1.4, join: 'round' });
      }

      drawDurabilityPillBg(g, prop);
      break;
    }

    case 'sand_vortex': {
      // 第8界·流沙漩涡：黄金流沙漩涡盘 + 四向向心引力沙暴箭头纹章
      sh.ellipse(0, 2, 35, 23).fill({ color: 0x1c1206, alpha: 0.48 });
      const spin = -t * 3.8;
      const pulse = 0.5 + 0.5 * Math.sin(t * 5.5 + prop.row);

      g.ellipse(0, 0, 33 + pulse * 2, 22 + pulse)
        .fill({ color: 0xd97706, alpha: 0.24 })
        .stroke({ color: 0xf59e0b, width: 2, alpha: 0.65 });
      g.ellipse(0, 0, 26, 17).fill({ color: 0xb45309, alpha: 0.68 });
      g.ellipse(0, 0, 17, 11).fill({ color: 0x78350f, alpha: 0.85 });

      for (let k = 0; k < 4; k++) {
        const a0 = spin + (k * Math.PI) / 2;
        g.arc(0, 0, 23, a0, a0 + 1.15).stroke({
          color: k % 2 === 0 ? 0xfacc15 : 0xfef08a,
          width: 3.2,
          alpha: 0.9,
          cap: 'round',
        });
        g.arc(
          0,
          0,
          13,
          -spin * 1.2 + (k * Math.PI) / 2,
          -spin * 1.2 + (k * Math.PI) / 2 + 1.0,
        ).stroke({
          color: 0xfde047,
          width: 2.2,
          alpha: 0.85,
          cap: 'round',
        });
      }

      // 左右向心聚拢双箭头纹章
      for (const side of [-1, 1] as const) {
        const ax = side * (16 - pulse * 2.5);
        g.poly([ax - side * 5, 0, ax + side * 3, -4.5, ax + side * 3, 4.5]).fill({
          color: 0xfef9c3,
          alpha: 0.94,
        });
      }

      g.ellipse(0, 0, 7.5, 5)
        .fill({ color: 0x1c1008 })
        .stroke({ color: 0xfacc15, width: 1.8 });
      break;
    }

    case 'tesla_coil': {
      // 第9界·超导磁暴塔：三阶感应铜环 + 塔腹高压落雷闪电徽记 (Lightning Spire Bolt)
      sh.ellipse(0, 28, 28, 10).fill({ color: 0x0a0d1c, alpha: 0.56 });
      const pulse = 0.5 + 0.5 * Math.sin(t * 14 + prop.col * 2);

      g.roundRect(-24, 14, 48, 13, 4)
        .fill({ color: 0x92400e })
        .stroke({ color: 0x0f172a, width: 2.8 });
      g.roundRect(-20, 16, 40, 4, 2).fill({ color: 0xfbbf24, alpha: 0.85 });

      g.poly([-13, 15, -9, -16, 9, -16, 13, 15])
        .fill({ color: 0x1e293b })
        .stroke({ color: 0x090d1b, width: 2.6 });
      for (const [ry, rw] of [
        [8, 17.5],
        [-2, 15],
        [-11, 12.5],
      ] as const) {
        g.roundRect(-rw, ry - 2.4, rw * 2, 4.8, 2.4)
          .fill({ color: 0xd97706 })
          .stroke({ color: 0x0f172a, width: 1.8 });
      }

      // 塔腹内源落雷闪电徽盘 (Lightning Spire Bolt)
      g.circle(0, 0, 9.5)
        .fill({ color: 0x090d1b, alpha: 0.94 })
        .stroke({ color: 0x38bdf8, width: 1.8 });
      g.poly([-1.5, -7.5, 4.5, -1, 0.5, -1, 2.5, 7.5, -4.5, 0.8, -0.5, 0.8]).fill({
        color: 0xfef08a,
      });

      const orbY = -23;
      g.circle(0, orbY, 15 + pulse * 3).fill({ color: 0x38bdf8, alpha: 0.3 + 0.18 * pulse });
      g.circle(0, orbY, 9.5)
        .fill({ color: 0x38bdf8 })
        .stroke({ color: 0x082f49, width: 2.4 });
      g.circle(-2.5, orbY - 2.5, 4).fill({ color: 0xffffff });

      for (let k = 0; k < 3; k++) {
        const ang = t * 9.5 + (k * Math.PI * 2) / 3;
        const midX = Math.cos(ang + 0.35) * 11;
        const midY = orbY + Math.sin(ang + 0.35) * 9;
        const tipX = Math.cos(ang) * 19;
        const tipY = orbY + Math.sin(ang) * 15;
        g.moveTo(0, orbY)
          .lineTo(midX, midY)
          .lineTo(tipX, tipY)
          .stroke({ color: k === 0 ? 0xfef08a : 0x7dd3fc, width: 2.2, cap: 'round' });
      }

      drawDurabilityPillBg(g, prop);
      break;
    }

    case 'gravity_well': {
      // 第10界·坍缩奇点井：紫晶视界 + 旋转星盘十字准星符文 (Astrolabe Crosshair Rune)
      sh.ellipse(0, 4, 34, 21).fill({ color: 0x05020d, alpha: 0.58 });
      const spin = -t * 4.4;
      const astrolabeSpin = t * 1.4;
      const pulse = 0.5 + 0.5 * Math.sin(t * 6.5 + prop.col);

      g.circle(0, 0, 32 + pulse * 2.5).fill({ color: 0x9333ea, alpha: 0.2 });
      g.ellipse(0, 0, 30, 14).stroke({
        color: 0xf472b6,
        width: 2.8,
        alpha: 0.72 + 0.16 * pulse,
      });

      // 内源星盘制导准星环 (Astrolabe Crosshair Rune)
      g.circle(0, 0, 24).stroke({ color: 0xc084fc, width: 2.2, alpha: 0.88 });
      for (let k = 0; k < 4; k++) {
        const cAng = astrolabeSpin + (k * Math.PI) / 2;
        const cos = Math.cos(cAng);
        const sin = Math.sin(cAng);
        g.moveTo(cos * 18, sin * 18)
          .lineTo(cos * 28, sin * 28)
          .stroke({ color: 0xfef08a, width: 2.4, alpha: 0.94, cap: 'round' });
        const dAng = cAng + Math.PI * 0.25;
        g.circle(Math.cos(dAng) * 24, Math.sin(dAng) * 24, 2.2).fill({
          color: 0x7dd3fc,
          alpha: 0.92,
        });
      }

      for (let k = 0; k < 4; k++) {
        const a0 = spin + (k * Math.PI) / 2;
        g.arc(0, 0, 15.5, a0, a0 + 1.15).stroke({
          color: k % 2 === 0 ? 0xe879f9 : 0x38bdf8,
          width: 2.6,
          alpha: 0.92,
          cap: 'round',
        });
      }

      g.circle(0, 0, 9.5)
        .fill({ color: 0x04010a })
        .stroke({ color: 0xfde047, width: 2.2, alpha: 0.94 });
      g.circle(0, 0, 2.6).fill({ color: 0xffffff, alpha: 0.95 });
      break;
    }

    case 'stone_pillar':
    default: {
      sh.ellipse(0, 28, 29, 10.5).fill({ color: 0x0a0d1c, alpha: 0.56 });

      const maxHp = Math.max(1, prop.maxHp);
      const dmgStage = maxHp - prop.hp;

      g.roundRect(-27, 14, 54, 14, 4)
        .fill({ color: 0x475569 })
        .stroke({ color: 0x0f172a, width: 2.8 });
      g.moveTo(-24, 16)
        .lineTo(24, 16)
        .stroke({ color: 0x94a3b8, width: 2 });

      const shaftPts = [-21, 15, -17, -25, 0, -37, 17, -25, 21, 15];
      g.poly(shaftPts).fill({ color: 0x64748b });
      g.poly([-21, 15, -17, -25, 0, -37, 0, 15]).fill({
        color: 0x94a3b8,
        alpha: 0.55,
      });
      g.poly([0, -37, 17, -25, 21, 15, 0, 15]).fill({
        color: 0x334155,
        alpha: 0.48,
      });
      g.poly(shaftPts).stroke({ color: 0x0f172a, width: 3.2, join: 'round' });

      const runeGlowColor = dmgStage >= 2 ? 0xfbbf24 : 0x38bdf8;
      const runePulse = 0.55 + 0.35 * Math.sin(t * (dmgStage >= 2 ? 10 : 4));
      g.poly([0, -21, 8, -11, 0, -1, -8, -11]).stroke({
        color: runeGlowColor,
        width: 2.2,
        alpha: runePulse,
      });
      g.moveTo(0, -27)
        .lineTo(0, 7)
        .stroke({ color: runeGlowColor, width: 1.8, alpha: runePulse * 0.8 });

      if (prop.hp < maxHp) {
        const crackColor = prop.hp <= 1 ? 0xfef08a : 0xf59e0b;
        const crackGlow = prop.hp <= 1 ? 0xf97316 : 0x38bdf8;

        g.moveTo(-17, -18)
          .lineTo(-7, -12)
          .lineTo(-10, -4)
          .lineTo(3, 1)
          .stroke({ color: 0x0f172a, width: 4.2, cap: 'round', join: 'round' });
        g.moveTo(-17, -18)
          .lineTo(-7, -12)
          .lineTo(-10, -4)
          .lineTo(3, 1)
          .stroke({ color: crackColor, width: 2, alpha: 0.95, cap: 'round', join: 'round' });

        if (prop.hp <= 1 && maxHp > 1) {
          g.moveTo(17, -14)
            .lineTo(6, -6)
            .lineTo(10, 4)
            .lineTo(-6, 12)
            .stroke({ color: 0x0f172a, width: 4.4, cap: 'round', join: 'round' });
          g.moveTo(17, -14)
            .lineTo(6, -6)
            .lineTo(10, 4)
            .lineTo(-6, 12)
            .stroke({
              color: crackColor,
              width: 2.4,
              alpha: 0.98,
              cap: 'round',
              join: 'round',
            });
          g.circle(0, -5, 9).fill({ color: crackGlow, alpha: 0.28 + 0.2 * runePulse });
        }
      }

      drawDurabilityPillBg(g, prop);
      break;
    }
  }

  syncDurabilityBadgeText(vis, prop);
}

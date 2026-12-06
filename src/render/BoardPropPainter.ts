// ============================================================================
// 《秘术弹珠法师》全 17 种棋盘战术互动机关程序化矢量绘制器 (BoardPropPainter)
// 涵盖基础机关与十界生态专属机关的主题光色、徽章标签、Y轴层级与动态矢量渲染
// ============================================================================

import { BitmapText, Container, Graphics, RenderLayer } from 'pixi.js';
import type { BoardPropEntity, BoardPropKind, Vec2 } from '../core/contracts';
import { clamp } from './SpringAndTween';

export interface PropBadgeConfig {
  label: string;
  fontFamily: string;
  fontSize: number;
  yOffset: number;
  borderColor: number;
}

export interface BoardPropVisual {
  id: string;
  kind: BoardPropKind;
  root: Container;
  shadow: Graphics;
  graphic: Graphics;
  badgeText: BitmapText | null;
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

export const PROP_BADGE_CONFIG: Partial<Record<BoardPropKind, PropBadgeConfig>> = {
  clone_gate: {
    label: '×2',
    fontFamily: 'CombatCritFont',
    fontSize: 13,
    yOffset: -25,
    borderColor: 0xfacc15,
  },
  portal_in: {
    label: '入口',
    fontFamily: 'CombatArcaneFont',
    fontSize: 14,
    yOffset: -33,
    borderColor: 0x38bdf8,
  },
  portal_out: {
    label: '出口',
    fontFamily: 'CombatCritFont',
    fontSize: 14,
    yOffset: -33,
    borderColor: 0xfacc15,
  },
  spike_grate: {
    label: '穿刺',
    fontFamily: 'CombatBlockedFont',
    fontSize: 13,
    yOffset: 28,
    borderColor: 0x94a3b8,
  },
  ice_wall: {
    label: '冰墙',
    fontFamily: 'CombatArcaneFont',
    fontSize: 13,
    yOffset: -33,
    borderColor: 0x7dd3fc,
  },
  lava_vent: {
    label: '火附',
    fontFamily: 'CombatReactionFont',
    fontSize: 13,
    yOffset: 28,
    borderColor: 0xf97316,
  },
  vine_snare: {
    label: '定身',
    fontFamily: 'CombatHealFont',
    fontSize: 13,
    yOffset: 28,
    borderColor: 0x34d399,
  },
  blood_altar: {
    label: '斩杀',
    fontFamily: 'CombatHurtFont',
    fontSize: 13,
    yOffset: -34,
    borderColor: 0xf43f5e,
  },
  star_mirror: {
    label: '星光',
    fontFamily: 'CombatCritFont',
    fontSize: 13,
    yOffset: -34,
    borderColor: 0xfacc15,
  },
  tide_geyser: {
    label: '冲退',
    fontFamily: 'CombatArcaneFont',
    fontSize: 13,
    yOffset: -33,
    borderColor: 0x2dd4bf,
  },
  sand_vortex: {
    label: '聚怪',
    fontFamily: 'CombatCritFont',
    fontSize: 13,
    yOffset: 28,
    borderColor: 0xfacc15,
  },
  tesla_coil: {
    label: '落雷',
    fontFamily: 'CombatArcaneFont',
    fontSize: 13,
    yOffset: 27,
    borderColor: 0x38bdf8,
  },
  gravity_well: {
    label: '制导',
    fontFamily: 'CombatCritFont',
    fontSize: 13,
    yOffset: 28,
    borderColor: 0xc084fc,
  },
};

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

  const badgeCfg = PROP_BADGE_CONFIG[prop.kind];
  if (badgeCfg) {
    try {
      badgeText = new BitmapText({
        text: badgeCfg.label,
        style: {
          fontFamily: badgeCfg.fontFamily,
          fontSize: badgeCfg.fontSize,
        },
      });
      badgeText.anchor.set(0.5, 0.5);
      badgeText.position.set(0, badgeCfg.yOffset);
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
        // 黑曜金边基座
        g.roundRect(px - 8, 8, 16, 11, 3)
          .fill({ color: 0x1e293b })
          .stroke({ color: 0x090d1b, width: 2.2 });
        g.moveTo(px - 6, 10)
          .lineTo(px + 6, 10)
          .stroke({ color: 0xfbbf24, width: 2 });

        // 符文柱身
        g.roundRect(px - 6, -24, 12, 34, 3)
          .fill({ color: 0x0f172a })
          .stroke({ color: 0x38bdf8, width: 1.8 });
        g.rect(px - 5, -10, 10, 4).fill({ color: 0xfacc15 });
        g.rect(px - 5, 0, 10, 3).fill({ color: 0xfacc15, alpha: 0.85 });

        // 塔顶悬浮青金棱晶核心
        const bob = Math.sin(t * 5.2 + side) * 2;
        const cy = -30 + bob;
        g.circle(px, cy, 8.5).fill({ color: 0x38bdf8, alpha: 0.34 });
        g.poly([px, cy - 7, px + 5.5, cy, px, cy + 7, px - 5.5, cy])
          .fill({ color: 0x7dd3fc })
          .stroke({ color: 0xfef08a, width: 1.8 });
      }

      // 3. 顶部 ×2 倍增胶囊衬底
      g.roundRect(-22, -34, 44, 18, 8)
        .fill({ color: 0x090d1b, alpha: 0.9 })
        .stroke({ color: 0xfacc15, width: 2.2 });

      if (vis.badgeText) {
        vis.badgeText.scale.set(1);
      }
      break;
    }

    case 'prism_bumper': {
      const hoverY = Math.sin(t * 3.8 + prop.col * 1.1) * 3.5;
      const shadowScale = clamp(1 - hoverY / 45, 0.72, 1.05);
      sh.ellipse(0, 30, 23 * shadowScale, 8.5 * shadowScale).fill({
        color: 0x0a0d1c,
        alpha: 0.48,
      });

      // 外层青紫双色反向旋转折射光环 (r = 31)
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

      // 旋转八切面青品红折射水晶 (r = 26)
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

      // 交替青色与品红晶体切面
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

      // 中央纯白高光晶台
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

      // 饱满鼓腹绯红炼金火药桶身
      g.moveTo(-20, -20)
        .quadraticCurveTo(-27, 2, -20, 24)
        .quadraticCurveTo(0, 29, 20, 24)
        .quadraticCurveTo(27, 2, 20, -20)
        .quadraticCurveTo(0, -25, -20, -20)
        .closePath()
        .fill({ color: 0xb91c1c })
        .stroke({ color: 0x14080c, width: 3.2, join: 'round' });

      // 左侧高光木条与木桶竖向拼缝
      g.moveTo(-14, -19)
        .quadraticCurveTo(-20, 2, -14, 22)
        .stroke({ color: 0xef4444, width: 4, alpha: 0.55, cap: 'round' });
      g.moveTo(-7, -21)
        .quadraticCurveTo(-9, 2, -7, 24)
        .moveTo(7, -21)
        .quadraticCurveTo(9, 2, 7, 24)
        .stroke({ color: 0x450a0a, width: 1.8, alpha: 0.75 });

      // 上下双道厚重黑铁金铆箍环
      for (const hy of [-11, 12] as const) {
        g.roundRect(-24, hy - 3.5, 48, 7, 3)
          .fill({ color: 0x334155 })
          .stroke({ color: 0x0f172a, width: 2 });
        g.circle(-14, hy, 2).fill({ color: 0xfbbf24 });
        g.circle(0, hy, 2.2).fill({ color: 0xfbbf24 });
        g.circle(14, hy, 2).fill({ color: 0xfbbf24 });
      }

      // 桶腹中央爆裂火纹菱章
      g.poly([0, -7, 9, 1, 0, 9, -9, 1])
        .fill({ color: 0xf97316 })
        .stroke({ color: 0x450a0a, width: 2 });
      g.circle(0, 1, 3.4).fill({ color: 0xfef08a });

      // 桶顶凹陷封盖与弯曲引信
      g.ellipse(0, -20, 19, 5.5)
        .fill({ color: 0x7f1d1d })
        .stroke({ color: 0x14080c, width: 2.2 });

      g.moveTo(0, -20)
        .quadraticCurveTo(4, -31, 12, -34)
        .stroke({ color: 0xd6d3d1, width: 2.8, cap: 'round' });

      // 顶部噼啪闪烁的橙黄火药引信花火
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
      // 🌌 空间虫洞入口：青紫双色向内坍缩漩涡星门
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
        const orbAng = -spin * 0.8 + (k * Math.PI) / 2;
        g.circle(Math.cos(orbAng) * 29, Math.sin(orbAng) * 29, 3.2).fill({
          color: 0xffffff,
          alpha: 0.95,
        });
      }
      g.circle(0, 0, 9.5)
        .fill({ color: 0x070412 })
        .stroke({ color: 0x67e8f9, width: 2 });

      g.roundRect(-22, -42, 44, 18, 8)
        .fill({ color: 0x090d1b, alpha: 0.88 })
        .stroke({ color: 0x38bdf8, width: 1.8 });
      if (vis.badgeText) {
        vis.badgeText.scale.set(1);
      }
      break;
    }

    case 'portal_out': {
      // 🌌 空间虫洞出口：金紫双色向外喷涌裂隙 + 斜向背刺导流星标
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
      g.circle(0, 0, 9).fill({ color: 0xfef08a, alpha: 0.95 });
      g.circle(0, 0, 5).fill({ color: 0xffffff });

      // 指示斜下方喷射方向的脉冲箭头
      const dirSign = prop.col >= 3 ? -1 : 1;
      const arrowX = dirSign * (16 + pulse * 4);
      const arrowY = 16 + pulse * 4;
      g.poly([
        arrowX + dirSign * 6,
        arrowY + 6,
        arrowX - dirSign * 6,
        arrowY + 2,
        arrowX + dirSign * 2,
        arrowY - 6,
      ]).fill({ color: 0xfef08a, alpha: 0.95 });

      g.roundRect(-22, -42, 44, 18, 8)
        .fill({ color: 0x090d1b, alpha: 0.88 })
        .stroke({ color: 0xfacc15, width: 1.8 });
      if (vis.badgeText) {
        vis.badgeText.scale.set(1);
      }
      break;
    }

    case 'heal_crystal': {
      // 💚 圣泉水晶：悬浮翡翠多切面治疗晶簇 + 石坛底座 + 环绕生命十字星光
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

      // 左右副晶簇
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

      // 中央主翡翠棱晶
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
      g.poly([0, hoverY - 22, 6, hoverY - 8, 0, hoverY + 6, -6, hoverY - 8]).fill({
        color: 0xecfdf5,
        alpha: 0.9,
      });

      // 受损阶段与环绕治疗十字微光
      for (let k = 0; k < prop.hp; k++) {
        const ang = t * 2.4 + (k * Math.PI * 2) / Math.max(1, prop.hp);
        const cx = Math.cos(ang) * 24;
        const cy = hoverY - 6 + Math.sin(ang) * 12;
        g.roundRect(cx - 4.5, cy - 1.5, 9, 3, 1).fill({ color: 0xd1fae5 });
        g.roundRect(cx - 1.5, cy - 4.5, 3, 9, 1).fill({ color: 0xd1fae5 });
      }
      break;
    }

    case 'spike_grate': {
      // 第1界·地刺铁栅：锻铁铆钉格栅底盘 + 3×3 寒芒精钢尖刺
      sh.roundRect(-34, -30, 68, 60, 8).fill({ color: 0x060812, alpha: 0.54 });
      const glint = 0.5 + 0.5 * Math.sin(t * 5.2 + prop.col + prop.row);

      // 厚重黑铁斜切外框与四角金铆钉
      g.roundRect(-33, -29, 66, 58, 7)
        .fill({ color: 0x1e293b })
        .stroke({ color: 0x090d1b, width: 3 });
      g.roundRect(-28, -24, 56, 48, 4).fill({ color: 0x0b1020 });

      // 纵横精钢栅条
      for (const barX of [-14, 0, 14] as const) {
        g.rect(barX - 2, -24, 4, 48).fill({ color: 0x334155 });
      }
      for (const barY of [-12, 0, 12] as const) {
        g.rect(-28, barY - 2, 56, 4).fill({ color: 0x475569 });
      }
      for (const [rx, ry] of [
        [-29, -25],
        [29, -25],
        [-29, 25],
        [29, 25],
      ] as const) {
        g.circle(rx, ry, 2.3).fill({ color: 0xfbbf24 });
      }

      // 9 枚立体双切面精钢尖刺
      for (const sy of [-14, -1, 12] as const) {
        for (const sx of [-16, 0, 16] as const) {
          const tipLift = 11 + glint * 2;
          g.poly([sx, sy - tipLift, sx + 5.5, sy + 4, sx - 5.5, sy + 4])
            .fill({ color: 0x94a3b8 })
            .stroke({ color: 0x0f172a, width: 1.6, join: 'round' });
          g.poly([sx, sy - tipLift, sx, sy + 4, sx - 5.5, sy + 4]).fill({
            color: 0xf1f5f9,
            alpha: 0.92,
          });
          g.circle(sx, sy - tipLift, 1.5).fill({
            color: 0xffffff,
            alpha: 0.7 + 0.3 * glint,
          });
        }
      }

      g.roundRect(-22, 19, 44, 18, 8)
        .fill({ color: 0x090d1b, alpha: 0.9 })
        .stroke({ color: 0x94a3b8, width: 1.6 });
      if (vis.badgeText) {
        vis.badgeText.scale.set(1);
      }
      break;
    }

    case 'ice_wall': {
      // 第2界·极寒冰墙：多切面半透明冰川晶障 + 寒雾底座 + 受击裂纹
      sh.ellipse(0, 26, 33, 10.5).fill({ color: 0x0a0d1c, alpha: 0.52 });
      const pulse = 0.5 + 0.5 * Math.sin(t * 4.4 + prop.col);

      g.ellipse(0, 20, 32, 8).fill({ color: 0x38bdf8, alpha: 0.24 + 0.1 * pulse });

      // 左右副冰峰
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

      // 中央主冰川晶簇
      const mainWall = [-18, 21, -22, -8, -8, -31, 7, -28, 22, -9, 18, 21];
      g.poly(mainWall)
        .fill({ color: 0x38bdf8, alpha: 0.92 })
        .stroke({ color: 0x082f49, width: 3, join: 'round' });
      g.poly([-18, 21, -22, -8, -8, -31, 0, -29, -2, 21]).fill({
        color: 0xbae6fd,
        alpha: 0.72,
      });
      g.poly([-8, -31, 2, -16, -6, 8, -15, -4]).fill({
        color: 0xffffff,
        alpha: 0.64,
      });

      // 受损冰裂纹
      if (prop.hp < prop.maxHp) {
        g.moveTo(-12, -16)
          .lineTo(-2, -6)
          .lineTo(-7, 6)
          .lineTo(6, 14)
          .stroke({ color: 0xffffff, width: 2.4, cap: 'round', join: 'round' });
      }

      // 环绕寒霜星尘
      for (let k = 0; k < 3; k++) {
        const ang = t * 2.2 + (k * Math.PI * 2) / 3;
        const sx = Math.cos(ang) * 29;
        const sy = Math.sin(ang) * 10 - 4;
        g.poly([sx, sy - 4, sx + 3, sy, sx, sy + 4, sx - 3, sy]).fill({
          color: 0xe0f2fe,
          alpha: 0.92,
        });
      }

      g.roundRect(-22, -42, 44, 18, 8)
        .fill({ color: 0x090d1b, alpha: 0.9 })
        .stroke({ color: 0x7dd3fc, width: 1.7 });
      if (vis.badgeText) {
        vis.badgeText.scale.set(1);
      }
      break;
    }

    case 'lava_vent': {
      // 第3界·熔岩喷口：黑曜裂谷火山口 + 沸腾赤金岩浆池 + 升腾火泡
      sh.ellipse(0, 6, 35, 22).fill({ color: 0x07040d, alpha: 0.62 });
      const pulse = 0.5 + 0.5 * Math.sin(t * 6.8 + prop.row);

      // 焦黑玄武岩环形火山脊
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

      // 熔融赤红->橙金->亮白岩浆池
      g.ellipse(0, 1, 24, 14)
        .fill({ color: 0xdc2626 })
        .stroke({ color: 0x7f1d1d, width: 2.2 });
      g.ellipse(0, 1, 18 + pulse * 2, 10 + pulse * 1.2).fill({
        color: 0xf97316,
        alpha: 0.94,
      });
      g.ellipse(-2, 0, 10 + pulse * 1.5, 5.5 + pulse).fill({
        color: 0xfef08a,
        alpha: 0.95,
      });

      // 咕嘟冒泡火星
      for (let b = 0; b < 3; b++) {
        const cyc = (t * (1.8 + b * 0.35) + b * 0.33) % 1;
        const bx = (b - 1) * 10 + Math.sin(t * 4 + b) * 3;
        const by = 2 - cyc * 24;
        const br = (1 - cyc * 0.65) * 4.5;
        g.circle(bx, by, br * 1.35).fill({ color: 0xf97316, alpha: 0.55 * (1 - cyc) });
        g.circle(bx, by, br * 0.75).fill({ color: 0xfef08a, alpha: 0.92 * (1 - cyc) });
      }

      g.roundRect(-22, 19, 44, 18, 8)
        .fill({ color: 0x090d1b, alpha: 0.9 })
        .stroke({ color: 0xf97316, width: 1.7 });
      if (vis.badgeText) {
        vis.badgeText.scale.set(1);
      }
      break;
    }

    case 'vine_snare': {
      // 第4界·缠绕藤网：翡翠交织荆棘藤阵 + 绯红倒刺 + 翠绿荧光孢子
      sh.ellipse(0, 4, 34, 22).fill({ color: 0x06120e, alpha: 0.5 });
      const sway = Math.sin(t * 3.8 + prop.col) * 2.2;
      const pulse = 0.5 + 0.5 * Math.sin(t * 5.2 + prop.row);

      g.ellipse(0, 0, 31, 22).fill({ color: 0x10b981, alpha: 0.14 + 0.08 * pulse });

      // 双重交错主藤环
      g.ellipse(0, 0, 28, 19).stroke({ color: 0x064e3b, width: 6.5 });
      g.ellipse(0, 0, 28, 19).stroke({ color: 0x10b981, width: 3.6 });
      g.ellipse(0, 0, 17, 11.5).stroke({ color: 0x047857, width: 4.5 });
      g.ellipse(0, 0, 17, 11.5).stroke({ color: 0x34d399, width: 2.2 });

      // 十字捕兽藤蔓网丝
      g.moveTo(-26, -12)
        .quadraticCurveTo(0, sway, 26, 12)
        .moveTo(-26, 12)
        .quadraticCurveTo(0, -sway, 26, -12)
        .stroke({ color: 0x6ee7b7, width: 2.4, cap: 'round' });

      // 6 枚绯红荆棘尖刺与翠绿花苞核
      for (let k = 0; k < 6; k++) {
        const ang = (k * Math.PI) / 3 + 0.25;
        const tx = Math.cos(ang) * 26;
        const ty = Math.sin(ang) * 18;
        const outX = tx + Math.cos(ang) * 6;
        const outY = ty + Math.sin(ang) * 5;
        g.poly([
          outX,
          outY,
          tx - Math.sin(ang) * 3,
          ty + Math.cos(ang) * 3,
          tx + Math.sin(ang) * 3,
          ty - Math.cos(ang) * 3,
        ])
          .fill({ color: 0xf43f5e })
          .stroke({ color: 0x4c0519, width: 1.2 });
      }
      g.circle(0, 0, 6.5)
        .fill({ color: 0x34d399 })
        .stroke({ color: 0x022c22, width: 2 });
      g.circle(0, 0, 2.8).fill({ color: 0xd1fae5 });

      g.roundRect(-22, 19, 44, 18, 8)
        .fill({ color: 0x090d1b, alpha: 0.9 })
        .stroke({ color: 0x34d399, width: 1.7 });
      if (vis.badgeText) {
        vis.badgeText.scale.set(1);
      }
      break;
    }

    case 'blood_altar': {
      // 第5界·猩红祭坛：哥特黑曜金边方尖祭台 + 悬浮猩红圣爵 + 汲血符文环
      sh.ellipse(0, 27, 28, 10).fill({ color: 0x0a0612, alpha: 0.58 });
      const pulse = 0.5 + 0.5 * Math.sin(t * 5.6 + prop.col);
      const bob = Math.sin(t * 3.8) * 2.5;

      // 地面猩红法阵光环
      g.ellipse(0, 21, 27 + pulse * 2, 8.5)
        .fill({ color: 0xe11d48, alpha: 0.2 + 0.1 * pulse })
        .stroke({ color: 0xf43f5e, width: 1.8, alpha: 0.8 });

      // 哥特黑曜石阶梯基座与祭柱
      g.roundRect(-23, 14, 46, 12, 4)
        .fill({ color: 0x1e1b2e })
        .stroke({ color: 0x090612, width: 2.6 });
      g.poly([-16, 15, -12, -8, 12, -8, 16, 15])
        .fill({ color: 0x2e1028 })
        .stroke({ color: 0x090612, width: 2.6, join: 'round' });
      g.moveTo(0, -6)
        .lineTo(0, 13)
        .stroke({ color: 0xf43f5e, width: 2.2, alpha: 0.9 });

      // 黄金镶边猩红圣爵杯身
      const cupY = -14 + bob;
      g.poly([-15, cupY - 8, 15, cupY - 8, 9, cupY + 6, -9, cupY + 6])
        .fill({ color: 0x9f1239 })
        .stroke({ color: 0xfbbf24, width: 2.2, join: 'round' });
      g.ellipse(0, cupY - 8, 14, 4.5)
        .fill({ color: 0xff2d55 })
        .stroke({ color: 0xfef08a, width: 1.6 });

      // 圣爵上方悬浮血钻核心
      const gemY = cupY - 19;
      g.circle(0, gemY, 10 + pulse * 2).fill({ color: 0xf43f5e, alpha: 0.34 });
      g.poly([0, gemY - 8, 6, gemY, 0, gemY + 8, -6, gemY])
        .fill({ color: 0xfb7185 })
        .stroke({ color: 0xfff1f2, width: 1.6 });

      g.roundRect(-22, -43, 44, 18, 8)
        .fill({ color: 0x090d1b, alpha: 0.9 })
        .stroke({ color: 0xf43f5e, width: 1.7 });
      if (vis.badgeText) {
        vis.badgeText.scale.set(1);
      }
      break;
    }

    case 'star_mirror': {
      // 第6界·分光星镜：黄金星盘底座 + 45°斜置蓝宝星辉魔镜 + 十字星芒折射
      sh.ellipse(0, 27, 27, 9.5).fill({ color: 0x0a0d1c, alpha: 0.52 });
      const hoverY = Math.sin(t * 3.6 + prop.row) * 3;
      const pulse = 0.5 + 0.5 * Math.sin(t * 6.2 + prop.col);

      // 白金黄金星盘底座
      g.ellipse(0, 21, 24, 7.5)
        .fill({ color: 0x1e293b })
        .stroke({ color: 0xfacc15, width: 2.2 });

      // 横向分光导引微光束
      g.moveTo(-34, hoverY - 2)
        .lineTo(34, hoverY - 2)
        .stroke({ color: 0x60a5fa, width: 4, alpha: 0.22 + 0.16 * pulse, cap: 'round' });

      // 黄金镶框八角星辉镜面
      const cy = hoverY - 3;
      g.circle(0, cy, 28).fill({ color: 0x60a5fa, alpha: 0.18 + 0.1 * pulse });
      g.poly([-18, cy + 16, -22, cy - 6, 6, cy - 24, 22, cy - 12, 18, cy + 12, -4, cy + 22])
        .fill({ color: 0xd97706 })
        .stroke({ color: 0x1e1b4b, width: 2.8, join: 'round' });
      g.poly([-14, cy + 12, -17, cy - 5, 5, cy - 19, 17, cy - 9, 13, cy + 9, -3, cy + 17])
        .fill({ color: 0x2563eb })
        .stroke({ color: 0xfef08a, width: 2, join: 'round' });

      // 镜面斜向高光带与四角星芒
      g.poly([-11, cy + 7, 3, cy - 15, 10, cy - 11, -4, cy + 11]).fill({
        color: 0xe0f2fe,
        alpha: 0.88,
      });
      const sr = 8 + pulse * 2.5;
      g.poly([
        0,
        cy - sr,
        sr * 0.28,
        cy - sr * 0.28,
        sr,
        cy,
        sr * 0.28,
        cy + sr * 0.28,
        0,
        cy + sr,
        -sr * 0.28,
        cy + sr * 0.28,
        -sr,
        cy,
        -sr * 0.28,
        cy - sr * 0.28,
      ]).fill({ color: 0xffffff, alpha: 0.96 });

      g.roundRect(-22, -43, 44, 18, 8)
        .fill({ color: 0x090d1b, alpha: 0.9 })
        .stroke({ color: 0xfacc15, width: 1.7 });
      if (vis.badgeText) {
        vis.badgeText.scale.set(1);
      }
      break;
    }

    case 'tide_geyser': {
      // 第7界·潮汐水柱：深海珊瑚石喷口 + 旋转碧蓝高压水涡环 + 向上喷涌浪花箭标
      sh.ellipse(0, 24, 30, 11).fill({ color: 0x07131c, alpha: 0.52 });
      const spin = t * 4.2;
      const pulse = 0.5 + 0.5 * Math.sin(t * 6.4 + prop.col);

      // 珊瑚蓝岩环形底座
      g.ellipse(0, 12, 29, 14)
        .fill({ color: 0x0f766e })
        .stroke({ color: 0x042f2e, width: 3 });
      g.ellipse(0, 11, 21, 9.5)
        .fill({ color: 0x083344 })
        .stroke({ color: 0x2dd4bf, width: 2.2 });

      // 螺旋高压水环
      for (let k = 0; k < 3; k++) {
        const a0 = spin + (k * Math.PI * 2) / 3;
        g.arc(0, 6, 17, a0, a0 + 1.25).stroke({
          color: k % 2 === 0 ? 0x5eead4 : 0xbae6fd,
          width: 3,
          alpha: 0.9,
          cap: 'round',
        });
      }

      // 中央冲天高压水柱与推退箭头
      const jetH = 26 + pulse * 6;
      g.poly([-11, 12, -6, 12 - jetH, 0, 6 - jetH, 6, 12 - jetH, 11, 12]).fill({
        color: 0x2dd4bf,
        alpha: 0.85,
      });
      g.poly([-5, 11, -2.5, 14 - jetH, 2.5, 14 - jetH, 5, 11]).fill({
        color: 0xf0fdfa,
        alpha: 0.92,
      });
      const chevY = -12 - pulse * 5;
      g.poly([
        0,
        chevY - 8,
        9,
        chevY + 2,
        4,
        chevY + 2,
        0,
        chevY - 2,
        -4,
        chevY + 2,
        -9,
        chevY + 2,
      ]).fill({
        color: 0xffffff,
        alpha: 0.95,
      });

      g.roundRect(-22, -42, 44, 18, 8)
        .fill({ color: 0x090d1b, alpha: 0.9 })
        .stroke({ color: 0x2dd4bf, width: 1.7 });
      if (vis.badgeText) {
        vis.badgeText.scale.set(1);
      }
      break;
    }

    case 'sand_vortex': {
      // 第8界·流沙漩涡：黄金流沙向心漩涡盘 + 四道旋转沙暴弧臂 + 深渊沙眼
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

      // 中央坍缩沙眼
      g.ellipse(0, 0, 7.5, 5)
        .fill({ color: 0x1c1008 })
        .stroke({ color: 0xfacc15, width: 1.8 });

      g.roundRect(-22, 19, 44, 18, 8)
        .fill({ color: 0x090d1b, alpha: 0.9 })
        .stroke({ color: 0xfacc15, width: 1.7 });
      if (vis.badgeText) {
        vis.badgeText.scale.set(1);
      }
      break;
    }

    case 'tesla_coil': {
      // 第9界·超导磁暴塔：黄铜铆钉机械底座 + 三阶紫铜感应线圈 + 顶球跃动电弧
      sh.ellipse(0, 28, 28, 10).fill({ color: 0x0a0d1c, alpha: 0.56 });
      const pulse = 0.5 + 0.5 * Math.sin(t * 14 + prop.col * 2);

      // 黄铜八角底座
      g.roundRect(-24, 14, 48, 13, 4)
        .fill({ color: 0x92400e })
        .stroke({ color: 0x0f172a, width: 2.8 });
      g.roundRect(-20, 16, 40, 4, 2).fill({ color: 0xfbbf24, alpha: 0.85 });

      // 绝缘磁芯塔身与三道超导铜环
      g.poly([-12, 15, -8, -16, 8, -16, 12, 15])
        .fill({ color: 0x1e293b })
        .stroke({ color: 0x090d1b, width: 2.6 });
      for (const [ry, rw] of [
        [7, 17],
        [-2, 14.5],
        [-11, 12],
      ] as const) {
        g.roundRect(-rw, ry - 2.6, rw * 2, 5.2, 2.6)
          .fill({ color: 0xd97706 })
          .stroke({ color: 0x0f172a, width: 1.8 });
        g.moveTo(-rw + 3, ry - 1)
          .lineTo(rw - 3, ry - 1)
          .stroke({ color: 0xfef08a, width: 1.4 });
      }

      // 塔顶高压放电球与噼啪跃动电弧
      const orbY = -22;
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

      g.roundRect(-22, 18, 44, 18, 8)
        .fill({ color: 0x090d1b, alpha: 0.9 })
        .stroke({ color: 0x38bdf8, width: 1.7 });
      if (vis.badgeText) {
        vis.badgeText.scale.set(1);
      }
      break;
    }

    case 'gravity_well': {
      // 第10界·坍缩奇点井：深紫品红引力透镜漩涡 + 倾斜吸积盘 + 纯黑视界核心
      sh.ellipse(0, 4, 34, 21).fill({ color: 0x05020d, alpha: 0.58 });
      const spin = -t * 4.4;
      const pulse = 0.5 + 0.5 * Math.sin(t * 6.5 + prop.col);

      g.circle(0, 0, 32 + pulse * 2.5).fill({ color: 0x9333ea, alpha: 0.2 });
      g.ellipse(0, 0, 30, 14).stroke({
        color: 0xf472b6,
        width: 3,
        alpha: 0.78 + 0.16 * pulse,
      });
      g.circle(0, 0, 23).stroke({ color: 0xa855f7, width: 2.4, alpha: 0.85 });

      for (let k = 0; k < 4; k++) {
        const a0 = spin + (k * Math.PI) / 2;
        g.arc(0, 0, 17, a0, a0 + 1.15).stroke({
          color: k % 2 === 0 ? 0xe879f9 : 0x38bdf8,
          width: 2.8,
          alpha: 0.92,
          cap: 'round',
        });
      }

      // 事件视界黑洞核与引力高光环
      g.circle(0, 0, 10)
        .fill({ color: 0x04010a })
        .stroke({ color: 0xfde047, width: 2.2, alpha: 0.92 });
      g.arc(0, 0, 7.2, -Math.PI * 0.85, -Math.PI * 0.2).stroke({
        color: 0xffffff,
        width: 1.8,
        cap: 'round',
      });

      g.roundRect(-22, 19, 44, 18, 8)
        .fill({ color: 0x090d1b, alpha: 0.9 })
        .stroke({ color: 0xc084fc, width: 1.7 });
      if (vis.badgeText) {
        vis.badgeText.scale.set(1);
      }
      break;
    }

    case 'stone_pillar':
    default: {
      sh.ellipse(0, 28, 29, 10.5).fill({ color: 0x0a0d1c, alpha: 0.56 });

      const maxHp = Math.max(1, prop.maxHp);
      const dmgStage = maxHp - prop.hp; // 0 = 完好, 1 = 轻裂, >=2 = 濒碎发光

      // 阶梯花岗岩底座
      g.roundRect(-27, 14, 54, 14, 4)
        .fill({ color: 0x475569 })
        .stroke({ color: 0x0f172a, width: 2.8 });
      g.moveTo(-24, 16)
        .lineTo(24, 16)
        .stroke({ color: 0x94a3b8, width: 2 });

      // 雕刻方尖石柱主体（左侧受光面 + 右侧背光面立体切分）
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

      // 远古符文石刻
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

      // 受损发光裂纹反馈 (hp < maxHp 时逐级显露炽亮能量裂隙！)
      if (prop.hp < maxHp) {
        const crackColor = prop.hp <= 1 ? 0xfef08a : 0xf59e0b;
        const crackGlow = prop.hp <= 1 ? 0xf97316 : 0x38bdf8;

        // 第一道主裂纹（左上斜贯至柱心）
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
          // 濒临击碎：贯穿右翼与底座的第二道熔金发光裂谷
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
      break;
    }
  }
}

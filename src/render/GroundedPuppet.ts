// ============================================================================
// 《秘术弹珠法师》五层解耦活体木偶系统 (5-Node Decoupled Studio Puppet Rig)
// Root -> GroundShadow (RenderLayer) + LungeAndShakeNode -> ElevationNode -> SquashPivot
// ============================================================================

import {
  BitmapText,
  Container,
  Graphics,
  type RenderLayer,
  Sprite,
  Texture,
} from 'pixi.js';
import type { EliteAffixId, MageHeroId, MonsterKind, PetId } from '../core/contracts';
import { MAGE_HERO_META } from '../core/mageArsenalCatalog';
import {
  clamp,
  clamp01,
  Easing,
  getWhiteSilhouetteTexture,
  lerp,
  Spring1D,
} from './SpringAndTween';

export const MAGE_SPRITE_PATHS: Record<MageHeroId, string> = {
  arcane_apprentice: MAGE_HERO_META.arcane_apprentice.spritePath,
  frost_archmage: MAGE_HERO_META.frost_archmage.spritePath,
  ember_pyromancer: MAGE_HERO_META.ember_pyromancer.spritePath,
  shadow_trickster: MAGE_HERO_META.shadow_trickster.spritePath,
  storm_warder: MAGE_HERO_META.storm_warder.spritePath,
  void_chronomancer: MAGE_HERO_META.void_chronomancer.spritePath,
  // v7.2: dedicated original mage sprites
  tide_siren: MAGE_HERO_META.tide_siren.spritePath,
  bone_necromancer: MAGE_HERO_META.bone_necromancer.spritePath,
  totem_shaman: MAGE_HERO_META.totem_shaman.spritePath,
  frost_witch_mage: MAGE_HERO_META.frost_witch_mage.spritePath,
};

export const MAGE_THEME_COLORS: Record<MageHeroId, number> = {
  arcane_apprentice: 0x38bdf8,
  frost_archmage: 0x0ea5e9,
  ember_pyromancer: 0xf97316,
  shadow_trickster: 0xa855f7,
  storm_warder: 0xfacc15,
  void_chronomancer: 0xc084fc,
  tide_siren: 0x22d3ee,
  bone_necromancer: 0x84cc16,
  totem_shaman: 0xeab308,
  frost_witch_mage: 0x93c5fd,
};

export const HERO_SPRITE_PATH = MAGE_SPRITE_PATHS.arcane_apprentice;
export const CHEST_SPRITE_PATH = '/assets/sprites/icon_chest_gold.png';

export const MONSTER_SPRITE_PATHS: Record<MonsterKind, string> = {
  slime: '/assets/sprites/sprite_slime.png',
  archer: '/assets/sprites/sprite_archer.png',
  orc_shield: '/assets/sprites/sprite_orc_shield.png',
  necromancer: '/assets/sprites/sprite_necromancer.png',
  shaman: '/assets/sprites/sprite_shaman.png',
  fire_bat: '/assets/sprites/sprite_fire_bat.png',
  frost_witch: '/assets/sprites/sprite_frost_witch.png',
  mimic_chest: '/assets/sprites/sprite_mimic_chest.png',
  gargoyle: '/assets/sprites/sprite_gargoyle.png',
  void_assassin: '/assets/sprites/sprite_void_assassin.png',
  jailer_warden: '/assets/sprites/sprite_jailer_warden.png',
  frost_revenant: '/assets/sprites/sprite_frost_revenant.png',
  magma_beetle: '/assets/sprites/sprite_magma_beetle.png',
  thorn_treant: '/assets/sprites/sprite_thorn_treant.png',
  blood_cultist: '/assets/sprites/sprite_blood_cultist.png',
  astral_sentinel: '/assets/sprites/sprite_astral_sentinel.png',
  tide_siren: '/assets/sprites/sprite_tide_siren.png',
  sand_scarab: '/assets/sprites/sprite_sand_scarab.png',
  clockwork_automaton: '/assets/sprites/sprite_clockwork_automaton.png',
  void_reaver: '/assets/sprites/sprite_void_reaver.png',
  boss_minotaur: '/assets/sprites/sprite_boss_minotaur.png',
  boss_dragon: '/assets/sprites/sprite_boss_dragon.png',
  boss_lich: '/assets/sprites/sprite_boss_lich.png',
  boss_golem: '/assets/sprites/sprite_boss_golem.png',
  boss_pharaoh: '/assets/sprites/sprite_boss_pharaoh.png',
};

export const MONSTER_THEME_COLORS: Record<MonsterKind, number> = {
  slime: 0x4ade80,
  archer: 0xf87171,
  orc_shield: 0x94a3b8,
  necromancer: 0xc084fc,
  shaman: 0x34d399,
  fire_bat: 0xfb923c,
  frost_witch: 0x38bdf8,
  mimic_chest: 0xfacc15,
  gargoyle: 0x94a3b8,
  void_assassin: 0xa855f7,
  jailer_warden: 0x94a3b8,
  frost_revenant: 0x7dd3fc,
  magma_beetle: 0xf97316,
  thorn_treant: 0x34d399,
  blood_cultist: 0xfb7185,
  astral_sentinel: 0x60a5fa,
  tide_siren: 0x2dd4bf,
  sand_scarab: 0xfacc15,
  clockwork_automaton: 0x38bdf8,
  void_reaver: 0xc084fc,
  boss_minotaur: 0xff5722,
  boss_dragon: 0x38bdf8,
  boss_lich: 0xa855f7,
  boss_golem: 0x38bdf8,
  boss_pharaoh: 0xfacc15,
};

export const PET_SPRITE_PATHS: Record<PetId, string> = {
  ice_dragon: '/assets/sprites/pet_ice_dragon.png',
  flame_fox: '/assets/sprites/pet_flame_fox.png',
  thunder_owl: '/assets/sprites/pet_thunder_owl.png',
  gold_slime: '/assets/sprites/pet_gold_slime.png',
  // v7.2: dedicated original pet sprites
  stone_gargoyle: '/assets/sprites/pet_stone_gargoyle.png',
  ember_bat: '/assets/sprites/pet_ember_bat.png',
  star_slime: '/assets/sprites/pet_star_slime.png',
};

const ALL_ELITE_AFFIX_ORDER: readonly EliteAffixId[] = [
  'aegis_shield',
  'berserk',
  'split_brood',
  'vampiric',
  'iron_hide',
  'warded',
  'phalanx',
  'mana_drain',
];

export const ELITE_AFFIX_PIP_COLORS: Record<EliteAffixId, { fill: number; stroke: number }> = {
  aegis_shield: { fill: 0xfef08a, stroke: 0xb45309 },
  berserk: { fill: 0xff453a, stroke: 0x7f1d1d },
  split_brood: { fill: 0x34d399, stroke: 0x064e3b },
  vampiric: { fill: 0xf43f5e, stroke: 0x881337 },
  iron_hide: { fill: 0xcbd5e1, stroke: 0x334155 },
  warded: { fill: 0x22d3ee, stroke: 0x155e75 },
  phalanx: { fill: 0xfbbf24, stroke: 0x78350f },
  mana_drain: { fill: 0xa855f7, stroke: 0x4c1d95 },
};

export interface GroundedPuppetOptions {
  texture: Texture;
  shadowLayer: RenderLayer;
  worldX: number;
  worldY: number;
  displaySize: number;
  shadowRadiusX: number;
  shadowRadiusY: number;
  isHero?: boolean;
  isPet?: boolean;
  isBoss?: boolean;
  isFlying?: boolean;
  spawnDelayMs?: number;
}

export interface MonsterHudStatus {
  hp: number;
  maxHp: number;
  frozenTurns: number;
  burnTurns: number;
  hasFrontShield: boolean;
  actionCd: number;
  inDangerRow: boolean;
  stoneSkinActive?: boolean;
  frostArmorActive?: boolean;
  voidEvadeReady?: boolean;
  escapeTurnsLeft?: number;
  isElite?: boolean;
  affixes?: readonly EliteAffixId[];
  divineShield?: boolean;
  berserkTriggered?: boolean;
  superconductTurns?: number;
  arcaneVulnTurns?: number;
  paralyzedTurns?: number;
  bossFreezeResistTurns?: number;
  breakGauge?: number;
  breakMax?: number;
  bossStunnedTurns?: number;
  phase2Triggered?: boolean;
}

export class GroundedPuppet {
  // 1. EntityRoot (脚底接地点世界坐标)
  public readonly root = new Container();
  // 2. GroundShadow (挂载到全局独立阴影 RenderLayer)
  public readonly groundShadow = new Graphics();
  // 3. LungeAndShakeNode (400ms四段式攻击前扑 + 顿帧高频受击颤抖)
  public readonly lungeAndShakeNode = new Container();
  // 4. ElevationNode (抛物线跳跃腾空 y = -jumpY + 左右摇摆倾角)
  public readonly elevationNode = new Container();
  // 5. SquashPivot (严格脚底锚点 (0,0)：体积守恒挤压 Sx = 1 / Sy)
  public readonly squashPivot = new Container();

  public readonly bodySprite: Sprite;
  public readonly whiteFlashSprite: Sprite;

  private readonly shieldArcGraphic = new Graphics();
  private readonly stoneSkinGraphic = new Graphics();
  private readonly traitAuraGraphic = new Graphics();
  private readonly eliteUnderAuraGraphic = new Graphics();
  private readonly divineShieldGraphic = new Graphics();
  private readonly debuffSparkGraphic = new Graphics();
  private readonly treasureUnderAuraGraphic = new Graphics();
  private readonly treasureSparkleGraphic = new Graphics();
  private readonly iceBlockGraphic = new Graphics();
  private readonly burnEmbersGraphic = new Graphics();
  private readonly heroStaffAuraGraphic = new Graphics();
  private readonly petAuraGraphic = new Graphics();
  private readonly overheadHudContainer = new Container();
  private readonly hpBarGraphic = new Graphics();
  private readonly actionBadgeContainer = new Container();
  private readonly actionBadgeBg = new Graphics();
  private readonly breakBadgeContainer = new Container();
  private readonly breakBadgeBg = new Graphics();
  private breakBadgeText: BitmapText | null = null;
  private readonly escapeBadgeContainer = new Container();
  private readonly escapeBadgeBg = new Graphics();
  private escapeBadgeText: BitmapText | null = null;
  private lastEscapeBadgeVal = -1;

  private readonly shadowLayer: RenderLayer;
  private readonly displaySize: number;
  private readonly shadowRx: number;
  private readonly shadowRy: number;
  private readonly isHero: boolean;
  private readonly isPet: boolean;
  private readonly isBoss: boolean;
  private readonly isFlying: boolean;

  // 有机错相呼吸与阻尼弹簧
  private readonly breathPhaseOffset: number;
  private idleTimeSec = 0;
  private readonly hitSquashSpring = new Spring1D(0, 38, 0.26);

  // 出生错峰回弹
  private spawnDelayMs: number;
  private spawnElapsedMs = 0;
  private readonly spawnDurationMs = 280;

  // 受击纯白 -> 绯红残影计时器 (0..70ms 白, 70..90ms 红)
  private flashElapsedMs = 999;
  private victimShakeRemainingMs = 0;
  private hitRecoilDirX = 0;
  private hitRecoilDirY = -1;

  // 400ms 四段式攻击状态机
  private attackElapsedMs = -1;
  private readonly attackDurationMs = 400;
  private attackDirX = 0;
  private attackDirY = 1;

  // 抛物线跳跃移动插值
  private hopStartX = 0;
  private hopStartY = 0;
  private hopTargetX = 0;
  private hopTargetY = 0;
  private hopElapsedMs = -1;
  private hopDurationMs = 340;
  private hopPeakHeight = 18;
  private hopWaddleSign = 1;
  private elevationY = 0;

  // 110ms 死亡蓄压沸腾膨胀 (0.84x -> 1.25x)
  private deathSwellElapsedMs = -1;
  private readonly deathSwellDurationMs = 110;

  // 状态叠加标记
  private currentHp = -1;
  private currentMaxHp = -1;
  private frozenTurns = 0;
  private burnTurns = 0;
  private hasFrontShield = false;
  private stoneSkinActive = false;
  private frostArmorActive = false;
  private voidEvadeReady = false;
  private escapeTurnsLeft = 0;
  private isElite = false;
  private affixes: readonly EliteAffixId[] = [];
  private affixMask = 0;
  private divineShield = false;
  private berserkTriggered = false;
  private superconductTurns = 0;
  private arcaneVulnTurns = 0;
  private paralyzedTurns = 0;
  private bossFreezeResistTurns = 0;
  private breakGauge = 0;
  private breakMax = 0;
  private bossStunnedTurns = 0;
  private phase2Triggered = false;
  private inDangerRow = false;
  private hpRatio = 1;
  private hpLagRatio = 1;
  private actionCd = 2;

  // 血条与韧性条 60FPS 脏检查缓存（数值未变时跳过 clear() 与矢量重剖分）
  private lastDrawnHp = -1;
  private lastDrawnMaxHp = -1;
  private lastDrawnBreak = -1;
  private lastDrawnStun = -1;
  private lastDrawnDivineShield: boolean | null = null;
  private lastDrawnLagStep = -1;
  private lastDrawnStyleFlags = -1;
  private lastDrawnAffixMask = -1;

  // 法师专属法杖朝向与奥义满格/200%超载光环
  private heroAimAngle = -Math.PI * 0.5;
  private heroAimActive = false;
  private heroManaRatio = 0;
  private heroShieldActive = false;
  private heroEvadeCharges = 0;
  private heroThemeColor = 0x38bdf8;
  private petThemeColor = 0x38bdf8;

  public worldX: number;
  public worldY: number;

  public constructor(opts: GroundedPuppetOptions) {
    this.shadowLayer = opts.shadowLayer;
    this.worldX = opts.worldX;
    this.worldY = opts.worldY;
    this.hopStartX = opts.worldX;
    this.hopStartY = opts.worldY;
    this.hopTargetX = opts.worldX;
    this.hopTargetY = opts.worldY;
    this.displaySize = opts.displaySize;
    this.shadowRx = opts.shadowRadiusX;
    this.shadowRy = opts.shadowRadiusY;
    this.isHero = opts.isHero ?? false;
    this.isPet = opts.isPet ?? false;
    this.isBoss = opts.isBoss ?? false;
    this.isFlying = opts.isFlying ?? false;
    this.spawnDelayMs = opts.spawnDelayMs ?? 0;
    this.breathPhaseOffset = Math.random() * Math.PI * 2;
    this.hopWaddleSign = Math.random() < 0.5 ? -1 : 1;

    // 1. 构建接地双层柔和深靛阴影并挂载到全局独立阴影层
    this.drawGroundShadow();
    this.root.addChild(this.groundShadow);
    this.shadowLayer.attach(this.groundShadow);

    // 2. 构建五层父子容器树
    this.root.addChild(this.lungeAndShakeNode);
    this.lungeAndShakeNode.addChild(this.elevationNode);
    this.elevationNode.addChild(this.squashPivot);

    // 补偿精灵贴图底部约 4.3% 的透明安全边距，使靴底/史莱姆底沿 100% 踩实 (0,0) 阴影中心
    const footPadOffset = this.isFlying ? 0 : Math.round(this.displaySize * 0.043);
    const scaleFactor = this.displaySize / Math.max(1, opts.texture.height);

    this.bodySprite = new Sprite(opts.texture);
    this.bodySprite.anchor.set(0.5, 1.0);
    this.bodySprite.scale.set(scaleFactor);
    this.bodySprite.position.set(0, footPadOffset);

    const silTex = getWhiteSilhouetteTexture(opts.texture);
    this.whiteFlashSprite = new Sprite(silTex);
    this.whiteFlashSprite.anchor.set(0.5, 1.0);
    this.whiteFlashSprite.width = this.bodySprite.width;
    this.whiteFlashSprite.height = this.bodySprite.height;
    this.whiteFlashSprite.position.set(0, footPadOffset);
    this.whiteFlashSprite.visible = false;

    if (this.isHero) {
      this.squashPivot.addChild(this.heroStaffAuraGraphic);
    } else if (this.isPet) {
      this.squashPivot.addChild(this.petAuraGraphic);
    } else {
      this.squashPivot.addChild(this.eliteUnderAuraGraphic);
      this.squashPivot.addChild(this.treasureUnderAuraGraphic);
    }

    this.squashPivot.addChild(this.bodySprite);
    this.squashPivot.addChild(this.whiteFlashSprite);
    this.squashPivot.addChild(this.stoneSkinGraphic);
    this.squashPivot.addChild(this.traitAuraGraphic);
    this.squashPivot.addChild(this.iceBlockGraphic);
    this.squashPivot.addChild(this.burnEmbersGraphic);
    this.squashPivot.addChild(this.debuffSparkGraphic);
    this.squashPivot.addChild(this.treasureSparkleGraphic);
    this.squashPivot.addChild(this.divineShieldGraphic);
    this.squashPivot.addChild(this.shieldArcGraphic);

    this.eliteUnderAuraGraphic.visible = false;
    this.traitAuraGraphic.visible = false;
    this.divineShieldGraphic.visible = false;
    this.debuffSparkGraphic.visible = false;
    this.treasureUnderAuraGraphic.visible = false;
    this.treasureSparkleGraphic.visible = false;
    this.stoneSkinGraphic.visible = false;
    this.iceBlockGraphic.visible = false;
    this.burnEmbersGraphic.visible = false;
    this.shieldArcGraphic.visible = false;

    this.drawStaticShieldArc();
    this.drawStaticStoneSkinRim();
    this.drawStaticIceBlock();

    // 怪物头顶血条、首领星辰韧性条与 [1!] 紧急出手红章
    if (!this.isHero && !this.isPet) {
      this.elevationNode.addChild(this.overheadHudContainer);
      this.overheadHudContainer.position.set(0, -this.displaySize * (this.isBoss ? 0.94 : 0.88));
      this.overheadHudContainer.addChild(this.hpBarGraphic);

      this.drawActionBadgeBg();
      this.actionBadgeContainer.addChild(this.actionBadgeBg);
      try {
        const badgeTxt = new BitmapText({
          text: '1!',
          style: {
            fontFamily: 'CombatDamageFont',
            fontSize: this.isBoss ? 18 : 15,
          },
        });
        badgeTxt.anchor.set(0.5, 0.5);
        badgeTxt.position.set(0, -1);
        this.actionBadgeContainer.addChild(badgeTxt);
      } catch {
        // 若字体尚未初始化则由几何叹号兜底
      }
      const barHalfW = this.isBoss ? 58 : 31;
      this.actionBadgeContainer.position.set(barHalfW + 15, -3);
      this.actionBadgeContainer.visible = false;
      this.overheadHudContainer.addChild(this.actionBadgeContainer);

      this.redrawEscapeBadgeBg(false);
      this.escapeBadgeContainer.addChild(this.escapeBadgeBg);
      try {
        this.escapeBadgeText = new BitmapText({
          text: '逃3',
          style: {
            fontFamily: 'CombatCritFont',
            fontSize: 15,
          },
        });
        this.escapeBadgeText.anchor.set(0.5, 0.5);
        this.escapeBadgeText.position.set(0, -0.5);
        this.escapeBadgeContainer.addChild(this.escapeBadgeText);
      } catch {
        this.escapeBadgeText = null;
      }
      this.escapeBadgeContainer.position.set(0, -18);
      this.escapeBadgeContainer.visible = false;
      this.overheadHudContainer.addChild(this.escapeBadgeContainer);

      if (this.isBoss) {
        this.breakBadgeBg
          .roundRect(-34, -10, 68, 20, 10)
          .fill({ color: 0x090d1b, alpha: 0.92 })
          .stroke({ color: 0x38bdf8, width: 2 });
        this.breakBadgeContainer.addChild(this.breakBadgeBg);
        try {
          this.breakBadgeText = new BitmapText({
            text: '💥破防',
            style: {
              fontFamily: 'CombatCritFont',
              fontSize: 15,
            },
          });
          this.breakBadgeText.anchor.set(0.5, 0.5);
          this.breakBadgeText.position.set(0, -0.5);
          this.breakBadgeContainer.addChild(this.breakBadgeText);
        } catch {
          this.breakBadgeText = null;
        }
        this.breakBadgeContainer.position.set(0, 22);
        this.breakBadgeContainer.visible = false;
        this.overheadHudContainer.addChild(this.breakBadgeContainer);
      }
    }

    this.root.position.set(this.worldX, this.worldY);
    this.root.zIndex = this.worldY;
    if (this.spawnDelayMs > 0) {
      this.squashPivot.scale.set(0.01, 0.01);
      this.root.alpha = 0;
    }
  }

  public setTexture(
    texture: Texture,
    whiteSilhouette: Texture = getWhiteSilhouetteTexture(texture),
  ): void {
    const scaleFactor = this.displaySize / Math.max(1, texture.height);
    this.bodySprite.texture = texture;
    this.bodySprite.scale.set(scaleFactor);
    this.whiteFlashSprite.texture = whiteSilhouette;
    this.whiteFlashSprite.width = this.bodySprite.width;
    this.whiteFlashSprite.height = this.bodySprite.height;
  }

  public setWorldGroundPos(x: number, y: number, runningLift = 0): void {
    this.worldX = x;
    this.worldY = y;
    this.hopTargetX = x;
    this.hopTargetY = y;
    this.root.position.set(x, y);
    this.root.zIndex = y;
    if (runningLift > 0) {
      this.elevationY = runningLift;
    }
  }

  public startHopTo(targetX: number, targetY: number, durationMs = 340, peakHeight = 16): void {
    if (
      Math.abs(targetX - this.hopTargetX) < 0.5 &&
      Math.abs(targetY - this.hopTargetY) < 0.5
    ) {
      return;
    }
    this.hopStartX = this.worldX;
    this.hopStartY = this.worldY;
    this.hopTargetX = targetX;
    this.hopTargetY = targetY;
    this.hopDurationMs = Math.max(80, durationMs);
    this.hopPeakHeight = peakHeight;
    this.hopElapsedMs = 0;
    this.hopWaddleSign *= -1;
  }

  public triggerHit(
    dirX: number,
    dirY: number,
    isHeavy: boolean,
    isShieldBlocked: boolean,
  ): void {
    this.flashElapsedMs = 0;
    this.whiteFlashSprite.visible = true;
    this.whiteFlashSprite.tint = isShieldBlocked ? 0x93c5fd : 0xffffff;
    this.whiteFlashSprite.alpha = isShieldBlocked ? 0.65 : 0.96;

    const len = Math.hypot(dirX, dirY) || 1;
    this.hitRecoilDirX = dirX / len;
    this.hitRecoilDirY = dirY / len;

    const amp = isShieldBlocked ? -0.14 : isHeavy ? -0.34 : -0.3;
    this.hitSquashSpring.value = amp;
    this.hitSquashSpring.velocity = 0;

    this.victimShakeRemainingMs = isHeavy ? 115 : 65;
  }

  public triggerAttackLunge(targetX: number, targetY: number): void {
    const dx = targetX - this.worldX;
    const dy = targetY - this.worldY;
    const len = Math.hypot(dx, dy) || 1;
    this.attackDirX = dx / len;
    this.attackDirY = dy / len;
    this.attackElapsedMs = 0;
  }

  public startDeathSwell(): void {
    if (this.deathSwellElapsedMs >= 0) return;
    this.deathSwellElapsedMs = 0;
    this.overheadHudContainer.visible = false;
    this.whiteFlashSprite.visible = true;
    this.whiteFlashSprite.tint = 0xffffff;
  }

  public get isDying(): boolean {
    return this.deathSwellElapsedMs >= 0;
  }

  public syncMonsterHud(status: MonsterHudStatus): void {
    this.currentHp = status.hp;
    this.currentMaxHp = Math.max(1, status.maxHp);
    this.hpRatio = clamp01(status.hp / this.currentMaxHp);
    this.frozenTurns = status.frozenTurns;
    this.burnTurns = status.burnTurns;
    this.hasFrontShield = status.hasFrontShield;
    this.stoneSkinActive = Boolean(status.stoneSkinActive);
    this.frostArmorActive = Boolean(status.frostArmorActive);
    this.voidEvadeReady = Boolean(status.voidEvadeReady);
    this.escapeTurnsLeft = status.escapeTurnsLeft ?? 0;
    this.isElite = Boolean(status.isElite);
    this.affixes = status.affixes ?? [];
    let nextAffixMask = 0;
    for (let i = 0; i < this.affixes.length; i++) {
      const idx = ALL_ELITE_AFFIX_ORDER.indexOf(this.affixes[i]!);
      if (idx >= 0) {
        nextAffixMask |= 1 << idx;
      }
    }
    this.affixMask = nextAffixMask;
    this.divineShield = Boolean(status.divineShield);
    this.berserkTriggered = Boolean(status.berserkTriggered);
    this.superconductTurns = status.superconductTurns ?? 0;
    this.arcaneVulnTurns = status.arcaneVulnTurns ?? 0;
    this.paralyzedTurns = status.paralyzedTurns ?? 0;
    this.bossFreezeResistTurns = status.bossFreezeResistTurns ?? 0;
    this.breakGauge = status.breakGauge ?? 0;
    this.breakMax = status.breakMax ?? 0;
    this.bossStunnedTurns = status.bossStunnedTurns ?? 0;
    this.phase2Triggered = Boolean(status.phase2Triggered);
    this.actionCd = status.actionCd;
    this.inDangerRow = status.inDangerRow;

    const showTreasureAura = this.escapeTurnsLeft > 0;
    this.eliteUnderAuraGraphic.visible =
      this.isElite || this.affixMask !== 0 || this.phase2Triggered;
    this.divineShieldGraphic.visible = this.divineShield;
    this.debuffSparkGraphic.visible =
      this.berserkTriggered ||
      this.phase2Triggered ||
      this.superconductTurns > 0 ||
      this.arcaneVulnTurns > 0 ||
      this.paralyzedTurns > 0 ||
      (this.bossFreezeResistTurns > 0 && this.frozenTurns <= 0) ||
      this.bossStunnedTurns > 0;
    this.treasureUnderAuraGraphic.visible = showTreasureAura;
    this.treasureSparkleGraphic.visible = showTreasureAura;
    this.stoneSkinGraphic.visible = this.stoneSkinActive;
    this.traitAuraGraphic.visible = this.frostArmorActive || this.voidEvadeReady;
    this.iceBlockGraphic.visible = this.frozenTurns > 0;
    this.burnEmbersGraphic.visible = this.burnTurns > 0;
    this.shieldArcGraphic.visible = this.hasFrontShield;
    this.actionBadgeContainer.visible =
      this.actionCd === 1 && this.frozenTurns <= 0 && this.bossStunnedTurns <= 0;
    const showEscapeBadge =
      !this.isBoss && this.escapeTurnsLeft >= 1 && this.escapeTurnsLeft <= 3;
    this.escapeBadgeContainer.visible = showEscapeBadge;
    if (showEscapeBadge && this.lastEscapeBadgeVal !== this.escapeTurnsLeft) {
      this.lastEscapeBadgeVal = this.escapeTurnsLeft;
      const urgent = this.escapeTurnsLeft <= 1;
      this.redrawEscapeBadgeBg(urgent);
      if (this.escapeBadgeText) {
        this.escapeBadgeText.text = `逃${this.escapeTurnsLeft}`;
        this.escapeBadgeText.style.fontFamily = urgent ? 'CombatHurtFont' : 'CombatCritFont';
      }
    } else if (!showEscapeBadge) {
      this.lastEscapeBadgeVal = -1;
    }
    if (this.isBoss) {
      this.breakBadgeContainer.visible = this.bossStunnedTurns > 0 && this.breakMax > 0;
    }
  }

  public syncPetAura(themeColor: number): void {
    this.petThemeColor = themeColor;
  }

  public syncHeroAura(
    aimAngle: number,
    aimActive: boolean,
    manaRatio: number,
    hasShield: boolean,
    evadeCharges = 0,
    themeColor = 0x38bdf8,
  ): void {
    this.heroAimAngle = aimAngle;
    this.heroAimActive = aimActive;
    this.heroManaRatio = clamp(manaRatio, 0, 2);
    this.heroShieldActive = hasShield;
    this.heroEvadeCharges = Math.max(0, evadeCharges);
    this.heroThemeColor = themeColor;
  }

  public update(simDtSec: number, rawDtSec: number): boolean {
    const rawMs = clamp(rawDtSec, 0, 0.05) * 1000;
    const simMs = clamp(simDtSec, 0, 0.05) * 1000;
    this.idleTimeSec += simDtSec;

    // 1. 死亡 110ms 蓄压沸腾演出 (0-35ms 0.84x 内缩 -> 35-110ms 1.25x 沸腾白光颤抖)
    if (this.deathSwellElapsedMs >= 0) {
      this.deathSwellElapsedMs += rawMs;
      const t = clamp01(this.deathSwellElapsedMs / this.deathSwellDurationMs);
      let scale = 1;
      if (this.deathSwellElapsedMs <= 35) {
        const p = clamp01(this.deathSwellElapsedMs / 35);
        scale = lerp(1.0, 0.84, Easing.quadOut(p));
      } else {
        const p = clamp01((this.deathSwellElapsedMs - 35) / 75);
        scale = lerp(0.84, 1.25, Easing.cubicOut(p));
      }

      this.squashPivot.scale.set(scale, scale * (0.96 + 0.08 * Math.sin(t * 28)));
      this.lungeAndShakeNode.position.set(
        (Math.random() * 2 - 1) * 4.2 * t,
        (Math.random() * 2 - 1) * 3.2 * t,
      );
      this.whiteFlashSprite.visible = true;
      this.whiteFlashSprite.tint = t < 0.35 ? 0xff6b6b : 0xffffff;
      this.whiteFlashSprite.alpha = lerp(0.55, 1.0, t);

      return this.deathSwellElapsedMs >= this.deathSwellDurationMs;
    }

    // 2. 出生错峰弹簧放大 (backOut)
    let spawnScale = 1;
    if (this.spawnDelayMs > 0) {
      this.spawnDelayMs -= simMs;
      if (this.spawnDelayMs > 0) {
        this.root.alpha = 0;
        return false;
      }
    }
    if (this.spawnElapsedMs < this.spawnDurationMs) {
      this.spawnElapsedMs += simMs;
      const p = clamp01(this.spawnElapsedMs / this.spawnDurationMs);
      spawnScale = Math.max(0.05, Easing.backOut(p, 2.05));
      this.root.alpha = clamp01(p * 2.4);
    } else {
      this.root.alpha = 1;
    }

    // 3. 抛物线跳跃推进与落地挤压脉冲 (-0.20)
    let waddleTilt = 0;
    if (this.hopElapsedMs >= 0) {
      this.hopElapsedMs += simMs;
      const p = clamp01(this.hopElapsedMs / this.hopDurationMs);
      const easedPos = Easing.quadOut(p);
      this.worldX = lerp(this.hopStartX, this.hopTargetX, easedPos);
      this.worldY = lerp(this.hopStartY, this.hopTargetY, easedPos);
      this.root.position.set(this.worldX, this.worldY);
      this.root.zIndex = this.worldY;

      const arc = 4 * p * (1 - p);
      this.elevationY = arc * this.hopPeakHeight;
      waddleTilt = Math.sin(p * Math.PI) * 0.14 * this.hopWaddleSign;

      if (p >= 1) {
        this.hopElapsedMs = -1;
        this.elevationY = 0;
        this.hitSquashSpring.displace(-0.2);
      }
    } else if (this.isFlying && this.frozenTurns <= 0 && this.bossStunnedTurns <= 0) {
      const bobFreq = this.isPet ? 4.2 : 5.2;
      const bobAmp = this.isPet ? 5.5 : 4.5;
      const baseLift = this.isPet ? 12 : 10;
      this.elevationY =
        baseLift + Math.sin(this.idleTimeSec * bobFreq + this.breathPhaseOffset) * bobAmp;
      waddleTilt =
        Math.sin(this.idleTimeSec * (this.isPet ? 2.8 : 3.4) + this.breathPhaseOffset) * 0.05;
    } else {
      this.elevationY = lerp(this.elevationY, 0, clamp01(simDtSec * 16));
    }

    this.elevationNode.position.set(0, -this.elevationY);
    this.elevationNode.rotation = waddleTilt;

    const shadowFactor = clamp(1 - this.elevationY / 88, 0.48, 1.0);
    this.groundShadow.scale.set(shadowFactor * spawnScale, shadowFactor * spawnScale);
    this.groundShadow.alpha = 0.68 * shadowFactor * this.root.alpha;

    // 4. 400ms 四段式攻击状态机 + 顿帧期间受害者 ±3.5px 高频颤抖
    let lungeOffsetX = 0;
    let lungeOffsetY = 0;
    let attackSquashAdd = 0;

    if (this.attackElapsedMs >= 0) {
      this.attackElapsedMs += simMs;
      const tMs = this.attackElapsedMs;
      let dist = 0;
      if (tMs <= 110) {
        const p = clamp01(tMs / 110);
        dist = lerp(0, -12, Easing.quadOut(p));
        attackSquashAdd = -0.1 * p;
      } else if (tMs <= 165) {
        const p = clamp01((tMs - 110) / 55);
        dist = lerp(-12, 24, Easing.cubicOut(p));
        attackSquashAdd = lerp(-0.1, 0.14, p);
      } else if (tMs <= 225) {
        const p = clamp01((tMs - 165) / 60);
        dist = lerp(24, 15, Easing.quadOut(p));
        attackSquashAdd = lerp(0.14, 0.03, p);
      } else if (tMs < this.attackDurationMs) {
        const p = clamp01((tMs - 225) / 175);
        dist = lerp(15, 0, Easing.backOut(p, 1.9));
      } else {
        this.attackElapsedMs = -1;
        dist = 0;
      }
      lungeOffsetX += this.attackDirX * dist;
      lungeOffsetY += this.attackDirY * dist;
    }

    if (this.victimShakeRemainingMs > 0) {
      this.victimShakeRemainingMs = Math.max(0, this.victimShakeRemainingMs - rawMs);
      const intensity = clamp01(this.victimShakeRemainingMs / 65);
      const jitterX = (Math.random() * 2 - 1) * 3.5;
      const jitterY = (Math.random() * 2 - 1) * 3.5;
      lungeOffsetX += jitterX + this.hitRecoilDirX * 4.5 * intensity;
      lungeOffsetY += jitterY + this.hitRecoilDirY * 3.5 * intensity;
    } else if (this.bossStunnedTurns > 0) {
      lungeOffsetX += Math.sin(this.idleTimeSec * 9) * 2.2;
    } else if (this.inDangerRow && this.frozenTurns <= 0) {
      lungeOffsetX += Math.sin(this.idleTimeSec * 36 + this.breathPhaseOffset) * 1.4;
      lungeOffsetY += 2.2 + Math.cos(this.idleTimeSec * 18) * 1.1;
    }

    this.lungeAndShakeNode.position.set(lungeOffsetX, lungeOffsetY);

    // 5. 脚底锚定体积守恒挤压 Sx = 1 / Sy
    const springDelta = this.hitSquashSpring.step(simDtSec);
    const breathAmplitude =
      this.frozenTurns > 0 ? 0 : this.bossStunnedTurns > 0 ? 0.02 : 0.036;
    const breathDelta =
      breathAmplitude *
      Math.sin(2 * Math.PI * 1.35 * this.idleTimeSec + this.breathPhaseOffset);

    const rawSy = clamp(1 + breathDelta + springDelta + attackSquashAdd, 0.58, 1.48);
    const rawSx = 1 / rawSy;
    this.squashPivot.scale.set(rawSx * spawnScale, rawSy * spawnScale);

    // 6. 纯白剪影闪光 (0..70ms #ffffff -> 70..90ms #ff4d4d 绯红残影 -> 隐藏)
    if (this.flashElapsedMs < 95) {
      this.flashElapsedMs += rawMs;
      if (this.flashElapsedMs <= 70) {
        this.whiteFlashSprite.visible = true;
        if (this.whiteFlashSprite.tint !== 0x93c5fd) {
          this.whiteFlashSprite.tint = 0xffffff;
        }
        this.whiteFlashSprite.alpha = 0.95;
      } else if (this.flashElapsedMs <= 90) {
        this.whiteFlashSprite.visible = true;
        this.whiteFlashSprite.tint = 0xff4d4d;
        this.whiteFlashSprite.alpha = 0.76;
      } else {
        this.whiteFlashSprite.visible = false;
      }
    }

    // 7. 动态光环与头顶血条/韧性条刷新
    if (this.frozenTurns > 0) {
      this.iceBlockGraphic.alpha = 0.86 + 0.14 * Math.sin(this.idleTimeSec * 4.5);
    }
    if (this.burnTurns > 0) {
      this.updateBurnEmbers();
    }
    if (this.stoneSkinActive) {
      this.stoneSkinGraphic.alpha = 0.88 + 0.12 * Math.sin(this.idleTimeSec * 5.5);
    }
    if (this.traitAuraGraphic.visible) {
      this.updateTraitAuras();
    }
    if (this.isElite || this.affixMask !== 0 || this.phase2Triggered) {
      this.updateEliteUnderAura();
    }
    if (this.divineShield) {
      this.updateDivineShieldMembrane();
    }
    if (this.debuffSparkGraphic.visible) {
      this.updateDebuffAndBerserkSparks();
    }
    if (this.escapeTurnsLeft > 0) {
      this.updateTreasurePinataAura();
    }
    if (this.isHero) {
      this.updateHeroStaffAura();
    } else if (this.isPet) {
      this.updatePetAura();
    } else {
      this.hpLagRatio =
        this.hpLagRatio > this.hpRatio
          ? Math.max(this.hpRatio, this.hpLagRatio - simDtSec * 0.85)
          : this.hpRatio;
      this.redrawMonsterHpBar();
      if (this.actionBadgeContainer.visible) {
        const badgePulse = 1 + 0.16 * Math.sin(this.idleTimeSec * 12);
        this.actionBadgeContainer.scale.set(badgePulse);
      }
      if (this.breakBadgeContainer.visible) {
        const breakPulse = 1 + 0.12 * Math.sin(this.idleTimeSec * 15);
        this.breakBadgeContainer.scale.set(breakPulse);
      }
      if (this.escapeBadgeContainer.visible) {
        const escPulse =
          1 + (this.escapeTurnsLeft <= 1 ? 0.16 : 0.09) * Math.sin(this.idleTimeSec * 13);
        this.escapeBadgeContainer.scale.set(escPulse);
      }
    }

    return false;
  }

  public destroy(): void {
    try {
      this.shadowLayer.detach(this.groundShadow);
    } catch {
      // 忽略已解绑状态
    }
    if (!this.root.destroyed) {
      this.root.destroy({ children: true });
    }

    const displayNodes: Array<Container | null> = [
      this.groundShadow,
      this.lungeAndShakeNode,
      this.elevationNode,
      this.squashPivot,
      this.bodySprite,
      this.whiteFlashSprite,
      this.shieldArcGraphic,
      this.stoneSkinGraphic,
      this.traitAuraGraphic,
      this.eliteUnderAuraGraphic,
      this.divineShieldGraphic,
      this.debuffSparkGraphic,
      this.treasureUnderAuraGraphic,
      this.treasureSparkleGraphic,
      this.iceBlockGraphic,
      this.burnEmbersGraphic,
      this.heroStaffAuraGraphic,
      this.petAuraGraphic,
      this.overheadHudContainer,
      this.hpBarGraphic,
      this.actionBadgeContainer,
      this.actionBadgeBg,
      this.breakBadgeContainer,
      this.breakBadgeBg,
      this.breakBadgeText,
      this.escapeBadgeContainer,
      this.escapeBadgeBg,
      this.escapeBadgeText,
    ];

    for (const node of displayNodes) {
      if (node && !node.destroyed) {
        node.destroy({ children: true });
      }
    }
    this.breakBadgeText = null;
    this.escapeBadgeText = null;
  }

  // --------------------------------------------------------------------------
  // 内部高精度矢量挂件绘制
  // --------------------------------------------------------------------------

  private drawGroundShadow(): void {
    this.groundShadow.clear();
    this.groundShadow
      .ellipse(0, 0, this.shadowRx * 1.16, this.shadowRy * 1.16)
      .fill({ color: 0x0a0d1c, alpha: 0.34 })
      .ellipse(0, 0, this.shadowRx * 0.82, this.shadowRy * 0.82)
      .fill({ color: 0x0a0d1c, alpha: 0.56 });
  }

  private drawStaticShieldArc(): void {
    const g = this.shieldArcGraphic;
    g.clear();
    const w = this.displaySize * 0.46;
    g.moveTo(-w, -6)
      .quadraticCurveTo(0, 14, w, -6)
      .lineTo(w * 0.92, -16)
      .quadraticCurveTo(0, 3, -w * 0.92, -16)
      .closePath()
      .fill({ color: 0x64748b, alpha: 0.95 })
      .stroke({ color: 0x0f172a, width: 2.5 });

    g.moveTo(-w * 0.85, -9)
      .quadraticCurveTo(0, 8, w * 0.85, -9)
      .stroke({ color: 0xfbbf24, width: 2.2 });
    g.circle(-w * 0.55, -4, 2.2).fill({ color: 0xfef08a });
    g.circle(0, 2, 2.5).fill({ color: 0xfef08a });
    g.circle(w * 0.55, -4, 2.2).fill({ color: 0xfef08a });
    g.position.set(0, 4);
  }

  private drawStaticStoneSkinRim(): void {
    const g = this.stoneSkinGraphic;
    g.clear();
    const halfW = this.displaySize * 0.45;
    const h = this.displaySize * 0.86;

    const octPts = [
      -halfW * 0.72, 2,
      -halfW, -h * 0.34,
      -halfW * 0.86, -h * 0.68,
      0, -h * 0.8,
      halfW * 0.86, -h * 0.68,
      halfW, -h * 0.34,
      halfW * 0.72, 2,
    ];

    g.poly(octPts)
      .fill({ color: 0x475569, alpha: 0.24 })
      .stroke({ color: 0x0f172a, width: 4.6, join: 'round' });

    g.poly(octPts).stroke({ color: 0x94a3b8, width: 2.8, join: 'round' });

    g.moveTo(-halfW * 0.84, -h * 0.66)
      .lineTo(0, -h * 0.78)
      .lineTo(halfW * 0.84, -h * 0.66)
      .stroke({ color: 0xe2e8f0, width: 1.8, alpha: 0.92, join: 'round' });

    for (const dir of [-1, 1] as const) {
      g.poly([
        dir * (halfW * 0.78), -h * 0.52,
        dir * (halfW * 1.08), -h * 0.42,
        dir * (halfW * 0.96), -h * 0.16,
        dir * (halfW * 0.72), -h * 0.24,
      ])
        .fill({ color: 0x64748b, alpha: 0.95 })
        .stroke({ color: 0x0f172a, width: 2 });
      g.moveTo(dir * (halfW * 0.8), -h * 0.48)
        .lineTo(dir * (halfW * 1.03), -h * 0.4)
        .stroke({ color: 0xe2e8f0, width: 1.6 });
    }

    g.poly([0, 7, -11, 0, -9, -12, 9, -12, 11, 0])
      .fill({ color: 0x64748b })
      .stroke({ color: 0x0f172a, width: 2.2 });
    g.poly([0, 4, -7, -1, -6, -9, 6, -9, 7, -1]).fill({ color: 0xe2e8f0 });
  }

  private updateTraitAuras(): void {
    const g = this.traitAuraGraphic;
    g.clear();
    const midY = -this.displaySize * 0.45;
    const rx = this.displaySize * 0.46;
    const ry = this.displaySize * 0.48;

    // 寒骨亡魂：极寒霜甲冰蓝微光护环与环绕冰晶棱片
    if (this.frostArmorActive) {
      const pulse = 0.5 + 0.5 * Math.sin(this.idleTimeSec * 4.8 + this.breathPhaseOffset);
      const spin = this.idleTimeSec * 1.9;
      g.ellipse(0, midY, rx * (1 + 0.03 * pulse), ry * (1 + 0.03 * pulse))
        .fill({ color: 0x38bdf8, alpha: 0.12 + 0.08 * pulse })
        .stroke({ color: 0x7dd3fc, width: 2.4, alpha: 0.86 });
      g.arc(0, midY, rx * 0.84, -Math.PI * 0.8, -Math.PI * 0.25).stroke({
        color: 0xe0f2fe,
        width: 2.2,
        alpha: 0.72,
        cap: 'round',
      });
      for (let i = 0; i < 4; i++) {
        const ang = spin + (i * Math.PI) / 2;
        const sx = Math.cos(ang) * rx * 0.98;
        const sy = midY + Math.sin(ang) * ry * 0.72;
        g.poly([sx, sy - 5.5, sx + 3.6, sy, sx, sy + 5.5, sx - 3.6, sy])
          .fill({ color: i % 2 === 0 ? 0xe0f2fe : 0x7dd3fc, alpha: 0.92 })
          .stroke({ color: 0x0c4a6e, width: 1.2 });
      }
    }

    // 虚空掠食者：低血虚空折跃紫电相位流光环
    if (this.voidEvadeReady) {
      const pulse = 0.5 + 0.5 * Math.sin(this.idleTimeSec * 6.4 + this.breathPhaseOffset);
      const spin = -this.idleTimeSec * 2.8;
      g.ellipse(0, midY, rx * 0.96, ry * 0.94).fill({
        color: 0x7e22ce,
        alpha: 0.12 + 0.08 * pulse,
      });
      for (let k = 0; k < 3; k++) {
        const a0 = spin + (k * Math.PI * 2) / 3;
        g.arc(0, midY, rx * 0.98, a0, a0 + 1.18).stroke({
          color: k % 2 === 0 ? 0xc084fc : 0xf5d0fe,
          width: 2.6,
          alpha: 0.82 + 0.14 * pulse,
          cap: 'round',
        });
      }
      g.ellipse(0, -4, rx * 0.88, rx * 0.3).stroke({
        color: 0xa855f7,
        width: 2,
        alpha: 0.72,
      });
    }
  }

  private updateTreasurePinataAura(): void {
    const underG = this.treasureUnderAuraGraphic;
    const sparkG = this.treasureSparkleGraphic;
    underG.clear();
    sparkG.clear();

    const urgent = this.escapeTurnsLeft <= 1;
    const pulseSpeed = urgent ? 9.5 : 5.6;
    const pulse = 0.5 + 0.5 * Math.sin(this.idleTimeSec * pulseSpeed);
    const rx = this.displaySize * (0.48 + 0.05 * pulse);
    const ry = rx * 0.38;

    underG
      .ellipse(0, -2, rx * 1.18, ry * 1.18)
      .fill({ color: 0xf59e0b, alpha: 0.22 + 0.14 * pulse });
    underG
      .ellipse(0, -2, rx * 0.92, ry * 0.92)
      .fill({ color: 0xfacc15, alpha: 0.25 + 0.12 * pulse })
      .stroke({ color: 0xfef08a, width: 2.6, alpha: 0.95 });

    const orbitSpin = this.idleTimeSec * (urgent ? 3.6 : 2.3);
    for (let i = 0; i < 4; i++) {
      const ang = orbitSpin + (i * Math.PI) / 2;
      underG.circle(Math.cos(ang) * rx * 0.92, -2 + Math.sin(ang) * ry * 0.92, 3.2).fill({
        color: 0xffffff,
        alpha: 0.92,
      });
    }

    const spreadX = this.displaySize * 0.48;
    const bodyH = this.displaySize * 0.82;
    for (let i = 0; i < 5; i++) {
      const phase = this.idleTimeSec * (3.4 + (i % 2) * 0.9) + i * 1.256 + this.breathPhaseOffset;
      const twinkle = Math.max(0, Math.sin(phase));
      if (twinkle <= 0.06) continue;

      const sx = Math.cos(phase * 0.65 + i * 1.3) * spreadX;
      const sy = -10 - ((i + 0.5) / 5) * bodyH + Math.sin(phase) * 5;
      const r = (4.5 + (i % 2) * 2.2) * twinkle;

      sparkG.circle(sx, sy, r * 1.35).fill({ color: 0xfacc15, alpha: 0.36 * twinkle });
      sparkG
        .poly([
          sx, sy - r,
          sx + r * 0.32, sy - r * 0.32,
          sx + r, sy,
          sx + r * 0.32, sy + r * 0.32,
          sx, sy + r,
          sx - r * 0.32, sy + r * 0.32,
          sx - r, sy,
          sx - r * 0.32, sy - r * 0.32,
        ])
        .fill({ color: i % 2 === 0 ? 0xffffff : 0xfef08a, alpha: 0.96 * twinkle });
    }
  }

  private updatePetAura(): void {
    const g = this.petAuraGraphic;
    g.clear();
    const spin = this.idleTimeSec * 2.6;
    const pulse = 0.5 + 0.5 * Math.sin(this.idleTimeSec * 4.8);
    g.ellipse(0, -6, 20 + pulse * 2, 7.5 + pulse)
      .fill({ color: this.petThemeColor, alpha: 0.16 + 0.08 * pulse })
      .stroke({ color: this.petThemeColor, width: 1.8, alpha: 0.68 });
    for (let i = 0; i < 2; i++) {
      const ang = spin + i * Math.PI;
      g.circle(Math.cos(ang) * 20, -6 + Math.sin(ang) * 7.5, 2.4).fill({
        color: 0xffffff,
        alpha: 0.88,
      });
    }
  }

  private drawStaticIceBlock(): void {
    const g = this.iceBlockGraphic;
    g.clear();
    const halfW = this.displaySize * 0.44;
    const h = this.displaySize * 0.88;

    // 1. 极薄透光寒雾底膜（中心完全留透，绝不遮挡首领/怪物立绘五官细节！）
    g.poly([
      -halfW * 0.96, -4,
      -halfW, -h * 0.62,
      -halfW * 0.56, -h * 0.94,
      halfW * 0.56, -h * 0.94,
      halfW, -h * 0.62,
      halfW * 0.96, -4,
    ])
      .fill({ color: 0x38bdf8, alpha: 0.09 })
      .stroke({ color: 0x7dd3fc, width: 2.2, alpha: 0.78, join: 'round' });

    // 2. 左右两侧半透明多切面冰晶护缘棱柱（避开中央躯干 [-0.58w..+0.58w]）
    for (const dir of [-1, 1] as const) {
      // 下侧冰棱簇
      g.poly([
        dir * halfW * 0.62, -2,
        dir * halfW * 1.06, -h * 0.16,
        dir * halfW * 0.98, -h * 0.48,
        dir * halfW * 0.68, -h * 0.34,
      ])
        .fill({ color: 0x38bdf8, alpha: 0.38 })
        .stroke({ color: 0xe0f2fe, width: 1.8, alpha: 0.88, join: 'round' });

      g.poly([
        dir * halfW * 1.06, -h * 0.16,
        dir * halfW * 0.98, -h * 0.48,
        dir * halfW * 0.84, -h * 0.28,
      ]).fill({ color: 0xbae6fd, alpha: 0.48 });

      // 上肩冰晶冠刺
      g.poly([
        dir * halfW * 0.66, -h * 0.48,
        dir * halfW * 1.02, -h * 0.68,
        dir * halfW * 0.74, -h * 0.92,
        dir * halfW * 0.54, -h * 0.74,
      ])
        .fill({ color: 0x0ea5e9, alpha: 0.34 })
        .stroke({ color: 0xe0f2fe, width: 1.6, alpha: 0.85, join: 'round' });

      g.moveTo(dir * halfW * 0.98, -h * 0.66)
        .lineTo(dir * halfW * 0.74, -h * 0.9)
        .stroke({ color: 0xffffff, width: 2, alpha: 0.86, cap: 'round' });
    }

    // 3. 脚底封冻冰晶王冠基座（紧锁地面而不遮面）
    for (const ratio of [-0.72, -0.36, 0, 0.36, 0.72] as const) {
      const cx = halfW * ratio;
      const tipH = ratio === 0 ? 18 : Math.abs(ratio) < 0.5 ? 15 : 13;
      const spread = 8.5;
      g.poly([cx - spread, 3, cx, -tipH, cx + spread, 3])
        .fill({ color: 0x38bdf8, alpha: 0.5 })
        .stroke({ color: 0xe0f2fe, width: 1.5, alpha: 0.9, join: 'round' });
      g.poly([cx - spread, 3, cx, -tipH, cx, 3]).fill({
        color: 0xe0f2fe,
        alpha: 0.45,
      });
    }

    // 4. 顶冠细锐冰星折光
    g.moveTo(-halfW * 0.52, -h * 0.92)
      .lineTo(0, -h * 0.98)
      .lineTo(halfW * 0.52, -h * 0.92)
      .stroke({ color: 0xffffff, width: 2.2, alpha: 0.82, cap: 'round', join: 'round' });
  }

  private updateBurnEmbers(): void {
    const g = this.burnEmbersGraphic;
    g.clear();
    const spread = this.displaySize * 0.34;
    const baseH = this.displaySize * 0.45;

    for (let i = 0; i < 4; i++) {
      const phase = this.idleTimeSec * 7.5 + i * 1.57 + this.breathPhaseOffset;
      const cycle = phase - Math.floor(phase);
      const x = Math.sin(phase * 1.7 + i) * spread;
      const y = -12 - cycle * baseH;
      const r = (1 - cycle * 0.65) * (this.isBoss ? 7.5 : 5);

      g.circle(x, y, r * 1.35).fill({ color: 0xf97316, alpha: 0.55 * (1 - cycle) });
      g.circle(x, y - r * 0.3, r * 0.7).fill({ color: 0xfef08a, alpha: 0.85 * (1 - cycle) });
    }
  }

  private updateEliteUnderAura(): void {
    const g = this.eliteUnderAuraGraphic;
    g.clear();
    const pulse = 0.5 + 0.5 * Math.sin(this.idleTimeSec * 4.6 + this.breathPhaseOffset);
    const rx = this.displaySize * (0.48 + 0.04 * pulse);
    const ry = rx * 0.36;

    const outerColor = this.phase2Triggered ? 0xdc2626 : 0x7e22ce;
    const innerColor = this.phase2Triggered ? 0xf97316 : 0xa855f7;

    g.ellipse(0, -2, rx * 1.18, ry * 1.18).fill({
      color: outerColor,
      alpha: 0.24 + 0.14 * pulse,
    });
    g.ellipse(0, -2, rx * 0.96, ry * 0.96)
      .fill({ color: innerColor, alpha: 0.2 + 0.08 * pulse })
      .stroke({ color: 0xfacc15, width: 2.6, alpha: 0.94 });
    g.ellipse(0, -2, rx * 0.72, ry * 0.72).stroke({
      color: this.phase2Triggered ? 0xfef08a : 0xe9d5ff,
      width: 1.4,
      alpha: 0.78,
    });

    const spin = this.idleTimeSec * (this.phase2Triggered ? 3.4 : 2.4);
    const primaryAffixColor =
      !this.phase2Triggered && this.affixes.length > 0
        ? ELITE_AFFIX_PIP_COLORS[this.affixes[0]!].fill
        : 0xd8b4fe;
    for (let i = 0; i < 4; i++) {
      const ang = spin + (i * Math.PI) / 2;
      const sx = Math.cos(ang) * rx * 0.96;
      const sy = -2 + Math.sin(ang) * ry * 0.96;
      const r = i % 2 === 0 ? 4.4 : 3.4;
      g.poly([sx, sy - r, sx + r * 0.75, sy, sx, sy + r, sx - r * 0.75, sy]).fill({
        color: i % 2 === 0 ? 0xfef08a : this.phase2Triggered ? 0xfb7185 : primaryAffixColor,
        alpha: 0.96,
      });
    }
  }

  private updateDivineShieldMembrane(): void {
    const g = this.divineShieldGraphic;
    g.clear();
    const pulse = 0.5 + 0.5 * Math.sin(this.idleTimeSec * 5.2);
    const rx = this.displaySize * 0.48;
    const ry = this.displaySize * 0.5;
    const cy = -this.displaySize * 0.44;

    g.ellipse(0, cy, rx * (1 + 0.03 * pulse), ry * (1 + 0.03 * pulse))
      .fill({ color: 0xfacc15, alpha: 0.18 + 0.08 * pulse })
      .stroke({ color: 0xfef08a, width: 2.8, alpha: 0.95 });

    g.ellipse(0, cy, rx * 0.88, ry * 0.88).stroke({
      color: 0xf59e0b,
      width: 1.6,
      alpha: 0.72,
    });

    g.arc(0, cy, rx * 0.76, -Math.PI * 0.82, -Math.PI * 0.28).stroke({
      color: 0xffffff,
      width: 2.6,
      alpha: 0.75,
      cap: 'round',
    });

    const crestY = cy - ry * 0.88;
    g.poly([0, crestY - 7, 5.5, crestY, 0, crestY + 7, -5.5, crestY])
      .fill({ color: 0xfef08a })
      .stroke({ color: 0x92400e, width: 1.6 });
  }

  private updateDebuffAndBerserkSparks(): void {
    const g = this.debuffSparkGraphic;
    g.clear();
    const spreadX = this.displaySize * 0.42;
    const midY = -this.displaySize * 0.44;

    // 首领破防瘫痪：头顶旋转金青眩晕星环
    if (this.bossStunnedTurns > 0) {
      const stunY = -this.displaySize * 0.78;
      const rx = this.displaySize * 0.34;
      const ry = rx * 0.34;
      g.ellipse(0, stunY, rx, ry).stroke({
        color: 0x38bdf8,
        width: 2.2,
        alpha: 0.78,
      });
      const spin = this.idleTimeSec * 5.2;
      for (let i = 0; i < 3; i++) {
        const ang = spin + (i * Math.PI * 2) / 3;
        const sx = Math.cos(ang) * rx;
        const sy = stunY + Math.sin(ang) * ry;
        const r = 6.2;
        g.poly([
          sx, sy - r,
          sx + r * 0.35, sy - r * 0.35,
          sx + r, sy,
          sx + r * 0.35, sy + r * 0.35,
          sx, sy + r,
          sx - r * 0.35, sy + r * 0.35,
          sx - r, sy,
          sx - r * 0.35, sy - r * 0.35,
        ]).fill({ color: i % 2 === 0 ? 0xfef08a : 0x7dd3fc, alpha: 0.96 });
      }
    }

    if (this.berserkTriggered || this.phase2Triggered) {
      const pulse = 0.5 + 0.5 * Math.sin(this.idleTimeSec * 12);
      g.ellipse(0, -4, spreadX * 1.05, spreadX * 0.36).stroke({
        color: 0xef4444,
        width: 2.4,
        alpha: 0.65 + 0.3 * pulse,
      });
      for (let i = 0; i < 3; i++) {
        const ang = this.idleTimeSec * 6 + i * 2.1;
        const fx = Math.cos(ang) * spreadX * 0.85;
        const fy = midY + Math.sin(ang * 1.3) * (this.displaySize * 0.22);
        g.poly([fx, fy - 6, fx + 3.5, fy + 2, fx - 3.5, fy + 2]).fill({
          color: 0xff453a,
          alpha: 0.88,
        });
      }
    }

    if (this.superconductTurns > 0) {
      for (let i = 0; i < 3; i++) {
        const ang = this.idleTimeSec * 8.5 + (i * Math.PI * 2) / 3;
        const sx = Math.cos(ang) * spreadX * 0.92;
        const sy = midY + Math.sin(ang) * (this.displaySize * 0.25);
        g.moveTo(sx - 4, sy - 4)
          .lineTo(sx + 2, sy)
          .lineTo(sx - 2, sy + 2)
          .lineTo(sx + 4, sy + 6)
          .stroke({ color: 0x7dd3fc, width: 2.2, alpha: 0.92 });
      }
    }

    if (this.arcaneVulnTurns > 0) {
      const spin = -this.idleTimeSec * 3.2;
      g.circle(0, midY, spreadX * 0.72).stroke({
        color: 0xfacc15,
        width: 2,
        alpha: 0.72,
      });
      for (let i = 0; i < 3; i++) {
        const a = spin + (i * Math.PI * 2) / 3;
        g.circle(
          Math.cos(a) * spreadX * 0.72,
          midY + Math.sin(a) * spreadX * 0.72,
          2.8,
        ).fill({ color: 0xfef08a, alpha: 0.92 });
      }
    }

    // 雷电麻痹减攻态 (paralyzedTurns > 0)：跃动金黄电弧纹
    if (this.paralyzedTurns > 0) {
      for (let i = 0; i < 3; i++) {
        const ang = -this.idleTimeSec * 9.2 + (i * Math.PI * 2) / 3;
        const sx = Math.cos(ang) * spreadX * 0.84;
        const sy = midY + Math.sin(ang * 1.4) * (this.displaySize * 0.24);
        g.moveTo(sx - 5, sy - 4)
          .lineTo(sx + 2, sy - 1)
          .lineTo(sx - 2, sy + 2)
          .lineTo(sx + 5, sy + 5)
          .stroke({ color: 0xfacc15, width: 2.3, alpha: 0.94, cap: 'round' });
      }
    }

    // 首领连续冰冻抗性冷却环 (bossFreezeResistTurns > 0)
    if (this.bossFreezeResistTurns > 0 && this.frozenTurns <= 0) {
      const wardSpin = this.idleTimeSec * 1.8;
      for (let k = 0; k < 4; k++) {
        const a0 = wardSpin + (k * Math.PI) / 2;
        g.arc(0, -4, spreadX * 0.94, a0, a0 + 0.72).stroke({
          color: 0xbae6fd,
          width: 1.8,
          alpha: 0.5,
          cap: 'round',
        });
      }
    }
  }

  private updateHeroStaffAura(): void {
    const g = this.heroStaffAuraGraphic;
    g.clear();

    // 暗影闪避残影护环
    if (this.heroEvadeCharges > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(this.idleTimeSec * 7);
      const r = this.displaySize * 0.54;
      g.circle(0, -this.displaySize * 0.45, r).stroke({
        color: 0xe9d5ff,
        width: 2.4,
        alpha: 0.55 + 0.35 * pulse,
      });
    }

    // 奥术护盾结界
    if (this.heroShieldActive) {
      const pulse = 1 + 0.04 * Math.sin(this.idleTimeSec * 6);
      const r = this.displaySize * 0.48 * pulse;
      g.circle(0, -this.displaySize * 0.44, r)
        .fill({ color: 0x38bdf8, alpha: 0.14 })
        .stroke({ color: 0x7dd3fc, width: 2.4, alpha: 0.75 });
    }

    // 奥义满 100% / 200% 超载双层流派法阵光环
    if (this.heroManaRatio >= 0.999) {
      const isOvercharged = this.heroManaRatio >= 1.999;
      const spin = this.idleTimeSec * (isOvercharged ? 3.6 : 2.4);

      if (isOvercharged) {
        g.ellipse(0, -4, 46, 16)
          .fill({ color: 0xfbbf24, alpha: 0.14 })
          .stroke({ color: 0xfacc15, width: 3, alpha: 0.94 });
        for (let i = 0; i < 6; i++) {
          const ang = -spin + (i * Math.PI) / 3;
          g.circle(Math.cos(ang) * 46, -4 + Math.sin(ang) * 16, 3.8).fill({
            color: i % 2 === 0 ? 0xffffff : 0xfef08a,
            alpha: 0.96,
          });
        }
      }

      g.ellipse(0, -3, 38, 13).stroke({
        color: this.heroThemeColor,
        width: 2.5,
        alpha: 0.88,
      });
      for (let i = 0; i < 4; i++) {
        const ang = spin + (i * Math.PI) / 2;
        g.circle(Math.cos(ang) * 36, -3 + Math.sin(ang) * 12, 3.5).fill({
          color: 0xfef08a,
          alpha: 0.95,
        });
      }
    }

    // 瞄准时法杖尖端朝向瞄准角度旋转的元素星芒法球
    if (this.heroAimActive) {
      const orbitR = 36;
      const pivotY = -44;
      const orbX = Math.cos(this.heroAimAngle) * orbitR;
      const orbY = pivotY + Math.sin(this.heroAimAngle) * orbitR;
      const pulse = 1 + 0.18 * Math.sin(this.idleTimeSec * 14);
      g.circle(orbX, orbY, 11 * pulse).fill({ color: this.heroThemeColor, alpha: 0.42 });
      g.circle(orbX, orbY, 6 * pulse).fill({ color: 0xffffff, alpha: 0.96 });
    }
  }

  private drawActionBadgeBg(): void {
    const w = this.isBoss ? 36 : 30;
    const h = this.isBoss ? 25 : 21;
    this.actionBadgeBg
      .clear()
      .roundRect(-w * 0.5, -h * 0.5, w, h, h * 0.5)
      .fill({ color: 0xff2d55 })
      .stroke({ color: 0xfffbeb, width: 2.2 });
  }

  private redrawEscapeBadgeBg(urgent: boolean): void {
    this.escapeBadgeBg
      .clear()
      .roundRect(-23, -10, 46, 20, 10)
      .fill({ color: urgent ? 0x991b1b : 0x78350f, alpha: 0.94 })
      .stroke({ color: urgent ? 0xfca5a5 : 0xfef08a, width: 2 });
  }

  private redrawMonsterHpBar(): void {
    const quantizedBreak = Math.round(this.breakGauge * 10);
    const quantizedLag = Math.round(this.hpLagRatio * 200);
    const stunPhase =
      this.bossStunnedTurns > 0
        ? this.bossStunnedTurns * 4 + (Math.sin(this.idleTimeSec * 18) > 0 ? 1 : 0)
        : 0;
    const styleFlags =
      (this.inDangerRow ? 1 : 0) |
      (this.isElite ? 2 : 0) |
      (this.berserkTriggered ? 4 : 0) |
      (this.phase2Triggered ? 8 : 0) |
      (this.breakMax > 0 ? 16 : 0);

    if (
      this.lastDrawnHp === this.currentHp &&
      this.lastDrawnMaxHp === this.currentMaxHp &&
      this.lastDrawnBreak === quantizedBreak &&
      this.lastDrawnStun === stunPhase &&
      this.lastDrawnDivineShield === this.divineShield &&
      this.lastDrawnLagStep === quantizedLag &&
      this.lastDrawnStyleFlags === styleFlags &&
      this.lastDrawnAffixMask === this.affixMask
    ) {
      return;
    }

    this.lastDrawnHp = this.currentHp;
    this.lastDrawnMaxHp = this.currentMaxHp;
    this.lastDrawnBreak = quantizedBreak;
    this.lastDrawnStun = stunPhase;
    this.lastDrawnDivineShield = this.divineShield;
    this.lastDrawnLagStep = quantizedLag;
    this.lastDrawnStyleFlags = styleFlags;
    this.lastDrawnAffixMask = this.affixMask;

    const g = this.hpBarGraphic;
    g.clear();
    const w = this.isBoss ? 108 : this.isElite ? 62 : 54;
    const h = this.isBoss ? 10 : this.isElite ? 8 : 7;
    const x0 = -w * 0.5;
    const y0 = -h * 0.5;
    const radius = h * 0.5;

    // 1. 深黑立体外框衬底
    g.roundRect(x0 - 2, y0 - 2, w + 4, h + 4, radius + 2).fill({
      color: 0x0c0916,
      alpha: 0.92,
    });
    if (this.isElite || this.phase2Triggered) {
      g.roundRect(x0 - 2.5, y0 - 2.5, w + 5, h + 5, radius + 2.5).stroke({
        color: this.phase2Triggered
          ? 0xff453a
          : this.divineShield
            ? 0xfef08a
            : 0xfacc15,
        width: 1.9,
        alpha: 0.95,
      });
    }
    g.roundRect(x0, y0, w, h, radius).fill({ color: 0x261e36, alpha: 0.95 });

    // 白金受击缓冲残影条
    if (this.hpLagRatio > this.hpRatio + 0.005) {
      g.roundRect(x0, y0, Math.max(4, w * this.hpLagRatio), h, radius).fill({
        color: 0xfef08a,
        alpha: 0.9,
      });
    }

    // 真实血量主色条 + 顶部高光亮边
    if (this.hpRatio > 0) {
      const fillW = Math.max(4, w * this.hpRatio);
      const barColor = this.isBoss
        ? this.phase2Triggered
          ? 0xff3b30
          : 0xff9f0a
        : this.inDangerRow
          ? 0xff2d55
          : this.isElite
            ? this.berserkTriggered
              ? 0xf43f5e
              : 0xc084fc
            : 0xef4444;
      g.roundRect(x0, y0, fillW, h, radius).fill({ color: barColor });
      g.roundRect(x0 + 1, y0 + 1, Math.max(2, fillW - 2), Math.max(1.5, h * 0.34), radius).fill({
        color: 0xffffff,
        alpha: 0.32,
      });
    }

    // 2. 首领/小首领专属黄金星辰韧性条 (Golden Break Bar)
    if (this.isBoss && this.breakMax > 0) {
      const by0 = y0 + h + 4;
      const bh = 6;
      const br = 3;

      g.roundRect(x0 - 1.5, by0 - 1.5, w + 3, bh + 3, br + 1.5).fill({
        color: 0x090714,
        alpha: 0.94,
      });

      if (this.bossStunnedTurns > 0) {
        const flash = 0.5 + 0.5 * Math.sin(this.idleTimeSec * 18);
        const stunColor = flash > 0.5 ? 0x38bdf8 : 0xfef08a;
        g.roundRect(x0, by0, w, bh, br)
          .fill({ color: stunColor, alpha: 0.92 })
          .stroke({ color: 0xffffff, width: 1.4, alpha: 0.95 });
      } else {
        g.roundRect(x0, by0, w, bh, br).fill({ color: 0x292112, alpha: 0.95 });
        const breakRatio = clamp01(this.breakGauge / Math.max(1, this.breakMax));
        if (breakRatio > 0) {
          const bFillW = Math.max(4, w * breakRatio);
          g.roundRect(x0, by0, bFillW, bh, br).fill({ color: 0xfacc15 });
          g.roundRect(x0 + 1, by0 + 0.8, Math.max(2, bFillW - 2), 2, br).fill({
            color: 0xfef9c3,
            alpha: 0.72,
          });
        }
        // 左侧韧性星核菱钻徽标
        const pipX = x0 - 4;
        const pipY = by0 + bh * 0.5;
        g.poly([pipX, pipY - 4, pipX + 4, pipY, pipX, pipY + 4, pipX - 4, pipY])
          .fill({ color: 0xfef08a })
          .stroke({ color: 0x78350f, width: 1.2 });
      }
    }

    // 3. 精英皇冠与全 8 种精英词缀彩色微缩徽标 (Overhead Elite Crown & Affix Pips)
    if (this.isElite || this.affixes.length > 0) {
      this.drawOverheadEliteAffixPips(g, y0, h);
    }
  }

  private drawOverheadEliteAffixPips(g: Graphics, barTopY: number, barH: number): void {
    const showCrown = this.isElite;
    const count = this.affixes.length;
    const totalSlots = (showCrown ? 1 : 0) + count;
    if (totalSlots <= 0) return;

    const step = 11;
    const startX = -((totalSlots - 1) * step) * 0.5;
    const hasBreakBar = this.isBoss && this.breakMax > 0;
    const hasEscapeBadge = !this.isBoss && this.escapeTurnsLeft >= 1 && this.escapeTurnsLeft <= 3;
    const rowY = hasEscapeBadge
      ? barTopY + barH + (hasBreakBar ? 16 : 8)
      : barTopY - 8.5;

    let slotIdx = 0;
    if (showCrown) {
      const cx = startX;
      g.poly([
        cx - 4.2, rowY + 2.6,
        cx - 4.6, rowY - 2.2,
        cx - 1.8, rowY - 0.2,
        cx, rowY - 3.6,
        cx + 1.8, rowY - 0.2,
        cx + 4.6, rowY - 2.2,
        cx + 4.2, rowY + 2.6,
      ])
        .fill({ color: 0xfacc15 })
        .stroke({ color: 0x1c1206, width: 1.3, join: 'round' });
      slotIdx += 1;
    }

    for (let i = 0; i < count; i++) {
      const affix = this.affixes[i]!;
      const palette = ELITE_AFFIX_PIP_COLORS[affix];
      const px = startX + slotIdx * step;
      slotIdx += 1;

      const pipAlpha = affix === 'aegis_shield' && !this.divineShield ? 0.42 : 0.98;
      g.circle(px, rowY, 4.9).fill({ color: 0x090714, alpha: 0.88 });

      switch (affix) {
        case 'iron_hide': {
          // 🪨 玄铁硬甲：银灰六角重甲盾片
          g.poly([
            px, rowY - 3.9,
            px + 3.5, rowY - 1.9,
            px + 3.5, rowY + 1.9,
            px, rowY + 3.9,
            px - 3.5, rowY + 1.9,
            px - 3.5, rowY - 1.9,
          ])
            .fill({ color: palette.fill, alpha: pipAlpha })
            .stroke({ color: palette.stroke, width: 1.2, join: 'round' });
          g.moveTo(px - 2.1, rowY - 1.5)
            .lineTo(px, rowY - 2.7)
            .lineTo(px + 2.1, rowY - 1.5)
            .stroke({ color: 0xffffff, width: 1, alpha: 0.85 });
          break;
        }
        case 'warded': {
          // 🔰 元素结界：青蓝菱形免控结界核
          g.poly([px, rowY - 4.1, px + 4.1, rowY, px, rowY + 4.1, px - 4.1, rowY])
            .fill({ color: palette.fill, alpha: pipAlpha })
            .stroke({ color: palette.stroke, width: 1.2 });
          g.circle(px, rowY, 1.4).fill({ color: 0xe0f2fe, alpha: pipAlpha });
          break;
        }
        case 'phalanx': {
          // 🏛️ 统御方阵：黄金方阵骑士纹章盾
          g.poly([
            px - 3.4, rowY - 3.4,
            px + 3.4, rowY - 3.4,
            px + 3.2, rowY + 0.6,
            px, rowY + 4.1,
            px - 3.2, rowY + 0.6,
          ])
            .fill({ color: palette.fill, alpha: pipAlpha })
            .stroke({ color: palette.stroke, width: 1.2, join: 'round' });
          g.moveTo(px - 1.8, rowY - 0.6)
            .lineTo(px, rowY - 2.0)
            .lineTo(px + 1.8, rowY - 0.6)
            .stroke({ color: 0xfef9c3, width: 1.1 });
          break;
        }
        case 'mana_drain': {
          // 🌀 噬魔触须：紫罗兰噬魔旋涡核
          g.circle(px, rowY, 3.6)
            .fill({ color: palette.fill, alpha: pipAlpha })
            .stroke({ color: palette.stroke, width: 1.2 });
          g.circle(px, rowY, 1.5).fill({ color: 0xf3e8ff, alpha: pipAlpha });
          break;
        }
        case 'aegis_shield': {
          // 🛡️ 秘法圣盾：圣金八角星钻
          g.poly([px, rowY - 4.1, px + 3.6, rowY, px, rowY + 4.1, px - 3.6, rowY])
            .fill({ color: palette.fill, alpha: pipAlpha })
            .stroke({ color: palette.stroke, width: 1.2 });
          break;
        }
        case 'berserk': {
          // 🔥 血怒狂暴：赤焰尖牙三角
          g.poly([px, rowY - 4.2, px + 3.7, rowY + 3.1, px, rowY + 1.7, px - 3.7, rowY + 3.1])
            .fill({ color: palette.fill, alpha: pipAlpha })
            .stroke({ color: palette.stroke, width: 1.1, join: 'round' });
          break;
        }
        case 'split_brood': {
          // ♻️ 魔胎分裂：翡翠双生胞核
          g.circle(px - 1.5, rowY - 0.6, 2.2)
            .fill({ color: palette.fill, alpha: pipAlpha })
            .stroke({ color: palette.stroke, width: 1 });
          g.circle(px + 1.6, rowY + 0.8, 2.2)
            .fill({ color: 0xa7f3d0, alpha: pipAlpha })
            .stroke({ color: palette.stroke, width: 1 });
          break;
        }
        case 'vampiric': {
          // 🩸 噬魂汲取：猩红血滴菱坠
          g.poly([px, rowY - 4.0, px + 3.1, rowY + 0.6, px, rowY + 3.8, px - 3.1, rowY + 0.6])
            .fill({ color: palette.fill, alpha: pipAlpha })
            .stroke({ color: palette.stroke, width: 1.1, join: 'round' });
          break;
        }
      }
    }
  }
}

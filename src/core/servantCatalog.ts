import type {
  ArcaneEventChoice,
  CommandCardType,
  CraftEssenceId,
  EliteAffixId,
  MonsterKind,
  OwnedServantState,
  ServantClass,
  ServantId,
  SummonBannerId,
} from './contracts';

// ============================================================================
// 6 位星界英灵 (Saint Graphs) + 6 张概念礼装 (Craft Essences) + 3 大 FGO 召唤卡池
// ============================================================================

export interface ServantMetaDef {
  id: ServantId;
  name: string;
  title: string;
  servantClass: ServantClass;
  classLabel: string;
  classIcon: string;
  rarity: 4 | 5;
  cardType: CommandCardType;
  cardLabel: string;
  portraitPath: string;
  themeColorHex: string;
  summonQuote: string;
  passive0Name: string;
  passive0Desc: string;
  passive1Name: string; // 灵基再临 1破解锁
  passive1Desc: string;
  passive3Name: string; // 灵基再临 3破觉醒
  passive3Desc: string;
  npTrueName: string;
  npRuby: string;
  npSummary: string;
  npOverchargeDesc: string;
  npBaseMultiplier: [number, number, number, number, number]; // NP Lv.1 -> Lv.5
  atkPerLevel: number;
  hpPerLevel: number;
  ascensionAtkStep: number;
  ascensionHpStep: number;
}

export const SERVANT_CLASS_META: Record<
  ServantClass,
  { label: string; icon: string; badgeBg: string; counterHint: string }
> = {
  saber: {
    label: '剑阶 Saber',
    icon: '🗡️',
    badgeBg: 'from-[#2563eb] to-[#1e3a8a]',
    counterHint: '克制枪阶 (1.35×) · 被弓阶克制',
  },
  archer: {
    label: '弓阶 Archer',
    icon: '🏹',
    badgeBg: 'from-[#dc2626] to-[#7f1d1d]',
    counterHint: '克制剑阶 (1.35×) · 被枪阶克制',
  },
  lancer: {
    label: '枪阶 Lancer',
    icon: '🔱',
    badgeBg: 'from-[#0891b2] to-[#164e63]',
    counterHint: '克制弓阶 (1.35×) · 被剑阶克制',
  },
  caster: {
    label: '术阶 Caster',
    icon: '🔮',
    badgeBg: 'from-[#7c3aed] to-[#4c1d95]',
    counterHint: '克制杀阶 (1.35×) · 高速NP回转',
  },
  assassin: {
    label: '杀阶 Assassin',
    icon: '🌙',
    badgeBg: 'from-[#4f46e5] to-[#1e1b4b]',
    counterHint: '克制术阶 (1.35×) · 暴击元素特攻',
  },
  ruler: {
    label: '裁定 Ruler',
    icon: '⚖️',
    badgeBg: 'from-[#d97706] to-[#78350f]',
    counterHint: '全职阶受击减伤 18% · 圣旗控场',
  },
};

export const MONSTER_CLASS_MAP: Record<MonsterKind, ServantClass> = {
  slime: 'lancer',
  archer: 'archer',
  orc_shield: 'saber',
  necromancer: 'caster',
  shaman: 'caster',
  fire_bat: 'assassin',
  frost_witch: 'caster',
  mimic_chest: 'assassin',
  gargoyle: 'lancer',
  void_assassin: 'assassin',
  boss_minotaur: 'saber',
  boss_dragon: 'lancer',
  boss_lich: 'caster',
  boss_golem: 'archer',
  boss_pharaoh: 'archer',
};

export function computeClassAffinityMultiplier(
  servantClass: ServantClass | null | undefined,
  monsterKind: MonsterKind,
): number {
  if (!servantClass) return 1.0;
  const targetClass = MONSTER_CLASS_MAP[monsterKind];
  if (servantClass === 'saber' && targetClass === 'lancer') return 1.35;
  if (servantClass === 'lancer' && targetClass === 'archer') return 1.35;
  if (servantClass === 'archer' && targetClass === 'saber') return 1.35;
  if (servantClass === 'caster' && targetClass === 'assassin') return 1.35;
  if (servantClass === 'assassin' && targetClass === 'caster') return 1.35;
  if (servantClass === 'ruler') return 1.1;

  if (servantClass === 'saber' && targetClass === 'archer') return 0.88;
  if (servantClass === 'lancer' && targetClass === 'saber') return 0.88;
  if (servantClass === 'archer' && targetClass === 'lancer') return 0.88;
  return 1.0;
}

export const ALL_SERVANT_IDS: readonly ServantId[] = [
  'ruler_jeanne',
  'saber_auroria',
  'archer_gilgamesh',
  'caster_chronos',
  'lancer_valkyrie',
  'assassin_kage',
];

export const SERVANT_META: Record<ServantId, ServantMetaDef> = {
  ruler_jeanne: {
    id: 'ruler_jeanne',
    name: '贞德·天秤圣女',
    title: '星穹圣裁官',
    servantClass: 'ruler',
    classLabel: '裁定 Ruler',
    classIcon: '⚖️',
    rarity: 4,
    cardType: 'arts',
    cardLabel: '🔵 Arts 蓝卡共鸣',
    portraitPath: '/assets/cards/servant_ruler_jeanne.jpg',
    themeColorHex: '#fbbf24',
    summonQuote: '圣旗所指之处，星穹壁垒永不陷落！',
    passive0Name: '神明裁决',
    passive0Desc: '全伤害减免 18% · 蓝卡冰/光球充能 +35%',
    passive1Name: '圣女旗帜',
    passive1Desc: '冰冻概率 +12% · 祭坛献祭代价减半',
    passive3Name: '启示圣辉',
    passive3Desc: '开局获得 18% 最大生命圣盾 · 每回合 +6% NP',
    npTrueName: '吾神在此·星穹圣壁',
    npRuby: 'Luminosite Eternelle',
    npSummary: '全场强制冰封2回合 + 套40%生命巨盾 + 净化寒霜并轰出圣光裁决',
    npOverchargeDesc: 'OC 200%：全场附加3回合 +30% 神圣易伤 & 立即回复25%生命',
    npBaseMultiplier: [4.5, 5.6, 6.4, 7.0, 7.8],
    atkPerLevel: 6,
    hpPerLevel: 68,
    ascensionAtkStep: 38,
    ascensionHpStep: 420,
  },
  saber_auroria: {
    id: 'saber_auroria',
    name: '奥萝娅·圣剑煌骑',
    title: '誓约煌星王',
    servantClass: 'saber',
    classLabel: '剑阶 Saber',
    classIcon: '🗡️',
    rarity: 5,
    cardType: 'buster',
    cardLabel: '🔴 Buster 红卡强攻',
    portraitPath: '/assets/cards/servant_saber_auroria.jpg',
    themeColorHex: '#38bdf8',
    summonQuote: '试问——汝便是缔结星剑契约的御主吗？',
    passive0Name: '赤龙炉心',
    passive0Desc: '红卡火/陨星/钻头伤害 +22%',
    passive1Name: '破城星光',
    passive1Desc: '无视正面铁盾与石像鬼石化 50% 减伤',
    passive3Name: '阿瓦隆剑鞘',
    passive3Desc: '开局 NP +30% · 关底首领伤害 +20%',
    npTrueName: '誓约胜利·破界星剑',
    npRuby: 'Excalibur Astralis',
    npSummary: '黄金星柱纵贯全屏，粉碎全场铁盾/石化/圣盾并造成毁灭级光炮伤害',
    npOverchargeDesc: 'OC 200%：释放后立即回充 40% NP & 本回合全弹攻击 +35%',
    npBaseMultiplier: [6.8, 8.4, 9.4, 10.2, 11.2],
    atkPerLevel: 9,
    hpPerLevel: 76,
    ascensionAtkStep: 58,
    ascensionHpStep: 480,
  },
  archer_gilgamesh: {
    id: 'archer_gilgamesh',
    name: '吉尔伽·星穹神王',
    title: '万象天律王',
    servantClass: 'archer',
    classLabel: '弓阶 Archer',
    classIcon: '🏹',
    rarity: 5,
    cardType: 'buster',
    cardLabel: '🔴 Buster 红卡强攻',
    portraitPath: '/assets/cards/servant_archer_gilgamesh.jpg',
    themeColorHex: '#f59e0b',
    summonQuote: '仰望吧，万千星门皆为本王宝库之锋芒！',
    passive0Name: '黄金律·星',
    passive0Desc: '金币掉落 +30% · 全魔球伤害 +15%',
    passive1Name: '王之财宝',
    passive1Desc: '开局额外装填 +1 穿透钻头球 & +1 追踪狙击球',
    passive3Name: '天地乖离',
    passive3Desc: '对精英怪与 2×2 巨型首领伤害提升 +32%',
    npTrueName: '王律神剑·万象齐射',
    npRuby: 'Gate of Astral Babylon',
    npSummary: '开启黄金空间门轰击全场，并立即向场内齐射 8 颗破盾王律神剑弹珠',
    npOverchargeDesc: 'OC 200%：追加齐射 4 颗必暴弑神穿云箭 & 召唤1扇秘术倍增门',
    npBaseMultiplier: [5.4, 6.8, 7.6, 8.3, 9.2],
    atkPerLevel: 10,
    hpPerLevel: 68,
    ascensionAtkStep: 64,
    ascensionHpStep: 440,
  },
  caster_chronos: {
    id: 'caster_chronos',
    name: '克洛诺娅·时之魔女',
    title: '永世星晷大魔导',
    servantClass: 'caster',
    classLabel: '术阶 Caster',
    classIcon: '🔮',
    rarity: 5,
    cardType: 'arts',
    cardLabel: '🔵 Arts 蓝卡共鸣',
    portraitPath: '/assets/cards/servant_caster_chronos.jpg',
    themeColorHex: '#a855f7',
    summonQuote: '拨转星辰沙漏，命运的轨迹由我改写。',
    passive0Name: '高速神言',
    passive0Desc: '全队 NP 充能效率 +40% · 冰封新星充能 +25%',
    passive1Name: '星梦加护',
    passive1Desc: '每回合结束自动恢复 +10% NP 与 4% 生命',
    passive3Name: '幻术结界',
    passive3Desc: '开局自带 1 次幻术无敌（完全抵消一次敌方攻击）',
    npTrueName: '永世星晷·理想花庭',
    npRuby: 'Garden of Chronos',
    npSummary: '回复30%生命、满充冰封新星，并展开3回合星庭（暴击+35%·连发+3球）',
    npOverchargeDesc: 'OC 200%：星庭延长至4回合 & 额外赋予 2 次幻术无敌免伤',
    npBaseMultiplier: [3.6, 4.5, 5.2, 5.8, 6.5],
    atkPerLevel: 8,
    hpPerLevel: 82,
    ascensionAtkStep: 48,
    ascensionHpStep: 540,
  },
  lancer_valkyrie: {
    id: 'lancer_valkyrie',
    name: '斯卡哈·赤雷战姬',
    title: '影之国贯星枪',
    servantClass: 'lancer',
    classLabel: '枪阶 Lancer',
    classIcon: '🔱',
    rarity: 4,
    cardType: 'quick',
    cardLabel: '🟢 Quick 绿卡暴击',
    portraitPath: '/assets/cards/servant_lancer_valkyrie.jpg',
    themeColorHex: '#fb7185',
    summonQuote: '影境魔枪已饥渴难耐，一击贯穿神魔心脏！',
    passive0Name: '魔境智慧',
    passive0Desc: '绿卡闪电/狙击打星暴击 +15% · 首领伤 +24%',
    passive1Name: '弑神魔枪',
    passive1Desc: '暴击倍率从 200% 提升至 235%',
    passive3Name: '影界贯杀',
    passive3Desc: '击杀精英或首领立即回充 +35% NP',
    npTrueName: '穿刺死棘·赤雷贯星枪',
    npRuby: 'Gae Bolg Alternative',
    npSummary: '锁定最高血量强敌轰出必暴死棘神枪（无视护盾）并溅射麻痹冻结周围敌军',
    npOverchargeDesc: 'OC 200%：赋予全场首领/精英3回合 +35% 死棘破甲易伤',
    npBaseMultiplier: [10.5, 13.0, 14.8, 16.0, 17.8],
    atkPerLevel: 8,
    hpPerLevel: 62,
    ascensionAtkStep: 52,
    ascensionHpStep: 390,
  },
  assassin_kage: {
    id: 'assassin_kage',
    name: '胧月·月影剑圣',
    title: '绯樱残月斩',
    servantClass: 'assassin',
    classLabel: '杀阶 Assassin',
    classIcon: '🌙',
    rarity: 4,
    cardType: 'quick',
    cardLabel: '🟢 Quick 绿卡暴击',
    portraitPath: '/assets/cards/servant_assassin_kage.jpg',
    themeColorHex: '#2dd4bf',
    summonQuote: '月下樱散之时，敌阵后排已无生机。',
    passive0Name: '气息遮断',
    passive0Desc: '元素连携反应伤害 +32% · 绿卡连击打星暴击',
    passive1Name: '缩地残影',
    passive1Desc: '墙体反弹增伤 +18% · 对满血敌人首击必暴击',
    passive3Name: '月下汲魂',
    passive3Desc: '每达成 20 连击回复 3% 生命并 +8% NP',
    npTrueName: '秘剑·胧月千重樱斩',
    npRuby: 'Oborozuki Senbonzakura',
    npSummary: '疾风瞬斩全屏（对远程射手/女巫/萨满 1.5× 特攻）并瞬间引爆全场灼烧扩散',
    npOverchargeDesc: 'OC 200%：立即在场内追加发射 5 颗分裂子母球横扫战场',
    npBaseMultiplier: [5.8, 7.2, 8.2, 8.8, 9.8],
    atkPerLevel: 8,
    hpPerLevel: 58,
    ascensionAtkStep: 50,
    ascensionHpStep: 370,
  },
};

// ============================================================================
// 6 张概念礼装 (Craft Essences · 支持 MLB 满破 Lv.1 -> Lv.5)
// ============================================================================

export interface CraftEssenceMetaDef {
  id: CraftEssenceId;
  name: string;
  rarity: 3 | 4 | 5;
  artPath: string;
  shortChip: (limitBreak: number) => string;
  detailDesc: (limitBreak: number) => string;
  startingNpAdd: (limitBreak: number) => number;
  npDamageAdd: (limitBreak: number) => number;
  critRateAdd: (limitBreak: number) => number;
  reactionDamageAdd: (limitBreak: number) => number;
  turnNpRegen: (limitBreak: number) => number;
  damageReductionAdd: (limitBreak: number) => number;
  extraNormalBalls: (limitBreak: number) => number;
  atkPerLevel: number;
  hpPerLevel: number;
}

export const ALL_CRAFT_ESSENCE_IDS: readonly CraftEssenceId[] = [
  'ce_kaleidoscope',
  'ce_black_grail',
  'ce_moon_victor',
  'ce_prisma_cosmos',
  'ce_steel_training',
  'ce_dragon_meridian',
];

export const CRAFT_ESSENCE_META: Record<CraftEssenceId, CraftEssenceMetaDef> = {
  ce_kaleidoscope: {
    id: 'ce_kaleidoscope',
    name: '万华星盘',
    rarity: 5,
    artPath: '/assets/cards/ce_kaleidoscope.jpg',
    shortChip: (lb) => (lb >= 5 ? '★满破 开局NP+100%' : `开局NP +${70 + lb * 5}%`),
    detailDesc: (lb) =>
      lb >= 5
        ? '【最大解放】进场即满 100% NP，第1回合即可解放英灵宝具！'
        : `战斗开始时赋予英灵 +${70 + lb * 5}% NP 充能（满破直升 100%）。`,
    startingNpAdd: (lb) => (lb >= 5 ? 100 : 70 + lb * 5),
    npDamageAdd: () => 0,
    critRateAdd: () => 0,
    reactionDamageAdd: () => 0,
    turnNpRegen: () => 0,
    damageReductionAdd: () => 0,
    extraNormalBalls: () => 0,
    atkPerLevel: 6,
    hpPerLevel: 40,
  },
  ce_black_grail: {
    id: 'ce_black_grail',
    name: '黑渊圣杯',
    rarity: 5,
    artPath: '/assets/cards/ce_black_grail.jpg',
    shortChip: (lb) => (lb >= 5 ? '★满破 宝具伤+80%' : `宝具伤害 +${50 + lb * 6}%`),
    detailDesc: (lb) =>
      lb >= 5
        ? '【最大解放】英灵宝具伤害提升 +80%，全弹伤害额外 +12%！'
        : `英灵宝具伤害大幅提升 +${50 + lb * 6}%（满破达 +80%）。`,
    startingNpAdd: () => 0,
    npDamageAdd: (lb) => (lb >= 5 ? 0.8 : 0.5 + lb * 0.06),
    critRateAdd: () => 0,
    reactionDamageAdd: () => 0,
    turnNpRegen: () => 0,
    damageReductionAdd: () => 0,
    extraNormalBalls: () => 0,
    atkPerLevel: 9,
    hpPerLevel: 20,
  },
  ce_moon_victor: {
    id: 'ce_moon_victor',
    name: '月下咏叹',
    rarity: 4,
    artPath: '/assets/cards/ce_moon_victor.jpg',
    shortChip: (lb) =>
      lb >= 5 ? '★满破 暴击+18%·反应+40%' : `暴击+${10 + lb * 2}%·反应+${20 + lb * 4}%`,
    detailDesc: (lb) =>
      `暴击率提升 +${lb >= 5 ? 18 : 10 + lb * 2}%，且融化/超导/扩散元素反应伤害提升 +${lb >= 5 ? 40 : 20 + lb * 4}%。`,
    startingNpAdd: () => 0,
    npDamageAdd: () => 0,
    critRateAdd: (lb) => (lb >= 5 ? 0.18 : 0.1 + lb * 0.02),
    reactionDamageAdd: (lb) => (lb >= 5 ? 0.4 : 0.2 + lb * 0.04),
    turnNpRegen: () => 0,
    damageReductionAdd: () => 0,
    extraNormalBalls: () => 0,
    atkPerLevel: 6,
    hpPerLevel: 35,
  },
  ce_prisma_cosmos: {
    id: 'ce_prisma_cosmos',
    name: '星宙棱镜',
    rarity: 4,
    artPath: '/assets/cards/ce_prisma_cosmos.jpg',
    shortChip: (lb) => (lb >= 5 ? '★满破 每回NP+18%' : `每回合 NP +${10 + lb * 2}%`),
    detailDesc: (lb) =>
      `每回合自动充能 +${lb >= 5 ? 18 : 10 + lb * 2}% NP，长线鏖战与无尽魔塔连发宝具核心礼装。`,
    startingNpAdd: () => 0,
    npDamageAdd: () => 0,
    critRateAdd: () => 0,
    reactionDamageAdd: () => 0,
    turnNpRegen: (lb) => (lb >= 5 ? 18 : 10 + lb * 2),
    damageReductionAdd: () => 0,
    extraNormalBalls: () => 0,
    atkPerLevel: 4,
    hpPerLevel: 55,
  },
  ce_steel_training: {
    id: 'ce_steel_training',
    name: '钢之锻炼',
    rarity: 3,
    artPath: '/assets/cards/ce_steel_training.jpg',
    shortChip: (lb) => (lb >= 5 ? '★满破 减伤22%' : `受到伤害 -${12 + lb * 2}%`),
    detailDesc: (lb) =>
      `法师受到的所有远程与破防伤害降低 ${lb >= 5 ? 22 : 12 + lb * 2}%。`,
    startingNpAdd: () => 0,
    npDamageAdd: () => 0,
    critRateAdd: () => 0,
    reactionDamageAdd: () => 0,
    turnNpRegen: () => 0,
    damageReductionAdd: (lb) => (lb >= 5 ? 0.22 : 0.12 + lb * 0.02),
    extraNormalBalls: () => 0,
    atkPerLevel: 2,
    hpPerLevel: 50,
  },
  ce_dragon_meridian: {
    id: 'ce_dragon_meridian',
    name: '龙脉灵核',
    rarity: 3,
    artPath: '/assets/cards/ce_dragon_meridian.jpg',
    shortChip: (lb) =>
      lb >= 5 ? '★满破 开局NP+55%·+1球' : `开局 NP +${30 + lb * 5}%`,
    detailDesc: (lb) =>
      lb >= 5
        ? '【最大解放】开局赋予 +55% NP 且额外 +1 颗初始魔球！'
        : `战斗开始时赋予英灵 +${30 + lb * 5}% NP（满破额外 +1 初始魔球）。`,
    startingNpAdd: (lb) => (lb >= 5 ? 55 : 30 + lb * 5),
    npDamageAdd: () => 0,
    critRateAdd: () => 0,
    reactionDamageAdd: () => 0,
    turnNpRegen: () => 0,
    damageReductionAdd: () => 0,
    extraNormalBalls: (lb) => (lb >= 5 ? 1 : 0),
    atkPerLevel: 3,
    hpPerLevel: 35,
  },
};

export function computeServantBonusStats(servant?: OwnedServantState | null): {
  atk: number;
  hp: number;
} {
  if (!servant) return { atk: 0, hp: 0 };
  // 严守初始存档零膨胀法则：Lv.1 且 0破时提供 +0/+0 面板，升级或灵基再临后飞跃成长！
  const meta = SERVANT_META[servant.id];
  if (!meta) return { atk: 0, hp: 0 };
  const lvSteps = Math.max(0, servant.level - 1);
  const ascSteps = Math.max(0, servant.ascension);
  return {
    atk: lvSteps * meta.atkPerLevel + ascSteps * meta.ascensionAtkStep,
    hp: lvSteps * meta.hpPerLevel + ascSteps * meta.ascensionHpStep,
  };
}

// ============================================================================
// 3 大 FGO 推荐召唤卡池 (Banners)
// ============================================================================

export interface SummonBannerDef {
  id: SummonBannerId;
  title: string;
  subtitle: string;
  featuredSsr: ServantId[];
  featuredSr: ServantId[];
  featuredCe: CraftEssenceId;
  bannerArtPath: string;
  accentGradient: string;
}

export const SUMMON_BANNERS: readonly SummonBannerDef[] = [
  {
    id: 'banner_knights',
    title: '誓约煌星 · 圣剑与神王推荐召唤',
    subtitle: '★5 奥萝娅 / ★5 吉尔伽 / ★4 斯卡哈 概率大幅UP!',
    featuredSsr: ['saber_auroria', 'archer_gilgamesh'],
    featuredSr: ['lancer_valkyrie'],
    featuredCe: 'ce_kaleidoscope',
    bannerArtPath: '/assets/cards/servant_saber_auroria.jpg',
    accentGradient: 'from-[#1d4ed8] via-[#2563eb] to-[#d97706]',
  },
  {
    id: 'banner_mystics',
    title: '星晷幻夜 · 时之魔女推荐召唤',
    subtitle: '★5 克洛诺娅 / ★4 胧月 / ★5 黑渊圣杯 概率UP!',
    featuredSsr: ['caster_chronos'],
    featuredSr: ['assassin_kage', 'ruler_jeanne'],
    featuredCe: 'ce_black_grail',
    bannerArtPath: '/assets/cards/servant_caster_chronos.jpg',
    accentGradient: 'from-[#581c87] via-[#7e22ce] to-[#0ea5e9]',
  },
  {
    id: 'banner_standard',
    title: '迦勒底星轨 · 万象圣遗物常驻召唤',
    subtitle: '全英灵与满破万华星盘常驻 · 60抽必得★5英灵!',
    featuredSsr: ['archer_gilgamesh', 'saber_auroria', 'caster_chronos'],
    featuredSr: ['ruler_jeanne', 'lancer_valkyrie', 'assassin_kage'],
    featuredCe: 'ce_kaleidoscope',
    bannerArtPath: '/assets/cards/servant_archer_gilgamesh.jpg',
    accentGradient: 'from-[#92400e] via-[#d97706] to-[#4f46e5]',
  },
];

// ============================================================================
// 4 大星蚀精英怪词缀 & 4 座局内奇遇祭坛事件池
// ============================================================================

export const ELITE_AFFIX_META: Record<
  EliteAffixId,
  { name: string; icon: string; chip: string; counterTip: string; colorHex: string }
> = {
  aegis_shield: {
    name: '圣盾',
    icon: '🛡️',
    chip: '抵消首次非宝具伤害',
    counterTip: '用连发多球先行破膜，或解放剑阶宝具直接粉碎全场圣盾',
    colorHex: '#facc15',
  },
  berserk: {
    name: '狂暴',
    icon: '🔥',
    chip: '半血加攻35%·行军加速',
    counterTip: '利用冰封寒球/贞德宝具控住集火秒杀，切勿留半血残怪',
    colorHex: '#ef4444',
  },
  split_brood: {
    name: '分裂',
    icon: '♻️',
    chip: '亡语分裂2只小史莱姆',
    counterTip: '闪电链、爆裂火球或烈焰扩散可瞬间清扫分裂幼体',
    colorHex: '#34d399',
  },
  vampiric: {
    name: '汲取',
    icon: '🩸',
    chip: '未受击行军/命中回血',
    counterTip: '保持每回合溅射或灼烧挂伤压制回血，优先远程点杀',
    colorHex: '#e11d48',
  },
};

export interface ArcaneEventTemplate {
  eventId: string;
  title: string;
  subtitle: string;
  choices: [ArcaneEventChoice, ArcaneEventChoice, ArcaneEventChoice];
}

export const ARCANE_EVENT_POOL: readonly ArcaneEventTemplate[] = [
  {
    eventId: 'altar_blood_grail',
    title: '鲜血圣杯祭坛',
    subtitle: '古老圣杯渴求魔力献祭，换取禁忌星界神威',
    choices: [
      {
        id: 'blood_power',
        title: '血契神威',
        costChip: '献祭22%当前血',
        rewardChip: '全弹伤害+38%·暴击+12%',
        icon: '🩸',
        variant: 'crimson',
      },
      {
        id: 'blood_awaken_ball',
        title: '禁忌圣球',
        costChip: '献祭18%当前血',
        rewardChip: '随机获得1颗神话合体球',
        icon: '🌟',
        variant: 'gold',
      },
      {
        id: 'blood_purify',
        title: '净化圣泉',
        costChip: '稳健无代价',
        rewardChip: '恢复25%生命 & +35% NP',
        icon: '💚',
        variant: 'green',
      },
    ],
  },
  {
    eventId: 'altar_star_anvil',
    title: '星界炼金铁砧',
    subtitle: '矮人星匠留下的符文铁砧，可重铸弹仓与机关',
    choices: [
      {
        id: 'anvil_transmute',
        title: '元素重铸',
        costChip: '转化2颗普通球',
        rewardChip: '变为闪电球+爆裂火球',
        icon: '⚒️',
        variant: 'gold',
      },
      {
        id: 'anvil_gates',
        title: '倍增矩阵',
        costChip: '无代价布阵',
        rewardChip: '场中铺设2扇×2倍增门',
        icon: '🌀',
        variant: 'purple',
      },
      {
        id: 'anvil_ricochet',
        title: '锋刃淬火',
        costChip: '稳健无代价',
        rewardChip: '墙反伤+24%·护盾+20%',
        icon: '🛡️',
        variant: 'green',
      },
    ],
  },
  {
    eventId: 'altar_chaldea_leyline',
    title: '星脉灵子神龛',
    subtitle: '奔涌的龙脉灵子正与你的契约英灵产生强烈共鸣',
    choices: [
      {
        id: 'leyline_overcharge',
        title: '灵基过载',
        costChip: '消耗50%新星能',
        rewardChip: '英灵NP直升 200% OC!',
        icon: '⚡',
        variant: 'gold',
      },
      {
        id: 'leyline_command_seal',
        title: '令咒刻印',
        costChip: '无代价恩赐',
        rewardChip: '令咒回满3划 & NP+50%',
        icon: '🔮',
        variant: 'purple',
      },
      {
        id: 'leyline_relic_gift',
        title: '星界馈赠',
        costChip: '稳健收集',
        rewardChip: '立得 +25💎 & +2🔮晶石',
        icon: '💎',
        variant: 'green',
      },
    ],
  },
  {
    eventId: 'altar_fortune_gamble',
    title: '黄金秘宝赌局',
    subtitle: '贪婪宝箱之王的试炼：富贵险中求，或见好就收',
    choices: [
      {
        id: 'gamble_mimics',
        title: '秘宝狂潮',
        costChip: '召唤2只宝箱怪',
        rewardChip: '金币掉落+50%·额外+2球',
        icon: '💰',
        variant: 'gold',
      },
      {
        id: 'gamble_kegs',
        title: '爆破狂欢',
        costChip: '铺设3桶火药',
        rewardChip: '元素反应伤害 +45%',
        icon: '💣',
        variant: 'crimson',
      },
      {
        id: 'gamble_safe',
        title: '稳妥行军',
        costChip: '稳健无代价',
        rewardChip: '恢复20%血 & 新星满100%',
        icon: '❄️',
        variant: 'green',
      },
    ],
  },
];

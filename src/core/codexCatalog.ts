import type {
  BallKind,
  BoardPropKind,
  ChapterModifierId,
  CodexCategoryId,
  ElementalReactionKind,
  EliteAffixId,
  GearSlotId,
  MonsterKind,
  PersistentSave,
} from './contracts';
import {
  ALL_PET_IDS,
  GEAR_META,
  MODIFIER_META,
  MONSTER_META,
  PET_META,
  SKILL_UPGRADES,
} from './catalog';
import {
  ALL_GEAR_SET_IDS,
  ALL_MAGE_IDS,
  ALL_RELIC_GEAR_IDS,
  ALL_RUN_RELIC_IDS,
  ARCANE_WORKSHOP_EVENTS,
  ELITE_AFFIX_META,
  GEAR_SET_META,
  MAGE_HERO_META,
  PET_EVOLUTION_META,
  RELIC_GEAR_META,
  RUN_RELIC_META,
  TALENT_BRANCH_META,
} from './mageArsenalCatalog';

// ============================================================================
// 《秘术弹珠法师》v4.0 全景万象百科图鉴 & 任意元素悬浮检视注册表
// 100% 原生魔法弹射世界观 · 严守零文字墙铁律：
// 所有词条均由【A + B ➔ C 公式卡 + 数值胶囊 + 威胁/反制横幅】结构化呈现
// ============================================================================

export const CODEX_DISCOVERY_GEM_REWARD = 10;

export interface CodexFormulaBlock {
  leftIcon: string;
  leftLabel: string;
  rightIcon: string;
  rightLabel: string;
  resultIcon: string;
  resultLabel: string;
}

export interface CodexStatChip {
  label: string;
  value: string;
  tone?: 'gold' | 'cyan' | 'emerald' | 'rose' | 'purple';
}

export interface CodexEntryDef {
  id: string;
  category: CodexCategoryId;
  title: string;
  subtitle: string;
  rarityTier: 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';
  icon: string;
  artPath?: string;
  artAspect?: 'square' | 'portrait';
  tags: string[];
  formula?: CodexFormulaBlock;
  statChips: CodexStatChip[];
  threatBanner?: string;
  counterBanner: string;
  defaultUnlocked?: boolean;
}

export const CODEX_CATEGORIES: ReadonlyArray<{
  id: CodexCategoryId;
  label: string;
  shortLabel: string;
  icon: string;
}> = [
  { id: 'rules', label: '实战法则', shortLabel: '法则', icon: '📜' },
  { id: 'balls', label: '魔球配方', shortLabel: '魔球', icon: '🔮' },
  { id: 'reactions', label: '元素反应', shortLabel: '反应', icon: '⚗️' },
  { id: 'bestiary', label: '魔物首领', shortLabel: '魔物', icon: '👹' },
  { id: 'mechanics', label: '机关词缀', shortLabel: '机关', icon: '🔀' },
  { id: 'roguelike', label: '技能遗物', shortLabel: '技能', icon: '✨' },
  { id: 'arsenal', label: '法师神装', shortLabel: '法师', icon: '🧙' },
];

// ============================================================================
// 15 种魔球全景视觉元数据（供百科、战斗实时弹仓抽屉、快速检视共用）
// ============================================================================

export interface BallVisualMetaDef {
  kind: BallKind;
  name: string;
  icon: string;
  colorHex: string;
  chip: string;
  schoolBadge: string;
  damageScaleLabel: string;
  mechanicChip: string;
  synergyTip: string;
  recipe?: [BallKind, BallKind];
}

export const ALL_BALL_KINDS: readonly BallKind[] = [
  'normal',
  'lightning',
  'fire',
  'ice',
  'laser_h',
  'laser_v',
  'split',
  'drill',
  'blackhole',
  'sniper',
  'blizzard',
  'meteor',
  'cross_laser',
  'god_lance',
  'supernova',
];

export const BALL_VISUAL_META: Record<BallKind, BallVisualMetaDef> = {
  normal: {
    kind: 'normal',
    name: '奥术魔球',
    icon: '🔮',
    colorHex: '#60a5fa',
    chip: '均衡基础弹射',
    schoolBadge: '✨ 基础奥术',
    damageScaleLabel: '100% 攻击',
    mechanicChip: '高频墙反 · 稳定积攒连击与魔力',
    synergyTip: '钻入后排走廊可反复弹射打出百连击，也可在弹珠工坊精炼剔除提纯弹仓',
  },
  lightning: {
    kind: 'lightning',
    name: '闪电魔球',
    icon: '⚡',
    colorHex: '#facc15',
    chip: '连锁弹跳3目标',
    schoolBadge: '⚡ 雷磁连锁',
    damageScaleLabel: '100% + 3链×50%',
    mechanicChip: '命中跳电 · 专清密集怪群',
    synergyTip: '命中冰冻敌人触发⚡超导碎甲；集齐⚡+❄️可觉醒合体【极寒雷暴】',
  },
  fire: {
    kind: 'fire',
    name: '爆裂火球',
    icon: '🔥',
    colorHex: '#fb923c',
    chip: '3×3爆炸+灼烧',
    schoolBadge: '🔥 劫火爆破',
    damageScaleLabel: '100% + 溅射65%',
    mechanicChip: '范围轰炸 · 附加2回合灼烧',
    synergyTip: '命中冰冻怪触发💥融化1.8×核爆！配🫧分裂或🌀黑洞可解锁双球觉醒',
  },
  ice: {
    kind: 'ice',
    name: '冰封寒球',
    icon: '❄️',
    colorHex: '#38bdf8',
    chip: '概率冻结停行动',
    schoolBadge: '❄️ 极寒控场',
    damageScaleLabel: '100% 攻击',
    mechanicChip: '首撞必冻 · 后续32%冰冻1回合',
    synergyTip: '冻结后接🔥打融化、接⚡打超导；凛冬霜语者与凛霜冰魂套可大幅提高冻结率',
  },
  laser_h: {
    kind: 'laser_h',
    name: '横扫激光',
    icon: '💠',
    colorHex: '#22d3ee',
    chip: '整排激光贯穿',
    schoolBadge: '💠 圣堂光束',
    damageScaleLabel: '100% + 整排65%',
    mechanicChip: '碰撞释放整行圣光 · 高效回魔力',
    synergyTip: '命中灼烧怪触发🌪️烈焰扩散；集齐💠+🔷可觉醒合体【圣十字光】',
  },
  laser_v: {
    kind: 'laser_v',
    name: '天罚光束',
    icon: '🔷',
    colorHex: '#818cf8',
    chip: '整列激光贯穿',
    schoolBadge: '🔷 圣堂光束',
    damageScaleLabel: '100% + 整列65%',
    mechanicChip: '直贯纵列后排射手与萨满',
    synergyTip: '雷霆圣裁官持盾期间激光伤害与削韧飙升；集齐💠+🔷觉醒【圣十字光】',
  },
  split: {
    kind: 'split',
    name: '分裂魔球',
    icon: '🫧',
    colorHex: '#34d399',
    chip: '撞怪分裂2子球',
    schoolBadge: '🫧 裂变弹幕',
    damageScaleLabel: '100% + 2子球×55%',
    mechanicChip: '首撞一分为三 · 极速叠连击破圣盾',
    synergyTip: '命中灼烧怪触发🌪️烈焰扩散；配合双生魔镜遗物与🔥火球觉醒【陨星子母】',
  },
  drill: {
    kind: 'drill',
    name: '破盾钻头',
    icon: '🔩',
    colorHex: '#cbd5e1',
    chip: '无视护盾贯穿列',
    schoolBadge: '🔩 破甲重钻',
    damageScaleLabel: '115% 破甲贯穿',
    mechanicChip: '无视持盾兽人铁盾与石像鬼石化甲',
    synergyTip: '正面强穿重甲防线高削韧；配🎯追踪狙击球可觉醒【弑神穿云】',
  },
  blackhole: {
    kind: 'blackhole',
    name: '引力黑洞',
    icon: '🌀',
    colorHex: '#c084fc',
    chip: '大范围引力聚爆',
    schoolBadge: '🌀 星穹引力',
    damageScaleLabel: '100% + 聚爆165%',
    mechanicChip: '首撞爆发大范围奇点聚爆与重度削韧',
    synergyTip: '星界占星师开局自带黑洞球；集齐🌀+🔥即可觉醒终极【坍缩新星】',
  },
  sniper: {
    kind: 'sniper',
    name: '追踪狙击',
    icon: '🎯',
    colorHex: '#f43f5e',
    chip: '撞墙自动锁后排',
    schoolBadge: '🎯 索敌暗刃',
    damageScaleLabel: '100% 锁头狙杀',
    mechanicChip: '碰墙自动拐向射手/女巫/萨满/首领',
    synergyTip: '无视走位盲区精准斩首高危后排；配🔩破盾钻头觉醒【弑神穿云】',
  },
  blizzard: {
    kind: 'blizzard',
    name: '极寒雷暴',
    icon: '🌨️',
    colorHex: '#7dd3fc',
    chip: '⚡+❄️ 4连跳群冻',
    schoolBadge: '🌟 觉醒合体',
    damageScaleLabel: '100% + 4链×65%',
    mechanicChip: '首撞必冻 + 4链45%群体冰封',
    synergyTip: '控场清杂一体成型，配合磁暴星环遗物可瞬间冻结整排精英怪群',
    recipe: ['lightning', 'ice'],
  },
  meteor: {
    kind: 'meteor',
    name: '陨星子母',
    icon: '☄️',
    colorHex: '#f97316',
    chip: '🔥+🫧 爆裂分火球',
    schoolBadge: '🌟 觉醒合体',
    damageScaleLabel: '100% + 溅射75% + 2子球×60%',
    mechanicChip: '3×3烈焰轰炸并分裂2颗爆炸迷你火球',
    synergyTip: '大面积挂灼烧并高频触发熔核劫火套地裂与融化核爆',
    recipe: ['fire', 'split'],
  },
  cross_laser: {
    kind: 'cross_laser',
    name: '圣十字光',
    icon: '💫',
    colorHex: '#fde047',
    chip: '💠+🔷 全屏十字光',
    schoolBadge: '🌟 觉醒合体',
    damageScaleLabel: '100% + 十字80%',
    mechanicChip: '每次碰撞同时轰出整排+整列十字圣光',
    synergyTip: '全屏十字扫荡+极速奥义回充，雷霆圣裁官★5可直接升格发射',
    recipe: ['laser_h', 'laser_v'],
  },
  god_lance: {
    kind: 'god_lance',
    name: '弑神穿云',
    icon: '🏹',
    colorHex: '#fb7185',
    chip: '🔩+🎯 首领220%破盾',
    schoolBadge: '🌟 觉醒合体',
    damageScaleLabel: '首领220% / 常规125%',
    mechanicChip: '无视一切正面铁盾，撞墙自动锁死首领贯杀',
    synergyTip: '2×2 巨型首领韧性条与重盾阵线的头号克星，星辉学徒★5末球自带',
    recipe: ['drill', 'sniper'],
  },
  supernova: {
    kind: 'supernova',
    name: '坍缩新星',
    icon: '🌞',
    colorHex: '#f59e0b',
    chip: '🌀+🔥 420%日冕核爆',
    schoolBadge: '🌟 觉醒合体',
    damageScaleLabel: '100% + 日冕420%',
    mechanicChip: '引力坍缩聚怪后引爆超大半径日冕灼烧核爆',
    synergyTip: '单发最高倍率觉醒神球，一击即可重创首领星辰韧性条！',
    recipe: ['blackhole', 'fire'],
  },
};

// ============================================================================
// 7 类棋盘战术互动机关 & 3 大元素连携反应词典
// ============================================================================

export const BOARD_PROP_META: Record<
  BoardPropKind,
  {
    name: string;
    icon: string;
    chip: string;
    mechanic: string;
    tip: string;
    formula?: CodexFormulaBlock;
  }
> = {
  prism_bumper: {
    name: '折射增伤棱镜',
    icon: '🔀',
    chip: '碰撞弹射·该球伤+22%',
    mechanic: '弹珠撞击棱镜折射变向，并永久提升该球本回合 22% 伤害',
    tip: '瞄准棱镜将弹珠折向敌阵侧后方，轻松触发 145%+ 背刺暴伤！',
  },
  powder_keg: {
    name: '炼金炸药桶',
    icon: '💣',
    chip: '1击引爆·3×3高伤削韧',
    mechanic: '任意弹珠触碰即刻引爆 3×3 范围高额火伤、附加灼烧并大幅削减首领韧性',
    tip: '优先击中怪群或首领身旁的炸药桶，可连环引爆抱弹火蝠瞬间清场！',
  },
  clone_gate: {
    name: '秘术倍增门',
    icon: '🌀',
    chip: '穿过即复制+1同种球',
    mechanic: '每颗未复制弹珠穿过光门时，当场分裂复制 +1 颗同属性魔球',
    tip: '让双球觉醒魔球穿过倍增门，弹幕火力与奥义充能瞬间翻倍！',
  },
  stone_pillar: {
    name: '远古符文石柱',
    icon: '🧱',
    chip: '3撞击碎·造弹射窄廊',
    mechanic: '阻挡弹珠构成高连击折射走廊，撞满 3 次碎裂爆出金币与奥义魔力',
    tip: '利用石柱与墙壁夹角卡住弹珠，单回合轻松打出狂暴连击！',
  },
  portal_in: {
    name: '空间虫洞入口',
    icon: '🌌',
    chip: '前排吸入·跃迁敌阵后排',
    mechanic: '与虫洞出口成对生成；弹珠射入前排入口将瞬间传送至后排天花板出口倾泻背刺',
    tip: '无需苦找墙缝！直接对准前排虫洞入口发射，全弹保送敌阵头顶打满背刺！',
    formula: {
      leftIcon: '🔮',
      leftLabel: '前排射入入口',
      rightIcon: '🌌',
      rightLabel: '跃迁顶壁出口',
      resultIcon: '🗡️',
      resultLabel: '绕后背刺清场',
    },
  },
  portal_out: {
    name: '空间虫洞出口',
    icon: '🪐',
    chip: '顶壁喷射·锁死后排走廊',
    mechanic: '悬停于怪物后排天花板下方，将跃迁而出的弹珠斜向喷射卡入顶墙走廊',
    tip: '配合S级幻影神行战靴或暗影背刺刃遗物，出洞弹珠伤害与暴击率再度飙升！',
    formula: {
      leftIcon: '🌌',
      leftLabel: '入口吸入弹幕',
      rightIcon: '🪐',
      rightLabel: '顶壁斜向喷射',
      resultIcon: '💥',
      resultLabel: '卡墙百连击',
    },
  },
  heal_crystal: {
    name: '圣泉水晶',
    icon: '💚',
    chip: '碰撞回4%血(溢转盾)+8%魔力',
    mechanic: '弹珠每次撞击圣泉水晶恢复法师 4% 最大生命（满血溢出转化为护盾）并充能 +8% 奥义',
    tip: '高压波次瞄准圣泉水晶连续弹射，一回合即可回满血盾并蓄出 200% 超载奥义！',
    formula: {
      leftIcon: '🔮',
      leftLabel: '连续碰撞水晶',
      rightIcon: '💚',
      rightLabel: '回4%血转护盾',
      resultIcon: '⚡',
      resultLabel: '+8%魔力充能',
    },
  },
};

export const ELEMENTAL_REACTION_META: Record<
  ElementalReactionKind,
  {
    name: string;
    icon: string;
    formula: CodexFormulaBlock;
    multiplierChip: string;
    effectChip: string;
    tip: string;
  }
> = {
  melt: {
    name: '融化核爆',
    icon: '💥',
    formula: {
      leftIcon: '❄️',
      leftLabel: '已冰冻目标',
      rightIcon: '🔥',
      rightLabel: '火球/陨星轰击',
      resultIcon: '💥',
      resultLabel: '1.8×融化核爆',
    },
    multiplierChip: '本次伤害 ×1.80',
    effectChip: '消耗冰冻 · 绽放蒸汽烈焰冲击并高额削韧',
    tip: '冰晶幼龙或冰封寒球先手冻怪，火球跟进即可打出毁天灭地的融化核爆！',
  },
  superconduct: {
    name: '超导碎甲',
    icon: '⚡',
    formula: {
      leftIcon: '❄️',
      leftLabel: '已冰冻目标',
      rightIcon: '⚡',
      rightLabel: '闪电/雷暴轰击',
      resultIcon: '⚡',
      resultLabel: '群体25%+易伤',
    },
    multiplierChip: '十字范围 35% 磁暴伤',
    effectChip: '附加2回合超导易伤 · 瞬间震碎石像鬼石化甲',
    tip: '专克高血首领与石像鬼！挂上超导碎甲后再释放 200% 超载奥义伤害爆炸！',
  },
  swirl: {
    name: '烈焰扩散',
    icon: '🌪️',
    formula: {
      leftIcon: '🔥',
      leftLabel: '已灼烧目标',
      rightIcon: '🌀',
      rightLabel: '黑洞/激光扩散',
      resultIcon: '🌪️',
      resultLabel: '范围传染灼烧',
    },
    multiplierChip: '立即结算 150% 灼烧',
    effectChip: '向周围 3×3 怪群传染 2 回合猛烈灼烧',
    tip: '先用爆裂火球或炸药桶挂灼烧，再用分裂球或圣十字光瞬间点燃全场！',
  },
};

// ============================================================================
// 怪物与巨型首领战术指南（含5大首领星辰韧性条弱点 & 50%血量二阶段变招反制法）
// ============================================================================

interface MonsterTacticalGuideDef {
  roleChip: string;
  weaknessChip: string;
  breakOrTraitChip: string;
  threat: string;
  counter: string;
  rarity: CodexEntryDef['rarityTier'];
}

const MONSTER_TACTICAL_GUIDE: Record<MonsterKind, MonsterTacticalGuideDef> = {
  slime: {
    roleChip: '前排近战步兵',
    weaknessChip: '惧怕闪电链与爆裂火球',
    breakOrTraitChip: '成群推进 · 近身扑击',
    threat: '成群结队逐行逼近底线，踏入红线重创法师',
    counter: '利用闪电链球弹跳或爆裂火球范围溅射高效清扫',
    rarity: 'common',
  },
  archer: {
    roleChip: '后排远程狙击',
    weaknessChip: '惧怕追踪狙击与纵激光',
    breakOrTraitChip: '红线锁定 · 远程冷箭',
    threat: '头顶亮红标回合将拉出红白瞄准线远程射箭削血',
    counter: '优先用🎯追踪狙击球、纵向天罚光束或空间虫洞绕后点杀',
    rarity: 'common',
  },
  orc_shield: {
    roleChip: '正面70%减伤重盾',
    weaknessChip: '侧后背刺 145%+ 暴伤',
    breakOrTraitChip: '前排铁盾 · 掩护后排',
    threat: '下方正面直击仅受 30% 伤害，强行堵截直射弹幕',
    counter: '打左右石墙或穿虫洞绕后触发 145%+ 背刺暴击，或用🔩破盾钻头直穿',
    rarity: 'rare',
  },
  necromancer: {
    roleChip: '暗影法球+召唤师',
    weaknessChip: '惧怕冰封断招与锁头狙击',
    breakOrTraitChip: '远程法球 · 周期唤怪',
    threat: '远程投射暗影法球，并周期召唤次生魔物填补前排',
    counter: '用冰封寒球打断施法节奏，配合追踪狙击球或穿透激光快速斩首',
    rarity: 'rare',
  },
  shaman: {
    roleChip: '后排群体治疗师',
    weaknessChip: '第一优先斩首目标',
    breakOrTraitChip: '绿光续航 · 抬升敌血',
    threat: '每 2 回合拉绿光大幅治疗受伤首领与前排重盾卫兵',
    counter: '头号集火目标！用🎯追踪狙击、棱镜折射或雷鸣星枭落雷优先秒杀',
    rarity: 'rare',
  },
  fire_bat: {
    roleChip: '亡语3×3自爆火蝠',
    weaknessChip: '击杀触发连环殉爆',
    breakOrTraitChip: '高速逼近 · 亡语火海',
    threat: '飞行逼近速度快，抵达底线前高危红框极具压迫感',
    counter: '天然移动炸药桶！优先点爆怪群中央的火蝠可连环炸翻整片敌阵',
    rarity: 'common',
  },
  frost_witch: {
    roleChip: '寒霜减球控制师',
    weaknessChip: '惧怕高爆发奥义与狙杀',
    breakOrTraitChip: '寒冰箭 · 下回合少发球',
    threat: '远程寒冰箭命中法师会使下回合发射弹珠数减少',
    counter: '开启法师专属奥义群控打断，或利用护盾结界与追踪狙击提前清除',
    rarity: 'epic',
  },
  mimic_chest: {
    roleChip: '3回合逃跑秘宝怪',
    weaknessChip: '多段连击速杀爆巨款',
    breakOrTraitChip: '倒计时潜逃 · 海量秘宝',
    threat: '不主动攻击，但倒计时 3 回合归零后会携巨额财宝消失',
    counter: '集火秒杀必喷发海量金币、宝石与秘术晶石，切勿放跑！',
    rarity: 'legendary',
  },
  gargoyle: {
    roleChip: '偶回合65%石化甲',
    weaknessChip: '⚡超导碎甲直接震碎石化',
    breakOrTraitChip: '石化硬甲 · 破石突进',
    threat: '石化态减伤 65% 极难正面灌死，解除石化后跨步突进',
    counter: '触发⚡超导碎甲可直接震碎石化，或用🔩破盾钻头无视石化减伤',
    rarity: 'epic',
  },
  void_assassin: {
    roleChip: '受击瞬移闪避客',
    weaknessChip: '惧怕全排激光与连锁闪电',
    breakOrTraitChip: '首击瞬移 · 闪避直射',
    threat: '每回合首次受击会向空列瞬移闪身，令后续直线弹幕落空',
    counter: '用💠横扫激光、⚡闪电链或分裂弹幕覆盖全排，令其无处可逃',
    rarity: 'epic',
  },
  boss_minotaur: {
    roleChip: '2×2 碎岩重锤魔王',
    weaknessChip: '韧性弱点：冰雷控场/重炮削韧',
    breakOrTraitChip: '破防175%易伤 · 50%血狂怒掷双炸药桶',
    threat: '星辰韧性未破时锁定双列重锤轰击；50%血二阶段狂怒伤害提升并向场中投掷2桶炼金炸药桶！',
    counter: '选艾伦/瑟琳享1.25×克制！半血变招时反向引爆牛魔投掷的炸药桶或开超载奥义瞬破韧性条，享175%瘫痪易伤！',
    rarity: 'mythic',
  },
  boss_dragon: {
    roleChip: '2×2 凛冬吐息骨龙',
    weaknessChip: '韧性弱点：劫火融化/圣光激光',
    breakOrTraitChip: '破防175%易伤 · 50%血寒息减球+升石柱棱镜',
    threat: '拥有厚重星辰韧性条；50%血二阶段凛冬暴走，释放寒息削减下回发球数并升起石柱与折射棱镜！',
    counter: '选凯尔/瓦伦享1.25×克制！借棱镜折射火球触发1.8×融化核爆，或释放奥义清寒息瞬破韧性条瘫痪断招！',
    rarity: 'mythic',
  },
  boss_lich: {
    roleChip: '2×2 亡灵统御巫妖',
    weaknessChip: '韧性弱点：十字圣光/天火群爆',
    breakOrTraitChip: '破防175%易伤 · 50%血唤射手与萨满护法',
    threat: '星辰韧性护体；50%血二阶段永夜狂怒，在两侧召唤骷髅神射手与哥布林萨满狙击并回血护法！',
    counter: '选艾伦/凯尔/瓦伦享1.25×克制！二阶段变招瞬间用圣十字光或超载奥义清光护法并削空韧性条，趁175%易伤灌死！',
    rarity: 'mythic',
  },
  boss_golem: {
    roleChip: '2×2 星核筑墙巨像',
    weaknessChip: '韧性弱点：钻头穿甲/背刺/引力聚爆',
    breakOrTraitChip: '破防175%易伤 · 50%血套圣盾升石柱棱镜',
    threat: '超高星辰韧性值；50%血二阶段星核超载，披挂秘法圣盾并升起远古石柱与折射棱镜封堵直射！',
    counter: '选夜刃/露娜享1.25×克制！先用多段弹幕或奥义破除圣盾，再借石柱与空间虫洞卡入顶壁走廊百连击破韧秒杀！',
    rarity: 'mythic',
  },
  boss_pharaoh: {
    roleChip: '2×2 黄金神罚法老',
    weaknessChip: '韧性弱点：超导碎甲/多球星轨连击',
    breakOrTraitChip: '破防175%易伤 · 50%血开虫洞唤宝箱怪',
    threat: '星辰韧性加持并周期唤禁卫；50%血二阶段黄金狂怒，开启空间虫洞、召唤贪婪宝箱怪并强化神罚轰击！',
    counter: '选瑟琳/夜刃/露娜享1.25×克制！妙用法老开启的空间虫洞全弹绕后背刺，斩宝箱怪蓄200%超载破韧反杀！',
    rarity: 'mythic',
  },
};

function getCounterMagesLabel(bossKind: MonsterKind): string {
  const names = ALL_MAGE_IDS.filter((id) =>
    MAGE_HERO_META[id].strongAgainstBosses.includes(bossKind),
  ).map((id) => MAGE_HERO_META[id].shortName);
  return names.length > 0 ? `${names.join('/')} 1.25×` : '全流派均衡';
}

// ============================================================================
// 构建全景 7 大分类百科词条总表
// ============================================================================

function buildAllCodexEntries(): CodexEntryDef[] {
  const entries: CodexEntryDef[] = [];

  // --- Tab 1: 📜 实战法则 (7 条核心制胜法则) ---
  entries.push(
    {
      id: 'rule:flank_backstab',
      category: 'rules',
      title: '铁盾正面与绕后背刺',
      subtitle: '正面铁盾减伤70%，侧后方折射命中迸发 145%+ 背刺暴伤',
      rarityTier: 'rare',
      icon: '🗡️',
      tags: ['破盾核心', '145%+背刺暴伤'],
      formula: {
        leftIcon: '🧱',
        leftLabel: '侧墙/虫洞绕后',
        rightIcon: '🛡️',
        rightLabel: '避开正面铁盾',
        resultIcon: '🗡️',
        resultLabel: '145%+背刺伤',
      },
      statChips: [
        { label: '正面直击', value: '-70% 伤害格挡', tone: 'rose' },
        { label: '侧后背刺', value: '145%~180% 暴伤', tone: 'gold' },
        { label: '专精破盾', value: '钻头球 / 暗影诡术师', tone: 'cyan' },
      ],
      threatBanner: '对着持盾兽人无脑直射会触发铁盾格挡大幅刮痧！',
      counterBanner: '打左右石墙、折射棱镜或穿空间虫洞绕至敌阵背后，刀刀烈火背刺！',
      defaultUnlocked: true,
    },
    {
      id: 'rule:boss_break_bar',
      category: 'rules',
      title: '首领星辰破韧断招',
      subtitle: '削空韧性触发 175% 瘫痪易伤并打断大招，反制 50% 血二阶段狂怒',
      rarityTier: 'mythic',
      icon: '🔨',
      tags: ['首领破防瘫痪', '175%易伤+断大招'],
      formula: {
        leftIcon: '🔨',
        leftLabel: '击碎星辰韧性',
        rightIcon: '👑',
        rightLabel: '打断红列大招',
        resultIcon: '💥',
        resultLabel: '瘫痪·175%易伤',
      },
      statChips: [
        { label: '破防易伤', value: '全伤害 ×175%', tone: 'gold' },
        { label: '强制断招', value: '清空红列蓄力眩晕', tone: 'cyan' },
        { label: '半血狂怒', value: '50%HP二阶段变招', tone: 'rose' },
      ],
      threatBanner: '所有 2×2 首领降至 50% 血量会触发【二阶段狂怒变招】，召唤护卫并高频锁定轰炸！',
      counterBanner: '捏住高削韧魔球或 200% 超载奥义，在首领半血蓄力回合一举击碎韧性条完成断招秒杀！',
      defaultUnlocked: true,
    },
    {
      id: 'rule:overcharge_ult',
      category: 'rules',
      title: '双段超载秘术奥义',
      subtitle: '6位法师各怀绝技，满100%即刻释放，蓄至200%解锁逆天超载形态',
      rarityTier: 'legendary',
      icon: '⚡',
      tags: ['专属法师奥义', '200%超载质变'],
      formula: {
        leftIcon: '🔋',
        leftLabel: '100%专属奥义',
        rightIcon: '🌈',
        rightLabel: '蓄满200%魔力',
        resultIcon: '⚡',
        resultLabel: '200%超载质变',
      },
      statChips: [
        { label: '常规解放', value: '100% 魔力随时开大', tone: 'cyan' },
        { label: '超载上限', value: '200% 虹光质变特效', tone: 'gold' },
        { label: '快速充能', value: '圣泉水晶/日月圣冠', tone: 'purple' },
      ],
      counterBanner: '急需救场在 100% 即可果断释放；战况可控时憋到 200% 超载可召唤倍增门、虫洞或免费齐射！',
      defaultUnlocked: true,
    },
    {
      id: 'rule:deck_workshop',
      category: 'rules',
      title: '弹仓精炼删球与聚变工坊',
      subtitle: '第 6 / 13 波奇遇工坊：剔除普通球提纯弹仓，或炉火直融觉醒神球',
      rarityTier: 'epic',
      icon: '⚒️',
      tags: ['删球精炼提纯', '双球觉醒聚变'],
      formula: {
        leftIcon: '⚒️',
        leftLabel: '剔除1颗普通球',
        rightIcon: '🔮',
        rightLabel: '提纯特殊弹仓',
        resultIcon: '🌟',
        resultLabel: '永久+22%全伤',
      },
      statChips: [
        { label: '降临波次', value: '第 6 波 / 第 13 波', tone: 'purple' },
        { label: '弹仓提纯', value: '删普通球+22%全伤', tone: 'gold' },
        { label: '高阶聚变', value: '直得觉醒球或遗物', tone: 'emerald' },
      ],
      counterBanner: '精简剔除多余普通球能让每轮齐射高密度倾泻核心觉醒球，输出上限质变！',
      defaultUnlocked: true,
    },
    {
      id: 'rule:gear_sets_reforge',
      category: 'rules',
      title: '套装洗练与S神装',
      subtitle: '4大套装 2/4 件共鸣 + 战术副词条洗练 + 6件改变弹道的S级神装',
      rarityTier: 'legendary',
      icon: '👑',
      tags: ['2件/4件套装共鸣', 'S级神装改变弹道'],
      formula: {
        leftIcon: '🛡️',
        leftLabel: '2/4件套装共鸣',
        rightIcon: '👑',
        rightLabel: '穿戴S级神装',
        resultIcon: '☄️',
        resultLabel: '弹道异变质变',
      },
      statChips: [
        { label: '套装转换', value: '任意重铸套装印记', tone: 'cyan' },
        { label: '词条洗练', value: '定制暴击/削韧/背刺', tone: 'purple' },
        { label: '无损继承', value: '换装100%继承强化', tone: 'emerald' },
      ],
      counterBanner: '闲置绿蓝装一键熔炼化作秘术晶石，定向洗练副词条并凑齐 4 件套共鸣！',
      defaultUnlocked: true,
    },
    {
      id: 'rule:shallow_angle_guard',
      category: 'rules',
      title: '弹射走廊防卡法则',
      subtitle: '拉线预判多段折射，首球落点决定法师走位，智能防水平死循环',
      rarityTier: 'common',
      icon: '📐',
      tags: ['首球落点走位', '浅角智能防卡'],
      formula: {
        leftIcon: '👆',
        leftLabel: '拖拽反射珠链',
        rightIcon: '🧱',
        rightLabel: '卡入顶壁窄廊',
        resultIcon: '🔥',
        resultLabel: '高速百连清场',
      },
      statChips: [
        { label: '法师移位', value: '追随首球落点接球', tone: 'emerald' },
        { label: '浅角保护', value: '连续平弹自动微偏', tone: 'cyan' },
        { label: '随时收球', value: '右上角一键提前召回', tone: 'gold' },
      ],
      counterBanner: '既可利用顶墙走廊打出海量连击，又绝不会因极端水平角无限卡死回合！',
      defaultUnlocked: true,
    },
    {
      id: 'rule:clutch_gate',
      category: 'rules',
      title: '红线预警绝境锁血',
      subtitle: '血条实时条纹预告总承伤，高血受致命一击触发锁血必留 1 HP',
      rarityTier: 'rare',
      icon: '🛡️',
      tags: ['承伤条纹预告', '绝境锁血留1HP'],
      statChips: [
        { label: '红白瞄准', value: '远程怪本回合开火', tone: 'rose' },
        { label: '底线红框', value: '下压踏线近身重击', tone: 'rose' },
        { label: '锁血保护', value: '免死留1HP绝地反击', tone: 'emerald' },
      ],
      threatBanner: '底部血条红黄斜纹会精确计算护盾抵扣后的本回合预计掉血量！',
      counterBanner: '出现【致死危机】立即释放法师奥义冰封控场，或撞击圣泉水晶叠盾保命！',
      defaultUnlocked: true,
    },
  );

  // --- Tab 2: 🔮 魔球配方 (10 基础特殊球 + 5 双球觉醒合体球) ---
  for (const kind of ALL_BALL_KINDS) {
    const b = BALL_VISUAL_META[kind];
    const isCombo = Boolean(b.recipe);
    const leftMeta = b.recipe ? BALL_VISUAL_META[b.recipe[0]] : null;
    const rightMeta = b.recipe ? BALL_VISUAL_META[b.recipe[1]] : null;
    entries.push({
      id: `ball:${kind}`,
      category: 'balls',
      title: b.name,
      subtitle: b.chip,
      rarityTier: isCombo
        ? 'mythic'
        : kind === 'blackhole'
          ? 'legendary'
          : kind === 'normal'
            ? 'common'
            : 'rare',
      icon: b.icon,
      tags: [b.schoolBadge, isCombo ? '🌟 双球觉醒合体' : '秘术元素魔球'],
      formula:
        leftMeta && rightMeta
          ? {
              leftIcon: leftMeta.icon,
              leftLabel: leftMeta.name,
              rightIcon: rightMeta.icon,
              rightLabel: rightMeta.name,
              resultIcon: b.icon,
              resultLabel: `觉醒·${b.name}`,
            }
          : undefined,
      statChips: [
        { label: '伤害倍率', value: b.damageScaleLabel, tone: 'gold' },
        { label: '元素派系', value: b.schoolBadge, tone: 'cyan' },
        { label: '核心机制', value: b.mechanicChip, tone: 'emerald' },
      ],
      counterBanner: b.synergyTip,
      defaultUnlocked:
        kind === 'normal' || kind === 'lightning' || kind === 'fire' || kind === 'ice',
    });
  }

  // --- Tab 3: ⚗️ 元素反应 (3 大核心元素连携反应) ---
  for (const rKey of ['melt', 'superconduct', 'swirl'] as ElementalReactionKind[]) {
    const r = ELEMENTAL_REACTION_META[rKey];
    entries.push({
      id: `reaction:${rKey}`,
      category: 'reactions',
      title: r.name,
      subtitle: `${r.multiplierChip} · ${r.effectChip}`,
      rarityTier: 'legendary',
      icon: r.icon,
      tags: ['元素连携反应', r.multiplierChip],
      formula: r.formula,
      statChips: [
        { label: '前置附着', value: r.formula.leftLabel, tone: 'cyan' },
        { label: '引爆魔球', value: r.formula.rightLabel, tone: 'gold' },
        { label: '反应收益', value: r.multiplierChip, tone: 'rose' },
      ],
      counterBanner: r.tip,
      defaultUnlocked: true,
    });
  }

  // --- Tab 4: 👹 魔物首领 (10 战术魔物 + 5 巨型首领韧性弱点与二阶段反制) ---
  const monsterOrder: MonsterKind[] = [
    'slime',
    'archer',
    'orc_shield',
    'fire_bat',
    'shaman',
    'necromancer',
    'frost_witch',
    'gargoyle',
    'void_assassin',
    'mimic_chest',
    'boss_minotaur',
    'boss_dragon',
    'boss_lich',
    'boss_golem',
    'boss_pharaoh',
  ];

  for (const mKind of monsterOrder) {
    const meta = MONSTER_META[mKind];
    const guide = MONSTER_TACTICAL_GUIDE[mKind];
    const isBoss = Boolean(meta.isBoss);

    entries.push({
      id: `monster:${mKind}`,
      category: 'bestiary',
      title: meta.name,
      subtitle: isBoss ? `${guide.roleChip} · ${guide.breakOrTraitChip}` : guide.roleChip,
      rarityTier: guide.rarity,
      icon: isBoss ? '👑' : '👹',
      artPath: meta.spritePath,
      artAspect: 'square',
      tags: [isBoss ? '👑2×2巨型首领' : '⚔️战术魔物', guide.weaknessChip],
      formula: isBoss
        ? {
            leftIcon: '🔨',
            leftLabel: '击碎星辰韧性',
            rightIcon: '💥',
            rightLabel: '瘫痪·175%易伤',
            resultIcon: '⚡',
            resultLabel: '压制半血狂怒',
          }
        : undefined,
      statChips: isBoss
        ? [
            { label: '星辰韧性弱点', value: guide.weaknessChip.replace('韧性弱点：', ''), tone: 'cyan' },
            { label: '流派克制法师', value: getCounterMagesLabel(mKind), tone: 'gold' },
            { label: '半血二阶段变招', value: guide.breakOrTraitChip, tone: 'rose' },
          ]
        : [
            { label: '战术定位', value: guide.roleChip, tone: 'purple' },
            { label: '核心弱点', value: guide.weaknessChip, tone: 'gold' },
            { label: '机制特征', value: guide.breakOrTraitChip, tone: 'cyan' },
          ],
      threatBanner: guide.threat,
      counterBanner: guide.counter,
      defaultUnlocked:
        mKind === 'slime' ||
        mKind === 'archer' ||
        mKind === 'orc_shield' ||
        mKind === 'fire_bat' ||
        mKind === 'boss_minotaur',
    });
  }

  // --- Tab 5: 🔀 机关词缀 (7 棋盘机关 + 4 精英词缀 + 6 秘境天象词缀) ---
  for (const pKind of [
    'prism_bumper',
    'powder_keg',
    'clone_gate',
    'stone_pillar',
    'portal_in',
    'portal_out',
    'heal_crystal',
  ] as BoardPropKind[]) {
    const p = BOARD_PROP_META[pKind];
    const isPortalOrHeal =
      pKind === 'portal_in' || pKind === 'portal_out' || pKind === 'heal_crystal';
    entries.push({
      id: `prop:${pKind}`,
      category: 'mechanics',
      title: p.name,
      subtitle: p.chip,
      rarityTier: isPortalOrHeal ? 'legendary' : 'rare',
      icon: p.icon,
      tags: ['棋盘战术机关', p.chip],
      formula: p.formula,
      statChips: [
        { label: '机关定位', value: isPortalOrHeal ? '高阶奇术机关' : '战场增益地形', tone: 'cyan' },
        { label: '触发方式', value: p.mechanic, tone: 'emerald' },
      ],
      counterBanner: p.tip,
      defaultUnlocked: true,
    });
  }

  for (const affixId of ['aegis_shield', 'berserk', 'split_brood', 'vampiric'] as EliteAffixId[]) {
    const af = ELITE_AFFIX_META[affixId];
    entries.push({
      id: `affix:${affixId}`,
      category: 'mechanics',
      title: `精英词缀·${af.name}`,
      subtitle: af.chip,
      rarityTier: 'legendary',
      icon: af.icon,
      tags: ['星蚀精英怪', af.chip],
      statChips: [
        { label: '词缀异能', value: af.chip, tone: 'rose' },
        { label: '击败收益', value: '高概率掉落局内秘术遗物', tone: 'gold' },
      ],
      threatBanner: `头顶环绕【${af.icon}${af.name}】印记的精英怪血厚攻高，切忌放任逼近底线！`,
      counterBanner: af.desc,
      defaultUnlocked: true,
    });
  }

  for (const modId of [
    'frost_vein',
    'lava_ember',
    'storm_magnet',
    'prism_labyrinth',
    'treasure_trove',
    'shield_fortress',
  ] as ChapterModifierId[]) {
    const mod = MODIFIER_META[modId];
    entries.push({
      id: `modifier:${modId}`,
      category: 'mechanics',
      title: `秘境·${mod.name}`,
      subtitle: mod.descChip,
      rarityTier: 'epic',
      icon: mod.icon,
      tags: ['章节天象法则', mod.descChip],
      statChips: [
        { label: '环境增益', value: mod.descChip, tone: 'cyan' },
        { label: '驻场范围', value: '第2章起十界轮换', tone: 'purple' },
      ],
      counterBanner:
        modId === 'shield_fortress'
          ? '铁壁防线章节中侧后背刺暴伤提升至 170%+，派出暗影诡术师或借墙折射事半功倍！'
          : modId === 'treasure_trove'
            ? '贪婪宝箱怪高频出没且金币掉落 +40%，携带招财金灵赚取海量养成资源！'
            : `顺应【${mod.name}】驻场机关搭配出战法师与魔球，推图效率翻倍！`,
      defaultUnlocked: modId === 'prism_labyrinth' || modId === 'storm_magnet',
    });
  }

  // --- Tab 6: ✨ 技能遗物 (26 局内技能卡 + 12 局内秘术遗物 + 3 弹珠工坊奇遇) ---
  for (const sk of SKILL_UPGRADES) {
    const reqLeft = sk.comboRequires ? BALL_VISUAL_META[sk.comboRequires[0]] : null;
    const reqRight = sk.comboRequires ? BALL_VISUAL_META[sk.comboRequires[1]] : null;
    entries.push({
      id: `skill:${sk.id}`,
      category: 'roguelike',
      title: sk.title,
      subtitle: `${sk.deltaChip}${sk.subChip ? ` · ${sk.subChip}` : ''}`,
      rarityTier: sk.isAwakeningCombo
        ? 'mythic'
        : sk.archetype === 'mythic'
          ? 'legendary'
          : sk.archetype === 'offense'
            ? 'rare'
            : 'common',
      icon: sk.icon,
      tags: [sk.isAwakeningCombo ? '🌟 双球觉醒卡' : '局内升级卡', sk.deltaChip],
      formula:
        reqLeft && reqRight
          ? {
              leftIcon: reqLeft.icon,
              leftLabel: `持有·${reqLeft.name}`,
              rightIcon: reqRight.icon,
              rightLabel: `持有·${reqRight.name}`,
              resultIcon: sk.icon,
              resultLabel: `觉醒·${sk.title}`,
            }
          : undefined,
      statChips: [
        { label: '核心增益', value: sk.deltaChip, tone: 'gold' },
        { label: '流派定位', value: sk.subChip ?? '即时战力强化', tone: 'cyan' },
      ],
      counterBanner: sk.isAwakeningCombo
        ? '弹仓同时拥有上述两种前置魔球后，升级三选一将以超高权重刷出此觉醒合体卡！'
        : '升级三选一时点击图标右上角【?】可随时安全检视技能详情与合成路线！',
      defaultUnlocked: !sk.isAwakeningCombo,
    });
  }

  for (const relicId of ALL_RUN_RELIC_IDS) {
    const rl = RUN_RELIC_META[relicId];
    entries.push({
      id: `run_relic:${relicId}`,
      category: 'roguelike',
      title: `遗物·${rl.name}`,
      subtitle: rl.shortChip,
      rarityTier:
        rl.rarity === 'mythic' ? 'mythic' : rl.rarity === 'epic' ? 'legendary' : 'epic',
      icon: rl.icon,
      tags: ['局内秘术遗物', rl.shortChip],
      statChips: [
        { label: '核心权能', value: rl.shortChip, tone: 'gold' },
        { label: '获取途径', value: '斩杀精英/首领或工坊奇遇', tone: 'purple' },
      ],
      counterBanner: rl.desc,
      defaultUnlocked: relicId === 'relic_prism_core' || relicId === 'relic_aegis_crest',
    });
  }

  for (const ev of ARCANE_WORKSHOP_EVENTS) {
    entries.push({
      id: `event:${ev.eventId}`,
      category: 'roguelike',
      title: ev.title,
      subtitle: ev.subtitle,
      rarityTier: 'legendary',
      icon: '⛩️',
      artPath: '/assets/diorama_event_altar.jpg',
      artAspect: 'square',
      tags: ['秘术工坊奇遇', '第6/13波降临'],
      statChips: ev.choices.map((c) => ({
        label: `${c.icon}${c.title}`,
        value: c.rewardChip,
        tone:
          c.variant === 'gold'
            ? 'gold'
            : c.variant === 'crimson'
              ? 'rose'
              : c.variant === 'purple'
                ? 'purple'
                : 'emerald',
      })),
      counterBanner: '状态充沛可精炼删球或签下神话遗物契约；残血高压时选择圣泉或幻影斗篷稳固战线！',
      defaultUnlocked: true,
    });
  }

  // --- Tab 7: 🧙 法师神装 (6 可操控法师 + 6 S级神装 + 4 装备套装 + 4 进化魔宠 + 3 法则基石 + 6 基础部位) ---
  for (const mageId of ALL_MAGE_IDS) {
    const m = MAGE_HERO_META[mageId];
    const counterNames = m.strongAgainstBosses.map((bk) => MONSTER_META[bk].name).join(' / ');
    entries.push({
      id: `mage:${mageId}`,
      category: 'arsenal',
      title: m.name,
      subtitle: `${m.rarity === 5 ? '传世大魔导' : '史诗魔导'} ${m.schoolBadgeIcon}${m.schoolLabel} · 奥义【${m.ultName}】`,
      rarityTier: m.rarity === 5 ? 'mythic' : 'legendary',
      icon: m.schoolBadgeIcon,
      artPath: m.spritePath,
      artAspect: 'square',
      tags: [`${m.schoolBadgeIcon}${m.schoolLabel}`, m.title, m.starterBallsDesc],
      formula: {
        leftIcon: m.ultIcon,
        leftLabel: m.ultName,
        rightIcon: '⚡',
        rightLabel: '200%超载解放',
        resultIcon: '🌟',
        resultLabel: m.title,
      },
      statChips: [
        { label: '发球被动', value: `${m.launchStyleTitle} · ${m.starterBallsDesc}`, tone: 'cyan' },
        { label: '克制首领 (1.25×)', value: counterNames, tone: 'gold' },
        { label: '★3 质变节点', value: m.starNodes[2].replace(/^★3\s*/, ''), tone: 'purple' },
        { label: '★5 大魔导觉醒', value: m.starNodes[4].replace(/^★5\s*/, ''), tone: 'emerald' },
      ],
      threatBanner: `100% 专属奥义【${m.ultName}】：${m.ultNormalDesc}`,
      counterBanner: m.ultOverchargeDesc,
      defaultUnlocked: mageId === 'arcane_apprentice',
    });
  }

  for (const relicGearId of ALL_RELIC_GEAR_IDS) {
    const rg = RELIC_GEAR_META[relicGearId];
    const defaultSet = GEAR_SET_META[rg.defaultSetId];
    const slotMeta = GEAR_META[rg.slot];
    entries.push({
      id: `relic_gear:${relicGearId}`,
      category: 'arsenal',
      title: rg.name,
      subtitle: `S级传世${slotMeta.name} · ${rg.morphTitle}`,
      rarityTier: 'mythic',
      icon: '👑',
      artPath: rg.spritePath,
      artAspect: 'square',
      tags: ['S级传世神装', rg.morphTitle, `${defaultSet.icon}${defaultSet.shortName}`],
      statChips: [
        { label: '穿戴部位', value: `${slotMeta.name}（白值 ×1.25）`, tone: 'gold' },
        { label: '初始套装印记', value: `${defaultSet.icon}${defaultSet.name}`, tone: 'cyan' },
        { label: '形态异变', value: rg.morphTitle, tone: 'purple' },
      ],
      counterBanner: rg.morphDesc,
      defaultUnlocked: false,
    });
  }

  for (const setId of ALL_GEAR_SET_IDS) {
    const gs = GEAR_SET_META[setId];
    entries.push({
      id: `gear_set:${setId}`,
      category: 'arsenal',
      title: gs.name,
      subtitle: `${gs.twoPieceDesc} · 4件质变共鸣`,
      rarityTier: 'legendary',
      icon: gs.icon,
      tags: ['装备套装共鸣', `${gs.icon}${gs.shortName}`],
      statChips: [
        { label: '2件套共鸣', value: gs.twoPieceDesc.replace(/^2件：/, ''), tone: 'cyan' },
        { label: '4件套质变', value: gs.fourPieceDesc.replace(/^4件：/, ''), tone: 'gold' },
      ],
      counterBanner: '稀有蓝装及以上自带套装印记，可在【装备】页使用套装转换炉定向凑齐 4 件套！',
      defaultUnlocked: true,
    });
  }

  for (const petId of ALL_PET_IDS) {
    const pet = PET_META[petId];
    const evo = PET_EVOLUTION_META[petId];
    entries.push({
      id: `pet:${petId}`,
      category: 'arsenal',
      title: `魔宠·${pet.name}`,
      subtitle: `${pet.passiveChip} · 三阶进化至【${evo.stageNames[2].replace(/^圣兽·/, '')}】`,
      rarityTier: 'epic',
      icon: '🐾',
      artPath: pet.spritePath,
      artAspect: 'square',
      tags: ['三阶进化魔宠', pet.passiveChip],
      formula: {
        leftIcon: '🥚',
        leftLabel: evo.stageNames[0].replace(/^初生·/, ''),
        rightIcon: '✨',
        rightLabel: evo.stageNames[1].replace(/^觉醒·/, ''),
        resultIcon: '🐉',
        resultLabel: evo.stageNames[2].replace(/^圣兽·/, ''),
      },
      statChips: [
        { label: '常驻光环', value: pet.passiveChip, tone: 'gold' },
        { label: 'Lv.5 觉醒特技', value: evo.stagePerks[1].replace(/^Lv\.5 觉醒：/, ''), tone: 'cyan' },
        { label: 'Lv.10 圣兽终极', value: evo.stagePerks[2].replace(/^Lv\.10 圣兽：/, ''), tone: 'emerald' },
      ],
      counterBanner: `通关第 ${pet.unlockChapter} 章或星界祈愿即可契约解锁，投入金币与秘术晶石进化三阶圣兽形态！`,
      defaultUnlocked: petId === 'ice_dragon',
    });
  }

  for (const br of TALENT_BRANCH_META) {
    entries.push({
      id: `keystone:${br.keystoneId}`,
      category: 'arsenal',
      title: `基石·${br.keystoneName}`,
      subtitle: `${br.icon}${br.name}终极法则基石`,
      rarityTier: 'legendary',
      icon: br.keystoneIcon,
      tags: [`${br.icon}${br.name}`, '三系法则基石'],
      statChips: [
        { label: '所属天赋系', value: `${br.icon}${br.name}`, tone: 'purple' },
        {
          label: '觉醒条件',
          value: `本系总等级≥${br.unlockTotalLevels} · ${br.unlockCrystals}晶石`,
          tone: 'gold',
        },
      ],
      counterBanner: br.keystoneDesc,
      defaultUnlocked: false,
    });
  }

  for (const slot of ['staff', 'robe', 'ring', 'crown', 'bracer', 'boots'] as GearSlotId[]) {
    const g = GEAR_META[slot];
    entries.push({
      id: `gear:${slot}`,
      category: 'arsenal',
      title: g.name,
      subtitle: `${g.statType === 'atk' ? '主属性：攻击力' : '主属性：最大生命'} · ${g.epicAwakenChip}`,
      rarityTier: 'epic',
      icon: g.statType === 'atk' ? '⚔️' : '🛡️',
      artPath: g.iconPath,
      artAspect: 'square',
      tags: ['6部位基础法器', g.epicAwakenChip],
      statChips: [
        {
          label: '基础白值',
          value: `+${g.baseStat} ${g.statType === 'atk' ? '攻击' : '生命'}`,
          tone: 'cyan',
        },
        { label: '史诗紫阶觉醒', value: g.epicAwakenChip, tone: 'purple' },
        { label: '神话红阶倍率', value: '白值 ×4.35 + 3条副词条', tone: 'gold' },
      ],
      counterBanner: '三件同部位同品阶装备可一键三合一升阶，换装强化等级 100% 无损继承！',
      defaultUnlocked: true,
    });
  }

  return entries;
}

export const CODEX_ENTRIES: readonly CodexEntryDef[] = buildAllCodexEntries();

export const CODEX_ENTRY_MAP: ReadonlyMap<string, CodexEntryDef> = new Map(
  CODEX_ENTRIES.map((e) => [e.id, e]),
);

export function getCodexEntryById(entryId: string | null | undefined): CodexEntryDef | undefined {
  if (!entryId) return undefined;
  const direct = CODEX_ENTRY_MAP.get(entryId);
  if (direct) return direct;
  if (entryId.startsWith('set_gear:')) {
    return CODEX_ENTRY_MAP.get(`gear_set:${entryId.slice('set_gear:'.length)}`);
  }
  return undefined;
}

export function getStarterDiscoveredCodexIds(save?: Partial<PersistentSave>): string[] {
  const set = new Set<string>();
  for (const entry of CODEX_ENTRIES) {
    if (entry.defaultUnlocked) {
      set.add(entry.id);
    }
  }
  // Starter playable mage is always discovered
  if (CODEX_ENTRY_MAP.has('mage:arcane_apprentice')) {
    set.add('mage:arcane_apprentice');
  }

  if (save) {
    if (Array.isArray(save.discoveredCodexIds)) {
      for (const id of save.discoveredCodexIds) {
        if (CODEX_ENTRY_MAP.has(id)) set.add(id);
      }
    }
    if (save.activeMageId && CODEX_ENTRY_MAP.has(`mage:${save.activeMageId}`)) {
      set.add(`mage:${save.activeMageId}`);
    }
    if (save.mages) {
      for (const [mageId, st] of Object.entries(save.mages)) {
        if (st?.unlocked && CODEX_ENTRY_MAP.has(`mage:${mageId}`)) {
          set.add(`mage:${mageId}`);
        }
      }
    }
    const allGearPieces = [
      ...(save.equipped ? Object.values(save.equipped) : []),
      ...(Array.isArray(save.inventory) ? save.inventory : []),
    ];
    for (const piece of allGearPieces) {
      if (!piece) continue;
      if (piece.relicId && CODEX_ENTRY_MAP.has(`relic_gear:${piece.relicId}`)) {
        set.add(`relic_gear:${piece.relicId}`);
      }
      if (piece.setId && CODEX_ENTRY_MAP.has(`gear_set:${piece.setId}`)) {
        set.add(`gear_set:${piece.setId}`);
      }
    }
    if (save.unlockedPets) {
      for (const [petId, lv] of Object.entries(save.unlockedPets)) {
        if ((lv ?? 0) > 0 && CODEX_ENTRY_MAP.has(`pet:${petId}`)) {
          set.add(`pet:${petId}`);
        }
      }
    }
    if (Array.isArray(save.unlockedKeystones)) {
      for (const ksId of save.unlockedKeystones) {
        if (CODEX_ENTRY_MAP.has(`keystone:${ksId}`)) {
          set.add(`keystone:${ksId}`);
        }
      }
    }
  }
  return Array.from(set);
}

export function getUnclaimedCodexIds(
  save: Pick<PersistentSave, 'discoveredCodexIds' | 'claimedCodexIds'>,
): string[] {
  const discovered = save.discoveredCodexIds ?? [];
  const claimedSet = new Set(save.claimedCodexIds ?? []);
  return discovered.filter((id) => CODEX_ENTRY_MAP.has(id) && !claimedSet.has(id));
}

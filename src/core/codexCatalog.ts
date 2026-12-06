import type {
  BallKind,
  BoardPropKind,
  ChapterModifierId,
  CodexCategoryId,
  CommandCardType,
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
  ALL_CRAFT_ESSENCE_IDS,
  ALL_SERVANT_IDS,
  ARCANE_EVENT_POOL,
  CRAFT_ESSENCE_META,
  ELITE_AFFIX_META,
  MONSTER_CLASS_MAP,
  SERVANT_CLASS_META,
  SERVANT_META,
} from './servantCatalog';

// ============================================================================
// 《秘术弹珠法师》全景万象百科图鉴 & 任意元素悬浮检视注册表
// 严守零文字墙铁律：所有词条均由【公式卡 + 数值胶囊 + 威胁/反制横幅】视觉化呈现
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
  { id: 'bestiary', label: '魔物弱点', shortLabel: '魔物', icon: '👹' },
  { id: 'mechanics', label: '机关词缀', shortLabel: '机关', icon: '🔀' },
  { id: 'roguelike', label: '技能奇遇', shortLabel: '技能', icon: '✨' },
  { id: 'arsenal', label: '英灵秘宝', shortLabel: '英灵', icon: '👑' },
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
  cardAffinity: CommandCardType | 'neutral';
  cardBadge: string;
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
    cardAffinity: 'neutral',
    cardBadge: '⚪ 基础奥术',
    damageScaleLabel: '100% 攻击',
    mechanicChip: '高频墙反 · 稳定触发连击',
    synergyTip: '钻入后排走廊可反复弹射打出百连击',
  },
  lightning: {
    kind: 'lightning',
    name: '闪电魔球',
    icon: '⚡',
    colorHex: '#facc15',
    chip: '连锁弹跳3目标',
    cardAffinity: 'quick',
    cardBadge: '🟢 绿卡暴击',
    damageScaleLabel: '100% + 3链×58%',
    mechanicChip: '命中跳电 · 专清密集怪群',
    synergyTip: '命中冰冻敌人触发⚡超导碎甲，配❄️可合体极寒雷暴',
  },
  fire: {
    kind: 'fire',
    name: '爆裂火球',
    icon: '🔥',
    colorHex: '#fb923c',
    chip: '3×3爆炸+灼烧',
    cardAffinity: 'buster',
    cardBadge: '🔴 红卡强攻',
    damageScaleLabel: '112% + 溅射62%',
    mechanicChip: '范围轰炸 · 附加2回合灼烧',
    synergyTip: '命中冰冻怪触发💥融化1.8×核爆！配🫧/🌀可觉醒合体',
  },
  ice: {
    kind: 'ice',
    name: '冰封寒球',
    icon: '❄️',
    colorHex: '#38bdf8',
    chip: '概率冻结停行动',
    cardAffinity: 'arts',
    cardBadge: '🔵 蓝卡充能',
    damageScaleLabel: '96% 攻击',
    mechanicChip: '32%冰冻1回合 · 打断蓄力与行军',
    synergyTip: '冻结后接🔥打融化、接⚡打超导；配⚡可合体极寒雷暴',
  },
  laser_h: {
    kind: 'laser_h',
    name: '横扫激光',
    icon: '💠',
    colorHex: '#22d3ee',
    chip: '整排激光贯穿',
    cardAffinity: 'arts',
    cardBadge: '🔵 蓝卡充能',
    damageScaleLabel: '100% + 整排68%',
    mechanicChip: '撞击释放整行圣光 · 高效回NP',
    synergyTip: '命中灼烧怪触发🌪️烈焰扩散；集齐💠+🔷觉醒圣十字光',
  },
  laser_v: {
    kind: 'laser_v',
    name: '天罚光束',
    icon: '🔷',
    colorHex: '#818cf8',
    chip: '整列激光贯穿',
    cardAffinity: 'arts',
    cardBadge: '🔵 蓝卡充能',
    damageScaleLabel: '100% + 整列72%',
    mechanicChip: '直贯纵列后排射手与萨满',
    synergyTip: '蓝卡英灵充能利器；集齐💠+🔷觉醒圣十字裁决',
  },
  split: {
    kind: 'split',
    name: '分裂魔球',
    icon: '🫧',
    colorHex: '#34d399',
    chip: '撞怪分裂2子球',
    cardAffinity: 'quick',
    cardBadge: '🟢 绿卡暴击',
    damageScaleLabel: '95% + 2子球×62%',
    mechanicChip: '首撞一分为三 · 极速叠连击破圣盾',
    synergyTip: '命中灼烧怪触发🌪️烈焰扩散；配🔥觉醒陨星子母弹',
  },
  drill: {
    kind: 'drill',
    name: '破盾钻头',
    icon: '🔩',
    colorHex: '#cbd5e1',
    chip: '无视护盾贯穿列',
    cardAffinity: 'buster',
    cardBadge: '🔴 红卡强攻',
    damageScaleLabel: '128% 破甲贯穿',
    mechanicChip: '无视持盾兽人铁盾与石化减伤',
    synergyTip: '正面强穿重甲防线；配🎯狙击球觉醒弑神穿云箭',
  },
  blackhole: {
    kind: 'blackhole',
    name: '引力黑洞',
    icon: '🌀',
    colorHex: '#c084fc',
    chip: '大范围引力聚爆',
    cardAffinity: 'arts',
    cardBadge: '🔵 蓝卡充能',
    damageScaleLabel: '210% 奇点坍缩',
    mechanicChip: '首撞爆发大范围黑洞奇点轰炸',
    synergyTip: '命中灼烧目标触发🌪️烈焰扩散；配🔥觉醒坍缩超新星',
  },
  sniper: {
    kind: 'sniper',
    name: '追踪狙击',
    icon: '🎯',
    colorHex: '#f43f5e',
    chip: '撞墙自动锁后排',
    cardAffinity: 'quick',
    cardBadge: '🟢 绿卡暴击',
    damageScaleLabel: '125% 锁头狙杀',
    mechanicChip: '碰墙自动拐向射手/女巫/萨满/首领',
    synergyTip: '无视走位盲区点杀后排威胁；配🔩觉醒弑神穿云箭',
  },
  blizzard: {
    kind: 'blizzard',
    name: '极寒雷暴',
    icon: '🌨️',
    colorHex: '#7dd3fc',
    chip: '⚡+❄️ 4连跳群冻',
    cardAffinity: 'arts',
    cardBadge: '🌟 神话合体·蓝',
    damageScaleLabel: '145% + 4链×85%',
    mechanicChip: '连锁4目标雷暴 + 55%高概率群体冰封',
    synergyTip: '控场清杂一体成型，瞬间冻结整排狂暴精英',
    recipe: ['lightning', 'ice'],
  },
  meteor: {
    kind: 'meteor',
    name: '陨星子母',
    icon: '☄️',
    colorHex: '#f97316',
    chip: '🔥+🫧 爆裂分火球',
    cardAffinity: 'buster',
    cardBadge: '🌟 神话合体·红',
    damageScaleLabel: '165% + 双子火球',
    mechanicChip: '3×3烈焰轰炸并分裂2颗爆炸迷你火球',
    synergyTip: '大面积挂灼烧并连环触发融化与烈焰扩散',
    recipe: ['fire', 'split'],
  },
  cross_laser: {
    kind: 'cross_laser',
    name: '圣十字光',
    icon: '💫',
    colorHex: '#fde047',
    chip: '💠+🔷 全屏十字光',
    cardAffinity: 'arts',
    cardBadge: '🌟 神话合体·蓝',
    damageScaleLabel: '150% + 十字115%',
    mechanicChip: '每次碰撞同时轰出整排+整列十字圣光',
    synergyTip: '全屏扫荡+超高NP回转，术阶与贞德绝配神球',
    recipe: ['laser_h', 'laser_v'],
  },
  god_lance: {
    kind: 'god_lance',
    name: '弑神穿云',
    icon: '🏹',
    colorHex: '#fb7185',
    chip: '🔩+🎯 220%破盾锁头',
    cardAffinity: 'quick',
    cardBadge: '🌟 神话合体·绿',
    damageScaleLabel: '220% 破甲必锁头',
    mechanicChip: '无视一切正面盾，撞墙自动锁死首领贯杀',
    synergyTip: '2×2 巨型魔王与持盾阵线的头号克星',
    recipe: ['drill', 'sniper'],
  },
  supernova: {
    kind: 'supernova',
    name: '坍缩新星',
    icon: '🌞',
    colorHex: '#f59e0b',
    chip: '🌀+🔥 420%日冕核爆',
    cardAffinity: 'buster',
    cardBadge: '🌟 神话合体·红',
    damageScaleLabel: '420% 毁灭核爆',
    mechanicChip: '引力坍缩后引爆超大半径日冕灼烧核爆',
    synergyTip: '单发最高倍率神球，配合红卡英灵瞬间融化Boss',
    recipe: ['blackhole', 'fire'],
  },
};

// ============================================================================
// 棋盘机关与元素反应详细词典
// ============================================================================

export const BOARD_PROP_META: Record<
  BoardPropKind,
  { name: string; icon: string; chip: string; mechanic: string; tip: string }
> = {
  prism_bumper: {
    name: '折射增伤棱镜',
    icon: '🔀',
    chip: '碰撞弹射·该球伤+22%',
    mechanic: '弹珠撞击棱镜会折射变向，并永久提升该球本回合 22% 伤害',
    tip: '瞄准棱镜将弹珠折向敌阵侧后方，轻松触发 145% 背刺暴伤！',
  },
  powder_keg: {
    name: '炼金炸药桶',
    icon: '💣',
    chip: '1击引爆·3×3烈焰轰炸',
    mechanic: '任意弹珠触碰即刻引爆 3×3 范围高额火伤并附加灼烧',
    tip: '优先击中怪群中央的炸药桶，可连环引爆抱弹火蝠瞬间清场！',
  },
  clone_gate: {
    name: '秘术倍增门',
    icon: '🌀',
    chip: '穿过即复制+1同种球',
    mechanic: '每颗未复制弹珠穿过光门时，当场分裂复制 +1 颗同属性魔球',
    tip: '让神话合体球穿过倍增门，弹幕火力瞬间翻倍！',
  },
  stone_pillar: {
    name: '远古符文石柱',
    icon: '🧱',
    chip: '3撞击碎·造弹射窄廊',
    mechanic: '阻挡弹珠构成高连击折射走廊，撞满3次碎裂爆出金币与能量',
    tip: '利用石柱与墙壁夹角卡住弹珠，单回合轻松打出狂暴连击！',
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
      rightLabel: '火球/陨星/超新星',
      resultIcon: '💥',
      resultLabel: '1.8× 融化核爆',
    },
    multiplierChip: '本次伤害 ×1.80',
    effectChip: '消耗冰冻 · 绽放蒸汽烈焰冲击',
    tip: '冰晶幼龙或冰封寒球先手冻怪，火球跟进即可打出毁天灭地融化暴击！',
  },
  superconduct: {
    name: '超导碎甲',
    icon: '⚡',
    formula: {
      leftIcon: '❄️',
      leftLabel: '已冰冻目标',
      rightIcon: '⚡',
      rightLabel: '闪电球/极寒雷暴',
      resultIcon: '⚡',
      resultLabel: '群体+25%易伤破甲',
    },
    multiplierChip: '十字范围 35% 磁暴伤',
    effectChip: '附加2回合+25%易伤 · 击碎石化',
    tip: '专克高血首领与石像鬼！挂上超导易伤后再放英灵宝具伤害爆炸！',
  },
  swirl: {
    name: '烈焰扩散',
    icon: '🌪️',
    formula: {
      leftIcon: '🔥',
      leftLabel: '已灼烧目标',
      rightIcon: '🌀',
      rightLabel: '黑洞/分裂/激光球',
      resultIcon: '🌪️',
      resultLabel: '范围引爆+传染灼烧',
    },
    multiplierChip: '立即结算 150% 灼烧',
    effectChip: '向周围3×3怪群传染2回合烈焰',
    tip: '先用火球或火药桶挂灼烧，再用分裂球或圣十字光瞬间点燃全场！',
  },
};

// ============================================================================
// 怪物战术职能摘要表（15种魔物与魔王零废话弱点指南）
// ============================================================================

const MONSTER_TACTICAL_GUIDE: Record<
  MonsterKind,
  {
    roleChip: string;
    threat: string;
    counter: string;
    rarity: CodexEntryDef['rarityTier'];
  }
> = {
  slime: {
    roleChip: '前排近战步兵',
    threat: '成群结队逐行逼近底线，踏入红线重创法师',
    counter: '剑阶英灵 1.35× 克制；用闪电链或火球范围清扫',
    rarity: 'common',
  },
  archer: {
    roleChip: '后排远程狙击',
    threat: '头顶亮红标回合将拉红线远程射箭削血',
    counter: '枪阶 1.35× 克制；用追踪狙击球或纵向激光优先点杀',
    rarity: 'common',
  },
  orc_shield: {
    roleChip: '正面70%减伤重盾',
    threat: '正面直击仅受30%伤害，掩护后排射手推进',
    counter: '弓阶克制！打墙壁反弹绕后触发145%背刺，或用破盾钻头直穿',
    rarity: 'rare',
  },
  necromancer: {
    roleChip: '暗影法球+召唤师',
    threat: '远程发射暗影法球，并周期召唤骷髅史莱姆添乱',
    counter: '杀阶 1.35× 克制；冰封打断施法并用狙击球锁头秒杀',
    rarity: 'rare',
  },
  shaman: {
    roleChip: '后排群体治疗师',
    threat: '每2回合拉绿光大幅治疗受伤首领与前排重盾',
    counter: '第一集火目标！用🎯追踪狙击或棱镜折跃绕过前排斩首',
    rarity: 'rare',
  },
  fire_bat: {
    roleChip: '亡语3×3自爆火蝠',
    threat: '飞行逼近速度快，近身自爆威慑底线',
    counter: '天然移动炸药桶！优先击杀火蝠可连环炸翻周围整片怪群',
    rarity: 'common',
  },
  frost_witch: {
    roleChip: '寒霜减球控制师',
    threat: '寒冰箭命中会使法师下回合少发射 1 颗弹珠',
    counter: '杀阶 1.35× 克制；用冰封新星冻结或令咒净化寒霜减益',
    rarity: 'epic',
  },
  mimic_chest: {
    roleChip: '3回合逃跑秘宝怪',
    threat: '不攻击但倒计时3回合后会携巨款潜逃消失',
    counter: '集火秒杀必爆海量金币、圣晶石与秘术晶石！',
    rarity: 'legendary',
  },
  gargoyle: {
    roleChip: '偶回合65%石化甲',
    threat: '石化态减伤65%极难正面灌死，破石后跨步突进',
    counter: '用⚡超导反应直接震碎石化，或用钻头球/剑阶无视石化减伤',
    rarity: 'epic',
  },
  void_assassin: {
    roleChip: '受击瞬移闪避客',
    threat: '每回合首次受击会瞬移跳向空列，躲避后续直射弹幕',
    counter: '术阶 1.35× 克制；用横扫激光、闪电链或先擦边破除闪避',
    rarity: 'epic',
  },
  boss_minotaur: {
    roleChip: '2×2 碎岩重锤魔王',
    threat: '蓄力锁定双列红框轰击地面，并呼唤持盾兽人护卫',
    counter: '弓阶吉尔伽 1.35× 克制！观察地面红列预警，冰封或宝具压血',
    rarity: 'mythic',
  },
  boss_dragon: {
    roleChip: '2×2 凛冬吐息骨龙',
    threat: '寒霜龙息削减发球数并冻结气势，双列冰柱轰炸',
    counter: '剑阶奥萝娅 1.35× 克制！用火球打融化核爆，备好护盾接吐息',
    rarity: 'mythic',
  },
  boss_lich: {
    roleChip: '2×2 亡灵统御巫妖',
    threat: '高频暗影弹幕配合死灵召唤与萨满续航，消耗战极强',
    counter: '杀阶胧月 1.35× 克制！范围AOE清召唤物并用死棘枪锁头贯杀',
    rarity: 'mythic',
  },
  boss_golem: {
    roleChip: '2×2 星核筑墙巨像',
    threat: '超高血量并在场中升起远古石柱改变弹道，蓄力重炮轰击',
    counter: '枪阶斯卡哈 1.35× 克制！借巨像召唤的石柱卡顶墙无限弹射秒它',
    rarity: 'mythic',
  },
  boss_pharaoh: {
    roleChip: '2×2 黄金神罚法老',
    threat: '召唤宝箱怪与重甲禁卫，释放双列黄金神罚光柱',
    counter: '枪阶 1.35× 克制！先收割宝箱怪攒满能量与NP，再开200%OC轰杀',
    rarity: 'mythic',
  },
};

// ============================================================================
// 构建全景百科词条总表
// ============================================================================

function buildAllCodexEntries(): CodexEntryDef[] {
  const entries: CodexEntryDef[] = [];

  // --- Tab 1: 📜 实战法则 (7 条核心制胜法则) ---
  entries.push(
    {
      id: 'rule:aim_ricochet',
      category: 'rules',
      title: '瞄准折射与走位接球',
      subtitle: '拉线预判墙壁反弹，首球落点决定法师走位',
      rarityTier: 'common',
      icon: '🎯',
      tags: ['核心操作', '首球落点走位'],
      formula: {
        leftIcon: '👆',
        leftLabel: '拖拽拉出反射线',
        rightIcon: '🧱',
        rightLabel: '打墙钻入敌阵后方',
        resultIcon: '💥',
        resultLabel: '封顶百连击清场',
      },
      statChips: [
        { label: '墙反加成', value: '越弹越痛', tone: 'cyan' },
        { label: '法师移位', value: '追随首球落点', tone: 'emerald' },
        { label: '检视技巧', value: '轻点怪物看详情', tone: 'gold' },
      ],
      counterBanner: '瞄准石墙缝隙将弹珠送入怪物头顶上方，单发可打出十倍输出！',
      defaultUnlocked: true,
    },
    {
      id: 'rule:flank_shield',
      category: 'rules',
      title: '铁盾正面与绕后背刺',
      subtitle: '正面铁盾减伤70%，侧后方反弹命中暴击145%+',
      rarityTier: 'rare',
      icon: '🛡️',
      tags: ['破盾核心', '145%背刺暴伤'],
      formula: {
        leftIcon: '🧱',
        leftLabel: '侧墙/顶墙折射',
        rightIcon: '🛡️',
        rightLabel: '绕开兽人正前铁盾',
        resultIcon: '🗡️',
        resultLabel: '145% 背刺暴击!',
      },
      statChips: [
        { label: '正面直击', value: '-70% 伤害', tone: 'rose' },
        { label: '侧后背刺', value: '145%~170% 伤', tone: 'gold' },
        { label: '无视护盾', value: '钻头球/剑阶宝具', tone: 'cyan' },
      ],
      threatBanner: '对着持盾兽人无脑直射会弹出 BLOCK 铁盾格挡！',
      counterBanner: '打左右石墙折入敌阵背后，每次背刺都会迸发金色 FLANK! 重创！',
      defaultUnlocked: true,
    },
    {
      id: 'rule:threat_breach',
      category: 'rules',
      title: '红线预警与残血锁血门',
      subtitle: '看懂头顶红标与底线警报，满血一击必留1滴血',
      rarityTier: 'rare',
      icon: '⚠️',
      tags: ['伤害预告', '绝境锁血保护'],
      statChips: [
        { label: '远程红标', value: '本回合射箭攻击', tone: 'rose' },
        { label: '底线红框', value: '下压即扑脸重创', tone: 'rose' },
        { label: '锁血保护', value: '高血免死留1HP', tone: 'emerald' },
      ],
      threatBanner: '顶部红色预警条会实时精确计算本回合即将承受的总伤害！',
      counterBanner: '看到【致命危险】立即交❄️冰封新星、⚡英灵宝具或🩸御主令咒！',
      defaultUnlocked: true,
    },
    {
      id: 'rule:class_affinity',
      category: 'rules',
      title: '英灵职阶克制法则',
      subtitle: '剑克枪·枪克弓·弓克剑，杀术互克，裁定全减伤',
      rarityTier: 'epic',
      icon: '⚖️',
      tags: ['1.35×职阶克制', 'FGO圣遗物'],
      formula: {
        leftIcon: '🗡️',
        leftLabel: '剑 ➔ 枪 ➔ 弓 ➔ 剑',
        rightIcon: '🔮',
        rightLabel: '术阶 ⇄ 杀阶互克',
        resultIcon: '👑',
        resultLabel: '克制伤害 ×1.35!',
      },
      statChips: [
        { label: '克制倍率', value: '135% 伤害', tone: 'gold' },
        { label: '被克衰减', value: '88% 伤害', tone: 'rose' },
        { label: '裁定Ruler', value: '全伤减免18%+1.1×', tone: 'cyan' },
      ],
      counterBanner: '出战前瞄一眼首领职阶徽章，换上克制英灵等于白送 35% 独立增伤！',
      defaultUnlocked: true,
    },
    {
      id: 'rule:noble_phantasm',
      category: 'rules',
      title: '宝具解放与200%过载',
      subtitle: '连击杀敌积攒NP，满100%解放真名，200%触发OC神威',
      rarityTier: 'legendary',
      icon: '⚡',
      tags: ['真名解放', 'Overcharge 200%'],
      formula: {
        leftIcon: '🔵',
        leftLabel: '命中/杀敌攒NP',
        rightIcon: '🌟',
        rightLabel: '蓄至 100%~200%',
        resultIcon: '👑',
        resultLabel: '全屏真名宝具!',
      },
      statChips: [
        { label: '解放门槛', value: '100% NP', tone: 'cyan' },
        { label: '过载上限', value: '200% OC 特效', tone: 'gold' },
        { label: '宝具升阶', value: '同名英灵升Lv.5', tone: 'purple' },
      ],
      counterBanner: '佩戴【万华星盘】礼装或使用1划令咒，开局即可瞬间轰出真名宝具！',
      defaultUnlocked: true,
    },
    {
      id: 'rule:command_seals',
      category: 'rules',
      title: '御主三划令咒秘仪',
      subtitle: '每局自带3划圣痕令咒，绝境充能、满血净化或满状态复活',
      rarityTier: 'legendary',
      icon: '🩸',
      tags: ['每局3划免费', '绝境翻盘王牌'],
      statChips: [
        { label: '一划·灵基充能', value: 'NP 直升 +100%', tone: 'cyan' },
        { label: '一划·圣痕修复', value: '回满100%血+净化', tone: 'emerald' },
        { label: '三划·奇迹再临', value: '200%OC+全屏冰封', tone: 'gold' },
      ],
      counterBanner: '每场战斗都会自动补满 3 划令咒，遇到高压精英波或首领千万别省！',
      defaultUnlocked: true,
    },
    {
      id: 'rule:gear_vault',
      category: 'rules',
      title: '40格装备阁与无损继承',
      subtitle: '换装自动继承强化等级，三合一升阶，绿蓝装一键熔炼',
      rarityTier: 'epic',
      icon: '🎒',
      tags: ['无损换装', '一键熔炼晶石'],
      formula: {
        leftIcon: '⚔️',
        leftLabel: '3件同部位同品阶',
        rightIcon: '✨',
        rightLabel: '一键三合一升阶',
        resultIcon: '🟥',
        resultLabel: '直通5阶神话红装',
      },
      statChips: [
        { label: '背包上限', value: '40 格容量保护', tone: 'cyan' },
        { label: '锁定保护', value: '🔒防误拆误合', tone: 'gold' },
        { label: '装备熔炼', value: '返还金币+秘术晶石', tone: 'purple' },
      ],
      counterBanner: '包满前开启【一键熔炼】将闲置绿蓝装化为秘术晶石，魔宠英灵飞速养成！',
      defaultUnlocked: true,
    },
  );

  // --- Tab 2: 🔮 魔球配方 (10 基础球 + 5 神话双球觉醒配方) ---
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
      rarityTier: isCombo ? 'mythic' : kind === 'blackhole' ? 'legendary' : kind === 'normal' ? 'common' : 'rare',
      icon: b.icon,
      tags: [b.cardBadge, isCombo ? '🌟 双球觉醒合体' : '基础特殊魔球'],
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
        { label: '指令共鸣', value: b.cardBadge, tone: 'cyan' },
        { label: '核心特性', value: b.mechanicChip, tone: 'emerald' },
      ],
      counterBanner: b.synergyTip,
      defaultUnlocked: kind === 'normal' || kind === 'lightning' || kind === 'fire' || kind === 'ice',
    });
  }

  // --- Tab 3: ⚗️ 元素反应 (3 大元素连携 + 3 色指令卡共鸣) ---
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
        { label: '前置状态', value: r.formula.leftLabel, tone: 'cyan' },
        { label: '触发魔球', value: r.formula.rightLabel, tone: 'gold' },
        { label: '连携收益', value: r.multiplierChip, tone: 'rose' },
      ],
      counterBanner: r.tip,
      defaultUnlocked: true,
    });
  }

  entries.push(
    {
      id: 'reaction:card_buster',
      category: 'reactions',
      title: '红卡强攻共鸣',
      subtitle: '红卡英灵出战增伤 · 火球/钻头/陨星/超新星强化',
      rarityTier: 'epic',
      icon: '🔴',
      tags: ['🔴 Buster 红卡', '强攻爆发流'],
      statChips: [
        { label: '适配英灵', value: '奥萝娅 / 吉尔伽', tone: 'rose' },
        { label: '增幅球种', value: '🔥🔩☄️🌞 +20%伤', tone: 'gold' },
        { label: '流派定位', value: '破盾灌伤·融化核爆', tone: 'purple' },
      ],
      counterBanner: '携带奥萝娅或吉尔伽时优先抓取爆裂火球、破盾钻头与坍缩超新星！',
      defaultUnlocked: true,
    },
    {
      id: 'reaction:card_arts',
      category: 'reactions',
      title: '蓝卡回转共鸣',
      subtitle: '蓝卡英灵极速充能 · 冰球/激光/黑洞/十字光回NP',
      rarityTier: 'epic',
      icon: '🔵',
      tags: ['🔵 Arts 蓝卡', '宝具连发流'],
      statChips: [
        { label: '适配英灵', value: '贞德 / 克洛诺娅', tone: 'cyan' },
        { label: '增幅球种', value: '❄️💠🔷🌀💫 充能↑', tone: 'emerald' },
        { label: '流派定位', value: '高频宝具·永冻控场', tone: 'purple' },
      ],
      counterBanner: '蓝卡队抓圣十字光与冰封寒球，2~3回合即可轰出一发200%过载宝具！',
      defaultUnlocked: true,
    },
    {
      id: 'reaction:card_quick',
      category: 'reactions',
      title: '绿卡暴击共鸣',
      subtitle: '绿卡英灵连击打星 · 闪电/分裂/狙击提升暴击率',
      rarityTier: 'epic',
      icon: '🟢',
      tags: ['🟢 Quick 绿卡', '打星暴击流'],
      statChips: [
        { label: '适配英灵', value: '斯卡哈 / 胧月', tone: 'emerald' },
        { label: '增幅球种', value: '⚡🫧🎯🏹 暴击打星', tone: 'gold' },
        { label: '流派定位', value: '满屏黄字·锁头弑王', tone: 'purple' },
      ],
      counterBanner: '高连击打星后下回合暴击率飙升，配合斯卡哈235%暴伤一枪秒杀魔王！',
      defaultUnlocked: true,
    },
  );

  // --- Tab 4: 👹 魔物弱点 (10 战术魔物 + 5 巨型首领) ---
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
    const mClass = MONSTER_CLASS_MAP[mKind];
    const classMeta = SERVANT_CLASS_META[mClass];
    const counterClassLabel =
      mClass === 'lancer'
        ? '🗡️剑阶克制'
        : mClass === 'archer'
          ? '🔱枪阶克制'
          : mClass === 'saber'
            ? '🏹弓阶克制'
            : mClass === 'caster'
              ? '🌙杀阶克制'
              : '🔮术阶克制';

    entries.push({
      id: `monster:${mKind}`,
      category: 'bestiary',
      title: meta.name,
      subtitle: guide.roleChip,
      rarityTier: guide.rarity,
      icon: meta.isBoss ? '👑' : classMeta.icon,
      artPath: meta.spritePath,
      artAspect: 'square',
      tags: [meta.isBoss ? '👑关底首领' : '⚔️战术单位', guide.roleChip],
      statChips: [
        { label: '怪物职阶', value: classMeta.label, tone: 'purple' },
        { label: '最佳克制', value: `${counterClassLabel} 1.35×`, tone: 'gold' },
        { label: '体型规格', value: meta.isBoss ? '2×2 巨型魔王' : '1×1 战术单位', tone: 'cyan' },
      ],
      threatBanner: guide.threat,
      counterBanner: guide.counter,
      defaultUnlocked:
        mKind === 'slime' || mKind === 'archer' || mKind === 'orc_shield' || mKind === 'fire_bat' || mKind === 'boss_minotaur',
    });
  }

  // --- Tab 5: 🔀 机关词缀 (4 棋盘机关 + 6 秘境环境词缀 + 4 星蚀精英词缀) ---
  for (const pKind of ['prism_bumper', 'powder_keg', 'clone_gate', 'stone_pillar'] as BoardPropKind[]) {
    const p = BOARD_PROP_META[pKind];
    entries.push({
      id: `prop:${pKind}`,
      category: 'mechanics',
      title: p.name,
      subtitle: p.chip,
      rarityTier: 'rare',
      icon: p.icon,
      tags: ['棋盘互动机关', p.chip],
      statChips: [
        { label: '机关类型', value: '战场增益地形', tone: 'cyan' },
        { label: '触发方式', value: '弹珠碰撞/穿过', tone: 'gold' },
        { label: '核心收益', value: p.chip, tone: 'emerald' },
      ],
      counterBanner: p.tip,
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
      tags: ['章节天象词缀', mod.descChip],
      statChips: [
        { label: '环境法则', value: mod.descChip, tone: 'cyan' },
        { label: '生效章节', value: '第2章起轮换驻场', tone: 'purple' },
      ],
      counterBanner:
        modId === 'shield_fortress'
          ? '铁壁防线章节中绕后背刺暴伤高达 170%，善用左右石墙折射！'
          : modId === 'treasure_trove'
            ? '贪婪宝箱怪高频乱入且金币+40%，带招财金灵与吉尔伽赚翻全场！'
            : `顺应【${mod.name}】地形机关选卡，可令通关效率翻倍！`,
      defaultUnlocked: modId === 'prism_labyrinth' || modId === 'storm_magnet',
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
        { label: '词缀特效', value: af.chip, tone: 'rose' },
        { label: '出没波次', value: '第2章起精英波', tone: 'purple' },
      ],
      threatBanner: `头顶带有【${af.icon}${af.name}】光环的精英怪血厚且具备特殊异能！`,
      counterBanner: af.counterTip,
      defaultUnlocked: true,
    });
  }

  // --- Tab 6: ✨ 技能奇遇 (26 局内三选一技能 + 4 座奇遇祭坛) ---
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
      tags: [
        sk.isAwakeningCombo ? '🌟 觉醒合体卡' : '局内升级卡',
        sk.deltaChip,
      ],
      formula:
        reqLeft && reqRight
          ? {
              leftIcon: reqLeft.icon,
              leftLabel: `持有 ${reqLeft.name}`,
              rightIcon: reqRight.icon,
              rightLabel: `持有 ${reqRight.name}`,
              resultIcon: sk.icon,
              resultLabel: `解锁 ${sk.title}!`,
            }
          : undefined,
      statChips: [
        { label: '主效果', value: sk.deltaChip, tone: 'gold' },
        { label: '副词条', value: sk.subChip ?? '即时战力强化', tone: 'cyan' },
      ],
      counterBanner: sk.isAwakeningCombo
        ? '弹仓同时集齐上述两种前置魔球后，升级时将以超高权重刷出此神话合体卡！'
        : '战斗升级三选一时点击卡片右上角【?】可随时免误触检视流派搭配！',
      defaultUnlocked: !sk.isAwakeningCombo,
    });
  }

  for (const ev of ARCANE_EVENT_POOL) {
    entries.push({
      id: `event:${ev.eventId}`,
      category: 'roguelike',
      title: ev.title,
      subtitle: ev.subtitle,
      rarityTier: 'epic',
      icon: '⛩️',
      artPath: '/assets/diorama_event_altar.jpg',
      artAspect: 'square',
      tags: ['局内奇遇神龛', '第6/13波降临'],
      statChips: ev.choices.map((c) => ({
        label: `${c.icon}${c.title}`,
        value: c.rewardChip,
        tone: c.variant === 'gold' ? 'gold' : c.variant === 'crimson' ? 'rose' : 'emerald',
      })),
      counterBanner: '血量充裕时大胆选择高回报献祭；残血时可选绿色稳健祝福安全续航！',
      defaultUnlocked: true,
    });
  }

  // --- Tab 7: 👑 英灵秘宝 (6 星界英灵 + 6 概念礼装 + 4 魔宠 + 6 神话装备) ---
  for (const svId of ALL_SERVANT_IDS) {
    const sv = SERVANT_META[svId];
    entries.push({
      id: `servant:${svId}`,
      category: 'arsenal',
      title: sv.name,
      subtitle: `${'★'.repeat(sv.rarity)} ${sv.classLabel} · 宝具【${sv.npTrueName}】`,
      rarityTier: sv.rarity === 5 ? 'mythic' : 'legendary',
      icon: sv.classIcon,
      artPath: sv.portraitPath,
      artAspect: 'portrait',
      tags: [`${'★'.repeat(sv.rarity)} 英灵`, sv.classLabel, sv.cardLabel],
      statChips: [
        { label: '固有技能', value: sv.passive0Desc, tone: 'cyan' },
        { label: '1破解锁', value: sv.passive1Desc, tone: 'emerald' },
        { label: '3破觉醒', value: sv.passive3Desc, tone: 'gold' },
      ],
      threatBanner: `真名宝具【${sv.npTrueName}】：${sv.npSummary}`,
      counterBanner: sv.npOverchargeDesc,
      defaultUnlocked: svId === 'ruler_jeanne',
    });
  }

  for (const ceId of ALL_CRAFT_ESSENCE_IDS) {
    const ce = CRAFT_ESSENCE_META[ceId];
    entries.push({
      id: `ce:${ceId}`,
      category: 'arsenal',
      title: `礼装·${ce.name}`,
      subtitle: `${'★'.repeat(ce.rarity)} 概念礼装 · ${ce.shortChip(1)}`,
      rarityTier: ce.rarity === 5 ? 'mythic' : ce.rarity === 4 ? 'legendary' : 'rare',
      icon: '🎴',
      artPath: ce.artPath,
      artAspect: 'portrait',
      tags: [`${'★'.repeat(ce.rarity)} 概念礼装`, ce.shortChip(5)],
      statChips: [
        { label: '初始效果', value: ce.shortChip(1), tone: 'cyan' },
        { label: '★满破效果', value: ce.shortChip(5), tone: 'gold' },
        { label: '每级成长', value: `+${ce.atkPerLevel}攻 / +${ce.hpPerLevel}血`, tone: 'emerald' },
      ],
      counterBanner: ce.detailDesc(5),
      defaultUnlocked: false,
    });
  }

  for (const petId of ALL_PET_IDS) {
    const pet = PET_META[petId];
    entries.push({
      id: `pet:${petId}`,
      category: 'arsenal',
      title: `魔宠·${pet.name}`,
      subtitle: `${pet.passiveChip} · ${pet.activeChip}`,
      rarityTier: 'epic',
      icon: '🐾',
      artPath: pet.spritePath,
      artAspect: 'square',
      tags: ['伴飞助战魔宠', pet.passiveChip],
      statChips: [
        { label: '被动光环', value: pet.passiveChip, tone: 'gold' },
        { label: '主动助战', value: pet.activeChip, tone: 'cyan' },
        { label: '升级成长', value: '每级+5%全属性·+6%技伤', tone: 'emerald' },
      ],
      counterBanner: `解锁条件：通关第 ${pet.unlockChapter} 章后在【养成】页契约召唤并注入秘术晶石强化！`,
      defaultUnlocked: petId === 'ice_dragon',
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
      tags: ['6部位神装', g.epicAwakenChip],
      statChips: [
        { label: '基础白值', value: `+${g.baseStat} ${g.statType === 'atk' ? '攻击' : '生命'}`, tone: 'cyan' },
        { label: '史诗觉醒', value: g.epicAwakenChip, tone: 'purple' },
        { label: '神话倍率', value: '红装 ×4.35 倍白值', tone: 'gold' },
      ],
      counterBanner: '三件同部位同品阶装备可一键合成为更高阶神装，强化等级 100% 无损继承！',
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
  return CODEX_ENTRY_MAP.get(entryId);
}

export function getStarterDiscoveredCodexIds(save?: Partial<PersistentSave>): string[] {
  const set = new Set<string>();
  for (const entry of CODEX_ENTRIES) {
    if (entry.defaultUnlocked) {
      set.add(entry.id);
    }
  }
  if (save) {
    if (Array.isArray(save.discoveredCodexIds)) {
      for (const id of save.discoveredCodexIds) {
        if (CODEX_ENTRY_MAP.has(id)) set.add(id);
      }
    }
    if (save.servants) {
      for (const svId of Object.keys(save.servants)) {
        if (CODEX_ENTRY_MAP.has(`servant:${svId}`)) set.add(`servant:${svId}`);
      }
    }
    if (Array.isArray(save.craftEssences)) {
      for (const ce of save.craftEssences) {
        if (CODEX_ENTRY_MAP.has(`ce:${ce.ceId}`)) set.add(`ce:${ce.ceId}`);
      }
    }
    if (save.unlockedPets) {
      for (const [petId, lv] of Object.entries(save.unlockedPets)) {
        if ((lv ?? 0) > 0 && CODEX_ENTRY_MAP.has(`pet:${petId}`)) {
          set.add(`pet:${petId}`);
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

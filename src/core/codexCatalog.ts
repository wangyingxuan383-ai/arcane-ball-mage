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
  SkillSchoolTag,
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
// 《秘术弹珠法师》万象百科图鉴 & 悬浮检视注册表
// 所有词条由【连携公式卡 + 数值胶囊 + 威胁/反制提示】结构化呈现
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
// 18 种魔球全景视觉元数据（10 基础特殊球 + 8 双球精炼合体球，供百科与弹仓抽屉共用）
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
  'frostfire_orb',
  'railgun_pulse',
  'magma_drill',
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
    chip: '⚡+❄️ 4连跳群冻麻痹',
    schoolBadge: '🌟 觉醒合体',
    damageScaleLabel: '128% + 4链×84%',
    mechanicChip: '精炼合体 · 首撞必冻 + 4链45%冰封与麻痹',
    synergyTip: '消耗闪电+冰球精炼成型，群控麻痹清杂一体，雷霆圣裁官持盾额外增幅',
    recipe: ['lightning', 'ice'],
  },
  meteor: {
    kind: 'meteor',
    name: '陨星子母',
    icon: '☄️',
    colorHex: '#f97316',
    chip: '🔥+🫧 爆裂分火球',
    schoolBadge: '🌟 觉醒合体',
    damageScaleLabel: '128% + 溅射96% + 2子球×76%',
    mechanicChip: '精炼合体 · 3×3烈焰轰炸并分裂2颗爆炸迷你火球',
    synergyTip: '大面积挂灼烧削减敌军22%攻击力，并高频触发熔核劫火套地裂与融化核爆',
    recipe: ['fire', 'split'],
  },
  cross_laser: {
    kind: 'cross_laser',
    name: '圣十字光',
    icon: '💫',
    colorHex: '#fde047',
    chip: '💠+🔷 全屏十字光',
    schoolBadge: '🌟 觉醒合体',
    damageScaleLabel: '128% + 十字102%',
    mechanicChip: '精炼合体 · 每次碰撞同时轰出整排+整列十字圣光',
    synergyTip: '全屏十字扫荡+极速奥义回充，雷霆圣裁官持盾增伤且★5可直接升格发射',
    recipe: ['laser_h', 'laser_v'],
  },
  god_lance: {
    kind: 'god_lance',
    name: '弑神穿云',
    icon: '🏹',
    colorHex: '#fb7185',
    chip: '🔩+🎯 首领280%破盾',
    schoolBadge: '🌟 觉醒合体',
    damageScaleLabel: '首领280% / 常规160%',
    mechanicChip: '精炼合体 · 无视一切正面铁盾，撞墙自动锁死首领贯杀',
    synergyTip: '2×2 巨型首领韧性条与重盾阵线的头号克星，星辉学徒★5偶数回合第6球升格',
    recipe: ['drill', 'sniper'],
  },
  supernova: {
    kind: 'supernova',
    name: '坍缩新星',
    icon: '🌞',
    colorHex: '#f59e0b',
    chip: '🌀+🔥 535%日冕漩涡',
    schoolBadge: '🌟 觉醒合体',
    damageScaleLabel: '128% + 日冕535%',
    mechanicChip: '精炼合体 · 引力聚怪+超大日冕核爆+触发漩涡扩散',
    synergyTip: '单发最高倍率觉醒神球，对星辉棱卫160%破相伤并重创首领星辰韧性条！',
    recipe: ['blackhole', 'fire'],
  },
  frostfire_orb: {
    kind: 'frostfire_orb',
    name: '霜火融爆球',
    icon: '🧊',
    colorHex: '#38bdf8',
    chip: '❄️+🔥 3×3瞬发2.0×融化',
    schoolBadge: '🌟 觉醒合体',
    damageScaleLabel: '128%×2.0融化 + 溅射115%',
    mechanicChip: '精炼合体 · 3×3霜火聚爆必触发2.0×融化+灼烧寒霜',
    synergyTip: '自带冰火双相，无需前置冰冻即可瞬发双倍融化核爆，对已灼烧目标同步触发漩涡！',
    recipe: ['ice', 'fire'],
  },
  railgun_pulse: {
    kind: 'railgun_pulse',
    name: '磁轨脉冲球',
    icon: '🌩️',
    colorHex: '#22d3ee',
    chip: '⚡+💠 电磁横炮+4链超导',
    schoolBadge: '🌟 觉醒合体',
    damageScaleLabel: '128% + 横炮92% + 4链×84%',
    mechanicChip: '精炼合体 · 横贯电磁炮 + 4目标超导麻痹连锁雷击',
    synergyTip: '瞬发超导碎甲与2回合雷电麻痹(-20%敌攻)，对星辉棱卫160%破相并享圣裁官护盾增幅！',
    recipe: ['lightning', 'laser_h'],
  },
  magma_drill: {
    kind: 'magma_drill',
    name: '熔芯破城钻',
    icon: '🌋',
    colorHex: '#fb923c',
    chip: '🔩+🔥 破盾贯列+80%削韧',
    schoolBadge: '🌟 觉醒合体',
    damageScaleLabel: '152%破甲贯列 + 熔渣溅射55%',
    mechanicChip: '精炼合体 · 破盾钻穿整列引燃重度灼烧，首领削韧+80%',
    synergyTip: '无视正面铁盾与石化硬甲，一路贯穿整列附加3回合猛烈灼烧并瞬间击碎首领韧性条！',
    recipe: ['drill', 'fire'],
  },
};

// ============================================================================
// 17 类棋盘战术互动机关（7 通用机关 + 10 秘境专属地形） & 3 大元素连携反应词典
// ============================================================================

export interface BoardPropGuideDef {
  name: string;
  icon: string;
  chip: string;
  mechanic: string;
  tip: string;
  realmRealmTag?: string;
  formula?: CodexFormulaBlock;
}

export const BOARD_PROP_META: Record<BoardPropKind, BoardPropGuideDef> = {
  prism_bumper: {
    name: '折射增伤棱镜',
    icon: '🔀',
    chip: '碰撞弹射·该球伤+22%',
    mechanic: '弹珠撞击棱镜折射变向，并提升该球本回合 22% 伤害',
    tip: '瞄准棱镜将弹珠折向敌阵侧后方，可顺势触发 145%+ 背刺暴伤。',
  },
  powder_keg: {
    name: '炼金炸药桶',
    icon: '💣',
    chip: '1击引爆·3×3高伤削韧',
    mechanic: '任意弹珠触碰即刻引爆 3×3 范围火伤、附加灼烧并大幅削减首领韧性',
    tip: '优先击中怪群或首领身旁的炸药桶，可连环引爆抱弹火蝠高效清场。',
  },
  clone_gate: {
    name: '秘术倍增门',
    icon: '🌀',
    chip: '穿过即复制+1同种球',
    mechanic: '每颗未复制弹珠穿过光门时，当场分裂复制 +1 颗同属性魔球',
    tip: '让双球觉醒魔球穿过倍增门，弹幕火力与奥义充能同步倍增。',
  },
  stone_pillar: {
    name: '远古符文石柱',
    icon: '🧱',
    chip: '3撞击碎·造弹射窄廊',
    mechanic: '阻挡弹珠构成高连击折射走廊，撞满 3 次碎裂掉落金币与奥义魔力',
    tip: '利用石柱与墙壁夹角引导弹珠折射，单回合可打出高额连击。',
  },
  portal_in: {
    name: '空间虫洞入口',
    icon: '🌌',
    chip: '前排吸入·跃迁敌阵后排',
    mechanic: '与虫洞出口成对生成；弹珠射入前排入口将瞬移至后排顶壁出口倾泻背刺',
    tip: '对准前排虫洞入口发射，可将弹幕直接送至敌阵头顶触发背刺与削韧。',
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
    chip: '顶壁喷射·锁入后排走廊',
    mechanic: '悬停于怪物后排上方，将跃迁而出的弹珠斜向喷射入顶墙走廊',
    tip: '配合幻影神行战靴或暗影背刺刃遗物，出洞弹珠伤害与暴击率进一步提升。',
    formula: {
      leftIcon: '🌌',
      leftLabel: '入口吸入弹幕',
      rightIcon: '🪐',
      rightLabel: '顶壁斜向喷射',
      resultIcon: '💥',
      resultLabel: '顶廊多段连击',
    },
  },
  heal_crystal: {
    name: '圣泉水晶',
    icon: '💚',
    chip: '碰撞回4%血(溢转盾)+8%魔力',
    mechanic: '弹珠每次撞击圣泉水晶恢复法师 4% 最大生命（满血溢出转化为护盾）并充能 +4% 奥义',
    tip: '高压波次瞄准圣泉水晶连续弹射，快速稳住血盾并积蓄 200% 超载奥义。',
    formula: {
      leftIcon: '🔮',
      leftLabel: '连续碰撞水晶',
      rightIcon: '💚',
      rightLabel: '回4%血转护盾',
      resultIcon: '⚡',
      resultLabel: '+4%魔力充能',
    },
  },
  spike_grate: {
    name: '地刺铁栅',
    icon: '⚙️',
    chip: '第1界·踏入穿刺削韧',
    realmRealmTag: '第1界·幽暗石牢',
    mechanic: '穿透地形：弹珠无阻穿过，怪物行军踏入铁栅时受穿刺伤害并削减韧性',
    tip: '冻结或击退铁栅上的魔物令其反复踏刺，对黑铁狱卒与牛头首领尤为有效。',
    formula: {
      leftIcon: '👹',
      leftLabel: '魔物行军踏入',
      rightIcon: '⚙️',
      rightLabel: '地刺铁栅穿刺',
      resultIcon: '🔨',
      resultLabel: '穿刺伤+削韧',
    },
  },
  ice_wall: {
    name: '极寒冰墙',
    icon: '🧊',
    chip: '第2界·2撞反弹冰附魔',
    realmRealmTag: '第2界·凛冬古墓',
    mechanic: '2耐久实体地形：撞击反弹并赋予该弹珠本回合寒冰冻结附魔',
    tip: '借冰墙将普通弹珠染上寒霜，再衔接火球或闪电球即可触发融化与超导。',
    formula: {
      leftIcon: '🔮',
      leftLabel: '弹珠撞击冰墙',
      rightIcon: '🧊',
      rightLabel: '反弹+寒冰附魔',
      resultIcon: '❄️',
      resultLabel: '命中冻结敌阵',
    },
  },
  lava_vent: {
    name: '熔岩喷口',
    icon: '🌋',
    chip: '第3界·穿口烈焰溅射',
    realmRealmTag: '第3界·炽焰矿坑',
    mechanic: '穿透地形：弹珠穿过获得本回合烈焰附魔，命中溅射热浪并回合末灼烧邻怪',
    tip: '瞄准熔岩喷口贯射怪群，可成片点燃敌阵并引爆灰烬火种连锁反应。',
    formula: {
      leftIcon: '🔮',
      leftLabel: '弹珠穿过喷口',
      rightIcon: '🌋',
      rightLabel: '赋予烈焰附魔',
      resultIcon: '🔥',
      resultLabel: '溅射+灼烧邻怪',
    },
  },
  vine_snare: {
    name: '缠绕藤网',
    icon: '🌿',
    chip: '第4界·穿网定身邻怪',
    realmRealmTag: '第4界·迷雾神庙',
    mechanic: '穿透地形：弹珠穿过激活荆棘，将周围 1 格内的魔物定身禁足 1 回合',
    tip: '前排逼近红线时射穿藤网，可成片阻截近战魔物与古藤树精推进步伐。',
    formula: {
      leftIcon: '🔮',
      leftLabel: '弹珠穿过藤网',
      rightIcon: '🌿',
      rightLabel: '荆棘蔓生缠绕',
      resultIcon: '⛓️',
      resultLabel: '邻怪定身1回合',
    },
  },
  blood_altar: {
    name: '猩红祭坛',
    icon: '🩸',
    chip: '第5界·2撞斩杀残血回血',
    realmRealmTag: '第5界·永夜王座',
    mechanic: '2耐久实体地形：撞击对全场最低血敌人降下猩红裁决并为法师回复 2% 生命',
    tip: '后排藏有残血猩红祭司或萨满时，直接敲击祭坛即可隔空完成收割与续航。',
    formula: {
      leftIcon: '🔮',
      leftLabel: '撞击猩红祭坛',
      rightIcon: '🩸',
      rightLabel: '锁定全场残血',
      resultIcon: '⚡',
      resultLabel: '远程斩杀+回血',
    },
  },
  star_mirror: {
    name: '分光星镜',
    icon: '✨',
    chip: '第6界·3撞反弹横光束',
    realmRealmTag: '第6界·星界浮岛',
    mechanic: '3耐久实体地形：每次撞击反弹并额外发射一道贯穿整排的星辉光束',
    tip: '星辉棱卫惧怕激光伤害，连续撞击星镜扫射整排可迅速瓦解其相位减伤。',
    formula: {
      leftIcon: '🔮',
      leftLabel: '撞击分光星镜',
      rightIcon: '✨',
      rightLabel: '折射+横向光束',
      resultIcon: '💠',
      resultLabel: '整排破相扫射',
    },
  },
  tide_geyser: {
    name: '潮汐水柱',
    icon: '🌊',
    chip: '第7界·2撞水浪冲退列',
    realmRealmTag: '第7界·深海沉城',
    mechanic: '2耐久实体地形：撞击掀起高压水浪，将同列上方普通魔物冲退 1 格',
    tip: '当重甲怪群压至底线前，撞击潮汐水柱可强行将其推回安全距离。',
    formula: {
      leftIcon: '🔮',
      leftLabel: '撞击潮汐水柱',
      rightIcon: '🌊',
      rightLabel: '掀起高压水浪',
      resultIcon: '⬆️',
      resultLabel: '同列冲退1格',
    },
  },
  sand_vortex: {
    name: '流沙漩涡',
    icon: '🌪️',
    chip: '第8界·穿涡聚拢3×3怪',
    realmRealmTag: '第8界·流沙王陵',
    mechanic: '穿透地形：弹珠穿过激发流沙引力，将 3×3 范围非首领魔物聚向中心列',
    tip: '先穿流沙漩涡将黄金圣甲虫聚成一团，再接火球或炸药桶一击清灭虫群。',
    formula: {
      leftIcon: '🔮',
      leftLabel: '穿过流沙漩涡',
      rightIcon: '🌪️',
      rightLabel: '3×3流沙牵引',
      resultIcon: '💥',
      resultLabel: '聚怪集中爆破',
    },
  },
  tesla_coil: {
    name: '超导磁暴塔',
    icon: '⚡',
    chip: '第9界·3撞劈双链闪电',
    realmRealmTag: '第9界·发条雷城',
    mechanic: '3耐久实体地形：每次撞击向最近 2 名敌人劈下 95% 倍率的连锁闪电',
    tip: '搭配冰封球先手冻结敌群，撞击磁暴塔即可高频触发超导碎甲与电爆连锁。',
    formula: {
      leftIcon: '🔮',
      leftLabel: '撞击磁暴塔',
      rightIcon: '⚡',
      rightLabel: '双目标95%落雷',
      resultIcon: '🌩️',
      resultLabel: '高频触发超导',
    },
  },
  gravity_well: {
    name: '坍缩奇点井',
    icon: '🕳️',
    chip: '第10界·穿井+28%伤锁高危',
    realmRealmTag: '第10界·虚空裂隙',
    mechanic: '穿透地形：弹珠穿过增伤 +28%，并自动弯折轨线锁定最近高危目标',
    tip: '把整串弹幕射入奇点井，全数化作高伤制导弹直扑后排虚空掠食者与首领。',
    formula: {
      leftIcon: '🔮',
      leftLabel: '穿过奇点井',
      rightIcon: '🕳️',
      rightLabel: '增伤28%+导引',
      resultIcon: '🎯',
      resultLabel: '自动锁杀高危',
    },
  },
};

export const PROP_GUIDES = BOARD_PROP_META;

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
    tip: '冰晶幼龙或冰封寒球先手冻怪，火球跟进即可打出 1.8 倍融化爆发与破韧。',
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
    tip: '专克高血首领、深渊海妖水盾与石像鬼石化甲，挂上超导后再开奥义收益极高。',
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
    tip: '先用爆裂火球或炸药桶挂灼烧，再用分裂球或圣十字光点燃整片敌阵。',
  },
};

// ============================================================================
// 25 种怪物与巨型首领战术指南（10 基础怪 + 10 秘境专属怪 + 5 大 2×2 首领）
// ============================================================================

export interface MonsterTacticalGuideDef {
  roleChip: string;
  weaknessChip: string;
  breakOrTraitChip: string;
  threat: string;
  counter: string;
  rarity: CodexEntryDef['rarityTier'];
}

export const MONSTER_TACTICAL_GUIDE: Record<MonsterKind, MonsterTacticalGuideDef> = {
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
    threat: '下方正面直击仅受 30% 伤害，强行阻截正面直射弹幕',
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
    counter: '优先集火目标，用🎯追踪狙击、棱镜折射或雷鸣星枭落雷先行秒杀',
    rarity: 'rare',
  },
  fire_bat: {
    roleChip: '亡语3×3自爆火蝠',
    weaknessChip: '击杀触发连环殉爆',
    breakOrTraitChip: '高速逼近 · 亡语火海',
    threat: '飞行逼近速度快，抵达底线前高危红框极具威胁',
    counter: '移动火药桶，优先点爆怪群中央的火蝠可连环炸伤整片敌阵',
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
    weaknessChip: '多段连击速杀爆财宝',
    breakOrTraitChip: '倒计时潜逃 · 丰厚秘宝',
    threat: '不主动攻击，但倒计时 3 回合归零后会携财宝逃离战场',
    counter: '集火速杀必掉落大量金币、宝石与秘术晶石，切勿放跑',
    rarity: 'legendary',
  },
  gargoyle: {
    roleChip: '偶回合65%石化甲',
    weaknessChip: '⚡超导碎甲直接震碎石化',
    breakOrTraitChip: '石化硬甲 · 破石突进',
    threat: '石化态减伤 65% 难以正面强杀，解除石化后跨步突进',
    counter: '触发⚡超导碎甲可直接震碎石化，或用🔩破盾钻头无视石化减伤',
    rarity: 'epic',
  },
  void_assassin: {
    roleChip: '受击瞬移闪避客',
    weaknessChip: '惧怕全排激光与连锁闪电',
    breakOrTraitChip: '首击瞬移 · 闪避直射',
    threat: '每回合首次受击会向空列瞬移闪身，令后续直线弹幕落空',
    counter: '用💠横扫激光、⚡闪电链或分裂弹幕覆盖全排，封锁闪避空间',
    rarity: 'epic',
  },
  jailer_warden: {
    roleChip: '第1界·重铐巡守卫',
    weaknessChip: '墙反弹珠造成180%伤害',
    breakOrTraitChip: '幽暗石牢专属 · 惧怕借墙折射',
    threat: '身披厚重黑铁枷甲镇守前排，正面平射消耗效率偏低',
    counter: '拖向左右石墙借反弹切入，每颗墙反弹珠均可对其造成 180% 重创',
    rarity: 'rare',
  },
  frost_revenant: {
    roleChip: '第2界·霜甲免控亡魂',
    weaknessChip: '火系与融化双倍克制',
    breakOrTraitChip: '凛冬古墓专属 · 首击霜甲护体',
    threat: '初始披挂极寒霜甲免疫冻结并减免伤害，常规寒冰控场难以奏效',
    counter: '派出灰烬炎术士或用爆裂火球、炼金炸药桶轰击，触发双倍破甲融化',
    rarity: 'rare',
  },
  magma_beetle: {
    roleChip: '第3界·狂暴余烬甲虫',
    weaknessChip: '冰封控杀引爆亡语灼邻',
    breakOrTraitChip: '炽焰矿坑专属 · 半血加速亡语溅火',
    threat: '生命降至半血以下会狂暴提速冲锋，直逼底线高危红格',
    counter: '用冰封寒球冻结控住并在怪群中击杀，借其亡语余烬反烧周围敌军',
    rarity: 'rare',
  },
  thorn_treant: {
    roleChip: '第4界·自愈古藤树精',
    weaknessChip: '灼烧禁疗且承伤+60%',
    breakOrTraitChip: '迷雾神庙专属 · 回合自愈再生',
    threat: '每回合自动恢复 10% 已损生命，拖延越久防线越难突破',
    counter: '一旦挂上火焰灼烧即可彻底断绝其自愈，并令其额外承受 60% 伤害',
    rarity: 'epic',
  },
  blood_cultist: {
    roleChip: '第5界·远程汲血祭司',
    weaknessChip: '惧怕追踪狙击与祭坛斩杀',
    breakOrTraitChip: '永夜王座专属 · 汲血法球回血',
    threat: '在后排投射猩红汲血法球，命中法师伤害生命的同时恢复自身血量',
    counter: '张开护盾抵挡汲血，并用追踪狙击球、穿墙折射或猩红祭坛优先点杀',
    rarity: 'epic',
  },
  astral_sentinel: {
    roleChip: '第6界·奇偶相位棱卫',
    weaknessChip: '激光与奇次受击160%破相伤',
    breakOrTraitChip: '星界浮岛专属 · 偶次相位减伤55%',
    threat: '相位护盾在偶次受击时减伤 55%，单纯堆叠低伤散弹易被抵消',
    counter: '撞击分光星镜或发射横纵激光，光束与奇次重击均可打出 160% 破相伤害',
    rarity: 'epic',
  },
  tide_siren: {
    roleChip: '第7界·水盾护佑海妖',
    weaknessChip: '闪电链与超导瞬破水盾',
    breakOrTraitChip: '深海沉城专属 · 周期群体套盾',
    threat: '周期吟唱海潮为邻近魔物披挂护盾，掩护前排步步紧逼',
    counter: '发射闪电魔球或触发超导碎甲，电流可瞬间击穿水盾并传导重创邻怪',
    rarity: 'epic',
  },
  sand_scarab: {
    roleChip: '第8界·亡语分裂甲虫',
    weaknessChip: '范围爆炸一击清灭虫群',
    breakOrTraitChip: '流沙王陵专属 · 亡语派生小甲虫',
    threat: '单体普攻将其击杀时会分裂出残血小甲虫继续推进堵路',
    counter: '借流沙漩涡聚拢后用爆裂火球、黑洞或亡语爆破范围轰击，一击清净',
    rarity: 'rare',
  },
  clockwork_automaton: {
    roleChip: '第9界·过载磁暴机偶',
    weaknessChip: '冰冻或破防触发过载电爆',
    breakOrTraitChip: '发条雷城专属 · 受控电爆震邻',
    threat: '精密黄铜重甲血厚攻稳，成列推进时压迫感十足',
    counter: '用冰封寒球或冰晶幼龙冻结机偶，立即诱发内部短路电爆震伤周围敌群',
    rarity: 'epic',
  },
  void_reaver: {
    roleChip: '第10界·虚空折跃猎手',
    weaknessChip: '冰封禁闪或全排范围覆盖',
    breakOrTraitChip: '虚空裂隙专属 · 45%血受击瞬移换列',
    threat: '跌至 45% 血以下时受击瞬移换列规避追击，随后高速逼近底线扑击',
    counter: '先用寒冰冻结封锁折跃，或借助坍缩奇点井引导黑洞球、火球与激光覆盖追击',
    rarity: 'legendary',
  },
  boss_minotaur: {
    roleChip: '2×2 碎岩重锤魔王',
    weaknessChip: '韧性弱点：冰雷控场/重炮削韧',
    breakOrTraitChip: '破防175%易伤 · 50%血狂怒掷双炸药桶',
    threat: '星辰韧性未破时锁定双列重锤轰击；50%血二阶段狂怒伤害提升并向场中投掷2桶炼金炸药桶。',
    counter: '选艾伦/瑟琳享1.25×克制；半血变招时反向引爆牛魔投掷的炸药桶或开超载奥义击碎韧性条，享175%瘫痪易伤。',
    rarity: 'mythic',
  },
  boss_dragon: {
    roleChip: '2×2 凛冬吐息骨龙',
    weaknessChip: '韧性弱点：劫火融化/圣光激光',
    breakOrTraitChip: '破防175%易伤 · 50%血寒息减球+升石柱棱镜',
    threat: '拥有厚重星辰韧性条；50%血二阶段凛冬暴走，释放寒息削减下回发球数并升起石柱与折射棱镜。',
    counter: '选凯尔/瓦伦享1.25×克制；借棱镜折射火球触发1.8×融化爆发，或释放奥义清寒息击碎韧性条瘫痪断招。',
    rarity: 'mythic',
  },
  boss_lich: {
    roleChip: '2×2 亡灵统御巫妖',
    weaknessChip: '韧性弱点：十字圣光/天火群爆',
    breakOrTraitChip: '破防175%易伤 · 50%血唤射手与萨满护法',
    threat: '星辰韧性护体；50%血二阶段永夜狂怒，在两侧召唤骷髅神射手与哥布林萨满狙击并回血护法。',
    counter: '选艾伦/凯尔/瓦伦享1.25×克制；二阶段变招时用圣十字光或超载奥义清扫护法并削空韧性条，趁175%易伤集火击败。',
    rarity: 'mythic',
  },
  boss_golem: {
    roleChip: '2×2 星核筑墙巨像',
    weaknessChip: '韧性弱点：钻头穿甲/背刺/引力聚爆',
    breakOrTraitChip: '破防175%易伤 · 50%血套圣盾升石柱棱镜',
    threat: '高额星辰韧性值；50%血二阶段星核超载，披挂秘法圣盾并升起远古石柱与折射棱镜封堵直射。',
    counter: '选夜刃/露娜享1.25×克制；先用多段弹幕或奥义破除圣盾，再借石柱与空间虫洞绕入顶壁走廊连击破韧。',
    rarity: 'mythic',
  },
  boss_pharaoh: {
    roleChip: '2×2 黄金神罚法老',
    weaknessChip: '韧性弱点：超导碎甲/多球星轨连击',
    breakOrTraitChip: '破防175%易伤 · 50%血开虫洞唤宝箱怪',
    threat: '星辰韧性加持并周期唤禁卫；50%血二阶段黄金狂怒，开启空间虫洞、召唤贪婪宝箱怪并强化神罚轰击。',
    counter: '选瑟琳/夜刃/露娜享1.25×克制；利用法老开启的空间虫洞全弹绕后背刺，速杀宝箱怪蓄200%超载破韧反制。',
    rarity: 'mythic',
  },
};

export const BESTIARY_GUIDES = MONSTER_TACTICAL_GUIDE;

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
      threatBanner: '正面直射持盾兽人会被铁盾格挡减免大量伤害。',
      counterBanner: '借左右石墙、折射棱镜或空间虫洞绕至敌阵背后，触发高额背刺暴伤。',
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
      threatBanner: '所有 2×2 首领降至 50% 血量会触发【二阶段狂怒变招】，召唤护卫并高频锁定轰炸。',
      counterBanner: '保留高削韧魔球或 200% 超载奥义，在首领蓄力回合一举击碎韧性条完成断招。',
      defaultUnlocked: true,
    },
    {
      id: 'rule:overcharge_ult',
      category: 'rules',
      title: '双段超载秘术奥义',
      subtitle: '6位法师各怀绝技，满100%即刻释放，蓄至200%解锁高阶超载形态',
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
      counterBanner: '急需救场在 100% 即可果断释放；战况可控时蓄满 200% 超载可召唤倍增门、虫洞或追加齐射。',
      defaultUnlocked: true,
    },
    {
      id: 'rule:deck_workshop',
      category: 'rules',
      title: '弹仓精炼删球与双球合体',
      subtitle: '奇遇工坊与8大双球合体：消耗2颗前置球浓缩化为高倍率觉醒神球',
      rarityTier: 'epic',
      icon: '⚒️',
      tags: ['精炼浓缩弹仓', '8大双球合体'],
      formula: {
        leftIcon: '⚒️',
        leftLabel: '双球合体/删普球',
        rightIcon: '🔮',
        rightLabel: '浓缩高质弹仓',
        resultIcon: '🌟',
        resultLabel: '合体倍率+28%',
      },
      statChips: [
        { label: '降临波次', value: '第4/5波与第9/11波', tone: 'purple' },
        { label: '合体精炼', value: '融2颗基础球得觉醒球', tone: 'gold' },
        { label: '高阶奇遇', value: '删球/染色/复刻/遗物', tone: 'emerald' },
      ],
      counterBanner: '双球觉醒合体会自动融合消耗两颗前置基础球，浓缩弹仓密度并大幅提升单球爆发。',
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
        { label: '强化继承', value: '换装自动继承强化', tone: 'emerald' },
      ],
      counterBanner: '闲置低阶装备可熔炼为秘术晶石，用于定向洗练副词条并凑齐 4 件套共鸣。',
      defaultUnlocked: true,
    },
    {
      id: 'rule:shallow_angle_guard',
      category: 'rules',
      title: '弹射走廊防卡法则',
      subtitle: '拉线预判多段折射，首球落点决定法师走位，智能修正极浅平弹角',
      rarityTier: 'common',
      icon: '📐',
      tags: ['首球落点走位', '浅角智能修正'],
      formula: {
        leftIcon: '👆',
        leftLabel: '拖拽反射珠链',
        rightIcon: '🧱',
        rightLabel: '射入顶壁窄廊',
        resultIcon: '🔥',
        resultLabel: '高速多段清场',
      },
      statChips: [
        { label: '法师移位', value: '追随首球落点接球', tone: 'emerald' },
        { label: '浅角保护', value: '连续平弹自动微偏', tone: 'cyan' },
        { label: '随时收球', value: '右上角一键提前召回', tone: 'gold' },
      ],
      counterBanner: '既可利用顶墙走廊打出密集连击，又可随时点击收球按钮快速推进下一回合。',
      defaultUnlocked: true,
    },
    {
      id: 'rule:clutch_gate',
      category: 'rules',
      title: '红线预警绝境锁血',
      subtitle: '血条实时条纹预告总承伤，半血以上受致命伤保留 5% 生命',
      rarityTier: 'rare',
      icon: '🛡️',
      tags: ['承伤条纹预告', '绝境锁血留5%生命'],
      statChips: [
        { label: '红白瞄准', value: '远程怪本回合开火', tone: 'rose' },
        { label: '底线红框', value: '下压踏线近身重击', tone: 'rose' },
        { label: '锁血保护', value: '半血以上免死留5%生命', tone: 'emerald' },
      ],
      threatBanner: '底部血条红黄斜纹会精确计算护盾抵扣后的本回合预计掉血量。',
      counterBanner: '出现【致死危机】时及时释放法师奥义控场，或撞击圣泉水晶叠盾化解。',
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

  // --- Tab 4: 👹 魔物首领 (10 基础战术怪 + 10 秘境专属机制怪 + 5 巨型首领) ---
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
    'jailer_warden',
    'frost_revenant',
    'magma_beetle',
    'thorn_treant',
    'blood_cultist',
    'astral_sentinel',
    'tide_siren',
    'sand_scarab',
    'clockwork_automaton',
    'void_reaver',
    'boss_minotaur',
    'boss_dragon',
    'boss_lich',
    'boss_golem',
    'boss_pharaoh',
  ];

  const realmExclusiveMonsters = new Set<MonsterKind>([
    'jailer_warden',
    'frost_revenant',
    'magma_beetle',
    'thorn_treant',
    'blood_cultist',
    'astral_sentinel',
    'tide_siren',
    'sand_scarab',
    'clockwork_automaton',
    'void_reaver',
  ]);

  for (const mKind of monsterOrder) {
    const meta = MONSTER_META[mKind];
    const guide = MONSTER_TACTICAL_GUIDE[mKind];
    const isBoss = Boolean(meta.isBoss);
    const isRealmSignature = realmExclusiveMonsters.has(mKind);

    entries.push({
      id: `monster:${mKind}`,
      category: 'bestiary',
      title: meta.name,
      subtitle: isBoss ? `${guide.roleChip} · ${guide.breakOrTraitChip}` : guide.roleChip,
      rarityTier: guide.rarity,
      icon: isBoss ? '👑' : isRealmSignature ? '🧿' : '👹',
      artPath: meta.spritePath,
      artAspect: 'square',
      tags: [
        isBoss ? '👑2×2巨型首领' : isRealmSignature ? '🧿十界专属魔物' : '⚔️战术魔物',
        guide.weaknessChip,
      ],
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
        mKind === 'jailer_warden' ||
        mKind === 'boss_minotaur',
    });
  }

  // --- Tab 5: 🔀 机关词缀 (17 棋盘机关 + 4 精英词缀 + 6 秘境天象词缀) ---
  const allPropOrder: BoardPropKind[] = [
    'prism_bumper',
    'powder_keg',
    'clone_gate',
    'stone_pillar',
    'portal_in',
    'portal_out',
    'heal_crystal',
    'spike_grate',
    'ice_wall',
    'lava_vent',
    'vine_snare',
    'blood_altar',
    'star_mirror',
    'tide_geyser',
    'sand_vortex',
    'tesla_coil',
    'gravity_well',
  ];

  for (const pKind of allPropOrder) {
    const p = BOARD_PROP_META[pKind];
    const isPortalOrHeal =
      pKind === 'portal_in' || pKind === 'portal_out' || pKind === 'heal_crystal';
    const isRealmProp = Boolean(p.realmRealmTag);
    entries.push({
      id: `prop:${pKind}`,
      category: 'mechanics',
      title: p.name,
      subtitle: p.chip,
      rarityTier: isPortalOrHeal ? 'legendary' : isRealmProp ? 'epic' : 'rare',
      icon: p.icon,
      tags: [p.realmRealmTag ?? '棋盘战术机关', p.chip],
      formula: p.formula,
      statChips: [
        {
          label: '机关定位',
          value: p.realmRealmTag
            ? `${p.realmRealmTag}专属地形`
            : isPortalOrHeal
              ? '高阶奇术机关'
              : '通用战场机关',
          tone: 'cyan',
        },
        { label: '触发方式', value: p.mechanic, tone: 'emerald' },
      ],
      counterBanner: p.tip,
      defaultUnlocked: !isRealmProp || pKind === 'spike_grate',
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
      threatBanner: `携带【${af.icon}${af.name}】印记的精英怪血厚攻高，切忌放任逼近底线。`,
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
          ? '铁壁防线章节中侧后背刺暴伤提升至 170%+，派出暗影诡术师或借墙折射效率倍增。'
          : modId === 'treasure_trove'
            ? '贪婪宝箱怪高频出没且金币掉落 +40%，携带招财金灵可积累丰厚养成资源。'
            : `顺应【${mod.name}】驻场机关搭配出战法师与魔球，可显著提升推图效率。`,
      defaultUnlocked: modId === 'prism_labyrinth' || modId === 'storm_magnet',
    });
  }

  // --- Tab 6: ✨ 技能遗物 (42 局内技能卡 + 12 局内秘术遗物 + 12 秘术工坊奇遇) ---
  const schoolBadgeMap: Record<SkillSchoolTag, string> = {
    frost: '❄️极寒流派',
    fire: '🔥劫火流派',
    thunder: '⚡雷光流派',
    split: '🫧裂变流派',
    pierce: '🗡️穿刺流派',
    aegis: '🛡️圣盾流派',
  };

  for (const sk of SKILL_UPGRADES) {
    const reqLeft = sk.comboRequires ? BALL_VISUAL_META[sk.comboRequires[0]] : null;
    const reqRight = sk.comboRequires ? BALL_VISUAL_META[sk.comboRequires[1]] : null;
    const schoolLabel = sk.schoolTag ? schoolBadgeMap[sk.schoolTag] : '通用构筑';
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
        sk.isAwakeningCombo ? '🌟 双球觉醒卡' : schoolLabel,
        sk.deltaChip,
      ],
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
        { label: '构筑流派', value: schoolLabel, tone: 'purple' },
        { label: '战术说明', value: sk.subChip ?? '即时战力强化', tone: 'cyan' },
      ],
      counterBanner: sk.isAwakeningCombo
        ? '弹仓同时拥有上述两种前置魔球后，升级三选一将以高权重刷出此觉醒合体卡。'
        : '升级三选一时点击图标右上角【?】可随时检视技能效果与流派协同路线。',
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

  const eventIconById: Record<string, string> = {
    workshop_deck_forge: '⚒️',
    sanctuary_blood_pact: '⛩️',
    chrono_observatory: '🔭',
    alchemist_transmute: '⚗️',
    mirror_cloning_vat: '🪞',
    titan_anvil: '🔨',
    shadow_sharpening: '🗡️',
    storm_capacitor: '🧲',
    blood_chalice_altar: '🍷',
    chrono_prism_loom: '⏳',
    glacial_fountain: '🧊',
    dragon_hoard_vault: '🐉',
  };

  for (const ev of ARCANE_WORKSHOP_EVENTS) {
    entries.push({
      id: `event:${ev.eventId}`,
      category: 'roguelike',
      title: ev.title,
      subtitle: ev.subtitle,
      rarityTier: 'legendary',
      icon: eventIconById[ev.eventId] ?? ev.choices[0].icon ?? '⛩️',
      artPath: '/assets/diorama_event_altar.jpg',
      artAspect: 'square',
      tags: ['秘术工坊奇遇', '中盘奇遇降临'],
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
      counterBanner: '状态充沛时可提纯弹仓、染色复刻或签下遗物契约；残血承压时可选择圣泉疗愈与护盾稳固战线。',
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
      counterBanner: '三件同部位同品阶装备可一键三合一升阶，换装时强化等级自动继承。',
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

import {
  type BallKind,
  type BoardPropKind,
  type ChapterModifierId,
  type CodexCategoryId,
  type ElementalReactionKind,
  type EliteAffixId,
  type GearSlotId,
  type MonsterKind,
  type PersistentSave,
  type SkillSchoolTag,
  TOTAL_CAMPAIGN_CHAPTERS,
} from './contracts';
import {
  ALL_PET_IDS,
  CHAPTER_WAVE_THEME_META,
  CHAPTER_WAVE_THEME_ROTATION,
  REALM_BOSS_ECHO_META,
  ENDLESS_CURSE_CYCLE,
  ENDLESS_CURSE_FLOOR_INTERVAL,
  REALM_CONFIGS,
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
  subGroup?: string;
  title: string;
  subtitle: string;
  rarityTier: 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';
  icon: string;
  artPath?: string;
  artAspect?: 'square' | 'portrait';
  tags: string[];
  formula?: CodexFormulaBlock;
  statChips: CodexStatChip[];
  detailBody?: string;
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
  { id: 'guide', label: '玩法指南', shortLabel: '指南', icon: '📘' },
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
    chip: '碰撞回4%血(溢转盾)+4%魔力',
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
      resultLabel: '35%范围爆+麻痹易伤',
    },
    multiplierChip: '35% 范围冰雷爆破',
    effectChip: '2回合麻痹与易伤 · 瞬间震碎石像鬼石化甲',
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
    breakOrTraitChip: '每回合交替3列重锤/熔岩震波 · 50%血狂怒升石柱',
    threat: '每回合都会行动：交替发动【3列锁定重锤（闪避仍受25%余波）】与【熔岩地震波+落石柱】；50%血二阶段进入血怒并升起两座阻挡石柱。',
    counter: '选艾伦/瑟琳享1.25×克制；在红列重锤回合利用左下战术滑步跳出3列范围仅吃25%余波，并用高频削韧或200%超载奥义击碎韧性条打断！',
    rarity: 'mythic',
  },
  boss_dragon: {
    roleChip: '2×2 凛冬吐息骨龙',
    weaknessChip: '韧性弱点：劫火融化/圣光激光',
    breakOrTraitChip: '每回合交替3列重砸/凛霜龙息 · 50%血冰墙+冰霜女巫',
    threat: '每回合交替发动【3列重击】与【凛霜龙息（冰寒减球）】；50%血二阶段寒息封锁并升起双极寒冰墙、召唤冰霜女巫助阵。',
    counter: '选凯尔/瓦伦享1.25×克制；火球与融化核爆可高速削韧，或开启专属奥义瞬间清零寒息减球状态并瘫痪断招！',
    rarity: 'mythic',
  },
  boss_lich: {
    roleChip: '2×2 亡灵统御巫妖',
    weaknessChip: '韧性弱点：十字圣光/天火群爆',
    breakOrTraitChip: '每回合交替3列轰击/噬魂唤怪 · 50%血回韧+双护法',
    threat: '每回合交替【3列死灵重击】与【冥界噬魂箭+召唤射手/萨满】；50%血二阶段回复30%星辰韧性并在两侧召唤亡灵法师与治疗萨满。',
    counter: '选艾伦/凯尔/瓦伦享1.25×克制；优先用圣十字光、追踪狙击或群攻奥义同时扫清后排萨满并击碎巫妖韧性条！',
    rarity: 'mythic',
  },
  boss_golem: {
    roleChip: '2×2 星核筑墙巨像',
    weaknessChip: '韧性弱点：钻头穿甲/背刺/引力聚爆',
    breakOrTraitChip: '每回合交替3列重压/光束+圣盾 · 50%血回韧双石柱',
    threat: '每回合交替【3列重压】与【棱晶光束炮+自套秘法圣盾】；50%血二阶段回复35%韧性、激活圣盾并升起双石柱封死正面弹道。',
    counter: '选夜刃/露娜享1.25×克制；用闪电链/高频弹幕先破圣盾，再用钻头贯穿或借侧墙反弹切入后排触发145%+背刺破韧！',
    rarity: 'mythic',
  },
  boss_pharaoh: {
    roleChip: '2×2 黄金神罚法老',
    weaknessChip: '韧性弱点：超导碎甲/多球星轨连击',
    breakOrTraitChip: '每回合交替3列神罚/双倍破盾神光 · 50%血削盾唤双盾卫',
    threat: '每回合交替【3列黄金重击】与【烈日破盾神光（对护盾造成2倍削减）+召唤重盾禁卫】；50%血二阶段削半法师护盾并套上圣盾唤双盾卫。',
    counter: '选瑟琳/夜刃/露娜享1.25×克制；勿过度依赖纯护盾硬抗烈日神光，利用战术滑步躲3列重击并集中高削韧魔球迅速瘫痪法老！',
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
// 构建全景 8 大分类百科词条总表（含 9 篇【玩法指南】手册 + 7 大数据图鉴）
// ============================================================================

function buildAllCodexEntries(): CodexEntryDef[] {
  const entries: CodexEntryDef[] = [];

  // --- Tab 0: 📘 玩法指南 (9 篇深度图文手册，无宝石红点负担) ---
  entries.push(
    {
      id: 'guide:combat_basics',
      category: 'guide',
      title: '1. 弹道瞄准、落点走位与战术滑步',
      subtitle: '掌握发射角度、顶壁连击走廊与躲避首领红列的底盘走位技巧',
      rarityTier: 'common',
      icon: '🎯',
      tags: ['新手必读', '操作核心'],
      statChips: [
        { label: '瞄准反射', value: '拖拽查看2~3段反射线', tone: 'cyan' },
        { label: '战术滑步', value: '左下按键横移躲红列', tone: 'emerald' },
        { label: '场内检视', value: '短按怪/机关随时查详情', tone: 'gold' },
      ],
      detailBody:
        '【拖拽发射】在瞄准阶段按住棋盘任意位置拖拽，即可实时预览弹珠碰撞墙壁、怪物与机关后的反射路径。松手后整组弹仓会沿该方向依次连射。\n' +
        '【首球落点】每回合第一颗落回底线的弹珠位置，将决定法师下回合的站位；善用角度可主动把法师带到安全列或有利折射位。\n' +
        '【战术滑步】遇到首领锁定红列重击或需要调整切入角时，点击左下角【滑步】即可消耗步数横向瞬移（星辉学徒每波默认2步，穿戴T3+战靴或疾风神靴还能再加步数）。\n' +
        '【短按检视】瞄准阶段直接轻点棋盘上的任意怪物或机关（不拖动），即可立刻弹出详细机制与克制卡，无需盲猜效果！',
      counterBanner: '开局前先轻点不熟悉的机关与怪物查看机制，再拖线找墙角折射通道往往事半功倍。',
      defaultUnlocked: true,
    },
    {
      id: 'guide:special_balls_evolution',
      category: 'guide',
      title: '2. 特殊球转化、Lv.1→Lv.3 升阶与双球觉醒',
      subtitle: '全新纯净5普球起手 · 选特殊球直接转化普球并全系升阶至Lv.3',
      rarityTier: 'rare',
      icon: '🔮',
      tags: ['弹仓构筑', 'Lv.1→Lv.3 进化'],
      statChips: [
        { label: '纯净开局', value: '5颗奥术魔球起手', tone: 'cyan' },
        { label: '升阶强化', value: '同系特殊球 Lv.1→Lv.3', tone: 'gold' },
        { label: '双球觉醒', value: '8大终极合体魔球', tone: 'purple' },
      ],
      detailBody:
        '【纯净起手与转化】每局冒险从精干的 5 颗基础奥术魔球出发。升级三选一抽到基础特殊球（闪电/火焰/寒冰/分裂/激光/钻头/黑洞/追踪）时，会直接将弹仓中的 1 颗普通魔球【转化】为该特殊球，不臃肿弹仓！\n' +
        '【Lv.1 → Lv.3 全系升阶】重复拾取同种基础特殊球会将其品阶由 Lv.1 → Lv.2 → Lv.3，全面强化该系所有球并解锁光环：例如闪电球单挑首领可连续劈落 2/3/4 次雷击；火球 Lv.2/3 让灼烧敌军额外承受 +15%/+25% 全伤害；冰球 Lv.2/3 让冰冻/瘫痪敌军额外承受 +18%/+30% 伤害；横纵激光 Lv.3 还会迸发十字正交副光束！\n' +
        '【8大双球觉醒】弹仓凑齐两种配方魔球后（如 闪电+寒冰 → 极寒雷暴，黑洞+火球 → 坍缩新星），升级将高概率刷出双球合体卡，精炼两颗前置球浓缩为超高倍率神球！',
      counterBanner: '墙体反弹增伤现为稳定线性叠加（最高 2.2× 初始弹伤），主攻 1~2 套元素升阶并尽快凑出双球觉醒才是通关王道。',
      defaultUnlocked: true,
    },
    {
      id: 'guide:board_props_traps',
      category: 'guide',
      title: '3. 17 种棋盘机关与十界专属地形详解',
      subtitle: '7种通用战术机关 + 10种秘境专属地形，善用地形等于多带一件神装',
      rarityTier: 'epic',
      icon: '🔀',
      tags: ['战场机关', '十界地形'],
      statChips: [
        { label: '通用机关', value: '棱镜/炸药桶/倍增门/虫洞等7种', tone: 'cyan' },
        { label: '十界地形', value: '每界专属1种特色地形', tone: 'emerald' },
        { label: '实体 vs 穿透', value: '实体反弹 · 穿透直过触发', tone: 'gold' },
      ],
      detailBody:
        '【实体机关（会反弹弹珠）】折射棱镜(+22%伤)、炼金炸药桶(3×3爆破削韧)、远古石柱(3撞碎裂掉金币魔力)、圣泉水晶(回血转盾+充能)、极寒冰墙(寒冰附魔)、猩红祭坛(斩杀残血回血)、分光星镜(横扫激光)、潮汐水柱(冲退同列)、超导磁暴塔(双链闪电)。\n' +
        '【穿透地形（弹珠穿过不反弹）】秘术倍增门(复制同种魔球)、空间虫洞(前排进→顶壁出打背刺)、地刺铁栅(怪物踩踏受伤削韧)、熔岩喷口(烈焰附魔+邻格灼烧)、缠绕藤网(定身邻怪1回合)、流沙漩涡(聚拢3×3怪群)、坍缩奇点井(+28%伤自动导引锁高危)。\n' +
        '【实战小贴士】瞄准阶段首次遇见新机关顶部会出现不挡视野的简短提示条，随时点击机关图标或打开百科【机关词缀】页即可查看完整分组说明。',
      counterBanner: '高难章节中，把弹幕射入空间虫洞或奇点井、或先打爆怪群旁的炸药桶，往往比硬打正面伤害高出 2~3 倍。',
      defaultUnlocked: true,
    },
    {
      id: 'guide:boss_tactics',
      category: 'guide',
      title: '4. 首领机制全解：每回合行动、3列重击与破韧断招',
      subtitle: '所有 2×2 巨型首领每回合都会施压，学会滑步躲重击与控韧性打断',
      rarityTier: 'mythic',
      icon: '👑',
      tags: ['首领攻坚', '破韧断招'],
      statChips: [
        { label: '行动循环', value: '3列重击 ⇄ 专属主动技', tone: 'rose' },
        { label: '闪避机制', value: '出红列仅受25%震荡余波', tone: 'emerald' },
        { label: '星辰破韧', value: '削空眩晕+175%~230%易伤', tone: 'gold' },
      ],
      detailBody:
        '【每回合施压循环】首领不再有“发呆空回合”，而是每回合交替发动：\n' +
        '①【三列锁定重击】：棋盘提前标红 3 列危险区。请务必利用左下【战术滑步】或上回合首球落点移出红区——成功闪避会触发【⚡闪避重击】，仅承受 25% 震荡余波！\n' +
        '②【专属主动技能】：各首领施放标志绝技（牛头熔岩波+石柱、骨龙凛霜龙息减球、巫妖噬魂箭+唤护法、巨像光束+自套圣盾、法老烈日神光双倍破盾+唤盾卫）。\n' +
        '【50%血二阶段狂怒】首领半血时将召唤真实护卫或掩体（不再白送炸药桶/宝箱怪），并立刻进入警戒。\n' +
        '【星辰破韧反制】侧后背刺、钻头、元素反应与奥义可大幅削减紫色韧性条。击碎后首领立刻眩晕断招并承受 175%+ 易伤！',
      counterBanner: '尽量把 200% 超载奥义或高削韧弹幕留到首领锁定红列或刚进半血二阶段时一举破韧！',
      defaultUnlocked: true,
    },
    {
      id: 'guide:gear_sets_relics',
      category: 'guide',
      title: '5. 六部位特质、12 大套装与 18 件 S 神装双路线升阶',
      subtitle: '每个装备部位都有独立战术词条，S 神装支持“三合一”与“普通装翻倍升阶”',
      rarityTier: 'legendary',
      icon: '⚒️',
      tags: ['装备养成', 'S神装双路线'],
      statChips: [
        { label: '六部位特质', value: '杖/袍/戒/冠/腕/靴各具专精', tone: 'cyan' },
        { label: '12 大套装', value: '优秀绿装及以上均可附带套装印记', tone: 'purple' },
        { label: '18 件 S 神装', value: '白值 紫×1.18 / 金×1.30 / 红×1.42', tone: 'gold' },
      ],
      detailBody:
        '【六部位专属副属性】每个部位除基础攻/血白值外，还自带随品阶成长的专属战术属性：法杖(元素特效伤)、法袍(护甲减伤)、指环(暴击+暴伤)、圣冠(充能+开局能量)、护腕(墙反+削韧)、战靴(过波盾+T3起战术步数+1)。普通装备副词条数随品阶成长：T2 1条 / T3 2条 / T4 4条(3基础+1专精) / T5 5条(4基础+1专精)。\n' +
        '【12 大套装】优秀绿装及以上均可附带套装印记，凑齐 2 件/4 件激活质变共鸣：凛霜冰魂、熔核劫火、星穹弹幕、暗影猎杀、圣堂雷光、泰坦破城、时砂织梦、翡翠灵脉，以及雷霆先驱、骸骨收割、兽灵契约、寻宝者。\n' +
        '【18 件 S 神装（每部位 3 套流派）】白值额外享 紫×1.18 / 金×1.30 / 红×1.42 倍率；以 T3 史诗紫阶产出（2条词条），升阶至 T4 传说（5条词条）及 T5 神话（5条词条）提供双路线：\n' +
        '· 路线①【神装三合一】：本体 + 2 件同阶神装（每颗神装升阶星核可替代 1 件神装）+ 少量金币晶石。\n' +
        '· 路线②【普通装备翻倍升阶】：本体 + 4 件同部位同阶普通装备 + 进阶金币与秘术晶石，零氪也能稳定养满神话 S 神装！',
      counterBanner: '更换新装备时强化等级自动无损继承，背包低阶多余散件可用于熔炼晶石或留作 S 神装路线②的升阶狗粮。',
      defaultUnlocked: true,
    },
    {
      id: 'guide:summon_daily_up',
      category: 'guide',
      title: '6. 四大祈愿卡池与每日轮换 UP 机制',
      subtitle: '四个卡池随章节逐步开放，各池独立计算保底，UP 目标每日轮换',
      rarityTier: 'legendary',
      icon: '🌟',
      tags: ['星界祈愿', '每日轮换UP'],
      statChips: [
        { label: '四池解锁', value: 'Ch.4法师&混合 · Ch.6宠 · Ch.8神装', tone: 'cyan' },
        { label: '每日UP', value: '按星级与类别匹配当日目标', tone: 'gold' },
        { label: '十连多高光', value: '所有高星/新卡依次登场', tone: 'purple' },
      ],
      detailBody:
        '【四大祈愿卡池】\n' +
        '· 法师星海（第4章解锁）：专注大魔导与碎片，快速补齐流派法师并升至 ★3/★5 质变节点。\n' +
        '· 万象混池从第 4 章开始可抽法师与套装，第 6 章加入魔宠，第 8 章加入 S 神装。没有可抽的同星级魔宠时会获得同星级法师。\n' +
        '· 魔宠圣殿（第6章解锁）：专注七大三阶进化魔宠，冲刺 Lv.5 觉醒与 Lv.10 圣兽形态。\n' +
        '· 神装秘库（第8章解锁）：专注十八件 T3 史诗 S 神装与高阶套装。\n' +
        '【每日轮换 UP】先确定奖励星级和类别。有符合条件的 UP 目标时，法师、魔宠和 S 神装有 75% 的机会从 UP 中抽取，魂晶和套装为 65%。其余情况仍有机会抽到 UP。可在祈愿页的「概率与保底」查看下一抽的 ★5 概率。',
      counterBanner: '每次祈愿都能获得星辉余烬，可兑换随机 S 神装圣匣、进阶材料或指定法师魂晶。',
      defaultUnlocked: true,
    },
    {
      id: 'guide:progression_roadmap',
      category: 'guide',
      title: '7. 渐进解锁路线、主线纯度与每日高难悬赏',
      subtitle: '主线关卡零战力压制纯拼实力；每日悬赏 4 阶复合动态挑战赢丰厚奖励',
      rarityTier: 'epic',
      icon: '🗺️',
      tags: ['成长路线', '主线 vs 悬赏'],
      statChips: [
        { label: '主线纯粹性', value: '固定数值 · 绝无战力压制', tone: 'emerald' },
        { label: '每日悬赏', value: '4档难度 · 战力与进度复合演算', tone: 'rose' },
        { label: '十界解锁', value: 'Ch.1→Ch.10 逐步开放全系统', tone: 'cyan' },
      ],
      detailBody:
        '【循序渐进解锁节奏】\n' +
        '· 第1章：纯净开局（法杖+法袍+5普球），专注掌握瞄准、折射与破韧。\n' +
        '· 第2章：解锁装备强化、指环槽位与装备宝箱。\n' +
        '· 第3章：解锁法师殿堂、星界巡逻挂机、圣冠槽位与精英/天象词缀；首通即赠 5 张祈愿券！\n' +
        '· 第4章：解锁星界祈愿（法师池+万象混池）、护腕槽位与局内秘术工坊奇遇。\n' +
        '· 第5章：解锁秘术天赋石板与战靴槽位；首通自动结缘【冰晶幼龙】！\n' +
        '· 第6章：解锁进化魔宠、魔宠圣殿池与每日元素悬赏（I/II 阶）。\n' +
        '· 第8章：解锁纯 S 神装池与每日悬赏 III 阶。\n' +
        '· 第10章：解锁铁匠炉安全升阶、无尽星塔、三系法则基石与悬赏 IV 阶。\n' +
        `【重要原则】主线 ${TOTAL_CAMPAIGN_CHAPTERS} 关严格采用固定成长数值，绝不加入任何“战力压制”——你的每一分强化都会真实转化为推图爽感！而【每日元素首领悬赏】则提供 I~IV 四档高难挑战，透明结合“难度档位 × 解锁章节 × 当前战力”演算高危首领并同步放大晶石与星烬奖励。`,
      counterBanner: '主线卡关时去强化装备、升级天赋或换克制流派法师立刻立竿见影；每日悬赏则适合检验高阶配装极限！',
      defaultUnlocked: true,
    },
    {
      id: 'guide:elemental_reactions',
      category: 'guide',
      title: '8. 元素连携反应与推荐进阶构筑',
      subtitle: '融化 1.8× 核爆 · 超导破甲易伤 · 烈焰扩散清场，打造高倍率化学反应',
      rarityTier: 'epic',
      icon: '⚗️',
      tags: ['元素反应', '流派推荐'],
      statChips: [
        { label: '融化核爆', value: '❄️冻结 + 🔥火 = 1.8×重创', tone: 'rose' },
        { label: '超导碎甲', value: '❄️冻结 + ⚡雷 = 35%范围爆+麻痹易伤', tone: 'cyan' },
        { label: '烈焰扩散', value: '🔥灼烧 + 🌀/💠 = 150%爆燃传染', tone: 'gold' },
      ],
      detailBody:
        '【三大化学反应】\n' +
        '① 融化（冰+火）：火系弹珠命中冰冻目标立刻打出 1.8× 核爆并大幅削韧，配合 S·冰火双极权杖与熔核套可秒融首领。\n' +
        '② 超导（冰+雷）：雷电命中冰冻目标触发 35% 范围冰雷爆破 + 2回合麻痹与易伤，还能直接震碎石像鬼石化甲与水盾。\n' +
        '③ 烈焰扩散（火+黑洞/激光/分裂）：立刻引爆 150% 灼烧伤害并向周围 3×3 传染灼烧（灼烧敌军攻击力下降 22%）。\n' +
        '【推荐构筑方向】\n' +
        '· 稳健冰火融化流：瑟琳/凯尔 + 凛霜/熔核套 + 冰火权杖，主升冰球+火球合体【霜火融爆球】。\n' +
        '· 高速破盾背刺流：夜刃 + 暗影/泰坦套 + 疾风神靴，主升钻头+追踪合体【弑神穿云】专杀首领。\n' +
        '· 护盾雷光站撸流：瓦伦 + 圣堂/翡翠套 + 龙炎壁垒圣袍 + 苍穹雷帝圣冕，持盾全场雷狱麻痹反震！',
      counterBanner: '战斗暂停抽屉中可实时查看当前弹仓品阶、套装共鸣与伤害构成表，随时微调本局构筑重心。',
      defaultUnlocked: true,
    },
    {
      id: 'guide:v72_content',
      category: 'guide',
      title: '9. 秘宝三选一、稀有度、任务成就与收藏加成',
      subtitle: '局内选秘宝与机制卡 · ★5 必定更强 · 每日/每周任务、成就、签到与收藏',
      rarityTier: 'legendary',
      icon: '📋',
      tags: ['局内构筑', '局外成长'],
      statChips: [
        { label: '秘宝', value: '主线限3件 · 无尽限6件', tone: 'gold' },
        { label: '稀有度', value: '★5 法师/圣兽/神装更强', tone: 'purple' },
        { label: '收藏', value: '法师/圣兽/神装永久加成', tone: 'emerald' },
      ],
      detailBody:
        '【秘宝三选一】击败小首领、无尽首领或触发精英掉落、秘境工坊事件时，从未拥有的秘宝里抽 3 件供你挑选，并优先匹配当前弹仓。主线与每日悬赏每局最多持有 3 件秘宝（无尽魔塔最多 6 件），普通精英掉落后有 3 波冷却、每波至多触发 1 次，工坊溢出的秘宝奖励将自动转为攻击强化。其中 3 件「诅咒秘宝」收益极高但附带代价，请量力而选。击败精英或首领后弹出三选一面板，选定秘宝后再发射魔球即可生效。\n' +
        '【机制卡与卡牌稀有度】升级三选一中的卡牌分为普通/稀有/传说；选满 3 次后，若弹仓中有对应元素球，还可能刷出改变玩法的机制卡（每局每张限一次）。合成卡会优先匹配你的主流派。\n' +
        '【首领二阶段与精英词缀】首领进入狂怒后会追加专属新技能；第 4 章起精英可能带有玄铁硬甲、元素结界、统御方阵、噬魔触须等新词缀，点击即可查看。\n' +
        '【稀有度】★5 法师拥有传说天赋（常驻全伤害加成）与更高成长；★5 圣兽的被动与技能更强；S 神装同阶必定强于普通装备，T4 以上装备额外附带 1 条元素/机制词条（火/冰/雷伤、穿透伤害、圣兽伤害、击杀回复）。\n' +
        '【新套装与神装】雷霆先驱、骸骨收割、兽灵契约、寻宝者 4 套新套装可通过「套装转换」或新 S 神装获得。\n' +
        '【任务与成就】大厅右上 📋 按钮：每日任务累积活跃度开启 40/80/100 宝箱，每周任务直接发放奖励，成就按累计进度领取，7 日签到第 7 天送许愿卷轴。\n' +
        '【收藏加成】每招募 1 位法师攻击 +1%（★5 再 +1%），每契约 1 只圣兽生命 +1%，每收集 1 种 S 神装攻击 +0.5%，永久生效。\n' +
        '【无尽魔塔】每 5 层轮换天象与编队主题；可从「最高纪录 −5 层」起跳并获得等级与选卡补偿，跳过的层不计奖励。',
      counterBanner: '主线卡关时：先领任务与成就奖励，再补齐收藏加成，往往比硬刷更快。',
      defaultUnlocked: true,
    },
  );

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
      subtitle: '10位法师各怀绝技，满100%即刻释放，蓄至200%解锁高阶超载形态',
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
      subtitle: '12 大套装 2/4 件共鸣 + 战术副词条洗练 + 18 件 S 神装',
      rarityTier: 'legendary',
      icon: '👑',
      tags: ['2件/4件套装共鸣', '18 件 S 神装改变流派'],
      formula: {
        leftIcon: '🛡️',
        leftLabel: '12 大套装共鸣',
        rightIcon: '👑',
        rightLabel: '18 件 S 神装',
        resultIcon: '☄️',
        resultLabel: '弹道异变质变',
      },
      statChips: [
        { label: '套装转换', value: '12 大套装任意重铸印记', tone: 'cyan' },
        { label: '副词条数', value: '普装T2~T5 1/2/4/5条 · 神装T3~T5 2/5/5条', tone: 'purple' },
        { label: '神装白值', value: '紫×1.18 / 金×1.30 / 红×1.42', tone: 'gold' },
      ],
      detailBody:
        '【12 大套装】优秀绿装及以上均可附带套装印记，可在装备页任意重铸凑齐 2 件/4 件共鸣。\n' +
        '【副词条洗练】普通装备 T2 1条 / T3 2条 / T4 4条(3基础+1专精) / T5 5条(4基础+1专精)；18 件 S 神装 T3 2条 / T4 5条 / T5 5条，白值享 紫×1.18 / 金×1.30 / 红×1.42 倍率。',
      counterBanner: '闲置低阶装备可熔炼为秘术晶石，用于定向洗练副词条并凑齐 4 件套共鸣，换装自动继承强化等级。',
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
      subtitle: '血条实时条纹预告总承伤；单个敌方回合最多损失 50% 生命，25% 以上受致命伤保留 5% 生命',
      rarityTier: 'rare',
      icon: '🛡️',
      tags: ['承伤条纹预告', '绝境锁血留5%生命'],
      statChips: [
        { label: '红白瞄准', value: '远程怪本回合开火', tone: 'rose' },
        { label: '底线红框', value: '下压踏线近身重击', tone: 'rose' },
        { label: '回合承伤上限', value: '单回合最多掉50%生命', tone: 'emerald' },
        { label: '锁血保护', value: '25%以上免死留5%生命', tone: 'emerald' },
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
    const isPassThrough =
      pKind === 'clone_gate' ||
      pKind === 'portal_in' ||
      pKind === 'portal_out' ||
      pKind === 'spike_grate' ||
      pKind === 'lava_vent' ||
      pKind === 'vine_snare' ||
      pKind === 'sand_vortex' ||
      pKind === 'gravity_well';
    entries.push({
      id: `prop:${pKind}`,
      category: 'mechanics',
      subGroup: isRealmProp ? '🗺️ 十界专属地形与陷阱' : '⚙️ 通用战术机关',
      title: p.name,
      subtitle: p.chip,
      rarityTier: isPortalOrHeal ? 'legendary' : isRealmProp ? 'epic' : 'rare',
      icon: p.icon,
      tags: [
        p.realmRealmTag ?? '通用战术机关',
        isPassThrough ? '穿透触发' : '实体反弹',
      ],
      formula: p.formula,
      statChips: [
        {
          label: '交互类型',
          value: isPassThrough ? '穿透地形（弹珠直穿）' : '实体机关（撞击反弹）',
          tone: 'cyan',
        },
        {
          label: '所属战区',
          value: p.realmRealmTag ? `${p.realmRealmTag}` : '全章节通用机关',
          tone: 'emerald',
        },
      ],
      detailBody: `【机关效果】${p.mechanic}\n【实战技巧】${p.tip}`,
      counterBanner: p.tip,
      defaultUnlocked: pKind === 'prism_bumper' || pKind === 'stone_pillar',
    });
  }

  for (const affixId of Object.keys(ELITE_AFFIX_META) as EliteAffixId[]) {
    const af = ELITE_AFFIX_META[affixId];
    entries.push({
      id: `affix:${affixId}`,
      category: 'mechanics',
      subGroup: '⚡ 精英与秘境天象词缀',
      title: `精英词缀·${af.name}`,
      subtitle: af.chip,
      rarityTier: 'legendary',
      icon: af.icon,
      tags: ['星蚀精英怪', af.chip],
      statChips: [
        { label: '词缀异能', value: af.chip, tone: 'rose' },
        { label: '击败收益', value: '高概率掉落局内秘术遗物', tone: 'gold' },
      ],
      detailBody: `【精英特征】第 3 章起战场上会出现携带【${af.icon}${af.name}】印记的星蚀精英怪，生命与威慑远高于普通敌军。\n【应对策略】${af.desc}`,
      threatBanner: `携带【${af.icon}${af.name}】印记的精英怪血厚攻高，切忌放任逼近底线。`,
      counterBanner: af.desc,
      defaultUnlocked: false,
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
      subGroup: '⚡ 精英与秘境天象词缀',
      title: `秘境·${mod.name}`,
      subtitle: mod.descChip,
      rarityTier: 'epic',
      icon: mod.icon,
      tags: ['章节天象法则', mod.descChip],
      statChips: [
        { label: '环境增益', value: mod.descChip, tone: 'cyan' },
        { label: '驻场范围', value: '第3章起十界轮换', tone: 'purple' },
      ],
      detailBody: `【天象环境】进入携带【${mod.name}】天象的章节时，全场机关布局与对应元素机制都会获得显著强化（${mod.descChip}）。`,
      counterBanner:
        modId === 'shield_fortress'
          ? '铁壁防线章节中侧后背刺暴伤提升至 170%+，派出暗影诡术师或借墙折射效率倍增。'
          : modId === 'treasure_trove'
            ? '贪婪宝箱怪高频出没且金币掉落 +40%，携带招财金灵可积累丰厚养成资源。'
            : `顺应【${mod.name}】驻场机关搭配出战法师与魔球，可显著提升推图效率。`,
      defaultUnlocked: false,
    });
  }

  // v7.1: realm boss echoes
  entries.push({
    id: 'rule:realm_boss_echo',
    category: 'rules',
    title: '界域回响·首领变奏',
    subtitle: '第2界起，章节首领每隔一次招牌技能召来本界驻界魔物',
    rarityTier: 'epic',
    icon: '🌀',
    tags: ['首领机制', '界域专属'],
    statChips: [
      { label: '触发', value: '第1/3/5…次招牌技能', tone: 'rose' },
      { label: '范围', value: '主线章节首领（第2–10界）', tone: 'purple' },
    ],
    detailBody: Object.entries(REALM_BOSS_ECHO_META)
      .map(([rid, e]) => {
        const realm = REALM_CONFIGS[Number(rid) - 1];
        return `【${realm?.name ?? `第${rid}界`}·${e.name}】${e.desc}`;
      })
      .join('\n'),
    threatBanner: '技能名带「·回响」时，首领身旁会多出一名本界驻界魔物。',
    counterBanner: '回响召唤物会挡住射向首领的弹道，优先清掉或绕墙折射攻击首领。',
    defaultUnlocked: true,
  });

  // v7.1: endless tower curses
  entries.push({
    id: 'rule:endless_curse',
    category: 'rules',
    title: '无尽魔塔·递进诅咒',
    subtitle: `每通过 ${ENDLESS_CURSE_FLOOR_INTERVAL} 层叠加一层诅咒，八种诅咒循环叠加`,
    rarityTier: 'epic',
    icon: '☠️',
    tags: ['无尽魔塔', '递进难度'],
    statChips: [
      { label: '叠加节奏', value: `每 ${ENDLESS_CURSE_FLOOR_INTERVAL} 层 +1 层`, tone: 'rose' },
      { label: '额外敌人上限', value: '每层最多 +3 名', tone: 'purple' },
    ],
    detailBody: ENDLESS_CURSE_CYCLE.map((c, i) => `第${i + 1}层诅咒【${c.icon}${c.name}】${c.desc}`).join(
      '\n',
    ),
    threatBanner: '战斗顶栏的「☠️诅咒」徽记显示当前叠加层数，点击可查看。',
    counterBanner: '诅咒只会越叠越多，高层前优先补强群伤与续航构筑。',
    defaultUnlocked: true,
  });

  entries.push({
    id: 'rule:endless_rewards',
    category: 'rules',
    title: '无尽魔塔·纪录奖励',
    subtitle: '金币每层都给；宝石、晶石与祈愿卷轴只奖励刷新纪录的层数',
    rarityTier: 'rare',
    icon: '🏆',
    tags: ['无尽魔塔', '奖励规则'],
    statChips: [
      { label: '每层金币', value: '60 + 4×层数', tone: 'gold' },
      { label: '纪录奖励', value: '每 3 层 10 宝石 · 每 5 层 2 晶石', tone: 'cyan' },
    ],
    detailBody:
      '· 每通过一层都能拿到金币，层数越高金币越多（60 + 4×层数）。\n' +
      '· 宝石、晶石的里程碑奖励，以及塔内掉落的宝石与晶石，只会按「超过历史最高层」的部分发放。\n' +
      '· 首次突破第 15 层额外赠送 1 张祈愿卷轴。\n' +
      '· 重复爬已经到达过的楼层只拿金币，想要宝石就去挑战更高的纪录吧。',
    threatBanner: '主城「无尽塔 · N层」显示的就是你的历史最高纪录。',
    counterBanner: '每次冲击纪录前，先把装备、圣兽和流派构筑养到位。',
    defaultUnlocked: true,
  });

  // v7.1: chapter wave themes (formation roster features)
  for (const themeId of CHAPTER_WAVE_THEME_ROTATION) {
    const th = CHAPTER_WAVE_THEME_META[themeId];
    entries.push({
      id: `wavetheme:${themeId}`,
      category: 'mechanics',
      subGroup: '⚡ 精英与秘境天象词缀',
      title: `编队·${th.name}`,
      subtitle: th.descChip,
      rarityTier: 'rare',
      icon: th.icon,
      tags: ['章节编队主题', th.descChip],
      statChips: [
        { label: '编队特征', value: th.descChip, tone: 'rose' },
        { label: '出现章节', value: '第6章起每界第2/4/6/8/9关', tone: 'purple' },
      ],
      detailBody: `【编队主题】带有【${th.name}】标记的章节，普通波次的敌军编成会向该主题倾斜（${th.descChip}）；首领波与固定波不受影响。\n【应对策略】${th.counter}`,
      threatBanner: `【${th.name}】：${th.descChip}。`,
      counterBanner: th.counter,
      defaultUnlocked: false,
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
      defaultUnlocked: false,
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
      defaultUnlocked: false,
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
      defaultUnlocked: false,
    });
  }

  // --- Tab 7: 🧙 法师神装 (6 可操控法师 + 12 S级神装 + 8 装备套装 + 4 进化魔宠 + 3 法则基石 + 6 基础部位) ---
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
        { label: '穿戴部位', value: `${slotMeta.name}（白值 紫×1.18 / 金×1.30 / 红×1.42）`, tone: 'gold' },
        { label: '神装词条', value: 'T3 2条 / T4 5条 / T5 5条', tone: 'emerald' },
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
      counterBanner: '优秀绿装及以上均可附带套装印记，可在【装备】页使用套装转换炉从 12 大套装中定向凑齐 4 件套！',
      defaultUnlocked: setId === 'arcane_storm' || setId === 'frost_soul',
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
      counterBanner: `通关第 ${Math.max(1, pet.unlockChapter - 1)} 章或星界祈愿即可契约解锁，投入金币与秘术晶石进化三阶圣兽形态！`,
      defaultUnlocked: false,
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
        { label: '副词条成长', value: 'T2 1条 / T3 2条 / T4 4条(3基础+1专精) / T5 5条(4基础+1专精)', tone: 'emerald' },
        { label: '神话红阶倍率', value: '白值 ×4.35 + 5条副词条(4基础+1专精)', tone: 'gold' },
      ],
      counterBanner: '三件同部位同品阶装备可一键三合一升阶，换装时强化等级自动继承。',
      defaultUnlocked: slot === 'staff' || slot === 'robe',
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
  return discovered.filter((id) => {
    const entry = CODEX_ENTRY_MAP.get(id);
    return Boolean(entry && entry.category !== 'guide' && !claimedSet.has(id));
  });
}

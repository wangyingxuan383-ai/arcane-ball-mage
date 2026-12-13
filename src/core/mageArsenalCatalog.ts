// ============================================================================
// 《秘术弹珠法师》多流派法师、装备套装洗练、S级传世神装、法则基石、
// 魔宠三阶进化、星界祈愿圣坛、12件局内秘术遗物与12座秘术工坊奇遇数据总表
// ============================================================================

import { SUMMON_CATEGORY_CHAPTERS } from './contracts';
import type {
  BallKind,
  ChapterModifierId,
  DailyBountyBossId,
  DailyBountyTier,
  EliteAffixId,
  GearAffix,
  GearAffixKind,
  GearItemData,
  GearSetId,
  GearSlotId,
  GearTier,
  MageElementSchool,
  MageHeroId,
  MonsterKind,
  OwnedMageState,
  PendingArcaneEvent,
  PetId,
  RelicGearId,
  RunRelicId,
  SummonBannerId,
  TalentBranchId,
  TalentKeystoneId,
  TalentNodeId,
} from './contracts';

// ============================================================================
// 1. 六位真正替换上场操控的【秘术法师角色】
// ============================================================================

export interface MageHeroMetaDef {
  id: MageHeroId;
  name: string;
  shortName: string;
  title: string;
  rarity: 4 | 5;
  school: MageElementSchool;
  schoolLabel: string;
  schoolBadgeIcon: string;
  spritePath: string;
  themeColorHex: string;
  unlockShards: number;
  /** v7.2: earliest chapter at which this mage enters summon pools / shard drops (default 0). */
  unlockChapter?: number;
  baseBonusAtkAtUnlock: number; // ★1 / Lv.1 附加值（星辉学徒为0以保护100/1000开局基准）
  baseBonusHpAtUnlock: number;
  atkPerLevel: number;
  hpPerLevel: number;
  atkPerStar: number;
  hpPerStar: number;
  launchIntervalMs: number;
  aimExtraBounces: number;
  starterBallsDesc: string;
  getStarterExtraBalls: (stars: 1 | 2 | 3 | 4 | 5) => BallKind[];
  launchStyleTitle: string;
  launchStyleDesc: string;
  ultName: string;
  ultIcon: string;
  ultNormalDesc: string;
  ultOverchargeDesc: string;
  starNodes: [string, string, string, string, string]; // ★1 .. ★5 质变节点说明
  strongAgainstBosses: MonsterKind[];
}

export const MAGE_STAR_SHARD_COSTS: Record<1 | 2 | 3 | 4, number> = {
  1: 20, // ★1 -> ★2
  2: 35, // ★2 -> ★3
  3: 55, // ★3 -> ★4
  4: 80, // ★4 -> ★5
};

export const MAGE_HERO_META: Record<MageHeroId, MageHeroMetaDef> = {
  arcane_apprentice: {
    id: 'arcane_apprentice',
    name: '星辉学徒·艾伦',
    shortName: '艾伦',
    title: '奥术折跃流',
    rarity: 4,
    school: 'arcane',
    schoolLabel: '星辉奥术',
    schoolBadgeIcon: '✨',
    spritePath: '/assets/sprites/sprite_hero_mage.png',
    themeColorHex: '#38bdf8',
    unlockShards: 0,
    baseBonusAtkAtUnlock: 0,
    baseBonusHpAtUnlock: 0,
    atkPerLevel: 10,
    hpPerLevel: 100,
    atkPerStar: 30,
    hpPerStar: 280,
    launchIntervalMs: 62,
    aimExtraBounces: 0,
    starterBallsDesc: '每波2次战术横移·★2携狙击钻头',
    getStarterExtraBalls: (stars) =>
      stars >= 4 ? ['sniper', 'drill', 'lightning'] : stars >= 2 ? ['sniper', 'drill'] : [],
    launchStyleTitle: '奥术折跃共鸣',
    launchStyleDesc: '每波拥有2次战术横移；墙反增伤+8%，★3全弹奥术共鸣增伤+18%',
    ultName: '星辉禁锢新星',
    ultIcon: '✨',
    ultNormalDesc: '爆发星辉冲击全场（255%+星级加成），时停禁锢全体魔物 1 回合',
    ultOverchargeDesc: '200%超载：伤害升至 400%（无视首领抗冻），并在场中开启【秘术倍增门】',
    starNodes: [
      '★1 折跃本能：每波2次战术闪避横移，墙体反弹增伤 +8%',
      '★2 鹰眼破甲：开局自带【追踪狙击球】+【破盾钻头】，墙反升至+14%',
      '★3 奥术共鸣：全弹珠伤害常驻+18%，每第8球分裂奥术幻影球，过波+5%护盾',
      '★4 星辉涌流：开局再携+1闪电球，击杀魔物额外充能 +2% 奥义魔力',
      '★5 大魔导觉醒：偶数回合齐射第6球升格为觉醒【弑神穿云箭】',
    ],
    strongAgainstBosses: ['boss_minotaur', 'boss_lich'],
  },
  frost_archmage: {
    id: 'frost_archmage',
    name: '凛冬霜语者·瑟琳',
    shortName: '瑟琳',
    title: '冰雷控场流',
    rarity: 5,
    school: 'frost_storm',
    schoolLabel: '极寒霜雷',
    schoolBadgeIcon: '❄️',
    spritePath: '/assets/sprites/mage_frost_queen.png',
    themeColorHex: '#0ea5e9',
    unlockShards: 30,
    baseBonusAtkAtUnlock: 22,
    baseBonusHpAtUnlock: 300,
    atkPerLevel: 18.5,
    hpPerLevel: 140,
    atkPerStar: 50,
    hpPerStar: 380,
    launchIntervalMs: 56,
    aimExtraBounces: 0,
    starterBallsDesc: '开局自带 冰封球+闪电球',
    getStarterExtraBalls: (stars) =>
      stars >= 4 ? ['ice', 'lightning', 'ice'] : ['ice', 'lightning'],
    launchStyleTitle: '双轨寒霜速射',
    launchStyleDesc: '高速连射，冰冻率+15%；对冰冻/碎甲怪暴击+12%·反应伤+20%',
    ultName: '凛冬绝零风暴',
    ultIcon: '🌨️',
    ultNormalDesc: '席卷全场造成335%冰雷重创，全体冰封1回合并施加【超导碎甲】',
    ultOverchargeDesc: '200%超载：伤害升至475%，全体冰封2回合，本回合发射魔球均附带连锁闪电',
    starNodes: [
      '★1 霜雷亲和：自带冰球+闪电球，冰冻+15%·碎冰暴击+12%·反应伤+20%',
      '★2 碎冰暴击：命中冰冻或【超导碎甲】敌人时暴击率升至 +20%',
      '★3 冰晶爆散：被冰冻敌人死亡时炸裂寒霜新星并回 1% 魔力',
      '★4 凛冬弹匣：开局额外再携 +1 颗冰球，反应伤升至 +35%',
      '★5 绝零女皇：每回合第 6 颗发射弹珠升格为觉醒【极寒雷暴】',
    ],
    strongAgainstBosses: ['boss_minotaur', 'boss_pharaoh'],
  },
  ember_pyromancer: {
    id: 'ember_pyromancer',
    name: '灰烬炎术士·凯尔',
    shortName: '凯尔',
    title: '重炮爆破流',
    rarity: 5,
    school: 'ember_blast',
    schoolLabel: '熔核劫火',
    schoolBadgeIcon: '🔥',
    spritePath: '/assets/sprites/mage_ember_pyro.png',
    themeColorHex: '#f97316',
    unlockShards: 30,
    baseBonusAtkAtUnlock: 28,
    baseBonusHpAtUnlock: 300,
    atkPerLevel: 19.5,
    hpPerLevel: 138,
    atkPerStar: 52,
    hpPerStar: 380,
    launchIntervalMs: 74,
    aimExtraBounces: 0,
    starterBallsDesc: '开局自带 +2 爆裂火球',
    getStarterExtraBalls: (stars) =>
      stars >= 4 ? ['fire', 'fire', 'split'] : ['fire', 'fire'],
    launchStyleTitle: '重炮熔核轰击',
    launchStyleDesc: '每波与开大获16%炎铠盾；火系命中触发35%余烬震击，灼烧怪攻击-22%',
    ultName: '天火陨星浩劫',
    ultIcon: '☄️',
    ultNormalDesc: '张开16%炎铠护盾并天火重砸全场（345%伤害）引爆火药桶，附加3回合灼烧',
    ultOverchargeDesc: '200%超载：轰炸后立即免回合免费追加一轮全弹仓陨星齐射！',
    starNodes: [
      '★1 劫火炎铠：每波16%炎盾，火系命中35%溅射，爆炸/灼烧/反应伤+25%',
      '★2 融化专精：元素反应伤升至 +40%，首领削韧效率 +25%',
      '★3 火药大师：每 2 波开局自动在空位投掷 1 桶【炼金炸药桶】',
      '★4 子母火莲：开局额外自带 +1 颗分裂球，直通【陨星子母】觉醒',
      '★5 炎魔化身：每回合第 6 颗发射弹珠升格为觉醒【陨星子母】',
    ],
    strongAgainstBosses: ['boss_dragon', 'boss_lich'],
  },
  shadow_trickster: {
    id: 'shadow_trickster',
    name: '暗影诡术师·夜刃',
    shortName: '夜刃',
    title: '穿透背刺流',
    rarity: 4,
    school: 'shadow_pierce',
    schoolLabel: '永夜暗刃',
    schoolBadgeIcon: '🗡️',
    spritePath: '/assets/sprites/mage_shadow_blade.png',
    themeColorHex: '#a855f7',
    unlockShards: 20,
    baseBonusAtkAtUnlock: 20,
    baseBonusHpAtUnlock: 190,
    atkPerLevel: 15.8,
    hpPerLevel: 114,
    atkPerStar: 45,
    hpPerStar: 310,
    launchIntervalMs: 46,
    aimExtraBounces: 0,
    starterBallsDesc: '开局自带 钻头球+分裂球',
    getStarterExtraBalls: (stars) =>
      stars >= 4 ? ['drill', 'split', 'sniper'] : ['drill', 'split'],
    launchStyleTitle: '疾风暗刃连射',
    launchStyleDesc: '超高射速倾泻弹幕，常驻暴击率+12%，侧后方绕后背刺增伤+20%',
    ultName: '永夜千刃幻杀阵',
    ultIcon: '🌙',
    ultNormalDesc: '交错暗影飞刃无视正面铁盾切割全场（290%伤害），获1次暗影闪避',
    ultOverchargeDesc: '200%超载：获2次闪避，本回弹珠无视正面铁盾且暴击率+35%',
    starNodes: [
      '★1 诡道暗杀：自带钻头+分裂球，暴击率+12%·侧后背刺增伤+20%',
      '★2 致命背刺：侧后绕后背刺增伤升至 +35%，专破铁盾重甲',
      '★3 残影替身：开局及每 3 波自动获得 1 层暗影免伤闪避',
      '★4 索命追猎：开局额外自带 +1 颗追踪狙击球，直通【弑神穿云】',
      '★5 夜皇折返：弹珠触碰顶壁折返向下时，无视铁盾且必定暴击！',
    ],
    strongAgainstBosses: ['boss_golem', 'boss_pharaoh'],
  },
  storm_warder: {
    id: 'storm_warder',
    name: '雷霆圣裁官·瓦伦',
    shortName: '瓦伦',
    title: '护盾激光流',
    rarity: 4,
    school: 'holy_laser',
    schoolLabel: '圣堂雷光',
    schoolBadgeIcon: '⚡',
    spritePath: '/assets/sprites/mage_storm_warder.png',
    themeColorHex: '#facc15',
    unlockShards: 20,
    baseBonusAtkAtUnlock: 18,
    baseBonusHpAtUnlock: 280,
    atkPerLevel: 13.6,
    hpPerLevel: 120,
    atkPerStar: 35,
    hpPerStar: 335,
    launchIntervalMs: 60,
    aimExtraBounces: 0,
    starterBallsDesc: '开局自带 横激光+纵激光',
    getStarterExtraBalls: (stars) =>
      stars >= 4 ? ['laser_h', 'laser_v', 'lightning'] : ['laser_h', 'laser_v'],
    launchStyleTitle: '圣堂矩阵校准',
    launchStyleDesc: '每回合张开18%电磁圣盾；雷光施加2回合麻痹(-20%敌攻)，持盾增伤削韧+30%',
    ultName: '天罚圣十字雷狱',
    ultIcon: '✝️',
    ultNormalDesc: '降下圣十字雷狱（295%伤害）麻痹全场2回合，并张开35%最大生命护盾',
    ultOverchargeDesc: '200%超载：全场附加2回合【圣裁易伤（承伤+30%）】并大幅削韧',
    starNodes: [
      '★1 电磁圣盾：每回合刷新18%护盾，持盾光雷/合体伤与削韧+30%',
      '★2 雷光共振：持盾期间全部弹珠增伤+18%，首领削韧升至+35%',
      '★3 光子回充：每次触发激光或电磁炮贯穿额外回复 1.5% 最大生命护盾',
      '★4 天雷引信：开局额外自带 +1 颗闪电魔球，直通【磁轨脉冲】觉醒',
      '★5 圣十字审判：每回合第 6 颗发射弹珠升格为觉醒【圣十字光】',
    ],
    strongAgainstBosses: ['boss_lich', 'boss_dragon'],
  },
  void_chronomancer: {
    id: 'void_chronomancer',
    name: '星界占星师·露娜',
    shortName: '露娜',
    title: '引力多球流',
    rarity: 5,
    school: 'astral_gravity',
    schoolLabel: '星穹引力',
    schoolBadgeIcon: '🪐',
    spritePath: '/assets/sprites/mage_void_astrologer.png',
    themeColorHex: '#c084fc',
    unlockShards: 30,
    baseBonusAtkAtUnlock: 165,
    baseBonusHpAtUnlock: 620,
    atkPerLevel: 16.5,
    hpPerLevel: 130,
    atkPerStar: 48,
    hpPerStar: 370,
    launchIntervalMs: 52,
    aimExtraBounces: 1,
    starterBallsDesc: '开局自带 黑洞球+额外魔球',
    getStarterExtraBalls: (stars) =>
      stars >= 4 ? ['blackhole', 'normal', 'fire'] : ['blackhole', 'normal'],
    launchStyleTitle: '星轨长距预判',
    launchStyleDesc: '瞄准线+1段反射；奥义充能+18%，倍增门双分裂且棱镜/门增伤1.5×',
    ultName: '群星坍缩奇点',
    ultIcon: '🌌',
    ultNormalDesc: '展开超引力奇点聚爆全场（320%伤害），回25%生命并布下折射棱镜',
    ultOverchargeDesc: '200%超载：额外在棋盘同时开启【秘术倍增门】与【空间虫洞】！',
    starNodes: [
      '★1 观星预判：自带黑洞+魔球，瞄准+1段，充能+18%·棱镜/门1.5×',
      '★2 星涌潮汐：奥义充能升至 +30%，棱镜与倍增门增伤升至 2.0×',
      '★3 星盘造物：每过 3 回合自动在空位召唤折射棱镜或倍增门',
      '★4 坍缩火核：开局额外自带 +1 颗火球，直通【坍缩新星】终极觉醒',
      '★5 银河主宰：每回合第 6 颗发射弹珠升格为觉醒【坍缩新星】',
    ],
    strongAgainstBosses: ['boss_golem', 'boss_pharaoh'],
  },
  // ---------------------------------------------------------------------------
  // v7.2 新法师（专属原创立绘）
  // ---------------------------------------------------------------------------
  tide_siren: {
    id: 'tide_siren',
    name: '潮汐咏者·妮芙',
    shortName: '妮芙',
    title: '潮涌冰封流',
    rarity: 5,
    school: 'frost_storm',
    schoolLabel: '深潮霜歌',
    schoolBadgeIcon: '🌊',
    spritePath: '/assets/sprites/mage_tide_siren.png',
    themeColorHex: '#22d3ee',
    unlockShards: 30,
    unlockChapter: 20,
    baseBonusAtkAtUnlock: 24,
    baseBonusHpAtUnlock: 340,
    atkPerLevel: 18,
    hpPerLevel: 142,
    atkPerStar: 50,
    hpPerStar: 385,
    launchIntervalMs: 58,
    aimExtraBounces: 0,
    starterBallsDesc: '开局自带 冰封球（★2+闪电球）',
    getStarterExtraBalls: (stars) =>
      stars >= 4 ? ['ice', 'lightning', 'ice'] : stars >= 2 ? ['ice', 'lightning'] : ['ice'],
    launchStyleTitle: '潮汐咏唱',
    launchStyleDesc: '每波获 8% 潮汐护盾，冰冻率+10%·反应伤+20%；★3对冰冻敌增伤+20%，★5第6球升格【极寒雷暴】且碎冰回血',
    ultName: '深渊潮涌',
    ultIcon: '🌊',
    ultNormalDesc: '掀起深渊巨浪（340%伤害）击退全体非首领魔物 1 行，并获得 15% 最大生命护盾',
    ultOverchargeDesc: '200%超载：伤害升至 480%，冻结全场 1 回合并获得 25% 护盾',
    starNodes: [
      '★1 潮汐护佑：自带冰封球，每波获 8% 护盾，冰冻率+10%·反应伤+20%',
      '★2 双潮共鸣：开局再携闪电球，直通【极寒雷暴】觉醒',
      '★3 寒潮侵蚀：对冰冻中的敌人伤害 +20%',
      '★4 潮汐满溢：开局再携 1 颗冰封球，护盾升至 12%·反应伤升至 +30%',
      '★5 生命之潮：每回合第 6 球升格觉醒【极寒雷暴】，击杀冰冻敌人回 3% 生命',
    ],
    strongAgainstBosses: ['boss_minotaur', 'boss_pharaoh'],
  },
  bone_necromancer: {
    id: 'bone_necromancer',
    name: '亡语死灵师·莫尔',
    shortName: '莫尔',
    title: '亡魂收割流',
    rarity: 5,
    school: 'shadow_pierce',
    schoolLabel: '亡语暗魂',
    schoolBadgeIcon: '💀',
    spritePath: '/assets/sprites/mage_bone_necromancer.png',
    themeColorHex: '#84cc16',
    unlockShards: 30,
    unlockChapter: 20,
    baseBonusAtkAtUnlock: 30,
    baseBonusHpAtUnlock: 290,
    atkPerLevel: 19.8,
    hpPerLevel: 132,
    atkPerStar: 53,
    hpPerStar: 372,
    launchIntervalMs: 60,
    aimExtraBounces: 0,
    starterBallsDesc: '开局自带 穿透钻头（★2+分裂球）',
    getStarterExtraBalls: (stars) =>
      stars >= 4 ? ['drill', 'split', 'sniper'] : stars >= 2 ? ['drill', 'split'] : ['drill'],
    launchStyleTitle: '亡魂收割',
    launchStyleDesc: '击杀额外+1魔力，暴击率+10%·侧后背刺+20%；★3残血增伤且背刺+30%，★5第6球升格【弑神穿云】且击杀发亡魂飞弹回血',
    ultName: '亡灵狂潮',
    ultIcon: '💀',
    ultNormalDesc: '召唤亡灵狂潮（320%伤害），对生命低于 30% 的魔物伤害翻倍',
    ultOverchargeDesc: '200%超载：伤害升至 460%，并对首领额外造成 40% 韧性削减',
    starNodes: [
      '★1 灵魂汲取：自带穿透钻头，击杀+1魔力，暴击率+10%·侧后背刺+20%',
      '★2 骨刺分裂：开局再携分裂球',
      '★3 收割者：对半血以下敌人伤害 +18%，侧后背刺增伤升至 +30%',
      '★4 亡者之眼：开局再携追踪狙击球，直通【弑神穿云】觉醒',
      '★5 亡魂飞弹：每回合第 6 球升格觉醒【弑神穿云】，击杀射出 85% 亡魂飞弹并回 2% 生命',
    ],
    strongAgainstBosses: ['boss_golem', 'boss_dragon'],
  },
  totem_shaman: {
    id: 'totem_shaman',
    name: '雷霆图腾·乌鲁',
    shortName: '乌鲁',
    title: '图腾麻痹流',
    rarity: 4,
    school: 'frost_storm',
    schoolLabel: '雷霆图腾',
    schoolBadgeIcon: '🗿',
    spritePath: '/assets/sprites/mage_totem_shaman.png',
    themeColorHex: '#eab308',
    unlockShards: 20,
    unlockChapter: 12,
    baseBonusAtkAtUnlock: 19,
    baseBonusHpAtUnlock: 240,
    atkPerLevel: 15.2,
    hpPerLevel: 118,
    atkPerStar: 42,
    hpPerStar: 320,
    launchIntervalMs: 60,
    aimExtraBounces: 0,
    starterBallsDesc: '开局自带 闪电球',
    getStarterExtraBalls: (stars) =>
      stars >= 4 ? ['lightning', 'lightning', 'laser_h'] : stars >= 2 ? ['lightning', 'lightning'] : ['lightning'],
    launchStyleTitle: '图腾共鸣',
    launchStyleDesc: '每波获 6% 护盾；雷电命中施加 2 回合麻痹(-20%敌攻)，反应伤+20%；★3麻痹/超导增伤+15%且反应伤+30%',
    ultName: '雷霆图腾',
    ultIcon: '🗿',
    ultNormalDesc: '立起雷霆图腾（290%伤害），麻痹全体魔物 2 回合',
    ultOverchargeDesc: '200%超载：伤害升至 420%，并为全场施加 2 回合超导碎甲',
    starNodes: [
      '★1 图腾守护：自带闪电球，每波6%护盾；雷电命中施加2回合麻痹(-20%敌攻)，反应伤+20%',
      '★2 双雷图腾：开局再携 1 颗闪电球',
      '★3 静电灼烧：对麻痹或超导敌人伤害 +15%，元素反应伤害升至 +30%',
      '★4 雷光横扫：开局再携横向激光，直通【磁轨脉冲】觉醒',
      '★5 生命图腾：释放奥义时回复 15% 最大生命',
    ],
    strongAgainstBosses: ['boss_lich', 'boss_golem'],
  },
  frost_witch_mage: {
    id: 'frost_witch_mage',
    name: '霜咒女巫·薇拉',
    shortName: '薇拉',
    title: '冰棺封印流',
    rarity: 4,
    school: 'frost_storm',
    schoolLabel: '霜咒秘法',
    schoolBadgeIcon: '🧊',
    spritePath: '/assets/sprites/mage_frost_witch.png',
    themeColorHex: '#93c5fd',
    unlockShards: 20,
    unlockChapter: 12,
    baseBonusAtkAtUnlock: 18,
    baseBonusHpAtUnlock: 260,
    atkPerLevel: 14.8,
    hpPerLevel: 120,
    atkPerStar: 40,
    hpPerStar: 330,
    launchIntervalMs: 62,
    aimExtraBounces: 0,
    starterBallsDesc: '开局自带 冰封球',
    getStarterExtraBalls: (stars) =>
      stars >= 4 ? ['ice', 'ice', 'fire'] : stars >= 2 ? ['ice', 'ice'] : ['ice'],
    launchStyleTitle: '霜咒低语',
    launchStyleDesc: '每波获 6% 护盾，冰冻率+8%·反应伤+20%；★3冰冻亡语65%冰棺溅射，★5偶数回合第6球升格【霜火融爆】且对冰冻敌+20%伤',
    ultName: '霜咒冰棺',
    ultIcon: '🧊',
    ultNormalDesc: '降下霜咒冰棺（280%伤害），冻结全体非首领魔物 2 回合',
    ultOverchargeDesc: '200%超载：伤害升至 400%，连首领一起冻结 2 回合',
    starNodes: [
      '★1 冰咒：自带冰封球，每波获 6% 护盾，冰冻率+8%·反应伤+20%',
      '★2 双重冰咒：开局再携 1 颗冰封球',
      '★3 深寒冰棺：冰冻率再+6%，被冰冻敌人死亡炸裂 65% 冰棺范围溅射',
      '★4 霜火交织：开局再携火球，反应伤升至 +30%，直通【霜火融爆】',
      '★5 冰棺碎裂：偶数回合第 6 球升格觉醒【霜火融爆】，对冰冻敌人伤害 +20%',
    ],
    strongAgainstBosses: ['boss_minotaur', 'boss_pharaoh'],
  },
};

export const ALL_MAGE_IDS: readonly MageHeroId[] = [
  'arcane_apprentice',
  'frost_archmage',
  'ember_pyromancer',
  'shadow_trickster',
  'storm_warder',
  'void_chronomancer',
  'tide_siren',
  'bone_necromancer',
  'totem_shaman',
  'frost_witch_mage',
];

export function computeMageBonusStats(state?: OwnedMageState | null): { atk: number; hp: number } {
  if (!state || !state.unlocked) return { atk: 0, hp: 0 };
  const meta = MAGE_HERO_META[state.id];
  if (!meta) return { atk: 0, hp: 0 };
  const lvSteps = Math.max(0, state.level - 1);
  const starSteps = Math.max(0, state.stars - 1);
  return {
    atk: Math.round(
      meta.baseBonusAtkAtUnlock + lvSteps * meta.atkPerLevel + starSteps * meta.atkPerStar,
    ),
    hp: Math.round(
      meta.baseBonusHpAtUnlock + lvSteps * meta.hpPerLevel + starSteps * meta.hpPerStar,
    ),
  };
}

export function computeMageLevelUpCost(level: number): { gold: number; crystals: number } {
  const safeLv = Math.max(1, level);
  return {
    gold: Math.round(140 + safeLv * 75 + Math.floor(safeLv / 8) * 120),
    crystals: safeLv % 5 === 0 ? Math.max(2, Math.floor(safeLv / 5) * 2) : 0,
  };
}

export function computeMageSchoolVsBossMultiplier(
  mageId: MageHeroId,
  bossKind: MonsterKind,
): number {
  const meta = MAGE_HERO_META[mageId];
  if (!meta) return 1.0;
  return meta.strongAgainstBosses.includes(bossKind) ? 1.25 : 1.0;
}

// ============================================================================
// 2. 四大秘术装备套装共鸣 + 8种战术副词条洗练 + 6件S级传世神装法器
// ============================================================================

export interface GearSetMetaDef {
  id: GearSetId;
  name: string;
  shortName: string;
  icon: string;
  colorHex: string;
  badgeClass: string;
  twoPieceDesc: string;
  fourPieceDesc: string;
}

export const GEAR_SET_META: Record<GearSetId, GearSetMetaDef> = {
  frost_soul: {
    id: 'frost_soul',
    name: '凛霜冰魂套',
    shortName: '凛霜套',
    icon: '❄️',
    colorHex: '#38bdf8',
    badgeClass: 'border-sky-400/70 bg-sky-950/90 text-sky-200',
    twoPieceDesc: '2件：生命上限 +10%，冰冻触发率 +12%',
    fourPieceDesc: '4件：弹珠命中冰冻或碎甲目标时，迸发 45% 攻击冰晶溅射周围',
  },
  inferno_core: {
    id: 'inferno_core',
    name: '熔核劫火套',
    shortName: '熔核套',
    icon: '🔥',
    colorHex: '#fb923c',
    badgeClass: 'border-orange-400/70 bg-orange-950/90 text-amber-200',
    twoPieceDesc: '2件：攻击力 +8%，爆炸与反应伤害 +22%',
    fourPieceDesc: '4件：每累计触发 3 次爆破/融化，自动轰击最密集怪群（180%伤害）',
  },
  arcane_storm: {
    id: 'arcane_storm',
    name: '星穹弹幕套',
    shortName: '星穹套',
    icon: '⚡',
    colorHex: '#60a5fa',
    badgeClass: 'border-indigo-400/70 bg-indigo-950/90 text-indigo-200',
    twoPieceDesc: '2件：墙体反弹增伤 +12%，奥义充能效率 +18%',
    fourPieceDesc: '4件：单回合连击达 20 Hit 时，向高危敌人追射 3 发追踪奥术飞弹',
  },
  shadow_stalker: {
    id: 'shadow_stalker',
    name: '暗影猎杀套',
    shortName: '暗影套',
    icon: '🗡️',
    colorHex: '#c084fc',
    badgeClass: 'border-purple-400/70 bg-purple-950/90 text-purple-200',
    twoPieceDesc: '2件：暴击率 +10%，侧后方背刺伤害 +20%',
    fourPieceDesc: '4件：击杀远程或精英怪时，本回合飞行弹珠增伤 +22% 并恢复 4% 生命',
  },
  radiant_aegis: {
    id: 'radiant_aegis',
    name: '圣堂雷光套',
    shortName: '圣堂套',
    icon: '✝️',
    colorHex: '#facc15',
    badgeClass: 'border-amber-300/75 bg-amber-950/90 text-amber-100',
    twoPieceDesc: '2件：过波护盾 +8%，闪电与激光特效伤害 +15%',
    fourPieceDesc: '4件：持盾期间全弹增伤 +18%，且每回合首次命中召唤天雷麻痹敌群',
  },
  titan_breaker: {
    id: 'titan_breaker',
    name: '泰坦破城套',
    shortName: '泰坦套',
    icon: '🔨',
    colorHex: '#fb7185',
    badgeClass: 'border-rose-400/75 bg-rose-950/90 text-rose-100',
    twoPieceDesc: '2件：首领与精英伤害 +12%，首领削韧效率 +20%',
    fourPieceDesc: '4件：首领破韧瘫痪期间全伤害再 +25%，且破韧瞬间额外回复 15% 奥义魔力',
  },
  chrono_weaver: {
    id: 'chrono_weaver',
    name: '时砂织梦套',
    shortName: '时砂套',
    icon: '⏳',
    colorHex: '#2dd4bf',
    badgeClass: 'border-teal-400/75 bg-teal-950/90 text-teal-100',
    twoPieceDesc: '2件：开局奥义能量 +20%，每波首次战术滑步免消耗并恢复 5% 生命',
    fourPieceDesc: '4件：弹珠滞空超 2.5 秒触发【时砂加速】，后续伤害 +28% 且每次撞击 +1.5% 魔力',
  },
  verdant_pact: {
    id: 'verdant_pact',
    name: '翡翠灵脉套',
    shortName: '翡翠套',
    icon: '🌿',
    colorHex: '#4ade80',
    badgeClass: 'border-emerald-400/75 bg-emerald-950/90 text-emerald-100',
    twoPieceDesc: '2件：生命上限 +12%，护甲减伤 +6%，过波额外回复 +4% 生命',
    fourPieceDesc: '4件：触发回血或护盾后本回合全弹附加 +16% 灵脉穿透伤，受击反震全场 35% 攻',
  },
  // v7.2: 4 new sets
  storm_herald: {
    id: 'storm_herald',
    name: '雷霆先驱套',
    shortName: '雷霆套',
    icon: '🌩️',
    colorHex: '#facc15',
    badgeClass: 'border-yellow-400/70 bg-yellow-950/90 text-yellow-100',
    twoPieceDesc: '2件：雷系弹珠（闪电/雷暴/磁轨）伤害 +15%',
    fourPieceDesc: '4件：对麻痹或超导中的敌人伤害 +25%',
  },
  bone_reaper: {
    id: 'bone_reaper',
    name: '骸骨收割套',
    shortName: '骸骨套',
    icon: '💀',
    colorHex: '#a3e635',
    badgeClass: 'border-lime-400/70 bg-lime-950/90 text-lime-100',
    twoPieceDesc: '2件：穿透系弹珠（钻头/狙击/穿云/熔芯）伤害 +15%',
    fourPieceDesc: '4件：对生命低于 30% 的敌人伤害 +30%',
  },
  beast_bond: {
    id: 'beast_bond',
    name: '兽灵契约套',
    shortName: '兽灵套',
    icon: '🐾',
    colorHex: '#2dd4bf',
    badgeClass: 'border-teal-400/70 bg-teal-950/90 text-teal-100',
    twoPieceDesc: '2件：圣兽技能伤害 +25%',
    fourPieceDesc: '4件：圣兽技能伤害再 +50%',
  },
  fortune_seeker: {
    id: 'fortune_seeker',
    name: '寻宝者套',
    shortName: '寻宝套',
    icon: '🪙',
    colorHex: '#fbbf24',
    badgeClass: 'border-amber-400/70 bg-amber-950/90 text-amber-100',
    twoPieceDesc: '2件：本局金币 +20%',
    fourPieceDesc: '4件：精英秘宝掉率大幅提升（主线60%/无尽40%）',
  },
};

export const ALL_GEAR_SET_IDS: readonly GearSetId[] = [
  'frost_soul',
  'inferno_core',
  'arcane_storm',
  'shadow_stalker',
  'radiant_aegis',
  'titan_breaker',
  'chrono_weaver',
  'verdant_pact',
  'storm_herald',
  'bone_reaper',
  'beast_bond',
  'fortune_seeker',
];

export function computeEquippedSetCounts(
  equipped: Partial<Record<GearSlotId, GearItemData | null>>,
): Record<GearSetId, number> {
  const counts: Record<GearSetId, number> = {
    frost_soul: 0,
    inferno_core: 0,
    arcane_storm: 0,
    shadow_stalker: 0,
    radiant_aegis: 0,
    titan_breaker: 0,
    chrono_weaver: 0,
    verdant_pact: 0,
    storm_herald: 0,
    bone_reaper: 0,
    beast_bond: 0,
    fortune_seeker: 0,
  };
  for (const piece of Object.values(equipped)) {
    if (piece?.setId && counts[piece.setId] !== undefined) {
      counts[piece.setId] += 1;
    }
  }
  return counts;
}

export const GEAR_AFFIX_META: Record<
  GearAffixKind,
  { label: string; icon: string; minVal: number; maxVal: number }
> = {
  crit_rate: { label: '暴击率', icon: '💥', minVal: 0.03, maxVal: 0.08 },
  wall_bounce: { label: '墙反增伤', icon: '🔀', minVal: 0.05, maxVal: 0.12 },
  boss_break: { label: '首领削韧', icon: '🔨', minVal: 0.08, maxVal: 0.18 },
  reaction_dmg: { label: '反应伤害', icon: '⚗️', minVal: 0.08, maxVal: 0.18 },
  flank_dmg: { label: '背刺增伤', icon: '🗡️', minVal: 0.08, maxVal: 0.18 },
  ult_charge: { label: '奥义充能', icon: '🔋', minVal: 0.06, maxVal: 0.15 },
  wave_shield: { label: '过波护盾', icon: '🛡️', minVal: 0.03, maxVal: 0.07 },
  atk_pct: { label: '攻击加成', icon: '⚔️', minVal: 0.04, maxVal: 0.1 },
  // v7.2
  fire_dmg: { label: '火系增伤', icon: '🔥', minVal: 0.06, maxVal: 0.15 },
  frost_dmg: { label: '冰系增伤', icon: '❄️', minVal: 0.06, maxVal: 0.15 },
  thunder_dmg: { label: '雷系增伤', icon: '⚡', minVal: 0.06, maxVal: 0.15 },
  pierce_dmg: { label: '穿透增伤', icon: '🏹', minVal: 0.06, maxVal: 0.15 },
  pet_dmg: { label: '圣兽增伤', icon: '🐾', minVal: 0.1, maxVal: 0.25 },
  kill_heal: { label: '击杀回血', icon: '💚', minVal: 0.004, maxVal: 0.01 },
};

export const ALL_AFFIX_KINDS: readonly GearAffixKind[] = [
  'crit_rate',
  'wall_bounce',
  'boss_break',
  'reaction_dmg',
  'flank_dmg',
  'ult_charge',
  'wave_shield',
  'atk_pct',
  'fire_dmg',
  'frost_dmg',
  'thunder_dmg',
  'pierce_dmg',
  'pet_dmg',
  'kill_heal',
];

/** v7.2: the original 8 affixes fill a piece's base slots (so older rolls are unchanged)… */
export const BASE_AFFIX_KINDS: readonly GearAffixKind[] = ALL_AFFIX_KINDS.slice(0, 8);
/** …and T4+ pieces get one extra bonus slot drawn from the 6 element/mechanic affixes. */
export const BONUS_AFFIX_KINDS: readonly GearAffixKind[] = ALL_AFFIX_KINDS.slice(8);

export function getBonusAffixCount(tier: GearTier): number {
  return tier >= 4 ? 1 : 0;
}

export function roundAffixValue(kind: GearAffixKind, raw: number): number {
  return kind === 'kill_heal'
    ? Math.max(0.003, Math.round(raw * 1000) / 1000)
    : Math.max(0.02, Math.round(raw * 100) / 100);
}

export function formatGearAffixChip(affix: GearAffix): string {
  const meta = GEAR_AFFIX_META[affix.kind];
  if (!meta) return '';
  // kill heal is a fraction of a percent per kill
  const pct = affix.kind === 'kill_heal' ? Math.round(affix.value * 1000) / 10 : Math.round(affix.value * 100);
  return `${meta.icon}${meta.label} +${pct}%`;
}

/** Base affix slots (original 8-kind pool). */
export function getBaseAffixCountForTier(tier: GearTier, isRelic = false): number {
  if (isRelic) {
    // v7.2: S-Relics always carry more affixes than a normal piece of the same tier (T3 2 → T4+ 4)
    return tier <= 3 ? 2 : 4;
  }
  if (tier <= 1) return 0;
  if (tier === 2) return 1;
  if (tier === 3) return 2;
  // v7.2: mythic (T5) gear gains a 4th affix over legendary (T4)
  return tier >= 5 ? 4 : 3;
}

/** Total affix slots = base slots + the v7.2 bonus slot on T4+ pieces. */
export function getAffixCountForTier(tier: GearTier, isRelic = false): number {
  return getBaseAffixCountForTier(tier, isRelic) + getBonusAffixCount(tier);
}

export function rollDeterministicAffixes(
  tier: GearTier,
  seedInput: number,
  isRelic = false,
): GearAffix[] {
  const count = getAffixCountForTier(tier, isRelic);
  const baseCount = getBaseAffixCountForTier(tier, isRelic);
  if (count <= 0) return [];
  let s = (Math.abs(Math.floor(seedInput)) * 1664525 + 1013904223) >>> 0;
  const nextRand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
  const pool = [...BASE_AFFIX_KINDS];
  const bonusPool = [...BONUS_AFFIX_KINDS];
  const result: GearAffix[] = [];
  const tierScale = Math.min(1, (tier - 1) / 4 + (isRelic ? 0.22 : 0));

  for (let i = 0; i < count; i += 1) {
    const src = i < baseCount ? pool : bonusPool;
    if (src.length === 0) break;
    const pickIdx = Math.floor(nextRand() * src.length);
    const kind = src.splice(pickIdx, 1)[0]!;
    const meta = GEAR_AFFIX_META[kind];
    const raw = meta.minVal + (meta.maxVal - meta.minVal) * (0.35 + 0.65 * nextRand() * tierScale);
    const rounded = roundAffixValue(kind, raw);
    result.push({ kind, value: rounded });
  }
  return result;
}

/**
 * Random drops keep rolling the original 8 sets (so set completion odds don't get diluted); the
 * v7.2 sets come from set conversion and the new S-relics' default sets.
 */
export function rollDeterministicSetId(seedInput: number): GearSetId {
  const rollable = ALL_GEAR_SET_IDS.slice(0, 8);
  const idx = Math.abs(Math.floor(seedInput)) % rollable.length;
  return rollable[idx]!;
}

// ============================================================================
// 3. 十二件 S 级传世神装法器（每部位2件不同流派传世神器，直接改变弹道与技能形态！）
// ============================================================================

export interface RelicGearMetaDef {
  id: RelicGearId;
  slot: GearSlotId;
  name: string;
  spritePath: string;
  defaultSetId: GearSetId;
  morphTitle: string;
  morphDesc: string;
  /** v7.2: CSS filter for relics that borrow another relic's art */
  tintFilter?: string;
}

export const RELIC_GEAR_META: Record<RelicGearId, RelicGearMetaDef> = {
  relic_staff_eternal: {
    id: 'relic_staff_eternal',
    slot: 'staff',
    name: 'S·永恒双龙星杖',
    spritePath: '/assets/sprites/relic_staff_eternal.png',
    defaultSetId: 'arcane_storm',
    morphTitle: '双龙破界弹道',
    morphDesc: '每次发射的首球与末球化为双龙巨弹（伤害+35%·削韧+100%），命中释放星辰震荡波',
  },
  relic_staff_frostfire: {
    id: 'relic_staff_frostfire',
    slot: 'staff',
    name: 'S·冰火双极权杖',
    spritePath: '/assets/sprites/relic_staff_frostfire.png',
    defaultSetId: 'inferno_core',
    morphTitle: '冰火元素共鸣',
    morphDesc: '每次发射第1/4颗弹珠交替附魔冰霜与烈焰，元素反应（融化/超导/爆燃）伤害额外 +40%',
  },
  relic_robe_astral: {
    id: 'relic_robe_astral',
    slot: 'robe',
    name: 'S·星穹涅槃法袍',
    spritePath: '/assets/sprites/relic_robe_astral.png',
    defaultSetId: 'frost_soul',
    morphTitle: '星穹冰涅结界',
    morphDesc: '过波回血提升至 10%；绝境锁血触发时瞬间撑开 35% 最大生命圣盾并冰封全场 1 回合',
  },
  relic_robe_dragonscale: {
    id: 'relic_robe_dragonscale',
    slot: 'robe',
    name: 'S·龙炎壁垒圣袍',
    spritePath: '/assets/sprites/relic_robe_dragonscale.png',
    defaultSetId: 'titan_breaker',
    morphTitle: '龙鳞反震壁垒',
    morphDesc: '护甲减伤 +10%，每回合开局自动生成 12% 龙炎护盾；受击时对全场反震 120% 攻烈焰波并灼烧 2 回合',
  },
  relic_ring_ouroboros: {
    id: 'relic_ring_ouroboros',
    slot: 'ring',
    name: 'S·衔尾蛇噬魔戒',
    spritePath: '/assets/sprites/relic_ring_ouroboros.png',
    defaultSetId: 'chrono_weaver',
    morphTitle: '噬魔连击雷罚',
    morphDesc: '单回合每达成 15 连击，自动劈下一道 110% 攻击噬魔落雷（前 2 次另汲取 +3% 奥义魔力）',
  },
  relic_ring_phoenix: {
    id: 'relic_ring_phoenix',
    slot: 'ring',
    name: 'S·焚天凤羽指环',
    spritePath: '/assets/sprites/relic_ring_phoenix.png',
    defaultSetId: 'inferno_core',
    morphTitle: '凤羽暴击涅槃',
    morphDesc: '暴击率 +10%、暴击伤害 +30%；弹珠触发暴击时 35% 概率迸发 65% 攻击范围凤火溅射',
  },
  relic_crown_solstice: {
    id: 'relic_crown_solstice',
    slot: 'crown',
    name: 'S·日月交辉圣冠',
    spritePath: '/assets/sprites/relic_crown_solstice.png',
    defaultSetId: 'arcane_storm',
    morphTitle: '日月轮回超载',
    morphDesc: '开局奥义能量额外 +40%；释放 200% 超载奥义后立即返还 20% 魔力',
  },
  relic_crown_tempest: {
    id: 'relic_crown_tempest',
    slot: 'crown',
    name: 'S·苍穹雷帝圣冕',
    spritePath: '/assets/sprites/relic_crown_tempest.png',
    defaultSetId: 'radiant_aegis',
    morphTitle: '雷帝连锁统御',
    morphDesc: '闪电链与激光伤害 +30%，每击破敌盾或首领破韧瘫痪时劈落 180% 攻天雷并回复 12% 奥义魔力',
  },
  relic_bracer_thunder: {
    id: 'relic_bracer_thunder',
    slot: 'bracer',
    name: 'S·雷铸龙鳞护腕',
    spritePath: '/assets/sprites/relic_bracer_thunder.png',
    defaultSetId: 'frost_soul',
    morphTitle: '墙反电弧迸射',
    morphDesc: '每颗弹珠首次撞击石墙反弹时，自动向最近敌人迸射一道 85% 攻击的感电雷弧',
  },
  relic_bracer_gravity: {
    id: 'relic_bracer_gravity',
    slot: 'bracer',
    name: 'S·虚空引力臂环',
    spritePath: '/assets/sprites/relic_bracer_gravity.png',
    defaultSetId: 'chrono_weaver',
    morphTitle: '虚空折跃聚爆',
    morphDesc: '弹珠每反弹 4 次释放微型引力牵引与 75% 攻击范围脉冲，且对首领削韧效率额外 +25%',
  },
  relic_boots_phantom: {
    id: 'relic_boots_phantom',
    slot: 'boots',
    name: 'S·幻影神行战靴',
    spritePath: '/assets/sprites/relic_boots_phantom.png',
    defaultSetId: 'shadow_stalker',
    morphTitle: '次元神行背刺',
    morphDesc: '侧后背刺增伤 +25%；穿过空间虫洞或倍增门时伤害 +22% 且暴击率 +20%',
  },
  relic_boots_windwalker: {
    id: 'relic_boots_windwalker',
    slot: 'boots',
    name: 'S·疾风瞬步战靴',
    spritePath: '/assets/sprites/relic_boots_windwalker.png',
    defaultSetId: 'verdant_pact',
    morphTitle: '疾风战术追猎',
    morphDesc: '每波额外 +1 次战术滑步；使用滑步后张开 14% 疾风护盾，本回合首击必暴且伤害 +25%',
  },
  // v7.2: 6 new S-relics (dedicated original icons)
  relic_staff_tidecaller: {
    id: 'relic_staff_tidecaller',
    slot: 'staff',
    name: 'S·潮汐咏唱权杖',
    spritePath: '/assets/sprites/relic_staff_tidecaller.png',
    defaultSetId: 'storm_herald',
    morphTitle: '潮汐回响',
    morphDesc: '每次释放奥义后获得 20% 最大生命护盾，并使奥义伤害 +15%',
  },
  relic_robe_bonelord: {
    id: 'relic_robe_bonelord',
    slot: 'robe',
    name: 'S·骸王亡语披风',
    spritePath: '/assets/sprites/relic_robe_bonelord.png',
    defaultSetId: 'bone_reaper',
    morphTitle: '亡语续命',
    morphDesc: '击杀精英、小首领或首领时回复 8% 最大生命',
  },
  relic_ring_beastlord: {
    id: 'relic_ring_beastlord',
    slot: 'ring',
    name: 'S·兽王契约指环',
    spritePath: '/assets/sprites/relic_ring_beastlord.png',
    defaultSetId: 'beast_bond',
    morphTitle: '兽王共鸣',
    morphDesc: '圣兽技能伤害 +60%',
  },
  relic_crown_fortune: {
    id: 'relic_crown_fortune',
    slot: 'crown',
    name: 'S·富饶黄金王冠',
    spritePath: '/assets/sprites/relic_crown_fortune.png',
    defaultSetId: 'fortune_seeker',
    morphTitle: '黄金丰饶',
    morphDesc: '本局金币 +35%，全部伤害 +8%',
  },
  relic_bracer_executioner: {
    id: 'relic_bracer_executioner',
    slot: 'bracer',
    name: 'S·处刑者护腕',
    spritePath: '/assets/sprites/relic_bracer_executioner.png',
    defaultSetId: 'bone_reaper',
    morphTitle: '断罪处刑',
    morphDesc: '对生命低于 35% 的敌人伤害 +35%',
  },
  relic_boots_tide: {
    id: 'relic_boots_tide',
    slot: 'boots',
    name: 'S·潮行战靴',
    spritePath: '/assets/sprites/relic_boots_tide.png',
    defaultSetId: 'storm_herald',
    morphTitle: '潮行步法',
    morphDesc: '每波额外 +1 次战术滑步，开局护盾 +8%',
  },
};

export const ALL_RELIC_GEAR_IDS: readonly RelicGearId[] = [
  'relic_staff_eternal',
  'relic_staff_frostfire',
  'relic_robe_astral',
  'relic_robe_dragonscale',
  'relic_ring_ouroboros',
  'relic_ring_phoenix',
  'relic_crown_solstice',
  'relic_crown_tempest',
  'relic_bracer_thunder',
  'relic_bracer_gravity',
  'relic_boots_phantom',
  'relic_boots_windwalker',
  'relic_staff_tidecaller',
  'relic_robe_bonelord',
  'relic_ring_beastlord',
  'relic_crown_fortune',
  'relic_bracer_executioner',
  'relic_boots_tide',
];

// ============================================================================
// 4. 三系连线天赋树基石 (Keystones) 与 魔宠三阶进化形态
// ============================================================================

export interface TalentBranchMetaDef {
  id: TalentBranchId;
  name: string;
  icon: string;
  colorHex: string;
  nodeIds: [TalentNodeId, TalentNodeId, TalentNodeId];
  keystoneId: TalentKeystoneId;
  keystoneName: string;
  keystoneIcon: string;
  keystoneDesc: string;
  unlockTotalLevels: number;
  unlockCrystals: number;
}

export const TALENT_BRANCH_META: readonly TalentBranchMetaDef[] = [
  {
    id: 'destruction',
    name: '毁灭法则系',
    icon: '🔥',
    colorHex: '#f97316',
    nodeIds: ['might', 'precision', 'giant_slayer'],
    keystoneId: 'keystone_overdrive',
    keystoneName: '终焉超载',
    keystoneIcon: '☄️',
    keystoneDesc: '滞空超3.2秒超载：伤+35%且削韧翻倍',
    unlockTotalLevels: 10,
    unlockCrystals: 8,
  },
  {
    id: 'trickery',
    name: '诡术星轨系',
    icon: '🔮',
    colorHex: '#38bdf8',
    nodeIds: ['arsenal', 'ricochet', 'mana_flow'],
    keystoneId: 'keystone_chain_bloom',
    keystoneName: '星轨裂变',
    keystoneIcon: '✨',
    keystoneDesc: '首颗触发机关/背刺球，分裂1颗追踪球',
    unlockTotalLevels: 10,
    unlockCrystals: 8,
  },
  {
    id: 'guardian',
    name: '守护圣盾系',
    icon: '🛡️',
    colorHex: '#34d399',
    nodeIds: ['vitality', 'aegis', 'fortune'],
    keystoneId: 'keystone_aegis_riposte',
    keystoneName: '圣盾反震',
    keystoneIcon: '⚡',
    keystoneDesc: '回合末盾未破：下回暴击+20%并震荡前排',
    unlockTotalLevels: 10,
    unlockCrystals: 8,
  },
];

export const PET_EVOLUTION_META: Record<
  PetId,
  {
    stageNames: [string, string, string]; // Lv.1..4 | Lv.5..9 | Lv.10+
    stagePerks: [string, string, string];
  }
> = {
  ice_dragon: {
    stageNames: ['初生·冰晶幼龙', '觉醒·霜翼飞龙', '圣兽·极寒冰龙皇'],
    stagePerks: [
      'Lv.1 初生：每2回合吐息冰封前排高危怪',
      'Lv.5 觉醒：冰息弹射冻结第 2 名远程威胁怪',
      'Lv.10 圣兽：每波开局自动冻结最前排 1 名敌人并附加碎甲',
    ],
  },
  flame_fox: {
    stageNames: ['初生·烈焰灵狐', '觉醒·赤尾妖狐', '圣兽·九尾天狐皇'],
    stagePerks: [
      'Lv.1 初生：每2回合天降狐火灼烧怪群',
      'Lv.5 觉醒：狐火对持盾怪破盾并对首领造成双倍削韧',
      'Lv.10 圣兽：狐火额外引爆周围炸药桶并传染烈焰灼烧',
    ],
  },
  thunder_owl: {
    stageNames: ['初生·雷鸣雏枭', '觉醒·星雷羽枭', '圣兽·苍穹雷帝枭'],
    stagePerks: [
      'Lv.1 初生：每2回合落雷精准狙击后排射手/奶妈',
      'Lv.5 觉醒：落雷弹跳 +1 目标并施加超导碎甲',
      'Lv.10 圣兽：每次施法额外为法师回复 +6% 奥义魔力',
    ],
  },
  gold_slime: {
    stageNames: ['初生·招财金灵', '觉醒·皇冠金灵', '圣兽·黄金丰饶神灵'],
    stagePerks: [
      'Lv.1 初生：每2回合张开 15% 最大生命金盾',
      'Lv.5 觉醒：施法时同时回复 5% 生命并额外产落金币',
      'Lv.10 圣兽：护盾量提升至 24% 且精英怪遗物掉率提升',
    ],
  },
  stone_gargoyle: {
    stageNames: ['初生·石像幼卫', '觉醒·磐石守卫', '圣兽·不朽石像守卫'],
    stagePerks: [
      'Lv.1 初生：每2回合套12%护盾并石拳砸击前排',
      'Lv.5 觉醒：额外获得 1 次完全格挡（抵挡下一次攻击）',
      'Lv.10 圣兽：护盾升至 18%，格挡可叠加至 2 次',
    ],
  },
  ember_bat: {
    stageNames: ['初生·炎翼幼蝠', '觉醒·赤炎血蝠', '圣兽·炎翼血蝠王'],
    stagePerks: [
      'Lv.1 初生：每2回合突袭最后排敌人并吸取生命',
      'Lv.5 觉醒：突袭附加 2 回合灼烧',
      'Lv.10 圣兽：同时突袭 2 名后排敌人',
    ],
  },
  star_slime: {
    stageNames: ['初生·星渊幼团', '觉醒·星渊分裂体', '圣兽·星渊史莱姆皇'],
    stagePerks: [
      'Lv.1 初生：每2回合分裂冲撞 3 名敌人并套10%护盾',
      'Lv.5 觉醒：冲撞后额外回复 5% 生命',
      'Lv.10 圣兽：分裂冲撞升至 4 次',
    ],
  },
};

export function getPetEvolutionStageIndex(level: number): 0 | 1 | 2 {
  if (level >= 10) return 2;
  if (level >= 5) return 1;
  return 0;
}

// ============================================================================
// 5. 星界祈愿圣坛（独立召唤页签：契约可操控法师 / S神装 / 稀有魔宠）
// ============================================================================

export interface SummonBannerDef {
  id: SummonBannerId;
  title: string;
  subtitle: string;
  badgeText: string;
  poolSummary: string;
  accentHex: string;
  featuredMages: MageHeroId[];
  featuredRelics: RelicGearId[];
  featuredPets: PetId[];
  featuredSets?: GearSetId[];
  dailyUpLabel?: string;
  dailyRotationDayKey?: string;
}

export const SUMMON_BANNERS: readonly SummonBannerDef[] = [
  {
    id: 'banner_archmages',
    title: '元素大魔导祈愿',
    subtitle: '100% 纯法师与魂晶池 · 每日轮换 1 位★5大魔导 + ★4法师 UP（绝不歪装备/魔宠）',
    badgeText: '🧙 纯法师池',
    poolSummary: '★5 大魔导 · ★4 史诗法师 · ★3 升星魂晶',
    accentHex: '#38bdf8',
    featuredMages: ['frost_archmage', 'shadow_trickster'],
    featuredRelics: [],
    featuredPets: [],
  },
  {
    id: 'banner_mixed',
    title: '星界万象混合池',
    subtitle: '法师与套装每日轮换 UP，魔宠与 S 神装随章节进度加入。',
    badgeText: '🌌 万象混合',
    poolSummary: '★5 含大魔导+S神装+圣兽契约 · ★4 法师/魔宠/T3套装 · ★3 魂晶/T2套装',
    accentHex: '#ec4899',
    featuredMages: ['ember_pyromancer', 'storm_warder'],
    featuredRelics: ['relic_staff_eternal', 'relic_ring_phoenix'],
    featuredPets: ['flame_fox'],
    featuredSets: ['inferno_core', 'arcane_storm'],
  },
  {
    id: 'banner_sanctuary',
    title: '契约魔宠圣坛',
    subtitle: '★4、★5 各有 75% 概率抽取魔宠。若该星级尚无可抽魔宠，改为同星级法师。',
    badgeText: '🐾 魔宠专精',
    poolSummary: '★5 圣兽契约(+2级)或法师 · ★4 魔宠(+1级)或法师 · ★3 魂晶与晶石',
    accentHex: '#a855f7',
    featuredMages: ['void_chronomancer', 'storm_warder'],
    featuredRelics: [],
    featuredPets: ['ice_dragon'],
  },
  {
    id: 'banner_relics',
    title: '传世神装锻造池',
    subtitle: '100% 纯神装与12大套装池 · 18件S神装(T3紫阶起步)，每日轮换双神装+双套装 UP！',
    badgeText: '⚔️ 纯神装池',
    poolSummary: '★5 S神装 · ★4 T3套装 · ★3 T2套装',
    accentHex: '#f59e0b',
    featuredMages: [],
    featuredRelics: ['relic_staff_eternal', 'relic_robe_astral'],
    featuredPets: [],
    featuredSets: ['arcane_storm', 'frost_soul'],
  },
];

const ARCHMAGE_DAILY_UP_ROTATION: readonly {
  mages: MageHeroId[];
  label: string;
}[] = [
  { mages: ['frost_archmage', 'shadow_trickster'], label: '今日 UP：凛冬瑟琳(★5) · 暗影夜刃(★4)' },
  { mages: ['ember_pyromancer', 'storm_warder'], label: '今日 UP：灰烬凯尔(★5) · 雷霆瓦伦(★4)' },
  {
    mages: ['void_chronomancer', 'shadow_trickster', 'storm_warder'],
    label: '今日 UP：星界露娜(★5) · 夜刃/瓦伦(★4)',
  },
  // v7.2 新法师轮换（第12章开放乌鲁/薇拉 UP，第20章起再开放妮芙/莫尔 UP）
  {
    mages: ['frost_archmage', 'totem_shaman', 'frost_witch_mage'],
    label: '今日 UP：凛冬瑟琳(★5) · 乌鲁/薇拉(★4)',
  },
  {
    mages: ['tide_siren', 'totem_shaman'],
    label: '今日 UP：潮汐妮芙(★5) · 雷霆乌鲁(★4)',
  },
  {
    mages: ['bone_necromancer', 'frost_witch_mage'],
    label: '今日 UP：亡语莫尔(★5) · 霜咒薇拉(★4)',
  },
];

const RELIC_DAILY_UP_ROTATION: readonly {
  relics: RelicGearId[];
  sets: GearSetId[];
  label: string;
}[] = [
  {
    relics: ['relic_staff_eternal', 'relic_robe_astral'],
    sets: ['arcane_storm', 'frost_soul'],
    label: '今日 UP：永恒星杖 · 星穹法袍 · 星穹/凛霜套',
  },
  {
    relics: ['relic_ring_ouroboros', 'relic_crown_solstice'],
    sets: ['inferno_core', 'arcane_storm'],
    label: '今日 UP：衔尾蛇戒 · 日月圣冠 · 熔核/星穹套',
  },
  {
    relics: ['relic_bracer_thunder', 'relic_boots_phantom'],
    sets: ['frost_soul', 'shadow_stalker'],
    label: '今日 UP：雷铸护腕 · 幻影战靴 · 凛霜/暗影套',
  },
  {
    relics: ['relic_staff_frostfire', 'relic_robe_dragonscale'],
    sets: ['inferno_core', 'titan_breaker'],
    label: '今日 UP：冰火权杖 · 龙炎圣袍 · 熔核/泰坦套',
  },
  {
    relics: ['relic_ring_phoenix', 'relic_crown_tempest'],
    sets: ['radiant_aegis', 'inferno_core'],
    label: '今日 UP：凤羽指环 · 雷帝圣冕 · 圣堂/熔核套',
  },
  {
    relics: ['relic_bracer_gravity', 'relic_boots_windwalker'],
    sets: ['chrono_weaver', 'verdant_pact'],
    label: '今日 UP：虚空臂环 · 疾风战靴 · 时砂/翡翠套',
  },
  // v7.2
  {
    relics: ['relic_staff_tidecaller', 'relic_boots_tide'],
    sets: ['storm_herald', 'beast_bond'],
    label: '今日 UP：潮汐权杖 · 潮行战靴 · 雷霆/兽灵套',
  },
  {
    relics: ['relic_robe_bonelord', 'relic_bracer_executioner'],
    sets: ['bone_reaper', 'fortune_seeker'],
    label: '今日 UP：骸王披风 · 处刑护腕 · 骸骨/寻宝套',
  },
  {
    relics: ['relic_ring_beastlord', 'relic_crown_fortune'],
    sets: ['beast_bond', 'fortune_seeker'],
    label: '今日 UP：兽王指环 · 富饶王冠 · 兽灵/寻宝套',
  },
];

const PET_DAILY_UP_ROTATION: readonly {
  pets: PetId[];
  mages: MageHeroId[];
  label: string;
  /** Matches PET_META[pets[0]].unlockChapter for chapter-aware daily UP filtering without circular imports. */
  unlockChapter: number;
}[] = [
  { pets: ['ice_dragon'], mages: ['frost_archmage', 'storm_warder'], label: '今日 UP：极寒冰龙皇 · 寒霜契约', unlockChapter: 6 },
  { pets: ['flame_fox'], mages: ['ember_pyromancer', 'shadow_trickster'], label: '今日 UP：九尾天狐皇 · 烈焰契约', unlockChapter: 9 },
  { pets: ['thunder_owl'], mages: ['void_chronomancer', 'storm_warder'], label: '今日 UP：苍穹雷帝枭 · 雷鸣契约', unlockChapter: 12 },
  { pets: ['gold_slime'], mages: ['frost_archmage', 'shadow_trickster'], label: '今日 UP：黄金丰饶神灵 · 丰饶契约', unlockChapter: 16 },
  // v7.2
  { pets: ['stone_gargoyle'], mages: ['void_chronomancer', 'totem_shaman'], label: '今日 UP：不朽石像守卫 · 磐石契约', unlockChapter: 14 },
  { pets: ['ember_bat'], mages: ['ember_pyromancer', 'frost_witch_mage'], label: '今日 UP：炎翼血蝠王 · 炎翼契约', unlockChapter: 18 },
  { pets: ['star_slime'], mages: ['tide_siren', 'frost_witch_mage'], label: '今日 UP：星渊史莱姆 · 星渊契约', unlockChapter: 24 },
];

export function getDayIndexFromKey(dayKey: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dayKey || '').trim());
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
  }
  let hash = 0;
  for (let i = 0; i < dayKey.length; i += 1) {
    hash = (hash * 31 + dayKey.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function positiveMod(val: number, len: number): number {
  return ((val % len) + len) % len;
}

export function getDailySummonBanner(
  bannerId: SummonBannerId,
  dayKey: string = getLocalDayKey(),
  unlockedChapter?: number,
): SummonBannerDef {
  const base = SUMMON_BANNERS.find((b) => b.id === bannerId) ?? SUMMON_BANNERS[0]!;
  const dayIdx = getDayIndexFromKey(dayKey);

  const eligibleArchmages =
    typeof unlockedChapter === 'number'
      ? ARCHMAGE_DAILY_UP_ROTATION.filter((entry) =>
          entry.mages.every((m) => (MAGE_HERO_META[m]?.unlockChapter ?? 0) <= unlockedChapter),
        )
      : ARCHMAGE_DAILY_UP_ROTATION;
  const archmagePool =
    eligibleArchmages.length > 0 ? eligibleArchmages : [ARCHMAGE_DAILY_UP_ROTATION[0]!];

  const eligiblePets =
    typeof unlockedChapter === 'number'
      ? PET_DAILY_UP_ROTATION.filter(
          (entry) =>
            entry.unlockChapter <= unlockedChapter &&
            entry.mages.every((m) => (MAGE_HERO_META[m]?.unlockChapter ?? 0) <= unlockedChapter),
        )
      : PET_DAILY_UP_ROTATION;
  const petPool =
    eligiblePets.length > 0
      ? eligiblePets
      : typeof unlockedChapter === 'number'
        ? [PET_DAILY_UP_ROTATION[0]!]
        : PET_DAILY_UP_ROTATION;

  if (base.id === 'banner_archmages') {
    const rot = archmagePool[positiveMod(dayIdx, archmagePool.length)]!;
    return {
      ...base,
      featuredMages: [...rot.mages],
      featuredRelics: [],
      featuredPets: [],
      dailyUpLabel: rot.label,
      dailyRotationDayKey: dayKey,
    };
  }

  if (base.id === 'banner_relics') {
    const rot = RELIC_DAILY_UP_ROTATION[positiveMod(dayIdx, RELIC_DAILY_UP_ROTATION.length)]!;
    return {
      ...base,
      featuredMages: [],
      featuredRelics: [...rot.relics],
      featuredPets: [],
      featuredSets: [...rot.sets],
      dailyUpLabel: rot.label,
      dailyRotationDayKey: dayKey,
    };
  }

  if (base.id === 'banner_sanctuary') {
    const rot = petPool[positiveMod(dayIdx, petPool.length)]!;
    return {
      ...base,
      featuredMages: [...rot.mages],
      featuredRelics: [],
      featuredPets: [...rot.pets],
      dailyUpLabel: rot.label,
      dailyRotationDayKey: dayKey,
    };
  }

  // banner_mixed: rotates 1 ★5 Mage + 1 ★4 Mage + 2 S-Relics + 1 Pet + 2 Sets daily!
  const mageRot = archmagePool[positiveMod(dayIdx + 1, archmagePool.length)]!;
  const relicRot =
    RELIC_DAILY_UP_ROTATION[positiveMod(dayIdx + 2, RELIC_DAILY_UP_ROTATION.length)]!;
  const petRot = petPool[positiveMod(dayIdx + 1, petPool.length)]!;
  const leadMage = MAGE_HERO_META[mageRot.mages[0]!]?.shortName ?? '大魔导';
  const leadRelic = RELIC_GEAR_META[relicRot.relics[0]!]?.name.replace(/^S·/, '') ?? 'S神装';
  const petLabels: Record<PetId, string> = {
    ice_dragon: '冰龙',
    flame_fox: '火狐',
    thunder_owl: '雷枭',
    gold_slime: '金灵',
    stone_gargoyle: '石像',
    ember_bat: '炎蝠',
    star_slime: '星渊',
  };
  const leadPet = petLabels[petRot.pets[0]!] ?? '魔宠';
  const includePets = unlockedChapter === undefined || unlockedChapter >= SUMMON_CATEGORY_CHAPTERS.pets;
  const includeRelics = unlockedChapter === undefined || unlockedChapter >= SUMMON_CATEGORY_CHAPTERS.relics;
  const leads = [leadMage];
  if (includeRelics) leads.push(leadRelic);
  if (includePets) leads.push(leadPet);

  return {
    ...base,
    subtitle: includeRelics
      ? '法师、套装、魔宠与 S 神装每日轮换 UP。法师和魔宠随章节逐步开放。'
      : `法师与套装可抽。第 ${SUMMON_CATEGORY_CHAPTERS.pets} 章加入魔宠，第 ${SUMMON_CATEGORY_CHAPTERS.relics} 章加入 S 神装。`,
    poolSummary: includeRelics ? base.poolSummary : includePets
      ? '★5 大魔导 · ★4 法师/魔宠/T3套装 · ★3 魂晶/T2套装'
      : '★5 大魔导 · ★4 法师/T3套装 · ★3 魂晶/T2套装',
    featuredMages: [...mageRot.mages],
    featuredRelics: includeRelics ? [...relicRot.relics] : [],
    featuredPets: includePets ? [...petRot.pets] : [],
    featuredSets: [...relicRot.sets],
    dailyUpLabel: `今日 UP · ${leads.join(' · ')}`,
    dailyRotationDayKey: dayKey,
  };
}

export function getDailySummonBanners(
  dayKey: string = getLocalDayKey(),
  unlockedChapter?: number,
): SummonBannerDef[] {
  return SUMMON_BANNERS.map((b) => getDailySummonBanner(b.id, dayKey, unlockedChapter));
}

export interface EmberShopItemDef {
  id: string;
  title: string;
  subtitle: string;
  costEmbers: number;
  icon: string;
  rewardKind: 'wish_scroll' | 'mage_shards' | 'relic_random' | 'crystals' | 'ascend_core';
  targetMageId?: MageHeroId;
  amount: number;
}

export const EMBER_SHOP_ITEMS: readonly EmberShopItemDef[] = [
  {
    id: 'shop_scroll_1',
    title: '秘术祈愿券 ×1',
    subtitle: '星界圣坛单次祈愿凭证',
    costEmbers: 12,
    icon: '📜',
    rewardKind: 'wish_scroll',
    amount: 1,
  },
  {
    id: 'shop_ascend_core',
    title: '神装升阶神石 ×1',
    subtitle: '用于将 S级传世神装突破至神话品阶',
    costEmbers: 45,
    icon: '💎',
    rewardKind: 'ascend_core',
    amount: 1,
  },
  {
    id: 'shop_relic_box',
    title: '传世S神装圣匣',
    subtitle: '必得 1 件随机部位 S级传世神装！',
    costEmbers: 55,
    icon: '👑',
    rewardKind: 'relic_random',
    amount: 1,
  },
  {
    id: 'shop_frost_shards',
    title: '瑟琳魂晶 ×15',
    subtitle: '用于解锁或升星【凛冬霜语者】',
    costEmbers: 28,
    icon: '❄️',
    rewardKind: 'mage_shards',
    targetMageId: 'frost_archmage',
    amount: 15,
  },
  {
    id: 'shop_ember_shards',
    title: '凯尔魂晶 ×15',
    subtitle: '用于解锁或升星【灰烬炎术士】',
    costEmbers: 28,
    icon: '🔥',
    rewardKind: 'mage_shards',
    targetMageId: 'ember_pyromancer',
    amount: 15,
  },
  {
    id: 'shop_void_shards',
    title: '露娜魂晶 ×15',
    subtitle: '用于解锁或升星【星界占星师】',
    costEmbers: 28,
    icon: '🪐',
    rewardKind: 'mage_shards',
    targetMageId: 'void_chronomancer',
    amount: 15,
  },
  {
    id: 'shop_shadow_shards',
    title: '夜刃魂晶 ×15',
    subtitle: '用于解锁或升星【暗影诡术师】',
    costEmbers: 20,
    icon: '🗡️',
    rewardKind: 'mage_shards',
    targetMageId: 'shadow_trickster',
    amount: 15,
  },
  {
    id: 'shop_storm_shards',
    title: '瓦伦魂晶 ×15',
    subtitle: '用于解锁或升星【雷霆圣裁官】',
    costEmbers: 20,
    icon: '⚡',
    rewardKind: 'mage_shards',
    targetMageId: 'storm_warder',
    amount: 15,
  },
  {
    id: 'shop_crystals_15',
    title: '秘术晶石 ×15',
    subtitle: '用于装备词条洗练与法则基石觉醒',
    costEmbers: 16,
    icon: '🔮',
    rewardKind: 'crystals',
    amount: 15,
  },
];

// ============================================================================
// 6. 精英词缀、12 件局内秘术遗物与第 6/13 波秘术弹珠工坊事件
// ============================================================================

export const ELITE_AFFIX_META: Record<
  EliteAffixId,
  { name: string; icon: string; chip: string; desc: string }
> = {
  aegis_shield: {
    name: '秘法圣盾',
    icon: '🛡️',
    chip: '首击免疫',
    desc: '周身环绕金色圣盾抵消首次弹珠伤害；多段连击、钻头贯穿或法师奥义可直接击碎',
  },
  berserk: {
    name: '血怒狂暴',
    icon: '🔥',
    chip: '半血狂暴',
    desc: '生命低于 50% 时攻击力提升 35% 且立即缩短蓄力冷却，需优先集火或冰封控杀',
  },
  split_brood: {
    name: '魔胎分裂',
    icon: '♻️',
    chip: '亡语分裂',
    desc: '被击杀时在左右相邻空位分裂出次生魔物，范围爆破与连锁闪电可一网打尽',
  },
  vampiric: {
    name: '噬魂汲取',
    icon: '🩸',
    chip: '吸血回复',
    desc: '命中法师或未受击推进时恢复自身 12% 最大生命，持续灼烧可有效压制回血',
  },
  iron_hide: {
    name: '玄铁硬甲',
    icon: '🪨',
    chip: '非暴击减伤',
    desc: '非暴击伤害降低 30%；暴击、侧背暴击与法师奥义不受影响，适合用折返背刺或高暴击流派破甲',
  },
  warded: {
    name: '元素结界',
    icon: '🔰',
    chip: '免疫冰冻',
    desc: '无法被冰冻；改用灼烧、雷电或直接爆发伤害解决它',
  },
  phalanx: {
    name: '统御方阵',
    icon: '🏛️',
    chip: '邻近减伤',
    desc: '相邻（含斜角）友军受到的伤害降低 20%，应优先击杀方阵核心再清理周围',
  },
  mana_drain: {
    name: '噬魔触须',
    icon: '🌀',
    chip: '命中吸魔',
    desc: '每被弹珠命中一次，法师失去 2 点奥义魔力；用少量高伤命中或范围伤害快速解决',
  },
};

export interface RunRelicMetaDef {
  id: RunRelicId;
  name: string;
  icon: string;
  shortChip: string;
  desc: string;
  /** v7.2: 'cursed' relics trade a lasting drawback for a large upside */
  rarity: 'rare' | 'epic' | 'mythic' | 'cursed';
}

export const RUN_RELIC_META: Record<RunRelicId, RunRelicMetaDef> = {
  relic_prism_core: {
    id: 'relic_prism_core',
    name: '棱镜星核',
    icon: '🔮',
    shortChip: '机关增幅+暴击',
    desc: '折射棱镜与倍增门持续回合 +2，弹珠触发任意场地机关时本球暴击率 +18%',
    rarity: 'epic',
  },
  relic_storm_coil: {
    id: 'relic_storm_coil',
    name: '磁暴星环',
    icon: '🧲',
    shortChip: '闪电链+2目标',
    desc: '所有闪电球与极寒雷暴球的弹跳上限 +2，且超导碎甲易伤效果提升至 +40%',
    rarity: 'epic',
  },
  relic_ember_tinder: {
    id: 'relic_ember_tinder',
    name: '灰烬火种',
    icon: '🔥',
    shortChip: '亡语传染灼烧',
    desc: '处于灼烧状态的敌人死亡时，爆燃 80% 范围伤害并将剩余灼烧传染给最近敌人',
    rarity: 'rare',
  },
  relic_backstab_dagger: {
    id: 'relic_backstab_dagger',
    name: '暗影背刺刃',
    icon: '🗡️',
    shortChip: '顶壁折返穿刺',
    desc: '弹珠撞到顶壁折返向下后，下一次命中敌人会直接穿透过去并造成 +35% 伤害（可与夜刃★5 的背刺必暴叠加）',
    rarity: 'mythic',
  },
  relic_aegis_crest: {
    id: 'relic_aegis_crest',
    name: '不屈圣徽',
    icon: '🛡️',
    shortChip: '过波12%圣盾',
    desc: '每进入新波次自动获得 12% 最大生命奥术护盾，稳固抵御远程冷箭',
    rarity: 'rare',
  },
  relic_chrono_hourglass: {
    id: 'relic_chrono_hourglass',
    name: '时光沙漏',
    icon: '⏳',
    shortChip: '每3回合+3球',
    desc: '每第 3 个发射回合触发时空加速，本回合额外追加发射 +3 颗强化奥术球！',
    rarity: 'mythic',
  },
  relic_frost_crown: {
    id: 'relic_frost_crown',
    name: '永冻冰冠',
    icon: '❄️',
    shortChip: '冰冻率+冰伤↑',
    desc: '所有冰系弹珠冻结概率 +15%，且对处于冰冻状态的敌人造成伤害 +30%',
    rarity: 'epic',
  },
  relic_split_prism: {
    id: 'relic_split_prism',
    name: '双生魔镜',
    icon: '🪞',
    shortChip: '分裂球+1子弹',
    desc: '分裂子母球与陨星子母弹在命中分裂时，额外多生成 +1 颗迷你弹珠！',
    rarity: 'epic',
  },
  relic_breaker_hammer: {
    id: 'relic_breaker_hammer',
    name: '碎星重锤',
    icon: '🔨',
    shortChip: '削韧+60%·破防↑',
    desc: '对首领星辰韧性条的削韧效率 +60%，且首领破防瘫痪期间承伤提升至 205%！',
    rarity: 'mythic',
  },
  relic_vampire_fang: {
    id: 'relic_vampire_fang',
    name: '猩红圣爵',
    icon: '🍷',
    shortChip: '击杀续航回血',
    desc: '击杀精英怪或每累计击杀 6 名普通魔物时，立即为法师恢复 6% 最大生命',
    rarity: 'rare',
  },
  relic_mana_chalice: {
    id: 'relic_mana_chalice',
    name: '星涌圣杯',
    icon: '🏆',
    shortChip: '充能+35%·开大盾',
    desc: '奥义魔力获取效率 +35%，每次释放法师奥义后立即获得 12% 最大生命护盾',
    rarity: 'epic',
  },
  relic_portal_compass: {
    id: 'relic_portal_compass',
    name: '次元罗盘',
    icon: '🧭',
    shortChip: '周期铺设虫洞',
    desc: '每推进 2 波自动在棋盘铺设一对【空间虫洞】或一座【圣泉水晶】，直切敌军后排！',
    rarity: 'mythic',
  },
  // v7.2: 12 new run relics (3 cursed trade-offs)
  relic_pierce_quiver: {
    id: 'relic_pierce_quiver',
    name: '穿云箭袋',
    icon: '🏹',
    shortChip: '穿透系伤害+30%',
    desc: '钻头、狙击、弑神穿云与熔芯破城钻造成的伤害 +30%',
    rarity: 'epic',
  },
  relic_inferno_heart: {
    id: 'relic_inferno_heart',
    name: '炎狱之心',
    icon: '❤️‍🔥',
    shortChip: '灼烧目标增伤',
    desc: '对处于灼烧状态的敌人造成的伤害 +22%',
    rarity: 'epic',
  },
  relic_frost_heart: {
    id: 'relic_frost_heart',
    name: '霜魄之心',
    icon: '💠',
    shortChip: '击杀冰冻回能',
    desc: '击杀处于冰冻状态的敌人时，立即恢复 6% 奥义魔力',
    rarity: 'rare',
  },
  relic_thunder_heart: {
    id: 'relic_thunder_heart',
    name: '雷殛之心',
    icon: '🌩️',
    shortChip: '麻痹超导增伤',
    desc: '对处于麻痹或超导状态的敌人造成的伤害 +22%',
    rarity: 'epic',
  },
  relic_guardian_heart: {
    id: 'relic_guardian_heart',
    name: '守护圣心',
    icon: '💛',
    shortChip: '有盾时增伤',
    desc: '法师拥有护盾时，所有弹珠伤害 +15%',
    rarity: 'rare',
  },
  relic_fission_core: {
    id: 'relic_fission_core',
    name: '裂变核心',
    icon: '⚛️',
    shortChip: '弹仓越多越强',
    desc: '弹仓每比开局多 1 颗魔球，全部伤害 +3%（最多 +30%）',
    rarity: 'epic',
  },
  relic_boss_hunter: {
    id: 'relic_boss_hunter',
    name: '猎王徽记',
    icon: '👑',
    shortChip: '首领精英+25%',
    desc: '对首领、小首领与精英造成的伤害 +25%',
    rarity: 'mythic',
  },
  relic_lucky_coin: {
    id: 'relic_lucky_coin',
    name: '幸运金币',
    icon: '🪙',
    shortChip: '金币+40%',
    desc: '本局拾取的金币 +40%',
    rarity: 'rare',
  },
  relic_second_wind: {
    id: 'relic_second_wind',
    name: '不灭余烬',
    icon: '🕯️',
    shortChip: '濒死回生一次',
    desc: '本局第一次生命低于 30% 时，立即恢复 30% 生命并获得 20% 护盾',
    rarity: 'mythic',
  },
  relic_glass_cannon: {
    id: 'relic_glass_cannon',
    name: '琉璃炮心',
    icon: '🔻',
    shortChip: '诅咒：-20%生命·+35%伤',
    desc: '【诅咒】最大生命永久 -20%，换取全部伤害 +35%',
    rarity: 'cursed',
  },
  relic_blood_contract: {
    id: 'relic_blood_contract',
    name: '血契魔典',
    icon: '🩸',
    shortChip: '诅咒：每回合失血·暴击+20%',
    desc: '【诅咒】每次发射前失去 4% 当前生命（不会致死），换取暴击率 +20%',
    rarity: 'cursed',
  },
  relic_hunger_blade: {
    id: 'relic_hunger_blade',
    name: '饥渴魔刃',
    icon: '🗡️',
    shortChip: '诅咒：过波失血·伤害+40%',
    desc: '【诅咒】每进入新波次失去 8% 最大生命（不会致死），换取全部伤害 +40%',
    rarity: 'cursed',
  },
};

export const ALL_RUN_RELIC_IDS: readonly RunRelicId[] = [
  'relic_prism_core',
  'relic_storm_coil',
  'relic_ember_tinder',
  'relic_backstab_dagger',
  'relic_aegis_crest',
  'relic_chrono_hourglass',
  'relic_frost_crown',
  'relic_split_prism',
  'relic_breaker_hammer',
  'relic_vampire_fang',
  'relic_mana_chalice',
  'relic_portal_compass',
  'relic_pierce_quiver',
  'relic_inferno_heart',
  'relic_frost_heart',
  'relic_thunder_heart',
  'relic_guardian_heart',
  'relic_fission_core',
  'relic_boss_hunter',
  'relic_lucky_coin',
  'relic_second_wind',
  'relic_glass_cannon',
  'relic_blood_contract',
  'relic_hunger_blade',
];

export const ARCANE_WORKSHOP_EVENTS: readonly Omit<PendingArcaneEvent, 'wave'>[] = [
  {
    eventId: 'workshop_deck_forge',
    title: '秘术弹珠工坊',
    subtitle: '古老矮人熔炉仍在运转，可精简提纯弹仓或聚变高阶魔球。',
    choices: [
      {
        id: 'cull_normal_boost',
        title: '弹仓精炼提纯',
        costChip: '剔除1颗普通球',
        rewardChip: '全弹永久伤害 +22%',
        icon: '⚒️',
        variant: 'crimson',
      },
      {
        id: 'awaken_ball_fusion',
        title: '高阶魔球聚变',
        costChip: '炉火灌注',
        rewardChip: '直得1颗觉醒魔球',
        icon: '🔮',
        variant: 'purple',
      },
      {
        id: 'forge_random_relic',
        title: '锻造秘术遗物',
        costChip: '稳健锻造',
        rewardChip: '秘宝三选一(满转攻+18%)',
        icon: '🏺',
        variant: 'gold',
      },
    ],
  },
  {
    eventId: 'sanctuary_blood_pact',
    title: '星蚀古神祭坛',
    subtitle: '石坛上悬浮着古老秘宝与圣泉，献出一丝本源即可换取破界之力。',
    choices: [
      {
        id: 'pact_mythic_relic',
        title: '鲜血秘宝契约',
        costChip: '扣18%当前血',
        rewardChip: '传说秘宝三选一·攻+18%',
        icon: '🩸',
        variant: 'crimson',
      },
      {
        id: 'pact_portal_gate',
        title: '开启次元通道',
        costChip: '星轨共鸣',
        rewardChip: '虫洞+倍增门+50能',
        icon: '🌌',
        variant: 'purple',
      },
      {
        id: 'pact_holy_spring',
        title: '沐浴星辰圣泉',
        costChip: '虔诚祈祷',
        rewardChip: '回50%血+20%盾',
        icon: '💚',
        variant: 'green',
      },
    ],
  },
  {
    eventId: 'chrono_observatory',
    title: '观星学者秘藏',
    subtitle: '残存的星盘仍在推演命运，注入魔力即可换取超载爆发或元素弹珠。',
    choices: [
      {
        id: 'obs_overcharge_now',
        title: '星核超载灌注',
        costChip: '立即充能',
        rewardChip: '200%超载+12%暴',
        icon: '⚡',
        variant: 'gold',
      },
      {
        id: 'obs_twin_special',
        title: '双生元素馈赠',
        costChip: '拓展弹仓',
        rewardChip: '得闪电球+冰封球',
        icon: '❄️',
        variant: 'purple',
      },
      {
        id: 'obs_evade_cloak',
        title: '披挂幻影斗篷',
        costChip: '稳固防线',
        rewardChip: '2次闪避·削韧+30%',
        icon: '🌙',
        variant: 'green',
      },
    ],
  },
  {
    eventId: 'alchemist_transmute',
    title: '炼金点金炉',
    subtitle: '沸腾的元素坩埚散发异彩，可将普通弹珠染色转化为元素魔球。',
    choices: [
      {
        id: 'alc_transmute_frost',
        title: '极寒染色淬炼',
        costChip: '转化2颗普通球',
        rewardChip: '变2颗冰封寒球',
        icon: '❄️',
        variant: 'purple',
      },
      {
        id: 'alc_transmute_fire',
        title: '劫火染色淬炼',
        costChip: '转化2颗普通球',
        rewardChip: '变2颗爆裂火球',
        icon: '🔥',
        variant: 'crimson',
      },
      {
        id: 'alc_transmute_storm',
        title: '雷磁染色淬炼',
        costChip: '转化2颗普通球',
        rewardChip: '变2颗闪电魔球',
        icon: '⚡',
        variant: 'gold',
      },
    ],
  },
  {
    eventId: 'mirror_cloning_vat',
    title: '幻镜复制池',
    subtitle: '水银魔镜映照出弹仓核心，可复刻牌组中最强的特殊或觉醒魔球。',
    choices: [
      {
        id: 'mirror_clone_best',
        title: '高阶魔球复刻',
        costChip: '水银倒影',
        rewardChip: '复制最强特殊魔球',
        icon: '🪞',
        variant: 'purple',
      },
      {
        id: 'mirror_split_infuse',
        title: '裂变棱镜灌注',
        costChip: '镜面折射',
        rewardChip: '得分裂球·墙反+16%',
        icon: '🫧',
        variant: 'gold',
      },
      {
        id: 'mirror_calm_ward',
        title: '镜花水月护佑',
        costChip: '澄澈冥想',
        rewardChip: '回35%血+1次闪避',
        icon: '🌙',
        variant: 'green',
      },
    ],
  },
  {
    eventId: 'titan_anvil',
    title: '泰坦破城砧',
    subtitle: '远古巨神遗留的锻铁重砧，专为击碎巨型首领护甲与韧性打造。',
    choices: [
      {
        id: 'titan_boss_slayer',
        title: '重锤破城铭刻',
        costChip: '巨砧淬火',
        rewardChip: '首领与精英伤+28%',
        icon: '🔨',
        variant: 'crimson',
      },
      {
        id: 'titan_break_shred',
        title: '碎星削韧锻打',
        costChip: '星铁重铸',
        rewardChip: '削韧+45%·得钻头球',
        icon: '🔩',
        variant: 'gold',
      },
      {
        id: 'titan_aegis_plate',
        title: '泰坦碎星护盾',
        costChip: '披挂重铠',
        rewardChip: '35%护盾+15%血限',
        icon: '🛡️',
        variant: 'green',
      },
    ],
  },
  {
    eventId: 'shadow_sharpening',
    title: '暗影磨刀台',
    subtitle: '幽影刺客留下的淬锋砂轮，令石墙折射与破甲贯穿更加凌厉。',
    choices: [
      {
        id: 'shadow_wall_edge',
        title: '折跃锋刃打磨',
        costChip: '暗影淬刃',
        rewardChip: '墙反伤害 +24%',
        icon: '🔀',
        variant: 'purple',
      },
      {
        id: 'shadow_drill_gift',
        title: '穿甲暗刃武装',
        costChip: '诡道秘匣',
        rewardChip: '得钻头球·背刺+22%',
        icon: '🗡️',
        variant: 'crimson',
      },
      {
        id: 'shadow_smoke_veil',
        title: '夜幕烟雾潜行',
        costChip: '隐匿气息',
        rewardChip: '2次闪避·暴击+8%',
        icon: '🌑',
        variant: 'green',
      },
    ],
  },
  {
    eventId: 'storm_capacitor',
    title: '雷磁蓄能舱',
    subtitle: '嗡鸣运转的高压电弧蓄能舱，向外奔涌着充沛的雷霆魔力。',
    choices: [
      {
        id: 'cap_crit_overclock',
        title: '高压电弧超频',
        costChip: '雷磁过载',
        rewardChip: '暴击率+12%·伤↑',
        icon: '💥',
        variant: 'gold',
      },
      {
        id: 'cap_lightning_charge',
        title: '引雷入匣充能',
        costChip: '导流线圈',
        rewardChip: '得闪电球·即充50%魔力',
        icon: '⚡',
        variant: 'purple',
      },
      {
        id: 'cap_tesla_turret',
        title: '架设磁暴线圈',
        costChip: '机关部署',
        rewardChip: '铺磁暴塔·25%护盾',
        icon: '🧲',
        variant: 'green',
      },
    ],
  },
  {
    eventId: 'blood_chalice_altar',
    title: '猩红圣餐台',
    subtitle: '暗夜礼堂中的黄金圣爵，可燃血换取狂暴输出或稳健调息回血。',
    choices: [
      {
        id: 'chalice_blood_fury',
        title: '狂血噬魂圣餐',
        costChip: '扣20%当前血',
        rewardChip: '伤+25%·连击吸血',
        icon: '🩸',
        variant: 'crimson',
      },
      {
        id: 'chalice_crimson_orb',
        title: '凝血黑洞秘仪',
        costChip: '扣12%当前血',
        rewardChip: '得黑洞球·暴+10%',
        icon: '🌀',
        variant: 'purple',
      },
      {
        id: 'chalice_pure_draught',
        title: '饮下净化甘露',
        costChip: '稳健调息',
        rewardChip: '恢复35%生命+清寒',
        icon: '🍷',
        variant: 'green',
      },
    ],
  },
  {
    eventId: 'chrono_prism_loom',
    title: '时之织星机',
    subtitle: '交织星界光阴的精密织机，可提速齐射倾泻并扩充弹幕规模。',
    choices: [
      {
        id: 'loom_rapid_volley',
        title: '光阴连发提速',
        costChip: '时轨校准',
        rewardChip: '射速加快·+1魔球',
        icon: '⏳',
        variant: 'gold',
      },
      {
        id: 'loom_sniper_prism',
        title: '星轨索敌编织',
        costChip: '折光织造',
        rewardChip: '得狙击球·铺棱镜阵',
        icon: '🎯',
        variant: 'purple',
      },
      {
        id: 'loom_mana_weave',
        title: '星涌回流织锦',
        costChip: '魔力回环',
        rewardChip: '充能+20%·回血',
        icon: '✨',
        variant: 'green',
      },
    ],
  },
  {
    eventId: 'glacial_fountain',
    title: '凛冬冰泉',
    subtitle: '永不干涸的极寒灵泉，浸润弹珠可提升冻结率并凝结寒冰护盾。',
    choices: [
      {
        id: 'glacial_freeze_aegis',
        title: '极寒霜脉洗礼',
        costChip: '寒泉浸润',
        rewardChip: '冰冻+14%·过波盾',
        icon: '🧊',
        variant: 'purple',
      },
      {
        id: 'glacial_ice_twin',
        title: '凝结冰封寒球',
        costChip: '冰魄塑形',
        rewardChip: '获得2颗冰封寒球',
        icon: '❄️',
        variant: 'gold',
      },
      {
        id: 'glacial_calm_heal',
        title: '冰泉净心疗愈',
        costChip: '寒雾庇护',
        rewardChip: '回40%血+25%盾',
        icon: '💧',
        variant: 'green',
      },
    ],
  },
  {
    eventId: 'dragon_hoard_vault',
    title: '古龙秘宝库',
    subtitle: '沉睡古龙盘踞过的黄金宝窟，陈列着金币、秘术遗物与光棱魔球。',
    choices: [
      {
        id: 'hoard_gold_relic',
        title: '开启古龙秘匣',
        costChip: '搜刮秘宝',
        rewardChip: '丰厚金币+秘宝三选一',
        icon: '💰',
        variant: 'gold',
      },
      {
        id: 'hoard_dragon_might',
        title: '龙血战纹灌顶',
        costChip: '龙威淬体',
        rewardChip: '全伤+16%·25%盾',
        icon: '🐉',
        variant: 'crimson',
      },
      {
        id: 'hoard_laser_cross',
        title: '拾取圣龙光棱',
        costChip: '古龙遗珍',
        rewardChip: '得横激光+纵激光球',
        icon: '💠',
        variant: 'purple',
      },
    ],
  },
  // --- v7.2: 8 个新奇遇（商队/赌局/献祭/诅咒宝库/元素泉/试炼/草庐/魔井） ---
  {
    eventId: 'wandering_merchant',
    title: '流浪商队',
    subtitle: '驼铃声中，商队老板摊开货物：只收你本局拾取的金币（交易后的金币不会带出秘境）。',
    choices: [
      {
        id: 'shop_buy_relic',
        title: '购买秘宝',
        costChip: '花费本局金币',
        rewardChip: '秘宝三选一',
        icon: '🛒',
        variant: 'gold',
      },
      {
        id: 'shop_buy_heal',
        title: '购买圣水',
        costChip: '花费本局金币',
        rewardChip: '回复 40% 生命',
        icon: '🧪',
        variant: 'green',
      },
      {
        id: 'shop_upgrade_ball',
        title: '魔球淬炼',
        costChip: '花费本局金币',
        rewardChip: '随机特殊魔球升 1 阶',
        icon: '⚒️',
        variant: 'purple',
      },
    ],
  },
  {
    eventId: 'gambler_altar',
    title: '命运骰坛',
    subtitle: '骰子在古老石坛上自行滚动。胜者得到一切，败者付出代价。',
    choices: [
      {
        id: 'gamble_power',
        title: '押上战意',
        costChip: '50%：失去 12% 生命',
        rewardChip: '50%：伤害 +30%',
        icon: '🎲',
        variant: 'crimson',
      },
      {
        id: 'gamble_relic',
        title: '押上护盾',
        costChip: '50%：失去全部护盾与 10% 生命',
        rewardChip: '50%：传说秘宝三选一',
        icon: '🎰',
        variant: 'purple',
      },
      {
        id: 'gamble_walk',
        title: '见好就收',
        costChip: '无',
        rewardChip: '回复 10% 生命',
        icon: '🚶',
        variant: 'green',
      },
    ],
  },
  {
    eventId: 'sacrifice_shrine',
    title: '献祭神龛',
    subtitle: '神龛只接受真正珍贵的东西。',
    choices: [
      {
        id: 'sac_ball_mythic',
        title: '献上魔球',
        costChip: '失去 1 颗特殊魔球',
        rewardChip: '传说秘宝三选一',
        icon: '🔥',
        variant: 'crimson',
      },
      {
        id: 'sac_hp_power',
        title: '献上血肉',
        costChip: '最大生命 -15%',
        rewardChip: '伤害 +28%',
        icon: '🩸',
        variant: 'crimson',
      },
      {
        id: 'sac_mana_ball',
        title: '献上魔力',
        costChip: '清空奥义魔力',
        rewardChip: '得到 1 颗随机特殊魔球',
        icon: '🔮',
        variant: 'purple',
      },
    ],
  },
  {
    eventId: 'cursed_vault',
    title: '诅咒宝库',
    subtitle: '宝石堆满了地窖，但每一颗都缠着诅咒。',
    choices: [
      {
        id: 'vault_blood',
        title: '血契宝石',
        costChip: '获得诅咒秘宝【血契魔典】',
        rewardChip: '结算宝石+25~75(满转半额+攻)',
        icon: '🩸',
        variant: 'crimson',
      },
      {
        id: 'vault_hunger',
        title: '饥渴宝石',
        costChip: '获得诅咒秘宝【饥渴魔刃】',
        rewardChip: '结算宝石+25~75(满转半额+攻)',
        icon: '🗡️',
        variant: 'crimson',
      },
      {
        id: 'vault_leave',
        title: '只拿金币',
        costChip: '无',
        rewardChip: '本局金币 +120~370',
        icon: '🪙',
        variant: 'gold',
      },
    ],
  },
  {
    eventId: 'elemental_font',
    title: '元素之泉',
    subtitle: '三眼泉水各自翻涌着不同的元素之力。',
    choices: [
      {
        id: 'font_fire',
        title: '炽焰泉',
        costChip: '饮下烈焰',
        rewardChip: '火球 +1 颗并升 1 阶',
        icon: '🔥',
        variant: 'crimson',
      },
      {
        id: 'font_frost',
        title: '寒霜泉',
        costChip: '饮下冰霜',
        rewardChip: '冰球 +1 颗并升 1 阶',
        icon: '❄️',
        variant: 'purple',
      },
      {
        id: 'font_thunder',
        title: '雷霆泉',
        costChip: '饮下雷光',
        rewardChip: '闪电球 +1 颗并升 1 阶',
        icon: '⚡',
        variant: 'gold',
      },
    ],
  },
  {
    eventId: 'training_ground',
    title: '古战士试炼场',
    subtitle: '残存的战魂愿意传授一种技艺。',
    choices: [
      {
        id: 'train_crit',
        title: '致命一击',
        costChip: '专注苦练',
        rewardChip: '暴击率 +10%',
        icon: '🎯',
        variant: 'crimson',
      },
      {
        id: 'train_wall',
        title: '折返之道',
        costChip: '专注苦练',
        rewardChip: '墙面反弹增伤 +10%',
        icon: '🧱',
        variant: 'purple',
      },
      {
        id: 'train_boss',
        title: '屠王之术',
        costChip: '专注苦练',
        rewardChip: '首领/精英伤害 +15%',
        icon: '👑',
        variant: 'gold',
      },
    ],
  },
  {
    eventId: 'hermit_hut',
    title: '隐士草庐',
    subtitle: '隐士为你煮了一壶药茶。',
    choices: [
      {
        id: 'hermit_heal',
        title: '安心休养',
        costChip: '无',
        rewardChip: '回复 50% 生命',
        icon: '🍵',
        variant: 'green',
      },
      {
        id: 'hermit_vigor',
        title: '强身药茶',
        costChip: '无',
        rewardChip: '最大生命 +10%',
        icon: '💪',
        variant: 'gold',
      },
      {
        id: 'hermit_ward',
        title: '护身符咒',
        costChip: '无',
        rewardChip: '每回合护盾 +6%',
        icon: '🧿',
        variant: 'purple',
      },
    ],
  },
  {
    eventId: 'mana_well',
    title: '星泉魔井',
    subtitle: '井底倒映着星空，魔力几乎要溢出来。',
    choices: [
      {
        id: 'well_fill',
        title: '汲满魔力',
        costChip: '无',
        rewardChip: '奥义魔力 +100',
        icon: '🌟',
        variant: 'gold',
      },
      {
        id: 'well_attune',
        title: '魔力共鸣',
        costChip: '无',
        rewardChip: '奥义充能效率 +15%',
        icon: '🔆',
        variant: 'purple',
      },
      {
        id: 'well_hunt',
        title: '猎魔回响',
        costChip: '无',
        rewardChip: '每次击杀额外 +2 魔力',
        icon: '🌙',
        variant: 'green',
      },
    ],
  },
];

// ============================================================================
// 7. 每日元素霸主悬赏（5 大轮换元素首领 · 推荐克制法师享 1.45× 伤害与 +50% 削韧）
// ============================================================================

export interface DailyBountyTierRewardDef {
  tier: DailyBountyTier;
  label: string;
  hpScale: number;
  atkScale: number;
  gold: number;
  gems: number;
  crystals: number;
  astralEmbers: number;
  mageShards: number;
  ascendCores: number;
}

export interface DailyBountyDef {
  id: DailyBountyBossId;
  name: string;
  title: string;
  subtitle: string;
  icon: string;
  themeColorHex: string;
  bossKind: MonsterKind;
  bossSpritePath: string;
  realmId: number;
  boardBgPath: string;
  dioramaBgPath: string;
  modifierId: ChapterModifierId;
  featuredMageId: MageHeroId;
  weaknessChip: string;
  counterTip: string;
  tierRewards: Record<DailyBountyTier, DailyBountyTierRewardDef>;
}

const DEFAULT_BOUNTY_TIER_REWARDS: Record<DailyBountyTier, DailyBountyTierRewardDef> = {
  1: {
    tier: 1,
    label: '先锋悬赏',
    hpScale: 1.35,
    atkScale: 1.25,
    gold: 880,
    gems: 55,
    crystals: 5,
    astralEmbers: 8,
    mageShards: 4,
    ascendCores: 0,
  },
  2: {
    tier: 2,
    label: '精英悬赏',
    hpScale: 1.9,
    atkScale: 1.55,
    gold: 1480,
    gems: 85,
    crystals: 9,
    astralEmbers: 13,
    mageShards: 6,
    ascendCores: 0,
  },
  3: {
    tier: 3,
    label: '大师悬赏',
    hpScale: 2.65,
    atkScale: 1.9,
    gold: 2350,
    gems: 125,
    crystals: 14,
    astralEmbers: 20,
    mageShards: 9,
    ascendCores: 1,
  },
  4: {
    tier: 4,
    label: '炼狱霸主',
    hpScale: 3.6,
    atkScale: 2.35,
    gold: 3500,
    gems: 170,
    crystals: 20,
    astralEmbers: 28,
    mageShards: 12,
    ascendCores: 1,
  },
};

export const DAILY_BOUNTY_BOSSES: readonly DailyBountyDef[] = [
  {
    id: 'bounty_frost_dragon',
    name: '永冻灾厄·霜翼骨龙皇',
    title: '极寒龙庭悬赏',
    subtitle: '5波极速讨伐 · 凛冬霜甲护体，劫火与融化核爆重创龙皇！',
    icon: '❄️',
    themeColorHex: '#38bdf8',
    bossKind: 'boss_dragon',
    bossSpritePath: '/assets/sprites/sprite_boss_dragon.png',
    realmId: 2,
    boardBgPath: '/assets/bg_board_crypt.jpg',
    dioramaBgPath: '/assets/diorama_ch2.jpg',
    modifierId: 'lava_ember',
    featuredMageId: 'ember_pyromancer',
    weaknessChip: '推荐克制：灰烬炎术士·凯尔 (1.45×伤 · +50%削韧)',
    counterTip: '派出凯尔引爆场上炸药桶与霜火融爆球，瞬破霜翼骨龙皇星辰韧性。',
    tierRewards: DEFAULT_BOUNTY_TIER_REWARDS,
  },
  {
    id: 'bounty_ember_minotaur',
    name: '炼狱霸主·熔核牛魔王',
    title: '地心熔炉悬赏',
    subtitle: '5波极速讨伐 · 狂暴重锤震地，极寒霜雷冻结熄灭炎威！',
    icon: '🔥',
    themeColorHex: '#f97316',
    bossKind: 'boss_minotaur',
    bossSpritePath: '/assets/sprites/sprite_boss_minotaur.png',
    realmId: 3,
    boardBgPath: '/assets/bg_board_lava.jpg',
    dioramaBgPath: '/assets/diorama_ch3.jpg',
    modifierId: 'frost_vein',
    featuredMageId: 'frost_archmage',
    weaknessChip: '推荐克制：凛冬霜语者·瑟琳 (1.45×伤 · +50%削韧)',
    counterTip: '派出瑟琳高频触发冰封与超导碎甲，打断牛魔王双列重锤狂怒。',
    tierRewards: DEFAULT_BOUNTY_TIER_REWARDS,
  },
  {
    id: 'bounty_storm_golem',
    name: '超载机神·磁暴泰坦王',
    title: '雷城中枢悬赏',
    subtitle: '5波极速讨伐 · 圣盾重甲防线，暗影穿刺绕后背刺贯杀！',
    icon: '⚙️',
    themeColorHex: '#a855f7',
    bossKind: 'boss_golem',
    bossSpritePath: '/assets/sprites/sprite_boss_golem.png',
    realmId: 9,
    boardBgPath: '/assets/bg_board_clockwork.jpg',
    dioramaBgPath: '/assets/diorama_ch9.jpg',
    modifierId: 'shield_fortress',
    featuredMageId: 'shadow_trickster',
    weaknessChip: '推荐克制：暗影诡术师·夜刃 (1.45×伤 · +50%削韧)',
    counterTip: '派出夜刃以钻头破盾与顶壁折返背刺暴击，迅速拆解泰坦星核护甲。',
    tierRewards: DEFAULT_BOUNTY_TIER_REWARDS,
  },
  {
    id: 'bounty_shadow_lich',
    name: '冥渊主宰·断罪巫妖皇',
    title: '永夜王座悬赏',
    subtitle: '5波极速讨伐 · 亡灵百鬼护法，圣堂雷光十字扫荡净化！',
    icon: '✝️',
    themeColorHex: '#facc15',
    bossKind: 'boss_lich',
    bossSpritePath: '/assets/sprites/sprite_boss_lich.png',
    realmId: 5,
    boardBgPath: '/assets/bg_board_throne.jpg',
    dioramaBgPath: '/assets/diorama_ch5.jpg',
    modifierId: 'storm_magnet',
    featuredMageId: 'storm_warder',
    weaknessChip: '推荐克制：雷霆圣裁官·瓦伦 (1.45×伤 · +50%削韧)',
    counterTip: '派出瓦伦张开电磁圣盾，以圣十字激光与磁轨脉冲一举清灭护法并麻痹巫妖。',
    tierRewards: DEFAULT_BOUNTY_TIER_REWARDS,
  },
  {
    id: 'bounty_astral_pharaoh',
    name: '星蚀神王·不朽金法老',
    title: '流沙太阳悬赏',
    subtitle: '5波极速讨伐 · 次元虫洞神罚，星界黑洞引力坍缩镇压！',
    icon: '🪐',
    themeColorHex: '#c084fc',
    bossKind: 'boss_pharaoh',
    bossSpritePath: '/assets/sprites/sprite_boss_pharaoh.png',
    realmId: 8,
    boardBgPath: '/assets/bg_board_desert.jpg',
    dioramaBgPath: '/assets/diorama_ch8.jpg',
    modifierId: 'prism_labyrinth',
    featuredMageId: 'void_chronomancer',
    weaknessChip: '推荐克制：星界占星师·露娜 (1.45×伤 · +50%削韧)',
    counterTip: '派出露娜借助3段星轨预判与倍增棱镜阵，将超新星送入顶廊聚爆法老。',
    tierRewards: DEFAULT_BOUNTY_TIER_REWARDS,
  },
];

function formatLocalDayKey(ms: number): string {
  const d = new Date(ms);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function dayKeyOrdinal(key: string): number {
  const [y, m, d] = key.split('-').map((p) => Number.parseInt(p, 10));
  return Math.floor(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / 86_400_000);
}

const DAY_KEY_HIGH_WATER_STORAGE = 'arcane_ball_mage_day_high_water_v1';
/** A high-water mark further ahead than this is treated as a mistaken clock and dropped. */
const DAY_KEY_MAX_FUTURE_DAYS = 2;
let dayKeyHighWater: string | null | undefined;

function readDayKeyHighWater(): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(DAY_KEY_HIGH_WATER_STORAGE) : null;
  } catch {
    return null;
  }
}

function writeDayKeyHighWater(key: string): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(DAY_KEY_HIGH_WATER_STORAGE, key);
  } catch {
    // ignore
  }
}

/**
 * Local calendar day key (YYYY-MM-DD) for daily resets.
 * v7.1: when read from the real clock (no explicit `nowMs`) the key never moves backwards, so
 * setting the device clock back a day no longer re-grants the free chest / patrols / tickets.
 * A high-water mark more than 2 days ahead (clock set far forward by mistake) is discarded.
 */
export function getLocalDayKey(nowMs?: number): string {
  if (typeof nowMs === 'number') {
    return formatLocalDayKey(Number.isFinite(nowMs) ? nowMs : Date.now());
  }
  const key = formatLocalDayKey(Date.now());
  if (dayKeyHighWater === undefined) dayKeyHighWater = readDayKeyHighWater();
  if (dayKeyHighWater) {
    const ahead = dayKeyOrdinal(dayKeyHighWater) - dayKeyOrdinal(key);
    if (ahead > 0 && ahead <= DAY_KEY_MAX_FUTURE_DAYS) return dayKeyHighWater;
  }
  if (key !== dayKeyHighWater) {
    dayKeyHighWater = key;
    writeDayKeyHighWater(key);
  }
  return key;
}

export function getDailyBountyById(id: DailyBountyBossId): DailyBountyDef {
  return DAILY_BOUNTY_BOSSES.find((b) => b.id === id) ?? DAILY_BOUNTY_BOSSES[0]!;
}

export function getDailyBountyByDayKey(dayKey: string): DailyBountyDef {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dayKey || '').trim());
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    const utcDayIndex = Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
    const idx =
      ((utcDayIndex % DAILY_BOUNTY_BOSSES.length) + DAILY_BOUNTY_BOSSES.length) %
      DAILY_BOUNTY_BOSSES.length;
    return DAILY_BOUNTY_BOSSES[idx]!;
  }
  let hash = 0;
  for (let i = 0; i < dayKey.length; i += 1) {
    hash = (hash * 31 + dayKey.charCodeAt(i)) >>> 0;
  }
  return DAILY_BOUNTY_BOSSES[hash % DAILY_BOUNTY_BOSSES.length]!;
}

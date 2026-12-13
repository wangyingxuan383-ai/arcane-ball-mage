import {
  type BallKind,
  type BoardPropKind,
  CHAPTERS_PER_REALM,
  type ChapterModifierId,
  type DailyBountyBossId,
  type DailyBountyTier,
  type DamageSourceKey,
  GEAR_TIER_MAX_LEVEL,
  type GearItemData,
  type GearSlotId,
  type GearTier,
  MAX_PARAGON_LEVEL,
  MAX_PET_LEVEL,
  type MonsterKind,
  type MageHeroId,
  type PersistentSave,
  type PetId,
  type SkillSchoolTag,
  type SkillUpgradeDef,
  type TalentNodeId,
  TOTAL_CAMPAIGN_CHAPTERS,
} from './contracts';

export { GEAR_TIER_MAX_LEVEL, MAX_PARAGON_LEVEL, MAX_PET_LEVEL };
import {
  GEAR_SET_META,
  RELIC_GEAR_META,
  computeEquippedSetCounts,
  computeMageBonusStats,
  MAGE_HERO_META,
  getDailyBountyById,
} from './mageArsenalCatalog';

export interface RealmConfig {
  id: number;
  name: string;
  boardBgPath: string;
  dioramaBgPath: string;
  primaryBossKind: MonsterKind;
  secondaryBossKind: MonsterKind;
  signatureMonsterKind: MonsterKind;
  signaturePropKind: BoardPropKind;
  themeColorHex: string;
  stageSuffixes: readonly string[];
  bossTitles: readonly [string, string, string, string];
}

export const REALM_CONFIGS: readonly RealmConfig[] = [
  {
    id: 1,
    name: '幽暗石牢',
    boardBgPath: '/assets/bg_board_dungeon.jpg',
    dioramaBgPath: '/assets/diorama_ch1.jpg',
    primaryBossKind: 'boss_minotaur',
    secondaryBossKind: 'boss_golem',
    signatureMonsterKind: 'jailer_warden',
    signaturePropKind: 'spike_grate',
    themeColorHex: '#f59e0b',
    stageSuffixes: [
      '苔石入口', '火把前哨', '铁栅囚室', '碎骨甬道', '断剑大厅',
      '暗渠水牢', '回音石廊', '禁卫军械', '黑铁刑台', '督军前殿',
      '深渊阶梯', '蛛网密室', '符文石门', '碎岩矿道', '古战遗迹',
      '血锤营地', '暗影拱廊', '巨石回廊', '炎狱封门', '石牢王座',
    ],
    bossTitles: ['熔火牛头督军', '碎岩重锤统领', '黑铁星核巨像', '深牢狂暴牛魔王'],
  },
  {
    id: 2,
    name: '凛冬古墓',
    boardBgPath: '/assets/bg_board_crypt.jpg',
    dioramaBgPath: '/assets/diorama_ch2.jpg',
    primaryBossKind: 'boss_dragon',
    secondaryBossKind: 'boss_lich',
    signatureMonsterKind: 'frost_revenant',
    signaturePropKind: 'ice_wall',
    themeColorHex: '#38bdf8',
    stageSuffixes: [
      '霜风墓道', '冰封石棺', '寒雾祭坛', '白骨长阶', '永冻冥河',
      '碎冰回廊', '寒鸦圣堂', '幽魂石窟', '冰晶碑林', '霜翼巢穴',
      '凛风裂谷', '亡者礼拜', '极寒剑冢', '冻土暗殿', '冰魄封印',
      '雪盲迷宫', '霜语钟楼', '冰冠前庭', '寒渊龙骨', '凛冬龙庭',
    ],
    bossTitles: ['极寒冰霜骨龙', '霜魂守墓巫妖', '凛冬碎冰古龙', '永冻冥渊骨龙皇'],
  },
  {
    id: 3,
    name: '炽焰矿坑',
    boardBgPath: '/assets/bg_board_lava.jpg',
    dioramaBgPath: '/assets/diorama_ch3.jpg',
    primaryBossKind: 'boss_minotaur',
    secondaryBossKind: 'boss_golem',
    signatureMonsterKind: 'magma_beetle',
    signaturePropKind: 'lava_vent',
    themeColorHex: '#fb7185',
    stageSuffixes: [
      '赤铁矿口', '硫磺烟道', '熔岩吊桥', '火蝠巢窟', '锻火熔炉',
      '爆裂矿脉', '红晶隧洞', '沸腾火湖', '黑曜石桥', '炎魔祭坛',
      '灰烬竖井', '赤铜机房', '炽热气孔', '火药栈道', '熔核裂隙',
      '烈焰刑场', '岩浆瀑布', '焦土兵营', '狱火圣殿', '地心熔炉',
    ],
    bossTitles: ['炼狱碎岩牛魔', '赤核熔岩巨像', '灰烬督军巴洛', '地心劫火牛魔王'],
  },
  {
    id: 4,
    name: '迷雾神庙',
    boardBgPath: '/assets/bg_board_forest.jpg',
    dioramaBgPath: '/assets/diorama_ch4.jpg',
    primaryBossKind: 'boss_dragon',
    secondaryBossKind: 'boss_golem',
    signatureMonsterKind: 'thorn_treant',
    signaturePropKind: 'vine_snare',
    themeColorHex: '#34d399',
    stageSuffixes: [
      '古藤山门', '萤火石阶', '翡翠水庭', '毒雾回廊', '树灵神龛',
      '苔痕石阵', '荆棘迷宫', '月影圣池', '腐化根脉', '古龙栖木',
      '秘林碑谷', '翠影祭坛', '迷踪林道', '精灵废墟', '翡翠王庭',
      '藤蔓钟塔', '暗花幽谷', '神木核心', '苍翠圣域', '古庙天坛',
    ],
    bossTitles: ['翡翠腐化古龙', '苍林图腾巨像', '毒雾荆棘龙皇', '森罗翡翠古龙皇'],
  },
  {
    id: 5,
    name: '永夜王座',
    boardBgPath: '/assets/bg_board_throne.jpg',
    dioramaBgPath: '/assets/diorama_ch5.jpg',
    primaryBossKind: 'boss_lich',
    secondaryBossKind: 'boss_dragon',
    signatureMonsterKind: 'blood_cultist',
    signaturePropKind: 'blood_altar',
    themeColorHex: '#c084fc',
    stageSuffixes: [
      '夜幕城门', '紫晶长廊', '暗影尖塔', '亡灵书库', '血月回廊',
      '魂火大厅', '断罪石阶', '诅咒画廊', '虚空礼堂', '冥府内庭',
      '黯星钟楼', '黑冠议会', '噬魂魔池', '暗夜王陵', '凋零花园',
      '魔影圣殿', '深渊王廊', '绝望高塔', '永夜前殿', '断罪王座',
    ],
    bossTitles: ['永夜断罪巫妖', '冥焰骸骨魔龙', '噬魂大魔导师', '永夜断罪巫妖王'],
  },
  {
    id: 6,
    name: '星界浮岛',
    boardBgPath: '/assets/bg_board_astral.jpg',
    dioramaBgPath: '/assets/diorama_ch6.jpg',
    primaryBossKind: 'boss_golem',
    secondaryBossKind: 'boss_dragon',
    signatureMonsterKind: 'astral_sentinel',
    signaturePropKind: 'star_mirror',
    themeColorHex: '#60a5fa',
    stageSuffixes: [
      '云海虹桥', '星盘前庭', '白金石廊', '辉光水晶', '天穹观测',
      '流星碎岛', '极光祭坛', '浮空钟楼', '星辰书院', '天界卫城',
      '银河回廊', '星核花园', '白昼圣殿', '碎星长阶', '苍穹神柱',
      '光辉棱镜', '星轨迷阵', '天琴圣堂', '耀星内殿', '星界神座',
    ],
    bossTitles: ['星核泰坦巨像', '天穹星辉圣龙', '白金裁决巨神', '星界泰坦造物主'],
  },
  {
    id: 7,
    name: '深海沉城',
    boardBgPath: '/assets/bg_board_ocean.jpg',
    dioramaBgPath: '/assets/diorama_ch7.jpg',
    primaryBossKind: 'boss_dragon',
    secondaryBossKind: 'boss_golem',
    signatureMonsterKind: 'tide_siren',
    signaturePropKind: 'tide_geyser',
    themeColorHex: '#2dd4bf',
    stageSuffixes: [
      '珊瑚断门', '夜明珠廊', '沉船墓场', '漩涡石阶', '深渊海沟',
      '碧波祭坛', '海兽骨殿', '潮汐神殿', '幽蓝贝宫', '暗流回廊',
      '风暴海眼', '沉没广场', '珍珠圣堂', '海妖歌剧院', '寒渊石林',
      '龙宫前哨', '怒涛长桥', '深蓝秘库', '亚特兰蒂', '深海皇庭',
    ],
    bossTitles: ['沧溟深海魔龙', '潮汐珊瑚巨像', '怒涛覆海龙王', '深海沧溟古龙皇'],
  },
  {
    id: 8,
    name: '流沙王陵',
    boardBgPath: '/assets/bg_board_desert.jpg',
    dioramaBgPath: '/assets/diorama_ch8.jpg',
    primaryBossKind: 'boss_pharaoh',
    secondaryBossKind: 'boss_minotaur',
    signatureMonsterKind: 'sand_scarab',
    signaturePropKind: 'sand_vortex',
    themeColorHex: '#facc15',
    stageSuffixes: [
      '狮身墓门', '流沙陷阱', '方尖碑林', '圣甲虫室', '黄金墓道',
      '烈日祭坛', '木乃伊殿', '沙暴回廊', '冥神天平', '法老秘库',
      '毒蝎暗窟', '绿洲幻境', '太阳神船', '金字塔心', '诅咒王棺',
      '黄沙战车', '不朽壁画', '神罚石室', '黄金内殿', '太阳王座',
    ],
    bossTitles: ['黄金不朽法老', '荒漠战神阿努', '冥沙圣甲虫皇', '太阳神阿蒙法老'],
  },
  {
    id: 9,
    name: '发条雷城',
    boardBgPath: '/assets/bg_board_clockwork.jpg',
    dioramaBgPath: '/assets/diorama_ch9.jpg',
    primaryBossKind: 'boss_golem',
    secondaryBossKind: 'boss_pharaoh',
    signatureMonsterKind: 'clockwork_automaton',
    signaturePropKind: 'tesla_coil',
    themeColorHex: '#38bdf8',
    stageSuffixes: [
      '蒸汽闸门', '齿轮大道', '铜管迷宫', '电弧塔楼', '活塞工坊',
      '发条钟室', '磁暴线圈', '炼金锅炉', '钢铁栈桥', '中枢机房',
      '超载反应', '雷鸣船坞', '精密钟摆', '黄铜议会', '高压电网',
      '机械兵工厂', '飞艇甲板', '永动核心', '雷霆圣堂', '发条帝座',
    ],
    bossTitles: ['超载雷霆巨像', '发条黄金君主', '万钧磁暴机神', '永动雷霆机神王'],
  },
  {
    id: 10,
    name: '虚空裂隙',
    boardBgPath: '/assets/bg_board_void.jpg',
    dioramaBgPath: '/assets/diorama_ch10.jpg',
    primaryBossKind: 'boss_lich',
    secondaryBossKind: 'boss_pharaoh',
    signatureMonsterKind: 'void_reaver',
    signaturePropKind: 'gravity_well',
    themeColorHex: '#a855f7',
    stageSuffixes: [
      '破碎边界', '虚空浮石', '紫晶裂谷', '次元乱流', '星骸坟场',
      '暗物质海', '失重回廊', '坍缩奇点', '幻影迷宫', '虚无祭坛',
      '时空断层', '混沌星门', '黑洞边缘', '魔神残躯', '逆位神殿',
      '湮灭长阶', '终焉棱镜', '万界尽头', '混沌王庭', '虚空终章',
    ],
    bossTitles: ['虚空断界巫妖', '次元不朽神王', '坍缩混沌魔君', '终焉虚空巫妖神'],
  },
];

export const MODIFIER_META: Record<
  ChapterModifierId,
  { name: string; icon: string; descChip: string; colorClass: string }
> = {
  none: {
    name: '标准秘境',
    icon: '⚔️',
    descChip: '均衡试炼',
    colorClass: 'bg-slate-700/90 text-slate-200',
  },
  frost_vein: {
    name: '极寒霜脉',
    icon: '❄️',
    descChip: '冰冻率↑·折射阵',
    colorClass: 'bg-sky-700/90 text-cyan-100',
  },
  lava_ember: {
    name: '熔岩狂潮',
    icon: '🌋',
    descChip: '爆破↑·炸药桶',
    colorClass: 'bg-orange-700/90 text-amber-100',
  },
  storm_magnet: {
    name: '雷磁超载',
    icon: '⚡',
    descChip: '闪电链+2·倍增门',
    colorClass: 'bg-indigo-700/90 text-sky-200',
  },
  prism_labyrinth: {
    name: '棱镜迷阵',
    icon: '🔀',
    descChip: '棱镜增伤·石柱阵',
    colorClass: 'bg-teal-700/90 text-emerald-100',
  },
  treasure_trove: {
    name: '秘宝狂欢',
    icon: '💰',
    descChip: '宝箱怪·金币+40%',
    colorClass: 'bg-amber-600/95 text-yellow-100',
  },
  shield_fortress: {
    name: '铁壁防线',
    icon: '🛡️',
    descChip: '重盾阵·背刺170%',
    colorClass: 'bg-rose-700/90 text-rose-100',
  },
};

/**
 * v7.1 chapter wave themes: a data-driven "feature" for ordinary (non-milestone) chapters that
 * re-weights the formation roster, so chapters in a realm feel different instead of only
 * scaling numbers. Applied to formation waves only (never boss / mini-boss / fixed waves).
 */
export type ChapterWaveThemeId =
  | 'none'
  | 'iron_phalanx'
  | 'sniper_nest'
  | 'swarm_tide'
  | 'shadow_raid'
  | 'ritual_choir';

export const CHAPTER_WAVE_THEME_META: Record<
  ChapterWaveThemeId,
  { name: string; icon: string; descChip: string; counter: string; colorClass: string }
> = {
  none: {
    name: '常规编队',
    icon: '⚔️',
    descChip: '均衡编队',
    counter: '',
    colorClass: 'bg-slate-700/90 text-slate-200',
  },
  iron_phalanx: {
    name: '铁壁方阵',
    icon: '🛡️',
    descChip: '前排重甲成墙',
    counter: '正面硬撞收益低，借墙面折射打到盾阵背后，或用穿透/激光魔球贯穿整列。',
    colorClass: 'bg-gradient-to-r from-slate-600/95 to-zinc-700/95 text-slate-100',
  },
  sniper_nest: {
    name: '狙击巢穴',
    icon: '🏹',
    descChip: '远程射手扎堆',
    counter: '后排每回合集火，优先用高角度反弹清理顶排射手，护盾与圣泉水晶价值翻倍。',
    colorClass: 'bg-gradient-to-r from-rose-700/95 to-orange-700/95 text-rose-50',
  },
  swarm_tide: {
    name: '分裂虫潮',
    icon: '🫧',
    descChip: '小怪成群涌来',
    counter: '单体血量低但数量多，爆炸、闪电链与分裂魔球收益最高，别让它们堆到底线。',
    colorClass: 'bg-gradient-to-r from-emerald-700/95 to-lime-700/95 text-emerald-50',
  },
  shadow_raid: {
    name: '暗影突袭',
    icon: '🗡️',
    descChip: '刺客突进压线',
    counter: '虚空刺客下压更快，每回合先处理最靠近底线的敌人，冰冻与击退可打乱突袭节奏。',
    colorClass: 'bg-gradient-to-r from-violet-800/95 to-fuchsia-800/95 text-violet-50',
  },
  ritual_choir: {
    name: '祭仪合唱',
    icon: '🕯️',
    descChip: '治疗祭司成群',
    counter: '祭司会持续为同伴回血，集中火力逐个击杀后排祭司，拖久了伤害会被抵消。',
    colorClass: 'bg-gradient-to-r from-amber-700/95 to-yellow-700/95 text-amber-50',
  },
};

export const CHAPTER_WAVE_THEME_ROTATION: readonly ChapterWaveThemeId[] = [
  'iron_phalanx',
  'sniper_nest',
  'swarm_tide',
  'shadow_raid',
  'ritual_choir',
];

/**
 * v7.1 realm echoes: every campaign final boss from realm 2 on adds its realm's signature monster
 * to every other signature-skill cast (1st, 3rd, 5th …), so the same 5 boss species play
 * differently per realm.
 */
export const REALM_BOSS_ECHO_META: Readonly<
  Record<number, { name: string; summonKind: MonsterKind; desc: string }>
> = {
  2: { name: '霜墓回响', summonKind: 'frost_revenant', desc: '唤起霜墓亡魂护驾' },
  3: { name: '熔脉回响', summonKind: 'magma_beetle', desc: '熔岩甲虫破土而出' },
  4: { name: '荆林回响', summonKind: 'thorn_treant', desc: '荆棘树人拔根而起' },
  5: { name: '血祭回响', summonKind: 'blood_cultist', desc: '血祭司为首领续命' },
  6: { name: '星卫回响', summonKind: 'astral_sentinel', desc: '星界哨卫降临护卫' },
  7: { name: '潮歌回响', summonKind: 'tide_siren', desc: '潮汐海妖吟唱助阵' },
  8: { name: '沙陵回响', summonKind: 'sand_scarab', desc: '圣甲虫自流沙涌出' },
  9: { name: '雷城回响', summonKind: 'clockwork_automaton', desc: '发条机兵上链出击' },
  10: { name: '虚空回响', summonKind: 'void_reaver', desc: '虚空掠夺者撕裂现身' },
};

/**
 * v7.1 endless tower curses: after every 5 cleared floors one more curse stacks (the 5-curse cycle
 * repeats, so stacks of the same curse add up). Makes deep floors a different game, not a longer
 * campaign. Floors 1–5: none; 6–10: 1; 11–15: 2; …
 */
export interface EndlessCurseDef {
  id: 'bone_rot' | 'fury' | 'shadow' | 'litany' | 'iron_veil' | 'frostbite' | 'blood_moon' | 'hex';
  name: string;
  icon: string;
  desc: string;
  hpAdd?: number;
  atkAdd?: number;
  extraKind?: MonsterKind;
}

export const ENDLESS_CURSE_CYCLE: readonly EndlessCurseDef[] = [
  { id: 'bone_rot', name: '蚀骨', icon: '🦴', desc: '敌人生命 +12%', hpAdd: 0.12 },
  { id: 'fury', name: '狂怒', icon: '😡', desc: '敌人攻击 +8%', atkAdd: 0.08 },
  { id: 'shadow', name: '迅影', icon: '🗡️', desc: '每层额外出现 1 名虚空刺客', extraKind: 'void_assassin' },
  { id: 'litany', name: '祝祷', icon: '🕯️', desc: '每层额外出现 1 名萨满祭司', extraKind: 'shaman' },
  // v7.2: iron_veil no longer duplicates bone_rot; 3 new curses (8-curse cycle)
  { id: 'iron_veil', name: '铁幕', icon: '🛡️', desc: '每层额外出现 1 名石像鬼魔卫', extraKind: 'gargoyle' },
  { id: 'frostbite', name: '霜噬', icon: '🥶', desc: '每层额外出现 1 名冰霜女巫', extraKind: 'frost_witch' },
  { id: 'blood_moon', name: '血月', icon: '🌕', desc: '敌人生命 +8%、攻击 +5%', hpAdd: 0.08, atkAdd: 0.05 },
  { id: 'hex', name: '邪咒', icon: '🧿', desc: '每层额外出现 1 名暗影死灵师', extraKind: 'necromancer' },
];

/** v7.2: endless floors rotate the sky modifier every 5 floors (was fixed to 雷磁超载). */
export const ENDLESS_MODIFIER_ROTATION: readonly ChapterModifierId[] = [
  'storm_magnet',
  'lava_ember',
  'frost_vein',
  'prism_labyrinth',
  'shield_fortress',
  'treasure_trove',
];

export function getEndlessModifierForFloor(floor: number): ChapterModifierId {
  const block = Math.floor((Math.max(1, Math.floor(floor)) - 1) / 5);
  return ENDLESS_MODIFIER_ROTATION[block % ENDLESS_MODIFIER_ROTATION.length]!;
}

/** v7.2: endless formation themes from floor 6 on, changing every 5 floors. */
const ENDLESS_THEME_ROTATION: readonly ChapterWaveThemeId[] = [
  'iron_phalanx',
  'sniper_nest',
  'swarm_tide',
  'shadow_raid',
  'ritual_choir',
];

export function getEndlessWaveThemeForFloor(floor: number): ChapterWaveThemeId {
  const block = Math.floor((Math.max(1, Math.floor(floor)) - 1) / 5);
  if (block === 0) return 'none';
  return ENDLESS_THEME_ROTATION[(block - 1) % ENDLESS_THEME_ROTATION.length]!;
}

export const ENDLESS_CURSE_FLOOR_INTERVAL = 5;
export const ENDLESS_MAX_CURSE_EXTRA_UNITS = 3;

export function getEndlessCurses(floor: number): EndlessCurseDef[] {
  const stacks = Math.max(0, Math.floor((Math.floor(floor) - 1) / ENDLESS_CURSE_FLOOR_INTERVAL));
  return Array.from({ length: stacks }, (_, i) => ENDLESS_CURSE_CYCLE[i % ENDLESS_CURSE_CYCLE.length]!);
}

export function summarizeEndlessCurses(floor: number): {
  stacks: number;
  hpMult: number;
  atkMult: number;
  extraKinds: MonsterKind[];
} {
  const curses = getEndlessCurses(floor);
  let hp = 1;
  let atk = 1;
  const extraKinds: MonsterKind[] = [];
  for (const c of curses) {
    hp += c.hpAdd ?? 0;
    atk += c.atkAdd ?? 0;
    if (c.extraKind && extraKinds.length < ENDLESS_MAX_CURSE_EXTRA_UNITS) extraKinds.push(c.extraKind);
  }
  return { stacks: curses.length, hpMult: hp, atkMult: atk, extraKinds };
}

export interface ChapterConfig {
  id: number;
  realmId: number;
  realmName: string;
  stageIndexInRealm: number; // 1..10
  name: string;              // 如“苔石入口”
  fullTitle: string;         // 如“幽暗石牢 · 苔石入口”
  boardBgPath: string;
  dioramaBgPath: string;
  maxWaves: number;          // 第1章10波教学，后续章节 15 / 18 / 20 / 25 波节奏
  paceTag: string;           // 如“⚡15波突袭” / “👑25波终章”
  modifierId: ChapterModifierId;
  /** v7.1: formation roster theme for ordinary chapters ('none' on milestone/raid/early chapters) */
  waveThemeId: ChapterWaveThemeId;
  bossKind: MonsterKind;
  bossName: string;
  bossSpritePath: string;
  hpMult: number;
  atkMult: number;
  clearGems: number;
  clearCrystals: number;
}

export interface MonsterMetaDef {
  name: string;
  spritePath: string;
  tintColor: number;
  themeColorHex: string;
  roleDesc: string;
  isBoss?: boolean;
}

export const MONSTER_META: Record<MonsterKind, MonsterMetaDef> = {
  slime: {
    name: '绿晶史莱姆',
    spritePath: '/assets/sprites/sprite_slime.png',
    tintColor: 0x4ade80,
    themeColorHex: '#4ade80',
    roleDesc: '前排近战步兵，成群推进逼近底线',
  },
  archer: {
    name: '骷髅神射手',
    spritePath: '/assets/sprites/sprite_archer.png',
    tintColor: 0xf87171,
    themeColorHex: '#f87171',
    roleDesc: '后排远程射手，锁定瞄准发射冷箭',
  },
  orc_shield: {
    name: '持盾兽人卫',
    spritePath: '/assets/sprites/sprite_orc_shield.png',
    tintColor: 0xfbbf24,
    themeColorHex: '#fbbf24',
    roleDesc: '正面铁盾减伤70%，侧后受击承受背刺暴伤',
  },
  necromancer: {
    name: '暗影死灵师',
    spritePath: '/assets/sprites/sprite_necromancer.png',
    tintColor: 0xc084fc,
    themeColorHex: '#c084fc',
    roleDesc: '远程投射暗影法球，并周期召唤随从',
  },
  shaman: {
    name: '哥布林萨满',
    spritePath: '/assets/sprites/sprite_shaman.png',
    tintColor: 0x34d399,
    themeColorHex: '#34d399',
    roleDesc: '后排支援祭司，每2回合治疗受伤友军',
  },
  fire_bat: {
    name: '抱弹火蝠',
    spritePath: '/assets/sprites/sprite_fire_bat.png',
    tintColor: 0xfb923c,
    themeColorHex: '#fb923c',
    roleDesc: '高速突进飞蝠，被击杀时触发3×3殉爆',
  },
  frost_witch: {
    name: '寒霜女巫',
    spritePath: '/assets/sprites/sprite_frost_witch.png',
    tintColor: 0x38bdf8,
    themeColorHex: '#38bdf8',
    roleDesc: '远程发射寒冰箭，命中削减下回合发球数',
  },
  mimic_chest: {
    name: '贪婪宝箱怪',
    spritePath: '/assets/sprites/sprite_mimic_chest.png',
    tintColor: 0xfacc15,
    themeColorHex: '#facc15',
    roleDesc: '3回合后潜逃，限时击杀掉落丰厚财宝',
  },
  gargoyle: {
    name: '石像鬼魔卫',
    spritePath: '/assets/sprites/sprite_gargoyle.png',
    tintColor: 0x94a3b8,
    themeColorHex: '#94a3b8',
    roleDesc: '偶回合石化减伤65%，超导与钻头可破甲',
  },
  void_assassin: {
    name: '暗影瞬移客',
    spritePath: '/assets/sprites/sprite_void_assassin.png',
    tintColor: 0xa855f7,
    themeColorHex: '#a855f7',
    roleDesc: '每回合首次受击横移闪身，惧怕范围与激光',
  },
  jailer_warden: {
    name: '黑铁狱卒',
    spritePath: '/assets/sprites/sprite_jailer_warden.png',
    tintColor: 0x94a3b8,
    themeColorHex: '#94a3b8',
    roleDesc: '幽暗石牢重铐守卫，受墙反弹珠伤害提升80%',
  },
  frost_revenant: {
    name: '寒骨亡魂',
    spritePath: '/assets/sprites/sprite_frost_revenant.png',
    tintColor: 0x7dd3fc,
    themeColorHex: '#7dd3fc',
    roleDesc: '凛冬古墓霜甲亡魂，首击免控，火系与融化双倍克制',
  },
  magma_beetle: {
    name: '熔核爆甲虫',
    spritePath: '/assets/sprites/sprite_magma_beetle.png',
    tintColor: 0xf97316,
    themeColorHex: '#f97316',
    roleDesc: '炽焰矿坑甲虫，半血狂暴加速，亡语喷溅余烬灼邻',
  },
  thorn_treant: {
    name: '古藤树精',
    spritePath: '/assets/sprites/sprite_thorn_treant.png',
    tintColor: 0x34d399,
    themeColorHex: '#34d399',
    roleDesc: '迷雾神庙树卫，回合自愈已损生命，灼烧禁疗且承伤+60%',
  },
  blood_cultist: {
    name: '猩红祭司',
    spritePath: '/assets/sprites/sprite_blood_cultist.png',
    tintColor: 0xfb7185,
    themeColorHex: '#fb7185',
    roleDesc: '永夜王座术士，远程发射汲血法球命中回复自身',
  },
  astral_sentinel: {
    name: '星辉棱卫',
    spritePath: '/assets/sprites/sprite_astral_sentinel.png',
    tintColor: 0x60a5fa,
    themeColorHex: '#60a5fa',
    roleDesc: '星界浮岛构装体，偶次受击减伤55%，奇次或激光承伤160%',
  },
  tide_siren: {
    name: '深渊海妖',
    spritePath: '/assets/sprites/sprite_tide_siren.png',
    tintColor: 0x2dd4bf,
    themeColorHex: '#2dd4bf',
    roleDesc: '深海沉城歌者，周期为邻怪套水盾，雷电与超导瞬破传导',
  },
  sand_scarab: {
    name: '黄金圣甲虫',
    spritePath: '/assets/sprites/sprite_sand_scarab.png',
    tintColor: 0xfacc15,
    themeColorHex: '#facc15',
    roleDesc: '流沙王陵甲虫，亡语分裂残血小甲虫，范围爆炸一击清灭',
  },
  clockwork_automaton: {
    name: '发条磁暴偶',
    spritePath: '/assets/sprites/sprite_clockwork_automaton.png',
    tintColor: 0x38bdf8,
    themeColorHex: '#38bdf8',
    roleDesc: '发条雷城机偶，受冰冻或破防时过载电爆震伤邻怪',
  },
  void_reaver: {
    name: '虚空掠食者',
    spritePath: '/assets/sprites/sprite_void_reaver.png',
    tintColor: 0xc084fc,
    themeColorHex: '#c084fc',
    roleDesc: '虚空裂隙猎手，低血首次虚空闪避，范围轰炸与灼烧直击',
  },
  boss_minotaur: {
    name: '熔火牛头督军',
    spritePath: '/assets/sprites/sprite_boss_minotaur.png',
    tintColor: 0xef4444,
    themeColorHex: '#ef4444',
    roleDesc: '2×2碎岩重锤首领，半血清机关狂怒加攻并升起双石柱',
    isBoss: true,
  },
  boss_dragon: {
    name: '极寒冰霜骨龙',
    spritePath: '/assets/sprites/sprite_boss_dragon.png',
    tintColor: 0x38bdf8,
    themeColorHex: '#38bdf8',
    roleDesc: '2×2凛冬吐息首领，半血清机关寒息减球、升双冰墙并唤冰霜女巫',
    isBoss: true,
  },
  boss_lich: {
    name: '永夜断罪巫妖王',
    spritePath: '/assets/sprites/sprite_boss_lich.png',
    tintColor: 0xa855f7,
    themeColorHex: '#a855f7',
    roleDesc: '2×2亡灵统御首领，半血清机关回韧并召唤死灵师与萨满护法',
    isBoss: true,
  },
  boss_golem: {
    name: '星核泰坦巨像',
    spritePath: '/assets/sprites/sprite_boss_golem.png',
    tintColor: 0x38bdf8,
    themeColorHex: '#38bdf8',
    roleDesc: '2×2星核重甲首领，半血清机关展开圣盾回韧并筑起双石柱',
    isBoss: true,
  },
  boss_pharaoh: {
    name: '黄金不朽法老',
    spritePath: '/assets/sprites/sprite_boss_pharaoh.png',
    tintColor: 0xfacc15,
    themeColorHex: '#facc15',
    roleDesc: '2×2荒漠神罚首领，半血清机关展开圣盾、削半护盾并唤双持盾卫',
    isBoss: true,
  },
};

export interface BallMetaDef {
  kind: BallKind;
  name: string;
  shortName: string;
  icon: string;
  colorHex: string;
  tintColor: number;
  chip: string;
  schoolTag?: SkillSchoolTag;
  isAwakeningCombo?: boolean;
  comboRequires?: [BallKind, BallKind];
}

export const BALL_META: Record<BallKind, BallMetaDef> = {
  normal: {
    kind: 'normal',
    name: '奥术魔球',
    shortName: '奥术球',
    icon: '🔮',
    colorHex: '#60a5fa',
    tintColor: 0x38bdf8,
    chip: '均衡基础弹射',
  },
  lightning: {
    kind: 'lightning',
    name: '闪电魔球',
    shortName: '闪电球',
    icon: '⚡',
    colorHex: '#facc15',
    tintColor: 0xfacc15,
    chip: '连锁弹跳3目标+麻痹',
    schoolTag: 'thunder',
  },
  fire: {
    kind: 'fire',
    name: '爆裂火球',
    shortName: '爆裂火球',
    icon: '🔥',
    colorHex: '#fb923c',
    tintColor: 0xf97316,
    chip: '3×3爆炸+灼烧减伤',
    schoolTag: 'fire',
  },
  ice: {
    kind: 'ice',
    name: '冰封寒球',
    shortName: '冰封球',
    icon: '❄️',
    colorHex: '#38bdf8',
    tintColor: 0x7dd3fc,
    chip: '概率冻结停行动',
    schoolTag: 'frost',
  },
  laser_h: {
    kind: 'laser_h',
    name: '横扫激光',
    shortName: '横激光',
    icon: '💠',
    colorHex: '#22d3ee',
    tintColor: 0xf472b6,
    chip: '整排激光贯穿',
    schoolTag: 'thunder',
  },
  laser_v: {
    kind: 'laser_v',
    name: '天罚光束',
    shortName: '纵激光',
    icon: '🔷',
    colorHex: '#818cf8',
    tintColor: 0x2dd4bf,
    chip: '整列激光贯穿',
    schoolTag: 'thunder',
  },
  split: {
    kind: 'split',
    name: '分裂魔球',
    shortName: '分裂球',
    icon: '🫧',
    colorHex: '#34d399',
    tintColor: 0x34d399,
    chip: '撞怪分裂2子球',
    schoolTag: 'split',
  },
  drill: {
    kind: 'drill',
    name: '破盾钻头',
    shortName: '钻头球',
    icon: '🔩',
    colorHex: '#cbd5e1',
    tintColor: 0xfbbf24,
    chip: '无视护盾贯穿列',
    schoolTag: 'pierce',
  },
  blackhole: {
    kind: 'blackhole',
    name: '引力黑洞',
    shortName: '黑洞球',
    icon: '🌀',
    colorHex: '#c084fc',
    tintColor: 0xa855f7,
    chip: '大范围引力聚爆',
    schoolTag: 'split',
  },
  sniper: {
    kind: 'sniper',
    name: '追踪狙击',
    shortName: '狙击球',
    icon: '🎯',
    colorHex: '#f43f5e',
    tintColor: 0xf43f5e,
    chip: '撞墙自动锁后排',
    schoolTag: 'pierce',
  },
  blizzard: {
    kind: 'blizzard',
    name: '极寒雷暴',
    shortName: '极寒雷暴',
    icon: '🌨️',
    colorHex: '#7dd3fc',
    tintColor: 0x38bdf8,
    chip: '⚡+❄️ 4连跳群冻麻痹',
    schoolTag: 'frost',
    isAwakeningCombo: true,
    comboRequires: ['lightning', 'ice'],
  },
  meteor: {
    kind: 'meteor',
    name: '陨星子母',
    shortName: '陨星子母',
    icon: '☄️',
    colorHex: '#f97316',
    tintColor: 0xf97316,
    chip: '🔥+🫧 爆裂分迷你火球',
    schoolTag: 'fire',
    isAwakeningCombo: true,
    comboRequires: ['fire', 'split'],
  },
  cross_laser: {
    kind: 'cross_laser',
    name: '圣十字光',
    shortName: '圣十字光',
    icon: '💫',
    colorHex: '#fde047',
    tintColor: 0xf472b6,
    chip: '💠+🔷 全屏十字圣光',
    schoolTag: 'thunder',
    isAwakeningCombo: true,
    comboRequires: ['laser_h', 'laser_v'],
  },
  god_lance: {
    kind: 'god_lance',
    name: '弑神穿云',
    shortName: '弑神穿云',
    icon: '🏹',
    colorHex: '#fb7185',
    tintColor: 0xfbbf24,
    chip: '🔩+🎯 首领280%破盾',
    schoolTag: 'pierce',
    isAwakeningCombo: true,
    comboRequires: ['drill', 'sniper'],
  },
  supernova: {
    kind: 'supernova',
    name: '坍缩新星',
    shortName: '坍缩新星',
    icon: '🌞',
    colorHex: '#f59e0b',
    tintColor: 0xa855f7,
    chip: '🌀+🔥 535%日冕漩涡',
    schoolTag: 'fire',
    isAwakeningCombo: true,
    comboRequires: ['blackhole', 'fire'],
  },
  frostfire_orb: {
    kind: 'frostfire_orb',
    name: '霜火融爆球',
    shortName: '霜火融爆',
    icon: '🧊',
    colorHex: '#38bdf8',
    tintColor: 0x38bdf8,
    chip: '❄️+🔥 3×3瞬发2.0×融化',
    schoolTag: 'frost',
    isAwakeningCombo: true,
    comboRequires: ['ice', 'fire'],
  },
  railgun_pulse: {
    kind: 'railgun_pulse',
    name: '磁轨脉冲球',
    shortName: '磁轨脉冲',
    icon: '🌩️',
    colorHex: '#22d3ee',
    tintColor: 0x22d3ee,
    chip: '⚡+💠 电磁横炮+4链超导',
    schoolTag: 'thunder',
    isAwakeningCombo: true,
    comboRequires: ['lightning', 'laser_h'],
  },
  magma_drill: {
    kind: 'magma_drill',
    name: '熔芯破城钻',
    shortName: '熔芯破城',
    icon: '🌋',
    colorHex: '#fb923c',
    tintColor: 0xf97316,
    chip: '🔩+🔥 破盾贯列+80%削韧',
    schoolTag: 'pierce',
    isAwakeningCombo: true,
    comboRequires: ['drill', 'fire'],
  },
};

export const DAMAGE_SOURCE_LABELS: Record<
  DamageSourceKey,
  { label: string; icon: string; colorHex: string }
> = {
  normal: { label: BALL_META.normal.name, icon: BALL_META.normal.icon, colorHex: BALL_META.normal.colorHex },
  lightning: { label: BALL_META.lightning.name, icon: BALL_META.lightning.icon, colorHex: BALL_META.lightning.colorHex },
  fire: { label: BALL_META.fire.name, icon: BALL_META.fire.icon, colorHex: BALL_META.fire.colorHex },
  ice: { label: BALL_META.ice.name, icon: BALL_META.ice.icon, colorHex: BALL_META.ice.colorHex },
  laser_h: { label: BALL_META.laser_h.name, icon: BALL_META.laser_h.icon, colorHex: BALL_META.laser_h.colorHex },
  laser_v: { label: BALL_META.laser_v.name, icon: BALL_META.laser_v.icon, colorHex: BALL_META.laser_v.colorHex },
  split: { label: BALL_META.split.name, icon: BALL_META.split.icon, colorHex: BALL_META.split.colorHex },
  drill: { label: BALL_META.drill.name, icon: BALL_META.drill.icon, colorHex: BALL_META.drill.colorHex },
  blackhole: { label: BALL_META.blackhole.name, icon: BALL_META.blackhole.icon, colorHex: BALL_META.blackhole.colorHex },
  sniper: { label: BALL_META.sniper.name, icon: BALL_META.sniper.icon, colorHex: BALL_META.sniper.colorHex },
  blizzard: { label: BALL_META.blizzard.name, icon: BALL_META.blizzard.icon, colorHex: BALL_META.blizzard.colorHex },
  meteor: { label: BALL_META.meteor.name, icon: BALL_META.meteor.icon, colorHex: BALL_META.meteor.colorHex },
  cross_laser: { label: BALL_META.cross_laser.name, icon: BALL_META.cross_laser.icon, colorHex: BALL_META.cross_laser.colorHex },
  god_lance: { label: BALL_META.god_lance.name, icon: BALL_META.god_lance.icon, colorHex: BALL_META.god_lance.colorHex },
  supernova: { label: BALL_META.supernova.name, icon: BALL_META.supernova.icon, colorHex: BALL_META.supernova.colorHex },
  frostfire_orb: { label: BALL_META.frostfire_orb.name, icon: BALL_META.frostfire_orb.icon, colorHex: BALL_META.frostfire_orb.colorHex },
  railgun_pulse: { label: BALL_META.railgun_pulse.name, icon: BALL_META.railgun_pulse.icon, colorHex: BALL_META.railgun_pulse.colorHex },
  magma_drill: { label: BALL_META.magma_drill.name, icon: BALL_META.magma_drill.icon, colorHex: BALL_META.magma_drill.colorHex },
  reaction_melt: { label: '融化核爆', icon: '💥', colorHex: '#fb923c' },
  reaction_superconduct: { label: '超导碎甲', icon: '⚡', colorHex: '#38bdf8' },
  reaction_swirl: { label: '烈焰扩散', icon: '🌪️', colorHex: '#34d399' },
  mage_ultimate: { label: '秘术奥义', icon: '🌟', colorHex: '#c084fc' },
  companion_pet: { label: '伴飞魔宠', icon: '🐾', colorHex: '#2dd4bf' },
  board_prop: { label: '场地机关', icon: '💣', colorHex: '#f59e0b' },
  relic_proc: { label: '神装遗物', icon: '👑', colorHex: '#f43f5e' },
};

const MODIFIER_ROTATION: readonly ChapterModifierId[] = [
  'storm_magnet',
  'lava_ember',
  'frost_vein',
  'prism_labyrinth',
  'treasure_trove',
  'shield_fortress',
];

const CHAPTER_CURVE_ANCHORS: ReadonlyArray<{
  ch: number;
  hp: number;
  atk: number;
}> = [
  { ch: 1, hp: 1.0, atk: 1.0 },
  { ch: 2, hp: 3.6, atk: 1.85 },
  { ch: 3, hp: 6.8, atk: 2.7 },
  { ch: 4, hp: 11.0, atk: 3.55 },
  { ch: 5, hp: 15.5, atk: 4.35 },
  { ch: 8, hp: 45.0, atk: 8.4 },
  { ch: 10, hp: 96.0, atk: 11.8 },
  { ch: 15, hp: 252.0, atk: 20.9 },
  { ch: 20, hp: 480.0, atk: 31.3 },
  { ch: 25, hp: 860.0, atk: 44.2 },
  { ch: 35, hp: 1540.0, atk: 62.2 },
  { ch: 40, hp: 2220.0, atk: 72.0 },
  { ch: 50, hp: 3180.0, atk: 85.0 },
  { ch: 60, hp: 4680.0, atk: 98.0 },
  { ch: 75, hp: 8200.0, atk: 118.0 },
  { ch: 100, hp: 11200.0, atk: 135.5 },
];

function computeCalibratedChapterMultipliers(
  clampedId: number,
  stageIdx: number,
): { hpMult: number; atkMult: number } {
  if (clampedId <= 1) {
    return { hpMult: 1.0, atkMult: 1.0 };
  }

  // Exact match on explicit anchor chapters; intra-segment chapters get smooth monotonic interpolation
  // with a milestone forward shift on stage 5 & stage 10 that strictly preserves f(id) < f(id+1).
  const exact = CHAPTER_CURVE_ANCHORS.find((a) => a.ch === clampedId);
  if (exact) {
    return { hpMult: exact.hp, atkMult: exact.atk };
  }

  let lo = CHAPTER_CURVE_ANCHORS[0]!;
  let hi = CHAPTER_CURVE_ANCHORS[CHAPTER_CURVE_ANCHORS.length - 1]!;
  for (let i = 0; i < CHAPTER_CURVE_ANCHORS.length - 1; i += 1) {
    const a = CHAPTER_CURVE_ANCHORS[i]!;
    const b = CHAPTER_CURVE_ANCHORS[i + 1]!;
    if (clampedId > a.ch && clampedId < b.ch) {
      lo = a;
      hi = b;
      break;
    }
  }

  const stageShift =
    stageIdx === 10 && clampedId + 0.42 < hi.ch
      ? 0.42
      : stageIdx === 5 && clampedId + 0.32 < hi.ch
        ? 0.32
        : 0;
  const effCh = clampedId + stageShift;
  const t = Math.max(0, Math.min(1, (effCh - lo.ch) / Math.max(1, hi.ch - lo.ch)));
  const hpMult = Number((lo.hp + (hi.hp - lo.hp) * t).toFixed(2));
  const atkMult = Number((lo.atk + (hi.atk - lo.atk) * t).toFixed(2));
  return { hpMult, atkMult };
}

function buildSingleChapterConfig(id: number): ChapterConfig {
  const clampedId = Math.max(1, Math.min(TOTAL_CAMPAIGN_CHAPTERS, Math.floor(id)));
  const realmIdx = Math.min(
    REALM_CONFIGS.length - 1,
    Math.floor((clampedId - 1) / CHAPTERS_PER_REALM),
  );
  const realm = REALM_CONFIGS[realmIdx]!;
  const stageIdx = ((clampedId - 1) % CHAPTERS_PER_REALM) + 1; // 1..10
  const suffix = realm.stageSuffixes[stageIdx - 1] ?? `秘境第${stageIdx}层`;

  // 第1章为10波瞄准实战教学；第2章起按每界10关分配6波闪电突袭、10波标准、12波激战/守关与15波终章
  let maxWaves = 10;
  let paceTag = '⚔️10波标准';
  if (clampedId === 1) {
    maxWaves = 10;
    paceTag = '🎓实战教学';
  } else if (stageIdx === 10) {
    maxWaves = 15;
    paceTag = '👑15波终章首领';
  } else if (stageIdx === 5) {
    maxWaves = 12;
    paceTag = '💀12波守关首领';
  } else if (stageIdx === 3 || stageIdx === 7) {
    maxWaves = 6;
    paceTag = '⚡6波突袭';
  } else if (stageIdx === 6 || stageIdx === 8 || stageIdx === 9) {
    maxWaves = 12;
    paceTag = '🔥12波激战';
  } else if (stageIdx === 1) {
    maxWaves = 10;
    paceTag = '🧭新界首探';
  } else {
    maxWaves = 10;
    paceTag = '⚔️10波标准';
  }

  // 第 1 章保持无词缀教学场地，第 2 章起激活秘境词缀与场地机关
  let modifierId: ChapterModifierId = 'none';
  if (clampedId === 2) {
    modifierId = 'prism_labyrinth';
  } else if (clampedId === 3) {
    modifierId = 'storm_magnet';
  } else if (clampedId >= 4) {
    modifierId = MODIFIER_ROTATION[(clampedId * 5 + realmIdx) % MODIFIER_ROTATION.length]!;
  }

  // v7.1: stages 2/4/6/8/9 of every realm each get one of the 5 wave themes (rotated per realm,
  // so every realm shows all five); stages 1/3/5/7/10 and the onboarding chapters stay standard.
  const THEMED_STAGE_SLOTS = [2, 4, 6, 8, 9];
  const themeSlot = THEMED_STAGE_SLOTS.indexOf(stageIdx);
  const waveThemeId: ChapterWaveThemeId =
    clampedId >= 6 && themeSlot >= 0
      ? CHAPTER_WAVE_THEME_ROTATION[(themeSlot + realmIdx * 2) % CHAPTER_WAVE_THEME_ROTATION.length]!
      : 'none';

  const speciesTitles: Record<
    'boss_minotaur' | 'boss_dragon' | 'boss_lich' | 'boss_golem' | 'boss_pharaoh',
    readonly [string, string, string, string]
  > = {
    boss_minotaur: ['熔火牛头督军', '碎岩重锤牛魔', '炼狱狂暴牛王', '深牢狂暴牛魔王'],
    boss_dragon: ['极寒冰霜骨龙', '沧溟覆海魔龙', '凛冬霜翼古龙', '天穹冥焰龙皇'],
    boss_lich: ['永夜断罪巫妖', '霜魂守墓巫妖', '噬魂亡灵魔导', '永夜断罪巫妖王'],
    boss_golem: ['星核泰坦巨像', '黑铁符文巨像', '超载雷霆机神', '白金裁决巨神'],
    boss_pharaoh: ['黄金不朽法老', '烈日神罚法老', '荒漠冥神法老', '太阳神阿蒙法老'],
  };

  const allBosses: readonly (
    | 'boss_minotaur'
    | 'boss_dragon'
    | 'boss_golem'
    | 'boss_pharaoh'
    | 'boss_lich'
  )[] = [
    realm.primaryBossKind as 'boss_minotaur' | 'boss_dragon' | 'boss_golem' | 'boss_pharaoh' | 'boss_lich',
    realm.secondaryBossKind as 'boss_minotaur' | 'boss_dragon' | 'boss_golem' | 'boss_pharaoh' | 'boss_lich',
    'boss_minotaur',
    'boss_dragon',
    'boss_golem',
    'boss_pharaoh',
    'boss_lich',
  ];
  const bossKind =
    clampedId === 1
      ? 'boss_minotaur'
      : stageIdx === 10
        ? (realm.primaryBossKind as keyof typeof speciesTitles)
        : stageIdx === 5
          ? (realm.secondaryBossKind as keyof typeof speciesTitles)
          : allBosses[(clampedId + realmIdx) % allBosses.length]!;

  const bossTierIdx = Math.min(3, Math.floor((stageIdx - 1) / 3));
  const matchedTitles = speciesTitles[bossKind];
  const bossName =
    clampedId === 1
      ? '熔火牛头督军'
      : stageIdx === 10
        ? realm.bossTitles[3]
        : matchedTitles[(clampedId + bossTierIdx) % 4]!;

  // 第1章固定 hpMult=1.0, atkMult=1.0；第2..100章采用单调递进与第5/10关里程碑强化校准曲线
  const { hpMult, atkMult } = computeCalibratedChapterMultipliers(clampedId, stageIdx);

  const clearGems =
    65 + Math.min(185, clampedId * 5) + (stageIdx === 10 ? 60 : stageIdx === 5 ? 30 : 0);
  const clearCrystals = 2 + Math.floor(clampedId / 3) + (stageIdx % 5 === 0 ? 3 : 0);

  return {
    id: clampedId,
    realmId: realm.id,
    realmName: realm.name,
    stageIndexInRealm: stageIdx,
    name: clampedId === 1 ? '幽暗石牢' : suffix,
    fullTitle: `${realm.name} · ${suffix}`,
    boardBgPath: realm.boardBgPath,
    dioramaBgPath: realm.dioramaBgPath,
    maxWaves,
    paceTag,
    modifierId,
    waveThemeId,
    bossKind,
    bossName,
    bossSpritePath: MONSTER_META[bossKind].spritePath,
    hpMult,
    atkMult,
    clearGems,
    clearCrystals,
  };
}

export const CHAPTER_CONFIGS: ChapterConfig[] = Array.from(
  { length: TOTAL_CAMPAIGN_CHAPTERS },
  (_, idx) => buildSingleChapterConfig(idx + 1),
);

export function getChapterById(chapterId: number): ChapterConfig {
  if (chapterId <= 0) {
    // 0 表示无尽魔塔模式基准配置
    return {
      ...CHAPTER_CONFIGS[0]!,
      id: 0,
      name: '无尽魔塔',
      fullTitle: '星界试炼 · 无尽魔塔',
      boardBgPath: '/assets/bg_board_astral.jpg',
      dioramaBgPath: '/assets/diorama_ch6.jpg',
      maxWaves: 999,
      paceTag: '♾️无限层数',
      modifierId: 'storm_magnet',
      waveThemeId: 'none',
    };
  }
  return CHAPTER_CONFIGS[Math.max(0, Math.min(CHAPTER_CONFIGS.length - 1, chapterId - 1))]!;
}

export function getChapterWaveChestThresholds(maxWaves: number): [number, number, number] {
  const safeMax = Math.max(3, Math.floor(maxWaves));
  const t1 = Math.max(1, Math.floor(safeMax / 3));
  const t2 = Math.min(safeMax - 1, Math.max(t1 + 1, Math.floor((safeMax * 2) / 3)));
  return [t1, t2, safeMax];
}

export function getChapterWaveChestReward(
  chapterId: number,
  slot: 1 | 2 | 3,
): { gold: number; gems: number; crystals: number; wishScrolls: number } {
  const clampedCh = Math.max(1, Math.min(TOTAL_CAMPAIGN_CHAPTERS, Math.floor(chapterId || 1)));
  const isMilestoneBoss = clampedCh % 5 === 0;
  if (slot === 1) {
    return {
      gold: 120 + clampedCh * 25,
      gems: 15 + Math.floor(clampedCh / 5) * 2,
      crystals: 1 + Math.floor(clampedCh / 20),
      wishScrolls: 0,
    };
  }
  if (slot === 2) {
    return {
      gold: 200 + clampedCh * 40,
      gems: 25 + Math.floor(clampedCh / 4) * 3,
      crystals: 2 + Math.floor(clampedCh / 15),
      wishScrolls: isMilestoneBoss ? 1 : 0,
    };
  }
  return {
    gold: 320 + clampedCh * 60,
    gems: 40 + Math.floor(clampedCh / 3) * 4,
    crystals: 3 + Math.floor(clampedCh / 10),
    wishScrolls: 1,
  };
}

// ============================================================================
// 45 项局内战术升级卡池（含 8 项神话双球精炼合体技，覆盖 6 大流派标签）
// ============================================================================

export const SKILL_SCHOOL_META: Record<
  SkillSchoolTag,
  { label: string; icon: string; colorHex: string }
> = {
  frost: { label: '极寒控场', icon: '❄️', colorHex: '#38bdf8' },
  fire: { label: '劫火爆破', icon: '🔥', colorHex: '#f97316' },
  thunder: { label: '雷光矩阵', icon: '⚡', colorHex: '#facc15' },
  split: { label: '裂变弹幕', icon: '🫧', colorHex: '#34d399' },
  pierce: { label: '穿刺背刺', icon: '🗡️', colorHex: '#c084fc' },
  aegis: { label: '圣盾续航', icon: '🛡️', colorHex: '#60a5fa' },
};

export const SKILL_UPGRADES: SkillUpgradeDef[] = [
  // --- 9 基础特殊魔球（v7.0：优先转化1颗普通球提纯弹仓，重复抽取升阶Lv.1→Lv.3并激活全局光环） ---
  {
    id: 'ball_lightning',
    title: '闪电魔球',
    deltaChip: '转/升闪电球',
    subChip: '链伤+链数↑·单王连劈',
    schoolTag: 'thunder',
    icon: '⚡',
    archetype: 'offense',
    ballGrant: 'lightning',
  },
  {
    id: 'ball_fire',
    title: '爆裂火球',
    deltaChip: '转/升爆裂火',
    subChip: '3×3灼烧·全队灼烧易伤',
    schoolTag: 'fire',
    icon: '🔥',
    archetype: 'offense',
    ballGrant: 'fire',
  },
  {
    id: 'ball_ice',
    title: '冰封寒球',
    deltaChip: '转/升冰封球',
    subChip: '冻结↑·全队碎冰增伤',
    schoolTag: 'frost',
    icon: '❄️',
    archetype: 'survival',
    ballGrant: 'ice',
  },
  {
    id: 'ball_laser_h',
    title: '横扫激光',
    deltaChip: '转/升横激光',
    subChip: '整排贯穿·高阶双波脉冲',
    schoolTag: 'thunder',
    icon: '💠',
    archetype: 'offense',
    ballGrant: 'laser_h',
  },
  {
    id: 'ball_laser_v',
    title: '天罚光束',
    deltaChip: '转/升纵激光',
    subChip: '整列贯穿·高阶双波脉冲',
    schoolTag: 'thunder',
    icon: '🔷',
    archetype: 'offense',
    ballGrant: 'laser_v',
  },
  {
    id: 'ball_split',
    title: '分裂魔球',
    deltaChip: '转/升分裂球',
    subChip: '子球倍率↑·高阶+1子球',
    schoolTag: 'split',
    icon: '🫧',
    archetype: 'speed_tech',
    ballGrant: 'split',
  },
  {
    id: 'ball_drill',
    title: '破盾钻头',
    deltaChip: '转/升穿透钻',
    subChip: '破盾贯列·高额破韧增伤',
    schoolTag: 'pierce',
    icon: '🔩',
    archetype: 'speed_tech',
    ballGrant: 'drill',
  },
  {
    id: 'ball_blackhole',
    title: '引力黑洞',
    deltaChip: '转/升引力洞',
    subChip: '聚爆倍率↑·范围引力牵引',
    schoolTag: 'split',
    icon: '🌀',
    archetype: 'mythic',
    ballGrant: 'blackhole',
  },
  {
    id: 'ball_sniper',
    title: '追踪狙击',
    deltaChip: '转/升追踪狙',
    subChip: '锁头暴击↑·斩首后排首领',
    schoolTag: 'pierce',
    icon: '🎯',
    archetype: 'speed_tech',
    ballGrant: 'sniper',
  },

  // --- 5 神话双球觉醒合体卡（集齐两种前置魔球后高权重刷出） ---
  {
    id: 'combo_blizzard',
    title: '极寒雷暴',
    deltaChip: '觉醒·雷暴冰球',
    subChip: '⚡+❄️ 4连跳冰封',
    schoolTag: 'frost',
    icon: '🌨️',
    archetype: 'mythic',
    isAwakeningCombo: true,
    comboRequires: ['lightning', 'ice'],
    ballGrant: 'blizzard',
    atkMultAdd: 0.15,
  },
  {
    id: 'combo_meteor',
    title: '陨星子母',
    deltaChip: '觉醒·子母火球',
    subChip: '🔥+🫧 连环爆裂',
    schoolTag: 'fire',
    icon: '☄️',
    archetype: 'mythic',
    isAwakeningCombo: true,
    comboRequires: ['fire', 'split'],
    ballGrant: 'meteor',
    atkMultAdd: 0.15,
  },
  {
    id: 'combo_cross_laser',
    title: '圣十字光',
    deltaChip: '觉醒·十字圣光',
    subChip: '💠+🔷 全屏十字',
    schoolTag: 'thunder',
    icon: '💫',
    archetype: 'mythic',
    isAwakeningCombo: true,
    comboRequires: ['laser_h', 'laser_v'],
    ballGrant: 'cross_laser',
    atkMultAdd: 0.15,
  },
  {
    id: 'combo_god_lance',
    title: '弑神穿云',
    deltaChip: '觉醒·破盾锁头',
    subChip: '🔩+🎯 首领280%破盾 · 攻+12% · 暴+10%',
    schoolTag: 'pierce',
    icon: '🏹',
    archetype: 'mythic',
    isAwakeningCombo: true,
    comboRequires: ['drill', 'sniper'],
    ballGrant: 'god_lance',
    critAdd: 0.1,
    atkMultAdd: 0.12,
  },
  {
    id: 'combo_supernova',
    title: '坍缩新星',
    deltaChip: '觉醒·日冕核爆',
    subChip: '🌀+🔥 535%漩涡聚爆',
    schoolTag: 'fire',
    icon: '🌞',
    archetype: 'mythic',
    isAwakeningCombo: true,
    comboRequires: ['blackhole', 'fire'],
    ballGrant: 'supernova',
    atkMultAdd: 0.2,
  },
  {
    id: 'combo_frostfire_orb',
    title: '霜火融爆',
    deltaChip: '觉醒·霜火融爆',
    subChip: '❄️+🔥 2.0×瞬发融化',
    schoolTag: 'frost',
    icon: '🧊',
    archetype: 'mythic',
    isAwakeningCombo: true,
    comboRequires: ['ice', 'fire'],
    ballGrant: 'frostfire_orb',
    atkMultAdd: 0.16,
  },
  {
    id: 'combo_railgun_pulse',
    title: '磁轨脉冲',
    deltaChip: '觉醒·磁轨脉冲',
    subChip: '⚡+💠/🔷 电磁炮+4链超导（横/纵激光皆可）',
    schoolTag: 'thunder',
    icon: '🌩️',
    archetype: 'mythic',
    isAwakeningCombo: true,
    comboRequires: ['lightning', 'laser_h'],
    ballGrant: 'railgun_pulse',
    atkMultAdd: 0.16,
  },
  {
    id: 'combo_magma_drill',
    title: '熔芯破城',
    deltaChip: '觉醒·熔芯重钻',
    subChip: '🔩+🔥 贯列破盾+80%削韧',
    schoolTag: 'pierce',
    icon: '🌋',
    archetype: 'mythic',
    isAwakeningCombo: true,
    comboRequires: ['drill', 'fire'],
    ballGrant: 'magma_drill',
    atkMultAdd: 0.16,
  },

  // --- 12 经典战术被动强化 ---
  {
    id: 'extra_volley',
    title: '连珠齐射',
    deltaChip: '+2 连发魔球',
    subChip: '击杀充能+1',
    schoolTag: 'split',
    icon: '🔮',
    archetype: 'speed_tech',
    extraBalls: 2,
    manaOnKillAdd: 1,
  },
  {
    id: 'triple_volley',
    title: '星河倾泻',
    deltaChip: '+3 连发魔球',
    subChip: '重装弹幕',
    schoolTag: 'split',
    icon: '🌌',
    archetype: 'mythic',
    extraBalls: 3,
  },
  {
    id: 'arcane_power',
    title: '奥术增幅',
    deltaChip: '+16% 伤害',
    subChip: '击杀充能+1',
    schoolTag: 'fire',
    icon: '⚔️',
    archetype: 'offense',
    atkMultAdd: 0.16,
    manaOnKillAdd: 1,
  },
  {
    id: 'eagle_crit',
    title: '弱点洞悉',
    deltaChip: '+14% 暴击率',
    subChip: '暴击触发175%暴伤',
    schoolTag: 'pierce',
    icon: '💥',
    archetype: 'offense',
    critAdd: 0.14,
  },
  {
    id: 'ricochet_master',
    title: '折跃增压',
    deltaChip: '+12% 墙反伤',
    subChip: '暴击率+4%',
    schoolTag: 'split',
    icon: '🔀',
    archetype: 'speed_tech',
    wallBounceDmgAdd: 0.12,
    critAdd: 0.04,
  },
  {
    id: 'boss_slayer',
    title: '弑王威压',
    deltaChip: '+24% 首领伤',
    subChip: '专克巨兽',
    schoolTag: 'pierce',
    icon: '👑',
    archetype: 'offense',
    bossDmgAdd: 0.24,
  },
  {
    id: 'vampire_sigil',
    title: '汲魂魔印',
    deltaChip: '连击回血3%',
    subChip: '每16连击可叠层',
    schoolTag: 'aegis',
    icon: '🩸',
    archetype: 'survival',
    vampireComboHeal: true,
    healRatio: 0.15,
  },
  {
    id: 'mana_harvest',
    title: '魔能虹吸',
    deltaChip: '击杀+3%能量',
    subChip: '加速开大招',
    schoolTag: 'thunder',
    icon: '🔋',
    archetype: 'speed_tech',
    manaOnKillAdd: 3,
  },
  {
    id: 'vital_surge',
    title: '生命涌流',
    deltaChip: '+25% 血上限',
    subChip: '同步回血',
    schoolTag: 'aegis',
    icon: '❤️',
    archetype: 'survival',
    maxHpAddRatio: 0.25,
    healRatio: 0.35,
  },
  {
    id: 'emergency_heal',
    title: '圣泉甘露',
    deltaChip: '立回55%生命',
    subChip: '绝境续航',
    schoolTag: 'aegis',
    icon: '🧪',
    archetype: 'survival',
    healRatio: 0.55,
  },
  {
    id: 'death_nova',
    title: '亡语爆破',
    deltaChip: '击杀连环爆',
    subChip: '范围溅射',
    schoolTag: 'fire',
    icon: '💣',
    archetype: 'mythic',
    enableDeathBlast: true,
    atkMultAdd: 0.1,
  },
  {
    id: 'aegis_barrier',
    title: '奥术圣盾',
    deltaChip: '+12% 回合盾',
    subChip: '每回合补满至12%',
    schoolTag: 'aegis',
    icon: '🛡️',
    archetype: 'survival',
    enableTurnShield: true,
    healRatio: 0.2,
  },

  // --- 16 新增流派构筑强化（补齐六大流派协同深度，总计 42 项） ---
  {
    id: 'frost_shatter_crit',
    title: '碎冰暴击',
    deltaChip: '+12%暴·冰球',
    subChip: '补1颗冰封球',
    schoolTag: 'frost',
    icon: '🧊',
    archetype: 'offense',
    ballGrant: 'ice',
    critAdd: 0.12,
  },
  {
    id: 'frost_glacier_wall',
    title: '寒霜壁垒',
    deltaChip: '+18%血·回血',
    subChip: '冰脉扩容续航',
    schoolTag: 'frost',
    icon: '❄️',
    archetype: 'survival',
    maxHpAddRatio: 0.18,
    healRatio: 0.28,
  },
  {
    id: 'frost_polar_lance',
    title: '极地寒芒',
    deltaChip: '+18%首领伤',
    subChip: '全弹+8%伤害',
    schoolTag: 'frost',
    icon: '💠',
    archetype: 'offense',
    bossDmgAdd: 0.18,
    atkMultAdd: 0.08,
  },
  {
    id: 'ember_multi_volley',
    title: '余烬齐射',
    deltaChip: '火球升阶·连发',
    subChip: '转化火球与连发球',
    schoolTag: 'fire',
    icon: '🔥',
    archetype: 'offense',
    ballGrant: 'fire',
    extraBalls: 1,
    atkMultAdd: 0.06,
  },
  {
    id: 'ember_core_overload',
    title: '熔核爆燃',
    deltaChip: '+20% 伤害',
    subChip: '重炮火力乘区',
    schoolTag: 'fire',
    icon: '🌋',
    archetype: 'mythic',
    atkMultAdd: 0.2,
  },
  {
    id: 'ember_dragon_bane',
    title: '焚城破甲',
    deltaChip: '+18%首领伤害',
    subChip: '暴击率+8%',
    schoolTag: 'fire',
    icon: '☄️',
    archetype: 'offense',
    bossDmgAdd: 0.18,
    critAdd: 0.08,
  },
  {
    id: 'storm_chain_mana',
    title: '雷涌回能',
    deltaChip: '闪电升阶·+2能',
    subChip: '击杀加速充能',
    schoolTag: 'thunder',
    icon: '⚡',
    archetype: 'speed_tech',
    ballGrant: 'lightning',
    manaOnKillAdd: 2,
  },
  {
    id: 'storm_arc_overload',
    title: '磁暴超频',
    deltaChip: '+14%伤·充能',
    subChip: '击杀+3%能量',
    schoolTag: 'thunder',
    icon: '🌩️',
    archetype: 'offense',
    atkMultAdd: 0.14,
    manaOnKillAdd: 3,
  },
  {
    id: 'storm_prism_ray',
    title: '棱光贯穿',
    deltaChip: '横光升阶·墙反',
    subChip: '墙反伤害+10%',
    schoolTag: 'thunder',
    icon: '🔷',
    archetype: 'speed_tech',
    ballGrant: 'laser_h',
    wallBounceDmgAdd: 0.1,
  },
  {
    id: 'ricochet_wall_surge',
    title: '弹射狂潮',
    deltaChip: '+16% 墙反伤',
    subChip: '额外+1连发球',
    schoolTag: 'split',
    icon: '🔀',
    archetype: 'speed_tech',
    wallBounceDmgAdd: 0.16,
    extraBalls: 1,
  },
  {
    id: 'split_twin_clone',
    title: '镜像裂变',
    deltaChip: '分裂升阶·连发',
    subChip: '高频连击铺场',
    schoolTag: 'split',
    icon: '🫧',
    archetype: 'speed_tech',
    ballGrant: 'split',
    extraBalls: 1,
  },
  {
    id: 'gravity_singularity',
    title: '奇点掌控',
    deltaChip: '升黑洞+10%伤',
    subChip: '引力聚怪增伤',
    schoolTag: 'split',
    icon: '🌀',
    archetype: 'mythic',
    ballGrant: 'blackhole',
    atkMultAdd: 0.1,
  },
  {
    id: 'backstab_execution',
    title: '暗影处决',
    deltaChip: '+10%暴·墙反',
    subChip: '墙反伤害+12%',
    schoolTag: 'pierce',
    icon: '🗡️',
    archetype: 'offense',
    critAdd: 0.1,
    wallBounceDmgAdd: 0.12,
  },
  {
    id: 'twin_drill_lance',
    title: '双生破甲',
    deltaChip: '升钻头+16%王',
    subChip: '穿透重盾克首领',
    schoolTag: 'pierce',
    icon: '🔩',
    archetype: 'speed_tech',
    ballGrant: 'drill',
    bossDmgAdd: 0.16,
  },
  {
    id: 'hawk_sniper_mark',
    title: '鹰眼追猎',
    deltaChip: '升狙击+10%暴',
    subChip: '折返锁杀后排',
    schoolTag: 'pierce',
    icon: '🎯',
    archetype: 'offense',
    ballGrant: 'sniper',
    critAdd: 0.1,
  },
  {
    id: 'shield_fortitude',
    title: '不动圣垒',
    deltaChip: '+20%血·圣盾',
    subChip: '叠加+12%回合护盾',
    schoolTag: 'aegis',
    icon: '🛡️',
    archetype: 'survival',
    maxHpAddRatio: 0.2,
    healRatio: 0.25,
    enableTurnShield: true,
  },
  // --- v7.2: 12 张机制卡（每个流派 2 张，改变打法；每局各限 1 次） ---
  {
    id: 'mech_deep_chill',
    title: '寒彻入骨',
    deltaChip: '冰冻目标+25%',
    subChip: '冰冻中的敌人受到伤害 +25%',
    schoolTag: 'frost',
    icon: '🧊',
    archetype: 'offense',
    rarity: 'common',
    isMechanic: true,
  },
  {
    id: 'mech_shatter',
    title: '碎冰溅射',
    deltaChip: '击杀冰冻溅射',
    subChip: '击杀冰冻中的敌人时，对相邻敌人造成 60% 攻击力碎冰伤害',
    schoolTag: 'frost',
    icon: '💎',
    archetype: 'offense',
    rarity: 'rare',
    isMechanic: true,
  },
  {
    id: 'mech_pyre_feast',
    title: '焚身献祭',
    deltaChip: '击杀灼烧回能',
    subChip: '击杀灼烧中的敌人时，额外恢复 4 点奥义魔力',
    schoolTag: 'fire',
    icon: '🔥',
    archetype: 'speed_tech',
    rarity: 'common',
    isMechanic: true,
  },
  {
    id: 'mech_wildfire',
    title: '燎原之火',
    deltaChip: '命中延长灼烧',
    subChip: '命中灼烧中的敌人时，灼烧持续 +1 回合，且伤害 +18%',
    schoolTag: 'fire',
    icon: '🌋',
    archetype: 'offense',
    rarity: 'legend',
    isMechanic: true,
  },
  {
    id: 'mech_static_field',
    title: '静电力场',
    deltaChip: '麻痹超导+20%',
    subChip: '麻痹或超导状态的敌人受到伤害 +20%',
    schoolTag: 'thunder',
    icon: '⚡',
    archetype: 'offense',
    rarity: 'common',
    isMechanic: true,
  },
  {
    id: 'mech_overload_chain',
    title: '过载连锁',
    deltaChip: '击杀麻痹连锁',
    subChip: '击杀麻痹或超导的敌人时，雷电跳向最近敌人造成 80% 攻击力伤害',
    schoolTag: 'thunder',
    icon: '🌩️',
    archetype: 'offense',
    rarity: 'rare',
    isMechanic: true,
  },
  {
    id: 'mech_shrapnel',
    title: '爆裂碎片',
    deltaChip: '击杀弹射碎片',
    subChip: '每击杀一名敌人，向随机敌人射出 45% 攻击力的碎片',
    schoolTag: 'split',
    icon: '✴️',
    archetype: 'offense',
    rarity: 'rare',
    isMechanic: true,
  },
  {
    id: 'mech_swarm_tactics',
    title: '蜂群战术',
    deltaChip: '魔球越多越强',
    subChip: '弹仓每有 1 颗特殊魔球，全部伤害 +4%（最多 +32%）',
    schoolTag: 'split',
    icon: '🐝',
    archetype: 'offense',
    rarity: 'common',
    isMechanic: true,
  },
  {
    id: 'mech_executioner',
    title: '处刑者',
    deltaChip: '残血+40%伤',
    subChip: '对生命低于 30% 的敌人造成伤害 +40%',
    schoolTag: 'pierce',
    icon: '🪓',
    archetype: 'offense',
    rarity: 'rare',
    isMechanic: true,
  },
  {
    id: 'mech_first_strike',
    title: '先发制人',
    deltaChip: '满血目标+30%',
    subChip: '对满血敌人造成伤害 +30%',
    schoolTag: 'pierce',
    icon: '🎯',
    archetype: 'offense',
    rarity: 'common',
    isMechanic: true,
  },
  {
    id: 'mech_shield_bash',
    title: '盾击',
    deltaChip: '有盾按盾增伤',
    subChip: '拥有护盾时，按护盾占最大生命比例提高伤害（最多 +30%）',
    schoolTag: 'aegis',
    icon: '🛡️',
    archetype: 'survival',
    rarity: 'rare',
    isMechanic: true,
  },
  {
    id: 'mech_last_stand',
    title: '背水一战',
    deltaChip: '低血+35%伤',
    subChip: '生命低于 40% 时，全部伤害 +35%',
    schoolTag: 'aegis',
    icon: '⚔️',
    archetype: 'offense',
    rarity: 'legend',
    isMechanic: true,
  },
];

// ============================================================================
// 4 只随身元素伴飞魔宠 (局外养成 + 局内每2回合自动施法助战)
// ============================================================================

export interface PetMetaDef {
  id: PetId;
  name: string;
  spritePath: string;
  themeColorHex: string;
  skillTitle: string;
  passiveChip: string;
  activeChip: string;
  unlockChapter: number;
  unlockGems: number;
  /** v7.2: pet rarity — ★5 pets are strictly stronger and only drop from the ★5 summon tier. */
  rarity: 4 | 5;
}

export const PET_META: Record<PetId, PetMetaDef> = {
  ice_dragon: {
    id: 'ice_dragon',
    name: '冰晶幼龙',
    spritePath: '/assets/sprites/pet_ice_dragon.png',
    themeColorHex: '#38bdf8',
    skillTitle: '极寒龙息',
    passiveChip: '冰冻率 +12% · 对冰冻目标伤害 +14%',
    activeChip: '每2回合吐息冰封前排',
    unlockChapter: 6,
    unlockGems: 0,
    rarity: 4,
  },
  flame_fox: {
    id: 'flame_fox',
    name: '烈焰九尾',
    spritePath: '/assets/sprites/pet_flame_fox.png',
    themeColorHex: '#fb923c',
    skillTitle: '狐火天陨',
    passiveChip: '攻击 +18% · 生命 +6%',
    activeChip: '每2回合轰炸密集怪群',
    unlockChapter: 9,
    unlockGems: 180,
    rarity: 5,
  },
  thunder_owl: {
    id: 'thunder_owl',
    name: '雷鸣星枭',
    spritePath: '/assets/sprites/pet_thunder_owl.png',
    themeColorHex: '#facc15',
    skillTitle: '天雷狙杀',
    passiveChip: '暴击+8% · 闪电+1 · 对后排(前3行)伤害 +14%',
    activeChip: '每2回合落雷劈后排射手',
    unlockChapter: 12,
    unlockGems: 260,
    rarity: 4,
  },
  gold_slime: {
    id: 'gold_slime',
    name: '招财金灵',
    spritePath: '/assets/sprites/pet_gold_slime.png',
    themeColorHex: '#fde047',
    skillTitle: '黄金圣佑',
    passiveChip: '金币+25% · 攻击+10% · 生命+12% · 有护盾时伤害 +12%',
    activeChip: '每2回合套15%生命金盾',
    unlockChapter: 16,
    unlockGems: 320,
    rarity: 5,
  },
  // v7.2 新圣兽（专属原创立绘）
  stone_gargoyle: {
    id: 'stone_gargoyle',
    name: '石像守卫',
    spritePath: '/assets/sprites/pet_stone_gargoyle.png',
    themeColorHex: '#a8a29e',
    skillTitle: '石化庇护',
    passiveChip: '生命 +8%',
    activeChip: '每2回合套12%护盾，Lv.5起抵挡一次攻击',
    unlockChapter: 14,
    unlockGems: 280,
    rarity: 4,
  },
  ember_bat: {
    id: 'ember_bat',
    name: '炎翼蝠',
    spritePath: '/assets/sprites/pet_ember_bat.png',
    themeColorHex: '#f97316',
    skillTitle: '炎翼吸血',
    passiveChip: '攻击 +6%',
    activeChip: '每2回合突袭后排并吸取生命',
    unlockChapter: 18,
    unlockGems: 300,
    rarity: 4,
  },
  star_slime: {
    id: 'star_slime',
    name: '星渊史莱姆',
    spritePath: '/assets/sprites/pet_star_slime.png',
    themeColorHex: '#a78bfa',
    skillTitle: '星渊分裂',
    passiveChip: '攻击 +12% · 生命 +14%',
    activeChip: '每2回合分裂冲撞多名敌人并套盾',
    unlockChapter: 24,
    unlockGems: 380,
    rarity: 5,
  },
};

export const ALL_PET_IDS: readonly PetId[] = [
  'ice_dragon',
  'flame_fox',
  'thunder_owl',
  'gold_slime',
  'stone_gargoyle',
  'ember_bat',
  'star_slime',
];

// ============================================================================
// 6 部位 5 阶神话纸娃娃装备（v7.0：6槽差异化主/副固有属性 + 史诗紫阶觉醒）
// ============================================================================

export interface GearSlotSecondaryBonus {
  elemDmgBonus?: number;
  critRate?: number;
  critDmgBonus?: number;
  wallBounce?: number;
  bossBreak?: number;
  armorReduction?: number;
  ultCharge?: number;
  starterMana?: number;
  waveShield?: number;
  extraTacticalSteps?: number;
}

export const GEAR_META: Record<
  GearSlotId,
  {
    name: string;
    iconPath: string;
    statType: 'atk' | 'hp';
    baseStat: number;
    roleTag: string;
    secondaryLabel: string;
    epicAwakenChip: string;
  }
> = {
  staff: {
    name: '秘术法杖',
    iconPath: '/assets/sprites/icon_weapon_staff.png',
    statType: 'atk',
    baseStat: 22,
    roleTag: '攻击 · 元素增幅',
    secondaryLabel: '元素特效伤',
    epicAwakenChip: '紫阶：开局+1闪电球',
  },
  robe: {
    name: '星辰法袍',
    iconPath: '/assets/sprites/icon_armor_robe.png',
    statType: 'hp',
    baseStat: 180,
    roleTag: '生命 · 护甲减伤',
    secondaryLabel: '全伤减免',
    epicAwakenChip: '紫阶：过波回血+6%',
  },
  ring: {
    name: '奥术魔戒',
    iconPath: '/assets/sprites/icon_acc_ring.png',
    statType: 'atk',
    baseStat: 12,
    roleTag: '暴击 · 暴伤特化',
    secondaryLabel: '暴击/暴伤',
    epicAwakenChip: '紫阶：暴击率额外+5%',
  },
  crown: {
    name: '贤者头冠',
    iconPath: '/assets/sprites/icon_helm_crown.png',
    statType: 'hp',
    baseStat: 120,
    roleTag: '生命 · 奥义充能',
    secondaryLabel: '充能/初能',
    epicAwakenChip: '紫阶：开局能量40%',
  },
  bracer: {
    name: '符文护腕',
    iconPath: '/assets/sprites/icon_bracer_gloves.png',
    statType: 'atk',
    baseStat: 11,
    roleTag: '墙反 · 破韧专精',
    secondaryLabel: '墙反/削韧',
    epicAwakenChip: '紫阶：墙反伤害额外+8%',
  },
  boots: {
    name: '疾风魔靴',
    iconPath: '/assets/sprites/icon_boots.png',
    statType: 'hp',
    baseStat: 105,
    roleTag: '护盾 · 战术机动',
    secondaryLabel: '过波盾/步数',
    epicAwakenChip: '紫阶：开局弹珠+1',
  },
};

export function getGearSlotSecondaryBonus(
  slot: GearSlotId,
  tier: GearTier,
): GearSlotSecondaryBonus {
  const idx = Math.max(0, Math.min(4, tier - 1));
  switch (slot) {
    case 'staff':
      return { elemDmgBonus: [0.06, 0.11, 0.16, 0.21, 0.26][idx]! };
    case 'robe':
      return { armorReduction: [0.04, 0.07, 0.1, 0.13, 0.16][idx]! };
    case 'ring':
      return {
        critRate: [0.03, 0.05, 0.07, 0.09, 0.12][idx]!,
        critDmgBonus: [0.1, 0.16, 0.22, 0.28, 0.35][idx]!,
      };
    case 'crown':
      return {
        ultCharge: [0.06, 0.1, 0.14, 0.19, 0.24][idx]!,
        starterMana: [8, 12, 16, 20, 24][idx]!,
      };
    case 'bracer':
      return {
        wallBounce: [0.06, 0.1, 0.14, 0.19, 0.24][idx]!,
        bossBreak: [0.08, 0.12, 0.16, 0.2, 0.24][idx]!,
      };
    case 'boots':
      return {
        waveShield: [0.04, 0.06, 0.09, 0.11, 0.14][idx]!,
        extraTacticalSteps: idx >= 2 ? 1 : 0,
      };
  }
}

export function formatGearSlotSecondaryChip(slot: GearSlotId, tier: GearTier): string {
  const b = getGearSlotSecondaryBonus(slot, tier);
  switch (slot) {
    case 'staff':
      return `✨元素特效 +${Math.round((b.elemDmgBonus ?? 0) * 100)}%`;
    case 'robe':
      return `🛡️护甲减伤 ${Math.round((b.armorReduction ?? 0) * 100)}%`;
    case 'ring':
      return `💥暴击+${Math.round((b.critRate ?? 0) * 100)}% · 暴伤+${Math.round((b.critDmgBonus ?? 0) * 100)}%`;
    case 'crown':
      return `🔋充能+${Math.round((b.ultCharge ?? 0) * 100)}% · 初能+${b.starterMana ?? 0}%`;
    case 'bracer':
      return `🔀墙反+${Math.round((b.wallBounce ?? 0) * 100)}% · 削韧+${Math.round((b.bossBreak ?? 0) * 100)}%`;
    case 'boots':
      return `🥾过波盾+${Math.round((b.waveShield ?? 0) * 100)}%${(b.extraTacticalSteps ?? 0) > 0 ? ' · 步数+1' : ''}`;
  }
}

export const TIER_META: Record<GearTier, { name: string; mult: number; colorHex: string }> = {
  1: { name: '优秀', mult: 1.0, colorHex: '#22c55e' },
  2: { name: '稀有', mult: 1.45, colorHex: '#3b82f6' },
  3: { name: '史诗', mult: 2.1, colorHex: '#a855f7' },
  4: { name: '传说', mult: 3.0, colorHex: '#f59e0b' },
  5: { name: '神话', mult: 4.35, colorHex: '#ef4444' },
};

// ============================================================================
// 9 宫格秘术天赋石板（图标 + 等级 + 数值胶囊）
// ============================================================================

export interface TalentMetaDef {
  id: TalentNodeId;
  name: string;
  icon: string;
  maxLevel: number;
  perLevelLabel: (lv: number) => string;
  goldBaseCost: number;
  crystalEveryLevels: number; // 每升几级需要消耗晶石（0表示仅金币）
}

export const TALENT_META: readonly TalentMetaDef[] = [
  {
    id: 'might',
    name: '魔力本源',
    icon: '⚔️',
    maxLevel: 30,
    perLevelLabel: (lv) => `+${lv * 14} 攻击`,
    goldBaseCost: 120,
    crystalEveryLevels: 0,
  },
  {
    id: 'vitality',
    name: '生命源泉',
    icon: '❤️',
    maxLevel: 30,
    perLevelLabel: (lv) => `+${lv * 130} 生命`,
    goldBaseCost: 120,
    crystalEveryLevels: 0,
  },
  {
    id: 'arsenal',
    name: '魔球扩容',
    icon: '🔮',
    maxLevel: 5,
    perLevelLabel: (lv) => `+${lv} 初始球`,
    goldBaseCost: 420,
    crystalEveryLevels: 1,
  },
  {
    id: 'precision',
    name: '致命奥术',
    icon: '💥',
    maxLevel: 15,
    perLevelLabel: (lv) => `+${lv * 2}% 暴击`,
    goldBaseCost: 180,
    crystalEveryLevels: 0,
  },
  {
    id: 'ricochet',
    name: '弹射增幅',
    icon: '🔀',
    maxLevel: 15,
    perLevelLabel: (lv) => `+${lv * 4}% 墙反`,
    goldBaseCost: 170,
    crystalEveryLevels: 0,
  },
  {
    id: 'aegis',
    name: '护盾结界',
    icon: '🛡️',
    maxLevel: 15,
    perLevelLabel: (lv) => `+${lv * 4}% 开局盾`,
    goldBaseCost: 160,
    crystalEveryLevels: 0,
  },
  {
    id: 'mana_flow',
    name: '奥义充能',
    icon: '❄️',
    maxLevel: 10,
    perLevelLabel: (lv) => `+${lv * 6}% 开局能量`,
    goldBaseCost: 190,
    crystalEveryLevels: 2,
  },
  {
    id: 'fortune',
    name: '秘宝嗅觉',
    icon: '🪙',
    maxLevel: 15,
    perLevelLabel: (lv) => `+${lv * 6}% 金币`,
    goldBaseCost: 150,
    crystalEveryLevels: 0,
  },
  {
    id: 'giant_slayer',
    name: '弑王威压',
    icon: '👑',
    maxLevel: 15,
    perLevelLabel: (lv) => `+${lv * 5}% 首领伤`,
    goldBaseCost: 210,
    crystalEveryLevels: 2,
  },
];

// 累计星数里程碑宝箱之路 (100章最高 300 星)
export interface StarMilestoneDef {
  starsRequired: number;
  rewardGems: number;
  rewardCrystals: number;
  guaranteedGearTier: GearTier;
}

export const STAR_MILESTONES: readonly StarMilestoneDef[] = [
  { starsRequired: 3, rewardGems: 80, rewardCrystals: 3, guaranteedGearTier: 2 },
  { starsRequired: 9, rewardGems: 120, rewardCrystals: 5, guaranteedGearTier: 2 },
  { starsRequired: 18, rewardGems: 180, rewardCrystals: 8, guaranteedGearTier: 3 },
  { starsRequired: 30, rewardGems: 240, rewardCrystals: 12, guaranteedGearTier: 3 },
  { starsRequired: 45, rewardGems: 320, rewardCrystals: 18, guaranteedGearTier: 3 },
  { starsRequired: 65, rewardGems: 420, rewardCrystals: 25, guaranteedGearTier: 4 },
  { starsRequired: 90, rewardGems: 550, rewardCrystals: 35, guaranteedGearTier: 4 },
  { starsRequired: 120, rewardGems: 700, rewardCrystals: 50, guaranteedGearTier: 4 },
  { starsRequired: 155, rewardGems: 900, rewardCrystals: 70, guaranteedGearTier: 5 },
  { starsRequired: 195, rewardGems: 1200, rewardCrystals: 95, guaranteedGearTier: 5 },
  { starsRequired: 245, rewardGems: 1500, rewardCrystals: 130, guaranteedGearTier: 5 },
  { starsRequired: 300, rewardGems: 2000, rewardCrystals: 180, guaranteedGearTier: 5 },
];

const BASE_NAKED_HERO_ATK = 78;
const BASE_NAKED_HERO_HP = 820;
const GEAR_SLOTS: GearSlotId[] = ['staff', 'robe', 'ring', 'crown', 'bracer', 'boots'];

export function getGearDisplayName(item: GearItemData): string {
  if (item.relicId && RELIC_GEAR_META[item.relicId]) {
    return RELIC_GEAR_META[item.relicId].name;
  }
  const setPrefix = item.setId ? `${GEAR_SET_META[item.setId].shortName}·` : '';
  return `${setPrefix}${GEAR_META[item.slot].name}`;
}

export function getGearIconPath(item: GearItemData): string {
  if (item.relicId && RELIC_GEAR_META[item.relicId]) {
    return RELIC_GEAR_META[item.relicId].spritePath;
  }
  return GEAR_META[item.slot].iconPath;
}

export function computePieceStat(item: GearItemData): number {
  const meta = GEAR_META[item.slot];
  const tierMeta = TIER_META[item.tier] ?? TIER_META[1];
  const safeLevel = Math.max(1, item.level);
  const levelMult = 1 + (safeLevel - 1) * 0.15;
  // v7.2: S-Relic multiplier raised (T3 1.18 / T4 1.30 / T5 1.42) so a relic always out-stats a
  // normal piece of the same tier
  const relicMult = !item.relicId
    ? 1.0
    : item.tier >= 5
      ? 1.42
      : item.tier === 4
        ? 1.3
        : 1.18;
  return Math.round(meta.baseStat * tierMeta.mult * levelMult * relicMult);
}

export function computeHeroTotalStats(save: PersistentSave): { atk: number; maxHp: number } {
  let atk = BASE_NAKED_HERO_ATK + (save.talents?.might ?? 0) * 14;
  let maxHp = BASE_NAKED_HERO_HP + (save.talents?.vitality ?? 0) * 130;
  let bonusAtkPct = 0;
  let bonusHpPct = 0;

  for (const slot of GEAR_SLOTS) {
    const piece = save.equipped?.[slot];
    if (!piece) continue;
    const stat = computePieceStat(piece);
    if (GEAR_META[slot].statType === 'atk') {
      atk += stat;
    } else {
      maxHp += stat;
    }
    if (Array.isArray(piece.affixes)) {
      for (const af of piece.affixes) {
        if (af.kind === 'atk_pct') {
          bonusAtkPct += af.value;
        }
      }
    }
  }

  // 出战秘术法师角色等级与升星属性加成（初始星辉学徒 Lv.1 / ★1 为 +0/+0，保持 100/1000 开局基准）
  const activeMageId = save.activeMageId ?? 'arcane_apprentice';
  const mageState = save.mages?.[activeMageId];
  if (mageState) {
    const mageBonus = computeMageBonusStats(mageState);
    atk += mageBonus.atk;
    maxHp += mageBonus.hp;
  }

  // 8大装备套装 2件共鸣面板加成
  const setCounts = computeEquippedSetCounts(save.equipped ?? {});
  if (setCounts.inferno_core >= 2) {
    bonusAtkPct += 0.08;
  }
  if (setCounts.frost_soul >= 2) {
    bonusHpPct += 0.1;
  }
  if (setCounts.verdant_pact >= 2) {
    bonusHpPct += 0.12;
  }

  if (bonusAtkPct > 0) {
    atk = Math.round(atk * (1 + bonusAtkPct));
  }
  if (bonusHpPct > 0) {
    maxHp = Math.round(maxHp * (1 + bonusHpPct));
  }

  // 随身出战魔宠被动加成（未解锁或 activePetId 为 null 时为 1.0x，等级上限 MAX_PET_LEVEL=15）
  if (save.activePetId !== null && save.activePetId !== undefined) {
    const activePet = save.activePetId;
    const ownedLv = save.unlockedPets?.[activePet] ?? 0;
    if (ownedLv >= 1) {
      const petLv = Math.max(1, Math.min(MAX_PET_LEVEL, ownedLv));
      const petLevelScale = 1 + (petLv - 1) * 0.03;

      // v7.2: ★5 pets carry a larger flat passive than ★4 pets (rarity must matter)
      if (activePet === 'flame_fox') {
        atk = Math.round(atk * (1.18 * petLevelScale));
        maxHp = Math.round(maxHp * (1.06 * petLevelScale));
      } else if (activePet === 'gold_slime') {
        atk = Math.round(atk * (1.1 * petLevelScale));
        maxHp = Math.round(maxHp * (1.12 * petLevelScale));
      } else if (activePet === 'star_slime') {
        atk = Math.round(atk * (1.12 * petLevelScale));
        maxHp = Math.round(maxHp * (1.14 * petLevelScale));
      } else if (activePet === 'stone_gargoyle') {
        atk = Math.round(atk * petLevelScale);
        maxHp = Math.round(maxHp * (1.08 * petLevelScale));
      } else if (activePet === 'ember_bat') {
        atk = Math.round(atk * (1.06 * petLevelScale));
        maxHp = Math.round(maxHp * petLevelScale);
      } else {
        atk = Math.round(atk * petLevelScale);
        maxHp = Math.round(maxHp * petLevelScale);
      }
    }
  }

  // v7.2: ★5 legendary mages carry a +8% ATK legend passive on top of their higher growth
  if (mageState?.unlocked && MAGE_HERO_META[activeMageId]?.rarity === 5) {
    atk = Math.round(atk * (1 + LEGEND_MAGE_ATK_BONUS));
  }

  // v7.2 收藏加成：每多招募 1 位法师 +1% 攻击（★5 再 +1%），每只圣兽 +1% 生命，每种 S 神装 +0.5% 攻击
  const collection = computeCollectionBonus(save);
  if (collection.atkPct > 0) atk = Math.round(atk * (1 + collection.atkPct));
  if (collection.hpPct > 0) maxHp = Math.round(maxHp * (1 + collection.hpPct));

  // 巅峰星环等级加成（每级 +1% 攻血，上限 MAX_PARAGON_LEVEL=100）
  const paragonLv = Math.max(0, Math.min(MAX_PARAGON_LEVEL, Math.floor(save.paragonLevel ?? 0)));
  if (paragonLv > 0) {
    const paragonMult = 1 + paragonLv * 0.01;
    atk = Math.round(atk * paragonMult);
    maxHp = Math.round(maxHp * paragonMult);
  }

  return { atk: Math.round(atk), maxHp: Math.round(maxHp) };
}

/** v7.2: legend passive for ★5 mages. */
/** v7.2: collection bonus (the starter mage doesn't count). */
export function computeCollectionBonus(save: PersistentSave): {
  atkPct: number;
  hpPct: number;
  mages: number;
  legendMages: number;
  pets: number;
  sRelics: number;
} {
  let mages = 0;
  let legendMages = 0;
  for (const [id, st] of Object.entries(save.mages ?? {})) {
    if (!st?.unlocked || id === 'arcane_apprentice') continue;
    mages += 1;
    if (MAGE_HERO_META[id as MageHeroId]?.rarity === 5) legendMages += 1;
  }
  const pets = Object.values(save.unlockedPets ?? {}).filter((lv) => (lv ?? 0) >= 1).length;
  const relicIds = new Set<string>();
  for (const piece of Object.values(save.equipped ?? {})) if (piece?.relicId) relicIds.add(piece.relicId);
  for (const piece of save.inventory ?? []) if (piece?.relicId) relicIds.add(piece.relicId);
  if (Array.isArray(save.discoveredCodexIds)) {
    for (const codexId of save.discoveredCodexIds) {
      if (typeof codexId === 'string' && codexId.startsWith('relic_gear:')) {
        const relicId = codexId.slice('relic_gear:'.length);
        if (Object.prototype.hasOwnProperty.call(RELIC_GEAR_META, relicId)) {
          relicIds.add(relicId);
        }
      }
    }
  }
  const sRelics = relicIds.size;
  return {
    atkPct: Number((mages * 0.01 + legendMages * 0.01 + sRelics * 0.005).toFixed(4)),
    hpPct: Number((pets * 0.01).toFixed(4)),
    mages,
    legendMages,
    pets,
    sRelics,
  };
}

export const LEGEND_MAGE_ATK_BONUS = 0.08;

export function computeHeroCombatPower(save: PersistentSave): number {
  const { atk, maxHp } = computeHeroTotalStats(save);
  const activeMageId = save.activeMageId ?? 'arcane_apprentice';
  const mageStars = save.mages?.[activeMageId]?.stars ?? 1;
  const relicCount = GEAR_SLOTS.reduce(
    (acc, slot) => acc + (save.equipped?.[slot]?.relicId ? 1 : 0),
    0,
  );
  const setCounts = computeEquippedSetCounts(save.equipped ?? {});
  let activeSetBonus = 0;
  for (const cnt of Object.values(setCounts)) {
    if (cnt >= 4) activeSetBonus += 0.14;
    else if (cnt >= 2) activeSetBonus += 0.06;
  }
  const starMult = 1 + (mageStars - 1) * 0.08;
  const relicMult = 1 + relicCount * 0.07;
  return Math.max(
    100,
    Math.round((atk * 6.5 + maxHp * 0.45) * starMult * relicMult * (1 + activeSetBonus)),
  );
}

const EXPECTED_POWER_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [1, 1100],
  [6, 2800],
  [10, 4800],
  [20, 10500],
  [35, 20000],
  [50, 31000],
  [75, 50000],
  [100, 70000],
];

export function getExpectedChapterCombatPower(chapterId: number): number {
  const ch = Math.max(1, Math.min(TOTAL_CAMPAIGN_CHAPTERS, Math.floor(chapterId || 1)));
  if (ch <= EXPECTED_POWER_ANCHORS[0]![0]) return EXPECTED_POWER_ANCHORS[0]![1];
  for (let i = 0; i < EXPECTED_POWER_ANCHORS.length - 1; i += 1) {
    const [x0, y0] = EXPECTED_POWER_ANCHORS[i]!;
    const [x1, y1] = EXPECTED_POWER_ANCHORS[i + 1]!;
    if (ch <= x1) {
      return Math.round(y0 + ((y1 - y0) * (ch - x0)) / Math.max(1, x1 - x0));
    }
  }
  return EXPECTED_POWER_ANCHORS[EXPECTED_POWER_ANCHORS.length - 1]![1];
}

export interface DailyBountyDifficultyProfile {
  tier: DailyBountyTier;
  tierLabel: string;
  anchorChapter: number;
  heroPower: number;
  expectedPower: number;
  tierHpScale: number;
  tierAtkScale: number;
  powerHpMult: number;
  powerAtkMult: number;
  effectiveHpMult: number;
  effectiveAtkMult: number;
  estimatedBossHp: number;
  estimatedBossAtk: number;
  rewardScale: number;
  scaledRewards: {
    gold: number;
    gems: number;
    crystals: number;
    astralEmbers: number;
    mageShards: number;
    ascendCores: number;
  };
}

/**
 * 每日元素霸主悬赏专属复合难度系数（仅作用于每日挑战，主线关卡绝不使用战力缩放）：
 * 最终强度 = 档位固定高难基数 × 最高已解锁章节系数 × 玩家当前战力影响系数
 */
export function computeDailyBountyDifficultyProfile(
  save: PersistentSave,
  bountyId: DailyBountyBossId,
  tier: DailyBountyTier,
): DailyBountyDifficultyProfile {
  const bounty = getDailyBountyById(bountyId);
  const safeTier: DailyBountyTier = tier === 2 || tier === 3 || tier === 4 ? tier : 1;
  const tierCfg = bounty.tierRewards[safeTier] ?? bounty.tierRewards[1];
  const anchorChapter = Math.max(
    1,
    Math.min(TOTAL_CAMPAIGN_CHAPTERS, Math.floor(save.unlockedChapter || 1)),
  );
  const baseChapter = getChapterById(anchorChapter);
  const baseHpMult = anchorChapter <= 1 ? 2.2 : baseChapter.hpMult;
  const baseAtkMult = anchorChapter <= 1 ? 1.8 : baseChapter.atkMult;

  const heroPower = computeHeroCombatPower(save);
  const expectedPower = getExpectedChapterCombatPower(anchorChapter);
  const powerRatio = heroPower / Math.max(1, expectedPower);
  const powerHpMult = Number(
    Math.max(1.0, Math.min(2.6, Math.pow(Math.max(0.8, powerRatio), 0.55))).toFixed(2),
  );
  const powerAtkMult = Number(
    Math.max(1.0, Math.min(2.0, Math.pow(powerHpMult, 0.72))).toFixed(2),
  );

  const effectiveHpMult = Number((baseHpMult * tierCfg.hpScale * powerHpMult).toFixed(2));
  const effectiveAtkMult = Number((baseAtkMult * tierCfg.atkScale * powerAtkMult).toFixed(2));

  // Estimated final W5 boss HP/ATK for transparent lobby display
  const estimatedBossHp = Math.round(125 * 1.225 * 100 * effectiveHpMult);
  const estimatedBossAtk = Math.round(1000 * 0.36 * effectiveAtkMult);

  const rewardScale = Number(
    (1 + (powerHpMult - 1) * 0.55 + Math.floor(anchorChapter / 10) * 0.12).toFixed(2),
  );

  return {
    tier: safeTier,
    tierLabel: tierCfg.label,
    anchorChapter,
    heroPower,
    expectedPower,
    tierHpScale: tierCfg.hpScale,
    tierAtkScale: tierCfg.atkScale,
    powerHpMult,
    powerAtkMult,
    effectiveHpMult,
    effectiveAtkMult,
    estimatedBossHp,
    estimatedBossAtk,
    rewardScale,
    scaledRewards: {
      gold: Math.round(tierCfg.gold * rewardScale),
      gems: Math.round(tierCfg.gems * (1 + (rewardScale - 1) * 0.4)),
      crystals: Math.max(tierCfg.crystals, Math.round(tierCfg.crystals * rewardScale)),
      astralEmbers: Math.max(tierCfg.astralEmbers, Math.round(tierCfg.astralEmbers * (1 + (rewardScale - 1) * 0.45))),
      mageShards: tierCfg.mageShards,
      ascendCores: tierCfg.ascendCores,
    },
  };
}

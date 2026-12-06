import {
  CHAPTERS_PER_REALM,
  type ChapterModifierId,
  type GearItemData,
  type GearSlotId,
  type GearTier,
  type MonsterKind,
  type PersistentSave,
  type PetId,
  type SkillUpgradeDef,
  type TalentNodeId,
  TOTAL_CAMPAIGN_CHAPTERS,
} from './contracts';
import {
  GEAR_SET_META,
  RELIC_GEAR_META,
  computeEquippedSetCounts,
  computeMageBonusStats,
} from './mageArsenalCatalog';

export interface RealmConfig {
  id: number;
  name: string;
  boardBgPath: string;
  dioramaBgPath: string;
  primaryBossKind: MonsterKind;
  secondaryBossKind: MonsterKind;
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

export interface ChapterConfig {
  id: number;
  realmId: number;
  realmName: string;
  stageIndexInRealm: number; // 1..20
  name: string;              // 如“苔石入口”
  fullTitle: string;         // 如“幽暗石牢 · 苔石入口”
  boardBgPath: string;
  dioramaBgPath: string;
  maxWaves: number;          // 15 / 20 / 25 / 30 差异化波次节奏
  paceTag: string;           // 如“⚡15波突袭” / “👑30波终章”
  modifierId: ChapterModifierId;
  bossKind: MonsterKind;
  bossName: string;
  bossSpritePath: string;
  hpMult: number;
  atkMult: number;
  clearGems: number;
  clearCrystals: number;
}

export const MONSTER_META: Record<
  MonsterKind,
  { name: string; spritePath: string; tintColor: number; isBoss?: boolean }
> = {
  slime: {
    name: '绿晶史莱姆',
    spritePath: '/assets/sprites/sprite_slime.png',
    tintColor: 0x4ade80,
  },
  archer: {
    name: '骷髅神射手',
    spritePath: '/assets/sprites/sprite_archer.png',
    tintColor: 0xf87171,
  },
  orc_shield: {
    name: '持盾兽人卫',
    spritePath: '/assets/sprites/sprite_orc_shield.png',
    tintColor: 0xfbbf24,
  },
  necromancer: {
    name: '暗影死灵师',
    spritePath: '/assets/sprites/sprite_necromancer.png',
    tintColor: 0xc084fc,
  },
  shaman: {
    name: '哥布林萨满',
    spritePath: '/assets/sprites/sprite_shaman.png',
    tintColor: 0x34d399,
  },
  fire_bat: {
    name: '抱弹火蝠',
    spritePath: '/assets/sprites/sprite_fire_bat.png',
    tintColor: 0xfb923c,
  },
  frost_witch: {
    name: '寒霜女巫',
    spritePath: '/assets/sprites/sprite_frost_witch.png',
    tintColor: 0x38bdf8,
  },
  mimic_chest: {
    name: '贪婪宝箱怪',
    spritePath: '/assets/sprites/sprite_mimic_chest.png',
    tintColor: 0xfacc15,
  },
  gargoyle: {
    name: '石像鬼魔卫',
    spritePath: '/assets/sprites/sprite_gargoyle.png',
    tintColor: 0x94a3b8,
  },
  void_assassin: {
    name: '暗影瞬移客',
    spritePath: '/assets/sprites/sprite_void_assassin.png',
    tintColor: 0xa855f7,
  },
  boss_minotaur: {
    name: '熔火牛头督军',
    spritePath: '/assets/sprites/sprite_boss_minotaur.png',
    tintColor: 0xef4444,
    isBoss: true,
  },
  boss_dragon: {
    name: '极寒冰霜骨龙',
    spritePath: '/assets/sprites/sprite_boss_dragon.png',
    tintColor: 0x38bdf8,
    isBoss: true,
  },
  boss_lich: {
    name: '永夜断罪巫妖王',
    spritePath: '/assets/sprites/sprite_boss_lich.png',
    tintColor: 0xa855f7,
    isBoss: true,
  },
  boss_golem: {
    name: '星核泰坦巨像',
    spritePath: '/assets/sprites/sprite_boss_golem.png',
    tintColor: 0x38bdf8,
    isBoss: true,
  },
  boss_pharaoh: {
    name: '黄金不朽法老',
    spritePath: '/assets/sprites/sprite_boss_pharaoh.png',
    tintColor: 0xfacc15,
    isBoss: true,
  },
};

const MODIFIER_ROTATION: readonly ChapterModifierId[] = [
  'storm_magnet',
  'lava_ember',
  'frost_vein',
  'prism_labyrinth',
  'treasure_trove',
  'shield_fortress',
];

function buildSingleChapterConfig(id: number): ChapterConfig {
  const clampedId = Math.max(1, Math.min(TOTAL_CAMPAIGN_CHAPTERS, Math.floor(id)));
  const realmIdx = Math.min(
    REALM_CONFIGS.length - 1,
    Math.floor((clampedId - 1) / CHAPTERS_PER_REALM),
  );
  const realm = REALM_CONFIGS[realmIdx]!;
  const stageIdx = ((clampedId - 1) % CHAPTERS_PER_REALM) + 1; // 1..20
  const suffix = realm.stageSuffixes[stageIdx - 1] ?? `秘境第${stageIdx}层`;

  // 差异化波次节奏：第1章作为可跳过引导序章保持20波；第2章起穿插15波突袭、20波标准、25波鏖战、30波终章！
  let maxWaves = 20;
  let paceTag = clampedId === 1 ? '🎓引导序章' : '20波标准';
  if (clampedId > 1) {
    if (stageIdx === 20) {
      maxWaves = 30;
      paceTag = '👑30波终章';
    } else if (stageIdx === 10) {
      maxWaves = 25;
      paceTag = '💀25波鏖战';
    } else if (stageIdx % 5 === 2) {
      maxWaves = 15;
      paceTag = '⚡15波突袭';
    }
  }

  // 第 1 章保持无词缀纯净序章，第 2 章起即刻激活秘境词缀与互动机关！
  let modifierId: ChapterModifierId = 'none';
  if (clampedId === 2) {
    modifierId = 'prism_labyrinth';
  } else if (clampedId === 3) {
    modifierId = 'storm_magnet';
  } else if (clampedId >= 4) {
    modifierId = MODIFIER_ROTATION[(clampedId * 5 + realmIdx) % MODIFIER_ROTATION.length]!;
  }

  const speciesTitles: Partial<Record<MonsterKind, readonly [string, string, string, string]>> = {
    boss_minotaur: ['熔火牛头督军', '碎岩重锤牛魔', '炼狱狂暴牛王', '深渊血蹄督军'],
    boss_dragon: ['极寒冰霜骨龙', '沧溟覆海魔龙', '凛冬霜翼古龙', '天穹冥焰龙皇'],
    boss_lich: ['永夜断罪巫妖', '霜魂守墓巫妖', '噬魂亡灵魔导', '永夜断罪巫妖王'],
    boss_golem: ['星核泰坦巨像', '黑铁符文巨像', '超载雷霆机神', '白金裁决巨神'],
    boss_pharaoh: ['黄金不朽法老', '烈日神罚法老', '荒漠冥神法老', '黄金圣甲法老'],
  };

  const allBosses: readonly MonsterKind[] = [
    realm.primaryBossKind,
    realm.secondaryBossKind,
    'boss_minotaur',
    'boss_dragon',
    'boss_golem',
    'boss_pharaoh',
    'boss_lich',
  ];
  const bossKind: MonsterKind =
    clampedId === 1
      ? 'boss_minotaur'
      : stageIdx === 20
        ? realm.primaryBossKind
        : stageIdx % 5 === 0
          ? realm.secondaryBossKind
          : allBosses[(clampedId + realmIdx) % allBosses.length]!;

  const bossTierIdx = Math.min(3, Math.floor((stageIdx - 1) / 5));
  const matchedTitles = speciesTitles[bossKind];
  const bossName =
    clampedId === 1
      ? '熔火牛头督军'
      : stageIdx === 20
        ? realm.bossTitles[3]
        : matchedTitles
          ? matchedTitles[(clampedId + bossTierIdx) % 4]!
          : MONSTER_META[bossKind].name;

  // 第1章严格 hpMult=1.0, atkMult=1.0 保护可跳过引导序章与首章基础测试；
  // 第2章起立即拉升至硬核挑战强度 (hpMult=2.65+, atkMult=1.48+)，配合波次复利成长与精英词缀杜绝无脑碾压！
  const milestoneBump = stageIdx === 20 ? 1.22 : stageIdx === 10 ? 1.12 : 1.0;
  let hpMult = 1.0;
  let atkMult = 1.0;
  if (clampedId >= 2) {
    const m = clampedId - 2;
    hpMult = Number(
      ((2.65 + m * 0.68 + Math.pow(m, 1.58) * 0.11) * milestoneBump).toFixed(2),
    );
    atkMult = Number(
      (
        (1.48 + m * 0.22 + Math.pow(m, 1.35) * 0.032) *
        (stageIdx === 20 ? 1.15 : stageIdx === 10 ? 1.08 : 1)
      ).toFixed(2),
    );
  }

  const clearGems = 65 + Math.min(185, clampedId * 5) + (stageIdx === 20 ? 60 : stageIdx === 10 ? 30 : 0);
  const clearCrystals = 2 + Math.floor(clampedId / 4) + (stageIdx % 5 === 0 ? 3 : 0);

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
    };
  }
  return CHAPTER_CONFIGS[Math.max(0, Math.min(CHAPTER_CONFIGS.length - 1, chapterId - 1))]!;
}

// ============================================================================
// 26项零废话局内升级卡池（含 5 项神话双球觉醒合体技！）
// ============================================================================

export const SKILL_UPGRADES: SkillUpgradeDef[] = [
  // --- 9 基础特殊魔球 ---
  {
    id: 'ball_lightning',
    title: '闪电魔球',
    deltaChip: '+1 连锁闪电球',
    subChip: '弹跳3目标',
    icon: '⚡',
    archetype: 'offense',
    ballGrant: 'lightning',
  },
  {
    id: 'ball_fire',
    title: '爆裂火球',
    deltaChip: '+1 爆裂火球',
    subChip: '3x3灼烧',
    icon: '🔥',
    archetype: 'offense',
    ballGrant: 'fire',
  },
  {
    id: 'ball_ice',
    title: '冰封寒球',
    deltaChip: '+1 冰封寒球',
    subChip: '冻结停行动',
    icon: '❄️',
    archetype: 'survival',
    ballGrant: 'ice',
  },
  {
    id: 'ball_laser_h',
    title: '横扫激光',
    deltaChip: '+1 横向激光',
    subChip: '整排贯穿',
    icon: '💠',
    archetype: 'offense',
    ballGrant: 'laser_h',
  },
  {
    id: 'ball_laser_v',
    title: '天罚光束',
    deltaChip: '+1 纵向激光',
    subChip: '整列贯穿',
    icon: '🔷',
    archetype: 'offense',
    ballGrant: 'laser_v',
  },
  {
    id: 'ball_split',
    title: '分裂魔球',
    deltaChip: '+1 分裂魔球',
    subChip: '撞怪分2球',
    icon: '🫧',
    archetype: 'speed_tech',
    ballGrant: 'split',
  },
  {
    id: 'ball_drill',
    title: '破盾钻头',
    deltaChip: '+1 穿透钻头',
    subChip: '无视正面盾',
    icon: '🔩',
    archetype: 'speed_tech',
    ballGrant: 'drill',
  },
  {
    id: 'ball_blackhole',
    title: '引力黑洞',
    deltaChip: '+1 引力黑洞',
    subChip: '大范围聚爆',
    icon: '🌀',
    archetype: 'mythic',
    ballGrant: 'blackhole',
  },
  {
    id: 'ball_sniper',
    title: '追踪狙击',
    deltaChip: '+1 追踪狙击',
    subChip: '折返锁后排',
    icon: '🎯',
    archetype: 'speed_tech',
    ballGrant: 'sniper',
  },

  // --- 5 神话双球觉醒合体卡（集齐两种前置魔球后高权重刷出！） ---
  {
    id: 'combo_blizzard',
    title: '极寒雷暴',
    deltaChip: '觉醒·雷暴冰球',
    subChip: '⚡+❄️ 4连跳冰封',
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
    subChip: '🔩+🎯 首领220%破盾',
    icon: '🏹',
    archetype: 'mythic',
    isAwakeningCombo: true,
    comboRequires: ['drill', 'sniper'],
    ballGrant: 'god_lance',
    critAdd: 0.1,
  },
  {
    id: 'combo_supernova',
    title: '坍缩新星',
    deltaChip: '觉醒·日冕核爆',
    subChip: '🌀+🔥 420%聚爆',
    icon: '🌞',
    archetype: 'mythic',
    isAwakeningCombo: true,
    comboRequires: ['blackhole', 'fire'],
    ballGrant: 'supernova',
    atkMultAdd: 0.2,
  },

  // --- 12 战术被动强化 ---
  {
    id: 'extra_volley',
    title: '连珠齐射',
    deltaChip: '+2 连发魔球',
    subChip: '弹幕扩容',
    icon: '🔮',
    archetype: 'speed_tech',
    extraBalls: 2,
  },
  {
    id: 'triple_volley',
    title: '星河倾泻',
    deltaChip: '+3 连发魔球',
    subChip: '重装弹幕',
    icon: '🌌',
    archetype: 'mythic',
    extraBalls: 3,
  },
  {
    id: 'arcane_power',
    title: '奥术增幅',
    deltaChip: '+25% 伤害',
    subChip: '全弹增伤',
    icon: '⚔️',
    archetype: 'offense',
    atkMultAdd: 0.25,
  },
  {
    id: 'eagle_crit',
    title: '弱点洞悉',
    deltaChip: '+15% 暴击率',
    subChip: '双倍暴伤',
    icon: '💥',
    archetype: 'offense',
    critAdd: 0.15,
  },
  {
    id: 'ricochet_master',
    title: '折跃增压',
    deltaChip: '+18% 墙反伤',
    subChip: '越弹越痛',
    icon: '🔀',
    archetype: 'speed_tech',
    wallBounceDmgAdd: 0.18,
  },
  {
    id: 'boss_slayer',
    title: '弑王威压',
    deltaChip: '+35% 首领伤',
    subChip: '专克巨兽',
    icon: '👑',
    archetype: 'offense',
    bossDmgAdd: 0.35,
  },
  {
    id: 'vampire_sigil',
    title: '汲魂魔印',
    deltaChip: '连击回血3%',
    subChip: '每25连击触发',
    icon: '🩸',
    archetype: 'survival',
    vampireComboHeal: true,
    healRatio: 0.15,
  },
  {
    id: 'mana_harvest',
    title: '魔能虹吸',
    deltaChip: '击杀+10%能量',
    subChip: '高频开大招',
    icon: '🔋',
    archetype: 'speed_tech',
    manaOnKillAdd: 10,
  },
  {
    id: 'vital_surge',
    title: '生命涌流',
    deltaChip: '+25% 血上限',
    subChip: '同步回血',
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
    icon: '🧪',
    archetype: 'survival',
    healRatio: 0.55,
  },
  {
    id: 'death_nova',
    title: '亡语爆破',
    deltaChip: '击杀连环爆',
    subChip: '范围溅射',
    icon: '💣',
    archetype: 'mythic',
    enableDeathBlast: true,
    atkMultAdd: 0.1,
  },
  {
    id: 'aegis_barrier',
    title: '奥术圣盾',
    deltaChip: '+12% 回合盾',
    subChip: '每回合刷新',
    icon: '🛡️',
    archetype: 'survival',
    enableTurnShield: true,
    healRatio: 0.2,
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
}

export const PET_META: Record<PetId, PetMetaDef> = {
  ice_dragon: {
    id: 'ice_dragon',
    name: '冰晶幼龙',
    spritePath: '/assets/sprites/pet_ice_dragon.png',
    themeColorHex: '#38bdf8',
    skillTitle: '极寒龙息',
    passiveChip: '冰冻率 +12%',
    activeChip: '每2回合吐息冰封前排',
    unlockChapter: 1,
    unlockGems: 0,
  },
  flame_fox: {
    id: 'flame_fox',
    name: '烈焰九尾',
    spritePath: '/assets/sprites/pet_flame_fox.png',
    themeColorHex: '#fb923c',
    skillTitle: '狐火天陨',
    passiveChip: '攻击 +14%',
    activeChip: '每2回合轰炸密集怪群',
    unlockChapter: 3,
    unlockGems: 180,
  },
  thunder_owl: {
    id: 'thunder_owl',
    name: '雷鸣星枭',
    spritePath: '/assets/sprites/pet_thunder_owl.png',
    themeColorHex: '#facc15',
    skillTitle: '天雷狙杀',
    passiveChip: '暴击+8% · 闪电+1',
    activeChip: '每2回合落雷劈后排射手',
    unlockChapter: 6,
    unlockGems: 260,
  },
  gold_slime: {
    id: 'gold_slime',
    name: '招财金灵',
    spritePath: '/assets/sprites/pet_gold_slime.png',
    themeColorHex: '#fde047',
    skillTitle: '黄金圣佑',
    passiveChip: '金币+25% · 生命+8%',
    activeChip: '每2回合套15%生命金盾',
    unlockChapter: 10,
    unlockGems: 320,
  },
};

export const ALL_PET_IDS: readonly PetId[] = [
  'ice_dragon',
  'flame_fox',
  'thunder_owl',
  'gold_slime',
];

// ============================================================================
// 6 部位 5 阶神话纸娃娃装备（史诗紫阶 Tier >= 3 解锁专属觉醒词条！）
// ============================================================================

export const GEAR_META: Record<
  GearSlotId,
  {
    name: string;
    iconPath: string;
    statType: 'atk' | 'hp';
    baseStat: number;
    epicAwakenChip: string;
  }
> = {
  staff: {
    name: '秘术法杖',
    iconPath: '/assets/sprites/icon_weapon_staff.png',
    statType: 'atk',
    baseStat: 18,
    epicAwakenChip: '紫阶：开局+1闪电球',
  },
  robe: {
    name: '星辰法袍',
    iconPath: '/assets/sprites/icon_armor_robe.png',
    statType: 'hp',
    baseStat: 160,
    epicAwakenChip: '紫阶：过波回血+6%',
  },
  ring: {
    name: '奥术魔戒',
    iconPath: '/assets/sprites/icon_acc_ring.png',
    statType: 'atk',
    baseStat: 12,
    epicAwakenChip: '紫阶：暴击率+10%',
  },
  crown: {
    name: '贤者头冠',
    iconPath: '/assets/sprites/icon_helm_crown.png',
    statType: 'hp',
    baseStat: 120,
    epicAwakenChip: '紫阶：开局能量70%',
  },
  bracer: {
    name: '符文护腕',
    iconPath: '/assets/sprites/icon_bracer_gloves.png',
    statType: 'atk',
    baseStat: 10,
    epicAwakenChip: '紫阶：墙反伤害+20%',
  },
  boots: {
    name: '疾风魔靴',
    iconPath: '/assets/sprites/icon_boots.png',
    statType: 'hp',
    baseStat: 100,
    epicAwakenChip: '紫阶：开局弹珠+1',
  },
};

export const TIER_META: Record<GearTier, { name: string; mult: number; colorHex: string }> = {
  1: { name: '优秀', mult: 1.0, colorHex: '#22c55e' },
  2: { name: '稀有', mult: 1.45, colorHex: '#3b82f6' },
  3: { name: '史诗', mult: 2.1, colorHex: '#a855f7' },
  4: { name: '传说', mult: 3.0, colorHex: '#f59e0b' },
  5: { name: '神话', mult: 4.35, colorHex: '#ef4444' },
};

// ============================================================================
// 9 宫格视觉化秘术天赋石板 (零文字墙，图标+等级+数值胶囊)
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
    name: '新星充能',
    icon: '❄️',
    maxLevel: 10,
    perLevelLabel: (lv) => `+${lv * 6}% 能量`,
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

// 累计星数里程碑宝箱之路 (最高支持 600 星)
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
  { starsRequired: 50, rewardGems: 320, rewardCrystals: 18, guaranteedGearTier: 3 },
  { starsRequired: 80, rewardGems: 420, rewardCrystals: 25, guaranteedGearTier: 4 },
  { starsRequired: 120, rewardGems: 550, rewardCrystals: 35, guaranteedGearTier: 4 },
  { starsRequired: 180, rewardGems: 700, rewardCrystals: 50, guaranteedGearTier: 4 },
  { starsRequired: 260, rewardGems: 900, rewardCrystals: 70, guaranteedGearTier: 5 },
  { starsRequired: 360, rewardGems: 1200, rewardCrystals: 95, guaranteedGearTier: 5 },
  { starsRequired: 480, rewardGems: 1500, rewardCrystals: 130, guaranteedGearTier: 5 },
  { starsRequired: 600, rewardGems: 2000, rewardCrystals: 180, guaranteedGearTier: 5 },
];

const BASE_NAKED_HERO_ATK = 60;
const BASE_NAKED_HERO_HP = 620;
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
  const relicMult = item.relicId ? 1.25 : 1.0;
  return Math.round(meta.baseStat * tierMeta.mult * levelMult * relicMult);
}

export function computeHeroTotalStats(save: PersistentSave): { atk: number; maxHp: number } {
  let atk = BASE_NAKED_HERO_ATK + (save.talents?.might ?? 0) * 14;
  let maxHp = BASE_NAKED_HERO_HP + (save.talents?.vitality ?? 0) * 130;
  let bonusAtkPct = 0;
  let bonusHpPct = 0;

  for (const slot of GEAR_SLOTS) {
    const piece = save.equipped[slot];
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

  // 出战秘术法师角色等级与升星属性加成（初始星辉学徒 Lv.1 / ★1 为 +0/+0，100%保护 100/1000 新手基准）
  const activeMageId = save.activeMageId ?? 'arcane_apprentice';
  const mageState = save.mages?.[activeMageId];
  if (mageState) {
    const mageBonus = computeMageBonusStats(mageState);
    atk += mageBonus.atk;
    maxHp += mageBonus.hp;
  }

  // 6件套装备套装 2件共鸣面板加成
  const setCounts = computeEquippedSetCounts(save.equipped);
  if (setCounts.inferno_core >= 2) {
    bonusAtkPct += 0.08;
  }
  if (setCounts.frost_soul >= 2) {
    bonusHpPct += 0.1;
  }

  if (bonusAtkPct > 0) {
    atk = Math.round(atk * (1 + bonusAtkPct));
  }
  if (bonusHpPct > 0) {
    maxHp = Math.round(maxHp * (1 + bonusHpPct));
  }

  // 随身出战魔宠被动加成（Lv.1 冰晶幼龙保持 1.0x 基准；显式 null 时为 1.0x）
  if (save.activePetId !== null) {
    const activePet = save.activePetId ?? 'ice_dragon';
    const petLv = Math.max(1, save.unlockedPets?.[activePet] ?? 1);
    const petLevelScale = 1 + (petLv - 1) * 0.05;

    if (activePet === 'flame_fox') {
      atk = Math.round(atk * (1.14 * petLevelScale));
      maxHp = Math.round(maxHp * petLevelScale);
    } else if (activePet === 'gold_slime') {
      atk = Math.round(atk * petLevelScale);
      maxHp = Math.round(maxHp * (1.08 * petLevelScale));
    } else {
      atk = Math.round(atk * petLevelScale);
      maxHp = Math.round(maxHp * petLevelScale);
    }
  }

  return { atk, maxHp };
}

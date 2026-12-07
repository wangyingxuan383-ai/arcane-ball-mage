import { REALM_CONFIGS } from './catalog';
import type { BoardPropKind, EliteAffixId, MonsterKind } from './contracts';

// ============================================================================
// 《秘术弹珠法师》手工精制关卡阵型与十界里程碑波次蓝图
// 覆盖：第1章全部10波瞄准实战谜题 + 第1..10界首探(S1 W1/W5)、守关(S5 W10/W20)、终章(S10 W12/W25)
// ============================================================================

export interface HandcraftedMonsterSpec {
  kind: MonsterKind;
  col: number;
  row: number;
  gridW?: 1 | 2;
  gridH?: 1 | 2;
  isBoss?: boolean;
  isMiniBoss?: boolean;
  isElite?: boolean;
  affixes?: EliteAffixId[];
  customName?: string;
  actionCd?: number;
}

export interface HandcraftedPropSpec {
  kind: BoardPropKind;
  col: number;
  row: number;
  turnsLeft?: number;
  pairKey?: string;
}

export interface HandcraftedWaveBlueprint {
  monsters: HandcraftedMonsterSpec[];
  props: HandcraftedPropSpec[];
  hintText?: string;
  clearExistingProps?: boolean;
}

interface RealmTacticalTheme {
  realmId: number;
  signatureMonster: MonsterKind;
  signatureProp: BoardPropKind;
  vanguardSupport: MonsterKind;
  backlineSupport: MonsterKind;
  introHintW1?: string;
  introHintW5?: string;
  finaleHint: string;
  buildDebutWave1?: () => HandcraftedWaveBlueprint;
  buildDebutWave5?: () => HandcraftedWaveBlueprint;
  buildMidBossProps: () => HandcraftedPropSpec[];
  buildGrandBossProps: (pairKey: string) => HandcraftedPropSpec[];
}

function buildChapter1TutorialWave(
  wave: number,
  bossKind: MonsterKind,
  bossName: string,
): HandcraftedWaveBlueprint | null {
  switch (wave) {
    case 1:
      // 漏斗聚怪阵：两侧留出空列，射入漏斗后方可打出密集连击
      return {
        monsters: [
          { kind: 'archer', col: 3, row: 0, actionCd: 2 },
          { kind: 'slime', col: 1, row: 1 },
          { kind: 'slime', col: 2, row: 1 },
          { kind: 'slime', col: 3, row: 1 },
          { kind: 'slime', col: 4, row: 1 },
          { kind: 'slime', col: 2, row: 2 },
          { kind: 'slime', col: 3, row: 2 },
        ],
        props: [],
        hintText: '拖拽虚线瞄准两侧缺口，将弹珠送入怪群后方连续弹射',
      };

    case 2:
      // 双火蝠殉爆阵：点爆簇拥在史莱姆群中的火蝠触发连锁爆炸
      return {
        monsters: [
          { kind: 'fire_bat', col: 2, row: 1 },
          { kind: 'fire_bat', col: 4, row: 2 },
          { kind: 'slime', col: 1, row: 1 },
          { kind: 'slime', col: 3, row: 1 },
          { kind: 'slime', col: 2, row: 2 },
          { kind: 'slime', col: 3, row: 2 },
        ],
        props: [],
        hintText: '优先点爆怪群中的抱弹火蝠，触发3×3亡语连环爆破',
      };

    case 3:
      // 技巧检定 1：正面石柱封路 + 黑铁狱卒（墙反弹珠 180% 伤害）+ 双射手 + 双火蝠
      return {
        monsters: [
          { kind: 'archer', col: 1, row: 1, actionCd: 1 },
          { kind: 'archer', col: 4, row: 1, actionCd: 1 },
          { kind: 'fire_bat', col: 2, row: 1 },
          { kind: 'fire_bat', col: 3, row: 1 },
          { kind: 'jailer_warden', col: 2, row: 2 },
          { kind: 'jailer_warden', col: 3, row: 2 },
        ],
        props: [
          { kind: 'stone_pillar', col: 2, row: 3, turnsLeft: 6 },
          { kind: 'stone_pillar', col: 3, row: 3, turnsLeft: 6 },
          { kind: 'stone_pillar', col: 2, row: 4, turnsLeft: 6 },
        ],
        clearExistingProps: true,
        hintText: '正面被石柱阻挡，拖向左右墙壁借反弹绕后攻击',
      };

    case 4:
      // 折射棱镜与黑铁狱卒协同阵
      return {
        monsters: [
          { kind: 'jailer_warden', col: 1, row: 2 },
          { kind: 'jailer_warden', col: 4, row: 2 },
          { kind: 'slime', col: 2, row: 2 },
          { kind: 'slime', col: 3, row: 2 },
          { kind: 'archer', col: 2, row: 1, actionCd: 2 },
          { kind: 'archer', col: 4, row: 1, actionCd: 1 },
        ],
        props: [{ kind: 'prism_bumper', col: 1, row: 4, turnsLeft: 5 }],
        clearExistingProps: true,
        hintText: '撞击左下折射棱镜提升弹珠伤害，斜向切入敌阵侧翼',
      };

    case 5:
      // 技巧检定 2：四面重盾封锁中路 + 后排萨满治疗，唯有瞄准 col 0 / col 5 直冲顶壁绕后背刺
      return {
        monsters: [
          { kind: 'orc_shield', col: 1, row: 3 },
          { kind: 'orc_shield', col: 2, row: 3 },
          { kind: 'orc_shield', col: 3, row: 3 },
          { kind: 'orc_shield', col: 4, row: 3 },
          { kind: 'shaman', col: 2, row: 1, actionCd: 1 },
          { kind: 'archer', col: 3, row: 1, actionCd: 1 },
        ],
        props: [],
        clearExistingProps: true,
        hintText: '持盾兽人正面减伤70%，瞄准两侧空列打向顶壁绕后破盾',
      };

    case 6:
      // 倍增门与贪婪宝箱怪限时追击阵
      return {
        monsters: [
          { kind: 'jailer_warden', col: 1, row: 2 },
          { kind: 'orc_shield', col: 3, row: 2 },
          { kind: 'fire_bat', col: 2, row: 1 },
          { kind: 'slime', col: 2, row: 2 },
          { kind: 'slime', col: 5, row: 2 },
          { kind: 'archer', col: 0, row: 1, actionCd: 2 },
          { kind: 'mimic_chest', col: 4, row: 0 },
        ],
        props: [{ kind: 'clone_gate', col: 4, row: 4, turnsLeft: 5 }],
        clearExistingProps: true,
        hintText: '穿过右侧秘术倍增门复制弹幕，限时截杀后排宝箱怪',
      };

    case 7:
      // 重甲石化与寒霜干扰复合阵
      return {
        monsters: [
          { kind: 'orc_shield', col: 1, row: 2 },
          { kind: 'orc_shield', col: 4, row: 2 },
          { kind: 'gargoyle', col: 2, row: 2 },
          { kind: 'gargoyle', col: 3, row: 2 },
          { kind: 'frost_witch', col: 4, row: 0, actionCd: 2 },
          { kind: 'fire_bat', col: 2, row: 1 },
        ],
        props: [{ kind: 'spike_grate', col: 2, row: 4, turnsLeft: 5 }],
        clearExistingProps: true,
      };

    case 8:
      // 技巧检定 3：双炸药桶密集怪群连环爆破
      return {
        monsters: [
          { kind: 'orc_shield', col: 1, row: 2 },
          { kind: 'orc_shield', col: 3, row: 2 },
          { kind: 'archer', col: 2, row: 1, actionCd: 1 },
          { kind: 'archer', col: 4, row: 1, actionCd: 1 },
          { kind: 'shaman', col: 3, row: 1, actionCd: 2 },
          { kind: 'slime', col: 1, row: 3 },
          { kind: 'slime', col: 5, row: 2 },
        ],
        props: [
          { kind: 'powder_keg', col: 2, row: 2, turnsLeft: 6 },
          { kind: 'powder_keg', col: 4, row: 2, turnsLeft: 6 },
        ],
        clearExistingProps: true,
        hintText: '瞄准怪群中的炼金炸药桶，一击引爆全场',
      };

    case 9:
      // 首领决战前补给波次：圣泉水晶回血叠盾蓄大招
      return {
        monsters: [
          { kind: 'fire_bat', col: 2, row: 1 },
          { kind: 'slime', col: 1, row: 1 },
          { kind: 'slime', col: 3, row: 1 },
          { kind: 'slime', col: 1, row: 2 },
          { kind: 'slime', col: 2, row: 2 },
        ],
        props: [{ kind: 'heal_crystal', col: 3, row: 3, turnsLeft: 5 }],
        clearExistingProps: true,
        hintText: '撞击圣泉水晶恢复生命与护盾，蓄满奥义迎战首领',
      };

    case 10:
      // 毕业首领战：空间虫洞直通牛头督军头顶，背刺打碎星辰韧性条
      return {
        monsters: [
          {
            kind: bossKind || 'boss_minotaur',
            col: 2,
            row: 1,
            gridW: 2,
            gridH: 2,
            isBoss: true,
            customName: bossName || '熔火牛头督军',
            actionCd: 2,
          },
          { kind: 'orc_shield', col: 1, row: 2 },
          { kind: 'orc_shield', col: 4, row: 2 },
          { kind: 'archer', col: 5, row: 1, actionCd: 2 },
        ],
        props: [
          { kind: 'portal_in', col: 0, row: 4, turnsLeft: 6, pairKey: 'ch1_boss_portal' },
          { kind: 'portal_out', col: 3, row: 0, turnsLeft: 6, pairKey: 'ch1_boss_portal' },
        ],
        clearExistingProps: true,
        hintText: '射入左侧虫洞瞬移至首领背后，击碎黄色韧性条打断重击',
      };

    default:
      return null;
  }
}

const REALM_TACTICAL_THEMES: Record<number, RealmTacticalTheme> = {
  1: {
    realmId: 1,
    signatureMonster: 'jailer_warden',
    signatureProp: 'spike_grate',
    vanguardSupport: 'orc_shield',
    backlineSupport: 'archer',
    finaleHint: '借虫洞与石墙反弹夹击深牢首领，配合地刺铁栅速破韧性',
    buildMidBossProps: () => [
      { kind: 'spike_grate', col: 2, row: 3, turnsLeft: 6 },
      { kind: 'spike_grate', col: 3, row: 3, turnsLeft: 6 },
      { kind: 'prism_bumper', col: 0, row: 4, turnsLeft: 5 },
    ],
    buildGrandBossProps: (pairKey) => [
      { kind: 'spike_grate', col: 2, row: 3, turnsLeft: 6 },
      { kind: 'spike_grate', col: 3, row: 3, turnsLeft: 6 },
      { kind: 'portal_in', col: 0, row: 4, turnsLeft: 6, pairKey },
      { kind: 'portal_out', col: 3, row: 0, turnsLeft: 6, pairKey },
    ],
  },

  2: {
    realmId: 2,
    signatureMonster: 'frost_revenant',
    signatureProp: 'ice_wall',
    vanguardSupport: 'gargoyle',
    backlineSupport: 'frost_witch',
    introHintW1: '撞击极寒冰墙可赋予弹珠寒冰附魔，火球与融化双倍克制寒骨亡魂',
    introHintW5: '借两侧极寒冰墙折射切入后排，引爆炸药桶破除寒骨亡魂霜甲',
    finaleHint: '撞击极寒冰墙附魔弹幕，触发融化与超导瓦解古墓龙皇韧性',
    buildDebutWave1: () => ({
      monsters: [
        { kind: 'frost_revenant', col: 2, row: 2 },
        { kind: 'frost_revenant', col: 3, row: 2 },
        { kind: 'slime', col: 1, row: 1 },
        { kind: 'slime', col: 4, row: 1 },
        { kind: 'frost_witch', col: 2, row: 0, actionCd: 2 },
      ],
      props: [
        { kind: 'ice_wall', col: 1, row: 4, turnsLeft: 6 },
        { kind: 'ice_wall', col: 4, row: 4, turnsLeft: 6 },
      ],
      clearExistingProps: true,
      hintText: '撞击极寒冰墙可赋予弹珠寒冰附魔，火球与融化双倍克制寒骨亡魂',
    }),
    buildDebutWave5: () => ({
      monsters: [
        { kind: 'frost_revenant', col: 1, row: 2, isElite: true, affixes: ['aegis_shield'] },
        { kind: 'frost_revenant', col: 4, row: 2 },
        { kind: 'gargoyle', col: 2, row: 2 },
        { kind: 'fire_bat', col: 3, row: 1 },
        { kind: 'frost_witch', col: 1, row: 0, actionCd: 1 },
        { kind: 'archer', col: 4, row: 0, actionCd: 2 },
      ],
      props: [
        { kind: 'ice_wall', col: 0, row: 3, turnsLeft: 6 },
        { kind: 'ice_wall', col: 5, row: 3, turnsLeft: 6 },
        { kind: 'powder_keg', col: 3, row: 2, turnsLeft: 6 },
      ],
      clearExistingProps: true,
      hintText: '借两侧极寒冰墙折射切入后排，引爆炸药桶破除寒骨亡魂霜甲',
    }),
    buildMidBossProps: () => [
      { kind: 'ice_wall', col: 0, row: 4, turnsLeft: 6 },
      { kind: 'ice_wall', col: 5, row: 4, turnsLeft: 6 },
      { kind: 'powder_keg', col: 4, row: 3, turnsLeft: 6 },
    ],
    buildGrandBossProps: () => [
      { kind: 'ice_wall', col: 1, row: 4, turnsLeft: 6 },
      { kind: 'ice_wall', col: 4, row: 4, turnsLeft: 6 },
      { kind: 'powder_keg', col: 0, row: 2, turnsLeft: 6 },
      { kind: 'heal_crystal', col: 5, row: 3, turnsLeft: 6 },
    ],
  },

  3: {
    realmId: 3,
    signatureMonster: 'magma_beetle',
    signatureProp: 'lava_vent',
    vanguardSupport: 'fire_bat',
    backlineSupport: 'archer',
    introHintW1: '穿过熔岩喷口赋予弹珠烈焰溅射，击杀熔核爆甲虫灼烧邻怪',
    introHintW5: '小心半血狂暴的熔核爆甲虫，借熔岩喷口与炸药桶连环清灭',
    finaleHint: '贯穿双熔岩喷口点燃全弹幕，引爆炼狱熔炉重创牛魔王',
    buildDebutWave1: () => ({
      monsters: [
        { kind: 'magma_beetle', col: 2, row: 2 },
        { kind: 'magma_beetle', col: 3, row: 2 },
        { kind: 'fire_bat', col: 1, row: 1 },
        { kind: 'slime', col: 4, row: 1 },
        { kind: 'archer', col: 3, row: 0, actionCd: 2 },
      ],
      props: [
        { kind: 'lava_vent', col: 2, row: 4, turnsLeft: 6 },
        { kind: 'lava_vent', col: 3, row: 4, turnsLeft: 6 },
      ],
      clearExistingProps: true,
      hintText: '穿过熔岩喷口赋予弹珠烈焰溅射，击杀熔核爆甲虫灼烧邻怪',
    }),
    buildDebutWave5: () => ({
      monsters: [
        { kind: 'magma_beetle', col: 1, row: 2, isElite: true, affixes: ['berserk'] },
        { kind: 'magma_beetle', col: 4, row: 2 },
        { kind: 'orc_shield', col: 2, row: 2 },
        { kind: 'fire_bat', col: 2, row: 1 },
        { kind: 'fire_bat', col: 4, row: 1 },
        { kind: 'shaman', col: 3, row: 0, actionCd: 2 },
      ],
      props: [
        { kind: 'lava_vent', col: 1, row: 4, turnsLeft: 6 },
        { kind: 'lava_vent', col: 4, row: 4, turnsLeft: 6 },
        { kind: 'powder_keg', col: 3, row: 2, turnsLeft: 6 },
      ],
      clearExistingProps: true,
      hintText: '小心半血狂暴的熔核爆甲虫，借熔岩喷口与炸药桶连环清灭',
    }),
    buildMidBossProps: () => [
      { kind: 'lava_vent', col: 2, row: 4, turnsLeft: 6 },
      { kind: 'lava_vent', col: 3, row: 4, turnsLeft: 6 },
      { kind: 'powder_keg', col: 0, row: 2, turnsLeft: 6 },
    ],
    buildGrandBossProps: () => [
      { kind: 'lava_vent', col: 1, row: 4, turnsLeft: 6 },
      { kind: 'lava_vent', col: 4, row: 4, turnsLeft: 6 },
      { kind: 'powder_keg', col: 0, row: 2, turnsLeft: 6 },
      { kind: 'powder_keg', col: 5, row: 2, turnsLeft: 6 },
    ],
  },

  4: {
    realmId: 4,
    signatureMonster: 'thorn_treant',
    signatureProp: 'vine_snare',
    vanguardSupport: 'orc_shield',
    backlineSupport: 'shaman',
    introHintW1: '穿过缠绕藤网定身周围魔物，用火焰灼烧断绝古藤树精自愈',
    introHintW5: '优先斩首后排萨满，激活双藤网锁住古藤树精推进',
    finaleHint: '射穿缠绕藤网禁足护卫，点燃灼烧瓦解森罗古龙皇防线',
    buildDebutWave1: () => ({
      monsters: [
        { kind: 'thorn_treant', col: 1, row: 2 },
        { kind: 'thorn_treant', col: 4, row: 2 },
        { kind: 'slime', col: 2, row: 1 },
        { kind: 'slime', col: 3, row: 1 },
        { kind: 'shaman', col: 2, row: 0, actionCd: 2 },
      ],
      props: [
        { kind: 'vine_snare', col: 1, row: 3, turnsLeft: 6 },
        { kind: 'vine_snare', col: 4, row: 3, turnsLeft: 6 },
      ],
      clearExistingProps: true,
      hintText: '穿过缠绕藤网定身周围魔物，用火焰灼烧断绝古藤树精自愈',
    }),
    buildDebutWave5: () => ({
      monsters: [
        { kind: 'thorn_treant', col: 2, row: 2, isElite: true, affixes: ['vampiric'] },
        { kind: 'thorn_treant', col: 4, row: 2 },
        { kind: 'orc_shield', col: 1, row: 2 },
        { kind: 'shaman', col: 3, row: 0, actionCd: 1 },
        { kind: 'archer', col: 0, row: 1, actionCd: 2 },
        { kind: 'fire_bat', col: 3, row: 1 },
      ],
      props: [
        { kind: 'vine_snare', col: 2, row: 3, turnsLeft: 6 },
        { kind: 'vine_snare', col: 4, row: 3, turnsLeft: 6 },
        { kind: 'prism_bumper', col: 5, row: 4, turnsLeft: 5 },
      ],
      clearExistingProps: true,
      hintText: '优先点爆火蝠挂上灼烧禁疗，激活藤网锁住古藤树精',
    }),
    buildMidBossProps: () => [
      { kind: 'vine_snare', col: 1, row: 3, turnsLeft: 6 },
      { kind: 'vine_snare', col: 4, row: 3, turnsLeft: 6 },
      { kind: 'heal_crystal', col: 3, row: 4, turnsLeft: 5 },
    ],
    buildGrandBossProps: (pairKey) => [
      { kind: 'vine_snare', col: 1, row: 3, turnsLeft: 6 },
      { kind: 'vine_snare', col: 4, row: 3, turnsLeft: 6 },
      { kind: 'portal_in', col: 5, row: 4, turnsLeft: 6, pairKey },
      { kind: 'portal_out', col: 2, row: 0, turnsLeft: 6, pairKey },
    ],
  },

  5: {
    realmId: 5,
    signatureMonster: 'blood_cultist',
    signatureProp: 'blood_altar',
    vanguardSupport: 'void_assassin',
    backlineSupport: 'necromancer',
    introHintW1: '撞击猩红祭坛远程斩杀最低血魔物并回血，优先清除猩红祭司',
    introHintW5: '借双猩红祭坛隔空收割后排猩红祭司，断绝敌阵汲血续航',
    finaleHint: '敲击猩红祭坛清剿巫妖护法，集中火力击碎永夜断罪巫妖王韧性',
    buildDebutWave1: () => ({
      monsters: [
        { kind: 'blood_cultist', col: 1, row: 1, actionCd: 2 },
        { kind: 'blood_cultist', col: 4, row: 1, actionCd: 1 },
        { kind: 'orc_shield', col: 2, row: 2 },
        { kind: 'slime', col: 3, row: 2 },
        { kind: 'void_assassin', col: 0, row: 2 },
      ],
      props: [
        { kind: 'blood_altar', col: 1, row: 4, turnsLeft: 6 },
        { kind: 'blood_altar', col: 4, row: 4, turnsLeft: 6 },
      ],
      clearExistingProps: true,
      hintText: '撞击猩红祭坛远程斩杀最低血魔物并回血，优先清除猩红祭司',
    }),
    buildDebutWave5: () => ({
      monsters: [
        { kind: 'blood_cultist', col: 1, row: 0, isElite: true, affixes: ['vampiric'], actionCd: 1 },
        { kind: 'blood_cultist', col: 4, row: 0, actionCd: 2 },
        { kind: 'necromancer', col: 2, row: 0, actionCd: 2 },
        { kind: 'orc_shield', col: 1, row: 2 },
        { kind: 'orc_shield', col: 4, row: 2 },
        { kind: 'gargoyle', col: 3, row: 2 },
      ],
      props: [
        { kind: 'blood_altar', col: 2, row: 4, turnsLeft: 6 },
        { kind: 'clone_gate', col: 5, row: 3, turnsLeft: 5 },
      ],
      clearExistingProps: true,
      hintText: '穿倍增门绕后并敲击猩红祭坛，速杀后排祭司与死灵师',
    }),
    buildMidBossProps: () => [
      { kind: 'blood_altar', col: 1, row: 4, turnsLeft: 6 },
      { kind: 'blood_altar', col: 4, row: 4, turnsLeft: 6 },
    ],
    buildGrandBossProps: (pairKey) => [
      { kind: 'blood_altar', col: 1, row: 4, turnsLeft: 6 },
      { kind: 'blood_altar', col: 4, row: 4, turnsLeft: 6 },
      { kind: 'portal_in', col: 0, row: 4, turnsLeft: 6, pairKey },
      { kind: 'portal_out', col: 3, row: 0, turnsLeft: 6, pairKey },
    ],
  },

  6: {
    realmId: 6,
    signatureMonster: 'astral_sentinel',
    signatureProp: 'star_mirror',
    vanguardSupport: 'gargoyle',
    backlineSupport: 'frost_witch',
    introHintW1: '撞击分光星镜激射整排星辉光束，以激光克制星辉棱卫相位护甲',
    introHintW5: '瞄准两侧分光星镜横扫敌阵，高频光束贯穿星辉棱卫',
    finaleHint: '撞击左右分光星镜轰出横排星光，连击贯穿星界泰坦造物主',
    buildDebutWave1: () => ({
      monsters: [
        { kind: 'astral_sentinel', col: 1, row: 2 },
        { kind: 'astral_sentinel', col: 4, row: 2 },
        { kind: 'slime', col: 2, row: 2 },
        { kind: 'archer', col: 3, row: 1, actionCd: 2 },
        { kind: 'frost_witch', col: 2, row: 0, actionCd: 2 },
      ],
      props: [
        { kind: 'star_mirror', col: 0, row: 2, turnsLeft: 6 },
        { kind: 'star_mirror', col: 5, row: 1, turnsLeft: 6 },
      ],
      clearExistingProps: true,
      hintText: '撞击分光星镜激射整排星辉光束，以激光克制星辉棱卫相位护甲',
    }),
    buildDebutWave5: () => ({
      monsters: [
        { kind: 'astral_sentinel', col: 2, row: 2, isElite: true, affixes: ['aegis_shield'] },
        { kind: 'astral_sentinel', col: 3, row: 2 },
        { kind: 'gargoyle', col: 1, row: 2 },
        { kind: 'void_assassin', col: 4, row: 1 },
        { kind: 'frost_witch', col: 1, row: 0, actionCd: 1 },
        { kind: 'shaman', col: 4, row: 0, actionCd: 2 },
      ],
      props: [
        { kind: 'star_mirror', col: 0, row: 2, turnsLeft: 6 },
        { kind: 'star_mirror', col: 5, row: 2, turnsLeft: 6 },
        { kind: 'clone_gate', col: 2, row: 4, turnsLeft: 5 },
      ],
      clearExistingProps: true,
      hintText: '穿过倍增门撞击两侧分光星镜，用交叉星辉光束扫平棱卫阵线',
    }),
    buildMidBossProps: () => [
      { kind: 'star_mirror', col: 0, row: 2, turnsLeft: 6 },
      { kind: 'star_mirror', col: 5, row: 2, turnsLeft: 6 },
      { kind: 'prism_bumper', col: 2, row: 4, turnsLeft: 5 },
    ],
    buildGrandBossProps: () => [
      { kind: 'star_mirror', col: 0, row: 2, turnsLeft: 6 },
      { kind: 'star_mirror', col: 5, row: 2, turnsLeft: 6 },
      { kind: 'clone_gate', col: 2, row: 4, turnsLeft: 6 },
      { kind: 'clone_gate', col: 3, row: 4, turnsLeft: 6 },
    ],
  },

  7: {
    realmId: 7,
    signatureMonster: 'tide_siren',
    signatureProp: 'tide_geyser',
    vanguardSupport: 'orc_shield',
    backlineSupport: 'frost_witch',
    introHintW1: '撞击潮汐水柱掀起水浪冲退同列魔物，闪电链与超导瞬破海妖水盾',
    introHintW5: '利用潮汐水柱推退前排重盾，集中雷光击杀深渊海妖',
    finaleHint: '撞击潮汐水柱阻截两翼护卫，以雷霆超导贯穿沧溟古龙皇',
    buildDebutWave1: () => ({
      monsters: [
        { kind: 'tide_siren', col: 2, row: 1, actionCd: 2 },
        { kind: 'tide_siren', col: 4, row: 1, actionCd: 2 },
        { kind: 'orc_shield', col: 1, row: 2 },
        { kind: 'slime', col: 3, row: 2 },
        { kind: 'archer', col: 5, row: 0, actionCd: 2 },
      ],
      props: [
        { kind: 'tide_geyser', col: 1, row: 4, turnsLeft: 6 },
        { kind: 'tide_geyser', col: 3, row: 4, turnsLeft: 6 },
      ],
      clearExistingProps: true,
      hintText: '撞击潮汐水柱掀起水浪冲退同列魔物，闪电链与超导瞬破海妖水盾',
    }),
    buildDebutWave5: () => ({
      monsters: [
        { kind: 'tide_siren', col: 2, row: 0, isElite: true, affixes: ['aegis_shield'], actionCd: 1 },
        { kind: 'tide_siren', col: 4, row: 1, actionCd: 2 },
        { kind: 'orc_shield', col: 1, row: 2 },
        { kind: 'gargoyle', col: 3, row: 2 },
        { kind: 'frost_witch', col: 0, row: 1, actionCd: 1 },
        { kind: 'shaman', col: 5, row: 0, actionCd: 2 },
      ],
      props: [
        { kind: 'tide_geyser', col: 1, row: 4, turnsLeft: 6 },
        { kind: 'tide_geyser', col: 3, row: 4, turnsLeft: 6 },
        { kind: 'heal_crystal', col: 4, row: 4, turnsLeft: 5 },
      ],
      clearExistingProps: true,
      hintText: '撞击潮汐水柱击退前排重甲，优先斩断深渊海妖水盾链',
    }),
    buildMidBossProps: () => [
      { kind: 'tide_geyser', col: 1, row: 4, turnsLeft: 6 },
      { kind: 'tide_geyser', col: 4, row: 4, turnsLeft: 6 },
      { kind: 'prism_bumper', col: 2, row: 4, turnsLeft: 5 },
    ],
    buildGrandBossProps: (pairKey) => [
      { kind: 'tide_geyser', col: 1, row: 4, turnsLeft: 6 },
      { kind: 'tide_geyser', col: 4, row: 4, turnsLeft: 6 },
      { kind: 'portal_in', col: 0, row: 4, turnsLeft: 6, pairKey },
      { kind: 'portal_out', col: 3, row: 0, turnsLeft: 6, pairKey },
    ],
  },

  8: {
    realmId: 8,
    signatureMonster: 'sand_scarab',
    signatureProp: 'sand_vortex',
    vanguardSupport: 'orc_shield',
    backlineSupport: 'necromancer',
    introHintW1: '穿过流沙漩涡聚拢黄金圣甲虫，接范围爆破一击清灭分裂幼虫',
    introHintW5: '借流沙漩涡把虫群吸向炸药桶，连同宝箱怪一并引爆收割',
    finaleHint: '借流沙漩涡聚拢王陵禁卫，集中火力击穿太阳神法老韧性条',
    buildDebutWave1: () => ({
      monsters: [
        { kind: 'sand_scarab', col: 1, row: 2 },
        { kind: 'sand_scarab', col: 2, row: 2 },
        { kind: 'sand_scarab', col: 4, row: 2 },
        { kind: 'fire_bat', col: 3, row: 1 },
        { kind: 'archer', col: 2, row: 0, actionCd: 2 },
      ],
      props: [
        { kind: 'sand_vortex', col: 2, row: 3, turnsLeft: 6 },
        { kind: 'sand_vortex', col: 3, row: 3, turnsLeft: 6 },
      ],
      clearExistingProps: true,
      hintText: '穿过流沙漩涡聚拢黄金圣甲虫，接范围爆破一击清灭分裂幼虫',
    }),
    buildDebutWave5: () => ({
      monsters: [
        { kind: 'sand_scarab', col: 1, row: 2, isElite: true, affixes: ['split_brood'] },
        { kind: 'sand_scarab', col: 4, row: 2 },
        { kind: 'sand_scarab', col: 5, row: 1 },
        { kind: 'orc_shield', col: 2, row: 2 },
        { kind: 'necromancer', col: 1, row: 0, actionCd: 1 },
        { kind: 'mimic_chest', col: 4, row: 0 },
      ],
      props: [
        { kind: 'sand_vortex', col: 2, row: 3, turnsLeft: 6 },
        { kind: 'powder_keg', col: 3, row: 2, turnsLeft: 6 },
      ],
      clearExistingProps: true,
      hintText: '借流沙漩涡把圣甲虫吸向炸药桶，连环爆破同时追击宝箱怪',
    }),
    buildMidBossProps: () => [
      { kind: 'sand_vortex', col: 1, row: 3, turnsLeft: 6 },
      { kind: 'sand_vortex', col: 4, row: 3, turnsLeft: 6 },
      { kind: 'powder_keg', col: 0, row: 2, turnsLeft: 6 },
    ],
    buildGrandBossProps: (pairKey) => [
      { kind: 'sand_vortex', col: 1, row: 3, turnsLeft: 6 },
      { kind: 'sand_vortex', col: 4, row: 3, turnsLeft: 6 },
      { kind: 'portal_in', col: 5, row: 4, turnsLeft: 6, pairKey },
      { kind: 'portal_out', col: 2, row: 0, turnsLeft: 6, pairKey },
    ],
  },

  9: {
    realmId: 9,
    signatureMonster: 'clockwork_automaton',
    signatureProp: 'tesla_coil',
    vanguardSupport: 'gargoyle',
    backlineSupport: 'archer',
    introHintW1: '撞击超导磁暴塔劈下双链闪电，冰冻发条磁暴偶可诱发过载电爆',
    introHintW5: '借双磁暴塔与倍增门高频引雷，触发磁暴偶连环短路电爆',
    finaleHint: '撞击两侧超导磁暴塔倾泻雷暴，超载破除永动雷霆机神王韧性',
    buildDebutWave1: () => ({
      monsters: [
        { kind: 'clockwork_automaton', col: 1, row: 2 },
        { kind: 'clockwork_automaton', col: 4, row: 2 },
        { kind: 'gargoyle', col: 2, row: 2 },
        { kind: 'archer', col: 3, row: 1, actionCd: 2 },
        { kind: 'frost_witch', col: 4, row: 0, actionCd: 2 },
      ],
      props: [
        { kind: 'tesla_coil', col: 1, row: 4, turnsLeft: 6 },
        { kind: 'tesla_coil', col: 4, row: 4, turnsLeft: 6 },
      ],
      clearExistingProps: true,
      hintText: '撞击超导磁暴塔劈下双链闪电，冰冻发条磁暴偶可诱发过载电爆',
    }),
    buildDebutWave5: () => ({
      monsters: [
        { kind: 'clockwork_automaton', col: 2, row: 2, isElite: true, affixes: ['aegis_shield'] },
        { kind: 'clockwork_automaton', col: 3, row: 2 },
        { kind: 'orc_shield', col: 0, row: 2 },
        { kind: 'orc_shield', col: 5, row: 2 },
        { kind: 'shaman', col: 2, row: 0, actionCd: 2 },
        { kind: 'archer', col: 4, row: 0, actionCd: 1 },
      ],
      props: [
        { kind: 'tesla_coil', col: 1, row: 3, turnsLeft: 6 },
        { kind: 'tesla_coil', col: 4, row: 3, turnsLeft: 6 },
        { kind: 'clone_gate', col: 2, row: 4, turnsLeft: 5 },
      ],
      clearExistingProps: true,
      hintText: '穿过倍增门连续撞击磁暴塔，以高频连锁落雷轰穿机偶防线',
    }),
    buildMidBossProps: () => [
      { kind: 'tesla_coil', col: 1, row: 3, turnsLeft: 6 },
      { kind: 'tesla_coil', col: 4, row: 3, turnsLeft: 6 },
      { kind: 'clone_gate', col: 2, row: 4, turnsLeft: 5 },
    ],
    buildGrandBossProps: () => [
      { kind: 'tesla_coil', col: 0, row: 3, turnsLeft: 6 },
      { kind: 'tesla_coil', col: 5, row: 3, turnsLeft: 6 },
      { kind: 'star_mirror', col: 0, row: 1, turnsLeft: 6 },
      { kind: 'clone_gate', col: 2, row: 4, turnsLeft: 6 },
    ],
  },

  10: {
    realmId: 10,
    signatureMonster: 'void_reaver',
    signatureProp: 'gravity_well',
    vanguardSupport: 'void_assassin',
    backlineSupport: 'blood_cultist',
    introHintW1: '穿过坍缩奇点井增伤28%并自动锁敌，范围爆炸克制虚空掠食者',
    introHintW5: '借双坍缩奇点井折返制导，优先压制精英虚空掠食者与后排术士',
    finaleHint: '穿坍缩奇点井与空间虫洞双路夹击，终结终焉虚空巫妖神',
    buildDebutWave1: () => ({
      monsters: [
        { kind: 'void_reaver', col: 1, row: 2 },
        { kind: 'void_reaver', col: 4, row: 2 },
        { kind: 'void_assassin', col: 2, row: 1 },
        { kind: 'blood_cultist', col: 3, row: 0, actionCd: 2 },
        { kind: 'gargoyle', col: 3, row: 2 },
      ],
      props: [
        { kind: 'gravity_well', col: 1, row: 4, turnsLeft: 6 },
        { kind: 'gravity_well', col: 4, row: 4, turnsLeft: 6 },
      ],
      clearExistingProps: true,
      hintText: '穿过坍缩奇点井增伤28%并自动锁敌，范围爆炸克制虚空掠食者',
    }),
    buildDebutWave5: () => ({
      monsters: [
        { kind: 'void_reaver', col: 2, row: 2, isElite: true, affixes: ['berserk', 'vampiric'] },
        { kind: 'void_reaver', col: 4, row: 2 },
        { kind: 'astral_sentinel', col: 1, row: 2 },
        { kind: 'blood_cultist', col: 0, row: 0, actionCd: 1 },
        { kind: 'frost_witch', col: 5, row: 0, actionCd: 2 },
        { kind: 'necromancer', col: 3, row: 0, actionCd: 2 },
      ],
      props: [
        { kind: 'gravity_well', col: 2, row: 4, turnsLeft: 6 },
        { kind: 'gravity_well', col: 3, row: 4, turnsLeft: 6 },
        { kind: 'clone_gate', col: 1, row: 3, turnsLeft: 5 },
      ],
      clearExistingProps: true,
      hintText: '穿过倍增门与双坍缩奇点井，制导齐射粉碎精英虚空掠食者',
    }),
    buildMidBossProps: () => [
      { kind: 'gravity_well', col: 1, row: 4, turnsLeft: 6 },
      { kind: 'gravity_well', col: 4, row: 4, turnsLeft: 6 },
      { kind: 'clone_gate', col: 2, row: 4, turnsLeft: 5 },
    ],
    buildGrandBossProps: (pairKey) => [
      { kind: 'gravity_well', col: 2, row: 4, turnsLeft: 6 },
      { kind: 'gravity_well', col: 3, row: 4, turnsLeft: 6 },
      { kind: 'portal_in', col: 0, row: 4, turnsLeft: 6, pairKey },
      { kind: 'portal_out', col: 3, row: 0, turnsLeft: 6, pairKey },
    ],
  },
};

function getRealmTheme(realmId: number): RealmTacticalTheme {
  const clamped = Math.max(1, Math.min(10, Math.floor(realmId || 1)));
  return REALM_TACTICAL_THEMES[clamped] ?? REALM_TACTICAL_THEMES[1]!;
}

function buildStage5OpeningWave1(realmId: number): HandcraftedWaveBlueprint {
  const theme = getRealmTheme(realmId);
  const realmName = REALM_CONFIGS[realmId - 1]?.name ?? '秘境';
  const sigIsBackline =
    theme.signatureMonster === 'blood_cultist' || theme.signatureMonster === 'tide_siren';
  const sigRow = sigIsBackline ? 0 : 2;
  const sigCd = sigIsBackline ? 2 : undefined;
  return {
    monsters: [
      { kind: theme.signatureMonster, col: 1, row: sigRow, actionCd: sigCd },
      { kind: theme.signatureMonster, col: 4, row: sigRow, actionCd: sigCd },
      { kind: theme.vanguardSupport, col: 2, row: 2 },
      { kind: 'slime', col: 3, row: 1 },
      { kind: theme.backlineSupport, col: 3, row: 0, actionCd: 2 },
    ],
    props: theme.buildMidBossProps(),
    clearExistingProps: true,
    hintText: `${realmName}守关试炼开启，善用秘境机关破解敌军先锋阵线`,
  };
}

function buildStage5MidBossWave6(
  realmId: number,
  bossKind: MonsterKind,
  bossName: string,
): HandcraftedWaveBlueprint {
  const theme = getRealmTheme(realmId);
  const realmName = REALM_CONFIGS[realmId - 1]?.name ?? '秘境';
  return {
    monsters: [
      {
        kind: bossKind,
        col: 2,
        row: 1,
        gridW: 2,
        gridH: 2,
        isMiniBoss: true,
        customName: `${bossName}·先锋`,
        actionCd: 2,
      },
      {
        kind: theme.signatureMonster,
        col: 1,
        row: 2,
        isElite: realmId >= 3,
        affixes: realmId >= 3 ? ['aegis_shield'] : undefined,
      },
      { kind: theme.signatureMonster, col: 4, row: 2 },
      { kind: theme.backlineSupport, col: 5, row: 0, actionCd: 1 },
    ],
    props: theme.buildMidBossProps(),
    clearExistingProps: true,
    hintText: `${realmName}守关先锋现身，善用场地专属机关集中削减首领韧性`,
  };
}

function buildStage5BossWave12(
  realmId: number,
  bossKind: MonsterKind,
  bossName: string,
): HandcraftedWaveBlueprint {
  const theme = getRealmTheme(realmId);
  return {
    monsters: [
      {
        kind: bossKind,
        col: 2,
        row: 1,
        gridW: 2,
        gridH: 2,
        isBoss: true,
        customName: bossName,
        actionCd: 2,
      },
      { kind: theme.signatureMonster, col: 1, row: 2, isElite: true, affixes: ['berserk'] },
      { kind: theme.vanguardSupport, col: 4, row: 2 },
      { kind: theme.backlineSupport, col: 0, row: 1, actionCd: 1 },
      { kind: 'shaman', col: 5, row: 0, actionCd: 2 },
    ],
    props: theme.buildMidBossProps(),
    clearExistingProps: true,
    hintText: '优先清除侧翼萨满与精英护卫，击碎首领星辰韧性条打断蓄力',
  };
}

function buildStage10OpeningWave1(realmId: number): HandcraftedWaveBlueprint {
  const theme = getRealmTheme(realmId);
  const realmName = REALM_CONFIGS[realmId - 1]?.name ?? '秘境';
  const sigIsBackline =
    theme.signatureMonster === 'blood_cultist' || theme.signatureMonster === 'tide_siren';
  const sigRow = sigIsBackline ? 0 : 2;
  const sigCd = sigIsBackline ? 2 : undefined;
  return {
    monsters: [
      {
        kind: theme.signatureMonster,
        col: 1,
        row: sigRow,
        isElite: true,
        affixes: ['berserk'],
        actionCd: sigCd,
      },
      { kind: theme.signatureMonster, col: 4, row: sigRow, actionCd: sigCd },
      { kind: theme.vanguardSupport, col: 2, row: 2 },
      { kind: 'fire_bat', col: 3, row: 1 },
      { kind: theme.backlineSupport, col: 5, row: 0, actionCd: 2 },
    ],
    props: theme.buildMidBossProps(),
    clearExistingProps: true,
    hintText: `${realmName}终章决战揭幕，击杀精英禁卫获取秘术遗物迎战秘境主宰`,
  };
}

function buildStage10EliteMiniBossWave8(
  realmId: number,
  bossKind: MonsterKind,
  bossName: string,
): HandcraftedWaveBlueprint {
  const theme = getRealmTheme(realmId);
  return {
    monsters: [
      {
        kind: bossKind,
        col: 2,
        row: 1,
        gridW: 2,
        gridH: 2,
        isMiniBoss: true,
        customName: `${bossName}·禁卫统领`,
        actionCd: 2,
      },
      {
        kind: theme.signatureMonster,
        col: 1,
        row: 2,
        isElite: true,
        affixes: realmId >= 5 ? ['aegis_shield', 'berserk'] : ['aegis_shield'],
      },
      { kind: theme.signatureMonster, col: 4, row: 2 },
      { kind: theme.backlineSupport, col: 0, row: 0, actionCd: 1 },
      { kind: 'shaman', col: 5, row: 0, actionCd: 2 },
    ],
    props: theme.buildMidBossProps(),
    clearExistingProps: true,
    hintText: '终章禁卫统领携精英护法压阵，借秘境机关绕后集火破韧',
  };
}

function buildStage10GrandBossWave15(
  chapterId: number,
  realmId: number,
  bossKind: MonsterKind,
  bossName: string,
): HandcraftedWaveBlueprint {
  const theme = getRealmTheme(realmId);
  const pairKey = `r${realmId}_ch${chapterId}_finale_portal`;
  return {
    monsters: [
      {
        kind: bossKind,
        col: 2,
        row: 1,
        gridW: 2,
        gridH: 2,
        isBoss: true,
        customName: bossName,
        actionCd: 2,
      },
      {
        kind: theme.signatureMonster,
        col: 1,
        row: 2,
        isElite: true,
        affixes: realmId >= 6 ? ['aegis_shield', 'vampiric'] : ['berserk'],
      },
      {
        kind: theme.signatureMonster,
        col: 4,
        row: 2,
        isElite: realmId >= 8,
        affixes: realmId >= 8 ? ['berserk'] : undefined,
      },
      { kind: theme.backlineSupport, col: 5, row: 1, actionCd: 1 },
      { kind: 'shaman', col: 0, row: 0, actionCd: 2 },
    ],
    props: theme.buildGrandBossProps(pairKey),
    clearExistingProps: true,
    hintText: theme.finaleHint,
  };
}

export function getHandcraftedWaveBlueprint(
  chapterId: number,
  stageIndexInRealm: number,
  realmId: number,
  wave: number,
  maxWaves: number,
  bossKind: MonsterKind,
  bossName: string,
): HandcraftedWaveBlueprint | null {
  if (chapterId <= 0) {
    return null;
  }

  // 第 1 章：全部 10 波均为手工精制瞄准技巧实战教学波次
  if (chapterId === 1) {
    return buildChapter1TutorialWave(wave, bossKind, bossName);
  }

  // 每界第 1 关（10波新界首探）：第 1 波与第 5 波展示该界专属魔物 + 专属地形机关
  if (stageIndexInRealm === 1) {
    const theme = getRealmTheme(realmId);
    if (wave === 1 && theme.buildDebutWave1) {
      return theme.buildDebutWave1();
    }
    if (wave === 5 && theme.buildDebutWave5) {
      return theme.buildDebutWave5();
    }
    return null;
  }

  // 每界第 5 关（12波守关试炼）：第 1 波秘境先锋、第 6 波守关统领与第 12 波守关首领战
  if (stageIndexInRealm === 5) {
    if (wave === 1) {
      return buildStage5OpeningWave1(realmId);
    }
    if (wave === 6) {
      return buildStage5MidBossWave6(realmId, bossKind, bossName);
    }
    if (wave === 12 || wave === maxWaves) {
      return buildStage5BossWave12(realmId, bossKind, bossName);
    }
    return null;
  }

  // 每界第 10 关（15波秘境终章）：第 1 波精英揭幕、第 8 波禁卫统领与第 15 波秘境主宰决战
  if (stageIndexInRealm === 10) {
    if (wave === 1) {
      return buildStage10OpeningWave1(realmId);
    }
    if (wave === 8) {
      return buildStage10EliteMiniBossWave8(realmId, bossKind, bossName);
    }
    if (wave === 15 || wave === maxWaves) {
      return buildStage10GrandBossWave15(chapterId, realmId, bossKind, bossName);
    }
    return null;
  }

  return null;
}

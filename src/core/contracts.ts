// ============================================================================
// 《秘术弹珠法师》(Arcane Ball Mage) 全局数据类型与常量定义 (v5.0)
// 逻辑棋盘 660x980，网格 6列x8行，单格 90x90
// ============================================================================

export interface Vec2 {
  x: number;
  y: number;
}

export const CURRENT_SAVE_VERSION = 5;
export const TOTAL_CAMPAIGN_CHAPTERS = 100;
export const CHAPTERS_PER_REALM = 10;
export const TOTAL_REALMS = 10;

export const BOARD = {
  width: 660,
  height: 980,
  cols: 6,
  rows: 8,          // row 0..6 为怪物活动行(row 6为底线前高危红框行)，踏入 row 7 触发近身扑脸重击！
  tileSize: 90,
  left: 60,         // 60 + 6 * 90 = 600 (完美贴合火把石墙内沿)
  right: 600,
  top: 86,          // 86 + 8 * 90 = 806
  bottom: 806,      // 红色警戒底线 Y
  heroY: 862,       // 法师双脚站立基准线 Y
  ballRadius: 13,
} as const;

export function gridCellCenter(col: number, row: number, gridW: 1 | 2 = 1, gridH: 1 | 2 = 1): Vec2 {
  return {
    x: BOARD.left + (col + gridW * 0.5) * BOARD.tileSize,
    y: BOARD.top + (row + gridH * 0.5) * BOARD.tileSize,
  };
}

export function gridCellFeetPos(col: number, row: number, gridW: 1 | 2 = 1, gridH: 1 | 2 = 1): Vec2 {
  return {
    x: BOARD.left + (col + gridW * 0.5) * BOARD.tileSize,
    y: BOARD.top + (row + gridH * 0.88) * BOARD.tileSize,
  };
}

export type BattleMode = 'campaign' | 'endless_tower';

export type ChapterModifierId =
  | 'none'
  | 'frost_vein'       // ❄️ 极寒霜脉：冰系冻结率提升 + 场上生成折射棱镜
  | 'lava_ember'       // 🌋 熔岩狂潮：爆炸范围提升 + 场上生成炼金炸药桶
  | 'storm_magnet'     // ⚡ 雷磁超载：闪电链弹跳+2 + 场上生成秘术倍增门
  | 'prism_labyrinth'  // 🔀 棱镜迷阵：折射棱镜与远古石柱构成弹射走廊
  | 'treasure_trove'   // 💰 秘宝狂欢：贪婪宝箱怪高概率出没，金币掉落 +40%
  | 'shield_fortress'; // 🛡️ 铁壁防线：重甲阵线，侧后方背刺暴伤提升至 170%

// 10种基础/特殊魔球 + 5种双球觉醒合体魔球 = 15种魔球！
export type BallKind =
  | 'normal'      // 奥术魔球
  | 'lightning'   // 闪电链球（命中弹跳3目标）
  | 'fire'        // 爆裂火球（3x3爆炸+2回合灼烧）
  | 'ice'         // 冰封寒球（32%概率冰冻1回合，停止攻击与下压）
  | 'laser_h'     // 横向贯穿激光球
  | 'laser_v'     // 纵向贯穿激光球
  | 'split'       // 分裂子母球（首次撞怪分裂2颗迷你球）
  | 'drill'       // 穿透钻头球（无视正面铁盾直线钻穿整列怪）
  | 'blackhole'   // 引力黑洞球（首次命中大范围高伤聚爆）
  | 'sniper'      // 追踪狙击球（撞墙后自动拐向后排射手/萨满/首领）
  | 'blizzard'    // 【觉醒合体：闪电+冰封】极寒雷暴球（4目标连锁雷暴 + 高概率群体冰封）
  | 'meteor'      // 【觉醒合体：火球+分裂】陨星子母弹（命中3x3灼烧爆裂并分裂2颗迷你火球）
  | 'cross_laser' // 【觉醒合体：横光+纵光】圣十字裁决（命中同时释放整排+整列十字贯穿圣光）
  | 'god_lance'   // 【觉醒合体：钻头+狙击】弑神穿云箭（无视护盾贯穿 + 折返自动锁头首领220%暴伤）
  | 'supernova';  // 【觉醒合体：黑洞+火球】坍缩超新星（强力聚怪 + 420%倍率大范围日冕核爆）

// 10种基础战术怪 + 10种秘境专属机制怪 + 5种2x2首领 = 25种敌人
export type MonsterKind =
  | 'slime'                // 绿晶史莱姆 (基础近战步兵)
  | 'archer'               // 骷髅神射手 (后排远程狙击)
  | 'orc_shield'           // 持盾兽人卫 (正面减伤70%，侧后受击暴伤)
  | 'necromancer'          // 暗影死灵师 (远程暗影法球 + 周期唤小怪)
  | 'shaman'               // 哥布林萨满 (每2回合治疗友军)
  | 'fire_bat'             // 抱弹火蝠 (亡语3x3爆炸)
  | 'frost_witch'          // 冰霜女巫 (远程寒冰箭 + 减发1球干扰)
  | 'mimic_chest'          // 贪婪宝箱怪 (3回合逃跑，击杀高额掉落)
  | 'gargoyle'             // 石像鬼魔卫 (偶回合石化减伤65%，破石跨步)
  | 'void_assassin'        // 暗影刺客 (每回合首次受击横移闪身)
  | 'jailer_warden'        // 第1界·幽暗石牢：黑铁狱卒 (受墙反弹珠伤害提升80%)
  | 'frost_revenant'       // 第2界·凛冬古墓：寒骨亡魂 (首击霜甲免控，火系/融化双倍克制)
  | 'magma_beetle'         // 第3界·炽焰矿坑：熔核爆甲虫 (半血狂暴加速，亡语喷溅余烬灼烧邻怪)
  | 'thorn_treant'         // 第4界·迷雾神庙：古藤树精 (回合自愈10%已损血，灼烧禁疗且承伤+60%)
  | 'blood_cultist'        // 第5界·永夜王座：猩红祭司 (远程汲血法球，命中英雄回复自身)
  | 'astral_sentinel'      // 第6界·星界浮岛：星辉棱卫 (偶次受击减伤55%，奇次或激光命中160%破相伤)
  | 'tide_siren'           // 第7界·深海沉城：深渊海妖 (周期为邻怪套水盾，雷电/超导瞬破传导)
  | 'sand_scarab'          // 第8界·流沙王陵：黄金圣甲虫 (亡语分裂残血小甲虫，爆炸一击清灭)
  | 'clockwork_automaton'  // 第9界·发条雷城：发条磁暴偶 (受冰冻或破防时过载电爆震伤邻怪)
  | 'void_reaver'          // 第10界·虚空裂隙：虚空掠食者 (跌至45%血以下受击瞬移换列规避追击)
  | 'boss_minotaur'        // 2x2 首领：熔火牛头督军
  | 'boss_dragon'          // 2x2 首领：极寒冰霜骨龙
  | 'boss_lich'            // 2x2 首领：永夜断罪巫妖王
  | 'boss_golem'           // 2x2 首领：星核泰坦巨像
  | 'boss_pharaoh';        // 2x2 首领：黄金不朽法老

// 7类通用棋盘机关 + 10类秘境专属地形机关 = 17类机关标识
export type BoardPropKind =
  | 'prism_bumper' // 折射增伤棱镜：碰撞反弹并提升该球伤害 +22%
  | 'powder_keg'   // 炼金炸药桶：撞击引爆 3x3 高伤高削韧
  | 'clone_gate'   // 秘术倍增门：穿过复制 +1 颗同种弹珠
  | 'stone_pillar' // 远古石柱：3次撞击击碎，制造弹射走廊并掉金币能量
  | 'portal_in'    // 空间虫洞入口：射入传送至后排虫洞出口
  | 'portal_out'   // 空间虫洞出口：位于后排上方斜向喷射
  | 'heal_crystal' // 圣泉水晶：每次撞击恢复4%生命(溢出转盾)并充能+8%
  | 'spike_grate'  // 第1界专属·地刺铁栅(穿透)：怪物行军踏入受穿刺伤害并削韧
  | 'ice_wall'     // 第2界专属·极寒冰墙(2耐久实体)：撞击反弹并赋予弹珠本回合寒冰冻结附魔
  | 'lava_vent'    // 第3界专属·熔岩喷口(穿透)：穿过赋予弹珠烈焰溅射，回合末灼烧邻格怪
  | 'vine_snare'   // 第4界专属·缠绕藤网(穿透)：弹珠穿过激活荆棘，定身1格内怪物1回合
  | 'blood_altar'  // 第5界专属·猩红祭坛(2耐久实体)：撞击对全场最低血敌人降下斩杀并回血2%
  | 'star_mirror'  // 第6界专属·分光星镜(3耐久实体)：撞击反弹并额外发射一道横向星辉光束
  | 'tide_geyser'  // 第7界专属·潮汐水柱(2耐久实体)：撞击掀起高压水浪将同列上方普通怪冲退1格
  | 'sand_vortex'  // 第8界专属·流沙漩涡(穿透)：穿过产生引力将3x3范围非首领怪聚向中心列
  | 'tesla_coil'   // 第9界专属·超导磁暴塔(3耐久实体)：撞击向最近2名敌人劈下95%连锁闪电
  | 'gravity_well';// 第10界专属·坍缩奇点井(穿透)：穿过增伤+28%并自动折向最近高危目标

export interface BoardPropEntity {
  id: string;
  kind: BoardPropKind;
  col: number;
  row: number;
  hp: number;
  maxHp: number;
  turnsLeft: number;      // 持续回合数
  linkedPropId?: string;  // 虫洞入口关联的出口ID
  triggersThisTurn?: number; // 本回合已触发次数（防倍增门无限叠乘）
}

export interface SimBall {
  id: number;
  kind: BallKind;
  isMiniClone: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  bounces: number;
  shallowWallHits: number;
  specialUsed: boolean;
  piercedIds: Set<string>;
  clonedGateIds?: string[];    // 已触发过倍增门的机关ID
  isCloneGateCopy?: boolean;   // 由倍增门复制生成的弹珠标记（禁止二次倍增）
  portalUses?: number;         // 单球累计穿过空间虫洞次数（上限 2 次）
  portalCooldownMs?: number;   // 虫洞传送冷却保护，防止连续重复吸入
  homingRedirects?: number;    // 追踪球/穿云箭撞墙诱导次数（上限 4 次）
  prismHits?: number;          // 折射棱镜累计命中次数（超上限停止叠乘并导流）
  topReboundPrimed?: boolean;  // 暗影诡术师 ★5 顶壁折返穿盾必暴标记
  isRelicDragonShot?: boolean; // 永恒双龙星杖首尾双龙贯穿冲击波标记
  thunderBracerUsed?: boolean; // 雷铸护腕首次撞墙迸射电弧标记
  hasPropCrit?: boolean;       // 棱镜星核触发机关暴击加成标记
  hasPhantomCrit?: boolean;    // 幻影神行战靴穿门暴击加成标记
  tempFrostEnchant?: boolean;  // 极寒冰墙赋予的本回合寒冰附魔标记
  tempFireEnchant?: boolean;   // 熔岩喷口赋予的本回合烈焰附魔标记
  gravityRedirected?: boolean; // 坍缩奇点井单球诱导标记（防重复拉扯）
  returning: boolean;
  active: boolean;
}

export type EliteAffixId =
  | 'aegis_shield' // 🛡️ 秘法圣盾：抵消首次弹珠伤害
  | 'berserk'      // 🔥 血怒狂暴：半血以下加攻加速
  | 'split_brood'  // ♻️ 魔胎分裂：亡语分裂迷你史莱姆
  | 'vampiric';    // 🩸 噬魂汲取：攻击或未受击行军汲取生命

export interface MonsterEntity {
  id: string;
  kind: MonsterKind;
  name: string;
  isBoss: boolean;
  isMiniBoss: boolean;
  col: number;
  row: number;
  gridW: 1 | 2;
  gridH: 1 | 2;
  hp: number;
  maxHp: number;
  atk: number;
  // 职能与新物种特性
  isRanged: boolean;
  hasFrontShield: boolean;
  isHealer: boolean;
  explodesOnDeath: boolean;
  stoneSkinActive?: boolean;     // 石像鬼石化态 (减伤65%)
  blinkReady?: boolean;          // 暗影刺客本回合可瞬移1次
  escapeTurnsLeft?: number;      // 宝箱怪倒计时逃跑回合
  frostArmorActive?: boolean;    // 寒骨亡魂初始霜甲免控减伤态
  phaseParityHits?: number;      // 星辉棱卫受击奇偶计数
  voidEvadeReady?: boolean;      // 虚空掠食者低血首次折跃闪避待命
  isSpawnedMinion?: boolean;     // 亡语/召唤派生的次级单位标记（禁止无限套娃分裂）
  // 精英词缀与元素易伤状态
  isElite?: boolean;
  affixes?: EliteAffixId[];
  divineShield?: boolean;        // 🛡️ 秘法圣盾：抵消首次非奥义伤害
  berserkTriggered?: boolean;    // 🔥 血怒狂暴：半血以下已狂暴
  superconductTurns?: number;    // ⚡ 超导碎甲易伤回合 (+25%~+40%受伤)
  arcaneVulnTurns?: number;      // ✨ 奥义圣裁易伤回合 (+30%受伤)
  // 首领星辰韧性条 (Break Bar) 与二阶段变招
  breakGauge?: number;           // 当前韧性值 (0..breakMax)
  breakMax?: number;             // 最大韧性值 (100)
  bossStunnedTurns?: number;     // 💥 破防瘫痪剩余眩晕回合 (承伤 1.75x，断大招！)
  bossStunAppliedTurn?: number;  // 触发破防眩晕时的回合编号，确保跨整轮玩家输出回合生效
  phase2Triggered?: boolean;     // 首领半血二阶段变招是否已触发
  hitThisTurn?: boolean;         // 本回合是否已受击（供噬魂汲取词缀跨中途读档精准判定）
  // 行动节拍与意图预警 (actionCd === 1 表示本回合结束后立刻出手！)
  actionCd: number;
  actionPeriod: number;
  bossSlamCols: number[] | null; // 首领蓄力锁定的高危轰炸列预警
  bossTurnCounter: number;
  // 异常状态
  frozenTurns: number;
  burnTurns: number;
  burnTickDmg: number;
  // 供渲染器驱动平滑补间的逻辑状态标记
  prevCol: number;
  prevRow: number;
  spawnStaggerIndex: number;
}

export interface EnemyProjectileEntity {
  id: number;
  kind: 'fire_arrow' | 'shadow_orb' | 'frost_bolt' | 'heal_beam' | 'boss_boulder';
  fromMonsterId: string;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  x: number;
  y: number;
  progress: number;   // 0..1
  durationMs: number;
  damage: number;
  chillsBall?: boolean;
  healTargetId?: string;
  vampiricHealRatio?: number;
}

export interface WorldLootDrop {
  id: number;
  kind: 'xp_gem' | 'gold_coin' | 'boss_chest' | 'astral_crystal';
  spawnX: number;
  spawnY: number;
  value: number;
  staggerIndex: number;
}

export type SkillArchetype = 'offense' | 'speed_tech' | 'survival' | 'mythic';
export type SkillSchoolTag = 'frost' | 'fire' | 'thunder' | 'split' | 'pierce' | 'aegis';

export interface SkillUpgradeDef {
  id: string;
  title: string;        // <= 5个汉字
  deltaChip: string;    // <= 8个汉字胶囊
  subChip?: string;     // 可选副胶囊
  schoolTag?: SkillSchoolTag; // 流派构筑标签
  icon: string;
  archetype: SkillArchetype;
  isAwakeningCombo?: boolean;
  comboRequires?: [BallKind, BallKind];
  ballGrant?: BallKind;
  extraBalls?: number;
  atkMultAdd?: number;
  critAdd?: number;
  wallBounceDmgAdd?: number;
  bossDmgAdd?: number;
  vampireComboHeal?: boolean;
  manaOnKillAdd?: number;
  healRatio?: number;
  maxHpAddRatio?: number;
  enableDeathBlast?: boolean;
  enableTurnShield?: boolean;
}

export type CombatPhase =
  | 'aiming'
  | 'shooting'
  | 'hero_catch_move'
  | 'enemy_attack'
  | 'enemy_march'
  | 'skill_picker'
  | 'boss_death_climax'
  | 'defeat_climax'
  | 'victory_ceremony'
  | 'defeat_screen';

export type PetId = 'ice_dragon' | 'flame_fox' | 'thunder_owl' | 'gold_slime';

// ============================================================================
// 生态位 ①：6 位真正替换上场操控的【多流派秘术法师角色】
// ============================================================================

export type MageHeroId =
  | 'arcane_apprentice'  // ★4 星辉学徒·艾伦 (初始解锁 · 奥术折跃流)
  | 'frost_archmage'     // ★5 凛冬霜语者·瑟琳 (极寒双轨齐射 · 冰雷控场流)
  | 'ember_pyromancer'   // ★5 灰烬炎术士·凯尔 (重炮蓄能爆破 · 劫火连爆流)
  | 'shadow_trickster'   // ★4 暗影诡术师·夜刃 (疾风折返暗刃 · 穿透背刺流)
  | 'storm_warder'       // ★4 雷霆圣裁官·瓦伦 (圣堂矩阵校准 · 护盾激光流)
  | 'void_chronomancer'; // ★5 星界占星师·露娜 (星轨长距预判 · 引力多球流)

export type MageElementSchool =
  | 'arcane'
  | 'frost_storm'
  | 'ember_blast'
  | 'shadow_pierce'
  | 'holy_laser'
  | 'astral_gravity';

export interface OwnedMageState {
  id: MageHeroId;
  unlocked: boolean;
  level: number;              // 1..60 (Lv.1 / ★1 保持 0 额外面板膨胀，保护开局基准)
  stars: 1 | 2 | 3 | 4 | 5;   // ★1 -> ★5 觉醒质变星级
  shards: number;             // 法师魂晶碎片（用于解锁或升星）
}

// ============================================================================
// 生态位 ②：6 部位装备深度（4大套装共鸣 + 战术副词条洗练 + 6件S级传世神装法器）
// ============================================================================

export const MAX_INVENTORY_CAPACITY = 40;

export type GearSlotId = 'staff' | 'robe' | 'ring' | 'crown' | 'bracer' | 'boots';
export type GearTier = 1 | 2 | 3 | 4 | 5; // 1:优秀绿, 2:稀有蓝, 3:史诗紫, 4:传说金, 5:神话红

export const GEAR_TIER_MAX_LEVEL: Record<GearTier, number> = {
  1: 10,
  2: 20,
  3: 30,
  4: 40,
  5: 50,
};

export type GearSetId =
  | 'frost_soul'     // ❄️ 凛霜魂套 (2件:冰冻率+12%/生命+10% | 4件:命中冻结/碎甲溅射冰晶新星)
  | 'inferno_core'   // 🔥 熔核劫火套 (2件:爆炸灼烧+22%/攻击+8% | 4件:每3次爆破召唤熔火地裂)
  | 'arcane_storm'   // ⚡ 星穹弹幕套 (2件:墙反+12%/充能+18% | 4件:20连击自动追射3发奥术飞弹)
  | 'shadow_stalker';// 🗡️ 暗影猎杀套 (2件:暴击+10%/背刺+20% | 4件:击杀远程/精英全弹狂暴+回血)

export type GearAffixKind =
  | 'crit_rate'      // 暴击率
  | 'wall_bounce'    // 墙反增伤
  | 'boss_break'     // 首领削韧与伤害
  | 'reaction_dmg'   // 元素反应增伤
  | 'flank_dmg'      // 侧后背刺增伤
  | 'ult_charge'     // 奥义充能效率
  | 'wave_shield'    // 过波奥术护盾
  | 'atk_pct';       // 攻击力百分比

export interface GearAffix {
  kind: GearAffixKind;
  value: number;     // 如 0.06 表示 +6%
}

export type RelicGearId =
  | 'relic_staff_eternal'   // S级法杖：永恒双龙星杖 (首尾双龙大球伤害+35%·+100%削韧)
  | 'relic_robe_astral'     // S级法袍：星穹涅槃法袍 (过波回血10% + 锁血触发35%圣盾与全场冰封)
  | 'relic_ring_ouroboros'  // S级魔戒：衔尾蛇噬魔戒 (每15连击天降噬魔落雷+汲取6%奥义魔力)
  | 'relic_crown_solstice'  // S级头冠：日月交辉圣冠 (开局充能+50% + 200%超载奥义返还45%魔力)
  | 'relic_bracer_thunder'  // S级护腕：雷铸龙鳞护腕 (每颗球首次撞墙反弹迸射85%攻击连锁电弧)
  | 'relic_boots_phantom';  // S级战靴：幻影神行战靴 (背刺+25% + 穿虫洞/倍增门伤害+22%·暴击+20%)

export interface GearItemData {
  uid: string;
  slot: GearSlotId;
  tier: GearTier;
  level: number;
  locked?: boolean;      // 🔒 锁定防熔炼/防误合
  setId?: GearSetId;     // 套装共鸣印记 (Tier >= 2 自带，可转换)
  affixes?: GearAffix[]; // 随机战术词条 (Tier >= 2 解锁 1~3 条，可洗练)
  relicId?: RelicGearId; // S级传世神装专属标识 (独立高清图标 + 改变弹道/机制特效)
}

// ============================================================================
// 生态位 ③：三系分支秘术天赋树基石 (Keystones) & 原生秘术圣坛祈愿契约
// ============================================================================

export type TalentNodeId =
  | 'might'        // ⚔️ 魔力本源 (+基础攻击) —— 毁灭系
  | 'precision'    // 💥 致命奥术 (+基础暴击率) —— 毁灭系
  | 'giant_slayer' // 👑 弑王威压 (+首领与精英伤害) —— 毁灭系
  | 'arsenal'      // 🔮 魔球扩容 (+开局连发球数) —— 诡术系
  | 'ricochet'     // 🔀 弹射增幅 (+墙体反弹增伤) —— 诡术系
  | 'mana_flow'    // ❄️ 奥义充能 (+开局奥义能量) —— 诡术系
  | 'vitality'     // ❤️ 生命源泉 (+基础血量) —— 守护系
  | 'aegis'        // 🛡️ 护盾结界 (+开局奥术护盾) —— 守护系
  | 'fortune';     // 🪙 秘宝嗅觉 (+金币掉落加成) —— 守护系

export type TalentBranchId = 'destruction' | 'trickery' | 'guardian';

export type TalentKeystoneId =
  | 'keystone_overdrive'     // 毁灭基石【终焉超载】：飞行超3.2秒后弹珠进入狂暴超载，伤害+35%且削韧翻倍
  | 'keystone_chain_bloom'   // 诡术基石【星轨裂变】：每回合首颗撞击机关或背刺的弹珠自动分裂1颗迷你奥术球
  | 'keystone_aegis_riposte';// 守护基石【圣盾反震】：回合结束若仍有护盾，下回合全弹暴击+20%并对前排震荡反伤

export type SummonBannerId = 'banner_archmages' | 'banner_relics' | 'banner_sanctuary';

export interface SummonRollItem {
  kind: 'mage' | 'relic_gear' | 'pet' | 'set_gear';
  id: string;
  name: string;
  spritePath: string;
  rarity: 3 | 4 | 5;
  isNew: boolean;
  isRateUp: boolean;
  isSparkFlip: boolean;       // ⚡ 秘银阵纹骤然崩裂化作璀璨金光反转演出！
  shardsGranted?: number;     // 重复法师或碎片出货转化的法师魂晶
  petUpgradedTo?: number;     // 抽到魔宠解锁或直升等级
  embersGranted: number;      // 附赠星辉余烬 (保底商店自由兑换)
  gearGranted?: GearItemData; // 抽出的S级传世神装或高阶套装装备
  subLabel: string;           // 结算卡底部简短标签（如“S级传世法杖”/“魂晶+30”）
}

// ============================================================================
// 生态位 ④：关卡内元素连携反应、12件局内秘术遗物与弹珠工坊奇遇契约
// ============================================================================

export type ElementalReactionKind = 'melt' | 'superconduct' | 'swirl';

export type RunRelicId =
  | 'relic_prism_core'       // 🔮 棱镜核心：折射棱镜与倍增门持续+2回合，触发时暴击+18%
  | 'relic_storm_coil'       // 🧲 磁暴星环：闪电链弹跳目标+2，超导碎甲易伤提升至+40%
  | 'relic_ember_tinder'     // 🔥 灰烬火种：灼烧怪物死亡时，向最近敌人传染剩余灼烧并爆燃
  | 'relic_backstab_dagger'  // 🗡️ 暗影背刺刃：从棋盘顶壁折返向下命中怪物背部必定暴击
  | 'relic_aegis_crest'      // 🛡️ 不屈圣徽：每进入新波次获得12%最大生命护盾
  | 'relic_chrono_hourglass' // ⏳ 时光沙漏：每第3回合发射时，本回合额外追加+3颗连发弹珠
  | 'relic_frost_crown'      // ❄️ 永冻冰冠：冰冻概率额外+15%，对冰冻怪伤害+30%
  | 'relic_split_prism'      // ✨ 双生魔镜：分裂球与觉醒陨星额外多分裂+1颗迷你弹珠
  | 'relic_breaker_hammer'   // 🔨 碎星重锤：对首领韧性条削韧效率+60%，破防瘫痪增伤提升至205%
  | 'relic_vampire_fang'     // 🩸 猩红圣爵：每击杀1名精英或6名普通怪恢复6%最大生命
  | 'relic_mana_chalice'     // 🏆 星涌圣杯：奥义充能获取效率+35%，释放奥义后立回12%护盾
  | 'relic_portal_compass';  // 🧭 次元罗盘：每2波自动在棋盘铺设1对【空间虫洞】或【圣泉水晶】

export interface ArcaneEventChoice {
  id: string;
  title: string;
  costChip: string;
  rewardChip: string;
  icon: string;
  variant: 'crimson' | 'purple' | 'gold' | 'green';
}

export interface PendingArcaneEvent {
  eventId: string;
  wave: number;
  title: string;
  subtitle: string;
  choices: [ArcaneEventChoice, ArcaneEventChoice, ArcaneEventChoice];
}

export type CodexCategoryId =
  | 'rules'      // 📜 实战法则
  | 'balls'      // 🔮 魔球配方
  | 'reactions'  // ⚗️ 元素反应
  | 'bestiary'   // 👹 魔物首领
  | 'mechanics'  // 🔀 机关词缀
  | 'roguelike'  // ✨ 技能遗物
  | 'arsenal';   // 🧙 法师神装

export type SimVisualEvent =
  | { type: 'mage_cast_ball'; x: number; y: number; aimAngle: number; kind: BallKind }
  | { type: 'wall_bounce'; x: number; y: number; nx: number; ny: number; combo: number }
  | { type: 'prop_triggered'; propId: string; kind: BoardPropKind; x: number; y: number }
  | { type: 'portal_teleported'; fromX: number; fromY: number; toX: number; toY: number }
  | { type: 'pet_cast_skill'; petId: PetId; startX: number; startY: number; targetX: number; targetY: number }
  | { type: 'monster_blinked'; monsterId: string; fromX: number; fromY: number; toX: number; toY: number }
  | {
      type: 'monster_damaged';
      monsterId: string;
      x: number;
      y: number;
      dirX: number;
      dirY: number;
      damage: number;
      isCrit: boolean;
      isShieldBlocked: boolean;
      isFlankCrit: boolean;
      isStoneReduced?: boolean;
      isSchoolCounter?: boolean;
      isBreakBonus?: boolean;
      hitStopTier: 'light' | 'heavy' | 'boss_kill';
      combo: number;
    }
  | { type: 'vfx_laser'; x1: number; y1: number; x2: number; y2: number; isHorizontal: boolean }
  | { type: 'vfx_lightning'; chain: Vec2[] }
  | { type: 'vfx_explosion'; x: number; y: number; radius: number; color: number }
  | { type: 'monster_frozen'; monsterId: string; x: number; y: number }
  | { type: 'monster_died'; monsterId: string; x: number; y: number; isBoss: boolean; color: number }
  | { type: 'loot_spawned'; drops: WorldLootDrop[] }
  | { type: 'monster_attack_windup'; monsterId: string; targetX: number; targetY: number }
  | { type: 'monster_healed'; monsterId: string; x: number; y: number; amount: number }
  | { type: 'monsters_marched'; marchProgress: 0; dangerCount: number }
  | { type: 'wave_banner'; wave: number; isHugeWave: boolean; bossName?: string }
  | { type: 'hero_hit'; x: number; y: number; damage: number; shieldBlocked: number; clutchGateSaved: boolean }
  | { type: 'hero_healed'; amount: number; shieldGained: number }
  | { type: 'mage_active_nova'; x: number; y: number }
  | { type: 'mage_ultimate_cast'; mageId: MageHeroId; ultName: string; isOvercharged: boolean }
  | { type: 'boss_break_shattered'; monsterId: string; x: number; y: number }
  | { type: 'boss_phase2_enrage'; monsterId: string; bossName: string; x: number; y: number }
  | { type: 'relic_obtained'; relicId: RunRelicId }
  | { type: 'xp_level_up'; newLevel: number }
  | { type: 'elemental_reaction'; reaction: ElementalReactionKind; x: number; y: number; bonusDamage: number }
  | { type: 'affix_triggered'; monsterId: string; affix: EliteAffixId; x: number; y: number };

export interface IncomingThreatPreview {
  totalIncomingDamage: number;
  afterShieldHpLoss: number;
  isLethal: boolean;
  armedRangedIds: string[];
  imminentBreachIds: string[];
}

export interface CombatRunState {
  seed: number;
  rngState: number;
  mode: BattleMode;
  chapterId: number;
  realmId: number;
  chapterName: string;
  modifierId: ChapterModifierId;
  boardBgPath: string;
  wave: number;
  maxWaves: number; // 无尽模式下为 999
  phase: CombatPhase;
  phaseElapsedMs: number;
  phaseDurationMs: number;

  heroX: number;
  heroPrevX: number;
  firstLandedBallX: number | null;
  heroHp: number;
  heroMaxHp: number;
  heroShield: number;
  baseBallAtk: number;
  atkMultiplier: number;
  critRate: number;
  wallBounceBonus: number;
  bossDamageBonus: number;
  vampireComboHeal: boolean;
  manaOnKillBonus: number;
  robeWaveHealRatio: number;
  goldDropMultiplier: number;
  clutchGateAvailable: boolean;
  chilledBallPenalty: number;

  // 出战秘术法师、装备套装共鸣、S级神装与基石天赋运行时状态
  activeMageId: MageHeroId;
  mageStars: 1 | 2 | 3 | 4 | 5;
  activeSetCounts?: Partial<Record<GearSetId, number>>;
  activeRelicGearIds?: RelicGearId[];
  activeKeystoneIds?: TalentKeystoneId[];
  runRelics: RunRelicId[];

  // 战术属性加成（由法师被动、套装、洗练词条与局内遗物汇总）
  freezeChanceBonus?: number;
  reactionDamageBonus?: number;
  flankDamageBonus?: number;
  bossBreakMultiplier?: number;
  ultChargeMultiplier?: number;
  waveStartShieldRatio?: number;
  launchIntervalMs?: number;

  // 局内动态状态位（全部纯 JSON 可序列化，100% 保障中途存档恢复一致性！）
  evadeCharges?: number;
  overchargeTempLightning?: boolean;
  overchargePierceCrit?: boolean;
  isFreeUltVolley?: boolean;
  isFreeWaveAdvance?: boolean;
  barrelExplosionsCount?: number;
  arcaneStormTriggeredThisTurn?: boolean;
  chainBloomUsedThisTurn?: boolean;
  aegisRipostePrimed?: boolean;
  killsTowardVampireFang?: number;
  volleyLaunchedCount?: number;
  volleyTotalCount?: number;
  volleyHourglassStartIdx?: number | null;
  pendingArcaneEvent?: PendingArcaneEvent | null;
  lastDamageCause?: 'ranged' | 'breach' | 'boss_slam' | 'frost';

  activePetId: PetId | null;
  petLevel: number;
  petCastCd: number;

  level: number;
  xp: number;
  xpToNext: number;
  pendingLevelUps: number;
  skillChoices: SkillUpgradeDef[];
  ownedSkills: Record<string, number>;

  manaCharge: number; // 0..200 (100% 释放专属奥义，200% 触发超载解放！)
  ballDeck: BallKind[];
  launchQueue: BallKind[];
  launchAimDir: Vec2;
  launchTimerMs: number;
  balls: SimBall[];

  monsters: MonsterEntity[];
  props: BoardPropEntity[];
  enemyProjectiles: EnemyProjectileEntity[];

  combo: number;
  maxCombo: number;
  lastComboHitMs: number;
  flightElapsedMs: number;
  speedScale: 1 | 2 | 3;
  userSpeedScale?: 1 | 2;

  hasDeathBlast: boolean;
  hasTurnShield: boolean;
  goldCollected: number;
  gemsCollected: number;
  crystalsCollected: number;
  monstersKilled: number;
  turnsPlayed: number;

  events: SimVisualEvent[];
}

export interface AimLinePreview {
  origin: Vec2;
  aimDir: Vec2;
  segments: Vec2[];
}

export type TutorialStepId =
  | 'step1_drag_aim'
  | 'step2_bomb_bat'
  | 'step3_sniper_warning'
  | 'step4_skill_pick'
  | 'step5_gear_upgrade'
  | 'completed';

export interface PersistentSave {
  schemaVersion?: number; // 显式存档结构版本号（v5.0 为 5）
  updatedAt?: number;     // 存档写入毫秒时间戳（用于原生存储与缓存双向比对）
  gold: number;
  gems: number;
  crystals: number; // 秘术晶石
  unlockedChapter: number;
  selectedChapter: number;
  bestWaves: Record<number, number>;
  chapterStars: Record<number, number>;
  claimedStarMilestones: number[];
  endlessBestWave: number;

  equipped: Record<GearSlotId, GearItemData>;
  inventory: GearItemData[];
  autoSmeltTier1WhenFull?: boolean;

  activePetId: PetId;
  unlockedPets: Record<PetId, number>;   // petId -> level (0表示未解锁，>=1表示等级)
  talents: Record<TalentNodeId, number>;  // talentId -> level (0..30)
  unlockedKeystones?: TalentKeystoneId[]; // 已解锁的三系法则基石

  activeMageId?: MageHeroId;
  mages?: Partial<Record<MageHeroId, OwnedMageState>>;
  wishScrolls?: number;         // 秘术祈愿券
  astralEmbers?: number;        // 星辉余烬
  pityCounter?: number;         // 50抽保底计数 (0..49)
  totalSummons?: number;

  discoveredCodexIds?: string[];
  claimedCodexIds?: string[];
  seenTabUnlocks?: Array<'mages' | 'summon' | 'talents'>;
  ch1MasteryShown?: boolean;

  tutorialStep: TutorialStepId;
  soundMuted: boolean;
  hapticsEnabled: boolean;
  showDamageNumbers?: boolean;
  reducedScreenShake?: boolean;
}

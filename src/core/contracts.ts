// ============================================================================
// 《秘术弹珠法师》(Arcane Ball Mage) 全局唯一数据与接口契约 (v4.0 正统多角色与深度构筑版)
// 像素级对齐 painted 地牢石墙内沿 (660x980 逻辑画布，6列x8行，每格 90x90)
// 四大养成生态位严格正交：可操控法师角色 × 6件套套装洗练与S神装 × 三阶进化魔宠 × 三系基石天赋
// ============================================================================

export interface Vec2 {
  x: number;
  y: number;
}

export const TOTAL_CAMPAIGN_CHAPTERS = 200;
export const CHAPTERS_PER_REALM = 20;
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
  | 'shield_fortress'; // 🛡️ 铁壁防线：重甲阵线，侧后方背刺暴伤提升至 160%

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

// 10种正交战术怪物 + 5种2x2巨型首领 = 15种敌人！
export type MonsterKind =
  | 'slime'          // 绿晶史莱姆 (基础近战步兵)
  | 'archer'         // 骷髅神射手 (后排远程狙击：锁定回合拉红白瞄准线)
  | 'orc_shield'     // 持盾兽人卫 (前排铁盾：下方正面直击减伤70%，侧后方受击暴伤)
  | 'necromancer'    // 暗影死灵师 (远程暗影法球 + 周期唤小怪)
  | 'shaman'         // 哥布林萨满 (后排奶妈：每2回合拉绿光治疗受伤友军)
  | 'fire_bat'       // 抱弹火蝠 (死亡触发3x3大爆炸炸翻周围怪群)
  | 'frost_witch'    // 冰霜女巫 (远程寒冰箭 + 命中使下回合少发1球寒霜干扰)
  | 'mimic_chest'    // 贪婪宝箱怪 (高价值宝物怪：3回合后逃跑，击杀喷发海量金币宝石！)
  | 'gargoyle'       // 石像鬼魔卫 (偶回合石化减伤65%，破除石化后跨步突进)
  | 'void_assassin'  // 暗影刺客 (每回合首次受击向空列瞬移闪身，克制无脑直射)
  | 'boss_minotaur'  // 2x2 巨型魔王：熔火牛头督军
  | 'boss_dragon'    // 2x2 巨型魔王：极寒冰霜骨龙
  | 'boss_lich'      // 2x2 巨型魔王：永夜断罪巫妖王
  | 'boss_golem'     // 2x2 巨型魔王：星核泰坦巨像 (召唤石柱与棱镜阵)
  | 'boss_pharaoh';  // 2x2 巨型魔王：黄金不朽法老 (召唤宝箱木乃伊与双列神罚)

// 6类棋盘战术互动机关（含空间虫洞对 portal_in / portal_out 与圣泉水晶 heal_crystal）
export type BoardPropKind =
  | 'prism_bumper' // 🔀 折射增伤棱镜：弹珠碰撞反弹并使该球伤害提升 +22%
  | 'powder_keg'   // 💣 炼金炸药桶：撞击引爆 3x3 范围高额爆破伤害与高削韧
  | 'clone_gate'   // 🌀 秘术倍增门：弹珠穿过时直接复制分裂 +1 颗同种弹珠！
  | 'stone_pillar' // 🧱 远古石柱：3次撞击击碎，制造狭窄弹射走廊并掉落金币能量
  | 'portal_in'    // 🌌 空间虫洞入口：前排射入瞬间传送至怪物后排顶部的虫洞出口倾泻背刺！
  | 'portal_out'   // 🌌 空间虫洞出口：位于后排天花板下方，将传入弹珠斜向喷射卡墙！
  | 'heal_crystal';// 💚 圣泉水晶：弹珠每次撞击恢复法师 4% 生命(溢出转护盾)并充能 +8% 奥义！

export interface BoardPropEntity {
  id: string;
  kind: BoardPropKind;
  col: number;
  row: number;
  hp: number;
  maxHp: number;
  turnsLeft: number;      // 持续回合数
  linkedPropId?: string;  // 虫洞入口关联的出口ID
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
  portalCooldownMs?: number;   // 虫洞传送冷却保护，防止连续重复吸入
  topReboundPrimed?: boolean;  // 暗影诡术师 ★5 顶壁折返穿盾必暴标记
  isRelicDragonShot?: boolean; // 永恒双龙星杖首尾双龙贯穿冲击波标记
  thunderBracerUsed?: boolean; // 雷铸护腕首次撞墙迸射电弧标记
  hasPropCrit?: boolean;       // 棱镜星核触发机关暴击加成标记
  hasPhantomCrit?: boolean;    // 幻影神行战靴穿门暴击加成标记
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

export interface SkillUpgradeDef {
  id: string;
  title: string;        // <= 5个汉字
  deltaChip: string;    // <= 8个汉字胶囊
  subChip?: string;     // 可选副胶囊（或觉醒配方徽标，如“⚡+❄️ 觉醒合体”）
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
  | 'relic_staff_eternal'   // S级法杖：永恒双龙星杖 (首尾双龙大球贯穿+150%削韧)
  | 'relic_robe_astral'     // S级法袍：星穹涅槃法袍 (过波回血10% + 锁血触发35%圣盾与全场冰封)
  | 'relic_ring_ouroboros'  // S级魔戒：衔尾蛇噬魔戒 (每15连击天降噬魔落雷+汲取6%奥义魔力)
  | 'relic_crown_solstice'  // S级头冠：日月交辉圣冠 (开局充能+50% + 200%超载奥义返还40%魔力)
  | 'relic_bracer_thunder'  // S级护腕：雷铸龙鳞护腕 (每颗球首次撞墙反弹迸射85%攻击连锁电弧)
  | 'relic_boots_phantom';  // S级战靴：幻影神行战靴 (背刺+30% + 穿虫洞/倍增门后加速暴击+20%)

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
  | 'keystone_overdrive'     // 毁灭基石【终焉超载】：飞行超3.5秒后弹珠进入狂暴超载，伤害+35%且削韧翻倍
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
  | 'relic_vampire_fang'     // 🩸 猩红圣爵：每击杀1名精英或8名普通怪恢复6%最大生命
  | 'relic_mana_chalice'     // 🏆 星涌圣杯：奥义充能获取效率+35%，释放奥义后立回10%护盾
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
  gold: number;
  gems: number;
  crystals: number; // 🔮 秘术晶石 (用于升级法师、洗练装备、升级魔宠与法则基石)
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

  // v4.0 多流派秘术法师与星界祈愿圣坛存档字段（全可选兼容旧存档与单测）
  activeMageId?: MageHeroId;
  mages?: Partial<Record<MageHeroId, OwnedMageState>>;
  wishScrolls?: number;         // 📜 秘术祈愿券
  astralEmbers?: number;        // ✨ 星辉余烬 (祈愿副产物，保底兑换法师魂晶或S级神装匣)
  pityCounter?: number;         // 距离 50 抽传说 ★5 硬保底已垫抽数 (0..49)
  totalSummons?: number;

  discoveredCodexIds?: string[];
  claimedCodexIds?: string[];

  tutorialStep: TutorialStepId;
  soundMuted: boolean;
  hapticsEnabled: boolean;
  showDamageNumbers?: boolean;
  reducedScreenShake?: boolean;
}

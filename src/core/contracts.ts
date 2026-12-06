// ============================================================================
// 《秘术弹珠法师》(Arcane Ball Mage) 全局唯一数据与接口契约 (200章×10界 + 无尽魔塔 + 机关/合体球/魔宠/天赋版)
// 像素级对齐 painted 地牢石墙内沿 (660x980 逻辑画布，6列x8行，每格 90x90)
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

// 4种棋盘战术互动机关
export type BoardPropKind =
  | 'prism_bumper' // 🔀 折射增伤棱镜：弹珠碰撞反弹并使该球伤害提升 +22%
  | 'powder_keg'   // 💣 炼金炸药桶：撞击引爆 3x3 范围高额爆破伤害
  | 'clone_gate'   // 🌀 秘术倍增门：弹珠穿过时直接复制分裂 +1 颗同种弹珠！
  | 'stone_pillar';// 🧱 远古石柱：3次撞击击碎，制造狭窄弹射走廊并掉落金币能量

export interface BoardPropEntity {
  id: string;
  kind: BoardPropKind;
  col: number;
  row: number;
  hp: number;
  maxHp: number;
  turnsLeft: number; // 倍增门/棱镜持续回合数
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
  clonedGateIds?: string[]; // 已触发过倍增门的机关ID，防止同一扇门无限复制
  returning: boolean;
  active: boolean;
}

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
  // 星蚀精英词缀与元素易伤状态
  isElite?: boolean;
  affixes?: EliteAffixId[];
  divineShield?: boolean;        // 🛡️ 圣盾：抵消首次非宝具伤害
  berserkTriggered?: boolean;    // 🔥 狂暴：半血以下已狂暴
  superconductTurns?: number;    // ⚡ 超导碎甲易伤回合 (+25%受伤)
  npVulnerableTurns?: number;    // 宝具破甲/神圣易伤回合 (+30%受伤)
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
// FGO 星界英灵、概念礼装、元素连携反应、精英词缀、奇遇祭坛与万象百科契约
// ============================================================================

export type ServantClass = 'saber' | 'archer' | 'lancer' | 'caster' | 'assassin' | 'ruler';
export type CommandCardType = 'buster' | 'arts' | 'quick';

export type ServantId =
  | 'ruler_jeanne'      // ★4 SR 裁定 · 天秤圣女·贞德 (初始免费契约)
  | 'saber_auroria'     // ★5 SSR 剑阶 · 圣剑煌骑·奥萝娅
  | 'archer_gilgamesh'  // ★5 SSR 弓阶 · 星穹神王·吉尔伽
  | 'caster_chronos'    // ★5 SSR 术阶 · 时之魔女·克洛诺娅
  | 'lancer_valkyrie'   // ★4 SR 枪阶 · 赤雷战姬·斯卡哈
  | 'assassin_kage';    // ★4 SR 杀阶 · 月影剑圣·胧月

export type CraftEssenceId =
  | 'ce_kaleidoscope'    // ★5 万华星盘 (开局 NP +75% -> 满破 +100%)
  | 'ce_black_grail'     // ★5 黑渊圣杯 (宝具伤害 +55% -> 满破 +80%)
  | 'ce_moon_victor'     // ★4 月下咏叹 (暴击+12% & 反应伤+25% -> 满破 +18%/+40%)
  | 'ce_prisma_cosmos'   // ★4 星宙棱镜 (每回合 NP +12% -> 满破 +18% & 回血3%)
  | 'ce_steel_training'  // ★3 钢之锻炼 (减伤15% & 护盾+20% -> 满破 减伤22%/+30%)
  | 'ce_dragon_meridian';// ★3 龙脉灵核 (开局 NP +35% -> 满破 +55% & 初始球+1)

export type SummonBannerId = 'banner_knights' | 'banner_mystics' | 'banner_standard';

export interface OwnedServantState {
  id: ServantId;
  level: number;                // 1..80 (受 ascension 上限 20/40/60/70/80 约束)
  ascension: 0 | 1 | 2 | 3 | 4; // 灵基再临 0破 -> 4破
  npLevel: 1 | 2 | 3 | 4 | 5;   // 宝具等级 Lv.1 -> Lv.5
  bondLevel: number;            // 0..5
  bondXp: number;
}

export interface CraftEssenceInstance {
  uid: string;
  ceId: CraftEssenceId;
  limitBreak: 1 | 2 | 3 | 4 | 5; // 1=0破, 5=MLB★满破最大解放
  level: number;                 // 1..20
  locked?: boolean;
}

export interface SummonRollItem {
  kind: 'servant' | 'ce';
  id: ServantId | CraftEssenceId;
  rarity: 3 | 4 | 5;
  isNew: boolean;
  isRateUp: boolean;
  isSparkFlip: boolean;       // ⚡ 银卡刺啦变金卡反转演出！
  npUpgradedTo?: number;      // 同名英灵宝具升级至 Lv.X
  starlightGranted: number;   // 附赠或满宝溢出转化的星芒圣晶
}

export type ElementalReactionKind = 'melt' | 'superconduct' | 'swirl';

export type EliteAffixId =
  | 'aegis_shield' // 🛡️ 圣盾：抵消首次非宝具伤害
  | 'berserk'      // 🔥 狂暴：半血以下加攻加速
  | 'split_brood'  // ♻️ 分裂：亡语分裂迷你史莱姆
  | 'vampiric';    // 🩸 汲取：攻击或未受击行军汲取生命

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
  | 'bestiary'   // 👹 魔物弱点
  | 'mechanics'  // 🔀 机关词缀
  | 'roguelike'  // ✨ 技能奇遇
  | 'arsenal';   // 👑 英灵秘宝

export type SimVisualEvent =
  | { type: 'mage_cast_ball'; x: number; y: number; aimAngle: number; kind: BallKind }
  | { type: 'wall_bounce'; x: number; y: number; nx: number; ny: number; combo: number }
  | { type: 'prop_triggered'; propId: string; kind: BoardPropKind; x: number; y: number }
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
      isClassCounter?: boolean;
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
  | { type: 'xp_level_up'; newLevel: number }
  | { type: 'servant_np_cast'; servantId: ServantId; trueName: string; isOvercharged: boolean }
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
  chilledBallPenalty: number; // 冰霜女巫命中临时减少下回合发球数(最多1颗，发射后清零)

  activePetId: PetId | null;
  petLevel: number;
  petCastCd: number;

  level: number;
  xp: number;
  xpToNext: number;
  pendingLevelUps: number;
  skillChoices: SkillUpgradeDef[];
  ownedSkills: Record<string, number>;

  manaCharge: number;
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

  // FGO 星界英灵、宝具 NP、令咒与奇遇祭坛运行时状态 (可选兼容旧测试)
  activeServantId?: ServantId | null;
  servantAscension?: 0 | 1 | 2 | 3 | 4;
  servantNpLevel?: 1 | 2 | 3 | 4 | 5;
  servantCardType?: CommandCardType;
  equippedCeId?: CraftEssenceId | null;
  equippedCeLimitBreak?: 1 | 2 | 3 | 4 | 5;
  servantNpCharge?: number;          // 0..200 (100%解放, 200% Overcharge!)
  npDamageBonus?: number;            // 礼装/祭坛宝具增伤
  npGainMultiplier?: number;         // Arts/礼装充能效率倍率
  reactionDamageBonus?: number;      // 元素反应伤害加成
  damageTakenReduction?: number;     // 裁定职阶/礼装常驻减伤 (0..0.55)
  commandSealsLeft?: number;         // 0..3 御主三划令咒
  chronoGardenTurns?: number;        // 时之魔女星庭结界回合
  evadeCharges?: number;             // 幻术免伤次数
  quickStarCritBonus?: number;       // 绿卡连击打星下回合暴击加成
  pendingArcaneEvent?: PendingArcaneEvent | null;
  lastDamageCause?: 'ranged' | 'breach' | 'boss_slam' | 'frost';
  isFreeNpVolley?: boolean;
  isFreeWaveAdvance?: boolean;
  auroriaOcTurnBuff?: boolean;
  activeVolleyQuickCrit?: number;

  events: SimVisualEvent[];
}

export interface AimLinePreview {
  origin: Vec2;
  aimDir: Vec2;
  segments: Vec2[];
}

// ============================================================================
// 装备纸娃娃(5阶神话·40格容量)、随身魔宠、9宫格秘术天赋、英灵召唤与万象百科存档契约
// ============================================================================

export const MAX_INVENTORY_CAPACITY = 40;

export type GearSlotId = 'staff' | 'robe' | 'ring' | 'crown' | 'bracer' | 'boots';
export type GearTier = 1 | 2 | 3 | 4 | 5; // 1:优秀绿, 2:稀有蓝, 3:史诗紫, 4:传说金, 5:神话红

export interface GearItemData {
  uid: string;
  slot: GearSlotId;
  tier: GearTier;
  level: number;
  locked?: boolean; // 🔒 锁定防分解/防误合
}

export type TalentNodeId =
  | 'might'        // ⚔️ 魔力本源 (+基础攻击)
  | 'vitality'     // ❤️ 生命源泉 (+基础血量)
  | 'arsenal'      // 🔮 魔球扩容 (+开局连发球数)
  | 'precision'    // 💥 致命奥术 (+基础暴击率)
  | 'ricochet'     // 🔀 弹射增幅 (+墙体反弹增伤)
  | 'aegis'        // 🛡️ 护盾结界 (+开局奥术护盾)
  | 'mana_flow'    // ❄️ 新星充能 (+开局冰封新星能量)
  | 'fortune'      // 🪙 秘宝嗅觉 (+金币掉落加成)
  | 'giant_slayer';// 👑 弑王威压 (+首领与精英伤害)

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
  crystals: number; // 🔮 秘术晶石 (用于升级魔宠、高阶天赋与灵基再临)
  unlockedChapter: number;
  selectedChapter: number;
  bestWaves: Record<number, number>;
  chapterStars: Record<number, number>;
  claimedStarMilestones: number[]; // 已领取的累计星数宝箱节点
  endlessBestWave: number;

  equipped: Record<GearSlotId, GearItemData>;
  inventory: GearItemData[];
  autoSmeltTier1WhenFull?: boolean;

  activePetId: PetId;
  unlockedPets: Record<PetId, number>; // petId -> level (0表示未解锁，>=1表示等级)
  talents: Record<TalentNodeId, number>; // talentId -> level (0..30)

  // v3.0 星界英灵召唤、概念礼装、万象百科与偏好设置 (全可选以100%兼容旧存档与单测)
  summonTickets?: number;          // 🎫 星轨呼符
  starlight?: number;              // 🌟 星芒圣晶 (重复召唤/满宝溢出兑换货币)
  pityCounter?: number;            // 距离60抽SSR硬保底已垫抽数 (0..59)
  totalSummons?: number;
  activeServantId?: ServantId | null;
  servants?: Partial<Record<ServantId, OwnedServantState>>;
  craftEssences?: CraftEssenceInstance[];
  equippedCeUid?: string | null;

  discoveredCodexIds?: string[];   // 已点亮百科词条
  claimedCodexIds?: string[];      // 已领取 +10💎 百科词条

  tutorialStep: TutorialStepId;
  soundMuted: boolean;
  hapticsEnabled: boolean;
  showDamageNumbers?: boolean;
  reducedScreenShake?: boolean;
}

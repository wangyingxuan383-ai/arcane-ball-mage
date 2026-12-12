// ============================================================================
// 《秘术弹珠法师》(Arcane Ball Mage) 全局数据类型与常量定义 (v6.0)
// 逻辑棋盘 660x980，网格 6列x8行，单格 90x90
// ============================================================================

export interface Vec2 {
  x: number;
  y: number;
}

export const CURRENT_SAVE_VERSION = 6;
export const TOTAL_CAMPAIGN_CHAPTERS = 100;
export const CHAPTERS_PER_REALM = 10;
export const TOTAL_REALMS = 10;
export const SUMMON_CATEGORY_CHAPTERS = { pets: 6, relics: 8 } as const;
export const MAX_PET_LEVEL = 15;
export const MAX_PARAGON_LEVEL = 100;

export const BOARD = {
  width: 660,
  height: 980,
  cols: 6,
  rows: 8,          // row 0..6 为怪物活动行(row 6为底线前高危红框行)，踏入 row 7 触发近身扑脸重击
  tileSize: 90,
  left: 60,         // 60 + 6 * 90 = 600 (贴合火把石墙内沿)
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

export type BattleMode = 'campaign' | 'endless_tower' | 'daily_bounty';
export type DailyBountyTier = 1 | 2 | 3 | 4;
export type DailyBountyBossId =
  | 'bounty_frost_dragon'
  | 'bounty_ember_minotaur'
  | 'bounty_storm_golem'
  | 'bounty_shadow_lich'
  | 'bounty_astral_pharaoh';

export type ChapterModifierId =
  | 'none'
  | 'frost_vein'       // ❄️ 极寒霜脉：冰系冻结率提升 + 场上生成折射棱镜
  | 'lava_ember'       // 🌋 熔岩狂潮：爆炸范围提升 + 场上生成炼金炸药桶
  | 'storm_magnet'     // ⚡ 雷磁超载：闪电链弹跳+2 + 场上生成秘术倍增门
  | 'prism_labyrinth'  // 🔀 棱镜迷阵：折射棱镜与远古石柱构成弹射走廊
  | 'treasure_trove'   // 💰 秘宝狂欢：贪婪宝箱怪高概率出没，金币掉落 +40%
  | 'shield_fortress'; // 🛡️ 铁壁防线：重甲阵线，侧后方背刺暴伤提升至 170%

// 10种基础/特殊魔球 + 8种双球觉醒合体魔球 = 18种魔球
export type BallKind =
  | 'normal'        // 奥术魔球
  | 'lightning'     // 闪电链球（命中弹跳3目标）
  | 'fire'          // 爆裂火球（3x3爆炸+2回合灼烧）
  | 'ice'           // 冰封寒球（32%概率冰冻1回合，停止攻击与下压）
  | 'laser_h'       // 横向贯穿激光球
  | 'laser_v'       // 纵向贯穿激光球
  | 'split'         // 分裂子母球（首次撞怪分裂2颗迷你球）
  | 'drill'         // 穿透钻头球（无视正面铁盾直线钻穿整列怪）
  | 'blackhole'     // 引力黑洞球（首次命中大范围高伤聚爆）
  | 'sniper'        // 追踪狙击球（撞墙后自动拐向后排射手/萨满/首领）
  | 'blizzard'      // 【觉醒合体：闪电+冰封】极寒雷暴球（4目标连锁雷暴 + 高概率群体冰封）
  | 'meteor'        // 【觉醒合体：火球+分裂】陨星子母弹（命中3x3灼烧爆裂并分裂2颗迷你火球）
  | 'cross_laser'   // 【觉醒合体：横光+纵光】圣十字裁决（命中同时释放整排+整列十字贯穿圣光）
  | 'god_lance'     // 【觉醒合体：钻头+狙击】弑神穿云箭（无视护盾贯穿 + 折返自动锁头首领220%暴伤）
  | 'supernova'     // 【觉醒合体：黑洞+火球】坍缩超新星（强力聚怪 + 大范围日冕核爆 + 漩涡反应）
  | 'frostfire_orb' // 【觉醒合体：冰封+火球】霜火融爆球（瞬发双倍融化爆破 + 霜火减速灼烧）
  | 'railgun_pulse' // 【觉醒合体：闪电+横光】磁轨脉冲球（横贯电磁炮 + 4目标超导连锁雷击）
  | 'magma_drill';  // 【觉醒合体：钻头+火球】熔芯破城钻（破盾钻穿整列 + 熔火尾迹灼烧与高额削韧）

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
  | 'heal_crystal' // 圣泉水晶：每次撞击恢复4%生命(溢出转盾)并充能+4%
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
  turnsLeft: number;
  linkedPropId?: string;
  triggersThisTurn?: number;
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
  clonedGateIds?: string[];
  isCloneGateCopy?: boolean;
  portalUses?: number;
  portalCooldownMs?: number;
  homingRedirects?: number;
  prismHits?: number;
  topReboundPrimed?: boolean;
  /** v7.2: relic_backstab_dagger — pass-through charges primed by a top-wall rebound. */
  daggerPierceLeft?: number;
  isRelicDragonShot?: boolean;
  thunderBracerUsed?: boolean;
  hasPropCrit?: boolean;
  hasPhantomCrit?: boolean;
  tempFrostEnchant?: boolean;
  tempFireEnchant?: boolean;
  gravityRedirected?: boolean;
  gravityPulseBounces?: number;
  flightTimeMs?: number;
  windwalkerBoosted?: boolean;
  returning: boolean;
  active: boolean;
}

export type EliteAffixId =
  | 'aegis_shield' // 🛡️ 秘法圣盾：抵消首次弹珠伤害
  | 'berserk'      // 🔥 血怒狂暴：半血以下加攻加速
  | 'split_brood'  // ♻️ 魔胎分裂：亡语分裂迷你史莱姆
  | 'vampiric'     // 🩸 噬魂汲取：攻击或未受击行军汲取生命
  // v7.2
  | 'iron_hide'    // 🪨 玄铁硬甲：非暴击伤害 -30%
  | 'warded'       // 🔰 元素结界：免疫冰冻
  | 'phalanx'      // 🏛️ 统御方阵：相邻友军受到伤害 -20%
  | 'mana_drain';  // 🌀 噬魔触须：每被命中一次，法师失去 2 点奥义魔力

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
  isRanged: boolean;
  hasFrontShield: boolean;
  isHealer: boolean;
  explodesOnDeath: boolean;
  stoneSkinActive?: boolean;
  blinkReady?: boolean;
  escapeTurnsLeft?: number;
  frostArmorActive?: boolean;
  phaseParityHits?: number;
  voidEvadeReady?: boolean;
  isSpawnedMinion?: boolean;
  isElite?: boolean;
  affixes?: EliteAffixId[];
  divineShield?: boolean;
  berserkTriggered?: boolean;
  superconductTurns?: number;
  arcaneVulnTurns?: number;
  paralyzedTurns?: number;       // ⚡ 雷电麻痹减伤态（攻击力降低 20%）
  bossFreezeResistTurns?: number;// ❄️ 首领连续冰冻抗性递减冷却回合
  breakGauge?: number;
  breakMax?: number;
  bossStunnedTurns?: number;
  bossStunAppliedTurn?: number;
  /** v7.1: break gauge can't be shred again until the boss has taken one real action after a stun. */
  bossBreakImmune?: boolean;
  /** v7.1: count of signature-skill casts, drives the realm echo cadence */
  bossSkillCasts?: number;
  phase2Triggered?: boolean;
  hitThisTurn?: boolean;
  actionCd: number;
  actionPeriod: number;
  bossSlamCols: number[] | null;
  bossTurnCounter: number;
  frozenTurns: number;
  burnTurns: number;
  burnTickDmg: number;
  prevCol: number;
  prevRow: number;
  spawnStaggerIndex: number;
}

export interface EnemyProjectileEntity {
  id: number;
  kind:
    | 'fire_arrow'
    | 'shadow_orb'
    | 'frost_bolt'
    | 'heal_beam'
    | 'boss_boulder'
    | 'boss_magma'
    | 'boss_breath'
    | 'boss_laser'
    | 'boss_sunray';
  fromMonsterId: string;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  x: number;
  y: number;
  progress: number;
  durationMs: number;
  damage: number;
  chillsBall?: boolean;
  healTargetId?: string;
  vampiricHealRatio?: number;
  shieldBreakMult?: number;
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
  title: string;
  deltaChip: string;
  subChip?: string;
  schoolTag?: SkillSchoolTag;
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
  /** v7.2: card rarity — rarer cards show up less often and hit harder (default common) */
  rarity?: 'common' | 'rare' | 'legend';
  /** v7.2: rule-changing card read by the engine via ownedSkills[id]; picked once per run */
  isMechanic?: boolean;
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

export type PetId =
  | 'ice_dragon'
  | 'flame_fox'
  | 'thunder_owl'
  | 'gold_slime'
  // v7.2 (sprites borrowed from monsters until dedicated art lands)
  | 'stone_gargoyle'
  | 'ember_bat'
  | 'star_slime';

// ============================================================================
// 生态位 ①：6 位真正替换上场操控的【多流派秘术法师角色】
// ============================================================================

export type MageHeroId =
  | 'arcane_apprentice'  // ★4 星辉学徒·艾伦 (初始解锁 · 奥术折跃流)
  | 'frost_archmage'     // ★5 凛冬霜语者·瑟琳 (极寒双轨齐射 · 冰雷控场流)
  | 'ember_pyromancer'   // ★5 灰烬炎术士·凯尔 (重炮蓄能爆破 · 劫火连爆流)
  | 'shadow_trickster'   // ★4 暗影诡术师·夜刃 (疾风折返暗刃 · 穿透背刺流)
  | 'storm_warder'       // ★4 雷霆圣裁官·瓦伦 (圣堂矩阵校准 · 护盾激光流)
  | 'void_chronomancer'  // ★5 星界占星师·露娜 (星轨长距预判 · 引力多球流)
  // v7.2 (sprites borrowed from monsters until dedicated art lands)
  | 'tide_siren'         // ★5 潮汐咏者·妮芙 (潮涌护盾 · 冰封控场流) · 第20章
  | 'bone_necromancer'   // ★5 亡语死灵师·莫尔 (亡魂收割 · 斩杀连爆流) · 第20章
  | 'totem_shaman'       // ★4 雷霆图腾·乌鲁 (雷图腾麻痹 · 超导连锁流) · 第12章
  | 'frost_witch_mage';  // ★4 霜咒女巫·薇拉 (冰棺封印 · 冰冻增伤流) · 第12章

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
  level: number;              // 1..60
  stars: 1 | 2 | 3 | 4 | 5;
  shards: number;
}

// ============================================================================
// 生态位 ②：6 部位装备深度（4大套装共鸣 + 战术副词条洗练 + 6件S级传世神装法器）
// ============================================================================

export const MAX_INVENTORY_CAPACITY = 80;

export type GearSlotId = 'staff' | 'robe' | 'ring' | 'crown' | 'bracer' | 'boots';
export type GearTier = 1 | 2 | 3 | 4 | 5;

export const GEAR_TIER_MAX_LEVEL: Record<GearTier, number> = {
  1: 10,
  2: 20,
  3: 30,
  4: 45,
  5: 80,
};

export type GearSetId =
  | 'frost_soul'
  | 'inferno_core'
  | 'arcane_storm'
  | 'shadow_stalker'
  | 'radiant_aegis'
  | 'titan_breaker'
  | 'chrono_weaver'
  | 'verdant_pact'
  // v7.2
  | 'storm_herald'
  | 'bone_reaper'
  | 'beast_bond'
  | 'fortune_seeker';

export type GearAffixKind =
  | 'crit_rate'
  | 'wall_bounce'
  | 'boss_break'
  | 'reaction_dmg'
  | 'flank_dmg'
  | 'ult_charge'
  | 'wave_shield'
  | 'atk_pct'
  // v7.2
  | 'fire_dmg'
  | 'frost_dmg'
  | 'thunder_dmg'
  | 'pierce_dmg'
  | 'pet_dmg'
  | 'kill_heal';

/** v7.2: additive bonuses (0.15 = +15%); killHeal is a share of max HP per kill */
export interface GearExtras {
  fire: number;
  frost: number;
  thunder: number;
  pierce: number;
  pet: number;
  killHeal: number;
}

/** v7.2 out-of-run progression -------------------------------------------- */
export type QuestMetric =
  | 'battles_won'
  | 'monsters_killed'
  | 'bosses_defeated'
  | 'summons'
  | 'upgrades'
  | 'sweeps'
  | 'endless_floors'
  | 'bounties';

export interface QuestState {
  dayKey: string;
  weekKey: string;
  daily: Partial<Record<QuestMetric, number>>;
  weekly: Partial<Record<QuestMetric, number>>;
  claimedDaily: string[];
  claimedWeekly: string[];
  claimedChests: number[];
}

export interface LifetimeStats {
  battlesWon: number;
  monstersKilled: number;
  bossesDefeated: number;
  summons: number;
  upgrades: number;
  relicsObtained: number;
  endlessFloors: number;
}

export interface LoginCalendarState {
  lastClaimDayKey: string;
  /** days claimed in the current 7-day cycle (0..6) */
  cycleDay: number;
}

export interface GearAffix {
  kind: GearAffixKind;
  value: number;
}

export type RelicGearId =
  | 'relic_staff_eternal'
  | 'relic_staff_frostfire'
  | 'relic_robe_astral'
  | 'relic_robe_dragonscale'
  | 'relic_ring_ouroboros'
  | 'relic_ring_phoenix'
  | 'relic_crown_solstice'
  | 'relic_crown_tempest'
  | 'relic_bracer_thunder'
  | 'relic_bracer_gravity'
  | 'relic_boots_phantom'
  | 'relic_boots_windwalker'
  // v7.2
  | 'relic_staff_tidecaller'
  | 'relic_robe_bonelord'
  | 'relic_ring_beastlord'
  | 'relic_crown_fortune'
  | 'relic_bracer_executioner'
  | 'relic_boots_tide';

export interface GearItemData {
  uid: string;
  slot: GearSlotId;
  tier: GearTier;
  level: number;
  locked?: boolean;
  setId?: GearSetId;
  affixes?: GearAffix[];
  relicId?: RelicGearId;
}

// ============================================================================
// 生态位 ③：三系分支秘术天赋树基石 (Keystones) & 原生秘术圣坛祈愿契约
// ============================================================================

export type TalentNodeId =
  | 'might'
  | 'precision'
  | 'giant_slayer'
  | 'arsenal'
  | 'ricochet'
  | 'mana_flow'
  | 'vitality'
  | 'aegis'
  | 'fortune';

export type TalentBranchId = 'destruction' | 'trickery' | 'guardian';

export type TalentKeystoneId =
  | 'keystone_overdrive'
  | 'keystone_chain_bloom'
  | 'keystone_aegis_riposte';

export type SummonBannerId =
  | 'banner_archmages'
  | 'banner_mixed'
  | 'banner_sanctuary'
  | 'banner_relics';

export interface SummonRollItem {
  kind: 'mage' | 'relic_gear' | 'pet' | 'set_gear';
  id: string;
  name: string;
  spritePath: string;
  rarity: 3 | 4 | 5;
  isNew: boolean;
  isRateUp: boolean;
  isSparkFlip: boolean;
  shardsGranted?: number;
  petUpgradedTo?: number;
  embersGranted: number;
  gearGranted?: GearItemData;
  subLabel: string;
}

// ============================================================================
// 生态位 ④：关卡内元素连携反应、12件局内秘术遗物与弹珠工坊奇遇契约
// ============================================================================

export type ElementalReactionKind = 'melt' | 'superconduct' | 'swirl';

export type RunRelicId =
  | 'relic_prism_core'
  | 'relic_storm_coil'
  | 'relic_ember_tinder'
  | 'relic_backstab_dagger'
  | 'relic_aegis_crest'
  | 'relic_chrono_hourglass'
  | 'relic_frost_crown'
  | 'relic_split_prism'
  | 'relic_breaker_hammer'
  | 'relic_vampire_fang'
  | 'relic_mana_chalice'
  | 'relic_portal_compass'
  | 'relic_pierce_quiver'
  | 'relic_inferno_heart'
  | 'relic_frost_heart'
  | 'relic_thunder_heart'
  | 'relic_guardian_heart'
  | 'relic_fission_core'
  | 'relic_boss_hunter'
  | 'relic_lucky_coin'
  | 'relic_second_wind'
  | 'relic_glass_cannon'
  | 'relic_blood_contract'
  | 'relic_hunger_blade';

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
  | 'guide'
  | 'rules'
  | 'balls'
  | 'reactions'
  | 'bestiary'
  | 'mechanics'
  | 'roguelike'
  | 'arsenal';

export type DamageSourceKey =
  | BallKind
  | 'reaction_melt'
  | 'reaction_superconduct'
  | 'reaction_swirl'
  | 'mage_ultimate'
  | 'companion_pet'
  | 'board_prop'
  | 'relic_proc';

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
  | { type: 'boss_slam_dodged'; x: number; y: number; splashDamage: number }
  | {
      type: 'boss_skill_cast';
      bossId: string;
      bossKind: MonsterKind;
      skillLabel: string;
      x: number;
      y: number;
    }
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
  /**
   * v7.1: per-turn engine counters that used to live only in memory. Written into checkpoints so a
   * resumed run keeps the enemy-turn damage cap, march/freeze bookkeeping and once-per-turn guards.
   */
  persistedTurnCounters?: {
    enemyTurnHpLoss: number;
    marchedMonsterIds: string[];
    lastPetSupportTurn: number;
    radiantAegisThunderTurn: number;
  };
  mode: BattleMode;
  chapterId: number;
  realmId: number;
  chapterName: string;
  modifierId: ChapterModifierId;
  boardBgPath: string;
  wave: number;
  maxWaves: number;
  phase: CombatPhase;
  phaseElapsedMs: number;
  phaseDurationMs: number;

  dailyBountyId?: DailyBountyBossId;
  dailyBountyTier?: DailyBountyTier;
  dailyBountyDayKey?: string;
  dailyBountyPowerMult?: number;
  dailyBountyChapterAnchor?: number;

  heroX: number;
  heroPrevX: number;
  firstLandedBallX: number | null;
  heroHp: number;
  heroMaxHp: number;
  /** Max HP at run start; max-HP skill boosts scale off this so they don't compound. */
  baseHeroMaxHp?: number;
  heroShield: number;
  baseBallAtk: number;
  atkMultiplier: number;
  critRate: number;
  wallBounceBonus: number;
  bossDamageBonus: number;
  vampireComboHeal: boolean;
  vampireHealStacks?: number;
  manaOnKillBonus: number;
  robeWaveHealRatio: number;
  goldDropMultiplier: number;
  clutchGateAvailable: boolean;
  chilledBallPenalty: number;

  activeMageId: MageHeroId;
  mageStars: 1 | 2 | 3 | 4 | 5;
  activeSetCounts?: Partial<Record<GearSetId, number>>;
  activeRelicGearIds?: RelicGearId[];
  activeKeystoneIds?: TalentKeystoneId[];
  runRelics: RunRelicId[];

  freezeChanceBonus?: number;
  reactionDamageBonus?: number;
  flankDamageBonus?: number;
  bossBreakMultiplier?: number;
  ultChargeMultiplier?: number;
  waveStartShieldRatio?: number;
  launchIntervalMs?: number;
  gearArmorReduction?: number;
  gearElemDmgBonus?: number;
  gearCritDmgBonus?: number;
  /** v7.2: element/mechanic damage and on-kill heal from the new affixes, sets and S-relics */
  gearExtras?: GearExtras;
  extraWaveTacticalSteps?: number;
  ballTiers?: Partial<Record<BallKind, number>>;

  evadeCharges?: number;
  overchargeTempLightning?: boolean;
  overchargePierceCrit?: boolean;
  isFreeUltVolley?: boolean;
  isFreeWaveAdvance?: boolean;
  barrelExplosionsCount?: number;
  arcaneStormTriggeredThisTurn?: boolean;
  chainBloomUsedThisTurn?: boolean;
  aegisRipostePrimed?: boolean;
  verdantThornTurn?: boolean;
  chronoFreeStepUsedWave?: number;
  windwalkerStepCritPrimed?: boolean;
  killsTowardVampireFang?: number;
  volleyLaunchedCount?: number;
  volleyTotalCount?: number;
  volleyHourglassStartIdx?: number | null;
  pendingArcaneEvent?: PendingArcaneEvent | null;
  /**
   * v7.2: queued run-relic offers (each entry = up to 3 candidate ids). The player picks one from
   * the head of the queue during the aiming phase; firing a volley auto-picks the first candidate.
   */
  pendingRelicChoices?: RunRelicId[][];
  /** Wave/floor index of the last combat relic drop (enforces per-wave dedupe & elite cooldown). */
  lastRelicDropWave?: number;
  /** v7.2: relic_second_wind already fired this run */
  secondWindUsed?: boolean;
  /** v7.2: endless run that skipped ahead starts on this floor (floors below it pay no gold) */
  endlessStartFloor?: number;
  /** v7.2.1: snapshot of save.endlessBestWave when this Endless run began (immune to mid-run checkpointing) */
  endlessBaselineBestWave?: number;
  /** v7.2.1: gems promised by risk-reward events (e.g. cursed_vault) paid on eligible settlement */
  guaranteedEventGems?: number;
  /** v7.2.1: accurate outcome toast set by resolveArcaneEventChoice (e.g. gambler_altar result) */
  lastArcaneEventToast?: string;
  lastDamageCause?: 'ranged' | 'breach' | 'boss_slam' | 'frost';
  tacticalStepsLeft?: number;
  damageBreakdown?: Partial<Record<DamageSourceKey, number>>;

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
  /** Ball deck size at run start; used to cap extra-ball skill offers. */
  startingBallDeckSize?: number;
  /** Ult charge gained from wall/ball bounces during the current volley (capped per volley). */
  volleyBounceMana?: number;
  /** Regular kills this wave that already granted full ult charge (tapers in crowded waves). */
  waveKillChargeCount?: number;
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
  turnShieldRatio?: number;
  goldCollected: number;
  gemsCollected: number;
  crystalsCollected: number;
  monstersKilled: number;
  turnsPlayed: number;

  events: SimVisualEvent[];
}

export interface AimAoeHighlightCell {
  col: number;
  row: number;
  kind: 'powder_keg' | 'star_mirror' | 'gravity_well';
}

export interface AimSecondaryRay {
  from: Vec2;
  to: Vec2;
  kind: 'portal_exit' | 'clone_split';
}

export interface AimLinePreview {
  origin: Vec2;
  aimDir: Vec2;
  segments: Vec2[];
  secondaryRays?: AimSecondaryRay[];
  aoeCells?: AimAoeHighlightCell[];
}

export type TutorialStepId =
  | 'step1_drag_aim'
  | 'step2_bomb_bat'
  | 'step3_sniper_warning'
  | 'step4_skill_pick'
  | 'step5_gear_upgrade'
  | 'completed';

export interface PendingReforgePreview {
  targetUid: string;
  slot: GearSlotId;
  oldAffixes: GearAffix[];
  newAffixes: GearAffix[];
}

export interface PatrolPersistenceState {
  lastClaimAtMs: number;
  quickPatrolDayKey: string;
  quickPatrolsUsed: number;
}

export interface SweepPersistenceState {
  dayKey: string;
  sweepsUsed: number;
}

export interface DailyBountyPersistenceState {
  dayKey: string;
  ticketsUsed: number;
  clearedTiers: DailyBountyTier[];
}

export interface PersistentSave {
  schemaVersion?: number;
  updatedAt?: number;
  metaRngState?: number;
  gachaRngState?: number;
  gold: number;
  gems: number;
  crystals: number;
  unlockedChapter: number;
  selectedChapter: number;
  bestWaves: Record<number, number>;
  chapterStars: Record<number, number>;
  claimedStarMilestones: number[];
  claimedWaveChests?: Record<number, number[]>;
  endlessBestWave: number;

  equipped: Record<GearSlotId, GearItemData | null>;
  inventory: GearItemData[];
  autoSmeltTier1WhenFull?: boolean;
  relicAscendCores?: number;
  pendingReforgePreview?: PendingReforgePreview | null;

  activePetId: PetId | null;
  unlockedPets: Record<PetId, number>;
  talents: Record<TalentNodeId, number>;
  unlockedKeystones?: TalentKeystoneId[];
  paragonLevel?: number;

  activeMageId?: MageHeroId;
  mages?: Partial<Record<MageHeroId, OwnedMageState>>;
  wishScrolls?: number;
  astralEmbers?: number;
  /** Legacy shared pity (pre-v7.1). Read only as a fallback for banners missing from `pityByBanner`. */
  pityCounter?: number;
  /** v7.1+: independent ★5 pity per summon banner. */
  pityByBanner?: Partial<Record<SummonBannerId, number>>;
  totalSummons?: number;
  /** v7.2: daily / weekly quests and activity chests */
  questState?: QuestState;
  /** v7.2: lifetime counters (drive achievements) */
  lifetimeStats?: LifetimeStats;
  claimedAchievementIds?: string[];
  /** v7.2: 7-day login calendar */
  loginState?: LoginCalendarState;

  patrolState?: PatrolPersistenceState;
  sweepState?: SweepPersistenceState;
  dailyChestDayKey?: string;
  dailyBountyState?: DailyBountyPersistenceState;

  discoveredCodexIds?: string[];
  claimedCodexIds?: string[];
  seenTabUnlocks?: string[];
  seenBattleProps?: BoardPropKind[];
  ch1MasteryShown?: boolean;

  tutorialStep: TutorialStepId;
  soundMuted: boolean;
  bgmMuted?: boolean;
  sfxMuted?: boolean;
  lowVfxMode?: boolean;
  hapticsEnabled: boolean;
  showDamageNumbers?: boolean;
  reducedScreenShake?: boolean;
}

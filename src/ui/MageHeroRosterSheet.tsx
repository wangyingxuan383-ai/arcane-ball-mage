import React, { useEffect, useMemo, useRef, useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import { MONSTER_META } from '../core/catalog';
import type { BallKind, MageHeroId, OwnedMageState } from '../core/contracts';
import {
  ALL_MAGE_IDS,
  MAGE_HERO_META,
  MAGE_STAR_SHARD_COSTS,
  computeMageBonusStats,
  computeMageLevelUpCost,
} from '../core/mageArsenalCatalog';
import {
  buildDefaultMagesRecord,
  isSummonTabUnlocked,
  useGameStore,
} from '../store/useGameStore';
import { CoinIcon, CrystalIcon, SoulShardIcon, Star3DIcon } from './GameIcons';
import { JuicyButton } from './JuicyButton';
import { renderEmojiSafeText } from './emojiText';

const BALL_MINI_META: Record<BallKind, { name: string; icon: string }> = {
  normal: { name: '奥术魔球', icon: '🔮' },
  lightning: { name: '闪电魔球', icon: '⚡' },
  fire: { name: '爆裂火球', icon: '🔥' },
  ice: { name: '冰封寒球', icon: '❄️' },
  laser_h: { name: '横扫激光', icon: '💠' },
  laser_v: { name: '天罚光束', icon: '🔷' },
  split: { name: '分裂魔球', icon: '🫧' },
  drill: { name: '破盾钻头', icon: '🔩' },
  blackhole: { name: '引力黑洞', icon: '🌀' },
  sniper: { name: '追踪狙击', icon: '🎯' },
  blizzard: { name: '极寒雷暴', icon: '🌨️' },
  meteor: { name: '陨星子母', icon: '☄️' },
  cross_laser: { name: '圣十字光', icon: '💫' },
  god_lance: { name: '弑神穿云', icon: '🏹' },
  supernova: { name: '坍缩新星', icon: '🌞' },
  frostfire_orb: { name: '霜火融爆球', icon: '🧊' },
  railgun_pulse: { name: '磁轨脉冲球', icon: '⚡' },
  magma_drill: { name: '熔芯破城钻', icon: '🌋' },
};

const MAGE_COMBAT_TRAIT_META: Record<
  MageHeroId,
  { icon: string; chip: string; detail: string }
> = {
  arcane_apprentice: {
    icon: '👟',
    chip: '每波2次奥术闪步',
    detail: '每波可主动施展2次奥术闪步横移避弹，墙体反弹增伤+8%',
  },
  frost_archmage: {
    icon: '❄️',
    chip: '冰冻+15%+碎冰暴击',
    detail: '冰冻触发率+15%，对冰冻或超导碎甲怪暴击+12%·反应伤+20%',
  },
  ember_pyromancer: {
    icon: '🔥',
    chip: '灼烧减攻22%+烈焰护盾',
    detail: '每波与开大获16%烈焰护盾，火系余烬溅射且灼烧怪减攻22%',
  },
  shadow_trickster: {
    icon: '🗡️',
    chip: '疾速穿盾+背刺暴伤',
    detail: '46ms疾风连射倾泻弹幕，常驻暴击+12%·侧后绕后背刺+20%',
  },
  storm_warder: {
    icon: '⚡',
    chip: '每回18%电磁盾+感电减攻',
    detail: '每回刷新18%电磁盾，雷光施加感电减攻20%·持盾削韧+30%',
  },
  void_chronomancer: {
    icon: '🪐',
    chip: '星轨+1段+倍增双分裂',
    detail: '瞄准线+1段反射预判，奥义充能+18%·倍增门双分裂增伤1.5×',
  },
  tide_siren: {
    icon: '🌊',
    chip: '过波潮汐盾+冰冻增伤',
    detail: '每波开局获得8%护盾（★4升至12%），★3对冰冻敌人伤害+20%，★5击杀冰冻敌人回血',
  },
  bone_necromancer: {
    icon: '💀',
    chip: '击杀回能+残血收割',
    detail: '每次击杀额外+1奥义魔力，★3对半血以下敌人+18%，★5击杀射出亡魂飞弹',
  },
  totem_shaman: {
    icon: '🗿',
    chip: '过波护盾+麻痹增伤',
    detail: '每波开局获得6%护盾，★3对麻痹/超导敌人+15%，★5奥义回复15%生命',
  },
  frost_witch_mage: {
    icon: '🧊',
    chip: '冰冻率↑+冰棺碎裂',
    detail: '冰冻概率+8%（★3再+6%），★5对冰冻敌人伤害+20%',
  },
};

interface LevelStepPreview {
  affordableSteps: number;
  displaySteps: number;
  gold: number;
  crystals: number;
}

function computeMageMultiLevelPreview(
  currentLevel: number,
  maxSteps: 1 | 5,
  availGold: number,
  availCrystals: number,
): LevelStepPreview {
  if (currentLevel >= 60) {
    return { affordableSteps: 0, displaySteps: 0, gold: 0, crystals: 0 };
  }

  let lv = currentLevel;
  let goldLeft = availGold;
  let crystalsLeft = availCrystals;
  let spentGold = 0;
  let spentCrystals = 0;
  let affordableSteps = 0;

  for (let i = 0; i < maxSteps && lv < 60; i += 1) {
    const stepCost = computeMageLevelUpCost(lv);
    if (goldLeft < stepCost.gold || crystalsLeft < stepCost.crystals) {
      break;
    }
    goldLeft -= stepCost.gold;
    crystalsLeft -= stepCost.crystals;
    spentGold += stepCost.gold;
    spentCrystals += stepCost.crystals;
    lv += 1;
    affordableSteps += 1;
  }

  if (affordableSteps > 0) {
    return {
      affordableSteps,
      displaySteps: affordableSteps,
      gold: spentGold,
      crystals: spentCrystals,
    };
  }

  // Fallback preview of target steps cost when player cannot afford the next step yet
  const targetSteps = Math.min(maxSteps, 60 - currentLevel);
  let reqGold = 0;
  let reqCrystals = 0;
  for (let i = 0; i < targetSteps; i += 1) {
    const c = computeMageLevelUpCost(currentLevel + i);
    reqGold += c.gold;
    reqCrystals += c.crystals;
  }

  return {
    affordableSteps: 0,
    displaySteps: targetSteps,
    gold: reqGold,
    crystals: reqCrystals,
  };
}

export const MageHeroRosterSheet: React.FC = () => {
  const save = useGameStore((s) => s.save);
  const selectMage = useGameStore((s) => s.selectMage);
  const unlockMageWithShards = useGameStore((s) => s.unlockMageWithShards);
  const levelUpMage = useGameStore((s) => s.levelUpMage);
  const awakenMageStar = useGameStore((s) => s.awakenMageStar);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const openQuickInspect = useGameStore((s) => s.openQuickInspect);

  const activeMageId: MageHeroId = save.activeMageId ?? 'arcane_apprentice';
  const [selectedId, setSelectedId] = useState<MageHeroId>(activeMageId);
  const [heroHopping, setHeroHopping] = useState(false);
  const [rosterToast, setRosterToast] = useState<string | null>(null);
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const isSummonUnlocked = isSummonTabUnlocked(save);

  const hopTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (hopTimerRef.current !== null) window.clearTimeout(hopTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const triggerMageHop = () => {
    if (hopTimerRef.current !== null) {
      window.clearTimeout(hopTimerRef.current);
    }
    setHeroHopping(false);
    window.requestAnimationFrame(() => {
      setHeroHopping(true);
    });
    hopTimerRef.current = window.setTimeout(() => {
      setHeroHopping(false);
      hopTimerRef.current = null;
    }, 560);
  };

  const showToast = (msg: string) => {
    setRosterToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setRosterToast(null);
      toastTimerRef.current = null;
    }, 2300);
  };

  const magesMap = useMemo<Record<MageHeroId, OwnedMageState>>(
    () => ({
      ...buildDefaultMagesRecord(),
      ...(save.mages ?? {}),
    }),
    [save.mages],
  );

  const cur = magesMap[selectedId] ?? magesMap.arcane_apprentice;
  const meta = MAGE_HERO_META[selectedId];
  const combatTrait = MAGE_COMBAT_TRAIT_META[selectedId];
  const isDeployed = cur.unlocked && activeMageId === selectedId;

  const displayBonus = useMemo(() => {
    if (cur.unlocked) {
      return computeMageBonusStats(cur);
    }
    return {
      atk: meta.baseBonusAtkAtUnlock,
      hp: meta.baseBonusHpAtUnlock,
    };
  }, [cur, meta]);

  const starterExtraBalls = useMemo(
    () => meta.getStarterExtraBalls(cur.unlocked ? cur.stars : 1),
    [meta, cur.unlocked, cur.stars],
  );

  const reqStarShards = cur.stars < 5 ? MAGE_STAR_SHARD_COSTS[cur.stars as 1 | 2 | 3 | 4] : 0;
  const canUnlockNow = !cur.unlocked && meta.unlockShards > 0 && cur.shards >= meta.unlockShards;
  const canAwakenStarNow = cur.unlocked && cur.stars < 5 && cur.shards >= reqStarShards;

  const step1Preview = useMemo(
    () => computeMageMultiLevelPreview(cur.level, 1, save.gold, save.crystals),
    [cur.level, save.gold, save.crystals],
  );
  const step5Preview = useMemo(
    () => computeMageMultiLevelPreview(cur.level, 5, save.gold, save.crystals),
    [cur.level, save.gold, save.crystals],
  );

  const handleSelectAvatar = (id: MageHeroId) => {
    soundDirector.unlock();
    soundDirector.playButtonUp();
    setSelectedId(id);
    triggerMageHop();
  };

  const handleDeployMage = () => {
    soundDirector.unlock();
    const ok = selectMage(selectedId);
    if (ok) {
      soundDirector.playStarStamp(2);
      triggerMageHop();
      showToast(`已切换【${meta.name}】上场`);
    }
  };

  const handleUnlockMage = () => {
    soundDirector.unlock();
    const res = unlockMageWithShards(selectedId);
    if (res.ok) {
      soundDirector.playVictoryFanfare();
      triggerMageHop();
    } else {
      soundDirector.playButtonDown();
    }
    showToast(res.label);
  };

  const handleAwakenStar = () => {
    soundDirector.unlock();
    const res = awakenMageStar(selectedId);
    if (res.ok) {
      soundDirector.playVictoryFanfare();
      triggerMageHop();
      showToast(`升星成功：【${meta.name}】晋升至 ★${res.newStars}`);
    } else {
      soundDirector.playButtonDown();
      showToast(`魂晶不足，升至 ★${cur.stars + 1} 需 ${reqStarShards} 枚魂晶`);
    }
  };

  const handleLevelUp = (steps: 1 | 5) => {
    soundDirector.unlock();
    const res = levelUpMage(selectedId, steps);
    if (res.ok) {
      soundDirector.playStarStamp(steps === 5 ? 3 : 1);
      triggerMageHop();
      showToast(`【${meta.shortName}】提升 +${res.steps} 级（Lv.${res.newLevel}/60）`);
    } else {
      soundDirector.playButtonDown();
      showToast('金币或秘术晶石不足，无法继续升级');
    }
  };

  return (
    <div
      data-testid="mage-roster-sheet"
      className="relative flex h-full min-h-0 w-full flex-col gap-2 overflow-hidden rounded-2xl border-[2.5px] border-[#120c24] bg-gradient-to-b from-[#17203f]/96 via-[#111730]/98 to-[#0a0e1f]/98 p-2 shadow-[0_8px_24px_rgba(0,0,0,0.78)]"
    >
      {/* Floating Toast Feedback */}
      {rosterToast && (
        <div
          data-testid="mage-roster-toast"
          className="pointer-events-none absolute inset-x-3 top-2 z-40 flex justify-center"
        >
          <div className="animate-ribbon-slam rounded-2xl border-2 border-amber-300 bg-[#141d3b]/96 px-3.5 py-1.5 text-center shadow-[0_6px_20px_rgba(0,0,0,0.85)]">
            <span className="sc-pill-stroke text-xs text-amber-200">
              {renderEmojiSafeText(rosterToast)}
            </span>
          </div>
        </div>
      )}

      {/* ====================================================================
          1. TOP 10-MAGE 5×2 AVATAR SELECTOR STRIP
         ==================================================================== */}
      <div
        role="tablist"
        aria-label="可操控秘术法师名册"
        className="grid shrink-0 grid-cols-5 gap-1 p-0.5"
      >
        {ALL_MAGE_IDS.map((id) => {
          const mMeta = MAGE_HERO_META[id];
          const mState = magesMap[id];
          const isSelected = id === selectedId;
          const isActiveHero = mState.unlocked && activeMageId === id;
          const nextReq =
            mState.unlocked && mState.stars < 5
              ? MAGE_STAR_SHARD_COSTS[mState.stars as 1 | 2 | 3 | 4]
              : 0;
          const hasReadyDot =
            (!mState.unlocked && mMeta.unlockShards > 0 && mState.shards >= mMeta.unlockShards) ||
            (mState.unlocked && mState.stars < 5 && mState.shards >= nextReq);

          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              data-testid={`mage-tab-${id}`}
              onClick={() => handleSelectAvatar(id)}
              className={`relative flex min-h-[66px] cursor-pointer flex-col items-center justify-between rounded-xl border-2 px-0.5 py-1 transition-all active:scale-95 ${
                isSelected
                  ? 'border-[#fde047] bg-gradient-to-b from-[#2b3968] to-[#162040] shadow-[0_3px_0_#0b0f20,0_0_12px_rgba(250,204,21,0.45)]'
                  : mState.unlocked
                    ? 'border-[#253159] bg-[#131a33]/92 hover:border-sky-400/60'
                    : 'border-[#1b223c] bg-[#0e1326]/88 opacity-85'
              }`}
            >
              {/* Notification Dot when ready to unlock / star-up */}
              {hasReadyDot && (
                <span
                  data-testid={`mage-ready-dot-${id}`}
                  className="animate-badge-pip pointer-events-none absolute -top-1 -right-1 z-20 h-3 w-3 rounded-full border-2 border-[#120c22] bg-gradient-to-b from-[#ff5969] to-[#d9162d]"
                />
              )}

              {/* Active Tag or Rarity Tag */}
              {isActiveHero ? (
                <span className="sc-pill-stroke rounded-full border border-black/80 bg-gradient-to-r from-emerald-500 to-teal-600 px-1 py-0.5 text-[7.5px] leading-none text-amber-100">
                  出战中
                </span>
              ) : (
                <span
                  className={`sc-pill-stroke rounded-full px-1 py-0.5 text-[7.5px] leading-none ${
                    mMeta.rarity === 5
                      ? 'bg-amber-500/25 text-amber-300'
                      : 'bg-purple-500/25 text-purple-200'
                  }`}
                >
                  {mMeta.rarity === 5 ? '传世' : '史诗'}
                </span>
              )}

              {/* Chibi Mage Sprite */}
              <img
                src={mMeta.spritePath}
                alt={mMeta.shortName}
                className={`h-7 w-7 object-contain drop-shadow-[0_3px_4px_rgba(0,0,0,0.75)] ${
                  mState.unlocked ? '' : 'brightness-75 saturate-60'
                }`}
              />

              {/* Short Name + Star / Lock Shard Badge */}
              <div className="flex w-full flex-col items-center leading-none">
                <span className="sc-pill-stroke text-[9.5px] leading-tight text-white">
                  {mMeta.shortName}
                </span>
                {mState.unlocked ? (
                  <span className="mt-0.5 whitespace-nowrap rounded bg-black/55 px-1 py-0.5 text-[8px] leading-none font-black text-amber-300">
                    ★{mState.stars}
                  </span>
                ) : (
                  <span className="mt-0.5 inline-flex items-center justify-center gap-0.5 whitespace-nowrap text-center text-[7.5px] leading-none font-extrabold text-sky-200/95">
                    <span className="sc-emoji text-[7.5px]">🔒</span>
                    <span>
                      {mState.shards}/{mMeta.unlockShards}
                    </span>
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* ====================================================================
          2. PRIMARY HERO STAGE + 2-LINE ULT SUMMARY + COLLAPSIBLE DETAILS
         ==================================================================== */}
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
        {/* ------------------------------------------------------------------
            CARD A: SELECTED MAGE HERO STAGE CARD + 2-LINE ULT SUMMARY
           ------------------------------------------------------------------ */}
        <section
          data-testid="mage-stage-card"
          className="relative shrink-0 overflow-hidden rounded-2xl border-2 border-[#2a3868] bg-gradient-to-br from-[#1f294d] via-[#151d38] to-[#0e1429] p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
        >
          {/* Ambient School Glow */}
          <div
            aria-hidden="true"
            style={{
              background: `radial-gradient(circle at 22% 55%, ${meta.themeColorHex}38 0%, transparent 66%)`,
            }}
            className="pointer-events-none absolute inset-0"
          />

          <div className="relative z-10 flex items-center gap-2.5">
            {/* Left: Animated Chibi Pedestal */}
            <button
              type="button"
              onClick={() => {
                soundDirector.unlock();
                soundDirector.playButtonUp();
                triggerMageHop();
              }}
              className="relative flex h-29 w-24 shrink-0 cursor-pointer flex-col items-center justify-end rounded-2xl border-2 border-white/15 bg-[#0b1024]/80 p-1.5 shadow-inner outline-none active:scale-96"
            >
              <span
                className={`sc-pill-stroke absolute top-1 left-1 z-20 whitespace-nowrap rounded-md border border-black/80 px-1.5 py-0.5 text-[8.5px] leading-none ${
                  meta.rarity === 5
                    ? 'bg-gradient-to-r from-amber-500 to-rose-500 text-white'
                    : 'bg-gradient-to-r from-purple-600 to-indigo-600 text-amber-100'
                }`}
              >
                {meta.rarity === 5 ? '传世大魔导' : '史诗魔导'}
              </span>

              <div
                aria-hidden="true"
                style={{ backgroundColor: meta.themeColorHex }}
                className="pointer-events-none absolute bottom-3 h-14 w-14 rounded-full opacity-25 blur-lg"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute bottom-1.5 h-3 w-16 rounded-full bg-black/75 blur-[1px]"
              />
              <img
                src={meta.spritePath}
                alt={meta.name}
                className={`relative z-10 mb-1 h-20 w-20 object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.8)] ${
                  heroHopping ? 'animate-mage-hop' : 'animate-mage-breathe'
                } ${cur.unlocked ? '' : 'brightness-85'}`}
              />
            </button>

            {/* Right: Hero Identity, Level, Bonus Chips & Deploy CTA */}
            <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
              {/* Top Row: Name + School Badge + [?] Quick Inspect (>=44x44px) */}
              <div className="flex items-start justify-between gap-1.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="inline-flex items-center gap-0.5 rounded-full border border-black/80 bg-[#0d142c] px-2 py-0.5 text-[10px]">
                      <span className="sc-emoji">{meta.schoolBadgeIcon}</span>
                      <span className="sc-pill-stroke text-cyan-200">{meta.schoolLabel}</span>
                    </span>
                    <span className="sc-pill-stroke rounded-full border border-amber-400/40 bg-amber-950/60 px-1.5 py-0.5 text-[9.5px] text-amber-200">
                      {meta.title}
                    </span>
                  </div>
                  <h2 className="sc-title-stroke mt-0.5 truncate text-base text-white">
                    {meta.name}
                  </h2>
                </div>

                <JuicyButton
                  data-testid="btn-mage-quick-inspect"
                  variant="slate"
                  size="icon"
                  aria-label={`查看${meta.name}详情`}
                  onClick={() => openQuickInspect(`mage:${selectedId}`)}
                  className="min-h-[44px] min-w-[44px] shrink-0"
                  faceClassName="min-h-[38px] min-w-[44px] px-2 py-1"
                >
                  <span className="text-sm font-black text-sky-200">?</span>
                </JuicyButton>
              </div>

              {/* Level & +ATK / +HP Bonus Stat Chips + v6 Active Combat Trait */}
              <div className="flex flex-wrap items-center gap-1">
                <span className="sc-pill-stroke rounded-lg border border-black/80 bg-[#0d1328] px-2 py-0.5 text-[10.5px] text-sky-200">
                  Lv.{cur.level}/60
                </span>
                <span className="inline-flex items-center gap-0.5 rounded-lg border border-black/80 bg-[#2b1b2e] px-2 py-0.5 text-[10.5px]">
                  <span className="sc-emoji text-[10px]">⚔️</span>
                  <span className="sc-pill-stroke text-amber-200">
                    +{displayBonus.atk} 攻击
                  </span>
                </span>
                <span className="inline-flex items-center gap-0.5 rounded-lg border border-black/80 bg-[#152d24] px-2 py-0.5 text-[10.5px]">
                  <span className="sc-emoji text-[10px]">❤️</span>
                  <span className="sc-pill-stroke text-emerald-300">
                    +{displayBonus.hp} 生命
                  </span>
                </span>
              </div>

              {/* v6 Active Combat Trait Highlight Pill */}
              <div
                data-testid="mage-combat-trait-chip"
                className="inline-flex w-fit max-w-full items-center gap-1 rounded-lg border border-cyan-300/65 bg-gradient-to-r from-[#0e2a47] via-[#172554] to-[#2e1065] px-2 py-0.5 shadow-xs"
              >
                <span className="sc-emoji text-[10.5px]">{combatTrait.icon}</span>
                <span className="sc-pill-stroke truncate text-[10.5px] text-cyan-200">
                  特质 · {combatTrait.chip}
                </span>
              </div>

              {/* Deploy + Quick Level-Up / Star-Up / Unlock / Go-to-Summon Status Action */}
              <div className="flex flex-col gap-1.5 pt-0.5">
                {cur.unlocked ? (
                  <>
                    <div className="flex items-center gap-1.5">
                      {isDeployed ? (
                        <div
                          data-testid="btn-mage-active"
                          className="flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 border-amber-300/80 bg-gradient-to-r from-[#065f46] via-[#047857] to-[#065f46] px-2 py-1.5 shadow-[0_3px_0_#022c22]"
                        >
                          <span className="sc-emoji text-xs">👑</span>
                          <span className="sc-pill-stroke text-[11.5px] text-amber-200">
                            当前上场操控中
                          </span>
                        </div>
                      ) : (
                        <JuicyButton
                          data-testid="btn-select-mage"
                          variant="green"
                          size="sm"
                          onClick={handleDeployMage}
                          className="min-h-[44px] min-w-0 flex-1"
                          faceClassName="min-h-[38px] px-2 py-1 whitespace-nowrap"
                          labelClassName="gap-1 text-[11.5px] whitespace-nowrap"
                        >
                          <span className="sc-emoji text-xs">⚡</span>
                          <span>切换上场</span>
                        </JuicyButton>
                      )}

                      {cur.level < 60 && (
                        <JuicyButton
                          data-testid="btn-quick-levelup-mage"
                          variant={step1Preview.affordableSteps > 0 ? 'blue' : 'slate'}
                          size="sm"
                          onClick={() => handleLevelUp(1)}
                          className="min-h-[44px] shrink-0"
                          faceClassName="min-h-[38px] px-2.5 py-1 whitespace-nowrap"
                          labelClassName="gap-1 text-xs whitespace-nowrap"
                        >
                          <span className="sc-emoji text-xs">⬆️</span>
                          <span>升级</span>
                        </JuicyButton>
                      )}
                    </div>

                    {canAwakenStarNow && (
                      <JuicyButton
                        data-testid={
                          detailsExpanded ? 'btn-quick-awaken-star' : 'btn-awaken-mage-star'
                        }
                        variant="gold"
                        size="sm"
                        onClick={handleAwakenStar}
                        className="min-h-[44px] w-full"
                        faceClassName="min-h-[38px] px-2.5 py-1 whitespace-nowrap"
                        labelClassName="gap-1 text-xs whitespace-nowrap"
                      >
                        <span className="sc-emoji text-xs">🌟</span>
                        <span>
                          升星 ★{cur.stars}➔★{cur.stars + 1} ({cur.shards}/{reqStarShards})
                        </span>
                      </JuicyButton>
                    )}
                  </>
                ) : canUnlockNow ? (
                  <JuicyButton
                    data-testid="btn-unlock-mage"
                    variant="gold"
                    size="sm"
                    onClick={handleUnlockMage}
                    className="min-h-[44px] w-full"
                    faceClassName="min-h-[38px] px-3 py-1"
                    labelClassName="text-xs"
                  >
                    <span className="sc-emoji">🔓</span>
                    <span>
                      解锁 ({cur.shards}/{meta.unlockShards})
                    </span>
                  </JuicyButton>
                ) : (
                  <JuicyButton
                    data-testid="btn-goto-summon"
                    variant="purple"
                    size="sm"
                    onClick={() => {
                      soundDirector.unlock();
                      if (!isSummonUnlocked) {
                        soundDirector.playButtonDown();
                        showToast('通关第 3 章解锁【星界祈愿】');
                        return;
                      }
                      soundDirector.playButtonUp();
                      setActiveTab('summon');
                    }}
                    className="min-h-[44px] w-full"
                    faceClassName="min-h-[38px] px-3 py-1"
                    labelClassName="text-xs"
                  >
                    <span className="sc-emoji">🔮</span>
                    <span>
                      前往祈愿获取 (魂晶 {cur.shards}/{meta.unlockShards})
                    </span>
                  </JuicyButton>
                )}
              </div>
            </div>
          </div>

          {/* Crisp 2-Line Exclusive Ultimate Summary Card */}
          <div
            data-testid="mage-ult-summary-card"
            className="relative z-10 mt-2.5 rounded-xl border border-amber-400/40 bg-[#0d132b]/90 px-2.5 py-2"
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs">
                <span className="sc-emoji text-xs">{meta.ultIcon}</span>
                <span className="sc-pill-stroke text-amber-200">
                  专属奥义 · {meta.ultName}
                </span>
              </span>
              <span className="sc-pill-stroke whitespace-nowrap rounded-full border border-sky-400/40 bg-sky-950/75 px-2 py-0.5 text-[9.5px] text-sky-200">
                100% 释放 / 200% 超载
              </span>
            </div>
            <p className="mt-1 line-clamp-2 text-[11px] leading-snug font-bold text-slate-200">
              {renderEmojiSafeText(meta.ultNormalDesc)}
            </p>
          </div>
        </section>

        {/* Collapsible Secondary Breakdown Toggle Button */}
        <button
          type="button"
          data-testid="btn-toggle-mage-details"
          aria-expanded={detailsExpanded}
          onClick={() => {
            soundDirector.unlock();
            soundDirector.playButtonUp();
            setDetailsExpanded((prev) => !prev);
          }}
          className="flex min-h-[44px] w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 border-[#263462] bg-[#131b36]/95 px-3 py-2 text-xs font-extrabold text-sky-200 shadow-[0_3px_0_#090d1d] transition-transform active:scale-98"
        >
          {detailsExpanded ? (
            <span>收起详情 ▴</span>
          ) : (
            <>
              <span className="sc-emoji text-sm">📖</span>
              <span>展开流派机制与升星详情 ▾</span>
            </>
          )}
        </button>

        {detailsExpanded && (
          <div className="flex flex-col gap-2">
            {/* ------------------------------------------------------------------
                CARD B: 流派发射机制 & 初始专属魔球 + 克制首领卡
               ------------------------------------------------------------------ */}
            <section
              data-testid="mage-playstyle-card"
              className="shrink-0 rounded-2xl border-2 border-[#23305a] bg-[#121933]/95 p-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-1">
                <div className="flex items-center gap-1.5">
                  <span className="sc-emoji text-sm">🎯</span>
                  <h3 className="sc-text-stroke text-xs text-sky-200">
                    流派发射机制 · {meta.launchStyleTitle}
                  </h3>
                </div>
                <div className="flex items-center gap-1">
                  <span className="sc-pill-stroke rounded-full border border-sky-400/50 bg-sky-950/80 px-2 py-0.5 text-[9.5px] text-cyan-200">
                    射速间隔 {meta.launchIntervalMs}ms
                  </span>
                  {meta.aimExtraBounces > 0 && (
                    <span className="sc-pill-stroke rounded-full border border-purple-400/60 bg-purple-950/80 px-2 py-0.5 text-[9.5px] text-purple-200">
                      瞄准+{meta.aimExtraBounces}段反射
                    </span>
                  )}
                </div>
              </div>

              <p className="mt-1 text-[11px] leading-snug font-bold text-slate-200">
                {renderEmojiSafeText(meta.launchStyleDesc)}
              </p>

              {/* v6 Active Combat Trait Banner */}
              <div className="mt-1.5 flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-950/35 px-2.5 py-1.5 text-[10.5px]">
                <span className="sc-emoji shrink-0 text-xs">{combatTrait.icon}</span>
                <span className="font-bold text-cyan-100">
                  {renderEmojiSafeText(`实战特质：${combatTrait.detail}`)}
                </span>
              </div>

              {/* Starter Exclusive Balls Row */}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-white/10 bg-[#0b1022]/90 px-2.5 py-1.5">
                <div className="flex items-center gap-1">
                  <span className="sc-emoji text-xs">🔮</span>
                  <span className="sc-pill-stroke text-[10.5px] text-amber-200">
                    {meta.starterBallsDesc}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {starterExtraBalls.length > 0 ? (
                    starterExtraBalls.map((bKind, idx) => {
                      const bMeta = BALL_MINI_META[bKind];
                      return (
                        <button
                          key={`${bKind}_${idx}`}
                          type="button"
                          onClick={() => openQuickInspect(`ball:${bKind}`)}
                          className="relative inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-sky-400/45 bg-[#162244] px-2.5 py-1 text-[10px] active:scale-95"
                        >
                          <span className="sc-emoji text-[10px]">{bMeta.icon}</span>
                          <span className="sc-pill-stroke text-white">{bMeta.name}</span>
                        </button>
                      );
                    })
                  ) : (
                    <span className="text-[10px] font-bold text-slate-300">
                      升至★2解锁开局追踪狙击球+破盾钻头
                    </span>
                  )}
                </div>
              </div>

              {/* Strong Against Bosses Row */}
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-emerald-400/25 bg-emerald-950/30 px-2.5 py-1.5">
                <span className="sc-pill-stroke text-[10px] text-emerald-300">
                  <span className="sc-emoji">👑</span> 克制首领 (+25% 伤害)：
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {meta.strongAgainstBosses.map((bossKind) => {
                    const boss = MONSTER_META[bossKind];
                    return (
                      <button
                        key={bossKind}
                        type="button"
                        data-testid={`mage-counter-boss-${bossKind}`}
                        onClick={() => openQuickInspect(`monster:${bossKind}`)}
                        className="relative inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-amber-400/50 bg-[#111932] px-2 py-1 active:scale-95"
                      >
                        <img
                          src={boss.spritePath}
                          alt={boss.name}
                          className="h-5 w-5 object-contain"
                        />
                        <span className="sc-pill-stroke text-[10px] text-amber-100">
                          {boss.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* ------------------------------------------------------------------
                CARD C: 专属奥义完整说明 (100% 标准释放 vs 200% 超载解放)
               ------------------------------------------------------------------ */}
            <section
              data-testid="mage-ultimate-card"
              className="shrink-0 rounded-2xl border-2 border-amber-400/50 bg-gradient-to-b from-[#1e1a3a] to-[#11142b] p-2.5"
            >
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1.5">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-amber-300/70 bg-black/60 text-sm">
                    <span className="sc-emoji">{meta.ultIcon}</span>
                  </span>
                  <h3 className="sc-text-stroke text-xs text-amber-200">
                    奥义详情 · {meta.ultName}
                  </h3>
                </div>
                <span className="sc-pill-stroke rounded-full border border-fuchsia-400/50 bg-fuchsia-950/70 px-2 py-0.5 text-[9.5px] text-fuchsia-200">
                  双段蓄能
                </span>
              </div>

              <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {/* 100% Standard Cast */}
                <div className="rounded-xl border border-sky-400/45 bg-[#0c1631]/90 p-2">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="sc-pill-stroke rounded-full bg-sky-600 px-2 py-0.5 text-[9.5px] text-white">
                      100% 标准释放
                    </span>
                    <span className="text-[9.5px] font-extrabold text-sky-300">满 100% 可释放</span>
                  </div>
                  <p className="text-[11px] leading-snug font-bold text-sky-100">
                    {renderEmojiSafeText(meta.ultNormalDesc)}
                  </p>
                </div>

                {/* 200% Overcharge Cast */}
                <div className="rounded-xl border border-amber-400/65 bg-gradient-to-br from-[#2c1912]/90 to-[#1f1128]/95 p-2">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="sc-pill-stroke rounded-full bg-gradient-to-r from-amber-500 to-rose-600 px-2 py-0.5 text-[9.5px] text-white">
                      200% 超载解放
                    </span>
                    <span className="text-[9.5px] font-extrabold text-amber-300">满 200% 强化</span>
                  </div>
                  <p className="text-[11px] leading-snug font-bold text-amber-100">
                    {renderEmojiSafeText(meta.ultOverchargeDesc)}
                  </p>
                </div>
              </div>
            </section>

            {/* ------------------------------------------------------------------
                CARD D: ★1 ➔ ★5 魂晶升星节点 & 升级/升星培养面板
               ------------------------------------------------------------------ */}
            <section
              data-testid="mage-star-nodes-card"
              className="shrink-0 rounded-2xl border-2 border-[#293563] bg-[#111831]/95 p-2.5"
            >
              <div className="mb-1.5 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Star3DIcon size={18} lit={true} uid={`mage_star_hdr_${selectedId}`} />
                  <h3 className="sc-text-stroke text-xs text-amber-200">
                    ★1 ➔ ★5 升星节点
                  </h3>
                </div>
                <span className="sc-pill-stroke rounded-full bg-black/55 px-2 py-0.5 text-[10px] text-amber-300">
                  当前 ★{cur.stars}/5
                </span>
              </div>

              {/* 5 Star Milestone Rows */}
              <div className="flex flex-col gap-1">
                {meta.starNodes.map((nodeDesc, idx) => {
                  const starNum = (idx + 1) as 1 | 2 | 3 | 4 | 5;
                  const isLit = cur.unlocked && cur.stars >= starNum;
                  const isNextTarget =
                    (cur.unlocked && starNum === cur.stars + 1) || (!cur.unlocked && starNum === 1);

                  return (
                    <div
                      key={starNum}
                      data-testid={`mage-star-node-${starNum}`}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] transition-colors ${
                        isLit
                          ? 'border-emerald-400/55 bg-emerald-950/40 text-emerald-100'
                          : isNextTarget
                            ? 'border-amber-300/80 bg-amber-950/45 text-amber-100 shadow-[0_0_10px_rgba(251,191,36,0.2)]'
                            : 'border-white/10 bg-[#0b1020]/75 text-slate-400'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <Star3DIcon
                          size={15}
                          lit={isLit}
                          uid={`node_${selectedId}_${starNum}`}
                        />
                        <span className="leading-snug font-bold">
                          {renderEmojiSafeText(nodeDesc)}
                        </span>
                      </div>

                      {isLit ? (
                        <span className="sc-pill-stroke shrink-0 rounded-full bg-emerald-600/90 px-1.5 py-0.5 text-[9px] text-white">
                          已激活
                        </span>
                      ) : isNextTarget ? (
                        <span className="sc-pill-stroke shrink-0 rounded-full bg-amber-500 px-1.5 py-0.5 text-[9px] text-white">
                          下一阶
                        </span>
                      ) : (
                        <span className="shrink-0 text-[9.5px] font-bold text-slate-500">
                          ★{starNum}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Soul Shard Progress Bar + Awaken Star CTA */}
              <div className="mt-2.5 rounded-xl border border-sky-400/35 bg-[#0a0f22]/95 p-2">
                {cur.unlocked && cur.stars >= 5 ? (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <SoulShardIcon size={18} />
                      <span className="sc-pill-stroke text-xs text-amber-300">
                        已达 ★5 满星（剩余魂晶 {cur.shards}）
                      </span>
                    </div>
                    <span className="sc-pill-stroke rounded-full border border-amber-300 bg-amber-600/80 px-2.5 py-0.5 text-[10px] text-white">
                      MAX 满星
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span className="inline-flex items-center gap-1 font-extrabold text-sky-200">
                        <SoulShardIcon size={15} />
                        <span>
                          {meta.shortName}魂晶：{cur.shards} /{' '}
                          {cur.unlocked ? reqStarShards : meta.unlockShards}
                        </span>
                      </span>
                      <span className="font-bold text-amber-200">
                        {cur.unlocked
                          ? `升星后 +${meta.atkPerStar}攻 / +${meta.hpPerStar}血`
                          : '集齐魂晶可解锁'}
                      </span>
                    </div>

                    <div className="relative h-2.5 w-full overflow-hidden rounded-full border border-black bg-[#151d38] p-0.5">
                      <div
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(
                              4,
                              (cur.shards /
                                Math.max(1, cur.unlocked ? reqStarShards : meta.unlockShards)) *
                                100,
                            ),
                          )}%`,
                        }}
                        className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] via-[#a855f7] to-[#facc15] transition-all duration-300"
                      />
                    </div>

                    {cur.unlocked ? (
                      <JuicyButton
                        data-testid="btn-awaken-mage-star"
                        variant={canAwakenStarNow ? 'gold' : 'slate'}
                        size="sm"
                        disabled={!canAwakenStarNow}
                        onClick={handleAwakenStar}
                        className="mt-0.5 min-h-[44px] w-full"
                        faceClassName="min-h-[44px] px-3 py-1"
                        labelClassName="text-xs"
                      >
                        <span className="sc-emoji">🌟</span>
                        <span>
                          升星 (★{cur.stars} ➔ ★{cur.stars + 1} · 需 {reqStarShards} 魂晶)
                        </span>
                      </JuicyButton>
                    ) : null}
                  </div>
                )}
              </div>

              {/* Mage Level Up Buttons (+1 Level & +5 Levels with exact Gold & Crystal cost) */}
              <div className="mt-2 grid grid-cols-2 gap-2">
                <JuicyButton
                  data-testid="btn-levelup-mage-1"
                  variant={cur.unlocked && step1Preview.affordableSteps > 0 ? 'blue' : 'slate'}
                  size="sm"
                  disabled={!cur.unlocked || cur.level >= 60 || step1Preview.affordableSteps === 0}
                  onClick={() => handleLevelUp(1)}
                  className="min-h-[52px] w-full"
                  faceClassName="min-h-[46px] px-2 py-1"
                  labelClassName="flex-col !gap-0.5"
                >
                  <span className="inline-flex items-center gap-1 text-xs">
                    <span className="sc-emoji">⬆️</span>
                    <span>{cur.level >= 60 ? '已满级 Lv.60' : '升级'}</span>
                  </span>
                  {cur.level < 60 && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-2 py-0.5 text-[10px] text-amber-200">
                      <span className="inline-flex items-center gap-0.5">
                        <CoinIcon size={12} />
                        <span>{step1Preview.gold}</span>
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-fuchsia-200">
                        <CrystalIcon size={12} />
                        <span>{step1Preview.crystals}</span>
                      </span>
                    </span>
                  )}
                </JuicyButton>

                <JuicyButton
                  data-testid="btn-levelup-mage-5"
                  variant={cur.unlocked && step5Preview.affordableSteps > 0 ? 'purple' : 'slate'}
                  size="sm"
                  disabled={!cur.unlocked || cur.level >= 60 || step5Preview.affordableSteps === 0}
                  onClick={() => handleLevelUp(5)}
                  className="min-h-[52px] w-full"
                  faceClassName="min-h-[46px] px-2 py-1"
                  labelClassName="flex-col !gap-0.5"
                >
                  <span className="inline-flex items-center gap-1 text-xs">
                    <span className="sc-emoji">⚡</span>
                    <span>{cur.level >= 60 ? '已满级 Lv.60' : '连升5级'}</span>
                  </span>
                  {cur.level < 60 && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-2 py-0.5 text-[10px] text-amber-200">
                      <span className="inline-flex items-center gap-0.5">
                        <CoinIcon size={12} />
                        <span>{step5Preview.gold}</span>
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-fuchsia-200">
                        <CrystalIcon size={12} />
                        <span>{step5Preview.crystals}</span>
                      </span>
                    </span>
                  )}
                </JuicyButton>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};

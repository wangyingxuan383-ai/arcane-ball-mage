import React, { useEffect, useRef, useState } from 'react';
import { soundDirector } from '../../audio/SoundDirector';
import {
  CHAPTER_CONFIGS,
  TIER_META,
  getGearDisplayName,
  getGearIconPath,
} from '../../core/catalog';
import {
  type CombatRunState,
  type MageHeroId,
  type MonsterEntity,
  TOTAL_CAMPAIGN_CHAPTERS,
} from '../../core/contracts';
import { MAGE_HERO_META } from '../../core/mageArsenalCatalog';
import {
  type SettlementSummary,
  isMagesTabUnlocked,
  isTalentsTabUnlocked,
  useGameStore,
} from '../../store/useGameStore';
import { renderEmojiSafeText } from '../emojiText';
import {
  CoinIcon,
  CrystalIcon,
  GemIcon,
  NextIcon,
  RetryIcon,
  Star3DIcon,
  TicketIcon,
} from '../GameIcons';
import { JuicyButton } from '../JuicyButton';
import { DamageBreakdownPanel } from './BattlePauseAndDrawer';

const CHAPTER_FIRST_CLEAR_UNLOCK_HINTS: Record<number, string> = {
  1: '✨ 新功能解锁：装备金币强化 · 奥术魔戒槽位 · 每日秘宝金箱！',
  2: '✨ 新功能解锁：法师殿堂 · 星界巡逻 · 贤者头冠槽位 · 词缀/精英战！',
  3: '✨ 新功能解锁：星界祈愿圣坛（纯法师池+万象混合池）· 符文护腕 · 赠 5 张祈愿券！',
  4: '✨ 新功能解锁：秘术天赋石板 · 疾风魔靴槽位！',
  5: '✨ 新功能解锁：元素契约魔宠（赠冰晶幼龙 Lv.1）· 魔宠圣坛 · 每日元素悬赏(T1/T2)！',
  7: '✨ 新功能解锁：传世纯神装锻造池 · 每日元素悬赏 3 阶炼狱！',
  9: '✨ 新功能解锁：无尽魔塔 · 法则基石 · 安全洗练与套装转换 · 每日悬赏 4 阶神话！',
};

function easeOutExpo(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c >= 1 ? 1 : 1 - Math.pow(2, -10 * c);
}

function getDefeatTacticalAdvice(
  cause: 'ranged' | 'breach' | 'boss_slam' | 'frost' | undefined,
  monsters: readonly MonsterEntity[],
  showSchoolAffinity: boolean,
): { icon: string; title: string; tip: string } {
  if (cause === 'ranged') {
    return {
      icon: '🏹',
      title: '战败复盘：后排远程集火',
      tip: '亮红标的射手本回合必开火！优先用追踪狙击球、纵向激光或穿空间虫洞绕后斩首。',
    };
  }
  if (cause === 'boss_slam') {
    return {
      icon: '👑',
      title: '战败复盘：首领3列重击与绝技',
      tip: '首领每回合交替释放【3列重击】与【招牌主动技能】！闪步出红区仅受25%余震，或击碎星辰韧性条当场断招瘫痪！',
    };
  }
  if (cause === 'frost') {
    return {
      icon: '❄️',
      title: '战败复盘：寒霜压制失守',
      tip: '寒霜女巫会削减发球数！优先用专属奥义冰封打断，或撞击圣泉水晶回复血盾。',
    };
  }
  const hasBoss = monsters.some((m) => m.isBoss || m.isMiniBoss);
  if (hasBoss) {
    return {
      icon: '👑',
      title: '战败复盘：巨型首领压境',
      tip: showSchoolAffinity
        ? '派出克制流派法师享 1.25× 增伤，击破首领星辰韧性条可触发 175% 瘫痪易伤！'
        : '绕后或触发元素反应击碎首领星辰韧性条，可打断蓄力并触发 175% 瘫痪易伤！',
    };
  }
  const hasShield = monsters.some((m) => m.hasFrontShield);
  if (hasShield) {
    return {
      icon: '🛡️',
      title: '战败复盘：重盾阵线推进',
      tip: '正打铁盾减伤70%！打左右石墙或穿虫洞绕后可触发 145%+ 背刺暴击！',
    };
  }
  return {
    icon: '🔀',
    title: '战败复盘：怪群突破底线',
    tip: '瞄准石墙缝隙将弹珠送入怪群顶壁走廊反复弹射，配合冰火融化清场！',
  };
}

export interface BattleEndModalsProps {
  activeRun: CombatRunState;
  activeMageIdFallback: MageHeroId;
  initialEndlessBestWave: number;
  settleBattleRun: (
    outcome: 'victory' | 'defeat',
    run: CombatRunState,
  ) => SettlementSummary;
  onStartNextChapter: (nextChapterId: number) => void;
  onRetryBattle: () => void;
  onReturnToHome: (
    tab?: 'adventure' | 'mages' | 'summon' | 'gear' | 'talents',
  ) => void;
}

export const BattleEndModals: React.FC<BattleEndModalsProps> = ({
  activeRun,
  activeMageIdFallback,
  initialEndlessBestWave,
  settleBattleRun,
  onStartNextChapter,
  onRetryBattle,
  onReturnToHome,
}) => {
  const save = useGameStore((s) => s.save);
  const [victoryElapsedMs, setVictoryElapsedMs] = useState(0);
  const [settlement, setSettlement] = useState<SettlementSummary | null>(null);
  const [showDamageMeter, setShowDamageMeter] = useState(false);
  const playedStarsRef = useRef<Set<number>>(new Set());
  const victoryStartedRef = useRef(false);
  const defeatStartedRef = useRef(false);
  const prevEndlessBestRef = useRef<number>(initialEndlessBestWave);

  const phase = activeRun.phase;

  // 2,350ms Staged Victory Ceremony choreography
  useEffect(() => {
    if (phase !== 'victory_ceremony') return;

    const summary = settleBattleRun('victory', activeRun);
    setSettlement(summary);

    if (!victoryStartedRef.current) {
      victoryStartedRef.current = true;
      playedStarsRef.current.clear();
      soundDirector.playVictoryFanfare();
    }

    const startPerf = performance.now();
    let rafId = 0;

    const stepCeremony = (now: number) => {
      const elapsed = Math.min(2350, now - startPerf);
      setVictoryElapsedMs((prev) => (prev >= 2350 ? 2350 : elapsed));

      const starThresholds: ReadonlyArray<{ idx: 1 | 2 | 3; atMs: number }> = [
        { idx: 1, atMs: 800 },
        { idx: 2, atMs: 1050 },
        { idx: 3, atMs: 1340 },
      ];
      for (const s of starThresholds) {
        if (
          s.idx <= summary.earnedStars &&
          elapsed >= s.atMs &&
          !playedStarsRef.current.has(s.idx)
        ) {
          playedStarsRef.current.add(s.idx);
          soundDirector.playStarStamp(s.idx);
        }
      }

      if (elapsed < 2350) {
        rafId = window.requestAnimationFrame(stepCeremony);
      }
    };

    rafId = window.requestAnimationFrame(stepCeremony);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeRun, phase, settleBattleRun]);

  // 850ms Dignified Defeat / Endless / Daily Bounty Settlement & cadence
  useEffect(() => {
    if (phase !== 'defeat_screen') return;
    const summary = settleBattleRun('defeat', activeRun);
    setSettlement(summary);
    if (!defeatStartedRef.current) {
      defeatStartedRef.current = true;
      soundDirector.playDefeatCadence();
    }
  }, [activeRun, phase, settleBattleRun]);

  if (phase !== 'victory_ceremony' && phase !== 'defeat_screen') {
    return null;
  }

  const isEndlessMode = activeRun.mode === 'endless_tower';
  const isDailyBountyMode = activeRun.mode === 'daily_bounty';
  const shardMageId: MageHeroId =
    settlement?.targetShardMageId ?? activeRun.activeMageId ?? activeMageIdFallback;
  const shardMageMeta =
    MAGE_HERO_META[shardMageId] ?? MAGE_HERO_META.arcane_apprentice;

  const handleSkipVictoryCeremony = () => {
    if (victoryElapsedMs < 900 || !settlement) return;
    if (victoryElapsedMs >= 2350) return;

    for (
      let idx = 1 as 1 | 2 | 3;
      idx <= settlement.earnedStars;
      idx = (idx + 1) as 1 | 2 | 3
    ) {
      if (!playedStarsRef.current.has(idx)) {
        playedStarsRef.current.add(idx);
        soundDirector.playStarStamp(idx);
      }
    }
    setVictoryElapsedMs(2350);
  };

  // Victory reward count-up calculation (1340ms -> 2040ms)
  const countUpProgress = easeOutExpo((victoryElapsedMs - 1340) / 700);
  const totalVictoryGold = settlement?.totalGoldGain ?? activeRun.goldCollected;
  const totalVictoryGems = settlement?.totalGemGain ?? activeRun.gemsCollected;
  const totalVictoryCrystals =
    settlement?.totalCrystalGain ?? (activeRun.crystalsCollected ?? 0);
  const bonusScrolls = settlement?.bonusScrolls ?? 0;
  const mageShardsGained = settlement?.mageShardsGained ?? 0;
  const overflowEmbersGained = settlement?.overflowEmbersGained ?? 0;
  const ascendCoresGained = settlement?.ascendCoresGained ?? 0;
  const droppedGear = settlement?.droppedGear;

  const displayedVictoryGold = Math.round(totalVictoryGold * countUpProgress);
  const displayedVictoryGems = Math.round(totalVictoryGems * countUpProgress);
  const displayedVictoryCrystals = Math.round(totalVictoryCrystals * countUpProgress);
  const earnedStars = settlement?.earnedStars ?? 3;
  const maxCampaignChapters = CHAPTER_CONFIGS.length || TOTAL_CAMPAIGN_CHAPTERS;
  const hasNextChapter =
    activeRun.mode === 'campaign' && activeRun.chapterId < maxCampaignChapters;

  const renderSettlementBonusChips = () => {
    if (
      mageShardsGained <= 0 &&
      overflowEmbersGained <= 0 &&
      ascendCoresGained <= 0 &&
      bonusScrolls <= 0 &&
      !droppedGear
    ) {
      return null;
    }

    return (
      <div className="mb-2.5 flex w-full flex-col items-center gap-1.5">
        {mageShardsGained > 0 && (
          <div
            data-testid="settlement-mage-shards-pill"
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-cyan-300/65 bg-[#15223d] px-3 py-0.5 text-[11px]"
          >
            <span className="sc-emoji">{shardMageMeta.schoolBadgeIcon}</span>
            <span className="sc-pill-stroke text-cyan-200">
              +{mageShardsGained} 枚【{shardMageMeta.shortName}魂晶】
            </span>
          </div>
        )}
        {overflowEmbersGained > 0 && (
          <div
            data-testid="settlement-overflow-embers-pill"
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-fuchsia-300/65 bg-[#29173e] px-3 py-0.5 text-[11px]"
          >
            <span className="sc-emoji">✨</span>
            <span className="sc-pill-stroke text-fuchsia-200">
              +{overflowEmbersGained} 星界余烬（魂晶满星转化）
            </span>
          </div>
        )}
        {ascendCoresGained > 0 && (
          <div
            data-testid="settlement-ascend-cores-pill"
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-rose-300/75 bg-gradient-to-r from-[#4c1d95] to-[#881337] px-3 py-0.5 text-[11px]"
          >
            <span className="sc-emoji">💎</span>
            <span className="sc-pill-stroke text-amber-200">
              +{ascendCoresGained} 枚神装升阶神石
            </span>
          </div>
        )}
        {droppedGear && (
          <div
            data-testid="settlement-dropped-gear-pill"
            style={{ borderColor: TIER_META[droppedGear.tier]?.colorHex ?? '#38bdf8' }}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border-2 bg-[#141d36] px-3 py-0.5 text-[11px]"
          >
            <img
              src={getGearIconPath(droppedGear)}
              alt={getGearDisplayName(droppedGear)}
              className="h-4 w-4 shrink-0 object-contain"
            />
            <span className="sc-pill-stroke text-amber-200">
              掉落{TIER_META[droppedGear.tier]?.name ?? ''}【{getGearDisplayName(droppedGear)}】
            </span>
          </div>
        )}
        {bonusScrolls > 0 && (
          <div className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-300/65 bg-[#261a38] px-3 py-0.5 text-[11px]">
            <TicketIcon size={15} />
            <span className="sc-pill-stroke text-amber-200">
              +{bonusScrolls} 张秘术祈愿券
            </span>
          </div>
        )}
      </div>
    );
  };

  if (phase === 'victory_ceremony') {
    return (
      <div
        data-testid="victory-ceremony-modal"
        onClick={handleSkipVictoryCeremony}
        className="safe-shell fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#060916]/86 px-5 backdrop-blur-xs"
      >
        <div
          aria-hidden="true"
          className="animate-rays-spin feathered-sunburst pointer-events-none absolute h-[540px] w-[540px] bg-[conic-gradient(from_0deg,transparent_0deg,rgba(250,204,21,0.34)_24deg,transparent_48deg,rgba(250,204,21,0.34)_120deg,transparent_144deg,rgba(250,204,21,0.34)_216deg,transparent_240deg,rgba(250,204,21,0.34)_312deg,transparent_336deg)]"
        />

        <div
          onClick={(e) => {
            if (victoryElapsedMs >= 2050) {
              e.stopPropagation();
            }
          }}
          className="sc-card relative z-10 flex max-h-[88dvh] w-full max-w-[362px] flex-col items-center overflow-y-auto px-5 pt-7 pb-5"
        >
          <div
            data-testid={isDailyBountyMode ? 'bounty-settlement-header' : undefined}
            className={`animate-ribbon-slam mb-2.5 whitespace-nowrap rounded-2xl border-[3px] border-[#120c22] bg-gradient-to-b from-[#fff078] via-[#fbbf24] to-[#d97706] shadow-[0_6px_0_#78350f] ${
              isDailyBountyMode ? 'px-5 py-2' : 'px-8 py-2'
            }`}
          >
            <h2
              className={`sc-title-stroke tracking-wider text-white ${
                isDailyBountyMode ? 'text-xl' : 'text-3xl'
              }`}
            >
              {isDailyBountyMode
                ? renderEmojiSafeText('👑 元素霸主讨伐成功')
                : '通关胜利!'}
            </h2>
          </div>

          <span className="sc-pill-stroke whitespace-nowrap text-xs text-amber-200">
            {isDailyBountyMode
              ? `${activeRun.chapterName} · 悬赏阶位 T${activeRun.dailyBountyTier ?? 1} 讨伐完成`
              : `第 ${activeRun.chapterId} 章 · ${activeRun.chapterName} 通关完成`}
          </span>

          {isDailyBountyMode && (activeRun.dailyBountyPowerMult ?? 1) > 1 && (
            <span
              data-testid="bounty-settlement-power-chip"
              className="sc-pill-stroke mt-1.5 rounded-full border border-cyan-400/50 bg-cyan-950/80 px-2.5 py-0.5 text-[10px] text-cyan-200"
            >
              ⚔️ 战力复合适配 ×{activeRun.dailyBountyPowerMult} · 收益同步加成
            </span>
          )}

          {activeRun.mode === 'campaign' && activeRun.chapterId === 1 && (
            <div
              data-testid="ch1-mastery-summary"
              className="mt-2.5 w-full rounded-xl border border-amber-300/75 bg-gradient-to-r from-[#162447]/95 via-[#1e1b4b]/95 to-[#162447]/95 px-2.5 py-1.5 text-center shadow-inner"
            >
              <span className="sc-pill-stroke block text-[10.5px] leading-snug break-keep text-cyan-200">
                秘术射击三要诀已掌握：借墙折返 · 绕后破盾 · 机关破韧
              </span>
            </div>
          )}

          {activeRun.mode === 'campaign' &&
            settlement?.isFirstClear &&
            CHAPTER_FIRST_CLEAR_UNLOCK_HINTS[activeRun.chapterId] && (
              <div
                data-testid="chapter-unlock-highlight"
                className="mt-2 w-full rounded-xl border-2 border-emerald-300/80 bg-gradient-to-r from-[#064e3b]/95 via-[#0f766e]/90 to-[#064e3b]/95 px-2.5 py-1.5 text-center shadow"
              >
                <span className="sc-pill-stroke block text-[10.5px] leading-snug break-keep text-amber-100">
                  {renderEmojiSafeText(CHAPTER_FIRST_CLEAR_UNLOCK_HINTS[activeRun.chapterId]!)}
                </span>
              </div>
            )}

          <div className="my-3.5 flex items-end justify-center gap-4">
            {[
              { idx: 1, at: 800, tag: isDailyBountyMode ? '讨伐成功' : '成功通关' },
              { idx: 2, at: 1050, tag: '血量≥35%' },
              { idx: 3, at: 1340, tag: '血量≥65%' },
            ].map(({ idx, at, tag }) => {
              const lit = idx <= earnedStars && victoryElapsedMs >= at;
              return (
                <div
                  key={idx}
                  className={`flex flex-col items-center gap-1.5 ${
                    idx === 2 ? '-translate-y-2' : ''
                  }`}
                >
                  <div
                    data-testid={`victory-star-${idx}`}
                    className={`relative flex items-center justify-center rounded-2xl border-[2.5px] border-[#0d1020] bg-[#10162b] shadow-inner ${
                      idx === 2 ? 'h-18 w-18' : 'h-16 w-16'
                    }`}
                  >
                    <Star3DIcon
                      size={idx === 2 ? 48 : 42}
                      lit={false}
                      uid={`vic_slot_${idx}`}
                    />
                    {lit && (
                      <div className="animate-star-stamp absolute inset-0 flex items-center justify-center">
                        <Star3DIcon
                          size={idx === 2 ? 52 : 44}
                          lit={true}
                          uid={`vic_lit_${idx}`}
                        />
                      </div>
                    )}
                  </div>
                  <span
                    className={`sc-pill-stroke whitespace-nowrap text-[10px] ${
                      lit ? 'text-amber-200' : 'text-slate-500'
                    }`}
                  >
                    {tag}
                  </span>
                </div>
              );
            })}
          </div>

          {victoryElapsedMs >= 1340 && (
            <div className="relative mb-2.5 flex w-full flex-wrap items-center justify-around gap-2 rounded-2xl border-2 border-[#0e1326] bg-[#101629] px-3 py-2.5">
              <div className="flex items-center gap-1 whitespace-nowrap">
                <CoinIcon size={21} />
                <span className="sc-title-stroke text-base text-amber-300">
                  +{displayedVictoryGold}
                </span>
              </div>
              {(totalVictoryGems > 0 || !isDailyBountyMode) && (
                <div className="flex items-center gap-1 whitespace-nowrap">
                  <GemIcon size={20} />
                  <span className="sc-title-stroke text-base text-sky-300">
                    +{displayedVictoryGems}
                  </span>
                </div>
              )}
              {totalVictoryCrystals > 0 && (
                <div className="flex items-center gap-1 whitespace-nowrap">
                  <CrystalIcon size={20} />
                  <span className="sc-title-stroke text-base text-fuchsia-300">
                    +{displayedVictoryCrystals}
                  </span>
                </div>
              )}

              {victoryElapsedMs < 2200 &&
                [-48, -22, 0, 24, 52].map((offsetX, i) => (
                  <span
                    key={i}
                    style={
                      {
                        animationDelay: `${i * 75}ms`,
                        '--arc-mid-x': `${offsetX}px`,
                        '--arc-end-x': `${offsetX * 0.4}px`,
                      } as React.CSSProperties
                    }
                    className="animate-coin-arc pointer-events-none absolute bottom-2 left-1/3"
                  >
                    <CoinIcon size={20} />
                  </span>
                ))}
            </div>
          )}

          {victoryElapsedMs >= 1340 && renderSettlementBonusChips()}

          {/* Collapsible Post-Battle Damage Breakdown (>= 44px) */}
          {victoryElapsedMs >= 1340 && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="mb-2.5 flex w-full flex-col gap-2"
            >
              <button
                type="button"
                data-testid="btn-toggle-damage-breakdown"
                aria-expanded={showDamageMeter}
                onClick={() => {
                  soundDirector.playButtonUp();
                  setShowDamageMeter((v) => !v);
                }}
                className="flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-xl border-2 border-cyan-400/50 bg-[#101830] px-3 py-1.5 text-xs active:scale-98"
              >
                <span className="sc-pill-stroke text-cyan-200">
                  {renderEmojiSafeText('📊 伤害统计')}
                </span>
                <span className="sc-pill-stroke text-amber-200">
                  {showDamageMeter ? '收起 ▴' : '查看占比 ▾'}
                </span>
              </button>
              {showDamageMeter && (
                <DamageBreakdownPanel damageBreakdown={activeRun.damageBreakdown} />
              )}
            </div>
          )}

          {victoryElapsedMs >= 2050 ? (
            <div className="flex w-full flex-col gap-2.5">
              {hasNextChapter && (
                <JuicyButton
                  data-testid="victory-next-btn"
                  variant="green"
                  size="lg"
                  onClick={() => onStartNextChapter(activeRun.chapterId + 1)}
                  className="w-full"
                >
                  <NextIcon size={22} />
                  <span>下一章</span>
                </JuicyButton>
              )}
              <JuicyButton
                data-testid="victory-home-btn"
                variant={hasNextChapter ? 'blue' : 'gold'}
                size="lg"
                onClick={() => onReturnToHome('adventure')}
                className="w-full"
              >
                <span className="sc-emoji">🏰</span>
                <span>返回主页</span>
              </JuicyButton>
            </div>
          ) : (
            <span className="sc-pill-stroke whitespace-nowrap text-xs text-slate-400">
              {victoryElapsedMs >= 900 ? '轻点屏幕跳过动画' : '庆典结算中...'}
            </span>
          )}
        </div>
      </div>
    );
  }

  // Defeat / Endless Tower / Daily Bounty Settlement Screen
  const endlessClearedFloors = Math.max(0, activeRun.wave - 1);
  const endlessGoldReward =
    settlement?.totalGoldGain ?? activeRun.goldCollected + endlessClearedFloors * 35;
  const endlessGemReward =
    settlement?.totalGemGain ??
    (activeRun.gemsCollected ?? 0) + Math.floor(endlessClearedFloors / 3) * 10;
  const endlessCrystalReward =
    settlement?.totalCrystalGain ??
    (activeRun.crystalsCollected ?? 0) + Math.floor(endlessClearedFloors / 5) * 2;
  const defeatGoldReward = settlement?.totalGoldGain ?? activeRun.goldCollected;
  const defeatCrystalReward =
    settlement?.totalCrystalGain ?? (activeRun.crystalsCollected ?? 0);

  const unlockedMageCount = Object.values(save.mages ?? {}).filter(
    (m) => m?.unlocked,
  ).length;
  const showSchoolAffinity = save.unlockedChapter >= 4 || unlockedMageCount > 1;
  const isMagesUnlocked = isMagesTabUnlocked(save);
  const isTalentsUnlocked = isTalentsTabUnlocked(save);
  const defeatAdvice = getDefeatTacticalAdvice(
    activeRun.lastDamageCause,
    activeRun.monsters,
    showSchoolAffinity,
  );
  const primaryGrowthTab: 'talents' | 'gear' =
    isEndlessMode && isTalentsUnlocked ? 'talents' : 'gear';

  return (
    <div
      data-testid="defeat-screen-modal"
      className="safe-shell fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#080710]/88 px-5 backdrop-blur-xs"
    >
      <div className="animate-defeat-settle sc-card flex max-h-[88dvh] w-full max-w-[362px] flex-col items-center overflow-y-auto px-5 py-4">
        {isEndlessMode ? (
          <div className="mb-3 w-full whitespace-nowrap rounded-2xl border-[2.5px] border-[#1a0d2e] bg-gradient-to-b from-[#7e22ce] to-[#4c1d95] py-2 text-center shadow-[0_4px_0_#2e1065]">
            <h2 className="sc-title-stroke text-2xl text-amber-200">无尽试炼结算</h2>
          </div>
        ) : isDailyBountyMode ? (
          <div
            data-testid="bounty-settlement-header"
            className="mb-3 w-full whitespace-nowrap rounded-2xl border-[2.5px] border-[#1f1235] bg-gradient-to-b from-[#92400e] via-[#7c2d12] to-[#4c1d95] py-2 text-center shadow-[0_4px_0_#2e1065]"
          >
            <h2 className="sc-title-stroke text-xl text-amber-200">
              {renderEmojiSafeText('👑 元素霸主讨伐结束')}
            </h2>
          </div>
        ) : (
          <div className="mb-3 w-full whitespace-nowrap rounded-2xl border-[2.5px] border-[#140810] bg-gradient-to-b from-[#9f1239] to-[#650921] py-2 text-center shadow-[0_4px_0_#380411]">
            <h2 className="sc-title-stroke text-2xl text-rose-100">挑战失利</h2>
          </div>
        )}

        {isEndlessMode ? (
          <div className="mb-2.5 flex w-full flex-col gap-2">
            <div className="flex items-center justify-center gap-2 rounded-2xl border-2 border-[#0e1326] bg-[#11172b] px-3 py-2">
              <span className="sc-emoji text-base">🚩</span>
              <span className="sc-pill-stroke whitespace-nowrap text-xs text-amber-200">
                闯至第 {activeRun.wave} 层 · 通关 {endlessClearedFloors} 层
              </span>
              {endlessClearedFloors > prevEndlessBestRef.current &&
                endlessClearedFloors > 0 && (
                  <span className="animate-badge-pip ml-0.5 inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border border-amber-200 bg-gradient-to-b from-[#fde047] to-[#d97706] px-2 py-0.5 text-[10px]">
                    <span className="sc-emoji text-[10px]">🏆</span>
                    <span className="sc-pill-stroke text-white">新纪录!</span>
                  </span>
                )}
            </div>
            <div className="grid w-full grid-cols-3 gap-2">
              <div className="flex items-center justify-center gap-1 rounded-2xl border-2 border-[#0e1326] bg-[#11172b] px-2 py-2">
                <CoinIcon size={17} />
                <span className="sc-pill-stroke whitespace-nowrap text-xs text-amber-300">
                  +{endlessGoldReward}
                </span>
              </div>
              <div className="flex items-center justify-center gap-1 rounded-2xl border-2 border-[#0e1326] bg-[#11172b] px-2 py-2">
                <GemIcon size={17} />
                <span className="sc-pill-stroke whitespace-nowrap text-xs text-sky-300">
                  +{endlessGemReward}
                </span>
              </div>
              <div className="flex items-center justify-center gap-1 rounded-2xl border-2 border-[#0e1326] bg-[#11172b] px-2 py-2">
                <CrystalIcon size={17} />
                <span className="sc-pill-stroke whitespace-nowrap text-xs text-fuchsia-300">
                  +{endlessCrystalReward}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="mb-2.5 grid w-full grid-cols-2 gap-2">
            <div className="flex items-center justify-center gap-1.5 rounded-2xl border-2 border-[#0e1326] bg-[#11172b] px-3 py-2">
              <span className="sc-emoji text-base">
                {isDailyBountyMode ? '👑' : '🚩'}
              </span>
              <span className="sc-pill-stroke whitespace-nowrap text-xs text-slate-200">
                {isDailyBountyMode
                  ? `悬赏 W${activeRun.wave}/${activeRun.maxWaves}`
                  : `波次 ${activeRun.wave}/${activeRun.maxWaves}`}
              </span>
            </div>
            <div className="flex items-center justify-center gap-1.5 rounded-2xl border-2 border-[#0e1326] bg-[#11172b] px-3 py-2">
              <CoinIcon size={18} />
              <span className="sc-pill-stroke whitespace-nowrap text-xs text-amber-300">
                +{defeatGoldReward} 已入袋
              </span>
              {defeatCrystalReward > 0 && (
                <>
                  <CrystalIcon size={15} />
                  <span className="sc-pill-stroke whitespace-nowrap text-xs text-fuchsia-300">
                    +{defeatCrystalReward}
                  </span>
                </>
              )}
            </div>
          </div>
        )}

        {renderSettlementBonusChips()}

        {/* Collapsible Post-Battle Damage Breakdown (>= 44px) */}
        <div className="mb-2.5 flex w-full flex-col gap-2">
          <button
            type="button"
            data-testid="btn-toggle-damage-breakdown"
            aria-expanded={showDamageMeter}
            onClick={() => {
              soundDirector.playButtonUp();
              setShowDamageMeter((v) => !v);
            }}
            className="flex min-h-[44px] w-full cursor-pointer items-center justify-between rounded-xl border-2 border-cyan-400/50 bg-[#101830] px-3 py-1.5 text-xs active:scale-98"
          >
            <span className="sc-pill-stroke text-cyan-200">
              {renderEmojiSafeText('📊 伤害统计')}
            </span>
            <span className="sc-pill-stroke text-amber-200">
              {showDamageMeter ? '收起 ▴' : '查看占比 ▾'}
            </span>
          </button>
          {showDamageMeter && (
            <DamageBreakdownPanel damageBreakdown={activeRun.damageBreakdown} />
          )}
        </div>

        {/* Tactical Cause-of-Death & Counterplay Advice Card */}
        <div
          data-testid="defeat-tactical-tip"
          className="mb-3 w-full rounded-2xl border-2 border-sky-400/35 bg-[#101930] px-3 py-2"
        >
          <div className="flex items-center gap-1.5">
            <span className="sc-emoji text-sm">{defeatAdvice.icon}</span>
            <span className="sc-pill-stroke text-xs text-amber-200">
              {defeatAdvice.title}
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-snug font-bold text-slate-200">
            {defeatAdvice.tip}
          </p>
        </div>

        <JuicyButton
          data-testid="defeat-retry-btn"
          variant="green"
          size="xl"
          onClick={onRetryBattle}
          className="mb-2.5 h-[62px] w-full"
          faceClassName="h-full"
        >
          <RetryIcon size={24} />
          <span>{isDailyBountyMode ? '再次讨伐' : '再来一局'}</span>
        </JuicyButton>

        <div className="grid w-full grid-cols-2 gap-2">
          <JuicyButton
            data-testid="defeat-home-btn"
            variant="purple"
            size="md"
            onClick={() => onReturnToHome(primaryGrowthTab)}
            className="w-full"
            faceClassName="px-2 whitespace-nowrap"
            labelClassName="text-xs whitespace-nowrap"
          >
            <span className="sc-emoji">
              {primaryGrowthTab === 'talents' ? '🐾' : '🛡️'}
            </span>
            <span>{primaryGrowthTab === 'talents' ? '天赋魔宠' : '强化装备'}</span>
          </JuicyButton>

          {isMagesUnlocked ? (
            <JuicyButton
              variant="gold"
              size="md"
              onClick={() => onReturnToHome('mages')}
              className="w-full"
              faceClassName="px-2 whitespace-nowrap"
              labelClassName="text-xs whitespace-nowrap"
            >
              <span className="sc-emoji">🧙</span>
              <span>培养法师</span>
            </JuicyButton>
          ) : (
            <JuicyButton
              variant="blue"
              size="md"
              onClick={() => onReturnToHome('adventure')}
              className="w-full"
              faceClassName="px-2 whitespace-nowrap"
              labelClassName="text-xs whitespace-nowrap"
            >
              <span className="sc-emoji">🏠</span>
              <span>返回主城</span>
            </JuicyButton>
          )}
        </div>
      </div>
    </div>
  );
};

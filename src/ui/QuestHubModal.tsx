/**
 * v7.2 任务 / 成就 / 签到 —— 简单列表弹窗（刻意保持朴素，不做额外美化）。
 */
import React, { useMemo, useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import { getLocalDayKey } from '../core/mageArsenalCatalog';
import { computeCollectionBonus } from '../core/catalog';
import {
  ACHIEVEMENTS,
  ACTIVITY_CHESTS,
  DAILY_QUESTS,
  LOGIN_CALENDAR_REWARDS,
  WEEKLY_QUESTS,
  canClaimLogin,
  formatQuestReward,
  getDailyActivity,
  getNextLoginDay,
  getQuestTabBadgeFlags,
  rollQuestState,
} from '../store/questLogic';
import { useGameStore } from '../store/useGameStore';

type Tab = 'daily' | 'weekly' | 'achieve' | 'login';

const TABS: { id: Tab; label: string }[] = [
  { id: 'daily', label: '每日' },
  { id: 'weekly', label: '每周' },
  { id: 'achieve', label: '成就' },
  { id: 'login', label: '签到' },
];

const Row: React.FC<{
  icon: string;
  title: string;
  progress: number;
  target: number;
  rewardText: string;
  claimed: boolean;
  testId: string;
  onClaim: () => void;
}> = ({ icon, title, progress, target, rewardText, claimed, testId, onClaim }) => {
  const done = progress >= target;
  return (
    <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-2 py-1.5">
      <span className="sc-emoji text-lg">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12px] text-white">{title}</div>
        <div className="text-[10px] text-slate-400">
          {Math.min(progress, target)}/{target} · {rewardText}
        </div>
      </div>
      <button
        type="button"
        data-testid={testId}
        disabled={claimed || !done}
        onClick={onClaim}
        className={`min-h-[44px] min-w-[56px] rounded-lg px-2 text-[11px] ${
          claimed
            ? 'bg-slate-700 text-slate-400'
            : done
              ? 'bg-amber-500 text-black'
              : 'bg-slate-800 text-slate-500'
        }`}
      >
        {claimed ? '已领取' : done ? '领取' : '未完成'}
      </button>
    </div>
  );
};

export const QuestHubModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const save = useGameStore((s) => s.save);
  const claimQuestReward = useGameStore((s) => s.claimQuestReward);
  const claimQuestActivityChest = useGameStore((s) => s.claimQuestActivityChest);
  const claimAchievementReward = useGameStore((s) => s.claimAchievementReward);
  const claimDailyLogin = useGameStore((s) => s.claimDailyLogin);
  const [tab, setTab] = useState<Tab>('daily');

  const dayKey = getLocalDayKey();
  const q = rollQuestState(save.questState, dayKey);
  const activity = getDailyActivity(q);
  const achievements = useMemo(() => {
    if (tab !== 'achieve') return [];
    const claimedIds = new Set(save.claimedAchievementIds);
    return ACHIEVEMENTS.map((a) => {
      const progress = a.progress(save);
      const claimed = claimedIds.has(a.id);
      return { a, progress, claimed, rank: claimed ? 2 : progress >= a.target ? 0 : 1 };
    }).sort((x, y) => x.rank - y.rank);
  }, [tab, save]);
  const nextLoginDay = getNextLoginDay(save);
  const loginReady = canClaimLogin(save, dayKey);
  const justCompletedWeek =
    !loginReady &&
    save.loginState?.cycleDay === 6 &&
    save.loginState?.lastClaimDayKey === dayKey;
  const collection = useMemo(() => computeCollectionBonus(save), [save]);
  const tabBadges = useMemo(() => getQuestTabBadgeFlags(save, dayKey), [save, dayKey]);
  const tabClaimable: Record<Tab, boolean> = {
    daily: tabBadges.daily,
    weekly: tabBadges.weekly,
    achieve: tabBadges.achievements,
    login: tabBadges.login,
  };

  const handleClose = () => {
    soundDirector.unlock();
    soundDirector.playButtonUp();
    onClose();
  };

  const handleClaim = (claimFn: () => boolean) => {
    soundDirector.unlock();
    if (claimFn()) {
      soundDirector.playCoinZipper();
      soundDirector.playStarStamp(2);
    } else {
      soundDirector.playButtonDown();
    }
  };

  return (
    <div
      className="safe-modal-overlay fixed inset-0 z-[58] mx-auto flex h-full w-full max-w-[480px] items-center justify-center bg-black/75 px-3"
      data-testid="quest-hub-modal"
      onClick={handleClose}
    >
      <div
        className="flex max-h-full w-full max-w-[420px] flex-col rounded-2xl border-2 border-[#2a3558] bg-[#121a30] p-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm font-bold text-amber-200">任务与成就</span>
          <button
            type="button"
            data-testid="btn-close-quest-hub"
            aria-label="关闭任务与成就"
            onClick={handleClose}
            className="min-h-[44px] min-w-[44px] cursor-pointer rounded-lg bg-slate-700 text-white"
          >
            ✕
          </button>
        </div>
        <div className="mb-2 flex gap-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              data-testid={`quest-tab-${t.id}`}
              onClick={() => {
                soundDirector.unlock();
                soundDirector.playButtonUp();
                setTab(t.id);
              }}
              className={`relative min-h-[44px] flex-1 cursor-pointer rounded-lg text-[12px] ${
                tab === t.id ? 'bg-indigo-500 text-white' : 'bg-slate-800 text-slate-300'
              }`}
            >
              {t.label}
              {tabClaimable[t.id] && (
                <span
                  aria-hidden="true"
                  data-testid={`quest-tab-dot-${t.id}`}
                  className="animate-badge-pip pointer-events-none absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full border border-[#120c22] bg-gradient-to-b from-[#fbbf24] via-[#f97316] to-[#e11d48] shadow-[0_2px_6px_rgba(225,29,72,0.55)]"
                />
              )}
            </button>
          ))}
        </div>

        <div key={tab} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
          {tab === 'daily' && (
            <>
              <div className="rounded-xl bg-white/5 p-2">
                <div className="mb-1 text-[11px] text-slate-300">今日活跃度：{activity} / 100</div>
                <div className="flex gap-1">
                  {ACTIVITY_CHESTS.map((c) => {
                    const claimed = q.claimedChests.includes(c.at);
                    const ready = activity >= c.at && !claimed;
                    return (
                      <button
                        key={c.at}
                        type="button"
                        data-testid={`btn-activity-chest-${c.at}`}
                        disabled={!ready}
                        onClick={() => handleClaim(() => claimQuestActivityChest(c.at))}
                        className={`min-h-[44px] flex-1 rounded-lg px-1 text-[10px] ${
                          claimed
                            ? 'bg-slate-700 text-slate-400'
                            : ready
                              ? 'bg-amber-500 text-black'
                              : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        🎁{c.at}
                        <br />
                        {claimed ? '已领取' : formatQuestReward(c.reward)}
                      </button>
                    );
                  })}
                </div>
              </div>
              {DAILY_QUESTS.map((d) => (
                <Row
                  key={d.id}
                  icon={d.icon}
                  title={d.title}
                  progress={q.daily[d.metric] ?? 0}
                  target={d.target}
                  rewardText={`活跃度 +${d.activity ?? 0}`}
                  claimed={q.claimedDaily.includes(d.id)}
                  testId={`btn-claim-${d.id}`}
                  onClaim={() => handleClaim(() => claimQuestReward(d.id))}
                />
              ))}
            </>
          )}

          {tab === 'weekly' &&
            WEEKLY_QUESTS.map((w) => (
              <Row
                key={w.id}
                icon={w.icon}
                title={w.title}
                progress={q.weekly[w.metric] ?? 0}
                target={w.target}
                rewardText={formatQuestReward(w.reward)}
                claimed={q.claimedWeekly.includes(w.id)}
                testId={`btn-claim-${w.id}`}
                onClaim={() => handleClaim(() => claimQuestReward(w.id))}
              />
            ))}

          {tab === 'achieve' && (
            <>
              <div className="rounded-xl bg-white/5 p-2 text-[11px] text-slate-300">
                收藏加成：攻击 +{(collection.atkPct * 100).toFixed(1)}% · 生命 +
                {(collection.hpPct * 100).toFixed(1)}%
                <div className="text-[10px] text-slate-500">
                  法师 {collection.mages}（★5 {collection.legendMages}）· 圣兽 {collection.pets} · S 神装{' '}
                  {collection.sRelics}
                </div>
              </div>
              {achievements.map(({ a, progress, claimed }) => (
                <Row
                  key={a.id}
                  icon={a.icon}
                  title={a.title}
                  progress={progress}
                  target={a.target}
                  rewardText={formatQuestReward(a.reward)}
                  claimed={claimed}
                  testId={`btn-claim-${a.id}`}
                  onClaim={() => handleClaim(() => claimAchievementReward(a.id))}
                />
              ))}
            </>
          )}

          {tab === 'login' && (
            <>
              <div className="grid grid-cols-4 gap-1.5">
                {LOGIN_CALENDAR_REWARDS.map((r, i) => {
                  const past = justCompletedWeek || i < nextLoginDay;
                  const today = loginReady && i === nextLoginDay;
                  return (
                    <div
                      key={i}
                      className={`rounded-lg p-1.5 text-center text-[10px] ${
                        today
                          ? 'bg-amber-500 text-black'
                          : past
                            ? 'bg-slate-700 text-slate-400'
                            : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      第 {i + 1} 天
                      <br />
                      {formatQuestReward(r)}
                      {past && (
                        <>
                          <br />
                          <span className="text-[9px] text-emerald-300">已领</span>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
              <button
                type="button"
                data-testid="btn-claim-login"
                disabled={!loginReady}
                onClick={() => handleClaim(() => claimDailyLogin())}
                className={`mt-2 min-h-[44px] w-full rounded-xl text-[13px] ${
                  loginReady ? 'bg-amber-500 text-black' : 'bg-slate-700 text-slate-400'
                }`}
              >
                {loginReady ? '领取今日签到' : '今日已签到，明天再来'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default QuestHubModal;

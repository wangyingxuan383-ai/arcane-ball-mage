import React, { useEffect, useMemo, useState } from 'react';
import { soundDirector } from '../../audio/SoundDirector';
import { SKILL_SCHOOL_META, SKILL_UPGRADES } from '../../core/catalog';
import type {
  BallKind,
  CombatPhase,
  SkillArchetype,
  SkillUpgradeDef,
} from '../../core/contracts';
import { renderEmojiSafeText } from '../emojiText';

const BASE_CONVERTIBLE_SPECIAL_BALLS: ReadonlySet<BallKind> = new Set<BallKind>([
  'lightning',
  'fire',
  'ice',
  'laser_h',
  'laser_v',
  'split',
  'drill',
  'blackhole',
  'sniper',
]);

const ARCHETYPE_THEME: Record<
  SkillArchetype,
  {
    icon: string;
    label: string;
    headerBg: string;
    border: string;
    socketBg: string;
    glow: string;
  }
> = {
  offense: {
    icon: '🔥',
    label: '强攻派系',
    headerBg: 'from-[#f43f5e] to-[#be123c]',
    border: 'border-[#fb7185]',
    socketBg:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(244,63,94,0.38)_0%,#0e1428_78%)] border-[#fb7185]/55',
    glow: 'shadow-[0_6px_0_#4c0519,0_12px_24px_rgba(0,0,0,0.65)]',
  },
  speed_tech: {
    icon: '⚡',
    label: '奇术弹幕',
    headerBg: 'from-[#0ea5e9] to-[#0369a1]',
    border: 'border-[#38bdf8]',
    socketBg:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(56,189,248,0.38)_0%,#0e1428_78%)] border-[#38bdf8]/55',
    glow: 'shadow-[0_6px_0_#082f49,0_12px_24px_rgba(0,0,0,0.65)]',
  },
  survival: {
    icon: '🛡️',
    label: '秘法守护',
    headerBg: 'from-[#10b981] to-[#047857]',
    border: 'border-[#34d399]',
    socketBg:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(52,211,153,0.38)_0%,#0e1428_78%)] border-[#34d399]/55',
    glow: 'shadow-[0_6px_0_#022c22,0_12px_24px_rgba(0,0,0,0.65)]',
  },
  mythic: {
    icon: '👑',
    label: '秘传奥义',
    headerBg: 'from-[#a855f7] to-[#6d28d9]',
    border: 'border-[#facc15]',
    socketBg:
      'bg-[radial-gradient(circle_at_50%_38%,rgba(192,132,252,0.44)_0%,#130f2c_78%)] border-[#facc15]/65',
    glow: 'shadow-[0_6px_0_#3b0764,0_12px_28px_rgba(168,85,247,0.45)]',
  },
};

export interface BattleSkillPickerModalProps {
  phase: CombatPhase;
  pendingLevelUps: number;
  runInstanceId: number;
  ownedSkills: Record<string, number>;
  ballDeck?: readonly BallKind[];
  ballTiers?: Partial<Record<BallKind, number>>;
  skillChoices: readonly SkillUpgradeDef[];
  onApplySkill: (skillId: string) => void;
  onInspectEntry: (entryId: string) => void;
}

export const BattleSkillPickerModal: React.FC<BattleSkillPickerModalProps> = ({
  phase,
  pendingLevelUps,
  runInstanceId,
  ownedSkills,
  ballDeck,
  ballTiers,
  skillChoices,
  onApplySkill,
  onInspectEntry,
}) => {
  // 280ms input lockout every time Skill Picker deals cards to prevent ghost-taps
  const [skillPickerReady, setSkillPickerReady] = useState(false);
  const [skillDealKey, setSkillDealKey] = useState(0);

  useEffect(() => {
    if (phase !== 'skill_picker') {
      setSkillPickerReady(false);
      return;
    }
    setSkillPickerReady(false);
    setSkillDealKey((k) => k + 1);
    const tid = window.setTimeout(() => {
      setSkillPickerReady(true);
    }, 280);
    return () => window.clearTimeout(tid);
  }, [phase, pendingLevelUps, runInstanceId]);

  const skillLookup = useMemo(() => {
    const map = new Map<string, SkillUpgradeDef>();
    for (const def of SKILL_UPGRADES) {
      map.set(def.id, def);
    }
    return map;
  }, []);

  if (phase !== 'skill_picker') {
    return null;
  }

  const handleSelectCard = (skillId: string) => {
    if (!skillPickerReady) return;
    onApplySkill(skillId);
  };

  const hasNormalBallToConvert = ballDeck ? ballDeck.includes('normal') : true;

  return (
    <div
      data-testid="skill-picker-modal"
      className="safe-shell fixed inset-0 z-30 flex flex-col items-center overflow-y-auto overscroll-contain bg-[#060914]/86 px-3 min-[360px]:px-4"
    >
      <div className="my-auto flex w-full flex-col items-center py-2">
      {/* Owned Skills Mini Icon Strip at Top */}
      {Object.keys(ownedSkills).length > 0 && (
        <div className="mb-3 flex max-h-[96px] max-w-full shrink-0 flex-wrap items-center justify-center gap-1.5 overflow-y-auto overscroll-contain rounded-2xl border-2 border-[#110d22] bg-[#151d36]/95 px-3 py-1.5">
          {Object.entries(ownedSkills).map(([id, stacks]) => {
            const def = skillLookup.get(id);
            if (!def || stacks <= 0) return null;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onInspectEntry(`skill:${id}`)}
                className="relative inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-black/70 bg-[#232f52] px-2 py-0.5 text-xs active:scale-95"
              >
                <span className="sc-emoji text-xs">{def.icon}</span>
                <span className="sc-pill-stroke text-[11px] text-amber-200">
                  ×{stacks}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Crisp Ribbon Header */}
      <div className="mb-4 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border-[3px] border-[#120c22] bg-gradient-to-b from-[#ffe45e] to-[#f59e0b] px-6 py-1.5 shadow-[0_5px_0_#92400e]">
        <span className="sc-emoji text-lg">✨</span>
        <h2 className="sc-title-stroke text-xl">魔力晋升 · 三选一</h2>
      </div>

      {/* 3 Staggered Foil Cards (div role=button avoids nested button HTML warnings!) */}
      <div
        key={skillDealKey}
        className="grid w-full max-w-[420px] grid-cols-3 gap-1.5 min-[360px]:gap-2.5"
      >
        {skillChoices.slice(0, 3).map((skill, idx) => {
          const theme = ARCHETYPE_THEME[skill.archetype];
          const curLv = ownedSkills[skill.id] ?? 0;
          const delayMs = 120 + idx * 70;
          const isAwakening = Boolean(skill.isAwakeningCombo);
          const isConvertibleSpecial = Boolean(
            !isAwakening &&
              skill.ballGrant &&
              BASE_CONVERTIBLE_SPECIAL_BALLS.has(skill.ballGrant),
          );
          const curBallTier =
            isConvertibleSpecial && skill.ballGrant
              ? (ballTiers?.[skill.ballGrant] ??
                (ballDeck?.includes(skill.ballGrant) ? 1 : 0))
              : 0;
          const nextBallTier = Math.min(3, curBallTier + 1);
          const schoolMeta = skill.schoolTag
            ? SKILL_SCHOOL_META[skill.schoolTag]
            : null;

          return (
            <div
              key={skill.id}
              role="button"
              tabIndex={0}
              data-testid={`skill-card-${idx}`}
              style={{ animationDelay: `${delayMs}ms` }}
              onPointerDown={() => {
                if (skillPickerReady) {
                  soundDirector.playButtonDown();
                }
              }}
              onClick={() => handleSelectCard(skill.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleSelectCard(skill.id);
                }
              }}
              className={`animate-skill-card skill-card-sheen relative flex cursor-pointer flex-col items-center justify-between overflow-hidden rounded-2xl border-[3px] bg-gradient-to-b from-[#253052] to-[#141b30] pb-2.5 transition-transform active:scale-95 ${
                isAwakening
                  ? 'border-[#ffe066] ring-2 ring-amber-300/80 shadow-[0_6px_0_#78350f,0_12px_28px_rgba(250,204,21,0.5)]'
                  : `${theme.border} ${theme.glow}`
              }`}
            >
              {/* Archetype Color Header */}
              <div
                className={`flex w-full items-center justify-center gap-1 whitespace-nowrap bg-gradient-to-r py-1 ${
                  isAwakening
                    ? 'from-[#b45309] via-[#d97706] to-[#78350f]'
                    : theme.headerBg
                }`}
              >
                <span
                  className={`sc-emoji text-[11px] ${
                    isAwakening
                      ? 'flex h-4 w-4 items-center justify-center rounded-full bg-black/55 text-[10px]'
                      : ''
                  }`}
                >
                  {isAwakening ? '🌟' : theme.icon}
                </span>
                <span className="sc-pill-stroke text-[10px] text-white">
                  {isAwakening ? '神话双球' : theme.label}
                </span>
              </div>

              {isAwakening ? (
                <span
                  data-testid="skill-awakening-pill"
                  className="mt-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full border-2 border-[#120c22] bg-gradient-to-r from-[#b45309] via-[#d97706] to-[#92400e] px-2 py-0.5 text-[10px] shadow-[0_0_12px_rgba(250,204,21,0.8)]"
                >
                  <span className="sc-emoji flex h-3.5 w-3.5 items-center justify-center rounded-full bg-black/55 text-[9.5px] leading-none">
                    🌟
                  </span>
                  <span className="sc-pill-stroke text-amber-100">觉醒合体!</span>
                </span>
              ) : isConvertibleSpecial ? (
                <span
                  data-testid={`skill-ball-tier-pill-${idx}`}
                  className={`sc-pill-stroke mt-1 max-w-[94%] rounded-xl border border-[#120c22] px-1.5 py-0.5 text-center text-[9px] leading-tight break-keep whitespace-normal min-[360px]:text-[9.5px] ${
                    curBallTier === 0
                      ? 'bg-gradient-to-b from-[#f59e0b] to-[#d97706] text-white'
                      : nextBallTier >= 3
                        ? 'bg-gradient-to-b from-[#c084fc] to-[#7c3aed] text-amber-100'
                        : 'bg-gradient-to-b from-[#38bdf8] to-[#0284c7] text-white'
                  }`}
                >
                  {curBallTier === 0
                    ? hasNormalBallToConvert
                      ? '🔄转化普球·Lv.1'
                      : '✨解锁·Lv.1'
                    : `⬆️Lv.${curBallTier}➔Lv.${nextBallTier}`}
                </span>
              ) : (
                <span
                  className={`sc-pill-stroke mt-1 max-w-[94%] rounded-xl border border-[#120c22] px-2 py-0.5 text-center text-[9.5px] leading-tight break-keep whitespace-normal min-[360px]:text-[10px] ${
                    curLv === 0
                      ? 'bg-gradient-to-b from-[#f59e0b] to-[#d97706] text-white'
                      : 'bg-gradient-to-b from-[#38bdf8] to-[#0284c7] text-white'
                  }`}
                >
                  {curLv === 0
                    ? skill.ballGrant
                      ? '新魔球!'
                      : '新技能!'
                    : `Lv.${curLv}➔Lv.${curLv + 1}`}
                </span>
              )}

              {schoolMeta && (
                <span
                  data-testid={`skill-school-tag-${idx}`}
                  style={{ borderColor: `${schoolMeta.colorHex}88` }}
                  className="mt-1 inline-flex items-center gap-0.5 whitespace-nowrap rounded-full border bg-[#0c1224]/92 px-1.5 py-0.5 text-[9.5px]"
                >
                  <span className="sc-emoji text-[10px] leading-none">
                    {schoolMeta.icon}
                  </span>
                  <span
                    style={{ color: schoolMeta.colorHex }}
                    className="sc-pill-stroke leading-none"
                  >
                    {schoolMeta.label}
                  </span>
                </span>
              )}

              <div
                className={`relative my-1.5 flex h-15 w-15 items-center justify-center rounded-2xl border-2 shadow-[inset_0_2px_0_rgba(255,255,255,0.22),0_4px_10px_rgba(0,0,0,0.5)] ${
                  isAwakening
                    ? 'border-amber-300 bg-[radial-gradient(circle_at_50%_38%,rgba(250,204,21,0.44)_0%,#1e1b38_78%)]'
                    : theme.socketBg
                }`}
              >
                <span className="sc-emoji text-4xl">{skill.icon}</span>
                {/* Non-Misfiring [?] Quick-Inspect Badge on Icon Socket */}
                <button
                  type="button"
                  data-testid={`skill-inspect-${idx}`}
                  aria-label={`查看${skill.title}详情`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    soundDirector.playButtonUp();
                    onInspectEntry(`skill:${skill.id}`);
                  }}
                  className="absolute -top-1.5 -right-2.5 z-20 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-black bg-[#0d1326] text-[11px] font-black text-sky-200 shadow-md after:absolute after:-inset-2.5 after:content-[''] active:scale-90"
                >
                  ?
                </button>
              </div>

              <span className="sc-text-stroke max-w-full px-1 text-center text-sm leading-tight break-keep min-[360px]:text-base">
                {skill.title}
              </span>
              {skill.rarity && skill.rarity !== 'common' && (
                <span
                  className={`sc-pill-stroke rounded-full px-1.5 text-[9.5px] ${
                    skill.rarity === 'legend' ? 'bg-amber-500/80 text-white' : 'bg-violet-600/80 text-white'
                  }`}
                >
                  {skill.rarity === 'legend' ? '传说机制' : '稀有机制'}
                </span>
              )}

              <span className="sc-pill-stroke mt-1.5 max-w-[94%] rounded-xl border border-emerald-950 bg-gradient-to-b from-[#34d399] to-[#059669] px-1.5 py-0.5 text-center text-[10px] leading-tight break-keep whitespace-normal text-white shadow min-[360px]:text-[10.5px]">
                {renderEmojiSafeText(
                  isConvertibleSpecial && curBallTier >= 1
                    ? `强化全系至 Lv.${nextBallTier}`
                    : skill.deltaChip,
                )}
              </span>

              {(skill.subChip || (isConvertibleSpecial && curBallTier >= 1)) && (
                <span
                  className={`mt-1 inline-flex max-w-full flex-wrap items-center justify-center gap-0.5 px-1 text-center text-[9.5px] leading-tight font-bold break-keep ${
                    isAwakening ? 'text-amber-200' : 'text-slate-300'
                  }`}
                >
                  {renderEmojiSafeText(
                    isConvertibleSpecial && curBallTier >= 1
                      ? `${hasNormalBallToConvert ? '+转化1普球 · ' : ''}全系特效/光环升级`
                      : (skill.subChip ?? ''),
                  )}
                </span>
              )}
            </div>
          );
        })}
      </div>
      </div>
    </div>
  );
};

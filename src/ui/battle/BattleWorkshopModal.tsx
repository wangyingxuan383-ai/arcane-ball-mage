import React from 'react';
import type {
  CombatPhase,
  CombatRunState,
  PendingArcaneEvent,
} from '../../core/contracts';
import { renderEmojiSafeText } from '../emojiText';
import { JuicyButton } from '../JuicyButton';

export interface BattleWorkshopModalProps {
  run: CombatRunState;
  phase: CombatPhase;
  pendingEvent: PendingArcaneEvent | null | undefined;
  onResolveChoice: (choiceId: string, rewardText: string) => void;
  onInspectEntry: (entryId: string) => void;
}

export const BattleWorkshopModal: React.FC<BattleWorkshopModalProps> = ({
  run,
  phase,
  pendingEvent,
  onResolveChoice,
  onInspectEntry,
}) => {
  if (phase !== 'aiming' || !pendingEvent) {
    return null;
  }

  const normalCount = run.ballDeck.filter((kind) => kind === 'normal').length;
  const manaPct = Math.floor(Math.max(0, run.manaCharge ?? 0));

  return (
    <div
      data-testid="modal-arcane-event"
      className="safe-shell fixed inset-0 z-45 flex flex-col items-center justify-center bg-[#060814]/88 px-4"
    >
      <div
        data-testid="arcane-workshop-modal"
        className="sc-card flex max-h-[min(90dvh,100%)] w-full max-w-[388px] flex-col overflow-hidden"
      >
        {/* Atmospheric Painted Workshop / Altar Diorama Header + Live Status Strip */}
        <header className="flex shrink-0 flex-col border-b-2 border-[#120c22] bg-[#0b1022]">
          <div className="relative h-32 w-full overflow-hidden">
            <img
              src="/assets/diorama_event_altar.jpg"
              alt={pendingEvent.title}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0b1022] via-[#0d1328]/48 to-transparent" />
            <div className="absolute inset-x-3 bottom-2 flex items-end justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/80 bg-purple-700/90 px-2 py-0.5 text-[10px]">
                  <span className="sc-emoji text-[10px]">⚒️</span>
                  <span className="sc-pill-stroke text-amber-200">
                    秘术工坊与圣坛 · 第 {pendingEvent.wave} 波
                  </span>
                </span>
                <h3 className="sc-title-stroke mt-0.5 text-xl text-amber-200">
                  {pendingEvent.title}
                </h3>
              </div>
              <button
                type="button"
                aria-label={`查看${pendingEvent.title}详情`}
                onClick={() => onInspectEntry(`event:${pendingEvent.eventId}`)}
                className="flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-black bg-slate-800/90 text-sm font-black text-sky-200 active:scale-95"
              >
                ?
              </button>
            </div>
          </div>

          {/* Live HP / Shield / Mana / Ball Deck Status Strip */}
          <div
            data-testid="workshop-status-strip"
            className="flex flex-wrap items-center justify-center gap-1.5 px-2.5 pt-1 pb-2"
          >
            <span
              data-testid="workshop-status-hp"
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-emerald-400/60 bg-[#132232] px-2 py-0.5 text-[10.5px]"
            >
              <span className="sc-pill-stroke text-emerald-200">
                {renderEmojiSafeText(`❤️ ${run.heroHp}/${run.heroMaxHp}`)}
              </span>
              {run.heroShield > 0 && (
                <span className="sc-pill-stroke text-cyan-200">
                  {renderEmojiSafeText(`🛡️ ${run.heroShield}`)}
                </span>
              )}
            </span>

            <span
              data-testid="workshop-status-mana"
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-300/60 bg-[#1e1b38] px-2 py-0.5 text-[10.5px]"
            >
              <span className="sc-pill-stroke text-amber-200">
                {renderEmojiSafeText(`⚡ 奥义 ${manaPct}%`)}
              </span>
            </span>

            <span
              data-testid="workshop-status-deck"
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-sky-400/60 bg-[#131d36] px-2 py-0.5 text-[10.5px]"
            >
              <span className="sc-pill-stroke text-sky-200">
                {renderEmojiSafeText(
                  `🔮 弹仓 ${run.ballDeck.length}颗 (普通×${normalCount})`,
                )}
              </span>
            </span>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain p-3.5">
          <p className="sc-pill-stroke text-center text-xs text-slate-200">
            {pendingEvent.subtitle}
          </p>

          {pendingEvent.choices.map((ch, idx) => (
            <JuicyButton
              key={ch.id}
              data-testid={`event-choice-${idx}`}
              variant={
                ch.variant === 'gold'
                  ? 'gold'
                  : ch.variant === 'crimson'
                    ? 'crimson'
                    : ch.variant === 'purple'
                      ? 'purple'
                      : 'green'
              }
              size="md"
              onClick={() => onResolveChoice(ch.id, ch.rewardChip)}
              className="w-full"
              faceClassName="px-3 py-2"
              labelClassName="w-full flex-col items-stretch gap-1"
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 text-left text-xs">
                  <span className="sc-emoji shrink-0 text-base">{ch.icon}</span>
                  <span className="leading-snug">{ch.title}</span>
                </span>
                <span className="shrink-0 rounded-full bg-black/45 px-2 py-0.5 text-[10px] leading-snug text-rose-200">
                  {renderEmojiSafeText(ch.costChip)}
                </span>
              </span>
              <span className="flex w-full items-center justify-start">
                <span className="rounded-full bg-black/55 px-2.5 py-0.5 text-left text-[10.5px] leading-snug text-amber-200">
                  {renderEmojiSafeText(ch.rewardChip)}
                </span>
              </span>
            </JuicyButton>
          ))}
        </div>
      </div>
    </div>
  );
};

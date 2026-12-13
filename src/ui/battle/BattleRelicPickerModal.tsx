import React from 'react';
import type { CombatPhase, RunRelicId } from '../../core/contracts';
import { RUN_RELIC_META } from '../../core/mageArsenalCatalog';
import { renderEmojiSafeText } from '../emojiText';
import { JuicyButton } from '../JuicyButton';

export interface BattleRelicPickerModalProps {
  phase: CombatPhase;
  /** head of `run.pendingRelicChoices` (up to 3 candidates) */
  offer: readonly RunRelicId[] | null | undefined;
  queuedCount: number;
  ownedCount?: number;
  maxCount?: number;
  onPick: (relicId: RunRelicId) => void;
  onInspectEntry: (entryId: string) => void;
}

const RARITY_LABEL: Record<'rare' | 'epic' | 'mythic' | 'cursed', string> = {
  rare: '稀有',
  epic: '史诗',
  mythic: '传说',
  cursed: '诅咒',
};

const RARITY_VARIANT: Record<'rare' | 'epic' | 'mythic' | 'cursed', 'green' | 'purple' | 'gold' | 'crimson'> = {
  rare: 'green',
  epic: 'purple',
  mythic: 'gold',
  cursed: 'crimson',
};

/** v7.2: run relic 1-of-3 picker (boss / elite drops and relic events). */
export const BattleRelicPickerModal: React.FC<BattleRelicPickerModalProps> = ({
  phase,
  offer,
  queuedCount,
  ownedCount,
  maxCount,
  onPick,
  onInspectEntry,
}) => {
  if (phase !== 'aiming' || !offer || offer.length === 0) return null;
  const capacityLabel =
    typeof ownedCount === 'number' && typeof maxCount === 'number'
      ? `（本局已持 ${ownedCount}/${maxCount}）`
      : '';

  return (
    <div
      data-testid="modal-relic-picker"
      className="safe-modal-overlay fixed inset-0 z-46 mx-auto flex h-full w-full max-w-[480px] flex-col items-center justify-center bg-[#060814]/88 px-4"
    >
      <div className="sc-card flex max-h-[min(90dvh,100%)] w-full max-w-[388px] flex-col gap-2.5 overflow-y-auto overscroll-contain p-3.5">
        <div className="text-center">
          <h3 className="sc-title-stroke text-xl text-amber-200">秘宝三选一</h3>
          <p className="sc-pill-stroke mt-0.5 text-[11px] text-slate-300">
            选择一件本局秘宝{capacityLabel}
            {queuedCount > 1 ? ` · 还有 ${queuedCount - 1} 次待选` : ''}
          </p>
        </div>
        {offer.map((id, idx) => {
          const meta = RUN_RELIC_META[id];
          if (!meta) return null;
          return (
            <div key={id} className="flex items-stretch gap-1.5">
              <JuicyButton
                data-testid={`relic-choice-${idx}`}
                variant={RARITY_VARIANT[meta.rarity]}
                size="md"
                onClick={() => onPick(id)}
                className="min-w-0 flex-1"
                faceClassName="px-3 py-2"
                labelClassName="w-full flex-col items-stretch gap-1"
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="inline-flex min-w-0 items-center gap-1.5 text-left text-xs">
                    <span className="sc-emoji shrink-0 text-base">{meta.icon}</span>
                    <span className="leading-snug">{meta.name}</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-black/45 px-2 py-0.5 text-[10px] text-amber-200">
                    {RARITY_LABEL[meta.rarity]}
                  </span>
                </span>
                <span className="rounded-md bg-black/45 px-2 py-1 text-left text-[10.5px] leading-snug text-slate-100">
                  {renderEmojiSafeText(meta.desc)}
                </span>
              </JuicyButton>
              <button
                type="button"
                aria-label={`查看${meta.name}详情`}
                onClick={() => onInspectEntry(`run_relic:${id}`)}
                className="flex min-h-[44px] w-11 min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-xl border-2 border-black bg-slate-800/90 text-sm font-black text-sky-200 active:scale-95"
              >
                ?
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

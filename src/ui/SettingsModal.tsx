import React, { useEffect } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import { getCodexNotificationCount, useGameStore } from '../store/useGameStore';
import {
  CodexBookIcon,
  CoinIcon,
  GemIcon,
  NextIcon,
  SettingsGearIcon,
  TicketIcon,
} from './GameIcons';
import { JuicyButton } from './JuicyButton';

export interface SettingsModalProps {
  onClose?: () => void;
}

interface SettingSwitchRowProps {
  testId: string;
  emoji: string;
  title: string;
  enabled: boolean;
  onLabel?: string;
  offLabel?: string;
  onToggle: () => void;
}

const SettingSwitchRow: React.FC<SettingSwitchRowProps> = ({
  testId,
  emoji,
  title,
  enabled,
  onLabel = '已开启',
  offLabel = '已关闭',
  onToggle,
}) => (
  <button
    type="button"
    data-testid={testId}
    aria-pressed={enabled}
    onClick={onToggle}
    className="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-2xl border-2 border-[#18223d] bg-gradient-to-b from-[#1a2440] to-[#11182c] px-3 py-2 text-left shadow-[0_3px_0_#0b0e1c] transition-transform active:scale-98"
  >
    <div className="flex min-w-0 items-center gap-2">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-black/75 bg-[#0d1326]">
        <span className="sc-emoji text-base">{emoji}</span>
      </span>
      <span className="sc-pill-stroke text-sm text-white">{title}</span>
    </div>

    <div className="flex shrink-0 items-center gap-2">
      <span
        className={`sc-pill-stroke rounded-full border border-[#120c22] px-2 py-0.5 text-[10px] ${
          enabled
            ? 'bg-emerald-600 text-emerald-100'
            : 'bg-slate-700 text-slate-300'
        }`}
      >
        {enabled ? onLabel : offLabel}
      </span>

      <span
        className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full border-2 border-[#0d1020] p-0.5 transition-colors duration-200 ${
          enabled ? 'bg-gradient-to-r from-[#22c55e] to-[#16a34a]' : 'bg-[#2a344c]'
        }`}
      >
        <span
          style={{
            transition: 'transform 340ms var(--spring-juicy)',
            transform: enabled ? 'translateX(22px)' : 'translateX(0px)',
          }}
          className="h-5 w-5 rounded-full border-2 border-[#120c22] bg-white shadow-md"
        />
      </span>
    </div>
  </button>
);

export const SettingsModal: React.FC<SettingsModalProps> = ({ onClose }) => {
  const settingsOpen = useGameStore((s) => s.settingsOpen);
  const screen = useGameStore((s) => s.screen);
  const save = useGameStore((s) => s.save);
  const closeSettings = useGameStore((s) => s.closeSettings);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const toggleHaptics = useGameStore((s) => s.toggleHaptics);
  const toggleDamageNumbers = useGameStore((s) => s.toggleDamageNumbers);
  const toggleReducedShake = useGameStore((s) => s.toggleReducedShake);
  const openCodex = useGameStore((s) => s.openCodex);
  const replayTutorial = useGameStore((s) => s.replayTutorial);
  const skipPrologueToChapter2 = useGameStore((s) => s.skipPrologueToChapter2);

  const handleClose = () => {
    soundDirector.unlock();
    soundDirector.playButtonUp();
    closeSettings();
    onClose?.();
  };

  // Intercept Android Hardware Back & Escape key when settings modal is open
  useEffect(() => {
    if (!settingsOpen) return;
    const onBack = (ev: Event) => {
      if (useGameStore.getState().quickInspectEntryId) return;
      ev.preventDefault();
      closeSettings();
      onClose?.();
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      if (useGameStore.getState().quickInspectEntryId) return;
      ev.preventDefault();
      closeSettings();
      onClose?.();
    };
    window.addEventListener('arcane-back-press', onBack);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('arcane-back-press', onBack);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [settingsOpen, closeSettings, onClose]);

  if (!settingsOpen) {
    return null;
  }

  const soundOn = !save.soundMuted;
  const hapticsOn = save.hapticsEnabled;
  const damageNumbersOn = save.showDamageNumbers ?? true;
  const reducedShakeOn = Boolean(save.reducedScreenShake);
  const codexBadgeCount = getCodexNotificationCount(save);
  const canSkipPrologue = save.unlockedChapter < 2;

  return (
    <div
      data-testid="modal-settings"
      onClick={handleClose}
      className="fixed inset-0 z-[68] mx-auto flex h-full w-full max-w-[480px] items-center justify-center bg-[#060914]/88 px-3.5 pt-[max(calc(var(--safe-inset-top)+12px),44px)] pb-[max(var(--safe-inset-bottom),16px)] backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-merge-pop sc-card relative flex max-h-full w-full max-w-[384px] flex-col gap-3 overflow-y-auto p-4"
      >
        {/* Header Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 whitespace-nowrap">
            <SettingsGearIcon size={22} />
            <h2 className="sc-title-stroke text-xl text-amber-200">偏好设置与指引</h2>
          </div>

          <JuicyButton
            data-testid="btn-close-settings"
            variant="crimson"
            size="icon"
            aria-label="关闭设置"
            onClick={handleClose}
            className="min-h-[46px] min-w-[46px] shrink-0"
          >
            ✕
          </JuicyButton>
        </div>

        {/* 4 Tactile Preference Switch Rows */}
        <div className="flex flex-col gap-2">
          <SettingSwitchRow
            testId="setting-toggle-sound"
            emoji={soundOn ? '🔊' : '🔇'}
            title="游戏音乐音效"
            enabled={soundOn}
            onToggle={() => {
              soundDirector.unlock();
              toggleMute();
              if (save.soundMuted) {
                soundDirector.playButtonUp();
              }
            }}
          />

          <SettingSwitchRow
            testId="setting-toggle-haptics"
            emoji="📳"
            title="打击触感震动"
            enabled={hapticsOn}
            onToggle={() => {
              soundDirector.unlock();
              soundDirector.playButtonUp();
              toggleHaptics();
            }}
          />

          <SettingSwitchRow
            testId="setting-toggle-damage-numbers"
            emoji="🔢"
            title="战斗伤害跳字"
            enabled={damageNumbersOn}
            onToggle={() => {
              soundDirector.unlock();
              soundDirector.playButtonUp();
              toggleDamageNumbers();
            }}
          />

          <SettingSwitchRow
            testId="setting-toggle-reduced-shake"
            emoji="🎬"
            title="画面震屏减弱"
            enabled={reducedShakeOn}
            onToggle={() => {
              soundDirector.unlock();
              soundDirector.playButtonUp();
              toggleReducedShake();
            }}
          />
        </div>

        {/* Divider */}
        <div className="h-[2px] w-full rounded-full bg-[#131a30]" />

        {/* Quick Actions Area */}
        <div className="flex flex-col gap-2">
          <JuicyButton
            data-testid="btn-settings-open-codex"
            variant="purple"
            size="md"
            badgeCount={codexBadgeCount}
            onClick={() => {
              closeSettings();
              onClose?.();
              openCodex('rules');
            }}
            className="w-full"
            faceClassName="px-3 whitespace-nowrap"
            labelClassName="text-sm whitespace-nowrap"
          >
            <CodexBookIcon size={18} />
            <span>打开万象秘术百科</span>
          </JuicyButton>

          <JuicyButton
            data-testid="btn-settings-replay-tutorial"
            variant="blue"
            size="md"
            onClick={() => {
              replayTutorial();
              onClose?.();
            }}
            className="w-full"
            faceClassName="px-3 whitespace-nowrap"
            labelClassName="text-sm whitespace-nowrap"
          >
            <span className="sc-emoji">🎓</span>
            <span>
              {screen === 'battle'
                ? '重温第1章新手引导（重开首章）'
                : '重温第1章新手引导'}
            </span>
          </JuicyButton>

          {canSkipPrologue && (
            <JuicyButton
              data-testid="btn-settings-skip-prologue"
              variant="gold"
              size="md"
              onClick={() => {
                soundDirector.playVictoryFanfare();
                skipPrologueToChapter2();
                closeSettings();
                onClose?.();
              }}
              className="w-full ring-2 ring-amber-300/85"
              faceClassName="px-2.5 py-2 whitespace-nowrap"
              labelClassName="flex-col gap-1 text-xs whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-1.5 text-sm">
                <NextIcon size={16} />
                <span>跳过序章直入第2章</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-0.5 text-[11px]">
                <span className="inline-flex items-center gap-0.5">
                  <CoinIcon size={12} />
                  <span className="text-amber-200">+420</span>
                </span>
                <span className="inline-flex items-center gap-0.5">
                  <GemIcon size={12} />
                  <span className="text-sky-200">+70</span>
                </span>
                <span className="inline-flex items-center gap-0.5">
                  <TicketIcon size={12} />
                  <span className="text-amber-100">+3</span>
                </span>
              </span>
            </JuicyButton>
          )}
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;

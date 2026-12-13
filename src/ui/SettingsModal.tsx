import React, { useCallback, useEffect, useState } from 'react';
import { soundDirector } from '../audio/SoundDirector';
import type { PersistentSave } from '../core/contracts';
import { APP_DISPLAY_VERSION } from '../platform/appUpdater';
import {
  LAST_GOOD_BACKUP_KEY,
  PRE_IMPORT_BACKUP_KEY,
  type SaveCodePreviewResult,
  exportSaveCode,
  persistSaveDualLayer,
  previewSaveCode,
  readBackupSave,
} from '../store/savePersistence';
import {
  getCodexNotificationCount,
  persistAutoSavedRun,
  useGameStore,
} from '../store/useGameStore';
import {
  CodexBookIcon,
  CoinIcon,
  CrystalIcon,
  GemIcon,
  NextIcon,
  SettingsGearIcon,
} from './GameIcons';
import { AppUpdateCard } from './AppUpdateCard';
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
    className="flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-2xl border-2 border-[#18223d] bg-gradient-to-b from-[#1a2440] to-[#11182c] px-3 py-1.5 text-left shadow-[0_3px_0_#0b0e1c] transition-transform active:scale-98"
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
  const toggleBgmMute = useGameStore((s) => s.toggleBgmMute);
  const toggleSfxMute = useGameStore((s) => s.toggleSfxMute);
  const toggleLowVfxMode = useGameStore((s) => s.toggleLowVfxMode);
  const toggleHaptics = useGameStore((s) => s.toggleHaptics);
  const toggleDamageNumbers = useGameStore((s) => s.toggleDamageNumbers);
  const toggleReducedShake = useGameStore((s) => s.toggleReducedShake);
  const openCodex = useGameStore((s) => s.openCodex);
  const replayTutorial = useGameStore((s) => s.replayTutorial);
  const skipPrologueToChapter2 = useGameStore((s) => s.skipPrologueToChapter2);
  const resetSaveToStarter = useGameStore((s) => s.resetSaveToStarter);
  const restoreBackupSave = useGameStore((s) => s.restoreBackupSave);
  // v7.1: backup slots (undo last import/reset, last save that loaded fine)
  const [backupInfo] = useState(() => {
    const pre = readBackupSave(PRE_IMPORT_BACKUP_KEY);
    const good = readBackupSave(LAST_GOOD_BACKUP_KEY);
    return {
      preImportChapter: pre ? pre.unlockedChapter : null,
      lastGoodChapter: good ? good.unlockedChapter : null,
    };
  });
  const [confirmRestoreKind, setConfirmRestoreKind] = useState<'pre_import' | 'last_good' | null>(
    null,
  );

  const [exportedCode, setExportedCode] = useState('');
  const [exportFeedback, setExportFeedback] = useState('');
  const [importInput, setImportInput] = useState('');
  const [importError, setImportError] = useState('');
  const [importPreview, setImportPreview] = useState<
    Extract<SaveCodePreviewResult, { ok: true }> | null
  >(null);
  const [confirmResetStep, setConfirmResetStep] = useState(false);

  const resetBackupUiState = useCallback(() => {
    setExportedCode('');
    setExportFeedback('');
    setImportInput('');
    setImportError('');
    setImportPreview(null);
    setConfirmResetStep(false);
  }, []);

  const handleClose = () => {
    soundDirector.unlock();
    soundDirector.playButtonUp();
    resetBackupUiState();
    closeSettings();
    onClose?.();
  };

  // Intercept Android Hardware Back & Escape key when settings modal is open
  useEffect(() => {
    if (!settingsOpen) return;
    const onBack = (ev: Event) => {
      if (ev.defaultPrevented || useGameStore.getState().quickInspectEntryId) return;
      ev.preventDefault();
      resetBackupUiState();
      closeSettings();
      onClose?.();
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || ev.defaultPrevented) return;
      if (useGameStore.getState().quickInspectEntryId) return;
      ev.preventDefault();
      resetBackupUiState();
      closeSettings();
      onClose?.();
    };
    window.addEventListener('arcane-back-press', onBack);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('arcane-back-press', onBack);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [settingsOpen, closeSettings, onClose, resetBackupUiState]);

  if (!settingsOpen) {
    return null;
  }

  const bgmMuted = save.bgmMuted ?? Boolean(save.soundMuted);
  const sfxMuted = save.sfxMuted ?? Boolean(save.soundMuted);
  const bgmOn = !bgmMuted;
  const sfxOn = !sfxMuted;
  const hapticsOn = save.hapticsEnabled;
  const lowVfxOn = Boolean(save.lowVfxMode);
  const damageNumbersOn = save.showDamageNumbers ?? true;
  const reducedShakeOn = Boolean(save.reducedScreenShake);
  const codexBadgeCount = getCodexNotificationCount(save);
  const canSkipPrologue = save.unlockedChapter < 2;

  const handleExportSaveCode = () => {
    const code = exportSaveCode(save);
    setExportedCode(code);
    setExportFeedback('ABM6- 存档码已生成并复制');
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(code).catch(() => {
        // Read-only selectable fallback input remains visible below for restricted WebViews
      });
    }
  };

  const handlePreviewImportSave = () => {
    const preview = previewSaveCode(importInput);
    if (!preview.ok) {
      setImportPreview(null);
      setImportError(preview.error);
      return;
    }
    setImportError('');
    setImportPreview(preview);
  };

  const handleConfirmImportSave = () => {
    if (!importPreview) return;
    const st: {
      save: PersistentSave;
      importSaveSnapshot?: (nextSave: PersistentSave) => unknown;
    } = useGameStore.getState();
    if (typeof st.importSaveSnapshot === 'function') {
      st.importSaveSnapshot(importPreview.save);
    } else {
      persistSaveDualLayer(importPreview.save);
      persistAutoSavedRun(null);
      const impBgm = importPreview.save.bgmMuted ?? Boolean(importPreview.save.soundMuted);
      const impSfx = importPreview.save.sfxMuted ?? Boolean(importPreview.save.soundMuted);
      soundDirector.setConfig({
        muted: Boolean(impBgm && impSfx),
        bgmMuted: impBgm,
        sfxMuted: impSfx,
        haptics: importPreview.save.hapticsEnabled,
      });
      useGameStore.setState({
        save: importPreview.save,
        autoSavedRun: null,
        activeRun: null,
        screen: 'home',
        activeTab: 'adventure',
      });
    }
    soundDirector.unlock();
    soundDirector.playVictoryFanfare();
    resetBackupUiState();
    closeSettings();
    onClose?.();
  };

  return (
    <div
      data-testid="modal-settings"
      onClick={handleClose}
      className="safe-modal-overlay fixed inset-0 z-[82] mx-auto flex h-full w-full max-w-[480px] items-center justify-center bg-[#060914]/88 px-3.5 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-pop sc-card relative flex max-h-full w-full max-w-[384px] flex-col gap-2.5 overflow-hidden p-4"
      >
        {/* Header Row */}
        <div className="flex shrink-0 items-center justify-between gap-2">
          <div className="flex items-center gap-2 whitespace-nowrap">
            <SettingsGearIcon size={22} />
            <h2 className="sc-title-stroke text-xl text-amber-200">游戏设置</h2>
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

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
          {/* 6 Independent Tactile Preference Switch Rows (>= 48px each) */}
        <div className="flex flex-col gap-1.5">
          <SettingSwitchRow
            testId="toggle-bgm-mute"
            emoji="🎵"
            title="背景音乐"
            enabled={bgmOn}
            onToggle={() => {
              soundDirector.unlock();
              toggleBgmMute();
              soundDirector.playButtonUp();
            }}
          />

          <SettingSwitchRow
            testId="toggle-sfx-mute"
            emoji={sfxOn ? '🔊' : '🔇'}
            title="战斗音效"
            enabled={sfxOn}
            onToggle={() => {
              soundDirector.unlock();
              toggleSfxMute();
              if (sfxMuted) {
                soundDirector.playButtonUp();
              }
            }}
          />

          <SettingSwitchRow
            testId="setting-toggle-haptics"
            emoji="📳"
            title="触感震动"
            enabled={hapticsOn}
            onToggle={() => {
              soundDirector.unlock();
              toggleHaptics();
              soundDirector.playButtonDown();
            }}
          />

          <SettingSwitchRow
            testId="toggle-low-vfx"
            emoji="✨"
            title="精简特效"
            enabled={lowVfxOn}
            onToggle={() => {
              soundDirector.unlock();
              soundDirector.playButtonUp();
              toggleLowVfxMode();
            }}
          />

          <SettingSwitchRow
            testId="setting-toggle-damage-numbers"
            emoji="🔢"
            title="伤害跳字"
            enabled={damageNumbersOn}
            onToggle={() => {
              soundDirector.unlock();
              soundDirector.playButtonUp();
              toggleDamageNumbers();
            }}
          />

          <SettingSwitchRow
            testId="setting-toggle-reduced-shake"
            emoji="📷"
            title="减弱震屏"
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

        {/* Save Backup & Restore Card (ABM6- + ABM5- Backward Compatibility) */}
        <div className="flex flex-col gap-2 rounded-2xl border-2 border-[#18223d] bg-gradient-to-b from-[#17223d] to-[#0f162a] p-3 shadow-[0_3px_0_#0b0e1c]">
          <div className="flex items-center justify-between gap-2">
            <span className="sc-pill-stroke text-sm text-amber-200">存档备份与恢复</span>
            <span className="rounded-full border border-[#120c22] bg-[#0b1021] px-2 py-0.5 text-[10px] font-bold text-sky-200">
              ABM6- · 兼容 ABM5-
            </span>
          </div>

          <p className="text-[11px] leading-snug font-bold text-slate-300">
            导出 v6.0 校验存档码（ABM6-），完整向下兼容旧版 ABM5- 备份码。
          </p>

          <JuicyButton
            data-testid="btn-export-save-code"
            variant="gold"
            size="sm"
            onClick={handleExportSaveCode}
            className="min-h-[44px] w-full"
            faceClassName="px-3 whitespace-nowrap"
            labelClassName="text-xs whitespace-nowrap"
          >
            <span>导出并复制 ABM6- 存档码</span>
          </JuicyButton>

          {exportFeedback && (
            <div className="flex flex-col gap-1.5">
              <span className="sc-pill-stroke text-xs text-emerald-300">{exportFeedback}</span>
              {exportedCode && (
                <input
                  type="text"
                  readOnly
                  aria-label="已生成的存档码"
                  value={exportedCode}
                  onFocus={(e) => e.currentTarget.select()}
                  onClick={(e) => e.currentTarget.select()}
                  className="min-h-[44px] w-full rounded-xl border-2 border-[#120c22] bg-[#090e1d] px-2.5 py-1.5 font-mono text-[11px] text-sky-200 outline-none select-all"
                />
              )}
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              type="text"
              data-testid="input-import-save-code"
              value={importInput}
              onChange={(e) => {
                setImportInput(e.target.value);
                setImportError('');
                setImportPreview(null);
              }}
              placeholder="粘贴 ABM6- 或 ABM5- 存档码"
              aria-label="输入存档码"
              className="min-h-[44px] min-w-0 flex-1 rounded-xl border-2 border-[#120c22] bg-[#090e1d] px-2.5 py-1.5 font-mono text-xs text-white placeholder:text-slate-400 focus:border-sky-400 focus:outline-none"
            />
            <JuicyButton
              data-testid="btn-preview-import-save"
              variant="blue"
              size="sm"
              onClick={handlePreviewImportSave}
              className="min-h-[44px] shrink-0"
              faceClassName="px-3 whitespace-nowrap"
              labelClassName="text-xs whitespace-nowrap"
            >
              <span>校验存档</span>
            </JuicyButton>
          </div>

          {importError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/75 bg-rose-950/85 px-2.5 py-1.5 text-xs font-bold text-rose-200"
            >
              {importError}
            </div>
          )}

          {importPreview && (
            <div className="flex flex-col gap-2 rounded-xl border border-amber-400/70 bg-amber-950/60 p-2.5">
              <p className="sc-pill-stroke text-xs text-amber-100">
                即将恢复：第 {importPreview.summary.unlockedChapter} 章 · 累计{' '}
                {importPreview.summary.totalStars}★ · 宝石 {importPreview.summary.gems}
              </p>
              <JuicyButton
                data-testid="btn-confirm-import-save"
                variant="green"
                size="sm"
                onClick={handleConfirmImportSave}
                className="min-h-[44px] w-full"
                faceClassName="px-3 whitespace-nowrap"
                labelClassName="text-xs whitespace-nowrap"
              >
                <span>确认恢复存档</span>
              </JuicyButton>
            </div>
          )}
        </div>

        {/* Divider */}
        <div className="h-[2px] w-full rounded-full bg-[#131a30]" />

        {/* App Update Checker & Android In-App APK Updater */}
        <AppUpdateCard />

        {/* Divider */}
        <div className="h-[2px] w-full rounded-full bg-[#131a30]" />

        {/* Quick Actions Area */}
        <div className="flex flex-col gap-2">
          <JuicyButton
            data-testid="btn-settings-open-codex"
            variant="purple"
            size="md"
            badgeDot={codexBadgeCount > 0 && save.unlockedChapter >= 2}
            onClick={() => {
              resetBackupUiState();
              closeSettings();
              onClose?.();
              openCodex('guide');
            }}
            className="w-full"
            faceClassName="px-3 whitespace-nowrap"
            labelClassName="text-sm whitespace-nowrap"
          >
            <CodexBookIcon size={18} />
            <span>玩法指南与秘术图鉴</span>
          </JuicyButton>

          <JuicyButton
            data-testid="btn-settings-replay-tutorial"
            variant="blue"
            size="md"
            onClick={() => {
              resetBackupUiState();
              replayTutorial();
              onClose?.();
            }}
            className="w-full"
            faceClassName="px-3 whitespace-nowrap"
            labelClassName="text-sm whitespace-nowrap"
          >
            <span className="sc-emoji">🎓</span>
            <span>{screen === 'battle' ? '重温引导（重开首章）' : '重温引导'}</span>
          </JuicyButton>

          {canSkipPrologue && (
            <JuicyButton
              data-testid="btn-settings-skip-prologue"
              variant="gold"
              size="md"
              onClick={() => {
                soundDirector.playVictoryFanfare();
                resetBackupUiState();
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
                <span>跳过序章进入第2章</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-0.5 text-[11px]">
                <span className="inline-flex items-center gap-0.5">
                  <CoinIcon size={12} />
                  <span className="text-amber-200">+260</span>
                </span>
                <span className="inline-flex items-center gap-0.5">
                  <GemIcon size={12} />
                  <span className="text-sky-200">+60</span>
                </span>
                <span className="inline-flex items-center gap-0.5">
                  <CrystalIcon size={12} />
                  <span className="text-fuchsia-200">+2</span>
                </span>
              </span>
            </JuicyButton>
          )}

          {/* Double-Confirmed Reset Save to Pure Starter */}
          {!confirmResetStep ? (
            <JuicyButton
              data-testid="btn-settings-reset-save"
              variant="slate"
              size="sm"
              onClick={() => {
                soundDirector.unlock();
                soundDirector.playButtonDown();
                setConfirmResetStep(true);
              }}
              className="min-h-[44px] w-full"
              faceClassName="px-3 whitespace-nowrap"
              labelClassName="text-xs text-rose-200 whitespace-nowrap"
            >
              <span className="sc-emoji">🔄</span>
              <span>重开全新存档（清空本地进度）</span>
            </JuicyButton>
          ) : (
            <div
              data-testid="confirm-reset-save-box"
              className="flex flex-col gap-2 rounded-2xl border-2 border-rose-500/80 bg-rose-950/70 p-2.5"
            >
              <p className="text-[11px] font-bold leading-snug text-rose-100">
                ⚠️ 确认重置？将永久清空本地关卡、装备、法师、魔宠与战斗进度（建议先导出 ABM6- 存档码备份），回到纯净第 1 章开局。
              </p>
              <div className="grid grid-cols-2 gap-2">
                <JuicyButton
                  data-testid="btn-cancel-reset-save"
                  variant="slate"
                  size="sm"
                  onClick={() => {
                    soundDirector.playButtonUp();
                    setConfirmResetStep(false);
                  }}
                  className="min-h-[44px] w-full"
                  faceClassName="px-2 whitespace-nowrap"
                  labelClassName="text-xs whitespace-nowrap"
                >
                  <span>取消</span>
                </JuicyButton>
                <JuicyButton
                  data-testid="btn-confirm-reset-save"
                  variant="crimson"
                  size="sm"
                  onClick={() => {
                    soundDirector.unlock();
                    soundDirector.playButtonDown();
                    resetSaveToStarter();
                    resetBackupUiState();
                    closeSettings();
                    onClose?.();
                  }}
                  className="min-h-[44px] w-full"
                  faceClassName="px-2 whitespace-nowrap"
                  labelClassName="text-xs whitespace-nowrap"
                >
                  <span>确认重开新档</span>
                </JuicyButton>
              </div>
            </div>
          )}
        </div>

        {/* v7.1: Backup restore */}
        {(backupInfo.preImportChapter !== null || backupInfo.lastGoodChapter !== null) && (
          <div
            data-testid="settings-backup-restore"
            className="flex flex-col gap-1.5 rounded-2xl border-2 border-[#1a2442] bg-[#0b1021]/90 p-2.5"
          >
            <p className="sc-pill-stroke text-[11px] text-slate-200">🗂️ 存档备份</p>
            <div className="grid grid-cols-2 gap-2">
              {backupInfo.preImportChapter !== null && (
                <JuicyButton
                  data-testid="btn-restore-pre-import"
                  variant={confirmRestoreKind === 'pre_import' ? 'crimson' : 'slate'}
                  size="sm"
                  onClick={() => {
                    soundDirector.unlock();
                    if (confirmRestoreKind !== 'pre_import') {
                      soundDirector.playButtonUp();
                      setConfirmRestoreKind('pre_import');
                      return;
                    }
                    if (restoreBackupSave('pre_import')) {
                      soundDirector.playVictoryFanfare();
                      closeSettings();
                      onClose?.();
                    }
                  }}
                  className="min-h-[44px] w-full"
                  faceClassName="px-1.5"
                  labelClassName="flex-col text-[10.5px] leading-tight"
                >
                  <span>{confirmRestoreKind === 'pre_import' ? '再点确认撤销' : '撤销上次导入/重置'}</span>
                  <span className="text-[9.5px] text-slate-300">第 {backupInfo.preImportChapter} 章进度</span>
                </JuicyButton>
              )}
              {backupInfo.lastGoodChapter !== null && (
                <JuicyButton
                  data-testid="btn-restore-last-good"
                  variant={confirmRestoreKind === 'last_good' ? 'crimson' : 'slate'}
                  size="sm"
                  onClick={() => {
                    soundDirector.unlock();
                    if (confirmRestoreKind !== 'last_good') {
                      soundDirector.playButtonUp();
                      setConfirmRestoreKind('last_good');
                      return;
                    }
                    if (restoreBackupSave('last_good')) {
                      soundDirector.playVictoryFanfare();
                      closeSettings();
                      onClose?.();
                    }
                  }}
                  className="min-h-[44px] w-full"
                  faceClassName="px-1.5"
                  labelClassName="flex-col text-[10.5px] leading-tight"
                >
                  <span>{confirmRestoreKind === 'last_good' ? '再点确认恢复' : '恢复启动时存档'}</span>
                  <span className="text-[9.5px] text-slate-300">第 {backupInfo.lastGoodChapter} 章进度</span>
                </JuicyButton>
              )}
            </div>
          </div>
        )}

        {/* Version Footer Badge */}
        <div
          data-testid="settings-version-badge"
          className="flex items-center justify-center pt-0.5"
        >
          <span className="sc-pill-stroke rounded-full border border-[#1a2442] bg-[#0b1021]/90 px-3 py-0.5 text-[10.5px] text-slate-300">
            秘术弹珠法师 · {APP_DISPLAY_VERSION}
          </span>
        </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;

import React from 'react';
import { exportSaveCode, flushPendingSave } from '../store/savePersistence';
import { persistAutoSavedRun, useGameStore } from '../store/useGameStore';

interface AppErrorBoundaryProps {
  /** 'battle' wraps the battle screen (offers a way back home); 'app' wraps the whole tree. */
  scope: 'app' | 'battle';
  children: React.ReactNode;
}

interface AppErrorBoundaryState {
  error: Error | null;
  feedback: string;
}

/**
 * v7.1: without any boundary a single render-time exception unmounted the whole tree (white
 * screen, force-quit on Android). This keeps the save, explains what happened and offers a way out.
 */
export class AppErrorBoundary extends React.Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  override state: AppErrorBoundaryState = { error: null, feedback: '' };

  static getDerivedStateFromError(error: Error): Partial<AppErrorBoundaryState> {
    return { error };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error(`[AppErrorBoundary:${this.props.scope}]`, error, info.componentStack);
    try {
      flushPendingSave();
    } catch {
      // ignore — never throw from the boundary itself
    }
  }

  private readonly handleReturnHome = (): void => {
    try {
      useGameStore.getState().returnToHome('adventure');
    } catch {
      useGameStore.setState({ screen: 'home', activeRun: null });
    }
    this.setState({ error: null, feedback: '' });
  };

  private readonly handleDiscardCheckpoint = (): void => {
    try {
      persistAutoSavedRun(null);
      useGameStore.setState({ autoSavedRun: null, hasSavedRun: false });
      this.setState({ feedback: '已清除战斗断点' });
    } catch {
      this.setState({ feedback: '清除断点失败' });
    }
  };

  private readonly handleCopySaveCode = (): void => {
    try {
      const code = exportSaveCode(useGameStore.getState().save);
      void navigator.clipboard
        ?.writeText(code)
        .then(() => this.setState({ feedback: '存档码已复制，请妥善保存' }))
        .catch(() => this.setState({ feedback: code }));
    } catch {
      this.setState({ feedback: '导出存档码失败' });
    }
  };

  override render(): React.ReactNode {
    const { error, feedback } = this.state;
    if (!error) return this.props.children;
    const isBattle = this.props.scope === 'battle';
    const btn =
      'min-h-[44px] w-full rounded-xl border-2 border-black/70 px-3 py-2 text-sm font-bold active:scale-95';
    return (
      <div
        data-testid={`error-boundary-${this.props.scope}`}
        className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[#0b1021] p-6 text-center text-slate-100"
      >
        <div className="text-4xl">🌀</div>
        <p className="text-base font-bold text-amber-200">
          {isBattle ? '战斗出现异常' : '游戏出现异常'}
        </p>
        <p className="text-xs leading-relaxed text-slate-300">
          你的存档已自动保存，不会丢失进度。
          {isBattle ? '可以先返回主城；若再次出错，请清除战斗断点。' : '请尝试重新载入游戏。'}
        </p>
        <div className="flex w-full max-w-[280px] flex-col gap-2">
          {isBattle ? (
            <button type="button" className={`${btn} bg-amber-500 text-black`} onClick={this.handleReturnHome}>
              返回主城
            </button>
          ) : (
            <button
              type="button"
              className={`${btn} bg-amber-500 text-black`}
              onClick={() => window.location.reload()}
            >
              重新载入
            </button>
          )}
          <button type="button" className={`${btn} bg-slate-700`} onClick={this.handleDiscardCheckpoint}>
            清除战斗断点
          </button>
          <button type="button" className={`${btn} bg-slate-700`} onClick={this.handleCopySaveCode}>
            复制存档码备份
          </button>
        </div>
        {feedback && <p className="max-w-[300px] break-all text-[11px] text-emerald-300">{feedback}</p>}
      </div>
    );
  }
}

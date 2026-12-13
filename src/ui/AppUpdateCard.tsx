import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  APP_DISPLAY_VERSION,
  GITHUB_RELEASES_PAGE_URL,
  type AppUpdateProgress,
  type UpdateCheckResult,
  canInstallPackages,
  cancelInAppApkUpdate,
  checkForAppUpdate,
  formatBytesCompact,
  getActiveApkDownloadState,
  getCachedUpdateCheckResult,
  isNativeAndroidApp,
  openInstallPermissionSettings,
  retryInstallDownloadedApk,
  startInAppApkUpdate,
  subscribeActiveApkDownloadState,
} from '../platform/appUpdater';

interface AppUpdateCardProps {
  initialResult?: UpdateCheckResult | null;
  onUpdateChecked?: (result: UpdateCheckResult) => void;
}

export const AppUpdateCard: React.FC<AppUpdateCardProps> = ({
  initialResult = null,
  onUpdateChecked,
}) => {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<UpdateCheckResult | null>(
    () => initialResult ?? getCachedUpdateCheckResult(),
  );
  const [downloading, setDownloading] = useState(
    () => getActiveApkDownloadState().downloading,
  );
  const [progress, setProgress] = useState<AppUpdateProgress | null>(
    () => getActiveApkDownloadState().progress,
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(
    () => getActiveApkDownloadState().statusMessage,
  );
  const [needsInstallPermission, setNeedsInstallPermission] = useState(
    () => getActiveApkDownloadState().needsInstallPermission,
  );
  const mountedRef = useRef(true);
  const autoRetryInFlightRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (initialResult) {
      setResult(initialResult);
    }
  }, [initialResult]);

  // Reconnect to module-level in-flight download / permission state when SettingsModal reopens
  useEffect(() => {
    const syncSnapshot = () => {
      const snap = getActiveApkDownloadState();
      setDownloading(snap.downloading);
      setProgress(snap.progress);
      setNeedsInstallPermission(snap.needsInstallPermission);
      if (snap.statusMessage !== null) {
        setStatusMessage(snap.statusMessage);
      }
    };
    syncSnapshot();
    return subscribeActiveApkDownloadState((snap) => {
      if (!mountedRef.current) return;
      setDownloading(snap.downloading);
      setProgress(snap.progress);
      setNeedsInstallPermission(snap.needsInstallPermission);
      if (snap.statusMessage !== null) {
        setStatusMessage(snap.statusMessage);
      }
    });
  }, []);

  // Auto-retry install when returning from Android "Install unknown apps" settings
  useEffect(() => {
    if (!needsInstallPermission || !isNativeAndroidApp()) return;

    const tryAutoInstallOnReturn = async () => {
      if (autoRetryInFlightRef.current) return;
      autoRetryInFlightRef.current = true;
      try {
        const allowed = await canInstallPackages();
        if (!allowed) return;
        const res = await retryInstallDownloadedApk();
        if (!mountedRef.current) return;
        if (res.status === 'installing') {
          setNeedsInstallPermission(false);
          setStatusMessage('已检测到安装权限，已自动调起系统安装器完成覆盖更新');
        } else if (res.status === 'error') {
          setStatusMessage(res.message);
        }
      } finally {
        autoRetryInFlightRef.current = false;
      }
    };

    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        void tryAutoInstallOnReturn();
      }
    };

    const onArcaneAppVisibility = (ev: Event) => {
      const detail = (ev as CustomEvent<boolean>).detail;
      if (detail !== false) {
        void tryAutoInstallOnReturn();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('arcane-app-visibility', onArcaneAppVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('arcane-app-visibility', onArcaneAppVisibility);
    };
  }, [needsInstallPermission]);

  const handleCheckUpdate = useCallback(async () => {
    if (checking || downloading) return;
    setChecking(true);
    setStatusMessage(null);
    setNeedsInstallPermission(false);
    const res = await checkForAppUpdate();
    if (!mountedRef.current) return;
    setResult(res);
    onUpdateChecked?.(res);
    setChecking(false);
    if (!res.ok) {
      setStatusMessage(res.error ?? '检查更新失败，请稍后重试');
    } else if (!res.hasUpdate) {
      setStatusMessage(`当前已是最新版本（${res.latestVersion}）`);
    }
  }, [checking, downloading, onUpdateChecked]);

  const handleDownloadAndInstall = useCallback(async () => {
    if (!result || downloading) return;
    let targetResult = result;
    if (targetResult.isNativeAndroid && !targetResult.apkDownloadUrl) {
      setChecking(true);
      const refreshed = await checkForAppUpdate();
      if (!mountedRef.current) return;
      setChecking(false);
      if (refreshed.ok) {
        targetResult = refreshed;
        setResult(refreshed);
        onUpdateChecked?.(refreshed);
      }
    }

    setDownloading(true);
    setNeedsInstallPermission(false);
    setProgress({ percent: 0, downloadedBytes: 0, totalBytes: targetResult.apkSizeBytes });
    setStatusMessage(
      isNativeAndroidApp() ? '正在连接下载最新安装包...' : '正在打开发布下载页...',
    );

    const outcome = await startInAppApkUpdate(
      targetResult.apkDownloadUrl,
      targetResult.apkFileName,
      targetResult.releasePageUrl,
      (p) => {
        if (!mountedRef.current) return;
        setProgress(p);
      },
      { sha256: targetResult.apkSha256, sha256Url: targetResult.apkSha256Url },
    );

    if (!mountedRef.current) return;
    setDownloading(false);

    if (outcome.status === 'installing') {
      setStatusMessage('安装包下载完成，已调起系统安装器（覆盖安装保留全部存档）');
    } else if (outcome.status === 'permission_required') {
      setNeedsInstallPermission(true);
      setStatusMessage('安装包已就绪！请先授予「安装未知应用」权限，返回后点击立即安装');
    } else if (outcome.status === 'opened_browser') {
      setStatusMessage('已在浏览器中打开最新版本下载页');
    } else if (outcome.status === 'cancelled') {
      setProgress(null);
      setStatusMessage('已取消下载');
    } else {
      setStatusMessage(outcome.message || '下载更新失败，请稍后重试');
    }
  }, [result, downloading, onUpdateChecked]);

  const handleCancelDownload = useCallback(async () => {
    await cancelInAppApkUpdate();
  }, []);

  const handleGrantPermission = useCallback(async () => {
    const opened = await openInstallPermissionSettings();
    if (!mountedRef.current) return;
    if (!opened) {
      setStatusMessage(
        '无法自动跳转系统安装权限设置，请在系统「设置 → 应用管理」中手动允许本应用安装未知应用',
      );
    }
  }, []);

  const handleRetryInstall = useCallback(async () => {
    const res = await retryInstallDownloadedApk();
    if (!mountedRef.current) return;
    if (res.status === 'installing') {
      setNeedsInstallPermission(false);
      setStatusMessage('已调起系统安装器，请按提示完成覆盖更新');
    } else if (res.status === 'permission_required') {
      setStatusMessage('尚未检测到安装权限，请先点击「前往开启权限」并允许本应用安装');
    } else if (res.status === 'error') {
      setStatusMessage(res.message);
    }
  }, []);

  const pct = progress && progress.percent >= 0 ? Math.min(100, progress.percent) : 0;
  const displayCurrentVersion = result?.currentVersion
    ? `v${result.currentVersion.replace(/^v/i, '')}`
    : APP_DISPLAY_VERSION;

  return (
    <div className="rounded-xl border border-sky-400/35 bg-sky-950/30 px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-black text-sky-200">🚀 检查更新与 APP 内更新</span>
            <span className="rounded border border-sky-300/40 bg-sky-900/60 px-1.5 py-0.5 text-[10px] font-bold text-sky-100">
              当前 {displayCurrentVersion}
            </span>
          </div>
          <p className="mt-0.5 text-[10px] text-slate-300">
            自动拉取 GitHub 最新版本 · 安卓端支持应用内下载并覆盖安装（无损保留存档）
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleCheckUpdate()}
          disabled={checking || downloading}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-sky-400/60 bg-sky-600/80 px-2.5 py-1.5 text-[11px] font-extrabold text-white shadow active:scale-95 disabled:opacity-50"
        >
          {checking ? '检查中...' : '检查更新'}
        </button>
      </div>

      {result && result.ok && result.hasUpdate && (
        <div className="mt-2.5 rounded-lg border border-amber-400/50 bg-amber-950/35 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                  NEW
                </span>
                <span className="truncate text-xs font-black text-amber-200">
                  发现新版本 {result.latestVersion}
                </span>
              </div>
              {result.apkSizeBytes > 0 && (
                <p className="mt-0.5 text-[10px] text-amber-100/80">
                  安装包大小：{formatBytesCompact(result.apkSizeBytes)} · {result.apkFileName}
                </p>
              )}
            </div>
          </div>

          {result.changelog && (
            <div className="mt-2 max-h-28 overflow-y-auto rounded border border-amber-300/20 bg-slate-950/60 p-2 text-[10px] leading-relaxed whitespace-pre-line text-slate-200">
              {result.changelog.slice(0, 650)}
              {result.changelog.length > 650 ? '\n...' : ''}
            </div>
          )}

          {downloading && progress && (
            <div className="mt-2">
              <div className="flex items-center justify-between text-[10px] font-bold text-sky-200">
                <span>
                  正在下载更新包... {progress.percent >= 0 ? `${pct}%` : ''}
                </span>
                <span>
                  {formatBytesCompact(progress.downloadedBytes)}
                  {progress.totalBytes > 0 ? ` / ${formatBytesCompact(progress.totalBytes)}` : ''}
                </span>
              </div>
              <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-900/90">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-150"
                  style={{ width: `${Math.max(4, pct)}%` }}
                />
              </div>
            </div>
          )}

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {!downloading ? (
              <button
                type="button"
                onClick={() => void handleDownloadAndInstall()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg border border-emerald-400/70 bg-emerald-600/90 px-3 py-1.5 text-xs font-black text-white shadow active:scale-95"
              >
                {result.isNativeAndroid ? '⬇️ APP 内下载并安装' : '⬇️ 前往下载最新版 APK'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleCancelDownload()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg border border-rose-400/60 bg-rose-700/80 px-3 py-1.5 text-xs font-bold text-white active:scale-95"
              >
                取消下载
              </button>
            )}

            <a
              href={result.releasePageUrl || GITHUB_RELEASES_PAGE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-500/50 bg-slate-800/80 px-2.5 py-1.5 text-[11px] font-bold text-slate-200"
            >
              发布详情
            </a>
          </div>

          {needsInstallPermission && (
            <div className="mt-2 flex items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-900/30 p-2">
              <button
                type="button"
                onClick={() => void handleGrantPermission()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-md bg-amber-500 px-2.5 py-1.5 text-[11px] font-black text-slate-950 active:scale-95"
              >
                1. 前往开启安装权限
              </button>
              <button
                type="button"
                onClick={() => void handleRetryInstall()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-md border border-emerald-400/70 bg-emerald-600/90 px-2.5 py-1.5 text-[11px] font-black text-white active:scale-95"
              >
                2. 立即安装更新
              </button>
            </div>
          )}
        </div>
      )}

      {statusMessage && (
        <p className="mt-2 text-[11px] font-semibold text-sky-100/90">{statusMessage}</p>
      )}
    </div>
  );
};

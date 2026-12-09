import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export const APP_CURRENT_VERSION = '7.0.0';
export const APP_DISPLAY_VERSION = 'v7.0';
export const GITHUB_REPO_OWNER = 'wangyingxuan383-ai';
export const GITHUB_REPO_NAME = 'arcane-ball-mage';
export const GITHUB_LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;
export const GITHUB_RELEASES_PAGE_URL = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases`;

const LAST_SILENT_CHECK_KEY = 'arcane_ball_mage_update_last_check_v1';
const SILENT_CHECK_INTERVAL_MS = 6 * 3600 * 1000;

export interface AppUpdateProgress {
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
}

export interface UpdateCheckResult {
  ok: boolean;
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseTitle: string;
  changelog: string;
  publishedAt: string;
  releasePageUrl: string;
  apkDownloadUrl: string | null;
  apkFileName: string;
  apkSizeBytes: number;
  isNativeAndroid: boolean;
  error?: string;
}

export type InAppUpdateOutcome =
  | { status: 'installing' }
  | { status: 'permission_required' }
  | { status: 'opened_browser' }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

interface AppUpdaterNativePlugin {
  getAppVersion(): Promise<{ versionName: string; versionCode: number; packageName: string }>;
  canInstallPackages(): Promise<{ allowed: boolean }>;
  openInstallPermissionSettings(): Promise<{ opened: boolean }>;
  downloadAndInstallApk(options: {
    url: string;
    fileName: string;
  }): Promise<{ status: 'installing' | 'permission_required' | 'cancelled'; filePath?: string }>;
  installDownloadedApk(): Promise<{ status: 'installing' | 'permission_required' }>;
  cancelDownload(): Promise<{ cancelled: boolean }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (progress: AppUpdateProgress) => void,
  ): Promise<PluginListenerHandle>;
}

const AppUpdaterNative = registerPlugin<AppUpdaterNativePlugin>('AppUpdater');

export function isNativeAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function normalizeSemver(raw: string): [number, number, number] {
  const cleaned = (raw || '').trim().replace(/^v/i, '').split(/[-+]/)[0] ?? '';
  const parts = cleaned.split('.').map((p) => {
    const n = Number.parseInt(p, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

/**
 * Returns >0 when a > b, <0 when a < b, 0 when equal.
 */
export function compareSemver(a: string, b: string): number {
  const pa = normalizeSemver(a);
  const pb = normalizeSemver(b);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i]! !== pb[i]!) {
      return pa[i]! - pb[i]!;
    }
  }
  return 0;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '未知大小';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export async function getInstalledVersionString(): Promise<string> {
  if (isNativeAndroidApp()) {
    try {
      const info = await AppUpdaterNative.getAppVersion();
      if (info?.versionName) {
        return info.versionName;
      }
    } catch {
      // Fall back to bundled app version
    }
  }
  return APP_CURRENT_VERSION;
}

interface GitHubReleaseAsset {
  name?: string;
  size?: number;
  browser_download_url?: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  name?: string;
  body?: string;
  published_at?: string;
  html_url?: string;
  assets?: GitHubReleaseAsset[];
}

export function parseGitHubReleasePayload(
  data: GitHubReleaseResponse,
  currentVersion: string,
  nativeAndroid: boolean,
): UpdateCheckResult {
  const latestVersion = (data.tag_name || data.name || currentVersion).trim();
  const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;
  const assets = Array.isArray(data.assets) ? data.assets : [];
  const apkAsset = assets.find(
    (a) =>
      typeof a.name === 'string' &&
      a.name.toLowerCase().endsWith('.apk') &&
      typeof a.browser_download_url === 'string' &&
      a.browser_download_url.startsWith('https://'),
  );

  return {
    ok: true,
    currentVersion,
    latestVersion: latestVersion.startsWith('v') ? latestVersion : `v${latestVersion}`,
    hasUpdate,
    releaseTitle: (data.name || latestVersion || '最新版本').trim(),
    changelog: (data.body || '').trim(),
    publishedAt: (data.published_at || '').trim(),
    releasePageUrl:
      typeof data.html_url === 'string' && data.html_url.startsWith('https://')
        ? data.html_url
        : GITHUB_RELEASES_PAGE_URL,
    apkDownloadUrl: apkAsset?.browser_download_url ?? null,
    apkFileName: apkAsset?.name ?? `arcane-ball-mage-${latestVersion}.apk`,
    apkSizeBytes: typeof apkAsset?.size === 'number' ? apkAsset.size : 0,
    isNativeAndroid: nativeAndroid,
  };
}

export async function checkForAppUpdate(options?: {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<UpdateCheckResult> {
  const nativeAndroid = isNativeAndroidApp();
  const currentVersion = await getInstalledVersionString();
  const fetchFn = options?.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchFn) {
    return {
      ok: false,
      currentVersion,
      latestVersion: currentVersion,
      hasUpdate: false,
      releaseTitle: '',
      changelog: '',
      publishedAt: '',
      releasePageUrl: GITHUB_RELEASES_PAGE_URL,
      apkDownloadUrl: null,
      apkFileName: 'arcane-ball-mage-update.apk',
      apkSizeBytes: 0,
      isNativeAndroid: nativeAndroid,
      error: '当前运行环境不支持网络检查更新',
    };
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timerId =
    controller !== null
      ? globalThis.setTimeout(() => controller.abort(), options?.timeoutMs ?? 10000)
      : null;

  try {
    const response = await fetchFn(GITHUB_LATEST_RELEASE_API, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
      },
      ...(controller ? { signal: controller.signal } : {}),
    });

    if (!response.ok) {
      return {
        ok: false,
        currentVersion,
        latestVersion: currentVersion,
        hasUpdate: false,
        releaseTitle: '',
        changelog: '',
        publishedAt: '',
        releasePageUrl: GITHUB_RELEASES_PAGE_URL,
        apkDownloadUrl: null,
        apkFileName: 'arcane-ball-mage-update.apk',
        apkSizeBytes: 0,
        isNativeAndroid: nativeAndroid,
        error:
          response.status === 403
            ? 'GitHub 接口请求过于频繁，请稍后重试或直接打开发布页'
            : `检查更新失败 (HTTP ${response.status})`,
      };
    }

    const payload = (await response.json()) as GitHubReleaseResponse;
    return parseGitHubReleasePayload(payload, currentVersion, nativeAndroid);
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      currentVersion,
      latestVersion: currentVersion,
      hasUpdate: false,
      releaseTitle: '',
      changelog: '',
      publishedAt: '',
      releasePageUrl: GITHUB_RELEASES_PAGE_URL,
      apkDownloadUrl: null,
      apkFileName: 'arcane-ball-mage-update.apk',
      apkSizeBytes: 0,
      isNativeAndroid: nativeAndroid,
      error: isAbort ? '连接更新服务器超时，请检查网络后重试' : '网络连接失败，无法检查最新版本',
    };
  } finally {
    if (timerId !== null) {
      globalThis.clearTimeout(timerId);
    }
  }
}

export function shouldRunSilentUpdateCheck(nowMs: number = Date.now()): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(LAST_SILENT_CHECK_KEY);
    const lastMs = raw ? Number(raw) : 0;
    if (Number.isFinite(lastMs) && nowMs - lastMs < SILENT_CHECK_INTERVAL_MS) {
      return false;
    }
    window.localStorage.setItem(LAST_SILENT_CHECK_KEY, String(nowMs));
    return true;
  } catch {
    return false;
  }
}

export async function startInAppApkUpdate(
  apkUrl: string | null,
  fileName: string,
  releasePageUrl: string,
  onProgress?: (progress: AppUpdateProgress) => void,
): Promise<InAppUpdateOutcome> {
  if (!isNativeAndroidApp()) {
    const targetUrl = apkUrl || releasePageUrl || GITHUB_RELEASES_PAGE_URL;
    if (typeof window !== 'undefined') {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
    return { status: 'opened_browser' };
  }

  if (!apkUrl) {
    if (typeof window !== 'undefined') {
      window.open(releasePageUrl || GITHUB_RELEASES_PAGE_URL, '_blank', 'noopener,noreferrer');
    }
    return { status: 'opened_browser' };
  }

  let listenerHandle: PluginListenerHandle | null = null;
  try {
    if (onProgress) {
      listenerHandle = await AppUpdaterNative.addListener('downloadProgress', onProgress);
    }
    const res = await AppUpdaterNative.downloadAndInstallApk({
      url: apkUrl,
      fileName: fileName || 'arcane-ball-mage-update.apk',
    });
    if (res.status === 'permission_required') {
      return { status: 'permission_required' };
    }
    if (res.status === 'cancelled') {
      return { status: 'cancelled' };
    }
    return { status: 'installing' };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'APP 内更新下载失败',
    };
  } finally {
    if (listenerHandle) {
      try {
        await listenerHandle.remove();
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

export async function openInstallPermissionSettings(): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  try {
    const res = await AppUpdaterNative.openInstallPermissionSettings();
    return Boolean(res.opened);
  } catch {
    return false;
  }
}

export async function retryInstallDownloadedApk(): Promise<InAppUpdateOutcome> {
  if (!isNativeAndroidApp()) {
    return { status: 'error', message: '仅支持在 Android 客户端内安装更新包' };
  }
  try {
    const res = await AppUpdaterNative.installDownloadedApk();
    return res.status === 'permission_required'
      ? { status: 'permission_required' }
      : { status: 'installing' };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : '无法调起系统安装器',
    };
  }
}

export async function cancelInAppApkUpdate(): Promise<void> {
  if (!isNativeAndroidApp()) return;
  try {
    await AppUpdaterNative.cancelDownload();
  } catch {
    // Ignore
  }
}

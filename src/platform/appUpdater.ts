import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export const APP_CURRENT_VERSION = '7.2.3';
export const APP_DISPLAY_VERSION = `v${APP_CURRENT_VERSION}`;
export const GITHUB_REPO_OWNER = 'wangyingxuan383-ai';
export const GITHUB_REPO_NAME = 'arcane-ball-mage';
export const GITHUB_LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;
export const GITHUB_RELEASES_PAGE_URL = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases`;

const LAST_SILENT_CHECK_KEY = 'arcane_ball_mage_update_last_check_v1';
const LATEST_KNOWN_UPDATE_VERSION_KEY = 'arcane_ball_mage_latest_known_update_v1';
const LATEST_KNOWN_UPDATE_SNAPSHOT_KEY = 'arcane_ball_mage_latest_known_update_snapshot_v1';
const SILENT_CHECK_INTERVAL_MS = 6 * 3600 * 1000;
const SEMVER_EXTRACT_RE = /v?(\d+\.\d+(?:\.\d+)?(?:-[0-9A-Za-z.-]+)?)/;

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
  /** v7.1: lowercase hex SHA-256 of the APK (GitHub asset digest, or a published `<apk>.sha256`). */
  apkSha256: string | null;
  /** v7.1: URL of a `<apk>.sha256` side-car asset, fetched natively when no digest is in the payload. */
  apkSha256Url: string | null;
  isNativeAndroid: boolean;
  error?: string;
}

export type InAppUpdateOutcome =
  | { status: 'installing' }
  | { status: 'permission_required' }
  | { status: 'opened_browser' }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

export interface ActiveApkDownloadState {
  downloading: boolean;
  progress: AppUpdateProgress | null;
  needsInstallPermission: boolean;
  statusMessage: string | null;
}

interface AppUpdaterNativePlugin {
  getAppVersion(): Promise<{ versionName: string; versionCode: number; packageName: string }>;
  canInstallPackages(): Promise<{ allowed: boolean }>;
  openInstallPermissionSettings(): Promise<{ opened: boolean }>;
  downloadAndInstallApk(options: {
    url: string;
    fileName: string;
    sha256?: string;
    sha256Url?: string;
  }): Promise<{ status: 'installing' | 'permission_required' | 'cancelled'; filePath?: string }>;
  installDownloadedApk(): Promise<{ status: 'installing' | 'permission_required' }>;
  cancelDownload(): Promise<{ cancelled: boolean }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (progress: AppUpdateProgress) => void,
  ): Promise<PluginListenerHandle>;
}

const AppUpdaterNative = registerPlugin<AppUpdaterNativePlugin>('AppUpdater');

let cachedUpdateCheckResult: UpdateCheckResult | null = null;

let activeDownloadState: ActiveApkDownloadState = {
  downloading: false,
  progress: null,
  needsInstallPermission: false,
  statusMessage: null,
};

const downloadStateListeners = new Set<(state: ActiveApkDownloadState) => void>();
const inFlightProgressForwarders = new Set<(progress: AppUpdateProgress) => void>();
let inFlightDownloadPromise: Promise<InAppUpdateOutcome> | null = null;

function setActiveDownloadState(patch: Partial<ActiveApkDownloadState>): void {
  activeDownloadState = {
    ...activeDownloadState,
    ...patch,
  };
  for (const listener of downloadStateListeners) {
    try {
      listener(activeDownloadState);
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function getActiveApkDownloadState(): ActiveApkDownloadState {
  return activeDownloadState;
}

export function subscribeActiveApkDownloadState(
  listener: (state: ActiveApkDownloadState) => void,
): () => void {
  downloadStateListeners.add(listener);
  return () => {
    downloadStateListeners.delete(listener);
  };
}

export function isNativeAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function normalizeSemver(raw: string): [number, number, number] {
  const match = SEMVER_EXTRACT_RE.exec((raw || '').trim());
  const token = match ? match[1]! : '';
  const core = token.split('-')[0] ?? '';
  const parts = core.split('.').map((p) => {
    const n = Number.parseInt(p, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

function hasPrereleaseTag(raw: string): boolean {
  const match = SEMVER_EXTRACT_RE.exec((raw || '').trim());
  return Boolean(match && match[1]!.includes('-'));
}

/**
 * Returns >0 when a > b, <0 when a < b, 0 when equal.
 * v7.1: a pre-release (`7.1.0-beta`) sorts below its release (`7.1.0`).
 */
export function compareSemver(a: string, b: string): number {
  const pa = normalizeSemver(a);
  const pb = normalizeSemver(b);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i]! !== pb[i]!) {
      return pa[i]! - pb[i]!;
    }
  }
  const preA = hasPrereleaseTag(a);
  const preB = hasPrereleaseTag(b);
  if (preA !== preB) return preA ? -1 : 1;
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

export async function canInstallPackages(): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  try {
    const res = await AppUpdaterNative.canInstallPackages();
    return Boolean(res.allowed);
  } catch {
    return false;
  }
}

function persistKnownUpdateState(result: UpdateCheckResult): void {
  if (typeof window === 'undefined') return;
  try {
    if (result.ok && result.hasUpdate) {
      window.localStorage.setItem(LATEST_KNOWN_UPDATE_VERSION_KEY, result.latestVersion);
      window.localStorage.setItem(LATEST_KNOWN_UPDATE_SNAPSHOT_KEY, JSON.stringify(result));
    } else if (result.ok && !result.hasUpdate) {
      window.localStorage.removeItem(LATEST_KNOWN_UPDATE_VERSION_KEY);
      window.localStorage.removeItem(LATEST_KNOWN_UPDATE_SNAPSHOT_KEY);
    }
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

export function getCachedUpdateCheckResult(): UpdateCheckResult | null {
  if (cachedUpdateCheckResult) {
    return cachedUpdateCheckResult;
  }
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const latestKnownUpdateVersion = window.localStorage
      .getItem(LATEST_KNOWN_UPDATE_VERSION_KEY)
      ?.trim();
    if (!latestKnownUpdateVersion) {
      return null;
    }
    if (compareSemver(latestKnownUpdateVersion, APP_CURRENT_VERSION) <= 0) {
      window.localStorage.removeItem(LATEST_KNOWN_UPDATE_VERSION_KEY);
      window.localStorage.removeItem(LATEST_KNOWN_UPDATE_SNAPSHOT_KEY);
      return null;
    }
    const nativeAndroid = isNativeAndroidApp();
    const rawSnap = window.localStorage.getItem(LATEST_KNOWN_UPDATE_SNAPSHOT_KEY);
    if (rawSnap) {
      try {
        const parsed = JSON.parse(rawSnap) as Partial<UpdateCheckResult>;
        if (
          parsed &&
          typeof parsed.latestVersion === 'string' &&
          compareSemver(parsed.latestVersion, APP_CURRENT_VERSION) > 0
        ) {
          const hydrated: UpdateCheckResult = {
            ok: true,
            currentVersion: APP_CURRENT_VERSION,
            latestVersion: parsed.latestVersion,
            hasUpdate: true,
            releaseTitle:
              typeof parsed.releaseTitle === 'string' && parsed.releaseTitle
                ? parsed.releaseTitle
                : parsed.latestVersion,
            changelog: typeof parsed.changelog === 'string' ? parsed.changelog : '',
            publishedAt: typeof parsed.publishedAt === 'string' ? parsed.publishedAt : '',
            releasePageUrl:
              typeof parsed.releasePageUrl === 'string' &&
              parsed.releasePageUrl.startsWith('https://')
                ? parsed.releasePageUrl
                : GITHUB_RELEASES_PAGE_URL,
            apkDownloadUrl:
              typeof parsed.apkDownloadUrl === 'string' &&
              parsed.apkDownloadUrl.startsWith('https://')
                ? parsed.apkDownloadUrl
                : null,
            apkFileName:
              typeof parsed.apkFileName === 'string' && parsed.apkFileName
                ? parsed.apkFileName
                : `arcane-ball-mage-${parsed.latestVersion}.apk`,
            apkSizeBytes: typeof parsed.apkSizeBytes === 'number' ? parsed.apkSizeBytes : 0,
            apkSha256: typeof parsed.apkSha256 === 'string' ? parsed.apkSha256 : null,
            apkSha256Url:
              typeof parsed.apkSha256Url === 'string' &&
              parsed.apkSha256Url.startsWith('https://')
                ? parsed.apkSha256Url
                : null,
            isNativeAndroid: nativeAndroid,
          };
          cachedUpdateCheckResult = hydrated;
          return hydrated;
        }
      } catch {
        // Fall back to version-only synthesis below
      }
    }

    const formattedLatest = latestKnownUpdateVersion.startsWith('v')
      ? latestKnownUpdateVersion
      : `v${latestKnownUpdateVersion}`;
    const fallback: UpdateCheckResult = {
      ok: true,
      currentVersion: APP_CURRENT_VERSION,
      latestVersion: formattedLatest,
      hasUpdate: true,
      releaseTitle: formattedLatest,
      changelog: '',
      publishedAt: '',
      releasePageUrl: GITHUB_RELEASES_PAGE_URL,
      apkDownloadUrl: null,
      apkFileName: `arcane-ball-mage-${formattedLatest}.apk`,
      apkSizeBytes: 0,
      apkSha256: null,
      apkSha256Url: null,
      isNativeAndroid: nativeAndroid,
    };
    cachedUpdateCheckResult = fallback;
    return fallback;
  } catch {
    return null;
  }
}

interface GitHubReleaseAsset {
  name?: string;
  size?: number;
  browser_download_url?: string;
  /** GitHub release-asset digest, e.g. "sha256:abcd…" */
  digest?: string;
}

export function parseSha256Hex(raw: string | null | undefined): string | null {
  const m = /([a-f0-9]{64})/i.exec((raw || '').replace(/^sha256:/i, ''));
  return m ? m[1]!.toLowerCase() : null;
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
  const rawLatest = (data.tag_name || data.name || currentVersion).trim();
  const extractedToken = SEMVER_EXTRACT_RE.exec(rawLatest)?.[1];
  const latestVersion = extractedToken
    ? `v${extractedToken}`
    : rawLatest.startsWith('v')
      ? rawLatest
      : `v${rawLatest}`;
  const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;
  const assets = Array.isArray(data.assets) ? data.assets : [];
  const apkCandidates = assets.filter(
    (a) =>
      typeof a.name === 'string' &&
      a.name.toLowerCase().endsWith('.apk') &&
      typeof a.browser_download_url === 'string' &&
      a.browser_download_url.startsWith('https://'),
  );
  const apkAsset =
    apkCandidates.find((a) => (a.name ?? '').toLowerCase().endsWith('-release.apk')) ??
    apkCandidates.find((a) => !(a.name ?? '').toLowerCase().includes('debug')) ??
    apkCandidates[0];

  return {
    ok: true,
    currentVersion,
    latestVersion,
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
    apkSha256: parseSha256Hex(apkAsset?.digest),
    apkSha256Url:
      (apkAsset &&
        assets.find(
          (a) =>
            typeof a.name === 'string' &&
            a.name.toLowerCase() === `${(apkAsset.name ?? '').toLowerCase()}.sha256` &&
            typeof a.browser_download_url === 'string' &&
            a.browser_download_url.startsWith('https://'),
        )?.browser_download_url) ??
      null,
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
      apkSha256: null,
      apkSha256Url: null,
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
        apkSha256: null,
        apkSha256Url: null,
        isNativeAndroid: nativeAndroid,
        error:
          (response.status === 403 || response.status === 429) &&
          response.headers?.get?.('x-ratelimit-remaining') === '0'
            ? 'GitHub 接口请求过于频繁（每小时限 60 次），请稍后重试或直接打开发布页'
            : `检查更新失败 (HTTP ${response.status})，可直接打开发布页下载`,
      };
    }

    const payload = (await response.json()) as GitHubReleaseResponse;
    const parsed = parseGitHubReleasePayload(payload, currentVersion, nativeAndroid);
    cachedUpdateCheckResult = parsed;
    persistKnownUpdateState(parsed);
    return parsed;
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
      apkSha256: null,
      apkSha256Url: null,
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
    return true;
  } catch {
    return false;
  }
}

/**
 * v7.1: stamp the 6-hour silent-check throttle only after a check actually succeeded, so a
 * failed/offline check is retried on the next launch instead of being blocked for 6 hours.
 */
export function markSilentUpdateCheckDone(nowMs: number = Date.now()): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_SILENT_CHECK_KEY, String(nowMs));
  } catch {
    // ignore
  }
}

export async function startInAppApkUpdate(
  apkUrl: string | null,
  fileName: string,
  releasePageUrl: string,
  onProgress?: (progress: AppUpdateProgress) => void,
  integrity?: { sha256?: string | null; sha256Url?: string | null },
): Promise<InAppUpdateOutcome> {
  if (!isNativeAndroidApp()) {
    const targetUrl = apkUrl || releasePageUrl || GITHUB_RELEASES_PAGE_URL;
    if (typeof window !== 'undefined') {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
    setActiveDownloadState({
      downloading: false,
      needsInstallPermission: false,
      statusMessage: '已在浏览器中打开最新版本下载页',
    });
    return { status: 'opened_browser' };
  }

  if (!apkUrl) {
    if (typeof window !== 'undefined') {
      window.open(releasePageUrl || GITHUB_RELEASES_PAGE_URL, '_blank', 'noopener,noreferrer');
    }
    setActiveDownloadState({
      downloading: false,
      needsInstallPermission: false,
      statusMessage: '已在浏览器中打开最新版本下载页',
    });
    return { status: 'opened_browser' };
  }

  if (onProgress) {
    inFlightProgressForwarders.add(onProgress);
  }

  if (inFlightDownloadPromise) {
    try {
      return await inFlightDownloadPromise;
    } finally {
      if (onProgress) {
        inFlightProgressForwarders.delete(onProgress);
      }
    }
  }

  const expectedTotal = cachedUpdateCheckResult?.apkSizeBytes ?? 0;
  setActiveDownloadState({
    downloading: true,
    progress: { percent: 0, downloadedBytes: 0, totalBytes: expectedTotal },
    needsInstallPermission: false,
    statusMessage: '正在连接下载最新安装包...',
  });

  const runPromise = (async (): Promise<InAppUpdateOutcome> => {
    let listenerHandle: PluginListenerHandle | null = null;
    try {
      listenerHandle = await AppUpdaterNative.addListener('downloadProgress', (progress) => {
        setActiveDownloadState({ progress });
        for (const cb of inFlightProgressForwarders) {
          try {
            cb(progress);
          } catch {
            // Ignore callback errors
          }
        }
      });

      const res = await AppUpdaterNative.downloadAndInstallApk({
        url: apkUrl,
        fileName: fileName || 'arcane-ball-mage-update.apk',
        ...(integrity?.sha256 ? { sha256: integrity.sha256 } : {}),
        ...(integrity?.sha256Url ? { sha256Url: integrity.sha256Url } : {}),
      });

      if (res.status === 'permission_required') {
        setActiveDownloadState({
          downloading: false,
          needsInstallPermission: true,
          statusMessage: '安装包已就绪！请先授予「安装未知应用」权限，返回后点击立即安装',
        });
        return { status: 'permission_required' };
      }

      if (res.status === 'cancelled') {
        setActiveDownloadState({
          downloading: false,
          progress: null,
          needsInstallPermission: false,
          statusMessage: '已取消下载',
        });
        return { status: 'cancelled' };
      }

      setActiveDownloadState({
        downloading: false,
        needsInstallPermission: false,
        statusMessage: '安装包下载完成，已调起系统安装器（覆盖安装保留全部存档）',
      });
      return { status: 'installing' };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'APP 内更新下载失败';
      setActiveDownloadState({
        downloading: false,
        needsInstallPermission: false,
        statusMessage: message,
      });
      return {
        status: 'error',
        message,
      };
    } finally {
      if (listenerHandle) {
        try {
          await listenerHandle.remove();
        } catch {
          // Ignore cleanup errors
        }
      }
      inFlightDownloadPromise = null;
    }
  })();

  inFlightDownloadPromise = runPromise;

  try {
    return await runPromise;
  } finally {
    if (onProgress) {
      inFlightProgressForwarders.delete(onProgress);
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
    if (res.status === 'permission_required') {
      setActiveDownloadState({
        needsInstallPermission: true,
        statusMessage: '尚未检测到安装权限，请先点击「前往开启权限」并允许本应用安装',
      });
      return { status: 'permission_required' };
    }
    setActiveDownloadState({
      needsInstallPermission: false,
      statusMessage: '已调起系统安装器，请按提示完成覆盖更新',
    });
    return { status: 'installing' };
  } catch (err) {
    const message = err instanceof Error ? err.message : '无法调起系统安装器';
    setActiveDownloadState({
      statusMessage: message,
    });
    return {
      status: 'error',
      message,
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

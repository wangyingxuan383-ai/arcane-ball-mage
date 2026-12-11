package com.astralpinball.chronicle;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private final ExecutorService downloadExecutor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean cancelRequested = new AtomicBoolean(false);
    private final AtomicBoolean downloadRunning = new AtomicBoolean(false);
    private volatile File lastDownloadedApk = null;

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        try {
            PackageManager pm = getContext().getPackageManager();
            String pkg = getContext().getPackageName();
            PackageInfo info = pm.getPackageInfo(pkg, 0);
            long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? info.getLongVersionCode()
                : info.versionCode;
            JSObject ret = new JSObject();
            ret.put("versionName", info.versionName != null ? info.versionName : "0.0.0");
            ret.put("versionCode", versionCode);
            ret.put("packageName", pkg);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("无法读取应用版本信息: " + e.getMessage());
        }
    }

    @PluginMethod
    public void canInstallPackages(PluginCall call) {
        boolean allowed = canRequestPackageInstallsCompat();
        JSObject ret = new JSObject();
        ret.put("allowed", allowed);
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent intent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            }
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("无法打开安装权限设置: " + e.getMessage());
        }
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        cancelRequested.set(true);
        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    /**
     * v7.1: the in-memory pointer is lost if Android kills the process while the player is in the
     * "install unknown apps" settings screen; fall back to the single APK kept in the updates dir.
     */
    private File findCachedUpdateApk() {
        File updatesDir = new File(getContext().getCacheDir(), "updates");
        File[] files = updatesDir.listFiles();
        if (files == null) return null;
        for (File f : files) {
            if (f != null && f.isFile() && f.getName().toLowerCase(Locale.ROOT).endsWith(".apk")) {
                return f;
            }
        }
        return null;
    }

    @PluginMethod
    public void installDownloadedApk(PluginCall call) {
        File apkFile = lastDownloadedApk != null ? lastDownloadedApk : findCachedUpdateApk();
        if (apkFile == null || !apkFile.exists() || apkFile.length() < 100_000L) {
            call.reject("未找到已下载的安装包，请重新下载更新");
            return;
        }
        if (!canRequestPackageInstallsCompat()) {
            JSObject ret = new JSObject();
            ret.put("status", "permission_required");
            call.resolve(ret);
            return;
        }
        try {
            launchPackageInstaller(apkFile);
            JSObject ret = new JSObject();
            ret.put("status", "installing");
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("调起系统安装器失败: " + e.getMessage());
        }
    }

    @PluginMethod
    public void downloadAndInstallApk(PluginCall call) {
        final String urlStr = call.getString("url", "").trim();
        final String rawFileName = call.getString("fileName", "arcane-ball-mage-update.apk");
        final String expectedShaArg = normalizeSha256(call.getString("sha256", ""));
        final String shaUrl = call.getString("sha256Url", "").trim();

        if (!isTrustedHttpsUrl(urlStr)) {
            call.reject("更新包地址无效或不安全（仅支持官方 HTTPS 发布源）");
            return;
        }
        if (!downloadRunning.compareAndSet(false, true)) {
            call.reject("当前已有更新包正在下载中");
            return;
        }

        cancelRequested.set(false);
        final String safeName = sanitizeApkFileName(rawFileName);

        downloadExecutor.execute(() -> {
            HttpURLConnection conn = null;
            File partFile = null;
            try {
                File updatesDir = new File(getContext().getCacheDir(), "updates");
                if (!updatesDir.exists()) {
                    updatesDir.mkdirs();
                }
                // Clean stale APKs from previous updates
                File[] existingFiles = updatesDir.listFiles();
                if (existingFiles != null) {
                    for (File f : existingFiles) {
                        if (f != null && f.isFile()) {
                            f.delete();
                        }
                    }
                }

                File finalApk = new File(updatesDir, safeName);
                partFile = new File(updatesDir, safeName + ".part");

                // v7.1: integrity — prefer the digest from the release payload, else a .sha256 asset
                String expectedSha = expectedShaArg;
                if (expectedSha == null && !shaUrl.isEmpty() && isTrustedHttpsUrl(shaUrl)) {
                    expectedSha = fetchSha256SideCar(shaUrl);
                }
                MessageDigest digest = MessageDigest.getInstance("SHA-256");

                conn = openFollowingRedirects(urlStr, 6);
                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    throw new IllegalStateException("服务器返回状态码 HTTP " + status);
                }

                long totalBytes = conn.getContentLengthLong();
                long downloaded = 0L;
                int lastReportedPct = -1;
                long lastEmitMs = 0L;

                try (
                    InputStream rawIn = new BufferedInputStream(conn.getInputStream(), 32 * 1024);
                    FileOutputStream out = new FileOutputStream(partFile)
                ) {
                    byte[] buffer = new byte[32 * 1024];
                    int read;
                    while ((read = rawIn.read(buffer)) != -1) {
                        if (cancelRequested.get()) {
                            out.flush();
                            partFile.delete();
                            JSObject cancelRes = new JSObject();
                            cancelRes.put("status", "cancelled");
                            call.resolve(cancelRes);
                            return;
                        }
                        out.write(buffer, 0, read);
                        digest.update(buffer, 0, read);
                        downloaded += read;

                        long nowMs = System.currentTimeMillis();
                        int pct = totalBytes > 0
                            ? (int) Math.min(100L, (downloaded * 100L) / totalBytes)
                            : -1;
                        if (pct != lastReportedPct && (nowMs - lastEmitMs >= 160L || pct == 100)) {
                            lastReportedPct = pct;
                            lastEmitMs = nowMs;
                            emitProgress(pct, downloaded, totalBytes);
                        }
                    }
                    out.flush();
                }

                if (downloaded < 100_000L || (totalBytes > 0 && downloaded < totalBytes)) {
                    partFile.delete();
                    throw new IllegalStateException("安装包下载不完整，请检查网络后重试");
                }

                if (expectedSha != null) {
                    String actualSha = toHex(digest.digest());
                    if (!actualSha.equals(expectedSha)) {
                        partFile.delete();
                        throw new IllegalStateException("安装包完整性校验失败（SHA-256 不匹配），已删除，请重新下载");
                    }
                }

                if (finalApk.exists()) {
                    finalApk.delete();
                }
                if (!partFile.renameTo(finalApk)) {
                    throw new IllegalStateException("保存更新包文件失败");
                }
                lastDownloadedApk = finalApk;
                emitProgress(100, downloaded, totalBytes > 0 ? totalBytes : downloaded);

                if (!canRequestPackageInstallsCompat()) {
                    JSObject permRet = new JSObject();
                    permRet.put("status", "permission_required");
                    permRet.put("filePath", finalApk.getAbsolutePath());
                    call.resolve(permRet);
                    return;
                }

                launchPackageInstaller(finalApk);
                JSObject okRet = new JSObject();
                okRet.put("status", "installing");
                okRet.put("filePath", finalApk.getAbsolutePath());
                call.resolve(okRet);
            } catch (Exception e) {
                if (partFile != null && partFile.exists()) {
                    partFile.delete();
                }
                call.reject("下载或安装更新失败: " + e.getMessage());
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
                downloadRunning.set(false);
            }
        });
    }

    private void emitProgress(int percent, long downloadedBytes, long totalBytes) {
        JSObject payload = new JSObject();
        payload.put("percent", percent);
        payload.put("downloadedBytes", downloadedBytes);
        payload.put("totalBytes", totalBytes);
        notifyListeners("downloadProgress", payload);
    }

    private boolean canRequestPackageInstallsCompat() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return true;
        }
        return getContext().getPackageManager().canRequestPackageInstalls();
    }

    private void launchPackageInstaller(File apkFile) {
        String authority = getContext().getPackageName() + ".fileprovider";
        Uri apkUri = FileProvider.getUriForFile(getContext(), authority, apkFile);
        Intent installIntent = new Intent(Intent.ACTION_VIEW);
        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(installIntent);
    }

    private HttpURLConnection openFollowingRedirects(String initialUrl, int maxRedirects) throws Exception {
        String current = initialUrl;
        for (int i = 0; i <= maxRedirects; i++) {
            URL url = new URL(current);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("User-Agent", "ArcaneBallMage-AndroidUpdater/7.1");
            conn.setRequestProperty("Accept", "application/octet-stream");
            int code = conn.getResponseCode();
            if (
                code == HttpURLConnection.HTTP_MOVED_PERM ||
                code == HttpURLConnection.HTTP_MOVED_TEMP ||
                code == HttpURLConnection.HTTP_SEE_OTHER ||
                code == 307 ||
                code == 308
            ) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.trim().isEmpty()) {
                    throw new IllegalStateException("重定向地址为空");
                }
                current = new URL(url, location).toString();
                // v7.1: every hop must stay on HTTPS AND on the trusted GitHub hosts
                if (!isTrustedHttpsUrl(current)) {
                    throw new IllegalStateException("拒绝跳转到非官方下载地址");
                }
                continue;
            }
            return conn;
        }
        throw new IllegalStateException("下载重定向次数过多");
    }

    private boolean isTrustedHttpsUrl(String urlStr) {
        if (urlStr == null || !urlStr.toLowerCase(Locale.ROOT).startsWith("https://")) {
            return false;
        }
        try {
            URL parsed = new URL(urlStr);
            String host = parsed.getHost() != null ? parsed.getHost().toLowerCase(Locale.ROOT) : "";
            // v7.1: release pages live on github.com; release assets are served from
            // *.githubusercontent.com (objects / release-assets). No other *.github.com hosts.
            return host.equals("github.com") || host.endsWith(".githubusercontent.com");
        } catch (Exception e) {
            return false;
        }
    }

    private static final Pattern SHA256_HEX = Pattern.compile("([a-fA-F0-9]{64})");

    private static String normalizeSha256(String raw) {
        if (raw == null) return null;
        Matcher m = SHA256_HEX.matcher(raw.replaceFirst("(?i)^sha256:", ""));
        return m.find() ? m.group(1).toLowerCase(Locale.ROOT) : null;
    }

    private static String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format(Locale.ROOT, "%02x", b));
        }
        return sb.toString();
    }

    /** Downloads a tiny `<apk>.sha256` side-car (≤ 4 KB) over the same trusted redirect chain. */
    private String fetchSha256SideCar(String shaUrl) {
        HttpURLConnection c = null;
        try {
            c = openFollowingRedirects(shaUrl, 6);
            if (c.getResponseCode() < 200 || c.getResponseCode() >= 300) return null;
            try (InputStream in = c.getInputStream()) {
                byte[] buf = new byte[4096];
                int total = 0;
                int r;
                while (total < buf.length && (r = in.read(buf, total, buf.length - total)) != -1) {
                    total += r;
                }
                return normalizeSha256(new String(buf, 0, total, StandardCharsets.US_ASCII));
            }
        } catch (Exception e) {
            return null;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private String sanitizeApkFileName(String raw) {
        String base = raw != null ? raw.replaceAll("[^a-zA-Z0-9._-]", "_") : "arcane-ball-mage-update.apk";
        if (!base.toLowerCase(Locale.ROOT).endsWith(".apk")) {
            base = base + ".apk";
        }
        if (base.length() > 80) {
            base = "arcane-ball-mage-update.apk";
        }
        return base;
    }
}

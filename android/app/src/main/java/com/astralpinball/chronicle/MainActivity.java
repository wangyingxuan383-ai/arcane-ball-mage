package com.astralpinball.chronicle;

import android.os.Build;
import android.os.Bundle;
import android.os.Looper;
import android.os.SystemClock;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final long DOUBLE_BACK_EXIT_WINDOW_MS = 2000L;
    private long lastExitBackPressMs = 0L;
    private boolean hasNativeTopCutoutPadding = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppUpdaterPlugin.class);
        super.onCreate(savedInstanceState);

        getWindow().getDecorView().setBackgroundColor(0xFF060813);

        // Android 9-16 稳定沉浸式挖孔与软键盘 (IME) 避让：
        // 顶部按物理挖孔固定内边距并通知 WebView 避免二次叠加 +14px 偏移；底部兼容挖孔与软键盘弹出高度
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
            getWindow().setAttributes(lp);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            contentView.setBackgroundColor(0xFF060813);
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (view, windowInsets) -> {
                Insets cutout = windowInsets.getInsetsIgnoringVisibility(
                    WindowInsetsCompat.Type.displayCutout()
                );
                Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                int bottomPad = Math.max(cutout.bottom, ime.bottom);
                view.setPadding(cutout.left, cutout.top, cutout.right, bottomPad);
                hasNativeTopCutoutPadding = cutout.top > 0;
                syncNativeCutoutClassToWebView(hasNativeTopCutoutPadding);
                return WindowInsetsCompat.CONSUMED;
            });
        }

        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().getSettings().setMediaPlaybackRequiresUserGesture(false);
        }

        // 拦截安卓物理返回键与侧滑返回手势：优先交由前端弹层/战斗暂停处理，大厅根视图启用 2000ms 二次确认防误退保护
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) {
                    handleRootBackExitAttempt(this);
                    return;
                }
                webView.evaluateJavascript(
                    "window.__arcaneHandleBack ? Boolean(window.__arcaneHandleBack()) : false",
                    value -> {
                        if ("true".equals(value)) {
                            lastExitBackPressMs = 0L;
                        } else {
                            handleRootBackExitAttempt(this);
                        }
                    }
                );
            }
        });

        applyImmersiveSystemBars();
    }

    private void handleRootBackExitAttempt(OnBackPressedCallback callback) {
        long nowMs = SystemClock.elapsedRealtime();
        if (lastExitBackPressMs > 0L && nowMs - lastExitBackPressMs <= DOUBLE_BACK_EXIT_WINDOW_MS) {
            callback.setEnabled(false);
            getOnBackPressedDispatcher().onBackPressed();
            callback.setEnabled(true);
        } else {
            lastExitBackPressMs = nowMs;
            Toast.makeText(
                MainActivity.this,
                "再按一次退出秘术弹珠法师",
                Toast.LENGTH_SHORT
            ).show();
        }
    }

    @Override
    public void onPause() {
        notifyWebAppVisibility(false);
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        applyImmersiveSystemBars();
        notifyWebAppVisibility(true);
        syncNativeCutoutClassToWebView(hasNativeTopCutoutPadding);
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.postDelayed(
                () -> syncNativeCutoutClassToWebView(hasNativeTopCutoutPadding),
                320L
            );
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersiveSystemBars();
            syncNativeCutoutClassToWebView(hasNativeTopCutoutPadding);
        }
    }

    private void syncNativeCutoutClassToWebView(boolean topCutoutPadded) {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            final String boolJs = topCutoutPadded ? "true" : "false";
            final String flagJs = topCutoutPadded ? "1" : "0";
            final String js = "if (document && document.documentElement) {"
                + "document.documentElement.classList.toggle('native-cutout-padded', " + boolJs + ");"
                + "document.documentElement.style.setProperty('--native-cutout-padded', '" + flagJs + "');"
                + "}";
            webView.post(() -> webView.evaluateJavascript(js, null));
        }
    }

    private void notifyWebAppVisibility(boolean visible) {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            final String js = "window.__arcaneAppVisibility && window.__arcaneAppVisibility("
                + (visible ? "true" : "false") + ")";
            if (Looper.myLooper() == Looper.getMainLooper()) {
                webView.evaluateJavascript(js, null);
            } else {
                webView.post(() -> webView.evaluateJavascript(js, null));
            }
        }
    }

    private void applyImmersiveSystemBars() {
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
            getWindow(),
            getWindow().getDecorView()
        );
        if (controller != null) {
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
    }
}

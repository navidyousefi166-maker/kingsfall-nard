package ir.kingsfall.nard;

import android.Manifest;
import androidx.activity.ComponentActivity;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Arrays;

public final class MainActivity extends ComponentActivity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final int MICROPHONE = 1, AVATAR = 2;
    private WebView web;
    private BazaarBilling billing;
    private PermissionRequest pendingMic;
    private ValueCallback<Uri[]> pendingImage;
    private boolean board;

    private static boolean trusted(Uri uri) {
        return "https".equals(uri.getScheme()) && (HOST.equalsIgnoreCase(uri.getEncodedAuthority())
                || (HOST + ":443").equalsIgnoreCase(uri.getEncodedAuthority()));
    }

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        FrameLayout root = new FrameLayout(this);
        web = new WebView(this);
        root.addView(web);
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override public WindowInsets onApplyWindowInsets(View view, WindowInsets insets) {
                    android.graphics.Insets edges = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                    view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                    return WindowInsets.CONSUMED;
                }
            });
        }
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        billing = new BazaarBilling(this, web);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri target = request.getUrl();
                if (trusted(target)) return false;
                // Password recovery is hosted on the trusted public Nard site, not in the privileged WebView.
                if (request.isForMainFrame() && "https".equals(target.getScheme())
                    && "navidyousefi166-maker.github.io".equals(target.getHost())
                    && "/kingsfall-nard/password-recovery.html".equals(target.getPath())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, target)); }
                    catch (android.content.ActivityNotFoundException ignored) {}
                }
                return true;
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!trusted(uri)) return super.shouldInterceptRequest(view, request);
                String path = uri.getEncodedPath();
                if ("/".equals(path)) path = "/index.html";
                if (path != null && (path.matches("/[a-zA-Z0-9_-]+\\.(html|js|css|svg|webp|woff2)") ||
                        path.matches("/vendor/[a-zA-Z0-9_.-]+\\.js"))) {
                    String mime = path.endsWith(".html") ? "text/html" :
                        path.endsWith(".js") ? "text/javascript" :
                        path.endsWith(".css") ? "text/css" :
                        path.endsWith(".svg") ? "image/svg+xml" :
                        path.endsWith(".webp") ? "image/webp" : "font/woff2";
                    String encoding = path.endsWith(".webp") || path.endsWith(".woff2") ? null : "UTF-8";
                    try {
                        return new WebResourceResponse(mime, encoding, getAssets().open(path.substring(1)));
                    } catch (IOException ignored) { }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
            }

            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                cancelMic();
                Uri uri = Uri.parse(url);
                board = trusted(uri) && "/board.html".equals(uri.getPath());
                setRequestedOrientation(board ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                updateBars();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                String url = web.getUrl();
                Uri page = url == null ? Uri.EMPTY : Uri.parse(url);
                String path = page.getPath();
                if (!trusted(page) || !trusted(request.getOrigin()) || (!"/board.html".equals(path) && !"/room.html".equals(path))
                        || !Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                        || pendingMic != null) {
                    request.deny();
                    return;
                }
                pendingMic = request;
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) grantMic();
                else requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MICROPHONE);
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingMic == request) pendingMic = null;
            }

            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pendingImage != null) pendingImage.onReceiveValue(null);
                pendingImage = callback;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
                try { startActivityForResult(pick, AVATAR); }
                catch (android.content.ActivityNotFoundException ex) { pendingImage = null; callback.onReceiveValue(null); }
                return true;
            }
        });
        if (saved == null || web.restoreState(saved) == null) web.loadUrl("https://" + HOST + "/");
    }

    private void updateBars() {
        if (Build.VERSION.SDK_INT >= 30 && getWindow().getInsetsController() != null) {
            android.view.WindowInsetsController bars = getWindow().getInsetsController();
            if (board) {
                bars.setSystemBarsBehavior(android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                bars.hide(WindowInsets.Type.systemBars());
            } else {
                bars.show(WindowInsets.Type.systemBars());
            }
            return;
        }
        getWindow().getDecorView().setSystemUiVisibility(board ? View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY : View.SYSTEM_UI_FLAG_VISIBLE);
    }
    private void grantMic() {
        if (pendingMic != null) pendingMic.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        pendingMic = null;
    }
    private void cancelMic() {
        if (pendingMic != null) pendingMic.deny();
        pendingMic = null;
    }
    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == MICROPHONE) {
            if (results.length == 1 && results[0] == PackageManager.PERMISSION_GRANTED) grantMic();
            else {
                boolean stillRequested = pendingMic != null;
                cancelMic();
                if (stillRequested && results.length > 0 && !shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)) {
                    new android.app.AlertDialog.Builder(this)
                        .setMessage("برای گفت‌وگوی صوتی، در تنظیمات برنامه بخش مجوزها، میکروفون را فعال کن.")
                        .setNegativeButton("بستن", null)
                        .setPositiveButton("تنظیمات برنامه", new android.content.DialogInterface.OnClickListener() {
                            @Override public void onClick(android.content.DialogInterface dialog, int which) {
                                startActivity(new Intent(
                            android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.fromParts("package", getPackageName(), null)));
                            }
                        })
                        .show();
                }
            }
        }
    }
    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == AVATAR && pendingImage != null) {
            Uri image = data == null ? null : data.getData();
            boolean valid = result == RESULT_OK && image != null && "content".equals(image.getScheme());
            pendingImage.onReceiveValue(valid ? new Uri[]{image} : null);
            pendingImage = null;
        }
    }
    @Override public void onWindowFocusChanged(boolean focus) { super.onWindowFocusChanged(focus); if (focus) updateBars(); }
    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onPause() { web.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); if (billing != null) billing.onResume(); }
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
    @Override protected void onDestroy() { cancelMic(); if (billing != null) billing.close(); web.destroy(); super.onDestroy(); }
}

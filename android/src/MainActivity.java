package io.github.haunted_pickle_orbit.haojian;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.*;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.*;

public final class MainActivity extends Activity {
    private static final String PAGE = "https://appassets.androidplatform.net/assets/index.html";
    private static final int PICK = 51, RECOVER = 52;
    private FrameLayout root;
    private WebView web;
    private Album album;
    private ValueCallback<Uri[]> selection;
    private boolean copying;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                Insets safe = insets.getInsets(WindowInsets.Type.systemBars() |
                        WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
                v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }
        try { web = new WebView(this); }
        catch (RuntimeException e) {
            new AlertDialog.Builder(this).setMessage("请更新 Android 系统 WebView 后重试。")
                    .setPositiveButton("知道了", (d,i) -> finish()).show();
            return;
        }
        root.addView(web, -1, -1);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest r) {
                if (r.isForMainFrame() && PAGE.equals(r.getUrl().toString())) {
                    try {
                        return new WebResourceResponse("text/html", "utf-8", 200, "OK",
                                Collections.singletonMap("Cache-Control", "no-store"), getAssets().open("index.html"));
                    } catch (IOException ignored) {}
                }
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                        Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest r) {
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                       FileChooserParams params) {
                deliver(null);
                selection = callback;
                String types = String.join(",", params.getAcceptTypes()).toLowerCase(Locale.ROOT);
                boolean multi = params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE;
                if (types.contains("video/") && Build.VERSION.SDK_INT >= 33) {
                    Intent intent = new Intent(MediaStore.ACTION_PICK_IMAGES).setType("video/*");
                    if (multi) intent.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, Math.min(30, MediaStore.getPickImagesMaxLimit()));
                    try { startActivityForResult(intent, PICK); return true; }
                    catch (RuntimeException noPicker) { /* Use DocumentsUI instead. */ }
                }
                String type = types.contains("audio/") ? "audio/*" : types.contains("video/") ? "video/*" : "*/*";
                openFile(type, multi, PICK);
                return true;
            }
        });
        album = new Album(this);
        web.addJavascriptInterface(album, "HaoAlbum");
        web.loadUrl(PAGE);
    }

    private void openFile(String type, boolean multi, int mode) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(type).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multi)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        if (mode == RECOVER) {
            intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"video/mp4","video/webm"});
            intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, DocumentsContract.buildDocumentUri(
                    "com.android.externalstorage.documents", "primary:Download"));
        }
        try { startActivityForResult(intent, mode); }
        catch (RuntimeException e) { deliver(null); toast("当前手机无法打开文件选择器。"); }
    }

    void pickDownload() { if (!copying) openFile("video/*", false, RECOVER); }

    private void deliver(Uri[] uris) {
        ValueCallback<Uri[]> target = selection;
        selection = null;
        if (target != null) target.onReceiveValue(uris);
    }

    private static boolean usable(Uri uri) {
        return uri != null && "content".equals(uri.getScheme()) && uri.getAuthority() != null;
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != PICK && code != RECOVER) return;
        Set<Uri> selected = new LinkedHashSet<>();
        if (result == RESULT_OK && data != null) {
            ClipData list = data.getClipData();
            if (list != null) for (int i = 0; i < list.getItemCount(); i++) {
                Uri uri = list.getItemAt(i).getUri();
                if (usable(uri)) selected.add(uri);
            }
            if (selected.isEmpty() && usable(data.getData())) selected.add(data.getData());
        }
        if (code == PICK) deliver(selected.isEmpty() ? null : selected.toArray(new Uri[0]));
        else if (!selected.isEmpty()) {
            Uri item = selected.iterator().next();
            new AlertDialog.Builder(this).setTitle("把选中的视频存进相册？")
                    .setMessage("原文件会保留，相册里会多一份。")
                    .setNegativeButton("取消", null)
                    .setPositiveButton("存进相册", (d,i) -> copy(item)).show();
        }
    }

    private void copy(Uri item) {
        if (copying) return;
        copying = true;
        AlertDialog wait = new AlertDialog.Builder(this).setMessage("正在存进相册…").setCancelable(false).show();
        new Thread(() -> {
            String name = album.copy(item);
            runOnUiThread(() -> {
                copying = false;
                if (isDestroyed() || isFinishing()) return;
                wait.dismiss();
                if (name.isEmpty()) {
                    toast("没能保存。请选已下载到手机的 MP4 或 WebM 视频，并检查剩余空间。");
                    return;
                }
                new AlertDialog.Builder(this).setTitle("已存入相册")
                        .setMessage("在手机「相册」里找「昊好剪」。")
                        .setNegativeButton("完成", null)
                        .setPositiveButton("看刚存的视频", (d,i) -> album.openAlbum()).show();
            });
        }, "AlbumCopy").start();
    }

    void play(Uri video, String mime) {
        if (isDestroyed() || isFinishing()) return;
        Intent view = new Intent(Intent.ACTION_VIEW).setDataAndType(video, mime)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try { startActivity(view); }
        catch (RuntimeException e) { toast("请打开手机相册，在「昊好剪」里找。"); }
    }

    private void toast(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    private void back() {
        if (web == null) { finish(); return; }
        if (!copying) web.evaluateJavascript("window.haoBack && window.haoBack()", used -> {
            if (!"true".equals(used)) moveTaskToBack(true);
        });
    }

    @Override public void onBackPressed() { back(); }
    @Override protected void onPause() { if (web != null) web.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }
    @Override protected void onDestroy() {
        deliver(null);
        if (album != null) album.destroy();
        if (web != null) {
            root.removeView(web);
            web.removeJavascriptInterface("HaoAlbum");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}

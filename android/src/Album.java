package io.github.haunted_pickle_orbit.haojian;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import java.io.*;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

import static android.provider.MediaStore.MediaColumns.*;

/** Only files produced by the bundled page or explicitly picked by the user. */
final class Album {
    private final MainActivity owner;
    private final ContentResolver store;
    private static final String DIRECTORY = Environment.DIRECTORY_MOVIES + "/昊好剪/";
    private static final Uri VIDEOS = MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
    private Uri pending;
    private OutputStream out;
    private long expected, written;
    private boolean destroyed;

    Album(MainActivity activity) {
        owner = activity;
        store = activity.getContentResolver();
    }

    @JavascriptInterface public synchronized boolean begin(String name, long bytes) {
        if (destroyed || pending != null || bytes <= 0 || name == null || name.length() > 64 ||
                !name.matches("昊好剪-(视频|合成|第[0-9]+段|找回)-[0-9]{8}-[0-9]{6}[.](mp4|webm)")) return false;
        try {
            ContentValues values = new ContentValues();
            values.put(DISPLAY_NAME, name);
            values.put(MIME_TYPE, name.endsWith(".mp4") ? "video/mp4" : "video/webm");
            values.put(RELATIVE_PATH, DIRECTORY);
            values.put(IS_PENDING, 1);
            values.put(DATE_TAKEN, System.currentTimeMillis());
            pending = store.insert(VIDEOS, values);
            if (pending == null) return false;
            out = store.openOutputStream(pending, "w");
            if (out == null) throw new IOException();
            expected = bytes;
            written = 0;
            return true;
        } catch (IOException | RuntimeException e) {
            abort();
            return false;
        }
    }

    private void write(byte[] bytes, int count) throws IOException {
        if (out == null || count <= 0 || count > expected - written) throw new IOException();
        out.write(bytes, 0, count);
        written += count;
    }

    @JavascriptInterface public synchronized boolean append(String encoded) {
        try {
            if (encoded == null || encoded.length() > 350000) throw new IOException();
            byte[] bytes = Base64.decode(encoded, Base64.NO_WRAP);
            write(bytes, bytes.length);
            return true;
        } catch (IOException | RuntimeException e) {
            abort();
            return false;
        }
    }

    @JavascriptInterface public synchronized String finish() {
        try {
            if (pending == null || written == 0 || written != expected) throw new IOException();
            out.close();
            out = null;
            try (ParcelFileDescriptor fd = store.openFileDescriptor(pending, "r")) {
                if (fd == null || fd.getStatSize() != written) throw new IOException();
            }
            String name;
            try (Cursor c = store.query(pending, new String[]{DISPLAY_NAME}, null, null, null)) {
                if (c == null || !c.moveToFirst()) throw new IOException();
                name = c.getString(0);
            }
            ContentValues done = new ContentValues();
            done.put(IS_PENDING, 0);
            if (store.update(pending, done, null, null) != 1) throw new IOException();
            pending = null;
            return name;
        } catch (IOException | RuntimeException e) {
            abort();
            return "";
        }
    }

    @JavascriptInterface public synchronized void abort() {
        if (out != null) try { out.close(); } catch (Exception ignored) {}
        out = null;
        if (pending != null) try { store.delete(pending, null, null); } catch (RuntimeException ignored) {}
        pending = null;
    }

    synchronized void destroy() {
        destroyed = true;
        abort();
    }

    // No raw paths or arbitrary intents from script. Only our own published videos.
    @JavascriptInterface public boolean openAlbum() {
        try (Cursor rows = store.query(VIDEOS, new String[]{_ID, MIME_TYPE},
                RELATIVE_PATH + "=? AND " + IS_PENDING + "=0 AND " + OWNER_PACKAGE_NAME + "=?",
                new String[]{DIRECTORY, owner.getPackageName()}, _ID + " DESC")) {
            if (rows == null || !rows.moveToFirst()) return false;
            Uri video = android.content.ContentUris.withAppendedId(VIDEOS, rows.getLong(0));
            String mime = rows.getString(1);
            owner.runOnUiThread(() -> owner.play(video, mime));
            return true;
        } catch (RuntimeException e) { return false; }
    }

    @JavascriptInterface public void recover() { owner.runOnUiThread(owner::pickDownload); }

    // Copy without re-encoding. Never rename, move or remove the original download.
    synchronized String copy(Uri source) {
        if (pending != null || destroyed) return "";
        try {
            String mime = store.getType(source);
            String ext = "video/mp4".equals(mime) ? ".mp4" : "video/webm".equals(mime) ? ".webm" : "";
            if (ext.isEmpty()) return "";
            String stamp = new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.ROOT).format(new Date());
            try (ParcelFileDescriptor fd = store.openFileDescriptor(source, "r")) {
                if (fd == null || !begin("昊好剪-找回-" + stamp + ext, fd.getStatSize())) return "";
                try (InputStream in = new ParcelFileDescriptor.AutoCloseInputStream(fd)) {
                    byte[] bytes = new byte[192 * 1024];
                    int n;
                    while ((n = in.read(bytes)) != -1) write(bytes, n);
                }
            }
            return finish();
        } catch (IOException | RuntimeException e) {
            abort();
            return "";
        }
    }
}

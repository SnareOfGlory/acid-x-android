package com.snareofglory.acidx;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/** window.AcidNative in the page: the audio bridge the shim talks to, plus file saving. */
final class Bridge {
    private final Activity activity;
    private final Midi midi;

    Bridge(Activity activity, Midi midi) { this.activity = activity; this.midi = midi; }

    @JavascriptInterface public String open(String opts) { return NativeAudio.open(opts); }
    @JavascriptInterface public String cmd(String batch) { return NativeAudio.cmd(batch); }
    @JavascriptInterface public String info() { return NativeAudio.info(); }
    @JavascriptInterface public void resume() { NativeAudio.resume(); }
    @JavascriptInterface public void suspend() { NativeAudio.suspend(); }
    @JavascriptInterface public String analyser(int id, int kind) { return NativeAudio.analyser(id, kind); }
    @JavascriptInterface public String recWav(int id) { return NativeAudio.recWav(id); }
    @JavascriptInterface public String midiList() { return midi.list(); }
    @JavascriptInterface public boolean midiAvailable() { return midi.available(); }

    /** Saves an exported file to Downloads/ACID-X (Android 10+) or the app's own Downloads folder. */
    @JavascriptInterface
    public boolean saveFile(String name, String mime, String b64) {
        String safe = name == null || name.isEmpty() ? "acid-x-file" : name.replaceAll("[\\\\/:*?\"<>|]", "_");
        try {
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            String where;
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, safe);
                v.put(MediaStore.MediaColumns.MIME_TYPE, mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/ACID-X");
                ContentResolver cr = activity.getContentResolver();
                Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (uri == null) throw new IllegalStateException("no MediaStore entry");
                try (OutputStream os = cr.openOutputStream(uri)) { os.write(bytes); }
                where = "Downloads/ACID-X/" + safe;
            } else {
                File dir = new File(activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "ACID-X");
                if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("cannot create " + dir);
                File f = new File(dir, safe);
                try (FileOutputStream os = new FileOutputStream(f)) { os.write(bytes); }
                where = f.getAbsolutePath();
            }
            toast("Saved " + where);
            return true;
        } catch (Exception e) {
            toast("Save failed: " + e.getMessage());
            return false;
        }
    }

    private void toast(String s) {
        activity.runOnUiThread(() -> Toast.makeText(activity, s, Toast.LENGTH_LONG).show());
    }
}

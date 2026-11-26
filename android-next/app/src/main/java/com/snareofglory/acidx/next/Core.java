package com.snareofglory.acidx.next;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * The app's core: the native audio engine plus the app's own logic running on a control thread (see acidn_jni.cpp).
 * The screens read state with {@link #q} and send touches with {@link #post}; both are JavaScript expressions
 * against the NATIVE object (web/headless.js).
 */
final class Core {
    static { System.loadLibrary("acidxn"); }

    private Core() {}

    static Context app;

    static native void start(String storeDir, String[] scripts);
    static native String query(String expr, int timeoutMs);
    static native void post(String expr);
    static native boolean ready();
    static native void setForeground(boolean fg);
    /** the USB MIDI inputs (JSON), answered when the core asks for MIDI access */
    static native void midiDevices(String json);

    static String q(String expr) { return query(expr, 300); }
    static String s(String v) { return JSONObject.quote(v); }

    /** Called from the control thread when the app exports a file (recordings, project JSON). */
    static boolean saveFile(String name, String mime, String b64) {
        String safe = name == null || name.isEmpty() ? "acid-x-file" : name.replaceAll("[\\\\/:*?\"<>|]", "_");
        try {
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, safe);
                v.put(MediaStore.MediaColumns.MIME_TYPE, mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/ACID-X");
                ContentResolver cr = app.getContentResolver();
                Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (uri == null) return false;
                try (OutputStream os = cr.openOutputStream(uri)) { os.write(bytes); }
            } else {
                File dir = new File(app.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "ACID-X");
                if (!dir.exists() && !dir.mkdirs()) return false;
                try (FileOutputStream os = new FileOutputStream(new File(dir, safe))) { os.write(bytes); }
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }
}

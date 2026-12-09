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
    /** TRACE AUDIO-ROUTE-01: the output device for the engine (AudioDeviceInfo id), 0 = Android's choice */
    static native void setOutputDevice(int id);
    static native int outputDevice();
    static native void setForeground(boolean fg);
    /** Read-only, lock-free visual telemetry; bypasses QuickJS and the control queue. */
    static native void setVisualMeterEnabled(boolean enabled);
    static native long visualMeter();
    static native int visualXRuns();
    /** the USB MIDI inputs (JSON), answered when the core asks for MIDI access */
    static native void midiDevices(String json);
    /** bytes for the core to read by key (a picked file) */
    static native boolean putBlob(String key, byte[] data);
    static native void httpDone(int id, int status, String headersJson, byte[] body, String err);

    /** Called from the control thread: one https request (ElevenLabs voices), answered through httpDone. */
    static void http(int id, String method, String url, String headersJson, byte[] body) {
        new Thread(() -> {
            java.net.HttpURLConnection c = null;
            try {
                c = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
                c.setRequestMethod(method);
                c.setConnectTimeout(15000);
                c.setReadTimeout(90000);
                JSONObject h = new JSONObject(headersJson == null || headersJson.isEmpty() ? "{}" : headersJson);
                for (java.util.Iterator<String> it = h.keys(); it.hasNext(); ) { String k = it.next(); c.setRequestProperty(k, h.optString(k)); }
                if (body != null && body.length > 0) { c.setDoOutput(true); try (OutputStream os = c.getOutputStream()) { os.write(body); } }
                int status = c.getResponseCode();
                java.io.InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
                java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
                if (in != null) { byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) out.write(b, 0, n); in.close(); }
                JSONObject rh = new JSONObject();
                for (java.util.Map.Entry<String, java.util.List<String>> e : c.getHeaderFields().entrySet())
                    if (e.getKey() != null && e.getValue() != null && !e.getValue().isEmpty()) rh.put(e.getKey().toLowerCase(java.util.Locale.ROOT), e.getValue().get(0));
                httpDone(id, status, rh.toString(), out.toByteArray(), null);
            } catch (Exception e) {
                httpDone(id, 0, "{}", null, "Could not reach the internet (" + e.getClass().getSimpleName() + ").");
            } finally {
                if (c != null) c.disconnect();
            }
        }, "acidx-http").start();
    }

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

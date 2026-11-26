package com.snareofglory.acidx.next;

import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Choreographer;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/**
 * ACID-X N: native screens over the ACID-X core. Every frame it collects the core's events (toasts, "state changed")
 * and the running step; when something changed it re-reads what the screens draw.
 */
public class MainActivity extends Activity implements JamView.Host, KnobsView.Host, BarsView.Host, Choreographer.FrameCallback {
    private BarsView bars;
    private JamView jam;
    private KnobsView knobs;
    private TextView toast;
    private boolean dirty = true, started;
    private String lane = "bass";
    private long toastUntil;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Ui.init(this);
        Core.app = getApplicationContext();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getDecorView().setBackgroundColor(Ui.BG);

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        bars = new BarsView(this, this);
        jam = new JamView(this, this);
        knobs = new KnobsView(this, this);
        col.addView(bars, new LinearLayout.LayoutParams(-1, (int) Ui.dp(124)));
        col.addView(jam, new LinearLayout.LayoutParams(-1, 0, 1f));
        col.addView(knobs, new LinearLayout.LayoutParams(-1, (int) Ui.dp(196)));

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Ui.BG);
        root.addView(col, new FrameLayout.LayoutParams(-1, -1));
        toast = new TextView(this);
        toast.setTextColor(0xFF101010);
        toast.setTextSize(13);
        toast.setLetterSpacing(.06f);
        toast.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        toast.setBackgroundColor(Ui.ACID);
        toast.setPadding((int) Ui.dp(14), (int) Ui.dp(9), (int) Ui.dp(14), (int) Ui.dp(9));
        toast.setVisibility(View.GONE);
        FrameLayout.LayoutParams tl = new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER_HORIZONTAL | Gravity.BOTTOM);
        tl.bottomMargin = (int) Ui.dp(210);
        root.addView(toast, tl);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            int l, t, r, b;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                l = i.left; t = i.top; r = i.right; b = i.bottom;
            } else { l = insets.getSystemWindowInsetLeft(); t = insets.getSystemWindowInsetTop(); r = insets.getSystemWindowInsetRight(); b = insets.getSystemWindowInsetBottom(); }
            v.setPadding(l, t, r, b);
            return insets;
        });
        setContentView(root);
        hideSystemBars();

        new Thread(() -> {
            String[] scripts = new String[8];
            String[] names = {"prelude.js", "shim.js", "app.js", "headless.js"};
            for (int i = 0; i < 4; i++) { scripts[2 * i] = names[i]; scripts[2 * i + 1] = asset("js/" + names[i]); }
            File store = new File(getFilesDir(), "store");
            if (!store.exists()) store.mkdirs();
            Core.start(store.getAbsolutePath(), scripts);
            started = true;
        }, "acidx-boot").start();
        Choreographer.getInstance().postFrameCallback(this);
    }

    private String asset(String path) {
        try (InputStream in = getAssets().open(path)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] b = new byte[65536];
            int n;
            while ((n = in.read(b)) > 0) out.write(b, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return "";
        }
    }

    // ---- hosts ----
    @Override public void action(String js) { Core.post(js); dirty = true; }
    @Override public void selectLane(String t) { lane = t; jam.selected = t; dirty = true; Core.post("selectStepForEdit(" + Core.s(t) + ",0)"); }
    @Override public String lane() { return lane; }
    @Override public void knobsChanged() { knobsDirty = true; }
    private boolean knobsDirty;

    // ---- frame loop ----
    @Override
    public void doFrame(long frameTimeNanos) {
        Choreographer.getInstance().postFrameCallback(this);
        if (!started || !Core.ready()) return;
        try {
            JSONArray fr = new JSONArray(Core.q("[NATIVE.events(),NATIVE.playhead(),NATIVE.ready]"));
            JSONArray ev = fr.optJSONArray(0);
            if (ev != null) for (int i = 0; i < ev.length(); i++) {
                JSONObject e = ev.optJSONObject(i);
                if (e == null) continue;
                String type = e.optString("type");
                if (type.equals("toast") || type.equals("error")) showToast(e.optString("text"), e.optInt("ms", 2200));
                else dirty = true;
            }
            JSONObject ph = fr.optJSONObject(1);
            JSONObject idx = ph == null ? null : ph.optJSONObject("indices");
            if (!same(idx, jam.playhead)) { jam.playhead = idx; jam.invalidate(); }
            if (!fr.optBoolean(2)) return;
            if (dirty) refresh();
            else if (knobsDirty) { knobsDirty = false; JSONArray k = new JSONArray(Core.q("NATIVE.knobs(" + Core.s(lane) + ")")); knobs.knobs = k; knobs.invalidate(); }
        } catch (Exception ignored) {}
        if (toast.getVisibility() == View.VISIBLE && System.currentTimeMillis() > toastUntil) toast.setVisibility(View.GONE);
    }

    private static boolean same(JSONObject a, JSONObject b) { return a == null ? b == null : b != null && a.toString().equals(b.toString()); }

    private void refresh() throws Exception {
        dirty = false;
        String r = Core.q("({jam:NATIVE.jam(),bank:NATIVE.bank(),labels:NATIVE.labels(),knobs:NATIVE.knobs(" + Core.s(lane) + "),pending:NATIVE.pending()})");
        if (r == null || r.equals("null")) { dirty = true; return; }
        JSONObject o = new JSONObject(r);
        JSONObject j = o.optJSONObject("jam");
        jam.jam = j; jam.labels = o.optJSONObject("labels"); jam.invalidate();
        bars.jam = j; bars.bank = o.optJSONArray("bank"); bars.pending = o.isNull("pending") ? -1 : o.optInt("pending", -1); bars.invalidate();
        knobs.knobs = o.optJSONArray("knobs"); knobs.invalidate();
    }

    private void showToast(String s, int ms) {
        toast.setText(s);
        toast.setVisibility(View.VISIBLE);
        toastUntil = System.currentTimeMillis() + Math.max(1200, Math.min(6000, ms));
    }

    // ---- window ----
    @SuppressWarnings("deprecation")
    private void hideSystemBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) { c.hide(WindowInsets.Type.systemBars()); c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
    }

    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) hideSystemBars(); }
    @Override protected void onStart() { super.onStart(); Core.setForeground(true); }
    @Override protected void onStop() { Core.setForeground(false); if (started && Core.ready()) Core.post("saveState()"); super.onStop(); }
}

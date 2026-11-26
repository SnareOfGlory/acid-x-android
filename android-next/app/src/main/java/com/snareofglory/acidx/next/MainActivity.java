package com.snareofglory.acidx.next;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Choreographer;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/**
 * ACID-X N: native screens over the ACID-X core. Every frame it collects the core's events (toasts, "state changed")
 * and the running step; when something changed it re-reads what the screens draw. ⋮ opens SOUND & PROJECT.
 * The tab bar switches the lower half: JAM (grid + lane knobs), TB (TB-03 programming, full screen), MIX, PADS, FX, XY,
 * LOOPS (moments + kick bank). Those screens are panels the core describes (web/panels.js), drawn by PanelView.
 */
public class MainActivity extends Activity implements JamView.Host, KnobsView.Host, BarsView.Host, PanelView.Host, Choreographer.FrameCallback {
    private static final int REQ_LOAD = 7;
    private BarsView bars;
    private JamView jam;
    private KnobsView knobs, fxKnobs;
    private MenuButtons menuButtons;
    private View menu;
    private TextView toast;
    private boolean dirty = true, started, menuDirty;
    private KnobsView knobsDirty;
    private String lane = "bass";
    private long toastUntil;
    private JSONObject waves = new JSONObject();
    private boolean recording;
    private MenuButtons.Btn saw1, sqr1, saw2, sqr2, rec;
    private PanelView panel, tabs;
    private LinearLayout col;
    private String tab = "jam";
    private boolean panelDirty = true, tabsDirty = true, wasReady, playing;
    private long panelAt;
    private Midi midi;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Ui.init(this);
        Core.app = getApplicationContext();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getDecorView().setBackgroundColor(Ui.BG);

        col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        bars = new BarsView(this, this);
        jam = new JamView(this, this);
        knobs = new KnobsView(this, this, laneBinding);
        panel = new PanelView(this, this);
        tabs = new PanelView(this, this);
        tabs.name = "tabs";
        col.addView(bars, new LinearLayout.LayoutParams(-1, (int) Ui.dp(124)));
        col.addView(jam, new LinearLayout.LayoutParams(-1, 0, 1f));
        col.addView(knobs, new LinearLayout.LayoutParams(-1, (int) Ui.dp(196)));
        col.addView(panel, new LinearLayout.LayoutParams(-1, (int) Ui.dp(280)));
        col.addView(tabs, new LinearLayout.LayoutParams(-1, (int) Ui.dp(50)));
        panel.setVisibility(View.GONE);
        midi = new Midi(getApplicationContext());

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Ui.BG);
        root.addView(col, new FrameLayout.LayoutParams(-1, -1));
        menu = buildMenu();
        menu.setVisibility(View.GONE);
        root.addView(menu, new FrameLayout.LayoutParams(-1, -1));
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
            String[] names = asset("js/scripts.txt").trim().split("\\s+");
            String[] scripts = new String[2 * names.length];
            for (int i = 0; i < names.length; i++) { scripts[2 * i] = names[i]; scripts[2 * i + 1] = asset("js/" + names[i]); }
            File store = new File(getFilesDir(), "store");
            if (!store.exists()) store.mkdirs();
            Core.start(store.getAbsolutePath(), scripts);
            started = true;
        }, "acidx-boot").start();
        Choreographer.getInstance().postFrameCallback(this);
    }

    // ---- bindings for the two knob strips ----
    private final KnobsView.Binding laneBinding = new KnobsView.Binding() {
        @Override public String title() { return Ui.name(lane) + "  ·  SOUND"; }
        @Override public int hue() { return Ui.hue(lane); }
        @Override public String query() { return "NATIVE.knobs(" + Core.s(lane) + ")"; }
        @Override public String set(JSONObject k, int i, double v) { return "NATIVE.setKnob(" + Core.s(lane) + "," + i + "," + v + ")"; }
        @Override public String done() { return "NATIVE.knobDone()"; }
        @Override public String throwJs(boolean on) { return Ui.isDrum(lane) ? null : "NATIVE.throwT(" + Core.s(lane) + "," + on + ")"; }
    };
    private final KnobsView.Binding fxBinding = new KnobsView.Binding() {
        @Override public String title() { return "SOUND  ·  ECHO, SPACE, RAVE CHAIN"; }
        @Override public int hue() { return Ui.ACID; }
        @Override public String query() { return "NATIVE.fxKnobs()"; }
        @Override public String set(JSONObject k, int i, double v) { return "NATIVE.setFx(" + Core.s(k.optString("key")) + "," + v + ")"; }
        @Override public String done() { return "commit(false)"; }
        @Override public String throwJs(boolean on) { return null; }
    };

    private View buildMenu() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setBackgroundColor(0xF2101013);
        box.setOnTouchListener((v, e) -> true);  // the grid below does not get touches while the menu is open
        TextView head = new TextView(this);
        head.setText("SOUND & PROJECT");
        head.setTextColor(Ui.ACID);
        head.setTextSize(15);
        head.setLetterSpacing(.14f);
        head.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        head.setPadding((int) Ui.dp(14), (int) Ui.dp(14), (int) Ui.dp(14), (int) Ui.dp(6));
        box.addView(head);
        fxKnobs = new KnobsView(this, this, fxBinding);
        fxKnobs.cols = 4;
        box.addView(fxKnobs, new LinearLayout.LayoutParams(-1, (int) Ui.dp(230)));
        menuButtons = new MenuButtons(this);
        saw1 = new MenuButtons.Btn("SAW", Ui.hue("bass"), () -> action("NATIVE.setWave('syn','sawtooth')"));
        sqr1 = new MenuButtons.Btn("SQUARE", Ui.hue("bass"), () -> action("NATIVE.setWave('syn','square')"));
        saw2 = new MenuButtons.Btn("SAW", Ui.hue("acid2"), () -> action("NATIVE.setWave('syn2','sawtooth')"));
        sqr2 = new MenuButtons.Btn("SQUARE", Ui.hue("acid2"), () -> action("NATIVE.setWave('syn2','square')"));
        rec = new MenuButtons.Btn("● REC", Ui.RED, () -> action("NATIVE.rec()"));
        menuButtons.rows.add(new MenuButtons.Row("303 WAVE").add(saw1).add(sqr1));
        menuButtons.rows.add(new MenuButtons.Row("TB 2 WAVE").add(saw2).add(sqr2));
        menuButtons.rows.add(new MenuButtons.Row("PROJECT")
                .add(new MenuButtons.Btn("SAVE", Ui.TEXT, () -> action("NATIVE.saveProject()")))
                .add(new MenuButtons.Btn("LOAD", Ui.TEXT, this::pickProject)));
        menuButtons.rows.add(new MenuButtons.Row("RECORD").add(rec));
        menuButtons.rows.add(new MenuButtons.Row("").add(new MenuButtons.Btn("CLOSE", Ui.ACID, this::closeMenu)));
        box.addView(menuButtons);
        TextView note = new TextView(this);
        note.setText("SAVE writes the project to Downloads/ACID-X. In ACID-X use ⋮ → PROJECT → SAVE PROJECT, then LOAD it here to bring your patterns over. REC saves the master as a WAV in Downloads/ACID-X when you stop it.");
        note.setTextColor(Ui.TEXT2);
        note.setTextSize(11.5f);
        note.setPadding((int) Ui.dp(14), (int) Ui.dp(6), (int) Ui.dp(14), (int) Ui.dp(20));
        box.addView(note);
        ScrollView sv = new ScrollView(this);
        sv.addView(box);
        sv.setBackgroundColor(0xF2101013);
        return sv;
    }

    @Override public void openMenu() { menu.setVisibility(View.VISIBLE); menuDirty = true; }
    private void closeMenu() { menu.setVisibility(View.GONE); }
    @Override public void onBackPressed() {
        if (menu.getVisibility() == View.VISIBLE) closeMenu();
        else if (!tab.equals("jam")) setTab("jam");
        else super.onBackPressed();
    }

    // ---- tabs and panels ----
    @Override public void local(String cmd) { if (cmd.startsWith("tab:")) setTab(cmd.substring(4)); }

    private void setTab(String t) {
        tab = t;
        Core.post("NATIVE.tab(" + Core.s(t) + ")");
        tabsDirty = true;
        boolean isJam = t.equals("jam");
        knobs.setVisibility(isJam ? View.VISIBLE : View.GONE);
        if (isJam) { panel.setVisibility(View.GONE); jam.setVisibility(View.VISIBLE); refreshTabs(); return; }
        panel.name = t;
        try { panel.setSpec(new JSONObject(Core.q("NATIVE.panel(" + Core.s(t) + ")"))); } catch (Exception ignored) {}
        boolean full = panel.spec != null && panel.spec.optBoolean("full");
        jam.setVisibility(full ? View.GONE : View.VISIBLE);
        LinearLayout.LayoutParams lp;
        if (full) lp = new LinearLayout.LayoutParams(-1, 0, 1f);
        else {
            int avail = col.getHeight() > 0 ? col.getHeight() - col.getPaddingTop() - col.getPaddingBottom() - (int) Ui.dp(124 + 50) : (int) Ui.dp(600);
            lp = new LinearLayout.LayoutParams(-1, Math.min(panel.preferredHeight(), (int) (avail * .62f)));
        }
        panel.setLayoutParams(lp);
        panel.setVisibility(View.VISIBLE);
        panelAt = 0;
        refreshTabs();
    }

    private void refreshTabs() {
        tabsDirty = false;
        try { tabs.setSpec(new JSONObject(Core.q("NATIVE.panel('tabs')"))); } catch (Exception ignored) { tabsDirty = true; }
    }

    private void refreshPanel(long now) {
        if (tab.equals("jam") || panel.touching() && now - panelAt < 250) return;
        if (now - panelAt < 70) return;
        panelAt = now;
        panelDirty = false;
        try {
            String r = Core.q("NATIVE.panel(" + Core.s(tab) + ")");
            if (r == null || r.equals("null")) { panelDirty = true; return; }
            panel.setSpec(new JSONObject(r));
        } catch (Exception ignored) { panelDirty = true; }
    }

    private void pickProject() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json", "text/plain", "application/octet-stream"});
        try { startActivityForResult(i, REQ_LOAD); } catch (Exception e) { showToast("NO FILE PICKER ON THIS PHONE", 3000); }
    }

    @Override
    protected void onActivityResult(int req, int result, Intent data) {
        super.onActivityResult(req, result, data);
        if (req != REQ_LOAD || result != RESULT_OK || data == null || data.getData() == null) return;
        Uri u = data.getData();
        new Thread(() -> {
            try (InputStream in = getContentResolver().openInputStream(u)) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] b = new byte[65536];
                int n;
                while ((n = in.read(b)) > 0) out.write(b, 0, n);
                String text = new String(out.toByteArray(), StandardCharsets.UTF_8);
                Core.post("NATIVE.importText(" + Core.s(text) + ")");
                dirty = true;
            } catch (Exception e) {
                runOnUiThread(() -> showToast("COULD NOT READ THAT FILE", 3000));
            }
        }, "acidx-load").start();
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
    @Override public void action(String js) { Core.post(js); dirty = true; menuDirty = true; panelDirty = true; }
    @Override public void selectLane(String t) { lane = t; jam.selected = t; dirty = true; Core.post("selectStepForEdit(" + Core.s(t) + ",0)"); }
    @Override public void knobsChanged(KnobsView v) { knobsDirty = v; }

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
                else { dirty = true; menuDirty = true; panelDirty = true; }
            }
            JSONObject ph = fr.optJSONObject(1);
            JSONObject idx = ph == null ? null : ph.optJSONObject("indices");
            if (!same(idx, jam.playhead)) { jam.playhead = idx; jam.invalidate(); panel.playhead = idx; if (tab.equals("tb")) panel.invalidate(); }
            if (!fr.optBoolean(2)) return;
            if (!wasReady) { wasReady = true; midi.start(); refreshTabs(); }
            long now = System.currentTimeMillis();
            if (tabsDirty) refreshTabs();
            if (panelDirty || playing && now - panelAt > 300) refreshPanel(now);
            if (knobsDirty != null) { KnobsView v = knobsDirty; knobsDirty = null; v.knobs = new JSONArray(Core.q(v.binding.query())); v.invalidate(); }
            if (dirty) refresh();
            if (menuDirty && menu.getVisibility() == View.VISIBLE) refreshMenu();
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
        playing = j != null && j.optBoolean("playing");
        bars.jam = j; bars.bank = o.optJSONArray("bank"); bars.pending = o.isNull("pending") ? -1 : o.optInt("pending", -1); bars.invalidate();
        knobs.knobs = o.optJSONArray("knobs"); knobs.invalidate();
    }

    private void refreshMenu() throws Exception {
        menuDirty = false;
        String r = Core.q("({fx:NATIVE.fxKnobs(),waves:NATIVE.waves(),rec:NATIVE.recording()})");
        if (r == null || r.equals("null")) { menuDirty = true; return; }
        JSONObject o = new JSONObject(r);
        fxKnobs.knobs = o.optJSONArray("fx"); fxKnobs.invalidate();
        JSONObject w = o.optJSONObject("waves");
        if (w != null) waves = w;
        saw1.active = !"square".equals(waves.optString("syn")); sqr1.active = !saw1.active;
        saw2.active = !"square".equals(waves.optString("syn2")); sqr2.active = !saw2.active;
        recording = o.optBoolean("rec");
        rec.active = recording;
        menuButtons.rows.get(3).btns.set(0, rec);
        menuButtons.invalidate();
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

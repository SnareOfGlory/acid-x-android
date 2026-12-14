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
 * LOOPS (moments + kick bank), VOX (vocals). Those screens are panels the core describes (web/panels.js,
 * web/panels_more.js), drawn by PanelView. On JAM the strip under the grid switches between the lane's SOUND knobs and
 * ENHANCE, and holds MOTION recording. SAMPLES, DECK, MIDI LEARN and VOICE AI open as sheets over everything.
 * Actions starting with '@' are handled here: tab:, jam:, sheet:, close, pick:<purpose>[:arg], mic, prompt:<what>:<title>.
 */
public class MainActivity extends Activity implements JamView.Host, KnobsView.Host, BarsView.Host, PanelView.Host, Choreographer.FrameCallback {
    private static final int REQ_PICK = 7, REQ_MIC = 8;
    private BarsView bars;
    private JamView jam;
    private KnobsView knobs, fxKnobs;
    private MenuButtons menuButtons;
    private View menu;
    private TextView toast;
    private SplashView splash;
    private FrameLayout root;
    private AudioRoute audioRoute;
    private MenuButtons.Btn splashMine, splashOrig;
    private boolean dirty = true, menuDirty;
    private volatile boolean started;
    private ReactiveView reactive;
    private int reactiveMode;
    private MenuButtons.Btn[] reactiveButtons;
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
    private PanelView jamseg, enhPanel, sheet;
    private View sheetBox;
    private android.widget.ScrollView sheetScroll;
    private String jamView = "sound", sheetName = null, pickPurpose = "", pickArg = "";
    private int blobSeq = 0;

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
        jamseg = new PanelView(this, this);
        jamseg.name = "jamseg";
        enhPanel = new PanelView(this, this);
        enhPanel.name = "enh";
        col.addView(bars, new LinearLayout.LayoutParams(-1, (int) Ui.dp(124)));
        col.addView(jam, new LinearLayout.LayoutParams(-1, 0, 1f));
        col.addView(jamseg, new LinearLayout.LayoutParams(-1, (int) Ui.dp(38)));
        col.addView(knobs, new LinearLayout.LayoutParams(-1, (int) Ui.dp(196)));
        col.addView(enhPanel, new LinearLayout.LayoutParams(-1, (int) Ui.dp(196)));
        enhPanel.setVisibility(View.GONE);
        col.addView(panel, new LinearLayout.LayoutParams(-1, (int) Ui.dp(280)));
        col.addView(tabs, new LinearLayout.LayoutParams(-1, (int) Ui.dp(50)));
        panel.setVisibility(View.GONE);
        midi = new Midi(getApplicationContext());
        audioRoute = new AudioRoute(this);                     // TRACE AUDIO-ROUTE-01: the sound follows the MPC / USB / wired output
        audioRoute.start();

        root = new FrameLayout(this);
        root.setBackgroundColor(Ui.BG);
        // TRACE MF-uX/P1.1: background first, then performance controls.
        reactive = new ReactiveView(this);
        reactiveMode = Math.max(ReactiveEnvelope.OFF, Math.min(ReactiveEnvelope.REACTIVE,
                getPreferences(MODE_PRIVATE).getInt("reactive_visuals", ReactiveEnvelope.SUBTLE)));
        reactive.setMode(reactiveMode);
        root.addView(reactive, new FrameLayout.LayoutParams(-1, -1));
        knobs.reactiveSurface = panel.reactiveSurface = jamseg.reactiveSurface = enhPanel.reactiveSurface = true;
        root.addView(col, new FrameLayout.LayoutParams(-1, -1));
        menu = buildMenu();
        menu.setVisibility(View.GONE);
        root.addView(menu, new FrameLayout.LayoutParams(-1, -1));
        // sheets (SAMPLES, DECK, MIDI LEARN, VOICE AI): one panel in a scroll view over everything
        sheet = new PanelView(this, this);
        sheetScroll = new android.widget.ScrollView(this);
        sheetScroll.setFillViewport(true);
        sheetScroll.addView(sheet, new FrameLayout.LayoutParams(-1, -2));
        sheetScroll.setBackgroundColor(0xF60F0F13);
        sheetBox = sheetScroll;
        sheetBox.setVisibility(View.GONE);
        root.addView(sheetBox, new FrameLayout.LayoutParams(-1, -1));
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
        // TRACE SPLASH-01: the opening screen on a fresh start (not when Android rebuilds the activity)
        if (state == null) showSplash(false);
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
    }

    // ---- bindings for the two knob strips ----
    private final KnobsView.Binding laneBinding = new KnobsView.Binding() {
        @Override public String title() { return Ui.name(lane) + "  ·  SOUND"; }
        @Override public int hue() { return Ui.hue(lane); }
        @Override public String query() { return "NATIVE.knobs(" + Core.s(lane) + ")"; }
        @Override public String set(JSONObject k, int i, double v) { return "NATIVE.setKnob(" + Core.s(lane) + "," + i + "," + v + ")"; }
        @Override public String done() { return "NATIVE.knobDone()"; }
        @Override public String throwJs(boolean on) { return Ui.isDrum(lane) ? null : "NATIVE.throwT(" + Core.s(lane) + "," + on + ")"; }
        @Override public String grab(int i, boolean on) { return "NATIVE.knobGrab(" + Core.s(lane) + "," + i + "," + on + ")"; }
        @Override public String reset(int i) { return "NATIVE.resetKnob(" + Core.s(lane) + "," + i + ")"; }
    };
    private final KnobsView.Binding fxBinding = new KnobsView.Binding() {
        @Override public String title() { return "SOUND  ·  303 + TB 2 EFFECTS, MIX GLUE, MASTER"; }
        @Override public int hue() { return Ui.ACID; }
        @Override public String query() { return "NATIVE.fxKnobs()"; }
        @Override public String set(JSONObject k, int i, double v) { return "NATIVE.setFx(" + Core.s(k.optString("key")) + "," + v + ")"; }
        @Override public String done() { return "commit(false)"; }
        @Override public String throwJs(boolean on) { return null; }
    };

    // ---- splash (TRACE SPLASH-01/02) ----
    private File splashFile() { return new File(getFilesDir(), SplashView.CUSTOM_FILE); }
    /** shows the opening screen over everything; preview = the app is already running (⋮ › SPLASH › PREVIEW) */
    private void showSplash(boolean preview) {
        if (splash != null && splash.showing()) return;
        if (splash != null) root.removeView(splash);
        splash = new SplashView(this, buildLabel(), splashFile());
        root.addView(splash, new FrameLayout.LayoutParams(-1, -1));
        toast.bringToFront();                                   // messages stay readable over the splash
        if (preview) splash.ready();
    }
    private void splashButtons() {
        boolean mine = splashFile().exists();
        splashMine.active = mine; splashOrig.active = !mine;
        if (menuButtons != null) menuButtons.invalidate();
    }
    private void splashOriginal() {
        if (splashFile().delete()) showToast("ORIGINAL SPLASH IS BACK", 2200);
        splashButtons();
    }
    /** your picked picture: copied into the app, checked that it decodes, then previewed */
    private void splashPicked(Uri u) {
        new Thread(() -> {
            File tmp = new File(getFilesDir(), SplashView.CUSTOM_FILE + ".new");
            String err = null;
            try (InputStream in = getContentResolver().openInputStream(u); java.io.FileOutputStream out = new java.io.FileOutputStream(tmp)) {
                byte[] b = new byte[1 << 16];
                long total = 0;
                int n;
                while ((n = in.read(b)) > 0) { out.write(b, 0, n); total += n; if (total > (40L << 20)) { err = "THAT PICTURE IS TOO BIG (40 MB MAX)"; break; } }
            } catch (Exception e) { err = "COULD NOT READ THAT FILE"; }
            if (err == null && SplashView.load(this, tmp) == null) err = "THAT ISN'T A PICTURE ACID ULTIMA X CAN PLAY (GIF, WEBP, PNG OR JPEG)";
            if (err == null && !tmp.renameTo(splashFile())) err = "COULD NOT SAVE IT";
            if (err != null) tmp.delete();
            final String e2 = err;
            runOnUiThread(() -> {
                if (e2 != null) { showToast(e2, 3500); return; }
                splashButtons();
                closeMenu();
                showSplash(true);
                showToast("YOUR SPLASH IS SET · IT PLAYS WHEN ACID ULTIMA X OPENS", 3500);
            });
        }, "acidx-splash").start();
    }

    /** "BUILD 18 · v1.0.18" from the installed package (the CI build number is the version code) */
    private String buildLabel() {
        try {
            android.content.pm.PackageInfo p = getPackageManager().getPackageInfo(getPackageName(), 0);
            long code = Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
            return "BUILD " + code + "  ·  v" + p.versionName;
        } catch (Exception e) { return "BUILD ?"; }
    }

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
        head.setPadding((int) Ui.dp(14), (int) Ui.dp(14), (int) Ui.dp(8), (int) Ui.dp(6));
        // TRACE BUILD-LABEL-01: which build this is, read from the installed package, top right of the menu
        TextView ver = new TextView(this);
        ver.setText(buildLabel());
        ver.setTextColor(Ui.TEXT2);
        ver.setTextSize(11);
        ver.setLetterSpacing(.08f);
        ver.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        ver.setGravity(Gravity.END);
        ver.setPadding((int) Ui.dp(8), (int) Ui.dp(16), (int) Ui.dp(14), (int) Ui.dp(6));
        LinearLayout headRow = new LinearLayout(this);
        headRow.setOrientation(LinearLayout.HORIZONTAL);
        headRow.addView(head, new LinearLayout.LayoutParams(-2, -2));
        headRow.addView(ver, new LinearLayout.LayoutParams(0, -2, 1f));
        box.addView(headRow);
        fxKnobs = new KnobsView(this, this, fxBinding);
        fxKnobs.cols = 4;
        box.addView(fxKnobs, new LinearLayout.LayoutParams(-1, (int) Ui.dp(230)));
        // TRACE FX-LABEL-01: what each knob does and what it reaches
        TextView fxNote = new TextView(this);
        fxNote.setText("303 ECHO, SPACE and RAVE work on the 303 and TB 2 only (each drum has its own ECHO and SPACE in MIX).\n"
                + "ECHO: how much goes into the echo  ·  FDBK: how long the echoes keep repeating\n"
                + "SPACE: how much goes into the reverb  ·  SIZE: how long the reverb rings\n"
                + "RAVE: distortion on the 303s, gritty from about 50 up\n"
                + "GLUE: squeezes the whole mix together (denser, same volume)  ·  MASTER: output volume");
        fxNote.setTextColor(Ui.TEXT2);
        fxNote.setTextSize(11f);
        fxNote.setLineSpacing(0, 1.15f);
        fxNote.setPadding((int) Ui.dp(14), 0, (int) Ui.dp(14), (int) Ui.dp(10));
        box.addView(fxNote);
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
                .add(new MenuButtons.Btn("LOAD", Ui.TEXT, () -> pick("project", ""))));
        menuButtons.rows.add(new MenuButtons.Row("SOUNDS & GEAR")
                .add(new MenuButtons.Btn("SAMPLES", Ui.TEXT, () -> { closeMenu(); openSheet("samples"); }))
                .add(new MenuButtons.Btn("DECK", 0xFFFF7700, () -> { closeMenu(); openSheet("deck"); }))
                .add(new MenuButtons.Btn("MIDI LEARN", 0xFF3FD0E6, () -> { closeMenu(); openSheet("midi"); })));
        menuButtons.rows.add(new MenuButtons.Row("RECORD").add(rec));
        menuButtons.rows.add(new MenuButtons.Row("MPC KEY 37")
                .add(new MenuButtons.Btn("AUTO SETUP", 0xFF3FD0E6, () -> { closeMenu(); openSheet("mpcsetup"); }))
                .add(new MenuButtons.Btn("TEST SOUND", Ui.ACID, () -> Core.post("NATIVE.testSound()"))));
        splashMine = new MenuButtons.Btn("MY GIF", 0xFFFF4FD8, () -> pick("splash", ""));
        splashOrig = new MenuButtons.Btn("ORIGINAL", Ui.ACID, this::splashOriginal);
        menuButtons.rows.add(new MenuButtons.Row("SPLASH").add(splashMine).add(splashOrig)
                .add(new MenuButtons.Btn("PREVIEW", Ui.TEXT, () -> { closeMenu(); showSplash(true); })));
        splashButtons();
        reactiveButtons = new MenuButtons.Btn[]{
                new MenuButtons.Btn("OFF", Ui.TEXT2, () -> setReactiveMode(ReactiveEnvelope.OFF)),
                new MenuButtons.Btn("SUBTLE", Ui.ACID, () -> setReactiveMode(ReactiveEnvelope.SUBTLE)),
                new MenuButtons.Btn("REACTIVE", Ui.ACID, () -> setReactiveMode(ReactiveEnvelope.REACTIVE))};
        MenuButtons.Row visuals = new MenuButtons.Row("VISUALS");
        for (int i = 0; i < reactiveButtons.length; i++) {
            reactiveButtons[i].active = i == reactiveMode;
            visuals.add(reactiveButtons[i]);
        }
        menuButtons.rows.add(visuals);
        menuButtons.rows.add(new MenuButtons.Row("").add(new MenuButtons.Btn("CLOSE", Ui.ACID, this::closeMenu)));
        box.addView(menuButtons);
        TextView note = new TextView(this);
        note.setText("SAVE writes the project, with its samples and vocals, to Downloads/ACID-X. In ACID-X use ⋮ → PROJECT → SAVE PROJECT, then LOAD it here to bring everything over. REC saves the master as a WAV in Downloads/ACID-X when you stop it.");
        note.setTextColor(Ui.TEXT2);
        note.setTextSize(11.5f);
        note.setPadding((int) Ui.dp(14), (int) Ui.dp(6), (int) Ui.dp(14), (int) Ui.dp(20));
        box.addView(note);
        ScrollView sv = new ScrollView(this);
        sv.addView(box);
        sv.setBackgroundColor(0xF2101013);
        return sv;
    }

    private void setReactiveMode(int mode) {
        reactiveMode = mode;
        reactive.setMode(mode);
        for (int i = 0; i < reactiveButtons.length; i++) reactiveButtons[i].active = i == mode;
        menuButtons.invalidate();
        getPreferences(MODE_PRIVATE).edit().putInt("reactive_visuals", mode).apply();
    }

    @Override public void openMenu() { reactive.suspend(); menu.setVisibility(View.VISIBLE); menuDirty = true; }
    private void closeMenu() { menu.setVisibility(View.GONE); }
    @Override protected void onDestroy() { if (audioRoute != null) audioRoute.stop(); super.onDestroy(); }

    @Override public void onBackPressed() {
        if (splash != null && splash.showing()) splash.skip();
        else if (sheetName != null) closeSheet();
        else if (menu.getVisibility() == View.VISIBLE) closeMenu();
        else if (!tab.equals("jam")) setTab("jam");
        else super.onBackPressed();
    }

    // ---- tabs and panels ----
    @Override public void local(String cmd) {
        if (cmd.startsWith("tab:")) setTab(cmd.substring(4));
        else if (cmd.startsWith("jam:")) setJamView(cmd.substring(4));
        else if (cmd.startsWith("sheet:")) openSheet(cmd.substring(6));
        else if (cmd.equals("close")) closeSheet();
        else if (cmd.startsWith("pick:")) { String[] a = cmd.substring(5).split(":", 2); pick(a[0], a.length > 1 ? a[1] : ""); }
        else if (cmd.equals("mic")) mic();
        else if (cmd.startsWith("prompt:")) { String[] a = cmd.substring(7).split(":", 2); prompt(a[0], a.length > 1 ? a[1] : ""); }
    }

    private void setTab(String t) {
        tab = t;
        Core.post("NATIVE.tab(" + Core.s(t) + ")");
        tabsDirty = true;
        boolean isJam = t.equals("jam");
        knobs.setVisibility(isJam && !jamView.equals("enh") ? View.VISIBLE : View.GONE);
        enhPanel.setVisibility(isJam && jamView.equals("enh") ? View.VISIBLE : View.GONE);
        jamseg.setVisibility(isJam ? View.VISIBLE : View.GONE);
        if (isJam) { panel.setVisibility(View.GONE); jam.setVisibility(View.VISIBLE); panelDirty = true; panelAt = 0; refreshTabs(); return; }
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

    /** Re-reads every panel on screen in one query (the tab's panel, the JAM strip, ENHANCE, an open sheet). */
    private void refreshPanel(long now) {
        java.util.List<PanelView> on = new java.util.ArrayList<>();
        if (sheetName != null) on.add(sheet);
        if (tab.equals("jam")) { on.add(jamseg); if (jamView.equals("enh")) on.add(enhPanel); }
        else on.add(panel);
        boolean touching = false;
        for (PanelView v : on) touching |= v.touching();
        if (touching && now - panelAt < 250 || now - panelAt < 70) return;
        panelAt = now;
        panelDirty = false;
        StringBuilder q = new StringBuilder("[");
        for (int i = 0; i < on.size(); i++) q.append(i > 0 ? "," : "").append("NATIVE.panel(").append(Core.s(on.get(i).name)).append(")");
        try {
            String r = Core.q(q.append("]").toString());
            if (r == null || r.equals("null")) { panelDirty = true; return; }
            JSONArray a = new JSONArray(r);
            for (int i = 0; i < on.size(); i++) { JSONObject sp = a.optJSONObject(i); if (sp != null) on.get(i).setSpec(sp); }
            if (sheetName != null && sheet.spec != null) {
                int h = sheet.preferredHeight() + (int) Ui.dp(24);
                if (sheet.getLayoutParams() != null && sheet.getLayoutParams().height != h) sheet.setLayoutParams(new FrameLayout.LayoutParams(-1, h));
            }
        } catch (Exception ignored) { panelDirty = true; }
    }

    private boolean anyLive() {
        return sheetName != null && sheet.spec != null && sheet.spec.optBoolean("live") || !tab.equals("jam") && panel.spec != null && panel.spec.optBoolean("live");
    }

    // ---- files, microphone, typed text ----
    private void pick(String purpose, String arg) {
        pickPurpose = purpose; pickArg = arg == null ? "" : arg;
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        if (purpose.equals("project")) { i.setType("*/*"); i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json", "text/plain", "application/octet-stream"}); }
        else if (purpose.equals("splash")) { i.setType("image/*"); i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/gif", "image/webp", "image/png", "image/jpeg"}); }
        else i.setType("audio/*");
        try { startActivityForResult(i, REQ_PICK); } catch (Exception e) { showToast("NO FILE PICKER ON THIS PHONE", 3000); }
    }

    @Override
    protected void onActivityResult(int req, int result, Intent data) {
        super.onActivityResult(req, result, data);
        if (req != REQ_PICK || result != RESULT_OK || data == null || data.getData() == null) return;
        Uri u = data.getData();
        String purpose = pickPurpose, arg = pickArg;
        if (purpose.equals("splash")) { splashPicked(u); return; }
        new Thread(() -> {
            String name = "audio", mime = getContentResolver().getType(u);
            try (android.database.Cursor c = getContentResolver().query(u, new String[]{android.provider.OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                if (c != null && c.moveToFirst()) name = c.getString(0);
            } catch (Exception ignored) {}
            long cap = purpose.equals("project") ? 192L << 20 : 64L << 20;
            try (InputStream in = getContentResolver().openInputStream(u)) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] b = new byte[1 << 16];
                int n;
                while ((n = in.read(b)) > 0) { out.write(b, 0, n); if (out.size() > cap) throw new java.io.IOException("too big"); }
                String key = "in/" + (++blobSeq) + "-" + System.currentTimeMillis();
                if (!Core.putBlob(key, out.toByteArray())) throw new java.io.IOException("store");
                Core.post("NATIVE.fileIn(" + Core.s(key) + "," + Core.s(name) + "," + Core.s(mime == null ? "" : mime) + "," + Core.s(purpose) + "," + Core.s(arg) + ")");
                dirty = true; panelDirty = true;
            } catch (Exception e) {
                runOnUiThread(() -> showToast(e.getMessage() != null && e.getMessage().equals("too big") ? "THAT FILE IS TOO BIG" : "COULD NOT READ THAT FILE", 3000));
            }
        }, "acidx-pick").start();
    }

    private void mic() {
        if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO}, REQ_MIC);
            return;
        }
        action("NATIVE.vocRec()");
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        super.onRequestPermissionsResult(req, perms, res);
        if (req != REQ_MIC) return;
        if (res.length > 0 && res[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) action("NATIVE.vocRec()");
        else showToast("MICROPHONE NOT ALLOWED · ALLOW IT IN SETTINGS TO RECORD VOCALS", 4000);
    }

    private void prompt(String what, String title) {
        android.widget.EditText in = new android.widget.EditText(this);
        in.setSingleLine(!what.equals("eltext"));
        if (what.equals("eltext")) { in.setMinLines(2); in.setMaxLines(6); }
        in.setTextColor(0xFFFFFFFF);
        int pad = (int) Ui.dp(18);
        FrameLayout box = new FrameLayout(this);
        box.setPadding(pad, pad / 2, pad, 0);
        box.addView(in);
        new android.app.AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle(title).setView(box)
                .setPositiveButton(what.equals("eltext") ? "GENERATE" : "SAVE", (d, w) -> {
                    String v = in.getText().toString();
                    if (v.trim().isEmpty()) return;
                    action((what.equals("elkey") ? "NATIVE.elKey(" : "NATIVE.elSay(") + Core.s(v) + ")");
                })
                .setNegativeButton("CANCEL", null).show();
    }

    // ---- sheets ----
    private void openSheet(String name) {
        sheetName = name;
        sheet.name = name;
        Core.post("NATIVE.sheet(" + Core.s(name) + ")");
        try { sheet.setSpec(new JSONObject(Core.q("NATIVE.panel(" + Core.s(name) + ")"))); } catch (Exception ignored) {}
        sheet.setLayoutParams(new FrameLayout.LayoutParams(-1, sheet.preferredHeight() + (int) Ui.dp(24)));
        sheetScroll.scrollTo(0, 0);
        sheetBox.setVisibility(View.VISIBLE);
        panelAt = 0;
    }

    private void closeSheet() {
        sheetName = null;
        sheetBox.setVisibility(View.GONE);
        Core.post("NATIVE.sheet(null)");
        dirty = true; panelDirty = true;
    }

    private void setJamView(String v) {
        jamView = v;
        Core.post("NATIVE.jamView(" + Core.s(v) + ")");
        if (tab.equals("jam")) { knobs.setVisibility(v.equals("enh") ? View.GONE : View.VISIBLE); enhPanel.setVisibility(v.equals("enh") ? View.VISIBLE : View.GONE); }
        panelDirty = true; panelAt = 0;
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
        boolean ready = started && Core.ready();
        reactive.setSurfaceBounds(jamseg.getVisibility() == View.VISIBLE ? jamseg.getTop() : panel.getTop(), tabs.getTop());
        reactive.frame(frameTimeNanos, ready && hasWindowFocus() && menu.getVisibility() != View.VISIBLE
                && sheetBox.getVisibility() != View.VISIBLE);
        if (!ready) return;
        try {
            JSONArray fr = new JSONArray(Core.q("[NATIVE.events(),NATIVE.playhead(),NATIVE.ready]"));
            JSONArray ev = fr.optJSONArray(0);
            if (ev != null) for (int i = 0; i < ev.length(); i++) {
                JSONObject e = ev.optJSONObject(i);
                if (e == null) continue;
                String type = e.optString("type");
                if (type.equals("toast") || type.equals("error")) showToast(e.optString("text"), e.optInt("ms", 2200));
                else if (type.equals("sheet")) { if (menu.getVisibility() == View.VISIBLE) closeMenu(); openSheet(e.optString("name")); }
                else { dirty = true; menuDirty = true; panelDirty = true; }
            }
            JSONObject ph = fr.optJSONObject(1);
            JSONObject idx = ph == null ? null : ph.optJSONObject("indices");
            if (!same(idx, jam.playhead)) { jam.playhead = idx; jam.invalidate(); panel.playhead = idx; if (tab.equals("tb")) panel.invalidate(); }
            if (!fr.optBoolean(2)) return;
            if (!wasReady) { wasReady = true; midi.start(); refreshTabs(); audioRoute.tellCore(); if (splash != null) splash.ready(); }
            long now = System.currentTimeMillis();
            if (tabsDirty) refreshTabs();
            if (panelDirty || (playing || anyLive()) && now - panelAt > 300) refreshPanel(now);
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
        // rec is already in its own row; never replace a button in SOUNDS & GEAR.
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
    @Override protected void onStart() {
        super.onStart();
        Core.setForeground(true);
        Choreographer.getInstance().postFrameCallback(this);
    }
    @Override protected void onStop() {
        Choreographer.getInstance().removeFrameCallback(this);
        reactive.suspend();
        Core.setForeground(false);
        if (started && Core.ready()) Core.post("saveState()");
        super.onStop();
    }
}

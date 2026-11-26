package com.snareofglory.acidx.next;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.os.Handler;
import android.os.Looper;
import android.view.MotionEvent;
import android.view.View;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Top of the screen: transport row (tempo − / + with hold-to-repeat, PLAY / STOP, UNDO, REDO) and the pattern bank
 * P1–P8 with a dot per lane that has steps. A queued pattern blinks until the next bar.
 */
final class BarsView extends View {
    interface Host { void action(String js); }

    private final Host host;
    JSONObject jam;
    JSONArray bank;
    int pending = -1;
    private final Paint fill = Ui.fill(0), line = Ui.stroke(Ui.LINE2, Ui.dp(1));
    private final Paint big = Ui.text(Ui.ACID, 22f, true), btn = Ui.text(Ui.TEXT, 13f, true), logo = Ui.text(Ui.TEXT, 14f, true), pat = Ui.text(Ui.TEXT, 15f, true);
    private final Handler h = new Handler(Looper.getMainLooper());
    private Runnable repeat;

    BarsView(Context c, Host host) { super(c); this.host = host; }

    private float rowH() { return Ui.dp(56); }

    // transport row boxes: [minus][bpm][plus] ... [undo][redo][play]
    private float[] box(int i) {
        float W = getWidth(), m = Ui.dp(8), h = rowH(), t = Ui.dp(8), b = h - Ui.dp(4);
        switch (i) {
            case 0: return new float[]{m, t, m + Ui.dp(44), b};                       // −
            case 1: return new float[]{m + Ui.dp(48), t, m + Ui.dp(124), b};          // bpm
            case 2: return new float[]{m + Ui.dp(128), t, m + Ui.dp(172), b};         // +
            case 3: return new float[]{W - Ui.dp(262), t, W - Ui.dp(206), b};         // undo
            case 4: return new float[]{W - Ui.dp(202), t, W - Ui.dp(146), b};         // redo
            default: return new float[]{W - Ui.dp(140), t, W - m, b};                 // play
        }
    }

    @Override protected void onDraw(Canvas c) {
        c.drawColor(Ui.BG);
        boolean playing = jam != null && jam.optBoolean("playing");
        int bpm = jam == null ? 0 : jam.optInt("bpm");
        for (int i = 0; i < 6; i++) {
            float[] r = box(i);
            boolean playBtn = i == 5;
            fill.setColor(playBtn ? (playing ? Ui.RED : Ui.ACID) : Ui.RAISE);
            Ui.round(c, r[0], r[1], r[2], r[3], Ui.dp(10), fill);
            if (!playBtn) Ui.round(c, r[0], r[1], r[2], r[3], Ui.dp(10), line);
            String s = i == 0 ? "−" : i == 1 ? String.valueOf(bpm) : i == 2 ? "+" : i == 3 ? "↶" : i == 4 ? "↷" : (playing ? "■ STOP" : "▶ PLAY");
            Paint p = i == 1 ? big : btn;
            p.setColor(playBtn ? 0xFF101010 : i == 1 ? Ui.ACID : (i == 3 && jam != null && !jam.optBoolean("canUndo")) || (i == 4 && jam != null && !jam.optBoolean("canRedo")) ? Ui.TEXT3 : Ui.TEXT);
            Ui.center(c, s, (r[0] + r[2]) / 2f, (r[1] + r[3]) / 2f, p);
        }
        // pattern bank
        float top = rowH() + Ui.dp(4), h = getHeight() - top - Ui.dp(6), m = Ui.dp(8), w = (getWidth() - 2 * m) / 8f;
        int cur = jam == null ? 0 : jam.optInt("pattern");
        boolean blink = (System.currentTimeMillis() / 250) % 2 == 0;
        for (int i = 0; i < 8; i++) {
            float l = m + i * w, r = l + w - Ui.dp(6);
            boolean active = i == cur, queued = i == pending;
            fill.setColor(active ? Ui.alpha(Ui.ACID, .16f) : Ui.RAISE);
            Ui.round(c, l, top, r, top + h, Ui.dp(10), fill);
            line.setColor(active ? Ui.ACID : queued && blink ? Ui.YELLOW : Ui.LINE2);
            Ui.round(c, l, top, r, top + h, Ui.dp(10), line);
            pat.setColor(active ? Ui.ACID : Ui.TEXT);
            Ui.center(c, "P" + (i + 1), (l + r) / 2f, top + h * .42f, pat);
            JSONArray d = bank == null ? null : bank.optJSONArray(i);
            for (int k = 0; k < 6; k++) {
                boolean on = d != null && d.optBoolean(k);
                fill.setColor(on ? Ui.hue(Ui.TRACKS[k]) : 0xFF2E2E36);
                c.drawCircle((l + r) / 2f + (k - 2.5f) * Ui.dp(6.5f), top + h * .78f, Ui.dp(2.2f), fill);
            }
        }
        line.setColor(Ui.LINE2);
        if (pending >= 0) postInvalidateDelayed(250);
    }

    private int hit(float x, float y) {
        if (y < rowH()) { for (int i = 0; i < 6; i++) { float[] r = box(i); if (x >= r[0] && x <= r[2]) return i; } return -1; }
        float m = Ui.dp(8), w = (getWidth() - 2 * m) / 8f;
        int i = (int) ((x - m) / w);
        return i >= 0 && i < 8 ? 10 + i : -1;
    }

    private void bump(int d) { if (jam == null) return; int v = Math.max(50, Math.min(300, jam.optInt("bpm") + d)); try { jam.put("bpm", v); } catch (Exception ignored) {} host.action("NATIVE.setBpm(" + v + ")"); invalidate(); }

    @Override public boolean onTouchEvent(MotionEvent e) {
        int a = e.getActionMasked();
        if (a == MotionEvent.ACTION_DOWN) {
            int t = hit(e.getX(), e.getY());
            if (t == 0 || t == 2) {
                final int d = t == 0 ? -1 : 1;
                bump(d);
                repeat = new Runnable() { int n = 0; @Override public void run() { bump(d * (n++ > 8 ? 5 : 1)); h.postDelayed(this, 110); } };
                h.postDelayed(repeat, 420);
            } else if (t == 3) host.action("NATIVE.call('undo')");
            else if (t == 4) host.action("NATIVE.call('redo')");
            else if (t == 5) host.action("NATIVE.toggle()");
            else if (t >= 10) host.action("NATIVE.patternTap(" + (t - 10) + ")");
            return true;
        }
        if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL) { if (repeat != null) h.removeCallbacks(repeat); repeat = null; }
        return true;
    }
}

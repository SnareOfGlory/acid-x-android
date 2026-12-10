package com.snareofglory.acidx.next;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.view.MotionEvent;
import android.view.View;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The JAM grid: six lanes (303, TB 2, kick, snare, hats, clap) of up to 32 steps, 16 shown per bar page.
 * Lane header: name (tap = show its knobs), the drum sound (tap = next sound), M / S.
 * Steps: tap toggles. Colours, accents (dot), slides (bar under) and the running step follow ACID-X.
 */
final class JamView extends View {
    interface Host { void action(String js); void selectLane(String t); void local(String cmd); }

    private final Host host;
    JSONObject jam;           // NATIVE.jam()
    JSONObject labels;        // NATIVE.labels()
    JSONObject playhead;      // NATIVE.playhead().indices
    String selected = "bass";
    int page = 0;

    private final Paint stepOff = Ui.fill(0xB31C1C22), stepLine = Ui.stroke(0xFF26262E, Ui.dp(1)), barLine = Ui.stroke(0xFF4A4A55, Ui.dp(1.5f));
    private final Paint fill = Ui.fill(0), white = Ui.fill(0xFFEEEEEE), headSel = Ui.fill(0xFF1E2410);
    private final Paint name = Ui.text(Ui.TEXT, 12.5f, true), small = Ui.text(Ui.TEXT2, 8.5f, true), note = Ui.text(0xFF101010, 9f, true);
    private final Paint ms = Ui.text(Ui.TEXT2, 10f, true), pageTxt = Ui.text(Ui.TEXT2, 10f, true), msBox = Ui.stroke(Ui.LINE2, Ui.dp(1));

    // layout (px), computed in onSizeChanged
    private float headW, pageH, laneH, top, gap, stepW;

    JamView(Context c, Host host) { super(c); this.host = host; }

    int stepCount() { return jam == null ? 16 : jam.optInt("stepCount", 16); }
    int pages() { return stepCount() > 16 ? 2 : 1; }

    @Override protected void onSizeChanged(int w, int h, int ow, int oh) { layout(); }

    private void layout() {
        headW = Ui.dp(72);
        pageH = Ui.dp(34);
        gap = Ui.dp(3);
        top = pageH + Ui.dp(4);
        laneH = (getHeight() - top) / 6f;
        stepW = (getWidth() - headW - gap) / 16f;
    }

    @Override protected void onDraw(Canvas c) {
        if (jam == null) { Ui.center(c, "LOADING…", getWidth() / 2f, getHeight() / 2f, name); return; }
        layout();
        int sc = stepCount(), pg = Math.min(page, pages() - 1);
        // bar pages
        for (int p = 0; p < pages(); p++) {
            float l = p * Ui.dp(70), r = l + Ui.dp(64);
            fill.setColor(p == pg ? Ui.alpha(Ui.ACID, .18f) : Ui.RAISE);
            Ui.round(c, l + Ui.dp(2), Ui.dp(2), r, pageH - Ui.dp(2), Ui.dp(7), fill);
            pageTxt.setColor(p == pg ? Ui.ACID : Ui.TEXT2);
            Ui.center(c, "BAR " + (p + 1), (l + r) / 2f, pageH / 2f, pageTxt);
        }
        JSONObject lanes = jam.optJSONObject("lanes"), mutes = jam.optJSONObject("mutes"), solos = jam.optJSONObject("solos");
        JSONObject drm = jam.optJSONObject("drm"), models = jam.optJSONObject("models");
        for (int li = 0; li < 6; li++) {
            String t = Ui.TRACKS[li];
            float y0 = top + li * laneH, y1 = y0 + laneH - gap;
            int hue = Ui.hue(t);
            boolean muted = mutes != null && mutes.optBoolean(t, false);
            // header
            if (t.equals(selected)) Ui.round(c, 0, y0, headW - gap, y1, Ui.dp(8), headSel);
            fill.setColor(hue);
            c.drawRect(0, y0 + Ui.dp(4), Ui.dp(3), y1 - Ui.dp(4), fill);
            name.setColor(muted ? Ui.TEXT3 : hue);
            c.drawText(Ui.name(t), Ui.dp(9), y0 + Ui.dp(17), name);
            if (Ui.isDrum(t)) {
                // SAMPLE-CLEAR-01: a lane playing a loaded sample says so (tap it for SAMPLES, where CLEAR is)
                String smp = sampleName(t);
                small.setColor(smp.isEmpty() ? hue : 0xFFFFFFFF);
                c.drawText(smp.isEmpty() ? modelName(drm, models, t) + " ›" : "♪ " + (smp.length() > 9 ? smp.substring(0, 9) + "…" : smp) + " ›", Ui.dp(9), y0 + Ui.dp(31), small);
            }
            // M / S
            float mb = y1 - Ui.dp(4), mt = mb - Ui.dp(20);
            boolean solo = solos != null && solos.optBoolean(t, false);
            drawMs(c, Ui.dp(8), mt, Ui.dp(36), mb, "M", muted, Ui.RED);
            drawMs(c, Ui.dp(40), mt, Ui.dp(68), mb, "S", solo, Ui.YELLOW);
            // steps
            JSONArray lane = lanes == null ? null : lanes.optJSONArray(t);
            JSONArray lab = labels == null ? null : labels.optJSONArray(t);
            int ph = playhead == null ? -1 : playhead.optInt(t, -1);
            for (int i = 0; i < 16; i++) {
                int idx = pg * 16 + i;
                float x0 = headW + i * stepW, x1 = x0 + stepW - gap;
                if (idx >= sc) { fill.setColor(0xFF0F0F12); Ui.round(c, x0, y0, x1, y1, Ui.dp(4), fill); continue; }
                JSONObject s = lane == null ? null : lane.optJSONObject(idx);
                boolean on = s != null && s.optBoolean("on") && !s.optBoolean("rest");
                if (on) { fill.setColor(muted ? Ui.alpha(hue, .25f) : Ui.alpha(hue, Ui.isDrum(t) ? .42f : .55f)); Ui.round(c, x0, y0, x1, y1, Ui.dp(5), fill); }
                else Ui.round(c, x0, y0, x1, y1, Ui.dp(5), stepOff);
                if (idx == ph) { fill.setColor(Ui.alpha(0xFFFFFFFF, on ? .55f : .16f)); Ui.round(c, x0, y0, x1, y1, Ui.dp(5), fill); }
                if (on && s.optBoolean("a")) c.drawCircle(x1 - Ui.dp(6), y0 + Ui.dp(6), Ui.dp(2.6f), white);
                if (on && s.optBoolean("s")) { fill.setColor(0xFFB98CFF); c.drawRect(x0 + Ui.dp(3), y1 - Ui.dp(4), x1 - Ui.dp(3), y1 - Ui.dp(1.5f), fill); }
                if (on && lab != null) { String n = lab.optString(idx, ""); if (!n.isEmpty()) Ui.center(c, n, (x0 + x1) / 2f, (y0 + y1) / 2f, note); }
                if (i % 4 == 0 && i > 0) c.drawLine(x0 - gap / 2f, y0 + Ui.dp(6), x0 - gap / 2f, y1 - Ui.dp(6), barLine);
            }
        }
    }

    private void drawMs(Canvas c, float l, float t, float r, float b, String s, boolean on, int col) {
        fill.setColor(on ? col : Ui.RAISE);
        Ui.round(c, l, t, r, b, Ui.dp(5), fill);
        if (!on) Ui.round(c, l, t, r, b, Ui.dp(5), msBox);
        ms.setColor(on ? 0xFF111111 : Ui.TEXT2);
        Ui.center(c, s, (l + r) / 2f, (t + b) / 2f, ms);
    }

    /** the name of the sample loaded on drum lane t, or "" when it plays its synth sound */
    private String sampleName(String t) {
        JSONObject sm = jam == null ? null : jam.optJSONObject("samples");
        return sm == null ? "" : sm.optString(t, "");
    }

    static String modelName(JSONObject drm, JSONObject models, String t) {
        String id = drm == null ? "classic" : drm.optJSONObject(t) == null ? "classic" : drm.optJSONObject(t).optString("model", "classic");
        JSONArray l = models == null ? null : models.optJSONArray(t);
        if (l != null) for (int i = 0; i < l.length(); i++) { JSONObject m = l.optJSONObject(i); if (m != null && id.equals(m.optString("id"))) return m.optString("name"); }
        return "CLASSIC";
    }

    // ---- touch: a tap is a press and release on the same target without moving far ----
    private float downX, downY;
    private long downAt;

    @Override public boolean onTouchEvent(MotionEvent e) {
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN: downX = e.getX(); downY = e.getY(); downAt = e.getEventTime(); return true;
            case MotionEvent.ACTION_UP:
                if (Math.hypot(e.getX() - downX, e.getY() - downY) < Ui.dp(14)) tap(downX, downY);
                return true;
            default: return true;
        }
    }

    private void tap(float x, float y) {
        if (jam == null) return;
        if (y < pageH) { int p = (int) (x / Ui.dp(70)); if (p < pages()) { page = p; invalidate(); } return; }
        int li = (int) ((y - top) / laneH);
        if (li < 0 || li > 5) return;
        String t = Ui.TRACKS[li];
        float y0 = top + li * laneH, y1 = y0 + laneH - gap;
        if (x < headW) {
            if (y > y1 - Ui.dp(26)) {
                if (x < Ui.dp(38)) host.action("NATIVE.mute(" + Core.s(t) + ")");
                else host.action("NATIVE.solo(" + Core.s(t) + ")");
            } else if (Ui.isDrum(t) && y > y0 + Ui.dp(20)) {
                if (!sampleName(t).isEmpty()) host.local("sheet:samples");   // SAMPLE-CLEAR-01: on a sample: where it is cleared
                else if (t.equals("kick")) host.local("sheet:kicks");   // sixteen kicks: pick from a sheet, not by stepping
                else host.action("NATIVE.call('drumModelStep'," + Core.s(t) + ",1)");
            } else host.selectLane(t);
            return;
        }
        int i = (int) ((x - headW) / stepW);
        if (i < 0 || i > 15) return;
        int idx = Math.min(page, pages() - 1) * 16 + i;
        if (idx >= stepCount()) return;
        host.action("NATIVE.tap(" + Core.s(t) + "," + idx + ")");
    }
}

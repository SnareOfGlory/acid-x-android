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
    // TRACE PLOCK-02: the held step (amber frame) and what a step carries: locks (amber dot), probability (dimmer), ratchets (ticks)
    private final Paint holdBox = Ui.stroke(0xFFFFB347, Ui.dp(2.2f)), amber = Ui.fill(0xFFFFB347), tick = Ui.fill(0xCCFFFFFF);
    // TRACE FX-BADGE-01: E / S badges on a lane that sends to the echo / reverb (amber over 50)
    private final Paint badgeTxt = Ui.text(0xFF111111, 8f, true);
    private final Paint pendBox = Ui.stroke(0xFFFFB347, Ui.dp(2.4f));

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
        // TRACE SCALE-DICE-01: the key + dice pill, top right
        float[] kb = keyBox(), db = diceBox();
        boolean keyOn = jam.optBoolean("keyOn");
        fill.setColor(keyOn ? Ui.alpha(Ui.ACID, .18f) : Ui.RAISE);
        Ui.round(c, kb[0], kb[1], db[2], kb[3], Ui.dp(7), fill);
        c.drawLine(db[0], kb[1] + Ui.dp(5), db[0], kb[3] - Ui.dp(5), barLine);
        pageTxt.setColor(keyOn ? Ui.ACID : Ui.TEXT2);
        Ui.center(c, jam.optString("key", "KEY OFF"), (kb[0] + kb[2]) / 2f, (kb[1] + kb[3]) / 2f, pageTxt);
        Ui.center(c, "\uD83C\uDFB2", (db[0] + db[2]) / 2f, (db[1] + db[3]) / 2f, pageTxt);
        // TRACE MS-PEND-01: mute / solo timing, one tap to switch: ON BAR (taps land on the next bar line) or NOW
        float[] sb = syncBox();
        if (sb[2] - sb[0] > Ui.dp(40)) {
            boolean onBar = jam.optBoolean("msSync");
            fill.setColor(onBar ? Ui.alpha(0xFFFFB347, .22f) : Ui.RAISE);
            Ui.round(c, sb[0], sb[1], sb[2], sb[3], Ui.dp(7), fill);
            pageTxt.setColor(onBar ? 0xFFFFB347 : Ui.TEXT2);
            Ui.center(c, onBar ? "M/S ON BAR" : "M/S NOW", (sb[0] + sb[2]) / 2f, (sb[1] + sb[3]) / 2f, pageTxt);
        }
        JSONObject lanes = jam.optJSONObject("lanes"), mutes = jam.optJSONObject("mutes"), solos = jam.optJSONObject("solos");
        JSONObject drm = jam.optJSONObject("drm"), models = jam.optJSONObject("models"), hold = jam.optJSONObject("hold");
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
            // M / S: TRACE MS-EXCL-01: each fills its half of the header's lower part (was 28 x 20 dp)
            float mt = msTop(y0, y1), mb = y1 - Ui.dp(1);
            boolean solo = solos != null && solos.optBoolean(t, false);
            // TRACE MS-PEND-01: a tap waiting for the bar line blinks amber and shows what it will become
            JSONObject pend = jam.optJSONObject("msPend");
            JSONObject pm = pend == null ? null : pend.optJSONObject("mutes"), ps = pend == null ? null : pend.optJSONObject("solos");
            boolean mP = pm != null && pm.has(t), sP = ps != null && ps.has(t);
            drawMs(c, Ui.dp(5), mt, headW / 2f - Ui.dp(2), mb, "M", mP ? pm.optBoolean(t) : muted, Ui.RED, mP);
            drawMs(c, headW / 2f + Ui.dp(1), mt, headW - gap - Ui.dp(1), mb, "S", sP ? ps.optBoolean(t) : solo, Ui.YELLOW, sP);
            // TRACE FX-BADGE-01: E / S badges, top right of the header
            JSONObject wetAll = jam.optJSONObject("wet");
            JSONArray wt = wetAll == null ? null : wetAll.optJSONArray(t);
            if (wt != null) {   // stacked on the header's right edge: E (echo) above S (space), clear of the name
                float br = headW - gap - Ui.dp(2), bl = br - Ui.dp(12);
                for (int k = 0; k < 2; k++) {
                    int v = wt.optInt(k, 0);
                    if (v <= 0) continue;
                    float bt = y0 + Ui.dp(3) + k * Ui.dp(11);
                    fill.setColor(v > 50 ? 0xFFFFB347 : Ui.alpha(hue, .85f));
                    Ui.round(c, bl, bt, br, bt + Ui.dp(9.5f), Ui.dp(3), fill);
                    Ui.center(c, k == 0 ? "E" : "S", (bl + br) / 2f, bt + Ui.dp(4.75f), badgeTxt);
                }
            }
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
                double prob = s == null ? 1 : s.optDouble("p", 1);
                if (on) { fill.setColor(muted ? Ui.alpha(hue, .25f) : Ui.alpha(hue, (Ui.isDrum(t) ? .42f : .55f) * (float) (.45 + .55 * Math.max(0, Math.min(1, prob))))); Ui.round(c, x0, y0, x1, y1, Ui.dp(5), fill); }
                else Ui.round(c, x0, y0, x1, y1, Ui.dp(5), stepOff);
                if (idx == ph) { fill.setColor(Ui.alpha(0xFFFFFFFF, on ? .55f : .16f)); Ui.round(c, x0, y0, x1, y1, Ui.dp(5), fill); }
                if (on && s.optBoolean("a")) c.drawCircle(x1 - Ui.dp(6), y0 + Ui.dp(6), Ui.dp(2.6f), white);
                if (on && s.optBoolean("s")) { fill.setColor(0xFFB98CFF); c.drawRect(x0 + Ui.dp(3), y1 - Ui.dp(4), x1 - Ui.dp(3), y1 - Ui.dp(1.5f), fill); }
                if (on && lab != null) { String n = lab.optString(idx, ""); if (!n.isEmpty()) Ui.center(c, n, (x0 + x1) / 2f, (y0 + y1) / 2f, note); }
                JSONObject lk = s == null ? null : s.optJSONObject("l");
                boolean locked = false;
                if (lk != null) for (java.util.Iterator<String> it = lk.keys(); it.hasNext(); ) { String key = it.next(); if (!key.equals("vel") || lk.optDouble(key, 100) != 100) { locked = true; break; } }
                if (on && (locked || prob < 1)) c.drawCircle(x0 + Ui.dp(6), y0 + Ui.dp(6), Ui.dp(2.6f), amber);
                int rat = s == null ? 1 : s.optInt("r", 1);
                if (on && rat > 1) for (int k = 0; k < rat; k++) c.drawRect(x0 + Ui.dp(4) + k * Ui.dp(4), y1 - Ui.dp(8), x0 + Ui.dp(6) + k * Ui.dp(4), y1 - Ui.dp(5), tick);
                if (hold != null && t.equals(hold.optString("t")) && idx == hold.optInt("idx", -1)) Ui.round(c, x0 + Ui.dp(1), y0 + Ui.dp(1), x1 - Ui.dp(1), y1 - Ui.dp(1), Ui.dp(5), holdBox);
                if (i % 4 == 0 && i > 0) c.drawLine(x0 - gap / 2f, y0 + Ui.dp(6), x0 - gap / 2f, y1 - Ui.dp(6), barLine);
            }
        }
    }

    private void drawMs(Canvas c, float l, float t, float r, float b, String s, boolean on, int col, boolean pending) {
        boolean blinkOn = pending && (android.os.SystemClock.uptimeMillis() / 220) % 2 == 0;
        fill.setColor(on ? (pending && !blinkOn ? Ui.alpha(col, .45f) : col) : Ui.RAISE);
        Ui.round(c, l, t, r, b, Ui.dp(5), fill);
        if (pending) { pendBox.setColor(blinkOn ? 0xFFFFB347 : Ui.alpha(0xFFFFB347, .45f)); Ui.round(c, l, t, r, b, Ui.dp(5), pendBox); }
        else if (!on) Ui.round(c, l, t, r, b, Ui.dp(5), msBox);
        ms.setColor(on ? 0xFF111111 : Ui.TEXT2);
        Ui.center(c, s, (l + r) / 2f, (t + b) / 2f, ms);
        if (pending) postInvalidateDelayed(110);   // keep blinking until the bar line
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
    // TRACE PLOCK-02: a long press (0.35 s) on a step holds it: the lane knobs become that step's knobs (PROB, RATCHET, locks)
    private boolean longFired;
    private final Runnable longPress = this::onLongPress;
    private void onLongPress() {
        int[] st = stepAt(downX, downY);
        if (st == null) return;
        longFired = true;
        performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS);
        String t = Ui.TRACKS[st[0]];
        host.selectLane(t);
        host.action("NATIVE.stepHold(" + Core.s(t) + "," + st[1] + ")");
    }

    /** where a lane header's M / S row starts: its lower half, at least 26 dp, at most 44 dp tall */
    private float msTop(float y0, float y1) { return y1 - Math.max(Ui.dp(26), Math.min(Ui.dp(44), (y1 - y0) * .5f)); }
    /** "M" or "S" if x, y is on a lane header's M / S row, else null */
    private String msAt(float x, float y) {
        if (jam == null || y < top || x >= headW) return null;
        int li = (int) ((y - top) / laneH);
        if (li < 0 || li > 5) return null;
        float y0 = top + li * laneH, y1 = y0 + laneH - gap;
        if (y < msTop(y0, y1) || y > y0 + laneH) return null;
        return x < headW / 2f ? "M" : "S";
    }
    // TRACE FX-BADGE-01: double-tap a lane's badge corner = that lane dry
    private long badgeTapAt; private int badgeLane = -1;

    private float[] keyBox() { float r = getWidth() - Ui.dp(46); return new float[]{r - Ui.dp(96), Ui.dp(2), r, pageH - Ui.dp(2)}; }
    private float[] syncBox() { float r = keyBox()[0] - Ui.dp(6), l = Math.max(pages() * Ui.dp(70) + Ui.dp(4), r - Ui.dp(92)); return new float[]{l, Ui.dp(2), r, pageH - Ui.dp(2)}; }
    private float[] diceBox() { float r = getWidth() - Ui.dp(2); return new float[]{r - Ui.dp(44), Ui.dp(2), r, pageH - Ui.dp(2)}; }
    private static boolean in(float[] b, float x, float y) { return x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] + Ui.dp(4); }
    private final Runnable diceLong = this::onDiceLong;
    private void onDiceLong() { longFired = true; performHapticFeedback(android.view.HapticFeedbackConstants.LONG_PRESS); host.action("NATIVE.diceNew()"); }

    @Override public boolean onTouchEvent(MotionEvent e) {
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                downX = e.getX(); downY = e.getY(); downAt = e.getEventTime(); longFired = false;
                { String ms = msAt(downX, downY);   // TRACE MS-EXCL-01: mute / solo act on press-down
                  if (ms != null) {
                      int li = (int) ((downY - top) / laneH);
                      longFired = true;   // so the release is not a second tap
                      performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP);
                      host.action((ms.equals("M") ? "NATIVE.mute(" : "NATIVE.solo(") + Core.s(Ui.TRACKS[li]) + ")");
                      return true;
                  } }
                if (stepAt(downX, downY) != null) postDelayed(longPress, 350);
                else if (in(diceBox(), downX, downY)) postDelayed(diceLong, 450);
                return true;
            case MotionEvent.ACTION_MOVE:
                if (Math.hypot(e.getX() - downX, e.getY() - downY) >= Ui.dp(14)) { removeCallbacks(longPress); removeCallbacks(diceLong); }
                return true;
            case MotionEvent.ACTION_UP:
                removeCallbacks(longPress); removeCallbacks(diceLong);
                if (!longFired && Math.hypot(e.getX() - downX, e.getY() - downY) < Ui.dp(14)) tap(downX, downY);
                return true;
            case MotionEvent.ACTION_CANCEL: removeCallbacks(longPress); removeCallbacks(diceLong); return true;
            default: return true;
        }
    }

    /** {lane, step index} under x, y, or null */
    private int[] stepAt(float x, float y) {
        if (jam == null || y < pageH || x < headW) return null;
        int li = (int) ((y - top) / laneH), i = (int) ((x - headW) / stepW);
        if (li < 0 || li > 5 || i < 0 || i > 15) return null;
        int idx = Math.min(page, pages() - 1) * 16 + i;
        return idx < stepCount() ? new int[]{li, idx} : null;
    }

    private void tap(float x, float y) {
        if (jam == null) return;
        if (y < pageH) {
            if (in(diceBox(), x, y)) { host.action("NATIVE.diceMutate()"); return; }
            if (in(keyBox(), x, y)) { host.local("sheet:scale"); return; }
            if (in(syncBox(), x, y) && syncBox()[2] - syncBox()[0] > Ui.dp(40)) { host.action("NATIVE.muteSync()"); return; }
            int p = (int) (x / Ui.dp(70)); if (p < pages()) { page = p; invalidate(); } return;
        }
        int li = (int) ((y - top) / laneH);
        if (li < 0 || li > 5) return;
        String t = Ui.TRACKS[li];
        float y0 = top + li * laneH, y1 = y0 + laneH - gap;
        if (x < headW) {
            if (x > headW - Ui.dp(22) && y < y0 + Ui.dp(26)) {   // TRACE FX-BADGE-01: the badge corner; a second tap within 0.35 s = lane dry
                long nowT = android.os.SystemClock.uptimeMillis();
                if (badgeLane == li && nowT - badgeTapAt < 350) { badgeLane = -1; host.action("NATIVE.dryTrack(" + Core.s(t) + ")"); return; }
                badgeLane = li; badgeTapAt = nowT;
                host.selectLane(t);
            } else if (y >= msTop(y0, y1)) {
                return;   // M / S already acted on press-down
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

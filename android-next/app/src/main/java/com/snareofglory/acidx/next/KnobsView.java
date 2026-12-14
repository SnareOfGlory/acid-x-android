package com.snareofglory.acidx.next;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.MotionEvent;
import android.view.View;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * A row of knobs bound to the core: the selected lane's knobs, or the menu's sound knobs. Drag up / down to turn,
 * double-tap to reset. Values and their text come from the app. Optional THROW pill (hold) top right.
 */
final class KnobsView extends View {
    interface Binding {
        String title();
        int hue();
        String query();                    // expression returning the knob list
        String set(JSONObject knob, int i, double v);
        String done();
        String throwJs(boolean on);        // null: no THROW on this strip
        default String grab(int i, boolean on) { return null; }  // a finger is on knob i (motion recording)
        default String reset(int i) { return null; }  // double-tap: clear (a step lock) instead of the default
    }
    interface Host { void action(String js); void knobsChanged(KnobsView v); }

    private final Host host;
    Binding binding;
    JSONArray knobs;
    int cols = 5;
    // TRACE GROOVE-TRACK-01: the lane knobs grew SHIFT and LENGTH (11-12 knobs): six across keeps them on two rows
    private int colsFor(int n) { return cols == 5 && n > 10 ? (n + 1) / 2 : cols; }
    boolean reactiveSurface;
    private final Paint ring = Ui.stroke(0xFF2C2C34, Ui.dp(4)), arc = Ui.stroke(Ui.ACID, Ui.dp(4)), cap = Ui.fill(0xFF1E1E24), ptr = Ui.stroke(0xFFEEEEEE, Ui.dp(2.4f));
    private final Paint label = Ui.text(Ui.TEXT2, 9.5f, true), value = Ui.text(Ui.ACID, 10.5f, true), title = Ui.text(Ui.TEXT, 11f, true);
    private final Paint pill = Ui.fill(0), pillTxt = Ui.text(0xFF101010, 10f, true), pillLine = Ui.stroke(Ui.LINE2, Ui.dp(1));
    private final RectF oval = new RectF();
    private int drag = -1;
    private float lastY, accum;
    private long lastTapAt;
    private int lastTapKnob = -1;
    private boolean throwing;

    KnobsView(Context c, Host host, Binding b) { super(c); this.host = host; this.binding = b; }

    private float top() { return Ui.dp(30); }
    private boolean hasThrow() { return binding.throwJs(false) != null; }
    private float[] throwBox() { return new float[]{getWidth() - Ui.dp(98), Ui.dp(3), getWidth() - Ui.dp(8), Ui.dp(27)}; }

    @Override protected void onDraw(Canvas c) {
        if (!reactiveSurface) c.drawColor(Ui.PANEL);
        int hue = binding.hue();
        arc.setColor(hue); value.setColor(hue); title.setColor(hue);
        // TRACE PLOCK-02: a held step's knobs carry their own title and hue (amber)
        JSONObject k0 = knobs == null ? null : knobs.optJSONObject(0);
        String tt = k0 != null && k0.has("panelTitle") ? k0.optString("panelTitle") : binding.title();
        if (k0 != null && k0.has("panelTitle")) title.setColor(0xFFFFB347);
        c.drawText(tt, Ui.dp(12), Ui.dp(19), title);
        if (hasThrow()) {
            float[] r = throwBox();
            pill.setColor(throwing ? hue : Ui.RAISE);
            Ui.round(c, r[0], r[1], r[2], r[3], Ui.dp(12), pill);
            if (!throwing) Ui.round(c, r[0], r[1], r[2], r[3], Ui.dp(12), pillLine);
            pillTxt.setColor(throwing ? 0xFF101010 : hue);
            Ui.center(c, "THROW", (r[0] + r[2]) / 2f, (r[1] + r[3]) / 2f, pillTxt);
        }
        if (knobs == null) return;
        int n = knobs.length(), C = colsFor(n), rows = (n + C - 1) / C;
        float cw = getWidth() / (float) C, rh = (getHeight() - top()) / Math.max(1, rows);
        for (int i = 0; i < n; i++) {
            JSONObject k = knobs.optJSONObject(i);
            if (k == null) continue;
            float cx = (i % C + .5f) * cw, cy = top() + (i / C) * rh + rh * .40f, r = Math.min(cw, rh) * .27f;
            double min = k.optDouble("min", 0), max = k.optDouble("max", 100), v = k.optDouble("value", 0);
            int kh = hue;
            if (k.has("hue")) try { kh = android.graphics.Color.parseColor(k.optString("hue")); } catch (Exception ignored) {}
            arc.setColor(kh); value.setColor(kh);
            float f = (float) ((v - min) / Math.max(1e-9, max - min));
            oval.set(cx - r, cy - r, cx + r, cy + r);
            c.drawArc(oval, 135, 270, false, ring);
            if (min < 0) { float z = (float) ((0 - min) / (max - min)); c.drawArc(oval, 135 + 270 * Math.min(z, f), 270 * Math.abs(f - z), false, arc); }
            else c.drawArc(oval, 135, 270 * f, false, arc);
            c.drawCircle(cx, cy, r * .72f, cap);
            double a = Math.toRadians(135 + 270 * f);
            c.drawLine(cx + (float) Math.cos(a) * r * .2f, cy + (float) Math.sin(a) * r * .2f, cx + (float) Math.cos(a) * r * .62f, cy + (float) Math.sin(a) * r * .62f, ptr);
            Ui.center(c, k.optString("label"), cx, cy + r + Ui.dp(12), label);
            Ui.center(c, k.optString("text"), cx, cy + r + Ui.dp(25), value);
        }
    }

    private int grabbed = -1;
    // TRACE KNOB-COALESCE-01: a drag sends at most one value per frame (touch can deliver 120+ moves a second; each one ran a
    // full parameter update in the engine, ~0.16 ms on a desktop core). The last value always lands, and before done().
    private String pendingSet;
    private final Runnable flushSet = this::flushPending;
    private void flushPending() { if (pendingSet != null) { String js = pendingSet; pendingSet = null; host.action(js); host.knobsChanged(this); } }
    private void flushNow() { removeCallbacks(flushSet); flushSet.run(); }

    private int knobAt(float x, float y) {
        if (knobs == null || y < top()) return -1;
        int n = knobs.length(), C = colsFor(n), rows = (n + C - 1) / C;
        float cw = getWidth() / (float) C, rh = (getHeight() - top()) / Math.max(1, rows);
        int i = (int) ((y - top()) / rh) * C + (int) (x / cw);
        return i >= 0 && i < n ? i : -1;
    }

    @Override public boolean onTouchEvent(MotionEvent e) {
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN: {
                if (hasThrow()) {
                    float[] r = throwBox();
                    if (e.getX() >= r[0] && e.getX() <= r[2] && e.getY() <= r[3] + Ui.dp(4)) {
                        throwing = true; host.action(binding.throwJs(true)); invalidate(); return true;
                    }
                }
                drag = knobAt(e.getX(), e.getY());
                lastY = e.getY();
                accum = 0;
                if (drag >= 0 && drag == lastTapKnob && e.getEventTime() - lastTapAt < 300) {  // double-tap: back to default
                    JSONObject k = knobs.optJSONObject(drag);
                    String rs = binding.reset(drag);
                    host.action(rs != null ? rs : binding.set(k, drag, k.optDouble("def", 0)) + ";" + binding.done());
                    host.knobsChanged(this);
                    drag = -1;
                }
                lastTapKnob = drag; lastTapAt = e.getEventTime();
                if (drag >= 0 && getParent() != null) getParent().requestDisallowInterceptTouchEvent(true);
                if (drag >= 0) { grabbed = drag; String g = binding.grab(drag, true); if (g != null) host.action(g); }
                return true;
            }
            case MotionEvent.ACTION_MOVE: {
                if (drag < 0 || knobs == null) return true;
                JSONObject k = knobs.optJSONObject(drag);
                double min = k.optDouble("min", 0), max = k.optDouble("max", 100);
                accum += (lastY - e.getY()) / Ui.dp(180) * (float) (max - min);  // a full turn over 180 dp
                lastY = e.getY();
                if (Math.abs(accum) >= 1) {
                    int stepv = (int) accum;
                    accum -= stepv;
                    double v = Math.max(min, Math.min(max, k.optDouble("value", 0) + stepv));
                    try { k.put("value", v); } catch (Exception ignored) {}
                    boolean queued = pendingSet != null;
                    pendingSet = binding.set(k, drag, v);
                    if (!queued) postOnAnimation(flushSet);
                    invalidate();
                }
                return true;
            }
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_CANCEL:
                if (throwing) { throwing = false; host.action(binding.throwJs(false)); invalidate(); }
                flushNow();
                if (drag >= 0) host.action(binding.done());
                if (grabbed >= 0) { String g = binding.grab(grabbed, false); if (g != null) host.action(g); grabbed = -1; }
                drag = -1;
                return true;
            default: return true;
        }
    }
}

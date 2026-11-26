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
 * The selected lane's knobs (the same knobs ACID-X shows in the lane's strip). Drag up / down to turn,
 * double-tap to reset. Values and their text come from the app (NATIVE.knobs).
 */
final class KnobsView extends View {
    interface Host { void action(String js); String lane(); void knobsChanged(); }

    private final Host host;
    JSONArray knobs;
    private final Paint ring = Ui.stroke(0xFF2C2C34, Ui.dp(4)), arc = Ui.stroke(Ui.ACID, Ui.dp(4)), cap = Ui.fill(0xFF1E1E24), ptr = Ui.stroke(0xFFEEEEEE, Ui.dp(2.4f));
    private final Paint label = Ui.text(Ui.TEXT2, 9.5f, true), value = Ui.text(Ui.ACID, 10.5f, true), title = Ui.text(Ui.TEXT, 11f, true);
    private final RectF oval = new RectF();
    private int drag = -1;
    private float lastY, accum;
    private long lastTapAt;
    private int lastTapKnob = -1;

    KnobsView(Context c, Host host) { super(c); this.host = host; }

    private int cols() { return 5; }

    @Override protected void onDraw(Canvas c) {
        c.drawColor(Ui.PANEL);
        String lane = host.lane();
        int hue = Ui.hue(lane);
        arc.setColor(hue);
        value.setColor(hue);
        title.setColor(hue);
        c.drawText(Ui.name(lane) + "  ·  SOUND", Ui.dp(12), Ui.dp(18), title);
        if (knobs == null) return;
        int n = knobs.length(), cols = cols(), rows = (n + cols - 1) / cols;
        float cw = getWidth() / (float) cols, top = Ui.dp(26), rh = (getHeight() - top) / Math.max(1, rows);
        for (int i = 0; i < n; i++) {
            JSONObject k = knobs.optJSONObject(i);
            if (k == null) continue;
            float cx = (i % cols + .5f) * cw, cy = top + (i / cols) * rh + rh * .40f, r = Math.min(cw, rh) * .27f;
            double min = k.optDouble("min", 0), max = k.optDouble("max", 100), v = k.optDouble("value", 0);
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

    private int knobAt(float x, float y) {
        if (knobs == null) return -1;
        int n = knobs.length(), cols = cols(), rows = (n + cols - 1) / cols;
        float cw = getWidth() / (float) cols, top = Ui.dp(26), rh = (getHeight() - top) / Math.max(1, rows);
        if (y < top) return -1;
        int i = (int) ((y - top) / rh) * cols + (int) (x / cw);
        return i >= 0 && i < n ? i : -1;
    }

    @Override public boolean onTouchEvent(MotionEvent e) {
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN: {
                drag = knobAt(e.getX(), e.getY());
                lastY = e.getY();
                accum = 0;
                if (drag >= 0 && drag == lastTapKnob && e.getEventTime() - lastTapAt < 300) {  // double-tap: back to default
                    JSONObject k = knobs.optJSONObject(drag);
                    host.action("NATIVE.setKnob(" + Core.s(host.lane()) + "," + drag + "," + k.optDouble("def", 0) + ");NATIVE.knobDone()");
                    host.knobsChanged();
                    drag = -1;
                }
                lastTapKnob = drag; lastTapAt = e.getEventTime();
                if (drag >= 0) getParent().requestDisallowInterceptTouchEvent(true);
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
                    host.action("NATIVE.setKnob(" + Core.s(host.lane()) + "," + drag + "," + v + ")");
                    host.knobsChanged();
                    invalidate();
                }
                return true;
            }
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_CANCEL:
                if (drag >= 0) host.action("NATIVE.knobDone()");
                drag = -1;
                return true;
            default: return true;
        }
    }
}

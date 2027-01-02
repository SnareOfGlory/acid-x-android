package com.snareofglory.acidx.next;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.DashPathEffect;
import android.graphics.Paint;
import android.graphics.RectF;
import android.os.SystemClock;
import android.util.SparseArray;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.View;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Draws any panel the core describes (web/panels.js: TB, MIX, PADS, FX, XY, LOOPS, the tab bar) and sends each touch back
 * as the JavaScript the item carries. Multi-touch: pads, faders, knobs and the XY pad each follow their own finger.
 * Pads: hold = down/up; with latch, a double tap keeps it on until the next press (like the ACID-X dock).
 * Faders and knobs: drag from where you touch (no jump); double-tap resets.
 */
final class PanelView extends View {
    interface Host { void action(String js); void local(String cmd); }

    private final Host host;
    String name = "";
    JSONObject spec;
    JSONArray items;
    JSONObject playhead;   // NATIVE.playhead().indices, for cells with "ph"
    private int cols = 12;
    private float[] rowY = new float[]{0, 0};
    private int laidW = -1, laidH = -1;
    private JSONArray laidRows;

    private final Map<String, Double> live = new HashMap<>();
    private final Map<String, double[]> liveXY = new HashMap<>();
    private final Set<String> clearLive = new HashSet<>();
    private final Set<String> pressed = new HashSet<>();
    private final Map<String, Long> lastTap = new HashMap<>();
    private final Map<String, String> latched = new HashMap<>();   // pad key -> the pid its down used
    private final SparseArray<Touch> touches = new SparseArray<>();
    private static int pidSeq = 1;
    private final Map<String, Integer> colors = new HashMap<>();
    private final Map<String, Float> groupSz = new HashMap<>();   // one label size per row of like items

    private static final class Touch {
        String key, type; float x0, y0; double v0; long t0; boolean moved, holdDone; String pid; Runnable hold; double lastV = Double.NaN;
        int mark = -1;   // wave: the mark being dragged
    }
    private final Map<String, double[]> liveMarks = new HashMap<>();

    private final Paint fill = Ui.fill(0), line = Ui.stroke(Ui.LINE2, Ui.dp(1)), txt = Ui.text(Ui.TEXT, 11f, true), sub = Ui.text(Ui.TEXT2, 8f, true);
    private final Paint ring = Ui.stroke(0xFF2C2C34, Ui.dp(4)), arc = Ui.stroke(Ui.ACID, Ui.dp(4)), ptr = Ui.stroke(0xFFEEEEEE, Ui.dp(2.4f));
    private final Paint dash = Ui.stroke(0x55FFFFFF, Ui.dp(1));
    private final RectF rc = new RectF(), oval = new RectF();

    PanelView(Context c, Host host) {
        super(c);
        this.host = host;
        dash.setPathEffect(new DashPathEffect(new float[]{Ui.dp(4), Ui.dp(4)}, 0));
    }

    void setSpec(JSONObject s) {
        if (s == null) return;
        spec = s;
        items = s.optJSONArray("items");
        cols = Math.max(1, s.optInt("cols", 12));
        laidW = -1;
        for (String k : clearLive) { live.remove(k); liveXY.remove(k); liveMarks.remove(k); }
        clearLive.clear();
        invalidate();
    }

    /** Height this panel wants: its fixed rows plus its "flex" (dp) for each flexible row. */
    int preferredHeight() {
        if (spec == null) return (int) Ui.dp(240);
        JSONArray rows = spec.optJSONArray("rows");
        float h = Ui.dp(8);
        int flexN = 0;
        if (rows != null) for (int i = 0; i < rows.length(); i++) { double v = rows.optDouble(i, 0); if (v <= 0) flexN++; else h += Ui.dp((float) v); }
        h += flexN * Ui.dp((float) spec.optDouble("flex", 140));
        return (int) h;
    }

    // ---------------- layout ----------------
    private float pad() { return Ui.dp(4); }

    private void layout() {
        JSONArray rows = spec.optJSONArray("rows");
        if (laidW == getWidth() && laidH == getHeight() && laidRows == rows) return;
        laidW = getWidth(); laidH = getHeight(); laidRows = rows;
        int n = rows == null ? 1 : rows.length();
        float fixed = 0; int flexN = 0;
        for (int i = 0; i < n; i++) { double v = rows == null ? 0 : rows.optDouble(i, 0); if (v <= 0) flexN++; else fixed += Ui.dp((float) v); }
        float flexH = flexN > 0 ? Math.max(0, (getHeight() - 2 * pad() - fixed) / flexN) : 0;
        rowY = new float[n + 1];
        rowY[0] = pad();
        for (int i = 0; i < n; i++) { double v = rows == null ? 0 : rows.optDouble(i, 0); rowY[i + 1] = rowY[i] + (v <= 0 ? flexH : Ui.dp((float) v)); }
        sizeGroups();
    }

    private static String group(JSONObject it) {
        JSONArray r = it.optJSONArray("r");
        return it.optString("t") + "|" + it.optString("style") + "|" + (r == null ? "" : r.optDouble(1) + "|" + r.optDouble(3));
    }

    private static float baseSize(JSONObject it) {
        String t = it.optString("t"), st = it.optString("style");
        if (t.equals("pad")) return st.equals("small") ? 9f : 14f;
        if (t.equals("fader") || t.equals("knob")) return 9f;
        return st.equals("big") ? 17f : st.equals("chip") ? 10f : 11.5f;
    }

    /** Labels in one row of like items share the size the longest of them needs, so a row reads evenly. */
    private void sizeGroups() {
        groupSz.clear();
        if (items == null) return;
        for (int i = 0; i < items.length(); i++) {
            JSONObject it = items.optJSONObject(i);
            if (it == null) continue;
            String t = it.optString("t"), st = it.optString("style");
            if (!(t.equals("btn") || t.equals("pad") || t.equals("fader") || t.equals("knob")) || st.startsWith("key") || !rect(it, rc)) continue;
            String l = it.optString("label");
            float avail = rc.width() - Ui.dp(t.equals("fader") || t.equals("knob") ? 2 : 6), sz = baseSize(it);
            txt.setTextSize(Ui.dp(sz));
            while (sz > 6.5f && txt.measureText(l) > avail) { sz -= .5f; txt.setTextSize(Ui.dp(sz)); }
            String g = group(it);
            Float was = groupSz.get(g);
            if (was == null || sz < was) groupSz.put(g, sz);
        }
    }

    private float sizeOf(JSONObject it) { Float g = groupSz.get(group(it)); return Ui.dp(g != null ? g : baseSize(it)); }

    private float yAt(double r) {
        int n = rowY.length - 1;
        if (r >= n) return rowY[n];
        if (r <= 0) return rowY[0];
        int i = (int) Math.floor(r);
        return rowY[i] + (float) (r - i) * (rowY[i + 1] - rowY[i]);
    }

    private float xAt(double c) { return pad() + (float) c * (getWidth() - 2 * pad()) / cols; }

    private boolean rect(JSONObject it, RectF out) {
        JSONArray r = it.optJSONArray("r");
        if (r == null || r.length() < 4) return false;
        double c = r.optDouble(0), y = r.optDouble(1), w = r.optDouble(2), h = r.optDouble(3);
        float g = "tab".equals(it.optString("style")) ? Ui.dp(2.5f) : Ui.dp(2);
        out.set(xAt(c) + g, yAt(y) + g, xAt(c + w) - g, yAt(y + h) - g);
        return out.width() > 1 && out.height() > 1;
    }

    private static String key(JSONObject it) {
        String id = it.optString("id", "");
        if (!id.isEmpty()) return id;
        JSONArray r = it.optJSONArray("r");
        return it.optString("t") + "@" + (r == null ? "" : r.toString());
    }

    private JSONObject find(String k) {
        if (items == null || k == null) return null;
        for (int i = 0; i < items.length(); i++) { JSONObject it = items.optJSONObject(i); if (it != null && k.equals(key(it))) return it; }
        return null;
    }

    private int color(JSONObject it, int def) {
        String h = it.optString("hue", "");
        if (h.isEmpty()) return def;
        Integer c = colors.get(h);
        if (c == null) { try { c = Color.parseColor(h); } catch (Exception e) { c = def; } colors.put(h, c); }
        return c;
    }

    // ---------------- drawing ----------------
    boolean reactiveSurface;
    @Override protected void onDraw(Canvas c) {
        if (!reactiveSurface) c.drawColor("tabs".equals(name) ? 0xFF0B0B0E : Ui.PANEL);
        if ("tabs".equals(name)) { fill.setColor(0xFF2C2C35); c.drawRect(0, 0, getWidth(), Ui.dp(1), fill); }
        if (spec == null || items == null) return;
        layout();
        boolean blinkOn = (SystemClock.uptimeMillis() / 260) % 2 == 0, anyBlink = false;
        for (int i = 0; i < items.length(); i++) {
            JSONObject it = items.optJSONObject(i);
            if (it == null || !rect(it, rc)) continue;
            // TRACE MIX-UX-02: "ghost" draws an item faded (still live to touch): the MIX screen's other instruments behind the one open.
            int ghostSave = it.optBoolean("ghost") ? c.saveLayerAlpha(null, 84) : -1;
            switch (it.optString("t")) {
                case "text": drawText(c, it); break;
                case "btn": anyBlink |= it.optBoolean("blink"); drawBtn(c, it, blinkOn); break;
                case "pad": drawPad(c, it); break;
                case "fader":
                    if ("mixcell".equals(it.optString("style"))) drawMixCell(c, it);
                    else drawFader(c, it);
                    break;
                case "knob": drawKnob(c, it); break;
                case "xy": drawXY(c, it); break;
                case "cells": drawCells(c, it); break;
                case "wave": drawWave(c, it); break;
                case "line": drawLine(c, it); break;
                default: break;
            }
            if (ghostSave >= 0) c.restoreToCount(ghostSave);
        }
        if (anyBlink) postInvalidateDelayed(130);
    }

    /** sets the paint's size so s fits in w, starting at sizeDp, never below 6.5 dp */
    private static void fit(Paint p, String s, float w, float sizeDp) {
        float sz = Ui.dp(sizeDp), min = Ui.dp(6.5f);
        p.setTextSize(sz);
        while (sz > min && p.measureText(s) > w) { sz -= Ui.dp(.5f); p.setTextSize(sz); }
    }

    private void drawText(Canvas c, JSONObject it) {
        String s = it.optString("text");
        txt.setColor(color(it, Ui.TEXT2));
        if (it.optBoolean("wrap")) {   // word-wrapped, as many lines as fit, centred vertically
            float sz = (float) it.optDouble("size", 10), w = rc.width() - Ui.dp(8);
            java.util.List<String> lines;
            while (true) {
                txt.setTextSize(Ui.dp(sz));
                lines = new java.util.ArrayList<>();
                StringBuilder cur = new StringBuilder();
                for (String word : s.split(" ")) {
                    String tryS = cur.length() == 0 ? word : cur + " " + word;
                    if (txt.measureText(tryS) <= w || cur.length() == 0) { cur.setLength(0); cur.append(tryS); }
                    else { lines.add(cur.toString()); cur.setLength(0); cur.append(word); }
                }
                if (cur.length() > 0) lines.add(cur.toString());
                if (lines.size() * Ui.dp(sz) * 1.22f <= rc.height() || sz <= 6.5f) break;
                sz -= .5f;
            }
            Paint.FontMetrics fm = txt.getFontMetrics();
            float lh = Ui.dp(sz) * 1.22f, y0 = rc.centerY() - lh * lines.size() / 2f + lh / 2f;
            for (int i = 0; i < lines.size(); i++) c.drawText(lines.get(i), rc.left + Ui.dp(4), y0 + i * lh - (fm.ascent + fm.descent) / 2f, txt);
            return;
        }
        fit(txt, s, rc.width(), (float) it.optDouble("size", 10));
        Paint.FontMetrics fm = txt.getFontMetrics();
        float y = rc.centerY() - (fm.ascent + fm.descent) / 2f;
        if ("c".equals(it.optString("align"))) Ui.center(c, s, rc.centerX(), rc.centerY(), txt);
        else c.drawText(s, rc.left + Ui.dp(4), y, txt);
    }

    private void label(Canvas c, String l, String s, int col, float sizePx, boolean dim) {
        txt.setColor(dim ? Ui.alpha(col, .45f) : col);
        txt.setTextSize(sizePx);
        if (s == null || s.isEmpty()) { Ui.center(c, l, rc.centerX(), rc.centerY(), txt); return; }
        float h = rc.height();
        Ui.center(c, l, rc.centerX(), rc.centerY() - Math.min(h * .16f, Ui.dp(8)), txt);
        sub.setColor(dim ? Ui.alpha(col, .35f) : Ui.alpha(col, .75f));
        fit(sub, s, rc.width() - Ui.dp(6), 8f);
        Ui.center(c, s, rc.centerX(), rc.centerY() + Math.min(h * .2f, Ui.dp(10)), sub);
    }

    private void drawBtn(Canvas c, JSONObject it, boolean blinkOn) {
        String style = it.optString("style"), k = key(it);
        boolean on = it.optBoolean("on"), dim = it.optBoolean("dim"), down = pressed.contains(k);
        if (it.optBoolean("blink")) on = blinkOn;
        float rad = Ui.dp(style.equals("tab") ? 9 : 7);
        if (style.equals("key-w")) {
            fill.setColor(down ? Ui.ACID : 0xFFE6E6EA); Ui.round(c, rc.left, rc.top, rc.right, rc.bottom, Ui.dp(5), fill);
            txt.setColor(0xFF202024); fit(txt, it.optString("label"), rc.width(), 11f);
            Ui.center(c, it.optString("label"), rc.centerX(), rc.bottom - Ui.dp(14), txt);
            return;
        }
        if (style.equals("key-b")) {
            fill.setColor(down ? Ui.ACID : 0xFF1A1A1F); Ui.round(c, rc.left, rc.top - Ui.dp(2), rc.right, rc.bottom, Ui.dp(4), fill);
            txt.setColor(down ? 0xFF101010 : Ui.TEXT2); fit(txt, it.optString("label"), rc.width(), 9f);
            Ui.center(c, it.optString("label"), rc.centerX(), rc.bottom - Ui.dp(12), txt);
            return;
        }
        int hue = color(it, style.equals("tab") ? Ui.ACID : style.equals("chip") ? Ui.ACID : Ui.ACID);
        if (on) { fill.setColor(hue); Ui.round(c, rc.left, rc.top, rc.right, rc.bottom, rad, fill); }
        else {
            fill.setColor(style.equals("tab") ? 0xFF16161B : Ui.RAISE);
            Ui.round(c, rc.left, rc.top, rc.right, rc.bottom, rad, fill);
            line.setColor(style.equals("tab") ? 0xFF34343F : Ui.LINE2);
            Ui.round(c, rc.left, rc.top, rc.right, rc.bottom, rad, line);
        }
        if (down) { fill.setColor(0x26FFFFFF); Ui.round(c, rc.left, rc.top, rc.right, rc.bottom, rad, fill); }
        int tc = on ? 0xFF111111 : style.equals("tab") ? 0xFFC3C3CD : it.has("hue") ? hue : Ui.TEXT;
        label(c, it.optString("label"), it.optString("sub", ""), tc, sizeOf(it), dim && !on);
    }

    private void drawPad(Canvas c, JSONObject it) {
        String k = key(it);
        boolean down = pressed.contains(k), lat = latched.containsKey(k), small = "small".equals(it.optString("style"));
        int hue = color(it, Ui.ACID);
        float rad = Ui.dp(small ? 6 : 10);
        fill.setColor(down ? Ui.alpha(hue, .88f) : lat ? Ui.alpha(hue, .55f) : Ui.alpha(hue, small ? .10f : .14f));
        Ui.round(c, rc.left, rc.top, rc.right, rc.bottom, rad, fill);
        line.setColor(Ui.alpha(hue, lat ? 1f : .45f));
        Ui.round(c, rc.left, rc.top, rc.right, rc.bottom, rad, line);
        double split = it.optDouble("split", 0);
        if (split > 0 && !down) { float y = rc.top + rc.height() * (float) split; c.drawLine(rc.left + Ui.dp(8), y, rc.right - Ui.dp(8), y, dash); }
        label(c, it.optString("label"), it.optString("sub", ""), down || lat ? 0xFF111111 : hue, sizeOf(it), false);
    }

    private double valueOf(JSONObject it) { Double v = live.get(key(it)); return v != null ? v : it.optDouble("value", 0); }

    private static String num(double v) { return v == Math.rint(v) ? String.valueOf((long) v) : String.format(Locale.US, "%.3f", v); }

    private String valueText(JSONObject it) {
        Double v = live.get(key(it));
        if (v == null || Math.abs(v - it.optDouble("value", 0)) < 1e-9) return it.optString("text");
        return num(Math.round(v));
    }

    // TRACE MIX-FLOW-01: compact value cell. Existing fader gestures and IDs
    // are reused, so the mixer sheet has no independent parameter state.
    private void drawMixCell(Canvas c, JSONObject it) {
        int hue = color(it, Ui.ACID);
        double value = valueOf(it), def = it.optDouble("def", 0);
        boolean changed = Math.abs(value - def) > .0001;
        int col = changed ? hue : Ui.TEXT2;
        fill.setColor(changed ? Ui.alpha(hue, .20f) : 0xFF1B1B21);
        Ui.round(c, rc.left, rc.top, rc.right, rc.bottom, Ui.dp(5), fill);
        if (changed) {
            line.setColor(Ui.alpha(hue, .8f));
            Ui.round(c, rc.left, rc.top, rc.right, rc.bottom, Ui.dp(5), line);
        }
        String s = it.optBoolean("hideDefault") && !changed ? "—" : mixCellText(it, value);
        txt.setColor(col);
        fit(txt, s, rc.width() - Ui.dp(5), 10f);
        Ui.center(c, s, rc.centerX(), rc.centerY(), txt);
    }

    private String mixCellText(JSONObject it, double value) {
        if (Math.abs(value - it.optDouble("value", 0)) < 1e-9) return it.optString("text");
        int v = (int) Math.round(value);
        switch (it.optString("page")) {
            case "level": return v <= 0 ? "Off" : v == 80 ? "0 dB" :
                    String.format(Locale.US, "%+.1f dB", 62 * Math.log10(v / 80.0));
            case "pan": return v == 0 ? "C" : (v < 0 ? "L" : "R") + Math.abs(v);
            case "filter": return v == 0 ? "Off" : (v < 0 ? "LP " : "HP ") + Math.abs(v);
            case "pitch": return v == 0 ? "0" : (v > 0 ? "+" : "") + v + " st";
            case "decay": return v > 0 ? "+" + v : String.valueOf(v);
            case "tone": return v == 0 ? "Flat" : (v < 0 ? "Dark " : "Bright ") + Math.abs(v);
            case "absolute": return String.valueOf(v);
            default: return v == 0 ? "Off" : String.valueOf(v);
        }
    }

    private void drawFader(Canvas c, JSONObject it) {
        int hue = color(it, Ui.ACID);
        double min = it.optDouble("min", 0), max = it.optDouble("max", 100), v = valueOf(it);
        float top = rc.top + Ui.dp(16), bot = rc.bottom - Ui.dp(16), cx = rc.centerX(), w = Math.min(Ui.dp(16), rc.width() * .4f);
        fill.setColor(0xFF1A1A20); Ui.round(c, rc.left, rc.top, rc.right, rc.bottom, Ui.dp(7), fill);
        fill.setColor(0xFF2A2A32); Ui.round(c, cx - w / 2, top, cx + w / 2, bot, w / 2, fill);
        float f = (float) ((v - min) / Math.max(1e-9, max - min)), zf = min < 0 ? (float) ((0 - min) / (max - min)) : 0f;
        float yv = bot - (bot - top) * f, yz = bot - (bot - top) * zf;
        fill.setColor(Ui.alpha(hue, .85f));
        c.drawRect(cx - w / 2 + Ui.dp(2), Math.min(yv, yz), cx + w / 2 - Ui.dp(2), Math.max(yv, yz), fill);
        fill.setColor(0xFFEEEEF2); Ui.round(c, cx - Math.min(rc.width() * .42f, Ui.dp(20)), yv - Ui.dp(4), cx + Math.min(rc.width() * .42f, Ui.dp(20)), yv + Ui.dp(4), Ui.dp(3), fill);
        txt.setColor(Ui.TEXT); fit(txt, valueText(it), rc.width() - Ui.dp(2), 9.5f);
        Ui.center(c, valueText(it), cx, rc.top + Ui.dp(8), txt);
        txt.setColor(hue); txt.setTextSize(sizeOf(it));
        Ui.center(c, it.optString("label"), cx, rc.bottom - Ui.dp(8), txt);
    }

    // TRACE KNOB-CENTER-01 (build 40): a knob with "mid" puts that value at 12 o'clock, like a real mixer's EQ (0 dB at the top
    // even though the range is -26..+6): each half of the turn covers its own side. Position 0..1 <-> value.
    private static double knobPos(JSONObject it, double v) {
        double min = it.optDouble("min", 0), max = it.optDouble("max", 100);
        if (!it.has("mid")) return (v - min) / Math.max(1e-9, max - min);
        double mid = it.optDouble("mid", 0);
        return v <= mid ? .5 * (v - min) / Math.max(1e-9, mid - min) : .5 + .5 * (v - mid) / Math.max(1e-9, max - mid);
    }
    private static double knobVal(JSONObject it, double p) {
        double min = it.optDouble("min", 0), max = it.optDouble("max", 100);
        p = Math.max(0, Math.min(1, p));
        if (!it.has("mid")) return min + p * (max - min);
        double mid = it.optDouble("mid", 0);
        return p <= .5 ? min + (mid - min) * p / .5 : mid + (max - mid) * (p - .5) / .5;
    }

    private void drawKnob(Canvas c, JSONObject it) {
        int hue = color(it, Ui.ACID);
        double min = it.optDouble("min", 0), v = valueOf(it);
        float f = (float) knobPos(it, v);
        float r = Math.min(rc.width() * .34f, (rc.height() - Ui.dp(26)) * .5f), cx = rc.centerX(), cy = rc.top + r + Ui.dp(3);
        oval.set(cx - r, cy - r, cx + r, cy + r);
        c.drawArc(oval, 135, 270, false, ring);
        arc.setColor(hue);
        if (it.has("mid") || min < 0) {   // centred knob: the arc runs from 12 o'clock (or its zero) to the pointer, nothing at zero
            float z = (float) knobPos(it, it.has("mid") ? it.optDouble("mid", 0) : 0);
            c.drawArc(oval, 135 + 270 * Math.min(z, f), 270 * Math.abs(f - z), false, arc);
        } else c.drawArc(oval, 135, 270 * f, false, arc);
        fill.setColor(0xFF1E1E24); c.drawCircle(cx, cy, r * .72f, fill);
        double a = Math.toRadians(135 + 270 * f);
        c.drawLine(cx + (float) Math.cos(a) * r * .2f, cy + (float) Math.sin(a) * r * .2f, cx + (float) Math.cos(a) * r * .62f, cy + (float) Math.sin(a) * r * .62f, ptr);
        txt.setColor(Ui.TEXT2); txt.setTextSize(sizeOf(it));
        Ui.center(c, it.optString("label"), cx, cy + r + Ui.dp(9), txt);
        txt.setColor(hue); fit(txt, valueText(it), rc.width(), 10f);
        Ui.center(c, valueText(it), cx, cy + r + Ui.dp(20), txt);
    }

    private void drawXY(Canvas c, JSONObject it) {
        int hue = color(it, Ui.ACID);
        fill.setColor(0xFF101014); Ui.round(c, rc.left, rc.top, rc.right, rc.bottom, Ui.dp(10), fill);
        line.setColor(Ui.LINE2); Ui.round(c, rc.left, rc.top, rc.right, rc.bottom, Ui.dp(10), line);
        line.setColor(0xFF22222A);
        for (int i = 1; i < 4; i++) {
            float x = rc.left + rc.width() * i / 4f, y = rc.top + rc.height() * i / 4f;
            c.drawLine(x, rc.top + Ui.dp(6), x, rc.bottom - Ui.dp(6), line);
            c.drawLine(rc.left + Ui.dp(6), y, rc.right - Ui.dp(6), y, line);
        }
        txt.setColor(Ui.TEXT3); fit(txt, it.optString("label"), rc.width() - Ui.dp(20), 10f);
        Ui.center(c, it.optString("label"), rc.centerX(), rc.bottom - Ui.dp(14), txt);
        double[] p = liveXY.get(key(it));
        double x = p != null ? p[0] : it.optDouble("x", .5), y = p != null ? p[1] : it.optDouble("y", .5);
        float px = rc.left + rc.width() * (float) x, py = rc.top + rc.height() * (float) y;
        line.setColor(Ui.alpha(hue, .35f));
        c.drawLine(px, rc.top, px, rc.bottom, line); c.drawLine(rc.left, py, rc.right, py, line);
        fill.setColor(Ui.alpha(hue, p != null ? .95f : .55f)); c.drawCircle(px, py, Ui.dp(p != null ? 16 : 11), fill);
    }

    private void drawCells(Canvas c, JSONObject it) {
        JSONArray cells = it.optJSONArray("cells");
        if (cells == null || cells.length() == 0) return;
        int n = cells.length(), wrap = Math.max(1, it.optInt("wrap", n)), rows = (n + wrap - 1) / wrap;
        float cw = rc.width() / wrap, ch = rc.height() / rows, g = Ui.dp(1.5f);
        int hue = color(it, Ui.ACID), play = -1;
        String ph = it.optString("ph", "");
        if (!ph.isEmpty() && playhead != null) play = playhead.optInt(ph, -1);
        for (int i = 0; i < n; i++) {
            JSONObject s = cells.optJSONObject(i);
            if (s == null) continue;
            float l = rc.left + (i % wrap) * cw + g, t = rc.top + (i / wrap) * ch + g, r = l + cw - 2 * g, b = t + ch - 2 * g;
            boolean on = s.optBoolean("on"), off = s.optBoolean("off"), ghost = s.optBoolean("ghost");   // ghost: AUTO-LINE-01 suggestion
            fill.setColor(off ? 0xFF0F0F12 : ghost ? Ui.alpha(hue, .11f) : on ? Ui.alpha(hue, .30f) : 0xFF19191E);
            Ui.round(c, l, t, r, b, Ui.dp(3), fill);
            if (ghost && !off) { line.setColor(Ui.alpha(hue, .35f)); Ui.round(c, l + Ui.dp(.5f), t + Ui.dp(.5f), r - Ui.dp(.5f), b - Ui.dp(.5f), Ui.dp(3), line); }
            if (i == play) { fill.setColor(0x66FFFFFF); Ui.round(c, l, t, r, b, Ui.dp(3), fill); }
            if (s.optBoolean("cur")) { line.setColor(Ui.ACID); line.setStrokeWidth(Ui.dp(2)); Ui.round(c, l, t, r, b, Ui.dp(3), line); line.setStrokeWidth(Ui.dp(1)); }
            if (s.optBoolean("acc")) { fill.setColor(0xFFFFFFFF); c.drawCircle(r - Ui.dp(4), t + Ui.dp(4), Ui.dp(2f), fill); }
            if (s.optBoolean("sld")) { fill.setColor(0xFFB98CFF); c.drawRect(l + Ui.dp(2), b - Ui.dp(3), r - Ui.dp(2), b - Ui.dp(1), fill); }
            String tx = s.optString("text");
            if (!tx.isEmpty()) {
                txt.setColor(off ? Ui.TEXT3 : ghost ? Ui.alpha(Ui.TEXT, .5f) : on ? Ui.TEXT : s.optBoolean("dim") ? Ui.TEXT3 : Ui.TEXT2);
                fit(txt, tx, r - l - Ui.dp(2), 9f);
                Ui.center(c, tx, (l + r) / 2f, (t + b) / 2f, txt);
            }
        }
    }

    /** ACID-HELP-01: an acid line as it will sound, one step per column: a bar at each note's pitch (accents white and
     *  thicker, ties joined to the note before), slides as a ramp into the next note, rests empty, octave lines at every C,
     *  beat lines every 4 steps, the steps past the last one dimmed, the step playing lit, the write cursor outlined.
     *  pts: [[n, accent, slide, tie] | null, ...], lo / hi: the pitch range shown. Tap = that step ("tap" with {i}). */
    private static float yOf(double n, double lo, double hi, float top, float bot) { return bot - (float) ((n - lo) / Math.max(1, hi - lo)) * (bot - top); }

    private void drawLine(Canvas c, JSONObject it) {
        fill.setColor(0xFF0E0E12); Ui.round(c, rc.left, rc.top, rc.right, rc.bottom, Ui.dp(6), fill);
        JSONArray pts = it.optJSONArray("pts");
        if (pts == null || pts.length() == 0) return;
        int n = pts.length(), hue = color(it, Ui.ACID), cur = it.optInt("cur", -1), last = Math.max(1, Math.min(n, it.optInt("last", n))), play = -1;
        String ph = it.optString("ph", "");
        if (!ph.isEmpty() && playhead != null) play = playhead.optInt(ph, -1);
        double lo = it.optDouble("lo", -12), hi = it.optDouble("hi", 12);
        float top = rc.top + Ui.dp(8), bot = rc.bottom - Ui.dp(6), cw = rc.width() / n;
        line.setStrokeWidth(Ui.dp(1));
        for (int k = (int) Math.ceil(lo / 12.0) * 12; k <= hi; k += 12) { float y = yOf(k, lo, hi, top, bot); line.setColor(0x26FFFFFF); c.drawLine(rc.left + Ui.dp(2), y, rc.right - Ui.dp(2), y, line); }
        for (int i = 4; i < n; i += 4) { float x = rc.left + i * cw; line.setColor(i % 16 == 0 ? 0x40FFFFFF : 0x1CFFFFFF); c.drawLine(x, rc.top + Ui.dp(3), x, rc.bottom - Ui.dp(3), line); }
        if (play >= 0 && play < n) { fill.setColor(0x30FFFFFF); c.drawRect(rc.left + play * cw, rc.top + Ui.dp(1), rc.left + (play + 1) * cw, rc.bottom - Ui.dp(1), fill); }
        for (int i = 0; i < n; i++) {
            JSONArray q = pts.optJSONArray(i);
            if (q == null) continue;
            boolean acc = q.optInt(1) == 1, sld = q.optInt(2) == 1, tie = q.optInt(3) == 1, past = i >= last, ghost = q.optInt(4) == 1;   // ghost: AUTO-LINE-01
            float y = yOf(q.optDouble(0), lo, hi, top, bot), l = rc.left + i * cw + (tie ? -Ui.dp(1.5f) : Ui.dp(1.5f)), r = rc.left + (i + 1) * cw - Ui.dp(1.5f);
            float h = acc ? Ui.dp(3.2f) : Ui.dp(2f);
            fill.setColor(past ? Ui.alpha(hue, .22f) : ghost ? Ui.alpha(acc ? 0xFFFFFFFF : hue, .42f) : acc ? 0xFFFFFFFF : hue);
            c.drawRect(l, y - h, r, y + h, fill);
            if (sld && i + 1 < n) {
                JSONArray q2 = pts.optJSONArray(i + 1);
                if (q2 != null) {
                    float y2 = yOf(q2.optDouble(0), lo, hi, top, bot);
                    line.setColor(past || ghost ? 0x55B98CFF : 0xFFB98CFF); line.setStrokeWidth(Ui.dp(2.2f));
                    c.drawLine(r - Ui.dp(3), y, r + Ui.dp(4), y2, line); line.setStrokeWidth(Ui.dp(1));
                }
            }
        }
        if (last < n) { fill.setColor(0x990B0B0E); c.drawRect(rc.left + last * cw, rc.top + Ui.dp(1), rc.right - Ui.dp(1), rc.bottom - Ui.dp(1), fill); }
        if (cur >= 0 && cur < n) { line.setColor(Ui.ACID); line.setStrokeWidth(Ui.dp(1.5f)); c.drawRect(rc.left + cur * cw + Ui.dp(1), rc.top + Ui.dp(1), rc.left + (cur + 1) * cw - Ui.dp(1), rc.bottom - Ui.dp(1), line); line.setStrokeWidth(Ui.dp(1)); }
        String lb = it.optString("label");
        if (!lb.isEmpty()) { txt.setColor(Ui.TEXT3); txt.setTextSize(Ui.dp(8f)); c.drawText(lb, rc.left + Ui.dp(5), rc.top + Ui.dp(9), txt); }
    }

    /** a waveform: [min,max] per column, draggable marks (vocal start / chops / end), a playhead, tap to seek */
    private double[] marksOf(JSONObject it) {
        double[] live = liveMarks.get(key(it));
        if (live != null) return live;
        JSONArray m = it.optJSONArray("marks");
        double[] o = new double[m == null ? 0 : m.length()];
        for (int i = 0; i < o.length; i++) o[i] = m.optDouble(i);
        return o;
    }

    private void drawWave(Canvas c, JSONObject it) {
        int hue = color(it, Ui.ACID);
        fill.setColor(0xFF0E0E12); Ui.round(c, rc.left, rc.top, rc.right, rc.bottom, Ui.dp(8), fill);
        JSONArray pk = it.optJSONArray("peaks");
        double dur = Math.max(1e-6, it.optDouble("dur", 1));
        double[] mk = marksOf(it);
        float mid = rc.centerY(), half = rc.height() / 2f - Ui.dp(10);
        if (pk != null && pk.length() >= 2) {
            int n = pk.length() / 2;
            float cw = rc.width() / n;
            for (int i = 0; i < n; i++) {
                float x = rc.left + i * cw;
                double t = (i + .5) / n * dur;
                boolean in = mk.length < 2 || t >= mk[0] && t <= mk[mk.length - 1];
                fill.setColor(in ? Ui.alpha(hue, .9f) : Ui.alpha(hue, .28f));
                float lo = (float) pk.optDouble(2 * i), hi = (float) pk.optDouble(2 * i + 1);
                c.drawRect(x, mid - Math.max(hi, .004f) * half, x + Math.max(1, cw - .5f), mid - Math.min(lo, -.004f) * half, fill);
            }
        }
        for (int i = 0; i < mk.length; i++) {
            float x = rc.left + (float) (mk[i] / dur) * rc.width();
            boolean edge = i == 0 || i == mk.length - 1;
            fill.setColor(edge ? 0xFFFFFFFF : 0xFFFFD3E0);
            c.drawRect(x - Ui.dp(1), rc.top + Ui.dp(4), x + Ui.dp(1), rc.bottom - Ui.dp(4), fill);
            c.drawCircle(x, rc.top + Ui.dp(9), Ui.dp(7), fill);
            txt.setColor(0xFF111111); txt.setTextSize(Ui.dp(8.5f));
            Ui.center(c, edge ? (i == 0 ? "S" : "E") : String.valueOf(i), x, rc.top + Ui.dp(9), txt);
        }
        double play = it.optDouble("play", -1);
        if (play >= 0) { float x = rc.left + (float) (play / dur) * rc.width(); fill.setColor(0xFFFFFFFF); c.drawRect(x - Ui.dp(1), rc.top, x + Ui.dp(1), rc.bottom, fill); }
        String l = it.optString("label");
        if (!l.isEmpty()) { txt.setColor(Ui.TEXT3); fit(txt, l, rc.width() - Ui.dp(12), 9f); Ui.center(c, l, rc.centerX(), rc.bottom - Ui.dp(8), txt); }
    }

    // ---------------- touch ----------------
    private JSONObject hit(float x, float y) {
        if (items == null) return null;
        for (int i = items.length() - 1; i >= 0; i--) {
            JSONObject it = items.optJSONObject(i);
            if (it == null || "text".equals(it.optString("t")) || !rect(it, rc)) continue;
            if (rc.contains(x, y)) return it;
        }
        return null;
    }

    private void fire(String js) {
        if (js == null || js.isEmpty()) return;
        if (js.startsWith("@")) host.local(js.substring(1)); else host.action(js);
    }

    @Override public boolean onTouchEvent(MotionEvent e) {
        if (spec == null) return true;
        layout();
        int act = e.getActionMasked(), ai = e.getActionIndex();
        long now = e.getEventTime();
        switch (act) {
            case MotionEvent.ACTION_DOWN:
            case MotionEvent.ACTION_POINTER_DOWN: begin(e.getPointerId(ai), e.getX(ai), e.getY(ai), now); break;
            case MotionEvent.ACTION_MOVE:
                for (int p = 0; p < e.getPointerCount(); p++) { Touch t = touches.get(e.getPointerId(p)); if (t != null) move(t, e.getX(p), e.getY(p)); }
                break;
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_POINTER_UP: end(e.getPointerId(ai), e.getX(ai), e.getY(ai), now, false); break;
            case MotionEvent.ACTION_CANCEL:
                for (int i = touches.size() - 1; i >= 0; i--) end(touches.keyAt(i), 0, 0, now, true);
                break;
            default: break;
        }
        return true;
    }

    private void begin(int pointer, float x, float y, long now) {
        JSONObject it = hit(x, y);
        if (it == null) return;
        Touch t = new Touch();
        t.key = key(it); t.type = it.optString("t"); t.x0 = x; t.y0 = y; t.t0 = now;
        touches.put(pointer, t);
        if (!"btn".equals(t.type) && !"cells".equals(t.type) && !"line".equals(t.type) && getParent() != null) getParent().requestDisallowInterceptTouchEvent(true);
        switch (t.type) {
            case "btn": {
                pressed.add(t.key);
                performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
                // TRACE MS-EXCL-01: "fast" buttons (mute, solo, DRY) fire the moment the finger lands: a slide or a scroll can't eat the tap
                if (it.optBoolean("fast")) {
                    if (getParent() != null) getParent().requestDisallowInterceptTouchEvent(true);
                    t.holdDone = true;
                    fire(it.optString("tap"));
                    break;
                }
                String hold = it.optString("hold", "");
                if (!hold.isEmpty()) {
                    t.hold = () -> { t.holdDone = true; pressed.remove(t.key); performHapticFeedback(HapticFeedbackConstants.LONG_PRESS); fire(hold); invalidate(); };
                    postDelayed(t.hold, 450);
                }
                break;
            }
            case "pad": {
                String was = latched.remove(t.key);
                if (was != null) { fire(it.optString("up").replace("{pid}", was)); t.type = "none"; break; }  // a press ends a latch
                t.pid = String.valueOf(pidSeq++);
                pressed.add(t.key);
                rect(it, rc);
                float fy = Math.max(0, Math.min(1, (y - rc.top) / Math.max(1, rc.height())));
                fire(it.optString("down").replace("{pid}", t.pid).replace("{y}", String.format(Locale.US, "%.3f", fy)));
                performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
                break;
            }
            case "fader":
            case "knob": {
                Long prev = lastTap.get(t.key);
                if (prev != null && now - prev < 320) {   // double-tap: back to its default
                    lastTap.remove(t.key);
                    double def = it.optDouble("def", it.optDouble("value", 0));
                    live.put(t.key, def);
                    fire(it.optString("set").replace("{v}", num(def)));
                    fire(it.optString("done"));
                    clearLive.add(t.key);
                    t.type = "none";
                    break;
                }
                t.v0 = valueOf(it);
                break;
            }
            case "xy": {
                rect(it, rc);
                double fx = clamp01((x - rc.left) / rc.width()), fy = clamp01((y - rc.top) / rc.height());
                liveXY.put(t.key, new double[]{fx, fy});
                fire(it.optString("down").replace("{x}", num3(fx)).replace("{y}", num3(fy)));
                break;
            }
            case "wave": {   // grab the nearest mark (within 26 dp), else a tap seeks
                rect(it, rc);
                double[] mk = marksOf(it);
                double dur = Math.max(1e-6, it.optDouble("dur", 1));
                float best = Ui.dp(26);
                for (int i = 0; i < mk.length; i++) { float d = Math.abs(rc.left + (float) (mk[i] / dur) * rc.width() - x); if (d < best) { best = d; t.mark = i; } }
                if (t.mark >= 0) liveMarks.put(t.key, mk.clone());
                break;
            }
            default: break;
        }
        invalidate();
    }

    private static double clamp01(double v) { return Math.max(0, Math.min(1, v)); }
    private static String num3(double v) { return String.format(Locale.US, "%.3f", v); }

    private void move(Touch t, float x, float y) {
        if (!t.moved && Math.hypot(x - t.x0, y - t.y0) > Ui.dp(12)) {
            t.moved = true;
            if ("btn".equals(t.type) || "cells".equals(t.type) || "line".equals(t.type)) { if (t.hold != null) removeCallbacks(t.hold); pressed.remove(t.key); invalidate(); }
        }
        JSONObject it = find(t.key);
        if (it == null) return;
        if ("fader".equals(t.type) || "knob".equals(t.type)) {
            rect(it, rc);
            double min = it.optDouble("min", 0), max = it.optDouble("max", 100);
            boolean mixcell = "mixcell".equals(it.optString("style"));
            if (mixcell && !t.moved) return;
            float span = "fader".equals(t.type) && !mixcell ? Math.max(Ui.dp(60), rc.height() - Ui.dp(32)) : Ui.dp((float) it.optDouble("span", 170));   // TRACE DJM-EQ-01: a knob may set its own drag length (EQ: 110 dp, so a KILL is a short flick)
            double v = "knob".equals(t.type) && it.has("mid") ? Math.round(knobVal(it, knobPos(it, t.v0) + (t.y0 - y) / span))   // KNOB-CENTER-01: drag in turn, not in value
                    : Math.round(Math.max(min, Math.min(max, t.v0 + (t.y0 - y) / span * (max - min))));
            if (v != t.lastV) { t.lastV = v; live.put(t.key, v); fire(it.optString("set").replace("{v}", num(v))); invalidate(); }
        } else if ("wave".equals(t.type) && t.mark >= 0) {
            rect(it, rc);
            double dur = Math.max(1e-6, it.optDouble("dur", 1)), tm = clamp01((x - rc.left) / rc.width()) * dur;
            double[] mk = liveMarks.get(t.key);
            if (mk != null && t.mark < mk.length) {
                double lo = t.mark > 0 ? mk[t.mark - 1] + .02 : 0, hi = t.mark < mk.length - 1 ? mk[t.mark + 1] - .02 : dur;
                mk[t.mark] = Math.max(lo, Math.min(hi, tm));
                fire(it.optString("mark").replace("{i}", String.valueOf(t.mark)).replace("{t}", String.format(Locale.US, "%.4f", mk[t.mark])));
                invalidate();
            }
        } else if ("xy".equals(t.type)) {
            rect(it, rc);
            double fx = clamp01((x - rc.left) / rc.width()), fy = clamp01((y - rc.top) / rc.height());
            double[] p = liveXY.get(t.key);
            if (p == null || Math.abs(p[0] - fx) + Math.abs(p[1] - fy) > .004) {
                liveXY.put(t.key, new double[]{fx, fy});
                fire(it.optString("move").replace("{x}", num3(fx)).replace("{y}", num3(fy)));
                invalidate();
            }
        }
    }

    private void end(int pointer, float x, float y, long now, boolean cancel) {
        Touch t = touches.get(pointer);
        if (t == null) return;
        touches.remove(pointer);
        JSONObject it = find(t.key);
        switch (t.type) {
            case "btn":
                if (t.hold != null) removeCallbacks(t.hold);
                pressed.remove(t.key);
                if (!cancel && !t.moved && !t.holdDone && it != null) fire(it.optString("tap"));
                break;
            case "pad": {
                pressed.remove(t.key);
                String up = it != null ? it.optString("up") : null;
                boolean shortTap = now - t.t0 < 260;
                Long prev = lastTap.get(t.key);
                if (!cancel && it != null && it.optBoolean("latch") && shortTap && prev != null && now - prev < 380) {
                    lastTap.remove(t.key);
                    latched.put(t.key, t.pid);   // stays on until the next press
                } else {
                    if (shortTap) lastTap.put(t.key, now);
                    if (up != null) fire(up.replace("{pid}", t.pid));
                }
                break;
            }
            case "fader":
            case "knob":
                if (it != null) fire(it.optString("done"));
                if (!t.moved) lastTap.put(t.key, now);
                clearLive.add(t.key);
                break;
            case "xy":
                if (it != null) fire(it.optString("up"));
                clearLive.add(t.key);
                liveXY.remove(t.key);
                break;
            case "wave":
                if (t.mark >= 0) { if (it != null) fire(it.optString("done")); clearLive.add(t.key); }   // the marks stay where you left them until the next read
                else if (!cancel && !t.moved && it != null && rect(it, rc) && !it.optString("seek").isEmpty())
                    fire(it.optString("seek").replace("{t}", String.format(Locale.US, "%.3f", clamp01((t.x0 - rc.left) / rc.width()) * it.optDouble("dur", 1))));
                break;
            case "line":
                if (!cancel && !t.moved && it != null && rect(it, rc)) {
                    JSONArray pts = it.optJSONArray("pts");
                    int n = pts == null ? 0 : pts.length();
                    int i = n == 0 ? -1 : (int) ((t.x0 - rc.left) / (rc.width() / n));
                    if (i >= 0 && i < n) fire(it.optString("tap").replace("{i}", String.valueOf(i)));
                }
                break;
            case "cells":
                if (!cancel && !t.moved && it != null && rect(it, rc)) {
                    JSONArray cells = it.optJSONArray("cells");
                    int n = cells == null ? 0 : cells.length(), wrap = Math.max(1, it.optInt("wrap", Math.max(1, n))), rows = Math.max(1, (n + wrap - 1) / wrap);
                    int cx = (int) ((t.x0 - rc.left) / (rc.width() / wrap)), cy = (int) ((t.y0 - rc.top) / (rc.height() / rows));
                    int i = cy * wrap + cx;
                    if (i >= 0 && i < n) fire(it.optString("tap").replace("{i}", String.valueOf(i)));
                }
                break;
            default: break;
        }
        invalidate();
    }

    /** true while a finger is on this panel (the screen holds back re-reading it so a drag stays smooth) */
    boolean touching() { return touches.size() > 0; }
}

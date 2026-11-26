package com.snareofglory.acidx.next;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;

/** Shared look: the same colours, track hues and type as the ACID-X screens. */
final class Ui {
    private Ui() {}

    static float density = 2f;
    static void init(Context c) { density = c.getResources().getDisplayMetrics().density; }
    static float dp(float v) { return v * density; }

    static final int BG = 0xFF0B0B0D, PANEL = 0xFF141418, RAISE = 0xFF1C1C22, LINE = 0xFF2A2A32, LINE2 = 0xFF3A3A44;
    static final int TEXT = 0xFFE8E8EC, TEXT2 = 0xFFA0A0AA, TEXT3 = 0xFF6A6A74, ACID = 0xFFB8FF00, RED = 0xFFFF3B5B, YELLOW = 0xFFFFD23F;

    static final String[] TRACKS = {"bass", "acid2", "kick", "snare", "hat", "clap"};
    static String name(String t) {
        switch (t) {
            case "bass": return "303";
            case "acid2": return "TB 2";
            case "kick": return "KICK";
            case "snare": return "SNARE";
            case "hat": return "HATS";
            default: return "CLAP";
        }
    }
    static int hue(String t) {
        switch (t) {
            case "bass": return 0xFFB8FF00;
            case "acid2": return 0xFFFF4FD8;
            case "kick": return 0xFFFF7A45;
            case "snare": return 0xFF3FD0E6;
            case "hat": return 0xFFFFD166;
            default: return 0xFFD08CFF;
        }
    }
    static boolean isDrum(String t) { return !t.equals("bass") && !t.equals("acid2"); }

    /** colour c at alpha a (0..1) */
    static int alpha(int c, float a) { return (Math.round(a * 255) << 24) | (c & 0xFFFFFF); }

    static Paint fill(int c) { Paint p = new Paint(Paint.ANTI_ALIAS_FLAG); p.setColor(c); return p; }
    static Paint stroke(int c, float w) { Paint p = new Paint(Paint.ANTI_ALIAS_FLAG); p.setColor(c); p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(w); return p; }
    static Paint text(int c, float sizeDp, boolean bold) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(c);
        p.setTextSize(dp(sizeDp));
        p.setTypeface(Typeface.create(Typeface.SANS_SERIF, bold ? Typeface.BOLD : Typeface.NORMAL));
        p.setLetterSpacing(0.08f);
        return p;
    }
    static final RectF R = new RectF();
    static void round(Canvas c, float l, float t, float r, float b, float rad, Paint p) { R.set(l, t, r, b); c.drawRoundRect(R, rad, rad, p); }
    /** text centred in a box */
    static void center(Canvas c, String s, float cx, float cy, Paint p) {
        Paint.FontMetrics fm = p.getFontMetrics();
        float w = p.measureText(s);
        c.drawText(s, cx - w / 2f, cy - (fm.ascent + fm.descent) / 2f, p);
    }
}

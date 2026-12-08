package com.snareofglory.acidx.next;

import android.annotation.TargetApi;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.View;

import java.io.File;

/**
 * TRACE SPLASH-01: the opening screen of Acid Ultima X. Sixteen steps run round a ring at 140 BPM while a resonant
 * 303 line rings inside it, then the name drops in with "by Snare" and the build number. It stays at least
 * MIN_MS, leaves (280 ms fade) once the core has started, and a tap skips it. Drawn in code: no images, no theme.
 * SPLASH-02: or your own GIF / WebP / PNG / JPEG (⋮ › SPLASH › MY GIF). An animation plays through at least once
 * (replaying while the app starts), with the name under it; GIVE_UP_MS still caps it.
 */
final class SplashView extends View {
    static final String NAME = "ACID ULTIMA X";
    private static final long MIN_MS = 1900, FADE_MS = 280, GIVE_UP_MS = 12000;
    static final String CUSTOM_FILE = "splash_custom";
    private static final float STEP_MS = 60000f / 140f / 4f;                 // one 16th at 140 BPM
    private static final boolean[] ACCENT = {true, false, false, true, false, false, true, false, false, false, true, false, false, false, true, false};
    private static final int PINK = 0xFFFF4FD8;

    private final String build;
    private final long t0 = SystemClock.uptimeMillis();
    private long readyAt = -1, fadeAt = -1;
    private final Paint glow, line, dot, ring, title, outline, by, small;
    private final Path path = new Path();
    private final Drawable custom;
    private boolean customPlayed;

    SplashView(Context c, String build, File customFile) {
        super(c);
        this.build = build;
        Drawable d = customFile != null && customFile.exists() ? load(c, customFile) : null;
        custom = d;
        customPlayed = true;                                                   // nothing to wait for unless it animates
        if (d != null) {
            d.setCallback(this);
            if (Build.VERSION.SDK_INT >= 28 && startAnimated(d, this::playedOnce)) customPlayed = false;
        }
        setBackgroundColor(0xFF07070A);
        glow = Ui.stroke(Ui.alpha(Ui.ACID, .22f), Ui.dp(10));
        glow.setStrokeCap(Paint.Cap.ROUND); glow.setStrokeJoin(Paint.Join.ROUND);
        line = Ui.stroke(Ui.ACID, Ui.dp(3));
        line.setStrokeCap(Paint.Cap.ROUND); line.setStrokeJoin(Paint.Join.ROUND);
        dot = Ui.fill(Ui.ACID);
        ring = Ui.stroke(Ui.LINE2, Ui.dp(1.5f));
        title = Ui.text(Ui.ACID, 40f, true);
        title.setTextAlign(Paint.Align.CENTER);
        title.setLetterSpacing(.04f);
        outline = Ui.text(0xFFFFFFFF, 40f, true);
        outline.setTextAlign(Paint.Align.CENTER);
        outline.setLetterSpacing(.04f);
        outline.setStyle(Paint.Style.STROKE);
        outline.setStrokeJoin(Paint.Join.ROUND);
        by = Ui.text(PINK, 16f, true);
        by.setTextAlign(Paint.Align.CENTER);
        small = Ui.text(Ui.TEXT3, 11f, true);
        small.setTextAlign(Paint.Align.CENTER);
    }

    /** your picture as a drawable (animated when it is a GIF or animated WebP), or null when it can't be read */
    static Drawable load(Context c, File f) {
        try {
            if (Build.VERSION.SDK_INT >= 28) return decode28(f);
            android.graphics.Bitmap b = android.graphics.BitmapFactory.decodeFile(f.getAbsolutePath());
            return b == null ? null : new android.graphics.drawable.BitmapDrawable(c.getResources(), b);
        } catch (Throwable e) { return null; }
    }
    @TargetApi(28) private static Drawable decode28(File f) throws java.io.IOException {
        return android.graphics.ImageDecoder.decodeDrawable(android.graphics.ImageDecoder.createSource(f));
    }
    /** plays an animated picture once, replays it until the splash leaves; false when the picture is still */
    @TargetApi(28) private static boolean startAnimated(Drawable d, Runnable ended) {
        if (!(d instanceof android.graphics.drawable.AnimatedImageDrawable)) return false;
        android.graphics.drawable.AnimatedImageDrawable a = (android.graphics.drawable.AnimatedImageDrawable) d;
        a.setRepeatCount(0);
        a.registerAnimationCallback(new android.graphics.drawable.Animatable2.AnimationCallback() {
            @Override public void onAnimationEnd(Drawable drawable) { ended.run(); a.start(); }
        });
        a.start();
        return true;
    }
    private void playedOnce() { customPlayed = true; invalidate(); }
    @Override protected boolean verifyDrawable(Drawable who) { return super.verifyDrawable(who) || who == custom; }

    /** the core is up: the splash may leave once it has shown for MIN_MS */
    void ready() { if (readyAt < 0) readyAt = SystemClock.uptimeMillis(); invalidate(); }

    /** leave now (tap or Back) */
    void skip() { if (fadeAt < 0) { fadeAt = SystemClock.uptimeMillis(); invalidate(); } }
    boolean showing() { return getVisibility() == VISIBLE; }

    @Override public boolean onTouchEvent(MotionEvent e) {
        if (e.getActionMasked() == MotionEvent.ACTION_UP) skip();
        return true;   // nothing underneath gets touches while the splash shows
    }

    private static float clamp(float v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    private static float easeOut(float v) { v = clamp(v); return 1 - (1 - v) * (1 - v) * (1 - v); }

    @Override protected void onDraw(Canvas c) {
        long now = SystemClock.uptimeMillis();
        float ms = now - t0;
        if (fadeAt < 0 && ((readyAt >= 0 && ms >= MIN_MS && customPlayed) || ms >= GIVE_UP_MS)) fadeAt = now;
        float out = fadeAt < 0 ? 1 : 1 - clamp((now - fadeAt) / (float) FADE_MS);
        if (out <= 0) { setVisibility(GONE); return; }
        setAlpha(out);

        float w = getWidth(), h = getHeight(), u = Ui.dp(1), cx = w / 2f;
        float R = Math.min(w * .34f, h * .2f), cy = h * .4f;
        if (custom != null) { drawCustom(c, ms, w, h, u, cx); postInvalidateOnAnimation(); return; }

        // the ring and its sixteen steps: each lights when the running step first reaches it, the current one is big
        ring.setAlpha((int) (255 * easeOut(ms / 300f)));
        c.drawCircle(cx, cy, R, ring);
        int step = (int) (ms / STEP_MS);
        for (int i = 0; i < 16; i++) {
            double a = Math.toRadians(-90 + i * 22.5);
            float x = cx + (float) Math.cos(a) * R, y = cy + (float) Math.sin(a) * R;
            float since = ms - i * STEP_MS;                                  // first lap lights them one by one
            if (since < 0) continue;
            boolean cur = step % 16 == i;
            float pop = easeOut(since / 120f), r = (cur ? 9.5f : 6f) * u * pop;
            int col = ACCENT[i] ? PINK : Ui.ACID;
            if (cur) { dot.setColor(Ui.alpha(col, .25f)); c.drawCircle(x, y, r * 2.1f, dot); }
            dot.setColor(cur ? col : Ui.alpha(col, .55f));
            c.drawCircle(x, y, r, dot);
        }

        // the 303 line: a saw whose every tooth rings off the filter's resonance; the cutoff sweeps up and down
        float grow = easeOut(ms / 650f), span = R * 1.36f, amp = R * .34f * grow;
        float sweep = .5f + .5f * (float) Math.sin(ms / 380.0);
        float ringHz = 3f + 4f * sweep, damp = 4.5f - 2f * sweep;
        int n = 280, shown = Math.max(2, (int) (n * clamp(ms / 420f)));
        path.reset();
        for (int k = 0; k < shown; k++) {
            float t = k / (float) (n - 1), x = cx - span / 2f + span * t;
            float ph = (t * 3.5f + ms / 640f) % 1f;                          // position inside the current tooth
            float saw = 1f - 2f * ph;
            float res = (float) (Math.exp(-ph * damp) * Math.sin(ph * ringHz * Math.PI * 2)) * (.55f + .45f * sweep);
            float env = (float) Math.sin(Math.PI * t);                       // the line tapers to the ring at both ends
            float y = cy - (saw * .55f + res * .75f) * amp * env;
            if (k == 0) path.moveTo(x, y); else path.lineTo(x, y);
        }
        c.drawPath(path, glow);
        c.drawPath(path, line);

        drawName(c, ms, w, h, u, cx, cy + R + 64 * u, 450);
        postInvalidateOnAnimation();
    }

    /** your picture, as big as fits above the name */
    private void drawCustom(Canvas c, float ms, float w, float h, float u, float cx) {
        float l = w * .06f, r = w * .94f, t = h * .07f, b = h * .7f;
        float iw = custom.getIntrinsicWidth(), ih = custom.getIntrinsicHeight();
        if (iw <= 0 || ih <= 0) { iw = r - l; ih = b - t; }
        float k = Math.min((r - l) / iw, (b - t) / ih), dw = iw * k, dh = ih * k, top = t + (b - t - dh) / 2f;
        custom.setBounds((int) (cx - dw / 2f), (int) top, (int) (cx + dw / 2f), (int) (top + dh));
        custom.draw(c);
        drawName(c, ms, w, h, u, cx, top + dh + 56 * u, 250);
    }

    /** the name, puffy with a white outline, as big as fits; then "by Snare" and the build */
    private void drawName(Canvas c, float ms, float w, float h, float u, float cx, float y, float at) {
        float ta = clamp((ms - at) / 320f);
        if (ta > 0) {
            title.setTextSize(40 * u);
            float fit = Math.min(1f, w * .86f / Math.max(1f, title.measureText(NAME)));
            float size = 40 * u * fit, ty = Math.min(y, h - 96 * u) + (1 - easeOut(ta)) * 18 * u;
            title.setTextSize(size);
            outline.setTextSize(size);
            outline.setStrokeWidth(8 * u * fit);
            outline.setAlpha((int) (255 * ta));
            title.setAlpha((int) (255 * ta));
            c.drawText(NAME, cx, ty, outline);
            c.drawText(NAME, cx, ty, title);
            float ba = clamp((ms - at - 370) / 300f);
            if (ba > 0) {
                by.setAlpha((int) (255 * ba));
                c.drawText("by Snare \u2661", cx, ty + 34 * u, by);
                small.setAlpha((int) (255 * ba));
                c.drawText(build, cx, h - 34 * u, small);
            }
        }
    }
}

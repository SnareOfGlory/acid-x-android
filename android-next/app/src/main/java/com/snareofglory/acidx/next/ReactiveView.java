package com.snareofglory.acidx.next;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Shader;
import android.view.MotionEvent;
import android.view.View;

/**
 * MF-uX ambient lighting over the performance surface. No input, layout or state
 * changes; gradients are created only on size changes. The original UI is intact.
 * SRC https://developer.android.com/develop/ui/views/layout/custom-views/optimizing-view
 * SRC https://developer.android.com/reference/android/animation/ValueAnimator#areAnimatorsEnabled()
 */
final class ReactiveView extends View {
    private final ReactiveEnvelope envelope = new ReactiveEnvelope();
    private final ReactiveFrameBudget budget = new ReactiveFrameBudget();
    private final Paint wash = new Paint(), left = new Paint(), right = new Paint(), top = new Paint(), bottom = new Paint();
    private int mode = ReactiveEnvelope.SUBTLE;
    private int aWash, aSide, aTop, aBottom;
    private float sideWidth, endHeight;
    private boolean nativeEnabled, systemEnabled = true;
    private long pollAt, drawAt, systemCheckAt;

    ReactiveView(Context context) {
        super(context);
        setClickable(false);
        setFocusable(false);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        wash.setColor(Ui.ACID);
    }

    void setMode(int value) {
        mode = Math.max(ReactiveEnvelope.OFF, Math.min(ReactiveEnvelope.REACTIVE, value));
        if (mode == ReactiveEnvelope.OFF) suspend();
    }

    // TRACE: called from the existing Choreographer callback, not a second loop.
    void frame(long frameTime, boolean allowed) {
        if (!allowed || mode == ReactiveEnvelope.OFF) { suspend(); return; }
        if (systemCheckAt == 0 || frameTime >= systemCheckAt) {
            systemEnabled = ValueAnimator.areAnimatorsEnabled();
            systemCheckAt = frameTime + 500_000_000L;
        }
        if (!systemEnabled) { stopMeter(); budget.clear(); return; }
        int level = budget.update(frameTime);
        if (level == ReactiveFrameBudget.SUSPENDED) { stopMeter(); return; }
        if (!nativeEnabled) {
            Core.setVisualMeterEnabled(true);
            nativeEnabled = true;
            pollAt = drawAt = 0;
        }
        boolean reduced = level == ReactiveFrameBudget.REDUCED;
        if (frameTime >= pollAt) {
            long telemetry = Core.visualMeter();
            if (budget.observeXruns((int) (telemetry >>> 32), frameTime)) {
                stopMeter();
                return;
            }
            envelope.accept((int) telemetry, frameTime);
            pollAt = frameTime + (reduced ? 66_666_666L : ReactiveEnvelope.POLL_NS);
        }
        envelope.advance(frameTime);
        if (frameTime < drawAt) return;
        drawAt = frameTime + (reduced ? 66_666_666L : 16_000_000L);
        apply(envelope.wash(mode), envelope.side(mode, reduced), envelope.top(mode, reduced), envelope.bottom(mode, reduced));
    }

    void suspend() {
        stopMeter();
        budget.clear();
        systemCheckAt = 0;
    }

    private void stopMeter() {
        if (nativeEnabled) {
            Core.setVisualMeterEnabled(false);
            nativeEnabled = false;
        }
        envelope.clear();
        pollAt = drawAt = 0;
        apply(0, 0, 0, 0);
    }

    private void apply(int w, int s, int t, int b) {
        if (w == aWash && s == aSide && t == aTop && b == aBottom) return;
        aWash = w; aSide = s; aTop = t; aBottom = b;
        wash.setAlpha(w); left.setAlpha(s); right.setAlpha(s); top.setAlpha(t); bottom.setAlpha(b);
        invalidate();
    }

    @Override protected void onSizeChanged(int w, int h, int oldw, int oldh) {
        super.onSizeChanged(w, h, oldw, oldh);
        if (w <= 0 || h <= 0) return;
        sideWidth = Math.min(Ui.dp(42), w * .18f);
        endHeight = Math.min(Ui.dp(86), h * .20f);
        int acid = Ui.ACID, violet = Ui.hue("acid2");
        left.setShader(gradient(0, 0, sideWidth, 0, acid));
        right.setShader(gradient(w, 0, w - sideWidth, 0, acid));
        top.setShader(gradient(0, 0, 0, endHeight, acid));
        bottom.setShader(gradient(0, h, 0, h - endHeight, violet));
    }

    private static LinearGradient gradient(float x, float y, float x2, float y2, int color) {
        return new LinearGradient(x, y, x2, y2, color, color & 0x00FFFFFF, Shader.TileMode.CLAMP);
    }

    @Override protected void onDraw(Canvas c) {
        // IMPL: at most five bounded rectangles. No allocation, layer, bitmap,
        // shader compilation, layout traversal or animation object per frame.
        int w = getWidth(), h = getHeight();
        if (aWash != 0) c.drawRect(0, 0, w, h, wash);
        if (aSide != 0) {
            c.drawRect(0, 0, sideWidth, h, left);
            c.drawRect(w - sideWidth, 0, w, h, right);
        }
        if (aTop != 0) c.drawRect(0, 0, w, endHeight, top);
        if (aBottom != 0) c.drawRect(0, h - endHeight, w, h, bottom);
    }

    @Override public boolean onTouchEvent(MotionEvent event) { return false; }
    @Override protected void onDetachedFromWindow() { suspend(); super.onDetachedFromWindow(); }
}

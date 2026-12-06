package com.snareofglory.acidx.next;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.view.MotionEvent;
import android.view.View;

/**
 * MF-uX spectrum background: colored bars beneath the native performance UI.
 * SRC https://developer.android.com/develop/ui/views/layout/custom-views/optimizing-view
 * No animation-driven layout, object allocation or foreground tint.
 */
final class ReactiveView extends View {
    private static final int[] COLORS = {0xFF572B24, 0xFF503717, 0xFF40451A, 0xFF304824, 0xFF1C4740,
            0xFF1C4054, 0xFF2D3759, 0xFF43325B, 0xFF54305B, 0xFF572B40};
    private final ReactiveEnvelope envelope = new ReactiveEnvelope();
    private final ReactiveFrameBudget budget = new ReactiveFrameBudget();
    private final Paint fill = new Paint();
    private final int[] heights = new int[ReactiveEnvelope.BANDS];
    private int mode = ReactiveEnvelope.SUBTLE, panelTop = -1, surfaceBottom = -1;
    private boolean nativeEnabled, systemEnabled = true;
    private long pollAt, drawAt, systemCheckAt;

    ReactiveView(Context context) {
        super(context);
        setClickable(false);
        setFocusable(false);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    void setMode(int value) {
        mode = Math.max(ReactiveEnvelope.OFF, Math.min(ReactiveEnvelope.REACTIVE, value));
        if (mode == ReactiveEnvelope.OFF) suspend();
    }

    // Actual child bounds, relative to the performance surface. Even OFF retains
    // the exact original background colors. Menus and sheets remain opaque.
    void setSurfaceBounds(int top, int bottom) {
        if (top == panelTop && bottom == surfaceBottom) return;
        panelTop = top; surfaceBottom = bottom;
        invalidate();
    }

    // TRACE: existing frame callback; spectrum FFT is on the UI polling thread.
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
            if (budget.observeXruns(Core.visualXRuns(), frameTime)) { stopMeter(); return; }
            envelope.accept(Core.visualMeter(), frameTime);
            pollAt = frameTime + (reduced ? 66_666_666L : ReactiveEnvelope.POLL_NS);
        }
        envelope.advance(frameTime);
        if (frameTime < drawAt) return;
        drawAt = frameTime + (reduced ? 66_666_666L : 16_000_000L);
        updateHeights();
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
        updateHeights();
    }

    private int bottom() { return surfaceBottom > 0 ? Math.min(surfaceBottom, getHeight()) : getHeight(); }
    private void updateHeights() {
        boolean changed = false;
        for (int i = 0; i < heights.length; i++) {
            int h = Math.round(bottom() * envelope.height(i, mode));
            if (h != heights[i]) { heights[i] = h; changed = true; }
        }
        if (changed) invalidate();
    }

    @Override protected void onDraw(Canvas c) {
        // IMPL: background and ten bounded rectangles. Foreground widgets remain
        // above this view; no wash, additive overlay, gradients or text animation.
        c.drawColor(Ui.BG);
        int w = getWidth(), bottom = bottom();
        if (panelTop >= 0 && panelTop < bottom) {
            fill.setColor(Ui.PANEL);
            c.drawRect(0, panelTop, w, bottom, fill);
        }
        float cell = w / (float) heights.length, inset = cell * .16f;
        for (int i = 0; i < heights.length; i++) {
            if (heights[i] < 1) continue;
            fill.setColor(COLORS[i]);
            c.drawRect(i * cell + inset, Math.max(0, bottom - heights[i]), (i + 1) * cell - inset, bottom, fill);
        }
    }

    @Override public boolean onTouchEvent(MotionEvent event) { return false; }
    @Override protected void onDetachedFromWindow() { suspend(); super.onDetachedFromWindow(); }
}

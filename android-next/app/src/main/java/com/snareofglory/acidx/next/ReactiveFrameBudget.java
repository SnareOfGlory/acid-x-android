package com.snareofglory.acidx.next;

/** TRACE MF-uX/P1: conservative backoff driven by the existing UI frame cadence. */
final class ReactiveFrameBudget {
    static final int NORMAL = 0, REDUCED = 1, SUSPENDED = 2;
    private long lastFrame, reduceUntil, suspendUntil;
    private int pressure, lastXruns = -1;

    void clear() { lastFrame = reduceUntil = suspendUntil = 0; pressure = 0; lastXruns = -1; }

    // The app already reads Oboe's counter on its control thread. No additional
    // audio-stream queries or timers are needed. A reset/unsupported counter
    // establishes a new baseline rather than triggering an artificial xrun.
    boolean observeXruns(int count, long frame) {
        boolean increased = count >= 0 && lastXruns >= 0 && count > lastXruns;
        lastXruns = count;
        if (increased) suspendUntil = Math.max(suspendUntil, frame + 3_000_000_000L);
        return increased;
    }

    int update(long frame) {
        if (lastFrame != 0) {
            long gap = frame - lastFrame;
            // 30 Hz displays are not treated as overloaded. Repeated gaps over
            // 40 ms reduce redraws; very long/repeated gaps suspend the effect.
            if (gap > 80_000_000L) pressure = Math.min(18, pressure + 4);
            else if (gap > 40_000_000L) pressure = Math.min(18, pressure + 2);
            else pressure = Math.max(0, pressure - 1);
            if (pressure >= 6) reduceUntil = frame + 2_000_000_000L;
            if (pressure >= 12) suspendUntil = frame + 3_000_000_000L;
        }
        lastFrame = frame;
        if (frame < suspendUntil) return SUSPENDED;
        if (frame < reduceUntil) return REDUCED;
        return NORMAL;
    }
}

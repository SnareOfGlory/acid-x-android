package com.snareofglory.acidx.next;

final class ReactiveEnvelopeTest {
    private static void require(boolean good, String name) {
        if (!good) throw new AssertionError(name);
        System.out.println("PASS: " + name);
    }
    private static long packet(int seq, int band, int v) { return ((long) seq << 50) | ((long) v << (5 * band)); }

    public static void main(String[] args) {
        ReactiveEnvelope e = new ReactiveEnvelope();
        long now = 1_000_000_000L;
        e.accept(packet(8191, 9, 31), now);
        e.advance(now);
        e.advance(now += 16_000_000L);
        require(e.height(9, ReactiveEnvelope.REACTIVE) > 0 && e.height(9, ReactiveEnvelope.REACTIVE) < .25f, "smooth bounded attack and upper-bit decoding");
        require(e.height(0, ReactiveEnvelope.REACTIVE) == 0, "bands remain independent");
        for (int i = 0; i < 180; i++) {
            e.accept(packet(i + 1, 9, 31), now);
            e.advance(now += 16_000_000L);
        }
        require(e.height(9, ReactiveEnvelope.REACTIVE) > .70f && e.height(9, ReactiveEnvelope.REACTIVE) <= .72f, "reactive bar height capped");
        require(e.height(9, ReactiveEnvelope.SUBTLE) <= .36f && e.height(9, ReactiveEnvelope.OFF) == 0, "SUBTLE and OFF bound heights");
        long stale = packet(181, 9, 31);
        e.accept(stale, now);
        for (int i = 0; i < 240; i++) { e.accept(stale, now); e.advance(now += 16_000_000L); }
        require(e.height(9, ReactiveEnvelope.REACTIVE) == 0, "stale packet fades to zero");
        e.clear();
        for (int i = 0; i < ReactiveEnvelope.BANDS; i++) require(e.height(i, ReactiveEnvelope.REACTIVE) == 0, "lifecycle clears band");
        ReactiveFrameBudget b = new ReactiveFrameBudget();
        int level = b.update(now);
        for (int i = 0; i < 90; i++) level = b.update(now += 33_333_333L);
        require(level == ReactiveFrameBudget.NORMAL, "30 Hz display is not resource pressure");
        for (int i = 0; i < 3; i++) level = b.update(now += 50_000_000L);
        require(level == ReactiveFrameBudget.REDUCED, "repeated delayed frames reduce visual cadence");
        for (int i = 0; i < 3; i++) level = b.update(now += 90_000_000L);
        require(level == ReactiveFrameBudget.SUSPENDED, "severe frame delays suspend visual work");
        for (int i = 0; i < 240; i++) level = b.update(now += 16_000_000L);
        require(level == ReactiveFrameBudget.NORMAL, "automatic recovery after sustained good cadence");
        b.clear();
        require(b.update(now += 1_000_000_000L) == ReactiveFrameBudget.NORMAL, "background time does not count toward pressure");
        require(!b.observeXruns(-1, now) && !b.observeXruns(7, now), "unknown xrun counter establishes baseline");
        require(!b.observeXruns(7, now) && b.observeXruns(8, now), "new audio underrun triggers immediate backoff");
        require(b.update(now += 16_000_000L) == ReactiveFrameBudget.SUSPENDED, "audio underrun suspends visualization");
        require(!b.observeXruns(0, now), "stream counter reset is not treated as an underrun");
    }
}

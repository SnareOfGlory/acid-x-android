package com.snareofglory.acidx.next;

final class ReactiveEnvelopeTest {
    private static void require(boolean good, String name) {
        if (!good) throw new AssertionError(name);
        System.out.println("PASS: " + name);
    }
    private static int packet(int seq, int p, int b, int d) { return (seq << 24) | (d << 16) | (b << 8) | p; }

    public static void main(String[] args) {
        ReactiveEnvelope e = new ReactiveEnvelope();
        long now = 1_000_000_000L;
        e.accept(packet(128, 255, 255, 255), now);
        e.advance(now);
        e.advance(now += 16_000_000L);
        require(e.pulse > 0 && e.pulse < .4f && e.pulse > e.body && e.body > e.density, "different attack envelopes and signed packet decoding");
        for (int i = 0; i < 180; i++) {
            e.accept(packet(i % 255 + 1, 255, 255, 255), now);
            e.advance(now += 16_000_000L);
        }
        require(e.density > .99f && e.body > .99f && e.pulse > .99f, "all three envelopes converge");
        require(e.wash(ReactiveEnvelope.REACTIVE) <= 8 && e.side(ReactiveEnvelope.REACTIVE, false) <= 60 && e.top(ReactiveEnvelope.REACTIVE, false) <= 60, "bounded wash and edge luminance");
        require(e.side(ReactiveEnvelope.SUBTLE, false) < e.side(ReactiveEnvelope.REACTIVE, false) && e.side(ReactiveEnvelope.OFF, false) == 0, "OFF, SUBTLE and REACTIVE scale correctly");
        require(e.top(ReactiveEnvelope.REACTIVE, true) < e.top(ReactiveEnvelope.REACTIVE, false), "reduced mode removes fast transient illumination");
        int stale = packet(180, 255, 255, 255);
        e.accept(stale, now);
        for (int i = 0; i < 240; i++) { e.accept(stale, now); e.advance(now += 16_000_000L); }
        require(e.wash(ReactiveEnvelope.REACTIVE) == 0 && e.side(ReactiveEnvelope.REACTIVE, false) == 0, "unchanged packet expires and fades to zero");
        e.clear();
        require(e.pulse == 0 && e.body == 0 && e.density == 0, "lifecycle reset clears envelopes");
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

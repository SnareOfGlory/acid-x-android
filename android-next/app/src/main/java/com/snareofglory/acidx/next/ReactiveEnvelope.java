package com.snareofglory.acidx.next;

/** TRACE MF-uX/P1.1: presentation-only smoothing of ten actual frequency bands. */
final class ReactiveEnvelope {
    static final int OFF = 0, SUBTLE = 1, REACTIVE = 2, BANDS = 10;
    static final long POLL_NS = 33_333_333L, STALE_NS = 250_000_000L;
    private long lastPacket, lastSample, lastFrame;
    private final float[] target = new float[BANDS], value = new float[BANDS];

    void clear() {
        lastPacket = lastSample = lastFrame = 0;
        for (int i = 0; i < BANDS; i++) target[i] = value[i] = 0f;
    }

    void accept(long packet, long now) {
        if (packet == 0 || packet == lastPacket) return;
        lastPacket = packet;
        lastSample = now;
        for (int i = 0; i < BANDS; i++) target[i] = ((packet >>> (5 * i)) & 31L) / 31f;
    }

    void advance(long now) {
        if (lastFrame == 0) lastFrame = now;
        float dt = Math.max(0f, Math.min(.100f, (now - lastFrame) * 1e-9f));
        lastFrame = now;
        boolean stale = lastSample == 0 || now - lastSample > STALE_NS;
        for (int i = 0; i < BANDS; i++) {
            if (stale) target[i] = 0f;
            float tau = target[i] > value[i] ? .045f : .180f;
            value[i] += (target[i] - value[i]) * dt / (dt + tau);
            if (value[i] < .002f && target[i] == 0f) value[i] = 0f;
        }
    }

    float height(int band, int mode) {
        return value[band] * (mode == REACTIVE ? .72f : mode == SUBTLE ? .36f : 0f);
    }
}

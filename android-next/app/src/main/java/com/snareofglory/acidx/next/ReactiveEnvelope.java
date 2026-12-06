package com.snareofglory.acidx.next;

/** TRACE MF-uX/P1: portable presentation envelopes; no Android or engine dependencies. */
final class ReactiveEnvelope {
    static final int OFF = 0, SUBTLE = 1, REACTIVE = 2;
    static final long POLL_NS = 33_333_333L, STALE_NS = 250_000_000L;
    private int lastPacket;
    private long lastSample, lastFrame;
    private float targetPulse, targetBody, targetDensity;
    float pulse, body, density;

    void clear() {
        lastPacket = 0;
        lastSample = lastFrame = 0;
        targetPulse = targetBody = targetDensity = pulse = body = density = 0f;
    }

    void accept(int packet, long now) {
        if (packet == 0 || packet == lastPacket) return;
        lastPacket = packet;
        lastSample = now;
        targetPulse = (packet & 255) / 255f;
        targetBody = ((packet >>> 8) & 255) / 255f;
        targetDensity = ((packet >>> 16) & 255) / 255f;
    }

    void advance(long now) {
        if (lastFrame == 0) lastFrame = now;
        float dt = Math.max(0f, Math.min(.100f, (now - lastFrame) * 1e-9f));
        lastFrame = now;
        if (lastSample == 0 || now - lastSample > STALE_NS)
            targetPulse = targetBody = targetDensity = 0f;
        // Limit luminance attack; no strobe or abrupt white flashes.
        pulse = ease(pulse, targetPulse, dt, .060f, .160f);
        body = ease(body, targetBody, dt, .120f, .230f);
        density = ease(density, targetDensity, dt, .220f, .450f);
    }

    private static float ease(float from, float to, float dt, float attack, float release) {
        float tau = to > from ? attack : release;
        float v = from + (to - from) * dt / (dt + tau);
        return v < .001f && to == 0f ? 0f : v;
    }

    // Opacities are bounded independently of signal magnitude. Transients only
    // modulate edge lighting, never the entire display. Slow wash <= 3% alpha.
    int wash(int mode) { return alpha(mode, 8f * density); }
    int side(int mode, boolean reduced) { return alpha(mode, 15f * body + 23f * density + (reduced ? 0f : 19f * pulse)); }
    int top(int mode, boolean reduced) { return alpha(mode, 9f * body + 19f * density + (reduced ? 0f : 30f * pulse)); }
    int bottom(int mode, boolean reduced) { return alpha(mode, 12f * body + 26f * density + (reduced ? 0f : 12f * pulse)); }
    private static int alpha(int mode, float v) {
        return Math.round(Math.max(0f, Math.min(60f, v)) * (mode == REACTIVE ? 1f : mode == SUBTLE ? .58f : 0f));
    }
}

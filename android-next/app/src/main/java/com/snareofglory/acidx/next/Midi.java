package com.snareofglory.acidx.next;

import android.content.Context;
import android.content.pm.PackageManager;
import android.media.midi.MidiDevice;
import android.media.midi.MidiDeviceInfo;
import android.media.midi.MidiManager;
import android.media.midi.MidiOutputPort;
import android.media.midi.MidiReceiver;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * USB MIDI controllers (MPC Key 37, minilogue xd, any class-compliant keyboard) for ACID-X N.
 * The core's navigator.requestMIDIAccess comes from web/midi_android.js and is fed from here: every input port of
 * every connected device is opened, its bytes are split into whole MIDI messages, and each message goes to the core
 * as window.__acidMidi.rx(portId, bytes). Active sensing and aftertouch are dropped here.
 * TRACE MPC-KEY37-01: MIDI clock (an MPC Key 37 with Sync on) is followed here instead of being dropped: its 24 ticks per
 * quarter note become one message per beat, __acidMidi.beat(portId, beat, periodMs, ageMs), with the beat number since
 * the MPC started (song position included) and how long ago that beat's tick arrived, so the core can lock its grid to
 * the MPC. While the MPC is stopped, __acidMidi.tempo(portId, periodMs) four times a second. One clock source at a time.
 */
final class Midi {
    private static final String TAG = "ACIDX-MIDI";
    private final Context ctx;
        private Handler io;
    private MidiManager mm;
    private final Map<Integer, MidiDevice> devices = new LinkedHashMap<>();
    private final Map<String, JSONObject> ports = new LinkedHashMap<>();
    private boolean started;
    private static volatile String clockOwner;     // the port whose clock is followed
    private static volatile long clockOwnerAt;

    Midi(Context ctx) { this.ctx = ctx; }

    boolean available() {
        return ctx.getPackageManager().hasSystemFeature(PackageManager.FEATURE_MIDI);
    }

    /** Opens every device (first call only); the list is pushed to the core whenever it changes. */
    synchronized void start() {
        if (started) return;
        started = true;
        if (!available()) return;
        mm = (MidiManager) ctx.getSystemService(Context.MIDI_SERVICE);
        if (mm == null) return;
        HandlerThread t = new HandlerThread("acidx-midi");
        t.start();
        io = new Handler(t.getLooper());
        mm.registerDeviceCallback(new MidiManager.DeviceCallback() {
            @Override public void onDeviceAdded(MidiDeviceInfo info) { open(info); }
            @Override public void onDeviceRemoved(MidiDeviceInfo info) { removed(info); }
        }, io);
        for (MidiDeviceInfo info : mm.getDevices()) open(info);
    }

    private static String nameOf(MidiDeviceInfo info) {
        Bundle p = info.getProperties();
        String product = p.getString(MidiDeviceInfo.PROPERTY_PRODUCT);
        String name = p.getString(MidiDeviceInfo.PROPERTY_NAME);
        String n = product != null && !product.isEmpty() ? product : name;
        return n == null || n.isEmpty() ? "MIDI controller" : n;
    }

    private void open(MidiDeviceInfo info) {
        if (info.getOutputPortCount() == 0) return;  // nothing comes out of it
        mm.openDevice(info, device -> {
            if (device == null) { Log.w(TAG, "could not open " + nameOf(info)); return; }
            synchronized (Midi.this) {
                devices.put(info.getId(), device);
                String base = nameOf(info);
                String maker = info.getProperties().getString(MidiDeviceInfo.PROPERTY_MANUFACTURER);
                int outs = 0;
                for (MidiDeviceInfo.PortInfo pi : info.getPorts()) if (pi.getType() == MidiDeviceInfo.PortInfo.TYPE_OUTPUT) outs++;
                for (MidiDeviceInfo.PortInfo pi : info.getPorts()) {
                    if (pi.getType() != MidiDeviceInfo.PortInfo.TYPE_OUTPUT) continue;
                    MidiOutputPort op = device.openOutputPort(pi.getPortNumber());
                    if (op == null) continue;
                    String id = info.getId() + ":" + pi.getPortNumber();
                    String pn = pi.getName();
                    String name = outs > 1 && pn != null && !pn.isEmpty() ? base + " " + pn : base;
                    op.connect(new Parser(id));
                    try {
                        JSONObject o = new JSONObject();
                        o.put("id", id); o.put("name", name); o.put("manufacturer", maker == null ? "" : maker);
                        ports.put(id, o);
                    } catch (Exception ignored) {}
                    Log.i(TAG, "input " + id + " " + name);
                }
            }
            pushDevices();
        }, io);
    }

    private void removed(MidiDeviceInfo info) {
        synchronized (this) {
            MidiDevice d = devices.remove(info.getId());
            if (d != null) try { d.close(); } catch (Exception ignored) {}
            ports.keySet().removeIf(k -> k.startsWith(info.getId() + ":"));
        }
        pushDevices();
    }

    private synchronized String portsJson() {
        JSONArray a = new JSONArray();
        for (JSONObject o : ports.values()) a.put(o);
        return a.toString();
    }

    private void pushDevices() {
        String json = portsJson();
        Core.midiDevices(json);
        Core.post("window.__acidMidi&&window.__acidMidi.devices(" + JSONObject.quote(json) + ")");
    }

    private void deliver(String id, int[] msg, int n) {
        StringBuilder sb = new StringBuilder(64);
        sb.append("window.__acidMidi&&window.__acidMidi.rx(").append(JSONObject.quote(id)).append(",[");
        for (int i = 0; i < n; i++) { if (i > 0) sb.append(','); sb.append(msg[i]); }
        sb.append("])");
        Core.post(sb.toString());
    }

    private static String fmt(double v) { return String.format(java.util.Locale.US, "%.3f", v); }

    /** Splits the byte stream into whole messages (running status, real-time bytes in between, SysEx skipped). */
    private final class Parser extends MidiReceiver {
        private final String id;
        private final int[] msg = new int[3];
        private int status, need, have;
        private boolean sysex;
        // clock: the last 97 tick times (4 beats), the tick count since START (or since the song position on CONTINUE)
        private final long[] ticks = new long[97];
        private int nTicks, head, spp;
        private long tickCount = -1, lastTempoPost;
        private boolean running;

        Parser(String id) { this.id = id; }

        private void clock(long ts) {
            if (ts <= 0) ts = System.nanoTime();
            if (clockOwner != null && !clockOwner.equals(id) && ts - clockOwnerAt < 1_000_000_000L) return;
            clockOwner = id; clockOwnerAt = ts;
            int prev = (head - 1 + ticks.length) % ticks.length;
            if (nTicks > 0 && ts - ticks[prev] > 250_000_000L) nTicks = 0;   // a gap: the tempo starts over
            ticks[head] = ts; head = (head + 1) % ticks.length; if (nTicks < ticks.length) nTicks++;
            if (running) tickCount++;
            boolean beat = running && tickCount >= 0 && tickCount % 24 == 0;
            long now = System.nanoTime();
            if (!beat && (running || now - lastTempoPost < 250_000_000L)) return;
            if (nTicks < 13) return;
            int oldest = (head - nTicks + ticks.length) % ticks.length;
            double periodMs = (ts - ticks[oldest]) / 1e6 / (nTicks - 1) * 24.0;
            if (periodMs < 150 || periodMs > 2000) return;   // 30-400 BPM
            lastTempoPost = now;
            if (beat) Core.post("window.__acidMidi&&window.__acidMidi.beat(" + JSONObject.quote(id) + "," + (tickCount / 24) + ","
                    + fmt(periodMs) + "," + fmt((now - ts) / 1e6) + ")");
            else Core.post("window.__acidMidi&&window.__acidMidi.tempo(" + JSONObject.quote(id) + "," + fmt(periodMs) + ")");
        }

        @Override
        public void onSend(byte[] data, int offset, int count, long timestamp) {
            for (int i = offset; i < offset + count; i++) {
                int b = data[i] & 0xFF;
                if (b >= 0xF8) {  // real-time: may arrive anywhere; clock (F8) is followed here, active sensing (FE) dropped
                    if (b == 0xF8) { clock(timestamp); continue; }
                    if (b == 0xFA) { running = true; tickCount = -1; }
                    else if (b == 0xFB) { running = true; tickCount = spp * 6L - 1; }
                    else if (b == 0xFC) running = false;
                    if (b == 0xFA || b == 0xFB || b == 0xFC || b == 0xFF) deliver(id, new int[]{b}, 1);
                    continue;
                }
                if (b == 0xF0) { sysex = true; status = 0; continue; }
                if (b == 0xF7) { sysex = false; continue; }
                if (sysex) continue;
                if (b >= 0x80) {
                    status = b; have = 0;
                    int hi = b & 0xF0;
                    if (b >= 0xF0) need = (b == 0xF2) ? 2 : (b == 0xF1 || b == 0xF3) ? 1 : 0;
                    else need = (hi == 0xC0 || hi == 0xD0) ? 1 : 2;
                    msg[0] = b;
                    if (need == 0) { deliver(id, msg, 1); if (b >= 0xF0) status = 0; }
                    continue;
                }
                if (status == 0) continue;  // data byte without a status: ignore
                msg[1 + have] = b; have++;
                if (have == need) {
                    int hi = status & 0xF0;
                    if (status == 0xF2) spp = msg[1] | (msg[2] << 7);   // song position, in 16ths: CONTINUE starts from it
                    if (hi != 0xA0 && hi != 0xD0) deliver(id, msg, 1 + need);   // aftertouch (pads, keys) never reaches the core
                    have = 0;
                    if (status >= 0xF0) status = 0;  // system common has no running status
                }
            }
        }
    }
}

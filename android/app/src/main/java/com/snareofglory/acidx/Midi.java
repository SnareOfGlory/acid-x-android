package com.snareofglory.acidx;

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
import android.os.Looper;
import android.util.Log;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * USB MIDI controllers (MPC Key 37, minilogue xd, any class-compliant keyboard) for the page.
 * The WebView has no Web MIDI, so the page's navigator.requestMIDIAccess is provided by web/midi_android.js and fed
 * from here: every input port of every connected device is opened, its bytes are split into whole MIDI messages,
 * and each message goes to window.__acidMidi.rx(portId, bytes). Clock and active-sensing bytes are dropped here.
 */
final class Midi {
    private static final String TAG = "ACIDX-MIDI";
    private final Context ctx;
    private final WebView web;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private Handler io;
    private MidiManager mm;
    private final Map<Integer, MidiDevice> devices = new LinkedHashMap<>();
    private final Map<String, JSONObject> ports = new LinkedHashMap<>();
    private boolean started;

    Midi(Context ctx, WebView web) { this.ctx = ctx; this.web = web; }

    boolean available() {
        return ctx.getPackageManager().hasSystemFeature(PackageManager.FEATURE_MIDI);
    }

    /** Opens every device (first call only) and returns the input ports as JSON. */
    synchronized String list() {
        if (!started) start();
        return portsJson();
    }

    private void start() {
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
        ui.post(() -> web.evaluateJavascript("window.__acidMidi&&window.__acidMidi.devices(" + JSONObject.quote(json) + ")", null));
    }

    private void deliver(String id, int[] msg, int n) {
        StringBuilder sb = new StringBuilder(64);
        sb.append("window.__acidMidi&&window.__acidMidi.rx(").append(JSONObject.quote(id)).append(",[");
        for (int i = 0; i < n; i++) { if (i > 0) sb.append(','); sb.append(msg[i]); }
        sb.append("])");
        String js = sb.toString();
        ui.post(() -> web.evaluateJavascript(js, null));
    }

    /** Splits the byte stream into whole messages (running status, real-time bytes in between, SysEx skipped). */
    private final class Parser extends MidiReceiver {
        private final String id;
        private final int[] msg = new int[3];
        private int status, need, have;
        private boolean sysex;

        Parser(String id) { this.id = id; }

        @Override
        public void onSend(byte[] data, int offset, int count, long timestamp) {
            for (int i = offset; i < offset + count; i++) {
                int b = data[i] & 0xFF;
                if (b >= 0xF8) {  // real-time: may arrive anywhere; clock (F8) and active sensing (FE) are dropped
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
                    deliver(id, msg, 1 + need);
                    have = 0;
                    if (status >= 0xF0) status = 0;  // system common has no running status
                }
            }
        }
    }
}

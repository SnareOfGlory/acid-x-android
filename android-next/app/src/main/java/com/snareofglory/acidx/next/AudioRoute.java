package com.snareofglory.acidx.next;

import android.content.Context;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

/**
 * TRACE AUDIO-ROUTE-01: where the sound goes. The sound follows the gear: an MPC that offers USB audio (Key 37 G2,
 * standalone) first, then any other USB audio device (a USB-C headphone adapter, an interface), then a wired output;
 * with none of those Android decides (phone speaker, or Bluetooth when it is connected). Re-checked whenever a device
 * is plugged in or out. The choice is told to the core as window.__acidAudio for the MPC setup screen.
 */
final class AudioRoute {
    private final AudioManager am;
    private final Handler main = new Handler(Looper.getMainLooper());
    private int routed = -1;
    String name = "PHONE";
    boolean mpc, usb, bluetooth;   // TRACE BT-LATENCY-01: Android plays over Bluetooth when no USB or wired output is there

    AudioRoute(Context c) { am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE); }

    private final AudioDeviceCallback cb = new AudioDeviceCallback() {
        @Override public void onAudioDevicesAdded(AudioDeviceInfo[] added) { pick(); }
        @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] removed) { pick(); }
    };

    void start() { if (am != null) { am.registerAudioDeviceCallback(cb, main); pick(); } }
    void stop() { if (am != null) am.unregisterAudioDeviceCallback(cb); }

    private static boolean isUsb(int t) { return t == AudioDeviceInfo.TYPE_USB_DEVICE || t == AudioDeviceInfo.TYPE_USB_HEADSET; }
    private static boolean isWired(int t) {
        return t == AudioDeviceInfo.TYPE_WIRED_HEADSET || t == AudioDeviceInfo.TYPE_WIRED_HEADPHONES || t == AudioDeviceInfo.TYPE_LINE_ANALOG
                || t == AudioDeviceInfo.TYPE_LINE_DIGITAL || t == AudioDeviceInfo.TYPE_AUX_LINE;
    }

    /** picks the output and tells the engine and the core; safe to call again at any time */
    void pick() {
        if (am == null) return;
        AudioDeviceInfo best = null;
        int rank = 0;
        boolean bt = false;
        for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
            int t = d.getType(), r = 0;
            String n = String.valueOf(d.getProductName()).toLowerCase();
            if (isUsb(t)) r = n.contains("mpc") ? 3 : 2;
            else if (isWired(t)) r = 1;
            if (t == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || t == 26 /* TYPE_BLE_HEADSET */ || t == 27 /* TYPE_BLE_SPEAKER */) bt = true;
            if (r > rank) { rank = r; best = d; }
        }
        int id = best == null ? 0 : best.getId();
        mpc = rank == 3;
        usb = rank >= 2;
        bluetooth = rank == 0 && bt;
        name = best != null ? String.valueOf(best.getProductName()).trim() : bt ? "BLUETOOTH" : "PHONE SPEAKER";
        if (name.isEmpty()) name = usb ? "USB AUDIO" : "WIRED OUTPUT";
        if (id != routed) { routed = id; Core.setOutputDevice(id); }
        tellCore();
    }

    void tellCore() {
        try {
            JSONObject j = new JSONObject();
            j.put("name", name); j.put("mpc", mpc); j.put("usb", usb); j.put("wired", routed > 0 && !usb); j.put("bluetooth", bluetooth);
            Core.post("window.__acidAudio=" + j + ";NATIVE.__dirty&&NATIVE.__dirty('audio');NATIVE.audioRoute&&NATIVE.audioRoute()");
        } catch (Exception ignored) {}
    }
}

package com.snareofglory.acidx;

/** The native engine (C++ on Oboe). Called from the page's bridge thread and from the activity. */
public final class NativeAudio {
    static { System.loadLibrary("acidx"); }

    private NativeAudio() {}

    public static native String open(String opts);
    public static native String cmd(String batchJson);
    public static native String info();
    public static native void resume();
    public static native void suspend();
    public static native void setForeground(boolean fg);
    public static native String analyser(int id, int kind);
    public static native String recWav(int id);
}

package com.snareofglory.acidx.next;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.view.MotionEvent;
import android.view.View;

import java.util.ArrayList;
import java.util.List;

/** Rows of labelled buttons for the menu (title on the left, buttons filling the row). */
final class MenuButtons extends View {
    static final class Btn {
        String label; final Runnable run; boolean active; int color;   // label changes for a tap-again confirm (CLEAR ALL)
        Btn(String label, int color, Runnable run) { this.label = label; this.color = color; this.run = run; }
    }
    static final class Row {
        final String title; final List<Btn> btns = new ArrayList<>();
        Row(String title) { this.title = title; }
        Row add(Btn b) { btns.add(b); return this; }
    }

    final List<Row> rows = new ArrayList<>();
    private final Paint fill = Ui.fill(0), line = Ui.stroke(Ui.LINE2, Ui.dp(1)), title = Ui.text(Ui.TEXT2, 10f, true), btn = Ui.text(Ui.TEXT, 12f, true);

    MenuButtons(Context c) { super(c); }

    float rowH() { return Ui.dp(52); }
    private float titleW() { return Ui.dp(92); }

    @Override protected void onMeasure(int w, int h) { setMeasuredDimension(MeasureSpec.getSize(w), (int) (rowH() * rows.size() + Ui.dp(6))); }

    @Override protected void onDraw(Canvas c) {
        for (int r = 0; r < rows.size(); r++) {
            Row row = rows.get(r);
            float t = r * rowH() + Ui.dp(6), b = t + rowH() - Ui.dp(8);
            c.drawText(row.title, Ui.dp(12), (t + b) / 2f + Ui.dp(4), title);
            int n = row.btns.size();
            float x0 = titleW(), w = (getWidth() - x0 - Ui.dp(8)) / Math.max(1, n);
            for (int i = 0; i < n; i++) {
                Btn bt = row.btns.get(i);
                float l = x0 + i * w, rr = l + w - Ui.dp(6);
                fill.setColor(bt.active ? bt.color : Ui.RAISE);
                Ui.round(c, l, t, rr, b, Ui.dp(10), fill);
                if (!bt.active) Ui.round(c, l, t, rr, b, Ui.dp(10), line);
                btn.setColor(bt.active ? 0xFF101010 : bt.color);
                Ui.center(c, bt.label, (l + rr) / 2f, (t + b) / 2f, btn);
            }
        }
    }

    @Override public boolean onTouchEvent(MotionEvent e) {
        if (e.getActionMasked() != MotionEvent.ACTION_UP) return true;
        int r = (int) ((e.getY() - Ui.dp(6)) / rowH());
        if (r < 0 || r >= rows.size()) return true;
        Row row = rows.get(r);
        float x0 = titleW(), w = (getWidth() - x0 - Ui.dp(8)) / Math.max(1, row.btns.size());
        int i = (int) ((e.getX() - x0) / w);
        if (e.getX() >= x0 && i >= 0 && i < row.btns.size()) row.btns.get(i).run.run();
        return true;
    }
}

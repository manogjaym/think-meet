package com.woongjin.thinkmeet;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.view.MotionEvent;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Separate test APK/UID. Uses only Android SDK classes in its standalone process. */
public final class RemoteAssistanceTouchActivity extends Activity {
    private int touches;
    private int drags;
    private int moves;
    private float startX;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setBackgroundColor(Color.WHITE);

        TextView title = new TextView(this);
        title.setText("다른 앱 위 안내 표시 검증");
        title.setTextSize(20f);
        title.setTextColor(Color.BLACK);
        layout.addView(title);

        final Button button = new Button(this);
        button.setText("터치 확인 0");
        button.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View view) {
                touches++;
                button.setText("터치 확인 " + touches);
            }
        });
        layout.addView(button);

        // Counts horizontal drags (remote control replay): down, at least 5 moves and more than 200px to the right.
        final TextView dragged = new TextView(this);
        dragged.setText("드래그 0");
        dragged.setTextColor(Color.BLACK);
        layout.addView(dragged);
        View pad = new View(this) {
            @Override
            public boolean onTouchEvent(MotionEvent event) {
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN: moves = 0; startX = event.getX(); return true;
                    case MotionEvent.ACTION_MOVE: moves++; return true;
                    case MotionEvent.ACTION_UP:
                        if (moves >= 5 && event.getX() - startX > 200) { drags++; dragged.setText("드래그 " + drags + " 이동 " + moves); }
                        return true;
                    default: return true;
                }
            }
        };
        pad.setContentDescription("드래그 영역");
        pad.setBackgroundColor(Color.rgb(230, 236, 245));
        layout.addView(pad, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 500));
        setContentView(layout);
    }
}

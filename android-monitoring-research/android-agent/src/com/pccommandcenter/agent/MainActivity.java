package com.pccommandcenter.agent;

import android.Manifest;
import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

public class MainActivity extends Activity {
    private TextView statusBadge;
    private TextView detailText;
    private Button toggleBtn;
    private Button syncNowBtn;

    private final BroadcastReceiver statusReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            refreshUi();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.parseColor("#F4F6F9"));

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(20);
        root.setPadding(pad, dp(28), pad, pad);
        scroll.addView(root);

        TextView title = new TextView(this);
        title.setText("PC Command Center");
        title.setTextSize(22);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setTextColor(Color.parseColor("#0F172A"));
        root.addView(title);

        TextView sub = new TextView(this);
        sub.setText("Android Telemetry Agent (" + BuildConfig.VERSION + ")");
        sub.setTextSize(13);
        sub.setTextColor(Color.parseColor("#64748B"));
        sub.setPadding(0, dp(2), 0, dp(16));
        root.addView(sub);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setBackgroundColor(Color.WHITE);
        card.setPadding(dp(16), dp(16), dp(16), dp(16));
        LinearLayout.LayoutParams cardLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        cardLp.bottomMargin = dp(16);
        root.addView(card, cardLp);

        statusBadge = new TextView(this);
        statusBadge.setTextSize(15);
        statusBadge.setTypeface(Typeface.DEFAULT_BOLD);
        statusBadge.setPadding(0, 0, 0, dp(8));
        card.addView(statusBadge);

        detailText = new TextView(this);
        detailText.setTextSize(13);
        detailText.setTextColor(Color.parseColor("#334155"));
        detailText.setLineSpacing(dp(3), 1f);
        card.addView(detailText);

        toggleBtn = new Button(this);
        toggleBtn.setAllCaps(false);
        toggleBtn.setTextSize(15);
        toggleBtn.setTextColor(Color.WHITE);
        LinearLayout.LayoutParams btnLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, dp(48));
        btnLp.bottomMargin = dp(10);
        root.addView(toggleBtn, btnLp);

        syncNowBtn = new Button(this);
        syncNowBtn.setAllCaps(false);
        syncNowBtn.setText("Sync Now");
        syncNowBtn.setTextSize(14);
        syncNowBtn.setBackgroundColor(Color.parseColor("#E2E8F0"));
        syncNowBtn.setTextColor(Color.parseColor("#0F172A"));
        LinearLayout.LayoutParams syncLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, dp(44));
        root.addView(syncNowBtn, syncLp);

        TextView note = new TextView(this);
        note.setText("When started, a persistent notification stays visible while telemetry (battery, RAM, storage, IP, installed apps) syncs to your dashboard. Tap Stop Monitoring anytime to pause.");
        note.setTextSize(12);
        note.setTextColor(Color.parseColor("#64748B"));
        note.setGravity(Gravity.START);
        note.setPadding(0, dp(16), 0, 0);
        root.addView(note);

        setContentView(scroll);

        toggleBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (MonitorService.isRunning) {
                    stopService(new Intent(MainActivity.this, MonitorService.class));
                } else {
                    ensureNotificationPermissionAndStart();
                }
                refreshUi();
            }
        });

        syncNowBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (!MonitorService.isRunning) {
                    ensureNotificationPermissionAndStart();
                } else {
                    Intent i = new Intent(MainActivity.this, MonitorService.class);
                    i.setAction(MonitorService.ACTION_SYNC_NOW);
                    startService(i);
                }
            }
        });

        refreshUi();
    }

    private void ensureNotificationPermissionAndStart() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 101);
                return;
            }
        }
        startMonitorService();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == 101) {
            startMonitorService();
        }
    }

    private void startMonitorService() {
        Intent i = new Intent(this, MonitorService.class);
        if (Build.VERSION.SDK_INT >= 26) {
            startForegroundService(i);
        } else {
            startService(i);
        }
        refreshUi();
    }

    @Override
    protected void onResume() {
        super.onResume();
        IntentFilter f = new IntentFilter(MonitorService.ACTION_STATUS_CHANGED);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(statusReceiver, f, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(statusReceiver, f);
        }
        refreshUi();
    }

    @Override
    protected void onPause() {
        super.onPause();
        try { unregisterReceiver(statusReceiver); } catch (Exception ignored) {}
    }

    private void refreshUi() {
        boolean running = MonitorService.isRunning;
        if (running) {
            statusBadge.setText(MonitorService.lastSynced ? "● Online & Syncing" : "● Running (Connecting...)");
            statusBadge.setTextColor(Color.parseColor(MonitorService.lastSynced ? "#16A34A" : "#D97706"));
            toggleBtn.setText("Stop Monitoring");
            toggleBtn.setBackgroundColor(Color.parseColor("#DC2626"));
        } else {
            statusBadge.setText("○ Stopped");
            statusBadge.setTextColor(Color.parseColor("#64748B"));
            toggleBtn.setText("Start Monitoring");
            toggleBtn.setBackgroundColor(Color.parseColor("#0284C7"));
        }

        String deviceName = (Build.MANUFACTURER + " " + Build.MODEL).trim();
        String err = MonitorService.lastError;
        StringBuilder sb = new StringBuilder();
        sb.append("Device: ").append(deviceName).append("\n");
        sb.append("OS: Android ").append(Build.VERSION.RELEASE).append(" (API ").append(Build.VERSION.SDK_INT).append(")\n");
        sb.append("Server: ").append(BuildConfig.SERVER_URL).append("\n");
        sb.append("Last Sync: ").append(MonitorService.lastSyncTimeText);
        if (err != null && !err.isEmpty()) {
            sb.append("\nLast Error: ").append(err);
        }
        detailText.setText(sb.toString());
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}

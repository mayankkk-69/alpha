package com.pccommandcenter.agent;

import android.app.ActivityManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Environment;
import android.os.IBinder;
import android.os.StatFs;
import android.os.SystemClock;
import android.provider.Settings;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.Collections;
import java.util.Date;
import java.util.Enumeration;
import java.util.List;
import java.util.Locale;

public class MonitorService extends Service {
    public static final String ACTION_STATUS_CHANGED = "com.pccommandcenter.agent.STATUS_CHANGED";
    public static final String ACTION_SYNC_NOW = "com.pccommandcenter.agent.SYNC_NOW";
    public static final String ACTION_STOP = "com.pccommandcenter.agent.STOP";

    private static final String CHANNEL_ID = "pc_hub_monitor";
    private static final int NOTIF_ID = 1001;

    public static volatile boolean isRunning = false;
    public static volatile boolean lastSynced = false;
    public static volatile String lastError = "";
    public static volatile String lastSyncTimeText = "Never";

    private volatile boolean stopFlag = false;
    private Thread workerThread;
    private String deviceKey;

    @Override
    public void onCreate() {
        super.onCreate();
        deviceKey = computeDeviceKey();
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }

        startForeground(NOTIF_ID, buildNotification("Syncing device telemetry..."));
        isRunning = true;
        broadcastStatus();

        if (workerThread == null || !workerThread.isAlive()) {
            stopFlag = false;
            workerThread = new Thread(new Runnable() {
                @Override
                public void run() {
                    syncLoop();
                }
            }, "PcHubSyncThread");
            workerThread.start();
        } else if (intent != null && ACTION_SYNC_NOW.equals(intent.getAction())) {
            workerThread.interrupt();
        }

        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        stopFlag = true;
        isRunning = false;
        lastSynced = false;
        if (workerThread != null) {
            workerThread.interrupt();
        }
        broadcastStatus();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void syncLoop() {
        while (!stopFlag) {
            boolean active = false;
            try {
                active = performSync();
                lastSynced = true;
                lastError = "";
                lastSyncTimeText = new SimpleDateFormat("HH:mm:ss", Locale.US).format(new Date());
            } catch (Exception ex) {
                lastSynced = false;
                lastError = ex.getMessage() != null ? ex.getMessage() : ex.getClass().getSimpleName();
            }
            broadcastStatus();

            int sleepSec = active ? 3 : 10;
            for (int i = 0; i < sleepSec && !stopFlag; i++) {
                try { Thread.sleep(1000); } catch (InterruptedException ie) { break; }
            }
        }
    }

    private boolean performSync() throws Exception {
        JSONObject telemetry = new JSONObject();
        telemetry.put("system", buildSystemSummary());
        telemetry.put("disks", buildDisks());
        telemetry.put("apps", new JSONArray());
        telemetry.put("processes", new JSONArray());
        telemetry.put("ports", new JSONArray());
        telemetry.put("hardware", buildHardware());
        telemetry.put("updateStatus", buildUpdateStatus());

        JSONObject body = new JSONObject();
        body.put("deviceKey", deviceKey);
        body.put("hostname", getDeviceName());
        body.put("port", 0);
        body.put("version", BuildConfig.VERSION);
        body.put("osInfo", "Android " + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ")");
        body.put("ips", buildLocalIps());
        body.put("telemetry", telemetry);

        JSONObject resp = postJson(BuildConfig.SERVER_URL + "?action=sync", body);
        JSONArray cmds = resp.optJSONArray("commands");
        if (cmds != null) {
            for (int i = 0; i < cmds.length(); i++) {
                JSONObject c = cmds.optJSONObject(i);
                if (c != null) handleCommand(c);
            }
        }
        return resp.optBoolean("active", false);
    }

    private void handleCommand(JSONObject cmd) {
        int id = cmd.optInt("id", 0);
        String name = cmd.optString("command", "");
        JSONObject payload = cmd.optJSONObject("payload");
        if (payload == null) payload = new JSONObject();
        if (id <= 0 || name.isEmpty()) return;

        try {
            String resultJson;
            if ("installed-apps".equals(name)) {
                resultJson = buildInstalledApps().toString();
            } else if ("files".equals(name)) {
                resultJson = listFiles(payload.optString("path", "")).toString();
            } else if ("check-update".equals(name)) {
                JSONObject r = new JSONObject();
                r.put("updated", false);
                r.put("status", "up-to-date");
                r.put("version", BuildConfig.VERSION);
                resultJson = r.toString();
            } else {
                JSONObject err = new JSONObject();
                err.put("error", "Command '" + name + "' is not supported on Android");
                postRaw(BuildConfig.SERVER_URL + "?action=result&id=" + id + "&status=error", err.toString());
                return;
            }
            postRaw(BuildConfig.SERVER_URL + "?action=result&id=" + id + "&status=done", resultJson);
        } catch (Exception ex) {
            try {
                JSONObject err = new JSONObject();
                err.put("error", ex.getMessage() != null ? ex.getMessage() : "Command failed");
                postRaw(BuildConfig.SERVER_URL + "?action=result&id=" + id + "&status=error", err.toString());
            } catch (Exception ignored) {}
        }
    }

    private JSONObject buildSystemSummary() throws Exception {
        ActivityManager am = (ActivityManager) getSystemService(ACTIVITY_SERVICE);
        ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
        long totalMem = 0, freeMem = 0, usedMem = 0;
        int memPct = 0;
        if (am != null) {
            am.getMemoryInfo(mi);
            totalMem = mi.totalMem;
            freeMem = mi.availMem;
            usedMem = Math.max(0, totalMem - freeMem);
            if (totalMem > 0) memPct = (int) Math.round((usedMem * 100.0) / totalMem);
        }

        String arch = (Build.SUPPORTED_ABIS != null && Build.SUPPORTED_ABIS.length > 0) ? Build.SUPPORTED_ABIS[0] : "arm64";

        JSONObject sys = new JSONObject();
        sys.put("hostname", getDeviceName());
        sys.put("platform", "android");
        sys.put("release", "Android " + Build.VERSION.RELEASE);
        sys.put("arch", arch);
        sys.put("uptimeSec", SystemClock.elapsedRealtime() / 1000L);
        sys.put("homeDir", Environment.getExternalStorageDirectory().getAbsolutePath());
        sys.put("cpuModel", Build.HARDWARE + " (" + Build.BOARD + ")");
        sys.put("cpuCores", Runtime.getRuntime().availableProcessors());
        sys.put("cpuUsagePercent", 0);
        sys.put("totalMem", totalMem);
        sys.put("freeMem", freeMem);
        sys.put("usedMem", usedMem);
        sys.put("memUsagePercent", memPct);
        sys.put("ips", buildLocalIps());
        sys.put("timestamp", System.currentTimeMillis());
        return sys;
    }

    private JSONArray buildDisks() throws Exception {
        JSONArray arr = new JSONArray();
        File dataDir = Environment.getDataDirectory();
        StatFs sf = new StatFs(dataDir.getPath());
        long total = sf.getTotalBytes();
        long free = sf.getAvailableBytes();
        long used = Math.max(0, total - free);
        int pct = total > 0 ? (int) Math.round((used * 100.0) / total) : 0;

        JSONObject d = new JSONObject();
        d.put("mount", "/data (Internal)");
        d.put("used", used);
        d.put("free", free);
        d.put("total", total);
        d.put("percent", pct);
        arr.put(d);
        return arr;
    }

    private JSONObject buildHardware() throws Exception {
        Intent batIntent = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        JSONObject bat = null;
        if (batIntent != null) {
            int level = batIntent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
            int scale = batIntent.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
            int status = batIntent.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
            int pct = (level >= 0 && scale > 0) ? Math.round((level * 100f) / scale) : 0;
            boolean charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL;
            bat = new JSONObject();
            bat.put("percent", pct);
            bat.put("charging", charging);
            bat.put("statusCode", status);
            bat.put("estMinutes", JSONObject.NULL);
        }

        JSONObject dev = new JSONObject();
        dev.put("manufacturer", Build.MANUFACTURER);
        dev.put("model", Build.MODEL);

        JSONObject hw = new JSONObject();
        hw.put("battery", bat != null ? bat : JSONObject.NULL);
        hw.put("gpus", new JSONArray());
        hw.put("device", dev);
        return hw;
    }

    private JSONObject buildUpdateStatus() throws Exception {
        JSONObject u = new JSONObject();
        u.put("version", BuildConfig.VERSION);
        u.put("currentSha256", "");
        u.put("updateUrl", "");
        u.put("autoUpdateEnabled", false);
        u.put("intervalSec", 60);
        u.put("lastCheckAt", JSONObject.NULL);
        u.put("lastStatus", "android-apk");
        u.put("lastError", "");
        u.put("remoteManifest", JSONObject.NULL);
        return u;
    }

    private JSONArray buildLocalIps() throws Exception {
        JSONArray arr = new JSONArray();
        Enumeration<NetworkInterface> nis = NetworkInterface.getNetworkInterfaces();
        if (nis == null) return arr;
        while (nis.hasMoreElements()) {
            NetworkInterface ni = nis.nextElement();
            if (!ni.isUp() || ni.isLoopback()) continue;
            Enumeration<InetAddress> addrs = ni.getInetAddresses();
            while (addrs.hasMoreElements()) {
                InetAddress a = addrs.nextElement();
                if (a instanceof Inet4Address && !a.isLoopbackAddress()) {
                    JSONObject o = new JSONObject();
                    o.put("interface", ni.getName());
                    o.put("address", a.getHostAddress());
                    arr.put(o);
                }
            }
        }
        return arr;
    }

    private JSONArray buildInstalledApps() throws Exception {
        JSONArray arr = new JSONArray();
        PackageManager pm = getPackageManager();
        Intent mainIntent = new Intent(Intent.ACTION_MAIN, null);
        mainIntent.addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> list = pm.queryIntentActivities(mainIntent, 0);
        if (list == null) return arr;
        Collections.sort(list, new ResolveInfo.DisplayNameComparator(pm));
        for (ResolveInfo ri : list) {
            JSONObject o = new JSONObject();
            o.put("name", ri.loadLabel(pm).toString());
            o.put("appId", ri.activityInfo.packageName);
            arr.put(o);
        }
        return arr;
    }

    private JSONObject listFiles(String targetPath) throws Exception {
        File dir = (targetPath == null || targetPath.trim().isEmpty())
            ? Environment.getExternalStorageDirectory()
            : new File(targetPath);
        JSONArray items = new JSONArray();
        File[] children = dir.listFiles();
        if (children != null) {
            int count = 0;
            for (File f : children) {
                if (count >= 300) break;
                JSONObject o = new JSONObject();
                String name = f.getName();
                boolean isDir = f.isDirectory();
                int dot = !isDir ? name.lastIndexOf('.') : -1;
                o.put("name", name);
                o.put("path", f.getAbsolutePath());
                o.put("isDir", isDir);
                o.put("ext", dot >= 0 ? name.substring(dot).toLowerCase(Locale.US) : "");
                o.put("size", isDir ? 0 : f.length());
                o.put("mtime", f.lastModified());
                items.put(o);
                count++;
            }
        }
        JSONObject res = new JSONObject();
        res.put("current", dir.getAbsolutePath());
        res.put("parent", dir.getParent() != null ? dir.getParent() : dir.getAbsolutePath());
        res.put("items", items);
        return res;
    }

    private JSONObject postJson(String urlStr, JSONObject body) throws Exception {
        String resp = postRaw(urlStr, body.toString());
        return resp.isEmpty() ? new JSONObject() : new JSONObject(resp);
    }

    private String postRaw(String urlStr, String jsonBody) throws Exception {
        URL url = new URL(urlStr);
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod("POST");
        conn.setConnectTimeout(8000);
        conn.setReadTimeout(10000);
        conn.setDoOutput(true);
        conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
        conn.setRequestProperty("X-API-Token", BuildConfig.API_TOKEN);

        byte[] bytes = jsonBody.getBytes(StandardCharsets.UTF_8);
        conn.setFixedLengthStreamingMode(bytes.length);
        try (OutputStream os = conn.getOutputStream()) {
            os.write(bytes);
        }

        int code = conn.getResponseCode();
        InputStream is = (code >= 200 && code < 300) ? conn.getInputStream() : conn.getErrorStream();
        StringBuilder sb = new StringBuilder();
        if (is != null) {
            try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
            }
        }
        conn.disconnect();
        if (code < 200 || code >= 300) {
            throw new Exception("HTTP " + code + ": " + sb.toString());
        }
        return sb.toString();
    }

    private String getDeviceName() {
        String m = Build.MANUFACTURER != null ? Build.MANUFACTURER.trim() : "";
        String model = Build.MODEL != null ? Build.MODEL.trim() : "Android";
        if (model.toLowerCase(Locale.US).startsWith(m.toLowerCase(Locale.US))) {
            return model;
        }
        return (m + " " + model).trim();
    }

    private String computeDeviceKey() {
        String aid = Settings.Secure.getString(getContentResolver(), Settings.Secure.ANDROID_ID);
        String seed = (aid != null ? aid : "android") + "|" + getDeviceName();
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(seed.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 12; i++) {
                sb.append(String.format(Locale.US, "%02x", hash[i]));
            }
            return sb.toString();
        } catch (Exception e) {
            return "android-" + Math.abs(seed.hashCode());
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID, "PC Command Center Telemetry", NotificationManager.IMPORTANCE_LOW);
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    private Notification buildNotification(String text) {
        Intent openIntent = new Intent(this, MainActivity.class);
        PendingIntent openPi = PendingIntent.getActivity(
            this, 0, openIntent, PendingIntent.FLAG_IMMUTABLE);

        Intent stopIntent = new Intent(this, MonitorService.class);
        stopIntent.setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(
            this, 1, stopIntent, PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder b = (Build.VERSION.SDK_INT >= 26)
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);

        return b.setContentTitle("PC Command Center Active")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setOngoing(true)
            .setContentIntent(openPi)
            .addAction(new Notification.Action.Builder(null, "Stop", stopPi).build())
            .build();
    }

    private void broadcastStatus() {
        Intent i = new Intent(ACTION_STATUS_CHANGED);
        i.setPackage(getPackageName());
        sendBroadcast(i);
    }
}

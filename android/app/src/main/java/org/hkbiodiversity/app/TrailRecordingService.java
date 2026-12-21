package org.hkbiodiversity.app;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;

import org.json.JSONObject;

import java.util.Locale;

/**
 * 戶外行山 / 跑步級背景定位 Foreground Service。
 * 採用 Google Play Services FusedLocationProviderClient (HIGH_ACCURACY) + PARTIAL_WAKE_LOCK + 常駐通知，
 * 確保螢幕關閉或 App 切換至背景時仍持續穩定記錄步行路線。
 */
public class TrailRecordingService extends Service {

    public static final String ACTION_START = "org.hkbiodiversity.app.action.TRAIL_START";
    public static final String ACTION_PAUSE = "org.hkbiodiversity.app.action.TRAIL_PAUSE";
    public static final String ACTION_RESUME = "org.hkbiodiversity.app.action.TRAIL_RESUME";
    public static final String ACTION_STOP = "org.hkbiodiversity.app.action.TRAIL_STOP";

    public static final String EXTRA_SESSION_ID = "sessionId";
    public static final String EXTRA_NAME = "name";

    private static final String CHANNEL_ID = "hkbc_trail_recording";
    private static final int NOTIFICATION_ID = 4201;
    private static final long MAX_WAKE_LOCK_MS = 12L * 60L * 60L * 1000L; // 最長 12 小時防呆
    private static final long TICK_INTERVAL_MS = 3000L;
    private static final long HEARTBEAT_GAP_MS = 30_000L; // Smart Recording：靜止時每 30 秒補記 1 筆心跳點

    public interface RecordingListener {
        void onPointRecorded(JSONObject point, JSONObject status);
        void onStatusChanged(JSONObject status);
    }

    private static volatile RecordingListener listener;

    public static void setListener(@Nullable RecordingListener newListener) {
        listener = newListener;
    }

    private TrailRecordingStore store;
    private FusedLocationProviderClient fusedLocationClient;
    private LocationCallback locationCallback;
    private PowerManager.WakeLock wakeLock;
    private Handler tickHandler;
    private boolean isLocationActive = false;

    private final Runnable notificationTickRunnable = new Runnable() {
        @Override
        public void run() {
            String state = store.getState();
            if ("recording".equals(state)) {
                long now = System.currentTimeMillis();
                // 即使使用者站在原地不動、GPS 晶片暫停回呼，也定時寫入停留點反映真實時間進程
                JSONObject heartbeat = store.appendStationaryHeartbeat(now, HEARTBEAT_GAP_MS);
                if (heartbeat != null) {
                    RecordingListener current = listener;
                    if (current != null) {
                        current.onPointRecorded(heartbeat, store.buildStatusSnapshot(now));
                    }
                }
                updateNotification();
                tickHandler.postDelayed(this, TICK_INTERVAL_MS);
            }
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        store = new TrailRecordingStore(this);
        fusedLocationClient = LocationServices.getFusedLocationProviderClient(this);
        tickHandler = new Handler(Looper.getMainLooper());
        createNotificationChannel();

        locationCallback = new LocationCallback() {
            @Override
            public void onLocationResult(@NonNull LocationResult locationResult) {
                for (Location location : locationResult.getLocations()) {
                    handleNewLocation(location);
                }
            }
        };
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        long now = System.currentTimeMillis();

        if (ACTION_START.equals(action)) {
            String sessionId = intent.getStringExtra(EXTRA_SESSION_ID);
            if (sessionId == null || sessionId.isEmpty()) {
                sessionId = "trail-" + now;
            }
            String name = intent.getStringExtra(EXTRA_NAME);
            store.startNewSession(sessionId, name, now);
            startForegroundWithNotification();
            acquireWakeLock();
            startLocationUpdates();
            scheduleTick();
            emitStatus();
            return START_STICKY;
        }

        if (ACTION_PAUSE.equals(action)) {
            store.setPaused(now);
            stopLocationUpdates();
            releaseWakeLock();
            cancelTick();
            updateNotification();
            emitStatus();
            return START_STICKY;
        }

        if (ACTION_RESUME.equals(action)) {
            store.setResumed(now);
            startForegroundWithNotification();
            acquireWakeLock();
            startLocationUpdates();
            scheduleTick();
            emitStatus();
            return START_STICKY;
        }

        if (ACTION_STOP.equals(action)) {
            store.setStopped(now);
            stopLocationUpdates();
            releaseWakeLock();
            cancelTick();
            emitStatus();
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }

        // 若系統因記憶體壓力重啟 Service（intent 為 null），且前一狀態為 recording，自動恢復定位
        if ("recording".equals(store.getState())) {
            startForegroundWithNotification();
            acquireWakeLock();
            startLocationUpdates();
            scheduleTick();
        } else {
            stopSelf();
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        stopLocationUpdates();
        releaseWakeLock();
        cancelTick();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void handleNewLocation(Location location) {
        JSONObject point = store.appendLocationIfValid(location);
        if (point == null) return;
        JSONObject status = store.buildStatusSnapshot(System.currentTimeMillis());
        updateNotification();
        RecordingListener current = listener;
        if (current != null) {
            current.onPointRecorded(point, status);
        }
    }

    private void emitStatus() {
        RecordingListener current = listener;
        if (current != null) {
            current.onStatusChanged(store.buildStatusSnapshot(System.currentTimeMillis()));
        }
    }

    @SuppressLint("MissingPermission")
    private void startLocationUpdates() {
        if (isLocationActive) return;
        // Smart Recording 均衡版：目標 3s、最快 2s，minUpdateDistanceMeters = 0f 確保能正確判定停留與轉向
        LocationRequest request = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 3000L)
            .setMinUpdateIntervalMillis(2000L)
            .setMinUpdateDistanceMeters(0f)
            .setWaitForAccurateLocation(false)
            .build();
        try {
            fusedLocationClient.requestLocationUpdates(request, locationCallback, Looper.getMainLooper());
            isLocationActive = true;
        } catch (SecurityException ignored) {
            isLocationActive = false;
        }
    }

    private void stopLocationUpdates() {
        if (!isLocationActive) return;
        fusedLocationClient.removeLocationUpdates(locationCallback);
        isLocationActive = false;
    }

    private void acquireWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) return;
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (pm == null) return;
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "HKBC::TrailRecordingWakeLock");
        wakeLock.acquire(MAX_WAKE_LOCK_MS);
    }

    private void releaseWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) {
            wakeLock.release();
        }
        wakeLock = null;
    }

    private void scheduleTick() {
        cancelTick();
        tickHandler.postDelayed(notificationTickRunnable, TICK_INTERVAL_MS);
    }

    private void cancelTick() {
        tickHandler.removeCallbacks(notificationTickRunnable);
    }

    private void startForegroundWithNotification() {
        Notification notification = buildNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceCompat.startForeground(
                this,
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
            );
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private void updateNotification() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.notify(NOTIFICATION_ID, buildNotification());
        }
    }

    private Notification buildNotification() {
        long now = System.currentTimeMillis();
        String state = store.getState();
        boolean isPaused = "paused".equals(state);
        double km = store.getDistanceMeters() / 1000.0;
        long totalSec = store.getElapsedMs(now) / 1000L;
        long hours = totalSec / 3600L;
        long minutes = (totalSec % 3600L) / 60L;
        long seconds = totalSec % 60L;
        String duration = hours > 0
            ? String.format(Locale.US, "%d:%02d:%02d", hours, minutes, seconds)
            : String.format(Locale.US, "%02d:%02d", minutes, seconds);
        long elev = Math.round(store.getElevationGainMeters());

        String title = isPaused ? "已暫停記錄步行路線" : "正在記錄步行路線";
        String text = String.format(Locale.US, "%.2f km · %s · +%d m", km, duration, elev);

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent toggleIntent = new Intent(this, TrailRecordingService.class);
        toggleIntent.setAction(isPaused ? ACTION_RESUME : ACTION_PAUSE);
        PendingIntent togglePendingIntent = PendingIntent.getService(
            this,
            1,
            toggleIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent stopIntent = new Intent(this, TrailRecordingService.class);
        stopIntent.setAction(ACTION_STOP);
        PendingIntent stopPendingIntent = PendingIntent.getService(
            this,
            2,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle(title)
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_NAVIGATION)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(contentIntent)
            .addAction(
                0,
                isPaused ? "繼續" : "暫停",
                togglePendingIntent
            )
            .addAction(0, "停止", stopPendingIntent)
            .build();
    }

    private void createNotificationChannel() {
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "步行路線記錄",
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("在背景記錄戶外步行與行山軌跡時顯示即時距離與時間");
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.createNotificationChannel(channel);
        }
    }
}

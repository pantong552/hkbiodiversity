package org.hkbiodiversity.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.location.Location;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;

/**
 * 將戶外步行錄製的狀態與 GPS 軌跡點持久化於本機內部儲存空間，
 * 確保 WebView 在背景被系統回收時，重開 App 仍能完整還原軌跡。
 */
public final class TrailRecordingStore {

    private static final String PREFS_NAME = "hkbc_trail_recorder";
    private static final String POINTS_FILE_NAME = "trail_points.jsonl";

    private static final String KEY_STATE = "state"; // idle | recording | paused
    private static final String KEY_SESSION_ID = "session_id";
    private static final String KEY_NAME = "name";
    private static final String KEY_STARTED_AT = "started_at";
    private static final String KEY_PAUSED_AT = "paused_at";
    private static final String KEY_TOTAL_PAUSED_MS = "total_paused_ms";
    private static final String KEY_DISTANCE_M = "distance_m";
    private static final String KEY_ELEVATION_GAIN_M = "elevation_gain_m";
    private static final String KEY_POINT_COUNT = "point_count";
    private static final String KEY_LAST_LAT = "last_lat";
    private static final String KEY_LAST_LNG = "last_lng";
    private static final String KEY_LAST_ALT = "last_alt";
    private static final String KEY_HAS_LAST_ALT = "has_last_alt";
    private static final String KEY_LAST_TIME = "last_time";
    private static final String KEY_LAST_ACCURACY = "last_accuracy";
    private static final String KEY_HAS_LAST_POINT = "has_last_point";

    private final SharedPreferences prefs;
    private final File pointsFile;

    public TrailRecordingStore(Context context) {
        Context appContext = context.getApplicationContext();
        this.prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        this.pointsFile = new File(appContext.getFilesDir(), POINTS_FILE_NAME);
    }

    public synchronized void startNewSession(String sessionId, String name, long nowMs) {
        clearPointsFile();
        prefs.edit()
            .putString(KEY_STATE, "recording")
            .putString(KEY_SESSION_ID, sessionId)
            .putString(KEY_NAME, name != null && !name.isEmpty() ? name : "Trail Recording")
            .putLong(KEY_STARTED_AT, nowMs)
            .putLong(KEY_PAUSED_AT, 0L)
            .putLong(KEY_TOTAL_PAUSED_MS, 0L)
            .putFloat(KEY_DISTANCE_M, 0f)
            .putFloat(KEY_ELEVATION_GAIN_M, 0f)
            .putInt(KEY_POINT_COUNT, 0)
            .putBoolean(KEY_HAS_LAST_POINT, false)
            .putBoolean(KEY_HAS_LAST_ALT, false)
            .putLong(KEY_LAST_TIME, 0L)
            .putFloat(KEY_LAST_ACCURACY, -1f)
            .apply();
    }

    public synchronized void setPaused(long nowMs) {
        if (!"recording".equals(getState())) return;
        prefs.edit()
            .putString(KEY_STATE, "paused")
            .putLong(KEY_PAUSED_AT, nowMs)
            .apply();
    }

    public synchronized void setResumed(long nowMs) {
        if (!"paused".equals(getState())) return;
        long pausedAt = prefs.getLong(KEY_PAUSED_AT, 0L);
        long totalPaused = prefs.getLong(KEY_TOTAL_PAUSED_MS, 0L);
        if (pausedAt > 0L && nowMs > pausedAt) {
            totalPaused += (nowMs - pausedAt);
        }
        prefs.edit()
            .putString(KEY_STATE, "recording")
            .putLong(KEY_PAUSED_AT, 0L)
            .putLong(KEY_TOTAL_PAUSED_MS, totalPaused)
            .apply();
    }

    public synchronized void setStopped(long nowMs) {
        String state = getState();
        long pausedAt = prefs.getLong(KEY_PAUSED_AT, 0L);
        long totalPaused = prefs.getLong(KEY_TOTAL_PAUSED_MS, 0L);
        if ("paused".equals(state) && pausedAt > 0L && nowMs > pausedAt) {
            totalPaused += (nowMs - pausedAt);
        }
        prefs.edit()
            .putString(KEY_STATE, "idle")
            .putLong(KEY_PAUSED_AT, 0L)
            .putLong(KEY_TOTAL_PAUSED_MS, totalPaused)
            .apply();
    }

    public synchronized void clearSession() {
        clearPointsFile();
        prefs.edit().clear().apply();
    }

    public synchronized String getState() {
        return prefs.getString(KEY_STATE, "idle");
    }

    public synchronized String getSessionId() {
        return prefs.getString(KEY_SESSION_ID, "");
    }

    public synchronized long getElapsedMs(long nowMs) {
        long startedAt = prefs.getLong(KEY_STARTED_AT, 0L);
        if (startedAt <= 0L) return 0L;
        long totalPaused = prefs.getLong(KEY_TOTAL_PAUSED_MS, 0L);
        String state = getState();
        long pausedAt = prefs.getLong(KEY_PAUSED_AT, 0L);
        long effectiveEnd = ("paused".equals(state) && pausedAt > 0L) ? pausedAt : nowMs;
        return Math.max(0L, effectiveEnd - startedAt - totalPaused);
    }

    public synchronized double getDistanceMeters() {
        return prefs.getFloat(KEY_DISTANCE_M, 0f);
    }

    public synchronized double getElevationGainMeters() {
        return prefs.getFloat(KEY_ELEVATION_GAIN_M, 0f);
    }

    public synchronized int getPointCount() {
        return prefs.getInt(KEY_POINT_COUNT, 0);
    }

    public synchronized double getLastAccuracy() {
        return prefs.getFloat(KEY_LAST_ACCURACY, -1f);
    }

    /**
     * 依現代行山 / 跑步 App 濾波規則驗證並寫入新的定位點。
     *
     * @return 若點位通過濾波並已寫入，回傳該點的 JSONObject；否則回傳 null。
     */
    public synchronized JSONObject appendLocationIfValid(Location location) {
        if (location == null || !"recording".equals(getState())) return null;

        boolean hasLast = prefs.getBoolean(KEY_HAS_LAST_POINT, false);
        float accuracy = location.hasAccuracy() ? location.getAccuracy() : 999f;
        // 首點放寬誤差門檻以便快速建立起點；後續點位過濾誤差過大的 GPS 飄移點
        float maxAccuracy = hasLast ? 30f : 50f;
        if (accuracy > maxAccuracy) {
            return null;
        }

        double lat = location.getLatitude();
        double lng = location.getLongitude();
        long timestamp = location.getTime() > 0L ? location.getTime() : System.currentTimeMillis();
        Double alt = location.hasAltitude() ? location.getAltitude() : null;

        double distance = prefs.getFloat(KEY_DISTANCE_M, 0f);
        double elevGain = prefs.getFloat(KEY_ELEVATION_GAIN_M, 0f);
        int count = prefs.getInt(KEY_POINT_COUNT, 0);
        boolean hasLastAlt = prefs.getBoolean(KEY_HAS_LAST_ALT, false);
        double lastAlt = Double.longBitsToDouble(prefs.getLong(KEY_LAST_ALT, Double.doubleToRawLongBits(0.0)));

        if (hasLast) {
            double lastLat = Double.longBitsToDouble(prefs.getLong(KEY_LAST_LAT, Double.doubleToRawLongBits(0.0)));
            double lastLng = Double.longBitsToDouble(prefs.getLong(KEY_LAST_LNG, Double.doubleToRawLongBits(0.0)));
            long lastTime = prefs.getLong(KEY_LAST_TIME, 0L);

            float[] result = new float[1];
            Location.distanceBetween(lastLat, lastLng, lat, lng, result);
            float segmentMeters = result[0];

            // 忽略原地抖動（移動距離 < 3 公尺）
            if (segmentMeters < 3f) {
                return null;
            }

            // 過濾明顯的 GPS 瞬移跳點（瞬時速度 > 15 m/s ≈ 54 km/h）
            long dtMs = timestamp - lastTime;
            if (dtMs > 0 && dtMs < 60_000) {
                double speedMps = segmentMeters / (dtMs / 1000.0);
                if (speedMps > 15.0) {
                    return null;
                }
            }

            distance += segmentMeters;

            // 高度差 >= 2 公尺才累加爬升，抑制氣壓/GPS 高度雜訊
            if (alt != null && hasLastAlt) {
                double diff = alt - lastAlt;
                if (diff >= 2.0) {
                    elevGain += diff;
                    lastAlt = alt;
                } else if (diff <= -2.0) {
                    lastAlt = alt;
                }
            } else if (alt != null) {
                lastAlt = alt;
                hasLastAlt = true;
            }
        } else if (alt != null) {
            lastAlt = alt;
            hasLastAlt = true;
        }

        count += 1;

        JSONObject point = new JSONObject();
        try {
            point.put("lng", lng);
            point.put("lat", lat);
            if (alt != null) {
                point.put("alt", Math.round(alt * 10.0) / 10.0);
            }
            point.put("accuracy", Math.round(accuracy * 10.0) / 10.0);
            point.put("timestamp", timestamp);
        } catch (JSONException e) {
            return null;
        }

        if (!appendPointLine(point.toString())) {
            return null;
        }

        prefs.edit()
            .putFloat(KEY_DISTANCE_M, (float) distance)
            .putFloat(KEY_ELEVATION_GAIN_M, (float) elevGain)
            .putInt(KEY_POINT_COUNT, count)
            .putBoolean(KEY_HAS_LAST_POINT, true)
            .putLong(KEY_LAST_LAT, Double.doubleToRawLongBits(lat))
            .putLong(KEY_LAST_LNG, Double.doubleToRawLongBits(lng))
            .putBoolean(KEY_HAS_LAST_ALT, hasLastAlt)
            .putLong(KEY_LAST_ALT, Double.doubleToRawLongBits(lastAlt))
            .putLong(KEY_LAST_TIME, timestamp)
            .putFloat(KEY_LAST_ACCURACY, accuracy)
            .apply();

        return point;
    }

    public synchronized JSONObject buildStatusSnapshot(long nowMs) {
        JSONObject obj = new JSONObject();
        try {
            obj.put("state", getState());
            obj.put("sessionId", getSessionId());
            obj.put("name", prefs.getString(KEY_NAME, "Trail Recording"));
            obj.put("startedAt", prefs.getLong(KEY_STARTED_AT, 0L));
            obj.put("elapsedMs", getElapsedMs(nowMs));
            obj.put("distanceMeters", Math.round(getDistanceMeters() * 10.0) / 10.0);
            obj.put("elevationGainMeters", Math.round(getElevationGainMeters() * 10.0) / 10.0);
            obj.put("pointCount", getPointCount());
            float acc = prefs.getFloat(KEY_LAST_ACCURACY, -1f);
            if (acc >= 0f) {
                obj.put("accuracy", Math.round(acc * 10.0) / 10.0);
            }
        } catch (JSONException ignored) {
        }
        return obj;
    }

    public synchronized JSONObject buildFullSession(long nowMs) {
        JSONObject snapshot = buildStatusSnapshot(nowMs);
        JSONArray points = new JSONArray();
        if (pointsFile.exists()) {
            try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(new FileInputStream(pointsFile), StandardCharsets.UTF_8)
            )) {
                String line;
                while ((line = reader.readLine()) != null) {
                    if (line.trim().isEmpty()) continue;
                    try {
                        points.put(new JSONObject(line));
                    } catch (JSONException ignored) {
                    }
                }
            } catch (Exception ignored) {
            }
        }
        try {
            snapshot.put("points", points);
        } catch (JSONException ignored) {
        }
        return snapshot;
    }

    private boolean appendPointLine(String line) {
        try (BufferedWriter writer = new BufferedWriter(
            new OutputStreamWriter(new FileOutputStream(pointsFile, true), StandardCharsets.UTF_8)
        )) {
            writer.write(line);
            writer.newLine();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private void clearPointsFile() {
        if (pointsFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            pointsFile.delete();
        }
    }
}

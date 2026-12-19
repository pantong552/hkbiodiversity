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
 * 商業級戶外步行 / 跑步軌跡本機持久化儲存。
 * - 所有時間點（含原地停留點）皆完整寫入 trail_points.jsonl 以忠實反映時間進程。
 * - 距離、爬升與移動時間採用防飄移門檻計算，避免原地 GPS 微幅抖動虛增距離。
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
    private static final String KEY_MOVING_MS = "moving_ms";
    private static final String KEY_DISTANCE_M = "distance_m";
    private static final String KEY_ELEVATION_GAIN_M = "elevation_gain_m";
    private static final String KEY_POINT_COUNT = "point_count";

    // 上一個「計入距離」的參考點（防原地抖動虛增里程）
    private static final String KEY_LAST_LAT = "last_lat";
    private static final String KEY_LAST_LNG = "last_lng";
    private static final String KEY_LAST_ALT = "last_alt";
    private static final String KEY_HAS_LAST_ALT = "has_last_alt";
    private static final String KEY_LAST_TIME = "last_time";
    private static final String KEY_LAST_ACCURACY = "last_accuracy";
    private static final String KEY_HAS_LAST_POINT = "has_last_point";

    // 上一個實際寫入 JSONL 的時間點（供原地定時 Heartbeat 補點使用）
    private static final String KEY_LAST_RECORDED_TIME = "last_recorded_time";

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
            .putLong(KEY_MOVING_MS, 0L)
            .putFloat(KEY_DISTANCE_M, 0f)
            .putFloat(KEY_ELEVATION_GAIN_M, 0f)
            .putInt(KEY_POINT_COUNT, 0)
            .putBoolean(KEY_HAS_LAST_POINT, false)
            .putBoolean(KEY_HAS_LAST_ALT, false)
            .putLong(KEY_LAST_TIME, 0L)
            .putLong(KEY_LAST_RECORDED_TIME, 0L)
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

    public synchronized long getMovingMs() {
        return prefs.getLong(KEY_MOVING_MS, 0L);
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
     * 記錄定位點（即使原地不動也會保留時間點紀錄，以利 GPX 與時間進程播放忠實呈現停留）。
     */
    public synchronized JSONObject appendLocationIfValid(Location location) {
        if (location == null || !"recording".equals(getState())) return null;

        boolean hasLast = prefs.getBoolean(KEY_HAS_LAST_POINT, false);
        float accuracy = location.hasAccuracy() ? location.getAccuracy() : 999f;
        float maxAccuracy = hasLast ? 35f : 60f;
        if (accuracy > maxAccuracy) {
            return null;
        }

        double lat = location.getLatitude();
        double lng = location.getLongitude();
        long timestamp = location.getTime() > 0L ? location.getTime() : System.currentTimeMillis();
        Double alt = location.hasAltitude() ? location.getAltitude() : null;

        double distance = prefs.getFloat(KEY_DISTANCE_M, 0f);
        double elevGain = prefs.getFloat(KEY_ELEVATION_GAIN_M, 0f);
        long movingMs = prefs.getLong(KEY_MOVING_MS, 0L);
        int count = prefs.getInt(KEY_POINT_COUNT, 0);
        boolean hasLastAlt = prefs.getBoolean(KEY_HAS_LAST_ALT, false);
        double lastAlt = Double.longBitsToDouble(prefs.getLong(KEY_LAST_ALT, Double.doubleToRawLongBits(0.0)));

        double anchorLat = lat;
        double anchorLng = lng;
        long anchorTime = timestamp;
        double pointSpeedMps = location.hasSpeed() ? Math.max(0.0, location.getSpeed()) : 0.0;
        boolean stationary = false;
        boolean updateAnchor = true;

        if (hasLast) {
            double lastLat = Double.longBitsToDouble(prefs.getLong(KEY_LAST_LAT, Double.doubleToRawLongBits(0.0)));
            double lastLng = Double.longBitsToDouble(prefs.getLong(KEY_LAST_LNG, Double.doubleToRawLongBits(0.0)));
            long lastTime = prefs.getLong(KEY_LAST_TIME, 0L);

            float[] result = new float[1];
            Location.distanceBetween(lastLat, lastLng, lat, lng, result);
            float segmentMeters = result[0];
            long dtMs = timestamp - lastTime;

            // 過濾極端 GPS 瞬移跳點（> 15 m/s ≈ 54 km/h）
            if (dtMs > 0 && dtMs < 60_000 && segmentMeters / (dtMs / 1000.0) > 15.0) {
                return null;
            }

            if (segmentMeters < 3f) {
                // 原地停留：仍寫入 GPX 時間點，但不累加距離、不移動參考座標（避免 GPS 飄移虛增里程）
                stationary = true;
                updateAnchor = false;
                anchorLat = lastLat;
                anchorLng = lastLng;
                anchorTime = lastTime;
                pointSpeedMps = 0.0;
            } else {
                distance += segmentMeters;
                if (dtMs > 0 && dtMs < 60_000) {
                    double calcSpeed = segmentMeters / (dtMs / 1000.0);
                    if (!location.hasSpeed()) {
                        pointSpeedMps = calcSpeed;
                    }
                    if (calcSpeed >= 0.35) {
                        movingMs += dtMs;
                    }
                }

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
            }
        } else if (alt != null) {
            lastAlt = alt;
            hasLastAlt = true;
        }

        // 若距離上一筆實際寫入時間不到 900ms 且屬於靜止點，略過避免重複轟炸
        long lastRecordedTime = prefs.getLong(KEY_LAST_RECORDED_TIME, 0L);
        if (stationary && lastRecordedTime > 0L && (timestamp - lastRecordedTime) < 900L) {
            return null;
        }

        // 若為靜止點，沿用錨點座標讓軌跡乾淨不亂抖
        double writeLat = stationary ? anchorLat : lat;
        double writeLng = stationary ? anchorLng : lng;
        Double writeAlt = (stationary && hasLastAlt) ? lastAlt : alt;

        count += 1;

        JSONObject point = new JSONObject();
        try {
            point.put("lng", writeLng);
            point.put("lat", writeLat);
            if (writeAlt != null) {
                point.put("alt", Math.round(writeAlt * 10.0) / 10.0);
            }
            point.put("accuracy", Math.round(accuracy * 10.0) / 10.0);
            point.put("speed", Math.round(pointSpeedMps * 100.0) / 100.0);
            point.put("stationary", stationary);
            point.put("timestamp", timestamp);
        } catch (JSONException e) {
            return null;
        }

        if (!appendPointLine(point.toString())) {
            return null;
        }

        SharedPreferences.Editor editor = prefs.edit()
            .putFloat(KEY_DISTANCE_M, (float) distance)
            .putFloat(KEY_ELEVATION_GAIN_M, (float) elevGain)
            .putLong(KEY_MOVING_MS, movingMs)
            .putInt(KEY_POINT_COUNT, count)
            .putBoolean(KEY_HAS_LAST_POINT, true)
            .putBoolean(KEY_HAS_LAST_ALT, hasLastAlt)
            .putLong(KEY_LAST_ALT, Double.doubleToRawLongBits(lastAlt))
            .putLong(KEY_LAST_RECORDED_TIME, timestamp)
            .putFloat(KEY_LAST_ACCURACY, accuracy);

        if (updateAnchor || !hasLast) {
            editor
                .putLong(KEY_LAST_LAT, Double.doubleToRawLongBits(anchorLat))
                .putLong(KEY_LAST_LNG, Double.doubleToRawLongBits(anchorLng))
                .putLong(KEY_LAST_TIME, anchorTime);
        }
        editor.apply();

        return point;
    }

    /**
     * 原地定時 Heartbeat 補點：當使用者完全靜止、GPS 晶片暫停推送新事件時，
     * 定期寫入目前停留點與精確時間戳，確保 GPX 時間軸完全連續。
     */
    public synchronized JSONObject appendStationaryHeartbeat(long nowMs, long minGapMs) {
        if (!"recording".equals(getState())) return null;
        if (!prefs.getBoolean(KEY_HAS_LAST_POINT, false)) return null;

        long lastRecordedTime = prefs.getLong(KEY_LAST_RECORDED_TIME, 0L);
        if (lastRecordedTime > 0L && (nowMs - lastRecordedTime) < minGapMs) {
            return null;
        }

        double lat = Double.longBitsToDouble(prefs.getLong(KEY_LAST_LAT, Double.doubleToRawLongBits(0.0)));
        double lng = Double.longBitsToDouble(prefs.getLong(KEY_LAST_LNG, Double.doubleToRawLongBits(0.0)));
        boolean hasLastAlt = prefs.getBoolean(KEY_HAS_LAST_ALT, false);
        double lastAlt = Double.longBitsToDouble(prefs.getLong(KEY_LAST_ALT, Double.doubleToRawLongBits(0.0)));
        float acc = prefs.getFloat(KEY_LAST_ACCURACY, -1f);
        int count = prefs.getInt(KEY_POINT_COUNT, 0) + 1;

        JSONObject point = new JSONObject();
        try {
            point.put("lng", lng);
            point.put("lat", lat);
            if (hasLastAlt) {
                point.put("alt", Math.round(lastAlt * 10.0) / 10.0);
            }
            if (acc >= 0f) {
                point.put("accuracy", Math.round(acc * 10.0) / 10.0);
            }
            point.put("speed", 0.0);
            point.put("stationary", true);
            point.put("timestamp", nowMs);
        } catch (JSONException e) {
            return null;
        }

        if (!appendPointLine(point.toString())) {
            return null;
        }

        prefs.edit()
            .putInt(KEY_POINT_COUNT, count)
            .putLong(KEY_LAST_RECORDED_TIME, nowMs)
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
            obj.put("movingMs", getMovingMs());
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

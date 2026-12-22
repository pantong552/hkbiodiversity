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

    // 上一個實際寫入 JSONL 的時間點與狀態（供 Smart Recording 抽樣與原地心跳補點使用）
    private static final String KEY_LAST_RECORDED_TIME = "last_recorded_time";
    private static final String KEY_IS_STATIONARY = "is_stationary";
    private static final String KEY_LAST_WRITTEN_LAT = "last_written_lat";
    private static final String KEY_LAST_WRITTEN_LNG = "last_written_lng";
    private static final String KEY_LAST_WRITTEN_ALT = "last_written_alt";
    private static final String KEY_HAS_LAST_WRITTEN_ALT = "has_last_written_alt";
    private static final String KEY_HAS_LAST_WRITTEN = "has_last_written";
    private static final String KEY_PREV_BEARING = "prev_bearing";
    private static final String KEY_HAS_PREV_BEARING = "has_prev_bearing";

    // Smart Recording 均衡版門檻：直線省點、轉彎／爬升必記、靜止低頻心跳
    private static final long STATIONARY_HEARTBEAT_GAP_MS = 30_000L;
    private static final double SMART_MIN_DISTANCE_M = 10.0;
    private static final double SMART_MIN_TURN_DISTANCE_M = 4.0;
    private static final double SMART_MIN_HEADING_CHANGE_DEG = 20.0;
    private static final double SMART_MIN_ELEVATION_CHANGE_M = 5.0;
    private static final long SMART_MAX_TIME_GAP_MS = 15_000L;

    // 疑似跳點待確認緩衝區（避免高速鐵路／巴士卡死在舊錨點，同時過濾原地放射狀單點尖刺）
    private static final double SUSPECT_SPEED_MPS = 15.0; // > 54 km/h 進入待確認緩衝
    private static final double MAX_CONFIRMED_SEGMENT_SPEED_MPS = 100.0; // 兩連續點之間最高合理速度（360 km/h）
    private static final long PENDING_MAX_AGE_MS = 20_000L;
    private static final double MIN_DIRECTION_COS = -0.2; // 防止折返超過約 101° 的放射狀跳點被確認

    private static final class PendingCandidate {
        final double lat;
        final double lng;
        final Double alt;
        final float accuracy;
        final double speedMps;
        final long timestamp;

        PendingCandidate(double lat, double lng, Double alt, float accuracy, double speedMps, long timestamp) {
            this.lat = lat;
            this.lng = lng;
            this.alt = alt;
            this.accuracy = accuracy;
            this.speedMps = speedMps;
            this.timestamp = timestamp;
        }
    }

    private final SharedPreferences prefs;
    private final File pointsFile;
    private PendingCandidate pendingCandidate = null;

    public TrailRecordingStore(Context context) {
        Context appContext = context.getApplicationContext();
        this.prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        this.pointsFile = new File(appContext.getFilesDir(), POINTS_FILE_NAME);
    }

    public synchronized void startNewSession(String sessionId, String name, long nowMs) {
        pendingCandidate = null;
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
            .putBoolean(KEY_IS_STATIONARY, false)
            .putBoolean(KEY_HAS_LAST_WRITTEN, false)
            .putBoolean(KEY_HAS_LAST_WRITTEN_ALT, false)
            .putBoolean(KEY_HAS_PREV_BEARING, false)
            .putFloat(KEY_LAST_ACCURACY, -1f)
            .apply();
    }

    public synchronized void setPaused(long nowMs) {
        if (!"recording".equals(getState())) return;
        pendingCandidate = null;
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
        pendingCandidate = null;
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
        pendingCandidate = null;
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
        float maxAccuracy = 80f;
        if (accuracy > maxAccuracy) {
            return null;
        }

        double lat = location.getLatitude();
        double lng = location.getLongitude();
        long nowMs = System.currentTimeMillis();
        long lastRecordedTime = prefs.getLong(KEY_LAST_RECORDED_TIME, 0L);
        long rawTimestamp = location.getTime() > 0L ? location.getTime() : nowMs;
        // 若系統回傳的 GPS 時間戳明顯早於已寫入的最新紀錄（例如隧道出來後的延遲舊封包），直接丟棄避免軌跡倒退與 dt=0
        if (lastRecordedTime > 0L && rawTimestamp < lastRecordedTime - 1_000L) {
            return null;
        }
        long timestamp = lastRecordedTime > 0L ? Math.max(rawTimestamp, lastRecordedTime) : rawTimestamp;
        Double alt = location.hasAltitude() ? location.getAltitude() : null;
        double reportedSpeedMps = location.hasSpeed() ? Math.max(0.0, location.getSpeed()) : -1.0;

        // 過期的待確認跳點直接清除
        if (pendingCandidate != null && (timestamp - pendingCandidate.timestamp) > PENDING_MAX_AGE_MS) {
            pendingCandidate = null;
        }

        if (hasLast) {
            double lastLat = Double.longBitsToDouble(prefs.getLong(KEY_LAST_LAT, Double.doubleToRawLongBits(0.0)));
            double lastLng = Double.longBitsToDouble(prefs.getLong(KEY_LAST_LNG, Double.doubleToRawLongBits(0.0)));
            long lastTime = prefs.getLong(KEY_LAST_TIME, 0L);

            float segmentMeters = distanceMeters(lastLat, lastLng, lat, lng);
            long dtMs = timestamp - lastTime;
            double calcSpeed = (dtMs > 0 && dtMs < 60_000) ? (segmentMeters / (dtMs / 1000.0)) : 0.0;

            // 1. 動態「位移 vs. 精度」比值：沒有可靠移動速度佐證且位移仍落在誤差圈內，視為原地飄移
            double stationaryRadius = Math.max(3.0, Math.min(25.0, accuracy * 0.8));
            boolean isStationaryDrift = segmentMeters < 3f
                || (reportedSpeedMps < 1.5 && segmentMeters < stationaryRadius);

            if (isStationaryDrift) {
                pendingCandidate = null;
                return commitSinglePoint(
                    location,
                    lat,
                    lng,
                    alt,
                    accuracy,
                    0.0,
                    timestamp,
                    true,
                    false,
                    false
                );
            }

            // 2. 判定是否為疑似大跳點（高速移動或缺乏原生速度佐證的長距離位移）
            boolean isSuspectJump = (dtMs > 0 && dtMs < 60_000 && calcSpeed > SUSPECT_SPEED_MPS)
                || (segmentMeters > Math.max(80.0, accuracy * 2.5) && reportedSpeedMps < 3.0);

            if (isSuspectJump) {
                if (pendingCandidate == null) {
                    // 暫存為待確認點，不直接寫入也不丟棄
                    double candSpeed = reportedSpeedMps >= 0.0 ? reportedSpeedMps : calcSpeed;
                    pendingCandidate = new PendingCandidate(lat, lng, alt, accuracy, candSpeed, timestamp);
                    return null;
                }

                // 已有待確認點 B，檢查 A -> B -> C 是否為原地放射狀折返／尖刺，或連續同向高速移動
                PendingCandidate prevCand = pendingCandidate;
                double distAB = distanceMeters(lastLat, lastLng, prevCand.lat, prevCand.lng);
                double distBC = distanceMeters(prevCand.lat, prevCand.lng, lat, lng);
                double distAC = segmentMeters;
                long dtBC = timestamp - prevCand.timestamp;
                double speedBC = (dtBC > 0 && dtBC < 60_000) ? (distBC / (dtBC / 1000.0)) : 0.0;

                boolean isSpikeOrBounceBack = distAC < distAB * 0.5
                    || (distAB + distBC) > Math.max(1.0, distAC) * 3.0;
                double dirCos = directionCosine(lastLat, lastLng, prevCand.lat, prevCand.lng, lat, lng);
                boolean isConsistentForward = distBC >= 5.0
                    && dirCos > MIN_DIRECTION_COS
                    && speedBC <= MAX_CONFIRMED_SEGMENT_SPEED_MPS;

                if (isSpikeOrBounceBack || !isConsistentForward) {
                    // B 判定為放射狀尖刺雜訊，捨棄 B，以 C 作為新的待確認點
                    double candSpeed = reportedSpeedMps >= 0.0 ? reportedSpeedMps : calcSpeed;
                    pendingCandidate = new PendingCandidate(lat, lng, alt, accuracy, candSpeed, timestamp);
                    return null;
                }

                // 確認為真實連續高速移動（例如鐵路／巴士／汽車）：一次寫入 B 與 C 並推進錨點
                pendingCandidate = null;
                commitSinglePoint(
                    null,
                    prevCand.lat,
                    prevCand.lng,
                    prevCand.alt,
                    prevCand.accuracy,
                    prevCand.speedMps,
                    prevCand.timestamp,
                    false,
                    true,
                    true
                );
                double speedC = reportedSpeedMps >= 0.0 ? reportedSpeedMps : speedBC;
                return commitSinglePoint(
                    location,
                    lat,
                    lng,
                    alt,
                    accuracy,
                    speedC,
                    timestamp,
                    false,
                    true,
                    true
                );
            }
        }

        // 一般正常移動點：清除可能過期的單點雜訊緩衝，更新錨點並依 Smart Recording 規則決定是否寫檔
        pendingCandidate = null;
        double speedMps = reportedSpeedMps >= 0.0 ? reportedSpeedMps : 0.0;
        return commitSinglePoint(
            location,
            lat,
            lng,
            alt,
            accuracy,
            speedMps,
            timestamp,
            false,
            true,
            false
        );
    }

    private JSONObject commitSinglePoint(
        Location location,
        double lat,
        double lng,
        Double alt,
        float accuracy,
        double reportedSpeedMps,
        long timestamp,
        boolean stationary,
        boolean updateAnchor,
        boolean forceWrite
    ) {
        boolean hasLast = prefs.getBoolean(KEY_HAS_LAST_POINT, false);
        long lastRecordedTime = prefs.getLong(KEY_LAST_RECORDED_TIME, 0L);
        boolean wasStationary = prefs.getBoolean(KEY_IS_STATIONARY, false);

        // Smart Recording 靜止節流：剛進入靜止時立即記 1 點；持續靜止期間每 30 秒才補記 1 點
        if (stationary && !forceWrite && wasStationary && lastRecordedTime > 0L
            && (timestamp - lastRecordedTime) < STATIONARY_HEARTBEAT_GAP_MS) {
            return null;
        }

        double distance = prefs.getFloat(KEY_DISTANCE_M, 0f);
        double elevGain = prefs.getFloat(KEY_ELEVATION_GAIN_M, 0f);
        long movingMs = prefs.getLong(KEY_MOVING_MS, 0L);
        int count = prefs.getInt(KEY_POINT_COUNT, 0);
        boolean hasLastAlt = prefs.getBoolean(KEY_HAS_LAST_ALT, false);
        double lastAlt = Double.longBitsToDouble(prefs.getLong(KEY_LAST_ALT, Double.doubleToRawLongBits(0.0)));
        boolean hasLastWritten = prefs.getBoolean(KEY_HAS_LAST_WRITTEN, false);
        double lastWrittenLat = Double.longBitsToDouble(prefs.getLong(KEY_LAST_WRITTEN_LAT, Double.doubleToRawLongBits(0.0)));
        double lastWrittenLng = Double.longBitsToDouble(prefs.getLong(KEY_LAST_WRITTEN_LNG, Double.doubleToRawLongBits(0.0)));
        boolean hasLastWrittenAlt = prefs.getBoolean(KEY_HAS_LAST_WRITTEN_ALT, false);
        double lastWrittenAlt = Double.longBitsToDouble(prefs.getLong(KEY_LAST_WRITTEN_ALT, Double.doubleToRawLongBits(0.0)));
        boolean hasPrevBearing = prefs.getBoolean(KEY_HAS_PREV_BEARING, false);
        double prevBearing = prefs.getFloat(KEY_PREV_BEARING, 0f);

        double anchorLat = lat;
        double anchorLng = lng;
        long anchorTime = timestamp;
        double pointSpeedMps = Math.max(0.0, reportedSpeedMps);

        double lastLat = 0.0;
        double lastLng = 0.0;
        long lastTime = 0L;

        if (hasLast) {
            lastLat = Double.longBitsToDouble(prefs.getLong(KEY_LAST_LAT, Double.doubleToRawLongBits(0.0)));
            lastLng = Double.longBitsToDouble(prefs.getLong(KEY_LAST_LNG, Double.doubleToRawLongBits(0.0)));
            lastTime = prefs.getLong(KEY_LAST_TIME, 0L);

            if (stationary) {
                anchorLat = lastLat;
                anchorLng = lastLng;
                anchorTime = lastTime;
                pointSpeedMps = 0.0;
            } else {
                float segmentMeters = distanceMeters(lastLat, lastLng, lat, lng);
                long dtMs = timestamp - lastTime;
                distance += segmentMeters;
                if (dtMs > 0 && dtMs < 60_000) {
                    double calcSpeed = segmentMeters / (dtMs / 1000.0);
                    if (location == null || !location.hasSpeed()) {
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

        // 若剛從靜止狀態恢復移動，先補寫 1 筆停留結束點，確保回放時停留區間不會被內插成慢速移動。
        // 注意：保留至少 1 秒間距，避免經由 trackCodec 秒級量化後與移動點同秒 (dt=0) 或錯序折返。
        // 若是目前位置正處於高速跳點確認寫入 (forceWrite) 且非剛離開靜止，不補寫舊錨點 endStay。
        if (!stationary && !forceWrite && hasLast && wasStationary && lastRecordedTime > 0L
            && (timestamp - lastRecordedTime) >= 3_000L) {
            long endStayTs = Math.max(lastRecordedTime + 1_000L, timestamp - 1_000L);
            if (endStayTs > lastRecordedTime && endStayTs < timestamp) {
                JSONObject endStay = new JSONObject();
                try {
                    endStay.put("lng", lastLng);
                    endStay.put("lat", lastLat);
                    if (hasLastAlt) {
                        endStay.put("alt", Math.round(lastAlt * 10.0) / 10.0);
                    }
                    endStay.put("accuracy", Math.round(accuracy * 10.0) / 10.0);
                    endStay.put("speed", 0.0);
                    endStay.put("stationary", true);
                    endStay.put("timestamp", endStayTs);
                    if (appendPointLine(endStay.toString())) {
                        count += 1;
                        lastRecordedTime = endStayTs;
                    }
                } catch (JSONException ignored) {
                }
            }
        }

        // Smart Recording 移動點寫入條件：滿足位移、轉向、海拔變化或最大時間間隔才寫入檔案
        boolean shouldWrite = forceWrite || stationary || !hasLast || !hasLastWritten || wasStationary;
        double nextBearing = prevBearing;
        boolean nextHasBearing = hasPrevBearing;

        if (!stationary && hasLastWritten) {
            double distFromWritten = distanceMeters(lastWrittenLat, lastWrittenLng, lat, lng);
            double currentBearing = distFromWritten >= 1.0
                ? bearingDeg(lastWrittenLat, lastWrittenLng, lat, lng)
                : prevBearing;
            if (!shouldWrite) {
                boolean distTrigger = distFromWritten >= SMART_MIN_DISTANCE_M;
                boolean turnTrigger = distFromWritten >= SMART_MIN_TURN_DISTANCE_M
                    && hasPrevBearing
                    && headingDiffDeg(prevBearing, currentBearing) >= SMART_MIN_HEADING_CHANGE_DEG;
                boolean elevTrigger = alt != null && hasLastWrittenAlt
                    && Math.abs(alt - lastWrittenAlt) >= SMART_MIN_ELEVATION_CHANGE_M;
                boolean timeTrigger = lastRecordedTime > 0L
                    && (timestamp - lastRecordedTime) >= SMART_MAX_TIME_GAP_MS;
                shouldWrite = distTrigger || turnTrigger || elevTrigger || timeTrigger;
            }
            if (shouldWrite && distFromWritten >= 1.0) {
                nextBearing = currentBearing;
                nextHasBearing = true;
            }
        }

        SharedPreferences.Editor editor = prefs.edit()
            .putFloat(KEY_DISTANCE_M, (float) distance)
            .putFloat(KEY_ELEVATION_GAIN_M, (float) elevGain)
            .putLong(KEY_MOVING_MS, movingMs)
            .putBoolean(KEY_HAS_LAST_POINT, true)
            .putBoolean(KEY_HAS_LAST_ALT, hasLastAlt)
            .putLong(KEY_LAST_ALT, Double.doubleToRawLongBits(lastAlt))
            .putFloat(KEY_LAST_ACCURACY, accuracy);

        if (updateAnchor || !hasLast) {
            editor
                .putLong(KEY_LAST_LAT, Double.doubleToRawLongBits(anchorLat))
                .putLong(KEY_LAST_LNG, Double.doubleToRawLongBits(anchorLng))
                .putLong(KEY_LAST_TIME, anchorTime);
        }

        if (!shouldWrite) {
            editor
                .putInt(KEY_POINT_COUNT, count)
                .putLong(KEY_LAST_RECORDED_TIME, lastRecordedTime)
                .apply();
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

        editor
            .putInt(KEY_POINT_COUNT, count)
            .putLong(KEY_LAST_RECORDED_TIME, timestamp)
            .putBoolean(KEY_IS_STATIONARY, stationary)
            .putBoolean(KEY_HAS_LAST_WRITTEN, true)
            .putLong(KEY_LAST_WRITTEN_LAT, Double.doubleToRawLongBits(writeLat))
            .putLong(KEY_LAST_WRITTEN_LNG, Double.doubleToRawLongBits(writeLng))
            .putBoolean(KEY_HAS_LAST_WRITTEN_ALT, writeAlt != null)
            .putLong(KEY_LAST_WRITTEN_ALT, Double.doubleToRawLongBits(writeAlt != null ? writeAlt : 0.0))
            .putBoolean(KEY_HAS_PREV_BEARING, nextHasBearing)
            .putFloat(KEY_PREV_BEARING, (float) nextBearing)
            .apply();

        return point;
    }

    private static double bearingDeg(double lat1, double lng1, double lat2, double lng2) {
        double rLat1 = Math.toRadians(lat1);
        double rLat2 = Math.toRadians(lat2);
        double dLng = Math.toRadians(lng2 - lng1);
        double y = Math.sin(dLng) * Math.cos(rLat2);
        double x = Math.cos(rLat1) * Math.sin(rLat2) - Math.sin(rLat1) * Math.cos(rLat2) * Math.cos(dLng);
        return (Math.toDegrees(Math.atan2(y, x)) + 360.0) % 360.0;
    }

    private static double headingDiffDeg(double a, double b) {
        double diff = Math.abs(a - b) % 360.0;
        return diff > 180.0 ? 360.0 - diff : diff;
    }

    private static float distanceMeters(double lat1, double lng1, double lat2, double lng2) {
        float[] result = new float[1];
        Location.distanceBetween(lat1, lng1, lat2, lng2, result);
        return result[0];
    }

    /**
     * 計算 A->B 與 B->C 兩段向量的夾角餘弦值，用於偵測放射狀折返雜訊。
     */
    private static double directionCosine(
        double latA,
        double lngA,
        double latB,
        double lngB,
        double latC,
        double lngC
    ) {
        double cosLat = Math.cos(Math.toRadians(latB));
        double abX = (lngB - lngA) * cosLat;
        double abY = latB - latA;
        double bcX = (lngC - lngB) * cosLat;
        double bcY = latC - latB;
        double lenAB = Math.hypot(abX, abY);
        double lenBC = Math.hypot(bcX, bcY);
        if (lenAB < 1e-9 || lenBC < 1e-9) return 1.0;
        return (abX * bcX + abY * bcY) / (lenAB * lenBC);
    }

    /**
     * 原地定時 Heartbeat 補點：當使用者完全靜止、GPS 晶片暫停推送新事件時，
     * 定期寫入目前停留點與精確時間戳，確保 GPX 時間軸完全連續。
     */
    public synchronized JSONObject appendStationaryHeartbeat(long nowMs, long minGapMs) {
        if (!"recording".equals(getState())) return null;
        if (!prefs.getBoolean(KEY_HAS_LAST_POINT, false)) return null;
        // 若目前有高速移動／大跳點候選點正在等待下一點確認，暫停補寫舊錨點心跳，
        // 避免新點確認後排序變成「新點 -> 舊錨點心跳 -> 下一新點」的大幅度來回折返。
        if (pendingCandidate != null) return null;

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
            .putBoolean(KEY_IS_STATIONARY, true)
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

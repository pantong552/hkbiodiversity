package org.hkbiodiversity.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.SystemClock;
import android.webkit.CookieManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 儲存離線授權憑證與單調時鐘狀態，協助偵測使用者往回調整系統日期繞過 1 天離線有效期。
 */
@CapacitorPlugin(name = "OfflineLease")
public class OfflineLeasePlugin extends Plugin {

    private static final String PREFS_NAME = "hkbc_offline_lease_prefs";
    private static final String KEY_LEASE_JSON = "lease_json";
    private static final String KEY_ISSUED_ELAPSED_MS = "issued_elapsed_ms";
    private static final String KEY_MAX_SEEN_WALL_MS = "max_seen_wall_ms";

    private SharedPreferences getPrefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void saveLease(PluginCall call) {
        String leaseJson = call.getString("leaseJson");
        long wallClockMs = call.getLong("wallClockMs", System.currentTimeMillis());
        if (leaseJson == null || leaseJson.isEmpty()) {
            call.reject("leaseJson is required");
            return;
        }

        long elapsedMs = SystemClock.elapsedRealtime();
        SharedPreferences prefs = getPrefs();
        long prevMaxWall = prefs.getLong(KEY_MAX_SEEN_WALL_MS, 0L);
        long nextMaxWall = Math.max(prevMaxWall, Math.max(wallClockMs, System.currentTimeMillis()));

        prefs.edit()
            .putString(KEY_LEASE_JSON, leaseJson)
            .putLong(KEY_ISSUED_ELAPSED_MS, elapsedMs)
            .putLong(KEY_MAX_SEEN_WALL_MS, nextMaxWall)
            .apply();

        // 登入核發離線憑證當下同步 flush WebView Cookie，確保 Supabase Session 立即落盤
        CookieManager.getInstance().flush();

        JSObject result = new JSObject();
        result.put("saved", true);
        result.put("elapsedRealtimeMs", elapsedMs);
        call.resolve(result);
    }

    @PluginMethod
    public void getLease(PluginCall call) {
        SharedPreferences prefs = getPrefs();
        String leaseJson = prefs.getString(KEY_LEASE_JSON, null);
        long issuedElapsedMs = prefs.getLong(KEY_ISSUED_ELAPSED_MS, 0L);
        long maxSeenWallMs = prefs.getLong(KEY_MAX_SEEN_WALL_MS, 0L);
        long currentWallMs = System.currentTimeMillis();
        long currentElapsedMs = SystemClock.elapsedRealtime();

        JSObject result = new JSObject();
        result.put("leaseJson", leaseJson);
        result.put("issuedElapsedRealtimeMs", issuedElapsedMs);
        result.put("maxSeenWallClockMs", maxSeenWallMs);
        result.put("currentWallClockMs", currentWallMs);
        result.put("currentElapsedRealtimeMs", currentElapsedMs);
        call.resolve(result);
    }

    @PluginMethod
    public void clearLease(PluginCall call) {
        SharedPreferences prefs = getPrefs();
        prefs.edit()
            .remove(KEY_LEASE_JSON)
            .remove(KEY_ISSUED_ELAPSED_MS)
            .apply();

        JSObject result = new JSObject();
        result.put("cleared", true);
        call.resolve(result);
    }

    @PluginMethod
    public void recordClock(PluginCall call) {
        long wallClockMs = call.getLong("wallClockMs", System.currentTimeMillis());
        SharedPreferences prefs = getPrefs();
        long prevMaxWall = prefs.getLong(KEY_MAX_SEEN_WALL_MS, 0L);
        long nextMaxWall = Math.max(prevMaxWall, Math.max(wallClockMs, System.currentTimeMillis()));

        prefs.edit()
            .putLong(KEY_MAX_SEEN_WALL_MS, nextMaxWall)
            .apply();

        JSObject result = new JSObject();
        result.put("maxSeenWallClockMs", nextMaxWall);
        result.put("currentElapsedRealtimeMs", SystemClock.elapsedRealtime());
        call.resolve(result);
    }
}

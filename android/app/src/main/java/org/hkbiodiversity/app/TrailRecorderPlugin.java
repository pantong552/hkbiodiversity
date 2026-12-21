package org.hkbiodiversity.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * 提供給 Web 前端（GIS 頁面）呼叫的 Capacitor 原生背景路線記錄插件。
 */
@CapacitorPlugin(
    name = "TrailRecorder",
    permissions = {
        @Permission(
            alias = "location",
            strings = {
                Manifest.permission.ACCESS_COARSE_LOCATION,
                Manifest.permission.ACCESS_FINE_LOCATION
            }
        ),
        @Permission(
            alias = "backgroundLocation",
            strings = { Manifest.permission.ACCESS_BACKGROUND_LOCATION }
        ),
        @Permission(
            alias = "notifications",
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        )
    }
)
public class TrailRecorderPlugin extends Plugin {

    private TrailRecordingStore store;

    @Override
    public void load() {
        super.load();
        store = new TrailRecordingStore(getContext());
        TrailRecordingService.setListener(new TrailRecordingService.RecordingListener() {
            @Override
            public void onPointRecorded(JSONObject point, JSONObject status) {
                JSObject payload = new JSObject();
                payload.put("point", toJSObject(point));
                payload.put("status", toJSObject(status));
                notifyListeners("point", payload);
            }

            @Override
            public void onStatusChanged(JSONObject status) {
                notifyListeners("statusChange", toJSObject(status));
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        TrailRecordingService.setListener(null);
        super.handleOnDestroy();
    }

    @PluginMethod
    public void checkStatus(PluginCall call) {
        JSObject result = toJSObject(store.buildStatusSnapshot(System.currentTimeMillis()));
        result.put("hasForegroundLocation", hasFineOrCoarseLocation());
        result.put("hasBackgroundLocation", hasBackgroundLocation());
        result.put("hasNotificationPermission", hasNotificationPermission());
        result.put("ignoringBatteryOptimizations", isIgnoringBatteryOptimizations());
        call.resolve(result);
    }

    @PluginMethod
    public void ensurePermissions(PluginCall call) {
        if (!hasFineOrCoarseLocation()) {
            requestPermissionForAlias("location", call, "onLocationPermissionResult");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !hasNotificationPermission()) {
            requestPermissionForAlias("notifications", call, "onNotificationPermissionResult");
            return;
        }
        resolvePermissionStatus(call);
    }

    @PermissionCallback
    private void onLocationPermissionResult(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED && !hasFineOrCoarseLocation()) {
            resolvePermissionStatus(call);
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !hasNotificationPermission()) {
            requestPermissionForAlias("notifications", call, "onNotificationPermissionResult");
            return;
        }
        resolvePermissionStatus(call);
    }

    @PermissionCallback
    private void onNotificationPermissionResult(PluginCall call) {
        resolvePermissionStatus(call);
    }

    @PluginMethod
    public void requestBackgroundLocation(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || hasBackgroundLocation()) {
            resolvePermissionStatus(call);
            return;
        }
        if (!hasFineOrCoarseLocation()) {
            call.reject("請先授予前景定位權限");
            return;
        }
        requestPermissionForAlias("backgroundLocation", call, "onBackgroundPermissionResult");
    }

    @PermissionCallback
    private void onBackgroundPermissionResult(PluginCall call) {
        resolvePermissionStatus(call);
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (!hasFineOrCoarseLocation()) {
            call.reject("尚未取得定位權限");
            return;
        }
        String sessionId = call.getString("sessionId", "trail-" + System.currentTimeMillis());
        String name = call.getString("name", "步行路線記錄");

        Intent intent = new Intent(getContext(), TrailRecordingService.class);
        intent.setAction(TrailRecordingService.ACTION_START);
        intent.putExtra(TrailRecordingService.EXTRA_SESSION_ID, sessionId);
        intent.putExtra(TrailRecordingService.EXTRA_NAME, name);
        ContextCompat.startForegroundService(getContext(), intent);

        JSObject result = new JSObject();
        result.put("started", true);
        result.put("sessionId", sessionId);
        result.put("hasBackgroundLocation", hasBackgroundLocation());
        call.resolve(result);
    }

    @PluginMethod
    public void pause(PluginCall call) {
        Intent intent = new Intent(getContext(), TrailRecordingService.class);
        intent.setAction(TrailRecordingService.ACTION_PAUSE);
        getContext().startService(intent);
        call.resolve(toJSObject(store.buildStatusSnapshot(System.currentTimeMillis())));
    }

    @PluginMethod
    public void resume(PluginCall call) {
        Intent intent = new Intent(getContext(), TrailRecordingService.class);
        intent.setAction(TrailRecordingService.ACTION_RESUME);
        ContextCompat.startForegroundService(getContext(), intent);
        call.resolve(toJSObject(store.buildStatusSnapshot(System.currentTimeMillis())));
    }

    @PluginMethod
    public void stop(PluginCall call) {
        store.setStopped(System.currentTimeMillis());
        Intent intent = new Intent(getContext(), TrailRecordingService.class);
        intent.setAction(TrailRecordingService.ACTION_STOP);
        getContext().startService(intent);
        call.resolve(toJSObject(store.buildFullSession(System.currentTimeMillis())));
    }

    @PluginMethod
    public void getSession(PluginCall call) {
        call.resolve(toJSObject(store.buildFullSession(System.currentTimeMillis())));
    }

    @PluginMethod
    public void clearSession(PluginCall call) {
        store.clearSession();
        call.resolve();
    }

    @SuppressLint("BatteryLife")
    @PluginMethod
    public void openBatteryOptimizationSettings(PluginCall call) {
        try {
            Context context = getContext();
            Intent intent;
            if (!isIgnoringBatteryOptimizations()) {
                intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + context.getPackageName()));
            } else {
                intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("無法開啟電池最佳化設定", e);
        }
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Context context = getContext();
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.parse("package:" + context.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("無法開啟應用程式設定", e);
        }
    }

    private void resolvePermissionStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("hasForegroundLocation", hasFineOrCoarseLocation());
        result.put("hasBackgroundLocation", hasBackgroundLocation());
        result.put("hasNotificationPermission", hasNotificationPermission());
        result.put("ignoringBatteryOptimizations", isIgnoringBatteryOptimizations());
        call.resolve(result);
    }

    private boolean hasFineOrCoarseLocation() {
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasBackgroundLocation() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return true;
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasNotificationPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true;
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean isIgnoringBatteryOptimizations() {
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        if (pm == null) return false;
        return pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
    }

    private JSObject toJSObject(JSONObject json) {
        try {
            return JSObject.fromJSONObject(json);
        } catch (JSONException e) {
            return new JSObject();
        }
    }
}

package com.TouchNStars.dev;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * JS bridge for {@link SessionMonitorService}: phone notifications from the rig
 * while the app is in the background or closed (Touch-N-Stars issue #1492).
 */
@CapacitorPlugin(
    name = "SessionMonitor",
    permissions = {
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class SessionMonitorPlugin extends Plugin {

    // Being visible is not enough: only the app knows whether its connection to the
    // notification hub stands, see setToastsShown(). Everything here only takes that back.

    @Override
    public void load() {
        SessionMonitorService.toastsShownFor = null;
    }

    @Override
    protected void handleOnPause() {
        SessionMonitorService.toastsShownFor = null;
    }

    @Override
    protected void handleOnDestroy() {
        // Swiped away / activity finished: the service keeps running on its own.
        SessionMonitorService.toastsShownFor = null;
    }

    /**
     * start({ streamUrl, token, minSeverity, rigName, rigId, bootId?, since?, labels? })
     *
     * bootId/since prime the cursor: what happened before is left to the summary in the
     * app. They are ignored while the service already watches the same stream.
     *
     * Rejects with STOPPED_BY_USER after a Stop in the notification, until allowStart().
     */
    @PluginMethod
    public void start(PluginCall call) {
        String streamUrl = call.getString("streamUrl");
        if (streamUrl == null || !(streamUrl.startsWith("ws://") || streamUrl.startsWith("wss://"))) {
            call.reject("streamUrl must be a ws:// or wss:// URL");
            return;
        }
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "notificationPermissionCallback");
            return;
        }
        startService(call);
    }

    @PermissionCallback
    private void notificationPermissionCallback(PluginCall call) {
        if (getPermissionState("notifications") != PermissionState.GRANTED) {
            call.reject("Notification permission denied", "PERMISSION_DENIED");
            return;
        }
        startService(call);
    }

    private void startService(PluginCall call) {
        Context context = getContext();
        SharedPreferences prefs = SessionMonitorService.prefs(context);
        if (prefs.getBoolean(SessionMonitorService.KEY_STOPPED_BY_USER, false)) {
            call.reject("The monitor was stopped in the notification", "STOPPED_BY_USER");
            return;
        }
        String streamUrl = call.getString("streamUrl");
        boolean watching = prefs.getBoolean(SessionMonitorService.KEY_ENABLED, false);
        SharedPreferences.Editor editor = prefs.edit()
            .putBoolean(SessionMonitorService.KEY_ENABLED, true)
            .putString(SessionMonitorService.KEY_TOKEN, call.getString("token", ""))
            .putString(SessionMonitorService.KEY_MIN_SEVERITY, call.getString("minSeverity", "warning"))
            .putString(SessionMonitorService.KEY_RIG_ID, call.getString("rigId"))
            .putString(SessionMonitorService.KEY_RIG_NAME, call.getString("rigName", "PINS"));

        JSObject labels = call.getObject("labels");
        if (labels != null) editor.putString(SessionMonitorService.KEY_LABELS, labels.toString());

        synchronized (SessionMonitorService.class) {
            // A different rig, a first start or one after a stop: take the cursor the app
            // hands over, instead of posting everything that happened in between.
            if (!watching
                || !streamUrl.equals(prefs.getString(SessionMonitorService.KEY_STREAM_URL, null))
                || prefs.getString(SessionMonitorService.KEY_BOOT_ID, null) == null) {
                editor.putString(SessionMonitorService.KEY_STREAM_URL, streamUrl);
                Long since = call.getLong("since");
                SessionMonitorService.saveCursor(prefs, SessionMonitorCursor.startingAt(
                    call.getString("bootId"), since != null ? since : 0));
            }
            editor.apply();
        }

        try {
            ContextCompat.startForegroundService(context, new Intent(context, SessionMonitorService.class));
        } catch (RuntimeException e) {
            call.reject("Could not start the session monitor: " + e.getMessage(), "START_FAILED", e);
            return;
        }
        call.resolve(status());
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context context = getContext();
        SessionMonitorService.prefs(context).edit()
            .putBoolean(SessionMonitorService.KEY_ENABLED, false)
            .apply();
        context.stopService(new Intent(context, SessionMonitorService.class));
        SessionMonitorService.running = false;
        SessionMonitorService.connected = false;
        call.resolve(status());
    }

    /** The user switched the monitor on again after stopping it in the notification. */
    @PluginMethod
    public void allowStart(PluginCall call) {
        SessionMonitorService.prefs(getContext()).edit()
            .putBoolean(SessionMonitorService.KEY_STOPPED_BY_USER, false)
            .apply();
        call.resolve(status());
    }

    /** setToastsShown({ streamUrl | null }): the rig whose notifications the app shows now. */
    @PluginMethod
    public void setToastsShown(PluginCall call) {
        SessionMonitorService.toastsShownFor = call.getString("streamUrl");
        call.resolve();
    }

    /** acknowledge({ bootId, seq }): the app showed everything up to seq. */
    @PluginMethod
    public void acknowledge(PluginCall call) {
        Long seq = call.getLong("seq");
        if (seq != null) {
            SharedPreferences prefs = SessionMonitorService.prefs(getContext());
            synchronized (SessionMonitorService.class) {
                SessionMonitorCursor cursor = SessionMonitorService.loadCursor(prefs);
                cursor.acknowledge(call.getString("bootId"), seq);
                SessionMonitorService.saveCursor(prefs, cursor);
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(status());
    }

    /** Opens the system list where the user can exempt the app from battery optimisation. */
    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        } catch (RuntimeException e) {
            Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", getContext().getPackageName(), null));
            details.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(details);
        }
        call.resolve();
    }

    private JSObject status() {
        Context context = getContext();
        SharedPreferences prefs = SessionMonitorService.prefs(context);
        JSObject result = new JSObject();
        result.put("available", true);
        result.put("enabled", prefs.getBoolean(SessionMonitorService.KEY_ENABLED, false));
        result.put("running", SessionMonitorService.running);
        result.put("connected", SessionMonitorService.connected);
        result.put("streamUrl", prefs.getString(SessionMonitorService.KEY_STREAM_URL, null));
        result.put("rigId", prefs.getString(SessionMonitorService.KEY_RIG_ID, null));
        result.put("rigName", prefs.getString(SessionMonitorService.KEY_RIG_NAME, null));
        result.put("stoppedByUser", prefs.getBoolean(SessionMonitorService.KEY_STOPPED_BY_USER, false));
        SessionMonitorCursor cursor;
        synchronized (SessionMonitorService.class) {
            cursor = SessionMonitorService.loadCursor(prefs);
        }
        result.put("bootId", cursor.bootId);
        result.put("lastSeq", cursor.lastSeq);
        result.put("coveredFrom", cursor.coveredFrom);
        JSArray missing = new JSArray();
        for (long[] range : cursor.missing) {
            missing.put(new JSArray().put(range[0]).put(range[1]));
        }
        result.put("missing", missing);
        long lastEventAt = prefs.getLong(SessionMonitorService.KEY_LAST_EVENT_AT, 0);
        result.put("lastEventAt", lastEventAt > 0 ? lastEventAt : null);
        result.put("notificationsGranted",
            Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED);
        PowerManager power = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        result.put("ignoringBatteryOptimizations",
            power != null && power.isIgnoringBatteryOptimizations(context.getPackageName()));
        return result;
    }
}

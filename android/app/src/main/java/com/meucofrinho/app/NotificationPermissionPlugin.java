package com.meucofrinho.app;

import android.Manifest;
import android.os.Build;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

@CapacitorPlugin(
    name = "NotificationPermission",
    permissions = {
        @Permission(
            alias = "notifications",
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        )
    }
)
public class NotificationPermissionPlugin extends Plugin {

    private boolean notificationsEnabled() {
        return NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
    }

    @PluginMethod
    public void checkStatus(PluginCall call) {
        if (notificationsEnabled()) {
            call.resolve(new JSObject().put("status", "granted"));
            return;
        }

        boolean canPrompt = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && getPermissionState("notifications") != PermissionState.DENIED;
        call.resolve(new JSObject().put("status", canPrompt ? "prompt" : "denied"));
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (notificationsEnabled() || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            permissionCallback(call);
            return;
        }

        requestPermissionForAlias("notifications", call, "permissionCallback");
    }

    @com.getcapacitor.annotation.PermissionCallback
    private void permissionCallback(PluginCall call) {
        call.resolve(new JSObject().put("status", notificationsEnabled() ? "granted" : "denied"));
    }
}

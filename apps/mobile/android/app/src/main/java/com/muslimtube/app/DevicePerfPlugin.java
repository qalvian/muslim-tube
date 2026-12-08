package com.muslimtube.app;

import android.app.ActivityManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.PowerManager;
import android.webkit.WebView;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "DevicePerf")
public class DevicePerfPlugin extends Plugin {

    @PluginMethod
    public void getHardwareInfo(PluginCall call) {
        Context ctx = getContext();
        ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
        PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);

        boolean isLowRam = am != null && am.isLowRamDevice();
        int memoryClassMb = am != null ? am.getMemoryClass() : 256;
        long totalMemMb = 0;
        if (am != null) {
            ActivityManager.MemoryInfo memInfo = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(memInfo);
            totalMemMb = memInfo.totalMem / (1024L * 1024L);
        }
        boolean powerSave = pm != null && pm.isPowerSaveMode();
        String webViewVersion = "";

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            PackageInfo webViewPkg = WebView.getCurrentWebViewPackage();
            if (webViewPkg != null && webViewPkg.versionName != null) {
                webViewVersion = webViewPkg.versionName;
            }
        }

        JSObject ret = new JSObject();
        ret.put("isLowRamDevice", isLowRam);
        ret.put("memoryClassMb", memoryClassMb);
        ret.put("totalMemMb", totalMemMb);
        ret.put("sdkInt", Build.VERSION.SDK_INT);
        ret.put("androidRelease", Build.VERSION.RELEASE != null ? Build.VERSION.RELEASE : "");
        ret.put("powerSaveMode", powerSave);
        ret.put("webViewVersion", webViewVersion);
        call.resolve(ret);
    }

    @PluginMethod
    public void setAppIcon(PluginCall call) {
        String iconId = call.getString("iconId", "classic");
        if (iconId == null) iconId = "classic";

        String targetSuffix;
        switch (iconId) {
            case "emerald_arch":
                targetSuffix = ".MainActivityAliasEmeraldArch";
                break;
            case "royal_obsidian":
                targetSuffix = ".MainActivityAliasRoyalObsidian";
                break;
            case "pearl_gold":
                targetSuffix = ".MainActivityAliasPearlGold";
                break;
            case "midnight_prism":
                targetSuffix = ".MainActivityAliasMidnightPrism";
                break;
            default:
                targetSuffix = ".MainActivityAliasClassic";
                break;
        }

        Context ctx = getContext();
        PackageManager pm = ctx.getPackageManager();
        String pkg = ctx.getPackageName();
        String[] aliases = new String[] {
            ".MainActivityAliasClassic",
            ".MainActivityAliasEmeraldArch",
            ".MainActivityAliasRoyalObsidian",
            ".MainActivityAliasPearlGold",
            ".MainActivityAliasMidnightPrism"
        };

        try {
            // Enable the selected alias first so the launcher entry is never temporarily absent
            pm.setComponentEnabledSetting(
                new ComponentName(pkg, pkg + targetSuffix),
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                PackageManager.DONT_KILL_APP
            );
            for (String alias : aliases) {
                if (!alias.equals(targetSuffix)) {
                    pm.setComponentEnabledSetting(
                        new ComponentName(pkg, pkg + alias),
                        PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                        PackageManager.DONT_KILL_APP
                    );
                }
            }
            JSObject ret = new JSObject();
            ret.put("applied", iconId);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Unable to switch app icon right now", e);
        }
    }
}

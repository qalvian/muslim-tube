package com.muslimtube.app;

import android.app.ActivityManager;
import android.content.Context;
import android.content.pm.PackageInfo;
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
}

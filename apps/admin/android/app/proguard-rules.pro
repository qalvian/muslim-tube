# Capacitor core & custom plugins (SecureSessionPlugin Hardware Keystore)
-keep class com.getcapacitor.** { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
    @android.webkit.JavascriptInterface <methods>;
}
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keep class com.muslimtube.admin.** { *; }
-keepattributes Signature,InnerClasses,EnclosingMethod
-keep class com.google.android.gms.** { *; }
-dontwarn com.facebook.**

package com.muslimtube.admin;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.hardware.biometrics.BiometricManager;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "SecureSession")
public class SecureSessionPlugin extends Plugin {

    private static final String KEY_ALIAS = "muslimtube_admin_session_key_v1";
    private static final String PREFS_NAME = "mt_admin_secure_prefs";
    private static final String PREF_UID = "uid_enc";
    private static final String PREF_TOKEN = "tok_enc";
    private static final String ANDROID_KEYSTORE = "AndroidKeyStore";
    private static final String AES_GCM = "AES/GCM/NoPadding";
    private static final int IV_LEN = 12;

    private synchronized SecretKey getOrCreateKey() throws Exception {
        KeyStore ks = KeyStore.getInstance(ANDROID_KEYSTORE);
        ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) {
            return ((KeyStore.SecretKeyEntry) ks.getEntry(KEY_ALIAS, null)).getSecretKey();
        }
        KeyGenerator keyGen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE);
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build();
        keyGen.init(spec);
        return keyGen.generateKey();
    }

    private String encryptString(String plain) throws Exception {
        SecretKey key = getOrCreateKey();
        Cipher cipher = Cipher.getInstance(AES_GCM);
        cipher.init(Cipher.ENCRYPT_MODE, key);
        byte[] iv = cipher.getIV();
        byte[] encrypted = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
        byte[] combined = new byte[iv.length + encrypted.length];
        System.arraycopy(iv, 0, combined, 0, iv.length);
        System.arraycopy(encrypted, 0, combined, iv.length, encrypted.length);
        return Base64.encodeToString(combined, Base64.NO_WRAP);
    }

    private String decryptString(String encoded) throws Exception {
        byte[] combined = Base64.decode(encoded, Base64.NO_WRAP);
        if (combined.length <= IV_LEN) return null;
        byte[] iv = new byte[IV_LEN];
        byte[] ciphertext = new byte[combined.length - IV_LEN];
        System.arraycopy(combined, 0, iv, 0, IV_LEN);
        System.arraycopy(combined, IV_LEN, ciphertext, 0, ciphertext.length);
        SecretKey key = getOrCreateKey();
        Cipher cipher = Cipher.getInstance(AES_GCM);
        cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
        byte[] plain = cipher.doFinal(ciphertext);
        return new String(plain, StandardCharsets.UTF_8);
    }

    @PluginMethod
    public void saveToken(PluginCall call) {
        String uid = call.getString("uid", "");
        String token = call.getString("token", "");
        if (uid.isEmpty() || token.isEmpty()) {
            call.reject("Missing uid or token");
            return;
        }
        try {
            SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                .putString(PREF_UID, encryptString(uid))
                .putString(PREF_TOKEN, encryptString(token))
                .apply();
            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to store session securely", e);
        }
    }

    @PluginMethod
    public void getToken(PluginCall call) {
        try {
            SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String encUid = prefs.getString(PREF_UID, null);
            String encTok = prefs.getString(PREF_TOKEN, null);
            JSObject ret = new JSObject();
            if (encUid != null && encTok != null) {
                ret.put("uid", decryptString(encUid));
                ret.put("token", decryptString(encTok));
            }
            call.resolve(ret);
        } catch (Exception e) {
            getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply();
            call.resolve(new JSObject());
        }
    }

    @PluginMethod
    public void clearToken(PluginCall call) {
        getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply();
        call.resolve();
    }

    @PluginMethod
    public void isBiometricAvailable(PluginCall call) {
        boolean available = false;
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            BiometricManager bm = ctx.getSystemService(BiometricManager.class);
            if (bm != null) {
                int status = bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.BIOMETRIC_WEAK);
                available = (status == BiometricManager.BIOMETRIC_SUCCESS);
            }
        } else {
            available = ctx.getPackageManager().hasSystemFeature(PackageManager.FEATURE_FINGERPRINT);
        }
        JSObject ret = new JSObject();
        ret.put("available", available);
        call.resolve(ret);
    }
}

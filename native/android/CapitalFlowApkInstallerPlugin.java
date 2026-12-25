package com.socrateslever.capitalflow;

import android.app.PendingIntent;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.content.IntentSender;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.PluginMethod;
import java.io.File;
import java.io.ByteArrayOutputStream;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Downloads the official *signed* APK within CapitalFlow (no external browser).
 * Revalidates SHA-256, package identity, versionCode and signing certificate.
 * Installation is staged using PackageInstaller.Session and still requires
 * Android can install a self-update without another confirmation on eligible
 * devices. If it requires a system confirmation, the receiver presents it.
 * All outcomes are reported instead of assuming that launch means success.
 */
@CapacitorPlugin(name = "CapitalFlowApkInstaller")
public final class CapitalFlowApkInstallerPlugin extends Plugin {
    private static final String RELEASE_BASE =
        "https://github.com/socrateslever1/CapitalFlow/releases/download/android-signed-beta/";
    private static final String RELEASE =
        "https://github.com/socrateslever1/CapitalFlow/releases/download/android-signed-beta/CapitalFlow-Android.apk";
    private static final String MANIFEST =
        "https://github.com/socrateslever1/CapitalFlow/releases/download/android-signed-beta/android-update.json";
    private static final String PUBLIC_VERSION_ENDPOINT = "https://capflow.pages.dev/api/android/version";
    private static final String MANIFEST_MIRROR = PUBLIC_VERSION_ENDPOINT;
    private static final String APPLICATION_ID = "com.socrateslever.capitalflow";
    private static final String CHANNEL = "android-signed-beta";
    // Public permanent certificate of the official APK (inside every APK).
    private static final String CERTIFICATE_SHA256 =
        "d878990798ba77e325ac3385b571fa24fa589eed358cada6705ab8ab5363ae5d";
    private static final long MAX_BYTES = 150L * 1024L * 1024L;
    private static final int MAX_DOWNLOAD_ATTEMPTS = 3;
    private static final AtomicBoolean downloading = new AtomicBoolean(false);
    private static final String CACHE_PREFS = "capitalflow-verified-update";
    private static final int UPDATE_NOTICE = 17240;
    private static final String UPDATE_CHANNEL = "capitalflow_app_updates";

    private static final class AssetNotFoundException extends IOException {
        AssetNotFoundException() { super("Release asset not found"); }
    }

    /** Falha com código público próprio (ex.: STORAGE), sem vazar detalhe. */
    private static final class UpdateFailureException extends IOException {
        final String code;
        UpdateFailureException(String code, String message) { super(message); this.code = code; }
    }

    private static volatile CapitalFlowApkInstallerPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    interface ProgressListener {
        void onProgress(long downloadedBytes, long totalBytes, boolean verifying);
    }

    private static String versionedReleaseUrl(int versionCode) {
        if (versionCode <= 0) return RELEASE;
        return RELEASE_BASE + "CapitalFlow-Android-" + versionCode + ".apk";
    }

    @PluginMethod
    public void consumeInstallStatus(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(
            CapitalFlowInstallStatusReceiver.PREFS, Context.MODE_PRIVATE);
        String stage = prefs.getString("stage", "IDLE");
        String message = prefs.getString("message", "");
        JSObject result = new JSObject();
        result.put("stage", stage);
        result.put("message", message);
        if ("ERROR".equals(stage) || "SUCCESS".equals(stage)) {
            prefs.edit().putString("stage", "IDLE").remove("message").apply();
        }
        call.resolve(result);
    }

    private void recordStatus(String stage, String message) {
        CapitalFlowInstallStatusReceiver.record(getContext(), stage, message);
    }

    private static SharedPreferences cachePrefs(Context context) {
        return context.getSharedPreferences(CACHE_PREFS, Context.MODE_PRIVATE);
    }

    /**
     * Estado visível e persistido da atualização (sino antes do download).
     * Detectar versão maior grava "detected" antes de baixar; progresso,
     * pronta e erro mudam o estágio do mesmo registro. Erro nunca é
     * apagado por uma nova checagem — só "Tentar de novo" ou versão
     * ainda mais nova saem dele.
     */
    private static final Object STATE_LOCK = new Object();

    private static String stateStage(SharedPreferences prefs) {
        return prefs.getString("state_stage", "");
    }

    private static long stateVersion(SharedPreferences prefs) {
        return prefs.getLong("state_code", 0);
    }

    private static boolean isPreservedStage(String stage) {
        return "error".equals(stage) || "ready".equals(stage)
            || "installing".equals(stage) || "awaiting-confirmation".equals(stage)
            || "downloading".equals(stage) || "verifying".equals(stage);
    }

    private static void recordState(Context context, UpdateManifest manifest, String stage,
            long downloadedBytes, long totalBytes, String errorCode, String errorPhase,
            boolean verified) {
        synchronized (STATE_LOCK) {
            SharedPreferences prefs = cachePrefs(context);
            SharedPreferences.Editor editor = prefs.edit();
            if (manifest != null) {
                editor.putLong("state_code", manifest.versionCode)
                    .putString("state_version_name", manifest.versionName)
                    .putLong("state_size", manifest.size)
                    .putString("state_sha", manifest.sha256)
                    .putString("state_cert", manifest.certificateSha256);
                if (manifest.changelog != null && !manifest.changelog.isEmpty()) {
                    editor.putString("state_changelog", manifest.changelog);
                } else if (stateVersion(prefs) != manifest.versionCode) {
                    editor.remove("state_changelog");
                }
            }
            editor.putString("state_stage", stage)
                .putLong("state_downloaded", Math.max(0, downloadedBytes))
                .putLong("state_total", Math.max(0, totalBytes))
                .putString("state_error_code", errorCode == null ? "" : errorCode)
                .putString("state_error_phase", errorPhase == null ? "" : errorPhase)
                .putBoolean("state_verified", verified)
                .putLong("state_updated_at", System.currentTimeMillis())
                .apply();
        }
        emitState(context);
    }

    /** Detecção: preserva erro/pronta da mesma versão; versão nova recomeça. */
    private static String recordDetected(Context context, UpdateManifest manifest) {
        SharedPreferences prefs = cachePrefs(context);
        String previousStage = stateStage(prefs);
        if (stateVersion(prefs) == manifest.versionCode && isPreservedStage(previousStage)) {
            recordState(context, manifest, previousStage,
                prefs.getLong("state_downloaded", 0),
                manifest.size > 0 ? manifest.size : prefs.getLong("state_total", 0),
                prefs.getString("state_error_code", ""),
                prefs.getString("state_error_phase", ""),
                prefs.getBoolean("state_verified", false));
            return previousStage;
        }
        recordState(context, manifest, "detected", 0, manifest.size, "", "", false);
        return "detected";
    }

    private static void recordError(Context context, UpdateManifest manifest,
            String errorCode, String errorPhase) {
        SharedPreferences prefs = cachePrefs(context);
        boolean verified = prefs.getBoolean("state_verified", false)
            && manifest != null && stateVersion(prefs) == manifest.versionCode;
        recordState(context, manifest, "error",
            prefs.getLong("state_downloaded", 0),
            manifest != null && manifest.size > 0
                ? manifest.size : prefs.getLong("state_total", 0),
            errorCode, errorPhase, verified);
    }

    private static void clearUpdateState(Context context) {
        synchronized (STATE_LOCK) {
            cachePrefs(context).edit()
                .remove("state_code").remove("state_version_name").remove("state_size")
                .remove("state_sha").remove("state_cert").remove("state_changelog")
                .remove("state_stage").remove("state_downloaded").remove("state_total")
                .remove("state_error_code").remove("state_error_phase")
                .remove("state_verified").remove("state_updated_at")
                .remove("code").remove("sha").remove("cert")
                .remove("versionName").remove("changelog")
                .apply();
        }
        emitState(context);
    }

    private static JSObject stateObject(Context context) {
        SharedPreferences prefs = cachePrefs(context);
        JSObject result = new JSObject();
        String stage = stateStage(prefs);
        result.put("stage", stage.isEmpty() ? "IDLE" : stage);
        result.put("active", downloading.get());
        if (!stage.isEmpty()) {
            result.put("versionCode", stateVersion(prefs));
            result.put("versionName", prefs.getString("state_version_name", ""));
            result.put("size", prefs.getLong("state_size", 0));
            result.put("sha256", prefs.getString("state_sha", ""));
            result.put("certificateSha256", prefs.getString("state_cert", ""));
            result.put("changelog", prefs.getString("state_changelog", ""));
            result.put("downloadedBytes", prefs.getLong("state_downloaded", 0));
            result.put("totalBytes", prefs.getLong("state_total", 0));
            result.put("errorCode", prefs.getString("state_error_code", ""));
            result.put("errorPhase", prefs.getString("state_error_phase", ""));
            result.put("verified", prefs.getBoolean("state_verified", false));
            result.put("updatedAt", prefs.getLong("state_updated_at", 0));
        }
        return result;
    }

    private static void emitState(Context context) {
        CapitalFlowApkInstallerPlugin plugin = instance;
        if (plugin == null) return;
        try {
            plugin.notifyListeners("updateStateChanged", stateObject(context));
        } catch (RuntimeException unavailable) {
            android.util.Log.w("CapitalFlowApk", "State listener unavailable", unavailable);
        }
    }

    /** Resultado do instalador entra no mesmo estado visível persistido. */
    static void recordInstallOutcome(Context context, String stage, String errorCode) {
        SharedPreferences prefs = cachePrefs(context);
        if (stateVersion(prefs) <= 0) return;
        if ("SUCCESS".equals(stage)) {
            clearUpdateState(context);
            return;
        }
        if ("AWAITING_CONFIRMATION".equals(stage)) {
            recordState(context, null, "awaiting-confirmation",
                prefs.getLong("state_total", 0), prefs.getLong("state_total", 0),
                "", "", true);
            return;
        }
        recordState(context, null, "error",
            prefs.getLong("state_total", 0), prefs.getLong("state_total", 0),
            errorCode == null || errorCode.isEmpty() ? "INSTALLATION" : errorCode,
            "install", prefs.getBoolean("state_verified", false));
    }

    @PluginMethod
    public void getUpdateState(PluginCall call) {
        Context context = getContext().getApplicationContext();
        try {
            long installed = installedVersion(context);
            SharedPreferences prefs = cachePrefs(context);
            long code = stateVersion(prefs);
            if (code > 0 && code <= installed) {
                readyFile(context).delete();
                clearUpdateState(context);
            } else if (code > installed && !downloading.get()
                    && ("downloading".equals(stateStage(prefs))
                        || "verifying".equals(stateStage(prefs)))) {
                // App/processo morreu no meio do download: erro visível
                // com "Tentar de novo", nunca silêncio nem sino apagado.
                recordState(context, null, "error",
                    prefs.getLong("state_downloaded", 0),
                    prefs.getLong("state_total", 0),
                    "CONNECTION", "download", false);
            }
        } catch (Exception unavailable) {
            android.util.Log.w("CapitalFlowApk", "Update state unavailable", unavailable);
        }
        call.resolve(stateObject(context));
    }

    private static File readyFile(Context context) {
        return new File(new File(context.getCacheDir(), "capitalflow-apk"), "CapitalFlow-Android.apk");
    }

    private static long installedVersion(Context context) throws Exception {
        PackageInfo info = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode;
    }

    private static String fileDigest(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(file)) {
            byte[] buffer = new byte[64 * 1024];
            int count;
            while ((count = in.read(buffer)) != -1) {
                if (Thread.currentThread().isInterrupted()) throw new IOException("Transfer cancelled");
                digest.update(buffer, 0, count);
            }
        }
        return toHex(digest.digest());
    }

    /** Complete update manifest; incomplete/incompatible data never downloads. */
    private static final class UpdateManifest {
        int versionCode; String versionName; long size;
        String sha256; String certificateSha256; String changelog;
    }

    private static UpdateManifest parseManifest(JSONObject json) throws Exception {
        if (json == null) throw new IllegalStateException("Missing manifest");
        UpdateManifest manifest = new UpdateManifest();
        manifest.versionCode = json.optInt("versionCode", 0);
        manifest.versionName = json.optString("versionName", "");
        manifest.size = json.optLong("size", 0);
        manifest.sha256 = json.optString("sha256", "").toLowerCase(Locale.ROOT);
        manifest.certificateSha256 = json.optString("certificateSha256", "").toLowerCase(Locale.ROOT);
        manifest.changelog = json.optString("changelog", "").trim();
        boolean valid = APPLICATION_ID.equals(json.optString("applicationId"))
            && CHANNEL.equals(json.optString("channel"))
            && RELEASE.equals(json.optString("url"))
            && CERTIFICATE_SHA256.equals(manifest.certificateSha256)
            && manifest.versionCode >= 100001
            && manifest.versionName.equals("1.0." + (manifest.versionCode - 100000))
            && manifest.size >= 100000 && manifest.size <= MAX_BYTES
            && manifest.sha256.matches("[a-f0-9]{64}")
            && json.optString("commit", "").matches("[a-f0-9]{40}")
            && !json.optString("publishedAt", "").isEmpty()
            && !manifest.changelog.isEmpty() && manifest.changelog.length() <= 2000;
        if (!valid) throw new IllegalStateException("Invalid update manifest");
        return manifest;
    }

    private static UpdateManifest fetchManifest() throws Exception {
        Exception failure = null;
        for (String url : new String[] { MANIFEST_MIRROR, MANIFEST }) {
            try {
                return parseManifest(releaseJson(url));
            } catch (Exception unavailable) {
                if (Thread.currentThread().isInterrupted()) throw unavailable;
                failure = unavailable;
            }
        }
        throw failure == null ? new IOException("Manifest unavailable") : failure;
    }

    private static String installedCertificateSha256(Context context) throws Exception {
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
            ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo installed = context.getPackageManager().getPackageInfo(context.getPackageName(), flags);
        Signature[] signatures = signingCertificates(installed);
        if (signatures == null || signatures.length != 1) {
            throw new IllegalStateException("Installed certificate unavailable");
        }
        return toHex(MessageDigest.getInstance("SHA-256").digest(signatures[0].toByteArray()));
    }

    // All callers hold the same process-wide lock. Only a verified APK replaces the cache.
    private static File prepareVerified(Context context, UpdateManifest manifest,
            ProgressListener progress) throws Exception {
        int expectedVersion = manifest.versionCode;
        // Refuse before any download when the published package cannot
        // update this installation (different certificate = debug/other key).
        if (!CERTIFICATE_SHA256.equals(installedCertificateSha256(context)) ||
            !manifest.certificateSha256.equals(installedCertificateSha256(context))) {
            throw new IllegalStateException("Published certificate cannot update this installation");
        }
        File verified = readyFile(context);
        File directory = verified.getParentFile();
        SharedPreferences prefs = cachePrefs(context);
        if (!directory.isDirectory() && !directory.mkdirs()) {
            throw new UpdateFailureException("STORAGE", "Update storage unavailable");
        }
        if (verified.isFile() && expectedVersion > 0 && prefs.getLong("code", 0) == expectedVersion) {
            try {
                String expectedHash = prefs.getString("sha", "");
                if (progress != null) progress.onProgress(manifest.size, manifest.size, true);
                if (expectedHash.matches("[a-f0-9]{64}") &&
                    expectedHash.equals(fileDigest(verified)) &&
                    verifyPackageAndCertificate(context, verified) == expectedVersion) {
                    return verified;
                }
            } catch (Exception invalid) {
                if (Thread.currentThread().isInterrupted()) throw invalid;
                android.util.Log.w("CapitalFlowApk", "Cached update no longer valid", invalid);
            }
        }
        String checksum = manifest.sha256;
        File temp;
        try {
            temp = downloadWithRetries(directory, versionedReleaseUrl(expectedVersion), checksum, manifest.size, progress);
        } catch (AssetNotFoundException legacyRelease) {
            temp = downloadWithRetries(directory, RELEASE, checksum, manifest.size, progress);
        }
        try {
            if (progress != null) progress.onProgress(manifest.size, manifest.size, true);
            long code = verifyPackageAndCertificate(context, temp);
            if (expectedVersion > 0 && code != expectedVersion) {
                throw new IOException("Release changed while downloading");
            }
            if (Thread.currentThread().isInterrupted()) throw new IOException("Transfer cancelled");
            if (!temp.renameTo(verified)) throw new UpdateFailureException("STORAGE", "Could not prepare update");
            if (!prefs.edit().putLong("code", code).putString("sha", checksum)
                    .putString("cert", manifest.certificateSha256)
                    .putString("versionName", manifest.versionName)
                    .putString("changelog", manifest.changelog).commit()) {
                throw new UpdateFailureException("STORAGE", "Could not save verified metadata");
            }
            return verified;
        } finally {
            if (temp.exists()) temp.delete();
        }
    }

    private static void notifyUpdate(Context context, String title, String text) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null || !manager.areNotificationsEnabled()) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                manager.createNotificationChannel(new NotificationChannel(
                    UPDATE_CHANNEL, "Atualizações do CapitalFlow", NotificationManager.IMPORTANCE_DEFAULT));
            }
            Intent intent = new Intent(context, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent tap = PendingIntent.getActivity(context, UPDATE_NOTICE, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(context, UPDATE_CHANNEL) : new Notification.Builder(context);
            manager.notify(UPDATE_NOTICE, builder.setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentTitle(title).setContentText(text)
                .setContentIntent(tap).setOnlyAlertOnce(true).setAutoCancel(true).build());
        } catch (RuntimeException unavailable) {
            android.util.Log.w("CapitalFlowApk", "Notification unavailable", unavailable);
        }
    }

    /** Avisa na detecção, antes do download — não só quando já baixou. */
    private static void notifyDetected(Context context, UpdateManifest manifest) {
        SharedPreferences prefs = cachePrefs(context);
        if (prefs.getLong("notified_detected", 0) == manifest.versionCode) return;
        prefs.edit().putLong("notified_detected", manifest.versionCode).apply();
        notifyUpdate(context, "Atualização disponível",
            "Versão " + manifest.versionName + " encontrada. Abra o sino para acompanhar o download.");
    }

    private static void notifyError(Context context, UpdateManifest manifest, String errorCode) {
        if (manifest == null) return;
        SharedPreferences prefs = cachePrefs(context);
        String key = manifest.versionCode + ":" + errorCode;
        if (key.equals(prefs.getString("notified_error", ""))) return;
        prefs.edit().putString("notified_error", key).apply();
        notifyUpdate(context, "Atualização não concluída",
            "Não foi possível concluir a versão " + manifest.versionName
                + ". Abra o sino e toque em Tentar de novo.");
    }

    private static void notifyReady(Context context, UpdateManifest manifest) {
        long code = manifest.versionCode;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null || !manager.areNotificationsEnabled()) return;
        SharedPreferences prefs = cachePrefs(context);
        if (prefs.getLong("notified", 0) == code) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                manager.createNotificationChannel(new NotificationChannel(
                    UPDATE_CHANNEL, "Atualizações do CapitalFlow", NotificationManager.IMPORTANCE_DEFAULT));
            }
            Intent intent = new Intent(context, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent tap = PendingIntent.getActivity(context, UPDATE_NOTICE, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(context, UPDATE_CHANNEL) : new Notification.Builder(context);
            manager.notify(UPDATE_NOTICE, builder.setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentTitle("Atualização do CapitalFlow")
                .setContentText("Versão " + manifest.versionName + " pronta. Abra o sino para instalar.")
                .setContentIntent(tap).setOnlyAlertOnce(true).setAutoCancel(true).build());
            prefs.edit().putLong("notified", code).apply();
        } catch (RuntimeException unavailable) {
            // The in-app bell remains available even when Android notifications are blocked.
            android.util.Log.w("CapitalFlowApk", "Notification unavailable", unavailable);
        }
    }

    private static JSONObject releaseJson(String initial) throws Exception {
        String url = initial;
        for (int hop = 0; hop < 6; hop++) {
            URL parsed = new URL(url);
            String host = parsed.getHost().toLowerCase(Locale.ROOT);
            if (!"https".equals(parsed.getProtocol()) ||
                !("github.com".equals(host) || "api.github.com".equals(host) ||
                  "capflow.pages.dev".equals(host) || host.endsWith(".githubusercontent.com"))) {
                throw new IllegalStateException("Origem de atualização não autorizada.");
            }
            HttpURLConnection connection = (HttpURLConnection) parsed.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(12000);
            connection.setReadTimeout(12000);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("User-Agent", "CapitalFlow-Android");
            connection.setRequestProperty("Cache-Control", "no-cache");
            try {
                int status = connection.getResponseCode();
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                    String location = connection.getHeaderField("Location");
                    if (location == null) throw new IOException("Redirect without destination");
                    url = new URL(parsed, location).toString();
                    continue;
                }
                if (status != 200) throw new IOException("Release unavailable");
                try (InputStream in = connection.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    byte[] buffer = new byte[8192]; int count;
                    while ((count = in.read(buffer)) != -1) {
                        if (Thread.currentThread().isInterrupted() || out.size() + count > 1024 * 1024)
                            throw new IOException("Invalid release response");
                        out.write(buffer, 0, count);
                    }
                    return new JSONObject(new String(out.toByteArray(), StandardCharsets.UTF_8));
                }
            } finally { connection.disconnect(); }
        }
        throw new IOException("Too many redirects");
    }

    private static ProgressListener progressRecorder(Context context, UpdateManifest manifest) {
        return (downloadedBytes, totalBytes, verifying) -> recordState(context, manifest,
            verifying ? "verifying" : "downloading", downloadedBytes,
            totalBytes > 0 ? totalBytes : manifest.size, "", "", false);
    }

    private static String phaseForError(String code) {
        if ("VALIDATION".equals(code)) return "verification";
        if ("PERMISSION".equals(code)) return "permission";
        return "download";
    }

    static boolean checkPublishedUpdate(Context context) {
        if (!downloading.compareAndSet(false, true)) return true;
        try {
            long installed = installedVersion(context);
            SharedPreferences prefs = cachePrefs(context);
            if ((prefs.getLong("code", 0) > 0 && prefs.getLong("code", 0) <= installed)
                    || (stateVersion(prefs) > 0 && stateVersion(prefs) <= installed)) {
                readyFile(context).delete();
                clearUpdateState(context);
                NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
                if (manager != null) manager.cancel(UPDATE_NOTICE);
            }
            UpdateManifest manifest;
            try {
                manifest = fetchManifest();
            } catch (Exception unavailable) {
                if (Thread.currentThread().isInterrupted()) return false;
                // Sem manifesto completo nada baixa — e a atualização já
                // conhecida continua visível; detectada/baixando vira erro.
                String stage = stateStage(prefs);
                if (stateVersion(prefs) > installed
                        && ("detected".equals(stage) || "downloading".equals(stage)
                            || "verifying".equals(stage))) {
                    recordState(context, null, "error",
                        prefs.getLong("state_downloaded", 0),
                        prefs.getLong("state_total", 0),
                        "CONNECTION", "manifest", false);
                }
                return false;
            }
            if (manifest.versionCode <= installed) {
                if (stateVersion(prefs) > 0 && stateVersion(prefs) <= installed) {
                    clearUpdateState(context);
                }
                return true;
            }
            if (Thread.currentThread().isInterrupted()) return false;
            // Sino/notificação ANTES do download; erro anterior da mesma
            // versão é preservado e não reinicia em silêncio.
            String stage = recordDetected(context, manifest);
            notifyDetected(context, manifest);
            if (!"detected".equals(stage)) return true;
            recordState(context, manifest, "downloading", 0, manifest.size, "", "", false);
            try {
                prepareVerified(context, manifest, progressRecorder(context, manifest));
            } catch (Exception failure) {
                if (Thread.currentThread().isInterrupted()) return false;
                String code = publicErrorCode(failure);
                recordError(context, manifest, code, phaseForError(code));
                notifyError(context, manifest, code);
                return false;
            }
            recordState(context, manifest, "ready", manifest.size, manifest.size,
                "", "", true);
            if (!Thread.currentThread().isInterrupted()) notifyReady(context, manifest);
            return true;
        } catch (Exception failure) {
            android.util.Log.w("CapitalFlowApk", "Automatic update deferred", failure);
            return false;
        } finally { downloading.set(false); }
    }

    @PluginMethod
    public void prepareUpdate(PluginCall call) {
        Integer expected = call.getInt("versionCode");
        if (expected == null || expected <= 0) { call.reject("VALIDATION"); return; }
        if (!downloading.compareAndSet(false, true)) { call.reject("BUSY"); return; }
        final Context context = getContext().getApplicationContext();
        Thread worker = new Thread(() -> {
            UpdateManifest manifest = null;
            try {
                manifest = manifestFromCall(call, expected);
                recordDetected(context, manifest);
                notifyDetected(context, manifest);
                recordState(context, manifest, "downloading", 0, manifest.size,
                    "", "", false);
                prepareVerified(context, manifest, progressRecorder(context, manifest));
                recordState(context, manifest, "ready", manifest.size, manifest.size,
                    "", "", true);
                notifyReady(context, manifest);
                JSObject response = new JSObject();
                response.put("stage", "READY");
                response.put("versionCode", expected);
                call.resolve(response);
            } catch (Exception e) {
                String code = publicErrorCode(e);
                android.util.Log.w("CapitalFlowApk", "Update preparation failed visibly", e);
                if (manifest != null) {
                    recordError(context, manifest, code, phaseForError(code));
                    notifyError(context, manifest, code);
                }
                call.reject(code, null, e);
            } finally { downloading.set(false); }
        }, "CapitalFlow-PrepareUpdate");
        worker.start();
    }

    /** Prefer manifest fields validated by the UI; otherwise fetch and match. */
    private static UpdateManifest manifestFromCall(PluginCall call, int expectedVersion) throws Exception {
        String sha = call.getString("sha256", "");
        String cert = call.getString("certificateSha256", "");
        Integer size = call.getInt("size");
        if (expectedVersion > 0 && sha != null && sha.matches("[a-fA-F0-9]{64}") &&
                CERTIFICATE_SHA256.equalsIgnoreCase(cert == null ? "" : cert) &&
                size != null && size >= 100000) {
            UpdateManifest manifest = new UpdateManifest();
            manifest.versionCode = expectedVersion;
            manifest.versionName = "1.0." + (expectedVersion - 100000);
            manifest.size = size.longValue();
            manifest.sha256 = sha.toLowerCase(Locale.ROOT);
            manifest.certificateSha256 = CERTIFICATE_SHA256;
            manifest.changelog = "";
            return manifest;
        }
        UpdateManifest manifest = fetchManifest();
        if (expectedVersion > 0 && manifest.versionCode != expectedVersion) {
            throw new IOException("Release changed while downloading");
        }
        return manifest;
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        if (!downloading.compareAndSet(false, true)) {
            call.reject("BUSY");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                !getContext().getPackageManager().canRequestPackageInstalls()) {
            downloading.set(false);
            Context context = getContext().getApplicationContext();
            SharedPreferences prefs = cachePrefs(context);
            if (stateVersion(prefs) > 0) {
                recordState(context, null, "error",
                    prefs.getLong("state_downloaded", 0),
                    prefs.getLong("state_total", 0),
                    "PERMISSION", "permission",
                    prefs.getBoolean("state_verified", false));
            }
            try {
                Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName()));
                android.app.Activity activity = getActivity();
                if (activity != null) {
                    activity.startActivity(settings);
                } else {
                    settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(settings);
                }
                call.reject("PERMISSION");
            } catch (ActivityNotFoundException e) {
                call.reject("INSTALLATION_BLOCKED", null, e);
            }
            return;
        }
        Integer expected = call.getInt("versionCode");
        Thread worker = new Thread(() -> {
            Context context = getContext().getApplicationContext();
            UpdateManifest manifest = null;
            boolean staging = false;
            try {
                manifest = manifestFromCall(call, expected == null ? 0 : expected);
                recordDetected(context, manifest);
                notifyDetected(context, manifest);
                recordState(context, manifest, "downloading", 0, manifest.size,
                    "", "", false);
                File verified = prepareVerified(context, manifest,
                    progressRecorder(context, manifest));
                recordState(context, manifest, "ready", manifest.size, manifest.size,
                    "", "", true);
                recordStatus("STAGING", "Preparando atualização validada no Android.");
                recordState(context, manifest, "installing", manifest.size,
                    manifest.size, "", "", true);
                staging = true;
                stageAndCommit(verified);
                JSObject response = new JSObject();
                response.put("stage", "INSTALLING");
                call.resolve(response);
            } catch (Exception e) {
                String code = publicErrorCode(e);
                android.util.Log.e("CapitalFlowApk", "Falha interna durante a atualização", e);
                recordStatus("ERROR", code);
                if (manifest != null) {
                    recordError(context, manifest, code,
                        staging ? "install" : phaseForError(code));
                    notifyError(context, manifest, code);
                }
                call.reject(code, null, e);
            } finally { downloading.set(false); }
        }, "CapitalFlow-SignedApk");
        worker.start();
    }

    /**
     * Stage the verified package in Android's supported installation API.
     * ACTION_VIEW cannot report installer errors and was previously treated as
     * success merely because the Android installer screen had opened.
     */
    private void stageAndCommit(File verified) throws Exception {
        PackageInstaller installer = getContext().getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
            PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(getContext().getPackageName());
        params.setSize(verified.length());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // User already requested this self-update. Android may install it
            // without another prompt if OS/target/install ownership allows.
            // Otherwise STATUS_PENDING_USER_ACTION triggers standard consent.
            params.setRequireUserAction(
                PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        }
        int sessionId = installer.createSession(params);
        boolean committed = false;
        try {
            try (PackageInstaller.Session session = installer.openSession(sessionId)) {
                try (InputStream source = new FileInputStream(verified);
                     OutputStream destination = session.openWrite(
                         "base.apk", 0, verified.length())) {
                    byte[] buffer = new byte[64 * 1024];
                    int length;
                    while ((length = source.read(buffer)) != -1) {
                        destination.write(buffer, 0, length);
                    }
                    session.fsync(destination);
                }
                Intent callback = new Intent(
                    getContext(), CapitalFlowInstallStatusReceiver.class);
                callback.setAction(CapitalFlowInstallStatusReceiver.ACTION);
                callback.putExtra("session_id", sessionId);
                int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                // Android 12+ requires MUTABLE so the system can fill in the
                // result extras. The target intent stays explicit to our receiver.
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    flags |= PendingIntent.FLAG_MUTABLE;
                }
                PendingIntent pending = PendingIntent.getBroadcast(
                    getContext(), sessionId, callback, flags);
                recordStatus("INSTALLING",
                    "Atualização enviada ao Android; confirme apenas se solicitado.");
                session.commit(pending.getIntentSender());
                committed = true;
            }
        } finally {
            if (!committed) {
                installer.abandonSession(sessionId);
            }
        }
    }

    /** Do not expose exception messages, server addresses or Java classes in the interface. */
    private static String publicErrorCode(Exception error) {
        if (error instanceof UpdateFailureException) {
            return ((UpdateFailureException) error).code;
        }
        if (error instanceof IOException) return "CONNECTION";
        if (error instanceof SecurityException || error instanceof IllegalStateException) return "VALIDATION";
        return "INSTALLATION";
    }

    /**
     * A truncated or interrupted connection must restart with a new temporary
     * file and a new digest. Never resume an unverified partial installation.
     * Integrity and signing failures are fatal and never retried as network errors.
     */
    private static File downloadWithRetries(File directory, String apkUrl, String checksum,
            long expectedSize, ProgressListener progress) throws Exception {
        for (int attempt = 1; attempt <= MAX_DOWNLOAD_ATTEMPTS; attempt++) {
            File temp = File.createTempFile("download-", ".apk", directory);
            try {
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                long count = 0;
                long lastReported = 0;
                if (progress != null) progress.onProgress(0, expectedSize, false);
                HttpURLConnection connection = connect(apkUrl);
                try (InputStream input = connection.getInputStream();
                     FileOutputStream output = new FileOutputStream(temp)) {
                    long expectedLength = connection.getContentLengthLong();
                    byte[] buffer = new byte[64 * 1024];
                    int bytesRead;
                    while ((bytesRead = input.read(buffer)) != -1) {
                        if (Thread.currentThread().isInterrupted()) throw new IOException("Transfer cancelled");
                        count += bytesRead;
                        if (count > MAX_BYTES) throw new SecurityException("Exceeded maximum permitted length");
                        output.write(buffer, 0, bytesRead);
                        digest.update(buffer, 0, bytesRead);
                        if (progress != null && (count - lastReported >= 262144
                                || count == expectedSize)) {
                            lastReported = count;
                            progress.onProgress(count, expectedSize, false);
                        }
                    }
                    output.getFD().sync();
                    if (expectedLength > 0 && count != expectedLength) {
                        throw new IOException("Incomplete response");
                    }
                } finally {
                    connection.disconnect();
                }
                if (count < 100_000) throw new IOException("Incomplete installer");
                if (expectedSize > 0 && count != expectedSize) {
                    throw new SecurityException("Size mismatch");
                }
                String actual = toHex(digest.digest());
                if (!actual.equals(checksum)) throw new SecurityException("Checksum mismatch");
                return temp;
            } catch (AssetNotFoundException missing) {
                if (temp.exists() && !temp.delete()) {
                    android.util.Log.w("CapitalFlowApk", "Temporary download cleanup failed");
                }
                throw missing;
            } catch (IOException transientFailure) {
                if (temp.exists() && !temp.delete()) {
                    android.util.Log.w("CapitalFlowApk", "Temporary download cleanup failed");
                }
                android.util.Log.w("CapitalFlowApk", "Transfer interrupted; attempt " + attempt, transientFailure);
                if (Thread.currentThread().isInterrupted() || attempt == MAX_DOWNLOAD_ATTEMPTS) throw transientFailure;
                try {
                    Thread.sleep(1000L * attempt);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    throw new IOException("Transfer cancelled", interrupted);
                }
            } catch (Exception failure) {
                if (temp.exists() && !temp.delete()) {
                    android.util.Log.w("CapitalFlowApk", "Temporary download cleanup failed");
                }
                throw failure;
            }
        }
        throw new IOException("Download could not be completed");
    }


    private static HttpURLConnection connect(String initial) throws Exception {
        String url = initial;
        for (int i=0; i<6; i++) {
            URL parsed = new URL(url);
            String host = parsed.getHost().toLowerCase(Locale.ROOT);
            if (!"https".equals(parsed.getProtocol()) ||
                !("github.com".equals(host) || host.endsWith(".githubusercontent.com"))) {
                throw new IllegalStateException("Origem do instalador não autorizada.");
            }
            HttpURLConnection connection = (HttpURLConnection) parsed.openConnection();
            connection.setConnectTimeout(15_000);
            connection.setReadTimeout(60_000);
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setRequestProperty("Cache-Control", "no-cache");
            connection.setRequestProperty("Accept", "application/octet-stream");
            int status = connection.getResponseCode();
            if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                String location = connection.getHeaderField("Location");
                connection.disconnect();
                if (location == null) throw new IllegalStateException("Redirecionamento sem destino.");
                url = new URL(parsed, location).toString();
                continue;
            }
            if (status != 200) {
                connection.disconnect();
                if (status == 404) {
                    throw new AssetNotFoundException();
                }
                if (status == 408 || status == 429 || status >= 500) {
                    throw new IOException("Temporary server failure");
                }
                throw new IllegalStateException("Unexpected server response");
            }
            long length = connection.getContentLengthLong();
            if (length > MAX_BYTES) {
                connection.disconnect();
                throw new IllegalStateException("Arquivo maior que o permitido.");
            }
            return connection;
        }
        throw new IllegalStateException("Excesso de redirecionamentos ao baixar atualização.");
    }

    private static long verifyPackageAndCertificate(Context context, File apk) throws Exception {
        PackageManager pm = context.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
            ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo downloaded = pm.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
        if (downloaded == null || !context.getPackageName().equals(downloaded.packageName)) {
            throw new IllegalStateException("O APK não pertence ao CapitalFlow instalado.");
        }
        PackageInfo installed = pm.getPackageInfo(context.getPackageName(), flags);
        long nextVersion = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
            ? downloaded.getLongVersionCode() : downloaded.versionCode;
        long currentVersion = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
            ? installed.getLongVersionCode() : installed.versionCode;
        if (nextVersion <= currentVersion) {
            throw new IllegalStateException("Esta atualização não é mais recente que o aplicativo instalado.");
        }
        Signature[] original = signingCertificates(installed);
        Signature[] candidate = signingCertificates(downloaded);
        if (original == null || candidate == null || original.length != 1 || candidate.length != 1 ||
            !MessageDigest.isEqual(original[0].toByteArray(), candidate[0].toByteArray())) {
            throw new IllegalStateException("O APK não possui o certificado oficial desta instalação.");
        }
        return nextVersion;
    }

    private static Signature[] signingCertificates(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners();
        }
        return info.signatures;
    }

    private static String toHex(byte[] data) {
        StringBuilder hex = new StringBuilder(data.length * 2);
        for (byte value : data) hex.append(String.format(Locale.ROOT, "%02x", value & 0xff));
        return hex.toString();
    }
}

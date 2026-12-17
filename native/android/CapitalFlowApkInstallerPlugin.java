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
import org.json.JSONArray;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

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
    private static final String PUBLIC_VERSION_ENDPOINT =
        "https://capflow.pages.dev/api/android/version";
    private static final long MAX_BYTES = 150L * 1024L * 1024L;
    private static final int MAX_DOWNLOAD_ATTEMPTS = 3;
    private static final AtomicBoolean downloading = new AtomicBoolean(false);
    private static final String CACHE_PREFS = "capitalflow-verified-update";
    private static final int UPDATE_NOTICE = 17240;
    private static final String UPDATE_CHANNEL = "capitalflow_app_updates";

    private static final class AssetNotFoundException extends IOException {
        AssetNotFoundException() { super("Release asset not found"); }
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

    // All callers hold the same process-wide lock. Only a verified APK replaces the cache.
    private static File prepareVerified(Context context, int expectedVersion) throws Exception {
        File verified = readyFile(context);
        File directory = verified.getParentFile();
        SharedPreferences prefs = cachePrefs(context);
        if (!directory.isDirectory() && !directory.mkdirs()) {
            throw new IOException("Update storage unavailable");
        }
        if (verified.isFile() && expectedVersion > 0 && prefs.getLong("code", 0) == expectedVersion) {
            try {
                String expectedHash = prefs.getString("sha", "");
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
        String targetUrl = RELEASE;
        String checksum;
        if (expectedVersion > 0) {
            String immutableUrl = versionedReleaseUrl(expectedVersion);
            try {
                checksum = downloadChecksum(immutableUrl);
                targetUrl = immutableUrl;
            } catch (AssetNotFoundException legacyRelease) {
                checksum = downloadChecksum(RELEASE);
            }
        } else {
            checksum = downloadChecksum(RELEASE);
        }
        File temp;
        try {
            temp = downloadWithRetries(directory, targetUrl, checksum);
        } catch (AssetNotFoundException legacyRelease) {
            if (RELEASE.equals(targetUrl)) throw legacyRelease;
            checksum = downloadChecksum(RELEASE);
            temp = downloadWithRetries(directory, RELEASE, checksum);
        }
        try {
            long code = verifyPackageAndCertificate(context, temp);
            if (expectedVersion > 0 && code != expectedVersion) {
                throw new IOException("Release changed while downloading");
            }
            if (Thread.currentThread().isInterrupted()) throw new IOException("Transfer cancelled");
            if (!temp.renameTo(verified)) throw new IOException("Could not prepare update");
            if (!prefs.edit().putLong("code", code).putString("sha", checksum).commit()) {
                throw new IOException("Could not save verified metadata");
            }
            return verified;
        } finally {
            if (temp.exists()) temp.delete();
        }
    }

    private static void notifyReady(Context context, long code) {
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
                .setContentText("Atualização pronta. Abra o sino para instalar.")
                .setContentIntent(tap).setOnlyAlertOnce(true).setAutoCancel(true).build());
            prefs.edit().putLong("notified", code).apply();
        } catch (RuntimeException unavailable) {
            // The in-app bell remains available even when Android notifications are blocked.
            android.util.Log.w("CapitalFlowApk", "Notification unavailable", unavailable);
        }
    }

    private static JSONObject releaseJson(String url) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(12000);
        connection.setReadTimeout(12000);
        connection.setUseCaches(false);
        connection.setRequestProperty("Accept", "application/json");
        connection.setRequestProperty("User-Agent", "CapitalFlow-Android");
        connection.setRequestProperty("Cache-Control", "no-cache");
        try {
            if (connection.getResponseCode() != 200) throw new IOException("Release unavailable");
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

    private static int releaseCode(JSONObject release, boolean direct) throws Exception {
        if (release.optBoolean("draft")) throw new IOException("Draft release");
        Matcher version = Pattern.compile("versionCode:\\s*(\\d+)").matcher(release.optString("body"));
        if (!version.find()) throw new IOException("Missing version");
        int code = Integer.parseInt(version.group(1));
        JSONArray assets = release.getJSONArray("assets");
        boolean apk = false, checksum = !direct;
        for (int i = 0; i < assets.length(); i++) {
            JSONObject item = assets.getJSONObject(i);
            if ("CapitalFlow-Android.apk".equals(item.optString("name")) &&
                RELEASE.equals(item.optString("browser_download_url")) &&
                (!direct || ("uploaded".equals(item.optString("state")) && item.optLong("size") > 0))) apk = true;
            if ("CapitalFlow-Android.apk.sha256".equals(item.optString("name")) &&
                "uploaded".equals(item.optString("state"))) checksum = true;
        }
        if (code <= 0 || !apk || !checksum) throw new IOException("Incomplete release");
        return code;
    }

    static boolean checkPublishedUpdate(Context context) {
        if (!downloading.compareAndSet(false, true)) return true;
        try {
            long installed = installedVersion(context);
            SharedPreferences prefs = cachePrefs(context);
            if (prefs.getLong("code", 0) > 0 && prefs.getLong("code", 0) <= installed) {
                readyFile(context).delete();
                prefs.edit().clear().apply();
                NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
                if (manager != null) manager.cancel(UPDATE_NOTICE);
            }
            int latest = 0;
            try {
                latest = releaseCode(releaseJson("https://api.github.com/repos/socrateslever1/CapitalFlow/releases/tags/android-signed-beta"), true);
            } catch (Exception unavailable) {
                if (Thread.currentThread().isInterrupted()) return false;
            }
            try {
                latest = Math.max(latest, releaseCode(releaseJson(PUBLIC_VERSION_ENDPOINT), false));
            } catch (Exception unavailable) {
                if (Thread.currentThread().isInterrupted()) return false;
            }
            if (latest <= 0) return false;
            if (latest > installed && !Thread.currentThread().isInterrupted()) {
                prepareVerified(context, latest);
                if (!Thread.currentThread().isInterrupted()) notifyReady(context, latest);
            }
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
            try {
                prepareVerified(context, expected);
                notifyReady(context, expected);
                JSObject response = new JSObject();
                response.put("stage", "READY");
                response.put("versionCode", expected);
                call.resolve(response);
            } catch (Exception e) {
                android.util.Log.w("CapitalFlowApk", "Automatic preparation deferred", e);
                call.reject(publicErrorCode(e), null, e);
            } finally { downloading.set(false); }
        }, "CapitalFlow-PrepareUpdate");
        worker.start();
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
            try {
                File verified = prepareVerified(getContext().getApplicationContext(), expected == null ? 0 : expected);
                recordStatus("STAGING", "Preparando atualização validada no Android.");
                stageAndCommit(verified);
                JSObject response = new JSObject();
                response.put("stage", "INSTALLING");
                call.resolve(response);
            } catch (Exception e) {
                String code = publicErrorCode(e);
                android.util.Log.e("CapitalFlowApk", "Falha interna durante a atualização", e);
                recordStatus("ERROR", code);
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
        if (error instanceof IOException) return "CONNECTION";
        if (error instanceof SecurityException || error instanceof IllegalStateException) return "VALIDATION";
        return "INSTALLATION";
    }

    /**
     * A truncated or interrupted connection must restart with a new temporary
     * file and a new digest. Never resume an unverified partial installation.
     * Integrity and signing failures are fatal and never retried as network errors.
     */
    private static File downloadWithRetries(File directory, String apkUrl, String checksum) throws Exception {
        for (int attempt = 1; attempt <= MAX_DOWNLOAD_ATTEMPTS; attempt++) {
            File temp = File.createTempFile("download-", ".apk", directory);
            try {
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                long count = 0;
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
                    }
                    output.getFD().sync();
                    if (expectedLength > 0 && count != expectedLength) {
                        throw new IOException("Incomplete response");
                    }
                } finally {
                    connection.disconnect();
                }
                if (count < 100_000) throw new IOException("Incomplete installer");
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

    private static String downloadChecksum(String apkUrl) throws Exception {
        HttpURLConnection conn = connect(apkUrl + ".sha256");
        try (InputStream stream = conn.getInputStream()) {
            byte[] bytes = new byte[1024];
            int length = 0, n;
            while (length < bytes.length && (n = stream.read(bytes, length, bytes.length-length)) != -1) {
                length += n;
            }
            String response = new String(bytes, 0, length, StandardCharsets.US_ASCII);
            Matcher match = Pattern.compile("(?i)^\\s*([a-f0-9]{64})(?=\\s|$)").matcher(response);
            if (!match.find()) throw new IllegalStateException("O resumo SHA-256 oficial não está disponível.");
            return match.group(1).toLowerCase(Locale.ROOT);
        } finally {conn.disconnect();}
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

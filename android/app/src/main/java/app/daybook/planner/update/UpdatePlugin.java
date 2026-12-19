package app.daybook.planner.update;

import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * OnedeskUpdate: installs a new version of Onedesk from its GitHub release
 * (src/platform/updates.js finds it). Downloads only from GitHub over HTTPS, and hands the file to
 * Android's installer only if it is Onedesk, newer, and signed with the same key as this copy.
 */
@CapacitorPlugin(name = "DaybookUpdate")
public class UpdatePlugin extends Plugin {

    private static final int MAX_REDIRECTS = 5;
    private static final long MAX_BYTES = 200L * 1024 * 1024;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    @Override
    public void load() {
        // A downloaded update is not needed once it is installed (or was turned down).
        File[] old = updatesDir().listFiles();
        if (old != null) for (File f : old) f.delete();
    }

    /** Payment apps (UPI) asked for by the Razorpay checkout open on the phone; see PaymentLinks. */
    @Override
    public Boolean shouldOverrideLoad(Uri url) {
        return PaymentLinks.open(getContext(), url);
    }

    private File updatesDir() {
        return new File(getContext().getCacheDir(), "updates");
    }

    private PackageInfo self() throws PackageManager.NameNotFoundException {
        return getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), signingFlags());
    }

    @SuppressWarnings("deprecation")
    private static int signingFlags() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
    }

    @SuppressWarnings("deprecation")
    private static long versionCode(PackageInfo info) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode;
    }

    @SuppressWarnings("deprecation")
    private static Signature[] signers(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners();
        }
        return info.signatures;
    }

    /** This copy's version, and whether Android lets it install updates without asking first. */
    @PluginMethod
    public void info(PluginCall call) {
        try {
            PackageInfo info = self();
            JSObject result = new JSObject();
            result.put("version", info.versionName);
            result.put("build", versionCode(info));
            result.put("debug", debuggable());
            result.put("canInstall", Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getContext().getPackageManager().canRequestPackageInstalls());
            call.resolve(result);
        } catch (PackageManager.NameNotFoundException e) {
            call.reject("Couldn't read Onedesk's version.");
        }
    }

    /** Downloads {url} and opens Android's installer. Progress arrives as "downloadProgress" {percent}. */
    @PluginMethod
    public void install(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !allowed(Uri.parse(url), debuggable())) {
            call.reject("Updates are only downloaded from Onedesk's GitHub releases.");
            return;
        }
        worker.execute(() -> {
            try {
                File apk = download(url);
                check(apk);
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
                Intent intent = new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "The update couldn't be downloaded." : e.getMessage());
            }
        });
    }

    private boolean debuggable() {
        return (getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
    }

    /**
     * GitHub serves release files from github.com, then redirects to its download hosts.
     * Debug builds may also use the computer they are tested from (10.0.2.2, or localhost through
     * adb reverse).
     */
    private static boolean allowed(Uri uri, boolean debug) {
        String host = uri.getHost();
        if (host == null) return false;
        if (debug && "http".equals(uri.getScheme()) && (host.equals("10.0.2.2") || host.equals("localhost"))) return true;
        return "https".equals(uri.getScheme()) && (host.equals("github.com") || host.endsWith(".githubusercontent.com"));
    }

    private File download(String address) throws IOException {
        File dir = updatesDir();
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("There's no room to download the update.");
        File apk = new File(dir, "Daybook-update.apk");

        HttpURLConnection connection = null;
        String next = address;
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            if (!allowed(Uri.parse(next), debuggable())) throw new IOException("The update link led somewhere other than GitHub.");
            connection = (HttpURLConnection) new URL(next).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(30000);
            int status = connection.getResponseCode();
            if (status >= 300 && status < 400) {
                next = new URL(new URL(next), connection.getHeaderField("Location")).toString();
                connection.disconnect();
                connection = null;
                continue;
            }
            if (status != 200) throw new IOException("GitHub answered " + status + " for the update.");
            break;
        }
        if (connection == null) throw new IOException("Too many redirects while downloading the update.");

        long total = connection.getContentLengthLong();
        if (total > MAX_BYTES) throw new IOException("The update is too large.");
        try (InputStream in = connection.getInputStream(); OutputStream out = new FileOutputStream(apk)) {
            byte[] buffer = new byte[64 * 1024];
            long done = 0;
            int lastPercent = -1;
            int read;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
                done += read;
                if (done > MAX_BYTES) throw new IOException("The update is too large.");
                int percent = total > 0 ? (int) (done * 100 / total) : -1;
                if (percent != lastPercent) {
                    lastPercent = percent;
                    JSObject progress = new JSObject();
                    progress.put("percent", percent);
                    notifyListeners("downloadProgress", progress);
                }
            }
        } finally {
            connection.disconnect();
        }
        return apk;
    }

    /** The file must be Onedesk, newer than this copy, and signed with the same key. */
    private void check(File apk) throws Exception {
        PackageManager pm = getContext().getPackageManager();
        PackageInfo update = pm.getPackageArchiveInfo(apk.getPath(), signingFlags());
        if (update == null) throw new IOException("The download isn't a valid app. Try again.");
        PackageInfo current = self();
        if (!current.packageName.equals(update.packageName)) throw new IOException("The download isn't Onedesk.");
        if (versionCode(update) <= versionCode(current)) throw new IOException("You already have this version or a newer one.");
        Signature[] theirs = signers(update);
        Signature[] ours = signers(current);
        // Some Android versions don't report an archive's signer; the installer checks it then.
        if (theirs != null && theirs.length > 0 && ours != null && !Arrays.equals(theirs, ours)) {
            throw new IOException("This update isn't signed by Onedesk's key, so it wasn't installed.");
        }
    }
}

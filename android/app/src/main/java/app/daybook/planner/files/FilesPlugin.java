package app.daybook.planner.files;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * OnedeskFiles: saves a file where you choose, with Android's own "save" screen (src/platform/files.js).
 * Browser downloads do nothing inside an Android app. Also opens a file in the app that shows it.
 */
@CapacitorPlugin(name = "DaybookFiles")
public class FilesPlugin extends Plugin {

    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    private File waiting() {
        return new File(getContext().getCacheDir(), "file-to-save");
    }

    /** {name, type, data: base64}. Resolves {saved: false} when you leave the screen without saving. */
    @PluginMethod
    public void save(PluginCall call) {
        String name = call.getString("name");
        String data = call.getString("data");
        if (name == null || data == null) {
            call.reject("Nothing to save.");
            return;
        }
        // The file waits on disk: Android can't carry a large one along while the save screen is open.
        call.getData().remove("data");
        try (OutputStream out = new FileOutputStream(waiting())) {
            out.write(Base64.decode(data, Base64.DEFAULT));
        } catch (IOException | IllegalArgumentException e) {
            call.reject("The file couldn't be prepared: " + e.getMessage());
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("type", "application/octet-stream"))
            .putExtra(Intent.EXTRA_TITLE, name);
        try {
            startActivityForResult(call, intent, "placeChosen");
        } catch (ActivityNotFoundException e) {
            call.reject("This phone has no app for saving files.");
        }
    }

    /**
     * {name, type, data: base64}: opens the file in the phone's app for it (Photos, a PDF viewer, Excel...).
     * Rejects with code "NO_APP" when no app on the phone opens that kind of file.
     */
    /**
     * Opens a web address in the phone's default browser, not in the app of that site (YouTube, Maps...), and an email
     * address in the mail app.
     */
    @PluginMethod
    public void openLink(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.matches("(?i)^(https?://|mailto:).+")) {
            call.reject("Not a web address.");
            return;
        }
        Uri address = Uri.parse(url).normalizeScheme();
        if ("mailto".equals(address.getScheme())) {
            try {
                getActivity().startActivity(new Intent(Intent.ACTION_SENDTO, address).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                call.resolve();
            } catch (ActivityNotFoundException e) {
                call.reject("This phone has no mail app.", "NO_APP");
            }
            return;
        }
        // The selector picks the app by "opens any web address", which only browsers do.
        Intent open = new Intent(Intent.ACTION_VIEW, address).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        Intent browser = new Intent(open);
        browser.setSelector(new Intent(Intent.ACTION_VIEW, Uri.fromParts("http", "", null)).addCategory(Intent.CATEGORY_BROWSABLE));
        try {
            getActivity().startActivity(browser);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            try {
                getActivity().startActivity(open);
                call.resolve();
            } catch (ActivityNotFoundException none) {
                call.reject("No browser on this phone opens it.", "NO_APP");
            }
        }
    }

    @PluginMethod
    public void open(PluginCall call) {
        String name = call.getString("name");
        String data = call.getString("data");
        String type = call.getString("type", "");
        if (name == null || data == null) {
            call.reject("Nothing to open.");
            return;
        }
        File folder = new File(getContext().getCacheDir(), "opened");
        File[] old = folder.listFiles();
        if (old != null) for (File f : old) f.delete();
        folder.mkdirs();
        File file = new File(folder, new File(name).getName());
        try (OutputStream out = new FileOutputStream(file)) {
            out.write(Base64.decode(data, Base64.DEFAULT));
        } catch (IOException | IllegalArgumentException e) {
            call.reject("The file couldn't be prepared: " + e.getMessage());
            return;
        }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
        Intent view = new Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, type == null || type.isEmpty() ? "*/*" : type)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getActivity().startActivity(view);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No app on this phone opens this kind of file.", "NO_APP");
        }
    }

    /**
     * The Share button: {title, and either text or files: [{name, type, data (base64)}]}. Opens the
     * phone's own Share screen (WhatsApp, Gmail, Nearby Share...). Resolves once the screen is up.
     */
    @PluginMethod
    public void share(PluginCall call) {
        String title = call.getString("title", "Onedesk");
        String text = call.getString("text");
        JSArray list = call.getArray("files");
        Intent send;
        if (text != null) {
            send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text).putExtra(Intent.EXTRA_SUBJECT, title);
        } else if (list != null && list.length() > 0) {
            File folder = new File(getContext().getCacheDir(), "shared");
            File[] old = folder.listFiles();
            if (old != null) for (File f : old) f.delete();
            folder.mkdirs();
            ArrayList<Uri> uris = new ArrayList<>();
            ClipData clip = null;
            String sameType = null;
            boolean mixed = false;
            Set<String> used = new HashSet<>();
            try {
                for (int i = 0; i < list.length(); i++) {
                    JSONObject one = list.getJSONObject(i);
                    String name = new File(one.optString("name", "file")).getName();
                    // Two files of the same name both go: the second becomes "name (2).ext".
                    String unique = name;
                    for (int n = 2; !used.add(unique.toLowerCase()); n++) {
                        int dot = name.lastIndexOf('.');
                        unique = dot > 0 ? name.substring(0, dot) + " (" + n + ")" + name.substring(dot) : name + " (" + n + ")";
                    }
                    File file = new File(folder, unique);
                    try (OutputStream out = new FileOutputStream(file)) {
                        out.write(Base64.decode(one.optString("data", ""), Base64.DEFAULT));
                    }
                    Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
                    uris.add(uri);
                    if (clip == null) clip = ClipData.newRawUri(unique, uri);
                    else clip.addItem(new ClipData.Item(uri));
                    String type = one.optString("type", "");
                    if (type.isEmpty()) type = "application/octet-stream";
                    if (sameType == null) sameType = type;
                    else if (!sameType.equals(type)) mixed = true;
                }
            } catch (IOException | IllegalArgumentException | JSONException e) {
                call.reject("The files couldn't be prepared: " + e.getMessage());
                return;
            }
            String type = mixed ? "*/*" : sameType;
            send = uris.size() == 1
                ? new Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, uris.get(0))
                : new Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
            send.setType(type).putExtra(Intent.EXTRA_SUBJECT, title).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            // Lets the chosen app read the files (Android hands the permission on through the Share screen).
            send.setClipData(clip);
        } else {
            call.reject("Nothing to share.");
            return;
        }
        try {
            getActivity().startActivity(Intent.createChooser(send, title));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No app on this phone can take it.", "NO_APP");
        }
    }

    @ActivityCallback
    private void placeChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri place = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
        if (place == null) {
            waiting().delete();
            finish(call, false);
            return;
        }
        worker.execute(() -> {
            try (OutputStream out = getContext().getContentResolver().openOutputStream(place, "wt")) {
                if (out == null) throw new IOException("that place can't be written to");
                Files.copy(waiting().toPath(), out);
                out.flush();
            } catch (IOException | RuntimeException e) {
                discard(place);
                call.reject("The file couldn't be saved: " + e.getMessage());
                return;
            } finally {
                waiting().delete();
            }
            finish(call, true);
        });
    }

    private static void finish(PluginCall call, boolean saved) {
        JSObject answer = new JSObject();
        answer.put("saved", saved);
        call.resolve(answer);
    }

    /** Takes away the empty file Android made, so it isn't mistaken for a real one. */
    private void discard(Uri place) {
        try {
            DocumentsContract.deleteDocument(getContext().getContentResolver(), place);
        } catch (Exception ignored) {
            // Not every place lets an app delete.
        }
    }
}

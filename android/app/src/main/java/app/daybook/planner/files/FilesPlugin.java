package app.daybook.planner.files;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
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
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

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
    /** Opens a web address in the phone's browser (the Microsoft sign-in page). */
    @PluginMethod
    public void openLink(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith("https://")) {
            call.reject("Not a web address.");
            return;
        }
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No browser on this phone opens it.", "NO_APP");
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

package app.daybook.planner.files;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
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
 * DaybookFiles: saves a file where you choose, with Android's own "save" screen (src/platform/files.js).
 * Browser downloads do nothing inside an Android app.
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

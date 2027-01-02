package io.github.torgh.divedeck;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.OpenableColumns;
import android.webkit.WebView;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * What a web page can't do by itself on a phone: print (or save as PDF) the screen shown, save a file
 * where the diver says, and take a file another app opens with DiveDeck or shares to it. That file only
 * waits here: the app asks the diver before it imports anything.
 */
@CapacitorPlugin(name = "PhoneTools")
public class PhoneToolsPlugin extends Plugin {

    /** Far more than a log of thousands of dives. */
    private static final long MAX_BYTES = 200L * 1024 * 1024;

    @Override
    public void load() {
        take(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        take(intent);
    }

    private void take(Intent intent) {
        if (intent == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        Uri uri = null;
        if (Intent.ACTION_VIEW.equals(intent.getAction())) uri = intent.getData();
        else if (Intent.ACTION_SEND.equals(intent.getAction())) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) uri = intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
            else uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        }
        // Only what another app lends: a path could point at DiveDeck's own files.
        if (uri == null || !"content".equals(uri.getScheme()) || (getContext().getPackageName() + ".fileprovider").equals(uri.getAuthority())) return;
        // Taken once: the activity made again (a new language) must not ask again.
        intent.setAction(Intent.ACTION_MAIN);
        final Uri from = uri;
        execute(() -> {
            JSObject file = new JSObject();
            try {
                file.put("name", nameOf(from));
                file.put("path", Uri.fromFile(copy(from)).toString());
            } catch (IOException | RuntimeException e) {
                Logger.error("PhoneTools", "The shared file can't be read", e);
                file.put("failed", true);
            }
            notifyListeners("file", file, true);
        });
    }

    private String nameOf(Uri uri) {
        try (Cursor c = getContext().getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (RuntimeException e) {
            // an app that doesn't tell the name
        }
        String last = uri.getLastPathSegment();
        return last == null ? "file" : last;
    }

    /** Into the cache under a name of our own: the other app's is only shown. */
    private File copy(Uri uri) throws IOException {
        File to = new File(getContext().getCacheDir(), "incoming-file");
        try (InputStream in = getContext().getContentResolver().openInputStream(uri); OutputStream out = new FileOutputStream(to)) {
            if (in == null) throw new IOException("nothing to read");
            byte[] part = new byte[64 * 1024];
            long total = 0;
            for (int n; (n = in.read(part)) > 0; ) {
                total += n;
                if (total > MAX_BYTES) throw new IOException("too large");
                out.write(part, 0, n);
            }
        }
        return to;
    }

    /** A file the app left in its cache, saved where the diver says in Android's own window. */
    @PluginMethod
    public void save(PluginCall call) {
        String name = call.getString("name");
        if (name == null || !new File(name).getName().equals(name) || !new File(getContext().getCacheDir(), name).isFile()) {
            call.reject("No such file to save.");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(call, intent, "saveTo");
    }

    @ActivityCallback
    private void saveTo(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri to = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || to == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        execute(() -> {
            // "wt": a longer file chosen to be replaced leaves nothing behind.
            try (InputStream in = new FileInputStream(new File(getContext().getCacheDir(), call.getString("name", ""))); OutputStream out = getContext().getContentResolver().openOutputStream(to, "wt")) {
                if (out == null) throw new IOException("nowhere to write");
                byte[] part = new byte[64 * 1024];
                for (int n; (n = in.read(part)) > 0; ) out.write(part, 0, n);
            } catch (IOException | RuntimeException e) {
                Logger.error("PhoneTools", "The file can't be saved", e);
                call.reject("The file couldn't be saved there.");
                return;
            }
            call.resolve(new JSObject().put("saved", true));
        });
    }

    /** Android's print window with the screen shown; "Save as PDF" is one of its printers. */
    @PluginMethod
    public void print(PluginCall call) {
        String name = call.getString("name", "DiveDeck");
        getActivity().runOnUiThread(() -> {
            PrintManager printer = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
            if (printer == null) {
                call.reject("This phone can't print.");
                return;
            }
            WebView view = getBridge().getWebView();
            printer.print(name, view.createPrintDocumentAdapter(name), new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
            call.resolve();
        });
    }
}

package io.github.torgh.divedeck;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.text.TextUtils;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Signing in to Google Drive again from the phone (mobile/src/drive.ts). Google refuses sign-in inside
 * an app's own web view, so the phone's browser opens it and Google sends the browser back to
 * http://localhost:3001/…, the address DiveDeck on the PC uses with the same OAuth client. Here a
 * socket on the phone itself (127.0.0.1 only) waits for that one request while the sign-in runs. The
 * code in it is of no use without the PKCE verifier, which never leaves the app.
 *
 * It also keeps the new sign-in, encrypted with a key the Android Keystore never gives out, so a
 * backup of the app's files holds nothing usable.
 */
@CapacitorPlugin(name = "DriveSignIn")
public class DriveSignInPlugin extends Plugin {

    private static final int GIVE_UP_MS = 10 * 60 * 1000;
    /** Back in the app without an answer from Google: given this long to come in, then called off. */
    private static final int BACK_MS = 2000;
    private static final String KEY = "divedeck-drive-sign-in";

    private final Handler main = new Handler(Looper.getMainLooper());
    private PluginCall waiting;
    private ServerSocket socket;

    @PluginMethod
    public void signIn(PluginCall call) {
        String url = call.getString("url", "");
        String state = call.getString("state", "");
        String path = call.getString("path", "");
        String done = call.getString("done", "");
        int port = call.getInt("port", 0);
        if (!url.startsWith("https://accounts.google.com/") || state.isEmpty() || path.isEmpty() || port == 0) {
            call.reject("Not a Google sign-in.");
            return;
        }
        finish(null, "cancelled");
        ServerSocket opened;
        try {
            opened = new ServerSocket();
            opened.setReuseAddress(true);
            opened.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), port), 5);
        } catch (IOException e) {
            call.reject("The phone's port " + port + " is taken.", "failed", e);
            return;
        }
        synchronized (this) {
            waiting = call;
            socket = opened;
        }
        new Thread(() -> listen(opened, path, state, done), "drive-sign-in").start();
        try {
            getContext().startService(new Intent(getContext(), SignInService.class).putExtra(SignInService.TEXT, call.getString("waiting", "")));
        } catch (IllegalStateException e) {
            // not allowed now: Google's answer waits until the diver is back in the app
        }
        Intent browser = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        // A Custom Tab over the app, where the browser has them: closing it comes back here.
        Bundle tab = new Bundle();
        tab.putBinder("android.support.customtabs.extra.SESSION", null);
        browser.putExtras(tab);
        try {
            getActivity().startActivity(browser);
        } catch (ActivityNotFoundException e) {
            finish(null, "failed");
        }
    }

    private void listen(ServerSocket on, String path, String state, String done) {
        main.postDelayed(() -> finishOn(on, null, "cancelled"), GIVE_UP_MS);
        while (!on.isClosed()) {
            try (Socket client = on.accept()) {
                client.setSoTimeout(5000);
                BufferedReader in = new BufferedReader(new InputStreamReader(client.getInputStream(), StandardCharsets.US_ASCII));
                String line = in.readLine();
                String[] parts = line == null ? new String[0] : line.split(" ");
                Uri asked = parts.length == 3 && parts[0].equals("GET") ? Uri.parse("http://localhost" + parts[1]) : Uri.EMPTY;
                // Only Google's answer to this sign-in; anything else on the phone gets nothing.
                boolean ours = path.equals(asked.getPath()) && state.equals(asked.getQueryParameter("state"));
                String page = ours
                    ? "<!doctype html><meta name=viewport content='width=device-width'><title>DiveDeck</title><p style='font:18px sans-serif;margin:2rem'>" + TextUtils.htmlEncode(done)
                    : "";
                byte[] body = page.getBytes(StandardCharsets.UTF_8);
                String head = "HTTP/1.1 " + (ours ? "200 OK" : "404 Not Found")
                    + "\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\nContent-Length: " + body.length + "\r\n\r\n";
                client.getOutputStream().write(head.getBytes(StandardCharsets.US_ASCII));
                client.getOutputStream().write(body);
                client.getOutputStream().flush();
                if (!ours) continue;
                JSObject answer = new JSObject();
                answer.put("code", asked.getQueryParameter("code"));
                answer.put("error", asked.getQueryParameter("error"));
                finishOn(on, answer, null);
                comeBack();
            } catch (IOException e) {
                // closed: the sign-in was called off, or one connection broke
            }
        }
    }

    /** Closes the browser's tab over the app. */
    private void comeBack() {
        main.post(() -> {
            Intent app = new Intent(getContext(), MainActivity.class);
            app.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            try {
                getContext().startActivity(app);
            } catch (RuntimeException e) {
                // the page says to go back by hand
            }
        });
    }

    private void finishOn(ServerSocket on, JSObject answer, String why) {
        synchronized (this) {
            if (socket != on) return;
        }
        finish(answer, why);
    }

    private void finish(JSObject answer, String why) {
        PluginCall call;
        synchronized (this) {
            call = waiting;
            waiting = null;
            if (socket != null) {
                try {
                    socket.close();
                } catch (IOException e) {
                    // already closed
                }
            }
            socket = null;
        }
        if (call == null) return;
        getContext().stopService(new Intent(getContext(), SignInService.class));
        if (answer != null) call.resolve(answer);
        else call.reject(why, why);
    }

    /** The diver closed the browser without signing in. */
    @Override
    protected void handleOnResume() {
        ServerSocket now;
        synchronized (this) {
            now = socket;
        }
        if (now != null) main.postDelayed(() -> finishOn(now, null, "cancelled"), BACK_MS);
    }

    @Override
    protected void handleOnDestroy() {
        finish(null, "cancelled");
    }

    private SharedPreferences kept() {
        return getContext().getSharedPreferences("drive-sign-in", Context.MODE_PRIVATE);
    }

    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.getKey(KEY, null) instanceof SecretKey found) return found;
        KeyGenerator maker = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        maker.init(
            new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        );
        return maker.generateKey();
    }

    @PluginMethod
    public void save(PluginCall call) {
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key());
            byte[] iv = cipher.getIV();
            byte[] sealed = cipher.doFinal(call.getString("value", "").getBytes(StandardCharsets.UTF_8));
            byte[] both = Arrays.copyOf(iv, iv.length + sealed.length);
            System.arraycopy(sealed, 0, both, iv.length, sealed.length);
            kept().edit().putString("value", Base64.encodeToString(both, Base64.NO_WRAP)).apply();
            call.resolve();
        } catch (Exception e) {
            call.reject("The sign-in couldn't be kept on the phone.", "failed", e);
        }
    }

    /** What was saved, or null: nothing yet, or a backup from another phone, whose key isn't here. */
    @PluginMethod
    public void read(PluginCall call) {
        JSObject answer = new JSObject();
        try {
            String text = kept().getString("value", null);
            if (text != null) {
                byte[] both = Base64.decode(text, Base64.NO_WRAP);
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, both, 0, 12));
                answer.put("value", new String(cipher.doFinal(both, 12, both.length - 12), StandardCharsets.UTF_8));
            }
        } catch (Exception e) {
            // can't be opened: as if nothing was kept
        }
        call.resolve(answer);
    }
}

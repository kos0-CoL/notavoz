package app.notavoz.mobile;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import androidx.activity.EdgeToEdge;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.util.ArrayList;
import org.json.JSONException;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity implements RecognitionListener {

    private static final int AUDIO_REQUEST = 4701;
    private static final int SPEECH_AUDIO_REQUEST = 4702;
    private static final int EXPORT_REQUEST = 4703;

    private PermissionRequest pendingAudioRequest;
    private String pendingExportContent;
    private String pendingSpeechLanguage;
    private String allowedOrigin;
    private String speechLanguage = "es-ES";
    private SpeechRecognizer recognizer;
    private boolean speechActive;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // A build with a fixed server URL trusts that origin from the start.
        String serverUrl = bridge.getServerUrl();
        if (serverUrl != null) {
            allowedOrigin = originOf(serverUrl);
        }

        bridge.getWebView().addJavascriptInterface(new SpeechBridge(), "NotaVozNative");

        // Capacitor only grants the microphone to its own configured origin.
        // The server address is a setting here, so trust the page that is open.
        bridge.getWebView().setWebChromeClient(new BridgeWebChromeClient(bridge) {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                boolean wantsAudio = false;
                for (String resource : request.getResources()) {
                    if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
                        wantsAudio = true;
                    }
                }

                if (!wantsAudio) {
                    super.onPermissionRequest(request);
                    return;
                }

                if (!sameOrigin(bridge.getWebView().getUrl(), request.getOrigin())) {
                    request.deny();
                    return;
                }

                if (microphoneGranted()) {
                    request.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
                } else {
                    pendingAudioRequest = request;
                    ActivityCompat.requestPermissions(
                        MainActivity.this,
                        new String[] { Manifest.permission.RECORD_AUDIO },
                        AUDIO_REQUEST
                    );
                }
            }
        });
    }

    /* ----------------------------- speech bridge ---------------------------- */

    /**
     * JavaScript API for the web app. Capacitor does not inject its plugin bridge into a
     * remote page, so the page talks to the phone through this object instead.
     */
    private class SpeechBridge {

        @JavascriptInterface
        public boolean available() {
            return SpeechRecognizer.isRecognitionAvailable(getApplicationContext());
        }

        @JavascriptInterface
        public boolean hasPermission() {
            return microphoneGranted();
        }

        /** Saves a backup file. The user picks the folder in the Android file picker. */
        @JavascriptInterface
        public void exportFile(final String fileName, final String content, final String mime) {
            runOnUiThread(() -> {
                if (!pageAllowed()) {
                    emitTo("__notavozExport", "export", null, "origin");
                    return;
                }
                pendingExportContent = content;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType(mime == null || mime.isEmpty() ? "application/json" : mime);
                intent.putExtra(Intent.EXTRA_TITLE, fileName == null ? "notavoz.json" : fileName);
                try {
                    startActivityForResult(intent, EXPORT_REQUEST);
                } catch (Exception exception) {
                    pendingExportContent = null;
                    emitTo("__notavozExport", "export", null, "failed");
                }
            });
        }

        /** The old setup page used this to trust a server address. */
        @JavascriptInterface
        public void setServer(final String url) {
            runOnUiThread(() -> {
                if (url == null) return;
                Uri uri = Uri.parse(url);
                if (!"https".equals(uri.getScheme()) || uri.getHost() == null) return;
                if (!"https://localhost".equals(originOf(bridge.getWebView().getUrl()))) return;
                allowedOrigin = originOf(url);
            });
        }

        @JavascriptInterface
        public void start(final String language) {
            runOnUiThread(() -> {
                if (!pageAllowed()) {
                    emit("error", null, "origin");
                    return;
                }
                if (!SpeechRecognizer.isRecognitionAvailable(getApplicationContext())) {
                    emit("error", null, "unavailable");
                    return;
                }
                if (!microphoneGranted()) {
                    pendingSpeechLanguage = language;
                    ActivityCompat.requestPermissions(
                        MainActivity.this,
                        new String[] { Manifest.permission.RECORD_AUDIO },
                        SPEECH_AUDIO_REQUEST
                    );
                    return;
                }
                startListening(language);
            });
        }

        @JavascriptInterface
        public void stop() {
            stopSpeech();
        }
    }

    private void startListening(final String language) {
        runOnUiThread(() -> {
            speechLanguage = (language == null || language.trim().isEmpty())
                ? "es-ES"
                : language;
            speechActive = true;
            if (recognizer == null) {
                recognizer = SpeechRecognizer.createSpeechRecognizer(getApplicationContext());
                recognizer.setRecognitionListener(this);
            }
            try {
                recognizer.startListening(buildIntent());
            } catch (Exception exception) {
                speechActive = false;
                emit("error", null, "unavailable");
            }
        });
    }

    private Intent buildIntent() {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(
            RecognizerIntent.EXTRA_LANGUAGE_MODEL,
            RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
        );
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, speechLanguage);
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        return intent;
    }

    private void stopSpeech() {
        speechActive = false;
        handler.removeCallbacksAndMessages(null);
        runOnUiThread(() -> {
            if (recognizer != null) {
                recognizer.cancel();
                recognizer.destroy();
                recognizer = null;
            }
        });
    }

    private void restartSoon() {
        handler.postDelayed(
            () -> {
                if (!speechActive || recognizer == null) return;
                try {
                    recognizer.startListening(buildIntent());
                } catch (Exception exception) {
                    speechActive = false;
                    emit("error", null, "unavailable");
                }
            },
            400
        );
    }

    private String firstMatch(Bundle bundle) {
        if (bundle == null) return "";
        ArrayList<String> matches = bundle.getStringArrayList(
            SpeechRecognizer.RESULTS_RECOGNITION
        );
        if (matches == null || matches.isEmpty()) return "";
        return matches.get(0);
    }

    @Override
    public void onPartialResults(Bundle partialResults) {
        String text = firstMatch(partialResults);
        if (!text.isEmpty()) emit("partial", text, null);
    }

    @Override
    public void onResults(Bundle results) {
        String text = firstMatch(results);
        if (!text.isEmpty()) emit("result", text, null);
        if (speechActive) restartSoon();
    }

    @Override
    public void onError(int error) {
        if (!speechActive) return;
        if (
            error == SpeechRecognizer.ERROR_NO_MATCH ||
            error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT
        ) {
            restartSoon();
            return;
        }
        speechActive = false;
        if (error == SpeechRecognizer.ERROR_NETWORK || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT) {
            emit("error", null, "network");
        } else {
            emit("error", null, "failed");
        }
    }

    @Override
    public void onReadyForSpeech(Bundle params) {}

    @Override
    public void onBeginningOfSpeech() {}

    @Override
    public void onRmsChanged(float rmsdB) {}

    @Override
    public void onBufferReceived(byte[] buffer) {}

    @Override
    public void onEndOfSpeech() {}

    @Override
    public void onEvent(int eventType, Bundle params) {}

    /* -------------------------------- helpers ------------------------------- */

    private void emit(String type, String text, String code) {
        emitTo("__notavozSpeech", type, text, code);
    }

    private void emitTo(String target, String type, String text, String code) {
        try {
            JSONObject payload = new JSONObject();
            payload.put("type", type);
            if (text != null) payload.put("text", text);
            if (code != null) payload.put("code", code);
            String script =
                "window." + target + " && window." + target + "(" +
                payload.toString() +
                ");";
            runOnUiThread(() -> bridge.getWebView().evaluateJavascript(script, null));
        } catch (JSONException ignored) {
            /* never happens with string values */
        }
    }

    private boolean pageAllowed() {
        String current = originOf(bridge.getWebView().getUrl());
        if (allowedOrigin != null) return allowedOrigin.equals(current);
        return "https://localhost".equals(current);
    }

    private String originOf(String url) {
        if (url == null) return "";
        Uri uri = Uri.parse(url);
        String scheme = uri.getScheme() == null ? "" : uri.getScheme();
        String host = uri.getHost() == null ? "" : uri.getHost();
        if (host.isEmpty()) return "";
        int port = uri.getPort();
        return scheme + "://" + host + (port != -1 ? ":" + port : "");
    }

    private boolean microphoneGranted() {
        return (
            ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED
        );
    }

    @Override
    public void onRequestPermissionsResult(
        int requestCode,
        @NonNull String[] permissions,
        @NonNull int[] grantResults
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);

        if (requestCode == SPEECH_AUDIO_REQUEST) {
            String language = pendingSpeechLanguage;
            pendingSpeechLanguage = null;
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                startListening(language == null ? "es-ES" : language);
            } else {
                emit("error", null, "permission");
            }
            return;
        }

        if (requestCode != AUDIO_REQUEST) return;

        PermissionRequest request = pendingAudioRequest;
        pendingAudioRequest = null;
        if (request == null) return;

        if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            request.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
        } else {
            request.deny();
        }
    }

    private boolean sameOrigin(String pageUrl, Uri origin) {
        if (pageUrl == null || origin == null) return false;
        Uri page = Uri.parse(pageUrl);
        return (
            "https".equals(page.getScheme()) &&
            page.getScheme().equals(origin.getScheme()) &&
            page.getHost() != null &&
            page.getHost().equalsIgnoreCase(origin.getHost()) &&
            effectivePort(page) == effectivePort(origin)
        );
    }

    private int effectivePort(Uri uri) {
        if (uri.getPort() != -1) return uri.getPort();
        return "https".equals(uri.getScheme()) ? 443 : 80;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == EXPORT_REQUEST) {
            String content = pendingExportContent;
            pendingExportContent = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                boolean saved = writeText(data.getData(), content);
                emitTo("__notavozExport", "export", null, saved ? "ok" : "failed");
            } else {
                emitTo("__notavozExport", "export", null, "cancel");
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    private boolean writeText(Uri uri, String content) {
        try (java.io.OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
            if (out == null) return false;
            out.write((content == null ? "" : content).getBytes(java.nio.charset.StandardCharsets.UTF_8));
            out.flush();
            return true;
        } catch (Exception exception) {
            return false;
        }
    }

    @Override
    public void onDestroy() {
        speechActive = false;
        handler.removeCallbacksAndMessages(null);
        if (recognizer != null) {
            recognizer.destroy();
            recognizer = null;
        }
        super.onDestroy();
    }
}

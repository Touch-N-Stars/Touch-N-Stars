package com.TouchNStars.dev;

import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginListeners;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Register local Capacitor plugins before BridgeActivity initializes the bridge.
        registerPlugin(MediaScannerPlugin.class);
        registerPlugin(WifiSignalPlugin.class);
        registerPlugin(SkyOrientationPlugin.class);

        // Register WifiNetworkBinder plugin to keep the backend reachable on
        // internet-less Wi-Fi (PINS hotspot) while mobile data is active
        registerPlugin(WifiNetworkBinderPlugin.class);

        super.onCreate(savedInstanceState);

        // With three navigation buttons Android lays the window color over that bar for contrast,
        // which would keep it blue in red light. The app colors it itself (services/systemBars.js).
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            getWindow().setNavigationBarContrastEnforced(false);
        }

        shrinkWebViewAboveKeyboard();
    }

    /**
     * From Android 15 on (targetSdk 35+) edge-to-edge is enforced and the system no longer
     * resizes the window for the soft keyboard, so the keyboard covers the lower part of the
     * WebView: search results, the bottom of dialogs, focused fields. None of the installed
     * pieces takes this over - the edge-to-edge plugin drops the bottom margin while the
     * keyboard is up, the Keyboard plugin skips its resize once Capacitor's SystemBars exists,
     * and SystemBars has insetsHandling "disable". Padding the WebView's parent by the keyboard
     * height shrinks the WebView, so the page sees a smaller viewport as in a browser.
     */
    private void shrinkWebViewAboveKeyboard() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) return;
        if (getBridge() == null || getBridge().getWebView() == null) return;
        View container = (View) getBridge().getWebView().getParent();
        if (container == null) return;

        ViewCompat.setOnApplyWindowInsetsListener(container, (view, insets) -> {
            boolean keyboardVisible = insets.isVisible(WindowInsetsCompat.Type.ime());
            int bottom = keyboardVisible ? insets.getInsets(WindowInsetsCompat.Type.ime()).bottom : 0;
            if (view.getPaddingBottom() != bottom) {
                view.setPadding(0, 0, 0, bottom);
            }
            // Not consumed: the edge-to-edge plugin on the WebView still needs the insets.
            return insets;
        });
        ViewCompat.requestApplyInsets(container);
    }

    @Override
    public void onDestroy() {
        super.onDestroy(); 
    }

    /**
     * Up to Android 15 the back button arrives here, later versions go straight to the dispatcher
     * below. The page goes first while it listens (atlas framing, full-screen image, screen lock).
     */
    @Override
    public void onBackPressed() {
        if (PluginListeners.has(getBridge(), "App", "backButton")) {
            getOnBackPressedDispatcher().onBackPressed();
            return;
        }

        // Show confirmation dialog before exiting
        new android.app.AlertDialog.Builder(this)
            .setTitle("Exit Application")
            .setMessage("Are you sure you want to close Touch'N'Stars?")
            .setPositiveButton("Yes", (dialog, which) -> {
                // Exit the app
                if (android.os.Build.VERSION.SDK_INT >= 33) {
                    finishAfterTransition();
                } else {
                    super.onBackPressed();
                }
            })
            .setNegativeButton("No", null)
            .show();
    }
}

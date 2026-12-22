package com.socrateslever.capitalflow;

import android.os.Bundle;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

/**
 * Android/desktop-Android system Back must be handled by the React router.
 * The callback is registered after Capacitor's bridge setup so it receives
 * Back before the default activity-finish behavior on modern Android.
 * The JS app decides between nested route, tab history and exit confirmation.
 */
public class MainActivity extends BridgeActivity {
    // Verificação periódica do ícone sazonal com o app aberto (a virada de
    // 26/12 12h / 28/12 / 02/01 12h de Manaus troca o launcher sem reabrir).
    private final Handler seasonalIconHandler = new Handler(Looper.getMainLooper());
    private final Runnable seasonalIconCheck = new Runnable() {
        @Override public void run() {
            SeasonalLauncherIcon.apply(getApplicationContext());
            seasonalIconHandler.postDelayed(this, 15 * 60 * 1000L);
        }
    };

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WalletFileInboxPlugin.class);
        registerPlugin(ContactPickerPlugin.class);
        registerPlugin(CapitalFlowApkInstallerPlugin.class);
        registerPlugin(WalletBankNotificationsPlugin.class);
        registerPlugin(WalletQuickAccessPlugin.class);
        registerPlugin(SystemCalendarPlugin.class);
        super.onCreate(savedInstanceState);
        CapitalFlowUpdateJob.schedule(getApplicationContext());
        SeasonalLauncherIcon.apply(getApplicationContext());
        seasonalIconHandler.postDelayed(seasonalIconCheck, 15 * 60 * 1000L);

        configureSystemBarInsets();

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() != null) {
                    getBridge().triggerWindowJSEvent("capitalflow:android-back");
                }
            }
        });
    }
    @Override
    protected void onResume() {
        super.onResume();
        SeasonalLauncherIcon.apply(getApplicationContext());
    }

    @Override
    protected void onDestroy() {
        seasonalIconHandler.removeCallbacks(seasonalIconCheck);
        super.onDestroy();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (getBridge() != null) {
            getBridge().triggerWindowJSEvent("capitalflow:file-arrived");
            getBridge().triggerWindowJSEvent("capitalflow:quick-access");
        }
    }

    /**
     * The activity is edge-to-edge on Android 15+ (and in desktop windowing).
     * Apply real system bar/cutout insets to the NATIVE container, not a fixed
     * CSS spacer. This adapts to status-bar height, 3-button/gesture navigation,
     * landscape camera cutouts, foldables and resizable Android desktop windows.
     *
     * After applying padding natively, zero these inset types for the WebView
     * to prevent the ghost/double padding documented by Android. IME/keyboard
     * insets are left intact, so keyboard viewport resizing still works.
     */
    private void configureSystemBarInsets() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);

        final View content = findViewById(android.R.id.content);
        if (content == null) return;

        final int initialLeft = content.getPaddingLeft();
        final int initialTop = content.getPaddingTop();
        final int initialRight = content.getPaddingRight();
        final int initialBottom = content.getPaddingBottom();

        ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
            final int insetTypes = WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout();
            final Insets bars = windowInsets.getInsets(insetTypes);
            // Com o teclado aberto ele já cobre a barra de navegação: manter esse recuo inferior
            // deixava uma faixa vazia entre o formulário e o teclado.
            final boolean imeVisible = windowInsets.isVisible(WindowInsetsCompat.Type.ime());
            final int bottomBars = imeVisible ? 0 : bars.bottom;

            view.setPadding(
                    initialLeft + bars.left,
                    initialTop + bars.top,
                    initialRight + bars.right,
                    initialBottom + bottomBars
            );

            return new WindowInsetsCompat.Builder(windowInsets)
                    .setInsets(insetTypes, Insets.NONE)
                    .build();
        });
        ViewCompat.requestApplyInsets(content);
    }

}

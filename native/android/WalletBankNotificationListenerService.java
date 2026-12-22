package com.socrateslever.capitalflow;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/**
 * Android system calls this service only after the user grants Notification Access.
 * The service ignores all apps except the bank packages explicitly chosen by the user.
 */
public final class WalletBankNotificationListenerService extends NotificationListenerService {
    private static volatile WalletBankNotificationListenerService active;

    @Override
    public void onListenerConnected() {
        active = this;
        // Notificações já na bandeja (postadas antes de ativar a captura ou
        // enquanto o listener estava desconectado) também viram sugestão.
        scanActive();
    }

    @Override
    public void onListenerDisconnected() {
        if (active == this) active = null;
    }

    static void scanActive() {
        WalletBankNotificationListenerService current = active;
        if (current == null) return;
        try {
            StatusBarNotification[] pending = current.getActiveNotifications();
            if (pending == null) return;
            boolean added = false;
            for (StatusBarNotification sbn : pending) added |= current.capture(sbn);
            if (added) WalletBankNotificationsPlugin.notifyPendingChanged();
        } catch (Exception ignored) { /* sem acesso ainda: nada a varrer */ }
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (capture(sbn)) WalletBankNotificationsPlugin.notifyPendingChanged();
    }

    private boolean capture(StatusBarNotification sbn) {
        if (sbn == null || sbn.getNotification() == null || sbn.isOngoing()) return false;
        Notification notification = sbn.getNotification();
        Bundle extras = notification.extras;
        if (extras == null) return false;
        StringBuilder text = new StringBuilder();
        append(text, extras.getCharSequence(Notification.EXTRA_TITLE));
        append(text, extras.getCharSequence(Notification.EXTRA_BIG_TEXT));
        append(text, extras.getCharSequence(Notification.EXTRA_TEXT));
        append(text, extras.getCharSequence(Notification.EXTRA_SUB_TEXT));
        CharSequence[] lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
        if (lines != null) for (CharSequence line : lines) append(text, line);
        if (text.length() == 0) return false;
        return WalletBankNotificationStore.capture(
            getApplicationContext(), sbn.getPackageName(), sbn.getKey(), sbn.getPostTime(),
            null, text.toString());
    }

    private static void append(StringBuilder text, CharSequence value) {
        if (value == null || value.length() == 0) return;
        if (text.length() > 0) text.append(' ');
        text.append(value);
    }
}

package com.socrateslever.capitalflow;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.provider.CalendarContract;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.TimeZone;

/**
 * Abre a agenda do sistema com o evento pré-preenchido (ACTION_INSERT).
 * O operador confirma na tela da agenda; nenhuma permissão de calendário
 * é pedida e o app não lê nem apaga eventos existentes.
 */
@CapacitorPlugin(name = "SystemCalendar")
public final class SystemCalendarPlugin extends Plugin {
    @PluginMethod
    public void addEvent(PluginCall call) {
        if (getActivity() == null) {
            call.reject("Agenda indisponível.");
            return;
        }
        String title = call.getString("title", "");
        String description = call.getString("description", "");
        Long beginTime = call.getLong("beginTime");
        Long endTime = call.getLong("endTime");
        if (title == null || title.trim().isEmpty() || beginTime == null || endTime == null) {
            call.reject("Evento incompleto.");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_INSERT)
                .setData(CalendarContract.Events.CONTENT_URI)
                .putExtra(CalendarContract.Events.TITLE, title)
                .putExtra(CalendarContract.Events.DESCRIPTION, description == null ? "" : description)
                .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, beginTime)
                .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, endTime)
                .putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, false)
                .putExtra(CalendarContract.Events.EVENT_TIMEZONE, TimeZone.getDefault().getID())
                .putExtra("reminderMinutes", 1440);
        try {
            getActivity().startActivity(intent);
        } catch (ActivityNotFoundException | SecurityException error) {
            call.reject("Nenhum aplicativo de agenda encontrado neste aparelho.");
            return;
        }
        JSObject response = new JSObject();
        response.put("opened", true);
        call.resolve(response);
    }
}

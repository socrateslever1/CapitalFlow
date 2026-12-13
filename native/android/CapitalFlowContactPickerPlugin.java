package com.socrateslever.capitalflow;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract.CommonDataKinds.Phone;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.atomic.AtomicBoolean;

/** Read only the phone row explicitly selected by the user. No bulk agenda access. */
@CapacitorPlugin(name = "CapitalFlowContactPicker")
public final class CapitalFlowContactPickerPlugin extends Plugin {
    private final AtomicBoolean picking = new AtomicBoolean(false);

    @PluginMethod
    public void pickPhone(PluginCall call) {
        if (!picking.compareAndSet(false, true)) {
            call.reject("A seleção de contato já está aberta.");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_PICK);
            intent.setType(Phone.CONTENT_TYPE);
            startActivityForResult(call, intent, "phoneSelected");
        } catch (Exception error) {
            picking.set(false);
            call.reject("Não foi possível abrir a agenda. Digite o telefone manualmente.");
        }
    }

    @ActivityCallback
    private void phoneSelected(PluginCall call, ActivityResult result) {
        picking.set(false);
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK) {
            call.resolve(new JSObject().put("cancelled", true));
            return;
        }
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (uri == null || !"content".equals(uri.getScheme())) {
            call.reject("O contato selecionado não possui telefone.");
            return;
        }
        try (Cursor cursor = getContext().getContentResolver().query(uri,
                new String[]{Phone.NUMBER, Phone.DISPLAY_NAME}, null, null, null)) {
            if (cursor == null || !cursor.moveToFirst()) {
                call.reject("O contato selecionado não possui telefone.");
                return;
            }
            String phone = cursor.getString(0);
            String name = cursor.getString(1);
            if (phone == null || phone.trim().isEmpty()) {
                call.reject("O contato selecionado não possui telefone.");
                return;
            }
            JSObject response = new JSObject();
            response.put("phone", phone);
            response.put("name", name == null ? "" : name);
            call.resolve(response);
        } catch (Exception error) {
            call.reject("Não foi possível ler o contato escolhido. Digite o telefone manualmente.");
        }
    }
}

package com.socrateslever.capitalflow;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Access only the phone row explicitly selected through Android's contact picker. */
@CapacitorPlugin(name = "ContactPicker")
public final class ContactPickerPlugin extends Plugin {
    @PluginMethod
    public void pick(PluginCall call) {
        if (getActivity() == null) {
            call.reject("Agenda indisponível.");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI);
        try {
            startActivityForResult(call, intent, "onContactPicked");
        } catch (RuntimeException error) {
            call.reject("Não foi possível abrir a agenda.");
        }
    }

    @ActivityCallback
    private void onContactPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject response = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK) {
            response.put("cancelled", true);
            call.resolve(response);
            return;
        }
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (uri == null || !"content".equals(uri.getScheme())
                || !ContactsContract.AUTHORITY.equals(uri.getAuthority())) {
            call.reject("Contato indisponível.");
            return;
        }
        try (Cursor cursor = getContext().getContentResolver().query(uri,
                new String[]{ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                    ContactsContract.CommonDataKinds.Phone.NUMBER}, null, null, null)) {
            if (cursor == null || !cursor.moveToFirst()) {
                call.reject("Não foi possível ler o contato.");
                return;
            }
            response.put("name", cursor.getString(0));
            response.put("phone", cursor.getString(1));
            call.resolve(response);
        } catch (RuntimeException error) {
            call.reject("Não foi possível ler o contato.");
        }
    }
}

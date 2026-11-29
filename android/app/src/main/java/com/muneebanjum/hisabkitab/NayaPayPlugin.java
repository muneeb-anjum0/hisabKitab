package com.muneebanjum.hisabkitab;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "NayaPayImport")
public class NayaPayPlugin extends Plugin {
    private SharedPreferences prefs() { return getContext().getSharedPreferences(NayaPayListener.PREFS, Context.MODE_PRIVATE); }
    @PluginMethod public void status(PluginCall call) {
        JSObject result = new JSObject();
        result.put("enabled", !prefs().getString("owner", "").isEmpty());
        result.put("owner", prefs().getString("owner", ""));
        result.put("fundId", prefs().getString("fund", ""));
        result.put("access", NotificationManagerCompat.getEnabledListenerPackages(getContext()).contains(getContext().getPackageName()));
        result.put("overflow", prefs().getBoolean("overflow", false));
        call.resolve(result);
    }
    @PluginMethod public void configure(PluginCall call) {
        String owner = call.getString("owner", ""), fund = call.getString("fundId", "");
        if (owner.isEmpty() || fund.isEmpty()) { call.reject("Choose an account and fund first."); return; }
        prefs().edit().putString("owner", owner).putString("fund", fund).apply(); call.resolve();
    }
    @PluginMethod public void disable(PluginCall call) { prefs().edit().remove("owner").remove("fund").apply(); call.resolve(); }
    @PluginMethod public void openAccess(PluginCall call) {
        try { getActivity().startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)); call.resolve(); }
        catch (Exception error) { call.reject("Could not open notification access settings.", error); }
    }
    @PluginMethod public void pending(PluginCall call) {
        String owner = call.getString("owner", "");
        try { synchronized (NayaPayListener.LOCK) {
            JSONArray queue = new JSONArray(prefs().getString("queue", "[]")); JSArray entries = new JSArray();
            for (int i = 0; i < queue.length(); i++) { JSONObject item = queue.getJSONObject(i); if (owner.equals(item.optString("owner"))) entries.put(item); }
            JSObject result = new JSObject(); result.put("entries", entries); call.resolve(result);
        } } catch (Exception error) { call.reject("Could not read pending entries.", error); }
    }
    @PluginMethod public void acknowledge(PluginCall call) {
        String id = call.getString("id", ""), owner = call.getString("owner", "");
        try { synchronized (NayaPayListener.LOCK) {
            JSONArray queue = new JSONArray(prefs().getString("queue", "[]")), kept = new JSONArray();
            for (int i = 0; i < queue.length(); i++) { JSONObject item = queue.getJSONObject(i); if (!(id.equals(item.optString("id")) && owner.equals(item.optString("owner")))) kept.put(item); }
            prefs().edit().putString("queue", kept.toString()).commit(); call.resolve();
        } } catch (Exception error) { call.reject("Could not update pending entries.", error); }
    }
}

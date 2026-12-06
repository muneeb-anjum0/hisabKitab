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
        String requestedOwner = call.getString("owner", prefs().getString("owner", ""));
        String activeFund = requestedOwner.equals(prefs().getString("owner", "")) ? prefs().getString("fund", "") : "";
        result.put("fundId", prefs().getString("selectedFund:" + requestedOwner, activeFund));
        result.put("access", NotificationManagerCompat.getEnabledListenerPackages(getContext()).contains(getContext().getPackageName()));
        result.put("overflow", prefs().getBoolean("overflow", false));
        try { result.put("rules", new JSArray(prefs().getString("rules", "[]"))); } catch (Exception ignored) {}
        call.resolve(result);
    }
    @PluginMethod public void installDefaults(PluginCall call) {
        String owner = call.getString("owner", "");
        if (owner.isEmpty()) { call.reject("Sign in first."); return; }
        try { synchronized (NayaPayListener.LOCK) {
            String seededKey = "defaults:" + owner;
            if (prefs().getBoolean(seededKey, false)) { call.resolve(); return; }
            JSONArray rules = new JSONArray(prefs().getString("rules", "[]"));
            JSONObject target = null;
            for (int i = 0; i < rules.length(); i++) {
                JSONObject rule = rules.getJSONObject(i);
                if ("nayapay".equalsIgnoreCase(rule.optString("app").replaceAll("[^a-zA-Z]", ""))) target = rule;
            }
            if (target == null) {
                target = new JSONObject();
                target.put("app", "NayaPay");
                rules.put(target);
            }
            mergeKeywords(target, "expenseTitle", "Off it goes");
            mergeKeywords(target, "expenseBody", "sent to,Your wallet's seen better days");
            mergeKeywords(target, "incomeTitle", "Cha-Ching");
            mergeKeywords(target, "incomeBody", "received from,Just the kind of notification we like");
            prefs().edit().putString("rules", rules.toString()).putBoolean(seededKey, true).commit();
            call.resolve();
        } } catch (Exception error) { call.reject("Could not add bank keywords.", error); }
    }
    private static void mergeKeywords(JSONObject rule, String field, String additions) throws Exception {
        java.util.LinkedHashMap<String, String> words = new java.util.LinkedHashMap<>();
        for (String word : (rule.optString(field) + "," + additions).split(",")) {
            String trimmed = word.trim();
            if (!trimmed.isEmpty()) words.putIfAbsent(trimmed.toLowerCase(java.util.Locale.ROOT), trimmed);
        }
        rule.put(field, android.text.TextUtils.join(",", words.values()));
    }
    @PluginMethod public void saveRules(PluginCall call) {
        JSArray rules = call.getArray("rules");
        if (rules == null || rules.length() > 30) { call.reject("Too many banking apps."); return; }
        synchronized (NayaPayListener.LOCK) {
            if (!prefs().edit().putString("rules", rules.toString()).commit()) {
                call.reject("Could not save banking apps."); return;
            }
        }
        call.resolve();
    }
    @PluginMethod public void saveFund(PluginCall call) {
        String owner = call.getString("owner", ""), fund = call.getString("fundId", "");
        if (owner.isEmpty() || fund.isEmpty()) { call.reject("Choose an account and fund first."); return; }
        synchronized (NayaPayListener.LOCK) {
            SharedPreferences.Editor editor = prefs().edit().putString("selectedFund:" + owner, fund);
            if (owner.equals(prefs().getString("owner", ""))) editor.putString("fund", fund);
            if (!editor.commit()) { call.reject("Could not save the selected fund."); return; }
        }
        call.resolve();
    }
    @PluginMethod public void configure(PluginCall call) {
        String owner = call.getString("owner", ""), fund = call.getString("fundId", "");
        if (owner.isEmpty() || fund.isEmpty()) { call.reject("Choose an account and fund first."); return; }
        JSArray rules = call.getArray("rules");
        if (rules == null || rules.length() == 0 || rules.length() > 30) { call.reject("Add at least one bank rule."); return; }
        synchronized (NayaPayListener.LOCK) {
            if (!prefs().edit().putString("owner", owner).putString("fund", fund)
                .putString("selectedFund:" + owner, fund).putString("rules", rules.toString()).commit()) {
                call.reject("Could not enable bank notifications."); return;
            }
        }
        call.resolve();
    }
    @PluginMethod public void disable(PluginCall call) {
        synchronized (NayaPayListener.LOCK) {
            String owner = prefs().getString("owner", ""), fund = prefs().getString("fund", "");
            SharedPreferences.Editor editor = prefs().edit().remove("owner");
            if (!owner.isEmpty() && !fund.isEmpty()) editor.putString("selectedFund:" + owner, fund);
            if (!editor.commit()) { call.reject("Could not turn off bank notifications."); return; }
        }
        call.resolve();
    }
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

package com.muneebanjum.hisabkitab;

import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.os.Bundle;
import org.json.JSONArray;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class NayaPayListener extends NotificationListenerService {
    static final String PREFS = "nayapay_import";
    static final Object LOCK = new Object();
    private static final Pattern SENT = Pattern.compile("^Rs\\.?\\s*([\\d,.]+)\\s+sent to\\s+([^.\\n]+)\\.(?:\\s+[^\\r\\n]*)?$", Pattern.CASE_INSENSITIVE);
    private static final Pattern RECEIVED = Pattern.compile("^Rs\\.?\\s*([\\d,.]+)\\s+received from\\s+([^.\\n]+)\\.(?:\\s+[^\\r\\n]*)?$", Pattern.CASE_INSENSITIVE);
    private static final Pattern UNSAFE = Pattern.compile("\\b(otp|one[ -]time|verification|password|pin|declined|failed|reversed|pending|cancelled|canceled)\\b", Pattern.CASE_INSENSITIVE);

    @Override public void onNotificationPosted(StatusBarNotification notification) {
        if (!"com.nayapay.app".equals(notification.getPackageName())) return;
        SharedPreferences prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String owner = prefs.getString("owner", "");
        String fund = prefs.getString("fund", "");
        if (owner.isEmpty() || fund.isEmpty()) return;
        Bundle extras = notification.getNotification().extras;
        if (extras == null) return;
        CharSequence content = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
        if (content == null) content = extras.getCharSequence(Notification.EXTRA_TEXT);
        if (content == null) return;
        String text = Normalizer.normalize(content.toString(), Normalizer.Form.NFKC).trim();
        if (text.length() > 500 || UNSAFE.matcher(text).find()) return;
        Matcher match = SENT.matcher(text);
        String type = "expense";
        if (!match.matches()) { match = RECEIVED.matcher(text); type = "income"; }
        if (!match.matches()) return;
        String amountText = match.group(1);
        if (!amountText.matches("(?:\\d+|\\d{1,3}(?:,\\d{3})+|\\d{1,2}(?:,\\d{2})+,\\d{3})(?:\\.\\d{1,2})?")) return;
        double amount;
        try { amount = Double.parseDouble(amountText.replace(",", "")); } catch (NumberFormatException e) { return; }
        if (amount <= 0 || amount >= 1e12) return;
        String description = match.group(2).trim();
        if (description.isEmpty() || description.length() > 80) return;
        try {
            String id = digest(owner + "|" + notification.getKey() + "|" + notification.getPostTime() + "|" + text);
            synchronized (LOCK) {
                JSONArray queue = new JSONArray(prefs.getString("queue", "[]"));
                for (int i = 0; i < queue.length(); i++) if (id.equals(queue.getJSONObject(i).optString("id"))) return;
                if (queue.length() >= 500) { prefs.edit().putBoolean("overflow", true).apply(); return; }
                JSONObject item = new JSONObject();
                item.put("id", id); item.put("owner", owner); item.put("fundId", fund);
                item.put("type", type); item.put("amount", amount); item.put("description", description);
                item.put("timestamp", notification.getPostTime());
                queue.put(item);
                prefs.edit().putString("queue", queue.toString()).commit();
            }
        } catch (Exception ignored) { /* Ignore unparseable notifications. */ }
    }
    private static String digest(String value) throws Exception {
        byte[] bytes = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
        StringBuilder result = new StringBuilder();
        for (byte b : bytes) result.append(String.format(Locale.ROOT, "%02x", b & 0xff));
        return result.toString();
    }
}

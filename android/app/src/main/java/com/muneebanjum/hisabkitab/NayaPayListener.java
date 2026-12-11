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
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class NayaPayListener extends NotificationListenerService {
    static final String PREFS = "nayapay_import";
    static final Object LOCK = new Object();
    private static final Pattern UNSAFE = Pattern.compile("\\b(otp|one[ -]time|verification|password|pin|declined|failed|reversed|pending|cancelled|canceled)\\b", Pattern.CASE_INSENSITIVE);

    @Override public void onNotificationPosted(StatusBarNotification notification) {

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
        if (text.length() > 2000 || UNSAFE.matcher(text).find()) return;
        String title = String.valueOf(extras.getCharSequence(Notification.EXTRA_TITLE, ""));
        if (UNSAFE.matcher(title).find()) return;
        String appName;
        try {
            appName = getPackageManager().getApplicationLabel(
                getPackageManager().getApplicationInfo(notification.getPackageName(), 0)).toString();
        } catch (Exception error) { return; }
        String type = "", bank = "";
        boolean needsTypeReview = false;
        try {
            JSONArray rules = new JSONArray(prefs.getString("rules", "[]"));
            for (int i = 0; i < rules.length(); i++) {
                JSONObject rule = rules.getJSONObject(i);
                if (!normalize(appName).equals(normalize(rule.optString("app")))) continue;
                bank = appName;
                int expense = patternScore(rule, "expense", title, text);
                int income = patternScore(rule, "income", title, text);
                if (expense == 0 && income == 0) continue;
                // Keep ambiguous matches for review instead of silently discarding them.
                needsTypeReview = expense > 0 && income > 0;
                String candidate = expense >= income ? "expense" : "income";
                if (!type.isEmpty() && !type.equals(candidate)) return;
                type = candidate;
                bank = appName;
            }
        } catch (Exception error) { return; }
        if (type.isEmpty()) {
            if (shouldDiscover(!bank.isEmpty(), 0, 0, title + " " + text))
                captureDiscovery(prefs, owner, fund, bank, title, text, notification.getPostTime());
            return;
        }
        Double amount = parseAmount(text);
        if (amount == null) return;
        String description = type.equals("expense") ? bank + " expense" : bank + " income";
        try {
            String id = digest(owner + "|" + notification.getKey() + "|" + notification.getPostTime() + "|" + text);
            synchronized (LOCK) {
                JSONArray queue = new JSONArray(prefs.getString("queue", "[]"));
                for (int i = 0; i < queue.length(); i++) if (id.equals(queue.getJSONObject(i).optString("id"))) return;
                if (queue.length() >= 500) { prefs.edit().putBoolean("overflow", true).apply(); return; }
                JSONObject item = new JSONObject();
                item.put("id", id); item.put("owner", owner); item.put("fundId", fund);
                item.put("type", type); item.put("needsTypeReview", needsTypeReview); item.put("amount", amount); item.put("description", description);
                item.put("timestamp", notification.getPostTime());
                item.put("bank", bank); item.put("notificationTitle", title); item.put("notificationText", text);
                queue.put(item);
                prefs.edit().putString("queue", queue.toString()).commit();
            }
        } catch (Exception ignored) { /* Ignore unparseable notifications. */ }
    }
    static int patternScore(JSONObject rule, String type, String title, String text) {
        JSONArray patterns = rule.optJSONArray(type);
        String notification = title + " " + text;
        if (patterns == null) return matchScore(notification, rule.optString(type + "Title") + " " + rule.optString(type + "Body"));
        int best = 0;
        for (int i = 0; i < patterns.length(); i++) {
            JSONObject pattern = patterns.optJSONObject(i);
            if (pattern != null) best = Math.max(best, matchScore(notification, pattern.optString("title") + " " + pattern.optString("message")));
        }
        return best;
    }
    private static Set<String> words(String value) {
        Set<String> result = new HashSet<>();
        Matcher matcher = Pattern.compile("[\\p{L}\\p{M}]+").matcher(
            Normalizer.normalize(value, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT));
        while (matcher.find()) result.add(matcher.group());
        return result;
    }
    // Two distinct whole words are enough, in any order, across title and message.
    // An explicitly saved one-word keyword still matches that whole word.
    static int matchScore(String notification, String saved) {
        Set<String> expected = words(saved);
        if (expected.isEmpty()) return 0;
        Set<String> actual = words(notification);
        int hits = 0;
        for (String word : expected) if (actual.contains(word)) hits++;
        return hits >= Math.min(2, expected.size()) ? hits : 0;
    }
    private static final Pattern CURRENCY_AMOUNT = Pattern.compile(
        "(?<![\\p{L}\\p{N}])(?:Rs\\.?|PKR|rupees|روپے|₨)\\s*:?\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?![0-9,]|\\.[0-9])"
        + "|(?<![0-9,.])([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*(?:rupees|روپے|PKR|Rs\\.?|₨)(?![\\p{L}\\p{N}])", Pattern.CASE_INSENSITIVE);
    private static Double currencyValue(Matcher matcher) {
        String raw = matcher.group(1) != null ? matcher.group(1) : matcher.group(2);
        if (!raw.matches("(?:\\d+|\\d{1,3}(?:,\\d{3})+|\\d{1,2}(?:,\\d{2})+,\\d{3})(?:\\.\\d{1,2})?")) return null;
        try {
            double amount = Double.parseDouble(raw.replace(",", ""));
            return amount >= 0 && amount < 1e12 ? amount : null;
        } catch (NumberFormatException error) { return null; }
    }
    static boolean hasMoneyAmount(String text) {
        Matcher matcher = CURRENCY_AMOUNT.matcher(text);
        while (matcher.find()) if (currencyValue(matcher) != null) return true;
        return false;
    }
    static boolean shouldDiscover(boolean configured, int expense, int income, String text) {
        return configured && expense == 0 && income == 0 && !UNSAFE.matcher(text).find() && hasMoneyAmount(text);
    }
    static Double parseAmount(String text) {
        Matcher matcher = CURRENCY_AMOUNT.matcher(text);
        if (!matcher.find()) return null;
        Double amount = currencyValue(matcher);
        if (amount == null || amount <= 0 || matcher.find()) return null;
        return amount;
    }
    static boolean similarDiscovery(String title, String text, String otherTitle, String otherText) {
        String first = (title + " " + text).replaceAll("[0-9,.]+", " ");
        String second = (otherTitle + " " + otherText).replaceAll("[0-9,.]+", " ");
        return normalize(first).equals(normalize(second)) || matchScore(first, second) >= 2;
    }
    private static void captureDiscovery(SharedPreferences prefs, String owner, String fund,
            String bank, String title, String text, long timestamp) {
        try { synchronized (LOCK) {
            JSONArray discoveries = new JSONArray(prefs.getString("discoveries", "[]"));
            JSONArray dismissed = new JSONArray(prefs.getString("dismissedDiscoveries", "[]"));
            for (JSONArray list : new JSONArray[]{discoveries, dismissed}) {
                for (int i = 0; i < list.length(); i++) {
                    JSONObject item = list.getJSONObject(i);
                    if (owner.equals(item.optString("owner")) && normalize(bank).equals(normalize(item.optString("bank")))
                        && similarDiscovery(title, text, item.optString("notificationTitle"), item.optString("notificationText"))) return;
                }
            }
            if (discoveries.length() >= 100) { prefs.edit().putBoolean("overflow", true).apply(); return; }
            JSONObject item = new JSONObject();
            item.put("id", digest(owner + "|" + bank + "|discovery|" + title + "|" + text));
            item.put("owner", owner); item.put("fundId", fund); item.put("bank", bank);
            item.put("timestamp", timestamp); item.put("notificationTitle", title); item.put("notificationText", text);
            Double amount = parseAmount(text);
            if (amount != null) item.put("amount", amount);
            discoveries.put(item);
            prefs.edit().putString("discoveries", discoveries.toString()).commit();
        } } catch (Exception ignored) { /* Keep discovery local; never create a ledger entry here. */ }
    }
    static String normalize(String value) {
        return Normalizer.normalize(value, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]", "");
    }
    static boolean matches(String text, String keywords) {
        for (String keyword : keywords.split(",")) {
            if (matchScore(text, keyword) > 0) return true;
        }
        return false;
    }
    private static String digest(String value) throws Exception {
        byte[] bytes = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
        StringBuilder result = new StringBuilder();
        for (byte b : bytes) result.append(String.format(Locale.ROOT, "%02x", b & 0xff));
        return result.toString();
    }
}

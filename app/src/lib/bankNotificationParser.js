/** Parse only explicitly verified provider formats. Unrecognized messages are ignored. */
export function parseBankNotification(notification, profiles = []) {
  const profile = profiles.find((item) => item.packageName === notification?.packageName);
  if (!profile || typeof notification.text !== 'string') return null;
  const text = notification.text.normalize('NFKC').trim();
  // Authorization, failures, and account updates must never become ledger entries.
  if (
    /\b(?:otp|one[ -]time|verification|password|pin|declined|failed|reversed|pending|cancelled|canceled)\b/i.test(
      text,
    )
  )
    return null;
  for (const rule of profile.rules || []) {
    const match = text.match(rule.pattern);
    if (!match?.groups?.amount || !['expense', 'income'].includes(rule.type)) continue;
    const formattedAmount = match.groups.amount;
    if (
      !/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(formattedAmount)
    )
      continue;
    const rawAmount = formattedAmount.replace(/,/g, '');
    const amount = Number(rawAmount);
    if (!Number.isFinite(amount) || amount <= 0 || amount >= 1e12) continue;
    return {
      provider: profile.name,
      type: rule.type,
      amount,
      // Only a bank-supplied reference can safely identify a transaction across updates.
      reference: match.groups.reference || null,
      description: (match.groups.description || profile.name).trim().slice(0, 80),
    };
  }
  return null;
}

// These two templates are based on the supplied examples; other wording is ignored.
export const NAYAPAY_PROFILE = {
  name: 'NayaPay',
  packageName: 'com.nayapay.app',
  rules: [
    {
      type: 'expense',
      pattern:
        /^Rs\.?\s*(?<amount>[\d,.]+)\s+sent to\s+(?<description>[^.\n]+)\.(?:\s+[^\r\n]*)?$/i,
    },
    {
      type: 'income',
      pattern:
        /^Rs\.?\s*(?<amount>[\d,.]+)\s+received from\s+(?<description>[^.\n]+)\.(?:\s+[^\r\n]*)?$/i,
    },
  ],
};

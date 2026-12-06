export function notificationPatterns(rule, type) {
  if (Array.isArray(rule[type])) return rule[type];
  const titles = String(rule[type + 'Title'] || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const messages = String(rule[type + 'Body'] || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  return Array.from({ length: Math.max(titles.length, messages.length) }, (_, index) => ({
    title: titles[index] || '',
    message: messages[index] || '',
  }));
}

export function normalizeBankRule(rule) {
  return {
    app: rule.app,
    expense: notificationPatterns(rule, 'expense'),
    income: notificationPatterns(rule, 'income'),
  };
}

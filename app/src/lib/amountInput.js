export function normalizeAmountInput(value) {
  const cleaned = String(value ?? '')
    .replace(/^\s*(?:Rs\.?|PKR)\s*/i, '')
    .replace(/[^\d.]/g, '');
  const decimal = cleaned.indexOf('.');
  return decimal < 0
    ? cleaned
    : `${cleaned.slice(0, decimal)}.${cleaned
        .slice(decimal + 1)
        .replace(/\./g, '')
        .slice(0, 2)}`;
}
export function formatAmountInput(value) {
  const raw = normalizeAmountInput(value);
  const [whole, fraction] = raw.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}

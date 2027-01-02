const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

/** In steps of 1000, as printed on USB drives. */
export function formatFileSize(bytes, locale) {
  if (!Number.isFinite(bytes)) return '—';
  let unit = 0;
  let value = bytes;
  // From 999.95 on it would be shown as 1000.0
  while (value >= 999.95 && unit < UNITS.length - 1) {
    value /= 1000;
    unit += 1;
  }
  const digits = unit === 0 ? 0 : 1;
  const text = value.toLocaleString(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${text} ${UNITS[unit]}`;
}

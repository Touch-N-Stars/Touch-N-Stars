// Only the last component may contain a decimal fraction. Keep the sign separate
// so that declinations between -1° and 0° retain their sign.
export function parseCoordinate(input, axis) {
  const value = input.trim().replace(/[−–]/, '-').replace(',', '.');
  if (axis === 'ra' && value.startsWith('-')) return null;
  const unsigned = value.replace(/^[+-]/, '');
  // Match units in order so a missing component cannot shift seconds into minutes.
  const units =
    axis === 'ra'
      ? /^(\d+)\s*h\s*(\d+)\s*m\s*(\d+(?:\.\d+)?)\s*s$/i
      : /^(\d+)\s*°\s*(\d+)\s*['′]\s*(\d+(?:\.\d+)?)\s*["″]$/;
  const parts = unsigned.match(units)?.slice(1) ?? unsigned.split(/\s*:\s*|\s+/);
  if (
    parts.length > 3 ||
    !parts.every((part, i) => (i === parts.length - 1 ? /^\d+(?:\.\d+)?$/ : /^\d+$/).test(part))
  )
    return null;
  const [whole, minutes = 0, seconds = 0] = parts.map(Number);
  if (minutes >= 60 || seconds >= 60) return null;
  const magnitude = whole + minutes / 60 + seconds / 3600;
  if (axis === 'ra') return magnitude < 24 ? magnitude * 15 : null;
  if (magnitude > 90) return null;
  return value.startsWith('-') ? -magnitude : magnitude;
}

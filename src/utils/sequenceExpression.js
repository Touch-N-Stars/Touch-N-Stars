// The plugin serves an Expression as its definition text, and an empty one as "NaN".
export function definitionText(definition) {
  const text = String(definition ?? '').trim();
  return text === 'NaN' ? '' : text;
}

// A formula or a text ("gain * 2", "'abc'"), which number steppers would replace with a number.
export function isFormula(definition) {
  return !Number.isFinite(Number(definitionText(definition)));
}

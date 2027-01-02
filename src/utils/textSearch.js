const words = (text) =>
  String(text ?? '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

/** Whether a query holds anything to search for. */
export const hasQuery = (query) => words(query).length > 0;

/** Whether every word of the query is somewhere in the texts. */
export function matchesQuery(query, texts) {
  const text = texts.filter(Boolean).join(' ').toLowerCase();
  return words(query).every((word) => text.includes(word));
}

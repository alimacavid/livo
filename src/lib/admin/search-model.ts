export type SearchItem = {
  id: string;
  label: string;
  detail?: string;
  fields?: string[];
  group?: string;
  href?: string;
  archived?: boolean;
};
export function normalizeSearch(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}
function distance(a: string, b: string, limit: number) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i),
    before = previous;
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(
        next[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    if (Math.min(...next) > limit) return limit + 1;
    before = previous;
    previous = next;
  }
  return previous[b.length];
}
export function queryTokens(query: string) {
  const raw = query.trim().slice(0, 120);
  return /^[+\d\s().-]+$/.test(raw)
    ? [raw.replace(/\D/g, "")]
    : normalizeSearch(raw).split(" ").filter(Boolean);
}
export function tokenMatch(value: string, token: string): number {
  const text = normalizeSearch(value);
  if (text.includes(token) || text.replace(/ /g, "").includes(token))
    return text === token ? 0 : 1;
  if (token.length < 4 || /^\d+$/.test(token) || /^[a-f0-9]{6,}$/i.test(token))
    return Infinity;
  const limit = token.length >= 8 ? 2 : 1;
  return text
    .split(" ")
    .some((word) => word.length >= 4 && distance(word, token, limit) <= limit)
    ? 3
    : Infinity;
}
export function searchItems(items: SearchItem[], query: string) {
  const tokens = queryTokens(query);
  if (!tokens.length) return items;
  return items
    .map((item, index) => {
      const fields = [item.label, item.detail || "", ...(item.fields || [])];
      const scores = tokens.map((token) =>
        Math.min(...fields.map((f) => tokenMatch(f, token))),
      );
      return { item, index, score: scores.reduce((a, b) => a + b, 0) };
    })
    .filter((x) => Number.isFinite(x.score))
    .sort(
      (a, b) =>
        Number(!!a.item.archived) - Number(!!b.item.archived) ||
        a.score - b.score ||
        a.index - b.index,
    )
    .map((x) => x.item);
}
// Original characters are retained so accents, spaces and formatted phones stay readable.
export function highlightParts(
  text: string,
  query: string,
): { text: string; match: boolean }[] {
  const tokens = queryTokens(query),
    marked = new Set<number>();
  let normalized = "",
    map: number[] = [];
  for (let i = 0; i < text.length; i++)
    for (const ch of normalizeSearch(text[i])) {
      normalized += ch;
      map.push(i);
    }
  for (const token of tokens) {
    let from = 0,
      at: number;
    while ((at = normalized.indexOf(token, from)) >= 0) {
      for (let n = at; n < at + token.length; n++) marked.add(map[n]);
      from = at + Math.max(1, token.length);
    }
    if (!normalized.includes(token) && token.length >= 4) {
      for (const word of text.matchAll(/[\p{L}\p{N}]+/gu))
        if (tokenMatch(word[0], token) === 3)
          for (let i = word.index; i < word.index + word[0].length; i++)
            marked.add(i);
    }
  }
  const out: { text: string; match: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    const match = marked.has(i);
    if (out.at(-1)?.match === match) out[out.length - 1].text += text[i];
    else out.push({ text: text[i], match });
  }
  return out;
}

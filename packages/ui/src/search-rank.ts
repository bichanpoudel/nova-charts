/** Text matching shared by quick search and the indicators dialog: scoring, ordering and what to highlight. */

const isWordChar = (c: string | undefined): boolean => !!c && /[\p{L}\p{N}]/u.test(c);
const startsWord = (t: string, i: number): boolean => i === 0 || !isWordChar(t[i - 1]);
const endsWord = (t: string, i: number): boolean => !isWordChar(t[i]);
const normalize = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Best place to match `q` in `t`: the start of a word when there is one, else the first occurrence. */
function bestIndex(t: string, q: string): number {
  const first = t.indexOf(q);
  for (let i = first; i >= 0; i = t.indexOf(q, i + 1)) if (startsWord(t, i)) return i;
  return first;
}

function isSubsequence(t: string, q: string): boolean {
  let i = 0;
  for (const c of t) if (c === q[i]) i++;
  return i === q.length;
}

/** Scores at or below this are loose guesses, worth showing only when nothing matches properly. */
export const LOOSE_MATCH = 10;

/**
 * How well `query` matches `text`, 0 to 100 (0 = no match). Exact, then prefix, word start, initials
 * ("sma" for "Simple moving average"), every word in any order, anywhere inside, and last a loose
 * letters-in-order match that forgives a missed key.
 */
export function matchScore(text: string, query: string): number {
  const t = text.toLowerCase();
  const q = normalize(query);
  if (!q || !t) return 0;
  // Between equal matches the shorter text is the closer one.
  const short = Math.min(t.length, 90) / 100;
  if (t === q) return 100;
  const i = bestIndex(t, q);
  const whole = i >= 0 && endsWord(t, i + q.length) ? 4 : 0;
  if (i === 0) return 90 + whole - short;
  if (i > 0 && startsWord(t, i)) return 75 + whole - short;
  const initials = t.split(/[^\p{L}\p{N}]+/u).map((w) => w[0] ?? '').join('');
  if (q.length > 1 && initials.startsWith(q)) return 60 - short;
  const words = q.split(' ');
  if (words.length > 1) {
    const at = words.map((w) => bestIndex(t, w));
    if (at.every((k) => k >= 0)) return (at.every((k) => startsWord(t, k)) ? 55 : 30) - short;
  }
  if (i > 0) return 40 - short;
  return q.length >= 4 && isSubsequence(t, q) ? LOOSE_MATCH - short : 0;
}

/** Parts of `text` to highlight for `query`, as sorted, non-overlapping [start, end) pairs. */
export function matchRanges(text: string, query: string): Array<[number, number]> {
  const t = text.toLowerCase();
  const q = normalize(query);
  // Some letters change length in lower case; offsets would then point at the wrong characters.
  if (!q || t.length !== text.length) return [];
  const i = bestIndex(t, q);
  if (i >= 0) return [[i, i + q.length]];
  const found = q.split(' ').map((w) => ({ at: bestIndex(t, w), n: w.length }));
  if (found.some((f) => f.at < 0)) return [];
  const out: Array<[number, number]> = [];
  for (const { at, n } of found.sort((a, b) => a.at - b.at)) {
    const last = out[out.length - 1];
    if (last && at <= last[1]) last[1] = Math.max(last[1], at + n);
    else out.push([at, at + n]);
  }
  return out;
}

/** Items with a score, best first (ties keep their order). Loose guesses are dropped once anything matches properly. */
export function rank<T>(items: readonly T[], score: (item: T) => number): Array<{ item: T; score: number }> {
  const hits = items.map((item) => ({ item, score: score(item) })).filter((x) => x.score > 0);
  const solid = hits.some((x) => x.score > LOOSE_MATCH);
  return hits.filter((x) => !solid || x.score > LOOSE_MATCH).sort((a, b) => b.score - a.score);
}

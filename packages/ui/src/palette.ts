import { BRAND } from '@nova-charts/core';
import type { SymbolSearchResult } from '@nova-charts/data';
import type { Command } from './commands';
import { matchScore, rank } from './search-rank';
import type { LayoutMeta } from './state/storage';

export type PaletteRow = { key: string; label: string } & ({ kind: 'cmd'; cmd: Command } | { kind: 'symbol'; r: SymbolSearchResult } | { kind: 'layout'; m: LayoutMeta });

export interface PaletteGroup {
  title: string;
  rows: PaletteRow[];
}

/** Groups generated from long lists: found by typing, not shown before. Their heading replaces the "Draw: " prefix. */
const LISTED = new Set(['Interval', 'Chart type', 'Range', 'Drawing', 'Add indicator']);

const shortLabel = (c: Command): string => (LISTED.has(c.group) ? c.label.replace(/^[^:]+: /, '') : c.label);

function commandScore(c: Command, q: string): number {
  const keywords = (c.keywords ?? '').split(' ').map((k) => matchScore(k, q) * 0.97);
  // A group name ("drawing", "scale") lists its commands, after everything that matches by itself.
  const group = q.length > 2 && c.group.toLowerCase().startsWith(q) ? 20 : 0;
  return Math.max(matchScore(shortLabel(c), q), matchScore(c.label, q) * 0.95, group, ...keywords);
}

const MAX_ROWS = 60;

/** Rows of quick search under headings. The group holding the best match comes first, so Enter runs it. */
export function paletteGroups({ query, commands, symbols, layouts, recent }: { query: string; commands: readonly Command[]; symbols: readonly SymbolSearchResult[]; layouts: readonly LayoutMeta[]; recent: readonly string[] }): PaletteGroup[] {
  const q = query.trim().toLowerCase();
  const groups = new Map<string, PaletteRow[]>();
  const push = (title: string, row: PaletteRow): void => {
    const g = groups.get(title);
    if (g) g.push(row);
    else groups.set(title, [row]);
  };
  const cmdRow = (cmd: Command, label: string): PaletteRow => ({ kind: 'cmd', key: `cmd:${cmd.id}`, label, cmd });
  if (!q) {
    for (const id of recent) {
      const c = commands.find((x) => x.id === id);
      if (c) push('Recent', cmdRow(c, c.label));
    }
    for (const c of commands) if (!LISTED.has(c.group) && !recent.includes(c.id)) push(c.group, cmdRow(c, c.label));
  } else {
    const candidates: Array<{ title: string; row: PaletteRow; score: number }> = [
      ...symbols.map((r) => ({
        title: 'Symbols',
        row: { kind: 'symbol', key: `sym:${r.symbol}`, label: `${r.ticker}, ${r.name}`, r } as PaletteRow,
        // The data source already decided that it matches.
        score: Math.max(matchScore(r.ticker, q), matchScore(r.name, q) * 0.9, 25),
      })),
      ...commands.map((c) => ({ title: c.group, row: cmdRow(c, shortLabel(c)), score: commandScore(c, q) })),
      ...layouts.map((m) => ({ title: 'Saved layouts', row: { kind: 'layout', key: `lay:${m.id}`, label: m.name, m } as PaletteRow, score: matchScore(m.name, q) })),
    ];
    for (const { item } of rank(candidates, (x) => x.score).slice(0, MAX_ROWS)) push(item.title, item.row);
  }
  return [...groups].map(([title, rows]) => ({ title, rows }));
}

const RECENT_KEY = `${BRAND.storagePrefix}:recent-commands`;
const RECENT_LIMIT = 5;

/** Ids of the commands last run from quick search, newest first. */
export function recentCommands(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, RECENT_LIMIT) : [];
  } catch {
    return [];
  }
}

export function rememberCommand(id: string): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...recentCommands().filter((x) => x !== id)].slice(0, RECENT_LIMIT)));
  } catch {
    // Storage full or blocked: the list just stays as it was.
  }
}

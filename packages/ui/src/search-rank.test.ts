import { allIndicators, registerBuiltInIndicators } from '@nova-charts/indicators';
import { describe, expect, it } from 'vitest';
import { searchIndicators } from './indicators/indicator-search';
import { paletteGroups } from './palette';
import { matchRanges, matchScore, rank } from './search-rank';

describe('search ranking', () => {
  it('prefers exact, prefix and word starts over matches inside a word', () => {
    const items = ['Baseline', 'Trend line', 'Line break', 'Line'];
    expect(rank(items, (t) => matchScore(t, 'line')).map((x) => x.item)).toEqual(['Line', 'Line break', 'Trend line', 'Baseline']);
    expect(matchScore('Trend line', 'zzz')).toBe(0);
  });
  it('highlights the start of a word, or each word typed', () => {
    expect(matchRanges('Baseline line', 'line')).toEqual([[9, 13]]);
    expect(matchRanges('Trend line', 'line tr')).toEqual([[0, 2], [6, 10]]);
  });
  it('finds indicators by short name and common abbreviations', () => {
    registerBuiltInIndicators();
    const first = (q: string): string | undefined => searchIndicators(allIndicators(), q)[0]?.id;
    expect(first('rsi')).toBe('rsi');
    expect(first('bb')).toBe('bollinger');
    expect(first('rma')).toBe('smma');
    expect(searchIndicators(allIndicators(), 'ma').slice(0, 2).map((d) => d.id)).toEqual(['sma', 'ema']);
  });
  it('lists recently used commands first, and the best match on top once typed', () => {
    const run = (): void => undefined;
    const commands = [
      { id: 'a', label: 'Go to live', group: 'Chart', run },
      { id: 'b', label: 'Draw: Trend line', group: 'Drawing', run },
      { id: 'c', label: 'Chart type: Line', group: 'Chart type', run },
    ];
    const base = { commands, symbols: [], layouts: [] };
    expect(paletteGroups({ ...base, query: '', recent: ['b'] }).map((g) => g.title)).toEqual(['Recent', 'Chart']);
    expect(paletteGroups({ ...base, query: 'line', recent: [] })[0]!.rows[0]!.key).toBe('cmd:c');
  });
});

import type { IndicatorDefinition } from '@nova-charts/indicators';
import { matchScore, rank } from '../search-rank';

/** Other names traders type, by indicator id. */
const ALIASES: Record<string, readonly string[]> = {
  sma: ['MA'],
  ema: ['MA'],
  smma: ['RMA', 'Wilder'],
  lsma: ['Linear regression'],
  bollinger: ['BBands'],
  stoch: ['KD', 'Stochastic oscillator'],
  psar: ['PSAR', 'Stop and reverse'],
  'williams-r': ['WPR', 'WillR'],
  ichimoku: ['Kumo'],
  supertrend: ['ST'],
  zigzag: ['ZZ'],
  vwap: ['Volume weighted average price'],
  'linreg-channel': ['LRC'],
  'prev-period-hl': ['PDH', 'PDL', 'Previous day high low'],
  'swing-levels': ['Fractals'],
  'pivots-standard': ['PP', 'Floor pivots'],
  dmi: ['DI+', 'DI-'],
  chop: ['CI'],
  adr: ['Average daily range'],
  momentum: ['MTM'],
  stdev: ['SD', 'Sigma'],
  'historical-volatility': ['Realized volatility', 'Realised volatility'],
  ad: ['ADL', 'Accumulation distribution'],
  eom: ['EMV'],
  'elder-ray': ['Bull power', 'Bear power'],
  'force-index': ['Elder force index'],
  'cum-volume-delta': ['Delta'],
};

type Searchable = Pick<IndicatorDefinition, 'id' | 'name' | 'short'>;

/** Indicators matching the query by short name, name or a common abbreviation, best first. No query: all, as given. */
export function searchIndicators<T extends Searchable>(defs: readonly T[], query: string): T[] {
  if (!query.trim()) return [...defs];
  return rank(defs, (d) => Math.max(matchScore(d.short, query), matchScore(d.name, query) * 0.99, ...(ALIASES[d.id] ?? []).map((a) => matchScore(a, query) * 0.98))).map((x) => x.item);
}

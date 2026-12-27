import { lazyPart, preloadWhenIdle } from './part';

/**
 * Everything the first chart does not need, one entry per dialog or panel. Import these modules
 * nowhere else from code that runs at startup, or they move back into the initial download
 * (`pnpm size` enforces its budget).
 */
export const parts = {
  symbolSearch: lazyPart(() => import('../topbar/SymbolSearch').then((m) => m.SymbolSearchDialog)),
  palette: lazyPart(() => import('../dialogs').then((m) => m.CommandPalette)),
  shortcuts: lazyPart(() => import('../dialogs').then((m) => m.ShortcutsDialog)),
  goToDate: lazyPart(() => import('../dialogs').then((m) => m.GoToDateDialog)),
  indicators: lazyPart(() => import('../indicators/IndicatorDialogs').then((m) => m.IndicatorsDialog)),
  indicatorSettings: lazyPart(() => import('../indicators/IndicatorDialogs').then((m) => m.IndicatorSettingsDialog)),
  chartSettings: lazyPart(() => import('../ChartSettings').then((m) => m.ChartSettingsDialog)),
  alerts: lazyPart(() => import('../AlertsDialog').then((m) => m.AlertsDialog)),
  drawingToolbar: lazyPart(() => import('../drawings/DrawingToolbar').then((m) => m.DrawingToolbar)),
  drawingSettings: lazyPart(() => import('../drawings/DrawingSettings').then((m) => m.DrawingSettingsDialog)),
  watchlist: lazyPart(() => import('../Watchlist').then((m) => m.Watchlist)),
  alertsPanel: lazyPart(() => import('../RightPanels').then((m) => m.AlertsPanel)),
  eventsPanel: lazyPart(() => import('../RightPanels').then((m) => m.EventsPanel)),
  analyzerPanel: lazyPart(() => import('../sidebar/ChartAnalyzer').then((m) => m.ChartAnalyzerPanel)),
  dataPanel: lazyPart(() => import('../sidebar/panels').then((m) => m.DataWindowPanel)),
  scriptsPanel: lazyPart(() => import('../sidebar/panels').then((m) => m.ScriptsPanel)),
  editor: lazyPart(() => import('../indicators/PapayaEditor').then((m) => m.PapayaEditor)),
};

let started = false;
/** Call once the first chart is on screen: fetches every part in the background so first opens are instant. */
export function preloadParts(): void {
  if (started) return;
  started = true;
  void preloadWhenIdle(Object.values(parts));
}

import type { ChartStyle, PriceScaleMode, ThemeMode, ZoomAnchor } from '@nova-charts/core';
import type { ColorThemeId } from '../color-themes';
import type { Drawing, DrawingStyle, MagnetMode, ParamValue } from '@nova-charts/drawings';
import type { IndicatorInstance } from '@nova-charts/indicators';
import type { PriceAlert } from '../alerts-logic';

/** One chart in a layout. Serialisable. */
export interface ChartSlot {
  id: string;
  symbol: string;
  interval: string;
  style: ChartStyle;
  scaleMode: PriceScaleMode;
  inverted: boolean;
  lockRatio: boolean;
  extendedHours: boolean;
  /** Overlay symbols (compare). */
  compare: string[];
  /** Indicators on this chart, in pane order. Optional for layouts saved before indicators existed. */
  indicators?: IndicatorInstance[];
}

export type GridId = '1' | '2h' | '2v' | '3' | '4' | '6' | '8' | '16' | `custom:${number}x${number}`;

/** A saved layout. Versioned for migrations. */
export interface LayoutDoc {
  version: 1;
  id: string;
  name: string;
  grid: GridId;
  charts: ChartSlot[];
  active: number;
  favorite: boolean;
  updatedAt: number;
  thumbnail?: string;
  /** Drawings by symbol: every chart showing a symbol shares (syncs) its drawings. */
  drawings?: Record<string, Drawing[]>;
}

export interface ToolTemplate {
  name: string;
  style: Partial<DrawingStyle>;
  params: Record<string, ParamValue>;
}

export type ClockZone = 'exchange' | 'local' | string;

/** Panels of the right sidebar. */
export type RightPanelId = 'watchlist' | 'alerts' | 'data' | 'events' | 'scripts' | 'analyzer';

export interface Prefs {
  theme: ThemeMode;
  /** Accent colour theme (see color-themes.ts). */
  colorTheme: ColorThemeId;
  favIntervals: string[];
  favStyles: ChartStyle[];
  recentSymbols: string[];
  recentLayouts: string[];
  autosave: boolean;
  /** Display time zone: exchange zone of the symbol, the browser's, or an IANA zone / UTC. */
  clockZone: ClockZone;
  zoomAnchor: ZoomAnchor;
  rightOffset: number;
  snapshotIncludeDrawings: boolean;
  customIntervals: string[];
  /** Chart templates: named style/scale presets. */
  chartTemplates: Array<{ name: string; style: ChartStyle; scaleMode: PriceScaleMode; inverted: boolean }>;
  // ---- drawing preferences ----
  magnet: MagnetMode;
  stayInDrawingMode: boolean;
  lockDrawings: boolean;
  hideDrawings: boolean;
  favoriteTools: string[];
  favoritesBarVisible: boolean;
  /** Last tool used per toolbar category (shown as the category icon). */
  lastTool: Record<string, string>;
  /** Saved style templates per tool type. */
  toolTemplates: Record<string, ToolTemplate[]>;
  /** Shortcut overrides: tool type -> "Alt+X" ('' disables). */
  toolShortcuts: Record<string, string>;
  recentEmoji: string[];
  /** Watchlist symbols. */
  watchlist: string[];
  /** Right sidebar (icon rail) shown, and which of its panels is open (null = rail only). */
  rightSidebar: boolean;
  rightPanel: RightPanelId | null;
  /** Drawing toolbar on the left shown. */
  leftToolbar: boolean;
  /** Starred indicator types (shown first in the dialog). */
  favoriteIndicators: string[];
  /** Saved sets of indicators (inputs and styles, without ids). */
  indicatorTemplates: Array<{ name: string; indicators: Array<Omit<IndicatorInstance, 'id'>> }>;
  /** Price alerts (watched while the terminal is open). */
  alerts: PriceAlert[];
  alertSound: boolean;
  alertDesktop: boolean;
  /** Chart appearance (settings dialog). */
  chart: ChartAppearance;
  /** The user's Papaya scripts. */
  scripts: SavedScript[];
  /** Papaya editor panel height in px. */
  editorHeight: number;
}

export interface SavedScript {
  id: string;
  name: string;
  source: string;
  updatedAt: number;
}

export interface Notice {
  id: number;
  time: number;
  text: string;
  kind: 'info' | 'success' | 'error';
  read: boolean;
}

export type SaveStatus = 'saved' | 'saving' | 'unsaved';

export interface ChartAppearance {
  /** Candle colours; null = theme default. */
  upColor: string | null;
  downColor: string | null;
  background: string | null;
  gridVertical: boolean;
  gridHorizontal: boolean;
  /** 'free': price follows the pointer; 'magnet': snaps to OHLC. */
  crosshair: 'free' | 'magnet';
  /** Axis and label text size in px. */
  fontSize: number;
  showVolume: boolean;
  showPriceLine: boolean;
  showCountdown: boolean;
  /** Earnings, dividends, news… markers along the bottom of the chart. */
  showEvents: boolean;
}

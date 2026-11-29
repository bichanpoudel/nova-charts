import type { ChartStyle, PriceScaleMode, ThemeMode, ZoomAnchor } from '@nova-charts/core';
import type { Drawing, DrawingStyle, MagnetMode, ParamValue } from '@nova-charts/drawings';
import type { IndicatorInstance } from '@nova-charts/indicators';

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

export interface Prefs {
  theme: ThemeMode;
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
  objectTreeOpen: boolean;
  recentEmoji: string[];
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

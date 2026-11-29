import type { ChartStyle, PriceScaleMode, ThemeMode, ZoomAnchor } from '@nova-charts/core';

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
}

export interface Notice {
  id: number;
  time: number;
  text: string;
  kind: 'info' | 'success' | 'error';
  read: boolean;
}

export type SaveStatus = 'saved' | 'saving' | 'unsaved';

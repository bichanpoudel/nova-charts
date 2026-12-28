import * as L from 'lucide-react';
import type { ComponentType, ReactNode, SVGProps, JSX } from 'react';
import type { ChartStyle } from '@nova-charts/core';

/**
 * Original icon set: 24px grid, one hairline stroke at every size, round caps and joins.
 * Every glyph here was drawn for this project.
 */
type IconProps = SVGProps<SVGSVGElement> & { size?: number };

/** Line weight of every icon in screen pixels, whatever its size. */
const LINE = 1.25;

function make(paths: ReactNode, displayName: string): (p: IconProps) => JSX.Element {
  const C = ({ size = 21, ...rest }: IconProps): JSX.Element => (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={(LINE * 24) / size}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {paths}
    </svg>
  );
  C.displayName = displayName;
  return C;
}

/** Wrap a Lucide icon with our defaults (21px, hairline stroke, decorative). */
function lucide(Icon: ComponentType<L.LucideProps>, displayName: string): (p: IconProps) => JSX.Element {
  const C = ({ size = 21, ...rest }: IconProps): JSX.Element => <Icon size={size} absoluteStrokeWidth strokeWidth={LINE} aria-hidden="true" focusable="false" {...(rest as L.LucideProps)} />;
  C.displayName = displayName;
  return C;
}

/** GitHub mark (simplified outline drawn for this project). */
export const IconGitHub = make(<path d="M9 19c-4 1.3-4-2-6-2.5m12 4.5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.7 4.7 0 0 0-1.3-3.2 4.3 4.3 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12 12 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.3 4.3 0 0 0-.1 3.2A4.7 4.7 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" />, 'IconGitHub');

/** Standard UI icons from Lucide (ISC licence), wrapped so every icon shares size and stroke. */
export const IconSearch = lucide(L.Search, 'IconSearch');
export const IconPlus = lucide(L.Plus, 'IconPlus');
export const IconPlusCircle = lucide(L.CirclePlus, 'IconPlusCircle');
export const IconChevronDown = lucide(L.ChevronDown, 'IconChevronDown');
export const IconChevronRight = lucide(L.ChevronRight, 'IconChevronRight');
export const IconClose = lucide(L.X, 'IconClose');
export const IconCheck = lucide(L.Check, 'IconCheck');
export const IconStar = lucide(L.Star, 'IconStar');
export const IconMore = lucide(L.Ellipsis, 'IconMore');
export const IconIndicators = lucide(L.ChartSpline, 'IconIndicators');
export const IconTemplates = lucide(L.LayoutTemplate, 'IconTemplates');
export const IconAlert = lucide(L.AlarmClock, 'IconAlert');
export const IconReplay = lucide(L.Rewind, 'IconReplay');
export const IconUndo = lucide(L.Undo2, 'IconUndo');
export const IconRedo = lucide(L.Redo2, 'IconRedo');
export const IconGrid = lucide(L.LayoutGrid, 'IconGrid');
export const IconSave = lucide(L.Save, 'IconSave');
export const IconSettings = lucide(L.Settings, 'IconSettings');
export const IconFullscreen = lucide(L.Maximize, 'IconFullscreen');
export const IconExitFullscreen = lucide(L.Minimize, 'IconExitFullscreen');
export const IconCamera = lucide(L.Camera, 'IconCamera');
export const IconBell = lucide(L.Bell, 'IconBell');
export const IconSun = lucide(L.Sun, 'IconSun');
export const IconMoon = lucide(L.Moon, 'IconMoon');
export const IconHelp = lucide(L.CircleHelp, 'IconHelp');
export const IconCalendar = lucide(L.Calendar, 'IconCalendar');
export const IconClock = lucide(L.Clock, 'IconClock');
export const IconDownload = lucide(L.Download, 'IconDownload');
export const IconCopy = lucide(L.Copy, 'IconCopy');
export const IconExternal = lucide(L.ExternalLink, 'IconExternal');
export const IconFolder = lucide(L.Folder, 'IconFolder');
export const IconTrash = lucide(L.Trash2, 'IconTrash');
export const IconEdit = lucide(L.Pencil, 'IconEdit');
export const IconUpload = lucide(L.Upload, 'IconUpload');
export const IconFit = lucide(L.MoveHorizontal, 'IconFit');
export const IconLive = lucide(L.ChevronsRight, 'IconLive');
export const IconLock = lucide(L.Lock, 'IconLock');
export const IconKeyboard = lucide(L.Keyboard, 'IconKeyboard');
export const IconCommand = lucide(L.Command, 'IconCommand');
export const IconHistory = lucide(L.History, 'IconHistory');
export const IconEye = lucide(L.Eye, 'IconEye');
export const IconEyeOff = lucide(L.EyeOff, 'IconEyeOff');
export const IconWatchlist = lucide(L.List, 'IconWatchlist');
export const IconSidebar = lucide(L.PanelRight, 'IconSidebar');
export const IconMagnet = lucide(L.Magnet, 'IconMagnet');
export const IconCode = lucide(L.SquareCode, 'IconCode');
export const IconReset = lucide(L.RotateCcw, 'IconReset');
export const IconScale = lucide(L.Percent, 'IconScale');
export const IconInvert = lucide(L.ArrowUpDown, 'IconInvert');
export const IconTheme = lucide(L.SunMoon, 'IconTheme');
export const IconZoom = lucide(L.ZoomIn, 'IconZoom');

// ---- chart type icons -----------------------------------------------------------

const ChartTypeIcons: Record<ChartStyle, (p: IconProps) => JSX.Element> = {
  bars: make(<path d="M6 5v13M4 8h2M6 14h2M12 7v12M10 9h2M12 16h2M18 4v12M16 12h2M18 6h2" />, 'IcBars'),
  candles: make(<><path d="M7 3.5v3M7 15.5v4M17 5.5v3M17 17v2.5" /><rect x="5" y="6.5" width="4" height="9" rx=".5" fill="currentColor" /><rect x="15" y="8.5" width="4" height="8.5" rx=".5" /></>, 'IcCandles'),
  'hollow-candles': make(<><path d="M7 3.5v3M7 15.5v4M17 5.5v3M17 17v2.5" /><rect x="5" y="6.5" width="4" height="9" rx=".5" /><rect x="15" y="8.5" width="4" height="8.5" rx=".5" /></>, 'IcHollow'),
  'volume-candles': make(<><path d="M6 4v3M6 15v4M16.5 5v3M16.5 17v2" /><rect x="3.5" y="7" width="5" height="8" rx=".5" fill="currentColor" /><rect x="13" y="8" width="7" height="9" rx=".5" /></>, 'IcVolCandles'),
  line: make(<path d="M3.5 17l5-6 4 3.5 7.5-9" />, 'IcLine'),
  'line-markers': make(<><path d="M4.5 16.5l4-5 4 3.5 6.5-8" /><circle cx="4.5" cy="16.5" r="1.4" fill="currentColor" /><circle cx="8.5" cy="11.5" r="1.4" fill="currentColor" /><circle cx="12.5" cy="15" r="1.4" fill="currentColor" /><circle cx="19" cy="7" r="1.4" fill="currentColor" /></>, 'IcLineMarkers'),
  'step-line': make(<path d="M3.5 17.5h4v-5h5v3h4v-8h4" />, 'IcStep'),
  area: make(<><path d="M3.5 17l5-6 4 3.5 7.5-9V20h-16.5z" fill="currentColor" fillOpacity=".18" /><path d="M3.5 17l5-6 4 3.5 7.5-9" /></>, 'IcArea'),
  'hlc-area': make(<><path d="M3.5 13l5-6 4 3 7.5-6" /><path d="M3.5 19l5-5 4 3 7.5-6" /><path d="M3.5 16l5-5.5 4 3 7.5-6" strokeWidth="2" /></>, 'IcHlc'),
  baseline: make(<><path d="M3 12h18" strokeDasharray="2 2" /><path d="M3.5 15l4-6 4 3 3-5 2.5 9 3.5-3" /></>, 'IcBaseline'),
  columns: make(<path d="M5 20v-7M9.5 20v-11M14 20v-6M18.5 20V6" strokeWidth="3" strokeLinecap="butt" />, 'IcColumns'),
  'high-low': make(<path d="M6 6v10M10.5 9v10M15 4v9M19 7v9" strokeWidth="2.2" />, 'IcHighLow'),
  'heikin-ashi': make(<><path d="M7 4v3M7 15v4M17 6v3M17 16v3" /><rect x="5" y="7" width="4" height="8" rx="1.5" fill="currentColor" /><rect x="15" y="9" width="4" height="7" rx="1.5" /></>, 'IcHeikin'),
  renko: make(<><rect x="3.5" y="14" width="5" height="5" /><rect x="9.5" y="9" width="5" height="5" /><rect x="15.5" y="4" width="5" height="5" fill="currentColor" /></>, 'IcRenko'),
  kagi: make(<path d="M4 18V9h5v7h5V5h6v9" />, 'IcKagi'),
  'line-break': make(<><rect x="4" y="12" width="4" height="7" /><rect x="10" y="7" width="4" height="5" fill="currentColor" /><rect x="16" y="9" width="4" height="7" /></>, 'IcLineBreak'),
  range: make(<><rect x="4" y="11" width="3.5" height="7" rx=".5" /><rect x="10.25" y="6" width="3.5" height="7" rx=".5" fill="currentColor" /><rect x="16.5" y="9" width="3.5" height="7" rx=".5" /><path d="M5.75 8.5v2.5M12 3.5V6M18.25 16v3" /></>, 'IcRange'),
  pnf: make(<><path d="M4 5l3 3M7 5l-3 3M4 10l3 3M7 10l-3 3M4 15l3 3M7 15l-3 3" /><circle cx="12.5" cy="9" r="1.8" /><circle cx="12.5" cy="14" r="1.8" /><path d="M17 10l3 3M20 10l-3 3M17 15l3 3M20 15l-3 3" /></>, 'IcPnf'),
  footprint: make(<><rect x="4" y="4" width="16" height="16" rx="1.5" /><path d="M12 4v16M4 9.3h16M4 14.6h16" /></>, 'IcFootprint'),
  'session-volume-profile': make(<path d="M4 5h9M4 9h14M4 13h11M4 17h6M4 3.5v17" />, 'IcSvp'),
  tpo: make(<path d="M4 6h3M4 10h3M9 10h3M4 14h3M9 14h3M14 14h3M4 18h3M9 18h3" strokeWidth="2.2" />, 'IcTpo'),
};

export function ChartTypeIcon({ type, ...p }: Omit<IconProps, "type"> & { type: ChartStyle }): JSX.Element {
  const C = ChartTypeIcons[type];
  return <C {...p} />;
}

/**
 * Product mark: three rising candles and a spark on an accent tile. Colours come from the
 * theme tokens, so a rebrand recolours it; replace this component to use your own logo.
 */
export function BrandMark({ size = 26, mono = false, ...rest }: SVGProps<SVGSVGElement> & { size?: number; mono?: boolean }): JSX.Element {
  if (mono) {
    // Single-colour mark (currentColor): candles only, for watermarks and quiet places.
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false" {...rest}>
        <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M8 12v16M16 8v16M24 4v16" />
        </g>
        <g fill="currentColor">
          <rect x="5" y="15" width="6" height="9" rx="1.2" />
          <rect x="13" y="11" width="6" height="10" rx="1.2" />
          <rect x="21" y="7" width="6" height="9" rx="1.2" />
        </g>
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false" {...rest}>
      <defs>
        <linearGradient id="nv-brand-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--nv-accent, #7c5cff)" />
          <stop offset="1" stopColor="var(--nv-success, #22ab94)" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="8" fill="url(#nv-brand-g)" />
      <g stroke="#fff" strokeWidth="1.6" strokeLinecap="round">
        <path d="M9 13v12M15 10v13M21 7v12" opacity="0.9" />
      </g>
      <g fill="#fff">
        <rect x="7" y="16" width="4" height="6" rx="1" />
        <rect x="13" y="13" width="4" height="7" rx="1" />
        <rect x="19" y="10" width="4" height="6" rx="1" />
      </g>
      <path d="M25.5 3.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" fill="#fff" />
    </svg>
  );
}

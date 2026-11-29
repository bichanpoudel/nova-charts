import type { ReactNode, SVGProps } from 'react';
import type { ChartStyle } from '@nova-charts/core';

/**
 * Original icon set: 24px grid, 1.5px stroke, round caps and joins.
 * Every glyph here was drawn for this project.
 */
type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function make(paths: ReactNode, displayName: string): (p: IconProps) => JSX.Element {
  const C = ({ size = 18, ...rest }: IconProps): JSX.Element => (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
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

export const IconSearch = make(<><circle cx="10.5" cy="10.5" r="6" /><path d="M15 15l5 5" /></>, 'IconSearch');
export const IconPlus = make(<path d="M12 5v14M5 12h14" />, 'IconPlus');
export const IconPlusCircle = make(<><circle cx="12" cy="12" r="8.5" /><path d="M12 8v8M8 12h8" /></>, 'IconPlusCircle');
export const IconChevronDown = make(<path d="M7 10l5 5 5-5" />, 'IconChevronDown');
export const IconChevronRight = make(<path d="M10 7l5 5-5 5" />, 'IconChevronRight');
export const IconClose = make(<path d="M6 6l12 12M18 6L6 18" />, 'IconClose');
export const IconCheck = make(<path d="M5 12.5l4.5 4.5L19 7.5" />, 'IconCheck');
export const IconStar = make(<path d="M12 3.8l2.5 5.2 5.6.7-4.1 3.9 1 5.6L12 16.5l-5 2.7 1-5.6-4.1-3.9 5.6-.7z" />, 'IconStar');
export const IconMore = make(<><circle cx="6" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="18" cy="12" r="1" /></>, 'IconMore');
export const IconIndicators = make(<><path d="M3.5 18.5c3-1 4.5-9 7.5-9s3.5 5 6 5 3-3 3.5-4" /><path d="M3.5 5.5v13h17" /></>, 'IconIndicators');
export const IconTemplates = make(<><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><path d="M16.5 13.5v6M13.5 16.5h6" /></>, 'IconTemplates');
export const IconAlert = make(<><circle cx="12" cy="13" r="6.5" /><path d="M12 9.5V13l2.2 1.6M5 5.5l2.5-2M19 5.5l-2.5-2" /></>, 'IconAlert');
export const IconReplay = make(<><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" /><path d="M4.5 4.5v3.2h3.2" /><path d="M10.5 9.5v5l4-2.5z" /></>, 'IconReplay');
export const IconUndo = make(<><path d="M9 7.5L5 11.5l4 4" /><path d="M5 11.5h9a5 5 0 0 1 0 10h-2" /></>, 'IconUndo');
export const IconRedo = make(<><path d="M15 7.5l4 4-4 4" /><path d="M19 11.5h-9a5 5 0 0 0 0 10h2" /></>, 'IconRedo');
export const IconGrid = make(<><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M12 4v16M4 12h16" /></>, 'IconGrid');
export const IconSave = make(<><path d="M5 4.5h11l3 3V19a.5.5 0 0 1-.5.5h-13A.5.5 0 0 1 5 19z" /><path d="M8 4.5v4h7v-4M8 19.5v-5.5h8v5.5" /></>, 'IconSave');
export const IconSettings = make(<><circle cx="12" cy="12" r="2.8" /><path d="M12 3.5l1.3 2.1 2.4-.5.6 2.4 2.2 1.1-.9 2.3.9 2.3-2.2 1.1-.6 2.4-2.4-.5L12 20.5l-1.3-2.1-2.4.5-.6-2.4-2.2-1.1.9-2.3-.9-2.3 2.2-1.1.6-2.4 2.4.5z" /></>, 'IconSettings');
export const IconFullscreen = make(<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />, 'IconFullscreen');
export const IconExitFullscreen = make(<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />, 'IconExitFullscreen');
export const IconCamera = make(<><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2h6l1.5 2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5Z" /><circle cx="12" cy="13" r="3.25" /></>, 'IconCamera');
export const IconBell = make(<><path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 2h-14z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></>, 'IconBell');
export const IconSun = make(<><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></>, 'IconSun');
export const IconMoon = make(<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z" />, 'IconMoon');
export const IconHelp = make(<><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1.1.9-1.1 1.7v.5" /><path d="M12 17h.01" /></>, 'IconHelp');
export const IconCalendar = make(<><rect x="4" y="5.5" width="16" height="14" rx="2" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></>, 'IconCalendar');
export const IconClock = make(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>, 'IconClock');
export const IconDownload = make(<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14" />, 'IconDownload');
export const IconCopy = make(<><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" /></>, 'IconCopy');
export const IconExternal = make(<path d="M13.5 4.5h6v6M19.5 4.5l-8 8M17.5 13.5v5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1h5" />, 'IconExternal');
export const IconFolder = make(<path d="M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z" />, 'IconFolder');
export const IconTrash = make(<path d="M5 7h14M10 7V5h4v2M7 7l1 12.5h8L17 7M10.5 10.5v6M13.5 10.5v6" />, 'IconTrash');
export const IconEdit = make(<path d="M14.5 5.5l4 4L9 19H5v-4zM12.5 7.5l4 4" />, 'IconEdit');
export const IconUpload = make(<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 19.5h14" />, 'IconUpload');
export const IconFit = make(<path d="M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3" />, 'IconFit');
export const IconLive = make(<path d="M5 7l5 5-5 5M11 7l5 5-5 5M19.5 6v12" />, 'IconLive');
export const IconLock = make(<><rect x="5.5" y="10.5" width="13" height="9.5" rx="1.5" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /></>, 'IconLock');
export const IconKeyboard = make(<><rect x="3" y="6.5" width="18" height="11" rx="2" /><path d="M7 10.5h.01M10.3 10.5h.01M13.7 10.5h.01M17 10.5h.01M8 14h8" /></>, 'IconKeyboard');
export const IconCommand = make(<path d="M9 6.5a2.5 2.5 0 1 0-2.5 2.5H9zM9 9h6v6H9zM15 9h2.5A2.5 2.5 0 1 0 15 6.5zM15 15v2.5a2.5 2.5 0 1 0 2.5-2.5zM9 15H6.5A2.5 2.5 0 1 0 9 17.5z" />, 'IconCommand');
export const IconHistory = make(<><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" /><path d="M4.5 4.5v3.2h3.2M12 8v4.5l3 1.5" /></>, 'IconHistory');
export const IconWatchlist = make(<><path d="M9 6.5h11M9 12h11M9 17.5h11" /><path d="M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" strokeWidth={2.5} /></>, 'IconWatchlist');
export const IconEye = make(<><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></>, 'IconEye');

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
export function BrandMark({ size = 26, ...rest }: SVGProps<SVGSVGElement> & { size?: number }): JSX.Element {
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

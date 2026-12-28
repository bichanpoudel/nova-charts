import { AlarmClock, PanelRight, PencilRuler } from 'lucide-react';
import type { ReactNode, JSX } from 'react';
import { IconIndicators, IconSettings } from './icons';
import { useTerminal, useTerminalApi } from './state/store';
import { cn } from './utils';

/** Phone navigation: the rails do not fit beside the chart, so their tools open from here, over it. */
export function PhoneBar(): JSX.Element {
  const api = useTerminalApi();
  const overlay = useTerminal((s) => s.overlay);
  const armed = useTerminal((s) => s.activeTool !== null || s.armedAction !== null);
  const s = api.getState();
  const item = (id: string, label: string, icon: ReactNode, onClick: () => void, pressed?: boolean): JSX.Element => (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      className={cn('flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[12px]', pressed ? 'text-accent' : 'text-fg/85')}
      data-testid={`phone-${id}`}
    >
      {icon}
      {label}
    </button>
  );
  const icon = { size: 22, strokeWidth: 1.5, 'aria-hidden': true } as const;
  return (
    <nav aria-label="Main" className="flex shrink-0 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]" data-testid="phone-bar">
      {item('draw', 'Draw', <PencilRuler {...icon} />, () => s.setUi({ overlay: overlay === 'tools' ? null : 'tools' }), overlay === 'tools' || armed)}
      {item('indicators', 'Indicators', <IconIndicators size={22} />, () => s.setUi({ overlay: null, indicatorsOpen: true }))}
      {item('alerts', 'Alerts', <AlarmClock {...icon} />, () => s.setUi({ overlay: null, alertDialog: {} }))}
      {item('panels', 'Panels', <PanelRight {...icon} />, () => {
        if (overlay !== 'panels' && !api.getState().prefs.rightPanel) s.setPrefs({ rightPanel: 'watchlist' });
        s.setUi({ overlay: overlay === 'panels' ? null : 'panels' });
      }, overlay === 'panels')}
      {item('settings', 'Settings', <IconSettings size={22} />, () => s.setUi({ overlay: null, settingsOpen: true }))}
    </nav>
  );
}

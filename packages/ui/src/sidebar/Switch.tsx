import type { JSX } from 'react';
import { cn } from '../utils';

/** On/off switch: small in the sidebar panels, larger in dialogs. */
export function Switch({ checked, onChange, label, disabled, testId, large }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; testId?: string; large?: boolean }): JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      data-testid={testId}
      className={cn('nv-switch', large && 'nv-switch-lg')}
    >
      <span />
    </button>
  );
}

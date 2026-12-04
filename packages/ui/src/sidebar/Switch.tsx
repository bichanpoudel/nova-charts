import { cn } from '../utils';

/** Small on/off switch used by the sidebar panels. */
export function Switch({ checked, onChange, label, disabled, testId }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; testId?: string }): JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      data-testid={testId}
      className={cn('relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50', checked ? 'bg-accent' : 'border border-line bg-hover')}
    >
      <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-bg transition-[left]', checked ? 'left-[18px]' : 'left-0.5')} />
    </button>
  );
}

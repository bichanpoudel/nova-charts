import * as Dialog from '@radix-ui/react-dialog';
import * as Menu from '@radix-ui/react-dropdown-menu';
import * as Tooltip from '@radix-ui/react-tooltip';
import { clsx } from 'clsx';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { IconClose } from './icons';

export const cn = clsx;

/** Shortcut text formatted for the platform (Ctrl vs ⌘). */
export function shortcutLabel(s: string): string {
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  return mac ? s.replace(/Ctrl\+/g, '⌘').replace(/Alt\+/g, '⌥').replace(/Shift\+/g, '⇧') : s;
}

export function Kbd({ children }: { children: ReactNode }): JSX.Element {
  return <kbd className="nv-kbd">{children}</kbd>;
}

export interface TipProps {
  label: string;
  shortcut?: string;
  side?: 'top' | 'bottom' | 'left' | 'right';
  children: ReactNode;
}

/** Tooltip with an optional shortcut hint. */
export function Tip({ label, shortcut, side = 'bottom', children }: TipProps): JSX.Element {
  return (
    <Tooltip.Root delayDuration={350}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side={side} sideOffset={6} className="nv-tooltip flex items-center gap-2">
          {label}
          {shortcut && <Kbd>{shortcutLabel(shortcut)}</Kbd>}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export interface BarButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Accessible name and tooltip text. */
  label: string;
  shortcut?: string;
  active?: boolean;
  /** Show only an icon (label goes to aria-label). */
  iconOnly?: boolean;
}

/** Slim toolbar button with tooltip + shortcut. */
export const BarButton = forwardRef<HTMLButtonElement, BarButtonProps>(function BarButton(
  { label, shortcut, active, iconOnly = true, className, children, ...rest },
  ref,
) {
  const btn = (
    <button
      ref={ref}
      type="button"
      aria-label={iconOnly ? label : undefined}
      aria-pressed={active}
      className={cn(
        'inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-sm text-fg transition-colors',
        'hover:bg-hover disabled:opacity-40 disabled:hover:bg-transparent',
        iconOnly ? 'w-10' : 'px-2',
        active && 'bg-[color-mix(in_srgb,var(--nv-accent)_18%,transparent)] text-accent',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
  return (
    <Tip label={label} shortcut={shortcut}>
      {btn}
    </Tip>
  );
});

export function Divider(): JSX.Element {
  return <div className="mx-1 h-7 w-px shrink-0 bg-line" aria-hidden="true" />;
}

// ---- menus -------------------------------------------------------------------------

export const MenuRoot = Menu.Root;
export const MenuTrigger = Menu.Trigger;

export function MenuContent({ children, className, align = 'start' }: { children: ReactNode; className?: string; align?: 'start' | 'end' | 'center' }): JSX.Element {
  return (
    <Menu.Portal>
      <Menu.Content align={align} sideOffset={4} collisionPadding={8} className={cn('nv-menu', className)}>
        {children}
      </Menu.Content>
    </Menu.Portal>
  );
}

export function MenuItem({
  children,
  onSelect,
  disabled,
  shortcut,
  icon,
  checked,
  'data-testid': testId,
}: {
  children: ReactNode;
  onSelect?: (e: Event) => void;
  disabled?: boolean;
  shortcut?: string;
  icon?: ReactNode;
  checked?: boolean;
  'data-testid'?: string;
}): JSX.Element {
  return (
    <Menu.Item className="nv-item" disabled={disabled} onSelect={onSelect} data-testid={testId}>
      <span className="flex w-7 shrink-0 justify-center text-muted">{icon}</span>
      <span className="flex-1 truncate">{children}</span>
      {checked && <span className="text-accent">✓</span>}
      {shortcut && <Kbd>{shortcutLabel(shortcut)}</Kbd>}
    </Menu.Item>
  );
}

export function MenuLabel({ children }: { children: ReactNode }): JSX.Element {
  return <Menu.Label className="nv-label">{children}</Menu.Label>;
}

export function MenuSep(): JSX.Element {
  return <Menu.Separator className="nv-sep" />;
}

// ---- dialogs ---------------------------------------------------------------------------

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
  wide,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
  wide?: boolean;
}): JSX.Element {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="nv-overlay" />
        <Dialog.Content className={cn('nv-dialog', wide && 'w-[min(880px,calc(100vw-24px))]', className)} aria-describedby={description ? undefined : undefined}>
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <Dialog.Title className="text-[17px] font-semibold">{title}</Dialog.Title>
            <Dialog.Close className="inline-flex h-9 w-9 items-center justify-center rounded-sm text-muted hover:bg-hover" aria-label="Close">
              <IconClose size={20} />
            </Dialog.Close>
          </div>
          {description ? <Dialog.Description className="sr-only">{description}</Dialog.Description> : <Dialog.Description className="sr-only">{title}</Dialog.Description>}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Highlight matches of `query` in `text` (case-insensitive). */
export function Highlight({ text, query }: { text: string; query: string }): JSX.Element {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-[2px] bg-[color-mix(in_srgb,var(--nv-accent)_30%,transparent)] text-fg">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

export const TooltipProvider = Tooltip.Provider;

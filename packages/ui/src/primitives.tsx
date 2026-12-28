import { matchRanges } from './search-rank';
import { cn, shortcutLabel } from './utils';
import * as Dialog from '@radix-ui/react-dialog';
import * as Menu from '@radix-ui/react-dropdown-menu';
import * as Tooltip from '@radix-ui/react-tooltip';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode, type JSX } from 'react';
import { IconCheck, IconClose } from './icons';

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
  /** Secondary action: drawn muted until hovered, so the main controls read first. */
  quiet?: boolean;
  /** Show only an icon (label goes to aria-label). */
  iconOnly?: boolean;
}

/** Slim toolbar button with tooltip + shortcut. */
export const BarButton = forwardRef<HTMLButtonElement, BarButtonProps>(function BarButton(
  { label, shortcut, active, quiet, iconOnly = true, className, children, ...rest },
  ref,
) {
  const btn = (
    <button
      ref={ref}
      type="button"
      aria-label={iconOnly ? label : undefined}
      aria-pressed={active}
      className={cn(
        'inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-sm transition-colors',
        !active && (quiet ? 'text-muted enabled:hover:text-fg' : 'text-fg'),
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
    <Menu.Item className="nv-item" disabled={disabled} onSelect={onSelect} data-testid={testId} aria-current={checked || undefined}>
      {/* theme.css drops this column from menus where no item has an icon. */}
      <span className="nv-item-icon">{icon}</span>
      <span className="flex-1 truncate">{children}</span>
      {checked && <IconCheck size={18} className="nv-check" />}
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
        <Dialog.Content
          className={cn('nv-dialog', wide && 'w-[min(880px,calc(100vw-24px))]', className)}
          {...(description ? {} : { 'aria-describedby': undefined })}
          onOpenAutoFocus={(e) => {
            // Runs only when no field took focus itself. Focus the dialog, not its first button: that is Close, and it looked selected.
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus();
          }}
        >
          <div className="flex items-center justify-between shrink-0 border-b border-line py-2 pl-4 pr-2">
            <Dialog.Title className="text-[17px] font-semibold">{title}</Dialog.Title>
            <Dialog.Close className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted transition-colors hover:bg-hover hover:text-fg" aria-label="Close">
              <IconClose size={20} />
            </Dialog.Close>
          </div>
          {description && <Dialog.Description className="sr-only">{description}</Dialog.Description>}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Highlight matches of `query` in `text` (case-insensitive; starts of words first, then each word by itself). */
export function Highlight({ text, query }: { text: string; query: string }): JSX.Element {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const [from, to] of matchRanges(text, query)) {
    parts.push(
      text.slice(at, from),
      <mark key={from} className="nv-mark">
        {text.slice(from, to)}
      </mark>,
    );
    at = to;
  }
  return (
    <>
      {parts}
      {text.slice(at)}
    </>
  );
}

/** Key hints along the bottom of a search dialog. Hidden on phones, which have no keys. */
export function KeyHints({ hints, children }: { hints: ReadonlyArray<{ keys: readonly string[]; label: string }>; children?: ReactNode }): JSX.Element {
  return (
    <div className="hidden shrink-0 items-center gap-4 border-t border-line px-4 py-2 text-[13px] text-muted sm:flex">
      {hints.map((h) => (
        <span key={h.label} className="inline-flex items-center gap-1">
          {h.keys.map((k) => (
            <Kbd key={k}>{k}</Kbd>
          ))}
          <span className="ml-0.5">{h.label}</span>
        </span>
      ))}
      {children && <span className="ml-auto">{children}</span>}
    </div>
  );
}

export const TooltipProvider = Tooltip.Provider;

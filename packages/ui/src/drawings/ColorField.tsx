import type { JSX } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { SWATCHES } from './swatches';
import { cn } from '../utils';

const hex = (c: string): string => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#5b8cff');

/** A colour button: a swatch that opens a palette, a custom picker and (optionally) an opacity slider. */
export function ColorField({ value, onChange, label, opacity }: { value: string; onChange: (hex: string, opacity?: number) => void; label: string; opacity?: number }): JSX.Element {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" aria-label={label} className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line hover:border-accent" data-testid="color-field">
          <span className="h-5 w-5 rounded-[4px] border border-black/20" style={{ background: value, opacity: opacity ?? 1 }} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content side="bottom" align="end" sideOffset={6} className="nv-menu z-[80] w-[236px] p-3">
          <div className="grid grid-cols-8 gap-1.5">
            {SWATCHES.slice(0, 16).map((c) => (
              <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => onChange(c)} className={cn('h-6 w-6 rounded-[5px] border', c.toLowerCase() === value.toLowerCase() ? 'border-fg ring-1 ring-fg' : 'border-black/20')} style={{ background: c }} />
            ))}
          </div>
          <label className="mt-3 flex items-center justify-between text-[13px] text-muted">
            Custom
            <input type="color" value={hex(value)} onChange={(e) => onChange(e.target.value)} aria-label="Custom colour" />
          </label>
          {opacity !== undefined && (
            <label className="mt-2 flex items-center justify-between gap-3 text-[13px] text-muted">
              Opacity
              <input type="range" min={0.05} max={1} step={0.05} className="w-28" value={opacity} onChange={(e) => onChange(value, +e.target.value)} aria-label="Opacity" />
            </label>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

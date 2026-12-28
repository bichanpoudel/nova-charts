import type { Drawing } from '@nova-charts/drawings';
import { liveValue, sameItems, type LiveValue } from '../chart/live-value';

/** Text being edited on the chart. */
export interface Editing {
  id: string;
  x: number;
  y: number;
  /** 'point': the text sits at the anchor, vertically centred (text tools); 'box': top-left of the drawing (bubbles). */
  at: 'point' | 'box';
  /** Size of the drawn text box, so the editor covers it. */
  minW: number;
  minH: number;
  text: string;
  font: string;
  size: number;
}

/** What the drawing overlay shows. Drawings are immutable, so an unchanged selection has the same items. */
export interface DrawingUi {
  selection: LiveValue<readonly Drawing[]>;
  /** Where the selection toolbar sits. */
  pos: LiveValue<{ x: number; y: number } | null>;
  editing: LiveValue<Editing | null>;
}

export const drawingUi = (): DrawingUi => ({
  selection: liveValue<readonly Drawing[]>([], sameItems),
  pos: liveValue<{ x: number; y: number } | null>(null, (a, b) => a === b || (!!a && !!b && a.x === b.x && a.y === b.y)),
  editing: liveValue<Editing | null>(null),
});

let measureCanvas: HTMLCanvasElement | null = null;
/** Width of the widest line in a font (the editor grows with the text, like typing on the chart). */
export function textWidth(text: string, font: string): number {
  measureCanvas ??= document.createElement('canvas');
  const ctx = measureCanvas.getContext('2d');
  if (!ctx) return text.length * 8;
  ctx.font = font;
  return Math.max(0, ...text.split('\n').map((l) => ctx.measureText(l).width));
}

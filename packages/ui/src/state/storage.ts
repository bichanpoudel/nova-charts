import { BRAND } from '@nova-charts/core';
import type { LayoutDoc } from './types';

export interface LayoutMeta {
  id: string;
  name: string;
  updatedAt: number;
  favorite: boolean;
  thumbnail?: string;
  symbol: string;
  interval: string;
}

/** Pluggable persistence for layouts (localStorage here; IndexedDB/REST adapters implement the same). */
export interface LayoutStorage {
  list(): Promise<LayoutMeta[]>;
  load(id: string): Promise<LayoutDoc | null>;
  save(doc: LayoutDoc): Promise<void>;
  remove(id: string): Promise<void>;
}

const KEY = `${BRAND.storagePrefix}:layouts`;

function readAll(): Record<string, LayoutDoc> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, LayoutDoc>;
  } catch {
    return {};
  }
}

export class LocalLayoutStorage implements LayoutStorage {
  async list(): Promise<LayoutMeta[]> {
    return Object.values(readAll())
      .map((d) => ({
        id: d.id,
        name: d.name,
        updatedAt: d.updatedAt,
        favorite: d.favorite,
        ...(d.thumbnail ? { thumbnail: d.thumbnail } : {}),
        symbol: d.charts[d.active]?.symbol ?? d.charts[0]?.symbol ?? '',
        interval: d.charts[d.active]?.interval ?? '',
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }
  async load(id: string): Promise<LayoutDoc | null> {
    return readAll()[id] ?? null;
  }
  async save(doc: LayoutDoc): Promise<void> {
    const all = readAll();
    all[doc.id] = doc;
    try {
      localStorage.setItem(KEY, JSON.stringify(all));
    } catch {
      // Quota: drop thumbnails and retry once.
      for (const d of Object.values(all)) delete d.thumbnail;
      localStorage.setItem(KEY, JSON.stringify(all));
    }
  }
  async remove(id: string): Promise<void> {
    const all = readAll();
    delete all[id];
    localStorage.setItem(KEY, JSON.stringify(all));
  }
}

/** In-memory storage (tests, embeds without persistence). */
export class MemoryLayoutStorage implements LayoutStorage {
  private docs = new Map<string, LayoutDoc>();
  async list(): Promise<LayoutMeta[]> {
    return [...this.docs.values()].map((d) => ({ id: d.id, name: d.name, updatedAt: d.updatedAt, favorite: d.favorite, symbol: d.charts[0]?.symbol ?? '', interval: d.charts[0]?.interval ?? '' }));
  }
  async load(id: string): Promise<LayoutDoc | null> {
    return this.docs.get(id) ?? null;
  }
  async save(doc: LayoutDoc): Promise<void> {
    this.docs.set(doc.id, structuredClone(doc));
  }
  async remove(id: string): Promise<void> {
    this.docs.delete(id);
  }
}

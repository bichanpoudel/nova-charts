/**
 * React Fast Refresh only hot-swaps modules that export components and nothing else.
 * A .tsx file that exports both components and plain values (constants, helpers) makes
 * every edit reload the whole page in development. Keep such values in .ts modules.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = join(fileURLToPath(new URL('.', import.meta.url)), '../../packages/ui/src');

function tsxFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? tsxFiles(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : []));
}

describe('fast refresh', () => {
  it('no .tsx module exports both components and plain values', () => {
    const mixed: string[] = [];
    for (const f of tsxFiles(SRC)) {
      const text = readFileSync(f, 'utf8');
      const names = [...text.matchAll(/^export (?:const|function|let|class|async function) ([A-Za-z0-9_]+)/gm)].map((m) => m[1]!);
      const components = names.filter((n) => /^[A-Z][a-z]/.test(n));
      const values = names.filter((n) => !/^[A-Z][a-z]/.test(n) && !/^use[A-Z]/.test(n));
      if (components.length && values.length) mixed.push(`${f.slice(SRC.length + 1)}: ${values.join(', ')}`);
    }
    expect(mixed).toEqual([]);
  });
});

describe('store selectors', () => {
  it('never return a fresh [] or {} fallback (React error #185: endless re-renders)', () => {
    const bad: string[] = [];
    for (const f of tsxFiles(SRC)) {
      readFileSync(f, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (/useTerminal\(\([^)]*\)\s*=>[^;]*\?\?\s*(\[\]|\{\})\s*\)/.test(line)) bad.push(`${f.slice(SRC.length + 1)}:${i + 1}`);
        });
    }
    expect(bad).toEqual([]);
  });
});

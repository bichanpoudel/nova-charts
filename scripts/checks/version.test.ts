import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { BRAND } from '../../packages/core/src/brand';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '../..');

it('every package, BRAND.version and the changelog agree on the version', () => {
  const dirs = [...readdirSync(join(ROOT, 'packages')).map((d) => `packages/${d}`), 'apps/demo'];
  const versions = Object.fromEntries(dirs.map((d) => [d, (JSON.parse(readFileSync(join(ROOT, d, 'package.json'), 'utf8')) as { version: string }).version]));
  expect(new Set(Object.values(versions)), JSON.stringify(versions)).toEqual(new Set([BRAND.version]));
  expect(readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8').match(/^## (\d+\.\d+\.\d+)/m)?.[1]).toBe(BRAND.version);
});

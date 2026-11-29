// Report gzipped bundle sizes and enforce budgets. Run after `pnpm build`.
import { readFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const budgets = [{ file: 'packages/core/dist/index.js', limitKb: 150 }];

let failed = false;
for (const { file, limitKb } of budgets) {
  if (!existsSync(file)) {
    console.error(`missing ${file} (run pnpm build first)`);
    failed = true;
    continue;
  }
  const raw = readFileSync(file);
  const gz = gzipSync(raw, { level: 9 }).length / 1024;
  const ok = gz <= limitKb;
  failed ||= !ok;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${file}: ${(raw.length / 1024).toFixed(1)} KB raw, ${gz.toFixed(1)} KB gzip (budget ${limitKb} KB)`);
}
process.exit(failed ? 1 : 0);

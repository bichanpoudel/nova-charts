// Report gzipped bundle sizes and enforce budgets. Run after `pnpm build`.
import { readFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const budgets = [{ file: 'packages/core/dist/index.js', limitKb: 150 }];

/** Gzip budget for the JavaScript the demo page downloads before its first chart (dialogs and panels load later). */
const DEMO = { dir: 'apps/demo/dist', limitKb: 260 };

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

const page = `${DEMO.dir}/index.html`;
if (!existsSync(page)) {
  console.error(`missing ${page} (run pnpm build first)`);
  failed = true;
} else {
  // Entry script plus everything it imports statically (Vite lists those as modulepreload links).
  const urls = [...readFileSync(page, 'utf8').matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="([^"]+\.js)"/g)].map((m) => m[1]);
  // The build may be served from a sub-path: only the part from assets/ on is a file name.
  const files = [...new Set(urls.map((u) => u.slice(u.lastIndexOf('assets/'))))].map((f) => readFileSync(`${DEMO.dir}/${f}`));
  const gz = files.reduce((n, b) => n + gzipSync(b, { level: 9 }).length, 0) / 1024;
  const ok = files.length > 0 && gz <= DEMO.limitKb;
  failed ||= !ok;
  const raw = files.reduce((n, b) => n + b.length, 0) / 1024;
  console.log(`${ok ? 'ok  ' : 'FAIL'} demo initial JS (${files.length} file${files.length === 1 ? '' : 's'}): ${raw.toFixed(1)} KB raw, ${gz.toFixed(1)} KB gzip (budget ${DEMO.limitKb} KB)`);
}
process.exit(failed ? 1 : 0);

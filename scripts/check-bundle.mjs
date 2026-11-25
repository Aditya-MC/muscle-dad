#!/usr/bin/env node
/**
 * Performance budget: initial JavaScript (entry module + modulepreloads referenced by
 * index.html) must be at most 150 KB gzipped. Lazy route chunks don't count.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGET_KB = Number(process.env.JS_BUDGET_KB ?? 150);
const dist = resolve('apps/web/dist');
const html = readFileSync(resolve(dist, 'index.html'), 'utf8');

const files = new Set();
for (const m of html.matchAll(/<script[^>]+type="module"[^>]+src="([^"]+)"/g)) files.add(m[1]);
for (const m of html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/g)) files.add(m[1]);
if (files.size === 0) {
  console.error('No entry scripts found in index.html');
  process.exit(1);
}

let total = 0;
for (const f of files) {
  const size = gzipSync(readFileSync(resolve(dist, f.replace(/^\//, '')))).length;
  total += size;
  console.log(`${(size / 1024).toFixed(1).padStart(7)} KB  ${f}`);
}
const totalKb = total / 1024;
console.log(`${totalKb.toFixed(1).padStart(7)} KB  initial JS (gzip), budget ${BUDGET_KB} KB`);
if (totalKb > BUDGET_KB) {
  console.error(`Initial JS exceeds the ${BUDGET_KB} KB budget`);
  process.exit(1);
}

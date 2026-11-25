import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestContext } from './helpers.js';

// CRLF on purpose: the hash must match what browsers compute after normalising to LF.
const INLINE = "\r\n  document.documentElement.dataset.theme='light';\r\n";
const INDEX = `<!doctype html><html><head><script>${INLINE}</script></head><body><div id="root"></div><script type="module" src="/assets/index-abc123.js"></script></body></html>`;

let ctx: TestContext;
let dist: string;

beforeAll(async () => {
  dist = mkdtempSync(join(tmpdir(), 'md-web-'));
  mkdirSync(join(dist, 'assets'));
  mkdirSync(join(dist, 'icons'));
  writeFileSync(join(dist, 'index.html'), INDEX);
  writeFileSync(
    join(dist, 'assets', 'index-abc123.js'),
    `console.log(${JSON.stringify('x'.repeat(4000))});`,
  );
  writeFileSync(join(dist, 'sw.js'), 'self.addEventListener("fetch", () => {});');
  writeFileSync(join(dist, 'manifest.webmanifest'), '{"name":"Muscle Dad"}');
  writeFileSync(join(dist, 'icons', 'icon-192.png'), 'png');
  ctx = await createTestApp({ env: { WEB_DIST_DIR: dist } });
});
afterAll(async () => {
  await ctx.close();
});

describe('single-origin web serving (acceptance 17)', () => {
  it('serves the shell for SPA routes with no-cache and a CSP that allows only the hashed inline script', async () => {
    for (const url of ['/', '/today', '/calendar?x=1', '/settings/deep/link']) {
      const res = await ctx.app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(200);
      expect(res.headers['content-type']).toMatch(/text\/html/);
      expect(res.headers['cache-control']).toBe('no-cache');
      expect(res.body).toContain('<div id="root">');
    }
    const csp = String(
      (await ctx.app.inject({ method: 'GET', url: '/today' })).headers['content-security-policy'],
    );
    const hash = createHash('sha256').update(INLINE.replace(/\r\n/g, '\n')).digest('base64');
    expect(csp).toContain(`script-src 'self' 'sha256-${hash}'`);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain('unsafe-eval');
  });

  it('caches hashed assets forever and keeps sw.js and the manifest revalidated', async () => {
    const asset = await ctx.app.inject({ method: 'GET', url: '/assets/index-abc123.js' });
    expect(asset.statusCode).toBe(200);
    expect(asset.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    const sw = await ctx.app.inject({ method: 'GET', url: '/sw.js' });
    expect(sw.headers['cache-control']).toBe('no-cache');
    expect(sw.headers['service-worker-allowed']).toBe('/');
    const manifest = await ctx.app.inject({ method: 'GET', url: '/manifest.webmanifest' });
    expect(manifest.headers['cache-control']).toBe('no-cache');
    const icon = await ctx.app.inject({ method: 'GET', url: '/icons/icon-192.png' });
    expect(icon.headers['cache-control']).toBe('public, max-age=86400');
  });

  it('compresses responses', async () => {
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/assets/index-abc123.js',
      headers: { 'accept-encoding': 'br, gzip' },
    });
    expect(['br', 'gzip']).toContain(res.headers['content-encoding']);
  });

  it('never serves HTML for missing files or API routes', async () => {
    const missing = await ctx.app.inject({ method: 'GET', url: '/assets/nope-123.js' });
    expect(missing.statusCode).toBe(404);
    const api = await ctx.app.inject({ method: 'GET', url: '/api/v1/does-not-exist' });
    expect(api.statusCode).toBe(404);
    expect(api.json().error.code).toBe('not_found');
    expect(api.headers['content-security-policy']).toBeUndefined();
    const post = await ctx.app.inject({ method: 'POST', url: '/today' });
    expect(post.statusCode).toBe(404);
  });

  it('keeps the API working on the same origin', async () => {
    expect((await ctx.app.inject({ method: 'GET', url: '/healthz' })).json()).toEqual({ ok: true });
    expect((await ctx.app.inject({ method: 'GET', url: '/api/v1/me' })).statusCode).toBe(401);
  });
});

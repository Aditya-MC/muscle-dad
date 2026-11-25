import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance, FastifyReply } from 'fastify';
import fastifyStatic from '@fastify/static';
import { API_PREFIX } from '@muscle-dad/shared';

/** Files that must always be revalidated so updates are picked up. */
const NO_CACHE = new Set(['/index.html', '/sw.js', '/manifest.webmanifest', '/registerSW.js']);

/** Locates the built web app: WEB_DIST_DIR, or apps/web/dist next to this API build. */
export function resolveWebDist(configured: string | undefined): string | null {
  const candidates = configured
    ? [resolve(configured)]
    : [
        fileURLToPath(new URL('../../web/dist', import.meta.url)), // apps/api/dist -> apps/web/dist
        fileURLToPath(new URL('../../../web/dist', import.meta.url)), // apps/api/src/plugins
      ];
  return candidates.find((p) => existsSync(join(p, 'index.html'))) ?? null;
}

/** sha256 hashes of inline <script> blocks in index.html, for the CSP. */
export function inlineScriptHashes(html: string): string[] {
  const hashes: string[] = [];
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
    // Browsers normalise CRLF to LF before hashing (HTML parsing), so must we.
    const body = (m[1] ?? '').replace(/\r\n?/g, '\n');
    if (body.trim()) hashes.push(`'sha256-${createHash('sha256').update(body).digest('base64')}'`);
  }
  return hashes;
}

export function contentSecurityPolicy(scriptHashes: string[]): string {
  return [
    "default-src 'self'",
    `script-src 'self' ${scriptHashes.join(' ')}`.trim(),
    // React sets style attributes (progress widths, sheet drag); no inline <style> injection.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/**
 * Serves the SPA from the API process (one origin: simple cookies and SW scope, one free
 * instance). Hashed assets are immutable; the HTML shell, SW and manifest are no-cache.
 */
export async function registerWebApp(app: FastifyInstance, root: string): Promise<void> {
  const indexHtml = readFileSync(join(root, 'index.html'), 'utf8');
  const csp = contentSecurityPolicy(inlineScriptHashes(indexHtml));

  app.addHook('onSend', async (req, reply) => {
    if (!req.url.startsWith('/api/')) reply.header('content-security-policy', csp);
  });

  await app.register(fastifyStatic, {
    root,
    prefix: '/',
    index: false,
    wildcard: true,
    // We set cache-control ourselves per file type.
    cacheControl: false,
    // Never serve dotfiles or source maps' neighbours outside root.
    dotfiles: 'deny',
    setHeaders(res, filePath) {
      const rel = `/${filePath.slice(root.length).replace(/\\/g, '/').replace(/^\/+/, '')}`;
      if (NO_CACHE.has(rel)) res.setHeader('cache-control', 'no-cache');
      else if (rel.startsWith('/assets/'))
        res.setHeader('cache-control', 'public, max-age=31536000, immutable');
      else res.setHeader('cache-control', 'public, max-age=86400');
      if (rel === '/sw.js') res.setHeader('service-worker-allowed', '/');
    },
  });

  const sendShell = (reply: FastifyReply) =>
    reply.header('cache-control', 'no-cache').type('text/html; charset=utf-8').send(indexHtml);
  app.get('/', async (_req, reply) => sendShell(reply));

  // SPA fallback: extensionless GETs outside /api get the shell. Missing files stay 404.
  app.setNotFoundHandler((req, reply) => {
    const path = req.url.split('?')[0] ?? '/';
    const isApi =
      path === API_PREFIX || path.startsWith(`${API_PREFIX}/`) || path.startsWith('/api/');
    if ((req.method === 'GET' || req.method === 'HEAD') && !isApi && extname(path) === '') {
      return sendShell(reply);
    }
    return reply
      .status(404)
      .send({ error: { code: 'not_found', message: `No route for ${req.method} ${path}` } });
  });
}

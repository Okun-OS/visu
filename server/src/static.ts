/**
 * Auslieferung der statischen App (Next.js-Export in `out/`) durch denselben Prozess wie die API – eine Adresse für App
 * und API (gleiche Origin: keine CORS-Freigaben nötig, Sitzungs-Cookie SameSite=Strict funktioniert ohne Umwege).
 *
 * - Nur GET/HEAD; Pfade werden normalisiert, nichts außerhalb des Verzeichnisses ist erreichbar.
 * - `/pfad/` → `pfad/index.html`, `/pfad` → `pfad.html` bzw. Verzeichnis-Index; sonst `404.html` mit Status 404.
 * - Zwischenspeicher: `/_next/static/*` unveränderlich (Dateinamen mit Hash); HTML und `sw.js` immer neu prüfen;
 *   übrige Dateien kurz mit ETag (304 bei unverändertem Inhalt).
 * - Kompression gzip/brotli für Textformate (einmal je Datei berechnet und im Speicher gehalten).
 * - Sicherheits-Header inkl. Content-Security-Policy für die App (Next.js-Export braucht Inline-Skripte).
 */
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { brotliCompressSync, gzipSync, constants as zlib } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg', '.txt', '.md', '.bin']);

/** Content-Security-Policy der App: nur eigene Quellen; Inline-Skripte/-Stile sind beim statischen Next.js-Export nötig. */
export const APP_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function appSecurityHeaders(production: boolean): Record<string, string> {
  return {
    'content-security-policy': APP_CSP,
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'cross-origin-opener-policy': 'same-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
    ...(production ? { 'strict-transport-security': 'max-age=31536000; includeSubDomains' } : {}),
  };
}

interface Cached {
  mtimeMs: number;
  body: Buffer;
  etag: string;
  gzip?: Buffer;
  br?: Buffer;
}

function cacheControl(urlPath: string, ext: string): string {
  if (urlPath.startsWith('/_next/static/')) return 'public, max-age=31536000, immutable';
  if (ext === '.html' || urlPath === '/sw.js') return 'no-cache';
  return 'public, max-age=3600, must-revalidate';
}

export function createStaticHandler(rootDir: string, opts: { production: boolean }) {
  const root = resolve(rootDir);
  const headers = appSecurityHeaders(opts.production);
  const cache = new Map<string, Cached>();

  async function resolveFile(urlPath: string): Promise<string | null> {
    let decoded: string;
    try {
      decoded = decodeURIComponent(urlPath);
    } catch {
      return null;
    }
    if (decoded.includes('\0')) return null;
    const rel = normalize(decoded).replace(/^([/\\])+/, '');
    const candidates = rel === '' || rel.endsWith(sep) || decoded.endsWith('/') ? [join(rel, 'index.html')] : [rel, `${rel}.html`, join(rel, 'index.html')];
    for (const c of candidates) {
      const file = resolve(root, c);
      if (file !== root && !file.startsWith(root + sep)) return null;
      try {
        const s = await stat(file);
        if (s.isFile()) return file;
      } catch {
        // nächster Kandidat
      }
    }
    return null;
  }

  async function load(file: string): Promise<Cached> {
    const s = await stat(file);
    const hit = cache.get(file);
    if (hit && hit.mtimeMs === s.mtimeMs) return hit;
    const body = await readFile(file);
    const entry: Cached = { mtimeMs: s.mtimeMs, body, etag: `"${createHash('sha1').update(body).digest('base64url')}"` };
    cache.set(file, entry);
    return entry;
  }

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { ...headers, allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' }).end('Method Not Allowed');
      return;
    }
    const urlPath = (req.url ?? '/').split('?')[0]!.split('#')[0]!;
    let file = await resolveFile(urlPath);
    let status = 200;
    if (!file) {
      file = await resolveFile('/404.html');
      status = 404;
      if (!file) {
        res.writeHead(404, { ...headers, 'content-type': 'text/plain; charset=utf-8' }).end('Not Found');
        return;
      }
    }
    const ext = extname(file).toLowerCase();
    const entry = await load(file);
    const base: Record<string, string> = {
      ...headers,
      'content-type': TYPES[ext] ?? 'application/octet-stream',
      'cache-control': status === 200 ? cacheControl(urlPath, ext) : 'no-cache',
      etag: entry.etag,
      vary: 'Accept-Encoding',
    };
    if (status === 200 && req.headers['if-none-match'] === entry.etag) {
      res.writeHead(304, base).end();
      return;
    }
    let body = entry.body;
    const accept = String(req.headers['accept-encoding'] ?? '');
    if (COMPRESSIBLE.has(ext) && entry.body.length > 1024) {
      if (/\bbr\b/.test(accept)) {
        entry.br ??= brotliCompressSync(entry.body, { params: { [zlib.BROTLI_PARAM_QUALITY]: 9 } });
        body = entry.br;
        base['content-encoding'] = 'br';
      } else if (/\bgzip\b/.test(accept)) {
        entry.gzip ??= gzipSync(entry.body, { level: 9 });
        body = entry.gzip;
        base['content-encoding'] = 'gzip';
      }
    }
    base['content-length'] = String(body.length);
    res.writeHead(status, base);
    res.end(req.method === 'HEAD' ? undefined : body);
  };
}

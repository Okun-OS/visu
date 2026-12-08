// Minimaler statischer Server für E2E-Tests (keine externe Abhängigkeit).
// Bedient das Verzeichnis `out/` (Next.js static export).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';

const port = Number(process.argv[2] ?? 4173);
const root = resolve(process.cwd(), 'out');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

async function resolveFile(urlPath) {
  const safe = normalize(decodeURIComponent(urlPath)).replace(/^([/\\])+/, '');
  let file = join(root, safe);
  if (!file.startsWith(root)) return null;
  try {
    const s = await stat(file);
    if (s.isDirectory()) file = join(file, 'index.html');
    await stat(file);
    return file;
  } catch {
    try {
      await stat(file + '.html');
      return file + '.html';
    } catch {
      return null;
    }
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const file = await resolveFile(url.pathname);
  if (!file) {
    const notFound = join(root, '404.html');
    res.writeHead(404, { 'content-type': types['.html'] });
    res.end(await readFile(notFound).catch(() => 'Not found'));
    return;
  }
  const headers = { 'content-type': types[extname(file)] ?? 'application/octet-stream' };
  if (file.endsWith('sw.js')) headers['service-worker-allowed'] = '/';
  res.writeHead(200, headers);
  res.end(await readFile(file));
}).listen(port, '127.0.0.1', () => {
  process.stdout.write(`static server on http://127.0.0.1:${port}\n`);
});

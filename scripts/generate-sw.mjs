// Erzeugt nach `next build` den Service Worker (out/sw.js) mit einer Liste aller App-Dateien.
// Zweck: Offline-Betrieb (PWA). Es werden ausschließlich eigene, statische App-Dateien gecacht –
// niemals Nutzerdaten (die liegen in IndexedDB).
import { createHash } from 'node:crypto';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

const OUT = 'out';

async function walk(dir) {
  const out = [];
  for (const name of await readdir(dir)) {
    const p = join(dir, name);
    const s = await stat(p);
    if (s.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

const files = (await walk(OUT))
  .map((f) => '/' + relative(OUT, f).split(sep).join('/'))
  .filter((f) => !f.endsWith('.txt') && !f.endsWith('sw.js') && !f.endsWith('.map'))
  // Nur bei Bedarf geladen (Referenzfrauen im Vergleich): nicht vorab, sondern beim ersten Abruf zwischengespeichert
  .filter((f) => !f.startsWith('/assets/human/hm08-female.') && !f.startsWith('/assets/human/hair-'))
  .map((f) => (f.endsWith('/index.html') ? f.slice(0, -'index.html'.length) : f))
  .sort();

const hash = createHash('sha256');
for (const f of files) {
  const p = join(OUT, f.endsWith('/') ? f + 'index.html' : f);
  hash.update(f).update(await readFile(p));
}
const version = hash.digest('hex').slice(0, 16);

const sw = `/* Visu Service Worker – generiert von scripts/generate-sw.mjs. Version ${version} */
const CACHE = 'visu-${version}';
const PRECACHE = ${JSON.stringify(files)};

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('visu-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // Nur eigene, statische App-Dateien: verändernde Anfragen, fremde Herkünfte (z. B. Community-Server)
  // und die optionale Online-API (/api/, inkl. Ereignisstrom) laufen unverändert am Service Worker vorbei –
  // nie gecacht, nie beantwortet.
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return;
  if ((req.headers.get('accept') || '').includes('text/event-stream')) return;
  if (req.mode === 'navigate') {
    // Netz zuerst (Aktualität), offline: Cache der Seite bzw. Startseite
    event.respondWith(
      fetch(req).catch(async () => {
        const cache = await caches.open(CACHE);
        const path = url.pathname.endsWith('/') ? url.pathname : url.pathname + '/';
        return (await cache.match(path)) || (await cache.match(url.pathname)) || (await cache.match('/'));
      }),
    );
    return;
  }
  // Statische Dateien: Cache zuerst (Dateinamen enthalten Hashes); Bedarfs-Assets beim ersten Abruf zwischenspeichern
  const onDemand = url.pathname.startsWith('/assets/human/hm08-female.') || url.pathname.startsWith('/assets/human/hair-');
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (onDemand && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
`;
await writeFile(join(OUT, 'sw.js'), sw);
process.stdout.write(`sw.js: ${files.length} Dateien, Version ${version}\n`);

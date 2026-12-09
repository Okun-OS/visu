// Bündelt den Online-Server (server/src/main.ts) samt Abhängigkeiten in eine Datei: dist/server.mjs.
// Für Container (z. B. Railway): Laufzeit braucht nur Node 22, `dist/server.mjs` und die gebaute App (`out/`).
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
await build({
  entryPoints: ['server/src/main.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  tsconfig: 'tsconfig.json',
  outfile: 'dist/server.mjs',
  // CommonJS-Abhängigkeiten (z. B. pino) erwarten `require`
  banner: { js: "import { createRequire as __visuRequire } from 'node:module'; const require = __visuRequire(import.meta.url);" },
  define: { 'process.env.VISU_BUNDLED_VERSION': JSON.stringify(version) },
  legalComments: 'linked',
  logLevel: 'warning',
});
process.stdout.write(`dist/server.mjs gebaut (Version ${version})\n`);

/**
 * Startpunkt: liest die Umgebung, prüft die Startrichtlinie (Altersverifikation) und startet den HTTP-Server.
 * Ausführen mit `npm run server:dev` bzw. `npm run server:start` (siehe server/README.md).
 */
import { createServer } from 'node:http';
import { loadFlowProvider } from './age/flow';
import { loadExternalVerifier } from './age/verifier';
import { createStaticHandler } from './static';
import { buildApp } from './app';
import { loadConfig, packageVersion, startupPolicy, type ServerConfig } from './config';

async function main(): Promise<void> {
  let config: ServerConfig;
  try {
    config = loadConfig(process.env, packageVersion());
  } catch (e) {
    console.error(`[visu-server] Konfiguration ungültig: ${(e as Error).message}`);
    process.exit(1);
  }
  const policy = startupPolicy(config);
  for (const w of policy.warnings) console.warn(`[visu-server] WARNUNG: ${w}`);
  if (policy.error) {
    console.error(`[visu-server] Start verweigert: ${policy.error}`);
    process.exit(1);
  }
  const ageVerifier = config.ageVerification === 'external' ? await loadExternalVerifier(process.env) : undefined;
  // Eigene Anbindung eines Altersprüfdienstes (Anbieter-Ablauf, ADR-0019); `oidc` und `mock` sind eingebaut
  const ageFlow = config.ageVerification === 'provider' ? await loadFlowProvider(process.env) : undefined;
  const app = await buildApp(config, { ageVerifier, ...(ageFlow ? { ageFlow } : {}) });

  // Optional: statische App aus demselben Prozess ausliefern (eine Origin für App und API, z. B. auf Railway)
  const staticDir = process.env.VISU_STATIC_DIR?.trim();
  // Echte Client-Adresse hinter einem Proxy, der sie in einem eigenen Header überträgt (Railway: X-Real-IP)
  const ipHeader = process.env.VISU_CLIENT_IP_HEADER?.trim().toLowerCase();
  if (ipHeader && config.trustProxy === false) console.warn('[visu-server] WARNUNG: VISU_CLIENT_IP_HEADER ist gesetzt, TRUST_PROXY aber nicht – der Header wird ignoriert.');

  if (!staticDir && !ipHeader) {
    const shutdown = (signal: string) => {
      app.log.info(`${signal} empfangen – Server wird beendet`);
      app.close().then(
        () => process.exit(0),
        () => process.exit(1),
      );
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    await app.listen({ port: config.port, host: config.host });
    return;
  }

  await app.ready();
  const serveStatic = staticDir ? createStaticHandler(staticDir, { production: config.production }) : null;
  const server = createServer((req, res) => {
    if (ipHeader && config.trustProxy !== false) {
      const v = req.headers[ipHeader];
      const ip = typeof v === 'string' ? v.split(',')[0]!.trim() : '';
      // Nur der vom Proxy gesetzte Header zählt; mitgeschickte X-Forwarded-For-Angaben werden ersetzt
      if (ip) req.headers['x-forwarded-for'] = ip;
      else delete req.headers['x-forwarded-for'];
    }
    const url = req.url ?? '/';
    if (!serveStatic || url === '/api' || url.startsWith('/api/')) {
      app.routing(req, res);
      return;
    }
    serveStatic(req, res).catch((e: unknown) => {
      app.log.error({ err: { message: e instanceof Error ? e.message : String(e) } }, 'Statische Auslieferung fehlgeschlagen');
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }).end('Interner Fehler');
      else res.end();
    });
  });
  // Ereignis-Streams (SSE) dürfen lange offen bleiben; Schutz gegen langsame Verbindungen beim Header-Empfang
  server.headersTimeout = 30_000;
  server.requestTimeout = 0;
  const shutdown = (signal: string) => {
    app.log.info(`${signal} empfangen – Server wird beendet`);
    server.close();
    app.close().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  await new Promise<void>((ok, fail) => {
    server.once('error', fail);
    server.listen(config.port, config.host, () => ok());
  });
  app.log.info(`Server hört auf http://${config.host.includes(':') ? `[${config.host}]` : config.host}:${config.port}${serveStatic ? ` (App aus ${staticDir})` : ''}`);
}

main().catch((e: unknown) => {
  console.error(`[visu-server] Start fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});

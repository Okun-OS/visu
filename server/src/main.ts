/**
 * Startpunkt: liest die Umgebung, prüft die Startrichtlinie (Altersverifikation) und startet den HTTP-Server.
 * Ausführen mit `npm run server:dev` bzw. `npm run server:start` (siehe server/README.md).
 */
import { loadExternalVerifier } from './age/verifier';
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
  const app = await buildApp(config, { ageVerifier });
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
}

main().catch((e: unknown) => {
  console.error(`[visu-server] Start fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});

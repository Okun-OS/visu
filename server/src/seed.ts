/**
 * Demodaten für lokale Tests: `VISU_SEED_DEMO=1 VISU_DB=./visu-demo.sqlite npm run server:seed`.
 *
 * Legt (idempotent) an: Forenkategorien (per Migration), ein Admin-Konto und zwei Testkonten mit derselben
 * Schlüsselableitung der App (`online/crypto.ts`), eine synthetische Modellkarte und ein Begrüßungsthema.
 * Die Zugangsdaten sind öffentlich dokumentiert und NUR für lokale Tests gedacht – im Produktionsbetrieb verweigert.
 */
import { defaultContent } from '@/domain/measurement/defaults';
// Dieselbe Kryptografie wie die App (base64url, PBKDF2, versiegelter Schlüssel) – sonst passt die Anmeldung nicht
import { deriveAuthSecret, deriveKeyEncryptionKey, generateKeyPair, randomSalt, sealPrivateKey } from '@/online/crypto';
import type { Role } from '@/domain/online/contract';
import { SelfDeclarationVerifier } from './age/verifier';
import { loadConfig, packageVersion } from './config';
import type { AppContext } from './context';
import { Db } from './db/database';
import { EventBus } from './events/bus';
import { newId, randomSecret } from './security/crypto';
import { LoginThrottle } from './security/throttle';
import { createAccount, pseudonymTaken } from './services/account';
import { insertCard } from './services/cards';

/** Nur für lokale Tests! */
const DEMO_ACCOUNTS: { pseudonym: string; password: string; role: Role }[] = [
  { pseudonym: 'demo.admin', password: 'visu-demo-admin', role: 'admin' },
  { pseudonym: 'demo.alex', password: 'visu-demo-alex', role: 'user' },
  { pseudonym: 'demo.kim', password: 'visu-demo-kim', role: 'user' },
];

async function seed(): Promise<void> {
  if (process.env.VISU_SEED_DEMO !== '1') {
    console.error('[visu-seed] Abbruch: Demodaten nur mit VISU_SEED_DEMO=1 (ausschließlich für lokale Tests).');
    process.exit(1);
  }
  const config = loadConfig(process.env, packageVersion());
  if (config.production) {
    console.error('[visu-seed] Abbruch: keine Demokonten im Produktionsbetrieb (NODE_ENV=production).');
    process.exit(1);
  }
  if (config.dbPath === ':memory:') {
    console.error('[visu-seed] Abbruch: VISU_DB auf eine Datei setzen (z. B. VISU_DB=./visu-demo.sqlite), sonst gehen die Daten sofort verloren.');
    process.exit(1);
  }
  const db = new Db(config.dbPath);
  const app: AppContext = {
    config,
    db,
    bus: new EventBus(),
    ageVerifier: new SelfDeclarationVerifier(),
    ageFlow: null,
    throttle: new LoginThrottle(config.loginThrottle),
    recoveryThrottle: new LoginThrottle(config.loginThrottle),
    secret: config.serverSecret ?? db.meta('server_secret') ?? randomSecret(),
    streams: new Set(),
    now: config.now,
  };
  const ids: Record<string, string> = {};
  for (const a of DEMO_ACCOUNTS) {
    if (pseudonymTaken(app, a.pseudonym)) {
      ids[a.pseudonym] = db.get<{ id: string }>('SELECT id FROM users WHERE pseudonym = ?', a.pseudonym)!.id;
      console.warn(`[visu-seed] ${a.pseudonym} existiert bereits – übersprungen`);
      continue;
    }
    const authSalt = randomSalt();
    const encSalt = randomSalt();
    const identity = await generateKeyPair();
    const sealed = await sealPrivateKey(await deriveKeyEncryptionKey(a.password, encSalt), identity.privateJwk);
    const user = await createAccount(app, {
      pseudonym: a.pseudonym,
      authSecret: await deriveAuthSecret(a.password, authSalt),
      authSalt,
      encSalt,
      publicKey: identity.publicJwk,
      encryptedPrivateKey: sealed,
      ageVerification: 'self',
      ageVerificationRef: 'demo-seed',
      role: a.role,
    });
    ids[a.pseudonym] = user.id;
    console.warn(`[visu-seed] Konto angelegt: ${a.pseudonym} (Rolle ${a.role})`);
  }
  const alex = ids['demo.alex']!;
  if (!db.get('SELECT 1 AS x FROM cards WHERE owner_id = ?', alex)) {
    insertCard(app, alex, { title: 'Demo (synthetisch)', content: defaultContent(), visibility: 'public', ranked: true });
    console.warn('[visu-seed] Synthetische Demokarte für demo.alex angelegt');
  }
  const admin = ids['demo.admin']!;
  if (!db.get('SELECT 1 AS x FROM threads WHERE author_id = ?', admin)) {
    const at = new Date().toISOString();
    const threadId = newId();
    db.tx(() => {
      db.run("INSERT INTO threads (id, category_id, title, author_id, created_at, last_post_at, pinned) VALUES (?, 'cat-general', ?, ?, ?, ?, 1)", threadId, 'Willkommen (Demo)', admin, at, at);
      db.run(
        'INSERT INTO posts (id, thread_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)',
        newId(),
        threadId,
        admin,
        'Demo-Installation für lokale Tests. Keine echten Daten eingeben.',
        at,
      );
    });
    console.warn('[visu-seed] Begrüßungsthema angelegt');
  }
  db.close();
  console.warn('[visu-seed] Fertig. Zugangsdaten (nur lokal!): siehe server/README.md, Abschnitt „Demodaten“.');
}

seed().catch((e: unknown) => {
  console.error(`[visu-seed] Fehler: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});

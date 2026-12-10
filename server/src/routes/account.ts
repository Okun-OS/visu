/** Anmeldung und eigenes Konto: prelogin, register, login, logout, /me (lesen, ändern, Passwort, Export, Löschen). */
import { createHash, timingSafeEqual } from 'node:crypto';
import {
  ChangePasswordRequestSchema,
  DeleteMeRequestSchema,
  KDF_ITERATIONS,
  LoginRequestSchema,
  PreloginRequestSchema,
  RecoverRequestSchema,
  RecoverResetRequestSchema,
  RegisterRequestSchema,
  SetRecoveryRequestSchema,
  UpdateMeRequestSchema,
} from '@/domain/online/contract';
import type { AppContext, Viewer } from '../context';
import { ApiError, badRequest, unauthorized } from '../http/errors';
import type { Router } from '../http/route';
import { dummyHash, fakeSalt, hashAuthSecret, pseudonymKey, verifyAuthSecret } from '../security/crypto';
import { clearSessionCookie, endOtherSessions, endSession, requestTokenHash, startSession } from '../security/session';
import { createAccount, deleteAccount, exportAccount, isReservedPseudonym } from '../services/account';
import { buildMe, userById, type UserRow } from '../services/users';

const MINUTE = 60_000;

/** Prüft das authSecret mit Drosselung (je Pseudonym und IP). Wirft `rate_limited` bzw. `unauthorized`. */
async function checkSecret(app: AppContext, key: string, ip: string, secret: string, user: UserRow | undefined): Promise<UserRow> {
  const nowMs = app.now().getTime();
  const wait = app.throttle.retryAfter(key, ip, nowMs);
  if (wait > 0) throw new ApiError('rate_limited', 'Zu viele Fehlversuche – bitte später erneut versuchen', { headers: { 'retry-after': String(wait) } });
  // Gleiche Arbeit für unbekannte Pseudonyme (keine Kontoaufzählung über die Antwortzeit).
  const ok = await verifyAuthSecret(secret, user?.auth_hash ?? dummyHash(app.config.scrypt));
  if (!user || !ok) {
    app.throttle.failure(key, ip, nowMs);
    throw unauthorized('Pseudonym oder Passwort falsch');
  }
  app.throttle.success(key);
  return user;
}

/**
 * Prüft den aus dem Wiederherstellungsschlüssel abgeleiteten Wert (eigene Drosselung je Pseudonym und IP).
 * Unbekanntes Pseudonym, Konto ohne Wiederherstellungsschlüssel und falscher Schlüssel: gleiche Arbeit (scrypt gegen einen
 * Schein-Hash), gleiche Antwort – keine Kontoaufzählung.
 */
async function checkRecovery(app: AppContext, key: string, ip: string, recoveryAuth: string, user: UserRow | undefined): Promise<UserRow & { recovery_sealed_key: string }> {
  const nowMs = app.now().getTime();
  const wait = app.recoveryThrottle.retryAfter(key, ip, nowMs);
  if (wait > 0) throw new ApiError('rate_limited', 'Zu viele Fehlversuche – bitte später erneut versuchen', { headers: { 'retry-after': String(wait) } });
  const ok = await verifyAuthSecret(recoveryAuth, user?.recovery_hash ?? dummyHash(app.config.scrypt));
  if (!user || !user.recovery_hash || !user.recovery_sealed_key || !ok) {
    app.recoveryThrottle.failure(key, ip, nowMs);
    throw unauthorized('Pseudonym oder Wiederherstellungsschlüssel falsch');
  }
  app.recoveryThrottle.success(key);
  return user as UserRow & { recovery_sealed_key: string };
}

function currentUser(app: AppContext, me: Viewer): UserRow {
  const u = userById(app.db, me.id);
  if (!u) throw unauthorized();
  return u;
}

export function accountRoutes(route: Router, app: AppContext): void {
  const rl = app.config.rateLimits;

  route({
    method: 'POST',
    path: '/auth/prelogin',
    auth: 'public',
    alwaysPublic: true,
    body: PreloginRequestSchema,
    rateLimit: { max: rl.prelogin, timeWindow: MINUTE },
    handler: ({ body }) => {
      const key = pseudonymKey(body.pseudonym);
      const u = app.db.get<{ auth_salt: string; enc_salt: string }>('SELECT auth_salt, enc_salt FROM users WHERE pseudonym_key = ?', key);
      return {
        authSalt: u?.auth_salt ?? fakeSalt(app.secret, 'auth', key),
        encSalt: u?.enc_salt ?? fakeSalt(app.secret, 'enc', key),
        iterations: KDF_ITERATIONS,
      };
    },
  });

  route({
    method: 'POST',
    path: '/auth/register',
    auth: 'public',
    alwaysPublic: true,
    status: 201,
    body: RegisterRequestSchema,
    rateLimit: { max: rl.register, timeWindow: 60 * MINUTE },
    handler: async ({ body, req, reply }) => {
      if (isReservedPseudonym(body.pseudonym)) throw new ApiError('conflict', 'Dieses Pseudonym ist reserviert');
      // Geschlossene Beta: nur mit gültigem Einladungscode (Vergleich in konstanter Zeit über Hashes)
      const codes = app.config.registrationCodes;
      if (codes.length) {
        const given = createHash('sha256').update(body.registrationCode ?? '').digest();
        const ok = codes.some((c) => timingSafeEqual(createHash('sha256').update(c).digest(), given));
        if (!ok) throw new ApiError('forbidden', 'Einladungscode fehlt oder ist ungültig');
      }
      // Ersteinrichtung: festgelegte Pseudonyme werden Admin, solange es noch keinen Admin gibt
      const key = pseudonymKey(body.pseudonym);
      const bootstrap =
        app.config.bootstrapAdmins.some((p) => pseudonymKey(p) === key) && !app.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'")?.n;
      if (app.ageVerifier.mode === 'external' && !body.ageVerificationToken) {
        throw new ApiError('age_verification_required', 'Altersnachweis eines Verifikationsdienstes erforderlich');
      }
      const age = await app.ageVerifier.verify(body.ageVerificationToken);
      if (!age.ok) throw new ApiError('age_verification_required', age.reason ?? 'Altersnachweis nicht bestätigt');
      const user = await createAccount(app, {
        pseudonym: body.pseudonym,
        authSecret: body.authSecret,
        authSalt: body.authSalt,
        encSalt: body.encSalt,
        publicKey: body.publicKey,
        encryptedPrivateKey: body.encryptedPrivateKey,
        ageVerification: app.ageVerifier.mode,
        ageVerificationRef: age.reference ?? null,
        ...(bootstrap ? { role: 'admin' as const } : {}),
        ...(body.recovery ? { recovery: body.recovery } : {}),
        ...(body.consents.ageDeclaration ? { ageDeclaration: body.consents.ageDeclaration } : {}),
      });
      const old = requestTokenHash(req);
      if (old) endSession(app, old);
      startSession(app, reply, user.id);
      return buildMe(app, user);
    },
  });

  route({
    method: 'POST',
    path: '/auth/login',
    auth: 'public',
    alwaysPublic: true,
    body: LoginRequestSchema,
    rateLimit: { max: rl.login, timeWindow: MINUTE },
    handler: async ({ body, req, reply }) => {
      const key = pseudonymKey(body.pseudonym);
      const found = app.db.get<UserRow>('SELECT * FROM users WHERE pseudonym_key = ?', key);
      const user = await checkSecret(app, key, req.ip, body.authSecret, found);
      // Rotation: eine mitgeschickte (alte) Sitzung endet, es gibt immer ein neues Token.
      const old = requestTokenHash(req);
      if (old) endSession(app, old);
      const fresh = userById(app.db, user.id);
      if (!fresh) throw unauthorized('Pseudonym oder Passwort falsch');
      startSession(app, reply, fresh.id);
      return buildMe(app, fresh);
    },
  });

  route({
    method: 'POST',
    path: '/auth/logout',
    auth: 'public',
    alwaysPublic: true,
    handler: ({ req, reply }) => {
      const hash = requestTokenHash(req);
      if (hash) endSession(app, hash);
      clearSessionCookie(app, reply);
      return { ok: true };
    },
  });

  // ----------------------------------------------------------------- Passwort vergessen (Wiederherstellungsschlüssel) --

  route({
    method: 'POST',
    path: '/auth/recover',
    auth: 'public',
    alwaysPublic: true,
    body: RecoverRequestSchema,
    rateLimit: { max: rl.recover, timeWindow: 15 * MINUTE },
    handler: async ({ body, req }) => {
      const key = pseudonymKey(body.pseudonym);
      const found = app.db.get<UserRow>('SELECT * FROM users WHERE pseudonym_key = ?', key);
      const u = await checkRecovery(app, key, req.ip, body.recoveryAuth, found);
      return { encryptedPrivateKey: JSON.parse(u.recovery_sealed_key) as { iv: string; ct: string } };
    },
  });

  route({
    method: 'POST',
    path: '/auth/recover/reset',
    auth: 'public',
    alwaysPublic: true,
    body: RecoverResetRequestSchema,
    rateLimit: { max: rl.recover, timeWindow: 15 * MINUTE },
    handler: async ({ body, req, reply }) => {
      const key = pseudonymKey(body.pseudonym);
      const found = app.db.get<UserRow>('SELECT * FROM users WHERE pseudonym_key = ?', key);
      const u = await checkRecovery(app, key, req.ip, body.recoveryAuth, found);
      // Der alte Wiederherstellungsschlüssel wird ungültig: ein neuer ist Pflicht
      if (body.recovery.authSecret === body.recoveryAuth) throw badRequest('Neuer Wiederherstellungsschlüssel erforderlich');
      const [hash, recoveryHash] = await Promise.all([hashAuthSecret(body.newAuthSecret, app.config.scrypt), hashAuthSecret(body.recovery.authSecret, app.config.scrypt)]);
      app.db.tx(() => {
        app.db.run(
          `UPDATE users SET auth_hash = ?, auth_salt = ?, enc_salt = ?, sealed_key = ?, recovery_hash = ?, recovery_sealed_key = ?, recovery_set_at = ?
           WHERE id = ?`,
          hash,
          body.newAuthSalt,
          body.newEncSalt,
          JSON.stringify(body.encryptedPrivateKey),
          recoveryHash,
          JSON.stringify(body.recovery.encryptedPrivateKey),
          app.now().toISOString(),
          u.id,
        );
        // Alle Sitzungen enden (auch eine mitgeschickte); danach eine neue für dieses Gerät
        endOtherSessions(app, u.id, null);
      });
      // Gesperrte Anmeldung (Fehlversuche mit dem alten Passwort) für dieses Pseudonym aufheben
      app.throttle.success(key);
      startSession(app, reply, u.id);
      const fresh = userById(app.db, u.id);
      if (!fresh) throw unauthorized();
      return buildMe(app, fresh);
    },
  });

  route({ method: 'GET', path: '/me', auth: 'user', ageExempt: true, handler: ({ me }) => buildMe(app, currentUser(app, me)) });

  route({
    method: 'POST',
    path: '/me/recovery',
    auth: 'user',
    ageExempt: true,
    body: SetRecoveryRequestSchema,
    rateLimit: { max: rl.login, timeWindow: MINUTE },
    handler: async ({ me, body, req }) => {
      const u = currentUser(app, me);
      await checkSecret(app, u.pseudonym_key, req.ip, body.authSecret, u);
      const recoveryHash = await hashAuthSecret(body.recovery.authSecret, app.config.scrypt);
      app.db.run(
        'UPDATE users SET recovery_hash = ?, recovery_sealed_key = ?, recovery_set_at = ? WHERE id = ?',
        recoveryHash,
        JSON.stringify(body.recovery.encryptedPrivateKey),
        app.now().toISOString(),
        me.id,
      );
      return buildMe(app, currentUser(app, me));
    },
  });

  route({
    method: 'PATCH',
    path: '/me',
    auth: 'user',
    write: true,
    body: UpdateMeRequestSchema,
    handler: ({ me, body }) => {
      if (body.bio !== undefined) app.db.run('UPDATE users SET bio = ? WHERE id = ?', body.bio.trim(), me.id);
      if (body.profileVisibility !== undefined) app.db.run('UPDATE users SET profile_visibility = ? WHERE id = ?', body.profileVisibility, me.id);
      return buildMe(app, currentUser(app, me));
    },
  });

  route({
    method: 'POST',
    path: '/me/password',
    auth: 'user',
    ageExempt: true,
    body: ChangePasswordRequestSchema,
    rateLimit: { max: rl.login, timeWindow: MINUTE },
    handler: async ({ me, body, req }) => {
      const u = currentUser(app, me);
      await checkSecret(app, u.pseudonym_key, req.ip, body.authSecret, u);
      if (body.newAuthSecret === body.authSecret && body.newAuthSalt === u.auth_salt) throw badRequest('Neues Passwort erforderlich');
      const hash = await hashAuthSecret(body.newAuthSecret, app.config.scrypt);
      app.db.tx(() => {
        app.db.run(
          'UPDATE users SET auth_hash = ?, auth_salt = ?, enc_salt = ?, sealed_key = ? WHERE id = ?',
          hash,
          body.newAuthSalt,
          body.newEncSalt,
          JSON.stringify(body.encryptedPrivateKey),
          me.id,
        );
        endOtherSessions(app, me.id, me.sessionHash);
      });
      return buildMe(app, currentUser(app, me));
    },
  });

  route({
    method: 'GET',
    path: '/me/export',
    auth: 'user',
    ageExempt: true,
    handler: ({ me, reply }) => {
      reply.header('content-disposition', 'attachment; filename="visu-konto-export.json"');
      return exportAccount(app, me.id);
    },
  });

  route({
    method: 'DELETE',
    path: '/me',
    auth: 'user',
    ageExempt: true,
    body: DeleteMeRequestSchema,
    rateLimit: { max: rl.login, timeWindow: MINUTE },
    handler: async ({ me, body, req, reply }) => {
      const u = currentUser(app, me);
      await checkSecret(app, u.pseudonym_key, req.ip, body.authSecret, u);
      deleteAccount(app, me.id);
      clearSessionCookie(app, reply);
      return { ok: true };
    },
  });
}

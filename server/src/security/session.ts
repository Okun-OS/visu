/**
 * Sitzungen: zufälliges 32-Byte-Token im HttpOnly-Cookie (SameSite=Strict, Secure in Produktion), in der Datenbank
 * nur als SHA-256. Gleitender Ablauf (Standard 30 Tage), Rotation bei jeder Anmeldung.
 */
import type { FastifyReply, FastifyRequest } from 'fastify';
import { API_PREFIX, SESSION_COOKIE } from '@/domain/online/contract';
import type { AppContext, Viewer } from '../context';
import { newSessionToken, sha256Hex } from './crypto';

interface SessionUserRow {
  expires_at: string;
  id: string;
  pseudonym: string;
  role: Viewer['role'];
  premium_until: string | null;
  suspended_until: string | null;
  age_verified_at: string | null;
}

export function setSessionCookie(app: AppContext, reply: FastifyReply, token: string): void {
  reply.setCookie(SESSION_COOKIE, token, {
    path: API_PREFIX,
    httpOnly: true,
    sameSite: 'strict',
    secure: app.config.cookieSecure,
    maxAge: Math.floor(app.config.sessionTtlMs / 1000),
  });
}

export function clearSessionCookie(app: AppContext, reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE, { path: API_PREFIX, httpOnly: true, sameSite: 'strict', secure: app.config.cookieSecure });
}

/** Neue Sitzung anlegen und Cookie setzen. */
export function startSession(app: AppContext, reply: FastifyReply, userId: string): string {
  const token = newSessionToken();
  const now = app.now();
  app.db.run(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    sha256Hex(token),
    userId,
    now.toISOString(),
    new Date(now.getTime() + app.config.sessionTtlMs).toISOString(),
  );
  setSessionCookie(app, reply, token);
  return sha256Hex(token);
}

export function endSession(app: AppContext, tokenHash: string): void {
  app.db.run('DELETE FROM sessions WHERE token_hash = ?', tokenHash);
}

/** Alle Sitzungen eines Kontos beenden, optional außer der aktuellen. */
export function endOtherSessions(app: AppContext, userId: string, keepHash: string | null): void {
  app.db.run('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', userId, keepHash ?? '');
}

/** Hash des Tokens im Cookie der Anfrage (oder `null`). */
export function requestTokenHash(req: FastifyRequest): string | null {
  const token = req.cookies[SESSION_COOKIE];
  if (!token || token.length > 128) return null;
  return sha256Hex(token);
}

/** onRequest-Hook: Sitzung auflösen, abgelaufene entfernen, Ablauf gleitend verlängern. */
export function sessionResolver(app: AppContext) {
  return async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
    req.viewer = null;
    const token = req.cookies[SESSION_COOKIE];
    if (!token) return;
    const hash = token.length <= 128 ? sha256Hex(token) : null;
    const row = hash
      ? app.db.get<SessionUserRow>(
          `SELECT s.expires_at, u.id, u.pseudonym, u.role, u.premium_until, u.suspended_until, u.age_verified_at
           FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
          hash,
        )
      : undefined;
    const now = app.now();
    if (!row || !hash || row.expires_at <= now.toISOString()) {
      if (hash && row) endSession(app, hash);
      clearSessionCookie(app, reply);
      return;
    }
    const next = now.getTime() + app.config.sessionTtlMs;
    if (next - Date.parse(row.expires_at) >= app.config.sessionRefreshMs) {
      app.db.run('UPDATE sessions SET expires_at = ? WHERE token_hash = ?', new Date(next).toISOString(), hash);
      setSessionCookie(app, reply, token);
    }
    req.viewer = {
      id: row.id,
      pseudonym: row.pseudonym,
      role: row.role,
      premiumUntil: row.premium_until,
      suspendedUntil: row.suspended_until,
      sessionHash: hash,
      ageVerified: row.age_verified_at !== null,
    };
  };
}

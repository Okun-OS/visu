/**
 * Prüfung der Server-Adresse (Einstellungen → Online-Funktionen).
 * Produktion: nur https:// – Ausnahme http://localhost (bzw. 127.0.0.1/[::1]) für lokale Tests.
 * Entwicklung: zusätzlich beliebige http://-Adressen. Zugangsdaten, Abfrageparameter und Fragmente sind nie erlaubt.
 */
export type ServerUrlProblem = 'empty' | 'invalid' | 'insecure' | 'credentials' | 'query';
export type ServerUrlResult = { ok: true; url: string } | { ok: false; problem: ServerUrlProblem };

export function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'localhost' || h.endsWith('.localhost') || h === '127.0.0.1' || h === '[::1]' || h === '::1';
}

/** Normalisiert auf `Schema://Host[:Port][/Pfad]` ohne abschließenden Schrägstrich. */
export function normalizeServerUrl(input: string, opts: { production: boolean }): ServerUrlResult {
  const raw = input.trim();
  if (!raw) return { ok: false, problem: 'empty' };
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, problem: 'invalid' };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, problem: 'invalid' };
  if (u.username || u.password) return { ok: false, problem: 'credentials' };
  if (u.search || u.hash || raw.includes('?') || raw.includes('#')) return { ok: false, problem: 'query' };
  if (u.protocol === 'http:' && opts.production && !isLoopbackHost(u.hostname)) return { ok: false, problem: 'insecure' };
  const path = u.pathname.replace(/\/+$/, '');
  return { ok: true, url: `${u.protocol}//${u.host}${path}` };
}

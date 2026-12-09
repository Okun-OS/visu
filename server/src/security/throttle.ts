/**
 * Login-Drosselung (zusätzlich zur Ratenbegrenzung der Route):
 * - je Pseudonym: ab `maxFailuresPerName` Fehlversuchen im Fenster wachsende Wartezeit (exponentiell, gedeckelt);
 * - je IP: ab `maxFailuresPerIp` Fehlversuchen Sperre bis zum Fensterende.
 * Unbekannte Pseudonyme werden genauso behandelt (keine Kontoaufzählung). Nur im Speicher (ein Prozess).
 */
import type { LoginThrottleConfig } from '../config';

interface Bucket {
  failures: number;
  windowStart: number;
  lockedUntil: number;
}

const MAX_ENTRIES = 50_000;

export class LoginThrottle {
  private readonly byName = new Map<string, Bucket>();
  private readonly byIp = new Map<string, Bucket>();

  constructor(private readonly cfg: LoginThrottleConfig) {}

  /** Wartezeit in Sekunden oder 0, wenn ein Versuch erlaubt ist. */
  retryAfter(nameKey: string, ip: string, now: number): number {
    const wait = Math.max(this.lockRemaining(this.byName.get(nameKey), now), this.lockRemaining(this.byIp.get(ip), now));
    return wait > 0 ? Math.ceil(wait / 1000) : 0;
  }

  failure(nameKey: string, ip: string, now: number): void {
    const name = this.bump(this.byName, nameKey, now);
    if (name.failures >= this.cfg.maxFailuresPerName) {
      const exp = name.failures - this.cfg.maxFailuresPerName;
      name.lockedUntil = now + Math.min(this.cfg.maxDelayMs, this.cfg.baseDelayMs * 2 ** exp);
    }
    const byIp = this.bump(this.byIp, ip, now);
    if (byIp.failures >= this.cfg.maxFailuresPerIp) byIp.lockedUntil = byIp.windowStart + this.cfg.windowMs;
  }

  success(nameKey: string): void {
    this.byName.delete(nameKey);
  }

  private lockRemaining(b: Bucket | undefined, now: number): number {
    return b ? Math.max(0, b.lockedUntil - now) : 0;
  }

  private bump(map: Map<string, Bucket>, key: string, now: number): Bucket {
    let b = map.get(key);
    if (!b || (now - b.windowStart > this.cfg.windowMs && b.lockedUntil <= now)) {
      b = { failures: 0, windowStart: now, lockedUntil: 0 };
      map.set(key, b);
      if (map.size > MAX_ENTRIES) this.prune(map, now);
    }
    b.failures++;
    return b;
  }

  private prune(map: Map<string, Bucket>, now: number): void {
    for (const [k, b] of map) {
      if (now - b.windowStart > this.cfg.windowMs && b.lockedUntil <= now) map.delete(k);
    }
  }
}

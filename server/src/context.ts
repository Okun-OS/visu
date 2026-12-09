/** Gemeinsamer Anwendungskontext (Konfiguration, Datenbank, Ereignisbus, Dienste). */
import type { Role } from '@/domain/online/contract';
import type { AgeVerifier } from './age/verifier';
import type { ServerConfig } from './config';
import type { Db } from './db/database';
import type { EventBus } from './events/bus';
import type { LoginThrottle } from './security/throttle';

export interface Viewer {
  id: string;
  pseudonym: string;
  role: Role;
  premiumUntil: string | null;
  suspendedUntil: string | null;
  /** SHA-256 des Sitzungstokens dieser Anfrage. */
  sessionHash: string;
}

export interface AppContext {
  config: ServerConfig;
  db: Db;
  bus: EventBus;
  ageVerifier: AgeVerifier;
  throttle: LoginThrottle;
  /** Geheimnis für Schein-Salze (aus der Konfiguration oder in der Datenbank abgelegt). */
  secret: string;
  /** Offene Ereignis-Streams (SSE); werden beim Herunterfahren geschlossen. */
  streams: Set<() => void>;
  now(): Date;
}

declare module 'fastify' {
  interface FastifyRequest {
    viewer: Viewer | null;
  }
  interface FastifyInstance {
    visu: AppContext;
  }
}

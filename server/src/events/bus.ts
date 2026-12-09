/**
 * Ereignisbus im Prozess: Abonnenten je Konto (Server-Sent Events). Testbar ohne HTTP (`subscribe`).
 * Ereignisse enthalten nur IDs – nie Inhalte oder Messwerte.
 */
import type { z } from 'zod';
import type { ServerEventSchema } from '@/domain/online/contract';

export type ServerEvent = z.infer<typeof ServerEventSchema>;
export type Listener = (event: ServerEvent) => void;

export class EventBus {
  private readonly subscribers = new Map<string, Set<Listener>>();

  subscribe(userId: string, listener: Listener): () => void {
    let set = this.subscribers.get(userId);
    if (!set) {
      set = new Set();
      this.subscribers.set(userId, set);
    }
    set.add(listener);
    return () => {
      const s = this.subscribers.get(userId);
      if (!s) return;
      s.delete(listener);
      if (s.size === 0) this.subscribers.delete(userId);
    };
  }

  /** Zustellung an alle offenen Verbindungen eines Kontos; Rückgabe = Anzahl Empfänger. */
  publish(userId: string, event: ServerEvent): number {
    const set = this.subscribers.get(userId);
    if (!set) return 0;
    for (const l of [...set]) {
      try {
        l(event);
      } catch {
        // Fehler eines Abonnenten (z. B. geschlossene Verbindung) dürfen andere nicht beeinträchtigen.
      }
    }
    return set.size;
  }

  count(userId: string): number {
    return this.subscribers.get(userId)?.size ?? 0;
  }
}

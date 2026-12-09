/** Benachrichtigungen (gespeichert + SSE) und Audit-Log der Moderation. */
import type { AppContext } from '../context';
import { newId } from '../security/crypto';

export type NotificationKind = 'reply' | 'report' | 'moderation' | 'group';

export function notify(app: AppContext, userId: string | null | undefined, kind: NotificationKind, ref: string): void {
  if (!userId) return;
  app.db.run('INSERT INTO notifications (id, user_id, kind, ref, created_at) VALUES (?, ?, ?, ?, ?)', newId(), userId, kind, ref, app.now().toISOString());
  app.bus.publish(userId, { type: 'notification', kind, ref });
}

/** Audit-Eintrag je Moderationsaktion. `note` ist Freitext der Moderation; nie Messwerte eintragen. */
export function audit(app: AppContext, actorId: string, action: string, target: string, note = ''): void {
  app.db.run('INSERT INTO audit_log (id, actor_id, action, target, note, created_at) VALUES (?, ?, ?, ?, ?, ?)', newId(), actorId, action, target, note, app.now().toISOString());
}

/** Online-Moderation über neue Meldungen informieren (nur Ereignis, keine gespeicherte Benachrichtigung). */
export function pingModerators(app: AppContext, reportId: string): void {
  const mods = app.db.all<{ id: string }>("SELECT id FROM users WHERE role IN ('moderator', 'admin')");
  for (const m of mods) app.bus.publish(m.id, { type: 'notification', kind: 'report', ref: `report:${reportId}` });
}

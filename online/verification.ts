/**
 * Verifizierung von Messwerten (ADR-0019) – Abläufe ohne React: Foto im Browser für die Moderation verschlüsseln und
 * einreichen, Einreichung als Moderation laden und entschlüsseln, Voraussetzungen prüfen.
 *
 * Das Foto (JPEG ohne Metadaten aus der Foto-Messung) verlässt das Gerät nur verschlüsselt. Der Server erhält den
 * Chiffretext, die verpackten Schlüssel und die Messung (Punkte/Maßstab, kein Bild).
 */
import { VERIFICATION_LIMITS, type Me, type ModVerificationDetail, type VerificationProtocol, type VerificationSubmission } from '@/domain/online/contract';
import { isIntimateKind, type MeasurementKind, type PhotoMeasurement } from '@/domain/verification/types';
import { ApiError, type Api } from './api';
import { CryptoFailure, decryptForModerator, encryptForModerators, isJpeg } from './crypto';

/** Was für eine Einreichung fehlt (in dieser Reihenfolge angezeigt). */
export type VerificationBlocker = 'offline' | 'loggedOut' | 'disabled' | 'ageUnverified' | 'locked';

/**
 * Voraussetzungen für alle Arten. Die echte Altersbestätigung ist nur für intime Maße nötig – dafür
 * `kindBlocked()` je Eintrag (Körpergröße geht mit der Selbstauskunft).
 */
export function verificationBlockers(s: { online: boolean; me: Me | null; enabled: boolean; unlocked: boolean }): VerificationBlocker[] {
  const out: VerificationBlocker[] = [];
  if (!s.online) out.push('offline');
  if (!s.me) out.push('loggedOut');
  if (!s.enabled) out.push('disabled');
  if (!s.unlocked) out.push('locked');
  return out;
}

/** Intimes Maß ohne echte Altersbestätigung → nicht einreichbar. */
export function kindBlocked(kind: MeasurementKind, me: Me | null): boolean {
  return isIntimateKind(kind) && !me?.age?.verified;
}

/** Penismaße brauchen ein Messprotokoll (Umfang: nur Zustand; Längenbezug wird „unknown“). */
export function needsProtocol(kind: MeasurementKind): boolean {
  return kind !== 'bodyHeight';
}

/** Foto prüfen: JPEG, nicht leer, höchstens 3 MB. */
export async function photoBytes(image: Blob): Promise<Uint8Array<ArrayBuffer>> {
  if (image.size > VERIFICATION_LIMITS.maxImageBytes) throw new ApiError('payload_too_large', 0);
  const bytes = new Uint8Array(await image.arrayBuffer());
  if (!isJpeg(bytes)) throw new CryptoFailure('invalid_input');
  return bytes;
}

/**
 * Verschlüsselt das Foto für alle prüfberechtigten Moderationskonten und reicht es ein. Haben sich die Schlüssel
 * zwischenzeitlich geändert (409), wird genau einmal mit der neuen Liste wiederholt.
 */
export async function submitForVerification(api: Api, me: Me, item: { measurement: PhotoMeasurement; image: Blob }, protocol?: VerificationProtocol): Promise<VerificationSubmission> {
  const bytes = await photoBytes(item.image);
  const m = item.measurement;
  const proto = needsProtocol(m.kind) ? { state: protocol?.state ?? 'erect', lengthReference: m.kind === 'penisGirth' ? 'unknown' : (protocol?.lengthReference ?? 'bonePressed') } : undefined;
  const attempt = async () => {
    const keys = await api.verificationKeys(m.kind);
    if (keys.items.length === 0) throw new ApiError('conflict', 409, 'no_moderators');
    const envelope = await encryptForModerators(bytes, keys.items, { ownerId: me.user.id, kind: m.kind, valueMm: m.valueMm });
    return api.verificationSubmit({ measurement: m, ...(proto ? { protocol: proto as VerificationProtocol } : {}), envelope, consent: true });
  };
  try {
    return await attempt();
  } catch (e) {
    if (e instanceof ApiError && e.code === 'conflict' && e.serverMessage !== 'no_moderators' && e.status === 409) return attempt();
    throw e;
  }
}

export interface OpenedSubmission {
  detail: ModVerificationDetail;
  /** Entschlüsseltes JPEG – nur im Arbeitsspeicher, nach der Entscheidung verwerfen. */
  image: Uint8Array<ArrayBuffer>;
}

/** Moderation: Einreichung laden und mit dem eigenen privaten Schlüssel im Browser entschlüsseln. */
export async function openSubmission(api: Api, privateKey: CryptoKey, myId: string, id: string): Promise<OpenedSubmission> {
  const detail = await api.modVerification(id);
  const image = await decryptForModerator(privateKey, myId, detail.envelope, { ownerId: detail.owner.id, kind: detail.kind, valueMm: detail.valueMm });
  if (!isJpeg(image)) throw new CryptoFailure('decrypt_failed');
  return { detail, image };
}

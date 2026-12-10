/**
 * Verifizierung von Messwerten (ADR-0019) – Abläufe ohne React: Foto bzw. Umrissbild im Browser für die Moderation
 * verschlüsseln und einreichen, Einreichung als Moderation laden, entschlüsseln und prüfen, Voraussetzungen prüfen.
 *
 * Das Foto (JPEG ohne Metadaten aus der Foto-Messung) verlässt das Gerät nur verschlüsselt. Bei der Umriss-Prüfung
 * (Ergänzung 0.17.0) verlässt es das Gerät **nie**: Gesendet wird nur das daraus erzeugte Umrissbild (PNG, feste
 * Palette). Der Server erhält den Chiffretext, die verpackten Schlüssel und die Messung (Punkte/Maßstab, kein Bild).
 */
import { VERIFICATION_LIMITS, type Me, type ModVerificationDetail, type VerificationProtocol, type VerificationSubmission } from '@/domain/online/contract';
import { decodeIndexedPng, encodeIndexedPng, type DecodedIndexedPng, type PngRejection } from '@/domain/verification/png';
import {
  inspectSilhouette,
  renderSilhouette,
  segmentSilhouette,
  SILHOUETTE_COLORS,
  type RgbaImage,
  type SilhouetteFailure,
  type SilhouetteInspection,
  type SilhouetteRejection,
  type SilhouetteStats,
} from '@/domain/verification/silhouette';
import { isIntimateKind, needsRealAgeVerification, supportsSilhouette, type MeasurementKind, type PhotoMeasurement, type VerificationEvidence } from '@/domain/verification/types';
import { ApiError, type Api } from './api';
import { CryptoFailure, decryptForModerator, encryptForModerators, isJpeg } from './crypto';

/** Was für eine Einreichung fehlt (in dieser Reihenfolge angezeigt). */
export type VerificationBlocker = 'offline' | 'loggedOut' | 'disabled' | 'ageUnverified' | 'locked';

/**
 * Voraussetzungen für alle Arten. Die echte Altersbestätigung ist nur für Fotos intimer Maße nötig – dafür
 * `kindBlocked()` je Eintrag (Körpergröße und Umrisse gehen mit der Selbstauskunft).
 */
export function verificationBlockers(s: { online: boolean; me: Me | null; enabled: boolean; unlocked: boolean }): VerificationBlocker[] {
  const out: VerificationBlocker[] = [];
  if (!s.online) out.push('offline');
  if (!s.me) out.push('loggedOut');
  if (!s.enabled) out.push('disabled');
  if (!s.unlocked) out.push('locked');
  return out;
}

/** Foto eines intimen Maßes ohne echte Altersbestätigung → als Foto nicht einreichbar (Umriss evtl. schon). */
export function kindBlocked(kind: MeasurementKind, me: Me | null, evidence: VerificationEvidence = 'photo'): boolean {
  return needsRealAgeVerification(kind, evidence) && !me?.age?.verified;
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

function protocolFor(kind: MeasurementKind, protocol?: VerificationProtocol): VerificationProtocol | undefined {
  if (!needsProtocol(kind)) return undefined;
  return { state: protocol?.state ?? 'erect', lengthReference: kind === 'penisGirth' ? 'unknown' : (protocol?.lengthReference ?? 'bonePressed') };
}

/**
 * Verschlüsselt für alle prüfberechtigten Moderationskonten und reicht ein. Haben sich die Schlüssel zwischenzeitlich
 * geändert (409), wird genau einmal mit der neuen Liste wiederholt.
 */
async function encryptAndSubmit(api: Api, me: Me, m: PhotoMeasurement, bytes: Uint8Array, evidence: VerificationEvidence, protocol?: VerificationProtocol): Promise<VerificationSubmission> {
  const proto = protocolFor(m.kind, protocol);
  const attempt = async () => {
    const keys = await api.verificationKeys(m.kind, evidence);
    if (keys.items.length === 0) throw new ApiError('conflict', 409, 'no_moderators');
    const envelope = await encryptForModerators(bytes, keys.items, { ownerId: me.user.id, kind: m.kind, valueMm: m.valueMm, evidence });
    return api.verificationSubmit({ measurement: m, ...(proto ? { protocol: proto } : {}), envelope, consent: true, ...(evidence === 'silhouette' ? { evidence } : {}) });
  };
  try {
    return await attempt();
  } catch (e) {
    if (e instanceof ApiError && e.code === 'conflict' && e.serverMessage !== 'no_moderators' && e.status === 409) return attempt();
    throw e;
  }
}

/** Foto zur Verifizierung einreichen (Penismaße nur mit echter Altersbestätigung – prüft der Server). */
export async function submitForVerification(api: Api, me: Me, item: { measurement: PhotoMeasurement; image: Blob }, protocol?: VerificationProtocol): Promise<VerificationSubmission> {
  return encryptAndSubmit(api, me, item.measurement, await photoBytes(item.image), 'photo', protocol);
}

// ---------------------------------------------------------------------------------------- Umriss-Prüfung --

/** Grund, warum kein Umriss gesendet bzw. angezeigt wird. */
export type SilhouetteProblem = SilhouetteFailure | PngRejection | SilhouetteRejection | 'too-large-file';

export interface PreparedSilhouette {
  /** Genau diese Bytes werden verschlüsselt gesendet. */
  png: Uint8Array<ArrayBuffer>;
  /** Aus `png` zurückgelesen (Vorschau zeigt exakt, was gesendet wird). */
  image: DecodedIndexedPng;
  stats: SilhouetteStats;
  info: SilhouetteInspection;
}

/**
 * Prüft ein Umrissbild so, wie es die Moderation tut: strenges PNG-Format mit fester Palette, Größe wie die Messung,
 * Umriss nur im Korridor, Schwarz nur im Zollstock-Band, eine lochfreie Fläche mit glattem Rand.
 */
export async function inspectSilhouettePng(
  bytes: Uint8Array,
  m: Pick<PhotoMeasurement, 'kind' | 'scale' | 'points' | 'image'>,
): Promise<{ ok: true; image: DecodedIndexedPng; info: SilhouetteInspection } | { ok: false; reason: SilhouetteProblem }> {
  if (bytes.length > VERIFICATION_LIMITS.maxImageBytes) return { ok: false, reason: 'too-large-file' };
  const decoded = await decodeIndexedPng(bytes, { palette: SILHOUETTE_COLORS, maxPixels: Math.min(m.image.width * m.image.height, 20_000 * 20_000) });
  if (!decoded.ok) return decoded;
  const checked = inspectSilhouette(decoded.image.indices, decoded.image.width, decoded.image.height, m);
  if (!checked.ok) return checked;
  return { ok: true, image: decoded.image, info: checked.info };
}

/**
 * Erzeugt aus dem Foto (Pixel, nur im Arbeitsspeicher) und der Messung das Umrissbild und prüft es wie die Moderation.
 * Das Foto selbst wird dabei weder gespeichert noch gesendet.
 */
export async function prepareSilhouette(photo: RgbaImage, m: PhotoMeasurement): Promise<{ ok: true; silhouette: PreparedSilhouette } | { ok: false; reason: SilhouetteProblem }> {
  if (!supportsSilhouette(m.kind)) return { ok: false, reason: 'unsupported' };
  const seg = segmentSilhouette(photo, m);
  if (!seg.ok) return seg;
  const indices = renderSilhouette(photo, seg.shape);
  const png = await encodeIndexedPng(indices, photo.width, photo.height, SILHOUETTE_COLORS);
  const self = await inspectSilhouettePng(png, m);
  if (!self.ok) return self;
  return { ok: true, silhouette: { png, image: self.image, stats: seg.stats, info: self.info } };
}

/**
 * Umrissbild zur Verifizierung einreichen (nur Penislänge; geht mit der Selbstauskunft). Vor dem Senden wird das PNG
 * noch einmal wie bei der Moderation geprüft.
 */
export async function submitSilhouetteForVerification(api: Api, me: Me, item: { measurement: PhotoMeasurement; png: Uint8Array }, protocol?: VerificationProtocol): Promise<VerificationSubmission> {
  const m = item.measurement;
  if (!supportsSilhouette(m.kind)) throw new CryptoFailure('invalid_input');
  const checked = await inspectSilhouettePng(item.png, m);
  if (!checked.ok) throw new CryptoFailure('invalid_input');
  return encryptAndSubmit(api, me, m, item.png, 'silhouette', protocol);
}

// ------------------------------------------------------------------------------------------- Moderation --

export type OpenedSubmission =
  /** Foto (JPEG) – nur im Arbeitsspeicher, nach der Entscheidung verwerfen. */
  | { detail: ModVerificationDetail; evidence: 'photo'; image: Uint8Array<ArrayBuffer> }
  /** Gültiges Umrissbild (geprüft, eigene Decodierung). */
  | { detail: ModVerificationDetail; evidence: 'silhouette'; silhouette: DecodedIndexedPng; info: SilhouetteInspection }
  /** Kein gültiges Umrissbild – wird nicht angezeigt, nur Ablehnen ist sinnvoll. */
  | { detail: ModVerificationDetail; evidence: 'silhouette'; invalid: SilhouetteProblem };

/** Verwirft entschlüsselte Inhalte im Arbeitsspeicher (überschreiben). */
export function wipeOpened(o: OpenedSubmission): void {
  if ('image' in o) o.image.fill(0);
  if ('silhouette' in o) o.silhouette.indices.fill(0);
}

/**
 * Moderation: Einreichung laden und mit dem eigenen privaten Schlüssel im Browser entschlüsseln. Umrissbilder werden
 * vor jeder Anzeige geprüft (`inspectSilhouettePng`) – ein manipulierter Client kann so kein Foto unterschieben.
 * Ohne echte Altersbestätigung wird ein Penisfoto gar nicht erst entschlüsselt (der Server liefert es ohnehin nicht).
 */
export async function openSubmission(api: Api, privateKey: CryptoKey, myId: string, id: string, opts: { ageVerified?: boolean } = {}): Promise<OpenedSubmission> {
  const detail = await api.modVerification(id);
  const evidence = detail.evidence;
  if (evidence === 'photo' && isIntimateKind(detail.kind) && opts.ageVerified === false) throw new ApiError('age_verification_required', 403);
  const plain = await decryptForModerator(privateKey, myId, detail.envelope, { ownerId: detail.owner.id, kind: detail.kind, valueMm: detail.valueMm, evidence });
  if (evidence === 'photo') {
    if (!isJpeg(plain)) {
      plain.fill(0);
      throw new CryptoFailure('decrypt_failed');
    }
    return { detail, evidence, image: plain };
  }
  try {
    const checked = await inspectSilhouettePng(plain, detail.measurement);
    return checked.ok ? { detail, evidence, silhouette: checked.image, info: checked.info } : { detail, evidence, invalid: checked.reason };
  } finally {
    plain.fill(0);
  }
}

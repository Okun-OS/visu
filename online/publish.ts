/**
 * Modellkarten: Inhalt für die Veröffentlichung bzw. für die Übernahme in die lokale Bibliothek.
 * Veröffentlicht wird genau, was die Einwilligung nennt: Maße, Form, Messprotokoll (ohne freie Notizen),
 * Erscheinung, Herkunft – Körperdaten nur, wenn ausdrücklich gewählt (Standard: aus).
 */
import type { z } from 'zod';
import { CardContentSchema, type Card, type RankingMetricSchema } from '@/domain/online/contract';
import type { ProfileContent } from '@/domain/measurement/schema';
import type { CompetitionMetric } from '@/domain/competition/competition';

export type CardContent = z.infer<typeof CardContentSchema>;
export type RankingMetric = z.infer<typeof RankingMetricSchema>;

export interface PublishOptions {
  /** Körperdaten (Größe, Gewicht, Proportionen …) mitsenden. Standard: nein. */
  includeBody: boolean;
}

/** Profilinhalt → Karteninhalt (geprüft). Wirft bei ungültigem Inhalt. */
export function toCardContent(content: ProfileContent, opts: PublishOptions): CardContent {
  const { notes: _notes, ...protocol } = content.measurementProtocol;
  return CardContentSchema.parse({
    measurements: structuredClone(content.measurements),
    shape: structuredClone(content.shape),
    measurementProtocol: protocol,
    bodyParameters: opts.includeBody ? structuredClone(content.bodyParameters) : {},
    appearance: structuredClone(content.appearance),
    provenance: content.provenance,
  });
}

/** Ob ein Inhalt Körperdaten enthält (für den Hinweis im Veröffentlichungsdialog). */
export function hasBodyData(content: Pick<ProfileContent, 'bodyParameters'>): boolean {
  return Object.values(content.bodyParameters).some((v) => v !== undefined);
}

/** Karte → lokaler Profilinhalt (Herkunft bleibt erhalten). */
export function cardToProfileContent(card: Card): ProfileContent {
  const c = structuredClone(card.content);
  return {
    measurements: c.measurements,
    shape: c.shape,
    measurementProtocol: c.measurementProtocol,
    bodyParameters: c.bodyParameters,
    appearance: c.appearance,
    provenance: c.provenance,
  };
}

/** Alias eines übernommenen Profils: „<Titel> (Community)“, höchstens 60 Zeichen. */
export function importedAlias(title: string): string {
  const suffix = ' (Community)';
  return `${title.trim().slice(0, 60 - suffix.length)}${suffix}`;
}

export const COMMUNITY_TAG = 'community';

/** Ranglisten-Kriterium → Metrik der Wettbewerbs-Domäne (für Einheiten und Formatierung). */
export function rankingMetricToCompetition(m: RankingMetric): CompetitionMetric {
  switch (m) {
    case 'length':
      return { kind: 'length' };
    case 'circumferenceMid':
      return { kind: 'circumference', position: 'mid' };
    case 'volume':
      return { kind: 'volume' };
    case 'heightRatio':
      return { kind: 'heightRatio' };
  }
}

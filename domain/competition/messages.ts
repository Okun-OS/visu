/**
 * Fachliche Texte der Wettbewerbs-Engine (Kriterien, Phasen, Validierungs- und Teilnahmefehler)
 * in allen Oberflächensprachen. Deutsch ist Quellsprache; Englisch/Französisch müssen denselben
 * Aufbau haben (Typprüfung).
 */
import type { Locale } from '../i18n/locale';
import type { CircumferencePosition } from '../measurement/schema';
import type { CompetitionPhase } from './competition';

const de = {
  phase: { draft: 'Entwurf', scheduled: 'geplant', open: 'offen', closed: 'beendet', archived: 'archiviert' } as Record<CompetitionPhase, string>,
  metric: {
    length: 'Länge',
    circumference: (pos: string) => `Umfang (${pos})`,
    circPos: { base: 'Basis', mid: 'Schaftmitte', distal: 'unterhalb der Eichel' } as Record<CircumferencePosition, string>,
    volume: 'Geschätztes Volumen (Modell)',
    heightRatio: 'Verhältnis zur Körpergröße',
    referenceDeviation: (dataset: string) => `Abweichung vom Referenzmittelwert (${dataset})`,
  },
  // --- Konfiguration ---
  field: {
    title: 'Titel',
    description: 'Beschreibung',
    'metric.label': 'Bezeichnung des Kriteriums',
    'metric.unit': 'Einheit',
  } as Record<string, string>,
  required: (label: string) => `${label} erforderlich`,
  tooLong: (label: string, max: number) => `${label}: höchstens ${max} Zeichen.`,
  participantLimitRange: (min: number, max: number) => `Teilnehmerlimit: ganze Zahl von ${min} bis ${max}.`,
  invalidPeriod: 'Ungültiger Zeitraum.',
  endBeforeStart: 'Das Ende muss nach dem Start liegen.',
  unknownDataset: 'Unbekannter Referenzdatensatz.',
  deviationNeedsAsc: 'Bei „geringste Abweichung“ muss aufsteigend sortiert werden.',
  // --- Teilnahme ---
  notOpen: (phase: string) => `Der Wettbewerb ist nicht offen (Status: ${phase}).`,
  consentRequired: 'Ohne ausdrückliche Einwilligung ist keine Teilnahme möglich.',
  pseudonymRequired: 'Pseudonym (1–40 Zeichen) erforderlich.',
  pseudonymTaken: 'Dieses Pseudonym nimmt bereits teil.',
  limitReached: 'Das Teilnehmerlimit ist erreicht.',
  inviteInvalid: 'Einladungscode fehlt, ist unbekannt oder wurde widerrufen.',
  invalidValue: 'Ungültiger Wert.',
  valueNotPositive: 'Der Wert muss größer als 0 sein.',
  deviationNegative: 'Die Abweichung kann nicht negativ sein.',
  protocolMismatch: (details: string) => `Messprotokoll passt nicht: ${details}`,
  protocolNote: (details: string) => `Protokollhinweis: ${details}`,
  // --- Dateiaustausch ---
  invalidEntryFile: 'Die Datei ist keine gültige Teilnahme-Datei.',
  otherCompetition: 'Die Teilnahme gehört zu einem anderen Wettbewerb.',
  alreadyImported: 'Diese Teilnahme wurde bereits importiert.',
};

export type CompetitionMessages = typeof de;

const en: CompetitionMessages = {
  phase: { draft: 'draft', scheduled: 'scheduled', open: 'open', closed: 'closed', archived: 'archived' },
  metric: {
    length: 'Length',
    circumference: (pos) => `Girth (${pos})`,
    circPos: { base: 'base', mid: 'mid-shaft', distal: 'below the glans' },
    volume: 'Estimated volume (model)',
    heightRatio: 'Ratio to body height',
    referenceDeviation: (dataset) => `Deviation from the reference mean (${dataset})`,
  },
  field: {
    title: 'Title',
    description: 'Description',
    'metric.label': 'Criterion name',
    'metric.unit': 'Unit',
  },
  required: (label) => `${label} required`,
  tooLong: (label, max) => `${label}: at most ${max} characters.`,
  participantLimitRange: (min, max) => `Participant limit: whole number from ${min} to ${max}.`,
  invalidPeriod: 'Invalid time period.',
  endBeforeStart: 'The end must be after the start.',
  unknownDataset: 'Unknown reference dataset.',
  deviationNeedsAsc: 'With “smallest deviation”, sorting must be ascending.',
  notOpen: (phase) => `The competition is not open (status: ${phase}).`,
  consentRequired: 'Participation is not possible without explicit consent.',
  pseudonymRequired: 'Pseudonym (1–40 characters) required.',
  pseudonymTaken: 'This pseudonym is already taking part.',
  limitReached: 'The participant limit has been reached.',
  inviteInvalid: 'Invite code is missing, unknown or has been revoked.',
  invalidValue: 'Invalid value.',
  valueNotPositive: 'The value must be greater than 0.',
  deviationNegative: 'The deviation cannot be negative.',
  protocolMismatch: (details) => `Measurement protocol does not match: ${details}`,
  protocolNote: (details) => `Protocol note: ${details}`,
  invalidEntryFile: 'The file is not a valid entry file.',
  otherCompetition: 'This entry belongs to a different competition.',
  alreadyImported: 'This entry has already been imported.',
};

const fr: CompetitionMessages = {
  phase: { draft: 'brouillon', scheduled: 'planifiée', open: 'ouverte', closed: 'terminée', archived: 'archivée' },
  metric: {
    length: 'Longueur',
    circumference: (pos) => `Circonférence (${pos})`,
    circPos: { base: 'base', mid: 'milieu de la tige', distal: 'sous le gland' },
    volume: 'Volume estimé (modèle)',
    heightRatio: 'Rapport à la taille',
    referenceDeviation: (dataset) => `Écart par rapport à la moyenne de référence (${dataset})`,
  },
  field: {
    title: 'Titre',
    description: 'Description',
    'metric.label': 'Nom du critère',
    'metric.unit': 'Unité',
  },
  required: (label) => `${label} requis`,
  tooLong: (label, max) => `${label} : ${max} caractères au maximum.`,
  participantLimitRange: (min, max) => `Limite de participants : nombre entier de ${min} à ${max}.`,
  invalidPeriod: 'Période non valide.',
  endBeforeStart: 'La fin doit être postérieure au début.',
  unknownDataset: 'Jeu de données de référence inconnu.',
  deviationNeedsAsc: 'Avec « plus petit écart », le tri doit être croissant.',
  notOpen: (phase) => `La compétition n’est pas ouverte (statut : ${phase}).`,
  consentRequired: 'La participation n’est pas possible sans consentement explicite.',
  pseudonymRequired: 'Pseudonyme (1 à 40 caractères) requis.',
  pseudonymTaken: 'Ce pseudonyme participe déjà.',
  limitReached: 'La limite de participants est atteinte.',
  inviteInvalid: 'Le code d’invitation est manquant, inconnu ou a été révoqué.',
  invalidValue: 'Valeur non valide.',
  valueNotPositive: 'La valeur doit être supérieure à 0.',
  deviationNegative: 'L’écart ne peut pas être négatif.',
  protocolMismatch: (details) => `Le protocole de mesure ne correspond pas : ${details}`,
  protocolNote: (details) => `Remarque sur le protocole : ${details}`,
  invalidEntryFile: 'Le fichier n’est pas un fichier de participation valide.',
  otherCompetition: 'Cette participation appartient à une autre compétition.',
  alreadyImported: 'Cette participation a déjà été importée.',
};

export const COMPETITION_MESSAGES: Record<Locale, CompetitionMessages> = { de, en, fr };

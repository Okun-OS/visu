/**
 * Deutsch – Quellsprache der Oberfläche. Englisch und Französisch müssen denselben Aufbau haben
 * (Typ `Messages`); fehlende Schlüssel sind Typfehler.
 */
const common = {
  save: 'Speichern',
  cancel: 'Abbrechen',
  close: 'Schließen',
  delete: 'Löschen',
  ok: 'OK',
  new: 'Neu',
  duplicate: 'Duplizieren',
  favorite: 'Favorit',
  open: 'Öffnen',
  rename: 'Umbenennen',
  export: 'Exportieren',
  import: 'Importieren',
  undo: 'Rückgängig',
  redo: 'Wiederholen',
  reset: 'Zurücksetzen',
  loading: 'Wird geladen …',
  name: 'Name',
  yes: 'ja',
  no: 'nein',
  none: 'keine',
  assumption: 'Annahme',
  helpFor: (label: string) => `${label}: Erklärung anzeigen`,
  sliderFor: (label: string) => `${label} (Regler)`,
  required: 'Pflichtfeld – bitte einen Wert eingeben.',
  invalidNumber: 'Keine gültige Zahl (Beispiel: 13,5).',
  invalidNumberShort: 'Keine gültige Zahl.',
  requiredShort: 'Pflichtfeld.',
  notGivenAssumption: 'Wert nicht angegeben – Modellannahme',
  years: 'J.',
  copyWord: 'Kopie',
  newModel: 'Neues Modell',
};

const nav = {
  studio: { label: 'Studio', description: 'Personen anlegen: Körper, Füße und Penis mit Maßen' },
  body: { label: 'Body', description: 'Körperparameter und Proportionen' },
  compare: { label: 'Compare', description: 'Modelle maßstabsgleich vergleichen' },
  statistics: { label: 'Statistics', description: 'Referenzdaten und Simulationen' },
  competitions: { label: 'Competitions', description: 'Private, lokale Wettbewerbe' },
  library: { label: 'Library', description: 'Profile, Favoriten, Import/Export' },
  community: { label: 'Community', description: 'Optionale Online-Funktionen: Forum, Gruppen, Nachrichten' },
  settings: { label: 'Settings', description: 'Sprache, Einheiten, Kalibrierung, Datenschutz' },
  builder: { label: 'Modell bauen', description: 'Kostenlos und ohne Konto: Penismodell konfigurieren, ansehen, als Bild speichern' },
  locked: (label: string) => `${label} – gesperrt, kostenloses Konto nötig`,
  main: 'Hauptnavigation',
  mainMobile: 'Hauptnavigation (mobil)',
};

const shell = {
  skip: 'Zum Inhalt springen',
  tagline: 'Arbeitstitel · privat',
  privacyLocal: 'Lokal',
  privacyText: 'Daten bleiben auf diesem Gerät',
  privacyTitle: 'Keine Server, kein Tracking, keine Uploads',
  unitSystem: 'Einheitensystem',
  language: 'Sprache',
  themeDark: 'Dunkles Farbschema',
  themeLight: 'Helles Farbschema',
  notFound: 'Seite nicht gefunden',
  toStudio: 'Zum Studio',
  onlineActive: 'Online',
  onlineText: 'Sync verschlüsselt · Veröffentlichen nur auf Wunsch',
  onlineTitle:
    'Online-Funktionen eingeschaltet – mit Konto werden deine Daten nur Ende-zu-Ende-verschlüsselt gesichert; lesbar verlässt nur das Gerät, was du selbst veröffentlichst',
};

const ageGate = {
  title: 'Nur für Erwachsene',
  intro1: 'Diese Anwendung zeigt ',
  introStrong: 'synthetische, anatomische Modelle',
  intro2: ' männlicher Genitalien zur maßgetreuen, nicht wertenden Visualisierung. Sie ist ausschließlich für volljährige Personen bestimmt.',
  privacyStrong: 'Privat by Design:',
  privacy:
    ' Alle Eingaben werden auf diesem Gerät gespeichert (IndexedDB). Kein Tracking, keine Werbung. Mit einem Konto werden deine Daten nur Ende-zu-Ende-verschlüsselt gesichert – der Server kann sie nicht lesen. Lesbar verlässt das Gerät nur, was du selbst veröffentlichst oder exportierst.',
  noMedical: 'Keine medizinische Beratung oder Diagnose. Modelle sind synthetisch und keine Rekonstruktion realer Personen.',
  birthLegend: 'Geburtsdatum',
  day: 'Tag',
  month: 'Monat',
  year: 'Jahr',
  dayPlaceholder: 'TT',
  monthPlaceholder: 'MM',
  yearPlaceholder: 'JJJJ',
  birthHint: 'Bleibt auf diesem Gerät und wird nicht übertragen.',
  declare: 'Ich versichere, dass dieses Geburtsdatum stimmt und ich mindestens 18 Jahre alt bin.',
  errors: {
    incomplete: 'Bitte Tag, Monat und Jahr angeben.',
    invalid: 'Dieses Datum gibt es nicht.',
    future: 'Das Datum liegt in der Zukunft.',
    implausible: 'Bitte ein echtes Geburtsdatum angeben.',
  },
  minorTitle: 'Visu ist nur für Erwachsene',
  minorText: 'Laut deiner Angabe bist du noch nicht 18. Komm gern wieder, wenn du volljährig bist.',
  continue: 'Weiter zur Anwendung',
};

const provenance = {
  selfReported: { badge: 'Selbstauskunft · unverifiziert', title: 'Eigene Angabe, nicht überprüft', option: 'Eigene Angabe (unverifiziert)' },
  synthetic: { badge: 'Synthetisch', title: 'Synthetisches Modell – keine reale Person', option: 'Synthetisch' },
  reference: { badge: 'Referenzwert', title: 'Mittelwerte aus zitierter Quelle', option: 'Referenzwert (Quelle)' },
};

const enums = {
  state: { erect: 'erigiert', flaccid: 'schlaff', stretched: 'gestreckt (schlaff)' },
  stateShort: { erect: 'erigiert', flaccid: 'schlaff', stretched: 'gestreckt' },
  lengthRef: { bonePressed: 'Knochen-gedrückt (ab Schambein)', skinSurface: 'ab Hautoberfläche', unknown: 'unbekannt' },
  lengthPath: { straight: 'gerade Strecke (Lineal)', alongCurvature: 'entlang der Krümmung (Maßband)', unknown: 'unbekannt' },
  circPos: { base: 'Basis', mid: 'Schaftmitte', distal: 'unterhalb der Eichel' },
  measuredBy: { self: 'selbst gemessen', clinician: 'Fachpersonal', unknown: 'unbekannt' },
  glansShape: { rounded: 'abgerundet', conical: 'konisch', bulbous: 'ausgeprägt' },
  circumcision: { circumcised: 'beschnitten', uncircumcised: 'unbeschnitten' },
  build: { slim: 'schlank', average: 'durchschnittlich', athletic: 'athletisch', broad: 'kräftig' },
  bodyHair: { none: 'keine', light: 'leicht', medium: 'mittel', dense: 'dicht' },
  direction: { up: 'oben (dorsal)', right: 'rechts', down: 'unten (ventral)', left: 'links' },
  directionShort: { up: 'oben', right: 'rechts', down: 'unten', left: 'links' },
  skinTone: { t1: 'Sehr hell', t2: 'Hell', t3: 'Mittel', t4: 'Oliv/Braun', t5: 'Dunkel', t6: 'Sehr dunkel' },
};

const fields = {
  length: 'Länge',
  circBase: 'Umfang Basis',
  circMid: 'Umfang Schaftmitte',
  circDistal: 'Umfang unterhalb der Eichel',
  glansLength: 'Eichellänge',
  glansCirc: 'Eichelumfang',
  visibleArc: 'Sichtbare Länge (Bogen)',
  chord: 'Sichtbare gerade Strecke',
  volume: 'Volumen (Modellschätzung)',
  heightRatio: 'Verhältnis zur Körpergröße',
  height: 'Körpergröße',
  weight: 'Gewicht',
  bodyFat: 'Körperfett',
  muscleMass: 'Muskelmasse',
  shoulderWidth: 'Schulterbreite',
  hipWidth: 'Hüftbreite',
  legLength: 'Innenbeinlänge (Schritthöhe)',
  fatPad: 'Fettpolster (suprapubisch)',
  age: 'Altersbild',
  state: 'Zustand',
  curvature: 'Krümmung',
  curvatureDirection: 'Krümmungsrichtung',
};

export const de = { common, nav, shell, ageGate, provenance, enums, fields };
export type Messages = typeof de;

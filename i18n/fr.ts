import type { Messages } from './de';

const common: Messages['common'] = {
  save: 'Enregistrer',
  cancel: 'Annuler',
  close: 'Fermer',
  delete: 'Supprimer',
  ok: 'OK',
  new: 'Nouveau',
  duplicate: 'Dupliquer',
  favorite: 'Favori',
  open: 'Ouvrir',
  rename: 'Renommer',
  export: 'Exporter',
  import: 'Importer',
  undo: 'Annuler l’action',
  redo: 'Rétablir',
  reset: 'Réinitialiser',
  loading: 'Chargement …',
  name: 'Nom',
  yes: 'oui',
  no: 'non',
  none: 'aucun',
  assumption: 'Hypothèse',
  helpFor: (label) => `${label} : afficher l’explication`,
  sliderFor: (label) => `${label} (curseur)`,
  required: 'Champ obligatoire – veuillez saisir une valeur.',
  invalidNumber: 'Nombre invalide (exemple : 13,5).',
  invalidNumberShort: 'Nombre invalide.',
  requiredShort: 'Obligatoire.',
  notGivenAssumption: 'Valeur non renseignée – hypothèse du modèle',
  years: 'ans',
  copyWord: 'copie',
  newModel: 'Nouveau modèle',
};

const nav: Messages['nav'] = {
  studio: { label: 'Studio', description: 'Personnes : corps, pieds et pénis avec mesures' },
  body: { label: 'Corps', description: 'Paramètres corporels et proportions' },
  compare: { label: 'Comparer', description: 'Comparer des modèles à la même échelle' },
  statistics: { label: 'Statistiques', description: 'Données de référence et simulations' },
  competitions: { label: 'Compétitions', description: 'Compétitions privées et locales' },
  library: { label: 'Bibliothèque', description: 'Profils, favoris, import/export' },
  community: { label: 'Communauté', description: 'Fonctions en ligne facultatives : forum, groupes, messages' },
  settings: { label: 'Réglages', description: 'Langue, unités, calibrage, confidentialité' },
  builder: { label: 'Créer un modèle', description: 'Gratuit, sans compte : configurer un modèle de pénis, le voir, l’enregistrer en image' },
  locked: (label: string) => `${label} – verrouillé, compte gratuit requis`,
  main: 'Navigation principale',
  mainMobile: 'Navigation principale (mobile)',
};

const shell: Messages['shell'] = {
  skip: 'Aller au contenu',
  tagline: 'Titre provisoire · privé',
  privacyLocal: 'Local',
  privacyText: 'Les données restent sur cet appareil',
  privacyTitle: 'Aucun serveur, aucun suivi, aucun envoi',
  unitSystem: 'Système d’unités',
  language: 'Langue',
  themeDark: 'Thème sombre',
  themeLight: 'Thème clair',
  notFound: 'Page introuvable',
  toStudio: 'Aller au Studio',
  onlineActive: 'En ligne',
  onlineText: 'synchro chiffrée · publication seulement sur demande',
  onlineTitle:
    'Fonctions en ligne activées – avec un compte, vos données ne sont sauvegardées que chiffrées de bout en bout ; seul ce que vous publiez vous-même quitte l’appareil en clair',
};

const ageGate: Messages['ageGate'] = {
  title: 'Réservé aux adultes',
  intro1: 'Cette application présente des ',
  introStrong: 'modèles anatomiques synthétiques',
  intro2: ' des organes génitaux masculins pour une visualisation à l’échelle et sans jugement. Elle est exclusivement destinée aux personnes majeures.',
  privacyStrong: 'Confidentialité dès la conception :',
  privacy:
    ' toutes les saisies sont enregistrées sur cet appareil (IndexedDB). Ni suivi, ni publicité. Avec un compte, vos données ne sont sauvegardées que chiffrées de bout en bout – le serveur ne peut pas les lire. Seul ce que vous publiez ou exportez vous-même quitte l’appareil en clair.',
  noMedical: 'Aucun conseil ni diagnostic médical. Les modèles sont synthétiques et ne reconstituent aucune personne réelle.',
  confirm18: 'J’ai au moins 18 ans.',
  continue: 'Accéder à l’application',
};

const provenance: Messages['provenance'] = {
  selfReported: { badge: 'Auto-déclaré · non vérifié', title: 'Saisie personnelle, non vérifiée', option: 'Saisie personnelle (non vérifiée)' },
  synthetic: { badge: 'Synthétique', title: 'Modèle synthétique – pas une personne réelle', option: 'Synthétique' },
  reference: { badge: 'Valeur de référence', title: 'Moyennes issues d’une source citée', option: 'Valeur de référence (source)' },
};

const enums: Messages['enums'] = {
  state: { erect: 'en érection', flaccid: 'au repos', stretched: 'étiré (au repos)' },
  stateShort: { erect: 'érection', flaccid: 'repos', stretched: 'étiré' },
  lengthRef: { bonePressed: 'appuyé sur l’os (depuis le pubis)', skinSurface: 'depuis la surface de la peau', unknown: 'inconnu' },
  lengthPath: { straight: 'ligne droite (règle)', alongCurvature: 'le long de la courbure (mètre ruban)', unknown: 'inconnu' },
  circPos: { base: 'base', mid: 'milieu de la tige', distal: 'sous le gland' },
  measuredBy: { self: 'mesuré soi-même', clinician: 'professionnel de santé', unknown: 'inconnu' },
  glansShape: { rounded: 'arrondi', conical: 'conique', bulbous: 'marqué' },
  circumcision: { circumcised: 'circoncis', uncircumcised: 'non circoncis' },
  build: { slim: 'mince', average: 'moyenne', athletic: 'athlétique', broad: 'robuste' },
  bodyHair: { none: 'aucune', light: 'légère', medium: 'moyenne', dense: 'dense' },
  direction: { up: 'haut (dorsal)', right: 'droite', down: 'bas (ventral)', left: 'gauche' },
  directionShort: { up: 'haut', right: 'droite', down: 'bas', left: 'gauche' },
  skinTone: { t1: 'Très claire', t2: 'Claire', t3: 'Moyenne', t4: 'Olive/brune', t5: 'Foncée', t6: 'Très foncée' },
};

const fields: Messages['fields'] = {
  length: 'Longueur',
  circBase: 'Circonférence à la base',
  circMid: 'Circonférence à mi-hampe',
  circDistal: 'Circonférence sous le gland',
  glansLength: 'Longueur du gland',
  glansCirc: 'Circonférence du gland',
  visibleArc: 'Longueur visible (arc)',
  chord: 'Distance droite visible',
  volume: 'Volume (estimation du modèle)',
  heightRatio: 'Rapport à la taille',
  height: 'Taille',
  weight: 'Poids',
  bodyFat: 'Masse grasse',
  muscleMass: 'Masse musculaire',
  shoulderWidth: 'Largeur des épaules',
  hipWidth: 'Largeur des hanches',
  legLength: 'Longueur d’entrejambe',
  fatPad: 'Coussinet adipeux (sus-pubien)',
  age: 'Apparence d’âge',
  state: 'État',
  curvature: 'Courbure',
  curvatureDirection: 'Direction de la courbure',
};

export const fr: Messages = { common, nav, shell, ageGate, provenance, enums, fields };

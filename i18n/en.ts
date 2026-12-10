import type { Messages } from './de';

const common: Messages['common'] = {
  save: 'Save',
  cancel: 'Cancel',
  close: 'Close',
  delete: 'Delete',
  ok: 'OK',
  new: 'New',
  duplicate: 'Duplicate',
  favorite: 'Favorite',
  open: 'Open',
  rename: 'Rename',
  export: 'Export',
  import: 'Import',
  undo: 'Undo',
  redo: 'Redo',
  reset: 'Reset',
  loading: 'Loading …',
  name: 'Name',
  yes: 'yes',
  no: 'no',
  none: 'none',
  assumption: 'Assumption',
  helpFor: (label) => `${label}: show explanation`,
  sliderFor: (label) => `${label} (slider)`,
  required: 'Required – please enter a value.',
  invalidNumber: 'Not a valid number (example: 13.5).',
  invalidNumberShort: 'Not a valid number.',
  requiredShort: 'Required.',
  notGivenAssumption: 'Value not given – model assumption',
  years: 'yrs',
  copyWord: 'copy',
  newModel: 'New model',
};

const nav: Messages['nav'] = {
  studio: { label: 'Studio', description: 'People: body, feet and penis with measurements' },
  body: { label: 'Body', description: 'Body parameters and proportions' },
  compare: { label: 'Compare', description: 'Compare models at the same scale' },
  statistics: { label: 'Statistics', description: 'Reference data and simulations' },
  competitions: { label: 'Competitions', description: 'Private, local competitions' },
  library: { label: 'Library', description: 'Profiles, favorites, import/export' },
  community: { label: 'Community', description: 'Optional online features: forum, groups, messages' },
  settings: { label: 'Settings', description: 'Language, units, calibration, privacy' },
  builder: { label: 'Build a model', description: 'Free, no account needed: configure a penis model, view it, save it as an image' },
  locked: (label: string) => `${label} – locked, free account required`,
  main: 'Main navigation',
  mainMobile: 'Main navigation (mobile)',
};

const shell: Messages['shell'] = {
  skip: 'Skip to content',
  tagline: 'Working title · private',
  privacyLocal: 'Local',
  privacyText: 'Data stays on this device',
  privacyTitle: 'No servers, no tracking, no uploads',
  unitSystem: 'Unit system',
  language: 'Language',
  themeDark: 'Dark color scheme',
  themeLight: 'Light color scheme',
  notFound: 'Page not found',
  toStudio: 'Go to Studio',
  onlineActive: 'Online',
  onlineText: 'encrypted sync · publishing only when you choose',
  onlineTitle:
    'Online features enabled – with an account your data is only backed up end-to-end encrypted; only what you publish yourself leaves the device readable',
};

const ageGate: Messages['ageGate'] = {
  title: 'Adults only',
  intro1: 'This application shows ',
  introStrong: 'synthetic, anatomical models',
  intro2: ' of male genitals for true-to-scale, non-judgmental visualization. It is intended exclusively for adults.',
  privacyStrong: 'Private by design:',
  privacy:
    ' All input is stored on this device (IndexedDB). No tracking, no ads. With an account your data is only backed up end-to-end encrypted – the server cannot read it. Only what you publish or export yourself leaves the device readable.',
  noMedical: 'No medical advice or diagnosis. Models are synthetic and not a reconstruction of real persons.',
  confirm18: 'I am at least 18 years old.',
  continue: 'Continue to the application',
};

const provenance: Messages['provenance'] = {
  selfReported: { badge: 'Self-reported · unverified', title: 'Own entry, not verified', option: 'Own entry (unverified)' },
  synthetic: { badge: 'Synthetic', title: 'Synthetic model – not a real person', option: 'Synthetic' },
  reference: { badge: 'Reference value', title: 'Mean values from a cited source', option: 'Reference value (source)' },
};

const enums: Messages['enums'] = {
  state: { erect: 'erect', flaccid: 'flaccid', stretched: 'stretched (flaccid)' },
  stateShort: { erect: 'erect', flaccid: 'flaccid', stretched: 'stretched' },
  lengthRef: { bonePressed: 'bone-pressed (from pubic bone)', skinSurface: 'from skin surface', unknown: 'unknown' },
  lengthPath: { straight: 'straight line (ruler)', alongCurvature: 'along the curvature (tape)', unknown: 'unknown' },
  circPos: { base: 'base', mid: 'mid-shaft', distal: 'below the glans' },
  measuredBy: { self: 'self-measured', clinician: 'health professional', unknown: 'unknown' },
  glansShape: { rounded: 'rounded', conical: 'conical', bulbous: 'pronounced' },
  circumcision: { circumcised: 'circumcised', uncircumcised: 'uncircumcised' },
  build: { slim: 'slim', average: 'average', athletic: 'athletic', broad: 'broad' },
  bodyHair: { none: 'none', light: 'light', medium: 'medium', dense: 'dense' },
  direction: { up: 'up (dorsal)', right: 'right', down: 'down (ventral)', left: 'left' },
  directionShort: { up: 'up', right: 'right', down: 'down', left: 'left' },
  skinTone: { t1: 'Very light', t2: 'Light', t3: 'Medium', t4: 'Olive/brown', t5: 'Dark', t6: 'Very dark' },
};

const fields: Messages['fields'] = {
  length: 'Length',
  circBase: 'Girth at base',
  circMid: 'Girth at mid-shaft',
  circDistal: 'Girth below the glans',
  glansLength: 'Glans length',
  glansCirc: 'Glans girth',
  visibleArc: 'Visible length (arc)',
  chord: 'Visible straight distance',
  volume: 'Volume (model estimate)',
  heightRatio: 'Ratio to body height',
  height: 'Body height',
  weight: 'Weight',
  bodyFat: 'Body fat',
  muscleMass: 'Muscle mass',
  shoulderWidth: 'Shoulder width',
  hipWidth: 'Hip width',
  legLength: 'Inside leg length (inseam)',
  fatPad: 'Fat pad (suprapubic)',
  age: 'Age appearance',
  state: 'State',
  curvature: 'Curvature',
  curvatureDirection: 'Curvature direction',
};

export const en: Messages = { common, nav, shell, ageGate, provenance, enums, fields };

/**
 * Texte der Hinweise „Werte verifizieren lassen“ (`components/verification/VerificationPromo.tsx`): Banner, Hinweiszeile
 * und Stand im Kontomenü. Ton: einladend und sachlich – keine Aussagen über Wert oder Attraktivität, kein „größer ist
 * besser“. Deutsch = Quellsprache; en/fr müssen denselben Aufbau haben (Typprüfung).
 */
import type { Locale } from '@/domain/i18n/locale';

const de = {
  label: 'Verifizierung',
  badge: 'verifiziert',
  title: 'Lass deine Werte verifizieren',
  lead: 'Mit Foto und Zollstock messen, einreichen – die Moderation prüft. Danach tragen deine Werte das Abzeichen „verifiziert“.',
  benefitsLabel: 'Was du davon hast',
  benefits: {
    credible: 'Glaubwürdige Werte – geprüft statt nur angegeben',
    cards: 'Abzeichen „verifiziert“ auf deinen Modellkarten',
    rankings: 'Sichtbar in Ranglisten mit „nur verifizierte“',
    compare: 'Vergleiche mit geprüften Werten',
  },
  stepsLabel: 'In drei Schritten',
  steps: { measure: 'Mit Foto und Zollstock messen', submit: 'Einreichen', badge: 'Abzeichen „verifiziert“' },
  stepState: { done: 'erledigt', current: 'nächster Schritt', waiting: 'in Prüfung', todo: 'noch offen' },
  kindsHint: 'Körpergröße und Penismaße verifizieren lassen – was für dein Konto möglich ist, steht unter „Meine Modellkarten“ bei jedem Eintrag.',
  privacy:
    'Das Foto wird in deinem Browser Ende-zu-Ende verschlüsselt, nur die Moderation kann es öffnen, und nach der Prüfung wird es gelöscht. Für die Penislänge geht statt des Fotos nur ein Umriss an die Moderation – das Foto bleibt auf deinem Gerät.',
  measured: {
    title: 'Foto-Messung fertig – jetzt zur Verifizierung einreichen',
    text: (n: number) =>
      n === 1
        ? 'Eine Foto-Messung dieser Sitzung ist noch nicht eingereicht. Das Foto bleibt nur, bis du diesen Tab schließt.'
        : `${n} Foto-Messungen dieser Sitzung sind noch nicht eingereicht. Die Fotos bleiben nur, bis du diesen Tab schließt.`,
  },
  pending: {
    title: 'Deine Einreichung wird geprüft',
    text: (list: string) => `In Prüfung: ${list}. Sobald die Moderation bestätigt, erscheint das Abzeichen „verifiziert“.`,
  },
  verified: {
    title: (list: string) => `Verifiziert: ${list}`,
    text: 'Bestätigte Werte tragen das Abzeichen auf passenden Modellkarten und zählen in Ranglisten mit „nur verifizierte“.',
    more: 'Weitere Werte kannst du jederzeit verifizieren lassen.',
  },
  cta: {
    toStudio: 'Im Studio mit Foto messen',
    measureHeight: 'Körpergröße per Foto messen',
    measureLength: 'Penislänge per Foto messen',
    submit: 'Jetzt einreichen',
    toMyCards: 'Zur Verifizierung',
    more: 'Weitere Werte verifizieren',
  },
  dismiss: 'Später',
  dismissLabel: 'Hinweis zur Verifizierung für 14 Tage ausblenden',
  inlineTitle: 'Werte verifizieren lassen.',
  places: {
    studio: 'Mit Foto und Zollstock messen, einreichen und das Abzeichen „verifiziert“ erhalten – so werden deine Werte glaubwürdig.',
    compare: 'Verifizierte Werte tragen das Abzeichen „verifiziert“ – lass deine eigenen prüfen und vergleiche mit geprüften Maßen.',
    statistics: 'Mit verifizierten Werten erscheinst du in den Community-Ranglisten mit „nur verifizierte“.',
    rankings: 'Lass deine Werte von der Moderation bestätigen – dann erscheinst du hier mit „nur verifizierte“ und dem Abzeichen.',
    library: 'Mach deine Werte glaubwürdig: Foto-Messung im Studio, Prüfung durch die Moderation, Abzeichen „verifiziert“.',
  },
  chip: {
    body: 'Körpergröße',
    penis: 'Penis',
    state: { verified: 'verifiziert', pending: 'in Prüfung', measured: 'gemessen, noch nicht eingereicht', none: 'noch nicht verifiziert' },
    action: 'Verifizieren',
    view: 'Ansehen',
  },
};

type Section = typeof de;

const en: Section = {
  label: 'Verification',
  badge: 'verified',
  title: 'Get your measurements verified',
  lead: 'Measure with a photo and a folding ruler, submit – a moderator checks it. Your values then carry the “verified” badge.',
  benefitsLabel: 'What you get',
  benefits: {
    credible: 'Credible values – checked, not just stated',
    cards: '“Verified” badge on your model cards',
    rankings: 'Listed in “verified only” rankings',
    compare: 'Comparisons with checked values',
  },
  stepsLabel: 'Three steps',
  steps: { measure: 'Measure with a photo and folding ruler', submit: 'Submit', badge: '“Verified” badge' },
  stepState: { done: 'done', current: 'next step', waiting: 'in review', todo: 'to do' },
  kindsHint: 'Verify your body height and penis measurements – what’s possible for your account is shown next to each entry under “My model cards”.',
  privacy:
    'The photo is end-to-end encrypted in your browser, only moderators can open it, and it is deleted after the review. For penis length, only an outline is sent instead of the photo – the photo stays on your device.',
  measured: {
    title: 'Photo measurement done – submit it for verification now',
    text: (n) =>
      n === 1
        ? 'One photo measurement from this session hasn’t been submitted yet. The photo is only kept until you close this tab.'
        : `${n} photo measurements from this session haven’t been submitted yet. The photos are only kept until you close this tab.`,
  },
  pending: {
    title: 'Your submission is being reviewed',
    text: (list) => `In review: ${list}. Once a moderator confirms it, the “verified” badge appears.`,
  },
  verified: {
    title: (list) => `Verified: ${list}`,
    text: 'Confirmed values carry the badge on matching model cards and count in “verified only” rankings.',
    more: 'You can have more values verified at any time.',
  },
  cta: {
    toStudio: 'Measure with a photo in the Studio',
    measureHeight: 'Measure body height with a photo',
    measureLength: 'Measure penis length with a photo',
    submit: 'Submit now',
    toMyCards: 'Go to verification',
    more: 'Verify more values',
  },
  dismiss: 'Later',
  dismissLabel: 'Hide the verification tip for 14 days',
  inlineTitle: 'Get your values verified.',
  places: {
    studio: 'Measure with a photo and a folding ruler, submit and get the “verified” badge – that makes your values credible.',
    compare: 'Verified values carry the “verified” badge – have yours checked and compare with checked measurements.',
    statistics: 'With verified values you appear in the community’s “verified only” rankings.',
    rankings: 'Have your values confirmed by the moderators – then you appear here under “verified only”, with the badge.',
    library: 'Make your values credible: photo measurement in the Studio, review by moderators, “verified” badge.',
  },
  chip: {
    body: 'Height',
    penis: 'Penis',
    state: { verified: 'verified', pending: 'in review', measured: 'measured, not submitted yet', none: 'not verified yet' },
    action: 'Verify',
    view: 'View',
  },
};

const fr: Section = {
  label: 'Vérification',
  badge: 'vérifié',
  title: 'Faites vérifier vos mesures',
  lead: 'Mesurez avec une photo et un mètre pliant, envoyez – la modération contrôle. Vos valeurs portent ensuite le badge « vérifié ».',
  benefitsLabel: 'Ce que vous y gagnez',
  benefits: {
    credible: 'Des valeurs crédibles – contrôlées, pas seulement déclarées',
    cards: 'Badge « vérifié » sur vos fiches de modèle',
    rankings: 'Visible dans les classements « vérifiées uniquement »',
    compare: 'Des comparaisons avec des valeurs contrôlées',
  },
  stepsLabel: 'En trois étapes',
  steps: { measure: 'Mesurer avec une photo et un mètre pliant', submit: 'Envoyer', badge: 'Badge « vérifié »' },
  stepState: { done: 'fait', current: 'étape suivante', waiting: 'en cours de contrôle', todo: 'à faire' },
  kindsHint: 'Faites vérifier votre taille et vos mesures du pénis – ce qui est possible pour votre compte est indiqué à chaque entrée sous « Mes fiches de modèle ».',
  privacy:
    'La photo est chiffrée de bout en bout dans votre navigateur, seule la modération peut l’ouvrir, et elle est supprimée après le contrôle. Pour la longueur du pénis, seul un contour est envoyé à la place de la photo – la photo reste sur votre appareil.',
  measured: {
    title: 'Mesure photo terminée – envoyez-la maintenant pour vérification',
    text: (n) =>
      n === 1
        ? 'Une mesure photo de cette session n’a pas encore été envoyée. La photo n’est conservée que jusqu’à la fermeture de cet onglet.'
        : `${n} mesures photo de cette session n’ont pas encore été envoyées. Les photos ne sont conservées que jusqu’à la fermeture de cet onglet.`,
  },
  pending: {
    title: 'Votre envoi est en cours de contrôle',
    text: (list) => `En cours de contrôle : ${list}. Dès que la modération confirme, le badge « vérifié » apparaît.`,
  },
  verified: {
    title: (list) => `Vérifié : ${list}`,
    text: 'Les valeurs confirmées portent le badge sur les fiches correspondantes et comptent dans les classements « vérifiées uniquement ».',
    more: 'Vous pouvez faire vérifier d’autres valeurs à tout moment.',
  },
  cta: {
    toStudio: 'Mesurer avec une photo dans le Studio',
    measureHeight: 'Mesurer la taille avec une photo',
    measureLength: 'Mesurer la longueur du pénis avec une photo',
    submit: 'Envoyer maintenant',
    toMyCards: 'Vers la vérification',
    more: 'Vérifier d’autres valeurs',
  },
  dismiss: 'Plus tard',
  dismissLabel: 'Masquer le conseil sur la vérification pendant 14 jours',
  inlineTitle: 'Faites vérifier vos valeurs.',
  places: {
    studio: 'Mesurez avec une photo et un mètre pliant, envoyez et obtenez le badge « vérifié » – vos valeurs deviennent crédibles.',
    compare: 'Les valeurs vérifiées portent le badge « vérifié » – faites contrôler les vôtres et comparez avec des mesures contrôlées.',
    statistics: 'Avec des valeurs vérifiées, vous apparaissez dans les classements « vérifiées uniquement » de la communauté.',
    rankings: 'Faites confirmer vos valeurs par la modération – vous apparaîtrez alors ici sous « vérifiées uniquement », avec le badge.',
    library: 'Rendez vos valeurs crédibles : mesure photo dans le Studio, contrôle par la modération, badge « vérifié ».',
  },
  chip: {
    body: 'Taille',
    penis: 'Pénis',
    state: { verified: 'vérifié', pending: 'en cours de contrôle', measured: 'mesuré, pas encore envoyé', none: 'pas encore vérifié' },
    action: 'Vérifier',
    view: 'Voir',
  },
};

export const verificationPromo: Record<Locale, Section> = { de, en, fr };

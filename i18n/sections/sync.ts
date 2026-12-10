/**
 * Texte der verschlüsselten Synchronisation (ADR-0020): Statusanzeige, „Jetzt synchronisieren“, Konto-Wechsel auf dem
 * Gerät und „Auf diesem Gerät abmelden“ (Deutsch = Quellsprache; en/fr müssen denselben Aufbau haben).
 */
import type { Locale } from '@/domain/i18n/locale';

const de = {
  label: 'Synchronisierung',
  phase: {
    off: 'Nur auf diesem Gerät',
    locked: 'Synchronisierung gesperrt',
    syncing: 'Synchronisiere …',
    synced: (ago: string) => `Synchronisiert ${ago}`,
    offline: 'Offline',
    error: 'Synchronisierung fehlgeschlagen',
    mismatch: 'Lokale Daten eines anderen Kontos',
  },
  justNow: 'gerade eben',
  pending: 'Änderungen werden übertragen …',
  pendingOffline: 'Änderungen werden übertragen, sobald wieder eine Verbindung besteht.',
  lockedHint: 'Zum Synchronisieren auf diesem Gerät einmal das Passwort eingeben (entsperren).',
  conflictResolved: (n: number) => (n === 1 ? 'Konflikt gelöst – die neuere Änderung wurde übernommen.' : `${n} Konflikte gelöst – jeweils die neuere Änderung wurde übernommen.`),
  syncNow: 'Jetzt synchronisieren',
  e2eNote: 'Ende-zu-Ende verschlüsselt: Der Server kann deine Personen, Vergleiche und Wettbewerbe nicht lesen.',
  errors: {
    tooLarge: 'Deine Daten sind zu groß für die Synchronisierung (höchstens 5 MB verschlüsselt).',
    decrypt: 'Die Daten im Konto lassen sich mit diesem Schlüssel nicht öffnen.',
    tooNew: 'Die Daten im Konto stammen aus einer neueren App-Version. Bitte die App aktualisieren.',
    suspended: 'Das Konto ist gesperrt – die Synchronisierung pausiert.',
    rateLimited: 'Zu viele Anfragen – neuer Versuch in Kürze.',
    busy: 'Andere Geräte synchronisieren gerade – neuer Versuch in Kürze.',
    server: 'Der Server ist gerade nicht erreichbar – neuer Versuch in Kürze.',
  },
  reset: {
    button: 'Mit den Daten dieses Geräts neu anlegen',
    confirm:
      'Die Daten im Konto lassen sich nicht mehr öffnen (z. B. nach einem neuen Schlüssel ohne Wiederherstellung). Sie werden durch die Daten dieses Geräts ersetzt; andere Geräte ergänzen ihre Daten beim nächsten Abgleich.',
  },
  mismatch: {
    title: 'Lokale Daten gehören zu einem anderen Konto',
    text: 'Auf diesem Gerät liegen Daten, die zuletzt mit einem anderen Konto synchronisiert wurden. Sie werden nicht automatisch übernommen.',
    merge: 'In dieses Konto übernehmen',
    replace: 'Vom Gerät löschen und Kontodaten laden',
    replaceConfirm: 'Die lokalen Daten des anderen Kontos werden von diesem Gerät gelöscht. Was dort nicht synchronisiert wurde, geht verloren.',
  },
  signOut: {
    button: 'Abmelden',
    title: 'Auf diesem Gerät abmelden',
    text: 'Deine Daten bleiben verschlüsselt in deinem Konto und erscheinen nach der nächsten Anmeldung wieder.',
    wipe: 'Lokale Daten auf diesem Gerät löschen',
    wipeHint: 'Empfohlen auf fremden oder gemeinsam genutzten Geräten: Personen, Vergleiche, Wettbewerbe, Verlauf, Kalibrierung und Entwürfe werden von diesem Gerät entfernt.',
    unsynced: 'Achtung: Einige Änderungen sind noch nicht synchronisiert. Beim Löschen gehen sie verloren.',
    confirm: 'Abmelden',
    confirmWipe: 'Abmelden und löschen',
  },
};

const en: typeof de = {
  label: 'Sync',
  phase: {
    off: 'Only on this device',
    locked: 'Sync locked',
    syncing: 'Syncing …',
    synced: (ago) => `Synced ${ago}`,
    offline: 'Offline',
    error: 'Sync failed',
    mismatch: 'Local data of another account',
  },
  justNow: 'just now',
  pending: 'Uploading changes …',
  pendingOffline: 'Changes will be uploaded once you are back online.',
  lockedHint: 'To sync on this device, enter your password once (unlock).',
  conflictResolved: (n) => (n === 1 ? 'Conflict resolved – the newer change was kept.' : `${n} conflicts resolved – the newer change was kept each time.`),
  syncNow: 'Sync now',
  e2eNote: 'End-to-end encrypted: the server cannot read your persons, comparisons or competitions.',
  errors: {
    tooLarge: 'Your data is too large to sync (at most 5 MB encrypted).',
    decrypt: 'The data in your account cannot be opened with this key.',
    tooNew: 'The data in your account comes from a newer app version. Please update the app.',
    suspended: 'Your account is suspended – sync is paused.',
    rateLimited: 'Too many requests – retrying shortly.',
    busy: 'Other devices are syncing right now – retrying shortly.',
    server: 'The server cannot be reached right now – retrying shortly.',
  },
  reset: {
    button: 'Start over with this device’s data',
    confirm:
      'The data in your account can no longer be opened (for example after a new key without recovery). It will be replaced by this device’s data; other devices add theirs at their next sync.',
  },
  mismatch: {
    title: 'Local data belongs to another account',
    text: 'This device holds data that was last synced with another account. It is not merged automatically.',
    merge: 'Add it to this account',
    replace: 'Remove it from this device and load my data',
    replaceConfirm: 'The other account’s local data will be removed from this device. Anything that was not synced is lost.',
  },
  signOut: {
    button: 'Sign out',
    title: 'Sign out on this device',
    text: 'Your data stays encrypted in your account and reappears after your next sign-in.',
    wipe: 'Delete local data on this device',
    wipeHint: 'Recommended on borrowed or shared devices: persons, comparisons, competitions, history, calibration and drafts are removed from this device.',
    unsynced: 'Warning: some changes have not been synced yet. They are lost if you delete the local data.',
    confirm: 'Sign out',
    confirmWipe: 'Sign out and delete',
  },
};

const fr: typeof de = {
  label: 'Synchronisation',
  phase: {
    off: 'Uniquement sur cet appareil',
    locked: 'Synchronisation verrouillée',
    syncing: 'Synchronisation …',
    synced: (ago) => `Synchronisé ${ago}`,
    offline: 'Hors ligne',
    error: 'Échec de la synchronisation',
    mismatch: 'Données locales d’un autre compte',
  },
  justNow: 'à l’instant',
  pending: 'Envoi des modifications …',
  pendingOffline: 'Les modifications seront envoyées dès que la connexion sera rétablie.',
  lockedHint: 'Pour synchroniser sur cet appareil, saisissez une fois votre mot de passe (déverrouiller).',
  conflictResolved: (n) => (n === 1 ? 'Conflit résolu – la modification la plus récente a été conservée.' : `${n} conflits résolus – la modification la plus récente a chaque fois été conservée.`),
  syncNow: 'Synchroniser maintenant',
  e2eNote: 'Chiffré de bout en bout : le serveur ne peut pas lire vos personnes, comparaisons ou compétitions.',
  errors: {
    tooLarge: 'Vos données sont trop volumineuses pour la synchronisation (5 Mo chiffrés au maximum).',
    decrypt: 'Les données du compte ne peuvent pas être ouvertes avec cette clé.',
    tooNew: 'Les données du compte proviennent d’une version plus récente de l’application. Merci de la mettre à jour.',
    suspended: 'Le compte est suspendu – la synchronisation est en pause.',
    rateLimited: 'Trop de requêtes – nouvel essai sous peu.',
    busy: 'D’autres appareils synchronisent en ce moment – nouvel essai sous peu.',
    server: 'Le serveur est injoignable pour le moment – nouvel essai sous peu.',
  },
  reset: {
    button: 'Recréer avec les données de cet appareil',
    confirm:
      'Les données du compte ne peuvent plus être ouvertes (par exemple après une nouvelle clé sans récupération). Elles seront remplacées par les données de cet appareil ; les autres appareils ajouteront les leurs à la prochaine synchronisation.',
  },
  mismatch: {
    title: 'Les données locales appartiennent à un autre compte',
    text: 'Cet appareil contient des données synchronisées en dernier avec un autre compte. Elles ne sont pas fusionnées automatiquement.',
    merge: 'Les reprendre dans ce compte',
    replace: 'Les supprimer de l’appareil et charger mes données',
    replaceConfirm: 'Les données locales de l’autre compte seront supprimées de cet appareil. Ce qui n’a pas été synchronisé sera perdu.',
  },
  signOut: {
    button: 'Se déconnecter',
    title: 'Se déconnecter sur cet appareil',
    text: 'Vos données restent chiffrées dans votre compte et réapparaissent à la prochaine connexion.',
    wipe: 'Supprimer les données locales de cet appareil',
    wipeHint: 'Recommandé sur un appareil emprunté ou partagé : personnes, comparaisons, compétitions, historique, calibrage et brouillons sont supprimés de cet appareil.',
    unsynced: 'Attention : certaines modifications ne sont pas encore synchronisées. Elles seront perdues si vous supprimez les données locales.',
    confirm: 'Se déconnecter',
    confirmWipe: 'Se déconnecter et supprimer',
  },
};

export const sync: Record<Locale, typeof de> = { de, en, fr };

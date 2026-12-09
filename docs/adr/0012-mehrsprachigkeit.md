# ADR-0012: Mehrsprachigkeit (Deutsch, Englisch, Französisch)

Status: akzeptiert · Datum: 2026-12-09

## Kontext

Die Oberfläche war nur deutsch. Gewünscht sind Deutsch, Englisch und Französisch, umschaltbar in den Einstellungen.
Fachliche Meldungen (Validierung, Modellannahmen, Vergleichbarkeit, Wettbewerbsregeln, Import/Entschlüsselung,
Kalibrierung) entstehen in der Domain-Schicht, die keine UI-Bibliotheken kennen darf (ADR-0003). Die App ist statisch
exportiert (ADR-0002); Sprachen in der URL würden jede Route vervielfachen und Sprache in Links/Verlauf schreiben.

## Entscheidung

1. **Eigene, typisierte Kataloge statt Bibliothek.** `i18n/de.ts` ist Quellsprache, `en.ts`/`fr.ts` haben den Typ
   `Messages`: fehlende oder zusätzliche Schlüssel sind Typfehler. Interpolation über Funktionen
   (`saved: (alias) => …`), dadurch typsicher und ohne Laufzeit-Parser.
2. **Aufteilung nach Bereichen.** Kernkatalog (gemeinsame Begriffe, Navigation, Aufzählungen, Feldnamen) plus je ein
   Bereichskatalog in `i18n/sections/<bereich>.ts`, der alle drei Sprachen enthält. `useT()` setzt beides zusammen.
3. **Sprache als lokale Einstellung** (`state/settings.ts`, `language`), Erstwert aus `navigator.languages`, sonst
   Deutsch. Keine Sprach-URLs, keine Cookies. `html lang` und das Zahlenformat (`Intl`, `de-DE`/`en-US`/`fr-FR`)
   folgen der Einstellung. „Alle Einstellungen zurücksetzen“ behält die Sprache.
4. **Domain-Meldungen mit optionalem `locale`-Parameter** (Standard `'de'`). Jede Domain-Datei mit sichtbaren Texten
   hat einen kleinen Katalog `{ de, en, fr }` (z. B. `domain/measurement/messages.ts`). Codes, Schweregrade und Pfade
   der Meldungen sind sprachunabhängig; nur der Text wechselt. Referenzdaten tragen `LocalizedText`
   (`Record<Locale, string>`); Zitate, Zahlen, DOI/PMID bleiben unverändert.
5. **Messwerte sind sprachunabhängig.** Gespeichert wird immer in mm; Sprache und Einheitensystem sind getrennte
   Einstellungen. Eingabefelder akzeptieren Komma und Punkt; angezeigt wird das Dezimalzeichen der Sprache.
6. **Gespeicherte Daten werden nicht übersetzt** (z. B. Profilnamen, Namenszusatz beim Import). Neue Namen
   (Standardname, „Kopie“) entstehen in der aktuellen Sprache.

## Folgen

- Neue Texte müssen in allen drei Sprachen angelegt werden; der Typprüfer und ein Unit-Test
  (`tests/unit/i18n.test.ts`: gleiche Schlüssel, gleiche Typen, keine leeren Texte) erzwingen das.
- E2E-Tests laufen mit `locale: 'de-DE'`; ein eigener Test prüft den Wechsel auf Englisch/Französisch inklusive
  Zahlenformat und dass Messwerte unverändert bleiben.
- Weitere Sprachen: `Locale` erweitern, Kernkatalog und Bereichskataloge ergänzen – der Typprüfer zeigt jede Lücke.
- Die axe-Prüfungen laufen derzeit nur in Deutsch.

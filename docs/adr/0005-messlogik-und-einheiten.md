# ADR-0005: Messlogik, Einheiten und Protokolle

**Status:** akzeptiert · **Datum:** 2026-12-08

## Entscheidung
- Interne Einheit: **Millimeter** als Gleitkommazahl. 1 inch = 25,4 mm (exakt, internationale Definition 1959).
- Anzeigeformatierung rundet nur die Darstellung. Gespeicherte Werte bleiben unverändert,
  daher verändert ein Einheitenwechsel keine physische Größe.
- Eingaben werden geparst (Dezimalkomma und Dezimalpunkt) und validiert:
  - **Fehler**: nicht numerisch, ≤ 0, nicht endlich, logisch widersprüchlich
    (z. B. Eichellänge ≥ Gesamtlänge, gerade Strecke bei 0° Krümmung > Bogenlänge).
  - **Warnung**: außerhalb dokumentierter Plausibilitätsbereiche. Die Eingabe bleibt erhalten, es gibt keine stille Korrektur.
- Jedes Profil hat ein **Messprotokoll** (Zustand, Längenbezug, Längenpfad, Umfangsposition).
  Vergleiche und Statistiken prüfen die Kompatibilität und kennzeichnen Abweichungen.
- Abgeleitete Größen (Volumen, Verhältnis) tragen immer eine Kennzeichnung „Schätzung/Modell“.

## Konsequenzen
- Eine eindeutige, testbare Messlogik (Roundtrip-Tests cm↔inch).
- Nutzer müssen das Protokoll wählen. Es gibt sinnvolle Standardwerte, die als Annahme markiert werden.

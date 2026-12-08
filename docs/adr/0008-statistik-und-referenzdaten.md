# ADR-0008: Statistik nur mit belegten Referenzdaten

**Status:** akzeptiert · **Datum:** 2026-12-08

## Entscheidung
- Referenzdatensätze liegen als versionierte Daten in `domain/statistics/datasets.ts`, jeweils mit Zitat, URL/DOI,
  Population, Stichprobengröße, Protokoll, Verteilungsannahme, Limitationen, Lizenzhinweis und Prüfstatus
  (`primary-fulltext` / `secondary`).
- Perzentile werden nur berechnet, wenn
  1. ein Datensatz zur Messgröße **und** zum Protokoll passt (sonst Hinweis „nicht vergleichbar“) und
  2. die Normalverteilungsannahme des Datensatzes ausgewiesen ist (Veale et al. 2015 nutzen sie selbst für ihre Nomogramme).
- Klinische Messung, Selbstmessung und Simulation sind getrennte Kategorien und werden nie vermischt.
- Simulationen verwenden einen **deterministischen Zufallsgenerator mit Seed** (reproduzierbar)
  und sind überall als „Simulation“ markiert. Nicht belegte Parameter (z. B. die Korrelation Länge/Umfang)
  sind explizite Nutzerannahmen.
- Es gibt keine erfundenen Studien oder Werte. Neue Datensätze kommen nur mit Quelle und Review hinzu.

## Konsequenzen
- Wenige, aber belastbare Referenzen. Erweiterung ist per Datenobjekt möglich.

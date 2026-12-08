# Quellen und Prüfstatus

Datengrundlage: `domain/statistics/datasets.ts`. Geprüft am 2026-12-08.

## Verwendete wissenschaftliche Quellen

### Veale et al. 2015 – klinische Messungen (Prüfstatus: Volltext geprüft)

Veale D, Miles S, Bramley S, Muir G, Hodsoll J. *Am I normal? A systematic review and construction of nomograms
for flaccid and erect penis length and circumference in up to 15 521 men.* BJU International. 2015;115(6):978–986.
DOI 10.1111/bju.13010 · PMID 25487360.

| Messgröße | n | Mittelwert (SD) |
|---|---|---|
| Länge schlaff | 10 704 | 9,16 (1,57) cm |
| Länge gestreckt | 14 160 | 13,24 (1,89) cm |
| Länge erigiert | 692 | 13,12 (1,66) cm |
| Umfang schlaff | 9 407 | 9,31 (0,90) cm |
| Umfang erigiert | 381* | 11,66 (1,10) cm |

\* Abstract nennt n = 381, der Limitationen-Abschnitt „zwei Studien mit n = 231“. Beide Angaben sind im Datensatz vermerkt.

Protokoll laut Quelle: Messung durch Fachpersonal, Länge dorsal von der penopubischen Verbindung bis zur
Eichelspitze, Fettpolster bis zum Knochen gedrückt, Umfang an Basis oder Schaftmitte (nicht an der Korona).
Die Nomogramme der Quelle beruhen auf einer Normalverteilung, die aus gewichtetem Mittelwert und gepoolter SD
simuliert wurde. Die App nutzt dieselbe Annahme und weist sie aus.
Korrelationen laut Quelle: Länge (gestreckt/erigiert) und Körpergröße r = 0,2–0,6. Andere Körpermaße zeigen
inkonsistente oder schwache Zusammenhänge. Eine Korrelation zwischen Länge und Umfang wird nicht berichtet.
Limitationen: wenige erigierte Messungen, überwiegend kaukasische und nahöstliche Teilnehmer, Einfluss von
Temperatur und Erregung, keine Angaben zur Repräsentativität der Stichproben.

### Herbenick et al. 2014 – Selbstmessung (Prüfstatus: Sekundärquellen)

Herbenick D, Reece M, Schick V, Sanders SA. *Erect penile length and circumference dimensions of 1,661 sexually
active men in the United States.* Journal of Sexual Medicine. 2014;11(1):93–101. PMID 23841855.

| Messgröße | n | Mittelwert (SD) | Spannweite |
|---|---|---|---|
| Länge erigiert | 1 661 | 14,15 (2,66) cm | 4–26 cm |
| Umfang erigiert | 1 661 | 12,23 (2,23) cm | 3–19 cm |

Prüfhinweis: Der Volltext war in der Prüfsitzung nicht abrufbar. Mittelwerte und Spannweiten sind durch mehrere
Sekundärquellen bestätigt (u. a. einen Blogbeitrag der Erstautorin). Die Standardabweichungen stammen nur aus
einem Volltext-Auszug und sind **vor einer Veröffentlichung am Original zu verifizieren**. Das genaue Längen- und
Umfangsprotokoll wurde nicht geprüft und ist daher als „unbekannt“ hinterlegt.

## Genormte Maße der Referenzobjekte

| Objekt | Maß | Quelle |
|---|---|---|
| Bank-/Ausweiskarte | 85,60 × 53,98 × 0,76 mm | ISO/IEC 7810 ID-1 |
| 1-Euro-Münze | Ø 23,25 mm, 2,33 mm | Europäische Kommission |
| US-Quarter | Ø 24,26 mm, 1,75 mm | United States Mint |
| AA-Batterie | Ø 14,5 mm, 50,5 mm (Höchstmaße) | IEC 60086 (R6/LR6) |
| Golfball | Ø 42,67 mm (Minimum) | Golfregeln R&A/USGA |
| 10-Euro-Banknote | 127 × 67 mm | Europäische Zentralbank |
| DIN A4 | 210 × 297 mm | ISO 216 |

## Körpermodell

| Daten | Lizenz | Quelle |
|---|---|---|
| Basismesh hm08, 35 Targets (Makros, Maße) | CC0 („explicitly released as CC0 in september 2020“) | makehumancommunity/makehuman, `makehuman/data` |
| Standard-Skelett und Gewichte (`default.mhskel`, `default_weights.mhw`) | CC0 (`"license": "CC0"`) | ebenda, `data/rigs` |
| Lizenzbestätigung | – | https://static.makehumancommunity.org/about/license.html, FAQ „What changed regarding the license in 2020“ |

Formeln der Makrogewichtung nach `apps/human.py` und `apps/humanmodifier.py` (MakeHuman), Messpunkte nach
`plugins/0_modeling_a_measurement.py`. Prüfsummen aller Quelldateien: `public/assets/human/LICENSE.md`.

## Historisches Vorbild

thevisualiser.net (Archiv: https://web.archive.org/web/*/thevisualiser.net/*) wurde **nicht** als Quelle
für Funktionen, Formeln oder Gestaltung verwendet. Die Anwendung ist eine Neukonzeption (ADR-0001).

## Regeln für neue Datensätze

1. Primärquelle lesen (Volltext), Protokoll, Population, n, Mittelwert, SD und Limitationen erfassen.
2. Prüfstatus und Datum dokumentieren. Sekundärquellen als `secondary` markieren.
3. Keine Werte aus Abbildungen schätzen und keine Perzentile ohne ausgewiesene Verteilungsannahme berechnen.
4. Test in `tests/unit/statistics.test.ts` ergänzen, der die zitierten Werte festschreibt.

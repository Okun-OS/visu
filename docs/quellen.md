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

### ANSUR II – Handmaße (Prüfstatus: Rohdaten selbst ausgewertet)

Gordon CC, Blackwell CL, Bradtmiller B, et al. *2012 Anthropometric Survey of U.S. Army Personnel: Methods and
Summary Statistics.* NATICK/TR-15/007. U.S. Army Natick Soldier RD&E Center; 2014.
Öffentliche Datensätze (Penn State OPEN Lab, https://www.openlab.psu.edu/ansur2/), abgerufen am 2026-12-09:

- `ANSUR_II_FEMALE_Public.csv`, SHA-256 `ed7e800aa97a4d42f8286b988be2fe1883a2e789588169db959864b707d1757a`
- `ANSUR_II_MALE_Public.csv`, SHA-256 `0547aea0170e5293de519389981135e75803f02e6d40c77ace740decc0caac64`

| Messgröße (mm) | Frauen (n = 1 986) | Männer (n = 4 082) |
|---|---|---|
| Handbreite (Metacarpale II – V, über den Fingergrundgelenken) | 78,2 (SD 3,8) | 88,3 (SD 4,4) |
| Handlänge (Stylion bis Mittelfingerspitze) | 181,1 (SD 10,1) | 193,3 (SD 9,9) |

Mittelwert und SD wurden aus den Rohdaten berechnet (Spalten `handbreadth`, `handlength`) und mit den
Zusammenfassungstabellen des Methodenberichts abgeglichen (Handbreite 7,82 / 8,83 cm, SD 0,38 / 0,44; Definitionen
ebenda, rechte Hand, Messschieber). Verwendung: Veranschaulichung
„Wie viele Handbreiten?“ im Studio und im Vergleich – eine greifende Hand bedeckt näherungsweise eine Handbreite.
Limitationen: Militärpersonal der USA (gesund, jung, ausgewählt), nicht repräsentativ für die Allgemeinbevölkerung.

### ANSUR II – Körpermaße der Männer (Prüfstatus: Rohdaten selbst ausgewertet)

Gleiche Quelle und Datei wie oben (`ANSUR_II_MALE_Public.csv`, SHA-256 siehe oben), Auswertung am 2026-12-09.
Verwendung: Referenzverteilungen in der Statistik (`domain/statistics/anthropometry.ts`) – **empirische** Perzentile
P0–P100 (lineare Interpolation zwischen Rangwerten) und Histogramme, keine Normalverteilungsannahme.

| Messgröße (Spalte) | Mittelwert | SD | P5 | P50 | P95 | Bereich |
|---|---|---|---|---|---|---|
| Körpergröße (`stature`), mm | 1 756,2 | 68,6 | 1 648 | 1 755 | 1 870 | 1 491–1 993 |
| Innenbeinlänge/Schritthöhe (`crotchheight`), mm | 845,9 | 46,5 | 771 | 845 | 925 | 702–1 031 |
| Hüfthöhe (`trochanterionheight`), mm | 900,9 | 49,2 | 824 | 899 | 985 | 731–1 095 |
| Fußlänge (`footlength`), mm | 271,2 | 13,1 | 250 | 271 | 293 | 216–323 |
| Gewicht (`weightkg`, in 0,1 kg erfasst), kg | 85,5 | 14,2 | 64,4 | 84,6 | 110,7 | 39,3–144,2 |

Abgeleitet für Darstellungen (keine Messung): mittleres Verhältnis Fußlänge/Körpergröße 0,154 (Fußlänge der
synthetischen Beispielpersonen), Hüfthöhe/Körpergröße 0,513 (passt zur Höhe der Hüftschleife des MakeHuman-Modells,
0,514 bei 178 cm). Population: 4 082 Männer der US-Armee, 17–58 Jahre, Erhebung 2010–2012 – nicht repräsentativ für
die Allgemeinbevölkerung anderer Länder.

### Frauen zum Größenvergleich (Mikrozensus 2025 und ANSUR II)

Statistisches Bundesamt (Destatis): *Körpermaße der Bevölkerung ab 18 Jahren nach Altersgruppen und Geschlecht 2025
(Erstergebnisse)*, Mikrozensus (Unterstichprobe MZ-LFS), Tabelle „Altersgruppen: Frauen“,
https://www.destatis.de/DE/Themen/Gesellschaft-Umwelt/Gesundheit/Gesundheitszustand-Relevantes-Verhalten/Tabellen/koerpermasse-frauen.html,
abgerufen am 2026-12-10. Angaben sind Selbstauskünfte (freiwillig, Auskunftsquote ≈ 49 %).

| Frauen, Alter | 18–20 | 20–25 | 25–30 | 30–35 | 35–40 | 40–45 | 45–50 | 50–55 | 55–60 | 60–65 | 75+ | insgesamt |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Körpergröße Ø (cm) | 166,9 | 167,3 | 167,0 | 167,1 | 167,1 | 167,1 | 167,2 | 167,1 | 167,0 | 166,2 | 162,4 | 165,9 |

Zum Vergleich Männer insgesamt 179,1 cm (20–25 Jahre: 181,5 cm). Verwendet: Frauen 18 bis unter 60 Jahre, nach
Bevölkerung gewichtet **167,1 cm** („Frau Ø“). Der Mikrozensus veröffentlicht keine Streuung; „klein“/„groß“ =
Mittelwert ∓ 1,645 × 6,42 cm (SD der Frauen in ANSUR II, Annahme) = **156,5 cm / 177,7 cm**.

Proportionen (ANSUR II, `ANSUR_II_FEMALE_Public.csv`, n = 1 986, mittlere Verhältnisse zur Körpergröße, selbst
berechnet): Innenbeinlänge 0,480 (Männer 0,482), Hüfthöhe/Trochanter 0,519 (0,513), Darmbeinkamm 0,611 (0,604),
Schulterbreite 0,224 (0,237), Hüftbreite 0,217 (0,197), Fußlänge 0,151 (0,154). Frauen haben im Verhältnis also kaum
längere Innenbeine; Hüfte und Becken liegen höher und sind breiter, die Schultern schmaler.

### Schuhgröße ↔ Fußlänge (Näherung, keine Datenquelle)

Schuhgrößen bezeichnen die Leistenlänge. Umrechnung in `domain/body/feet.ts`: EU (Pariser Stich 2/3 cm) Größe =
1,5 × Leistenlänge in cm; UK Herren: Leistenlänge in Zoll = (Größe + 25)/3; US Herren = UK + 1; Fußlänge = Leistenlänge
− 15 mm (pauschale Zehenfreiheit, Annahme). Hersteller weichen ab; die Oberfläche kennzeichnet umgerechnete Werte als
Näherung. Gemessene Fußlänge hat Vorrang.

### Beispielpersonen (synthetisch)

Zehn konstruierte Personen in der Bibliothek (`domain/measurement/examples.ts`): Körpergrößen 160/170/180/190/200 cm
(runde Beispielwerte, keine Perzentile), Gewicht über BMI 23,5 (Darstellungsannahme), Penismaße erigiert als
Mittelwert ± 1,5 SD nach Veale et al. 2015 (Länge 10,6 bzw. 15,6 cm, Umfang 10,0 bzw. 13,3 cm). Keine realen Personen;
Körper- und Genitalmaße sind unabhängig voneinander gewählt.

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

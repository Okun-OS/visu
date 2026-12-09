# ADR-0016: Vergleichsarten, Größenverhältnis „reicht bis“, Handbreiten und Beispielpersonen

Status: akzeptiert · Datum: 2026-12-09

## Kontext

Der Vergleich zeigte bisher nur Modelle untereinander oder überlagert. Gewünscht waren Vergleiche, die sich wie im
echten Leben anfühlen: ganze Personen nebeneinander, Rücken an Rücken oder gegenüber, realistische Angaben, „bis wohin
die eine Person der anderen reicht“ (abhängig von den eigenen Proportionen), ein Vergleich mit einer durchschnittlichen
Hand sowie Beispielpersonen mit unterschiedlichen Körper- und Penisgrößen.

## Entscheidung

1. **Szenen und Anordnungen** (`domain/comparison/arrangement.ts`, rein und getestet):
   - Nur Modelle: untereinander, überlagert, **Spitze an Spitze** (Modell B um 180° gedreht, Spitzen 6 mm Abstand).
   - Ganzer Körper: **nebeneinander** (Schulter an Schulter, Frontansicht), **Rücken an Rücken** (hinterste Körperpunkte
     berühren sich, Seitenansicht), **gegenüber** (Penisspitzen 15 mm Abstand). Paarvergleiche nutzen Basis + zweite Person.
   - Jede Person erhält ihren eigenen, an ihre Körperdaten angepassten Körper (`fitHuman`); das Modell sitzt am
     Penisansatz. Fehlt die Körpergröße, wird 178 cm angenommen und das angezeigt.
2. **Größenverhältnis „reicht bis“** (`rendering/human/bodyLevels.ts`): Messpunkte je Person aus ihrem angepassten Netz –
   Scheitel, Augen, Nasenspitze, Kinn (stärkster Profilabfall zum Hals), Schultern (Akromion), Brustwarzen, Bauchnabel
   (tiefste Einziehung der Bauchmittellinie), Penisansatz, Schritt, Knie (Kniegelenk der Standard-Rig, CC0). Angezeigt
   wird, wo Scheitel und Augenhöhe der kleineren Person sowie der Penisansatz beider Personen am Körper der anderen
   liegen („7,1 cm unter den Schultern“, „auf Höhe der Brustwarzen“) und welcher Anteil der Körpergröße das ist.
   Weil die Punkte aus der jeweiligen Geometrie stammen, wirken Beinlänge, Statur und Körpergröße automatisch mit.
3. **Handbreiten** (`domain/comparison/hands.ts`): ANSUR II (US-Armee 2012), Mittelwerte selbst aus den öffentlichen
   Rohdaten berechnet und mit dem Methodenbericht abgeglichen: Handbreite Frauen 78,2 mm (n = 1 986), Männer 88,3 mm
   (n = 4 082). Darstellung als dezente Hüllen mit Randringen entlang der Mittellinie, Zählung mit Rest; ausdrücklich als
   Veranschaulichung gekennzeichnet (eine greifende Hand bedeckt etwa eine Handbreite).
4. **Beispielpersonen** (`domain/measurement/examples.ts`): 5 Körpergrößen (160–200 cm) × 2 Penisgrößen (Mittelwert
   ± 1,5 SD nach Veale et al. 2015), synthetisch, unbeschnitten (damit die fotorealistische Vorlage greift), in der
   Bibliothek mit Schnellvergleichen; im Vergleich direkt wählbar, ohne gespeichert zu werden.
5. **Armhaltung**: Arme hängen seitlich (Rotation um das Schultergelenk in der Sagittalebene); ragen die Hände über die
   Körpervorderseite am Schambein, wird der Arm bis zu 10° nach hinten geneigt. Keine Körpermaße ändern sich.
6. **Vorlage überall**: Die fotorealistische Vorlage (ADR-0013) wird im Vergleich wie im Studio genutzt; Modelle der
   anderen Variante (beschnitten) und die Überlagerung (farbig, durchscheinend) werden parametrisch dargestellt – mit
   Hinweis in der Oberfläche.

## Konsequenzen

- Vergleiche zeigen reale Größenverhältnisse statt abstrakter Zahlen; alle Angaben bleiben nachvollziehbar.
- Keine Bewertung oder Rangfolge von Personen; Messwerte der Modelle bleiben unverändert (E2E geprüft).
- Tests: Anordnung (Berührung, Abstand, Drehung), Messpunkte (Reihenfolge, Proportionsabhängigkeit), „reicht bis“,
  Handbreiten inkl. Anzeige-Rundung, Beispielpersonen (Werte, Gültigkeit), Armhaltung, E2E-Ablauf Bibliothek → Vergleich.

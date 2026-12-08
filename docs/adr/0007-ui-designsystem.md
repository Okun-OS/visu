# ADR-0007: Eigenes schlankes Designsystem mit nativen Bedienelementen

**Status:** akzeptiert · **Datum:** 2026-12-08

## Entscheidung
- Design-Tokens als CSS Custom Properties (Farben, Abstände, Radien, Typografie) für Dark/Light.
- Kein CSS-Framework. Basisklassen (`.card`, `.btn`, `.field`, `.badge` …) und Modul-Layouts liegen gesammelt in
  `app/globals.css`, nach Abschnitten gegliedert. Bei weiterem Wachstum ist die Aufteilung in CSS Modules je Komponente vorgesehen.
  *(Revision 2026-12-08: Ursprünglich waren CSS Modules geplant. Für den MVP war eine zentrale Datei übersichtlicher.)*
- Kontrast: Text-Tokens erfüllen WCAG AA (≥ 4,5:1) auf allen Flächen in beiden Farbschemata. Das wird automatisiert per axe geprüft.
- Diagrammfarben: validierte kategoriale Palette mit fester Reihenfolge (`rendering/palette.ts`), Text nie in Serienfarbe.
- Native Bedienelemente (`input[type=range]`, `input`, `select`, `button`, `dialog`) mit eigenem Styling.
  Sie sind von Haus aus per Tastatur und Screenreader bedienbar.
- Systemschriften, keine Web-Fonts (Datenschutz, Offline).
- Die UI-Sprache ist Deutsch, Modulnamen folgen dem Briefing (Studio, Body, Compare …). Texte stehen in den Komponenten,
  eine i18n-Schicht ist bei Bedarf später nachrüstbar.

## Konsequenzen
- Mehr eigener CSS-Code, aber keine Bindung an ein UI-Framework.
- Barrierefreiheit wird über Semantik, Fokus-Stile und ARIA-Beschreibungen sichergestellt.

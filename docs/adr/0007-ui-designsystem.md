# ADR-0007: Eigenes schlankes Designsystem mit nativen Bedienelementen

**Status:** akzeptiert · **Datum:** 2026-12-08

## Entscheidung
- Design-Tokens als CSS Custom Properties (Farben, Abstände, Radien, Typografie) für Dark/Light.
- CSS Modules je Komponente, kein CSS-Framework. Das hält die Abhängigkeiten gering und gibt volle Kontrolle.
- Native Bedienelemente (`input[type=range]`, `input`, `select`, `button`, `dialog`) mit eigenem Styling.
  Sie sind von Haus aus per Tastatur und Screenreader bedienbar.
- Systemschriften, keine Web-Fonts (Datenschutz, Offline).
- Die UI-Sprache ist Deutsch, Modulnamen folgen dem Briefing (Studio, Body, Compare …). Texte stehen in den Komponenten,
  eine i18n-Schicht ist bei Bedarf später nachrüstbar.

## Konsequenzen
- Mehr eigener CSS-Code, aber keine Bindung an ein UI-Framework.
- Barrierefreiheit wird über Semantik, Fokus-Stile und ARIA-Beschreibungen sichergestellt.

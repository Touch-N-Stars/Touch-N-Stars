# Guiding-Graph am unteren Bildschirmrand

## Bedienung

Der Graph bleibt im Hoch- und Querformat über der Statusleiste. Ein Tipp auf
„Guiding“ öffnet oder schließt ihn auf den übrigen Seiten. Beim ersten Öffnen
erscheinen die RMS-Werte für RA, DEC und Total. Auf dem verbundenen nativen
PINS-Bild-Tab und im PHD2-Kamerabild ist diese Leiste von Beginn an sichtbar.

- Ein Tipp auf den Griff oder die Werte zeigt die Kurven. Ein weiterer Tipp
  wechselt zwischen kompakter und erweiterter Ansicht.
- Nach oben oder unten ziehen oder die Pfeiltasten hoch und runter nutzen, um die Größe
  schrittweise zu ändern. Der Abwärtspfeil im Kopf klappt auf die Werte zurück.
- Die fünf Kurven haben eigene Schalter. In PINS sind Einstellungen und
  Leeren getrennt erreichbar. Leeren erfordert eine Bestätigung.
- Die erweiterte Ansicht enthält weitere Messwerte. Auf niedrigen Bildschirmen
  kann man im Graphen zu den Details scrollen.

## Zustände und Daten

Die Statusleiste hält dieselbe Chart-Instanz für alle Seiten vor. Die Größe
für die Guiding-Seite und die globale Größe liegen getrennt in
`settingsStore.guidingGraph`. Beim Verlassen der Guiding-Seite kommt das vorherige
Panel zurück. Auf dem nativen Graph-Tab und im Tablet-Dashboard bleiben die
eigenen Diagramme erhalten. Weitere Guider öffnen das globale Panel wie bisher
automatisch. Die Guider-Auswahl bleibt unverändert.

Die RMS-Leiste nutzt die vorhandenen Guider-Informationen. Nur die beiden
Ansichten mit Kurven aktivieren die Abfrage der gemeinsamen Graph-Historie.
Der native Datenstrom und die API-Verträge bleiben unverändert.

## Platz auf kleinen Bildschirmen

- Die gemessene Panelhöhe reserviert über `--status-panel-height` Platz unter der
  Seite. Der SkyAtlas reserviert zusätzlich Platz für Suche, Heute sichtbar
  und Werkzeuge. Ein geöffnetes Blatt oder der Framing-Editor kann den Graphen
  vorübergehend auf die Kopfzeile reduzieren.
- Im Querformat hält die Kameraseite Platz für die Aufnahmeleiste frei.
  Auf dem nativen Bild-Tab stehen Kamerabild und Steuerung vor der Statistik.
  Im Querformat mit geringer Höhe stehen die Steuerknöpfe rechts vom Bild. Auf der PHD2-Seite öffnet bis 360 px Höhe ein Zahnrad im
  Querformat die Einstellungen. Dadurch bleibt die Höhe der Tab-Leiste für
  das Kamerabild verfügbar.
- Die Tests prüfen unter anderem die Erreichbarkeit der Knöpfe, die Bildränder,
  die Sternmarkierungen und die Rückkehr zum vorherigen Panel.

## Verification

- `src/store/__tests__/guidingGraphContexts.test.js`: Zustände und Speicherung.
- `src/components/guider/__tests__/guideGraphLayout.test.js`: Aufteilung des Platzes, Datenreihen.
- `npm run test:browser -- --guiding-graph`: alle Wechsel bei fünf Bildschirmgrößen, dazu Bild,
  Bedienung, andere Seiten und SkyAtlas bei zwölf Größen, die Beschriftungen in allen Sprachen und
  die Varianten NINA, nativer PINS-Guider, einfacher Modus, anderer Guider, Notch, aufgenommenes Bild auf der
  Kameraseite, neues Bild während des Zooms und abgelehntes Leeren.
  Die Gegenstelle ist ein simuliertes System mit PHD2, nativem PINS-Guider und weiterem Guider (`scripts/lib/guidingFixtures.mjs`); geprüft wird das
  gezeichnete Kamerabild, nicht nur sein Container. `--guiding-graph=320x568,de,nina` prüft nur
  die genannten Größen, Sprachen und Varianten.
- Offen: Prüfung mit echtem PHD2, nativem PINS-Guider und auf Android- und iOS-Geräten.

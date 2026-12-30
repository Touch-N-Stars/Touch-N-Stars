# Hauptaktion immer sichtbar und erreichbar

Status: in progress
Date: 2026-12-15

## Goal

Wer nachts mit Handschuhen am Teleskop steht, soll auf jeder Seite sofort sehen, was als Nächstes
zu tun ist, und es ohne Scrollen antippen können. Auf der Startseite des Einfach-Modus lag „Alles
verbinden“ bei 390×844 und acht Geräten erst bei y=1103, also unter dem sichtbaren Bereich,
während eine leere Bildvorschau den Platz belegte.

## Scope

- Runtime modes: Einfach-Modus nur PINS; die Seiten des vollständigen Modus gelten für NINA und
  PINS.
- Surface: `/start` in allen Phasen, Himmelsatlas (Zielblatt), Flat-Assistent, Montierung,
  Autofokus, eingebauter Guider, Seiten nicht verbundener Geräte.
- Backends touched: keine.

## Non-goals

- Keine Änderung an Ablaufsteuerung, Backend-APIs, Geräteprotokollen oder Rückfragen.
- Keine Geräteaktion, die von selbst startet.
- Keine zusätzliche Aktionsleiste auf jeder Seite. Wo die Hauptaktion schon erreichbar war
  (Geräteseite, Framing, Sequenzeditor, Seq-Mon, Kamera), bleibt die Seite, wie sie ist.

## Probleme vor der Änderung, nach Gewicht

1. **Startseite, Einfach-Modus:** Die Hauptaktion lag je nach Zustand unter dem sichtbaren
   Bereich. Die Prüfung fand 74 Verstöße in 136 Kombinationen aus Zustand und Bildschirmgröße.
2. **Flat-Assistent:** „Start“ lag bei y≈1072 und war auf keiner der geprüften Größen sichtbar,
   auch nicht auf dem Tablet; im Multi-Modus bei y≈788.
3. **Himmelsatlas:** „Schwenken“ im Zielblatt war verdeckt (y≈942 bzw. 806).
4. **Querformat am Telefon (844×390):** Autofokus und Start des eingebauten Guiders waren
   abgeschnitten, weil die Grafik davor stand.
5. **Seiten nicht verbundener Geräte** sagten, was fehlt, aber nicht, wie es weitergeht.
6. **Mehrere gleich laute Knöpfe:** „Ausparken“ stand bis zu dreimal auf der Montierungsseite, und
   auf der Startseite konkurrierten Hinweise, Testbild und Schritt um die Aufmerksamkeit.

## Konzept

- Die Leiste der Startseite besteht aus Kopf, scrollbarem Inhalt und festem Fuß. Im Fuß steht die
  eine Hauptaktion mit Begründung oder Warnung.
- Jeder Schritt beschreibt seine Aktion einmal, abgeleitet aus dem vorhandenen Zustand. Sie
  erscheint entweder im Fuß oder im Schritt, nie doppelt. Welcher Schritt führt, entscheidet
  `leadStepId` in `src/utils/simpleMode.js`.
- Nur die Hauptaktion ist ein Primärknopf. Stoppen und Herunterfahren tragen die Gefahrenfarbe.
- Ohne Bild schrumpft die Vorschau auf Telefonen auf 64 px. Sobald es ein Bild gibt, bekommt es den
  freien Platz.
- Im vollständigen Modus wird nur dort eingegriffen, wo die Aktion nicht erreichbar war:
  `tns-action-bar` hält sie am unteren Rand, die Variante `short:` zieht sie am quer gehaltenen
  Telefon nach vorn.

## Acceptance criteria

1. Given `/start` in einem der 23 geprüften Zustände, then ist genau eine Hauptaktion ohne Scrollen
   ganz sichtbar, nicht verdeckt, mindestens 48×48 px groß und beschriftet. Das gilt bei 320×568,
   360×740, 390×844, 430×932, 844×390, 768×1024, 1024×768 und 1920×1080.
2. Given die Hauptaktion ist gesperrt, then steht die fehlende Voraussetzung dabei.
3. Given die Hauptaktion wechselt an derselben Stelle zum nächsten Schritt, then nimmt der Knopf
   700 ms lang keinen Tipp an, damit ein Doppeltipp nicht zwei Schritte auslöst.
4. Given das Verbinden eines Geräts scheitert, then steht es mit Grund oben in der Geräteliste,
   auch nach dem Drehen des Geräts.
5. Given Hinweise zum Plan, then stehen sie oben im Aufnahme-Schritt, und der Fuß verweist vor dem
   Start darauf. Die Rückfragen vor dem Start bleiben.
6. Given die Kühlung wurde noch nicht eingerichtet, then ist „Schonend“ vorgewählt; gekühlt wird
   erst nach einem Tipp.
7. Given der Flat-Assistent, then bleiben Start und Stopp am unteren Rand. Im Multi-Modus ohne
   Filter ist der Knopf gesperrt und nennt den Grund.
8. Given ein Ziel im Himmelsatlas, then bleibt „Schwenken“ (Einfach-Modus: „In den Plan“) am unteren
   Rand des Zielblatts.
9. Given eine geparkte Montierung, then steht „Ausparken“ einmal auf der Seite und ist
   hervorgehoben.
10. Given ein nicht verbundenes Gerät, then führt der Hinweis auf seiner Seite zur Geräteseite.

## Dimensions considered

| Dimension        | Applies | Note                                                                 |
| ---------------- | ------- | -------------------------------------------------------------------- |
| Runtime modes    | yes     | Einfach-Modus nur PINS, übrige Seiten in beiden                      |
| Polling          | no      | Kein neuer Poller; alles aus dem vorhandenen Zustand                 |
| Mobile           | yes     | Acht Größen, Querformat, Statusleiste, Tastatur                      |
| i18n             | yes     | 6 neue Schlüssel in allen 14 Sprachen                                |
| Equipment safety | yes     | Rückfragen unverändert, Schutz gegen Doppeltipp                      |
| Error paths      | yes     | Fehlgeschlagenes Verbinden bleibt sichtbar                           |
| Native           | no      | Keine Capacitor-API                                                  |
| Persistence      | no      | Nichts Neues gespeichert                                             |
| Tests            | yes     | `leadStepId` als Unit-Test, `npm run test:browser -- --main-actions` |

## Verification (2026-12-15)

Gebaute App gegen ein simuliertes PINS-Rig (`scripts/lib/rigFixtures.mjs`). Lage von „Alles
verbinden“ mit acht Geräten:

| Größe   | nachher (y) |
| ------- | ----------- |
| 320×568 | 437         |
| 390×844 | 713         |
| 844×390 | 259         |

Vorher lag der Knopf bei 390×844 auf y=1103. Die Prüfung der Hauptaktionen ist an allen acht Größen
ohne Befund: 23 Zustände der Startseite, 11 weitere Seiten oder Zustände, ein Doppeltipp. Deutsch, Ukrainisch,
Französisch und Niederländisch wurden zusätzlich bei 320×568 und 844×390 angesehen.

`--main-actions` prüft nur die Hauptaktionen, `--main-actions=cool,flats` nur einzelne. Die
Bilder liegen in `.cache/browser-tests/main-actions/<Größe>/`.

## Grenzen

- Nicht geprüft: echte Geräte, echtes N.I.N.A. oder PINS, Android- und iOS-App.
- Klappt der Nutzer bei 320×568 oder 844×390 die Statusleiste auf, verdeckt sie die Hauptaktion,
  bis er sie wieder schließt.
- Bei 320×568 bleibt mit offener Tastatur kaum Platz für das Eingabefeld selbst.
- Ohne verbundenen Fokussierer öffnet die Autofokus-Seite wie bisher zuerst die Einstellungen; der
  Weg zur Geräteseite steht im Reiter „Fokussierer“.
- Die schwebenden PHD2-Knöpfe im Hochformat und der Auslöser der Kamera bleiben reine Symbole.
- Der Browser-Test dauert etwa drei Minuten länger.

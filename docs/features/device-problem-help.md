# Hilfe bei Geräten, die sich nicht verbinden

Status: in progress
Date: 2026-12-15

## Goal

Wenn sich ein Gerät nicht verbindet oder ausfällt, steht direkt bei diesem Gerät, was als Nächstes
zu tun ist. Dafür braucht niemand Wissen über INDI, Linux oder USB-Pfade. Die Helfer dafür gab es
schon (USB-Übersicht, Treibersuche für Montierungen und andere Marken, Geräteeinstellungen). Sie
waren aber nur an einzelnen Stellen oder in der Ersteinrichtung erreichbar.

## Scope

- Runtime modes: PINS und N.I.N.A.; USB-Prüfung, Treibersuche und Einstellungen nur unter PINS.
- Surface: Geräteseite, Startseite im Einfach-Modus, Gerätezeilen der Ersteinrichtung,
  USB-Dialog.
- Backends touched: keine. Es werden nur vorhandene Endpunkte benutzt.

## Non-goals

- Keine neue Diagnose neben den vorhandenen und keine Dialogkette.
- Kein Verbinden, kein Treiberwechsel und keine Anschlusszuordnung ohne Tipp des Nutzers.
- Keine Änderung am Neustart eines INDI-Treibers bei OFFLINE-Geräten und an der Reihenfolge von
  „Alle verbinden“.

## Was vorher fehlte

1. „Alle verbinden“ merkte sich Fehler getrennt vom einzelnen Verbinden. Je nach Weg sah derselbe
   Fehler anders aus oder war nach einem Seitenwechsel weg.
2. Die USB-Prüfung nach einem Fehler der Montierung zeigte „1 Problem gefunden“, obwohl das Problem
   ein Flatpanel betraf.
3. Die Treibersuche war auf der Geräteseite nicht erreichbar, nur in der Ersteinrichtung und im
   Einfach-Modus nach „Alles verbinden“.
4. Ein Ausfall war nicht von einem getrennten Gerät zu unterscheiden.
5. Solange das Profil lud, sah die App aus wie ohne Geräte und bot die Ersteinrichtung an.
6. „Alle verbinden“ schickte den Befehl auch an verbundene Geräte. N.I.N.A. trennt ein Gerät dann
   erst und verbindet es neu.

## Konzept

- **Ein Fehlerzustand je Gerät** (`src/store/deviceProblemStore.js`). Jeder Verbindungsversuch läuft
  durch `src/utils/deviceConnection.js` und trägt dort sein Ergebnis ein. Ausfälle kommen aus dem
  Ereignisverlauf in `store.js`. Geräteseite und Einfach-Modus lesen dieselbe Quelle.
- **Vier Arten:** `failed` (abgelehnt), `notFound` (OFFLINE und nicht wiedergefunden), `noAnswer`
  (keine Antwort), `lost` (war verbunden und ist weg). Abgebrochene und abgelehnte Versuche sind
  kein Fehler.
- **Welche Hilfe passt,** entscheidet die reine Funktion `deviceHelp()` in
  `src/utils/deviceHelp.js` nach Geräteart und Backend. `DeviceProblemCard.vue` zeigt sie an.
- **USB-Dialog mit Blick auf ein Gerät:** Das betroffene Gerät steht oben, dann freie Anschlüsse,
  dann getrennt davon die anderen Geräte. Die Karte auf der Geräteseite bleibt die
  Gesamtübersicht.
- **Zustand des Profils** (`profileStatus` im `store`): `loading`, `ready`, `error`. Erst bei
  `ready` heißt eine leere Geräteliste, dass es keine Geräte gibt.

| Gerät                          | Sofort angeboten                        | Unter „Weitere Hilfe“       |
| ------------------------------ | --------------------------------------- | --------------------------- |
| INDI, noch nie verbunden       | Verbinden, USB-Anschlüsse, Treibersuche | Einstellungen               |
| INDI, lief schon oder Ausfall  | Verbinden, USB-Anschlüsse               | Treibersuche, Einstellungen |
| OnStepX-Treiber von PINS       | Verbinden, USB-Anschlüsse               | Treibersuche, Einstellungen |
| anderer eigener Treiber (PINS) | Verbinden                               | Treibersuche, Einstellungen |
| Alpaca, Simulator, Guider      | Verbinden                               | Einstellungen               |
| N.I.N.A. unter Windows         | Verbinden                               | –                           |

USB-Anschlüsse gibt es nur bei Geräten, deren Treiber einen seriellen Anschluss nutzt. Die
Treibersuche gibt es für Kamera, Guiding-Kamera, Montierung, Fokussierer und Filterrad. Während
Aufnahmen laufen, wird sie nicht angeboten.

## Acceptance criteria

1. Given ein Gerät verbindet sich nicht, then zeigen einzelnes Verbinden, „Alle verbinden“ und
   „Alles verbinden“ denselben Fehler mit derselben Hilfe.
2. Given mehrere Geräte scheitern, then werden alle genannt, und die übrigen werden trotzdem
   verbunden.
3. Given ein neuer Versuch, then werden bereits verbundene Geräte nicht noch einmal verbunden.
4. Given das Gerät ist verbunden, Gerät, Treiber oder Profil wurden gewechselt oder die Instanz
   gewechselt, then ist der Fehler weg.
5. Given die Montierung scheitert und ein Flatpanel hat ein USB-Problem, then steht das Problem des
   Flatpanels getrennt unter „Andere Geräte“.
6. Given ein verbundenes Gerät fällt aus, then steht dort „Verbindung verloren“, zuerst mit Strom
   und Kabel; ein Treiberwechsel steht erst unter „Weitere Hilfe“.
7. Given die App trennt ein Gerät selbst oder beendet die Nacht, then erscheint kein Fehler.
8. Given die Verbindung zum Backend bricht ab oder es startet neu, then gilt kein Gerät als
   ausgefallen.
9. Given das Profil lädt noch oder konnte nicht geladen werden, then sagt die App das und bietet
   keine Einrichtung an.

## Dimensions considered

| Dimension        | Applies | Note                                                                    |
| ---------------- | ------- | ----------------------------------------------------------------------- |
| Runtime modes    | yes     | Siehe Tabelle oben                                                      |
| Polling          | yes     | Kein neuer Poller; der 2-s-Takt liefert Ausfälle und Profil             |
| Mobile           | yes     | Acht Größen, hoch und quer                                              |
| i18n             | yes     | Neue Schlüssel in allen 14 Sprachen, fünf überholte entfernt            |
| Equipment safety | yes     | Vor jedem neuen Versuch wird gefragt, ob das Gerät schon verbunden ist  |
| Error paths      | yes     | Ablehnung, fehlende Antwort, Abbruch, OFFLINE                           |
| Native           | no      | Keine Capacitor-API                                                     |
| Persistence      | yes     | `tns.knownDevices` im localStorage: welche Geräte schon verbunden waren |
| Tests            | yes     | Unit-Tests und `npm run test:browser -- --device-problems`              |

## Verification (2026-12-15)

- `npm run test:run`: 1894 Tests ohne Fehler. Neu sind `deviceHelp`, `deviceProblemStore` und
  `useEquipmentConnection`, erweitert ist `serialPorts`.
- `npm run test:browser`: gebaute App gegen das Fake-Backend, ohne Befund. Darin spielt
  `scripts/lib/deviceProblemChecks.mjs` auf Deutsch und Englisch durch: einzelnes Verbinden, „Alle
  verbinden“ mit mehreren Fehlern, neuer Versuch, USB-Problem eines anderen Geräts, Ausfall,
  absichtliches Trennen, Profilwechsel, verzögertes und fehlgeschlagenes Profil, unterbrochenes
  Backend. Die Hinweise und Dialoge sind dabei an allen acht Größen geprüft.
- Echter Pi (PINS), nur lesend: Ladezustand, Geräteseite und Startseite auf Deutsch. Schreibende
  Anfragen kamen nicht bis zum Pi. Dort sind Simulatoren eingerichtet; der Hinweis erkannte sie.
  Den Fehler dafür setzte die Prüfung nur in der geöffneten Seite. Die USB-Prüfung mit echten
  Anschlüssen war so nicht zu sehen.

`npm run test:browser -- --device-problems` prüft nur diesen Teil. Die Bilder liegen in
`.cache/browser-tests/device-problems/<Sprache>/<Größe>/`.

## Grenzen

- Nicht geprüft: Fehler an echten Geräten, echtes N.I.N.A. unter Windows, Android- und iOS-App.
- N.I.N.A. nennt keinen Grund für eine Trennung. Trennt eine Sequenz, ein zweites Telefon oder
  N.I.N.A. selbst ein Gerät, sieht das für die App wie ein Ausfall aus. Der Hinweis beginnt
  deshalb mit „Falls niemand das Gerät absichtlich getrennt hat“.
- Fällt ein Gerät aus, während die Verbindung zum Backend unterbrochen ist, wird das nicht als
  Ausfall gemeldet. Es steht dann nur als nicht verbunden da.
- Ohne WebSocket-Ereignis fällt ein Ausfall erst beim nächsten Abruf des Ereignisverlaufs auf, also
  nach bis zu 15 Sekunden.
- Ob ein Gerät „schon lief“, weiß nur die App, die es verbunden gesehen hat. Ein neues Telefon
  behandelt es wie ein neues Gerät.
- „Alle verbinden“ lässt PHD2 unter PINS wie bisher ohne Meldung aus, solange Montierung oder
  Guiding-Kamera fehlen.
- Beim Drehen des Telefons baut die App jede Seite neu auf. Offene Dialoge schließen sich dabei,
  auch diese; der Hinweis am Gerät bleibt.

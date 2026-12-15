# Schnittstellen-Übersicht (serielle Ports unter PINS/INDI)

Status: done (released in App6.8.0-beta6), field-test follow-up pending
Date: 2026-12-14

## Goal

Klappt die Verbindung zu einem Gerät nicht, sieht der Nutzer auf einen Blick, welche seriellen
Schnittstellen das Rig erkannt hat, welches Gerät auf welchem Port eingestellt ist und ob es
verbunden ist. Typische Fehler fallen sofort auf: Port nicht vorhanden, zwei Geräte auf demselben
Port, `ttyUSBn` hat nach dem Umstecken die Nummer gewechselt. Einem freien Port kann der Nutzer
direkt ein Gerät zuweisen, ohne in die Geräteeinstellungen zu wechseln.

## Scope

- Runtime modes: nur PINS mit INDI-Treibern. Unter NINA/Windows mit ASCOM kennt die App die
  COM-Port-Zuordnung nicht.
- Surface:
  - aufklappbare Karte „Schnittstellen“ auf der Equipment-Seite (`EquipmentPage.vue`)
  - dieselbe Übersicht als Dialog, geöffnet aus Verbindungsfehlern (`IndiSetupDialog.vue`,
    Verbinden auf der Equipment-Seite)
- Backends touched: Plugin-Server `GET /api/indi/serialports` (lesen, liefert `Ports`,
  `ByIdLinks` und `ByPathLinks` mit `ResolvedPort`), Plugin-Server `GET /api/indi/properties?device=`
  (lesen, Live-Zustand des Treibers), Advanced API Profil-Schreibzugriff. Kein neuer Endpoint.

## Non-goals

- keine USB-Kameras oder andere USB-Geräte ohne seriellen Port, kein lsusb-Endpoint
- keine NINA/ASCOM-COM-Ports
- kein Verbinden oder Trennen aus der Übersicht
- das 2-s-Polling (`fetchAllInfos`) bleibt unverändert
- der Port-Dialog in `SettingsSerialConnection.vue` bleibt, wie er ist

## Acceptance criteria

1. **Liste:** PINS mit eingesteckten seriellen Geräten. Wird die Karte „Schnittstellen“ geöffnet,
   erscheint jeder physische Port (`/dev/ttyUSB*`, `/dev/ttyACM*`) genau einmal mit Hersteller und
   Produkt. by-id- und by-path-Links bilden keine eigenen Zeilen.
2. **Zuordnung:** Ein Gerät (mount, focuser, rotator, flatdevice, weather, filterwheel, switch, dome,
   safety) mit INDI-Treiber, `IndiConnectionMode` seriell und einem `IndiPort`, der auf den Port
   zeigt, erscheint in dessen Zeile mit Gerätetyp und Treiber. Das gilt direkt oder über einen
   by-id/by-path-Link mit passendem `ResolvedPort`. Der Verbunden-Status folgt dem Polling
   (`store.<x>Info.Connected`) innerhalb eines Zyklus (2 s). Ports ohne Gerät sind als „frei“
   markiert.
3. **Warnungen:** Die Übersicht zeigt sichtbar:
   - (a) Ein Gerät ist auf einen Pfad eingestellt, der keinem erkannten Port entspricht (abgesteckt,
     Tippfehler, unbekannter udev-Link). Es steht unter „zugeordnet, aber nicht gefunden“.
   - (b) Zwei Geräte zeigen auf denselben physischen Port.
   - (c) Ein Gerät nutzt einen rohen `/dev/ttyUSBn`/`/dev/ttyACMn`, obwohl es für diesen Port einen
     Link gibt. Der Hinweis sagt, dass sich die Nummer nach dem Umstecken ändern kann.
4. **Zuweisen:** Auf einem freien Port wählt der Nutzer einen Gerätetyp. Dann wird `IndiPort` über
   `useProfileSetting` auf den stabilen Link statt auf `ttyUSBn` gesetzt und `IndiConnectionMode`
   auf seriell. Danach zeigt die Zeile das Gerät. Es geht kein Verbinden-Befehl an die Hardware.
   Ist das Zielgerät gerade verbunden, ist die Zuweisung gesperrt und ein Hinweis sagt, dass erst
   getrennt werden muss.
5. **Aktualisierung:** Ein neu eingestecktes oder abgezogenes Gerät erscheint bzw. verschwindet
   innerhalb von 5 s ohne Neuladen der Seite. Die Port-Abfrage läuft über
   `useBackgroundAwarePolling` (`src/utils/appLifecycle.js`) nur, solange Karte oder Dialog offen
   sind, und pausiert im Hintergrund. Zusätzlich gibt es einen Knopf „Aktualisieren“.
6. **Absprung:** Scheitert das Verbinden (`connectError` im INDI-Setup-Dialog oder Fehler beim
   Verbinden auf der Equipment-Seite), öffnet ein Knopf „Schnittstellen prüfen“ dieselbe Übersicht
   als `Modal` über dem auslösenden Dialog (z-Index aus der Skala, keine rohe Zahl).
7. **Laufzeit und Fehlerfälle:**
   - Unter NINA/Windows ist die Karte ausgeblendet. Erkannt wird das an der Antwort des Endpoints
     (keine `/dev/`-Pfade), nicht an `store.isPINS`.
   - Schlägt der Endpoint fehl, steht dort „Schnittstellen konnten nicht gelesen werden“ statt
     einer veralteten Liste.
   - Ist die Liste leer, steht dort „Keine seriellen Geräte erkannt“ mit dem Hinweis, Kabel und
     Stromversorgung zu prüfen.
8. **Tests und i18n:** Zuordnung, Link-Auflösung und die drei Warnungen liegen als reine Funktionen
   in `src/utils/serialPorts.js` und sind mit node-Tests abgedeckt. Alle Texte haben Keys in
   `en.json`. `npm run test:browser` bleibt grün und die Equipment-Seite zeigt im getrennten Zustand
   keinen rohen i18n-Key.

## Dimensions considered

| Dimension        | Applies | Note                                                                                       |
| ---------------- | ------- | ------------------------------------------------------------------------------------------ |
| Runtime modes    | ja      | Nur PINS/INDI. Ausgeblendet über die Endpoint-Antwort, nicht über `store.isPINS`           |
| Polling          | ja      | Port-Liste per `useBackgroundAwarePolling`, nur bei offener Ansicht; Verbunden aus Polling |
| Mobile           | ja      | Schmale Zeilen, lange by-id-Namen umbrechen, 48-px-Ziele, Hoch- und Querformat             |
| i18n             | ja      | Neue Keys in `en.json`, die 13 Sprachen gesammelt nach Rückfrage vor dem Commit            |
| Equipment safety | nein    | Nur Profil-Schreibzugriff, kein Verbinden und keine Bewegung                               |
| Error paths      | ja      | Endpoint-Fehler, leere Liste, Port nicht gefunden, doppelt vergeben                        |
| Native           | nein    | Keine Unterschiede zwischen Android, iOS und Browser                                       |
| Persistence      | nein    | Nichts Eigenes gespeichert; Profilwerte gehören NINA, Port-Liste nur flüchtig              |
| Tests            | ja      | Zuordnungslogik in `serialPorts.js` mit node-Tests, Browser-Test der Equipment-Seite       |

## Open questions

- Ist die Plugin-Server-Version mit `ByPathLinks` und `ResolvedPort` schon veröffentlicht? Gefunden
  im Checkout `tns-plugin-pins`, nicht im Repo `N.I.N.A-Plugin-for-Touch-N-Stars`. Entscheidet:
  Johannes. Fehlt `ResolvedPort`, können Links nicht zugeordnet werden und Kriterium 2 gilt nur
  für rohe Ports.
- Welcher Link wird beim Zuweisen bevorzugt, by-id oder by-path? by-path ist bei CH34x-Adaptern
  ohne Seriennummer stabiler, hängt aber an der physischen USB-Buchse.
- Eigene udev-Links wie `/dev/onstep` kann der Client nicht auflösen. Reicht „Ziel unbekannt“, oder
  soll der Endpoint das Ziel beliebiger Pfade auflösen (Backend-Erweiterung im Plugin-Server)?
- Woran erkennt man sicher, dass das gewählte Gerät ein INDI-Treiber ist, sodass `IndiPort` gilt?
  Vorlage ist `isEquipmentSelected` in `SettingsSerialConnection.vue`.

## Umsetzung: Abweichungen vom Entwurf (2026-12-14)

- **Live-Zustand statt nur Profil.** Jede PINS-Profilsektion trägt ab Werk `IndiPort /dev/ttyUSB0`
  mit Auto-Suche. Nach dem Profil allein sähen ZWO EAF und EFW wie serielle Geräte aus und lösten
  falsche Warnungen aus. Die Übersicht liest deshalb `/api/indi/properties` für jedes gewählte
  INDI-Gerät (sein INDI-Name ist die Profil-Id): Ohne `DEVICE_PORT` und `CONNECTION_MODE` ist es
  ein Direkt-USB-Gerät und fällt heraus. Ein verbundener Treiber meldet in `DEVICE_PORT` den Port,
  den er wirklich geöffnet hat, auch nach einer Auto-Suche. Fehlt der Endpoint, gilt das Profil.
- **Auto-Suche** ist kein Fehler: Solche Geräte stehen getrennt unter „Finds its connection by itself“,
  bis sie verbunden sind. Zuweisen schaltet die Auto-Suche aus, sonst würde der Treiber den Port
  ignorieren.
- **Kriterium 4:** Zuweisen schreibt drei Werte auf einmal (Modus, Port, Auto-Suche) und läuft
  deshalb über `assignSerialPort()` in `src/utils/equipmentDevices.js` (steht schon auf der
  Ausnahmeliste der `profileChangeValue`-Regel), nicht über `useProfileSetting`. Für ein Gerät,
  das schon auf dem richtigen Port, aber unter `ttyUSBn` steht, gibt es „Use fixed name“.
- **Kriterium 7:** Ausgeblendet wird die Karte, wenn keine Profilsektion `IndiPort` hat (offizielles
  NINA). Das ist dieselbe Feature-Erkennung am Payload, nur am Profil statt am Endpoint.
- **Bevorzugter Name beim Zuweisen:** by-id, bei zwei gleich beschriebenen Adaptern by-path, sonst
  der Kernel-Name.
- **Browser-Test:** Der Knopf „INDI Setup“ ist seit #1572 weg, `checkEquipment` wartete noch auf
  ihn und brach ab. Er wartet jetzt auf den Eintrag „Set up device via INDI…“ im Dropdown.

Offene Fragen 2 und 4 sind damit beantwortet. Offen bleiben 1 (Plugin-Version) und 3 (eigene
udev-Links: „Set to … no detected port matches“ erscheint auch für einen gültigen `/dev/onstep`).

## Prüfung am Test-Pi und aus Einsteigersicht (2026-12-14)

Gegen `pins-503ce-1` (Profil „Simple“, CH340-Adapter auf `/dev/ttyUSB0`), Profil-Schreibzugriffe
gesperrt, kein echtes Verbinden:

- Das Plugin auf dem Pi liefert `ResolvedPort` schon mit; offene Frage 1 ist damit beantwortet.
- `/api/indi/properties` liefert die erwartete Form: Der Teleskop-Simulator hat `CONNECTION_MODE`,
  `DEVICE_PORT` und `DEVICE_AUTO_SEARCH`, der CCD-Simulator keinen Port.
- Verbindungstest (mit Freigabe): Der Teleskop-Simulator im Profil „Simple“ (seriell,
  `/dev/ttyUSB0`, Auto-Suche an) verbindet. `/api/indi/properties` meldet danach
  `Connected: true` und `DEVICE_PORT` `/dev/ttyUSB0`. Mit diesen echten Daten liefert
  `describeSerialDevice` als Simulator `null` (fällt wie gewollt heraus). Mit einem echten Treiber
  (`indi_lx200_OnStep` eingesetzt) liefert es `livePort: /dev/ttyUSB0`. Das Gerät landet dann
  unter dem CH340-Anschluss, nicht unter „sucht selbst“, und ohne Warnung. Danach wieder getrennt,
  NINA und INDI melden getrennt.

Aus Sicht eines Nutzers ohne Computerkenntnisse geändert:

- Titel „USB connections“ statt „Serial ports“; je Anschluss zuerst der Name des Adapters, der
  Kernel-Name nur klein darunter, der by-id-Pfad gar nicht mehr.
- „assigned / not assigned“ statt „in use / free“: Ein Adapter ohne Gerät ist oft der Grund,
  warum ein Gerät nicht verbindet. „No problems found“ erscheint nur, wenn jeder Anschluss sein
  Gerät hat.
- Zuweisen fragt „Which device is plugged in here?“, sagt, dass es nur speichert, und bestätigt
  das Speichern.
- Tipp zum Erkennen: Kabel kurz abziehen, der Eintrag verschwindet nach wenigen Sekunden.
- Simulatoren erscheinen nicht mehr (sie brauchen kein Kabel). Der Link nach einem gescheiterten
  Verbinden erscheint nur bei echten INDI-Treibern und steht unter dem Satz „Could not connect. Is
  the USB cable plugged in and the device switched on?“.
- Bekannte No-Name-Chips (CH340, FTDI, Prolific, Silicon Labs, Arduino, ESP32) werden benannt,
  statt den Standard-Produktnamen wie „USB Serial“ zu zeigen: Überschrift „USB-serial adapter
  (CH340 chip)“ und darunter, in welchen Geräten der Chip typischerweise steckt. Erkannt wird am
  Hersteller in der Beschreibung oder an der Herstellerkennung im by-id-Namen (`usb-1a86_…`); der
  Plugin-Server schickt keine Vendor-ID. Geräte, die sich selbst benennen (Pegasus Astro, ZWO),
  behalten ihren Namen. Der Chip sagt nur die Sorte Gerät, nicht welches; der Abzieh-Tipp bleibt.

## Nachtrag: Feldtest am Rig (2026-12-14, Profil „Skywatcher 560“)

Zwei gleiche CH340-Adapter (`ttyUSB0`, `ttyUSB1`), OnStepX-Montierung über pins' eigenen Treiber,
MyFocuserPro2 über INDI. Der Fokussierer verband nicht und sein Anschluss ließ sich nirgends
einstellen. Gefunden:

- pins' eigener OnStepX-Treiber liest `TelescopeSettings.SerialPort`, nicht die `Indi*`-Felder. Die
  Übersicht setzte die Montierung deshalb auf `ttyUSB0` (alter `IndiPort`) statt auf `ttyUSB1` und
  bot für den Anschluss des Fokussierers keine Auswahl an. Jetzt gilt für die Montierung mit der
  Id `OnStepX` deren `SerialPort`, und das Zuweisen schreibt nur diesen Wert.
- Ein OFFLINE-Gerät meldet kein Einstellungsfenster, das Zahnrad war gesperrt. Es ist jetzt für
  OFFLINE-Geräte mit INDI-Treiber im Profil frei, damit sich der Anschluss ändern lässt.
- Auch ein schon zugeordneter Anschluss lässt sich über „Different device plugged in here?“ einem
  anderen Gerät geben; das Profil kann sich beim Kabel irren.
- Gleiche Adapter teilen sich einen by-id-Link; der Zwilling mit gleicher Beschreibung übernimmt
  jetzt den erkannten Chip.
- Ursache des gescheiterten Verbindens liegt in pins: `/tmp/indiFIFO` fehlte bei laufendem
  `indiserver` (NINA lief seit 2026-10-30), jedes `start <driver>` scheiterte mit „Could not find
  file“. Die Wiederherstellung von Ende Oktober greift nur bei abgestürztem Server; im aktuellen
  `upstream/unstable` (2026-12-08) ist der Fall nicht behandelt. Abhilfe bis dahin: pins neu
  starten.

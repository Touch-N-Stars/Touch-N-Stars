# INDI-Setup in der Geräteauswahl (Teil 1: Dialog und Geräteseite)

Status: implemented, pending review
Date: 2026-12-13

## Goal

Viele PINS-Nutzer wissen nicht, wann und wie sie ein Gerät über INDI einrichten. Künftig
geschieht das genau dort, wo sie das Gerät auswählen: Im Dropdown z. B. der Kamera stehen
die vorhandenen Geräte, darunter „Gerät über INDI einrichten…“. Dieser Eintrag öffnet einen
Dialog nur für diesen Gerätetyp. Wer dort einen Treiber wählt, bekommt das gefundene Gerät
angezeigt und verbindet es mit einem Tipp. Das bisherige Sammel-Modal „INDI-Setup“ mit allen
Gerätetypen entfällt.

Teil 2 ([indi-setup-wizard-simple.md](indi-setup-wizard-simple.md)) stellt Setup-Assistent
und Simple-Mode-Karte auf denselben Dialog um.

## Scope

- Runtime modes: PINS. INDI-Treiber gibt es nur dort; NINA/Windows bleibt unverändert.
- Surface: `selectDevices.vue` (Dropdown, wirkt an allen Orten, die es nutzen), ein neuer
  INDI-Dialog pro Gerätetyp, Geräteseite (`EquipmentPage.vue`, `selectIndi.vue` entfällt).
- Backends touched: keine neuen Endpunkte. Genutzt werden Advanced API (Profilwert
  `<Section>-IndiDriver`, `list-devices`/`rescan`, `connect`), Plugin `/api/indi/<typ>`
  (Treiberliste) und pinsdaemon `/packages/indi3rdparty` (über das vorhandene 3rd-party-Panel).

## Non-goals

- Kein Verbinden ohne ausdrücklichen Tipp auf „Verbinden“.
- Keine Änderung an den INDI-Verbindungseinstellungen hinter dem Zahnrad (Port, Baudrate …);
  der Dialog verweist nur dorthin.
- Inhalt der Modelltabellen von `MountDriverFinder` und `BrandDriverFinder` bleibt unverändert.
- Setup-Assistent und Simple-Mode-Karte behalten in diesem Teil ihre bisherigen Treiberblöcke
  (Teil 2).
- Kombi-Treiber, die mehrere Gerätetypen bedienen, werden nicht gesondert behandelt (siehe
  offene Fragen).
- NINA-Modus und Guider-Auswahl (PHD2, nativer Guider) bleiben unverändert.

## Acceptance criteria

1. **Gegliedertes Dropdown.** Given PINS und ein nicht verbundenes Gerät eines INDI-fähigen
   Typs (`indi: true` in `DEVICE_MAP`: Kamera, Leitkamera, Fokussierer, Filterrad, Montierung,
   Rotator, Switch, Wetter, Flat-Panel, Kuppel, Safety Monitor), when das Dropdown geöffnet
   wird, then ist es per `<optgroup>` gegliedert in „Geräte“ (alles außer `Category: 'INDI'`),
   „INDI“ (das aktuelle INDI-Gerät, falls vorhanden) und als letzten Eintrag „Gerät über INDI
   einrichten…“. Given NINA-Modus oder der Guider, then gibt es weder Gliederung noch Eintrag;
   die Liste sieht aus wie heute.

2. **Dialog öffnen, ohne etwas zu ändern.** When „Gerät über INDI einrichten…“ gewählt wird,
   then bleibt im Dropdown die bisherige Auswahl stehen, es wird kein Profilwert geschrieben,
   und ein Dialog mit dem Namen des Gerätetyps öffnet sich. Er zeigt:
   - als erste Zeile „Nur nötig, wenn dein Gerät oben nicht in der Liste steht.“,
   - die Herstellersuche als Abkürzung, wo es eine gibt (Kamera, Leitkamera, Fokussierer,
     Filterrad über `BrandDriverFinder`, Montierung über `MountDriverFinder`),
   - die INDI-Treiber nur dieses Typs als tippbare Liste mit Suchfeld (Suche über Label und
     Treibernamen, Groß-/Kleinschreibung egal), den aktuell gesetzten Treiber markiert,
   - den Eintrag „Kein INDI-Treiber“, der den Treiber dieses Typs wieder auf `None` setzt,
   - bei bereits gesetztem anderem Treiber den Hinweis, dass die Wahl das bisherige
     INDI-Gerät dieses Typs ersetzt.

3. **Treiber wählen, Gerät finden.** When ein Treiber angetippt wird, then läuft der
   Treiberwechsel samt Scan (`applyIndiDriver`) mit sichtbarem Fortschritt, die Liste ist
   währenddessen gesperrt. Danach zeigt der Dialog das gefundene Gerät und einen Primärknopf
   „Verbinden“. Spätestens einen Poll-Zyklus (2 s) später steht das Gerät auch im Dropdown
   dahinter als Auswahl.

4. **Verbinden aus dem Dialog.** When „Verbinden“ getippt wird, then verbindet die App über
   denselben Code wie der Kettenknopf in `selectDevices.vue` – Standortabfrage vor der
   Montierung, Umleitung des INDI-Handfilterrads, OFFLINE-Reload eingeschlossen. Dieser Code
   liegt dafür in einem gemeinsamen Composable; Kettenknopf und Dialog rufen beide nur dieses
   auf. Bei Erfolg schließt der Dialog und das Gerät steht als verbunden in der Liste. Bei
   Fehler bleibt der Dialog offen, zeigt die Meldung, bietet „Erneut verbinden“ und – wenn das
   Gerät Einstellungen hat (`HasSetupDialog` oder `configDeviceIds`) – „Geräteeinstellungen
   öffnen“ (derselbe Dialog wie das Zahnrad, z. B. für Port und Baudrate).

5. **Keine Sackgasse bei Fehlern.**
   - Kein Gerät gefunden oder nur ein OFFLINE-Eintrag: Klartext („Gerät eingeschaltet und
     angesteckt?“) und „Erneut suchen“, das den Treiber neu startet (`reloadIndiDriver`) und
     danach erneut auswertet.
   - Mehrere Geräte gefunden: Der Dialog listet sie, der Nutzer wählt eines; erst dann
     erscheint „Verbinden“.
   - Treiberliste nicht ladbar: Meldung mit „Erneut laden“.
   - Treiber nicht in der Liste: „Nicht dabei?“ öffnet das vorhandene
     `Indi3rdpartyInstallPanel`; ohne Internet (pinsdaemon antwortet 502) erscheint ein
     Klartext-Hinweis statt „keine Treiber“.

6. **Haupt- und Leitkamera mit demselben Treiber.** Given die Hauptkamera nutzt einen
   INDI-Treiber, der zwei Kameras meldet (z. B. zwei ZWO-Kameras an `indi_asi_ccd`), when für
   die Leitkamera derselbe Treiber gewählt wird, then wird ihr nie automatisch das Gerät der
   Hauptkamera zugewiesen: Ist genau ein anderes Gerät da, wird dieses vorgeschlagen, sonst
   wählt der Nutzer. Umgekehrt gilt dasselbe.

7. **Geräteseite ohne Sammel-Modal.** Der Knopf „INDI-Setup“ auf der Geräteseite und
   `selectIndi.vue` sind entfernt. Jeder Gerätetyp, den das Modal bot, ist über sein Dropdown
   erreichbar. Die Leitkamera wird dort angeboten, wo heute ihre Geräteauswahl erscheint.

8. **Testbar und auf allen Plattformen gleich.**
   - Als Util mit Unit-Tests: Filtern/Sortieren/Suchen der Treiberliste (inkl. ausgeblendeter
     und umbenannter Treiber), Gliederung der Geräteliste für das Dropdown, Auswertung nach dem
     Scan (keins, eins, mehrere, nur OFFLINE, Gerät der anderen Kamera ausschließen).
   - Das Verbinden-Composable ist ohne Komponente testbar (Montierung fragt zuerst,
     Abbruch verbindet nicht).
   - Dialog und Dropdown bei 390 px und 1024 px ohne horizontalen Überlauf, Tippflächen 48 px,
     `tns-*`-Klassen, Overlay-Ebene aus der `zIndex`-Skala.
   - Neue Texte zunächst nur in `en.json`.
   - Gleiches Verhalten auf Android, iOS (nativer Select-Picker, `<optgroup>` sichtbar,
     Eintrag löst den Dialog aus) und im Browser.

## Dimensions considered

| Dimension        | Applies | Note                                                                                                           |
| ---------------- | ------- | -------------------------------------------------------------------------------------------------------------- |
| Runtime modes    | yes     | Nur PINS; Gliederung und Eintrag hängen an `store.isPINS` wie Zahnrad und vorhandene INDI-Auswahl              |
| Polling          | no      | Kein neuer Zustand; Verbindungsstatus kommt aus dem vorhandenen 2-s-Polling                                    |
| Mobile           | yes     | 390 px / 1024 px, `min-h-touch`, Suchfeld und Liste im Dialog scrollbar                                        |
| i18n             | yes     | Neue Texte erst in `en.json`, die 13 anderen Sprachen gesammelt vor dem Commit                                 |
| Equipment safety | yes     | Verbinden nur auf Tipp; Montierung fragt vorher den Standort ab; Treiberwechsel bei verbundenem Gerät gesperrt |
| Error paths      | yes     | Kein Gerät, OFFLINE, mehrere Geräte, Treiberliste/Install fehlgeschlagen, Verbinden fehlgeschlagen             |
| Native           | yes     | Kein Capacitor-API, aber nativer `<select>`-Picker auf iOS/Android muss Gruppen und Aktion korrekt zeigen      |
| Persistence      | yes     | Treiber und Gerät liegen im NINA-Profil, überstehen `clearAllStates()` und Instanzwechsel                      |
| Tests            | yes     | Utils und Verbinden-Composable mit Unit-Tests                                                                  |

## Verification (2026-12-13)

Gegen den lokalen PINS-Docker (Dev-Server, Headless-Chrome, 390 px), am Rotator, weil dort
kein Gerät im Profil war; danach wieder auf `No_Device`/`None` gesetzt:

- Dropdown in PINS: Gruppen „Devices“, „INDI“, „Setup“ mit „Set up device via INDI…“; der
  Guider hat keine Gruppen. Nach Wahl des Eintrags bleibt die bisherige Auswahl stehen.
- Dialog: 9 Rotator-Treiber, „simul“ findet die zwei Simulatoren, kein horizontaler Überlauf.
  `indi_simulator_rotator` → „Ready to connect: Rotator Simulator (INDI)“, Dropdown dahinter
  zieht nach → „Connect“ → Dialog zu, Rotator verbunden, keine Exceptions.
- „Choose another driver“ zeigt „No INDI driver“ als ersten Eintrag und den Ersetzen-Hinweis;
  „No INDI driver“ setzt Treiber `None` und die Auswahl auf `No_Device`.
- Nicht geprüft: echte Hardware, Android/iOS-Picker, Leitkamera mit zwei Kameras an einem
  Treiber (nur Unit-Tests), 3rd-party-Installation ohne Internet.

Befunde dabei:

- Serielle INDI-Treiber (z. B. `indi_falcon_rotator`) legen ihr Gerät auch ohne Hardware an.
  „Gefunden“ heißt daher nur „Treiber bereit“, der Text lautet „Ready to connect“; fehlt die
  Hardware, scheitert erst das Verbinden und der Dialog bietet die Geräteeinstellungen an.
- OFFLINE ist nicht INDI-spezifisch: PINS markiert auch ein Alpaca-Gerät, dessen Server fehlt,
  so. Zur INDI-Gruppe zählt ein OFFLINE-Eintrag nur mit „(INDI)“ im Namen (`isIndiDevice`).
- Nach „No INDI driver“ steht das alte INDI-Gerät noch ~3 s in der Liste, bis der nachgelagerte
  `rescan` der offenen Dropdowns zurück ist.
- Verbinden eines OFFLINE-Alpaca-Geräts startete einen gesetzten INDI-Treiber desselben Typs
  neu. Behoben: Nur INDI-Platzhalter starten ihren Treiber neu (auch in „Alle verbinden“),
  andere OFFLINE-Geräte (außer dem Guider) werden per `rescan` neu gesucht - `list-devices`
  allein meldet sie weiter OFFLINE. Am lokalen PINS geprüft: Alpaca-Fokussierer des
  Sky-Simulators OFFLINE, INDI-Fokussierer-Treiber gesetzt, Simulator gestartet → Kettenknopf
  ruft `rescan`, `list-devices`, `connect` und verbindet, ohne Profilschreibzugriff.

## Open questions

- Kombi-Treiber (z. B. eine Pegasus-Powerbox als Switch und Fokussierer): Das Profil hält einen
  Treiber pro Typ. Ob derselbe Treiber in zwei Typen gesetzt Probleme macht (doppelter Start),
  ist ungeklärt – vor dem Umsetzen am Pi prüfen, ggf. Hinweis im Dialog. Entscheidet: Johannes.
- Formulierung „Gerät über INDI einrichten…“ und der Erklärsatz: vor den Übersetzungen
  abstimmen.
- Leitkamera: Wo genau ihre Geräteauswahl auf der Geräteseite erscheint (nur mit nativem
  Guider wie heute im Modal, oder immer in PINS), beim Umsetzen anhand von `connectEquipment.vue`
  klären.
- Übersetzungen der 13 weiteren Sprachen: nach Freigabe in einem Batch.

# Was noch fehlt

Stand: 2026-12-26, 15:30. Übergabe zum Weitermachen. Einzelheiten zu jedem fertigen Umbau und womit er auf NINA und
PINS geprüft wurde: Tabelle „Changes and tests“ in [STATUS.md](STATUS.md).

## Wo wir stehen

- Die Bereiche 1 bis 12 und Phase 4 sind in Plugin und App fertig und mit Simulatoren auf NINA und auf dem Test-Pi geprüft.
- Mit dem neuen Weg braucht die App die ninaAPI nicht mehr. Fällt er aus, springt sie wieder ein, sofern sie da ist.
- **Bis App-Version 6.x ist der alte Weg Standard, ab Version 7 der neue**, auch in den Betas von 7 (`src/services/rig/connectionMode.js`). Vorher
  schaltet ihn nur der Entwicklerschalter `rigConnectionMode` ein (`compare` oder `v3`). Der Schalter hat immer Vorrang.
  Zu finden ist er unter Einstellungen → Updates, nachdem man im Fenster „Über“ siebenmal auf die Version getippt hat. Zehnmal
  Tippen versteckt ihn wieder und stellt den Standard her.
- Alles ist committet, nichts ist gepusht:

| Repository | Ordner          | Branch                         | Letzter Code-Commit |
| ---------- | --------------- | ------------------------------ | ------------------- |
| App        | `Touch-N-Stars` | `feature/one-contract-rebuild` | `1fcd2cfd9`         |
| Plugin     | `tns-plugin-v3` | `feat/v3-camera-prototype`     | `6cd8029`           |

- Die Testsysteme sind zurückgestellt: Plugin 1.6.4.0 und die Profile vom 25.12., keine Simulatoren mehr. **Zum Testen des neuen
  Wegs muss das neue Plugin erst wieder aufgespielt werden.**

## 1. Entscheidungen von Johannes

- [ ] **Neue Oberfläche:** Soll dafür der Ordner `Touch-N-Stars-ui` mit dem Branch `feature/new-ui` auf Basis von `develop` angelegt werden?
- [ ] **NINA 3.2:** Wie lange unterstützt die App sie noch? Vorschlag: einige Monate nach dem stabilen NINA 3.3.
- [ ] **Zugriffsschutz:** Der neue Weg bewegt die Montierung und startet Sequenzen, und jede Webseite im selben Netz könnte solche
      Befehle schicken. Das gilt für die alten Adressen genauso. Vorschlag: einen Schlüssel im Vertrag vorsehen und getrennt entscheiden,
      ob er Pflicht wird.
- [ ] **NINA fragen:** Schnittstellen für Meldungen und Fortschritt, für die geladene Sequenz und für das Ende eines Autofokus. Bis dahin
      gibt es Umwege (offene Fragen 4 bis 6 in [STATUS.md](STATUS.md)).
- [ ] **Offset-Messung ohne ninaAPI auf NINA prüfen:** Der Umbau ist in `feat/plugin-2.0` gemergt und startet den Autofokus über
      `AutofocusStarter`. Im PINS-Docker mit abgeschalteter ninaAPI und SkySimulator getestet, am 2026-12-27 auch auf dem Pi (Messung, Abbruch,
      Übernehmen); der Windows-Build kompiliert. Offen: Test unter NINA 3.3 (Windows).
- [ ] **Phase 6, alte Wege löschen:** erst nach einem ausdrücklichen Ja und erst nach den Nächten unter Punkt 3.

## 2. Mit Nico klären

Die vollständige Liste steht in [NICO.md](NICO.md). Am wichtigsten:

- [ ] **Sofort:** PINS stürzt ab, wenn man die App während der Handsteuerung schließt. Der Fehler steckt in der veröffentlichten Version.
- [ ] Ein gemeinsames Plugin statt zwei: Repository, Freigaben, Veröffentlichung.
- [ ] Night Summary auf PINS auf 3.3.0 oder neuer bringen.
- [ ] MLAstro RPA: das einzige Plugin, das im neuen Weg noch die ninaAPI braucht.

## 3. Prüfungen, die nur Menschen machen können

**Vor der ersten Beta von Version 7**, weil der neue Weg damit bei allen Testern gilt:

- [ ] **Mehrere echte Nächte im Vergleichsmodus**, auf NINA und auf PINS. Abweichungen stehen danach im Log der App.
- [ ] **Montierung an echter Hardware, vor jeder Beta:** Stopp während eines Schwenks, Sperre beim Parken, Verbindungsabbruch
      während eines Schwenks, Handsteuerung.
- [ ] **Echte Kamera, echter Fokussierer, echte Kuppel:** Aufnahme abbrechen, kühlen und aufwärmen, Autofokus, Dach schließen und stoppen.
- [ ] **Meridianflip mit Neuzentrieren.** Simuliert lief der Flip durch, aber ohne Neuzentrieren.
- [ ] **Handy (Android und iOS):** App 10 s, 2 min und 15 min im Hintergrund, WLAN 5 s und 2 min weg, App während einer laufenden
      Funktion schließen und wieder öffnen (S1 bis S3 und S6 in [TESTING.md](TESTING.md)).
- [ ] **NINA und PINS ganz ohne installierte ninaAPI.** Bisher waren nur alle Wege zu ihr im Testbrowser gesperrt.

## 4. Arbeit für den nächsten Durchgang

- [x] **Erledigt am 2026-12-27: den Entwicklerschalter in der App bedienbar machen**, zum Beispiel versteckt neben dem Entwickler-Updatekanal. Ohne ihn
      sind die Vergleichsnächte und die Handy-Prüfungen aus Punkt 3 nicht möglich. Vorher Johannes fragen, weil es die Oberfläche ändert.
- [ ] Eine Testversion von Plugin und App bauen und für die Nächte auf NINA und PINS aufspielen.
- [ ] Neue Texte in die 13 anderen Sprachen übersetzen: 37 Schlüssel, vorher fragen. Der CHANGELOG hat Einträge zu Montierung, Einfach-Modus und
      Livestack; die übrigen sichtbaren Änderungen aus Punkt 5 fehlen noch.
- [ ] Polling zur Rückfallebene erklären: `CLAUDE.md` und `HighLevelDesign.md` anpassen, sobald Phase 3 abgeschlossen ist.
- [ ] App-Branch vor dem Plugin-Branch zusammenführen: Die Plugin-Tests brauchen `docs/rebuild/fixtures` auf dem `develop` der App.
- [ ] Geänderte Release-Abläufe des Plugins einmal auf GitHub laufen lassen. Bisher nur von Hand ausgeführt.
- [ ] Nachricht und mögliche Pull Requests an Christian Palm (ninaAPI) vorbereiten; Johannes schickt sie selbst.
- [ ] Für Phase 6 vorgemerkt, ohne Aufrufer in der App: `getCaptureResult`, `getCaptureStatistics`, `getSequenceImageFilterd`,
      `imageHistoryAllFilterd`, `moveAxis`, `moveAxisStop`, `applicatioTabSwitch`, `fetchApplicatioTab`, `framingRotate`.
- [ ] Bekannte Kleinigkeit: Schaltet man den Entwicklerschalter im laufenden Betrieb von `v3` zurück, können Befehle an die ninaAPI bis zur
      nächsten Abfrage (etwa 2 s) scheitern, auch ein Stopp.
- [ ] Fehler ohne Bezug zum Umbau: [FEHLERLISTE.md](FEHLERLISTE.md), zuletzt Nr. 93.

## 5. Sichtbar geändert

Diese Änderungen gelten **schon jetzt, auch im alten Weg**:

- Lehnt das Backend einen Befehl ab, zeigt die App das an.
- Abbrechen beendet eine Aufnahmeschleife sofort.
- Ein gestoppter Schwenk gilt nicht mehr als gelungen.
- Am Ende der Nacht wird erst geparkt, wenn die Sequenz sicher steht.
- Ein Profil wird nicht umbenannt, wenn es nicht aktiviert werden konnte.
- Eine abgebrochene Berührung beendet das Steuern der Montierung.

Nur im neuen Weg:

- Ein zweiter Schwenk wird abgelehnt, statt den ersten zu ersetzen.
- Das Stoppen einer Sequenz wartet, bis sie wirklich steht.
- Der Stopp der Montierung beendet auch TPPA im Automatikmodus.
- Fehlgeschlagenes Kühlen, Aufwärmen und Speichern wird gemeldet.
- TPPA nennt den Grund eines Fehlers und zeigt das letzte Ergebnis auch nach dem Wiederöffnen.
- Ein gewähltes Ziel erscheint nicht mehr im Framing-Assistenten von NINA.

## 6. Vorschläge für die Oberfläche

Bewusst nicht umgesetzt, weil der Umbau nichts am Aussehen ändern soll:

- Vor dem Abbrechen einer Aufnahme nachfragen, wenn sie zu einer laufenden Sequenz gehört.
- Melden, wenn das Dach nicht geschlossen hat, während die App zu war.
- Melden, wenn Parken, Home oder Sync der Kuppel scheitert. Das steht bisher nur im Log.
- Melden, wenn ein Profil nicht angelegt, kopiert oder gelöscht werden konnte.
- Den Stopp-Knopf der Montierung auch während des Verbindungsaufbaus erreichbar halten.
- Ablehnungen in `setRotatorBacklash.vue` und `setRotatorOvershoot.vue` anzeigen.

## Zum Weiterarbeiten

- Zuerst [GUIDELINES.md](GUIDELINES.md) und [STATUS.md](STATUS.md) lesen, dann diese Datei.
- Testwerkzeuge, das Test-Plugin (Stand `6cd8029`) und die Testprofile mit Simulatoren liegen auf dem Entwicklungsrechner in
  `~/nina-plugin-backup/umbau-werkzeuge-2026-12-26`. Die Pfade in den Skripten zeigen noch auf den alten Arbeitsordner und müssen angepasst
  werden. Simulatoren für Kamera, Fokussierer, Kuppel und PHD2 liegen im Plugin-Repository unter `tools/`.
- **Vor neuen Tests Plugin und Profile wieder sichern**, danach zurückstellen. Das Verbinden eines Simulators ändert das Profil.
- Aufräumen, wenn Johannes zustimmt: die Arbeitsordner `tns-plugin-v3-address`, `-image`, `-integrations`, `-mount` und `-rest`. Ihr Inhalt
  ist vollständig in `tns-plugin-v3` enthalten.
- In den Bildordnern von NINA und PINS liegen unter 2026-12-25 und 2026-12-26 noch Aufnahmen aus den Tests.

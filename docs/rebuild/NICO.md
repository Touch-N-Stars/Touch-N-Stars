# Mit Nico zu klären

Punkte zum Umbau, die Johannes mit Nico (PINS, `nitr57`) abstimmen muss. Stand: 2026-12-25.
Erledigtes bitte abhaken und das Ergebnis dazuschreiben.

## Vor der ersten Veröffentlichung auf PINS

- [ ] **Night Summary auf 3.3.0 oder neuer bringen.** Sein Fork `nitr57/nina.plugin.nightsummary` steht bei 3.1.0.
      Das gemeinsame Plugin braucht die offizielle Schnittstelle, die es erst ab 3.3.0 (08.08.2026) gibt. Sonst bleibt
      die Night-Summary-Seite bei allen PINS-Nutzern auf „Lädt“ stehen. Aktuell ist 3.3.3.
      **Frage:** Kann er den Fork aktualisieren, und wann? Wenn nicht, bauen wir für PINS den alten Zugriff als
      Ersatz wieder ein.
- [ ] **Beide Pakete zusammen ausliefern.** Das Paket `pins-plugin-touch-n-stars` verlangt bisher keine
      Night-Summary-Version. **Frage:** Kann es zu einem älteren `pins-plugin-nightsummary` als unverträglich
      eingetragen werden (`Breaks: pins-plugin-nightsummary (<< 3.3.0)`)?
- [ ] **Ein Plugin statt zwei.** Der gemeinsame Stand baut auf seinem Branch `unstable` auf und enthält unseren
      `develop`. Aus demselben Code entstehen ein Paket für NINA 3.3 und eins für PINS. **Fragen:**
  - Ist er grundsätzlich einverstanden?
  - Welches Repository ist künftig das gemeinsame, und was passiert mit seinem Fork?
  - Wer darf Änderungen freigeben, und welche Branches gibt es?
  - Wer veröffentlicht wann, und welche Versionsnummer bekommt die erste gemeinsame Ausgabe? Sie muss höher als
    1.6.4.1 sein.
- [ ] **Bau der PINS-Pakete umstellen.** Sein Paketbau muss den Code dann aus dem gemeinsamen Repository holen.

## Jetzt schon wichtig, unabhängig vom Umbau

- [ ] **PINS kann abstürzen, wenn man die App während der Handsteuerung schließt** ([FEHLERLISTE.md](FEHLERLISTE.md) Nr. 81).
      Am Test-Pi passiert: Der ganze PINS-Prozess endet, auch eine laufende Sequenz. Die Behebung ist eine Zeile in
      `MountControlSocket.cs`: `await SendAsync(context, …)` statt `await context.WebSocket.SendAsync(…)`. Im gemeinsamen Plugin
      ist sie drin (`8a685d3`). **Frage:** Übernimmt er sie gleich in die jetzige PINS-Version?
- [ ] **Der Dashboard-Schlüssel von Night Summary geht im Klartext heraus.** In der Fassung auf PINS fehlt
      `DashboardApiKey` in `SecretSettingsFields` (`NightSummaryController.cs`). Im gemeinsamen Plugin ist das behoben.
      **Frage:** Will er es in der jetzigen PINS-Version vorab beheben?
- [ ] **Auch Ground Station gibt Zugangsschlüssel im Klartext heraus**: Telegram, Slack, Pushover und IFTTT
      (`GroundStationController.cs`). Die Passwörter für E-Mail und MQTT lässt er schon aus. Das ist noch nirgends
      behoben, auch nicht im gemeinsamen Plugin. **Frage:** Behebt er es, oder machen wir das?
- [ ] **Eine beschädigte Sequenzdatei löscht die globalen Variablen** der Sequenz, die geladen bleibt. Am Test-Pi
      nachgestellt, im gemeinsamen Plugin behoben. Gleiche Frage.
- [ ] **Falsches Binning auf PINS.** Nach einem Wechsel auf 2x2 zeigt PINS 1x2 und nimmt auch so auf. Am Test-Pi mit
      dem INDI-„CCD Simulator“ bei 12 von 12 Wechseln, mit echter Kamera nicht geprüft
      ([FEHLERLISTE.md](FEHLERLISTE.md) Nr. 25). **Frage:** Kann er es mit einer echten Kamera nachstellen?
- [ ] **Ein Dialog kann auf PINS in der App unsichtbar bleiben, die Sequenz wartet dann still.** Folgt auf einen
      beantworteten Dialog sofort der nächste gleicher Art, löscht die verspätete Meldung „schließen“ den neuen mit. Am
      Test-Pi anfangs in 1 von 12 Läufen, bei einem späteren Test noch einmal ([FEHLERLISTE.md](FEHLERLISTE.md) Nr. 58, kleinere Dialogfehler Nr. 47 bis
      49). **Frage:** Behebt er es in PINS? Der neue Weg ist nicht betroffen, der alte bleibt aber noch lange in Benutzung.
- [ ] **Zwei Fehler, die nur aus dem Quelltext bekannt sind.** Das Schließen der Kuppel kann als gelungen gemeldet werden,
      obwohl das Dach offen steht (Nr. 64, betrifft auch NINA). Ein Sendefehler zum INDI-Server geht unter, sodass ein
      Stoppbefehl verloren gehen kann (Nr. 65). **Frage:** Sieht er das auch so, und behebt er es in PINS?

## Kurze Rückfragen

- [ ] **PHD2-Kamera und -Montierung.** Er hat die Adressen `/phd2/camera/list`, `/phd2/camera/selected` und
      `/phd2/mount/selected` im Februar 2026 entfernt (`e49c934`), die App fragt sie auf PINS aber noch ab. **Frage:** Gibt
      es einen Ersatz, oder nehmen wir die Abfragen aus der App?
- [ ] **Umgang mit seinem Fork der ninaAPI.** Die App soll die ninaAPI am Ende nicht mehr brauchen. **Frage:** Nutzt auf
      PINS noch etwas anderes die ninaAPI, sodass das Paket bleiben muss?
- [ ] **MLAstro RPA braucht als einziges Plugin noch die ninaAPI.** Die App steuert es über `/v2/api/mlastro/…`, das nur sein
      Fork der ninaAPI hat. Alles andere läuft im neuen Weg ohne ninaAPI. **Frage:** Kann das MLAstro-Plugin eine eigene kleine
      Schnittstelle anbieten, oder sollen wir die Befehle in unser Plugin holen, wie bei TPPA und Livestack?

## Schon entschieden, nur zur Info an Nico

- Mindestversion ist 3.3.0.1073. Sein Paket verlangt das heute schon.
- Beim Zurücksetzen eines Sequenz-Schritts gilt sein Verhalten: Nur der eine Schritt wird zurückgesetzt.

## Ältere offene Punkte

Aus früheren Notizen. Vor dem Gespräch prüfen, ob sie inzwischen erledigt sind.

- [ ] **Flat-Darks mit falschem Filter** (Juli 2026): Im Mehrfach-Modus bekommen alle Flat-Darks den Filter des letzten
      Flats. Die Behebung gehört in seinen Fork der ninaAPI (`Flat.cs`, Route `/flats/trained-dark-flat`). Die Beschreibung
      hat er seit dem 16.07.2026.
- [ ] **INDI-Geräte bleiben nach dem Start OFFLINE** (14.12.2026): Das System löscht `/tmp/indiFIFO` 15 Minuten nach dem
      Start, weil der Pi mit alter Uhrzeit hochfährt. Vorschlag: eine Ausnahme `x /tmp/indiFIFO` in `tmpfiles.d`.

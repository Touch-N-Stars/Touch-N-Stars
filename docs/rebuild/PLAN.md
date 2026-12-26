# Umbauplan: ein Vertrag für die App, ninaAPI ablösen

Stand 2026-12-25. Zahlen aus dem lokalen Code gemessen, vor jeder Phase neu prüfen.

Verbindliche Regeln: [GUIDELINES.md](GUIDELINES.md). Fortschritt, Entscheidungen und offene Fragen: [STATUS.md](STATUS.md).

## 1. Ziel

- Die App spricht für alles rund um NINA/PINS nur noch mit dem TNS-Plugin: eine HTTP-Adresse, ein Event-Socket, dazu ein eigener Socket für die Handsteuerung der Montierung.
- Die ninaAPI ist am Ende keine Voraussetzung mehr. Wer sie für andere Programme nutzt, kann sie weiter installiert haben.
- Der PINS-Daemon (Port 8000) bleibt getrennt, weil er auch ohne laufendes NINA erreichbar sein muss.
- NINA und PINS liefern denselben Vertrag. Unterschiede meldet das Plugin als Fähigkeit.
- **Der neue Vertrag läuft nur ab NINA 3.3 (.NET 10) und auf PINS** (Entscheidung 2026-12-25). Für NINA 3.2 und älter bleibt der bisherige Plugin-Stand, er bekommt nur noch wichtige Fehlerkorrekturen.

**Auch die einzelnen Plugins gehören dazu** (Entscheidung 2026-12-25): Night Summary, Hocus Focus, TPPA, Livestack, Telescopius, 10micron, Lucky Capture usw. Die App erreicht sie am Ende nur über das Touch'N'Stars-Plugin. Für Plugins fremder Entwickler gilt [THIRD-PARTY.md](THIRD-PARTY.md).

**Nicht Teil des Umbaus:** Sequence V1, UI-Umbauten und Plugins mit eigener API (Entscheidung 2026-12-26): Perihelion (Port 1899), PlateSolvePlus, AAPA, MCP-Chat, Target Scheduler, Allsky. Die App spricht weiter direkt mit ihnen.

## 2. Ausgangslage

| Thema               | Befund                                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------------------- |
| ninaAPI in der App  | rund 120 Aufrufstellen, 107 verschiedene Pfade                                                             |
| ninaAPI selbst      | rund 12.100 Zeilen C# unter `WebService/V2`, Lizenz MPL 2.0                                                |
| Kanäle der App      | `/v2/socket`, `/v2/mount`, `/v2/tppa`, `/ws/internal-guider`, `/ws/mount-control`, 4 SignalR-Hubs auf 4782 |
| Core-Polling        | bis zu 15 Anfragen alle 2 s                                                                                |
| `isPINS` in der App | 347 Treffer                                                                                                |
| NINA-Plugin         | `net8.0-windows`, NuGet `NINA.Plugin` 3.1.2, Branch `develop`                                              |
| PINS-Plugin         | `net10.0` gegen PINS-Quellcode, eigener Branch-Strang, rund 40 zusätzliche Dateien, rund 25 abweichende    |
| NINA 3.3            | `net10.0-windows`, bisher nur Nightly-Pakete auf NuGet gefunden (zuletzt 3.3.0.1075, geprüft 2026-12-25)   |
| PINS                | `net10.0`, Basis ebenfalls 3.3 (lokal 3.3.0.1066)                                                          |

Was uns hilft:

- NINA 3.3 und PINS haben fast dieselben Schnittstellen: Von den Geräte-Mediatoren weichen nur Kamera, Fokussierer und Rotator um wenige Zeilen ab (Stand der lokalen Quellen).
- NINA verteilt den Gerätestatus im Prozess: Mediatoren rufen `UpdateDeviceInfo` bei registrierten Abnehmern auf. Die ninaAPI nutzt das selbst. Das Plugin kann es genauso.
- `InternalGuiderSocket` (PINS) hat schon begrenzte Warteschlangen pro Client. Das ist die Vorlage für den Event-Kanal.
- `MountControlSocket` (PINS) hat schon einen Totmann-Stopp nach 1,8 s.
- `DialogBroadcaster.Instance` und `MyMessageBoxBroadcaster.Instance` sind in PINS statisch erreichbar.
- Die PINS-Projektdatei kennt über `UsePinsSource` bereits beide Bezugswege (NuGet oder Quellcode).

## 3. Der Vertrag (`/api/v3`)

Steht nur in [CONTRACT.md](CONTRACT.md), damit es keine zweite Fassung gibt.

## 4. Zielstruktur

**Plugin**, ein Branch, ein Projekt, zwei Ziele (`net10.0-windows` für NINA 3.3, `net10.0` für PINS):

```
Server/V3/Core/        Stand, Event-Verteiler, Aufträge   (plattformfrei, getestet)
Server/V3/Domains/     Camera, Mount, Focuser, …
Server/V3/Platform/    Nina/ und Pins/, je Ziel eingebunden
Server/V3/Legacy/      Durchreiche zur ninaAPI (verschwindet in Phase 6)
```

**App:**

```
src/services/rig/rigClient.js      Verbinden, Wiederverbinden, Aufwecken, Rig-Wechsel
src/services/rig/liveState.js      Stand und Ereignisse in die Stores schreiben
src/services/rig/commands/*.js     Befehle je Bereich
src/services/rig/legacy/*.js       Adapter für heutige Kanäle (verschwinden in Phase 6)
```

## 5. Phasen

Jede Phase ist für sich auslieferbar. Zwischen den Phasen kann der Umbau liegen bleiben.

### Phase 0: Prototyp mit der Kamera

`/info`, `/state` und `/ws/events` nur für die Kamera, gebaut für NINA und PINS aus demselben Quellcode. Dazu eine kleine Testseite, kein Umbau der App.

**Weiter nur, wenn:**

- beide Ziele aus einem Projekt bauen und in NINA 3.3 sowie auf dem Test-Pi laden,
- Temperatur und Belichtungsstatus eine Stunde lang mit `/v2/api/equipment/camera/info` übereinstimmen,
- WLAN-Abbruch und Neustart von NINA ohne falschen Stand überstanden werden.

Scheitert der gemeinsame Build, wird der Kern eine eigene Bibliothek ohne NINA-Abhängigkeit, und die Adapter bleiben in zwei Projekten.

### Phase 1: Plugin-Stände zusammenführen

1. Den bisherigen NINA-Stand als Wartungs-Branch für NINA 3.2 abzweigen. Das neue Projekt baut `net10.0-windows` und `net10.0`, `MinimumApplicationVersion` steigt auf 3.3.
2. Abweichende Dateien einzeln abgleichen. Zuerst `SequenceController`: Im PINS-Stand den Schutz gegen den Stack Overflow prüfen und, falls er fehlt, übernehmen.
3. Reine PINS-Dateien nur in das PINS-Ziel einbinden.
4. CI baut und testet bei jedem PR beide Ziele. Heute gibt es nur Release-Workflows.

**Fertig, wenn** beide Plugins (NINA 3.3 und PINS) aus einem Branch kommen und sich die bisherigen Endpunkte unverändert verhalten.

Der Rück-Merge nach PINS war bisher bewusst zurückgestellt. Diese Phase hebt das auf und braucht deshalb die Freigabe des Maintainers und die Abstimmung mit nitr57.

### Phase 2: Verbindungsschicht in der App

Kann parallel zu Phase 1 laufen, braucht keine Plugin-Änderung.

1. `rigClient` übernimmt den Verbindungsaufbau aus `fetchAllInfos`.
2. Heutige Sockets, SignalR-Hubs und Polling werden Adapter, die dieselben Themen und Ereignisse liefern.
3. Stores und Komponenten abonnieren nur noch `rigClient`.
4. Lint-Regel: `new WebSocket`, SignalR und `getUrls()` nur noch in `services/`. Bestehende Plugin-Ausnahmen werden eingefroren.

**Fertig, wenn** das Verhalten unverändert ist und Rig-Wechsel, Aufwecken und WLAN-Abbruch Tests haben.

### Phase 3: Stand und Ereignisse

1. Alle Geräte als Themen, direkt aus den Mediatoren, nicht über die ninaAPI. Die Guide-Kamera nur als Fähigkeit in PINS.
2. Danach Dialoge, Meldungen und Fortschritt, dann Guiding, Sequenz, Autofokus, TPPA, Livestack und Flats.
3. Die App nutzt v3, wenn `/info` antwortet, sonst die Adapter aus Phase 2.
4. **Vergleichsmodus:** In Testversionen laufen alter und neuer Weg parallel. Abweichungen landen im Log, die Anzeige nutzt den alten Weg.
5. Polling wird zur Rückfallebene. „Polling is mandatory“ in `CLAUDE.md` und die Beschreibung im HLD anpassen.

**Fertig, wenn** mehrere echte Nächte unter NINA und PINS ohne unerklärte Abweichung gelaufen sind.

### Phase 4: Eine Adresse

1. Das Plugin leitet `/api/nina/*` an `127.0.0.1:<apiPort>/v2/api/*` weiter, nur an dieses Ziel. Bilder werden gestreamt.
2. In der App zeigt `BASE_URL` auf die Durchreiche, sobald das Plugin sie meldet. Das ist eine zentrale Änderung in `core.js`; `apiPinsService.js` hat eine eigene Kopie und muss mit.
3. `/ws/mount` in beiden Zielen, mit Totmann-Stopp. `/v2/mount` entfällt.

**Fertig, wenn** die App unter NINA nur noch Port 5000 braucht, unter PINS zusätzlich 8000, und Bilder nicht messbar langsamer laden.

### Phase 5: ninaAPI Bereich für Bereich ersetzen

Pro Bereich ein PR im Plugin und einer in der App. Reihenfolge: vom Harmlosen zum Heiklen.

| Nr. | Bereich                      | ninaAPI-Zeilen | Hinweis                                                                                                                             |
| --- | ---------------------------- | -------------: | ----------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Wetter, Sicherheit, Schalter |            516 | klein, zum Einüben des Ablaufs                                                                                                      |
| 2   | Filterrad, Fokussierer       |            883 | erster Auftrag: Autofokus                                                                                                           |
| 3   | Rotator, Kuppel              |          1.108 |                                                                                                                                     |
| 4   | Verbinden, Geräteliste       |            336 | alle Geräte betroffen; Skill `equipment` beachten                                                                                   |
| 5   | Profil, Anwendung            |            847 | PINS hat schon `ProfileController`; Profil-Fallen beachten                                                                          |
| 6   | Kamera                       |            951 | Aufnahme, Kühlen und Wärmen als Aufträge                                                                                            |
| 7   | Bilder, Verlauf              |          1.016 | Tempo und Speicher auf dem Pi messen                                                                                                |
| 8   | Flat-Gerät, Flats            |          1.771 | `FlatDeviceController` deckt schon viel ab; Flat-Dark-Filter-Fehler gleich mit beheben                                              |
| 9   | Guider                       |            387 | PHD2 und nativer Guider sind schon im Plugin                                                                                        |
| 10  | Livestack, TPPA              |          1.304 | hängt an fremden NINA-Plugins; PINS hat eigene Controller                                                                           |
| 11  | Montierung, Framing          |          1.048 | heikel, siehe unten                                                                                                                 |
| 12  | Sequenz                      |            963 | V2-Editor ist schon im Plugin; fehlend sind v. a. Start, Stopp, Laden, Überspringen                                                 |
| 13  | Plugins über unseren Server  |              – | Night Summary, Hocus Focus, Telescopius, 10micron, Lucky Capture usw.: haben schon eigene Controller, nur auf den Vertrag umstellen |
| 14  | Plugins mit eigener API      |              – | **entfällt** (Entscheidung 2026-12-26): Perihelion, PlateSolvePlus, AAPA, MCP-Chat, Target Scheduler, Allsky bleiben, wie sie sind  |

**Ablauf je Bereich:**

1. Pfade, Antworten und Fehlerfälle der ninaAPI festhalten. Vorlage für Befehle, Prüfungen und Abläufe ist ihre V3, siehe [NINAAPI-V3.md](NINAAPI-V3.md).
2. Eigene Umsetzung mit Tests, Prüfung am NINA-Simulator.
3. App umstellen, Abfrage über die Fähigkeit, sonst alter Weg.
4. Prüfung unter NINA und auf dem Test-Pi, wo nötig an echter Hardware.

**Montierung zusätzlich:** Stopp, Park-Schutz und Verbindungsabbruch während einer Bewegung an echter Hardware prüfen, bevor es in eine Beta geht.

**Lizenz:** Übernommene ninaAPI-Dateien behalten ihren MPL-Kopf samt Urheber. MPL 2.0 und die GPLv3 des Plugins vertragen sich grundsätzlich, und in den Dateien fand sich kein gegenteiliger Vermerk. Den Autor trotzdem vorher ansprechen und im CHANGELOG nennen.

### Phase 6: Aufräumen

1. Voraussetzung: NINA 3.3 ist stabil erschienen und die App unterstützt NINA 3.2 nicht mehr. Dann die Mindestversion des Plugins anheben.
2. Entfernen: Durchreiche, alle Adapter, SignalR-Paket, Port-Ermittlung, Prüfung der ninaAPI-Version, `isPINS`-Abfragen, die nur NINA-Funktionen betreffen.
3. Setup, Verbindungshilfe und Plugin-Installation verlangen die ninaAPI nicht mehr.
4. HLD, `CLAUDE.md` und Skill `api-endpoint` neu schreiben.

**Fertig, wenn** die App auf einem NINA ohne installierte ninaAPI vollständig läuft.

## 6. Absicherung

- **Gemeinsame Beispieldaten:** JSON-Beispiele des Vertrags liegen einmal vor. Das Plugin prüft seine Ausgabe dagegen, der Fake-Server der App nutzt dieselben Dateien.
- **Verbindungstests:** verlorene Nummer, Plugin-Neustart, toter Socket, Rig-Wechsel mitten in einer Anfrage, App im Hintergrund.
- **Rückweg:** Bis Phase 6 gibt es einen Entwickler-Schalter „alter Weg“.
- **Messwerte vorher und nachher:** Anfragen pro Minute, Datenmenge, CPU-Last auf dem Pi, Zeit bis zur ersten Anzeige.

## 7. Größte Risiken

| Risiko                                                       | Gegenmaßnahme                                                                                |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| NINA 3.3 ist noch Nightly, Schnittstellen können sich ändern | feste Paketversion, bewusst anheben; öffentliche Auslieferung für NINA erst mit stabilem 3.3 |
| Nutzer bleiben lange auf NINA 3.2                            | alter Weg in der App bleibt bis Phase 6, Ende rechtzeitig ankündigen                         |
| App-Updates kommen per OTA, Plugins sind oft älter           | Umschalten über `/info` und Fähigkeiten, Adapter bis Phase 6                                 |
| NINA ändert interne Schnittstellen                           | nur `Platform/` greift darauf zu; die Pflege liegt künftig bei uns                           |
| Falscher Stand nach Verbindungsabbruch                       | `session`, `seq`, Neuladen, Vergleichsmodus                                                  |
| Plugin fällt aus, dann fehlt alles                           | ist heute schon so: Ohne TNS-Plugin verbindet die App nicht                                  |
| Doppelter Code über längere Zeit                             | Bereiche zügig abschließen, keine neuen Funktionen auf alten Wegen                           |

## 8. Offene Entscheidungen

Stehen in [STATUS.md](STATUS.md).

## 9. Erster Schritt

Phase 0, Branch im Plugin-Repo: Projekt für NINA 3.3 und PINS bauen, `Core` mit Stand und Event-Verteiler samt Tests, Thema `camera`, Testseite, Vergleich mit der ninaAPI.

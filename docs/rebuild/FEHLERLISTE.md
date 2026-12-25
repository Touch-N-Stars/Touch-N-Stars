# Fehlerliste: Funde, die nichts mit dem Umbau zu tun haben

Beim Umbau gefundene Fehler, die es schon vorher gab. Sie werden hier **nur gesammelt** und nicht
nebenbei behoben. Fehler, die erst durch den Umbau entstanden sind, gehören nicht hierher, sondern in
[STATUS.md](STATUS.md).

**Beleg:** _live_ = am laufenden System gesehen. _Quelltext_ = im Code gelesen, noch nicht nachgestellt.

## Touch'N'Stars-Plugin (veröffentlichte Version)

| Nr. | Fehler                                                                                                                                                                                                                                  | Schwere | Beleg     |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | --------- |
| 1   | **Flats ohne Filterwahl verstellen das Filterrad.** Unter NINA 3.3 fährt es auf Position 0, statt stehen zu bleiben. Im Test von 3 „Clear“ auf 0 „r“. Stelle: `FlatWizardService`, der Filter wird nur gesetzt, wenn einer gewählt ist. | hoch    | live      |
| 2   | **Herunterfahren und Neustart sind ungeschützte GET-Aufrufe** (`/api/system/shutdown`, `/api/system/restart`). Eine fremde Webseite, die im selben Netz geöffnet ist und die Adresse kennt oder errät, könnte den Rechner ausschalten.  | hoch    | Quelltext |
| 3   | Weitere GET-Aufrufe ändern etwas: `/flats/stop`, `/flats/confirm-cover`, `/filter-offset/stop`, `/filter-offset/discard`, `/sequence/load`.                                                                                             | mittel  | Quelltext |
| 4   | Ist PHD2 nur nicht verbunden, antworten zehn PHD2-Adressen mit Fehler 500 und schreiben jedes Mal eine ERROR-Zeile ins Log.                                                                                                             | niedrig | live      |
| 5   | Beim Beenden des Plugins gibt es nur eine gemeinsame Fehlerbehandlung. Scheitert ein früher Schritt, wird der Webserver nicht mehr sauber geschlossen.                                                                                  | niedrig | Quelltext |

## PINS-Fork des Plugins

| Nr. | Fehler                                                                                                                                                                                                                                                          | Schwere | Beleg                                                  |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------ |
| 6   | **Der Dashboard-Schlüssel von Night Summary wird im Klartext ausgeliefert.** `DashboardApiKey` fehlt in der Liste der geheimen Felder (`SecretSettingsFields`).                                                                                                 | hoch    | Quelltext; Feld live gesehen, Inhalt nicht angesehen   |
| 7   | Die Night-Summary-Liste bleibt mit neueren Night-Summary-Versionen leer, ohne Fehlermeldung.                                                                                                                                                                    | mittel  | live, aber unter NINA mit dem zusammengeführten Plugin |
| 8   | Das Skript `PostBuildLinux` kopiert `Microsoft.IO.RecyclableMemoryStream.dll` nicht mit. Betrifft nur Entwickler, die selbst bauen.                                                                                                                             | niedrig | Quelltext                                              |
| 24  | **Ground Station liefert Zugangsschlüssel im Klartext aus**: `AccessToken` (Telegram), `OAuthToken` (Slack), `AppKey` (Pushover) und `WebhookKey` (IFTTT). Die Passwörter für E-Mail und MQTT werden dagegen ausgelassen. Stelle: `GroundStationController.cs`. | hoch    | Felder live gesehen, Inhalt nicht angesehen            |

## ninaAPI v2 (heute in Benutzung)

| Nr. | Fehler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Schwere | Beleg                                                 |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------- |
| 9   | **Manuelles Schwenken: Ein schneller Richtungswechsel hält die Montierung an.** Bei Ost → West stoppt der verzögerte Halt der alten Richtung (2 s) die Achse, obwohl die neue Taste noch gedrückt ist. Danach läuft sie nicht wieder an.                                                                                                                                                                                                                                                                         | mittel  | Quelltext                                             |
| 10  | Der automatische Halt beim manuellen Schwenken richtet sich nach der Uhrzeit. Springt die Uhr, zum Beispiel durch einen Zeitabgleich, kommt er zu früh oder zu spät. Im PINS-Fork behoben.                                                                                                                                                                                                                                                                                                                       | mittel  | Quelltext                                             |
| 11  | „Zieltemperatur erreicht“ (`AtTargetTemp`) verlangt exakt gleiche Werte und ist bei echten Kameras daher meist falsch. Im PINS-Fork gilt ±1 °C.                                                                                                                                                                                                                                                                                                                                                                  | mittel  | Quelltext                                             |
| 12  | `HasBattery` der Kamera ist immer `false`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | niedrig | Quelltext                                             |
| 23  | **Wer das Aufwärmen startet, während die Kamera noch kühlt, bekommt manchmal eine Kamera, die kalt bleibt.** Die ninaAPI bricht das Kühlen ab und startet das Aufwärmen, ohne auf das Ende zu warten. Das abgebrochene Kühlen setzt das Ziel dann auf die aktuelle Temperatur zurück. NINA wartet bis zu 15 Minuten und schaltet den Kühler danach auf einmal ab (die Dauer aus dem Quelltext). Umgekehrt, vom Aufwärmen zum Kühlen, ist dasselbe zu erwarten. In NINA selbst sind die Knöpfe so lange gesperrt. | hoch    | live unter NINA 3.3 mit Simulator, 5 von 14 Versuchen |

## ninaAPI v3 von Christian (noch nicht veröffentlicht)

Vor einer Meldung an Christian erst nachstellen.

| Nr. | Fehler                                                                                                                            | Schwere | Beleg     |
| --- | --------------------------------------------------------------------------------------------------------------------------------- | ------- | --------- |
| 13  | **Während die Montierung schwenkt, ignoriert die Steuerung jede Nachricht, auch Stopp.**                                          | hoch    | Quelltext |
| 14  | `/mount/slew/stop` antwortet mit 409, wenn die Montierung sich nicht als schwenkend meldet.                                       | mittel  | Quelltext |
| 15  | Nach dem automatischen Halt bleibt die alte Geschwindigkeit gespeichert. Dieselbe Richtung bewegt die Montierung dann nicht mehr. | mittel  | Quelltext |
| 16  | Gescheiterte und abgebrochene Vorgänge enden als `Finished`. Außer bei Aufnahmen werden Vorgänge nie aufgeräumt.                  | mittel  | Quelltext |
| 17  | Flats ohne Filterwahl verstellen vermutlich auch hier das Filterrad (wie Nr. 1).                                                  | hoch    | Verdacht  |
| 18  | Ereignisse gehen nacheinander an die Clients. Ein langsamer Client bremst alle anderen.                                           | niedrig | Quelltext |

## NINA

| Nr. | Fehler                                                                                                                                                                                                                                                                                                      | Schwere | Beleg                                  |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | -------------------------------------- |
| 19  | Nach dem Abbruch einer Aufnahme meldet die Kamera bis zur nächsten Abfrage weiter „belichtet“ (`IsExposing`). PINS setzt den Wert sofort.                                                                                                                                                                   | niedrig | Quelltext                              |
| 22  | Lädt man eine beschädigte Sequenzdatei, bleibt die alte Sequenz geladen, verliert aber ihre globalen Variablen und Konstanten. Im PINS-Fork des Plugins am Pi nachgestellt; NINA macht es beim eigenen Laden im Quelltext genauso. Im neuen Plugin behoben, weil der Fehler dort für NINA neu gewesen wäre. | mittel  | live am Pi (Plugin), NINA im Quelltext |

## PINS selbst

| Nr. | Fehler                                                                                                                                                                                                                                                                                                                                  | Schwere                                       | Beleg                                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 25  | **Nach einem Wechsel des Binnings nimmt PINS mit verschiedenen Werten für X und Y auf.** Nach „2x2“ zeigt PINS dauerhaft 1x2. Bei der nächsten Aufnahme stand auch der Treiber auf 1x2, obwohl er vorher richtig auf 2x2 stand. Im Log stehen Aufnahmen mit „Binning: 1x2“. Vermutlich übernimmt PINS vom Treiber nur den neuen X-Wert. | hoch, falls auch echte Kameras betroffen sind | live am Pi (3.3.0.1073) mit dem INDI-Simulator „CCD Simulator“, 12 von 12 Wechseln; mit echter Kamera nicht geprüft |

## App

| Nr. | Fehler                                                                                                                                                                                                                                                                                                                                                                            | Schwere | Beleg                                                       |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------- |
| 20  | Auf PINS fragt die App die gewählte PHD2-Kamera und -Montierung über Adressen ab, die es im Plugin seit Februar 2026 nicht mehr gibt (`/phd2/camera/list`, `/phd2/camera/selected`, `/phd2/mount/selected`). Die Aufrufe laufen ins Leere (`PHD2Profil.vue`, `guiderStore.js`).                                                                                                   | niedrig | Adressen live geprüft (404), Aufruf im Quelltext            |
| 21  | **Der Wert einer Variable oder Konstante lässt sich im Sequenz-Editor nicht ändern und wird nicht angezeigt.** Die App erwartet `Expr.Definition` als Objekt, das Plugin liefert `Expr` als Text. Beim Speichern schickt sie „[object Object]“ und bekommt Fehler 400 (`ExpressionVariableItem.vue`, `ResetVariableItem.vue`). Die Adresse `Expr.Definition` würde funktionieren. | mittel  | Antworten des Plugins live unter NINA 3.3, App im Quelltext |

## Geprüft und kein Fehler

- **Schwenkgeschwindigkeit auf deutschem Windows.** Die ninaAPI liest die Zahl abhängig von der
  Spracheinstellung, aus „1.5“ würde auf Deutsch 15. NINA und PINS stellen das Zahlenformat beim Start
  aber fest ein (`App.xaml.cs` beziehungsweise `Program.cs`), deshalb tritt es nicht auf.

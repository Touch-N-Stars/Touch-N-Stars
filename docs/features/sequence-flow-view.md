# Flow-Ansicht für den Sequencer (Etappe 1: Anzeige)

Status: in progress
Date: 2026-12-07

## Goal

Nutzer sehen die geladene NINA-Sequenz als senkrechten Ablauf: welcher Schritt nach welchem
kommt, welcher gerade läuft und auf welche Schritte jeder Trigger und jede Bedingung wirkt.
Anlass: Der NINA-Sequencer gilt als zu kompliziert, vor allem weil Gültigkeitsbereich und
Wirkung von Triggern und Bedingungen nicht sichtbar sind. Der Flow kommt als dritte Ansicht
neben „Einfach“ und „Vollständig“ dazu und zeigt nur an. Ob er später den vollständigen
Editor ersetzt, wird nach dieser Etappe entschieden.

Prototyp (Handy und Tablet): https://claude.ai/artifact/NXj8rsPHYHSrKH1mcSotAt

## Scope

- Runtime modes: NINA und PINS, überall wo der Sequenz-Editor V2 verfügbar ist
  (`store.sequenceEditorAvailable`)
- Surface: Sequenzseite (`SequenceV2Page`), Ansicht-Schalter im Tab „Einstellungen“
  (`SequenceSettings`, `settingsStore.sequence.viewMode`)
- Backends touched: keine. Genutzt werden die Daten aus `sequenceV2Store` und das
  bestehende Status-Polling.

## Non-goals

- Kein Bearbeiten im Flow: keine Werte, kein Einfügen, Löschen oder Verschieben. Bearbeitet
  wird über den Link in den vollständigen Editor.
- Keine eigene Steuerung im Flow. Start, Stopp und Sperre bleiben die bestehende schwebende
  Leiste.
- Keine Uhrzeiten und keine Zeitschätzung (auch keine Nachtleiste): Eine falsche Schätzung
  würde mehr Beschwerden bringen als sie hilft.
- Keine neuen Endpoints.
- Die einfache und die vollständige Ansicht bleiben unverändert.

## Acceptance criteria

1. Ist eine Sequenz geladen, bietet der Ansicht-Schalter im Tab „Einstellungen“ Einfach, Flow
   und Vollständig. Die Wahl bleibt nach einem App-Neustart auf diesem Gerät erhalten. Über dem
   Flow führt ein Link „Im vollständigen Editor bearbeiten“ in den Editor, auch bei gesperrter
   Steuerung. Der Wechsel verändert die Sequenz nicht.
2. Der Flow zeigt Start, Ziele und Ende in Sequenzreihenfolge. Jede Anweisung ist ein Knoten auf
   einer senkrechten Linie, jeder Container ein Block mit Rahmen und Namen. Bedingungen eines
   Containers stehen als Zeile am Blockende, seine Trigger als Chips im Blockkopf mit einer
   Leiste entlang des Blockinhalts. Globale Trigger stehen als Chips oben mit einer Leiste über
   den ganzen Flow. Deaktivierte Items sind sichtbar abgeschwächt. Die Items eines parallelen
   Containers stehen nicht auf einer gemeinsamen Linie, sondern als eigene Spuren unter
   „Läuft gleichzeitig“: ab 640 px nebeneinander, darunter in getrennten Rahmen untereinander.
   Auch als Karte zeigt ein paralleler Container, dass er gleichzeitig läuft.
3. Unter 768 px Breite ist pro Ansicht eine Container-Ebene aufgeklappt. Tiefere Container
   erscheinen als Karte mit der Zahl ihrer Schritte, Trigger und Bedingungen. Ein Tipp öffnet
   den Container als eigene Ebene mit Brotkrumen-Navigation zurück. Geerbte Trigger der
   umgebenden Container sind dort als „geerbt“ markiert. Ab 768 px ist eine Ebene mehr
   aufgeklappt. Bei 360 px Breite entsteht kein horizontales Scrollen.
4. Läuft die Sequenz, zeigt der Flow innerhalb eines Poll-Zyklus (2 s) erledigte, laufende und
   kommende Schritte unterscheidbar an (`Status` aus `sequenceV2Store`). Belichtungs-Items zeigen
   erledigt/gesamt. Ein gerade auslösender Trigger ist an seinem Chip hervorgehoben. Liegt der
   laufende Schritt in einer nicht geöffneten Ebene, zeigt die Karte darüber den Laufzustand.
5. Ein Tipp auf Schritt, Trigger oder Bedingung zeigt Name, Kurzbeschreibung mit den wichtigen
   Werten, Status und Probleme so wie im vollständigen Editor (ohne dessen Bearbeiten), dazu
   einen Satz in Alltagssprache, was diese Art Element tut. Eine Liste der Rohwerte gibt es nicht. Auf dem Handy als Bottom Sheet
   (`Modal`-Baustein, kein eigenes `fixed inset-0`), ab 768 px als Seitenpanel. Bei Triggern und
   Bedingungen listet das Panel die Schritte ihres Gültigkeitsbereichs auf.
6. Unbekannte Item-Typen (etwa aus Plugins) erscheinen als normaler Knoten mit ihrem Namen, im
   Panel wie im vollständigen Editor, ohne Fehler.
7. Ohne geladene Sequenz und ohne Verbindung zeigt der Flow dieselben Zustände wie die anderen
   Ansichten.
8. Die Umwandlung Sequenzbaum → Ansichtsmodell (Ebenen, Karten, geerbte Trigger, Liste des
   Gültigkeitsbereichs, Laufzustand von Karten) liegt als reine Funktion in `src/utils/` und hat
   Unit-Tests.

## Dimensions considered

| Dimension        | Applies | Note                                                                                                                 |
| ---------------- | ------- | -------------------------------------------------------------------------------------------------------------------- |
| Runtime modes    | yes     | NINA und PINS nutzen denselben Store und dieselben Endpoints; kein Branch auf `store.isPINS`                         |
| Polling          | yes     | Nur Lesen aus dem bestehenden Polling von `sequenceV2Store`, kein neuer Poller, keine Socket-Events                  |
| Mobile           | yes     | Kriterium 3 (Ebenen, 360 px ohne Überlauf), 48 px Touch-Ziele für Knoten, Chips und Karten                           |
| i18n             | yes     | Alle Texte als Keys in `en.json`; die anderen 13 Locales in einem Batch vor dem Commit                               |
| Equipment safety | no      | Reine Anzeige, löst keine Befehle aus                                                                                |
| Error paths      | yes     | Kriterien 6 und 7; fehlende Felder im Item zeigen den Knoten ohne diese Angabe                                       |
| Native           | no      | Keine Capacitor-Besonderheiten erwartet; Android, iOS und Browser verhalten sich gleich                              |
| Persistence      | yes     | Ansichtswahl in `settingsStore` wie heute; Ebene und Auswahl im Flow dürfen beim Instanzwechsel zurückgesetzt werden |
| Tests            | yes     | Kriterium 8                                                                                                          |

## Open questions

- Uhrzeiten pro Schritt und eine Nachtleiste (Prototyp, Tablet) kommen erst, wenn die Schätzung
  verlässlich genug ist. Entscheidung: Nutzer (Projekt-Owner), nach Etappe 1.
- Etappe 2 (Werte bearbeiten im Detailpanel) und Etappe 3 (Struktur bearbeiten, „+“ zwischen
  Knoten) sind zusammen spezifiziert in [sequence-flow-edit.md](sequence-flow-edit.md).
- Ersetzt der Flow später den vollständigen Editor? Entscheidung nach Rückmeldungen zu Etappe 1.

## Stand (2026-12-07)

Branch `sequence-flow-view`, abgezweigt von `origin/develop`. Etappe 1 ist umgesetzt und
committet (`feat(sequence): add a read-only flow view of the sequence`).

Umgesetzt:

- Ansichtsmodell als reine Funktionen in `src/utils/sequenceFlow.js` mit Tests in
  `src/utils/__tests__/sequenceFlow.test.js` (Ebenen, Karten, geerbte Trigger,
  Gültigkeitsbereich, laufender Schritt, parallele Container).
- Komponenten unter `src/components/sequence/flow/`: `SequenceFlowView` (Brotkrumen, globale
  Trigger, Panel), `FlowBlock` (rekursiv, Spuren für parallele Container), `FlowRow` (Schritt
  oder Bedingung), `FlowTriggerChip`, `FlowDetails`, `flowContext.js`.
- Eingebunden über `viewMode: 'flow'` in `SequenceSettings.vue` und `SequenceCurrentView.vue`.
- Gemeinsame Bausteine: `ItemShell` blendet den Editor aus, wenn `sequenceReadOnly` per
  provide gesetzt ist; `Modal` hat die Option `sheet` (unten angedockt); Farbtokens
  `seq-trigger`, `seq-condition`, `seq-global` in `src/assets/tailwind.css`.
- Entscheidungen nach dem Kickoff: Das Detailpanel zeigt keine Rohwerte, sondern die
  Item-Komponente des vollständigen Editors (Name, Kurzbeschreibung, Status, Probleme).
  Parallele Container erscheinen als eigene Spuren statt auf einer gemeinsamen Linie.

Geprüft: lint, format:check, ratchet:check, test:run, build. `typecheck` bricht lokal mit
Speichermangel ab. `test:browser` nicht gelaufen (nur zum Release).

Offen:

- Branch noch nicht gepusht: `git push -u origin sequence-flow-view`.
- Übersetzungen der 24 neuen Keys (`components.sequence.flow.*`,
  `components.sequence.simple.mode.flow`) in die 13 anderen Locales; `viewModeHint` hat sich in
  `en.json` ebenfalls geändert.
- Test auf Gerät gegen NINA und PINS mit laufender Sequenz: Live-Status, auslösende Trigger,
  Karten mit laufendem Schritt, Bottom Sheet am Handy, Seitenpanel am Tablet.
- Fachliche Prüfung der Erklärtexte `components.sequence.flow.explain.*` (Wann prüft NINA
  Trigger und Bedingungen genau?).
- Review mit `tns-review` gegen die Kriterien oben.
- CHANGELOG-Eintrag und `Status: done`, wenn Etappe 1 abgeschlossen ist.

# Flow-Ansicht für den Sequencer (Etappe 2+3: Bearbeiten und Neu erstellen)

Status: in progress
Date: 2026-12-07

## Goal

Nutzer bearbeiten eine geladene Sequenz direkt im Flow und bauen dort auch eine neue Sequenz von
Grund auf, ohne in den vollständigen Editor zu wechseln. Dabei sehen sie weiterhin, wo ein Schritt
im Ablauf steht und worauf Trigger und Bedingungen wirken. Baut auf Etappe 1 auf
([sequence-flow-view.md](sequence-flow-view.md)).

## Scope

- Runtime modes: NINA und PINS, überall wo der Sequenz-Editor V2 verfügbar ist
  (`store.sequenceEditorAvailable`)
- Surface: Flow-Ansicht auf der Sequenzseite (`src/components/sequence/flow/`)
- Backends touched: keine neuen Endpoints. Genutzt werden die bestehenden Aktionen von
  `sequenceV2Store` (`setProperty`, `enable`, `remove`, `duplicate`, `move`, `addItem`,
  `addTrigger`, `addCondition`, `addDsoTarget`) sowie Leeren und Speichern aus der schwebenden
  Leiste (`controlSequence.vue`).

## Non-goals

- Kein Drag & Drop im Flow; verschoben wird über Knöpfe.
- Kein Rückgängig.
- Keine neuen Endpoints.
- Keine eigene Laden-/Speichern-Oberfläche im Flow; das bleibt die schwebende Leiste.
- Einfache Ansicht und vollständiger Editor bleiben unverändert.
- Keine Uhrzeiten und keine Zeitschätzung.

## Acceptance criteria

1. **Sperre:** Ist die Steuerung gesperrt (`sequenceControlsLocked`), zeigt der Flow keine „+“ und
   keine Bearbeitungsaktionen; das Panel zeigt nur an wie in Etappe 1. Bei einem laufenden Item
   (`Status: RUNNING`) sind Werte, Löschen und Verschieben gesperrt, Duplizieren geht – wie im
   vollständigen Editor.
2. **Werte:** Bei entsperrter Steuerung zeigt das Detailpanel den Editor derselben Item-Komponente
   wie der vollständige Editor; unbekannte Plugin-Typen den `GenericFieldsEditor`. Eine
   gespeicherte Änderung erscheint innerhalb eines Poll-Zyklus (2 s) in der Kurzbeschreibung des
   Knotens.
3. **An/Aus:** Das Panel bietet für Schritt, Trigger, Bedingung und Container einen Schalter. Ein
   deaktiviertes Element erscheint im Flow innerhalb eines Poll-Zyklus abgeschwächt.
4. **Löschen/Duplizieren:** Das Panel bietet Löschen und Duplizieren. Das Duplikat steht direkt
   hinter dem Original. Das Löschen eines Containers mit Inhalt fragt nach und nennt die Zahl
   seiner Schritte. Nach dem Löschen schließt das Panel.
5. **Verschieben:** Das Panel bietet „Nach oben“ und „Nach unten“; am Listenanfang bzw. -ende ist
   der jeweilige Knopf nicht verfügbar. „In Container verschieben…“ listet die möglichen
   Container, nur wenn `canMoveAcrossContainers` gilt. Trigger und Bedingungen verschieben sich nur
   innerhalb ihrer Liste. Danach bleibt das Element ausgewählt und sichtbar.
6. **Einfügen:** Der Flow zeigt „+“ nur am ausgewählten Element: über und unter einem
   ausgewählten Schritt oder Container, hinter einem ausgewählten Trigger, einer Bedingung oder
   einem globalen Trigger; ein ausgewählter Container bietet dazu „+ Trigger“ und „+ Bedingung“
   für seine eigenen Listen. Ohne Auswahl gibt es nur das „+“ leerer Listen (auch ohne globale
   Trigger) und „+ Target hinzufügen“ am Ende des Ziele-Bereichs. Ein „+“ öffnet die Typauswahl
   mit Suche und Kategorien wie beim `AddTypeButton`; das neue Element steht an der gewählten
   Stelle, und das Panel öffnet es zum Bearbeiten. Auf dem Handy bleibt das Element nach dem
   Schließen des Bottom Sheets ausgewählt, damit seine „+“ erreichbar sind.
7. **Neue Sequenz:** Nach „Sequenz leeren“ (bestehender Knopf) zeigt der Flow die Bereiche Start,
   Ziele und Ende leer, jeweils mit „+“. Eine Sequenz aus Ziel, Belichtung, Trigger und Bedingung
   lässt sich allein im Flow aufbauen, über die bestehende Speichern-Funktion speichern und zeigt
   nach erneutem Laden im Flow dieselbe Struktur.
8. **Fehler:** Lehnt NINA eine Aktion ab oder läuft sie in einen Timeout, erscheint ein Toast, und
   der Flow zeigt den Stand aus dem nächsten Poll statt eines angenommenen Ergebnisses. Solange
   eine Aktion läuft, ist ihr Knopf gesperrt (kein doppeltes Einfügen).
9. **Mobil:** Alle „+“ und Panelaktionen sind mindestens 48 px groß. Bei 360 px Breite entsteht
   auch mit den „+“ kein horizontales Scrollen. Im Bottom Sheet bleibt das bearbeitete Feld bei
   geöffneter Tastatur sichtbar, auf Android, iOS und im Browser.
10. **Tests:** Die Zuordnung jedes „+“ zu `targetId`/`insertAfter`, die Verfügbarkeit von
    „Nach oben“/„Nach unten“ und die möglichen Zielcontainer liegen als reine Funktionen in
    `src/utils/sequenceFlow.js` und haben Unit-Tests.

## Dimensions considered

| Dimension        | Applies | Note                                                                                                                                                                       |
| ---------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime modes    | yes     | NINA und PINS nutzen dieselben Store-Aktionen und Endpoints; kein Branch auf `store.isPINS`                                                                                |
| Polling          | yes     | Ergebnis jeder Aktion kommt aus dem bestehenden Polling von `sequenceV2Store`, kein neuer Poller                                                                           |
| Mobile           | yes     | Kriterium 9                                                                                                                                                                |
| i18n             | yes     | Neue Keys nur in `en.json`; die anderen 13 Locales in einem Batch vor dem Commit                                                                                           |
| Equipment safety | yes     | Bearbeiten bewegt keine Hardware; die laufende Sequenz schützen Sperre und Kriterium 1                                                                                     |
| Error paths      | yes     | Kriterium 8                                                                                                                                                                |
| Native           | yes     | Nur Tastatur im Bottom Sheet (Kriterium 9); sonst verhalten sich Android, iOS und Browser gleich                                                                           |
| Persistence      | no      | Das ausgewählte Element darf beim Instanzwechsel zurückgesetzt werden; die Sequenz liegt bei NINA. Ob das Detail-Sheet am Handy eingeklappt ist, bleibt im `settingsStore` |
| Tests            | yes     | Kriterium 10                                                                                                                                                               |

## Open questions

- Wie sieht eine geleerte Sequenz bei NINA und PINS aus – bleiben die Container für Start, Ziele
  und Ende erhalten? Vor der Umsetzung von Kriterium 7 am Gerät prüfen.
- Sollen Container im Flow umbenannt werden können? Entscheidung: Nutzer (Projekt-Owner).
- Mit 10 Kriterien liegt der Umfang über der Faustregel; wird es zu groß, trennt man zwischen
  Kriterium 5 und 6.

## Stand (2026-12-07)

Umgesetzt auf Branch `sequence-flow-view`, nicht committet.

- Reine Funktionen in `src/utils/sequenceFlow.js` (`locateEntity`, `flowKindOf`, `insertPoint`,
  `stepMoves`, `moveTargets`, `collectIds`, `findCreated`, `canReceiveItems`) mit
  Tests; Typsuche und -gruppierung als `src/utils/sequenceTypes.js`, auch von `AddTypeButton`
  genutzt.
- Neue Komponenten unter `src/components/sequence/flow/`: `FlowActions` (An/Aus, Hoch/Runter,
  In Container verschieben, Duplizieren, Löschen), `FlowInsertSlot`, `FlowTypePicker`.
- Der Container-Kopf ist antippbar (Art `container`). Einfügen geht kontextbezogen über die „+“
  am ausgewählten Element (Kriterium 6); ein erster Entwurf mit „+“ zwischen allen Knoten war zu
  unübersichtlich. Ein neues Ziel wird mit `addItem` und dem DSO-Container-Typ angelegt, nicht
  über `addDsoTarget`.
- `ItemShell` nimmt `sequenceReadOnly` jetzt auch als Ref und öffnet seinen Editor bei
  `sequenceEditorOpen` sofort. `addItem`/`addTrigger`/`addCondition`, `remove`, `duplicate`,
  `enable` und `move` in `sequenceV2Store` melden zurück, ob NINA die Änderung angenommen hat;
  Add-Fehler durch Exceptions zeigen jetzt ebenfalls einen Toast.

- Am Handy lässt sich das Detail-Sheet mit einem Pfeil nach unten auf seine Titelleiste
  einklappen (`FlowSheetBar`, über der schwebenden Steuerleiste); der Zustand bleibt in
  `settingsStore.sequence.flowSheetCollapsed`. Eingeklappt bleibt der Flow für Antippen und „+“
  frei.
- Nach einem Einfügen oder Verschieben scrollt der Flow das Element in den sichtbaren Bereich.

Geprüft: lint, format:check, ratchet:check, test:run, build, i18n:check (Übersetzungen für
Etappe 1 und 2+3 in allen 13 Locales). `test:browser` nicht gelaufen.

Offen: Test am Gerät gegen NINA und PINS (vor allem Kriterium 7 nach „Sequenz leeren“ und die
Tastatur im Bottom Sheet auf iOS/Android), Review mit `tns-review`.

# INDI-Setup in der Geräteauswahl (Teil 2: Assistent und Simple Mode)

Status: proposed
Date: 2026-12-13

## Goal

Setup-Assistent und Simple-Mode-Karte nutzen denselben INDI-Dialog wie die Geräteseite aus
Teil 1 ([indi-setup-in-device-select.md](indi-setup-in-device-select.md)). Statt mehrerer
Treiberblöcke unter jeder Geräteauswahl gibt es einen Weg: den Dropdown-Eintrag und – wenn
ein Gerät fehlt oder nicht verbindet – einen sichtbaren Knopf, der denselben Dialog öffnet.
So lernen Einsteiger genau einen Ablauf, egal wo sie anfangen.

Voraussetzung: Teil 1 ist umgesetzt und am Pi getestet.

## Scope

- Runtime modes: PINS. NINA/Windows bleibt unverändert.
- Surface: `selectDevices.vue` (sichtbarer Knopf, wirkt an allen Orten), Geräteschritte des
  Setup-Assistenten (`src/components/setupWizard/steps/`), `SimpleRigCard.vue`.
- Backends touched: keine neuen; dieselben wie Teil 1.

## Non-goals

- Keine neuen Assistentenschritte und keine geänderte Reihenfolge.
- Keine Änderung am INDI-Dialog selbst über das hinaus, was Assistent und Simple Mode für
  Ebene und Rückmeldung brauchen.
- Kein automatisches Verbinden; „Alle verbinden“ in der Simple-Mode-Karte bleibt wie es ist.
- NINA-Modus unverändert.

## Acceptance criteria

1. **Sichtbarer Knopf bei fehlendem Gerät.** Given PINS und ein INDI-fähiger Gerätetyp, when
   die Geräteliste kein Gerät enthält (leer oder nur „None“) oder der letzte
   Verbindungsversuch dieses Geräts fehlgeschlagen ist, then steht unter dem Dropdown ein Knopf
   „Gerät über INDI einrichten“, der den Dialog aus Teil 1 öffnet. Nach erfolgreichem Verbinden
   verschwindet er. Das gilt an allen Orten, die `selectDevices.vue` nutzen, auch auf der
   Geräteseite.

2. **Assistent ohne eigene Treiberblöcke.** In den Geräteschritten des Assistenten (Kamera,
   Leitkamera/Guider, Montierung, Fokussierer, Filterrad, Flat-Panel) sind `BrandDriverFinder`,
   `IndiDriverSelect`, `Indi3rdpartyInstallPanel`, `MountDriverFinder` und die
   „Nicht aufgeführt?“-Aufklapper unter der Geräteauswahl entfernt. Erreichbar ist alles über
   den Dropdown-Eintrag und den Knopf aus 1.

3. **Assistent erkennt das Ergebnis.** When im Assistenten über den Dialog verbunden wird,
   then verhält sich der Schritt wie nach dem Kettenknopf: Das Gerät gilt als verbunden,
   „Weiter“ ist freigegeben, und schrittspezifische Folgen laufen wie bisher (z. B. Sensordaten
   der Kamera übernehmen, Filterrad-Slots).

4. **Dialog über dem Assistenten.** Aus dem Assistenten geöffnet liegen der INDI-Dialog und
   alles, was er öffnet (Geräteeinstellungen, Standortabfrage der Montierung, 3rd-party-Panel),
   sichtbar über dem Assistenten und sind bedienbar; Ebenen aus der `zIndex`-Skala.

5. **Simple-Mode-Karte.** Die Knöpfe „Treiber finden“ der Simple-Mode-Karte (Montierung fehlt
   oder verbindet nicht; andere Geräte nach fehlgeschlagenem Verbinden) öffnen den Dialog aus
   Teil 1 für den jeweiligen Typ. Nach „Verbinden“ im Dialog steht das Gerät in der Karte als
   verbunden und der zugehörige Hinweis verschwindet innerhalb eines Poll-Zyklus (2 s).

6. **Aufgeräumt.** Komponenten, die danach keinen Verwender mehr haben (voraussichtlich
   `IndiDriverSelect.vue`, `DriverFinderToggle.vue`), sind gelöscht, ihre `en.json`-Schlüssel
   ebenso, sofern nichts anderes sie nutzt. `npm run ratchet:check` und `npm run i18n:check`
   (bis auf die erwarteten fehlenden Übersetzungen) laufen durch.

7. **Plattformen und Darstellung.** Assistent und Simple-Mode-Karte bei 390 px und 1024 px ohne
   horizontalen Überlauf, Tippflächen 48 px, neue Texte zunächst nur in `en.json`. Gleiches
   Verhalten auf Android, iOS und im Browser. `npm run test:browser` vor dem Release grün.

## Dimensions considered

| Dimension        | Applies | Note                                                                                                               |
| ---------------- | ------- | ------------------------------------------------------------------------------------------------------------------ |
| Runtime modes    | yes     | Nur PINS, wie Teil 1                                                                                               |
| Polling          | no      | Status aus dem vorhandenen 2-s-Polling; „letzter Verbindungsversuch fehlgeschlagen“ ist lokaler Komponentenzustand |
| Mobile           | yes     | Assistent auf Phone und Tablet; Dialog über dem Assistenten                                                        |
| i18n             | yes     | Neue Texte erst in `en.json`; verwaiste Schlüssel entfernen                                                        |
| Equipment safety | yes     | Verbinden nur auf Tipp, wie Teil 1                                                                                 |
| Error paths      | yes     | Über den Dialog aus Teil 1 abgedeckt; hier nur: Knopf erscheint nach fehlgeschlagenem Verbinden                    |
| Native           | no      | Keine Capacitor-API                                                                                                |
| Persistence      | yes     | Profil wie Teil 1; ob der Knopf nach Neustart wieder erscheint, hängt nur an der Geräteliste                       |
| Tests            | yes     | Logik liegt in den Utils und dem Composable aus Teil 1; Assistent über `test:browser`                              |

## Open questions

- Simple Mode: Soll der Knopf „Treiber finden“ für die Montierung weiterhin schon erscheinen,
  wenn keine Montierung im Profil ist (heute so), oder nur nach fehlgeschlagenem Verbinden?
  Vorschlag: wie heute. Entscheidet: Johannes.
- Ob `MountDriverFinder` außerhalb des Dialogs noch gebraucht wird, zeigt sich erst nach
  Teil 1; ggf. Teil dieses Aufräumens.
- Übersetzungen der 13 weiteren Sprachen: nach Freigabe in einem Batch.

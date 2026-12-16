# Einfach-Modus: grob von Hand fokussieren

Status: in progress
Date: 2026-12-16

## Goal

Stimmt der Fokus zu Beginn der Nacht nicht, findet der Autofokus keine Sterne. Der Nutzer soll den
Motorfokussierer dann auf der Startseite des Einfach-Modus grob einstellen können und dabei das
Bild sehen, ohne auf die Fokus-Seite zu wechseln. Danach übernimmt der Autofokus.

## Scope

- Runtime modes: PINS (den Einfach-Modus gibt es nur dort)
- Surface: Fokus-Schritt auf `/start`
- Backends touched: keine Änderung; genutzt werden `focuser/info`, `focuser/move`,
  `focuser/stop-move` und `camera/abort-exposure` der Advanced API

## Non-goals

- Fokus-Seite, Kamera-Seite und Einrichtungsassistent ändern sich nicht.
- Das Fokussieren von Hand ohne Motorfokussierer ändert sich nicht.
- Keine wählbare Schrittweite und kein Feld für eine Zielposition.

## Acceptance criteria

1. Given Motorfokussierer und Kamera sind verbunden, when im Fokus-Schritt „Fokus mit Pfeilen
   einstellen“ getippt wird, then laufen fortlaufende Testbilder, und Position und vier Knöpfe
   (grob und fein, rein und raus) sind zu sehen. Die Schrittweiten sind die der Fokus-Seite: das
   Fünffache und die Hälfte der Autofokus-Schrittweite.
2. Given ein Handy hochkant oder quer, then sind Bild und alle Knöpfe gleichzeitig zu sehen.
3. Given der Fokussierer fährt, then startet keine Belichtung. Die nächste beginnt erst, wenn er
   steht, auch wenn er das Getriebespiel in mehreren Etappen ausgleicht.
4. Given eine Belichtung läuft, when ein Fahrknopf getippt wird, then wird sie abgebrochen und nicht
   angezeigt, der Fokussierer fährt los, und danach geht es mit einem neuen Bild weiter.
   Lehnt die Kamera den Abbruch ab oder fällt die Verbindung vor dem Fahrbefehl aus, bleibt
   der Motor stehen. Bis zum neuen Testbild bleibt die alte Aufnahme mit ihrem Zoom stehen, und ein
   Hinweis auf dem Bild sagt, worauf gewartet wird. Auch bei einer Pause bleibt das ältere Bild
   gekennzeichnet. Bild und Statusleiste zeigen den HFR erst mit den neuen Messwerten an.
5. Given der Fokussierer fährt, then sind die vier Knöpfe gesperrt, und „Stopp“ hält ihn an.
6. When „Autofokus starten“ getippt wird, then enden die Testbilder und der Autofokus startet von der
   aktuellen Position. Ist er noch nicht eingerichtet, steht dort „Autofokus einrichten“. Grobes
   Fokussieren hakt den Schritt nicht ab. Lehnt die Kamera den Abbruch ab, bleibt die manuelle
   Steuerung für einen zweiten Versuch geöffnet.
7. Given ein Autofokus oder der Plan läuft, then ist die Steuerung nicht zu sehen.
8. Given PINS lehnt die Fahrt ab, die Verbindung bricht ab oder der Fokussierer kommt nicht an, then
   erscheint eine Meldung, und die Bildschleife endet.

## Dimensions considered

| Dimension        | Applies | Note                                                                                                              |
| ---------------- | ------- | ----------------------------------------------------------------------------------------------------------------- |
| Runtime modes    | no      | Nur PINS; die genutzten Endpunkte gibt es auch unter NINA                                                         |
| Polling          | yes     | Während einer Fahrt wird der Fokussierer alle 500 ms gelesen, sonst wie bisher                                    |
| Mobile           | yes     | Kriterium 2, Knöpfe mindestens 48 px                                                                              |
| i18n             | yes     | Neue Texte zuerst nur in `en.json`                                                                                |
| Equipment safety | yes     | Fährt nur auf Tippen, nie als Wiederholung; Stopp ist immer an derselben Stelle                                   |
| Error paths      | yes     | Kriterium 8                                                                                                       |
| Native           | no      | Keine nativen Funktionen                                                                                          |
| Persistence      | no      | Nichts wird gespeichert; beim Verlassen der Seite enden die Testbilder, beim Drehen des Handys läuft alles weiter |
| Tests            | yes     | Ablauf in `manualFocusStore.js`, getestet ohne Oberfläche                                                         |

## Open questions

- Ist der Autofokus nicht eingerichtet, können auch die groben Schritte klein sein. Reicht das in der
  Praxis, oder braucht es doch eine wählbare Schrittweite? (Johannes, nach dem Test am Gerät)

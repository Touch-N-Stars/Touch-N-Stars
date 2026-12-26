# Rebuild status

Last updated: 2026-12-26

**Current phase: 2 and the first part of 3.** Phase 0 has met its exit criteria on NINA and on the test Pi. Phase 1 is finished on
the branch; merging and releasing it waits for the agreement with the maintainer of PINS ([NICO.md](NICO.md)). The
topics of all devices and the connection layer of the app are built and tested with simulators on both hosts; the app still uses
the old way unless the developer switch is set. The existing sockets and hubs have
one owner and are adapters. Dialogs, messages, progress and the running work are built on both sides. Open in phase 3: the
guiding graph, TPPA and livestack, then several real nights in comparison mode. Phase 4 and the first areas of phase 5 are being built in the plugin.

## Phases

| Phase | Content                                               | State                           |
| ----- | ----------------------------------------------------- | ------------------------------- |
| 0     | prototype with the camera only, for NINA 3.3 and PINS | done                            |
| 1     | one plugin code base for NINA 3.3 and PINS            | done on the branch, merge waits |
| 2     | connection layer in the app (`src/services/rig/`)     | in progress                     |
| 3     | state and events from the plugin, polling as fallback | in progress                     |
| 4     | one address, the plugin forwards to the ninaAPI       | open                            |
| 5     | replace the ninaAPI area by area                      | in progress                     |
| 6     | remove the old paths                                  | open                            |

## Areas (phase 5)

| Nr. | Area                               | Plugin | App         | Checked on NINA | Checked on PINS |
| --- | ---------------------------------- | ------ | ----------- | --------------- | --------------- |
| 1   | weather, safety monitor, switch    | done   | in progress | plugin          | plugin          |
| 2   | filter wheel, focuser              | done   | in progress | plugin          | plugin          |
| 3   | rotator, dome                      | done   | in progress | plugin          | plugin          |
| 4   | connecting, device lists           | done   | in progress | plugin          | plugin          |
| 5   | profile, application               | open   | open        | no              | no              |
| 6   | camera                             | open   | open        | no              | no              |
| 7   | images, image history              | open   | open        | no              | no              |
| 8   | flat device, flats                 | open   | open        | no              | no              |
| 9   | guider                             | open   | open        | no              | no              |
| 10  | livestack, TPPA                    | open   | open        | no              | no              |
| 11  | mount, framing                     | open   | open        | no              | no              |
| 12  | sequence                           | open   | open        | no              | no              |
| 13  | plugins served by our plugin       | open   | open        | no              | no              |
| 14  | plugins with a server of their own | open   | open        | no              | no              |

## Changes and tests

One row per finished change. "yes" only for a test against the running program, with date and version;
unit tests and fakes do not count. Write "no" and the reason otherwise.

| Change                                                                                                                                                                                                                                    | Repository | Reviewed                                                                                       | Tested on NINA                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Tested on the PINS test Pi                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Rules, contract, plan and CI guard                                                                                                                                                                                                        | app        | no                                                                                             | not applicable, no runtime code                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | not applicable, no runtime code                                                                                                                                                                              |
| One project for NINA 3.3 and PINS                                                                                                                                                                                                         | plugin     | yes, 2026-12-25                                                                                | yes, 2026-12-25, 3.3.0.1075: loads, 90 of 111 old GET addresses the same; the rest has added fields or was removed on purpose                                                                                                                                                                                                                                                                                                                                                                                      | yes, 2026-12-25, 3.3.0.1073: loads, 222 of 226 the same, 3 differ because Night Summary there is too old, 1 only until the first exposure                                                                    |
| Merge repair: Night Summary, sequence editor, flats, Bayer offsets, file names, version                                                                                                                                                   | plugin     | yes, 2026-12-25, twice                                                                         | partly, 2026-12-25: Night Summary, load, clear, reset, damaged files, linked templates, flats without filter; not sky flats, a full disk, Bayer offsets, the question about unsaved changes                                                                                                                                                                                                                                                                                                                        | partly, 2026-12-25: load, clear, reset, damaged files, linked templates; Night Summary 3.1.0 is reported as too old                                                                                          |
| Camera prototype: `/info`, `/state`, `/ws/events`                                                                                                                                                                                         | plugin     | yes, 2026-12-25                                                                                | yes, 2026-12-25, 3.3.0.1075, three simulators: S1, S2, S4, S6 (12 s), S7 with a pulled cable, S8, S9, cooling; one hour with 86 exposures: 1787 comparisons, no difference                                                                                                                                                                                                                                                                                                                                         | yes, 2026-12-25, 3.3.0.1073, simulator: S1, S2, S4, S6 (12 s), S7, S8, S9, cooling with the INDI simulator; one hour with 78 exposures: 1664 comparisons, no difference                                      |
| Flats without filter change on NINA 3.3 (wheel moved to position 0)                                                                                                                                                                       | plugin     | yes, 2026-12-25                                                                                | yes, 2026-12-25: released plugin moves from 3 to 0, the new one stays at 3                                                                                                                                                                                                                                                                                                                                                                                                                                         | no: PINS had the fix before                                                                                                                                                                                  |
| Tests of both builds on every pull request, release workflows for .NET 10                                                                                                                                                                 | plugin     | no                                                                                             | not applicable; the steps ran from fresh clones                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | not applicable; the steps ran from fresh clones                                                                                                                                                              |
| Topics of all devices: mount, focuser, filter wheel, rotator, dome, switch, flat device, weather, safety monitor, guider, guide camera (PINS)                                                                                             | plugin     | yes, 2026-12-25; the fixes after it by the maintaining agent                                   | yes, 2026-12-25, 3.3.0.1075, simulators: every device moved, stopped, disconnected and connected, guider with lost star and lost PHD2, filter renamed, S8; no change of a safety monitor                                                                                                                                                                                                                                                                                                                           | yes, 2026-12-25, 3.3.0.1073, the same with INDI simulators; also a driver that died (only `Connected` changes); no change of a safety monitor                                                                |
| Connection layer of the app: `rigClient`, `liveState`, comparison mode, switch (default: old way); all devices                                                                                                                            | app        | yes, 2026-12-25, twice; the last changes to the comparison rules only by the maintaining agent | yes, 2026-12-25, 3.3.0.1075, simulators, headless Chrome: comparison without a lasting difference, `v3` mode with S1, S2, S7, S10 (plugin replaced while the app is open), no polling of devices; not a phone, S3, S5                                                                                                                                                                                                                                                                                              | yes, 2026-12-25, 3.3.0.1073, the same; also cooling and exposure bar next to the old mode, same sequence; not a phone, S3, S5                                                                                |
| One owner for the old connections: `rigConnections.js`, adapters in `src/services/rig/legacy/`, lint guard for imports; no change of behavior                                                                                             | app        | yes, 2026-12-25: about 1500 random runs old against new                                        | yes, 2026-12-25, 3.3.0.1075, headless Chrome, the same tour with the old and the new app, 23 of 23 each: dialogs answered, background, app closed and opened again with an open dialog, manual slewing with background while slewing, other rig; same connections. Not TPPA, livestack, aapa, mlastro                                                                                                                                                                                                              | yes, 2026-12-25, 3.3.0.1073, the same tour with progress and a notification, 24 of 24; the old app 18 of 24 because of [FEHLERLISTE.md](FEHLERLISTE.md) no. 58, a fault of PINS. Not on a phone: S3, S5, S6  |
| Dialogs (both), messages and progress (PINS only): topics, `answer` and `close`, every `requestId` executed once                                                                                                                          | plugin     | yes, 2026-12-25; the fixes after it by the maintaining agent                                   | yes, 2026-12-25, 3.3.0.1075, simulators: `tools/v3-dialogs-check.mjs` (two clients, repeated request, old path, stop), one dialog over another, message box, manual rotator, failing plate solve, answer of a previous session. Not a real meridian flip, a successful solve, windows of plugins, a detached panel                                                                                                                                                                                                 | yes, 2026-12-25, 3.3.0.1073, the same, where two dialogs do not block each other; messages and progress equal to the old hubs. Not a real meridian flip or a successful solve                                |
| Dialogs, messages and progress of the app over v3 (`dialogCommands`, `rigCommands`, `listTopics`, `oldShapes`); every topic has one source at a time, the old hubs and the dialog polling are closed while v3 delivers. Only in `v3` mode | app        | yes, 2026-12-25; the fixes after it by the maintaining agent                                   | yes, 2026-12-25, 3.3.0.1075, headless Chrome: 29 of 29 steps (answered in the app and by another client, background, app closed and opened again with an open dialog, other rig), 10 of 10 with an answer that does not get through and NINA ended with an open dialog; the tour in the old mode 21 of 21. Not on a phone: S3, S5, S6                                                                                                                                                                              | yes, 2026-12-25, 3.3.0.1073, the same, 30 of 30 with progress and a notification, 10 of 10; the tour in the old mode 24 of 24, one run before it 16 of 22 because of [FEHLERLISTE.md](FEHLERLISTE.md) no. 58 |
| Running work: topics `sequence`, `autofocus`, `flats`, `images` and the event `images.saved`, read only                                                                                                                                   | plugin     | yes, 2026-12-25; the fixes after it by the maintaining agent                                   | yes, 2026-12-25, 3.3.0.1075, simulators: `tools/v3-work-check.mjs` against the old addresses: loop, parallel steps, disabled step, edit while it runs, four images, flats with two filters, autofocus successful, failed, stopped and started by a trigger. Not a meridian flip, dark flats, restart of the plugin in the middle                                                                                                                                                                                   | yes, 2026-12-25, 3.3.0.1073, the same                                                                                                                                                                        |
| Running work in the app over v3: sequence, tree, autofocus, flats, saved images (`listTopics`, `imageHistory`); the polling of these values stops while v3 delivers. Only in `v3` mode; commands still use the old addresses              | app        | yes, 2026-12-25; the fixes after it by the maintaining agent                                   | yes, 2026-12-26, 3.3.0.1075, simulators, headless Chrome: an app in the old and one in the `v3` mode side by side during a sequence, images, flats with two filters, autofocus successful and stopped, the `v3` app opened again in the middle; 30 short exposures with the app opened five times; start, stop, reset and start with the buttons of the app. Differs on purpose: a stopped autofocus is over, the old way shows it as running. Not a meridian flip, dark flats, deleting an image by hand, a phone | yes, 2026-12-26, 3.3.0.1073, the same, also a failed autofocus                                                                                                                                               |
| Jobs, connecting (rescan, connect, disconnect, lists) and the commands of focuser with autofocus, filter wheel, rotator, dome and switch over v3; a closing roof is never stopped by another command, except by stop                      | plugin     | yes, 2026-12-26, three times; the last fixes after it by the maintaining agent                 | yes, 2026-12-26, 3.3.0.1075, simulators: `tools/v3-devices-check.mjs`: all ten kinds of devices connected at once while `/state` answers, every command with stop, replacement, cancellation and refusal, autofocus to its end and canceled, against the old addresses and commands of NINA at the same time; dome with a slow shutter (`alpaca-sim`): before the fix the roof stayed half open when closing came right after home, now it closes. Not with real devices                                           | yes, 2026-12-26, 3.3.0.1073, the same with INDI simulators, nine kinds of devices                                                                                                                            |
| Test tools `tools/v3-*.mjs`, `endpoint-sweep`, `flats-filter-check`, `sequence-check`, `v3-profile-check`, `alpaca-sim`, `phd2-sim`                                                                                                       | plugin     | no                                                                                             | used for the rows above                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | used for the rows above                                                                                                                                                                                      |

S numbers: [TESTING.md](TESTING.md). S3 and S5 need a phone.

### Known problems of the merged plugin

- PINS: Night Summary 3.1.0, which PINS ships, is too old (open question 3).
- PHD2 camera and mount selection stays removed as in the PINS fork; the app still asks for it on PINS
  ([FEHLERLISTE.md](FEHLERLISTE.md) no. 20).
- `/api/indi/{device}` answers 404 on NINA instead of a fixed list. The app needs it on PINS only; the setup wizard and
  the simple mode were not checked for that.
- The test workflow needs `docs/rebuild/fixtures` on `develop` of the app, so the app side has to be merged first. The changed
  release workflows were only run by hand on a computer, not on GitHub.

When many ASCOM devices move at once, NINA's thread pool is blocked by the ASCOM libraries and nothing in the process answers for
some seconds, the event socket included ([FEHLERLISTE.md](FEHLERLISTE.md) no. 43). The client then starts over after 12 s of silence;
that is intended.

For area 6 (camera commands): a new cooling or warming has to wait until the canceled one has ended, otherwise the
old one overwrites the target temperature ([FEHLERLISTE.md](FEHLERLISTE.md) no. 23).

## Decisions

| Date       | Decision                                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-25 | One contract through the Touch'N'Stars plugin; the ninaAPI is replaced completely                                                                 |
| 2026-12-25 | The new contract supports NINA 3.3 or later (.NET 10) and PINS, not NINA 3.2                                                                      |
| 2026-12-25 | Plugins of other developers get one adapter each that may fail alone ([THIRD-PARTY.md](THIRD-PARTY.md))                                           |
| 2026-12-25 | The connections of the individual plugins are part of the rebuild too, those with a server of their own by forwarding                             |
| 2026-12-25 | Every function is tested extensively, states after closing and reopening the app included ([TESTING.md](TESTING.md))                              |
| 2026-12-25 | Every change is tested against a running NINA and the PINS test Pi                                                                                |
| 2026-12-25 | Code and names come from the ninaAPI v3 where they fit; event socket and mount control stay ours                                                  |
| 2026-12-25 | v3 uses the HTTP methods properly; a `GET` never changes anything                                                                                 |
| 2026-12-25 | A dialog behind a modal one cannot be answered over v3 either, like for a user at the computer (maintaining agent)                                |
| 2026-12-25 | `messages` and `progress` exist on PINS only for now; NINA offers no public way to read them (maintaining agent, question below)                  |
| 2026-12-25 | Phase 4 starts before the comparison nights of phase 3 are over; the old way stays the default until then (maintaining agent)                     |
| 2026-12-26 | A running sequence does not keep anybody from using a device by hand, as today; an autofocus does (maintaining agent)                             |
| 2026-12-26 | Nothing but stop ends a closing roof. Closing waits for a home or a parking to end, at most one minute after that was stopped (maintaining agent) |
| 2026-12-26 | A second filter choice is carried out after the running one, so the last choice wins, as today (maintaining agent)                                |
| 2026-12-25 | One plugin for NINA and PINS instead of the plugin and its PINS fork                                                                              |
| 2026-12-25 | The prototype is based on the newest PINS branch of the plugin (`nitr57/unstable`)                                                                |
| 2026-12-25 | The merged plugin requires NINA or PINS 3.3.0.1073 or later                                                                                       |
| 2026-12-25 | Resetting a sequence item resets only that item, not the ones after it (behavior of the PINS fork)                                                |

**One plugin** means one code base and one place for changes. It still builds two packages, one for NINA
3.3 on Windows and one for PINS on Linux. The base is `nitr57/unstable`, which already contains every
commit of the NINA `develop`. Needed before it replaces the two of today: agreement with the maintainer
of the PINS fork (repository, branches, releases) and a check of every existing feature on both hosts.

## Open questions (maintainer decides)

What has to be agreed with the maintainer of PINS is collected in [NICO.md](NICO.md) (German).

1. How long does the app support NINA 3.2? Recommended: until some months after the stable NINA 3.3.
2. Access protection for v3? Recommended: allow an optional token in the contract now and decide
   separately whether to require it.
3. Night Summary on PINS: the merged plugin needs Night Summary 3.3.0 (2026-08-08) or later, the first release with
   the public interface. PINS ships its own build from `nitr57/nina.plugin.nightsummary`, which is still at 3.1.0
   (2026-05-19, checked 2026-12-25; the test Pi has it too). Released like this, the Night Summary page would stop
   working for every PINS user. Recommended: Nico updates that fork first and PINS ships both packages together.
   The alternative is to keep the old access to the internal types as a fallback for PINS.
4. NINA's notifications and its progress line on NINA itself: there is no public way for a plugin to read them, so the app shows
   them on PINS only, as today. Recommended: leave it so for now and ask the NINA project for an interface.

5. The topic `sequence` reads NINA's advanced sequence through the private field `sequenceNavigation`, as the plugin already does today; no
   public way was found. Recommended: accept it for v3 and ask the NINA project for access.
6. A failed or canceled autofocus is only told by NINA's log, which has to include warnings (the default does). Recommended: accept it until
   NINA has an event for it.

## Sources

NINA and PINS use different repositories. Compare each side with its own one, never with a local checkout
of unknown age.

| Component | NINA                                                         | PINS                                                   |
| --------- | ------------------------------------------------------------ | ------------------------------------------------------ |
| Plugin    | `Touch-N-Stars/N.I.N.A-Plugin-for-Touch-N-Stars` (`develop`) | `nitr57/N.I.N.A-Plugin-for-Touch-N-Stars` (`unstable`) |
| ninaAPI   | `christian-photo/ninaAPI`                                    | `nitr57/ninaAPI` (`unstable`)                          |
| Host      | `isbeorn/nina`                                               | `nitr57/pins` (`unstable`)                             |

The ninaAPI also has a branch `v3`, our template for phase 5: [NINAAPI-V3.md](NINAAPI-V3.md).

Known to exist in the PINS fork of the ninaAPI only: `TempChangeRunning` (camera), `CanReverse`, `Reverse`,
`CanSetMaxStep`, `MaxStep` (focuser), `/equipment/guidecamera/*`, `/mlastro/*`, `/version/pins`.

## Exceptions to the rules

None.

# Rebuild status

Last updated: 2026-12-25

**Current phase: 0, and the start of 1.** The camera prototype runs on NINA and on the test Pi. Missing for phase 0: the
one-hour comparison, cooling, a real phone. For phase 1 the code that the PINS fork lost from `develop` is being brought back.

## Phases

| Phase | Content                                               | State       |
| ----- | ----------------------------------------------------- | ----------- |
| 0     | prototype with the camera only, for NINA 3.3 and PINS | in progress |
| 1     | one plugin code base for NINA 3.3 and PINS            | in progress |
| 2     | connection layer in the app (`src/services/rig/`)     | open        |
| 3     | state and events from the plugin, polling as fallback | open        |
| 4     | one address, the plugin forwards to the ninaAPI       | open        |
| 5     | replace the ninaAPI area by area                      | open        |
| 6     | remove the old paths                                  | open        |

## Areas (phase 5)

| Nr. | Area                               | Plugin | App  | Checked on NINA | Checked on PINS |
| --- | ---------------------------------- | ------ | ---- | --------------- | --------------- |
| 1   | weather, safety monitor, switch    | open   | open | no              | no              |
| 2   | filter wheel, focuser              | open   | open | no              | no              |
| 3   | rotator, dome                      | open   | open | no              | no              |
| 4   | connecting, device lists           | open   | open | no              | no              |
| 5   | profile, application               | open   | open | no              | no              |
| 6   | camera                             | open   | open | no              | no              |
| 7   | images, image history              | open   | open | no              | no              |
| 8   | flat device, flats                 | open   | open | no              | no              |
| 9   | guider                             | open   | open | no              | no              |
| 10  | livestack, TPPA                    | open   | open | no              | no              |
| 11  | mount, framing                     | open   | open | no              | no              |
| 12  | sequence                           | open   | open | no              | no              |
| 13  | plugins served by our plugin       | open   | open | no              | no              |
| 14  | plugins with a server of their own | open   | open | no              | no              |

## Changes and tests

One row per finished change. "yes" only for a test against the running program, with date and version;
unit tests and fakes do not count. Write "no" and the reason otherwise.

| Change                                                              | Repository | Reviewed        | Tested on NINA                                                                           | Tested on the PINS test Pi                                                         |
| ------------------------------------------------------------------- | ---------- | --------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Rules, contract, plan and CI guard                                  | app        | no              | not applicable, no runtime code                                                          | not applicable, no runtime code                                                    |
| One project for NINA 3.3 and PINS                                   | plugin     | yes, 2026-12-25 | partly, 2026-12-25, 3.3.0.1075: loads, 111 old GET addresses compared, differences below | partly, 2026-12-25, 3.3.0.1073: loads, 226 old GET addresses the same              |
| Camera prototype: `/info`, `/state`, `/ws/events`                   | plugin     | yes, 2026-12-25 | yes, 2026-12-25, 3.3.0.1075, two simulators: S1, S2, S4, S6 (12 s), S7, S9; not cooling  | yes, 2026-12-25, 3.3.0.1073, simulator: S1, S2, S4, S6 (12 s), S7, S9; not cooling |
| Flats without filter change on NINA 3.3 (wheel moved to position 0) | plugin     | yes, 2026-12-25 | yes, 2026-12-25: released plugin moves from 3 to 0, the new one stays at 3               | no: PINS had the fix before                                                        |
| Test tools `tools/v3-*.mjs`, `endpoint-sweep`, `flats-filter-check` | plugin     | no              | used for the rows above                                                                  | used for the rows above                                                            |

S numbers: [TESTING.md](TESTING.md). S3, S5 and S10 need the app, S8 is still open.

### Known problems of the merged plugin on NINA 3.3

To be fixed before it can replace the NINA plugin of today. Old `#if PINS` branches treat 3.3 like 3.1.2:

- Sequence editor: linked templates are neither detected nor resolved, user symbols of the old sequence stay
  after loading, a move is not marked as an unsaved change.
- Flats: `ImageSaveFailed` is not handled, sky flats do not report "too dim" or "too bright".
- Image preview: Bayer offsets are ignored.
- PHD2 camera and mount selection is missing; it was removed in the PINS fork.
- Night Summary returns an empty list and other fields: the fork kept an old variant with internal types. More
  code of `develop` was lost when the fork merged it, although git shows every commit as contained.
- `/api/indi/*` answers 404 on NINA instead of a list.
- `MinimumApplicationVersion` is still 3.1.2, so NINA 3.2 would accept the plugin and fail to load it.
- The release workflows still package `net8.0-windows`.

## Decisions

| Date       | Decision                                                                                                              |
| ---------- | --------------------------------------------------------------------------------------------------------------------- |
| 2026-12-25 | One contract through the Touch'N'Stars plugin; the ninaAPI is replaced completely                                     |
| 2026-12-25 | The new contract supports NINA 3.3 or later (.NET 10) and PINS, not NINA 3.2                                          |
| 2026-12-25 | Plugins of other developers get one adapter each that may fail alone ([THIRD-PARTY.md](THIRD-PARTY.md))               |
| 2026-12-25 | The connections of the individual plugins are part of the rebuild too, those with a server of their own by forwarding |
| 2026-12-25 | Every function is tested extensively, states after closing and reopening the app included ([TESTING.md](TESTING.md))  |
| 2026-12-25 | Every change is tested against a running NINA and the PINS test Pi                                                    |
| 2026-12-25 | Code and names come from the ninaAPI v3 where they fit; event socket and mount control stay ours                      |
| 2026-12-25 | v3 uses the HTTP methods properly; a `GET` never changes anything                                                     |
| 2026-12-25 | One plugin for NINA and PINS instead of the plugin and its PINS fork                                                  |
| 2026-12-25 | The prototype is based on the newest PINS branch of the plugin (`nitr57/unstable`)                                    |
| 2026-12-25 | The merged plugin requires NINA or PINS 3.3.0.1073 or later                                                           |
| 2026-12-25 | Resetting a sequence item resets only that item, not the ones after it (behavior of the PINS fork)                    |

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

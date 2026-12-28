# CLAUDE.md

Guidance for AI agents working in this repository.

## Read these first

- [docs/AGENT_GUIDELINES.md](docs/AGENT_GUIDELINES.md) — the project's static agent harness:
  operating principles, product priorities, safety rules. It takes precedence over this file.
- [HighLevelDesign.md](HighLevelDesign.md) — architecture, the two backend runtime
  modes (NINA/WPF and PINS/headless), transports, and test-fixture boundary.
- [CONTRIBUTING.md](CONTRIBUTING.md) — contribution rules, i18n requirements.
- [src/plugins/plugins.md](src/plugins/plugins.md) — plugin authoring.

## Active rebuild: binding for every task

The connections to the backends are being rebuilt and the ninaAPI is being replaced. The rules below
are loaded automatically; read [docs/rebuild/STATUS.md](docs/rebuild/STATUS.md) before any work on
connections, backend calls, polling or live state. Pass both on to every subagent that writes or
reviews code.

@docs/rebuild/GUIDELINES.md

## About this file

This file collects hard-won, non-obvious facts that are easy to get wrong and are not
derivable from reading the code quickly. Keep it high-signal; verify before relying on it.

## Verification

```bash
npm run lint
npm run format:check
npm run build
npm run i18n:check
npm run ratchet:check
npm run test:run
```

`npm run ci:verify` chains all of them plus `typecheck`. `ratchet:check` fails when a pattern
that has a shared building block grows beyond `scripts/ui-ratchet-baseline.json`: legacy color
classes, raw `type="number"` inputs, `setInterval`, `animate-spin` outside `Spinner`,
`fixed inset-0` outside `Modal`, raw overlay z-index values, per-component `-webkit-user-select`,
`<draggable>` without `fallbackOnBody`, `forceFallback`, `@media (orientation: …)`, ninaAPI URLs and
connections outside `src/services/rig/` (definitions in
`scripts/lib/uiRatchet.mjs`). After a migration lower the limits with `npm run ratchet:update`,
never raise them to get a PR through. ESLint works the same way for
`tns/no-dead-axios-catch`: `eslint-suppressions.json` freezes the existing hits, a fixed hit
makes `lint` fail until `npm run lint:prune` removes its entry; never add entries by hand.
`no-undef` knows only the browser names listed in `eslint.config.js`; add a missing one there, but never a word like
`name` or `event` that would hide a forgotten variable.
ESLint bans `apiService.profileChangeValue` outside the exception list in `eslint.config.js`; use `useProfileSetting`, and give a new exception a reason
there. A new shared building block gets its guard in the same PR - a ratchet metric or a lint
rule - otherwise the old way keeps spreading. `typecheck` can OOM, and `test:run`
needs Node ≥ 22.15 (`registerHooks`) — below that every test file fails at module
instantiation, which looks alarming but says nothing about the code.

`npm run test:browser` is separate because it needs Chrome and a built `dist/` (`npm run
build:app`). The unit test loader stubs `.vue` files, so this is the only automated check that
renders real pages: it opens every main route at phone and tablet size against the local fake
backend in `scripts/lib/fakeBackend.mjs` and fails on uncaught exceptions, raw i18n keys, empty
pages and horizontal overflow. No device is connected there, so it covers the disconnected state
only; pages that need more get fixtures through `BACKEND_ROUTES` in `scripts/browser-test.mjs`.
A pass proves nothing about real N.I.N.A., PINS or hardware. Screenshots land in
`.cache/browser-tests/` for before/after comparisons of UI work. It runs as parts side by side,
each with its own Chrome and backend (`scripts/lib/browserTestParts.mjs`): checks of different parts
must not rely on each other, and a check waits for a state instead of a fixed time. `--jobs=1` runs
one at a time, `--part=<name>` repeats a single one.

## PINS is NINA, forked to Linux

Not a separate headless backend. The same NINA runs there, so **everything the NINA
side offers exists in PINS mode too** - the Advanced API on `/v2/api`, the Touch'N'Stars
plugin server, equipment devices, the whole `/v2/api/equipment/*` surface. The PINS
daemon on port 8000 is _additional_, and only for host/system concerns (Wi-Fi, timezone,
keyboard layout, updates).

The HLD's phrase "PINS/headless mode with additional daemon APIs" is easy to misread as
"PINS has no NINA". It does. Never design a PINS fallback around the assumption that
`/v2/api` is unavailable there - the correct question is almost always whether a _device_
is connected, not which runtime mode is active (see the feature-detect rule in
`.claude/skills/api-endpoint/SKILL.md`).

## Failed HTTP requests resolve, they do not reject

The global axios interceptor (`src/utils/errorHandler.js`) turns every failed request - HTTP
error or unreachable backend - into a **resolved** response with
`data = { Success: false, StatusCode, Error, ...serverBody }`. So for the global axios instance
and almost every `apiService` method, `try { await … } catch (e) { e.response … }` is dead code:
check `result.Success` / `result.StatusCode` on the resolved value instead. Only the methods in
`src/services/__tests__/apiServiceErrorContract.snapshot.json` really reject (they use `rawHttp`
and co. from `src/services/api/core.js`). The lint rule `tns/no-dead-axios-catch` reports the
dead pattern. In tests, fake a failure with `apiFailure()` from `src/test-helpers/apiFailure.js`,
never with `throw`, unless the method is in that snapshot.

## Polling is mandatory

NINA's `/v2/socket` WebSocket does **not** deliver every equipment/state change. The 2s HTTP
polling (`fetchAllInfos` in `src/store/store.js`) must not be replaced by WebSocket events.
Battery/performance work has to keep the polling and optimize elsewhere: adaptive intervals,
dropping unchanged payloads before store writes, batched backend endpoints.

This is about the ninaAPI socket. The new `/ws/events` will make polling the fallback, but only once
`docs/rebuild/STATUS.md` marks phase 3 as done.

## Skills: the deep procedures live outside this file

The recurring procedures are documented as on-demand skills in `.claude/skills/` instead of
here, so they cost no context until they are actually needed. Load the skill
before working in these areas — the details are not repeated in this file.

| Skill             | Covers                                                                                                |
| ----------------- | ----------------------------------------------------------------------------------------------------- |
| `feature-kickoff` | new feature: interview the goal, agree acceptance criteria, write `docs/features/<slug>.md`           |
| `equipment`       | device map, INDI driver changes, OFFLINE reload, connect ordering, every `<X>Settings-…` profile trap |
| `setup-wizard`    | wizard steps and their order, z-index staffing, location and coordinate handling                      |
| `api-endpoint`    | plugin-server controllers, the five base URLs, the apiService facade and its surface snapshot         |
| `changelog`       | CHANGELOG entries and the What's New parser contract                                                  |
| `i18n`            | locale keys, the checker's rules, translation workflow                                                |
| `tns-review`      | three parallel review agents: functionality, UI, maintainability                                      |
| `user-logs`       | analyse a user's log bundle (tns-logs-\*.zip): find it, read the manifest, line up NINA/app timelines |

## Android networking: two confirmed non-bugs

Do not chase these as app-logic bugs.

- **~2 min WebView stall after Wi-Fi cut + return when mobile data is on.** Chromium attaches
  new requests to TCP connect jobs created over the dead path; they only die at the Linux
  connect timeout (~127s). With mobile data off the app reconnects within seconds. Relevant in
  the field: users join a PINS AP without internet while mobile data is on.
- **~3 min of retries after screen lock** before Android Doze kills in-flight requests. On real
  resume everything reconnects within ~2s. The `resumePending` flag in `App.vue:performResume()`
  fixes the older bug where a real resume trigger was swallowed by the re-entrancy guard — if a
  "doesn't reconnect after unlock" report comes in, check for
  `App resume already in progress, skipping duplicate trigger` with no follow-up first.

## UI conventions

Use the `tns-*` utilities from `src/assets/tailwind.css` (`tns-card`, `tns-btn-primary`,
`tns-btn-secondary`, `tns-input`, `tns-select`, `tns-section-title`, `tns-label`,
`tns-field-row`, `min-h-touch`), not the legacy raw gray/cyan palette still present in older
screens. `tns-select-compact` and `tns-input-compact` give up the 48px touch height, so they are
for dense rows like the sequence editor only.

The sequence editor keeps a few raw Tailwind colors on purpose: they tell categories apart, which
the design tokens have no slot for (item icon colors in `ItemShell`, the nesting-depth borders and
the cyan/amber/blue trigger, condition and instruction lists in `SequenceItem`, the area dots and
the purple global triggers in `SequenceCurrentView`, the amber expected/remaining times in the
condition and wait items). Do not migrate them to tokens.

Loading and missing-device states use the helpers **`Spinner`** (`size` `sm`/`md`/`lg`, takes the
current text color) and **`DeviceNotConnected`** (`messageKey`) from `src/components/helpers/`.

The main action of a page has to be reachable without scrolling: `tns-action-bar` keeps it at the
bottom edge, the `short:` variant (a phone held sideways) moves it up front. A page gets one
`tns-btn-primary` in view, not several. In simple mode a step describes its action once
(`stepActions` in `SimpleHomePage.vue`) and `SimpleActionButton` renders it.
`npm run test:browser -- --main-actions` checks this at eight sizes against a simulated rig
(`scripts/lib/mainActionChecks.mjs`, `rigFixtures.mjs`).

A device that does not connect or drops out has one place: `deviceProblemStore`. Connect through
`connectDevice()` / `connectProfileDevice()` (`src/utils/deviceConnection.js`), which record the
outcome there, and show it with `DeviceProblemCard`; which helper fits is decided in
`src/utils/deviceHelp.js`. An empty `existingEquipmentList` only means "no devices" while
`store.profileStatus === 'ready'`. `npm run test:browser -- --device-problems` plays the failures
through in English and German (`scripts/lib/deviceProblemChecks.mjs`).

A hint that a device is missing always offers the way out: `DeviceNotConnected` with `device` (apiName from
`deviceSlots.js`), or `ConnectDevice` under a text of its own (`compact` for tight rows). It connects in
place, shows the problem card, and links to `/equipment`.

The equipment page is an overview too: one line per slot (`EquipmentRow`), and `DeviceSetup` for the open one, whose
apiName stands in the address (`/equipment?device=mount`; link there, not just to `/equipment`, when a device is meant).
`useDeviceChooser()` holds list, selection and connect for it and for the wizard's `selectDevices`. Which connection
settings a device gets is decided in `src/utils/deviceConnectionPanels.js`. `selectGuiderCam` stays mounted on the page
while hidden: it finds out whether PHD2 may be connected, also for "connect all".

Steps, triggers and conditions are added through `sequence/TypePicker.vue` in both editors. Names come from
N.I.N.A. in its own language, so `src/utils/sequenceSearchWords.js` holds the other words a search has to find
(by FullTypeName, per language, never shown); groups and the types offered per place are in `sequenceTypes.js`.

Open the sky atlas on a target only through `useSkyAtlas()` (`src/composables/useSkyAtlas.js`), never by
writing `framingStore` and pushing a route: it resets rotation and mosaic of the target before.
The former framing assistant is gone, `/framing` only redirects. A sequence target opened for
editing (`store.skyAtlasPlan.edit`) is written back only by `sequenceV2Store.applyDsoTargetEdit()`.
What slews to "the target" reads `framingStore.chosenTarget`, which is null until one was chosen - never
`RAangle`/`DECangle`, which start at the pole. `npm run test:browser -- --atlas-framing` plays that
through (`scripts/lib/atlasFramingChecks.mjs`), also in all languages at the narrowest sizes. Search,
typed coordinates (RA/Dec or Alt/Az) and the bright stars live in the atlas only. In the UI the atlas is called "SkyAtlas"; "Celestia
Atlas" is only the renderer behind it, named in the credits.

A device opens over the current page with `deviceSheetStore.open(id)`; the ids are those of the navigation
entries (`autofocus`, not `focuser`), see `src/utils/deviceSheets.js`.

With `settingsStore.areaNavigation` the navigation bar shows four areas, in the same place as the classic
one. Anything fixed takes its offsets from `--nav-top`, `--nav-bar-top` and
`--statusbar-height`, never from 82px or 5rem. `src/utils/navAreas.js` decides what the Rig page lists.
`/` is the way to the start page only when the app loads; within the app the router stays where it is,
because the SkyAtlas entry links there.

The focus page (`FocusMainPanel`, also the focuser's sheet) shows an autofocus itself. While it is open it counts in
`autofocusStore.inlineViews`, which keeps the NINA window of the run away; leaving it during a run minimizes that window.

The flat assistant (`/flats`) has one form: `useFlatSetup()` holds the choices (`settingsStore.flats.setup`) and starts
the run; with a filter wheel the values are always those of the filter in the profile, without one the general ones.
N.I.N.A.'s tolerance is a part of the target, not of the full scale (`flatLevelBounds` in `src/utils/flatAssistant.js`).
`src/utils/flatAppRun.js` is only the fallback for plugins that cannot run flats themselves.

Which commands a guider offers in its state is decided in `src/utils/guiderActions.js` for all of them; `GuiderActionBar`
shows them, `useGuiderCommands()` sends them for PHD2 and the others, `NativeGuiderControls` for the built-in guider.
The guiding RMS outside the guider page comes from `useGuiderRms()`, never from `guiderInfo.RMSError` directly: with the
built-in guider N.I.N.A. counts over another span than its page.

The settings of the built-in guider (`NativeSettingsSheet`) are an overview of groups that open one at a time; what a line
shows of a setting is decided in `src/utils/nativeGuiderSettings.js`. A new setting of the backend appears by itself, but one
of a single axis belongs into `AXIS_SETTINGS` there. With `names` the sheet stays the flat list of the wizard.

The dome API answers a movement before N.I.N.A. has decided on it, so `useDomeControl()` waits until the dome shows it
and says so when nothing moves. `stop` ends every movement and the following; it never asks and never waits.

N.I.N.A. reports no movement of a flat panel cover, so `useFlatCover()` waits until it is where it should be. Outside the
allowed range the rotator turns to another position than asked; `src/utils/rotatorState.js` repeats that rule to say so.

The Advanced API reports a filter by its position (`Id`) but changes to it by its place in the profile list, so both must
stay equal: never write `Position`. `useFilterList().swap()` swaps what the two slots hold instead.

The filter offsets are measured on `/filterwheel/offsets`, on N.I.N.A. and PINS alike. The run lives in the plugin and goes on
without a page; until its result is accepted or discarded the filter list stays locked, because the result belongs to the slots.
`offsetTable()` in `src/utils/filterOffsets.js` mirrors the plugin's `BuildOffsetTable`: change both or neither.

The app settings (`SettingsComp`) are an overview of areas too, built from the same parts (`useOverview()`, `OverviewNav`,
`SettingRow`, `SearchField`). `src/utils/settingsAreas.js` lists the areas; the label of a new setting belongs into `search`
there, or the search does not find it. The PINS administration is a block of it: `/pins` opens the same page at that block, and
`PinsAreas` keeps its tabs mounted once opened, because a running job lives in them.
The updates of the app and of PINS share one area (`/settings?tab=upgrade`). `usePinsUpdateReminder()` looks for PINS updates by
itself, once a day, after an app update and after an upgrade, never during a sequence (`src/utils/pinsUpdateCheck.js`).

Polar alignment (TPPA) is the page `/polar-alignment`, not a tab of the mount. `TppaPage` also opens inside
the NINA dialog, so its layout follows its own width (`@container`), not the screen. TPPA never sends which of the
three points it is at: `src/utils/tppaRun.js` counts them from the status lines, `tppaStore.handleMessage()` holds
the run, also while the page is closed. While it waits for the axis to be turned by hand it ignores a stop unless a
pause follows.
`npm run test:browser -- --tppa` checks both.

Android back button: only through `useBackButton()` (`src/composables/useBackButton.js`), never with a
`backButton` listener of its own - each listener hears every press. `Modal` and `useModalEscape` do it
by themselves; a handler that may be covered returns false while it is not on top (`isOnTop()`).
Up to Android 15 the press arrives in `MainActivity.onBackPressed()`, which passes it on only while
the page listens and asks to close the app otherwise; Android 16 skips that method.

Overlays pick a layer from the `zIndex` scale in `tailwind.config.cjs` (`z-modal`, `z-dialog`, ...),
not a raw number. `Modal` closes on Escape exactly when a backdrop tap would, so
`closeOnBackdropClick="false"` also guards the keyboard. Keep that on any dialog whose close does
more than hide it. In `DialogModal` the windows with a run (autofocus, slew and center) only minimize
while it goes on; ending it has a button of its own.
A page with fixed controls at the lower right reports them through `useControlsClearance()`, so the button of a
minimized window stays clear of them.

Numeric fields use the helper **`NumberInputPicker`** (`src/components/helpers/`), never a raw
`<input type="number">`: it brings the −/+ steppers, clamps to `min`/`max` and opens the touch
picker when `touchOptimized` is on. Traps: `-1` counts as "use default" whenever `min >= -1`,
so pass `:useDefaultSentinel="false"` for plain values; give every instance its own `inputId`
(the default `number-input` collides); `labelKey` is required — it titles the touch picker.
For a field under its own label use `labelPosition="top" wrapperClass="w-full"`. The one
exception is coordinates (see the `setup-wizard` skill).

The `tns-btn` base carries **`w-full`** (only `tns-btn-ghost` opts out with `w-auto`). That is
right for a button that owns its row, but a `tns-btn-*` dropped into a flex row next to other
content claims the whole width and refuses to shrink — the neighbouring text gets squeezed into
a one-word-per-line column instead. Reusing an existing button component in a new layout is the
usual way to hit this. Fix at the call site with **`w-auto!`**; the `!` is required because
Tailwind sorts `w-full` after `w-auto`, so the base would otherwise win. `shrink-0` does not
help — it makes it worse. Same trap for the base `px-4`/`text-sm` when a button has to fit a
cramped row: override with `px-2! text-xs!` (see `ButtonTrackingMode.vue`).

Landscape or portrait comes from `useOrientation()`; in CSS use `landscape:`/`portrait:` or
`:root[data-orientation='landscape']`, never `@media (orientation: …)` or width against height:
with the on-screen keyboard open an upright phone is wider than high.

Haptics: a global click listener (`src/services/globalHaptics.js`) taps every control that
actually does something - `<button>`, `[role=button]`, checkboxes/radios and navbar entries.
Clickable rows and cards, labels, plain links and `<select>` stay silent. Do **not** call
`useHaptics()` in components for press feedback; `tns-btn-danger` gets the stronger tap
automatically, and `data-haptic="light|medium|none"` overrides any of it. `useHaptics()` stays for outcome feedback (`notifySuccess`/
`notifyError`) and non-click gestures.

Drag & drop: every `<draggable>` needs `:fallbackOnBody="true"`. `backdrop-filter` on a parent
creates a containing block for `position: fixed`, which misplaces Sortable.js's ghost on Android
Chrome. Do **not** use `forceFallback: true`.

Long-press on iOS: WebKit has **two** different native menus and they are driven by two
different properties. "Copy / Look Up / Share" with the magnifier is the _text selection_
callout — that one is `-webkit-user-select`. The image/link preview popup is
`-webkit-touch-callout`. `@contextmenu.prevent` stops neither. Both are now switched off
app-wide on `body` in `src/assets/tailwind.css`, with `input`/`textarea`/`[contenteditable]`
opted back into selection (without that, WebKit loses caret placement and paste inside form
fields). Output the user wants to mark and copy carries Tailwind's plain `select-text`
(`PinsTerminalOutput.vue`, `Phd2LogView.vue`) — an element's own
`user-select` beats the inherited `body` value, so no custom utility is needed. Components normally do **not** need to
set either property themselves any more; the older per-component blocks in `moveAxis.vue`,
`NavigationComp.vue`, `ZoomableImage.vue` etc. are redundant leftovers.

The build trap behind it: CSS is minified by lightningcss, which drops every vendor prefix it
thinks the target does not need. With `build.cssTarget` inherited from `build.target:
'esnext'`, **every `-webkit-user-select` was stripped from the bundle** — verifiable with
`grep -c webkit-user-select dist/assets/*.css`. Safari only supports the unprefixed property
from 17.0, so the rules silently did nothing on iOS 16 and older. `vite.config.js` therefore
pins `cssTarget: ['chrome87', 'safari15', 'ios15']` separately from the JS target. Keep both
the prefixed and unprefixed declaration when writing such a rule.

i18n: add new keys to `src/locales/en.json` **only** while implementing, and ask before
generating the other 13 locales — translations are produced in one deliberate batch right
before the commit, never scattered through the work. Until then `i18n:check` reports
`missing (N)` for all 13; that is the expected mid-work state. Every user-facing string
needs an entry. Procedure, checker rules and tooling traps: `.claude/skills/i18n/SKILL.md`.

Targets are Android, iOS and the browser — keep all three working.

Code comments: always write in English, regardless of the language used in the conversation
or commit messages.

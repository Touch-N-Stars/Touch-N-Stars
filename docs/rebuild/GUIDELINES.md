# Connection rebuild: binding rules

The connections between the app and its backends are being rebuilt. In the end the app talks to
the Touch'N'Stars plugin only, plus the PINS daemon, and no longer needs the ninaAPI (Advanced API).

These rules bind every agent and developer in the app repository and the plugin repository. For
connections, backend calls, polling and live state they take precedence over
`docs/AGENT_GUIDELINES.md`, `CLAUDE.md` and the skills. Equipment safety rules always stay in force.

| File                          | Holds                                                 | Read it                                         |
| ----------------------------- | ----------------------------------------------------- | ----------------------------------------------- |
| [STATUS.md](STATUS.md)        | current phase, progress, decisions and open questions | before any work on connections or backend calls |
| [CONTRACT.md](CONTRACT.md)    | the `/api/v3` contract, the only definition of it     | before touching v3 code or its fixtures         |
| [TESTING.md](TESTING.md)      | what every function is tested for, states included    | before calling anything done                    |
| [PLAN.md](PLAN.md) (German)   | phases with their exit criteria, risks                | before starting a phase or an area              |
| [OFFEN.md](OFFEN.md) (German) | what is still missing, handover                       | before continuing the rebuild                   |

## For every task, related to the rebuild or not

1. **No new use of the ninaAPI.** No new `/v2/api` path, no new `/v2/*` socket. A new backend
   function goes into the plugin server under `/api`. If only the ninaAPI can do it, stop and ask.
2. **No new connection type.** No new WebSocket, SignalR hub or EventSource outside
   `src/services/rig/`. Plugins with an API of their own (Perihelion, PlateSolvePlus, AAPA, MCP chat,
   Target Scheduler, Allsky) are not part of the rebuild: the app keeps talking to them directly.
3. **Ask for capabilities, not for the runtime mode.** No new `isPINS` check for something NINA
   could offer too. Host functions (Wi-Fi, updates, time) may keep using it.
4. **Bug fixes on the old paths are welcome.** Fix them where they are; do not migrate on the side.
   A bug you merely come across during the rebuild and that has nothing to do with it is not fixed on the side:
   add it to [FEHLERLISTE.md](FEHLERLISTE.md) (German) with its evidence.

`npm run ratchet:check` catches new URLs and connections (`advancedApiCalls`, `directConnections`), but
not a new action name passed to an existing method: that is up to you and the review. Never raise a limit to get a change through; an exception is a maintainer decision and goes into STATUS.md.

## While the old paths still exist

- The 2 s polling stays the normal case until STATUS.md marks phase 3 as done. After that it is the
  fallback while the event socket is down. Do not remove it earlier.
- The new contract exists on NINA 3.3 or later and on PINS only. The app keeps working with NINA 3.2
  and older plugins until phase 6. Detect v3 by asking `/api/v3/info`, never by comparing versions.
- Every migrated area keeps its old path as an adapter until phase 6. Nothing old is deleted earlier.

## App

- Connection code lives in `src/services/rig/`. Components and stores never open a connection, build
  a URL or start a poller for live state.
- Live state has one writer, `liveState.js`. Components read stores.
- A response or event of a previous rig or session is dropped before it reaches a store.
- v3 commands throw on failure. The resolved `{ Success: false }` envelope of the global axios
  instance belongs to the old paths; do not carry it over.
- Moving to v3 changes no visible behavior. UI changes are a separate pull request.

## Plugin

- One code base for NINA 3.3 (`net10.0-windows`) and PINS (`net10.0`).
- `Server/V3/Core/` references neither NINA nor PINS types and is fully unit tested.
  `Server/V3/Platform/` is the only place that knows the difference between the two.
- `GET` only reads. Whatever changes state, a setting or hardware is `POST`, `PUT` or `DELETE` with a JSON
  body, as CONTRACT.md defines. Do not copy the ninaAPI's `GET` commands into v3. New endpoints outside v3
  follow the same rule; shipped ones stay as they are until the app no longer uses them.
- Device state comes from the NINA mediators in the process, never from the ninaAPI over HTTP.
- One failing device or client never affects another one. No device call and no network send may
  block a NINA callback.
- Read the area in [NINAAPI-V3.md](NINAAPI-V3.md) and its source before you write commands or jobs. It says
  what we take over from the ninaAPI v3 and what we do not.
- Plugins of other developers are reached only through an adapter as [THIRD-PARTY.md](THIRD-PARTY.md) describes.
- Code taken from the ninaAPI keeps its MPL 2.0 header and author. The author gets credit in the
  CHANGELOG.

## Equipment safety

- A command that moves or switches hardware is never repeated automatically, neither after a
  timeout nor after a reconnect.
- Stop and abort never wait behind other traffic. Manual slewing keeps its own socket and the
  server-side dead-man stop.
- Automated tests use fakes or the NINA simulators. Commands to real equipment need the explicit
  go-ahead of the maintainer for that session.
- Mount commands go into a beta only after stop, park protection and a connection loss during a
  slew were checked on real hardware.

## How to work

1. Read STATUS.md. Work only on the current phase; phases 1 and 2 may run in parallel.
2. One area per pull request, one pull request per repository. The plugin side comes first.
3. Change CONTRACT.md and the fixtures first, then the code on both sides. A field or event that is
   not in CONTRACT.md does not exist.
4. Test every function and every state in [TESTING.md](TESTING.md), above all closing and reopening the app, also
   while the function runs. Test what breaks connections: missed event, plugin restart, dead socket, rig switch
   during a request, app in the background.
5. Test every change against a running NINA 3.3 **and** a real PINS host, not against fakes alone. If one
   of the two is not available, the change is not done; say so.
6. An area is done when its tests pass, old and new path delivered the same values on NINA **and**
   PINS, and STATUS.md says so. Fakes do not prove NINA, PINS or hardware behavior: name what was
   not checked.
7. One agent builds, a second one that did not write the code reviews. The reviewer gets the code and
   these rules, not the builder's opinion.
8. Update STATUS.md in the same change: progress, decisions with their date, new open questions.

**Stop and ask the maintainer** before you merge the NINA and PINS branches, raise a minimum version,
delete an old path, add authentication, break the contract, or decide anything listed as open in
STATUS.md.

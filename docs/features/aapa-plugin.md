# AAPA Controller plugin

Status: in progress
Date: 2026-10-04

## Goal

The user can run the AAPA (Astrophilos Automated Polar Alignment) from Touch'N'Stars with the
same features as the AAPA Controller panel in N.I.N.A.: connect the device, watch its state,
move it by hand, calibrate the gear ratios, run the Auto-Pilot together with TPPA and edit
every setting, all from a phone, a tablet or the browser. The polar alignment itself is one
button: it starts TPPA (unless it already runs) and then the Auto-Pilot, and stops TPPA when
the Auto-Pilot ends.

## Scope

- Runtime modes: NINA/WPF only for now (`isPins: false`)
- Surface: new plugin page `src/plugins/aapa/` (tabs: control, calibration, settings, log)
- Backends touched: the AAPA Controller N.I.N.A. plugin's own WebSocket server
  (`AAPAWebSocketServer.cs`, Fleck, `ws://<nina-host>:8081`). No TNS plugin server, Advanced API
  or pinsdaemon endpoint is involved for the device itself. The one-button flow additionally
  drives TPPA over the Advanced API's `/v2/tppa` socket (`src/services/rig/legacy/websocketTppa.js`) with
  the rig-shared TPPA settings (`tppaStore.settings`, start message built by
  `src/utils/tppaStart.js`, shared with the TPPA page).
- Dependency: AAPA Controller plugin with WebSocket server. Protocol v2 (plugin 5.0.0.15) is the
  target; v1 (first WebSocket build) keeps working with the log heuristic and without the
  optional commands. Neither is part of a public
  [AAPA-Controller-Plugin](https://github.com/Blayzer-Astro/AAPA-Controller-Plugin) release yet.

## Non-goals

- No behaviour change on the TPPA page; it only shares the start-message builder now.
- No PINS support in this version.
- No change to the AAPA N.I.N.A. plugin itself; missing protocol features are proposed below.
- No background connection: the socket lives only while the plugin page is open. Leaving the
  page during a run leaves TPPA and the Auto-Pilot running in N.I.N.A.; only the automatic TPPA
  stop needs the page open.

## Acceptance criteria

1. Given N.I.N.A. runs the AAPA plugin with the WebSocket server enabled, when the plugin page
   opens, the status shows "Plugin connected" and the serial port list from the server.
2. Given the server is unreachable, the page names the URL it tried and lists the checks
   (plugin installed, WebSocket enabled and port, firewall); the WebSocket port can be changed
   there and survives an app restart.
3. Given the plugin is connected, when the user picks Auto, a serial port or Wi-Fi + IP and taps
   Connect, the device connects and position X/Y, motion and homed state update live.
4. Nudge, Home, calibration and Auto-Pilot start are disabled while the device is moving, the
   Auto-Pilot runs or a calibration runs; Stop stays available whenever the socket is open.
5. Set home and "Store on AAPA" (EEPROM) ask for confirmation before the command is sent.
6. Editing a setting sends it on blur/Enter; invalid values (wrong type, below minimum) are
   rejected locally and marked; a decimal comma is accepted. A change made in N.I.N.A.'s panel
   shows up in TNS without reloading.
7. When the N.I.N.A. side restarts, the page reconnects on its own and resets the derived
   Auto-Pilot state.
8. Given the device is connected and TPPA is not running, when the user taps "Start polar
   alignment", TPPA starts with the saved TPPA settings and, once the socket acknowledges it, the
   Auto-Pilot starts. If TPPA already runs, only the Auto-Pilot starts.
9. When the Auto-Pilot ends (tolerance reached, cancelled or failed), TPPA is stopped. When TPPA
   is stopped elsewhere, the Auto-Pilot is stopped. Stop stops both.
10. TPPA not acknowledging the start (15 s), the Auto-Pilot not starting (20 s) or TPPA going
    silent for 2 min ends the flow with a message and stops what it started. Manual moves and
    calibration are disabled while the flow runs.
11. Given a protocol v2 server, when the user taps "Stop everything", TNS sends `STOP`,
    `StopAutoPilot` and `CANCEL_CALIBRATION`, and a running one-button flow also stops TPPA.
    The button is hidden on v1 servers, which have no motor stop.
12. Given a protocol v2 server, Home and Set home are also offered per axis (Az/Alt); Set home per
    axis asks for confirmation. A running calibration can be cancelled.
13. Given a protocol v2 server, the status shows the last TPPA error with the total error in
    arcseconds, and during the Auto-Pilot the last correction in steps.
14. Given a server that reports `settings.LastIpAddress`, the Wi-Fi IP field shows that IP and
    follows changes made in N.I.N.A.'s panel; an IP edited in TNS is sent on blur/Enter and
    before Connect, so the panel shows it too. Without the key the field stays local.
15. The Auto-Pilot settings (tolerance, settle time, max iterations, max correction, motion
    timeout) open from a gear button on the polar alignment card, next to the TPPA settings,
    and are no longer on the settings tab.
16. Every user-facing string has an `en.json` key; the other 13 locales come in one batch before
    the commit.

## Dimensions considered

| Dimension        | Applies | Note                                                                                        |
| ---------------- | ------- | ------------------------------------------------------------------------------------------- |
| Runtime modes    | no      | NINA only for now, by decision                                                              |
| Polling          | no      | push-based plugin socket; no NINA state involved, `fetchAllInfos` untouched                 |
| Mobile           | yes     | 48 px targets, 4-tab layout fits 360 px, numeric keyboards via `inputmode`                  |
| i18n             | yes     | `plugins.aapa.*`                                                                            |
| Equipment safety | yes     | every motion is an explicit tap; destructive actions confirm; no retries of commands        |
| Error paths      | yes     | unreachable server, server restart, invalid values (criteria 2, 6, 7)                       |
| Native           | yes     | plain `ws://` to the N.I.N.A. host, same as the existing NINA sockets                       |
| Persistence      | yes     | WebSocket port in `localStorage`; the Wi-Fi IP lives in N.I.N.A. (`LastIpAddress`)          |
| Tests            | yes     | `src/plugins/aapa/utils/__tests__/aapaProtocol.test.js` (payloads, coercion, log heuristic) |

## Auto-Pilot and calibration state

Protocol v2 reports both in `state` (`autoPilotRunning`, `autoPilotIteration`,
`calibrationRunning`). For v1 servers TNS derives them from the log lines
(`deriveFromLog()` in `utils/aapaProtocol.js`): "Auto-Pilot started." / "Iteration N:" set it,
"Auto-Pilot stopped/cancelled/finished" and "Auto-Pilot: …" clear it; the calibration markers
work the same way. A v1 client that connects mid-run does not see the run until the next marker.
`resolveRunState()` lets any server field win over the heuristic; fields are feature-detected on
the payload, never branched on `protocolVersion`.

## Protocol v2 (AAPA plugin 5.0.0.15)

The wishlist handed to Blayzer is implemented:

- `state` carries `protocolVersion: 2`, `supportedCommands`, `autoPilotRunning`,
  `autoPilotIteration` (0 when idle), `lastCorrection: {azSteps, altSteps} | null`,
  `calibrationRunning` and `tppaError: {azErrorDeg, altErrorDeg, totalErrorArcSec, timestamp} | null`.
  `tppaError` is nested, not flat as proposed.
- New commands: `STOP`, `HOME_AZ`, `HOME_ALT`, `RESET_X`, `RESET_Y`, `SEND_SPEED_ACCEL`,
  `CANCEL_CALIBRATION`. `supportedCommands` lists the Auto-Pilot as `START_AUTOPILOT` /
  `STOP_AUTOPILOT`; TNS keeps sending `StartAutoPilot` / `StopAutoPilot`, which the server still
  accepts.
- `settings.LastIpAddress` (string) is reported and accepted by `set`; it is the same setting as
  the IP box in N.I.N.A.'s panel. `ConnectionType` (COM/IP) is not exposed, so TNS preselects
  Wi-Fi only when the connected port is an IP.
- `PolarAlignmentError` and `CorrectionResult` format their numbers with the invariant culture.
  Other log lines still follow the N.I.N.A. culture, so the log parser keeps accepting a decimal
  comma.

### Open points for the plugin author

1. `STOP` only halts the motors; a running Auto-Pilot or calibration starts its next move one
   iteration later. TNS works around it by sending `StopAutoPilot` and `CANCEL_CALIBRATION` too.
2. `SEND_SPEED_ACCEL` ignores the results of the `Set…Async` calls and logs "sent to AAPA" even
   without a connected device; the `Task.Run` body has no try/catch, so failures get lost.
3. `HOME` / `SET_HOME` still fire both axes in parallel without awaiting the first.
4. `AAPACore.StopCalibration()` resets `_errorTcs` without `Interlocked`, unlike the rest of the
   class.
5. The source archive contains three copies of the project; only the innermost
   `nina.plugin.aapa/nina.plugin.aapa` is current.

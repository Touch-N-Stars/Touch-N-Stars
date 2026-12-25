# Contract `/api/v3`

Status: **draft**. Implemented so far: `/info`, `/state`, `/ws/events` and the `camera` topic. Becomes version 1 when the phase 0 prototype has passed.
This file is the only definition of the contract; the plugin and the app both follow it.

## Addresses

All on the port of the Touch'N'Stars plugin server.

| Address                                       | Purpose                                                  |
| --------------------------------------------- | -------------------------------------------------------- |
| `GET /api/v3/info`                            | contract version, plugin version, capabilities           |
| `GET /api/v3/state`                           | the complete current state                               |
| `WS /ws/events`                               | state changes and one-time events                        |
| `POST`, `PUT`, `DELETE /api/v3/<area>/…`      | commands and settings, see [HTTP methods](#http-methods) |
| `GET /api/v3/jobs/<id>`, `DELETE …/jobs/<id>` | read or cancel a long-running job                        |
| `GET /api/v3/images/…`                        | images, streamed, never sent through the event socket    |
| `WS /ws/mount`                                | manual slewing, with a dead-man stop on the server       |

### HTTP methods

The ninaAPI does everything with `GET`, even moving the mount. v3 uses the methods for what they mean:

| Method   | Use                                                                 | Repeating it                   |
| -------- | ------------------------------------------------------------------- | ------------------------------ |
| `GET`    | read; **never** changes state, a setting or hardware                | always harmless                |
| `POST`   | carry out an action or create something: slew, start, connect       | protected by the `requestId`   |
| `PUT`    | set a value to exactly what is sent: a setting, a target, a profile | same result                    |
| `DELETE` | remove something or cancel a job                                    | same result, `404` is no error |

- Values of `POST` and `PUT` are in a JSON body with their real types (`true`, `-10`), never in the address.
  Query parameters only filter or shape a `GET`, e.g. the size of an image.
- Names in addresses are lower case with hyphens. The area is a noun, the action a verb:
  `POST /api/v3/mount/park`, `PUT /api/v3/camera/dew-heater`.
- Turning something on or off is one `PUT` with the wanted value. There is no "toggle": a repetition would
  undo it.
- A wrong method answers `405` with an `Allow` header.
- Answers of `GET` carry `Cache-Control: no-store`; images with a fixed address may be cached.

`/info` answers `contractVersion` (integer, 0 while this is a draft), `pluginVersion` and `capabilities`.

## State

```json
{
  "session": "b1f0c2",
  "seq": 4812,
  "capabilities": { "nativeGuider": true, "guideCamera": true, "livestack": false },
  "topics": {
    "camera": { "Connected": true, "Temperature": -9.8 },
    "mount": { "Connected": true },
    "dialogs": [],
    "jobs": []
  }
}
```

- `session` is a new random value on every start of the plugin.
- `seq` is the number of the last event contained in this state.
- A topic whose device could not be read has a single field `error` with `code` and `message`. The app
  treats the device as unknown, not as disconnected. The other topics are not affected.
- A topic that is missing is not known yet, which is normal right after the start of the plugin.
- A field without a value is left out. A new version of a topic replaces the old one completely; the app
  never merges the two.
- NaN and infinity are sent as the strings `"NaN"`, `"Infinity"` and `"-Infinity"`.
- Device field names stay as the ninaAPI delivers them, so stores and components need not move at
  the same time.

## Events

```json
{ "session": "b1f0c2", "seq": 4813, "topic": "camera", "type": "changed", "data": {} }
```

- `seq` increases by exactly one per event, for all clients alike.
- `changed` carries the **whole** topic, never a partial update. It is sent on a real change only, at
  most once per second and topic, and always ends with the latest value.
- Every other type is a one-time event (image saved, job failed, dialog opened). One-time events are
  never merged or skipped.
- The order of a topic change and a one-time event of the same moment is not defined, only `seq` counts.
- A heartbeat is sent as the first message after connecting and then every 5 s: `{ "session", "seq", "type": "heartbeat" }`. It repeats the last
  `seq` and does not use up a number.
- A client whose queue is full is disconnected. Events are never dropped silently.

## Connecting

1. Read `/info`. Without a v3 answer the app uses the old paths.
2. Open `/ws/events`, wait for the first message and buffer what arrives.
3. Read `/state` and write it to the stores.
4. Drop buffered events with a `seq` up to that of the state, apply the rest in order, go live.

The app starts again at step 2 on a different `session`, a gap in `seq` (also when a heartbeat has a higher
`seq` than the last applied event), a reconnect and when it
returns from the background. After 12 s without any message the socket counts as dead: the app
reads `/state` every 2 s until the socket is back.

One-time events missed during a gap are not sent again. Whatever must survive a gap therefore has to
be part of the state: open dialogs, running and recently finished jobs, the last image.

## Commands and jobs

- The body carries a `requestId` chosen by the client. The plugin executes the same `requestId` once
  and answers a repetition with the first result.
- A command that finishes quickly answers `200` with its result. A long one answers `202` with
  `{ "jobId": "af-17" }` and continues when the app closes.
- A job has a `state`: `running`, `succeeded`, `failed` or `canceled`. Progress and result arrive in
  the `jobs` topic.
- The resulting device state arrives as an event. The app does not assume it from the answer.

## Errors

Errors use real HTTP status codes with `{ "code": "camera.notConnected", "message": "…" }`. `code` is
stable and is what the app translates; `message` is for logs.

| Status | Meaning                                                             |
| ------ | ------------------------------------------------------------------- |
| `400`  | invalid input                                                       |
| `404`  | unknown address, job or image                                       |
| `405`  | wrong method; `Allow` names the right ones                          |
| `409`  | not possible in the current state, e.g. mount parked, not connected |
| `500`  | unexpected error in the plugin or in NINA                           |
| `501`  | capability not available on this rig                                |

Codes used by every area: `request.unknownAddress` (404), `request.methodNotAllowed` (405), `request.invalid` (400),
`server.unexpected` (500) and `<topic>.readFailed` inside a topic.

## Topics

### `camera`

The fields of `/v2/api/equipment/camera/info` of the ninaAPI of the same platform, with these definitions:

| Field               | Definition                                                                                   |
| ------------------- | -------------------------------------------------------------------------------------------- |
| `TargetTemp`        | target temperature of NINA's cooling control; `TemperatureSetPoint` is what the camera holds |
| `TempChangeRunning` | a cooling or warming ramp is running; PINS only, left out on NINA                            |
| `AtTargetTemp`      | NINA: temperature equals the set point. PINS: cooler on, no ramp running, within 1 °C        |
| `HasBattery`        | the real value; the ninaAPI always says false                                                |
| `ExposureEndTime`   | UTC                                                                                          |

## Changing the contract

- Adding a field, topic, event type or capability is compatible. Receivers ignore what they do not know.
- Removing or renaming something, or changing its meaning, unit or type, breaks the contract. That
  needs a new contract version and a maintainer decision.
- Every topic, event and error has a JSON fixture. The plugin tests its output against it and the
  fake backend of the app serves it. The fixtures are created in phase 0 and live once, in the app
  repository.
- Units and time zones are named here as soon as a topic is specified. Times are UTC in ISO 8601.

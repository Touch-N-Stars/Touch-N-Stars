# Contract `/api/v3`

Status: **draft**. Implemented so far: `/info`, `/state`, `/ws/events`, the [topics](#topics) of the devices, [dialogs, messages and progress](#dialogs-messages-and-progress), the [running work](#running-work), [jobs](#jobs) and the [commands of the devices](#device-commands) except camera, mount, guider and flat device beyond connecting, [the way to the ninaAPI](#the-ninaapi) and [manual slewing](#manual-slewing-wsmount). Becomes version 1 when the phase 0 prototype has passed.
This file is the only definition of the contract; the plugin and the app both follow it.

## Addresses

All on the port of the Touch'N'Stars plugin server.

| Address                                       | Purpose                                                                       |
| --------------------------------------------- | ----------------------------------------------------------------------------- |
| `GET /api/v3/info`                            | contract version, plugin version, capabilities                                |
| `GET /api/v3/state`                           | the complete current state                                                    |
| `WS /ws/events`                               | state changes and one-time events                                             |
| `POST`, `PUT`, `DELETE /api/v3/<area>/…`      | commands and settings, see [HTTP methods](#http-methods)                      |
| `GET /api/v3/jobs/<id>`, `DELETE …/jobs/<id>` | read or cancel a long-running job                                             |
| `GET /api/v3/images/…`                        | images, streamed, never sent through the event socket                         |
| `WS /ws/mount`                                | [manual slewing](#manual-slewing-wsmount), with a dead-man stop on the server |
| `/api/nina/…`                                 | `/v2/api/…` of the ninaAPI, until phase 6, see [the ninaAPI](#the-ninaapi)    |
| `WS /ws/nina/socket`, `/ws/nina/tppa`         | `/v2/socket` and `/v2/tppa` of the ninaAPI                                    |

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

`/info` answers `contractVersion` (integer, 0 while this is a draft), `pluginVersion` and `capabilities`. A capability
that is false or missing means that this rig does not have it; its topics never appear and its commands answer `501`.

| Capability       | Meaning                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------ |
| `nativeGuider`   | the guider built into PINS                                                                             |
| `guideCamera`    | the second camera, topic `guidecamera`                                                                 |
| `messages`       | the topic `messages`; PINS only, NINA does not hand its messages over                                  |
| `progress`       | the topic `progress`; PINS only, NINA does not hand its progress over                                  |
| `ninaApi`        | `/api/nina` and `/ws/nina` exist. It does not say that the ninaAPI is installed or running             |
| `manualSlew`     | `/ws/mount` exists                                                                                     |
| `manualSlewRate` | true: every `move` of `/ws/mount` names its `rate` (NINA). false: the rate is chosen beforehand (PINS) |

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
  the same time. Fields this contract defines itself start with a lower case letter.

## Events

```json
{ "session": "b1f0c2", "seq": 4813, "topic": "camera", "type": "changed", "data": {} }
```

- `seq` increases by exactly one per event, for all clients alike.
- `changed` carries the **whole** topic, never a partial update. It is sent on a real change only, at
  most once per second and topic, and always ends with the latest value.
- Every other type is a one-time event (image saved). One-time events are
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
be part of the state: open dialogs, the last messages, running and recently finished jobs, the last image.

## Commands and jobs

- The body carries a `requestId` chosen by the client, a text that is new for every command. The plugin executes the same
  `requestId` once and answers a repetition with the first result, also when that was an error or is still being worked on.
  So a user who tries again needs a new `requestId`. A `requestId` that was used for a different command answers `400`.
  The plugin remembers the last 1000 and forgets them when it restarts.
- A body has at most 64 KB, a `requestId` or a name in it, such as that of a button, at most 200 characters. More answers `400`.
- A command that finishes quickly answers `200` with its result, `{}` if there is none. A long one answers `202` with
  `{ "jobId": "b1f0c2d4e6a8-1" }` and continues when the app closes, see [jobs](#jobs).
- A command that moves or switches hardware is never repeated by itself, neither by the app nor by the plugin.
- The resulting device state arrives as an event. The app does not assume it from the answer.

## Errors

Errors use real HTTP status codes with `{ "code": "camera.notConnected", "message": "…" }`. `code` is
stable and is what the app translates; `message` is for logs.

| Status | Meaning                                                             |
| ------ | ------------------------------------------------------------------- |
| `400`  | invalid input                                                       |
| `404`  | unknown address, job or image; dialog that is not open              |
| `405`  | wrong method; `Allow` names the right ones                          |
| `409`  | not possible in the current state, e.g. mount parked, not connected |
| `500`  | unexpected error in the plugin or in NINA                           |
| `501`  | capability not available on this rig                                |

Codes used by every area: `request.unknownAddress` (404), `request.methodNotAllowed` (405), `request.invalid` (400),
`server.unexpected` (500) and `<topic>.readFailed` inside a topic. Those of all devices are in [device commands](#device-commands).

### Jobs

Everything that takes longer than an answer may. The topic `jobs` is a list of the running and the recently finished ones, the oldest first, empty if
there are none.

| Field                  | Definition                                                                         |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `id`                   | contains the `session`, so an id of before a restart is never a job of today       |
| `type`                 | area and command, such as `focuser.move`                                           |
| `state`                | `running`, `succeeded`, `failed` or `canceled`                                     |
| `startedAt`, `endedAt` | `endedAt` once it has ended                                                        |
| `progress`             | only while it runs and only for jobs that define one; none of the jobs so far does |
| `result`               | only with `succeeded` and only for jobs that define one                            |
| `error`                | only with `failed`: `code` and `message` as in [errors](#errors)                   |

- `GET /api/v3/jobs/<id>` answers one of them, `DELETE /api/v3/jobs/<id>` cancels it. `DELETE` takes no body and answers `{}` at once; the job is over
  when the topic says so. Canceling one that has ended changes nothing. It may end as `succeeded` if it was done before the cancellation arrived.
- **Any** client may cancel a job, and all see it. On the computer it can be stopped as well: `canceled` does not say by whom.
- A finished job stays for 2 minutes, the last one of each `type` for 12 hours: an app that was closed still learns how it ended. After a restart of the
  plugin the list is empty, although NINA may still be at work; the topic of the device tells.
- The topic can be ahead of the answer with the `jobId`, and a short job may only ever be seen as finished.
- Every job ends. After a time far above what it needs it is stopped and fails with `<area>.timeout`. A driver that does not react to a cancellation for 10 s is no
  longer waited for; until it returns its device stays `busy`, except for a command that replaces: that one starts beside it. Only `dome.close` waits
  for `dome.home` and `dome.park` until they have really returned. Canceling an autofocus takes up to
  3 minutes, as NINA moves the focuser and the filter back first; the job is `running` until then.
- A job of the dome is not canceled while that would stop a closing shutter, see [dome commands](#dome-commands). `DELETE` answers `dome.shutterClosing` then, and a
  timeout ends only the job: the dome goes on and stays `busy`.

Two jobs never use the same device. The second one answers `<area>.busy`, except where a newer command replaces the one before: that one ends as `canceled`.

| Job                                         | Uses                                              | Is replaced by                                   | Refused while NINA is busy (1) |
| ------------------------------------------- | ------------------------------------------------- | ------------------------------------------------ | ------------------------------ |
| `<topic>.connect`, `.disconnect`, `.rescan` | the connection of this device, not the device     | -                                                | no                             |
| `filterwheel.changeFilter`                  | filter wheel; the focuser too with filter offsets | -                                                | yes                            |
| `focuser.move`                              | focuser                                           | itself                                           | yes                            |
| `focuser.autofocus`                         | focuser, camera, filter wheel, rotator            | -                                                | yes                            |
| `rotator.move`, `rotator.moveMechanical`    | rotator                                           | each other                                       | yes                            |
| `dome.open`                                 | shutter; not with `dome.park` or `dome.home`      | `dome.close`                                     | no                             |
| `dome.close`                                | shutter; begins after `dome.park` has ended       | -                                                | no                             |
| `dome.slew`, `dome.sync`                    | dome                                              | each other, `dome.home`, `dome.park`             | no                             |
| `dome.home`                                 | dome; if it has a shutter, not with `dome.open`   | itself, the two above, `dome.park`, `dome.close` | no                             |
| `dome.park`                                 | dome; if it has a shutter, not with `dome.open`   | only without a shutter: the three above, itself  | no                             |
| `dome.follow`                               | following                                         | itself                                           | no                             |
| `switch.set`                                | this one switch                                   | itself                                           | no                             |

(1) While an autofocus is running, whoever started it, or the shutdown at the end of the night or another activity of the plugin that uses the device. The `message`
names it. A running sequence is no reason: users focus by hand while it waits for an answer. What else somebody does by hand in NINA at the same moment is not noticed.
If NINA logs errors only, the end of an autofocus that was started elsewhere and failed is not noticed, and the devices stay `busy` for up to 30 minutes.

| Code                | Status | Meaning                                                                 |
| ------------------- | ------ | ----------------------------------------------------------------------- |
| `jobs.notFound`     | `404`  | no such job, it ended too long ago, or it belongs to a previous session |
| `jobs.cannotCancel` | `409`  | NINA has no way to stop it: `<topic>.rescan` and `<topic>.disconnect`   |

Fixtures: `topics/jobs.<state>.json`.

## Topics

One topic per device: `camera`, `guidecamera`, `mount`, `focuser`, `filterwheel`, `rotator`, `dome`, `switch`,
`flatdevice`, `weather`, `safetymonitor` and `guider`. Each has the fields and values of
`/v2/api/equipment/<topic>/info` of the ninaAPI of the same platform. The sections below name the units and
everything that is defined differently.

For all of them:

- **Only `Connected` tells whether a device is connected.** It is always there. The presence or the value of any other
  field says nothing about it, and while `Connected` is false no other field may be relied on. The one exception is
  `AvailableFilters` of the filter wheel, which comes from the profile.
- Before the first connection and after the user has disconnected, the other fields have the defaults of NINA (`false`,
  0, `"NaN"`, the first name of a list) or are left out, like `Name` and `DeviceId`.
- After a lost connection (cable, driver, power) NINA only turns `Connected` to false. The other fields, `Name` and
  `DeviceId` included, keep their last values or have what the driver still answers, until the user disconnects or
  reconnects. The few fields that are always left out while `Connected` is false say so below.
- The values are those of NINA's last poll, by default every 2 s and a setting of the user. A command may show its
  effect one poll later.
- Fixtures: `topics/<topic>.connected.json`, `.disconnected.json` and `.error.json`, with `.nina` or `.pins` before
  `.json` where the platforms differ.

### `camera`

With these definitions:

| Field               | Definition                                                                                   |
| ------------------- | -------------------------------------------------------------------------------------------- |
| `TargetTemp`        | target temperature of NINA's cooling control; `TemperatureSetPoint` is what the camera holds |
| `TempChangeRunning` | a cooling or warming ramp is running; PINS only, left out on NINA                            |
| `AtTargetTemp`      | NINA: temperature equals the set point. PINS: cooler on, no ramp running, within 1 °C        |
| `HasBattery`        | the real value; the ninaAPI always says false                                                |
| `ExposureEndTime`   | UTC                                                                                          |

### `guidecamera`

The second camera of PINS, with the fields of `camera` on PINS. Only there if the capability `guideCamera` is true;
NINA has no such topic.

### `mount`

| Field                                                                     | Definition                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RightAscension`, `SiderealTime`                                          | hours                                                                                                                                                                                                                                                                  |
| `Declination`, `Altitude`, `Azimuth`, `SiteLatitude`, `SiteLongitude`     | degrees; east and north are positive                                                                                                                                                                                                                                   |
| `SiteElevation`                                                           | m                                                                                                                                                                                                                                                                      |
| `EquatorialSystem`                                                        | epoch of `RightAscension` and `Declination`: `JNOW`, `J2000`, `B1950`, `J2050`                                                                                                                                                                                         |
| `Coordinates`, `TargetCoordinates`                                        | `RA` in hours, `RADegrees` and `Dec` in degrees, `RAString`, `DecString` and their own `Epoch`; the target is left out while there is none                                                                                                                             |
| `DateTime` in both                                                        | **differs**: the moment NINA last reported the mount, by the clock of the computer and not of the mount; `Now` and `UtcNow` are the same UTC time. The ninaAPI delivers the time of the request and `Now` as local time                                                |
| `UTCDate`                                                                 | the clock of the mount. **Differs**: always UTC, also if the driver does not say so, and left out if it has none, where the ninaAPI delivers the year 1                                                                                                                |
| `TimeToMeridianFlip`                                                      | hours; 24 while the mount does not track                                                                                                                                                                                                                               |
| `SideOfPier`, `TargetSideOfPier`                                          | `pierEast`, `pierWest`, `pierUnknown`                                                                                                                                                                                                                                  |
| `TrackingMode`                                                            | `Sidereal`, `Lunar`, `Solar`, `King`, `Custom`, `Stopped`; always left out while `Connected` is false. From NINA's last poll, while the ninaAPI asks the driver                                                                                                        |
| `TrackingRate`                                                            | **differs**: always left out while `Connected` is false; `TrackingMode`, and with a custom rate `CustomRightAscensionRate` (seconds of right ascension per sidereal second) and `CustomDeclinationRate` (arcseconds per second). An empty object in the ninaAPI, a bug |
| `PrimaryAxisRates`, `SecondaryAxisRates`                                  | **differs**: ranges of the allowed speeds, `Minimum` and `Maximum` in degrees per second. Empty objects in the ninaAPI, the same bug                                                                                                                                   |
| `GuideRateRightAscensionArcsecPerSec`, `GuideRateDeclinationArcsecPerSec` | arcseconds per second                                                                                                                                                                                                                                                  |

### `focuser`

| Field                                               | Definition                   |
| --------------------------------------------------- | ---------------------------- |
| `Position`                                          | steps                        |
| `StepSize`                                          | µm                           |
| `Temperature`                                       | °C; `"NaN"` without a sensor |
| `CanReverse`, `Reverse`, `CanSetMaxStep`, `MaxStep` | PINS only, left out on NINA  |

### `filterwheel`

| Field              | Definition                                                                                                                    |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `SelectedFilter`   | `Name` and `Id`; left out while it is unknown and always while `Connected` is false                                           |
| `AvailableFilters` | `Name` and `Id` of the filters in the active profile, without a filter wheel too; a change of the profile is reported at once |
| `Id`               | position in the wheel, counted from 0                                                                                         |

### `rotator`

`Position`, `MechanicalPosition` and `StepSize` in degrees. `Position` is the position on the sky once `Synced` is true.

### `dome`

| Field                                   | Definition                                                                                                                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ShutterStatus`                         | `ShutterOpen`, `ShutterClosed`, `ShutterOpening`, `ShutterClosing`, `ShutterError`, `ShutterNone`                                                                                                 |
| `Azimuth`                               | degrees                                                                                                                                                                                           |
| `Altitude`, `AltitudeDMS`               | degrees. **Differs**: the real value; the ninaAPI forgets to copy it and always says `"NaN"`                                                                                                      |
| `ApplicationFollowing`, `FollowingType` | **differs**: the real values; the ninaAPI always says false and never "via N.I.N.A.". `FollowingType` is in NINA's language. Both come from the last poll and can lag behind `IsFollowing` by one |
| `IsFollowing`, `IsSynchronized`         | whether NINA lets the dome follow the mount, and whether it has caught up; a change is reported at once                                                                                           |

### `switch`

`WritableSwitches` and `ReadonlySwitches`, both left out until the first connection and after the user has disconnected.
Every switch has `Id`, `Name`, `Description` and `Value`; a writable one also `Minimum`, `Maximum`, `StepSize` and
`TargetValue`, the value last requested. The device defines the units. An `Id` is unique within its list only.

### `flatdevice`

| Field                                          | Definition                                                                 |
| ---------------------------------------------- | -------------------------------------------------------------------------- |
| `CoverState`                                   | `Unknown`, `NeitherOpenNorClosed`, `Closed`, `Open`, `Error`, `NotPresent` |
| `Brightness`, `MinBrightness`, `MaxBrightness` | in the steps of the device, no common unit                                 |
| `LocalizedCoverState`, `LocalizedLightOnState` | texts in NINA's language                                                   |

### `weather`

A value the station does not deliver is `"NaN"`.

| Field                                       | Unit                                     |
| ------------------------------------------- | ---------------------------------------- |
| `Temperature`, `DewPoint`, `SkyTemperature` | °C                                       |
| `Humidity`, `CloudCover`                    | %                                        |
| `Pressure`                                  | hPa                                      |
| `RainRate`                                  | mm/h                                     |
| `WindSpeed`, `WindGust`                     | m/s                                      |
| `WindDirection`                             | degrees, 0 = north, clockwise            |
| `SkyBrightness`                             | lux                                      |
| `SkyQuality`                                | magnitudes per square arcsecond          |
| `StarFWHM`                                  | arcseconds                               |
| `AveragePeriod`                             | hours over which the values are averaged |

### `safetymonitor`

`IsSafe` counts only while `Connected` is true: after a lost connection it may still be true. A safety monitor that is not
connected has to be treated as not safe.

### `guider`

| Field           | Definition                                                                                                                                                                                                                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `State`         | what the guider is doing, in the words of the guider; a change is reported at once. PHD2 and the native guider of PINS use those of PHD2 (`Guiding`, `Paused`, `LostLock`, `Stopped` …), other guiders have their own, and it may be an empty string. **Differs**: always left out while `Connected` is false |
| `PixelScale`    | arcseconds per pixel of the guide camera                                                                                                                                                                                                                                                                      |
| `RMSError`      | `RA`, `Dec`, `Total`, `PeakRA` and `PeakDec`, each with `Pixel` and `Arcseconds`. **Differs**: always left out while `Connected` is false                                                                                                                                                                     |
| `LastGuideStep` | `RADistanceRaw` and `DECDistanceRaw` in pixels of the guide camera, `RADuration` and `DECDuration` in ms. Left out before the first step. **Differs**: always left out while `Connected` is false; the ninaAPI for NINA keeps the last step                                                                   |

NINA does not poll guiders: a `changed` event follows a guide step, a change of `State` or connecting and disconnecting.
Steps faster than one per second are merged like every other change, and a step with exactly the values of the last one is
no event. This topic is therefore not a complete record of the steps; a guiding graph that needs one needs its own source.

## Dialogs, messages and progress

Three lists, always complete. An empty list means that there is nothing. Fixtures: `topics/<topic>.open.json`, with `.nina` or
`.pins` before `.json` where the platforms differ, `topics/<topic>.error.json` and `commands/dialogs.<command>.json`.

### `dialogs`

The dialogs and message boxes that are open in NINA right now, the oldest first. A dialog that is answered, on the computer or by any
client, or that closes by itself, is no longer in the list. There is no one-time event for opening or closing: the list is
in the state, and dialogs are told apart by their `id`. The plugin looks twice a second.

| Field           | Definition                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`            | text; never given to another dialog, not even after a restart                                                                                                                                                                                                                                                                                                                                                    |
| `type`          | what kind of dialog it is: the .NET type of its content, the same on NINA and PINS, e.g. `NINA.Core.MyMessageBox.MyMessageBox` for a message box                                                                                                                                                                                                                                                                 |
| `title`         | in NINA's language                                                                                                                                                                                                                                                                                                                                                                                               |
| `text`          | the question or message, or what is being done at the moment; left out if there is none. On NINA the texts of an unknown dialog are collected from its window, one per line, unless it has more than 20 of them                                                                                                                                                                                                  |
| `buttons`       | those that can be pressed now, each with `id`, `text`, `isDefault` and `isCancel`. NINA often marks neither, for example in the message box of a sequence, so a client shows all buttons with their text and never guesses which one goes on. An `id` is unique within its dialog and keeps its meaning while the dialog is open. `text` is in NINA's language, on PINS in English. On NINA at most the first 20 |
| `canClose`      | `close`, see below, is possible now. False for message boxes: PINS has nothing to close them with, and the X they have on NINA is the same as `No` or `Cancel`                                                                                                                                                                                                                                                   |
| `plateSolving`  | with `type` `NINA.WPF.Base.ViewModel.PlateSolvingStatusVM` only                                                                                                                                                                                                                                                                                                                                                  |
| `meridianFlip`  | with `type` `NINA.WPF.Base.ViewModel.MeridianFlipVM` only                                                                                                                                                                                                                                                                                                                                                        |
| `manualRotator` | with `type` `NINA.Equipment.Equipment.MyRotator.ManualRotator` only                                                                                                                                                                                                                                                                                                                                              |

- `plateSolving.solves`: the results so far, the oldest first, each with `time`, `success`, `rotation` (position angle, degrees) and,
  once it was compared with the target, `raError`, `decError`, `distance` (arcseconds) and `bearing` (degrees).
- `meridianFlip`: `remainingSeconds` of the current waiting time and `steps`, each with `id`, `title` (in NINA's language),
  `finished` and `isCurrent`.
- `manualRotator`: `position`, `targetPosition` and `rotation`, the angle still to turn, in degrees; `direction` in NINA's language.

On NINA a modal dialog blocks the windows that were open before it, for the mouse and for v3 alike: as long as it is open, they have no
`buttons` and `canClose` is false. So a client shows the newest dialog first and lets it be answered before the others.

Windows of Windows itself, such as those for choosing a file, are not in the list, but they block the others as well. PINS closes a message box after 5 minutes with
its default button. PINS lists every button of a dialog, because it does not know which of them can be pressed at the moment.

Until phase 6 the old dialog hub of PINS stays open for older apps. The plugin does not know about its answers: if one arrives there at the
same moment as one through v3, both may be carried out, or v3 answers `200` although the other one counted.

| Command                            | Body                             | Does                                          |
| ---------------------------------- | -------------------------------- | --------------------------------------------- |
| `POST /api/v3/dialogs/<id>/answer` | `requestId`, `button` (its `id`) | presses this button                           |
| `POST /api/v3/dialogs/<id>/close`  | `requestId`                      | the same as the close button in the title bar |

Both answer `200` with `{}` once the button is pressed. Whether that closes the dialog is up to the dialog: some have buttons
that only do something. What the button started may still be running. There is no command for "the current dialog" or for all of them.

`close` is not harmless. What it means is up to the dialog, on NINA and PINS alike, so a client says so before it offers it:

- Meridian flip: cancels the flip like its `Cancel` button. The sequence goes on, and what was switched off for the flip, such as
  tracking and guiding, is **not** switched on again.
- The message box instruction of a sequence (`type` `NINA.Sequencer.SequenceItem.Utility.MessageBoxResult`): the sequence goes on, as with
  `Continue`.
- Plate solving: only the window goes, the solving continues.

| Error                   | Status | Meaning                                                                                                       |
| ----------------------- | ------ | ------------------------------------------------------------------------------------------------------------- |
| `dialogs.notOpen`       | `404`  | not open, or not any more: somebody else was faster, it closed by itself, or it belongs to a previous session |
| `dialogs.noSuchButton`  | `409`  | the dialog has no such button, or it cannot be pressed at the moment                                          |
| `dialogs.cannotClose`   | `409`  | `canClose` is false, so it has to be answered                                                                 |
| `dialogs.beingAnswered` | `409`  | another command is pressing a button of this dialog right now                                                 |
| `dialogs.notResponding` | `500`  | NINA's user interface did not react for 5 s. The button was not pressed and will not be pressed later         |

After any of these errors nothing was pressed. After `server.unexpected` that is not certain.

### `messages`

What NINA shows as a notification for a while. Only with the capability `messages`. The last 50 since the plugin was started, the oldest
first.

| Field            | Definition                                           |
| ---------------- | ---------------------------------------------------- |
| `id`             | number; grows with every message of a session        |
| `time`           | when it was shown                                    |
| `type`           | `information`, `success`, `warning`, `error`         |
| `title`          | left out for most messages                           |
| `text`           | in NINA's language                                   |
| `displaySeconds` | how long NINA wants it to be shown; 86400 for errors |

A client pops up a message only if its `id` is higher than the last one it has seen in the same `session`. What the first state after the start of
the client or after a new `session` contains counts as seen: it may be listed, but does not pop up. That way a message that arrived during a gap is
shown once and an old one never again. There is no one-time event.
After a long gap in the same `session` it pops up only the newest 3 of the new ones; the others are just in the list.

### `progress`

What NINA is working on, as in its status bar. Only with the capability `progress`. Sorted by `source`. An entry disappears when the work is
done. For display only: a client must not conclude from it whether a job runs or has succeeded.

| Field    | Definition                                                                                                                                                                                                                                                                                                                              |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `source` | who reports; unique in the list                                                                                                                                                                                                                                                                                                         |
| `time`   | of the last report                                                                                                                                                                                                                                                                                                                      |
| `lines`  | one to three, each with its `slot` (1 to 3) and `text` in NINA's language. A slot keeps its place when another one is empty, so a client can tell the lines apart by it. `value` and `max` are left out if the progress is not known; `value / max` is the share that is done, `max` is greater than 0, and 1 if NINA counts in percent |

Like every topic it changes at most once per second. Steps in between are skipped, the last one is not.

## Running work

What the rig is working on: `sequence`, `autofocus`, `flats` and `images`. Four objects that are always there, the same on NINA and
PINS, so the fixtures have no platform in their name: `topics/<topic>.<state>.json`, `events/images.saved.json`. There is no
`"NaN"` in them; an unknown value is left out.

The plugin only watches. After a restart of the plugin, or of NINA, some of it is gone; the sections say what.

### `sequence`

What changes while a sequence of the advanced sequencer runs. Its content, with names, settings and order, is **not** in here: it stays a
request, until phase 6 `GET /api/sequence/current`. The simple sequencer is not covered. The plugin looks twice a second.

| Field              | Definition                                                                                                                                                                                                                                    |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `loaded`           | there is a sequence with at least one item, trigger or condition. False for the empty one NINA shows after its start                                                                                                                          |
| `running`          | NINA is executing it                                                                                                                                                                                                                          |
| `revision`         | text; changes when something was added, removed, moved or loaded. The `Revision` of the content. Left out, like everything below, while NINA has no sequence at all                                                                           |
| `targetCount`      | number of targets, disabled ones included. A target within another one does not count                                                                                                                                                         |
| `target`           | the target being worked on: `id`, `name` and `number`, counted from 1 in the order of the sequence. Left out between two targets                                                                                                              |
| `runningItems`     | the innermost items and triggers that run, each with `id`, `name` and `type`, its .NET type. Several only if they run side by side. A container is in the list only while nothing in it runs. What a trigger does shows as the trigger itself |
| `activeConditions` | the conditions of all running containers, from the outside in, with the same three fields. Disabled ones are left out                                                                                                                         |
| `status`           | object, `id` → status: `RUNNING`, `FINISHED`, `FAILED`, `SKIPPED`, `DISABLED`. An item that is missing has not run yet (`CREATED`)                                                                                                            |
| `values`           | object, `id` → values that change by themselves, for example of a loop or a waiting time, see below                                                                                                                                           |

- An `id` is the `Id` of the content, for items, triggers and conditions alike. It is valid for this `session` as long as the item is there.
- A client loads the content when `revision` differs from that of the content it has, and with a new `session`. An id it does not know
  means the same: its content is out of date. A changed name or setting does **not** change `revision`.
- NINA has no progress for a single item. An exposure can be counted down with `ExposureEndTime` of the `camera`, and
  on PINS `progress` shows what is being done.

The fields in `values` have the names of NINA; they are read from every item, trigger and condition that has them, those of plugins included.

| Field                                                                                    | Definition                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Iterations`, `CompletedIterations`                                                      | of a loop                                                                                                                                                                                                                                         |
| `remainingUntil`                                                                         | when a countdown that is going on will end. The client calculates the time left, no event is sent for it                                                                                                                                          |
| `RemainingTime`                                                                          | text `hh:mm:ss`; a countdown that stands still. There is either this or `remainingUntil`. **Differs**: a day and more is counted in hours, such as `49:30:00`, where `/api/sequence/status` drops the days; other fields with a duration likewise |
| `CurrentAltitude`, `TargetAltitude`                                                      | degrees, with one decimal                                                                                                                                                                                                                         |
| `expectedAt`                                                                             | when the altitude will be reached, to the minute; left out once it is, or if it never will be                                                                                                                                                     |
| `ExpectedTime`                                                                           | the same as NINA shows it: text in the time zone and the language of NINA, such as `03:12`, or a word that says that it is reached. **Differs**: without the hourglass NINA adds while it calculates                                              |
| `CurrentMoonIllumination`, `UserMoonIllumination`                                        | %, one decimal for the first; the second is the limit the user has set                                                                                                                                                                            |
| `InterruptReason`                                                                        | text; what it means if this condition ends early                                                                                                                                                                                                  |
| `CurrentIllumination`, `TargetIllumination`, `TargetTime`, `ExpectedTimeStr`, `Progress` | only of plugins: text of at most 200 characters, a number with at most four decimals, true or false, or a time. Lists and objects are left out, they are part of the content                                                                      |

### `autofocus`

The run that is going on and how the last one ended, for the autofocus of NINA and Hocus Focus alike.

| Field     | Definition                                                                                                                                           |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `running` | false as soon as the result is known. NINA may still be busy after that: moving the focuser back, changing the filter, starting to guide again       |
| `run`     | only while `running` is true: `startedAt`, `startedBy`, `attempt` (from 1; NINA starts again if a result looks bad) and the `points` of this attempt |
| `lastRun` | the last one that ended; left out if there is none. Stays while the next one runs                                                                    |

| Field of `lastRun`                | Definition                                                                                                                                                                                                                                                                                                        |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `result`                          | `succeeded`, `failed` or `canceled`. **Left out if nobody saw the end**, see below: a client must not take that for a success                                                                                                                                                                                     |
| `message`                         | why it failed, as in NINA's log, usually in English, at most 300 characters                                                                                                                                                                                                                                       |
| `startedAt`, `endedAt`            | `startedAt` is left out if the plugin was started later                                                                                                                                                                                                                                                           |
| `startedBy`                       | `sequence`, its triggers and meridian flip included; `app`, a client of the plugin; `filterOffsets`, the measurement of the filter offsets. Left out if not known, such as on the computer                                                                                                                        |
| `position`, `value`               | the focus found. Only with `succeeded`, and without a `result` if the run is known from its report alone                                                                                                                                                                                                          |
| `initialPosition`, `initialValue` | before the run; the value only if NINA measured it                                                                                                                                                                                                                                                                |
| `temperature`, `filter`           | °C, and the filter used for the run                                                                                                                                                                                                                                                                               |
| `method`                          | `STARHFR` or `CONTRASTDETECTION`                                                                                                                                                                                                                                                                                  |
| `fit`                             | the curve NINA used: `HYPERBOLIC`, `PARABOLIC`, `TRENDHYPERBOLIC`, `TRENDPARABOLIC`, `TRENDLINES` or `GAUSSIAN`                                                                                                                                                                                                   |
| `points`                          | all measured points                                                                                                                                                                                                                                                                                               |
| `fits`                            | the curves NINA calculated: `hyperbolic`, `quadratic` and `gaussian`, each with `position` and `value` of its lowest point (`gaussian`: highest), `rSquared` and `formula`; `trendLines` with `position` and `value` where the two lines meet, and `leftRSquared`, `rightRSquared`, `leftFormula`, `rightFormula` |

- A point has a `position` in steps and a `value`: the HFR in pixels with `STARHFR`, the contrast with `CONTRASTDETECTION`. 0 means that no
  stars were found. `error` is the uncertainty, in `lastRun` only. Sorted by `position`, one per position, at most 200.
- What is only in the report NINA writes, that is everything from `value` on except `temperature` and `filter`, can follow a few seconds after the end. Without a
  report, for example after a cancellation, it stays away and `points` are those seen during the run.
- NINA only broadcasts the start, the points and a success. Failures and cancellations are taken from its log, which has to include warnings;
  otherwise `running` ends without a `result`, or with the start of the next run. The `result` can still be added a moment later.
- When Hocus Focus replays a saved run, it looks like a run that ends without a `result`: Hocus Focus does not say that it is a replay.
- **After a start of the plugin in the middle of a run** the run is seen at once if a sequence or Hocus Focus is at it, otherwise, also during a meridian flip, with its next
  point. `startedAt` and the points before are missing until the report is there. A run that was over before the plugin was started comes from the
  newest report, without a `result`.

### `flats`

The flat run of the plugin, with the fields of `GET /api/flats/status`. **Differs**: a field without a value is left out, and times are always UTC.

| Field                                    | Definition                                                                                                                                                                                               |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `State`                                  | `Idle` (none since the start of NINA), `Running`, `Finished`, also if it was stopped or failed                                                                                                           |
| `RunId`                                  | text, new for every run; left out with `Idle`                                                                                                                                                            |
| `Phase`                                  | `idle`, `flats`, `waiting-for-cover` (somebody has to cover the telescope, then `WaitingForCover` is true), `darks`, `done`                                                                              |
| `Type`                                   | `flats` or `darks`, what the counters below count                                                                                                                                                        |
| `Mode`                                   | the mode the run was started with                                                                                                                                                                        |
| `StopRequested`, `Error`                 | somebody has stopped it; why it ended early, in English                                                                                                                                                  |
| `TotalIterations`, `CompletedIterations` | images of the current filter; of all filters while there is none                                                                                                                                         |
| `TotalFilters`, `CompletedFilters`       | filters of this phase; `CompletedFilters` is -1 while no filter is being worked on                                                                                                                       |
| `CurrentFilterId`, `CurrentFilterName`   | left out while there is none                                                                                                                                                                             |
| `CurrentADU`, `BitDepth`                 | mean of the last image, and the bits it was measured with                                                                                                                                                |
| `DarkCount`, `StartedAt`, `FinishedAt`   | dark flats per filter; times                                                                                                                                                                             |
| `Filters`                                | for each filter `FilterId`, `FilterName`, `State`, `Completed`, `SaveFailed`, `Count`, `ExposureTime` (s), `Brightness`, `LastADU`, `Error`, `DarkState`, `DarkCompleted`, `DarkSaveFailed`, `DarkCount` |
| `Workflow`                               | version of the way the run is started and confirmed, as in `/api/flats`                                                                                                                                  |

The run lives in the plugin: a restart of NINA ends and forgets it.

### `images`

| Field   | Definition                                                       |
| ------- | ---------------------------------------------------------------- |
| `count` | images NINA has saved in this `session`                          |
| `last`  | the newest one, with the fields below; left out if there is none |

The one-time event `saved` carries the same fields for every image, also if several are saved within a second.

| Field                                                | Definition                                                                                                          |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `number`                                             | counts the images of a `session` from 1                                                                             |
| `Date`                                               | when it was saved                                                                                                   |
| `Filename`                                           | without the folder. The one field that is the same everywhere: the ninaAPI, whose `Date` differs a little, included |
| `ImageType`, `TargetName`, `Filter`                  | `LIGHT`, `FLAT`, `DARK`, `BIAS`, `DARKFLAT`, `SNAPSHOT`; names                                                      |
| `ExposureTime`                                       | s                                                                                                                   |
| `CameraName`, `Temperature`, `Gain`, `Offset`        | `Temperature` of the sensor in °C. **Differs**: left out where the ninaAPI has -1 or `"NaN"`                        |
| `TelescopeName`, `FocalLength`                       | mm                                                                                                                  |
| `FocuserPosition`, `FocuserTemperature`              | steps, °C; left out if the focuser does not tell. The names of the ninaAPI on PINS; the one on NINA has neither     |
| `RmsText`                                            | guiding error during the exposure, as NINA shows it                                                                 |
| `Stars`, `HFR`, `HFRStDev`                           | left out if the stars were not measured. In pixels, unless the star detection of a plugin measures in arcseconds    |
| `Mean`, `Median`, `StDev`, `Min`, `Max`, `IsBayered` | statistics in ADU                                                                                                   |

- A client that shows a list loads it once and then adds what `saved` brings. It loads the list again with a new `session`, or when `number` or
  `count` jumps by more than one. Until there is a list in v3 that is the one of the ninaAPI.
- On PINS the entries of that list also have `Id` and `IsDeleted`, which are the ninaAPI's own and unknown to v3. An entry added from `saved` has neither.
  So until v3 has its own list, a client that wants to delete an image loads the list again first, finds the entry by its `Filename`
  and uses its `Id`. If there is none, it does not delete anything. Several of the same name: only the one at the same place, and only if name, filter,
  type and time are the same.
- After a start of the plugin in the middle, `last` is the newest image in NINA's history, without `number`, `CameraName`, `Temperature`, `Gain`, `Offset`,
  `TelescopeName`, `FocalLength`, `FocuserTemperature` and `HFRStDev`, and `Date` is about when it was taken. `count` begins with 0.
- Only what was saved counts: no snapshots that are not saved, no images of an autofocus or a plate solve. Deleting a file changes nothing here.

## Device commands

Every body has a `requestId` as well, not mentioned below. **Job** stands for `202` with a `jobId`; what is said about a result or an error then belongs
to the job. All others answer `200` with `{}` unless something else is named.

Codes of all devices, with the topic in front:

| Code                    | Status     | Meaning                                                                                                                                                                         |
| ----------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<topic>.notConnected`  | `409`, job | the device is not connected, or the connection was lost meanwhile                                                                                                               |
| `<topic>.busy`          | `409`, job | something else uses the device, see [jobs](#jobs). Also for settings, reverse, last step, reset and calibrate                                                                   |
| `<topic>.notSupported`  | `501`      | the device or its driver cannot do it                                                                                                                                           |
| `<topic>.notAvailable`  | `501`      | this rig has no such device; only `guidecamera` on NINA                                                                                                                         |
| `<topic>.notReached`    | job        | the device did not get there, NINA says no more                                                                                                                                 |
| `<topic>.failed`        | `500`, job | the driver reported an error; `message` is its text                                                                                                                             |
| `<topic>.notResponding` | `500`      | commands without a job: the driver did not return for 10 s. The command **may still be carried out**. Until then no other command without a job is passed on to it, except stop |
| `<topic>.timeout`       | job        | not done in time                                                                                                                                                                |

A command for one device can also answer with a code of another one it needs, such as `camera.notConnected` for an autofocus.

### Connecting devices

For every device topic, `guidecamera` included.

| Command                           | Body                 | Answer                                                                                        |
| --------------------------------- | -------------------- | --------------------------------------------------------------------------------------------- |
| `GET /api/v3/<topic>/devices`     | -                    | `devices`: what NINA found with its last search, at once and without asking a driver          |
| `POST /api/v3/<topic>/rescan`     | -                    | **job** `<topic>.rescan`: searches again. Read the list when it has succeeded                 |
| `POST /api/v3/<topic>/connect`    | `deviceId`, optional | **job** `<topic>.connect`. Without `deviceId` the device NINA has chosen, that of the profile |
| `POST /api/v3/<topic>/disconnect` | -                    | **job** `<topic>.disconnect`                                                                  |

A device has `Id`, `Name`, `DisplayName`, `Category`, `HasSetupDialog` and `DriverInfo` (what the driver says about itself, `""` if nothing). The list contains NINA's entry for "no device" (`No_Device`, `No_Guider`).

- Devices are connected independently of each other, so a client may start them all at once. A driver that hangs holds up only its own job.
- With `deviceId` the device is chosen in NINA, and NINA writes it into the profile once it is connected. If it fails, NINA shows it as chosen, but the profile stays.
- Connecting ends by itself after 6 minutes. NINA or a driver may ask something first, see [dialogs](#dialogs).
- Canceling works on NINA and PINS. A driver that does not react to it goes on in the background, and its device answers `busy` until it returns.
- Disconnecting also works without a connection: after a lost one NINA keeps the device until then. It does not ask whether something uses the device; a job that does
  fails with `<topic>.notConnected`.
- If NINA itself is just connecting the device, on the computer or by "connect all", the plugin does not notice: its job waits for that and then connects the device again.

| Code                       | Status | Meaning                                                                                                                                                                                            |
| -------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<topic>.alreadyConnected` | `409`  | connect or rescan: it is connected; disconnect it first. NINA would drop the connection by itself                                                                                                  |
| `<topic>.noDeviceChosen`   | `409`  | connect: NINA has chosen "no device", or that was asked for                                                                                                                                        |
| `<topic>.noSuchDevice`     | `409`  | connect: `deviceId` is not in the list; search again                                                                                                                                               |
| `<topic>.connectFailed`    | job    | `message` is the reason from NINA's log, in the language of NINA or of the driver. If another device was connecting at the same time, such as a second camera, it may only say that there was none |

### Driver settings

What only some drivers have, most of them of PINS. For `focuser`, `filterwheel` and `rotator`.

| Command                        | Body            | Answer                                                                       |
| ------------------------------ | --------------- | ---------------------------------------------------------------------------- |
| `GET /api/v3/<topic>/settings` | -               | the settings the driver has, by name. Those that cannot be read are left out |
| `PUT /api/v3/<topic>/settings` | `name`, `value` | sets one; `value` is `true`, `false`, a number or a text                     |

| Topic         | Can be set                                                                                                                    | Read-only                                                                                                                                 |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `focuser`     | `FocuserAlias`, `BeepOnMove`, `BeepOnStartup`, `StallDetection`, `Heating`, `HeatingTemperature`, `MotorSpeed`, `USBCapacity` | `StepSize`, `MaxStep`, `BoardTemperature`, `DcPower`, `HeatingPower`, `IsStalled`, `HasMotorSpeedControl`, `MotorSpeeds`, `USBCapacities` |
| `filterwheel` | `FilterWheelAlias`, `Speed`, `TurboMode`, `Autorun`                                                                           | `BoardTemperature`, `Counter`, `State`, `States`, `Speeds`, `HasTurboMode`                                                                |
| `rotator`     | `Backlash`, degrees                                                                                                           | -                                                                                                                                         |

`<topic>.noSuchSetting` (`404`) for any other name, `<topic>.notSupported` if this driver does not have it, `request.invalid` for a value of the wrong type.

### Filter wheel commands

A filter is named by its position, the `Id` of the topic.

| Command                                  | Body                 | Answer                                                                                                                                                            |
| ---------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/v3/filterwheel/change-filter` | `filter`, 0 to 32767 | **job** `filterwheel.changeFilter` with the result `filter`; waits for the one before, so the last choice wins, and with filter offsets for a move of the focuser |
| `POST /api/v3/filterwheel/add-filter`    | -                    | adds one to the profile after the last position; answers its `filter`                                                                                             |
| `POST /api/v3/filterwheel/remove-filter` | `filter`             | removes it from the profile. **Those behind it move up**, so the same number is then another filter                                                               |
| `POST /api/v3/filterwheel/calibrate`     | -                    | only for drivers that can                                                                                                                                         |

Adding and removing work without a connected filter wheel. `filterwheel.noSuchFilter` (`409`, job): the profile has no such filter. Canceling a change ends the job, not
the wheel: it turns to the end.

### Focuser commands

| Command                               | Body                         | Answer                                                                                                                  |
| ------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `POST /api/v3/focuser/move`           | `position`, steps, 0 or more | **job** `focuser.move` with the result `position`: where it got to. NINA quietly stops at the last step the focuser has |
| `POST /api/v3/focuser/stop`           | -                            | see below                                                                                                               |
| `POST /api/v3/focuser/autofocus`      | -                            | **job** `focuser.autofocus`, with NINA's autofocus or that of the plugin that has replaced it, such as Hocus Focus      |
| `PUT /api/v3/focuser/reverse`         | `enabled`                    | PINS only, and only with `CanReverse`                                                                                   |
| `PUT /api/v3/focuser/max-step`        | `maxStep`, steps, 1 or more  | PINS only, and only with `CanSetMaxStep`                                                                                |
| `POST /api/v3/focuser/clear-stall`    | -                            | only for drivers that can; also during a move                                                                           |
| `POST /api/v3/focuser/reset-position` | -                            | only for drivers that can                                                                                               |

- Stop always halts the focuser at once, whoever moves it, and ends a move of a client or by hand in NINA. It answers as soon as it is sure, up to about 3 s later: `focuser.busy` if the focuser
  still moves then. An autofocus, a filter change or a sequence goes on after a stop, sends the focuser on its way again and has to be stopped itself.
- An autofocus is canceled as a job. How it went, with its points and the reason of a failure, is in the topic `autofocus`. It also needs the camera: `camera.notConnected`,
  or `camera.busy` (`409`) while it exposes or something other than a running sequence, the advanced or the simple one, takes pictures. `focuser.autofocusFailed` (job): it ended without a result.
- Until the job has ended, its clean-up included, the old `POST /api/sequence/start` answers `409` with `Success: false`, as the autofocus holds the camera.

### Rotator commands

| Command                                | Body                             | Answer                                                                   |
| -------------------------------------- | -------------------------------- | ------------------------------------------------------------------------ |
| `POST /api/v3/rotator/move`            | `position`, degrees, -360 to 360 | **job** `rotator.move`, position on the sky; result `position`           |
| `POST /api/v3/rotator/move-mechanical` | `position`, degrees, -360 to 360 | **job** `rotator.moveMechanical`, mechanical position; result `position` |
| `POST /api/v3/rotator/stop`            | -                                | stops every move, whoever started it                                     |
| `PUT /api/v3/rotator/reverse`          | `enabled`                        | only with `CanReverse`                                                   |
| `POST /api/v3/rotator/reset-position`  | -                                | only for drivers that can                                                |

- NINA turns to the equivalent position within the range set in the profile, so the `position` of the result can differ from the one that was asked for.
- `rotator.notSynced` (`409`): the position on the sky is not known while `Synced` is false. `rotator.busy` (job): something else is turning it. Stop answers
  `rotator.failed` if the driver could not halt it, reverse if the rotator did not take the value.

### Dome commands

| Command                      | Body                         | Answer                                                                                                                               |
| ---------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/v3/dome/open`     | -                            | **job** `dome.open`                                                                                                                  |
| `POST /api/v3/dome/close`    | -                            | **job** `dome.close`; ends an opening and a home, waits for the end of a parking. Never refused because of a sequence or the weather |
| `POST /api/v3/dome/slew`     | `azimuth`, degrees, 0 to 360 | **job** `dome.slew` with the result `azimuth`; ends following the mount                                                              |
| `POST /api/v3/dome/park`     | -                            | **job** `dome.park`. Also closes the shutter: on NINA always, with INDI if its driver is set to                                      |
| `POST /api/v3/dome/home`     | -                            | **job** `dome.home`                                                                                                                  |
| `POST /api/v3/dome/sync`     | -                            | **job** `dome.sync`: turns the dome to where the mount points, by NINA's dome settings. `mount.notConnected`                         |
| `PUT /api/v3/dome/following` | `enabled`                    | **job** `dome.follow`. Switching on needs an open shutter and a connected mount. A canceled switching on is undone                   |
| `POST /api/v3/dome/stop`     | -                            | stops everything, whoever started it, the shutter and following included. Never refused                                              |

**The end of a slew stops the shutter of many domes too, and the roof would stay half open.** So while the shutter closes, whoever closes it, and while a dome with a shutter
parks, nothing is ended: no job is canceled, none replaced, and following is not switched off. A new motion does not start either. Only `dome/stop` ends a closing, and `dome/close`, which
then closes the shutter itself.
A dome that says it is closed may turn at once, although `dome.close` runs on for the settle time of the profile; opening is `dome.busy` until then.
**The beginning of a home or a parking stops the shutter as well**, up to one poll interval of NINA after the command. So `dome.home` answers `dome.busy` while
the shutter opens, `dome.open` is accepted during a home and waits for its end, both are `dome.busy` during `dome.park`, and the closing is sent, once, when a home or a parking has really ended, however it ended. It is not sent if the shutter is closed by
then. `dome.close` is `running` meanwhile and only `dome/stop` ends the wait. If the driver does not return from a home or a parking although that was stopped, the closing is sent one minute after the stop; a parking that nobody stops keeps it waiting until its timeout after 20 minutes. A home is not ended while NINA itself is closing the shutter. A home or a parking
somebody starts with NINA's own buttons is waited for in the same way; one of a sequence or another plugin, or one started after the closing, is not noticed and can stop it.

**An opening that waits opens nothing any more if the roof was closed meanwhile**: it fails with `dome.notReached`, or with `dome.shutterClosing` while the shutter closes. As long as it waits it can
always be canceled. `dome/close` ends an opening at any time, also one that closes the shutter first, as ASCOM domes do after an error, and is sent when the shutter stands still.

A slew or a sync that is canceled, or replaced by a newer motion, also stops a running opening on such domes: `dome.open` then fails with `dome.notReached`, and the shutter stays
where it is until the next command.

`dome.busy` for a second `dome/open`, `dome/close` or `dome/park` means that the first one is really under way. After a stop, the new one is accepted, waits for the end of the one
before and of a canceled motion, and until the stop has had its effect, one minute at most each, and until NINA has noticed where the shutter is, up to 10 s.

`dome.open` and `dome.close` succeed only when the dome itself says that the shutter is open or closed; if it stopped anywhere else they fail with `dome.notReached`,
also if the driver gives up or somebody ends it in NINA. For these two `canceled` always means a command of a client.

NINA decides whether the shutter may move, by the settings of the profile. If it does not, the job fails:

| Code                             | Status     | Meaning                                                                                                                                           |
| -------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dome.shutterClosing`            | `409`, job | open, slew, park, home, sync, following, canceling a job: the shutter is closing. Following and canceling: also while a dome with a shutter parks |
| `dome.shutterNotOpen`            | `409`      | following: the shutter is not open                                                                                                                |
| `dome.unsafe`                    | job        | open: the safety monitor reports unsafe conditions                                                                                                |
| `dome.safetyMonitorNotConnected` | job        | open: the profile wants a safety monitor                                                                                                          |
| `dome.mountNotConnected`         | job        | open, close: the profile wants a parked mount, and none is connected                                                                              |
| `dome.mountNotParked`            | job        | open, close: the profile wants a parked mount. **The roof is still open** after a failed close                                                    |

### Switch commands

`PUT /api/v3/switch/value` with `id` and `value` starts the **job** `switch.set`. `id` is the `Id` in `WritableSwitches`. The job ends when the switch reports the new value.

`switch.noSuchSwitch` (`409`, job): there is no writable switch with this `id`. `switch.outOfRange` (`409`): `value` is not between `Minimum` and `Maximum`.

Fixtures: `commands/<area>.<command>.json` with address, body and answer, one for `camera` standing for all devices, and `errors/<code>.json`.

## The ninaAPI

A way to the ninaAPI for what v3 does not have yet. It ends with phase 6. No new use of the ninaAPI comes with it.

### `/api/nina/…`

- `/api/nina/equipment/camera/info?x=1` is `/v2/api/equipment/camera/info?x=1`. The plugin finds the port of the ninaAPI itself, for
  every request; a client never names a host or a port.
- Method, query, body and headers go on unchanged, and so do status, headers and body of the answer. **Errors of the
  ninaAPI stay as they are**, in its own format, HTML included. They have no `code`.
- `Access-Control-…` headers and the answer to a preflight come from the plugin.
- Bodies and images are passed on while they arrive.
- There is no time limit: a capture, a solve or a connect takes minutes.
- A client that goes away does not end the request. The ninaAPI carries it out, as it does today.
- The plugin never repeats a request.
- Requests do not wait for each other in the plugin.

Errors of the plugin itself have the format of [Errors](#errors):

| Status | Code                 | Meaning                                                                                                       |
| ------ | -------------------- | ------------------------------------------------------------------------------------------------------------- |
| `503`  | `ninaApi.notRunning` | not installed, its web server is off, or nobody answers on its port. The request has **not** been carried out |
| `502`  | `ninaApi.noAnswer`   | the connection ended without an answer. The request **may** have been carried out                             |

What a client has to do:

- Treat `503 ninaApi.notRunning` like "ninaAPI not reachable" today. It used to be a network error and is an answer now.
- Never repeat a command by itself after `502`.
- Browsers open at most six HTTP connections to one address. Up to now the ninaAPI had six of its own; now they are shared by
  everything. So the app has at most three requests under way that take long (capture, solve, connect, autofocus) and keeps the others for the rest: a stop or
  an abort must not wait behind requests that take minutes. Requests of the Android and iOS app that do not go through the WebView are not affected.

### `/ws/nina/socket` and `/ws/nina/tppa`

- Text and binary messages go both ways unchanged. Every client has its own connection to the ninaAPI.
- The plugin connects to the ninaAPI before it answers the handshake. Without the ninaAPI the handshake fails with `503
ninaApi.notRunning`; a browser only shows that the socket never opened. After 10 s without an answer it gives up.
- When the ninaAPI closes, the client gets its last messages and its close code, or `1001` when it ended without one.
- When the client closes or is lost, the connection to the ninaAPI is closed as well.
- A client for which more than 4 MB are waiting is disconnected without a close frame (`1006` in a browser).
- Any other name answers `404`. There is no relay for `/v2/mount`: `/ws/mount` takes its place.

## Manual slewing: `/ws/mount`

The mount moves while a client holds a direction, and stops with the end of the press, whatever ends it.

All messages are JSON texts. Fields without a value are left out.

### From the client

| Message                                                            | Meaning                                                                                                                                                                            |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{ "type": "move", "press": 7, "direction": "east", "rate": 1.5 }` | starts a press                                                                                                                                                                     |
| `{ "type": "hold", "press": 7 }`                                   | the press is still held                                                                                                                                                            |
| `{ "type": "release", "press": 7 }`                                | ends this press and all before it, if they are the client's own                                                                                                                    |
| `{ "type": "stop", "press": 7 }`                                   | the stop button: aborts whatever moves the mount now, whoever it was, also a slew to a target, a park or a way home, and ends every press. See [The stop button](#the-stop-button) |

- Nobody takes the press away from another client. Everybody may stop, and then steer.
- `press` is an integer the client chooses, higher for every new press of a connection. Messages that arrive together can be
  swapped on the way; the number keeps a press from starting after its own end.
- `direction` is `north`, `south`, `east` or `west`. One direction at a time. A `move` with a new number replaces the client's
  press before it: the mount is stopped first and then moved in the new direction. The client sends no `release` in between.
- `rate` is in degrees per second, above 0. It is required with `manualSlewRate`, and NINA takes the nearest rate the mount has.
  Without that capability it is refused, and the rate is chosen as before, with `POST /api/indi/mount/slew-rate`.
- East is a positive rate of the primary axis and north of the secondary one. "Reversed" axes of the profile are respected.

### From the server

```json
{ "type": "state", "state": "moving", "direction": "east", "yours": true, "press": 7 }
{ "type": "error", "code": "mount.parked", "message": "The mount is parked", "press": 7 }
```

- `state` is `idle`, `moving` or `stopping`. `moving` begins with the accepted press, a moment before the mount moves. `stopping` lasts
  until the driver says that the mount stands; a new press is possible meanwhile.
- `direction` is there while `moving`. `yours` says whether the press belongs to this client, and only then `press` is there.
- A `state` comes first on every connection, after every message of the client, and with every change to all clients. It
  is always the state at the moment of sending, so the same one can come twice.
- An `error` goes to the client whose message was refused or whose press ended for another reason than its own message;
  `mount.stopNotConfirmed` goes to all.

| Code                     | Meaning                                                                                                                                                                                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `request.invalid`        | the message makes no sense, or the rate is wrong. It also ends the client's own press                                                                                                                                                                                                            |
| `mount.notConnected`     | the mount is not connected, or was lost during the press                                                                                                                                                                                                                                         |
| `mount.parked`           | the mount is parked                                                                                                                                                                                                                                                                              |
| `mount.slewing`          | it already moves for another reason, or NINA has started a slew, a park or a way home                                                                                                                                                                                                            |
| `mount.cannotMove`       | this axis cannot be moved by hand                                                                                                                                                                                                                                                                |
| `mount.busy`             | another client holds a press                                                                                                                                                                                                                                                                     |
| `mount.holdTimeout`      | nothing heard of the press for 2 s                                                                                                                                                                                                                                                               |
| `mount.moveFailed`       | the driver has refused the movement, or was still busy for 2 s so that the move could not be sent. NINA hides most errors of drivers and only shows them itself                                                                                                                                  |
| `mount.stopFailed`       | a `stop` could not be sent, because the driver has not returned from four stops before it                                                                                                                                                                                                        |
| `mount.stopNotConfirmed` | it is not certain that the mount stands: 15 s after its stop it still reports a movement, or the driver has refused every stop or not answered; or it was cut off while it moved, see [After a reconnect](#after-a-reconnect). The plugin does nothing more: the user has to look and press stop |
| `server.unexpected`      | an error in the plugin, or the plugin is shutting down                                                                                                                                                                                                                                           |

An error ends the press it names. A press that has ended never starts again; the user has to press anew.

### What ends a press

- `release`, `stop` by any client, a new press of the same client, a message that makes no sense
- 2 s without `hold`, measured with a clock that nobody can set
- the end of the connection, whether closed or lost; a client that does not read its messages is disconnected
- the mount is parked, disconnected, or NINA starts a slew, a park or a way home. With drivers that call
  a steered mount slewing (INDI), NINA waits with its slew: the press goes on, and the slew begins once it has ended
- the move could not be sent for 2 s, because the driver was still busy with what came before
- an error of the driver or in the plugin, and the end of the plugin

### How the end of a press stops the mount

- The axis stop is sent at once, to both axes, the moved one first, also while the driver is still busy with the move. It is sent
  again when that move has returned, because the move may have taken effect only then. Both stops go out whatever else has begun: when NINA
  has started a slew or a park in the meantime, one stop goes into it. Otherwise the axis could run on by hand unnoticed.
- Then the plugin asks every 0.5 s whether the mount stands. If it still moves after 1 s, the stop is repeated, at most twice.
- A stop the driver refuses is repeated every 0.5 s.
- The plugin repeats a stop only while nothing hints at another movement: a target, a park or a way home that has begun since,
  a parked mount. When in doubt it leaves the mount alone. NINA does not show a movement that somebody has started past it, for
  example with the hand controller; such a one can get the two repeats.
- After 15 s it gives up with `mount.stopNotConfirmed`. **It never aborts by itself.**
- No other command is ever repeated.
- When the mount is disconnected, one last stop is tried, which only drivers past NINA (INDI) can still hear.
- NINA says that it parks the mount or sends it home before the mount moves, and a press is refused from then on. NINA forgets to take that
  back after a way home with nothing to do. When the mount has not moved for 15 s meanwhile, the plugin takes it for such a leftover and allows
  presses again; until NINA takes it back, a real park or way home is only recognized by its movement. Limit: a driver that does not report a
  movement while it parks is not protected any more after these 15 s, as on the old sockets.

#### After a reconnect

The plugin remembers a mount that was disconnected during a press, or before it was seen standing after one:

- If the same mount is connected again within 60 s and reports a movement within 5 s, without a target, a park or a way home, it gets the
  axis stop **once**: no abort, no repeats, and no move. If it still moves 6 s later, all clients get `mount.stopNotConfirmed`.
- The same happens when a move that hung returns only after the reconnect. If NINA is slewing, parking or sending the mount home by then, nothing
  is sent and all clients get `mount.stopNotConfirmed`.
- If another mount is connected instead, it is left alone, and all clients get `mount.stopNotConfirmed` for the one before.
- Later than that, nothing is remembered.

INDI: a stop that got lost is sent again as long as the driver reports the axis as busy. If the connection to the INDI server is gone, the
stop counts as refused. Limit: a driver that does not report a hand movement as busy gets no repeat, because PINS believes the
axis is stopped already. `stopping` lasts 3 s or more there, because PINS reports a movement for that long after its end.

### The stop button

- `stop` sends the abort of the driver first, without waiting for anything, then the axis stops; they wait 0.5 s at most for
  an abort that does not return.
- It aborts **always**, also when neither a movement nor a target is reported. Some drivers report a movement late or never, and
  asking first could take as long as the driver likes. The price: with some INDI drivers an abort also ends tracking, so a stop of a
  standing mount can switch tracking off. That can be seen and undone; a stop that does nothing while the mount moves cannot.
- So `stop` is for the stop button only. The end of a press is `release`, which never aborts.
- It is meant for what moves at that moment. The abort is sent once per `stop`, and a slew that starts afterwards is not touched. The
  axis stops are repeated as after a press.
- The client gets an error if it cannot be sent: `mount.notConnected` or `mount.stopFailed`.
- Always send the number of the last press with it. Without it, a `move` that was swapped with the `stop` on the way starts after
  it, and runs until `release` or for 2 s.

### What a client has to do

1. Connect and wait for the first `state` before sending anything; what is sent earlier can get lost.
2. Send `move` when the finger goes down, `hold` every 800 ms, `release` when it goes up. Also send `release` when the page is
   hidden, the pointer is canceled or the app goes to the background.
3. Offer the stop button always, also when `yours` is false and when it is the state of another client that is shown.
4. After an `error` with the number of the press: end the press in the UI. Do not send `move` again before the finger has
   been lifted and put down.
5. A missing `state` for 1.5 s after a message means the connection is dead: close it, connect anew, end the press in the UI.
   The server stops the mount by itself. If the stop button was pressed, send `stop` again on the new connection.

## Changing the contract

- Adding a field, topic, event type or capability is compatible. Receivers ignore what they do not know.
- Removing or renaming something, or changing its meaning, unit or type, breaks the contract. That
  needs a new contract version and a maintainer decision.
- Every topic, event and error has a JSON fixture. The plugin tests its output against it and the
  fake backend of the app serves it. The fixtures are created in phase 0 and live once, in the app
  repository.
- Units and time zones are named here as soon as a topic is specified. Times are UTC in ISO 8601.

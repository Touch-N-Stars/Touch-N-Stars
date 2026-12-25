# Contract `/api/v3`

Status: **draft**. Implemented so far: `/info`, `/state`, `/ws/events`, the [topics](#topics) of the devices and [dialogs, messages and progress](#dialogs-messages-and-progress). Becomes version 1 when the phase 0 prototype has passed.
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

`/info` answers `contractVersion` (integer, 0 while this is a draft), `pluginVersion` and `capabilities`. A capability
that is false or missing means that this rig does not have it; its topics never appear and its commands answer `501`.

| Capability     | Meaning                                                               |
| -------------- | --------------------------------------------------------------------- |
| `nativeGuider` | the guider built into PINS                                            |
| `guideCamera`  | the second camera, topic `guidecamera`                                |
| `messages`     | the topic `messages`; PINS only, NINA does not hand its messages over |
| `progress`     | the topic `progress`; PINS only, NINA does not hand its progress over |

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
- Every other type is a one-time event (image saved, job failed). One-time events are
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
| `404`  | unknown address, job or image; dialog that is not open              |
| `405`  | wrong method; `Allow` names the right ones                          |
| `409`  | not possible in the current state, e.g. mount parked, not connected |
| `500`  | unexpected error in the plugin or in NINA                           |
| `501`  | capability not available on this rig                                |

Codes used by every area: `request.unknownAddress` (404), `request.methodNotAllowed` (405), `request.invalid` (400),
`server.unexpected` (500) and `<topic>.readFailed` inside a topic.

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

## Changing the contract

- Adding a field, topic, event type or capability is compatible. Receivers ignore what they do not know.
- Removing or renaming something, or changing its meaning, unit or type, breaks the contract. That
  needs a new contract version and a maintainer decision.
- Every topic, event and error has a JSON fixture. The plugin tests its output against it and the
  fake backend of the app serves it. The fixtures are created in phase 0 and live once, in the app
  repository.
- Units and time zones are named here as soon as a topic is specified. Times are UTC in ISO 8601.

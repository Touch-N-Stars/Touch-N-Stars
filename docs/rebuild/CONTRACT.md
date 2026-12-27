# Contract `/api/v3`

Status: **draft**. Implemented so far: `/info`, `/state`, `/ws/events`, the [topics](#topics) of the devices, [dialogs, messages and progress](#dialogs-messages-and-progress), the [running work](#running-work), [jobs](#jobs) and the [commands of the devices](#device-commands), [flats](#taking-flats), [images](#image-commands), the [mount](#mount-commands), the [sequence](#sequence-commands), [TPPA and Livestack](#plugins-of-others), [copying to a USB drive](#copying-images-to-a-usb-drive), the [profile](#profile-commands), the [application](#application), [the way to the ninaAPI](#the-ninaapi) and [manual slewing](#manual-slewing-wsmount). Becomes version 1 when the phase 0 prototype has passed.
This file is the only definition of the contract; the plugin and the app both follow it.

## Addresses

All on the port of the Touch'N'Stars plugin server.

| Address                                       | Purpose                                                                       |
| --------------------------------------------- | ----------------------------------------------------------------------------- |
| `GET /api/v3/info`                            | contract version, plugin version, host, capabilities                          |
| `GET /api/v3/state`                           | the complete current state                                                    |
| `WS /ws/events`                               | state changes and one-time events                                             |
| `POST`, `PUT`, `DELETE /api/v3/<area>/…`      | commands and settings, see [HTTP methods](#http-methods)                      |
| `GET /api/v3/jobs/<id>`, `DELETE …/jobs/<id>` | read or cancel a long-running job                                             |
| `GET /api/v3/images/…`                        | [images](#image-commands), never sent through the event socket                |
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
- Answers of `GET` carry `Cache-Control: no-store`, except pictures, see [images](#image-commands).

`/info` answers `contractVersion` (integer, 0 while this is a draft), `pluginVersion`, `host` and `capabilities`. `host` is the program the
plugin runs in: `name`, `NINA` or `PINS`, and its `version`. It says whether there is a PINS daemon for Wi-Fi, updates and the like; for
everything else ask the capabilities. A capability that is false or missing means that this rig does not have it; its topics never appear and its commands answer `501`.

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

| Field                  | Definition                                                                                                                                   |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                   | contains the `session`, so an id of before a restart is never a job of today                                                                 |
| `type`                 | area and command, such as `focuser.move`                                                                                                     |
| `state`                | `running`, `succeeded`, `failed` or `canceled`                                                                                               |
| `startedAt`, `endedAt` | `endedAt` once it has ended                                                                                                                  |
| `progress`             | only while it runs and only for jobs that define one: capture, cooling and warming, `mount.slew`, `storage.copy`, `files.copy`, `files.move` |
| `result`               | only with `succeeded` and only for jobs that define one                                                                                      |
| `error`                | only with `failed`: `code` and `message` as in [errors](#errors)                                                                             |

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
- A job of the mount that was canceled or timed out, and whose driver does not return within 45 s, ends as `canceled` or `mount.timeout` only if the mount stands at that
  moment, otherwise as failed with `mount.stopNotConfirmed`. See [the stop of the mount](#stop).
- A job of the dome is not canceled while that would stop a closing shutter, see [dome commands](#dome-commands). `DELETE` answers `dome.shutterClosing` then, and a
  timeout ends only the job: the dome goes on and stays `busy`.

Two jobs never use the same device. The second one answers `<area>.busy`, except where a newer command replaces the one before: that one ends as `canceled`.

| Job                                                                   | Uses                                                                                          | Is replaced by                                   | Refused while NINA is busy (1)  |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------- |
| `<topic>.connect`, `.disconnect`, `.rescan`                           | the connection of this device, not the device                                                 | -                                                | no                              |
| `filterwheel.changeFilter`                                            | filter wheel; the focuser too with filter offsets                                             | -                                                | yes                             |
| `focuser.move`                                                        | focuser                                                                                       | itself                                           | yes                             |
| `focuser.autofocus`                                                   | focuser, camera, filter wheel, rotator                                                        | -                                                | yes                             |
| `rotator.move`, `rotator.moveMechanical`                              | rotator                                                                                       | each other                                       | yes                             |
| `dome.open`                                                           | shutter; not with `dome.park` or `dome.home`                                                  | `dome.close`                                     | no                              |
| `dome.close`                                                          | shutter; begins after `dome.park` has ended                                                   | -                                                | no                              |
| `dome.slew`, `dome.sync`                                              | dome                                                                                          | each other, `dome.home`, `dome.park`             | no                              |
| `dome.home`                                                           | dome; if it has a shutter, not with `dome.open`                                               | itself, the two above, `dome.park`, `dome.close` | no                              |
| `dome.park`                                                           | dome; if it has a shutter, not with `dome.open`                                               | only without a shutter: the three above, itself  | no                              |
| `dome.follow`                                                         | following                                                                                     | itself                                           | no                              |
| `switch.set`                                                          | this one switch                                                                               | itself                                           | no                              |
| `profile.switch`                                                      | the profile; cannot be canceled                                                               | -                                                | yes, see below                  |
| `flatdevice.open`                                                     | cover                                                                                         | `.close`                                         | yes                             |
| `flatdevice.close`                                                    | cover                                                                                         | `.open`                                          | yes                             |
| `flatdevice.light`, `flatdevice.brightness`                           | light of the panel; one waits for the other                                                   | itself                                           | yes                             |
| `flats.start`                                                         | camera, filter wheel, cover and light of the flat device; the focuser too with filter offsets | -                                                | yes                             |
| `guider.start`                                                        | guider                                                                                        | -                                                | yes                             |
| `<camera>.capture`                                                    | this camera; `camera.capture` begins after `filterwheel.changeFilter`                         | -                                                | yes, see [capture](#capture)    |
| `<camera>.cool`, `<camera>.warm`                                      | the temperature of this camera, not the camera                                                | each other                                       | no                              |
| `mount.slew`                                                          | mount; with `center` also camera and filter wheel; with `positionAngle` also rotator          | -                                                | yes                             |
| `mount.park`, `mount.home`, `mount.unpark`                            | mount                                                                                         | -                                                | yes                             |
| `sequence.stop`                                                       | nothing; cannot be canceled                                                                   | itself                                           | no                              |
| `tppa.align`                                                          | camera, mount, filter wheel, guider                                                           | -                                                | yes, also by a running sequence |
| `livestack.reset`, `livestack.combine`, `livestack.removeCombination` | livestack                                                                                     | -                                                | no                              |
| `images.solve`                                                        | solving a picture in memory                                                                   | -                                                | no                              |
| `storage.copy`, `storage.eject`                                       | the USB drives                                                                                | -                                                | no                              |

`<camera>` is `camera` or `guidecamera`.

(1) While an autofocus is running, whoever started it, or the shutdown at the end of the night or another activity of the plugin that uses the device. The `message`
names it. A running sequence is no reason: users focus by hand while it waits for an answer. What else somebody does by hand in NINA at the same moment is not noticed.
An alignment with TPPA counts, whoever has started it: camera, mount and filter wheel are refused, over the old addresses too. So does a job of the mount for `guider.start`.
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
| `TempChangeRunning` | a cooling or warming ramp is running                                                         |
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
| `TrackingModes`                                                           | those this mount can be set to, by the names above; empty or left out if the driver does not say                                                                                                                                                                       |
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

### `profile`

The active profile of NINA. Not a device; always there.

| Field      | Definition                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------- |
| `id`       | of the active profile                                                                                               |
| `name`     | of the active profile                                                                                               |
| `revision` | integer, larger after every change of the active profile or of the list of profiles, whoever made it, NINA included |

- Reading is the job of the client: if `revision` is larger than that of its last `GET /profile`, or `id` is another one, it reads again. Polling the profile is not needed.
- Many changes in a row arrive as one event. `revision` starts at 1 with every `session`; compare it only within one.
- `revision` also grows when NINA writes something the client does not show, and by the client's own commands.

Fixtures: `topics/profile.active.json`, `topics/profile.error.json`.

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

Added to `count` and `last`:

| Field      | Definition                                                                                                                                                                                    |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prepared` | the picture NINA has shown last, saved or not, also one of an autofocus or a plate solve: `id` and `date`. Left out until there is one. A capture of a client has the same `id` as in its job |
| `revision` | goes up by one when an image was renamed or deleted; left out until then. A client that shows the list loads it again                                                                         |

- `last` stays the image saved last, also when its file was deleted. When it was renamed it has the new name.
- The `id` of a saved image is `<session>-<number>`, for example `b1f0c2d4e6a8-3`.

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
  `count` jumps by more than one, or when `revision` has changed. The list is `GET /api/v3/images`, see [image commands](#image-commands).
- After a start of the plugin in the middle, `last` is the newest image in NINA's history, without `number`, `CameraName`, `Temperature`, `Gain`, `Offset`,
  `TelescopeName`, `FocalLength`, `FocuserTemperature` and `HFRStDev`, and `Date` is about when it was taken. `count` begins with 0.
- Only what was saved counts: no snapshots that are not saved, no images of an autofocus or a plate solve. Deleting a file does not change `count` or `last`.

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
- `mount/disconnect` first ends a [press](#what-ends-a-press) of any client, which hears `mount.notConnected`, and disconnects once the driver has taken the stop,
  after 3 s at the latest. A slew is not ended.
- If NINA itself is just connecting the device, on the computer or by "connect all", the plugin does not notice: its job waits for that and then connects the device again.

| Code                       | Status | Meaning                                                                                                                                                                                            |
| -------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<topic>.alreadyConnected` | `409`  | connect or rescan: it is connected; disconnect it first. NINA would drop the connection by itself                                                                                                  |
| `<topic>.noDeviceChosen`   | `409`  | connect: NINA has chosen "no device", or that was asked for                                                                                                                                        |
| `<topic>.noSuchDevice`     | `409`  | connect: `deviceId` is not in the list; search again                                                                                                                                               |
| `<topic>.connectFailed`    | job    | `message` is the reason from NINA's log, in the language of NINA or of the driver. If another device was connecting at the same time, such as a second camera, it may only say that there was none |

### Driver settings

What only some drivers have, most of them of PINS. For `focuser`, `filterwheel`, `rotator`, `flatdevice`, `camera` and `guidecamera`.

| Command                        | Body            | Answer                                                                       |
| ------------------------------ | --------------- | ---------------------------------------------------------------------------- |
| `GET /api/v3/<topic>/settings` | -               | the settings the driver has, by name. Those that cannot be read are left out |
| `PUT /api/v3/<topic>/settings` | `name`, `value` | sets one; `value` is `true`, `false`, a number or a text                     |

| Topic                   | Can be set                                                                                                                                                                   | Read-only                                                                                                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `focuser`               | `FocuserAlias`, `BeepOnMove`, `BeepOnStartup`, `StallDetection`, `Heating`, `HeatingTemperature`, `MotorSpeed`, `USBCapacity`                                                | `StepSize`, `MaxStep`, `BoardTemperature`, `DcPower`, `HeatingPower`, `IsStalled`, `HasMotorSpeedControl`, `MotorSpeeds`, `USBCapacities`                          |
| `filterwheel`           | `FilterWheelAlias`, `Speed`, `TurboMode`, `Autorun`                                                                                                                          | `BoardTemperature`, `Counter`, `State`, `States`, `Speeds`, `HasTurboMode`                                                                                         |
| `rotator`               | `Backlash`, degrees                                                                                                                                                          | -                                                                                                                                                                  |
| `flatdevice`            | `HeaterPower` 0 to 3, `OpenPositionAngle` and `ClosePositionAngle` 0 to 360°                                                                                                 | `CurrentPositionAngle`                                                                                                                                             |
| `camera`, `guidecamera` | `BinAverageEnabled`, `LowNoiseMode`, `HighFullwellMode`, `BadPixelCorrection`, `BadPixelCorrectionThreshold`; at any time `LEDLights`, `FanSpeed`, `TargetDewHeaterStrength` | `HasLowNoiseMode`, `HasHighFullwell`, `CanSetLEDLights`, `MinBadPixelCorrectionThreshold`, `MaxBadPixelCorrectionThreshold`, `MaxFanSpeed`, `MaxDewHeaterStrength` |

`<topic>.noSuchSetting` (`404`) for any other name, `<topic>.notSupported` if this driver does not have it, `request.invalid` for a value of the wrong type.

"At any time" means also during an exposure; the others answer `<camera>.busy` then. The USB limit and the readout modes have commands of their own.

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
| `GET /api/v3/focuser/last-report`     | -                            | the newest report of an autofocus, see below                                                                            |

- Stop always halts the focuser at once, whoever moves it, and ends a move of a client or by hand in NINA. It answers as soon as it is sure, up to about 3 s later: `focuser.busy` if the focuser
  still moves then. An autofocus, a filter change or a sequence goes on after a stop, sends the focuser on its way again and has to be stopped itself.
- An autofocus is canceled as a job. How it went, with its points and the reason of a failure, is in the topic `autofocus`. It also needs the camera: `camera.notConnected`,
  or `camera.busy` (`409`) while it exposes or something other than a running sequence, the advanced or the simple one, takes pictures. `focuser.autofocusFailed` (job): it ended without a result.
- `last-report` answers the newest report file, with NINA's field names like `equipment/focuser/last-af` of the ninaAPI. A canceled run writes none, so the report can be
  older than `lastRun` of the topic `autofocus`. `focuser.noReport` (`404`): there is none. `focuser.failed` (`500`): it cannot be read.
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

### Flat device commands

The state is in the topic `flatdevice`.

| Command                             | Body                                                               | Answer                                                                                                                                    |
| ----------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/v3/flatdevice/open`      | -                                                                  | **job** `flatdevice.open`                                                                                                                 |
| `POST /api/v3/flatdevice/close`     | -                                                                  | **job** `flatdevice.close`. **The cover closes in front of the telescope**; ends an opening                                               |
| `PUT /api/v3/flatdevice/light`      | `enabled`                                                          | **job** `flatdevice.light`                                                                                                                |
| `PUT /api/v3/flatdevice/brightness` | `brightness`, 0 or `MinBrightness` to `MaxBrightness` of the topic | **job** `flatdevice.brightness` with the result `brightness`: what the panel has now, some round it. With 0 NINA also turns the light off |
| `GET /api/v3/flatdevice/settings`   | -                                                                  | driver settings as for the focuser                                                                                                        |
| `PUT /api/v3/flatdevice/settings`   | `name`, `value`                                                    | `HeaterPower` 0 to 3, `OpenPositionAngle` and `ClosePositionAngle` 0 to 360°. Read-only: `CurrentPositionAngle`                           |

- A cover job succeeds only when `CoverState` is `Open` or `Closed`. NINA itself says nothing when a cover gets stuck, the driver fails or the wait is canceled; here that is
  `flatdevice.notReached` with the state in `message`, up to 10 s after NINA has given up. Here the driver itself is
  asked, as the topic can be a few seconds old; without an answer there is no success. Light and brightness are checked by NINA's next poll.
- **Canceling ends the waiting. Whether the cover stops depends on the driver**: it may go on to the end or stop halfway (`NeitherOpenNorClosed`). After `canceled`, `failed` or `timeout` look at `CoverState`,
  and never take the telescope for closed without `Closed`. There is no command to halt a cover, because NINA has none.
- An opening is replaced by a closing and the other way round: the new one begins when NINA has given up the old one, after at most 10 s. An opening that
  had to wait fails with `flatdevice.busy` if the shutdown at the end of the night has begun meanwhile.
- Light and cover do not wait for each other. The light may be on while the cover opens: turn it off first.
- `flatdevice.notSupported` (`501`): `SupportsOpenClose` or `SupportsOnOff` is false. `flatdevice.outOfRange` (`409`): brightness; NINA would quietly take the nearest one.
- `flatdevice.busy`: flats are being taken, an autofocus runs, or the shutdown at the end of the night. That one closes the cover itself, after it has stopped a running `flatdevice.open`; a closing
  that is under way is not interrupted.

Fixtures: `commands/flatdevice.<command>.json`, `errors/flatdevice.<code>.json`.

### Guider commands

For PHD2, the native guider of PINS and every other guider of NINA. The state is in the topic `guider`.

| Command                            | Body        | Answer                                                                                                                       |
| ---------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/v3/guider/start`        | `calibrate` | **job** `guider.start`; succeeded when it guides. `calibrate` true: with a new calibration; false: the guider decides itself |
| `POST /api/v3/guider/stop`         | -           | stops guiding, a calibration and a start, whoever started them. `{}` also if there was nothing to stop                       |
| `POST /api/v3/guider/clear-graph`  | -           | empties NINA's graph and its RMS, not the history                                                                            |
| `GET /api/v3/guider/graph`         | -           | NINA's graph with the fields of `equipment/guider/graph`: `GuideSteps`, `RMS`, `PixelScale`, `MaxY` …                        |
| `GET /api/v3/guider/history?after` | -           | the steps with an `id` above `after`                                                                                         |

- A start takes from seconds to many minutes. **Canceling it really stops the guider**, also during a calibration; NINA would only stop waiting and leave PHD2 at it. The job is `running` until the guider has stopped.
  If it does not stop, the job ends as `failed` with `guider.notStopped`, not as `canceled`: **it may still be guiding**.
- Stop is never kept waiting by a start and ends its job as `canceled`. It answers when the guider has stopped, **normally within seconds, up to about 30 s later**: a client needs a longer timeout than for other
  commands. `guider.notStopped`: it goes on, or the start has not ended. Right after the answer a new start is possible.
- `guider.isGuiding` (`409`): `calibrate` true while it guides. PHD2 would go on guiding without a calibration and report success; stop first. With `calibrate` false a start while guiding succeeds at once.
- `guider.busy` (`409`): it is calibrating, a start is running, or an autofocus or the shutdown at the end of the night is.
- If the program of the guider is closed during a start, the job fails with `guider.notConnected`.

| Code                 | Status     | Meaning                                                                                      |
| -------------------- | ---------- | -------------------------------------------------------------------------------------------- |
| `guider.isGuiding`   | `409`      | see above                                                                                    |
| `guider.startFailed` | job        | it does not guide; `message` is the last error of the guider in NINA's log, or a general one |
| `guider.notStopped`  | `500`, job | it does not stop; `message` has its state                                                    |

#### History

`session`, `PixelScale` (arcseconds per pixel, `"NaN"` if unknown), `Count` (kept steps), `MaxSize` (50000) and `Steps`: `id` (from 1), `Time` (UTC), `RADistanceRaw` and
`DECDistanceRaw` in pixels of the guide camera, `RADuration` and `DECDuration` in ms, and only with PHD2 `SNR`, `StarMass` and `HFD`.

- As with the events: ask with the last `id`; when `session` is another one, begin again without `after`.
- It begins with the start of the plugin's server, and stopping, clearing the graph or connecting again does not empty it.

Fixtures: `commands/guider.<command>.json`, `errors/guider.<code>.json`.

### Camera commands

For `camera`, and on PINS also for `guidecamera`. On NINA every command of `guidecamera` answers `501` `guidecamera.notAvailable`.

| Command                                       | Body                                                          | Answer                                                                   |
| --------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `POST /api/v3/camera/capture`                 | see [capture](#capture)                                       | **job** `camera.capture`                                                 |
| `POST /api/v3/camera/abort-exposure`          | `others`, default `false`                                     | see [abort](#abort)                                                      |
| `POST /api/v3/camera/cool`                    | `temperature`, °C, -100 to 50; `minutes`, 0 to 1440, optional | **job** `camera.cool`                                                    |
| `POST /api/v3/camera/warm`                    | `minutes`, 0 to 1440, optional                                | **job** `camera.warm`; switches the cooler off at the end                |
| `POST /api/v3/camera/stop-temperature-change` | -                                                             | ends cooling and warming at the present temperature, the cooler stays on |
| `PUT /api/v3/camera/dew-heater`               | `enabled`                                                     | only with `HasDewHeater`                                                 |
| `PUT /api/v3/camera/usb-limit`                | `limit`, from `USBLimitMin` to `USBLimitMax`                  | only with `CanSetUSBLimit`                                               |
| `PUT /api/v3/camera/binning`                  | `x`, `y`: one of `BinningModes`                               | when the driver reports it, after 3 s at most                            |
| `PUT /api/v3/camera/readout-mode`             | `mode`: the position in `ReadoutModes`, from 0                | the mode of the camera now                                               |
| `PUT /api/v3/camera/readout-mode/images`      | `mode`                                                        | the one for the images of a sequence                                     |
| `PUT /api/v3/camera/readout-mode/snapshots`   | `mode`                                                        | the one for snapshots                                                    |

- Binning, readout modes and most driver settings are `camera.busy` while the camera exposes or something takes pictures. During a running sequence only its exposures count.
- On PINS NINA sets the readout mode for images or for snapshots before every exposure, so there `readout-mode` lasts only until the next one. On NINA it stays.

#### Capture

| Field         | Definition                                                                                                                                         |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `duration`    | s, 0 to 86400. Required                                                                                                                            |
| `gain`        | 0 or more; left out for the one set in NINA. `camera.notSupported` if `CanSetGain` is false, `camera.outOfRange` outside of `GainMin` to `GainMax` |
| `save`        | saves it as NINA saves its images; it then also appears in the topic `images` and the list                                                         |
| `solve`       | solves it with the plate solver of the profile. Needs no mount: without one the blind solver is used                                               |
| `detectStars` | counts and measures the stars. Takes a Raspberry Pi several seconds                                                                                |
| `targetName`  | for the name of the file, default `Snapshot`                                                                                                       |

`guidecamera` takes `duration` and `gain` only. The picture has the binning the camera is set to and the type `SNAPSHOT`. The filter wheel is not moved.

`progress` while the job runs:

| Field            | Definition                                                                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `step`           | `waiting` (until the camera starts; a sequence may be exposing), `exposing`, `downloading`, `processing`, `saving`, `solving`. Steps that were not asked for or were too short are left out |
| `exposureEndsAt` | with `exposing`. A client counts down to it by itself                                                                                                                                       |
| `image`          | from `processing` on: the id of the [picture](#image-commands). It can be shown while the rest still goes on                                                                                |

`result`:

| Field   | Definition                                                                                                   |
| ------- | ------------------------------------------------------------------------------------------------------------ |
| `image` | the id of the picture                                                                                        |
| `stars` | with `detectStars`. Its `result`: `count`, `hfr`, `hfrStDev`, the last two in pixels and left out if unknown |
| `save`  | with `save`. Its `result`: `number` and `filename`, as in the topic `images`                                 |
| `solve` | with `solve`. Its `result` as [below](#solving)                                                              |

`stars`, `save` and `solve` have a `state` of their own, `succeeded`, `failed` or `canceled`, with `result` or `error`. **The job succeeds as soon as there is a picture**, whatever
became of the three. `save` can also be `running`: the job was canceled after NINA had taken the image into its queue, and NINA writes it nevertheless.

| Code                                                     | Where      | Meaning                                                                                                                                              |
| -------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `camera.busy`                                            | `409`, job | the camera exposes, whoever started it; an autofocus, the flats, the flat wizard, another capture or the shutdown at the end of the night is at work |
| `camera.failed`                                          | job        | the driver reported an error or delivered no picture                                                                                                 |
| `images.processingFailed`                                | `stars`    | NINA or the star detection could not process it                                                                                                      |
| `images.saveFailed`, `images.diskFull`, `images.timeout` | `save`     | `message` is the reason; `images.timeout` if NINA has not saved it after 10 minutes                                                                  |
| `images.solveFailed`, `images.noFocalLength`             | `solve`    | not found or no solver; the profile has no focal length of the telescope                                                                             |

- **During a running sequence** a capture is accepted as long as the sequence is not exposing at that moment, as before. It is taken in between: if the sequence starts its next exposure
  first, the step is `waiting` until that has ended, and the sequence waits for this one in turn. A client that does not want that asks the topic `sequence` first.
- **A sequence can be started at any time**, also while a client exposes: the capture of `camera` does not lock the camera in NINA. The exposure of the client goes on, and the first one
  of the sequence waits until it has ended and was downloaded. Everything else the sequence does begins at once: a slew, a filter change or a move of the focuser spoils the picture of the
  client. A client that does not want to delay the sequence aborts its capture first.
- The same goes for whatever is started with NINA's buttons meanwhile. An autofocus of a client answers `focuser.busy` instead.
- `guidecamera` is locked during a capture, as before: the guider would expose at the same time otherwise. Guiding cannot be started until then.
- When an exposure fails, such as a driver that never delivers, the plugin aborts it, so that the camera is not shown as exposing for ever. It leaves the exposure of a sequence alone that has begun meanwhile.
- An app that comes back finds the job, running or finished, in the topic `jobs`. The last one stays there for 12 hours, its picture for one hour at least.
- It ends with `camera.timeout` one hour after the exposure should have ended.

#### Abort

Never waits behind anything. It ends the picture of a client, on whatever device that was started, as canceling the job does. With a picture already taken, only the rest is canceled and the job succeeds.

| Situation                                                | Answer                                                                                               |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| a job `camera.capture` is running                        | `200`; the job ends as `canceled`. If the camera still exposes after 3 s the driver is told directly |
| something else exposes: sequence, autofocus, flats, NINA | `409` `camera.exposureOfOthers`, nothing happens                                                     |
| the same, with `others: true`                            | `200`, the exposure is aborted                                                                       |
| nothing exposes                                          | `200`, nothing happens                                                                               |

`others` ends one exposure, not the work it belongs to. A sequence goes on: on PINS it skips the instruction, on NINA it usually waits for the time of the exposure and then treats it as failed.
To end the work, stop the sequence, cancel the job `focuser.autofocus` or stop the flats. So a client asks the user before it sends `others`. The app does not ask yet: as before its button
ends every exposure while no capture of a client is running, and only that capture otherwise.

#### Cooling and warming

- `minutes` is rounded up to a multiple of 15 s, the step in which NINA changes the target.
- The shutdown at the end of the night ends a cooling or warming that is running before it warms the camera itself.
- `progress` has `done`, 0 to 1. The temperature itself is in the topic of the camera.
- Without `minutes` it takes the time set in NINA, or none if there is none. With 0 the camera cools as fast as it can.
- The newest wins: a new `cool` or `warm` cancels the one before and begins **after it has really ended**, as NINA then sets the target to the present temperature.
  One started with the buttons of NINA is ended as well. That of a sequence cannot be ended: `camera.busy` (job, and `409` for the stop).
- `camera.notReached` (job): NINA gave up, the target was not reached. NINA does so only when the cooler is at its limit and the temperature has hardly changed for 2 minutes.
- `camera.timeout` (job): an hour after the time that was asked for it is still not there. Only the job ends. The camera goes on to the wanted temperature, and
  `stop-temperature-change`, `cool` and `warm` still work.
- Canceling the job and `stop-temperature-change` do the same: the present temperature becomes the target.
- `camera.notSupported` with `CanSetTemperature` false. Cooling keeps nobody from taking pictures.

| Code                      | Status | Meaning                                                                          |
| ------------------------- | ------ | -------------------------------------------------------------------------------- |
| `camera.outOfRange`       | `409`  | the camera has no such binning, gain, limit or mode; `message` names what it has |
| `camera.exposureOfOthers` | `409`  | abort: no client has started this exposure                                       |

Fixtures: `commands/<area>.<command>.json` with address, body and answer, one for `camera` standing for all devices, and `errors/<code>.json`.

## Taking flats

| Command                                     | Body                                                                     | Answer                                                                           |
| ------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| `POST /api/v3/flats/start`                  | below                                                                    | **job** `flats.start` with the result `runId`, that of the topic                 |
| `POST /api/v3/flats/stop`                   | -                                                                        | asks the run to stop, whoever started it, and answers at once. `{}` if none runs |
| `GET /api/v3/flats/trained-settings`        | -                                                                        | `settings`: `Filter`, `Binning`, `Gain`, `Offset`, `Brightness`, `Time` (s)      |
| `POST /api/v3/flats/add-trained-setting`    | -                                                                        | adds an empty one at the end; answers its `index`                                |
| `PUT /api/v3/flats/trained-setting`         | `index` and all fields of `GET`; of `Binning` only `X` and `Y`, 1 to 100 | replaces the values                                                              |
| `POST /api/v3/flats/remove-trained-setting` | `index`                                                                  | removes it. **Those behind it move up**                                          |

`Filter` is a position or -1 for none, `Gain` and `Offset` -1 for that of the driver.

### `flats/start`

The fields of `POST /api/flats/multimode`:

| Field        | Definition                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------ |
| `mode`       | `AutoExposure`, `AutoBrightness` or `SkyFlat`. **Differs**: required, any other value is refused |
| `filters`    | 1 or more, worked off in this order                                                              |
| `darkCount`  | dark flats for each filter, 0 to 10000, default 0; not with `SkyFlat`                            |
| `keepClosed` | default false: the cover is opened at the end                                                    |
| `targetName` | optional, name of the target in the files                                                        |

Each filter:

| Field                            | Definition                                                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `filterId`                       | index of the filter in the profile, from 0; left out or `null`: no change of the filter                                        |
| `count`                          | flats, 1 to 10000, default 20                                                                                                  |
| `binning`                        | `"2x2"`, default `"1x1"`                                                                                                       |
| `gain`, `offset`                 | default -1: that of the driver                                                                                                 |
| `histogramMean`, `meanTolerance` | target and tolerance, **percent**, 0 to 100, default 50 and 10. The profile and `FlatWizardFilterSettings` have fractions of 1 |
| `minExposure`, `maxExposure`     | s, 0 to 3600, default 0.01 and 20; `AutoExposure` and `SkyFlat`                                                                |
| `exposureTime`                   | s, 0 to 3600, default 2; `AutoBrightness`                                                                                      |
| `brightness`                     | of the panel, default 50; `AutoExposure`                                                                                       |
| `minBrightness`, `maxBrightness` | of the panel, default 0 and 32000; `AutoBrightness`                                                                            |

- The job runs until the last frame is saved and the cover has done what it should, or until everything has been cleaned up. The app may be closed: afterwards `jobs` and the topic `flats` both show it. Details
  and counters are only in the topic. Both tell the end within about a second of each other; for "may I start again" the **job** counts.
- When dark flats need the telescope covered, the topic says `WaitingForCover`; confirming stays `POST /api/flats/confirm-cover` until that address is migrated.
- Only one run at a time: `flats.busy`. A run started over the old address has no job, but it is in the topic, keeps others from starting and can be stopped here.
- Stopping, by `flats/stop`, `DELETE jobs/<id>`, the old address or the shutdown at the end of the night: the exposure is aborted, the **light is turned off and the cover stays where it is**. Flats already
  taken stay. The job is `running` until then, normally a few seconds, at most 2 minutes, and ends as `canceled`.
- A run that fails also turns the light off. A single filter that fails does not end the run; the others are taken, and the job then fails with `flats.incomplete`.
- A restart of the plugin's web server alone does not end the run: it goes on without a job, the topic shows it. A restart of NINA ends it; light and cover then stay as they were.

| Code                         | Status     | Meaning                                                                                                                                                      |
| ---------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `camera.notConnected`        | `409`      | flats need the camera                                                                                                                                        |
| `flats.busy`                 | `409`, job | flats are being taken, or something else uses camera, filter wheel or panel; a running sequence counts here. Trained settings: the profile is being switched |
| `flats.stoppedBySequence`    | job        | a sequence was started, and the run made way for it                                                                                                          |
| `flats.failed`               | job        | it ended early; `message` says why                                                                                                                           |
| `flats.incomplete`           | job        | it went to the end, but not every filter has all its flats and dark flats; `message` is the first one. Dark flats the user has declined are not missing      |
| `flats.noSuchTrainedSetting` | `409`      | no trained setting with this `index`                                                                                                                         |

`request.invalid` also for a filter that does not exist, a wrong `binning` and dark flats with `SkyFlat`.

Fixtures: `commands/flats.<command>.json`, `errors/flats.<code>.json`.

## Image commands

There are two kinds of pictures with an address of the same form:

| Kind                    | `id`              | How long                                                                                                                                                                             |
| ----------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| a **saved image**       | `b1f0c2d4e6a8-3`  | until its file is deleted or the `session` ends                                                                                                                                      |
| a **picture in memory** | `b1f0c2d4e6a8-p3` | the one NINA showed last until the next; the last capture of each camera until the next one, at most an hour once another picture comes. Older ones while there is room, four in all |

Older pictures get a sixteenth of the memory of the computer, 512 MB at most (128 MB with 2 GB); the three kept in any case can be more than that. After that `404` `images.notFound`.

| Command                              | Parameters or body                                                   | Answer                                                                                    |
| ------------------------------------ | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `GET /api/v3/images`                 | -                                                                    | `images`: all saved images of this `session`, the oldest first, with the fields of `last` |
| `GET /api/v3/images/<id>`            | `maxDimension`, pixels, 16 to 20000; `quality`, 1 to 100, default 90 | the picture as `image/jpeg`                                                               |
| `GET /api/v3/images/<id>/thumbnail`  | -                                                                    | saved images only: `image/jpeg`, the longer side 256 pixels                               |
| `GET /api/v3/images/<id>/statistics` | -                                                                    | pictures in memory only, see below                                                        |
| `POST /api/v3/images/<id>/solve`     | -                                                                    | pictures in memory only: **job** `images.solve`                                           |
| `POST /api/v3/images/<id>/prefix`    | `prefix`, without `\ / : * ? " < > \|` and control characters        | puts it in front of the name of the file, such as `BAD_`                                  |
| `DELETE /api/v3/images/<id>`         | -                                                                    | **deletes the file** and takes the image off the list                                     |

- `maxDimension` is the longer side; the picture is never enlarged. Without it the full size is sent.
- Stretch, black clipping and debayering are those set in NINA, as NINA itself shows the picture. A saved color image is always in color.
- A picture has an `ETag` and `Cache-Control: private, no-cache`: it looks different once NINA is set differently, so the browser asks each time and gets `304` without a
  body if nothing has changed. A thumbnail never changes (`immutable`).
- One picture is rendered at a time, and the same one only once for all who ask. The others wait, a minute at most: then `409` `images.busy`, and the client may ask again. The plugin does not
  notice that a client has gone, so a list loads thumbnails only, and only those that are in view.
- A picture in memory can be gone when its turn comes: `404` `images.notFound`. Renaming and deleting wait only while a file is being read, 8 s at most, then `images.busy`.
- `solve` starts to look where the mount pointed during the exposure, which the picture knows, otherwise where it points now. Without both the blind solver is used.
- `statistics` has `Width`, `Height`, `BitDepth`, `IsBayered`, `Mean`, `Median`, `StDev`, `MedianAbsoluteDeviation`, `Min`, `MinOccurrences`, `Max`, `MaxOccurrences` in ADU, `Gain` and `Offset`, left out if unknown, and `Histogram`,
  a list of points `X` and `Y`. `X` is the position of the bar.
- **The list ends with the `session`**: it is empty after a restart of the plugin or of its web server. The files are still there but have no address any more. The list of the ninaAPI survived a restart of the web server.

### Solving

`result` of `images.solve`:

| Field                           | Definition                                                      |
| ------------------------------- | --------------------------------------------------------------- |
| `rightAscension`, `declination` | center, both in degrees, J2000                                  |
| `positionAngle`                 | degrees                                                         |
| `pixelScale`                    | arcseconds per pixel of this picture, its binning included      |
| `radius`                        | degrees, center to corner; left out if the solver does not tell |
| `flipped`                       | mirrored                                                        |

| Code                                         | Status | Meaning                                                                                                           |
| -------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------- |
| `images.notFound`                            | `404`  | no such image, not in memory any more, of a previous session, or its file is gone. Deleting: it is gone, no error |
| `images.fileExists`                          | `409`  | prefix: there is a file of that name                                                                              |
| `images.failed`                              | `500`  | the file could not be renamed or deleted; `message` is the reason. The image stays on the list                    |
| `images.busy`                                | `409`  | solve: another picture is being solved for a client. Reading a picture: too many others were to be rendered first |
| `images.guideScopeUnknown`                   | `409`  | solve: a picture of `guidecamera`; NINA does not know the focal length in front of it                             |
| `images.solveFailed`, `images.noFocalLength` | job    | as with [capture](#capture)                                                                                       |
| `images.timeout`                             | job    | not solved after 15 minutes                                                                                       |

Fixtures: `commands/camera.*.json`, `commands/guidecamera.capture.json`, `commands/images.*.json` (the `Histogram` of `images.statistics` is cut after three points),
`topics/jobs.capture.*.json`, `topics/jobs.cooling.json`, `topics/jobs.images.solve.json`, `topics/images.prepared.json` and the errors named above.

## Mount commands

### Coordinates in commands

Every `rightAscension` and `declination` in a body is **J2000, both in degrees**, from 0 to 360 and from -90 to 90. NINA converts them to the
epoch of the mount. `positionAngle` is in degrees from 0 to 360, counted from north to east, as `images.solve` delivers it.
A value outside or `NaN` is `request.invalid`: the client has to bring an angle into the range itself.
The result of `images.solve` is in the same units and can be sent as it is. Careful: `RightAscension` of the topic `mount` is in **hours** and in the epoch named there.

| Command                                | Body                                                                  | Answer                                                      |
| -------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------- |
| `POST /api/v3/mount/slew`              | `rightAscension`, `declination`, `center`, optionally `positionAngle` | **job** `mount.slew`                                        |
| `POST /api/v3/mount/stop`              | -                                                                     | `200` when the mount stands and the next movement may begin |
| `POST /api/v3/mount/park`              | -                                                                     | **job** `mount.park`, result `atPark`                       |
| `POST /api/v3/mount/unpark`            | -                                                                     | **job** `mount.unpark`                                      |
| `POST /api/v3/mount/home`              | -                                                                     | **job** `mount.home`                                        |
| `PUT /api/v3/mount/tracking`           | `mode`: `Sidereal`, `Lunar`, `Solar`, `King` or `Stopped`             | `200`                                                       |
| `POST /api/v3/mount/set-park-position` | -                                                                     | `200`; where the mount points now becomes its park position |
| `POST /api/v3/mount/sync`              | `rightAscension`, `declination`                                       | `200`; the mount takes this as the place it points at       |

Moving by hand is `/ws/mount`. The guide rate stays `/api/equipment/mount/guiderate`, the settings of INDI stay `/api/indi/mount/*`.

### Slew

- `center: false` slews. `center: true` also takes pictures, solves them and corrects until the target is within the tolerance of the
  profile. With a `positionAngle`, which needs `center: true`, the rotator is turned first. These are NINA's own instructions "Slew and
  center" and "Slew, center and rotate", with the settings for plate solving of the profile.
- `progress` is `{ step }`: `slewing`, `solving` (exposure and solving), `centering` (syncing and correcting), `rotating`. The steps can repeat.
- `succeeded` means **at the target**: NINA has confirmed it, and after every slew the mount itself reports a place within 1° of where it was sent. So a stop in NINA itself ends a centering too (`mount.notReached`).
- What NINA does along with it stays: it switches tracking on, waits for the settle time and lets the dome follow. Centering and rotating also stop the
  guider, change to the filter for plate solving and back, sync the mount (unless the profile forbids it) and the rotator, and start the guider
  again. After a cancellation, and after a centering without angle that failed, the guider stays stopped, also if NINA had just begun to start it again.

### Rules

- `/ws/mount`: a `move` is `mount.slewing` as long as a job of the mount is at work, also between two movements of a
  centering. `stop` also cancels the job. The messages themselves stay as they are.
- `dome.close` is not refused because of a job of the mount and does not wait for it. A job that has not ended sends no further slew then.
- One movement at a time. **Nothing is queued and nothing is replaced**: a slew, a park or a way home is refused while another one is at work, while NINA or the hand
  controller moves the mount (`mount.slewing`), while a job of the mount is at work, somebody holds a press or the mount still brakes after one (`mount.busy`).
- Also refused, as `mount.busy`: during flats, an autofocus, the shutdown at the end of the night and any activity of the plugin that uses the mount or the camera.
  With `center` also while something takes pictures. A plain slew is not refused because of the capture of a client: it spoils the picture.
- While the roof closes, only `park` is accepted. `slew` and `home` are `mount.busy`, `unpark` is `mount.shutterNotOpen`. A centering that is at work
  ends with `mount.busy` before its next slew.
- A running sequence is no reason for a refusal, as before. The other way round, no sequence starts while a job moves the mount.
- Centering holds NINA's lock of the camera until its end, so nothing in NINA takes pictures or starts a sequence meanwhile.
- A parked mount is only unparked by `unpark`, which NINA follows by switching tracking off.
- A job belongs to the mount it began with. If NINA is connected to another one meanwhile, or anew, it sends nothing more and ends with `mount.notConnected`.
- `sync` and `set-park-position` are `mount.slewing` while the driver says that the mount moves.
- A mount that is parked, unparked or at home already gets no command; the job succeeds at once.
- A mount without a park position is slewed to the pole and its tracking stopped, as NINA does it. The result is then `atPark: false`.
- No movement is ever sent twice, whatever a client repeats.

### Stop

- There is **one** stop: `POST /api/v3/mount/stop` does the same as `stop` on [`/ws/mount`](#manual-slewing-wsmount), whose section "The stop button" applies. It ends slews, centering, park,
  home, unpark and presses, whoever started them, and never waits behind anything.
- `DELETE /api/v3/jobs/<id>`, the timeout of a job and the shutdown at the end of the night send the same stop. Only waiting less would leave most mounts moving.
- The job ends as `canceled` when the mount stands. The mount is watched until NINA has returned from the command: a movement the driver begins only after the
  abort is aborted at once. After a stop, a centering sends neither a sync nor a slew any more.
- A stop that arrives after a command was accepted wins in any case.
- With some INDI drivers the stop also ends tracking. The plugin does not switch it on again; the client decides.
- Once the shutdown parks the mount, a job that was canceled before leaves it alone.
- The answer can take up to 45 s, and waits only for the movements that were at work when it was asked. A client that wants to know earlier watches the topic. The next stop does not wait for the answer to the last one.
- A movement goes on when the client is gone and when the server of the plugin restarts; after a restart the job is not known any more, but the
  stop still ends it, a centering included, and until then other movements are `mount.busy` and a press is `mount.slewing`.

### Error codes

| Code                                                                  | Status     | Meaning                                                                                                                     |
| --------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------- |
| `mount.notConnected`                                                  | `409`, job | not connected, or lost on the way                                                                                           |
| `mount.parked`                                                        | `409`, job | the mount is parked                                                                                                         |
| `mount.slewing`                                                       | `409`      | it moves for another reason                                                                                                 |
| `mount.busy`                                                          | `409`      | see the rules; `message` names who                                                                                          |
| `mount.notSupported`                                                  | `501`      | the mount cannot do that, or does not know this tracking mode                                                               |
| `mount.shutterNotOpen`                                                | `409`      | the roof is closing, or the profile wants an open shutter before unparking (also without a connected dome, as NINA does it) |
| `mount.syncDisabled`                                                  | `409`      | the profile forbids to sync                                                                                                 |
| `camera.notConnected`, `rotator.notConnected`, `images.noFocalLength` | `409`      | centering or rotating needs them                                                                                            |
| `mount.slewFailed`                                                    | job        | the mount or NINA has refused or given up the slew, for example below the horizon limit; `message` is the reason of the log |
| `mount.notReached`                                                    | job        | it stopped elsewhere, does not report that it is parked or at home, or the angle was not reached in 10 attempts             |
| `mount.solveFailed`                                                   | job        | no picture could be solved, or the target was not reached with the attempts of the profile                                  |
| `mount.timeout`                                                       | job        | not done after 12 min, with `center` 1 h; the mount was stopped                                                             |
| `mount.stopFailed`, `mount.stopNotConfirmed`                          | `500`, job | as on `/ws/mount`. The user has to look                                                                                     |
| `mount.failed`, `mount.notResponding`                                 | `500`, job | an error of the driver; no answer from it                                                                                   |

### Instead of the ninaAPI

| ninaAPI                    | now                        | Differs                                                                                                                             |
| -------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `mount/slew`               | `mount/slew`               | a job with a true end; a second slew is refused instead of replacing the first; `rotate` and `rotationAngle` became `positionAngle` |
| `mount/slew/stop`          | `mount/stop`               | also ends park and home; answers when the mount stands                                                                              |
| `mount/park`, `mount/home` | `mount/park`, `mount/home` | jobs; refused during a slew instead of ending it; "already parked" is a success of the job                                          |
| `mount/unpark`             | `mount/unpark`             | job; the rule for the roof is a code of its own                                                                                     |
| `mount/tracking?mode=0..4` | `mount/tracking`           | by name; a mode the mount does not have is refused                                                                                  |
| `mount/set-park-position`  | `mount/set-park-position`  | an error of the driver is one                                                                                                       |
| `mount/sync?ra=&dec=`      | `mount/sync`               | coordinates are required; solving and syncing in one is not used by the app: `images.solve`, then `sync`                            |
| `mount/flip`               | -                          | not used                                                                                                                            |

Fixtures: `topics/jobs.mount.slew.json` (its progress), `commands/mount.*.json`, `errors/mount.*.json`.

The framing assistant of NINA has nothing in v3: the size of the sensor it was asked for is in the profile (`FramingAssistantSettings-CameraWidth`, `-CameraHeight`).

## Sequence commands

The advanced sequencer. Its state is the topic `sequence`. Its content, editing included, stays `/api/sequence/*` until phase 6.

| Command                          | Body                                                                       | Answer                                                                                     |
| -------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `POST /api/v3/sequence/start`    | `skipValidation`                                                           | `200` when it really runs                                                                  |
| `POST /api/v3/sequence/stop`     | -                                                                          | **job** `sequence.stop`, ends when nothing of the sequence runs any more                   |
| `POST /api/v3/sequence/skip`     | `to`: `next` (what runs now is skipped) or `end` (on to the end area)      | `200`                                                                                      |
| `POST /api/v3/sequence/reset`    | -                                                                          | `200`; the progress of all items is cleared                                                |
| `GET /api/v3/sequence/available` |                                                                            | `sequences`: names of the files in the sequence folder of the profile, subfolders with `/` |
| `POST /api/v3/sequence/load`     | either `name`, one of these, or `content`, the JSON of a file as an object | `200`                                                                                      |
| `PUT /api/v3/sequence/target`    | `index` (from 0), `name`, `rightAscension`, `declination`, `positionAngle` | `200`                                                                                      |

- **Start**: with `skipValidation: false` problems NINA finds, also inside linked templates, are the error `sequence.hasIssues`. NINA itself would open a message box and wait.
  A client shows them and starts again with `true`.
- Start is refused while it runs, without any content, during an autofocus, the shutdown at the end of the night, an activity of the plugin that moves the mount or a switch of the profile, and while something in NINA holds
  the camera. Also refused while any job moves the mount (`mount.slew`, `.park`, `.unpark`, `.home`). Not because of a capture of a client, and not because of flats, which make way.
- **Stop** is a job because the end may take minutes: an autofocus first moves everything back. NINA is told at once, before the answer. A stop
  during the start wins. Without a running sequence the job succeeds at once.
- The end of the app or of the plugin's server never changes a sequence.
- **Load**: up to 16 MB, for this command only. A target or template is put into a new sequence, as in NINA. If it fails, the sequence before stays as it is.
- **Target**: also while the sequence runs, as before. What has begun already is not changed. `index` counts all targets in the order of the sequence.

| Code                                        | Status | Meaning                                                                              |
| ------------------------------------------- | ------ | ------------------------------------------------------------------------------------ |
| `sequence.notReady`                         | `409`  | NINA has not set up its sequencer yet                                                |
| `sequence.running`, `sequence.notRunning`   | `409`  | it runs, or does not                                                                 |
| `sequence.empty`                            | `409`  | nothing to start                                                                     |
| `sequence.hasIssues`                        | `409`  | `message` has them, separated by `; `, in NINA's language                            |
| `sequence.busy`                             | `409`  | see start; or another command of the sequence is at work                             |
| `sequence.startCanceled`                    | `409`  | a stop came first                                                                    |
| `sequence.startFailed`                      | `500`  | NINA ended it before it ran; `message` is the reason of the log                      |
| `sequence.notFound`                         | `404`  | no such file in the folder of the profile                                            |
| `sequence.notLoaded`                        | `422`  | NINA does not know it as a sequence, target or template                              |
| `sequence.noSuchTarget`                     | `409`  | there is no target with this index                                                   |
| `sequence.failed`, `sequence.notResponding` | `500`  | an error in NINA; no answer from it. After a start without an answer the topic tells |

| ninaAPI                            | now                  | Differs                                                                                                     |
| ---------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------- |
| `sequence/start`                   | `sequence/start`     | answers when it runs; a start that fails is an error; no message box                                        |
| `sequence/stop`                    | `sequence/stop`      | a job until it has ended                                                                                    |
| `sequence/reset`                   | `sequence/reset`     | -                                                                                                           |
| `sequence/skip?type=`              | `sequence/skip`      | `CurrentItems` is `next`, `ToEnd` is `end`, with NINA's own button; `ToImaging` is not used                 |
| `sequence/list-available`          | `sequence/available` | an object with a list                                                                                       |
| `sequence/load`, `GET` and `POST`  | `sequence/load`      | the title is that of the file                                                                               |
| `sequence/set-target`              | `sequence/target`    | all fields are required                                                                                     |
| `sequence/state`, `/json`, `/edit` | -                    | topic `sequence` and `/api/sequence/current`, `/api/sequence/*` for editing, which every plugin with v3 has |

Fixtures: `commands/sequence.*.json`, `errors/sequence.*.json`.

## Plugins of others

What we take from them is defined here and goes through adapters in our plugin, see [THIRD-PARTY.md](THIRD-PARTY.md). Every command for one of them answers these
codes before anything else, and the topic `plugins` tells it beforehand.

| Code                  | Status | Meaning                                                                                         |
| --------------------- | ------ | ----------------------------------------------------------------------------------------------- |
| `plugin.notInstalled` | `501`  | NINA has not loaded such a plugin                                                               |
| `plugin.incompatible` | `501`  | it is there, but something we need is missing in this version; `message` names it, for the logs |

### Topic `plugins`

An object with one entry for every plugin of others we have an adapter for. At present `tppa` and `livestack`; more will follow, so a client skips
names it does not know.

| Field       | Definition                                                                                                                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `installed` | NINA has loaded it. False also for the first moments after the start of NINA                                                                                                                      |
| `version`   | such as `"2.2.7.0"`; left out if it is not installed                                                                                                                                              |
| `status`    | `ready`; `untested`: everything we need is there, but it is newer than what we have seen; `incompatible`: something is missing, or it does not respond; `notInstalled`. The first two can be used |
| `message`   | only with `incompatible`: what is missing, in English                                                                                                                                             |

Fixtures: `topics/plugins.found.json`, `topics/plugins.missing.json`.

### Topic `tppa`

Three Point Polar Alignment. The topic tells the truth also if it was started, paused or stopped at the computer, and after a restart of the plugin.

| Field                  | Definition                                                                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `state`                | `notAvailable` (see `plugins`), `idle`, `running`, `pausing` (asked to; it goes on until the next picture), `paused`                                          |
| `inSequence`           | true: the instruction of a sequence. It can be paused, but only ends with the sequence                                                                        |
| `startedAt`, `endedAt` | times; left out while there is none                                                                                                                           |
| `result`               | how the last one ended: `finished` (within the tolerance), `stopped`, `failed`. Left out while one runs, before the first one and after one in a sequence     |
| `status`               | TPPA's own text on what it is doing, in the language of TPPA. Left out while it says nothing, for example during the first slew                               |
| `progress`             | of that step, 0 to 1. **Differs** from the ninaAPI, which passes on -1 for none: left out                                                                     |
| `last`                 | the last measurement, left out before the first one. **It stays after the end**, until the next alignment begins, so an app that is opened again still has it |

`last`:

| Field                                                                                                                                                 | Definition                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `number`, `date`                                                                                                                                      | counts the measurements of this alignment from 1; when it arrived |
| `AzimuthError`, `AltitudeError`, `TotalError`                                                                                                         | **degrees**, signed except the total                              |
| `AlignmentTolerance`                                                                                                                                  | **arcminutes**; 0: TPPA never ends by itself                      |
| `InitialErrorLarge`, `InitialErrorHuge`, `DeclinationSpreadLarge`, `DeclinationSpreadArcsec`, `NearEastWest`, `DistanceToEastWest` (as TPPA sends it) | only TPPA for PINS                                                |

A value that is missing or not finite is left out. The topic changes at most once per second, a measurement takes longer.

- The instruction of a sequence is asked as well, so the topic knows it from its beginning to its end.
- After a restart of the plugin during a pause the state stays `pausing`, and the measurements of before are gone.

Fixtures: `topics/tppa.{notAvailable,idle,running,paused,finished,error}.json`.

### TPPA commands

| Command                    | Body  | Answer                                                                             |
| -------------------------- | ----- | ---------------------------------------------------------------------------------- |
| `POST /api/v3/tppa/start`  | below | **job** `tppa.align`, result: `last` of the topic                                  |
| `POST /api/v3/tppa/stop`   | -     | `200` once the alignment has ended, also if none runs; after 8 s `tppa.notStopped` |
| `POST /api/v3/tppa/pause`  | -     | `200` when TPPA has been told. It **stands when the topic says `paused`**          |
| `POST /api/v3/tppa/resume` | -     | `200`; without a pause it does nothing                                             |

The settings of TPPA stay `/api/tppa/info`, `/options` and `/reset`.

#### `tppa/start`

| Field                      | Definition                                                                   |
| -------------------------- | ---------------------------------------------------------------------------- |
| `manualMode`               | **required**. true: the user moves the mount; the only way without a mount   |
| `startFromCurrentPosition` | **required**. false: TPPA first slews to its starting point next to the pole |
| `eastDirection`            | optional, true: the next points are to the east                              |
| `exposureTime`             | optional, s, 0.001 to 3600                                                   |
| `gain`                     | optional, from -1; -1: that of the driver                                    |
| `binning`                  | optional, whole number from 1 to 100, for both directions                    |
| `filter`                   | optional, the **name** of a filter of the profile                            |

**What is left out stays as it was last set**, by an earlier start or in TPPA's window; that is how TPPA does it. The two fields that decide where
the mount goes are required for this reason.

- The job runs until TPPA ends: `succeeded` when the error is within the tolerance, `canceled` when it was stopped, here or at the computer. Up to 6 hours, then it is stopped with `tppa.timeout`.
  Closing the app does not end it.
- It has no `progress`: look at the topic.
- Neither parks nor unparks. TPPA stops the guiding, and may switch tracking off at its end (a setting of TPPA).
- A start is never repeated. If TPPA only gets to it after the job has failed with `tppa.notResponding`, it is stopped at once.

#### Stopping

- `tppa/stop`, `DELETE jobs/<id>` and the shutdown at the end of the night all stop it, `tppa/stop` also what was started at the computer. It works during the start too, and does not wait for anything else.
- The stop is sent again every 2 s until TPPA has ended. The answer `tppa.notStopped` after 8 s means **still running**: the mount or the camera may only need longer. The topic tells the end. The job ends as `failed` with the same code if TPPA has not ended after 60 s.
- With `manualMode` TPPA does not notice a stop while it waits for the user to turn the mount. From the second stop on it is paused as well, which lets it end; the topic may say `pausing` for a moment.
- With `plugin.incompatible` and `tppa.notResponding` the stop **was sent**, but nobody knows whether it has worked.
- It ends the alignment, not a slew that somebody else has started. The stop of the mount (`/ws/mount`, `mount/stop`) in turn ends the alignment too: it would slew again otherwise.

| Code                                                   | Status     | Meaning                                                                                                                                     |
| ------------------------------------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `camera.notConnected`, `mount.notConnected`            | `409`      | the mount only without `manualMode`                                                                                                         |
| `filterwheel.notConnected`, `filterwheel.noSuchFilter` | `409`      | only with `filter`                                                                                                                          |
| `mount.parked`, `mount.slewing`                        | `409`      | also with `manualMode`, if a mount is connected                                                                                             |
| `tppa.busy`                                            | `409`, job | an alignment, a sequence, a job or an activity uses one of the devices, the camera takes pictures, or somebody holds a press on `/ws/mount` |
| `tppa.notRunning`                                      | `409`      | pause, resume: there is nothing to pause                                                                                                    |
| `tppa.inSequence`                                      | `409`      | stop: it belongs to the sequence. Stop that                                                                                                 |
| `tppa.refused`                                         | job        | TPPA's own check: `message` has its reasons in the language of NINA, such as a missing location or a gain out of range                      |
| `tppa.notStarted`                                      | job        | TPPA has taken the message, but nothing has begun after 15 s                                                                                |
| `tppa.notResponding`                                   | `500`, job | the plugin hangs                                                                                                                            |
| `tppa.notStopped`                                      | `500`, job | see above. The user has to look                                                                                                             |
| `tppa.failed`                                          | job        | TPPA gave up, the log of NINA has the reason; or it did not take `manualMode` or `startFromCurrentPosition` and was stopped                 |

Fixtures: `commands/tppa.<command>.json`, `errors/tppa.<code>.json`.

### Topic `livestack`

| Field     | Definition                                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `state`   | `notAvailable` (see `plugins`), `stopped`, `running`, `stopping` (it works off the frame it has begun; a start is refused until then) |
| `targets` | the stacks by target, in the order of the tabs in NINA. **They stay after a stop**, until a reset                                     |

Each target: `target` (the name, may be empty), `stacks`, and `suggested`: the filters for `red`, `green`, `blue` that Livestack's own assistant would propose, left out while there
is no stack. Two colors can have the same filter.

Each stack:

| Field                                 | Definition                                                                                                                    |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `filter`                              | the name; a color camera has `R_OSC`, `G_OSC` and `B_OSC`; a color combination has `RGB`                                      |
| `isColor`                             | true: a color combination, at most one per target                                                                             |
| `count`                               | frames in the stack; left out for a color combination                                                                         |
| `redCount`, `greenCount`, `blueCount` | only of a color combination: the frames its picture was made of                                                               |
| `imageId`                             | **another one whenever the picture is another one**, also after a change of the stretch in NINA. Left out while there is none |

So a client loads a picture when `imageId` has changed, and needs no event. A frame Livestack does not take, such as one with too few stars, changes nothing, and Livestack does not say so.

A color combination is made again when one of its stacks has got another frame, whether or not its tab is in front in NINA.

Fixtures: `topics/livestack.{notAvailable,running,stopped,error}.json`.

### Livestack commands

| Command                                     | Body                             | Answer                                                                                                |
| ------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `POST /api/v3/livestack/start`              | -                                | `200` when it runs, also if it did already                                                            |
| `POST /api/v3/livestack/stop`               | -                                | `200` when it has stopped or is `stopping`, also if it did not run                                    |
| `POST /api/v3/livestack/reset`              | -                                | **job** `livestack.reset`: removes all stacks. If it runs it goes on and begins new ones              |
| `POST /api/v3/livestack/combine`            | `target`, `red`, `green`, `blue` | **job** `livestack.combine`: a color combination of three stacks; replaces the one of this target     |
| `POST /api/v3/livestack/remove-combination` | `target`                         | **job** `livestack.removeCombination`                                                                 |
| `GET /api/v3/livestack/images/<imageId>`    | -                                | JPEG; `maxDimension` and `quality` as for `images/<id>`. It never changes, so the browser may keep it |

- **Livestack takes no pictures.** While it runs it stacks every light and every snapshot NINA **saves**, of a sequence, of the buttons in NINA and of `camera/capture` with `save`.
  A capture that is not saved is not stacked. It keeps nobody from using the camera, and nobody keeps it from starting.
- `target` and the filters are compared exactly, as they are in the topic. A target without a name cannot be combined.
- The jobs wait until Livestack has finished the frame it works on. Each takes at most 5 minutes.
- Only the current picture of a stack can be loaded. For an older `imageId` the answer is `404`: look at the topic again.
- Raw pixels, statistics and settings stay `/api/raw-image/livestack…` and `/api/livestack/*`.

| Code                      | Status     | Meaning                                                                                                                                             |
| ------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `livestack.busy`          | `409`, job | it is just stopping; another job of Livestack runs; it is still stacking a frame of this target after 60 s; a picture: too many others are rendered |
| `livestack.noSuchStack`   | `409`, job | no such target or filter, or no color combination to remove                                                                                         |
| `livestack.combineFailed` | job        | Livestack could not make the picture, for example of stacks of different size. The old combination stays                                            |
| `livestack.notResponding` | `500`      | the message had no effect within 8 s. A dialog that is open at the computer can be the reason, and it may still start or stop afterwards            |
| `livestack.notFound`      | `404`      | no such picture, or not any more                                                                                                                    |
| `livestack.failed`        | `500`, job | everything else; `message` says what                                                                                                                |

Fixtures: `commands/livestack.<command>.json`, `errors/livestack.<code>.json`.

## Copying images to a USB drive

A USB stick or USB disk at the computer NINA runs on: a Raspberry Pi without a screen, or the imaging PC. Not the phone.

### Topic `storage`

`drives`: the USB drives that are plugged in, empty if there are none. One entry per partition with a file system.

| Field                     | Definition                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------- |
| `id`                      | new each time a drive is plugged in, and after a restart of the plugin; begins with the `session` |
| `name`                    | the label of the drive, otherwise its size or its letter                                          |
| `state`                   | see below                                                                                         |
| `path`                    | where its files are, only with `ready` and `readOnly`                                             |
| `freeBytes`, `totalBytes` | only with `ready` and `readOnly`; read every 2 s                                                  |

| `state`      | Meaning                                                                                             |
| ------------ | --------------------------------------------------------------------------------------------------- |
| `preparing`  | just plugged in. The system mounts it, and on Linux the plugin does it after 6 s if nobody else has |
| `ready`      | can be written to                                                                                   |
| `readOnly`   | write protected, damaged, or a Linux file system that belongs to somebody else                      |
| `unreadable` | no file system this computer can mount, or it was not allowed to                                    |
| `ejected`    | everything is written, it can be pulled. Linux only: on Windows it disappears from the list instead |

Never in the list: drives the system runs from, and the one that holds the image folder of the active profile.

### Storage commands

| Command                                   | Body                                 | Answer                                                                                                        |
| ----------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `GET /api/v3/storage/drives/<id>/pending` | -                                    | what a copy without `paths` would do. Reads the whole image folder, so it can take a while: allow 60 s        |
| `POST /api/v3/storage/copy`               | `drive`, `paths`?, `fill`?, `eject`? | **job** `storage.copy`. Without `paths` the whole image folder of the active profile                          |
| `POST /api/v3/storage/eject`              | `drive`                              | **job** `storage.eject`: writes what is outstanding and unmounts. Succeeds at once if it is `ejected` already |

`pending` answers `files` and `bytes` that are to be copied, `present` (files that are on the drive already), `tooLarge` (files the file system of the drive cannot hold: 4 GB
and more on FAT32) and `fits`, whether there is room. Without room also `fittingFiles` and `fittingBytes`, what `fill` would copy.

`paths` are 1 to 5000 absolute paths of files and folders. With `eject` true the drive is ejected after everything was copied.

- Everything goes into the folder `Touch-N-Stars` on the drive, with the folders it has below the image folder. A path outside of the image folder keeps only its own name.
- **Nothing on the drive is overwritten or deleted.** A file that is there with the same size counts as present. One of another size stays, and the new one gets ` (2)` behind its name.
- Characters that FAT, exFAT and Windows do not allow in a name become `_`.
- Hidden files and folders, links, and files that were changed within the last 5 s are left out. The next copy takes them.
- A file is written under the name `.<name>.tns-part`, flushed to the drive and then renamed. So a file with its real name is complete, whatever happens. The next copy removes such rests.
- While a sequence runs or the camera exposes it copies at most 10 MB/s.
- The job checks first and copies nothing if the room does not suffice. With `fill` true it copies the newest files there is room for instead, those first; `noRoom` counts the others.

`progress` of `storage.copy`: `drive`, `step` (`checking`, `copying`, `ejecting`), and with `copying` `files` and `bytes` that are done, `totalFiles`, `totalBytes` and `name`, the current file.
`result`: `drive`, `files` and `bytes` that were copied, `present`, `tooLarge`, `noRoom`, `failed` (files that could not be read, or whose name the drive refuses) and `ejected`. `ejected` is false although it was asked for if another program
still uses the drive or this computer cannot eject it; what was copied is safe then too.

Both jobs use the drives: only one runs at a time, a second one answers `storage.busy`. Both can be canceled; what was copied stays. When the server of the plugin stops, a copy is canceled.

| Code                     | Status     | Meaning                                                                                       |
| ------------------------ | ---------- | --------------------------------------------------------------------------------------------- |
| `storage.notFound`       | `404`, job | the drive is not plugged in, or no longer: also when it was pulled out during the job         |
| `storage.notReady`       | `409`      | `preparing`, `unreadable` or `ejected`                                                        |
| `storage.readOnly`       | `409`, job | cannot be written to                                                                          |
| `storage.noImageFolder`  | `409`      | the image folder of the profile does not exist                                                |
| `storage.notEnoughSpace` | job        | nothing was copied, or somebody else has filled the drive meanwhile                           |
| `storage.inUse`          | job        | `storage.eject`: another program uses the drive                                               |
| `storage.notEjectable`   | job        | `storage.eject`: this computer never can, e.g. a USB disk on Windows without an administrator |

Fixtures: `topics/storage.<state>.json`, `topics/jobs.storage.copy.json`, `topics/jobs.storage.copied.json`, `commands/storage.<command>.json`, `errors/storage.<code>.json`.

## Files

Files and folders of the computer NINA runs on. Browsing, reading, renaming and deleting are not in v3: `/api/filesystem/*` of the plugin does that.

| Command                       | Body              | Answer                                                                                          |
| ----------------------------- | ----------------- | ----------------------------------------------------------------------------------------------- |
| `POST /api/v3/files/copy`     | `paths`, `target` | **job** `files.copy`: files and folders into the folder `target`                                |
| `POST /api/v3/files/move`     | `paths`, `target` | **job** `files.move`: the same, and the originals are gone afterwards                           |
| `GET /api/v3/files/thumbnail` | -                 | a JPEG of a FITS or XISF file. `?path=`, `?maxDimension=` 16 to 512, otherwise 160, `?version=` |

`paths` are 1 to 5000 absolute paths, `target` is the absolute path of a folder that exists.

- **Nothing is overwritten.** If the name is taken, the new one gets ` (2)` behind it.
- On the same drive a move only changes the names and is done at once. To another drive everything is copied first; the originals are deleted when all of it has been written. A file that was changed since it was copied stays, and its entry counts as failed. A move that was
  canceled or failed leaves all originals that were to be copied.
- `progress`: `files`, `bytes`, `totalFiles`, `totalBytes` and `name`, only while something is copied. `result`: `done` and `failed`, how many of the `paths`. One that is a link, has a link in it, or has a name the target does not allow counts as failed, and its original stays.
- While a sequence runs or the camera exposes it copies at most 10 MB/s.
- One at a time, and not while `storage.copy` or `storage.eject` run: `files.busy`, or `storage.busy` the other way round.

The thumbnail is read from some rows of the file, stretched, and gray for a color camera. With `version`, any text that changes with the file, the browser keeps it for good.
Compressed and all other files answer `files.noThumbnail`.

| Code                   | Status | Meaning                                                  |
| ---------------------- | ------ | -------------------------------------------------------- |
| `files.notFound`       | `404`  | there is no such folder or image                         |
| `files.intoItself`     | `409`  | `target` is one of the `paths` or lies in it             |
| `files.notEnoughSpace` | job    | nothing was copied, or the drive has filled up meanwhile |
| `files.readOnly`       | job    | NINA must not write there                                |
| `files.noThumbnail`    | `415`  | not a FITS or XISF file with plain pixels                |

Fixtures: `commands/files.<command>.json`, `topics/jobs.files.move.json`, `errors/files.<code>.json`.

## Profile commands

The topic is [`profile`](#profile).

### Commands

| Command                       | Body            | Answer                                                                                                                    |
| ----------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v3/profile`         | -               | the active profile with the fields of `profile/show?active=true` of the ninaAPI, and `revision` from before it was read   |
| `GET /api/v3/profile/list`    | -               | `profiles`, each with `Id`, `Name`, `Description`, `IsActive`, `LastUsed`                                                 |
| `GET /api/v3/profile/horizon` | -               | `Azimuths` and `Altitudes`, degrees, same length; both empty without a horizon. NINA adds a point at 360 if there is none |
| `PUT /api/v3/profile/value`   | `path`, `value` | changes one value of the active profile; answers `path` and `value` **as stored**                                         |
| `PUT /api/v3/profile/active`  | `id`            | **job** `profile.switch` with the result `id`. Succeeds at once if it is active already                                   |
| `POST /api/v3/profile/add`    | -               | a new one with NINA's defaults; answers its `id`. It is not active                                                        |
| `POST /api/v3/profile/clone`  | `id`            | a copy; answers the `id` of the copy, which NINA names `<name> Copy`                                                      |
| `DELETE /api/v3/profile/<id>` | -               | removes it for good. No body                                                                                              |

**Differs** from the ninaAPI: `GuideCameraSettings` is only there on PINS, `PluginSettings` never. The list has no `Location`, the path of the file.

**Secrets**: `PlateSolveSettings.AstrometryAPIKey` and `.PinPointAllSkyApiKey` are left out and cannot be set (`profile.noSuchSetting`): the app does not use them. **Differs** from the
ninaAPI. `OpenWeatherMapAPIKey`, `TheWeatherCompanyAPIKey` and `WeatherUndergroundAPIKey` in `WeatherDataSettings` are there as plain text for everybody in the network, as the app shows and
writes them.

#### `PUT /profile/value`

`path` is the way through the answer of `GET /profile`, joined with `-`; the entry of a list is its index from 0:
`TelescopeSettings-FocalLength`, `FilterWheelSettings-FilterWheelFilters-0-FlatWizardFilterSettings-Gain`. Besides those with two and more parts there are only `Name` and `Description`.

`value` has the type of the present value. **A text such as `"3.76"` or `"true"` is not a number or a boolean** (the ninaAPI took texts only):

| Present value | `value`                                                                                                                          |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| number        | a number, a whole one where NINA stores whole ones. `null` where NINA leaves it to the driver, e.g. `CameraSettings-Gain`        |
| boolean       | `true` or `false`                                                                                                                |
| text          | a text, `""` to clear it; `Name` must not be empty                                                                               |
| enum          | its name, or its number                                                                                                          |
| filter        | its name or its position in the profile, `null` for none; the answer contains the whole filter. Only `PlateSolveSettings-Filter` |

- `400 request.invalid`: wrong type, not a finite number, no such enum value or filter, or out of range. `message` says what the path takes. Ranges are wide and keep out only
  what can never be meant, among others: latitude ±90°, longitude ±180°, elevation -1000 to 10000 m, pixel size 0 to 1000 µm, binning 1 to 100, temperatures -273 to 100 °C, ratios and histogram
  values 0 to 1, times 0 to 86400 s, `GuiderSettings-PHD2HistorySize` from 1. Several setters of NINA round or limit further: use `value` of the answer.
- `AstrometrySettings-Latitude`, `-Longitude` and `-Elevation` also tell the rest of NINA. The mount is not changed.
- `AstrometrySettings-HorizonFilePath` is a path on the computer of NINA. The file is loaded first: if it cannot be read, the old horizon stays. `""` removes the horizon.
- Changing the `<Section>-Id` of a device chooses nothing in NINA's lists; use `connect` with a `deviceId`.
- Values of plugins and `ApplicationSettings`, `ColorSchemaSettings` cannot be set.

#### Switching

- NINA loads the other profile and all its parts take over the new settings; this takes about a second. NINA drops changes it has not saved yet, so the
  job first waits until the last change is 1.5 s old. Connected devices stay connected, as when switching in NINA itself; disconnect them first if the
  profiles belong to different equipment.
- `profile.busy` (`409`) while a sequence runs (the advanced or the simple one), while any other job of `/api/v3` runs, or while an autofocus, flats, the shutdown at the end of the night or
  another activity of the plugin runs. It is **not** refused because of something done by hand in NINA. While it switches, new jobs are not refused, but changes of
  values and of trained flat settings are.
- It cannot be canceled (`jobs.cannotCancel`). Read the profile again when the topic has the new `id`.

| Code                       | Status     | Meaning                                                                                                                                                                                             |
| -------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profile.noSuchSetting`    | `404`      | no such `path`, or one that cannot be set                                                                                                                                                           |
| `profile.horizonNotLoaded` | `409`      | the file does not exist or is no horizon; `message` is NINA's reason                                                                                                                                |
| `profile.folderNotFound`   | `409`      | a folder of the sequencer (`SequencerTargetsFolder`, `SequencerTemplatesFolder`) that does not exist; NINA would end itself with an error                                                           |
| `profile.notFound`         | `404`, job | no profile with this `id`                                                                                                                                                                           |
| `profile.isActive`         | `409`      | the active profile cannot be removed                                                                                                                                                                |
| `profile.inUse`            | `409`      | remove, clone: another NINA has it open                                                                                                                                                             |
| `profile.notLoaded`        | job        | NINA could not load it, because another NINA has it open or its file is damaged. The old one stays active                                                                                           |
| `profile.busy`             | `409`, job | see above; for all other changes: another change has not ended for 8 s. As the error of the job: the profile was changed without a pause for 30 s                                                   |
| `profile.notResponding`    | `500`      | NINA did not answer for 10 s, probably because a window blocks its user interface. The change **may still be made**                                                                                 |
| `profile.failed`           | `500`, job | NINA reported an error; `message` is its text. For a switch also: the new profile **is** active, but not all parts of NINA have followed, and changes are no longer saved. NINA has to be restarted |

Fixtures: `commands/profile.<command>.json`, `errors/profile.<code>.json`.

## Application

| Command                                | Answer                                                                                                                                            |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v3/application`              | `version` of NINA, or of the NINA in PINS; `startedAt`; `time`, the clock of the computer. Times in UTC                                           |
| `GET /api/v3/application/plugins`      | `plugins`: names of the folders of the installed plugins, sorted. NINA has no list for plugins; one that was only just removed may still be in it |
| `GET /api/v3/application/events?after` | `session` and `events` with an `id` above `after`, the oldest first; all of them without `after`                                                  |

`time` is for comparing clocks, so take the duration of the request into account. Whether the plugin can be reached is told by `/info`, not by a version of NINA.

An event has `id` (from 1), `Event`, `Time` (UTC), with `GUIDER-STATE` a `State`, and with `MOUNT-SLEWED` `To` with `RAString` and `DecString`:

| `Event`                                                                                                                                                                 | When                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<D>-CONNECTED`, `<D>-DISCONNECTED` with `CAMERA`, `GUIDECAMERA`, `MOUNT`, `FOCUSER`, `FILTERWHEEL`, `ROTATOR`, `DOME`, `SWITCH`, `FLAT`, `WEATHER`, `SAFETY`, `GUIDER` | the connection of a device                                                                                                                                                  |
| `MOUNT-SLEWED`                                                                                                                                                          | the end of every goto over NINA                                                                                                                                             |
| `MOUNT-SLEW-START`, `MOUNT-SLEW-STOP`                                                                                                                                   | seen at the mount, whoever moved it. NINA only asks it now and then, so they are late and a short slew has none                                                             |
| `MOUNT-TRACKING-START`, `MOUNT-TRACKING-STOP`                                                                                                                           | seen at the mount                                                                                                                                                           |
| `MOUNT-PARKED`, `MOUNT-UNPARKED`, `MOUNT-BEFORE-FLIP`, `MOUNT-AFTER-FLIP`                                                                                               | over NINA                                                                                                                                                                   |
| `GUIDER-START`, `GUIDER-STOP`, `GUIDER-DITHER`, `GUIDER-STATE`                                                                                                          | `State` in the words of the guider, as in the topic                                                                                                                         |
| `AUTOFOCUS-STARTING`, `AUTOFOCUS-POINT-ADDED`, `AUTOFOCUS-FINISHED`, `ERROR-AF`                                                                                         | `ERROR-AF`: it failed                                                                                                                                                       |
| `PLATESOLVE-START`, `PLATESOLVE-SUCCESS`, `PLATESOLVE-FAILED`, `ERROR-PLATESOLVE`, `MOUNT-CENTER`                                                                       | from NINA's log, and only if it logs with the level Info or finer. With blind failover the failed solve and the blind one are two pairs. Two solves at once can be mixed up |

- The list begins with the start of the plugin's server and keeps the newest 10000. **It is another list when `session` changes**: forget the old `id`s and ask without `after`.
- There is no event on the socket that tells of a new entry. Ask while a view needs it, with the last `id`.
- Other events of the ninaAPI are missing: the app does not use them.

Fixtures: `commands/application.info.json`, `commands/application.events.json`.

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
  The same when the driver has not returned from the stop after 1 s; the plugin cannot ask it then.
- A stop the driver refuses is repeated every 0.5 s.
- The plugin repeats a stop only while nothing hints at another movement: a target, a park or a way home that has begun since,
  a parked mount. When in doubt it leaves the mount alone. NINA does not show a movement that somebody has started past it, for
  example with the hand controller; such a one can get the two repeats.
- After 15 s it gives up with `mount.stopNotConfirmed`. **It never aborts by itself.**
- No other command is ever repeated.
- `mount/disconnect` sends the stop before it disconnects. When the mount is disconnected in any other way, on the computer or because the
  connection is lost, one last stop is tried, which only drivers past NINA (INDI) can still hear: the axis may go on moving.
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
- It also cancels the job that moves the mount, and ends TPPA unless that runs with `manualMode`, where the user moves the mount.
- So `stop` is for the stop button only. The end of a press is `release`, which never aborts.
- It is meant for what moves at that moment. The abort is sent once per `stop`, and a slew that somebody else starts afterwards is not touched. The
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

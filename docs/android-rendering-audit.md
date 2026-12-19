# Android rendering audit

The Play Console sample covers Android artifact 60 (6.4.0). The comparison
below uses the development branch at `198ef06f4`. Check the installed web
bundle version separately when reproducing a report from an updated app.

## What changed

- The status bar keeps the guider mounted. Defer Chart.js construction until
  the panel has visible data. Skip identical snapshots and hidden updates.
  Leave the PHD2 status poll running for the star-lost indicator.
- The star profile now redraws after canvas resize or a change to the plotted
  values. A positive SNR changing to another positive SNR only changes text.
- The atlas target panel samples the view center every 100 ms while visible
  without scheduling a callback for every display frame. The hidden atlas
  stops tracking nested mount updates and reads current state on return.

## Chrome comparison

Use the browser-test fake backend and phone and tablet viewports. Count
`clearRect` calls on the guider canvas only. Stop the graph poller and stub
`fetchGraphInfos` for the probe. Replace `chartInfo` with fresh objects using
history size 20, Y limits ±2, and one step with ID 1, RA 1 and Dec 0.1.
Allow the panel layout to settle after opening. Both viewports gave these counts.

| Action | Original GuiderGraph | Updated GuiderGraph |
| --- | ---: | ---: |
| Supply data while closed | 1 | 0 |
| Open the panel | 2 | 2 |
| Supply ten identical snapshots 35 ms apart | 10 | 0 |
| Correct RA to 0.5 with the same ID | 1 | 1 |
| Close, wait for layout, then change RA to 0.8 | 1 | 0 |
| Reopen | 1 | 1 |

These counts measure canvas work in a synthetic workload. They cannot predict
the percentage of Android daily sessions with excessive slow frames.

## Pixel 7 baseline on Android 17

The installed Android package reported version 6.4.0, build 60. The web
bundle revision was not independently verified. These samples predate the
branch changes on the phone. Each row uses differences between Android
`gfxinfo` counters while the app was in the foreground with the screen awake.
CPU combines app and WebView process CPU time as a percentage of one core.

| View | Seconds | CPU | New frames | Janky frames | Slow draw commands |
| --- | ---: | ---: | ---: | ---: | ---: |
| Camera, no capture | 65.9 | 27.3% | 0 | 0 | 0 |
| Sequence loaded, idle | 66.0 | 31.4% | 0 | 0 | 0 |
| Atlas, clock paused, compass off | 61.6 | 28.2% | 62 | 50 | 49 |
| Native guider, looping | 65.6 | 53.1% | 154 | 123 | 122 |
| Native guider, stopped with last frame visible | 65.7 | 42.5% | 66 | 60 | 59 |
| Native guider, stopped on Graph | 65.6 | 34.6% | 0 | 0 | 0 |
| Native guider, stopped on Frame again | 65.9 | 41.4% | 66 | 56 | 56 |

The native guider showed looping with 0.5 s exposures after sampling. Its UI
frame count includes status updates. It does not measure camera frame rate.
With looping stopped, the status read “Gestoppt” before and after the sample.
All 65 intervals between the 66 UI frames were 951–1064 ms, with a median
of 998 ms. The displayed image age advanced from 18 to 96 seconds across
the two status checks surrounding the sample. The one-second subtitle timer
in `NativeFrameView.vue` matches that cadence. The Graph comparison removes
the whole frame view, so it cannot isolate the subtitle. The branch now
shows a fixed local capture time while stopped. Repeat the stopped Frame
measurement with that build and check that looping restores the live age.

The camera and sequence samples exclude navigation and loading. With no
new frames, neither sample provides a jank rate for interactive use.

The counters do not identify which frames overlap between categories.
The secondary field-of-view canvas was cleared every second even with
unchanged geometry. The branch skips identical paints.

## Adaptive atlas clock

Beta 8 uses the [pan optimization branch](https://github.com/JohannesWorks/celestia_atlas/tree/d1a953c635445dc61cf66966324fa7bcaf8b7863)
based on upstream `679cb16`. This build retains the original clock cadence.
The subsequent [survey optimization](https://github.com/JohannesWorks/celestia_atlas/tree/0ab1fcfab5e4381fbbf2a0e2b8de83fe8c6867e0)
on the test branch keeps the Beta 8 version. The original release tag still
points to the earlier build.
The earlier build at `80367b0b7` opted into `adaptiveClockRedraw` from the
[engine fork](https://github.com/acocalypso/celestia_atlas/compare/main...JohannesWorks:perf/adaptive-atlas-clock).
The one-to-five-second interval only applies to clock-driven redraws at 1×.
The viewer still computes time continuously. After upstream merges the
change, update the package, lockfile and observed-frame revision test together
and re-enable the option in `CelestiaAtlasView.vue`.

### Original engine comparison on test/atlas-upstream

This branch uses upstream `679cb16`, the parent of the fork change
`8d5ac97`, with the same host optimizations as `80367b0b7`. Both native
web builds ran against the local simulated backend in headless Chrome
with a 390 × 844 viewport. We counted animation callbacks drawing the
main atlas canvas and summed their elapsed time.

| State | Original draws / time | Fork draws / time |
| --- | ---: | ---: |
| Wide, 1×, 15 s | 15 / 158.2 ms | 3 / 33.0 ms |
| Paused, 15 s | 0 / 0 ms | 0 / 0 ms |
| Wide, resumed, 15 s | 15 / 163.4 ms | 3 / 37.1 ms |
| Narrow after wheel zoom, 15 s | 15 / 158.6 ms | 15 / 155.3 ms |

Both builds drew immediately on zoom. The fork avoided 80% of periodic
wide-view draws. Callback time excludes asynchronous GPU work. These
results do not measure total Android CPU usage or battery consumption.

### Pixel 7 clock interval comparison

The installed engine asset matched the original build (`celestia-engine-C2e5CmeQ.js`).
In the stationary wide view at 1× with compass visible, WebView DevTools
temporarily changed only the engine's periodic redraw from 1 to 5 seconds
when resuming the viewer. This simulates the fork's wide-view interval.
The installed build stayed unchanged. The original interval was restored
before the last sample. CPU includes the app and renderer relative to one core.

| Interval | Seconds | CPU | New Android UI frames | Janky frames |
| --- | ---: | ---: | ---: | ---: |
| 1 s | 45.45 | 53.2% | 80 | 31 |
| 5 s | 45.39 | 44.6% | 65 | 44 |
| 5 s | 45.42 | 41.3% | 65 | 38 |
| 1 s | 45.51 | 53.2% | 66 | 23 |

Combined CPU fell from 53.2% to 43.0% at the longer interval. Late UI
frames increased from 54 to 82 across roughly 91 seconds per interval.
These Android counters include overlays and do not isolate canvas draws.
The samples cover idle viewing only. They do not measure pan smoothness,
Play Console session rates or the complete fork running on Android.

In the local Chrome phone viewport, the integrated build drew the wide sky
twice in 10.5 seconds, zero times while paused and twice again after resuming.
After a wheel zoom into a narrow field, four periodic draws arrived at
approximately 1, 2, 3 and 4 seconds. Both zoom directions requested an
immediate draw. These counts cover the main atlas canvas only. The Android
measurements above predate this change.

## Pixel 7 follow-up with the Beta 7 web bundle

The updater reported `6.8.0-beta7-beta`. With the atlas in the foreground
and no panning or zooming, Android recorded the following counter changes.

| Atlas state | Seconds | CPU | New frames | Janky frames | Slow draw commands |
| --- | ---: | ---: | ---: | ---: | ---: |
| Clock at 1×, compass visible | 65.8 | 58.6% | 876 | 63 | 63 |
| Clock at 1×, compass hidden | 65.7 | 46.0% | 70 | 62 | 62 |
| Clock paused, compass hidden | 61.5 | 34.5% | 0 | 0 | 0 |

The paused sample ends before the clock sheet was reopened. The frame count
stayed at 8,922 throughout the first 16 observations. The previous paused
sample had 62 new frames in 61.6 seconds. CPU use was higher in the new
paused sample. Other app activity and the exact view were not controlled
across builds.

Hiding the compass reduced total frames considerably, while late frames
remained close to one per second. The fraction of late frames therefore
rose from 7.2% to 88.6%. These are local frame counts, not Play Console
daily session rates. The clock label and other overlays can update even
when the main sky canvas skips a redraw.

After restarting Beta 7, a second pair of samples in reverse order with
the same view and a running clock showed the same pattern.

| Compass | Seconds | CPU | New frames | Janky frames | Slow draw commands |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hidden | 45.1 | 40.5% | 47 | 41 | 37 |
| Visible | 45.1 | 56.7% | 590 | 38 | 38 |

With the compass visible, the final frame history showed recurring groups
of about 13 frames over 133 ms. The needle has a 120 ms CSS transition.
The host now keeps the last needle angle on clock ticks until the displayed
tenth changes. Pan and sensor updates retain full precision. Repeat the
stationary test on a new bundle to measure the effect.

### CPU breakdown before the needle change

With the compass visible, six five-second Android top thread samples per
state gave these approximate averages as a percentage of one logical CPU.
The thread columns are already included in the process totals.

| Clock | App process | WebView renderer process | RenderThread | CrRendererMain |
| --- | ---: | ---: | ---: | ---: |
| Running at 1× | 31.6% | 24.5% | 5.6% | 16.9% |
| Paused | 21.7% | 16.1% | 0.3% | 10.2% |

Pausing the clock leaves the rest of the app running. NetworkService
and SensorsHandlerT also remained busy. Thread names alone cannot identify
the responsible requests, listeners or JavaScript functions.

### Pixel 7 after the needle update

The updater reported a fresh bundle at 19:21:49 with the same version
(`6.8.0-beta7-beta`, SHA-256 prefix `0e95a5ac0023`). Each row covers
45.1 seconds without input. CPU is the sum of app and WebView renderer
process time relative to one core. Sensor thread time is included.

| View | CPU | SensorsHandlerT | New frames | Janky frames | Slow draw commands |
| --- | ---: | ---: | ---: | ---: | ---: |
| Atlas 1×, compass visible | 44.9% | 3.3% | 73 | 44 | 44 |
| Atlas 1×, compass hidden | 39.5% | 3.3% | 45 | 41 | 41 |
| Night Summary, no session selected | 33.0% | 3.8% | 0 | 0 | 0 |

Compared with the previous 45-second visible sample, frame count fell
by 88% and CPU by 11.8 percentage points. Late frames did not decrease.
These are individual samples with a changing sky and live background work.
Android showed a Chromium rotation vector subscription at a requested
16,666 µs interval, still active in Night Summary. The atlas stays mounted
when hidden. Identifying the listener requires further profiling.

### Night Summary before and after the first atlas visit

After a fresh process start on the Pixel 7, Night Summary stayed idle
without a selected session for two samples in the same process. Between
samples we opened the atlas, verified the compass and running clock,
then returned to Night Summary. Each sample spans three 15-second intervals.

| Night Summary | Seconds | CPU (one core) | SensorsHandlerT (included) | New frames | Combined PSS at end |
| --- | ---: | ---: | ---: | ---: | ---: |
| Before opening the atlas | 45.42 | 32.1% | 4.3% | 0 | 404 MiB |
| After returning | 45.48 | 33.0% | 4.2% | 0 | 605 MiB |

CPU and proportional set size (PSS) cover the app and WebView renderer.
The three intervals ranged from 30.7% to 33.8% before and 29.7% to 35.1%
after. The small mean difference falls within that variation. Combined PSS
fell from 682 MiB shortly after returning to 605 MiB by the end. One visit
cannot establish a leak or how much memory could be reclaimed by unloading.
Chromium registered the rotation vector sensor at startup and the same
subscription remained active throughout both samples.

### Idle sensor and log polling investigation

On the installed Beta 7 build, WebView DevTools located the active
`deviceorientationabsolute` handler in the shared media bundle. Capacitor
Geolocation's web module creates a fallback instance at module evaluation.
Grouping it with Capacitor core made this happen on Android startup.
The Vite build now separates the dynamic import without pulling core into
that chunk. The browser startup check detected the listener on the old
build and found neither orientation listener on the new phone and tablet
layouts.

On Night Summary, temporarily removing just that handler stopped the Android
rotation vector subscription. Combined app and renderer CPU was 23.2% of
one core over 30.30 s without the handler and 31.7% over 30.30 s after
restoring it. Neither interval produced new UI frames. This single pair
isolates the listener on the installed build. Repeat after updating the app.

In 16.5 seconds, eight log requests accounted for 881,464 decoded bytes,
about 89% of the observed HTTP response bodies. Seven consecutive log
responses in a separate sample matched exactly. The poller still fetches
500 entries every two seconds, comparing response text before JSON parsing.
This saves parsing on identical windows without reducing network traffic.
Device info already skips identical store writes. The log change has no
separate on-device CPU measurement yet.

### Pixel 7 verification after the sensor and log changes

The updater loaded a new Beta 7 bundle at 19:54:50 (entry
`index-DqgLxiCg.js`). With PINS connected and Night Summary idle after
restart, the app and renderer used 20.1% of one core over 45.44 seconds
and 21.3% over 45.47 seconds. Neither sample produced new UI frames.
The combined 20.7% compares with 32.1% in the earlier fresh-start sample.
The samples do not isolate the contribution of the log change.

Android showed no rotation vector subscription for the app. WebView
reported zero listeners for both device orientation events. In a separate
16-second observation, logs and each monitored equipment info endpoint
returned eight HTTP 200 responses each.

## Pixel 7 comparison on 2026-12-17

The public Beta 5 and the installed Beta 7 with the adaptive fork ran on the
same PINS instance. The loaded Beta 7 view enabled `adaptiveClockRedraw`
with `celestia-engine-DFLua3_J.js`. This differs from the current upstream
dependency on the performance branch. Both builds had a parked mount and
stopped native guider. Each cell gives Beta 5 / Beta 7. CPU is the app plus
WebView renderer as a percentage of one core. PSS is in MiB at sample end.

| View | CPU (%) | PSS | UI frames | Late | Frame p50 (ms) | Frame p90 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Night Summary | 35.8 / 23.1 | 366 / 371 | 0 / 0 | 0 / 0 | — | — |
| Camera | 29.0 / 25.4 | 348 / 398 | 0 / 0 | 0 / 0 | — | — |
| Mount | 32.6 / 30.8 | 362 / 387 | 15 / 15 | 15 / 15 | 25.4 / 29.1 | 27.5 / 32.8 |
| Native guider | 35.4 / 28.4 | 352 / 395 | 0 / 0 | 0 / 0 | — | — |
| Sequence | 34.8 / 28.6 | 421 / 457 | 0 / 0 | 0 / 0 | — | — |
| Wide atlas, 1× | 75.9 / 39.6 | 630 / 588 | 391 / 40 | 21 / 27 | 13.4 / 17.9 | 16.3 / 25.0 |
| Navigation | 71.1 / 59.8 | 651 / 640 | 197 / 201 | 38 / 46 | 24.3 / 20.0 | 79.6 / 72.5 |

Each static sample lasted about 30 seconds after settling. Navigation
repeated camera, mount, guider, sequence and Night Summary three times
with 1.5 s waits. The interrupted Beta 5 navigation run was discarded.
Frame percentiles use up to 120 recent complete unflagged Android frames.
Counts cover the full sample. Equal weighting yields 44.9% versus 33.7%
CPU across all seven tasks and 39.8% versus 32.7% excluding the atlas.
This is a single comparison of two releases with other changes between them.

In an additional 30.4 s Beta 7 sample, temporarily setting the fork's wide
redraw interval to one second gave 47.9% CPU, 70 frames and 30 late frames.
This changed only the timer for that visit. The original engine was not
installed for this control.

### Survey rendering during a drag

On the Pixel 7 the original Beta 8 showed median frame intervals of 77.7 ms
with the survey versus 11.1 ms without it during a synthetic one-finger pan.
For an isolated WebGL comparison, two renderers ran on separate temporary
canvases in the same WebView. The benchmark used 12 views, a 70° field,
514 output pixels across and 138 synthetic order-3 tiles in the first view.
After two warm-up draws the original renderer took 71.4 and 70.8 ms per
call (median) and the optimized renderer took 14.2 ms in both passes.
Pixel checksums matched at views 1, 6 and 12. These measurements cover the
JavaScript render call, excluding GPU completion, other layers and input.
End-to-end frame intervals on the iPad remain unverified.

## Device verification still needed

Compare both builds on the same Android device with the same WebView version,
refresh rate and simulated input. Record a system trace for each scenario.
Compare frame deadlines and UI thread, RenderThread and GPU activity.

1. Leave the status panel closed, then open the guider with a static history
   and again with new guide steps. Check labels, scale, dither and clear.
2. Show the PHD2 image with the star profile. Rotate the device and check
   that the curve resizes and survives backgrounding.
3. Pan the atlas with the target panel open. Hide it, change simulated mount
   coordinates, and confirm the marker is current on return.
4. Compare the live preview and scrolling with and without background blur
   in a local test build. The current evidence does not establish a cost for
   the overlays or justify changing the visual design or WebView settings.

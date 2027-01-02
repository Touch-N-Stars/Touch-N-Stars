# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- SkyAtlas: A mosaic can now be added to the plan or sequence with one tap. Every panel becomes a target of its own with the same exposures.
- Overview: A new start page shows what is missing before the sequence, whether it runs well and, when it can be told, when it ends, with the HFR of the night as a chart. Settings let you start with the equipment page instead.
- Images: The full-size view now has the loupe with its measured values. A tap on the picture on the overview opens it; on larger screens the three pictures before it are shown below.
- Mount: While the mount slews, every page shows a stop button above the status bar. During a sequence it stops the sequence too.
- App: Red light mode for the night. Switch it with the moon in the status bar or in the settings. On Android it dims the bars of the system too.
- Devices: Camera, mount, focuser, guider, filter wheel, rotator, flat panel and switches now open as a sheet over the page from the status bar and the overview.
- Overview: A checklist for the evening covers devices, mount, camera, focus, polar alignment and guiding, and a line shows how far the night has come.
- Polar alignment: TPPA now has a page of its own instead of a tab of the mount. It shows the error and which way to turn large enough to read from the tripod, next to the current picture.
- Navigation: Optional layout with the four areas Today, Sky, Plan and Rig, off by default. Turn it on in the interface settings.
- App: For testers, a hidden setting chooses how the app talks to N.I.N.A.: through the Advanced API, through the Touch'N'Stars plugin, or both compared in the log.
- Filter wheel: The filter offset calculator is now part of the filter page and works with N.I.N.A. too, not only with PINS. The page shows how far a measurement is and when its result waits.
- File browser: Plug a USB stick into the N.I.N.A. computer or the Raspberry Pi and copy all new images to it with one tap. Needs the new Touch'N'Stars plugin.
- File browser: FITS and XISF files show a small preview, and files and folders can be copied and moved to other folders.
- Focus: With the Predictive Focus plugin installed, the new tab shows temperature samples, the learned cooling time constant and the estimated focus with its uncertainty. Compare predictions with actual autofocus results. If the connection drops, the tab stays open and shows the last known values with a warning. Learning mode never moves the focuser.
- Hocus Focus can now tune star detection across several saved autofocus runs at once. Choose runs with the same equipment, filter and binning. With the updated plugins, compare star totals and focus precision before and after tuning. Tap a run to see its curve, star counts and how many detections recur at another focus position. The optimizer slightly favors settings that find the same stars across images.
- Flat panel, rotator and tilter: The page of a connected flat panel or rotator now shows the version of its driver, or of the SDK when the driver uses one, as for Wanderer devices. The tilter tab shows the SDK version of a connected Wanderer ETA with an updated plugin.

### Changed

- Setup and PINS: Failed update checks and driver changes are now explained in plain words, with the technical details one tap away.
- Polar alignment: The page now has a view for each step: what is going to happen, the three points, a target with the way to its center, and the result. When you turn the mount by hand it shows how far to turn and when to stop.
- Polar alignment: It can now finish by itself once the total error is below a limit you choose, also with N.I.N.A. Off by default.
- Slew and center: The window now shows the step, how far off the target the mount is with a bar for every test picture, and says at the end whether the target is centered. Closing it while it runs only minimizes it; to cancel there is now a button of its own.
- Autofocus: The window shows how far the run is, the last and the best HFR, and says at the end whether the focus was found. Closing it while it measures only minimizes it; to stop there is now a button of its own.
- Status bar (PINS): The current action, such as an exposure with its progress, now stands at the left of the bar. A tap shows everything that is running.
- Sequence: A sequence without a single exposure is no longer shown as ready, and the app asks before it starts.
- Mount and SkyAtlas: The slew button is now called "Go to target" and says whether it also centers and rotates. The arrow beside it explains the three ways, and while it runs the button shows the step.
- Devices: Where a page asks you to connect a device, you can now connect it right there or go to the equipment page.
- Mount: The direction buttons now come first, and there is only one button for park and unpark.
- Mount: The "Slew" tab is gone. Targets are chosen in the SkyAtlas, which now also has the bright stars and Alt/Az coordinates.
- SkyAtlas: More room for the sky on a phone held sideways, the chosen target is no longer covered by its card, and the target card says whether the target fits the picture.
- Camera: The camera sheet shows the cooling first, states it once and in full, and the buttons for cooling and warming are larger.
- Camera: Gain, offset, binning and readout mode can now be changed in the camera sheet.
- Camera: The camera page now works like a camera app. A tap on exposure time, gain, binning or filter opens a ruler or the choices below the picture instead of over it. The shutter becomes a stop button during a series. It waits until the filter wheel has arrived and shows when it will start a series.
- Camera: Mount and focus have named buttons and open beside or below the picture instead of in a window over it. The focus buttons say how far they move, and the rotator is in the tools menu.
- Camera: Only histogram, loupe and plate solve stay on the picture. The other tools are in a menu with names.
- Focuser: The curve of the last autofocus now stands first, with its values and how much the temperature has changed since. An autofocus runs right on the page instead of in a window over it. Held sideways, the controls stand beside the curve.
- Flat assistant: You now choose the light, the filters and how many flats to take; one filter or several is no longer a separate mode. The values of each filter open with a tap and can be used for all chosen filters.
- Dome: One stop button that is always in reach, the shutter also shows opening, closing and errors, and the page says when the dome does not move or cannot follow. Opening asks first, closing only when the roof could hit the telescope. The park position can be set.
- Guiding: Every guider now has the same bar at the bottom with the next step or Stop, and the rarer commands with their names behind "More". Stopping asks only while a sequence runs, and a refused stop is shown.
- Guiding (PINS): On a phone there are four tabs instead of eight. The guiding error stands large at the top, the other values open with a tap, and the settings of the graph are behind its gear icon.
- Guiding (PINS): The settings now start with an overview of the groups. Every setting is one line with its value, changed values are marked, and a search finds them by the names known from PHD2 too.
- Guiding (PHD2): The buttons no longer lie on the picture, and the start button says when it calibrates first.
- Flat assistant: While flats are taken the page shows only the progress, the last flat and the result of every filter. Filters that did not work out can be repeated with one tap.
- Focuser: The buttons now say how many steps they move, and a tap on the position between them lets you enter one.
- Livestack: The page now looks like the camera page. Target, state and number of frames stand above the picture, the filters are one tap away below it, and start and stop have a name.
- Livestack: Deleting the stack is now in the menu and asks first. When nothing is stacked yet, the page says what to do next.
- Equipment: The page now starts with one line per device of the profile, each with its own connect button. A tap opens the device with its selection and connection settings; on larger screens it stands beside the list.
- Rotator: Position, turning and settings are on one page, with buttons for small steps and a labelled stop. The page says when N.I.N.A. turns elsewhere because of the allowed range.
- Flat panel: The cover shows opening and closing and says when it does not get there. The brightness has a slider, and the trained exposures take one line each.
- Filter wheel: Filters and wheel are on one page, with one line per filter. Two filters can swap places, and an autofocus time of its own can go back to the default.
- Switches: Long names are no longer cut off, and ports with fine steps can be set in those steps.
- SkyAtlas: The altitude of the target stays in view while its card scrolls.
- Status bar: A parked mount is only shown as an alarm while targets are being imaged.
- Screen: It now stays on by itself during polar alignment and focusing, and for a while after moving the mount by hand.
- Overview: Three pictures in a row without stars now show a warning instead of "Everything is running well".
- Monitor: The page is now part of the overview. "History" has the timeline, the chart, the exposure times and the last autofocus, "Pictures" has all images.
- Navigation: The bar no longer scrolls. It shows the entries you use most, the rest is under "More", and an entry stays in place when its device disconnects.
- Mount, sequence and equipment: Home, Set as park, Skip to end and Disconnect All now ask before they start.
- Mount: The buttons that stop a slew and stop tracking are now labelled.
- Sequence: The control bar now fits in one row and covers less of the plan. Less common actions are behind "More".
- Sequence: Adding a step, trigger or condition opens the same large list in the full editor and in the flow. The ones that fit the place are on top, everything else is grouped by task.
- Sequence: The search for steps also finds other common words such as "mount", "TPPA" or "tracking", and forgives missing accents and small typos.
- Sequence: While a sequence runs, a button takes you to the running step whenever it is out of view.
- Sequence: In the simple view, the general settings fold away while the sequence runs, so the targets come first.
- Sequence: The status of a step is now translated, and on narrow screens it no longer cuts off the name.
- Flat panel, power box, dew heater, dome and rotator: On/off switches now react at once and pulse until the device confirms.
- Settings: They now start with an overview and a search instead of tabs, with one line per setting. The PINS administration is part of them; its menu entry still leads there.
- Settings: The updates of the app and of PINS are now on one page that shows the version and state of both. The connection is listed under App.
- Tutorial: The tour is new. It follows the course of a night and matches the navigation you chose. It is now available in every language.
- PINS: The app now looks for PINS updates by itself once a day and right after an app update. A dot in the navigation and a note on the start page point to them.
- File browser: The list is in view at once, rarely used options are behind a button. It is now switched on; you can switch it off in the settings.
- Sequence: The view can now be switched between simple, flow and full right on the page, and the flow view offers the target you last slewed to.
- App: On the first start the app speaks the language of the device.
- Sequence: The "Start live stacking" step now says when the Livestack page of the app is off and turns it on with one tap.
- App: The German texts now address you informally ("du") everywhere.
- PI'N'Stars devices: The version below the firmware of the PowerBox and the MeteoStation is now labeled SDK Version, as for LensControl. It was labeled Driver Version.

### Fixed

- Settings: A focal length or focal ratio that was never set now shows as an empty field instead of 500 mm and f/5, and the SkyAtlas says when it is missing.
- Location: A coordinate the app cannot read, such as "0-70.5", is no longer saved as 0 without a word, and the minus sign can now be typed on the iPhone too.
- SkyAtlas: Adding a target to the plan now suggests a new target instead of replacing the first one.
- SkyAtlas: Search results, coordinates and "Visible tonight" now open in front of the target card instead of behind it.
- SkyAtlas: Target names no longer put a "?" into the FITS header.
- Start page: A minimized window no longer covers the stop button.
- Guiding: After the one-time calibration in the simple mode guiding now simply goes on until the plan moves to its target.
- Rotator: With "Reverse" on, the window of the manual rotator now draws the turn in the direction N.I.N.A. means, and its arrow shows in every language.
- Sequence: Targets between 0° and −1° declination keep their minus sign when they are edited.
- Sequence: The triggers for the programmable meridian flip and for reconnecting the camera no longer offer fields N.I.N.A. does not have, and a constant or variable no longer keeps showing a name that was refused.
- Profiles: Renaming another profile no longer leaves you on it, and is locked while devices are connected.
- Dome: The dimensions of the dome can be entered, and the page says when following the telescope needs the radius.
- Mount: Only the tracking rates the mount knows are offered, and unparking right after parking waits instead of failing.
- Camera: A refused binning shows the previous one again, and binning and stopping the cooling are sent only once.
- Autofocus and polar alignment: The fields only take values N.I.N.A. accepts, such as 1 to 5 attempts or an exposure of at least 0.1 s.
- German: Missing umlauts in several texts.
- Dialogs: After minimizing a window, the next one of its kind opens again instead of appearing minimized while the sequence waits for an answer.
- Sequence: The value of a constant or a variable is shown again and can be changed, and formulas are kept.
- Settings: "+" no longer saves a wrong value for the centering and rotation tolerance and the crop of the autofocus.
- Mount: When the mount refuses a sync, the app now says so with the reason instead of reporting success.
- Mount: With a mouse, changing the direction no longer stops the new movement at once.
- Autofocus: A failed autofocus no longer counts as done tonight after the next one was cancelled or PINS was restarted.
- Images: A saved filter that fits no picture any more goes back to "All" instead of leaving the list empty.
- Meridian flip (PINS): The window now shows the time left.
- Filter wheel: Names can contain dots, brackets and letters of any language.
- Flat panel: The brightness shown is now the one of the panel, no longer always 100 after switching the light on.
- Switches: The field of a value now follows when the value changes elsewhere.
- Guiding (PINS): The page opens on the tab used last.
- Flat assistant: The result of an old run no longer appears on a device that had nothing to do with it.
- Flat assistant: The bar with the measured brightness now shows the target of the current filter and the range N.I.N.A. really accepts.
- Focuser: It can no longer be moved by hand during an autofocus, which spoiled the measurement.
- Focuser: The last autofocus is shown again after a restart, and a cancelled one no longer takes its place.
- Focuser: A position beyond the end of the focuser can no longer be entered, and a refused move is reported.
- Camera: The shutter waits until a binning change is through, and the app says so when the camera did not take the binning instead of saving it.
- Polar alignment: When the stop does not reach the rig, the page says so and keeps the stop button.
- Settings: The centering tolerance can no longer be set to 0, which N.I.N.A. refuses.
- Polar alignment (PINS): Distance between the points, direction, search radius, move rate and the limit to finish at now apply to the next alignment instead of only after a restart.
- Polar alignment: Stopping while the mount is turned by hand now really ends the alignment instead of leaving it running unseen.
- Autofocus: After a cancelled or failed autofocus, a later good one of the sequence is no longer shown as failed, and a cancelled one is called cancelled.
- Camera: "Center here" went twice as far as marked when the picture was taken with 2x2 binning, and to the wrong place in mirrored pictures and near the pole.
- Camera: "Center here" now fits on a phone held sideways, a tap sets the target, and the marked star stays visible. The binning is kept afterwards.
- Focuser: After a small step the arrow buttons no longer stay locked for five seconds, and the app says so when a move fails.
- Camera: Changing exposure time, gain or plate solve during a series now takes effect with the next picture. Before, the series kept the values it was started with.
- Camera: Changing the binning no longer changes only one axis with INDI cameras.
- Rig: The list now also shows guide camera, safety monitor and weather station, which were only counted before.
- SkyAtlas: Many targets were shown with the wrong constellation.
- Equipment: "To the equipment page" now leads there even when the page is hidden in the navigation, instead of going round in circles.
- Mount: A connected mount whose slew rates cannot be read is no longer reported as not connected.
- Android: The back button now closes the open dialog, such as the settings, instead of changing the page behind it.
- Navigation: The SkyAtlas entry now opens the atlas from every page instead of going to the start page.
- Mount: A slew that was stopped is no longer treated as finished, so nothing continues from the wrong place.
- Simple mode: At the end of the night the mount only parks once the sequence has really stopped.
- Livestack: A late or outdated picture no longer replaces the current one or shows an error.
- Settings: "Keep Screen Awake" now works from the start of the app, even before the rig answers.
- Simple mode: The status bar no longer says "no picture yet" when the newest picture has no stars.
- Sequence: A second tap on "Start sequence" no longer sends a second start, and leaving the page during the check before it cancels the start.
- Livestack: A picture that cannot be loaded or a refused start no longer empties the whole page, and a refused start is no longer shown as running.
- Livestack: The page now catches up by itself when an update of the stack was missed, and no longer loads pictures several times after a few visits.
- Livestack, VNC: The controls of the page no longer cover the "More" menu.
- The navigation no longer jumps to the side when the on-screen keyboard opens on a phone held upright.
- Mount: The app now says so when parking, unparking, homing, setting the park position or stopping the mount fails.
- Monitor: On a phone held sideways, the settings button no longer covers the delete button of the image.
- Guiding (PINS): The graph and its RMS start anew after a long pause, instead of pressing the new values into a line beside those of an earlier run.
- Guiding (PINS): Stopping while it still settles no longer reports a failed start, and the steps of calibration and settling are translated.
- Polar alignment: When it finishes by itself, a message of N.I.N.A. no longer covers the result.
- App: It no longer keeps asking the rig for data when it goes to the background while it is still connecting.
- Connection: When a connection is closed again right after opening, the app now waits longer before each new attempt.
- Time synchronization (PINS): The mount time now shows the clock of the mount instead of that of the computer, or says that the driver has none.
- Filter wheel: The position of the current filter is shown again.
- PlateSolvePlus: The page now fits on a phone.
- Setup wizard: The location step no longer goes blank while you type the coordinates.
- Number fields: The number pad shows the name of the field instead of an internal key, for example for Smart Exposure.
- Camera: The cooler power is hidden when the camera does not report it, instead of showing -1%.
- Location: When the device gives no position, the app says why and what to do, instead of a technical message of the browser.
- Sequence: A new "Cool Camera" step starts with the temperature and cooling time of the profile instead of 0 °C.
- Autofocus: Before the first autofocus the focus page offers the setup assistant.
- Autofocus setup: The suggested step size is no longer called too small right after the test run.
- Location: Coordinates no longer show 60.0 seconds.
- Connection: An error message of a driver no longer shows the source code of a web page.
- SkyAtlas: The target preview now loads a real picture of the sky when there is internet, and no longer shows a white square without it.
- Dialogs: A minimized window no longer covers the buttons of the camera, livestack and sequence pages.
- Setup (PINS): Reloading the app on the location step no longer changes how the location is sent to the mount.
- Setup (PINS): "All functions" now opens the overview and the full sequence view instead of the simple ones.
- Guiding (PINS): Overview, status bar and guider page now show the same RMS of the built-in guider.
- Autofocus and centering: During a sequence the hint now names the "Pause" button, which ends them.

## [App6.8.0-beta9] - 2026-12-22

### Added

- Sequence: A target now shows a small sky image with your camera frame, in the target editor and in the simple view. Tap it to open the target in the SkyAtlas. The image needs internet on the N.I.N.A. computer or the sky map cache of N.I.N.A.

### Changed

- Sequence: When you add an instruction, trigger or condition, the categories are visible right away again. The recommended entries are now a group you can open, and the list shows the last three entries you used. You can fold those away too, and the app remembers it.
- Guiding: The switches for RA, Dec, the correction pulses and dithers now sit in their own row above the guider graph and are large enough to tap on a phone.
- Guiding (PINS): "Clear graph" has moved into the graph settings behind the gear icon. With the phone held sideways, the graph makes room while its settings are open.
- Guiding: An arrow next to the guider graph hides it. The arrow stands out until you have used it once. If you hide the graph on the guiding page, it stays hidden there the next time you open the page.
- Status bar: Small arrows show which entries open a panel, for example camera, mount and guiding, and whether it is open.

### Fixed

- Dialogs: Scrolling in a dialog or in the list for adding instructions no longer moves the page behind it.
- Guiding (PINS): On narrow phones the button to clear the guider graph no longer gets in the way of the switches for the RA and Dec curves.
- On-screen keyboard: The field you are typing in now stays visible on normal pages too, not only in dialogs. While the keyboard is open, the status bar and an open panel such as the guider graph make room, with the phone held sideways the tabs as well, and the page scrolls the field into the middle.
- Guiding (PHD2): With the phone held upright, the guider graph no longer covers the guide camera image. The image now ends above the graph, so the guide star and the curves are visible together.
- Android: With the phone held sideways, the strip beside the camera cutout is dark now. Before, it was white while the phone was in light mode. This needs a new app from the store or an APK; the update inside the app does not include it.

## [App6.8.0-beta8] - 2026-12-21

### Added

- Equipment (PINS): New device connections pause when the Pi reports undervoltage or a USB hub reports overcurrent. Check the power supply and retry without disconnecting existing devices. USB detection and fresh readings require an updated PINS daemon.
- SkyAtlas: Press and hold anywhere on the map to frame that point. Fine-tune the centre and rotation, then apply the framing or cancel to restore the previous view.
- SkyAtlas, Sequence: Edit the framing of a target that is already in your sequence. "Edit framing" at the target opens it in the SkyAtlas, where you move and rotate the camera frame. "Apply changes" writes position and rotation back to exactly this target and returns to the sequence; "Cancel" changes nothing. Exposures, filters, triggers and conditions stay as they are, and nothing slews or rotates.

### Changed

- SkyAtlas: The atlas is now the central place for planning your images. Targets from the target search on the mount page, the Observation Planner and the Supernovae plugin open there instead of in the framing assistant, with their name and position. The view zooms so that the whole camera frame or mosaic fits.
- SkyAtlas: "Set to sequence target" now stays in view at the bottom of the target sheet, next to Slew.
- SkyAtlas: The atlas has the same name everywhere in the app now. Before, it was called Celestia Atlas in the navigation and Sky Atlas on buttons.

### Removed

- Framing assistant: The page is gone. Targets, rotation and mosaics are planned in the SkyAtlas.

### Fixed

- SkyAtlas: A target loaded from the favorites or a solved FITS file keeps its name. Before, the actions could still refer to the object selected earlier.
- Android: Up to Android 15 the back button always asked whether to close the app. It now closes the full-screen image, does nothing while the screen is locked, and leaves the framing in the SkyAtlas without applying it. A dialog on top is closed first.
- Favorites: Mosaics with a single column are now loaded as a mosaic instead of as a single frame.
- PlateSolvePlus: "Target + Solve" slews to the target you chose last in the SkyAtlas, the target search or the favorites, at the position you framed. Without a target the button stays off. Before, it could slew to an earlier target or, without one, to the celestial pole.
- PlateSolvePlus: "Target + Solve" starts centering only after the slew has succeeded. If the slew fails or is stopped, a message says so and the progress is reset. Before, it centered anyway.
- Mount: Choosing another object in the target search no longer keeps the rotation and mosaic of the object before.
- Mount: Coordinates typed in as RA/Dec or Alt/Az no longer keep the name, rotation and mosaic of the object chosen before. Once both values are complete they can be opened in the SkyAtlas, also without choosing an object first. Until then slewing and "Set to sequence target" stay off.

## [App6.8.0-beta7] - 2026-12-20

### Added

- Telescopius: Open targets directly in Sky Atlas. For complete mosaics, tap a numbered field centre to inspect the original pointing.
- Equipment (PINS): The INDI driver lists for focuser, rotator, weather and switch also offer drivers that serve several devices at once, for example the focuser of a Pegasus UPB or the focuser and rotator of an OnStep. Before, they were only listed under the power box or the mount.

### Changed

- Equipment (PINS): While the mount runs on pins' own OnStepX driver, the OnStep's focuser, rotator or weather station connects through the INDI driver only over the network. Over USB the app refuses and says how to switch the connection, because both drivers would fight over the same USB port.
- Telescopius: CSV import and API settings are now at the top of the page. Tap a list header to expand it and a target to see its full notes.

### Fixed

- Telescopius: Additional CSV lists now survive a reload. The import dialog reports when saving fails.

## [App6.8.0-beta6] - 2026-12-19

### Added

- Sky Atlas: Select a target by entering its J2000 right ascension and declination.
- Shutdown: After a confirmed shutdown, the dialog shows one of 15 astronomy jokes and an optional link to support Touch-N-Stars on Ko-fi.
- Equipment (PINS): Each device list now ends with "Set up device via INDI…", which picks the INDI driver, finds the device and connects it in one place, replacing the separate INDI setup button.
- Equipment (PINS): New "USB connections" card that helps when a device does not connect. It lists every USB connection the rig sees, shows which device is set to it and whether that device is connected, and names common adapter chips (for example CH340 or FTDI) with the kind of device they usually sit in. It warns when a device is set to a connection that is not there, when two devices are set to the same one, or when a numbered name like ttyUSB0 can change after replugging. Tapping a connection lets you say which device is plugged in there, also for pins' own OnStepX mount driver; it takes effect the next time the device connects. When connecting a device fails, a link opens the same overview.
- Equipment: When a device does not connect, a note right at the device now says what to do next: connect it again, check its USB connection, find its driver or open its settings. Only what makes sense for that device is offered; the last three need PINS. It looks the same after connecting one device, after "Connect All" and in simple mode, names every device that failed and goes away once the device is connected.
- Equipment: When a connected device drops out, the app now says so and starts with power and cable instead of suggesting another driver. Devices you disconnect in the app show no error.

### Changed

- Simple mode: The next step's button, for example "Connect everything" or "Start taking pictures", now always stays at the bottom of the start page, so it can be reached without scrolling on any phone or tablet. While the plan runs, Stop sits in the same place.
- Simple mode: Until there is a first picture, the empty preview is only a narrow strip on phones. The equipment list uses two columns, and a device that failed to connect is listed first with its reason.
- Simple mode: After the button at the bottom changes to the next step, it ignores taps for a moment, so a double tap cannot start two steps.
- Flat assistant: Start and Stop stay in view at the bottom. In multi mode the button says when no filter is switched on yet.
- Atlas: Slew, or Add to plan in simple mode, stays at the bottom of the target sheet.
- Mount: Unpark stands out while the mount is parked and appears only once on the page.
- Autofocus and built-in guider: On a phone held sideways the start button now comes first instead of below the graph.
- Equipment pages: When a device is not connected, its page now has a button that leads to the equipment page.
- Equipment (PINS): The USB check opened from a device now starts with that device. Notes about other devices stand apart, so a flat panel's problem no longer looks like the reason why the mount does not connect.
- Atlas: Dragging the sky is smoother, above all with the photographic sky survey switched on.
- Built-in guider: While the guider is stopped, the last frame shows the time it was taken instead of an age that keeps counting up.
- General: The app uses less processing power while it is open and idle, and on Android it no longer keeps a motion sensor running all the time.

### Fixed

- Camera: With "Sync to mount" on, a failed plate solve no longer keeps the capture button spinning. The app now says that the solve failed.
- Equipment: "Connect All" now leaves devices alone that are already connected instead of connecting them again.
- Equipment: When a device does not connect, the app no longer shows a technical message such as "API Status 400" as well, which could still be there after the device was connected. The answer of the rig stands under "More help" at the device and in the log.
- Equipment, Simple mode: While the devices of the profile are still loading, the app now says so instead of offering the setup assistant. On the start page "Connect everything" waits greyed out in its place and nothing asks you to connect devices yet. If they cannot be loaded, a button tries again.
- Equipment (PINS): Connecting an Alpaca device listed as OFFLINE now searches for it again instead of restarting an unrelated INDI driver.
- Equipment (PINS): Without internet the INDI driver installation now says so instead of showing an empty list.
- Equipment (PINS): The settings cog of an INDI device listed as OFFLINE is no longer greyed out, so its serial port can be changed when a wrong port is what keeps it offline.
- Dialogs: The on-screen keyboard no longer covers dialogs and the setup assistant on iOS and Android. On Android 15 and newer the app shrinks above the keyboard again instead of lying underneath it.
- Settings: On phones and tablets the switch that keeps the screen awake now takes effect immediately.

## [App6.8.0-beta5] - 2026-12-11

### Added

- Sequence: New flow view next to Simple and Full. It shows which step comes when and which triggers and conditions act on which steps, and lets you add, move, change and delete steps right there.
- Meridian flip: Each flip choice shows the meridian limit the mount needs, and with OnStepX on PINS the app warns when the mount's limits or preferred pier side would keep it from flipping.

### Changed

- Simple mode: The start page now shows clearly, with a frame and a note, where your first picture will appear.
- Autofocus setup assistant: On large camera sensors the measurement frames are taken binned (2x2, or the autofocus binning of the profile), which makes each frame much faster on a Raspberry Pi. The binning is restored afterwards.

### Fixed

- Sequence: The Set Tracking step now shows its current mode in the selection.
- Autofocus setup assistant: Without stars at the start position the scan now stops after a short search instead of driving the focuser far out, and it no longer drives thousands of steps back before the first frame.
- Autofocus setup assistant: Without any backlash compensation set, a jump in star size during the backlash measurement no longer asks to lower the compensation, it points to unsteady conditions instead.

## [App6.8.0-beta4] - 2026-12-06

### Fixed

- Slew and Center: A centering that cannot find its target, for example behind a house or tree, can now be cancelled with the slew button or by closing the centering window. Tracking stays on.

## [App6.8.0-beta3] - 2026-12-03

### Added

- Camera, Livestack: The loupe now shows median, maximum and clipped share of the area under it, measured on the raw data (needs the updated Touch'N'Stars plugin). Thanks @mjm1138

## [App6.8.0-beta2] - 2026-12-02

### Fixed

- Status bar: The restart and shutdown button is now also shown when connected to N.I.N.A., not only on PINS.
- Atlas: Search results are no longer covered by the "tonight" toggle and can be tapped again.

## [App6.8.0-beta1] - 2026-12-01

### Added

- Atlas: The horizon file of the active N.I.N.A. profile is now shown in the sky atlas without importing it first. A horizon drawn or loaded in the Horizon Creator still takes precedence, and the atlas follows a profile switch or a new horizon file set in the settings.

## [App6.7.2] - 2026-11-30

### Fixed

- Sequence: The check before starting a sequence no longer warns that the cooler is off, the mount is parked or the guider is missing when the sequence itself cools the camera, unparks the mount or starts guiding.

## [App6.7.1] - 2026-11-30

### Fixed

- Camera: The focal length shown after a plate solve is now correct for binned images instead of being divided by the binning factor.

## [App6.7.0] - 2026-11-29

Summary of all changes since 6.6.0 (released in 6.7.0-beta1 to 6.7.0-beta5, see below for the individual beta releases).

### Added

- PINS: New simple mode for getting started. The start page is the camera: the newest picture fills the screen with its histogram, sharpness, stars, guiding and the sharpness trend of the night, and the current step floats on it with a test picture button. It leads through the night step by step (connect, cool, focus, polar alignment, guiding setup, target from the sky atlas, pictures, end of night) with a navigation that has only the pages needed for it. It is offered at the end of the setup assistant and can be switched in Settings, Interface.
- PINS: While the simple mode plan runs, the start page puts guiding, sharpness and star count first and warns when one of them gets worse.
- PINS: In the simple mode a target from the sky atlas goes straight into the plan, which slews there, centers it and starts guiding by itself; the guider is calibrated once at the best spot, and after a night of restless guiding the Guiding Coach is suggested.
- PINS: The simple mode plan waits until it is dark, ends a target at dawn or when it gets too low, focuses again every hour, takes an imaging time instead of a number of pictures if wanted, and parks the mount and warms the camera up when it is done. All limits can be changed or switched off in the plan.
- PINS: In the simple mode focusing by hand takes live pictures on the start page, the autofocus curve shows in the cockpit and in the focus step, and polar alignment says beforehand what the mount will do, explains how to turn the knobs and ticks the step off below 1′.
- PINS: In the simple mode the mount panel in the status bar can stop tracking, home and park the mount, the meridian flip setup recommends the middle preset and offers a flip test in daylight, and the Live Stack is in the navigation when its plugin is enabled.
- PINS: In the simple mode logs can be sent to the team from the start page under More, and after the night has ended a button shuts the rig down and says when the power can be switched off.
- PINS: The driver finder covers camera, mount, filter wheel, focuser and guide camera: tap the model or brand and it is set, and installed if needed. It is in the setup assistant, the INDI setup and, after a failed connect, on the simple mode start page.
- PINS: A new PINS profile switches on automatic time sync, so the rig without its own clock starts with the right time.
- Connection: When PINS or N.I.N.A. does not answer, the app now says what is wrong and what to do: a rig without power or in another Wi-Fi, PINS still starting, N.I.N.A. not running, a missing Advanced API or an outdated plugin. It keeps searching and goes back to a known rig by itself when its address has changed or it runs its own hotspot, and offers other rigs and computers it finds.
- End night: One button on the equipment page and in the power menu ends the night. The box stops the sequence, running jobs like autofocus or flats, the exposure and guiding, parks the mount, closes the dome and the flat panel cover, warms up the camera and disconnects everything, and keeps going when the phone drops off Wi-Fi. Each step can be switched off, and the dialog shows how far it got. It needs the updated Touch'N'Stars plugin.
- Sequence: Before the start, the app checks the rig and warns about an unsafe safety monitor, a parked or not tracking mount, a camera that is not at its temperature, a missing guider, a missing image folder or less than 5 GB of free disk space. Start anyway is always possible.
- System: Restarting or shutting down the box warns first when a sequence runs, the mount is not parked, the camera is cooled or the dome or flat panel cover is open, and offers to end the night first.
- Focuser: The autofocus setup assistant now measures step size and backlash together on the stars and suggests both.
- Setup assistant: New optional step for a flat panel, and the OnStepX serial port can be picked right in the mount step.
- Settings: The plate solver settings now offer a binning for the plate solving exposures.

### Changed

- Setup assistant: On PINS the guider step sets up only the built-in guider, which connects by itself together with the guide camera.
- Setup assistant: The choice between simple and full mode and the updates step explain more concretely what they mean.
- Plate solving: The star database settings and the setup assistant always name the database that suits the focal length, also when an installed one already covers it.
- Sequence editor: The expert view is now called full view.

### Fixed

- Mount, sequence, focuser, flats, 10micron and lens calibration: When N.I.N.A. refuses an action or it fails, the app now shows the reason instead of failing silently, and a flat run cancelled elsewhere is reported as stopped.
- Guiding (PHD2): When PHD2 rejects a guiding algorithm parameter, the app now shows the reason and reloads the value PHD2 actually uses.
- Connection (Android): With mobile data on, a rig on its own hotspot is found again even when the app last knew it at another address.
- Connection (iOS): PINS rigs can be found by their own announcement in the network.
- PINS: The setup assistant can join a Wi-Fi network while the rig still runs its own hotspot, and in the phone app it explains the rig's hotspot, finds the rig by itself and lists it only once.
- PINS: A failed star database download now says so in plain words with a button to try again, and a running download shows its progress again after reopening the page.
- Atlas: The survey download keeps the disk reserve of the rig free and no longer starts when the space would not be enough.
- Sequence: The tolerance of the polar alignment instruction is labeled in arcminutes, as the TPPA plugin reads it.

## [App6.7.0-beta5] - 2026-11-28

### Added

- PINS: In the simple mode the Live Stack is in the navigation when its plugin is enabled.

### Fixed

- Guiding (PHD2): When PHD2 rejects a guiding algorithm parameter, the app now shows the reason and reloads the value PHD2 actually uses.

## [App6.7.0-beta4] - 2026-11-27

### Added

- Setup assistant: New optional step for a flat panel.
- Setup assistant: The OnStepX serial port can be picked right in the mount step.
- PINS: In the simple mode the mount panel in the status bar can stop tracking, home and park the mount.
- PINS: A new PINS profile switches on automatic time sync, so the rig without its own clock starts with the right time.

### Changed

- Setup assistant: On PINS the guider step sets up only the built-in guider, which connects by itself together with the guide camera.
- Setup assistant: The choice between simple and full mode and the updates step explain more concretely what they mean.
- Plate solving: The star database settings and the setup assistant always name the database that suits the focal length, also when an installed one already covers it.
- PINS: In the simple mode the meridian flip setup recommends the middle preset and offers a flip test in daylight.
- PINS: In the simple mode manual mount moves start at the fastest rate.
- PINS: In the simple mode the empty start page shows the Touch'N'Stars logo.

### Fixed

- Mount, sequence editor, focuser, 10micron and lens calibration: When N.I.N.A. refuses a slew, a sequence change, a focuser stop or a calibration, the app now shows the reason instead of failing silently.
- Flats: A failed flat run now says why it failed, and a run cancelled in N.I.N.A. or on another device is reported as stopped instead of failed.
- Atlas: The survey download keeps the disk reserve of the rig free and no longer starts when the space would not be enough.

## [App6.7.0-beta3] - 2026-11-26

### Added

- PINS: In the simple mode logs can be sent to the team from the start page under More.

### Changed

- PINS: In the simple mode the start page is the camera: the newest picture fills the screen in every phase of the night, the current step floats on it with a test picture button, and the camera page is no longer in the navigation.
- PINS: In the simple mode focusing by hand takes live pictures on the start page instead of opening the camera page.

## [App6.7.0-beta2] - 2026-11-25

### Added

- PINS: New simple mode for getting started, with a start page that shows the latest picture with sharpness, stars, guiding and the sharpness trend of the night, leads through the night step by step (connect, cool, focus, polar alignment, guiding setup, target from the sky atlas, pictures, end of night) and a navigation with only the pages needed for it; it is offered at the end of the setup assistant and can be switched in Settings, Interface.
- PINS: The simple mode start page adapts to the night: while the plan runs it puts guiding, sharpness and star count first and warns when one of them gets worse, and the newest picture shows its histogram with min and max pixel counts.
- PINS: In the simple mode a target from the sky atlas goes straight into the plan, which slews there, centers it and starts guiding by itself; the guider is calibrated once at the best spot, and after a night of restless guiding the Guiding Coach is suggested.
- PINS: In the simple mode the plan parks the mount and warms the camera up when it is done, so a night left alone does not track into the tripod.
- PINS: In the simple mode the plan waits until it is dark, without tracking meanwhile, and a target ends at dawn or when it gets too low, with the pictures it has by then; the rest can be taken another night. The limits are set with the target and can be switched off in the plan.
- PINS: In the simple mode plan an imaging time can be given instead of a number of pictures, also as long as the night allows, and a new target starts with an hour of pictures instead of 2 x 60 s.
- PINS: In the simple mode the plan focuses again every hour; how often is set in the plan, where it can also be switched off.
- PINS: The driver finder now also covers focuser and guide camera: tap the model or brand and it is set, and installed if needed. Besides the setup assistant it is in the INDI setup and, after a failed connect, on the simple mode start page.
- PINS: After the night has ended, the simple mode has a button to shut the rig down, and the shutdown dialog says when the power can be switched off and shows the reason when the shutdown does not work.
- Settings: The plate solver settings now offer a binning for the plate solving exposures.

### Changed

- Sequence editor: The expert view is now called full view.

### Fixed

- PINS: The setup assistant can join a Wi-Fi network while the rig still runs its own hotspot.
- PINS: In the phone app the setup assistant explains the rig's hotspot, finds the rig by itself (also on the hotspot), lists a rig only once and needs no name, and no connection error shows before a rig is set up.
- PINS: In the simple mode NINA's autofocus window no longer covers the cockpit; the curve shows in the cockpit and in the focus step instead, where an autofocus started there can also be cancelled.
- PINS: Polar alignment in the simple mode says beforehand what the mount will do and asks before it moves, explains how to turn the knobs, keeps the last result on screen after the stop and ticks the step off below 1′; its status lines are translated.
- Sequence: The tolerance of the polar alignment instruction is labeled in arcminutes, as the TPPA plugin reads it.
- PINS: A star database download that failed - the rule at the field hotspot without internet - now says so in plain words with a button to try again, also after leaving and reopening the page, and a running download shows its progress again.
- PINS: A target added to the simple mode plan from the sky atlas starts with a filter instead of an empty field, and a filter chosen for an exposure added before the filter wheel was connected is kept.
- PINS: In the simple mode plan the filter of an exposure gets a line of its own, so its name is readable on a phone, and a new exposure starts with the next filter the target does not use yet.
- PINS: In the simple mode a raised number of pictures is taken even when the exposure was already finished.
- PINS: In the simple mode a plan that runs a second time unparks, warms up and does all its other opening and closing steps again, not only the first of them.
- PINS: The driver finder recognizes ZWO filter wheel drivers that PINS lists under cameras instead of offering to install them again.
- PINS: The simple mode and the setup assistant write decimals the way the app language does (2,99 in German), the camera step takes the pixel size the camera reports, and switches tell screen readers what they switch.

## [App6.7.0-beta1] - 2026-11-22

### Added

- Connection: When PINS or N.I.N.A. does not answer, the app now says what is wrong and what to do: a rig without power or in another Wi-Fi, PINS still starting, N.I.N.A. not running, a missing Advanced API or an outdated plugin. It keeps searching and goes back to a known rig by itself when its address has changed or it runs its own hotspot, and offers other rigs and computers it finds.
- End night: One button on the equipment page and in the power menu ends the night. The box stops the sequence, running jobs like autofocus or flats, the exposure and guiding, parks the mount, closes the dome and the flat panel cover, warms up the camera and disconnects everything, and keeps going when the phone drops off Wi-Fi. Each step can be switched off, and the dialog shows how far it got. The dome only closes over a parked mount, and devices stay connected when a step failed. A mount without a park position is turned to the pole with tracking off. It needs the updated Touch'N'Stars plugin.
- Sequence: Before the start, the app checks the rig and warns about an unsafe safety monitor, a parked or not tracking mount, a camera that is not at its temperature, a missing guider, a missing image folder or less than 5 GB of free disk space. Steps the sequence does itself, like unparking or cooling, are not warned about. Start anyway is always possible.
- System: Restarting or shutting down the box warns first when a sequence runs, the mount is not parked, the camera is cooled or the dome or flat panel cover is open, and offers to end the night first.
- Focuser: The autofocus setup assistant now measures step size and backlash together on the stars and suggests both, no matter from which side the rough focus was approached.

### Fixed

- Connection (Android): With mobile data on, a rig on its own hotspot is found again even when the app last knew it at another address.
- Connection (iOS): PINS rigs can be found by their own announcement in the network.
- Sequence: A failed stop or start of the sequence now shows an error instead of failing silently.

## [App6.6.0] - 2026-11-22

### Added

- TPPA: The camera settings of the polar alignment now offer a binning for its exposures.

### Changed

- Log Collector (PINS): Only the guide logs of the last three nights are included, which keeps the log bundles much smaller.

### Fixed

- Hocus Focus: The setup assistant and the rough focus preview now measure their frames even when saving snapshots is turned off.

## [App6.5.0] - 2026-11-17

Summary of all changes since 6.4.0 (released in 6.5.0-beta1 to 6.5.0-beta29, see below for the individual beta releases).

### Added

- Native Guider (PINS): New guiding page for the guider built into PINS, as an alternative to PHD2. It shows the live guide frame, guide graph, target plot with a star view, statistics, calibration, event log, settings and dark library, and every setting has an info button that explains it. The guide star can be chosen with a tap, calibration can slew to a calibration position first, and the guide camera has its own slot in equipment connect and the setup wizard. The guider, the Guiding Coach and the flight recorder were developed by @aduffeck. Thank you!
- Native Guider (PINS): The Guiding Coach measures the guide camera, the seeing and the mount, tries better settings including shorter exposures and recommends what to change, with live hints while guiding. The Incidents tab replays the frames and telemetry around the moments guiding went wrong and names a likely cause. Developed by @aduffeck.
- Native Guider (PINS): New Dec backlash play model. It learns the size and shape of the play of the Dec gear from calibration and guiding, holds back corrections that would only take up play on seeing noise, and a chip in the status bar shows the learned play.
- Native Guider (PINS): New setting "Rotator turns the guide camera". The guider then waits while the rotator turns and continues with a new guide star and the calibration turned with the rotator. Developed by @aduffeck.
- Guide Log Viewer (PINS plugin): Reviews the guiding of any night from the native guider's guide logs, also with no equipment connected: a night overview coloured by guiding quality, the moments worth a look, a zoomable guide graph, statistics of any time range with an explanation for every value, a target plot, the periodic error of the mount and the calibrations. PHD2 guide logs can be opened too.
- Sequence editor (NINA): With an up-to-date Touch'N'Stars plugin, NINA now gets the same sequence editor as PINS, with editing directly in the list, loading and saving of sequence files and items from other NINA plugins. Items, triggers and conditions can be dragged into another container.
- Sequence editor: New simple view for imaging a list of targets, similar to the legacy sequencer in NINA. Each target is a card with its exposure rows, slew and center options, guiding and autofocus triggers, the altitude over the night and the expected clock times. The view is chosen in the sequence settings.
- Sequence: The sequence status shows the target that is being imaged right now, for example "Target 2 of 3", and the sequence folder can be chosen in the Load / save sequences dialog.
- Framing: When sending a target to the loaded sequence, the new target can be added as a copy of an existing one with all its exposures.
- Focus (PINS): Hocus Focus is now part of the focus page, with the key autofocus settings in one card, a setup assistant that measures the right step size with your focuser, and a check after each run that suggests a fix you can apply with one tap. Aberration Inspector and Tilter are tabs of the focus page.
- Hocus Focus: New AutoFocus option to reverse the initial direction.
- Settings (Meridian Flip): One question about how far the mount can track past the meridian replaces the three minute values, and a timeline shows when the flip happens. A daylight test lets NINA do a real meridian flip with your settings.
- PINS alarm: PINS beeps the PowerBox by itself on critical events, also when the app is closed: N.I.N.A. errors and lost devices, lost guiding, mount and meridian flip problems, the safety monitor reporting unsafe, PowerBox over current, a dew heater without data and a full disk. The Alarm section under PINS-Devices, Configuration, PowerBox chooses the events, volume and length, offers a test beep and can mute the alarm for 30 minutes. Needs the updated Touch'N'Stars plugin.
- PINS: The network tab lists the saved Wi-Fi networks with their priority; each one can be connected, switched to auto-connect or forgotten. Developed by @acocalypso.
- PINS: Switch between the stable and the unstable software repository, and configure a disk swap of 2, 4 or 8 GB instead of zram. Needs the updated pinsdaemon.
- PINS: Plugins that need a NINA plugin offer to install it and restart PINS, and the settings have a PINS tab that leads straight to the PINS page.
- PINS AI Chat: Local multilingual chat with MCP tools, explicit approval of equipment actions, live job results and redacted troubleshooting reports.
- Camera: New option in the cooler settings to cool down automatically when the camera connects, and to switch on the dew heater along with it.
- Camera: Histogram and stretch work on the real 16-bit raw data, with exact statistics and separate RGB channels; the histogram is docked beside the image. The camera chip card in the settings sets bit depth and bit scaling. Needs the updated Touch'N'Stars plugin; with an older plugin the preview image is used.
- Mount (PINS): With the native OnStepX driver, a new OnStepX tab sets the limits, the preferred pier side and the home position, and with a Proxisky UMi also the mount's own settings. The driver settings choose the serial port and the baud rate.
- Equipment (PINS): The guide camera has its own Alpaca Direct settings again, so two Alpaca cameras without discovery can be used as imaging and guide camera at the same time. Developed by @nitr57.
- Guiding: The guide camera card also sets readout mode, USB limit and camera options, and with the internal guider the dither settings show how far a dither moves the image on the main camera. Developed by @nitr57.
- Image history: The image viewer has arrows to the previous and next image; the arrow keys and a sideways swipe do the same.
- Sequence monitor: The session timeline remembers the chosen start and end on this device.
- Flat assistant: While flats or dark flats are being taken, the status shows the exposure time the assistant chose next to the last measured ADU.
- Atlas: The Northern Sky Narrowband Survey (NSNS) can be downloaded as an additional sky background, as colour composite, as single H-alpha, OIII or SII line or as continuum.
- MLAstro RPA (plugin): Connect an MLAstro One RPA to PINS over USB or Wi-Fi, nudge altitude and azimuth and let TPPA correct the polar alignment automatically. Developed by @ydutertre.
- LuckyCapture (plugin, PINS): Planetary video capture with the connected PINS camera as SER or lossless AVI, with live preview, region of interest with quick presets, histogram and frame statistics. Developed by @acocalypso.
- Cone Error (plugin, PINS): A guided measurement of the cone error of the mount that ends with the shim thickness and which end of the dovetail to shim. Developed by @nitr57.
- AAPA Controller (plugin): Control the Astrophilos Automated Polar Alignment, including one-button polar alignment together with TPPA.
- Livestack (PINS): The settings dialog holds the plugin options that are otherwise out of reach on PINS, such as working directory, calibration, master library and saved files. Developed by @nitr57.

### Changed

- Interface: The whole app now uses the same cards, headings, colours and dialogs. More dialogs close with the Escape key, number fields have plus and minus buttons and open the touch number pad, many controls are larger and easier to tap, and pages show the same notice when their device is not connected.
- Interface: On tablets and large screens many pages use more of the screen width.
- Interface: Questions before deleting something and error messages appear in the app's own style instead of as browser pop-ups.
- PINS: The PINS page is built in instead of a plugin and has new System and INDI tabs. Installing a NINA plugin package warns that PINS restarts.
- Flat assistant: Flat runs now run inside the Touch'N'Stars plugin on NINA and PINS and continue while the app is closed. Multi mode, darks after the flats, the live ADU meter and the flat target name now work on NINA as well. Needs the updated Touch'N'Stars plugin.
- Sequence editor: The Target Scheduler container gets a compact view, and the live status of a sequence is fetched with much less data, which keeps large sequences responsive.
- Atlas: Updated to a newer Celestia Atlas version with corrected catalogue cross-references. The sky survey source is picked from a select in the Layers panel, and the navigation bar button shows the W of Cassiopeia. Developed by @acocalypso.
- Logfile Collector (plugin): A failed upload shows the status and the reason given by the server. Developed by @acocalypso.

### Removed

- PINS: The separate Hocus Focus plugin; it is now part of the focus page.
- PINS: The app no longer beeps the PowerBox itself on warnings and errors; PINS does it now (see Added). The earlier beep settings of the app are not taken over.

### Fixed

- VNC Remote (PINS): The connection works again after the Raspberry Pi update of wayvnc from 2026-11-15. The page now asks for the username and password of the Pi's desktop user and can remember the password on the device. Needs the updated pinsdaemon.
- PINS: The system update no longer keeps showing Running after it has finished, and a second update started from another device follows the running one. Needs the updated pinsdaemon.
- Sequence (PINS): Saved sequences no longer end up in the wrong place with a backslash in their file name.
- Error messages: When the backend refuses a request, or a park, filter change, focuser move, dome or flat panel action fails, the app shows the reason instead of failing silently.
- Camera: A capture no longer keeps spinning forever when the image is lost, and the app says so when an image never arrives.
- Connection: Several pages no longer ask the backend for status while the app is in the background, which saves battery and speeds up the reconnect.
- Mount: Closing the plate solving dialog no longer stops tracking when the mount is not slewing.
- Focuser: After switching back to the app during an autofocus, the status and the autofocus graph show up right away.
- Message boxes: A box answered on another device or closed by the backend disappears on every device.
- Flat assistant: Slew to zenith honours the selected pier side, multi mode stays within the range of the flat device, and DSLR raw images no longer show the brightness four times too low.
- Guide camera: For cameras with a list of named gains, the chosen gain itself is stored instead of its position in the list.
- Guiding (PHD2): Opening the guider no longer shows error messages when PHD2 is not running yet.
- TPPA: When the polar alignment runs in the dialog opened by NINA, its settings no longer open hidden behind it, and no value or green circle is shown before the first measurement.
- Status bar: The camera panel shows the dew heater switch also for cameras without cooling.
- Settings: Switches show changes made by a preset or another client without reopening the page.
- Image viewer: The Android back gesture closes the full-screen image instead of leaving the page.
- Atlas: Opening the sky atlas no longer briefly flashes the equipment page.
- Mount (PINS): While no slew rate is known, the page asks to connect a mount. Developed by @nitr57.
- Night Summary (plugin, NINA): The plugin is recognised again on Windows.
- Perihelion (plugin): The path in the framing view stays aligned with the sky background. Developed by @acocalypso.
- Target Scheduler Viewer: "Apply to sequence" is only offered when the sequence editor is available.
- Translations: Several texts that were always shown in English, such as the rotator dialog under PINS and the PINS rig network mode, are now translated.

## [App6.5.0 - beta 28] - 2026-11-15

### Added

- Sequence: The sequence folder can now be chosen in the Load / save sequences dialog.

### Fixed

- VNC Remote (PINS): The connection works again after the Raspberry Pi update of wayvnc from 2026-11-15, which dropped every VNC client without a login right after connecting, so the window only flashed. The VNC Remote page now asks for the username and password of the Pi's desktop user (pi by default) and can remember the password on the device. The login also works when the app is opened over plain http. Needs the updated pinsdaemon, which turns on the login for wayvnc; other VNC viewers such as RealVNC then ask for the same username and password.
- Sequence: On PINS, saved sequences no longer end up in the wrong place with a backslash in their file name, so they show up in the file list again.

## [App6.5.0 - beta 27] - 2026-11-13

### Fixed

- PINS: The system update no longer keeps showing Running after it has finished. The app now always ends on Success, Failed with the exit code, or Unknown when the result cannot be determined, for example after a power loss during the update, and the update button becomes usable again. A second update started from another device now follows the running one instead of starting again. Needs the updated pinsdaemon.
- Focuser: After switching back to the app during an autofocus, the status messages and the autofocus graph now show up right away instead of only after the next focuser step, and the graph no longer shows points twice.

## [App6.5.0 - beta 26] - 2026-11-13

### Added

- PINS alarm: PINS now beeps the PowerBox by itself on critical events, also when the app is closed: N.I.N.A. errors and lost devices, lost guiding, mount and meridian flip problems, the safety monitor reporting unsafe, PowerBox over current or a dew heater without data, and a full disk. It is on by default and sounds only while a sequence runs, except for PowerBox over current and dew heater alarms. Needs the updated Touch'N'Stars plugin; with an older plugin the PowerBox no longer beeps on events.
- PINS alarm: The new Alarm section under PINS-Devices, Configuration, PowerBox switches the alarm on or off, chooses the events, sets volume and length, lists entries that never beep and shows the recent alarms. A test beep reports whether the PowerBox really beeped, and the alarm can be muted for 30 minutes, also from the error notification.
- Flat assistant: While flats or dark flats are being taken, the status now shows the exposure time the assistant chose next to the last measured ADU, so there is no need to switch to the Monitor tab to see it.

### Removed

- PINS: The app no longer beeps the PowerBox itself on warnings and errors; PINS does it now (see Added). The earlier beep settings of the app are not taken over.

## [App6.5.0 - beta 25] - 2026-11-12

### Added

- MLAstro RPA (plugin): Connect an MLAstro One RPA to PINS over USB or Wi-Fi, nudge altitude and azimuth in fixed steps, and let TPPA correct the polar alignment automatically. It needs the MLAstro RPA plugin on PINS, which the app offers to install. The page warns that moving the RPA is not blocked during exposures, guiding or a running sequence, and a command that gets no answer in time is reported as possibly executed. Developed by @ydutertre.
- Guide Log Viewer (PINS plugin): Reviews the guiding of any night from the native guider's guide logs, also with no equipment connected: a night overview coloured by guiding quality, the sessions, the moments worth a look with one tap to each of them, a zoomable guide graph with the total RMS, pulses, settling, dithers, lost stars and the light frames, statistics of any time range with an explanation for every value, a target plot, the periodic error of the mount and the calibrations. PHD2 guide logs can be opened from the device too. Needs the updated PINS and Touch'N'Stars plugin.
- Native Guider (PINS): The Guiding Coach can also try shorter exposures (1 s and one halfway to the current exposure), since many mounts guide better with them. It needs the updated PINS guider.
- Native Guider (PINS): A one-time tip suggests a shorter guide exposure when it is longer than 2 s.
- Native Guider (PINS): The coach's start screen warns when the mount points close to the pole or low above the horizon, and can slew to a calibration position first. A slew is confirmed before the mount moves and is not offered while a sequence runs, the imaging camera exposes or the mount is already slewing. It needs the updated PINS guider and Touch'N'Stars plugin.
- Native Guider (PINS): The RA worm can be given as its period in seconds instead of the wheel's tooth count. A period outside the 180 to 1200 s the guider takes is flagged.
- Atlas: The NSNS continuum (starlight without the emission lines) can be downloaded as another sky background; it needs the updated Touch'N'Stars plugin.
- Native Guider (PINS): The guider's Settings tab now shows the settle settings (pixel tolerance, minimum settle time and timeout) in the Dither group, in Basic and Advanced. Until now they were only in the guider settings on the equipment page. A short note explains that the tolerance is in guide camera pixels and that the exposure starts anyway once the timeout runs out.

### Changed

- Atlas: The Celestia Atlas button in the navigation bar now shows the W of Cassiopeia instead of the sparkles.
- Interface: Dialogs now share one look across the app, including About, Log, Weather, the instance switcher and the favorites. More of them also close with the Escape key, and the small info dialogs close with a tap beside them.
- Settings: All settings tabs now use the same cards, headings and colours as the rest of the app. The folder buttons next to path fields are larger and easier to tap.
- TPPA: The polar alignment page and its settings now use the same cards and colours as the rest of the app. The two error dialogs fit on phone screens instead of being cut off at the sides, and they close with the Escape key.
- Monitor: The statistics and image history tabs now use the same cards and colours as the rest of the app. The buttons above the image history, the image rotation choice and the graph controls are larger and easier to tap.
- Equipment: The equipment page, the device settings, the INDI setup and the profile management now use the same cards and colours as the rest of the app. Port and device number in the Alpaca Direct settings and the pre connect delay of the SV241 Pro now have plus and minus buttons and open the touch number pad.
- PINS: The PINS page, its network, services, system, INDI, software and upgrade tabs and their dialogs now use the same cards and colours as the rest of the app. The priority of a saved Wi-Fi network now has plus and minus buttons and opens the touch number pad, and the refresh buttons are larger and easier to tap.
- Guider: The PHD2 guider page, its settings and the calibration assistant, calibration review, dark library and profile management dialogs now use the same cards and colours as the rest of the app. Calibrating is shown in the app's accent colour, like on the native guider page.
- Focus: The focus page, its settings and the Hocus Focus aberration inspector, tilter, star detection and optimizer now use the same cards and colours as the rest of the app. The motor speed and USB capacity choices of PINS focusers are wide enough for their full names on phones.
- Interface: The plate solving, meridian flip, manual rotator and autofocus dialogs opened by NINA, the notifications, the switches, the number fields with their touch number pad, the image viewer and the location sync question now use the same colours as the rest of the app. The three location sync choices are larger buttons.
- Atlas: The atlas settings, the sky survey download, the catalogue filters and the about page now use the same colours as the rest of the app. The landscape source and the custom landscape fields are larger and easier to tap.
- Interface: The dome, filter wheel, flat device, rotator, flat assistant, framing and sequence pages now use the same cards and colours as the rest of the app, and they show the same notice when their device is not connected.
- Flats: The flat assistant with its sky flat, auto exposure, auto brightness and multi mode now uses the same cards and colours as the rest of the app. The zenith altitude choice is larger and easier to tap.
- Framing: The framing image controls, the mosaic and rotation settings, the target search and the altitude chart now use the same cards and colours as the rest of the app.
- Plate solving: The FITS file solver in framing, the atlas and the sequence target now shows its settings, progress and result in the same colours as the rest of the app.
- Mount: The mount controls, the slew rate sliders, the slew and center options and the mount info now use the same colours as the rest of the app, and the mount shows the same notice as the other devices when it is not connected.
- Camera: The camera settings, the cooler panel and the capture controls now use the same colours as the rest of the app; cooling, holding and warming keep their own colours.
- Interface: The navigation bar, the connection screen at startup and the PINS upgrade and time warning dialogs now use the same colours as the rest of the app.
- Interface: The flat device, filter wheel, rotator and dome controls and settings, the status bar with its progress panel, the instance switcher, the favourite targets, the session timeline, the plugin install dialog, the power dialog and the camera and guider steps of the setup wizard now use the same colours as the rest of the app. Resetting the rotator position uses the same red button as other stopping actions.
- Native Guider (PINS): The "Frame processing slow" alert now appears only when guide frames stay slow for a minute. A single slow frame is shown as a separate, harmless note with an explanation. It needs the updated PINS guider. Developed by @aduffeck.
- Logfile Collector (plugin): A failed upload now shows the status and the reason given by the server, for example a size limit, instead of only "Upload failed". Developed by @acocalypso.

### Fixed

- TPPA: When the polar alignment runs in the dialog opened by NINA, its settings no longer open hidden behind that dialog.
- TPPA: Until the first measurement arrives, errors show a question mark instead of an empty value, the error dialogs say they are waiting, and the circle no longer appears green without a result. The empty status frame is gone as well.
- Camera, Focus and TPPA: The Drag and Show image labels are now translated.
- Rotator: Under PINS, the manual rotator dialog now shows current and target position in the app language instead of always in English.
- Monitor: The loading hint of the last image is now translated, and "No data available yet" is no longer shown in red like an error.
- Equipment: The loading message shown while switching profiles is now translated.
- PINS: The INDI registry editor now closes with the Escape key, like the other dialogs.
- PINS: The hotspot no longer shows a Wi-Fi signal of 0 percent. It reports no signal, so the card now says the signal is unavailable.
- PINS: After saving the hotspot settings, the result shows Yes or No instead of an untranslated text.
- PINS: The swap size notes about a pending reboot and a successful save are now shown in the warning and success colours.
- PINS: The rig network mode in the Wi-Fi card (automatic fallback or field hotspot, its status and the search for the rig after a switch) is now shown in the app language instead of always in English.

## [App6.5.0 - beta 24] - 2026-11-05

### Fixed

- Mount: Closing the plate solving dialog no longer stops tracking when the mount is not slewing, and on PINS the app no longer keeps showing a dialog that ended while it was away.
- Night Summary (plugin, NINA): On Windows, the plugin page reported Night Summary as missing even though it was installed and running in NINA. It is now recognised again and the page opens as usual.

## [App6.5.0 - beta 23] - 2026-11-05

### Added

- Hocus Focus: New AutoFocus option to reverse the initial direction, for focusers that have to approach focus from the other side.
- LuckyCapture (plugin, PINS): The save folder is now chosen with a folder browser, the same as the image save path in the settings, and can be reset to the default with one tap. If the chosen folder is not available when a recording or snapshot starts, for example because the USB drive was removed, is no longer mounted or is read-only, LuckyCapture saves to the image folder of the active profile instead (by default /home/pi/Documents/N.I.N.A) and shows a notice. The automatic fallback needs LuckyCapture 0.2.7. Developed by @acocalypso.
- LuckyCapture (plugin, PINS): Quick ROI presets set a centred capture area from 320 x 240 to 1024 x 768 in one step. On most planetary cameras the frame rate depends on the ROI height, so this is the quickest way to raise it. Developed by @acocalypso.
- Native Guider (PINS): Texts in all languages for the new setting "Rotator turns the guide camera" (No / Yes / "Yes, reversed") and its alert "Rotator turned the guide camera". With Yes, the guider waits while the rotator turns, then continues with a new guide star and the kept calibration turned with the rotator. In English, German and Spanish the "Reuse calibration" help now says to calibrate again after turning the guide camera by hand. This needs a PINS version with the setting. Developed by @aduffeck.
- Camera: New option in the cooler settings to cool down automatically when the camera connects, and to switch on the dew heater along with it. It is set separately for each profile on each backend. Opening the app with a camera that is already connected does not start anything, and a cooler that is already on is left alone.

### Changed

- LuckyCapture (plugin, PINS): With 16-bit output selected, a hint explains that 8-bit roughly doubles the frame rate on USB 2.0 cameras such as the SV905C, with a button to switch. Developed by @acocalypso.
- LuckyCapture (plugin, PINS): Recordings buffer far more frames in memory while the disk catches up, so slow USB sticks drop fewer frames. This needs LuckyCapture 0.2.7. Developed by @acocalypso.
- Flat assistant: Flat runs now run inside the Touch'N'Stars plugin on NINA and PINS. A multi-filter run moves on to the next filter and takes its darks while the app is closed or the phone is locked, and the result is shown once the app is opened again. When the darks need the telescope covered, the run waits for the confirmation, also if the app was closed in the meantime.
- Flat assistant (NINA): Multi mode, darks after the flats, the live ADU meter and the flat target name now work on NINA as well. This needs the updated Touch'N'Stars plugin; with an older plugin the flat assistant behaves as before.
- Flat assistant: A run stopped because a sequence started ends with a warning that names the reason.

### Fixed

- Error messages: When the backend refuses a request, the app shows the server's reason instead of "request failed".
- Dome: A refused action (e.g. while the shutter is closing) turns the button red and shows the reason instead of turning it green.
- Hocus Focus (tilter): When the tilter state cannot be read, a warning is shown instead of 0.000 positions.
- Filter offset calculator: Filters not measured in the run are shown in grey in the new offsets table.
- Equipment: A failed park, unpark, meridian flip, filter change, focuser or rotator move, flat panel or dome shutter action now shows an error message.
- Camera: A failed capture stops the waiting spinner at once and shows the reason.
- Sequence, guiding, autofocus, binning and readout mode: A start or change the backend refuses now shows the reason instead of failing silently.
- Message boxes: A box answered on another device or closed by the backend now disappears on every device.
- PINS devices: A refused dew heater power level springs back on the slider.
- LuckyCapture (plugin, PINS): The live preview refreshed only about once per second although the camera delivered more. It now updates with every preview frame, about eight times per second. This needs LuckyCapture 0.2.7. Developed by @acocalypso.
- LuckyCapture (plugin, PINS): SVBony cameras such as the SV905C occasionally deliver no first frame when a preview or recording starts. LuckyCapture now restarts the video stream automatically, which recovers about half of these starts; otherwise the message says that no first frame arrived, and starting again usually works. This needs LuckyCapture 0.2.7. Developed by @acocalypso.
- Connection: Several pages (focuser, filter wheel, Wi-Fi, time sync and some plugins) kept asking the backend for status while the app was in the background. They now pause, which saves battery and keeps the connection free for the reconnect when you return. A focus session approved in LuckyCapture stays active in the background.
- Camera: When a captured image never arrives, the app now says so instead of silently giving up.
- Dialogs: Questions before deleting something and error messages in the slew form, the profile selection and several plugins now appear in the app's own style instead of as browser pop-ups, which also keeps the app running while they are open.
- Atlas: Updated to a newer Celestia Atlas version with corrected catalogue cross-references, for example Sh2-25 now belongs to M8. Developed by @acocalypso.
- Perihelion (plugin): The path in the framing view now uses the same projection as the Atlas, so it stays aligned with the sky background. Developed by @acocalypso.

## [App6.5.0 - beta 22] - 2026-11-01

### Added

- Guiding: With the internal guider, the dither settings show how far a dither moves the image on the main camera in pixels. Developed by @nitr57.

### Changed

- Cone Error (plugin, PINS): A single measurement pair is now allowed and is the default. Developed by @nitr57.
- Livestack: The settings dialog is organised in tabs.
- Histogram: With an older Touch'N'Stars plugin without raw image data, the histogram and stretch fall back to the preview image and a hint suggests updating the plugin.

### Fixed

- Mount (PINS): While no slew rate is known, the page asks to connect a mount instead of claiming the driver controls the slew rate. Developed by @nitr57.
- Livestack: The zoomed image stays inside the rounded image window.

## [App6.5.0 - beta 21] - 2026-10-29

### Added

- Cone Error (plugin, PINS): A guided measurement of the cone error of the mount. It checks the preconditions, suggests a target, shows every planned slew and meridian flip for confirmation before the mount moves, shows the progress with a one-tap abort and ends with the shim thickness, which end of the dovetail to shim and a comparison with the last measurement. A daytime flip check works without stars, with limit and sun checks for every move. Developed by @nitr57.
- Livestack (PINS): The Livestack settings dialog now holds the plugin options that are otherwise out of reach on PINS: the working directory with free space warnings, bias and hot pixel calibration, a master library for bias, dark and flat frames, which files are saved, and the defaults for new stacks. Settings that cannot change while stacking are locked with a hint. Developed by @nitr57.

### Changed

- Focus (PINS): The focus settings have the same sub-tabs as on NINA, and the Hocus Focus fields sit right where they belong instead of in extra tabs, so no value appears twice any more. The setup assistant and the sweep are at the top of Autofocus, the saved runs at its end, and the Hocus Focus timeout, curve fitting and rejection settings in Advanced, where the expert sections start collapsed, and the star detection under Crop & Stars. Aberration Inspector and Tilter are now tabs of their own on the focus page.

## [App6.5.0 - beta 20] - 2026-10-28

### Changed

- Interface: On tablets and large screens the focus page, the settings, the mount, filter wheel, flat device, rotator and dome pages and the sub-tabs of the sequence editor use more of the screen width.
- Focus: When the settings tabs do not fit on a narrow screen, a fade with an arrow at the edge shows that more tabs can be scrolled into view.

## [App6.5.0 - beta 19] - 2026-10-28

### Fixed

- Focus: The focus page is reachable without a connected focuser, so Hocus Focus can be used again without one and the focus settings can be changed beforehand. The settings are stored in the profile and apply to the next autofocus run; only the focus tab itself and the device-specific settings still need the focuser.

## [App6.5.0 - beta 18] - 2026-10-28

### Fixed

- Lucky Capture: add preview ROI navigation

## [App6.5.0 - beta 17] - 2026-10-27

### Added

- Focus (PINS): The autofocus setup assistant measures the right step size with your focuser and warns when the autofocus sweep covers an implausibly large part of the focuser's travel.

### Changed

- Focus (PINS): The focus settings and Hocus Focus are split into sub-tabs, and the page heading is gone to leave more room.

### Fixed

- Focus (PINS): The autofocus setup assistant no longer claims the optimizer needs saved autofocus runs.
- Camera: The exposure progress ring sits centered inside the capture button.

## [App6.5.0 - beta 16] - 2026-10-25

### Added

- Settings (Meridian Flip): One question about how far the mount can track past the meridian replaces the three minute values, and a timeline shows when the flip happens.
- Settings (Meridian Flip): A daylight test lets NINA do a real meridian flip with your settings from a start point you drive to yourself, shows the time to the meridian and reports whether NINA hit an error during the flip.
- Focus (PINS): Hocus Focus is now part of the focus page, with the key autofocus settings in one card, a setup assistant and a check after each run that suggests a fix you can apply with one tap.
- PINS: Plugins that need a NINA plugin offer to install it and restart PINS.
- Settings: A PINS tab leads straight to the PINS page.

### Changed

- PINS: The PINS page is built in instead of a plugin and has new System and INDI tabs.
- PINS: Installing or uninstalling a NINA plugin package warns that PINS restarts.
- PINS: Packages the app needs are no longer listed under Software.

### Removed

- PINS: The separate Hocus Focus plugin; its Aberration Inspector, Tilter and options are now tabs and sections of the focus page.

### Fixed

- Settings: Switches show changes made by a preset or another client without reopening the page.
- PINS: The page uses the full width on large screens.
- PINS: The INDI driver install dialog closes after the install starts.

## [App6.5.0 - beta 15] - 2026-10-23

### Fixed

- Status bar: The camera panel shows the dew heater switch and, where available, its strength, also for cameras without cooling.
- Atlas: Opening the sky atlas no longer briefly flashes the equipment page.
- Image viewer: The Android back gesture closes the full-screen image instead of leaving the page.

## [App6.5.0 - beta 14] - 2026-10-21

### Added

- Sequence: The sequence status on the monitor and on the sequence page shows the target that is being imaged right now, and with several targets also its position, for example "Target 2 of 3". This also works with large sequences and with targets inside other containers.

### Changed

- Sequence editor: The expert view no longer has a link back to the simple view. The view is switched in the sequence settings.

### Fixed

- Sequence editor (NINA): Changing the filter of a Smart Exposure, a Switch Filter or one of the flat items failed with an error under NINA, in the simple and in the expert view. The filter is now set, and the item shows the filter it uses. PINS is not affected.

## [App6.5.0 - beta 13] - 2026-10-21

### Added

- Sequence editor: New simple view for users who just want to image a list of targets, similar to the legacy sequencer in NINA. Each target is a card with its exposure rows of filter, exposure time and count, where rows can be added, removed, switched off and opened for gain, offset, image type and binning. Targets are chosen by search, favorites, framing or by entering the coordinates, and can be copied with all their exposures, moved and deleted. Per target you choose how to go there (slew, slew and center, center and rotate), whether guiding starts and when autofocus runs: on start, on filter change, after time, after a number of exposures, after a temperature change or after an HFR increase. Switches cover meridian flip and dithering every N frames for the whole sequence, cooling the camera and unparking the mount at the start, and warming the camera and parking the mount at the end. Each card shows the altitude over the night, the remaining time and the expected clock times, and the overview shows when the sequence will be done. The view is chosen in the sequence settings; the expert editor stays the default and is one tap away.
- Framing: When sending a target to the loaded sequence, the new target can be added as a copy of an existing one with all its exposures, instead of starting empty.

## [App6.5.0 - beta 9] - 2026-10-20

### Added

- Native Guider (PINS): New Dec backlash model setting with the choice between the fixed pulse as in PHD2 and the new play model. The play model tracks where the Dec gear sits in the play, learns the size and shape of the play from calibration and guiding, holds back corrections that would only take up play on seeing noise and lengthens a needed correction by the play still left. It works with the Predictive Dec algorithm only; with another Dec algorithm the setting shows a warning that says how to switch, and the fixed pulse is used. A second setting decides after how large a slew or a pier flip the play is measured again before guiding starts. While the play model is active, a chip in the status bar shows the learned play and the gear side, and a tap opens the details: shape of the play, a bar with the play left towards North and South, reversals, learned take-ups, held corrections and the last compensation. Every value has its own explanation behind its info button or a tap on its tile. The Guiding Coach suggests the play model when the measured Dec backlash is soft or large, and says when it would need the Predictive Dec algorithm; its suggested changes now show option names such as "Play model" instead of the internal values. This needs a PINS version with the play model.

### Fixed

- AAPA Controller (plugin): The automatic polar alignment can only be started with a connected camera, and a hint says so while none is connected. Stopping the alignment clears the last error message, e.g. a lost connection.
- Native Guider (PINS): The guide graph remembers the chosen y-scale on this device, also after closing and reopening the guider.

## [App6.5.0 - beta 8] - 2026-10-19

### Added

- LuckyCapture (plugin): Planetary video capture with the connected PINS camera, recorded as SER or lossless AVI with the native pixels. A live preview with region of interest selection, a raw intensity histogram and frame statistics helps to set exposure, gain, offset, binning and bit depth. Recordings can be limited by frame count or time, named with a filename template and saved to a subfolder, and keep running when leaving the screen. This needs the LuckyCapture plugin in PINS. Developed by @acocalypso.

## [App6.5.0 - beta 7] - 2026-10-16

### Added

- AAPA Controller (plugin): Control the Astrophilos Automated Polar Alignment through the AAPA Controller NINA plugin, including one-button polar alignment together with TPPA.

## [App6.5.0 - beta 6] - 2026-10-14

### Added

- PINS: The network tab lists the saved Wi-Fi networks. Each one has a priority and can be connected, switched to auto-connect or forgotten; higher priorities are tried first, and equal ones prefer the most recently used network. A button retries the saved networks right away. This needs an updated pinsdaemon. Developed by @acocalypso.

### Fixed

- Guiding (PHD2): Opening the guider no longer shows error messages when PHD2 is not running yet. The guide camera list is still loaded quietly in the background, and errors are shown only after an action of your own.

## [App6.5.0 - beta 5] - 2026-10-13

### Added

- Equipment (PINS): The guide camera has its own Alpaca Direct settings again, on the equipment page and in the setup wizard. Two Alpaca cameras without discovery can now be used as imaging and guide camera at the same time. Developed by @nitr57.
- Image history: The image viewer has arrows to the previous and next image, in the order and filter of the history. The arrow keys and a sideways swipe do the same; zoomed in, a swipe still moves the image.
- Sequence monitor: The session timeline remembers the chosen start and end on this device, also after leaving the page or reloading. A range that reaches the current time keeps growing, so new data still shows up when only the start was moved. A range from an earlier night is not carried over to the next one.
- Native Guider (PINS): The last error in the status bar can be dismissed with its cross; it stays hidden on this device until another error comes.
- Native Guider (PINS): Calibrate asks first, and so does Guide when there is no calibration yet; the dialog can slew the mount to a calibration position first, like PHD2's Calibration Assistant: 5° from the meridian on the celestial equator, on the mount's current side or on the east or west side of the sky. The controls show the slew while it runs, and Stop cancels it. This needs a PINS version with the slew option.

### Changed

- PINS: The switch between automatic fallback and field hotspot is a segmented control like elsewhere in the app. The unselected mode no longer looks disabled, and a hint below explains the selected mode.
- Native Guider (PINS): When the Dec backlash compensation adjusted its pulse while guiding, the backlash pulse setting shows the pulse in use below the field, e.g. "In use: 260 ms, adjusted while guiding." This needs a PINS version that reports the pulse in use.
- Native Guider (PINS): A star of the guide frame that is not used now says why in a sentence instead of the bare reason name. A reason that holds for all other stars, e.g. while settling, is shown once below the frame.
- Equipment (INDI): The serial port list also offers the by-path links of the ports in their own group, and the links show a description.

### Fixed

- Native Guider (PINS): The guide cycle timing in the Proc. tile's explanation shows the exposure for the last cycle too, instead of –.

## [App6.5.0 - beta 4] - 2026-10-12

### Added

- PINS AI Chat: Local multilingual chat with MCP tools, explicit equipment-action approval, live job results and redacted troubleshooting reports.
- Native Guider (PINS): The camera group of the settings tab now also sets the guide camera's readout mode, USB limit and, depending on the camera, fan speed, ultra mode, high fullwell, binning average and LED. Gain, offset and binning stay the guider's own settings there.
- Guiding: The guide camera card also sets the guide camera's readout mode, USB limit and camera options next to gain, offset and binning.

### Changed

- Native Guider (PINS): Gain, offset and pixel size at "default" show the value that applies, e.g. "Default (120)", taken from the guide camera.

### Fixed

- Guide camera: For cameras with a list of named gains, the chosen gain itself is stored instead of its position in the list.

## [App6.5.0 - beta 3] - 2026-10-12

### Changed

- Native Guider (PINS): Every guider setting has an info button that explains what it does and when to change it, as in the PHD2 settings. The explanations no longer fill the list below the fields, and they are also available in the setup wizard and the connect dialog.

### Fixed

- Native Guider (PINS): Gain, offset and pixel size show "default" when they use the value of the guide camera's settings or of the camera driver, instead of a bare -1 or 0. Clearing the field sets them back to it.

## [App6.5.0 - beta 2] - 2026-10-11

### Changed

- Camera, image history, Livestack and flat assistant: Histogram and stretch now work on the real 16-bit raw data, with exact statistics and separate RGB channels (needs the updated Touch'N'Stars plugin).
- Atlas: Wide views use the Allsky preview when it meets display resolution, reducing detail downloads. WebGL tiles decode directly as ImageBitmaps, and the shared survey cache grows to 4096 resources.
- Native Guider (PINS): An info button next to the Window column of the statistics explains which guide frames it covers.
- Camera: The histogram is docked beside the image instead of covering it.

### Added

- Settings: The camera chip card now sets the camera's bit depth and bit scaling.
- Histogram: The statistics table shows how many pixels sit at the minimum and maximum value.
- Mount (PINS): With the native OnStepX driver connected, a new OnStepX tab sets the altitude and meridian limits, the preferred pier side and the home position stored in the mount controller.
- Mount (PINS): With a Proxisky UMi on the native OnStepX driver, the OnStepX tab also shows the mount's own settings: status LED, power-loss memory, ASIAIR homing, tracking at power-up, RA and Dec travel limits, the anti-collision system with its sensitivity and collision counters, supervised goto and the servo PID gains. Which of them can be changed depends on the UMi model.
- Equipment (PINS): The settings of the native OnStepX driver, in the equipment page and in the setup wizard, choose the serial port (also a manually entered path such as a udev link) and the baud rate used at the next connect.
- Native Guider (PINS): Choose the guide star yourself. While looping, tap a star in the guide frame (or any star, also one without a marker) and press Guide on this star; the secondary stars are found around it. Until now only the automatic selection could pick a star, although several hints asked to choose another one.
- Native Guider (PINS): The Proc. tile also shows the guide loop's frame rate, and its explanation shows live where the time of a guide cycle goes: exposure, camera readout and transfer, processing, guide pulses and the time from the arrival of a frame to the first guide pulse, as medians of the recent cycles and for the last one. This needs a PINS version that reports the guide loop's timing.
- Native Guider (PINS): The star button of the target plot switches to a star view: the plot zooms out to the size of the guide star and draws the guide points on the live star at the same scale, so you see at a glance how small the guiding error is compared with the star itself. The view keeps the orientation of the guide frame, arrows show where RA and Dec point, and it marks a lost or saturated star. Off by default, remembered per device.

### Fixed

- Flat assistant: Slew to zenith now honours the selected pier side; the mount stops 5° from the zenith so the flat panel can still rest on the telescope.
- Flat assistant: Multi mode limits the panel brightness to the range of the connected flat device.
- Camera: A capture no longer keeps spinning forever when the image event is lost or the frame is identical to the previous one.
- Flat assistant (PINS): With a DSLR or mirrorless camera saving native RAW (e.g. a 14-bit NEF), the histogram bar and its tolerance colour showed the measured brightness four times too low, because they scaled against the camera's 16-bit profile setting. They now use the bit depth of the measured image when PINS reports it, otherwise the camera's. Multi mode's too dim and too bright results now follow the same scale instead of always assuming 16 bit.

## [App6.5.0 - beta 1] - 2026-10-09

### Added

- Atlas: The Northern Sky Narrowband Survey (NSNS) can be downloaded as an additional sky background, as colour composite or as single H-alpha, [OIII] or [SII] line, and switched with DSS; it covers the sky north of -16°.
- Switching to the unstable PINS repository now requires two Yes/No confirmations warning that experimental builds may break things and are intended for developers.
- PINS Software: Switch between the stable trixie repository and unstable builds through pinsdaemon, then install updates from the selected channel.
- PINS settings: Configure traditional disk swap to 2 GB (image default size), 4 GB, or 8 GB (recommended). Saving replaces zram after reboot, and the panel shows active system swap capacity. Requires an updated pinsdaemon.
- Sequence editor (NINA): With an up-to-date Touch'N'Stars plugin, NINA now gets the same sequence editor as PINS. Items, triggers and conditions can be added, moved, duplicated, deleted and edited directly in the list while the running status keeps updating, and sequences can be loaded, saved and managed as files. With an older plugin the previous view is still shown.
- Sequence editor: Items from other NINA plugins can now be added as well. Items without their own editor get a generic one; complex plugin values are shown read-only.
- Sequence editor: Items, triggers and conditions can be dragged into another container, including empty ones, instead of only being reordered inside their own. A moved container keeps its contents and settings. This needs Touch'N'Stars plugin 1.5.0.0 on NINA or 1.2.9.0 on PINS; with an older plugin moving stays inside the container.
- Native Guider (PINS): New guiding page for the guider built into PINS, as an alternative to PHD2. It shows the live guide frame, guide graph, target plot, statistics, calibration, event log, settings and dark library. The guide camera has its own slot in equipment connect and the setup wizard, and critical guiding alerts are shown on every page. The guider, the Guiding Coach and the flight recorder were developed by @aduffeck. Thank you!
- Native Guider (PINS): The Guiding Coach measures the guide camera, the seeing and the mount, tries better settings and recommends what to change, with live hints while guiding. Thanks @aduffeck
- Native Guider (PINS): The Incidents tab replays the frames and telemetry around the moments guiding went wrong, names a likely cause, offers downloads and a Mark button to save a moment. Thanks @aduffeck

### Changed

- Atlas: The sky survey source is picked from a select in the Layers panel and the Atlas settings, and the survey download offers the highest installed order when fully downloaded.
- Sequence editor: The Target Scheduler container gets a compact view that shows the current target and starts collapsed. Its items are filled by the scheduler, so only triggers and conditions can be added to it.
- Sequence editor: The live status of a sequence is now fetched with much less data, which keeps large sequences responsive.

### Fixed

- Atlas: The survey download select shows the highest order when the survey is fully installed.
- Target Scheduler Viewer: "Apply to sequence" is only offered when the sequence editor is available; on NINA it previously failed.

## [App6.4.0] - 2026-10-03

Summary of all changes since 6.2.0 (released in 6.3.0-beta1 to 6.3.1-beta8, see below for the individual beta releases).

### Added

- Atlas: Sky pointing in the Android and iOS app - tap the compass and aim the device at the sky to see what is in front of you.
- Atlas: The photographic DSS background is downloaded once from the Atlas settings to the NINA/PINS host instead of being shipped with the app; the download can later be reduced to a lower resolution or removed.
- Atlas: The target panel shows what the selected object is and whether it is worth imaging - type, magnitude, size, constellation, current altitude, rise, transit and set, and the altitude chart with twilight, horizon and moon.
- Atlas: The camera panel has the framing tools - favourites, FITS plate solve and mosaic settings - and the Atlas centres on targets loaded into framing.
- Atlas: Comet orbital elements can be refreshed from the Atlas settings and are kept for offline use.
- Atlas: Compact, responsive view compass with a saved display toggle.
- Perihelion plugin: Non-sidereal tracking of comets and asteroids computed from real orbital elements, with brightness search, tonight's altitude and motion path, a framing view with the camera field, Quick Track and a ready-made sequence container. Thanks @OryxAstro
- Target Scheduler Viewer: New plugin that shows the progress and predicted schedule of NINA's Target Scheduler. Thanks @ArnaudNe
- Autofocus: Support for Hocus Focus V4 with the autofocus wizard.
- Sequence monitor (PINS): New session timeline on the Stats tab showing mount, guiding, plate solve, focus and capture events of the night with a zoomable statistics graph. Thanks @aduffeck
- Sequence: New Settings tab with an option to lock the sequence controls automatically when a sequence starts.
- Sequence editor: A deep sky object container can be loaded into the framing assistant with one tap.
- Sequence editor (PINS): The External Script instruction can be added and edited, with the script picked from the file browser.
- Framing assistant: "Set to sequence target" lets you pick which sequence target to overwrite, or add a new one at a chosen position.
- Framing and Atlas: The camera rotation is set with a ruler slider (drag, mouse wheel, reset).
- Status bar: New Switch chip that shows how many ports are on and opens the switch controls from any page.
- Status bar: The filter panel can change the filter, and the camera panel offers cool-down and warm-up with the target temperature.
- Image history (PINS): Images can be deleted individually or several at once from the image history, the image viewer and the last-image panel.
- File browser: Now also available in NINA mode. Files can be saved to the device, lists can be sorted and searched, and several entries can be selected for downloading or deleting at once.
- Sky chart: The time axis runs from midday to midday with midnight in the middle, and a moon button shows the moon's altitude, illumination and distance to the target.
- Logfile Collector: PINS system diagnostics are included automatically, progress is shown while collecting, and up to five archives are kept in the app to upload, export or delete later.
- Guiding (PINS): Button in the guider graph to clear the guide step history.

### Changed

- Atlas: Search bar at the top and one toolbar at the bottom; the selected object and the camera field share one target panel, display toggles have their own Layers panel.
- Atlas: New default landscape - a dark night meadow that leaves the sky free; the Guéreins village stays available.
- Atlas: Updated the embedded Celestia Atlas to the latest release, including the constellation and horizon fixes.
- Atlas: Requires a current Touch'N'Stars plugin; older plugins show an update hint in the Atlas settings.
- Setup wizard (PINS): Opens automatically for a new profile; the guide camera is set up before the imaging camera and the dither calculator has its own step at the end.
- File browser: Image previews are rendered on the server with NINA's stretch settings, so FITS, XISF and raw files open faster and the stretch can be adjusted in the preview. In NINA mode this needs Touch'N'Stars plugin 1.4.0.0 or newer.
- Haptics: Every button, switch and navigation entry gives haptic feedback, switchable under Settings > General.
- Mount: Tracking mode and manual control are locked while the mount is parked, with an unpark button in the hint.
- Guiding (PHD2): The guider graph is hidden on the settings tab.
- Guider (Dither): Maximum dither pixel value increased from 100 to 1000.
- Framing assistant: Mosaic grids can go up to 20x20 fields instead of 5x5.
- Observation planner: Redesigned target cards that no longer overlap or get cut off on narrow screens.
- Telescopius: Target lists can be imported from a Telescopius CSV export, including the position angle, and edited afterwards.
- Tilter: Reworked layout, consistent with the rest of the app.

### Security

- Perihelion: Every request requires an API token; a fresh install pairs automatically on first contact. Thanks @OryxAstro

### Fixed

- Sequence monitor: Changes to the exposure settings of a Smart Exposure are saved, and rejected changes show an error message.
- Location settings (NINA): The mount location is shown again instead of "Mount not connected", and syncing from mount to profile works.
- Framing and Atlas: The camera rotation from plate solves is also applied on PINS while its clock is still wrong after a restart.
- Mount: Manual slew works right after connecting on PINS mounts that need the slew rate to be sent explicitly (e.g. ZWO AM3/AM5).
- Camera: The cooler status no longer shows Warming up right after starting a cool-down or flips back after starting a cool-down, warm-up or cancel.
- Filter wheel: The INDI manual wheel is replaced by NINA's Manual Filter Wheel on connect, so the filter change confirmation appears again in PINS.
- Switch: The on/off toggles follow changes made outside the app, e.g. from NINA's switch tab or an Alpaca web UI.
- File browser: Renaming works again, a failed rename shows the reason, cancelling a download no longer reports an error, previews show a spinner and an error message with a download option when they cannot be rendered.
- Logfile Collector: Collect & Upload no longer downloads a duplicate diagnostics ZIP.
- Instances: A scanned PINS rig no longer switches itself to the address of another rig on the same network.
- Wi-Fi setup: Works in the browser when the app is opened directly from the PINS rig.
- Plugins: The "plugin outdated" notice names the host the plugin actually runs in, NINA or PINS.

## [App6.3.1-beta8] - 2026-09-30

### Changed

- Guiding (PHD2): The guider graph is hidden on the settings tab and shown again when returning to guiding.

### Fixed

- Sequence monitor: Changes to the exposure settings of a Smart Exposure are now saved; rejected changes now show an error message.
- Framing and Atlas: The camera rotation from plate solves (e.g. TPPA) is now also applied on PINS while its clock is still wrong after a restart.
- Location settings (NINA): The mount location is shown again instead of "Mount not connected", and syncing from mount to profile works.

## [App6.3.1-beta7] - 2026-09-25

### Added

- Autofocus: Support for Hocus Focus V4 with the autofocus wizard.
- Sequence monitor (PINS): New session timeline on the Stats tab showing mount, guiding, plate solve, focus and capture events of the night with a zoomable statistics graph. Thanks @aduffeck
- Image history (PINS): Images can be deleted individually or several at once from the image history, the image viewer and the last-image panel.
- Target Scheduler Viewer: New plugin that shows the progress and predicted schedule of NINA's Target Scheduler. Thanks @ArnaudNe
- Atlas: Compact, responsive view compass with a saved display toggle.

### Changed

- Setup wizard (PINS): Opens automatically for a new profile, e.g. after flashing a fresh image or adding a profile.
- Setup wizard (PINS): The guide camera is now set up before the imaging camera so it can still be scanned; the dither calculator moved to its own step at the end.
- Atlas: Updated the embedded Celestia Atlas to v9, including the constellation and horizon fixes.
- Tilter: Reworked layout, consistent with the rest of the app.

### Security

- Perihelion: Every request now requires an API token; a fresh install pairs automatically on first contact. Thanks @OryxAstro

### Fixed

- Wi-Fi setup: Works in the browser when the app is opened directly from the PINS rig.

## [App6.3.1-beta6] - 2026-09-16

### Added

- Atlas: The photographic DSS background is now downloaded once from the Atlas settings to the NINA/PINS host (base resolution or up to order 7) instead of being shipped with the app; the Atlas offers the base download on first open and works without it.
- Atlas: Deleting the survey now lets you pick which order to keep (downgrade) instead of only wiping everything, with a confirmation dialog and a spinner while it runs.
- Atlas: The camera panel now has the framing tools — favourites list, FITS plate solve and mosaic settings (mosaic panels are saved as individual favourites) — and the Atlas centres on targets loaded into framing from favourites, FITS solves or the sequence.
- Atlas: The target panel now shows what the selected object is and whether it is worth imaging — type, magnitude, size, constellation, current altitude and azimuth, rise, transit and set for the night, and the altitude chart with twilight, horizon and moon; everything follows the Atlas clock.
- Sequence editor (PINS): The External Script instruction can now be added and edited; the script is picked with the file browser or typed with arguments.
- Framing and Atlas: The camera rotation is set with a ruler slider (drag, mouse wheel, reset) instead of the drag handle or a number field alone; while the ruler is dragged the panel gets out of the way so the camera frame can be watched turning on small screens.

### Changed

- Atlas: The default landscape is now a dark night meadow with low hills and tree lines that leaves the sky free; the Guéreins village landscape stays available under the landscape source.
- Atlas: Requires the Touch'N'Stars plugin with the survey download endpoints; older plugins show an update hint in the Atlas settings.
- Atlas: The controls are rearranged into a search bar at the top and one toolbar at the bottom (mount, time, layers, target); the selected object and the camera field now share a single target panel, the frequent display toggles have their own Layers panel, and About moved into the settings.

## [App6.3.1-beta5] - 2026-09-15

### Added

- Status bar: New Switch chip that shows how many ports are on and opens the switch controls from any page, so powering the equipment no longer needs a detour to the Switch tab.
- Status bar: The filter panel now has the filter selector, so the filter can be changed from any page.
- Status bar: The camera panel offers the cool-down and warm-up controls with the target temperature when the camera has a cooler.
- Logfile Collector: PINS system diagnostics are now collected and included automatically, expanded log coverage, and progress is shown while the archive is being built.
- Logfile Collector: Collect & Save now keeps the log archive inside the app (up to five) so it can be uploaded, exported to the device or deleted later from a saved-archives list.

### Fixed

- Filter wheel: The INDI manual wheel is no longer offered and an existing selection is switched to NINA's Manual Filter Wheel on connect, so the filter change confirmation appears again in PINS.
- Camera: The cooler status no longer shows Warming up right after starting a cool-down and no longer flips back to Off or At target temp after starting a cool-down, warm-up or cancel; warm-ups started at the target and holds after a cancel are shown correctly on Windows NINA too.
- Switch: The on/off toggles now follow changes made outside the app, e.g. from NINA's own switch tab or an Alpaca proxy's web UI.
- File browser: Cancelling a multi-file download no longer reports a failed download, and a rename that hits an existing name shows the backend's reason instead of closing the dialog silently.
- Logfile Collector: Collect & Upload no longer also downloads a duplicate diagnostics ZIP alongside the main log archive.

## [App6.3.1-beta3] - 2026-09-10

### Added

- Sequence: New Settings tab on the sequence page, with an option to lock the sequence controls automatically when a sequence starts. Unlocking stays manual.
- Guiding (PINS): Button in the guider graph to clear the guide step history.

### Changed

- Mount: Tracking mode and manual control are locked while the mount is parked, with an unpark button in the hint.

### Fixed

- Mount: Manual slew works right after connecting on PINS mounts that need the slew rate to be sent explicitly (e.g. ZWO AM3/AM5).

## [App6.3.1-beta2] - 2026-09-10

### Changed

- Update Perihelion plugin. Thanks @OryxAstro

## [App6.3.1-beta1] - 2026-09-08

### Added

- Celestia Atlas settings can refresh comet orbital elements from Atlas's rolling live-data release, validate and cache the downloaded catalogue, and reuse the last valid data offline.

## [App6.3.0-beta4] - 2026-09-07

### Added

- Perihelion plugin: comet/asteroid non-sidereal tracking, computed live from real orbital elements. Asteroid orbits are stable enough to ship as a fixed list needing no internet at all; comet elements are fetched from MPC and refreshed automatically (or on demand via Sync Now), then cached to disk so tracking keeps working offline between syncs. Browse tab searches comets and asteroids by brightness; Position & Path shows tonight's altitude, a 10-night motion path with a real angular scale bar and drift readout, and a live framing view centered on the object's real position with the camera's actual field of view overlaid; Track offers Quick Track for immediate manual tracking (optionally re-applying the rate every 15 minutes so a long session stays accurate as the object's true rate drifts) and Add to Sequence to build a full Advanced Sequencer container (unpark, center, track, guide, imaging loop, optional meridian-flip and autofocus triggers). Predicted magnitude is cross-checked against real observer-reported brightness (COBS) where available.

### Fixed

- Perihelion: the framing view's path/"Tonight" overlay rendered in the wrong place because its canvas element defaulted to the browser's 300x150 fallback size instead of filling its container — a CSS quirk specific to `<canvas>`/`<img>`/`<video>` elements, where `position: absolute; inset: 0` alone doesn't stretch them the way it does a normal element. Also fixed a related white-screen-on-pinch-zoom issue on mobile (same root cause).
- Perihelion: the 10-night path chart's start/end date labels could overflow the card at either edge; also added a real angular scale bar and a total/per-night drift readout so the chart carries more than a bare line between two dates.

## [App6.3.0-beta3] - 2026-09-02

### Changed

- Framing assistant: Mosaic grids can now go up to 20x20 fields instead of 5x5

### Fixed

- Instances: A scanned PINS rig no longer switches itself to the address of another rig on the same network

## [App6.3.0-beta2] - 2026-08-31

### Added

- File browser: Files can be saved to the device, lists can be sorted and searched, and several entries can be selected for downloading or deleting at once
- File browser: The plugin is now available in NINA mode as well, not only on PINS
- Sky chart: The time axis now always runs from midday to midday with midnight in the middle, so a whole night is visible at a glance and the "now" marker sits at its real time
- Sky chart: A moon button shows the moon's altitude curve plus its illumination and distance to the target

### Changed

- File browser: Image previews are now rendered on the server with NINA's own stretch settings, so FITS, XISF and raw files open faster and look like they do in NINA - stretch factor, black clipping, unlinked stretch and debayer can be adjusted directly in the preview. In NINA mode this needs Touch'N'Stars plugin 1.4.0.0 or newer; older versions get a notice instead of a broken preview
- File browser: Renaming files works again, and WebP and BMP files are now counted as images by the images-only filter
- Observation planner: Redesigned target cards - name, preview, values and actions no longer overlap or get cut off on narrow screens
- Telescopius: Target lists can now be imported from a Telescopius CSV export, including the position angle as framing rotation, and imported targets can be edited afterwards

### Fixed

- File browser: A spinner is shown while a preview is loading, and files that cannot be rendered show an error message with a download option instead of silently starting a download
- Plugins: The "plugin outdated" notice now names the host the plugin actually runs in, NINA or PINS, instead of always saying NINA

## [App6.3.0-beta1] - 2026-08-30

### Added

- Sequence editor: A deep sky object container can now be loaded into the framing assistant with one tap
- Framing assistant: "set to sequence target" now lets you pick which sequence target to overwrite, or add a new one at a chosen position

### Changed

- Haptics: Every button, switch and navigation entry now gives haptic feedback, switchable under Settings > General
- Guider (Dither): Max dither pixel value increased from 100 to 1000

## [App6.2.0] - 2026-08-27

Summary of all changes since 6.1.2 (released in beta1-beta9, see below for the individual beta releases).

### Added

- Plugin Screen lock: The app's controls can now be locked from the status bar so nothing gets changed by accident - in the dark, with the device in a pocket, or when handing it to someone else. Everything stays visible and keeps updating while locked; unlocking requires a 2 s long press
- Sequence editor: Items can now be saved directly from the editor
- Guiding (PHD2): The ZFilter guide algorithm is now available for the Dec axis
- Guiding: The PHD2 settings modal was replaced by a SubNav tab on the guider page
- Settings: The app settings stored on this device (language, saved instances, layout, plugin settings) can now be exported to a file and restored on another device. Equipment settings kept in the NINA/PINS profile are not included and need a separate backup
- PINS: Voltage Status & Undervoltage notification
- Hardware Compatibility plugin: Look up which hardware works with which driver, and report your own findings to a shared, crowdsourced database
- Guiding (PHD2): The Predictive PEC period length can now be set
- Status bar: Entries can be reordered and hidden under Settings > General, just like the navigation bar
- Mount: The target search under Slew now also finds stars, not just DSOs
- Nightsummary Plugin: is now also supported in NINA
- Sequence: The PHD2 Tools trigger "Interrupt and retry when RMS above" can now be configured in the app — threshold, mode, how long the guiding has to stay calm, the recovery timeout and the maximum number of repetitions
- PINS setup and settings: Configure the rig's system locale, Wi-Fi country, timezone and keyboard layout. The setup assistant reads the current Pi values and places this step before Wi-Fi; the same live settings remain available under General Settings on every client, with searchable lists of the values supported by the Pi
- Setup wizard: The first-run setup and the equipment configuration are now one guided assistant that opens automatically on first start. It covers language, the connection to your rig, and then the equipment: mount, location, telescope, camera, focuser and filter wheel. On PINS it additionally covers the rig's Wi-Fi, its software updates, the maximum slew speed and guiding. Every step writes its values straight to the profile, so nothing is lost if you leave in between
- Setup wizard: The camera step reads the sensor size from the connected camera and offers to write it into the profile if it differs from what is stored there. Cameras that do not report a sensor size - DSLRs typically - get input fields instead. Together with the pixel size, which no driver reports and which therefore always has to be entered by hand, the resulting image scale in arcsec/px is shown directly, so a mistyped value is obvious right away
- Setup wizard: The guiding step converts the dither distance for you. NINA stores it in guide camera pixels while the usual recommendations (10-15 px) are given in pixels of the imaging camera, and the two differ by a factor of 2-5 depending on the guide scope. The step shows both image scales, the resulting offset on sky and what is currently in the profile, and warns if PHD2 itself is working with a different focal length or pixel size
- Setup wizard: On PINS, every device step can install a missing 3rd party INDI driver without leaving the wizard, and the camera step lists natively supported cameras first - an INDI driver is only needed if the camera does not appear there

### Changed

- TPPA: Exposure time, gain and filter now apply to the whole rig instead of to one device - every client connected to the same instance sees the same values
- Settings: The General tab was split into Connection & Location, Interface and System, so related settings are easier to find
- Sequence: The item that is currently running can no longer be edited, disabled, reset, deleted or moved
- Sequence: Loading a sequence now closes the dialog right away and shows a spinner until the sequence is loaded
- Status bar: Entries no longer jump to the front when something needs attention, and Progress, Log and Instance are no longer pinned to the right edge
- Image history: Thumbnails load in batches while scrolling, several at a time, and are kept when you leave the tab
- Sequence: Cameras that only accept a fixed set of gain values (most Canon/Nikon DSLRs) now offer those values as a list instead of a free number field, in every exposure and flat item
- Setup: The initial setup is no longer mandatory and can be cancelled at any point. Previously every screen redirected back to the setup page until an instance had been configured; now the app stays usable and the connection can be added later under Settings. The wizard can be reopened at any time from Settings, and on PINS also from the PINS page
- 3rd party INDI drivers (PINS): Camera drivers can now be installed as well. The driver registry has always accepted the camera type, only the install dialog rejected it
- Guiding: The dither distance can now be set in steps of 0.5 pixels instead of whole pixels, because converting from imaging pixels rarely lands on a round number
- Pinsdaemon: Rework of Wifi handling

### Fixed

- Sequence editor: The save, clear and manage-sequences buttons no longer appear when connected to NINA - they only work with PINS
- Guiding: Manual VNC guide cameras now correctly set the PHD2Camera profile value
- Atlas: Camera rotation now matches NINA
- Equipment: INDI devices that only get power after the driver started (e.g. a rotator on a power box port) were listed as OFFLINE and could not be connected. The driver is now reloaded automatically instead of requiring a manual reselect in the INDI setup dialog
- Equipment: A device selection now goes straight into the profile instead of being reset by the next device list refresh, so "No device" can finally be selected
- Guiding (PHD2): On narrow screens the guiding status covered the star image and the star profile. The status is now shown at the bottom left, and both tiles adapt their size to the available width instead of being cut off
- Status bar: Panels opened from the status bar covered the lower edge of the page including its rounded corners
- Mount: With drivers that keep reporting "slewing" after a park has finished (e.g. ZWO AM5N), the mount status stayed on a red "Slewing" with an endlessly turning spinner instead of "Parked", and the slew button stayed a red stop button. A parked mount is now never shown as slewing. During a real slew the status stays green with the spinner instead of turning yellow
- Image history: Filtering (e.g. to lights only) took very long on large sessions - all images were downloaded regardless of the filter, oldest first. Only the filtered images are fetched now, starting with the ones on screen
- Webcam: Layout and settings dialog on iOS, and snapshots that stayed "Disconnected" in the app
- Livestack: The zoom and image controls could be hidden behind the status bar at the bottom of the screen
- 3rd party INDI drivers (PINS): When a search returned no packages, the driver selection and the "Edit config" button disappeared along with the results, so there was no way back without reloading. Both now stay in place and the selection is simply disabled
- Dialogs: On narrow screens content that did not fit the dialog was centred, so its left edge was cut off and could not be reached by scrolling either - in the settings dialog headings and input labels appeared clipped ("onnection Settings"). Dialog content now shrinks to the dialog width, and content that genuinely cannot shrink starts at the left edge and stays scrollable
- Celestia Atlas: Fix star constellation - Western skycultures

## [App6.1.4-beta9] - 2026-08-26

### Added

- Plugin Screen lock: The app's controls can now be locked from the status bar so nothing gets changed by accident - in the dark, with the device in a pocket, or when handing it to someone else. Everything stays visible and keeps updating while locked; unlocking requires a 2 s long press
- Framing: The camera rotation from every plate solve is shown in the Framing Assistant and on the rotator page
- Atlas: A second field-of-view frame shows the solved camera rotation next to the target frame

### Fixed

- Framing: The sky chart labels are now translated instead of always English

### Fixed

- Sequence editor: The save, clear and manage-sequences buttons no longer appear when connected to NINA - they only work with PINS

## [App6.1.4-beta8] - 2026-08-24

### Added

- Sequence editor: Items can now be saved directly from the editor
- Guiding (PHD2): The ZFilter guide algorithm is now available for the Dec axis
- Guiding: The PHD2 settings modal was replaced by a SubNav tab on the guider page

### Fixed

- Guiding: Manual VNC guide cameras now correctly set the PHD2Camera profile value
- Atlas: Camera rotation now matches NINA

## [App6.1.4-beta7] - 2026-08-19

### Added

- Settings: The app settings stored on this device (language, saved instances, layout, plugin settings) can now be exported to a file and restored on another device. Equipment settings kept in the NINA/PINS profile are not included and need a separate backup

### Changed

- TPPA: Exposure time, gain and filter now apply to the whole rig instead of to one device - every client connected to the same instance sees the same values
- Settings: The General tab was split into Connection & Location, Interface and System, so related settings are easier to find

## [App6.1.4-beta6] - 2026-08-19

### Added

- PINS: Voltage Status & Undervoltage notification

## [App6.1.4-beta5] - 2026-08-18

### Added

- Hardware Compatibility plugin: Look up which hardware works with which driver, and report your own findings to a shared, crowdsourced database

### Fixed

- Equipment: INDI devices that only get power after the driver started (e.g. a rotator on a power box port) were listed as OFFLINE and could not be connected. The driver is now reloaded automatically instead of requiring a manual reselect in the INDI setup dialog
- Equipment: A device selection now goes straight into the profile instead of being reset by the next device list refresh, so "No device" can finally be selected

## [App6.1.4-beta4] - 2026-08-16

### Added

- Guiding (PHD2): The Predictive PEC period length can now be set
- Status bar: Entries can be reordered and hidden under Settings > General, just like the navigation bar
- Mount: The target search under Slew now also finds stars, not just DSOs
- Nightsummary Plugin: is now also supported in NINA

### Changed

- Sequence: The item that is currently running can no longer be edited, disabled, reset, deleted or moved
- Sequence: Loading a sequence now closes the dialog right away and shows a spinner until the sequence is loaded
- Status bar: Entries no longer jump to the front when something needs attention, and Progress, Log and Instance are no longer pinned to the right edge

### Fixed

- Guiding (PHD2): On narrow screens the guiding status covered the star image and the star profile. The status is now shown at the bottom left, and both tiles adapt their size to the available width instead of being cut off
- Status bar: Panels opened from the status bar covered the lower edge of the page including its rounded corners
- Mount: With drivers that keep reporting "slewing" after a park has finished (e.g. ZWO AM5N), the mount status stayed on a red "Slewing" with an endlessly turning spinner instead of "Parked", and the slew button stayed a red stop button. A parked mount is now never shown as slewing. During a real slew the status stays green with the spinner instead of turning yellow

## [App6.1.4-beta3] - 2026-08-15

### Changed

- Image history: Thumbnails load in batches while scrolling, several at a time, and are kept when you leave the tab

### Fixed

- Image history: Filtering (e.g. to lights only) took very long on large sessions - all images were downloaded regardless of the filter, oldest first. Only the filtered images are fetched now, starting with the ones on screen

## [App6.1.4-beta2] - 2026-08-11

### Added

- Sequence: The PHD2 Tools trigger "Interrupt and retry when RMS above" can now be configured in the app — threshold, mode, how long the guiding has to stay calm, the recovery timeout and the maximum number of repetitions
- PINS setup and settings: Configure the rig's system locale, Wi-Fi country, timezone and keyboard layout. The setup assistant reads the current Pi values and places this step before Wi-Fi; the same live settings remain available under General Settings on every client, with searchable lists of the values supported by the Pi

### Changed

- Sequence: Cameras that only accept a fixed set of gain values (most Canon/Nikon DSLRs) now offer those values as a list instead of a free number field, in every exposure and flat item

### Fixed

- Webcam: Layout and settings dialog on iOS, and snapshots that stayed "Disconnected" in the app
- Livestack: The zoom and image controls could be hidden behind the status bar at the bottom of the screen

## [App6.1.4-beta1] - 2026-08-08

### Added

- Setup wizard: The first-run setup and the equipment configuration are now one guided assistant that opens automatically on first start. It covers language, the connection to your rig, and then the equipment: mount, location, telescope, camera, focuser and filter wheel. On PINS it additionally covers the rig's Wi-Fi, its software updates, the maximum slew speed and guiding. Every step writes its values straight to the profile, so nothing is lost if you leave in between
- Setup wizard: The camera step reads the sensor size from the connected camera and offers to write it into the profile if it differs from what is stored there. Cameras that do not report a sensor size - DSLRs typically - get input fields instead. Together with the pixel size, which no driver reports and which therefore always has to be entered by hand, the resulting image scale in arcsec/px is shown directly, so a mistyped value is obvious right away
- Setup wizard: The guiding step converts the dither distance for you. NINA stores it in guide camera pixels while the usual recommendations (10-15 px) are given in pixels of the imaging camera, and the two differ by a factor of 2-5 depending on the guide scope. The step shows both image scales, the resulting offset on sky and what is currently in the profile, and warns if PHD2 itself is working with a different focal length or pixel size
- Setup wizard: On PINS, every device step can install a missing 3rd party INDI driver without leaving the wizard, and the camera step lists natively supported cameras first - an INDI driver is only needed if the camera does not appear there

### Changed

- Setup: The initial setup is no longer mandatory and can be cancelled at any point. Previously every screen redirected back to the setup page until an instance had been configured; now the app stays usable and the connection can be added later under Settings. The wizard can be reopened at any time from Settings, and on PINS also from the PINS page
- 3rd party INDI drivers (PINS): Camera drivers can now be installed as well. The driver registry has always accepted the camera type, only the install dialog rejected it
- Guiding: The dither distance can now be set in steps of 0.5 pixels instead of whole pixels, because converting from imaging pixels rarely lands on a round number
- Pinsdaemon: Rework of Wifi handling

### Fixed

- 3rd party INDI drivers (PINS): When a search returned no packages, the driver selection and the "Edit config" button disappeared along with the results, so there was no way back without reloading. Both now stay in place and the selection is simply disabled
- Dialogs: On narrow screens content that did not fit the dialog was centred, so its left edge was cut off and could not be reached by scrolling either - in the settings dialog headings and input labels appeared clipped ("onnection Settings"). Dialog content now shrinks to the dialog width, and content that genuinely cannot shrink starts at the left edge and stays scrollable
- Celestia Atlas: Fix star constellation - Western skycultures

## [App6.1.2] - 2026-07-31

Summary of all changes since 6.0.0 (released in beta1-beta2, see below for the individual beta releases).

### Added

- Language: Catalan (ca-ES) is now available as a full app language - all 4332 texts are translated, including plugins and settings. Many thanks to @albcn for the complete translation
- Livestack (PINS): New "RGB combination" section in the livestack settings that combines three mono stacks (e.g. LRGB or SHO) of a target into a colour image, with the filter-to-channel mapping pre-filled and editable. The result appears as the "RGB" filter next to the individual channels and can be removed again. On Windows this is unchanged and still done through the plugin's own wizard, so the section only appears on PINS
- Flat Assistant: Optional target name for flats - the name can be entered directly or taken from the favorites and is then used when saving the flats. Requires TNS plugin 1.2.8.0 or newer (always available on PINS)
- Filter Offset Calculator: Warning when fewer than 3 iterations are configured - with fewer runs a failed or inaccurate AutoFocus cannot be detected and is averaged into the offset
- Filter Offset Calculator: Stopping now asks for confirmation, since all measurements taken so far are discarded and the profile is restored

### Changed

- Celestia Atlas: The photographic survey is now drawn as curved WebGL tile meshes at display resolution instead of a viewport-sized raster, and every region keeps its best already-loaded tile visible until the sharper one arrives
- Celestia Atlas: Landscapes (default and custom) are rendered on the same GPU mesh and now correctly hide celestial objects behind them instead of letting them shine through

### Fixed

- Celestia Atlas: The sky stays sharp during clicks, drags, pinches and periodic mount/view updates - no more recurring clear-to-blurry flicker, and no more isolated sharp tiles in an otherwise blurry viewport
- Celestia Atlas: The sky view now recovers on its own when the graphics context is lost (e.g. after the app has been in the background for a long time) instead of staying black
- Instance discovery: Searching for NINA instances scanned all mDNS service types at the same time, and because the native plugin only supports one search at a time, the searches cancelled each other - instances were found only sporadically or not at all. The service types are now scanned one after another, results from all of them are collected, and already-found instances stay visible while the search is still running
- Filter Offset Calculator: The offset preview now shows all filters of the profile, stated relative to the selected AutoFocus filter (which is 0). Filters that were not measured in this run keep their previous spacing, and only differences of the old offsets are used - a profile that an older build left holding absolute focuser positions no longer produces offsets in the thousands
- Filter Offset Calculator: A failed apply is now reported with an error message instead of silently doing nothing
- Settings: Values of -1 were shown as an inherited default in every numeric profile setting. This is now limited to the settings that actually use -1 as a placeholder (plate-solve gain falls back to the camera, a filter's autofocus exposure time to the focuser). Everywhere else -1 is again an ordinary value and is no longer silently replaced, and a value being edited is no longer overwritten while typing

## [App6.1.0-beta1] - 2026-07-30

### Added

- Livestack (PINS): New "RGB combination" section in the livestack settings that combines three mono stacks (e.g. LRGB or SHO) of a target into a colour image, with the filter-to-channel mapping pre-filled and editable. The result appears as the "RGB" filter next to the individual channels and can be removed again. On Windows this is unchanged and still done through the plugin's own wizard, so the section only appears on PINS

## [App6.0.0] - 2026-07-30

### Breaking Changes

- Sky view: The Stellarium Web sky view has been replaced by the new Celestia Atlas renderer. The old sky view is removed - Celestia Atlas is now the only sky renderer in the app
- NINA plugin update required: Please update the Touch-N-Stars plugin in NINA to the matching version before using this release. On Android and iOS the Atlas catalogue and survey data are loaded from the NINA plugin, so with an older plugin the sky view stays empty or does not open at all
- Settings: Saved sky-view settings are migrated automatically on first start. The migration is one-way - returning to 5.x after starting 6.0.0 will not restore the old Stellarium settings
- Landscapes: Generated plugin landscapes now use an update-safe persistent data route instead of the replaceable application asset directory and are moved there automatically. Stellarium landscape files remain supported through the landscape creator plugin

### Added

- Celestia Atlas: Complete offline M1-M110 coverage, a dedicated Messier catalogue filter, and designation-plus-common-name labels such as "M81 - Bode's Galaxy"
- Celestia Atlas: Independent persisted limiting-magnitude controls for stars, galaxies and other deep-sky objects; lower values keep only brighter objects and Auto preserves adaptive field-of-view filtering
- Celestia Atlas: Search and render 8,658 supplemental Abell/ACO, Barnard, LBN, LDN, RCW, Sharpless 2 and vdB objects, 86 SIMBAD A66 planetary nebulae and 8,780 HYG stars from package-local data without requiring a network
- Celestia Atlas: Selected catalogue targets now expose aliases and the complete favorite, Framing Assistant, sequence-target, slew/center/rotate and mount-sync workflow through the existing Touch-N-Stars action panel
- Celestia Atlas: Persist independent marker filters for 17 deep-sky object types and nine offline catalogue sources, including separate Abell/ACO galaxy cluster and Abell planetary-nebula controls

### Changed

- Celestia Atlas: Defer engine/catalogue loading until first open, retain one paused warm viewer after that, split the compact OpenNGC, supplemental DSO, Abell planetary-nebula, HYG and curated bright-sky payloads into first-open chunks, and reduce mobile panorama, search, FOV sampling and lifecycle work
- Celestia Atlas: Make the shared selected-target panel safe-area aware and independently scrollable on short mobile landscape screens; its favorite dialog now renders at the application root instead of inside the sky overlay
- Logfile collector plugin: Description is now mandatory

### Fixed

- Celestia Atlas: Render the complete photographic survey viewport at
  display-aware resolution and load visible HiPS tiles with higher parallelism,
  eliminating the isolated sharp-tile appearance on web, Android and iOS
- Celestia Atlas: Keep photographic survey imagery sharp during clicks, drags,
  pinches and periodic mount/view updates. Completed high-resolution frames are
  retained until the next reprojection is ready, eliminating the recurring
  clear-to-blurry flicker on web, Android and iOS
- Celestia Atlas: Correct J2000/ICRS-to-horizontal geometry with precession, nutation and observed sidereal orientation, keeping landscapes, the Milky Way horizon mask, grids and horizontal navigation on one cached frame
- Celestia Atlas: Keep camera and mosaic position angles anchored to projected celestial north while the embedded view follows the local horizon
- Celestia Atlas: Route view-center slew, center, rotate, sequence and favorite actions through the proven J2000 command boundary; invalid or untagged view coordinates now disable the actions instead of reusing stale values
- Celestia Atlas: Convert ICRS catalogue selections to the J2000 frame required by NINA framing and mount commands, while retaining source-frame provenance and rejecting untagged coordinates
- Celestia Atlas: Correct the mirrored Galactic-longitude mapping so the Milky Way crosses the local horizon in the expected north-to-south direction
- Celestia Atlas: Keep the embedded view explicitly horizon-aligned even when both coordinate-grid overlays are hidden, so landscapes stay level and horizontal drags follow azimuth instead of appearing to rotate the sky
- Celestia Atlas: The selected-target framing action now opens the actual Framing Assistant and retains J2000 epoch plus ICRS/J2000 source-frame provenance instead of sending the user to the mount slew tab

## [App5.3.0-beta1] - 2026-07-28

### Changed

- Multi-instance: Switching instances - and editing the IP/port of the active instance - now restarts the app instead of resetting parts of it in place. You stay on the page you were on. Note that a running TPPA alignment or manual mount control session is no longer carried over to the new instance

### Fixed

- Multi-instance: Data from the previously selected instance could be left over after switching (framing target, mount, flat assistant, histogram and most plugin views were never cleared)
- Multi-instance: WebSocket and SignalR connections sometimes failed to re-establish after switching instances
- UI: Short white flash while the app loads (on start and when switching instances) - the dark background now applies from the very first frame

## [App5.2.0] - 2026-07-26

Summary of all changes since 5.1.0 (released in beta1-beta4, see below for the individual beta releases).

### Added

- Safety: Destructive actions now ask for confirmation before running - parking the mount and clearing the whole sequence
- Haptics: Light/medium haptic feedback on native (Android/iOS) platforms when triggering key actions such as capture, slew, park and stop
- Guiding: PHD2 live image can now be zoomed and panned (pinch, mouse wheel, double-tap) like the camera image, with lock position, guiding cross and secondary star overlays tracking correctly, plus a reset-zoom button
- Equipment (PINS): Connect button now doubles as a cancel button while a connection attempt is in progress
- TPPA (PINS): When the alignment view is opened (or after switching instances), the running state is now loaded from the backend, so an alignment already in progress is reflected correctly instead of relying on a possibly stale saved state

### Changed

- Design: App-wide visual refresh onto a single design system - one consistent set of button styles, surfaces and colors with a single cyan accent, and green/yellow/red now always carry the same meaning across the app (running / attention / problem or stopped). Buttons, inputs and other touch targets are now at least 48px for easier tapping in the field
- Navigation: Each nav item now shows a permanent label under its icon (previously the label only appeared while touching), and the landscape sidebar is narrower so it no longer wastes empty space next to the icons
- Status bar: Redesigned, taller status bar that shows camera, mount, guider, filter, weather and progress state - and their key values - at a glance without having to tap a chip first
- Layout: Pages now sit inside a fixed, rounded frame with corner accents while content scrolls beneath it, replacing leftover full-page backgrounds and stray top padding from the old layout
- Info panels: Stat tiles simplified to semantic states, with a more compact two-column view on smaller pages
- Camera: Live/captured image view is now contained within the rounded frame instead of overflowing it
- Camera: Cooler status revised
- Sequence Creator: Toolbar buttons (undo/redo, save, library, clear, send to NINA) restyled to match the app-wide design system

### Fixed

- Dialog: Minimized dialogs are now a small, draggable chip anchored above the status bar instead of a fixed 300px box that permanently covered the bottom-right corner
- Sequence: Sequence control buttons no longer get covered when a status bar panel (progress, camera/mount/filter info, guider graph) is opened - they now shift up above it automatically
- Sequence Creator: Camera offset field was limited to -100..100, now allows the full 0-10000 range
- Sequence Creator: Cool Camera action sent -10°C to NINA instead of the configured target temperature when it was set to 0°C
- Sequence Creator: Actions added to a sequence before a template's min/max/step was changed no longer keep showing stale bounds - they now pick up the current limits
- Sequence Creator: "Wait if Sun/Moon Altitude" always showed 0.0° and never showed the expected time - now shows the actual current altitude and expected time
- Sequence Creator: "Moon Altitude" condition was missing the current altitude display that its Sun Altitude counterpart already had
- Multi-instance: A running snapshot loop no longer keeps capturing against the new instance after switching (or against the same instance after a brief connection loss) - it is now stopped as part of the connection teardown
- Multi-instance: The guider graph and sequence editor no longer freeze after a connection is lost and comes back (WiFi blip, background/resume, or switching instances) while those views are open - they now resume on their own
- Multi-instance: The last captured image is no longer left over from the previous instance when switching, and TPPA's saved filter/gain/exposure settings are now kept per instance instead of leaking between them
- PINS: Fixed plugin layout

## [App5.2.0-beta4] - 2026-07-23

### Fixed

- Dialog: Minimized dialogs are now a small, draggable chip anchored above the status bar instead of a fixed 300px box that permanently covered the bottom-right corner

## [App5.2.0-beta3] - 2026-07-21

### Added

- Equipment (PINS): Connect button now doubles as a cancel button while a connection attempt is in progress
- Guiding: PHD2 live image can now be zoomed and panned (pinch, mouse wheel, double-tap) like the camera image, with lock position, guiding cross and secondary star overlays tracking correctly, plus a reset-zoom button
- Celestia Atlas: Generated plugin landscapes now use an update-safe persistent data route instead of the replaceable application asset directory

### Changed

- Camera Cooler Status Revised
- Sequence Creator: Toolbar buttons (undo/redo, save, library, clear, send to NINA) restyled to match the app-wide design system

### Fixed

- Sequence: Sequence control buttons no longer get covered when a status bar panel (progress, camera/mount/filter info, guider graph) is opened - they now shift up above it automatically

- Sequence Creator: Camera offset field was limited to -100..100, now allows the full 0-10000 range
- Sequence Creator: Cool Camera action sent -10°C to NINA instead of the configured target temperature when it was set to 0°C
- Sequence Creator: Actions added to a sequence before a template's min/max/step was changed no longer keep showing stale bounds - they now pick up the current limits
- Sequence Creator: "Wait if Sun/Moon Altitude" always showed 0.0° and never showed the expected time - now shows the actual current altitude and expected time
- Sequence Creator: "Moon Altitude" condition was missing the current altitude display that its Sun Altitude counterpart already had

## [App5.2.0-beta2] - 2026-07-19

### Changed

- Design: App-wide visual refresh onto a single design system - one consistent set of button styles, surfaces and colors with a single cyan accent, and green/yellow/red now always carry the same meaning across the app (running / attention / problem or stopped). Buttons, inputs and other touch targets are now at least 48px for easier tapping in the field
- Navigation: Each nav item now shows a permanent label under its icon (previously the label only appeared while touching), and the landscape sidebar is narrower so it no longer wastes empty space next to the icons
- Status bar: Redesigned, taller status bar that shows camera, mount, guider, filter, weather and progress state - and their key values - at a glance without having to tap a chip first
- Layout: Pages now sit inside a fixed, rounded frame with corner accents while content scrolls beneath it, replacing leftover full-page backgrounds and stray top padding from the old layout
- Info panels: Stat tiles simplified to semantic states, with a more compact two-column view on smaller pages
- Camera: Live/captured image view is now contained within the rounded frame instead of overflowing it
- Fixed: PINS plugin layout

### Added

- Safety: Destructive actions now ask for confirmation before running - parking the mount and clearing the whole sequence
- Haptics: Light/medium haptic feedback on native (Android/iOS) platforms when triggering key actions such as capture, slew, park and stop

## [App5.2.0-beta1] - 2026-07-16

### Added

- TPPA (PINS): When the alignment view is opened (or after switching instances), the running state is now loaded from the backend, so an alignment already in progress is reflected correctly instead of relying on a possibly stale saved state

### Fixed

- Multi-instance: A running snapshot loop no longer keeps capturing against the new instance after switching (or against the same instance after a brief connection loss) - it is now stopped as part of the connection teardown
- Multi-instance: The guider graph and sequence editor no longer freeze after a connection is lost and comes back (WiFi blip, background/resume, or switching instances) while those views are open - they now resume on their own
- Multi-instance: The last captured image is no longer left over from the previous instance when switching, and TPPA's saved filter/gain/exposure settings are now kept per instance instead of leaking between them

## [App5.1.0] - 2026-07-13

### Added

- Settings: New "Local Network Binding" option (Android) to keep the app connected via Wi-Fi when the NINA instance runs on a local network without internet (e.g. PINS hotspot), while the rest of the phone keeps using mobile data

### Changed

- Build: Pin TypeScript 6.0.3 because the current `vue-tsc` wrapper cannot load
  the TypeScript 7 compiler export; lint, typecheck and production build pass

### Fixed

- Stellarium: Fixed the sky view flickering and mouse-wheel zoom appearing broken in Chrome by removing the frame rate cap while Stellarium is visible
- Sequence: Three Point Polar Alignment item now shows the actually selected filter instead of always appearing empty
- Guider: PHD2 exposure field no longer shows NaN when the initial exposure request fails

## [App5.0.0-beta12] - 2026-07-07

### Fixed

- Stellarium: Fixed the sky view suddenly zooming and then freezing (no more pan/zoom) after a few touch gestures on iPadOS - the browser could claim the gesture and cancel the touch without the engine ever seeing it end, leaving a phantom finger "held down"

## [App5.0.0-beta9 and 10] - 2026-07-03

### Added

- TPPA: Filter can now be selected in the alignment settings and is passed to the start-alignment request (leave on "Default" to use NINA's defaults)
- Mount: Telescope settle time setting in the mount settings panel
- PINS: WiFi card now shows the current connection (SSID, IP address, interface, band) with signal strength and a short history graph - thanks to acocalypso

### Changed

- Background handling: Guider stats/graph, dark library build progress, the sequence editor, PINS device list, PINS AllSky, system metrics, INDI Control Panel, log collector and framing polling now all pause while the app is in the background (via a new shared polling composable) instead of continuing to poll, and resume only if they were actually active before pausing

### Fixed

- PINS: WiFi connect/disconnect buttons now reflect the actual connection state - no longer offer to "connect" to a network you're already connected to, and disconnect is styled distinctly while connected
- PINS: Fixed a re-probe race that could double-check or miss PINS availability, plus poller start/stop races and an unsafe framing data access
- Camera: Fixed "Center Here" always treating the connected camera as a DSLR, which broke the sensor-size fallback for cameras that do report a native sensor size
- Guider: PHD2 calibration data button is no longer shown outside PINS mode

## [App5.0.0-beta8] - 2026-07-01

### Changed

- Connection: All WebSocket connections (event channel, mount control, TPPA) now share a single reconnect engine with exponential backoff instead of a fixed 2-second retry, so a backend that is temporarily unreachable is no longer hammered every 2 seconds while still recovering promptly once it returns
- Connection: Reworked the reconnect screen to be calmer and more useful - a brief background/foreground blip now only shows a neutral spinner, escalating to a friendlier message with "Retry now" and "Settings" actions (technical connection details tucked behind an optional "Show details") only if it's still not reachable after a few seconds; the "this may indicate a problem" warning now only appears after 15s instead of 10s, since reconnecting after being backgrounded can normally take up to ~12s on its own

### Fixed

- Connection: Event subscriptions (new images, live stacking updates) are now re-established after every reconnect - previously a reconnect handled internally could silently stop delivering these events until the app was restarted
- Connection: Detect and recover "zombie" connections where the socket looks open but no longer receives anything (e.g. after switching between WiFi and mobile data while the app stays in the foreground)
- Connection: The mount control connection no longer keeps retrying every 2 seconds while the backend is unreachable, and now recovers on its own once it comes back without needing to leave and re-open the page
- Connection: The TPPA alignment connection now reconnects through a single path (a duplicate retry loop was removed) and its pending reconnect can now be properly cancelled
- Connection: Overlapping WebSocket reconnect attempts no longer cancel each other out every ~2 seconds, so reconnecting after resume is noticeably faster
- Connection: The reconnect screen now shows immediately when returning from background instead of briefly showing stale data before the connection-error banner appears a few seconds later, but only after a brief grace period so a near-instant reconnect no longer flashes the overlay at all
- Connection: A short-timeout WebSocket connect attempt could silently claim the shared reconnect slot and cap every subsequent attempt at its shorter timeout; reconnect timeouts are now consistent everywhere
- Connection: Disconnecting no longer leaves a stale pending connection reference behind that could cause the next reconnect attempt to wait on an already-dying connection
- Connection: The four SignalR services (PINS notifications, progress, dialogs, message boxes) no longer run two competing reconnect mechanisms at once

## [App5.0.0-beta7] - 2026-07-01

### Fixed

- Connection: App no longer gets stuck showing "trying to reconnect" indefinitely after returning from a locked screen if an earlier resume attempt was still in progress - the pending reconnect is now retried instead of silently dropped
- Connection: Fixed a race between overlapping WebSocket reconnect attempts that could permanently freeze the backend status polling after resuming from background, requiring an app restart to recover

## [App5.0.0-beta6] - 2026-07-01

### Added

- Settings: New $$FWHM$$ and $$ECCENTRICITY$$ tokens for the image file pattern

### Fixed

- Diagnostics: Mobile diagnostic ZIP downloads now work on mobile devices
- Connection: Mount and TPPA WebSockets no longer keep delivering events from a stale socket after a reconnect; polling loops now skip a tick instead of overlapping when a request is still in flight

## [App5.0.0-beta5] - 2026-06-29

### Added

- Sequence: PHD2 calibration slew item – slew to a guider calibration position (HA offset, Dec, pointing side, optional DEC backlash clearing)
- Guider: Prompt to reconnect the guider after toggling PHD2 auto restore calibration, since the setting only takes effect after a reconnect
- TPPA: Alignment warnings for huge/large polar alignment errors, declination spread between measurements, and correction fields close to East/West
- Stellarium: Loading spinner while the engine initializes

### Changed

- Stellarium: Skip rendering while the view is hidden or the app is in the background instead of letting the WebGL engine render continuously, significantly reducing battery drain and device heat; the view stays loaded and resumes instantly

### Fixed

- Narrowband Filter: Correct aperture and focal length limitation in the filter calculator
- Framing: Compute visible stars once on load instead of reactively

## [App5.0.0-beta4] - 2026-06-17

### Added

- Plugin: INDI Control Panel – inspect and control every property of the INDI drivers currently loaded on the server
- Equipment: HTTP connection mode for INDI mounts (in addition to Serial and Network/TCP)
- PINS: INDI registry edit config flow – edit Name, Label and Type of installed INDI 3rd-party registry entries via a mobile-friendly modal, patching only changed fields and preserving unsaved edits across refresh - thanks to acocalypso

## [App5.0.0-beta2] - 2026-06-11

### Added

- Settings: Clear Horizon File Path via a dedicated button
- Sequence: Ground Station plugin support – add and edit notification items (Telegram, Discord, Slack, Pushover, ntfy, IFTTT, Email, MQTT, HTTP request, UDP) and failure triggers with dedicated editors
- Equipment: INDI camera selection

## [App5.0.0-beta1] - 2026-06-11

### Added

- Sequence: Add picker now groups types into collapsible categories with item count, and the search also matches category names

## [App5.0.0] - 2026-05-20

### Added

- Sequence: Set multi targets
- GPS Sync option
- Time Snyc option
- Sequence Monitor: Global image filter by target, astronomy filter, observation night and image type – applies to image grid, graph and exposure time summary
- Total Exposure Time: Filter by filter name or show all filters
- Camera Page: Image rotation button (0°/90°/180°/270°) – rotation is saved per instance, enabling correct orientation for dual-camera setups
- PINS Plugin: Option to disconnect wifi and start hotspot
- PINS: TPPA set exposuretime and gain
- PINS: switch between two instances
- PINS: Log level selector in debug settings (requires PINS plugin support)
- Log Modal: Multi-select level filter (ALL, DEBUG, INFO, WARNING, ERROR)
- Plugin: PINS AllSky frontend for Pi HQ camera capture, timelapse, keogram, and startrails control with the companion backend plugin - thanks to sharon92
- StatusBar: Instance switcher button showing active instance name and WebSocket status – tap to open a modal listing all online instances for quick switching
- Navbar: Customizable navigation bar – reorder icons via drag & drop and hide individual items; at least one page besides Settings must remain visible; collapsible settings section with faded item preview when collapsed
- Navbar: Plugin nav items included in customization, respecting enabled state and PINS availability
- Navbar: App redirects to first visible page on startup if the default page (Equipment) is hidden
- Image Viewer: Optional centered crosshair overlay toggle for the shared camera and livestack viewer - thanks to sharon92
- PINS Flat Assistant: Add Multi Mode – configure and start flats for multiple filters simultaneously, with per-filter settings (gain, offset, binning, exposure, histogram) initialised from and saved back to the NINA profile (FlatWizardFilterSettings)
- Framing: Add Mosaik-Mode
- Framing Assistant: Now has its own dedicated page
- Settings: PINS set Horizon File Path
- Flat Assistant: Add dark flat count and post-flat dark workflow for supported flat modes - thanks to sharon92
- PINS: Show time mismatch warning modal on startup when device time differs from client time by more than 1 minute – allows syncing device time to client or suppressing the warning permanently (re-enable via system time card)
- Observation Planner: Persist filter, sort and performance settings across navigation and reloads
- Observation Planner: Cache target preview images across navigation so returning to the view skips redundant DSS/targetpic requests
- Image Viewer: Touch loupe for 1:1 pixel inspection – toggle in the image toolbar, drag with one finger to float a preview above the finger; adjustable zoom factor (1×/2×/4×), preview teleported to body so it floats above all overlays, Panzoom is paused while active and restored on disable
- Filebrowser Plugin: View, delete or rename your images
- Equipment: INDI driver selection for dome and safety monitor
- Flatassistant: Stop tracking after slew to zenith
- Plugin: Add filebrowser
- Stellarium: Add Camera FOV
- Plugin: PHD2 Log Viewer – visualize PHD2 guiding sessions with guide graph, RMS statistics, FFT periodic error analysis and calibration data - thanks to Florin Dumitrescu
- PINS PHD2: Dark Library assistant (build/load/unload/delete) with DARKS indicator in guider stats
- PINS PHD2: Guide Rate setting in guider settings – shows current sidereal rate multiplier and allows changing it; read-only display when mount does not support changing the guide rate

### Changed

- Plate Solve: Use the NINA-style toolbar icon in the shared image viewer
- PINS AllSky: Add AllSky auto-exposure tuning controls, timelapse overlay toggles for timestamp and exposure/gain, and show the active session label plus actual auto exposure/gain/mean values in live preview
- Stellarium: sequence buttons are now always visible

### Fixed

- i18n: Correct Spanish translations (close, scanning, save, message_tns_version, downgradeDescription) Thanks @Antonio
- Total Exposuer time: filter total exposure time by LIGHT image type
- Stellarium time fix
- PINS: Manual Rotator dialog button
- PINS AllSky: Live preview now shows the active session label instead of only the generated session ID
- PINS AllSky: Show in-flight state for capture and cleanup actions, and use attachment downloads with session-based filenames for timelapse, keogram, and startrails
- Fix crash when NINA plugin version is not yet loaded (checkVersionNewerOrEqual)
- Fix app not reconnecting after backend restart: removed blocking `await` on SignalR connect in polling loop, added socket-ID guard to prevent stale WebSocket events from corrupting connection state, and fixed async race condition in `disconnect()` across all SignalR services
- Debug console: fix SignalR "WebSocket is not in the OPEN state" error caused by WebSocket proxy losing static constants (`OPEN`, `CONNECTING`, etc.)
- Filter Calculator Plugin: Fix Input field
- Image spinner deadlock and extend image size options

## [App4.7.0] - 2026-03-17

### Added

- NumberInputPicker: Add step up/down buttons to increment and decrement values
- Sequence Creator: Named sequence library – save, load and delete sequences with custom names
- Sequence Creator: Set any saved sequence as default directly from the library
- Sequence Creator: Saved sequences appear as a selectable group in the Load Sequence dropdown
- Navigation: Show translated icon labels as overlay on touch or hover
- Modal position persistence in settings store
- Orientation-aware position storage (landscape/portrait)
- Responsive modal design for small screens
- File Pattern Builder: Add free text input to customize file naming patterns with custom text segments
- Plate Solve: Show calculated focal length based on pixel scale and camera sensor size
- Image Viewer: Double-tap to toggle between 100% zoom (centered on tap point) and fit view
- Add settings for Focal Ratio and Telescopname
- Settings: Add dedicated Image tab (image processing settings and file pattern builder)
- Settings: Add dedicated Meridian Flip tab
- Settings: SubNav scrolls horizontally with fade and arrow indicators when tabs overflow
- Settings: Add image file type selector (TIFF, FITS, XISF)

### Changed

- Settings: Moved image and meridian flip settings out of General tab into own tabs
- Focuser: Replace focuser input with position display in quick access modal
- Profile: Disable profile selection when any device is connected
- Sequence Creator: Replaced "Save as Default" toolbar button with library-based default management
- Sequence Creator: Removed "Load Basic Sequence" toolbar button

### Fixed

- Histogram: Show real 16-bit statistics (Mean, Median, Min, Max, StDev) from NINA image-history API
- Histogram: Compute histogram bars using inverse NINA auto-stretch (MTF) to align with 16-bit ADU axis
- Histogram: Reload statistics from API each time the histogram panel is opened
- Histogram: X-axis shows real ADU range (Min–Max) when statistics are available
- Histogram: Mean (yellow) and Median (cyan) marker lines aligned with histogram bars
- Histogram: Gamma slider hidden by default, accessible via toggle button
- Dialog: Filter out NINA NotificationHostWindow (NINA V3.3) to prevent empty dialog popup when not connected
- Pins plugin: support WIFI connection
- Pins Plugin: Band selection 2.4 Ghz / 5 Ghz
- Pins Plugin: Autoconnect to wifi after reboot
- Setup: Restart setup after GPS permission has been granted
- Flatwizzard: max brightness
- Flat Assistant: Add Multi Mode – configure and start flats for multiple filters simultaneously, with per-filter settings (gain, offset, binning, exposure, histogram) initialised from and saved back to the NINA profile (FlatWizardFilterSettings)

## [App4.6.0] - 2026-02-14

### Added

- Navigation: Scroll indicators with fade effect and arrow hint when more icons are available
- Camera: Separate Readout Mode settings for Image and Snap (API >= 2.2.14.3) - thanks to Chris
- Camera: Add USB limit setting component for camera (API >= 2.2.14.3) - thanks to Chris
- Focuser: Add use filter offsets setting
- Focuser: Add stop button to cancel move while focuser is moving
- Rotator: Add stop button to cancel move while rotator is moving
- Plugin: ObservationPlaner - thanks to Flashy_DE (Alex)
- NumberPicker: Replaced scroll wheel picker with touch-friendly numpad input
- NumberPicker: Added cancel button and backdrop dismiss
- NumberPicker: Added min/max validation for direct input and picker overlay
- NumberPicker: Simplified picker store by passing min/max directly instead of options array

### Changed

- Camera: Unified UI design for settings components
- Sequence Monitor: Limit image height to viewport in landscape mode to prevent scrolling
- NumberPicker: Replaced scroll wheel picker with touch-friendly numpad input
- NumberPicker: Added cancel button and backdrop dismiss
- NumberPicker: Added min/max validation for direct input and picker overlay
- NumberPicker: Simplified picker store by passing min/max directly instead of options array

### Fixed

- Fix set settletime
- App: UI no longer reloads when returning from background
- Camera: Spinner not updating after capture in Safari

## [App4.5.0] - 2026-10-20

### Added

- PlateSolvePlus Plugin thanks to Flashy_DE (Alex)

### Fixed

- Framingassistant: Rotation angle was displayed incorrectly
- PlatesolvePlus: Fix: load on Image Preview
- Settings: Fixed loading of coordinates

## [App4.4.0] - 2026-01-15

### Breaking Changes

- IOS min version 15.0

### Added

- Rotator: Settings Reverse
- Rotator: Settings Mechanical Range
- Mount: Reverse Primary Axis setting
- Mount: Reverse Secondary Axis setting
- Setup: Loading spinner while GPS data and astrometry settings are being loaded

### Changed

- WeatherModal: All values now limited to max 2 decimal places
- WeatherModal: Unit toggle button now shows the target unit instead of the current unit
- Image History: Layout adjustments
- Stellarium: View now syncs to mount position on load when mount is connected
- Stellarium: Now uses server time instead of client time for accurate time display
- Setup: Confirm button disabled during data loading to prevent premature confirmation
- Camera: Remove minimum cooling time
- Camera: Remove minimum warming time
- Time Synchronization: All astronomical calculations (Sidereal Time, object altitude, Stellarium) now use server time for consistency
- TPPA: Time display now uses server time
- LiveStack: "Last Updated" timestamp now uses server time
- Packages Update

### Fixed

- Flat Wizard: Slew to zenith
- Flat Wizard: Max brightness
- Webcam Plugin: Load snapshot
- WeatherModal: Wind speed unit now correctly displays mph for imperial units
- GPS Coordinates: Fixed decimal places
- Mount Control: Fixed issue where multiple movement intervals could run in parallel, causing unintended slewing and tracking mode changes when changing slew rate
- Guider: Dec Arcsec error

## [App4.3.0] - 2025-12-13

### Added

- Stellarium set sequence target
- Filtersettings
- Platesolve last image
- Dialog Modal minimize

### Changed

- increased limits for target search
- Change Panzoom lib
- Update NL

### Fixed

- ZoomableImage: Preserve zoom level and pan position when loading new images
- Settings from Slew and Center button
- Fixed Image invalid detection

## [App4.2.0] [livestack0.6.2][bahtifocus1.0.0] - 2025-12-04

### Important information

TouchNStar Plugin 1.2.3.0 is required for BahtiFocus

### Added

- Equipment settings page
- Mount: Side of pier info
- Livestack plugin icon shows stacking status
- Netherland language support - PeterKr
- Plugin System Metrics
- Plugin BahtiFocus
- Close Autofocus dialog
- Meridian settings
- Autofocus settings
- Numberpicker

### Changed

- Camera chipsettings are now in equipment settings page

### Fixed

- Fix settings modal layout
- Fix console warnings

## [App4.1.0] [ShortcutsPlugin1.0.0] [LivestackPlugin0.6.1]

### Important information

- Advanced API V2.2.12.0 and Livestack 1.0.1.7 are required for Livestack.

### Added

- Histogram and image stretch
- Tracking mode selection for mount
- More Stats for Sequence Graph
- Temperature display during last autofocus
- Livestack running status is shown in Livestack screen. When a user directly in N.I.N.A. or in a sequence starts or stops the Livestack process, the new status is shown in the plugin.
- New Livestack layout that shows permanently the currently displayed Target/Filter combination and frame count.
- Configuration option to show only the RGB composite in Livestack, instead of each channel.
- App Camera page histogram and image stretch function
- Framing assistant in Stellarium
- Profile loading spinner
- Mid tone control on histograms.
- Reset button on histograms.
- Option to "Always shows the latest stack" in Livestack Settings.
- Optimized the information shown in the target and filters dropdown.
- Added PHD2 looping support
- Total exposure time in Image-History
- Shortcuts plugin: create custom buttons that load a chosen N.I.N.A. sequence and optionally auto-start it with one tap.
- Added feature highlight

### Changed

- Framing Assistant: Improved UI with FOV controls in image and optimized button layout

### Fixed

- Dialog Modal no longer closes when clicking outside it
- Focuser small steps were not always adopted
- Load of stacked image in sync with counts
- Increase visibility of "running ring" in Start/Stop Livestack button
- Depiction of sequence flats repairers

## [App4.0.1] [SequenceCreator1.3.1]- 2025-11-19

### Added

- Device connection status tracking: Real-time monitoring of 11 device types based on event history.
- Autofocus event tracking: Dedicated store with real-time autofocus state, points, and HFR visualization.

### Changed

- AfLiveGraph: Refactored to use autofocus store instead of log parsing.

### Fixed

- Fixed Camera settings layout
- SequenceCreator Autofocus sequence fixed
- Fixed Dialog Modal

## [Plugin1.2.1.0] [App4.0.0] [webcam-1.0.1] [LivestackPlugin0.4.1] [logfile-collector1.0.2] - 2025-11-16

### Important information

- Advanced API V2.2.11.0 and Livestack 1.0.1.5 are required for Livestack.

### Added

- Time Range Controls: Collapsible control panel with dual-range slider for time-based filtering.
- Sequence Graph: Data source selector for primary and secondary graph displays.
- Camera settings: Sync plate solve coordinates to mount.
- SequenceImageHistory: Added toggle button for image statistics display.
- SequenceGraph: Zoom function for the graph.
- Centralized image management system with new Image Store.
- Configurable maximum image dimension setting (Full/High/Medium/Low presets) for optimized performance across different camera types.
- Image validation to detect corrupted images with automatic retry mechanism.
- Visual loading spinner overlay for image loading states.
- Livestack: Display of the number of stacked images added.
- App: An option to specify the target name when saving snapshots.

### Changed

- Improved image fetch performance with proper memory management.
- Enhanced exposure countdown watchdog with increased check interval for better accuracy.
- Optimized performance logging threshold for image requests.

### Fixed

- Reloading the image when changing instances.
- The Mount Control button is only displayed if the function is supported.
- Webcam Plugin: Add crossOrigin="anonymous".
- logfile-collector: Fixed copy token.
- App: Fixed save target name.
- Fixed image loading at startup.
- Fixed Exposure button spinner to show the image loading.
- Fixed update URL.
- Fixed downgrade function if the backend is unavailable.
- Fixed info overlay about offline catalog in slew tab.
- Fixed race condition between simultaneous image fetch operations.
- Fixed memory leaks from unreleased Blob URLs in image operations.
- Fixed dialog visibility issue on Camera Page when dialogs appear over the image view.
- Fixed scrolling on iOS for Livestack control panel and improved UI responsiveness on small screens.
- Livestack: Control panel header now remains fixed while content scrolls on iOS devices.

## [App3.6.1] - 2025-11-05

### Added

- Option to join the beta channel

### Fixed

- Fixed error in the display of the modal settings
- Fixed Setup for querying GPS data

## [1.1.6.1] [App3.6.0] - 2025-11-05

### Changed

- Plugin Livestack: Button for selecting targets revised

### Fixed

- Fixed Websocket connection of the Livestack plugin

## [1.1.6.0] [App3.6.0] - 2025-11-05

### Added

- Option to save snapshots
- Green glow effect for camera settings when successfully changed (Exposure Time, Gain, Offset, Target Temperature, Cooling Time, Warming Time, Pixel Size)
- Translations for snapshot settings in all supported languages
- Added Altitude (Alt) and Azimuth (Az) to mountinfo
- Updater

### Changed

- Stellarium now displays the time from NINA when starting up.
- Camera Gain synchronizes with the NINA Snapshot setting.

### Fixed

- Fixed guider calibration assistant slew stop
- Fixed loading images during continuous loop
- Hid ExposureCount from sequence display
- Fixed negative declination display in sequence target coordinates
- Fixed display of alt/az in the framing tab

## [1.1.5.0] [App3.5.0] - 2025-10-25

### Added

- Added a button to control the mount in TPPA Manual Mode.
- Added TNS Sequence MessageBox.

### Changed

- Updated sequence settings: more options can now be modified.
- Disabled the shake-to-undo functionality on iOS.
- iOS: Images are now saved under **Photos**.
- Camera cooling status is now displayed.

### Fixed

- Fixed “Center Here”: target selection no longer covers the center modal.
- Fixed display of statistics in history images.
- Improved timeout handling during reconnection.
- Fixed exposure countdown.
- Fixed “Keep screen awake” function.
- Fixed switching between two instances.
- Fixed saving of setup step.
- Fixed message display when the API cannot be reached.
- Fixed total error display (secondary double quote for arcseconds).

## [1.1.4.0] [App3.4.0] - 2025-10-07

### Added

- Three Point Polar Alignment (TPPA): Manual Mode (Advanced API V2.2.10.0 is required)
- The current status is now displayed in the sequence and sequence dashboard
- Livestack plugin (note: currently in beta version)
- PHD2: more warning messages
- The status of the camera, mount, and filter wheel can be opened by pressing the icons in the status bar.

### Changed

- The mount page is now always visible. An icon indicates whether the mount is connected.
- There is now a refresh button in iOS to reload Stellarium.
- Sequence design updated
- PHD2 connection establishment has been improved
- Save zoom and position in the camera image
- Improved app loading speed by adjusting timeout periods
- The camera cooling and warming function has been revised.
- The speed for connecting to NINA has been improved.
- Sequence-Creator: Added an option to switch directly to the sequence page

### Fixed

- Image statistics: Temperature limited to one decimal place
- Sequence: Changing the values of conditions fixed

## [1.1.3.0] [App3.3.0] - 2025-09-10

### Important information

- Advanced API V2.2.9.0 is required

### Added

- Filterwheel page: Dedicated page with responsive grid layout and status information
- Rotator page: Dedicated page with enhanced info display and controls
- Camera page: Quick access buttons and modal popups for rotator controls
- Navigation: Icons for filterwheel and rotator when equipment is connected
- Mount info: Added Right Ascension, Declination, and Time to Meridian Flip display
- TPPA page: Image modal with zoom functionality for viewing camera images during alignment
- Focuser page: Image modal with zoom functionality for viewing camera images during autofocus
- TPPA and Focus pages: Add background camera image when running
- Websocket connection monitoring created

### Changed

- Rotator: Moved from camera settings modal to dedicated quick access button
- TPPA page: Mount info display hidden to reduce clutter during alignment process
- Camera page: The last image taken is now always displayed. As in NINA
- Mount page: Added slew stop button
- Info message: Show 'What's new' on first start after an update
- Removed local notification for now.

### Fixed

- Fixed bug with switches when a non-writable switch is in the sequence
- Default gain and offset are now displayed in the sequence instead of -1.

## [1.1.2.2] [App3.2.2] - 2025-08-22

### Added

- Mountpage: Add Slew stop button
- Info message: What's new when starting for the first time after an update

### Fixed

- Sequence: Display of the filter name
- Fix Slew stop if only slew was executed
- Mount websocket connection fix

## [1.1.2.1] [App3.2.1] - 2025-08-22

### Changed

- Plugin: Sequece Creator: The settings are now saved in the backend.

### Fixed

- Android: The display turned itself off. Now this can be selected in the settings.
- Plugin: Sequece Creator: The endcontaienr is now processed sequentially.

## [1.1.2.0] [App3.2.0] - 2025-08-20

### Added

- Image settings: add debayer and unlinked stretch options
- TPPA: Settings for GAIN and Exposuretime
- Telescopius Plugin: Personal target lists from Telescopius can now be loaded. Please note: An API key from Telescopius is required.
- Logcollector Plugin added - Submit your logs to the Touch N Stars team in case troubleshooting is required.

### Changed

- Error handling and debug mode rework
- Slew and center breaks off after one attempt at plate solving.

### Fixed

- Favorites: fix save rotation
- Android: Fix image download from Sequence page
- TPPA: Button position from ErrorModal
- Plugin: Sequence Creator fix Meridian Flip

## [1.1.1.1] [App3.1.1] - 2025-08-07

### Added

- Sequence creator: Find home option

### Fixed

- fix settings button if no connection can be established
- fix cooling settings at sequence creator

## [1.1.1.0] [App3.1.0] - 2025-08-05

### Added

- PHD2 image similar to PHD2 with guide star marker
- PHD2 Starimige with starprofiel graph
- PHD2 callibration assitant
- Plugin: Sequence Creator for simple sequences added
- Plugin: Webcam viewer
- When you start the app for the first time, you will be automatically redirected to the equipment page.

### Changed

- The settings modal is now a separate page.
- Stellaruim search improved
- The sequence page design has been revised.
- The iocns of the navbar are no longer dependent on the status of the sequence.
- Framing assistant revised

### Fixed

- Framing: The skychart and the Name is now also displayed when the coordinates come from Stellarium.

## [1.1.0.0] - 2025-07-25

### Added

- PHD2 setting support. You can now set many PHD2 parameters, such as exposure time, aggression, ...
- Display of the current `targetName` if a sequence item with status `RUNNING` exists.
- Autoscan for iOS and Andriod. The connection settings can now be determined automatically as long as the default port 5000 is used in the plugin
- In landscape, the navbar is now displayed on the left so there is more space
- Warning if the Locatoin Sync in NINA does not match TNS and the possibility to change this
- A window to set the camera's exposure time more quickly
- GuiderStatus component showing current guider state with visual indicators and multilingual support
- Added sequence load to load sequences into the advanced sequence. Load a sequence from the default sequence folder

### Changed

- the coordinates for framing are no longer set at startup. This means that it is no longer necessary to switch to the framing tab in NINA
- design adjustments
- Guidegraph show px and rms error
- Raise the API minimum version to API 2.2.5.0 !
- Toast notification system: Non-critical toasts now appear as non-blocking notifications in top-right corner, while confirmations and critical messages remain as blocking overlays
- Guider control buttons are now always clickable with visual feedback for inactive states

### Fixed

- fixed layout error in footer for iOS

## [1.0.9.0] - 2025-06-24

### Added

- Guidgraph can be displayed everywhere. It can be opened and closed from the status bar
- Add skychart to sequenz
- TPPA Start from current position

### Changed

- Connection timeout increased to 2s and three attempts

### Fixed

- Automatic reconnect of the mount websocket connection

## [1.0.8.0] - 2025-05-27

### Added

- Stellarium on iOS
- Stellarium: send coordinates to mount
- SkyChart displays the custom horizon
- Camera page: Movable modal for mount, focuser and filter

### Changed

- reworked Logfile & Image download for Android/iOS
- The communication action monitoring from TNS to NINA has been revised
- Camera page: Design reworked
- Statusbar: Design reworked

### Fixed

- UI rendering & touch inputs for mobile applications
- Fix connection error with alpaca devices

## [1.0.7.0] - 2025-05-08

### Added

- Favorites memory for targets added
- debug option/window

### Changed

- The API port is now automatically detected
- Several NINA instances can run on one PC. The port increases by 1 for each instance
- The skychart shows the nautical and astronomical night
- The communication action monitoring from TNS to NINA has been revised

## [1.0.6.0] - 2025-05-03

### Added

- Focuser quick to use button
- Integrated iOS app
- Instanze Color -> There is a separate color for each instance. The navbar changes color depending on the instance
- add a plugin system
- A message is now displayed if the communication does not work

### Changed

- design rework stellarium
- button design adjustment
- rewort guidegraph
- framing tab change reworked (!!! new api is needed !!! ) -> When starting TNS, the system now also switches back to the active tab of NINA

### Fixed

- repairs a connection error if the default port is not used
- the IP address in the plugin is now displayed correctly

## [1.0.5.0] - 2025-04-16

### Added

- Sequenceimage: Add download function
- Dome: Add Slew and Sync
- Add ToastModal
- Focuser: Add autofocus graph
- Camera: Add Chipsettings
- Image History sorting by newest / oldest
- Stellarium Clock & Date view
- Altitude Chart in TargetSearch
- Settings for stretch factor and black clipping
- Add Manuell Filterwheel controll. You have to set the filter wheel of the API

### Changed

- CaptureButton created and integrated into CameraView
- CameraView is no longer locked when a sequence is running. Capturing only is not possible
- Manual Mountcontroll is permanently visible
- Update Eslint to 9
- add durations and dither to Guidegraph
- Sequence image is now displayed as in NINA

### Fixed

- Avoid duplicate NINA connection entries
- Eslint now fixes prettier
- Flatpanel icon state

## [1.0.4.4] - 2025-03-20

### Fixed

- fixed: add target to sequence

## [1.0.4.3] - 2025-03-29

### Fixed

- error fixed when sequence loads

## Android 1.6.3

### Added

- Implemented memory-safe APK updater with progress tracking
- Enhanced lifecycle handling for robust update management
- Integrated permission request handling for APK installation

### Fixed

- Resolved memory leak issues in the update checker
- Fixed access modifier conflict for `onDestroy()` override in `MainActivity`

### Changed

- Improved user feedback during APK downloads with a progress dialog
- Enhanced error handling for partial downloads and network failures

## [1.0.4.2] - 2025-03-28

### Fixed

- Fixed NINA Update

## [1.0.4.0] - 2025-03-28

### Added

- slew and Slew and Center added to stellarium
- settings panel for stellaruim added to activate different views
- Equipment: Device selection added
- Sequence editor
- Slew can now be canceled
- TPPA: Modal for bigger font size
- TPPA: Modal for target circel
- Framing wizard: Button slew to cenit
- Last sequence image cache
- SlewAndCenter with AzAlt
- Infomodal for slew and center

### Fixed

- fixes an error when the stellarium page is reloaded
- camera cooling status

### Changed

- rework Stellarium mount position
- rework Stellarium selected object
- rework slew and slewAndCenter function
- Equipment connect page reworked
- Sequence info changed from json to state
- Hide the connection settings if it is not an Androidapp
- Manual mount control is only available if tracking is not active
- Last sequence image cache
- settings wizzard now loads the coordinates of nina
- imagehistory now loads thumbnails so it is much faster
- CenterHere: Rework Slwe and Centerbutton

## [1.0.3.0] - 2025-03-08

### Added

- Stellarium Web Engine
- Display current mount position in stellarium
- Object selection in stellarium
- Framing assistent with stellarium data
- Date & Time selection in stellarium
- Image History

### Changed

- update cz
- rework history image

### Fixed

- Setup screen / Nina instance setup for Android only
- Windspeed in weather modal

## [1.0.2.2] - 2025-02-23

### Added

- Create a new SequenceImageHistory view that loads all the images from the history using the SequenceImage component.
- Add this new SequenceImageHistory view as a new tab of the "Sequence Monitoring" page.
- slew can be canceled
- set park position

### Changed

- Extract the sequence image loading logic into a new SequenceImage component. This component is in charge of displaying the image + stats + opening the modal for the full preview.

### Fixed

- Plugin null exception error
- Small UI fixes in the "Sequence Monitoring" page.
- Added a new script to add a new entry to all locale files. Very handy when creating a new entry to avoid going to all the files individually.
- TPPA fix display error

## [1.0.2.0] - 2025-02-21

### Added

- add flat assistant
- add manuell mount controll
- Starsearch
- spanish translation

### Changed

- Auto prepare for the images
- TPPA shows more info
- DLSR chip size is loaded from the framing settings

### Fixed

- Loading the autofocus graphic after a run did not always work
- Shutdown / Restart now also works when PHD2 is running

## [1.0.1.0] - 2025-02-14

### Added

- Shutdown / Restart support (NINA PC)
- New Translation keys
- Manuell mount controll
- “center here” added
- image settings

### Changed

- Android framework replaced with CapacitorJS (previous App needs to be removed first)
- Android 10 is now required as min. version
- Images are processed in the same way as in NINA
- Camerapage layout reworked

### Fixed

- ISO was not set correctly with DLSR
- Pinia store now correctly stores Instance configurations

## [1.0.0.9] - 2025-02-07

### Added

- Graphic showing the remaining exposure time
- Binning can be set
- Readoutmode can be set
- Download Logs from Modal
- Klingon support

### Changed

- Camera design adjustments
- Save exposuretime gain and offset permanently
- prevent lockscreen on Android
- Load all values from Weather
- Logic of CORS in plugin changed
- Removed wshv and Autofocus watcher

### Fixed

- Flatpanel icon does not change color
- Guidergraph: Data was not always loaded
- Error when loading the target image fixed
- regular expression for dec and ra adapted
- Fixed custom sky survey cache path

### Known Issues

- Android - Logfile Download not working

## [1.0.0.8] - 2025-02-04

### Added

- Framingassistant
- Switchpage
- portuguese support
- Manuell mount control
- Guider notes

### Changed

- Filter wheel cannot be connected if it is manual
- Rotator cannot be connected if it is manual
- Camera and last sequence image is now in an Modal for zooming
- Adaptations to API version 2.1.7.0
- update cz, fr, it, de, en, cn
- Sequence overview reworked
- display of the zoom factor in the image modal

### Fixed

- Camera - timeout
- Sequence image does not always load
- Weather modal
- Android Update
- Subnav
- Guider state management
- Guider RA / DEC values

## [1.0.0.7] - 2025-01-27

### Added

- Italian, Czech, Chinese support
- Weather modal with additional information
- About modal
- Updater for Android
- Cors description

### Fixed

- Input validation for Nina instances
- FQDN working again
- Instance selection
- TPPA state handling

## [1.0.0.6] - 2025-01-22

### Added

- Support for Advanced API 2.1.4.0
- Setup screen & Tutorial
- Proper guider implementation

### Fixed

- Ui Elements fixed

## [1.0.0.5] - 2025-01-19

### Added

- Flatpanel support
- Sequence monitor

### Fixed

- Mobile optimizations
- Navbar

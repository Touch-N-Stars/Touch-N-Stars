# Touch'N'Stars: Features

Touch'N'Stars is a mobile control client for N.I.N.A. (Nighttime Imaging 'N' Astronomy) and for PINS, its Linux version for headless rigs. It runs on Android, iOS and in the browser.

**(PINS)** marks what is only available on a PINS rig. Everything else works with N.I.N.A. on Windows and with PINS.

## Overview and the course of a night

- Start page with a checklist before the sequence, a timeline of the night, dusk and dawn, and the expected end
- Running sequence with the HFR trend, the latest pictures and warnings, for example when pictures show no stars
- History: session timeline, statistics graph, exposure times and the last autofocus
- Image history with filters, full-size view and browsing; deleting images (PINS)
- "End night": stops everything, parks the mount, closes the dome and the flat panel cover

## SkyAtlas and target planning

The SkyAtlas is rendered by Celestia Atlas and replaces the former framing assistant.

- Offline sky map with catalogue search, bright stars, planets and comets
- Targets by search or by coordinates (RA/Dec or Alt/Az)
- Object details: type, magnitude, size, rise, transit, set, altitude curve and moon
- Framing with the camera field, rotation and mosaics up to 20x20 fields
- Send a target to the sequence, or edit the framing of one that is already in it
- Slew to a target, center and rotate
- Favorite targets and suggestions for tonight
- Position from FITS files by plate solving
- Photographic sky background (DSS, NSNS), downloaded once to the N.I.N.A. or PINS host
- Horizon, landscapes, time control, catalogue and brightness filters
- Sky pointing with the sensors of the device (Android and iOS app)

## Sequence

- Three views: simple, flow and full
- Add, move, duplicate, delete and search steps, triggers and conditions
- Edit steps of other N.I.N.A. plugins
- Load and save sequences, start, stop and skip to the end
- Check before the start: safety monitor, mount, cooling, guider and disk space
- Live status with the current target and a jump to the running step
- Optional lock of the controls when a sequence starts

## Equipment

### General

- Choose devices, connect and disconnect them one by one or all at once
- Help when a device does not connect or drops out
- Manage and switch profiles
- Alpaca and serial connection settings
- INDI setup, driver finder by brand or model, overview of the USB connections (PINS)

### Camera

- Single pictures and series, exposure time, gain, offset, binning and readout mode
- Cooling and warming, automatic cooling on connect, dew heater
- Histogram and stretch from the raw data, loupe with measured values, crosshair, image statistics
- Plate solving, "Center here", saving snapshots, downloading the picture

### Mount

- Direction buttons, slew rate, tracking mode, park, home, set park position
- Stop button on every page while the mount slews
- Sync of coordinates and location
- Meridian flip with presets, a timeline and a test in daylight
- OnStepX and Proxisky settings (PINS)

### Focuser

- Manual moves, autofocus with a live curve, curve of the last run
- Hocus Focus: setup assistant, star detection with optimizer, aberration inspector and tilter

### Guiding

- PHD2: picture, graph, statistics, calibration, dark library, profiles, algorithms and dithering
- Built-in guider (PINS): choice of the guide star, Guiding Coach, analysis of incidents, Dec backlash model and dark library

### Other devices

- Filter wheel: change, edit and swap filters, measure the focus offsets automatically
- Rotator: turn, range, direction and zero position
- Flat panel: cover, light, brightness and trained exposures
- Dome: shutter, turning, following the telescope, park, home and stop
- Switches: switch ports, set values and rename them
- Weather and safety monitor: display

## Assistants

- **Three Point Polar Alignment (TPPA)**: large display of the error and the direction to turn, mounts turned by hand, optional automatic finish
- **Flat assistant**: flat panel, light foil or sky, several filters and dark flats; the run goes on while the app is closed
- **Setup wizard**: language, connection, location and equipment; on PINS also regional settings, Wi-Fi, updates and INDI drivers
- **Tutorial**: a guided tour in every language of the app
- **Simple mode (PINS)**: leads through the night step by step

## App plugins

Plugins are switched on in the settings. Some need the matching N.I.N.A. plugin.

### Planning

| Plugin                  | What it does                                         |
| ----------------------- | ---------------------------------------------------- |
| ObservationPlaner       | Best targets for tonight                             |
| Telescopius             | Target lists from the API or a CSV export            |
| Supernovae              | Active supernovae                                    |
| Perihelion (PINS)       | Tracking of comets and asteroids                     |
| Target Scheduler        | Scheduler, test version                              |
| Target Scheduler Viewer | Projects and progress of N.I.N.A.'s Target Scheduler |

### Capture

| Plugin                | What it does                            |
| --------------------- | --------------------------------------- |
| Livestack             | Live stacking with RGB combination      |
| LuckyCapture (PINS)   | Planetary videos as SER or lossless AVI |
| AllSky Capture (PINS) | Timelapses, keograms and star trails    |
| PlateSolvePlus        | Centering with a second camera          |
| Sequence Creator      | Sequence editor of the app              |
| Sequence Shortcuts    | Load and start sequences quickly        |
| Webcam, Image-Monitor | One or several camera streams           |

### Preparation

| Plugin                        | What it does                                |
| ----------------------------- | ------------------------------------------- |
| AAPA Controller               | Automated polar alignment                   |
| MLAstro RPA (PINS)            | Automated polar alignment                   |
| BahtiFocus                    | Analysis of a Bahtinov mask                 |
| Cone Error (PINS)             | Measurement of the cone error               |
| 10micron Model Builder (PINS) | Mount alignment models                      |
| Horizon Creator (PINS)        | Custom horizon by slewing along it          |
| PINS-Devices (PINS)           | Power box, weather station and lens control |

### Review

| Plugin                  | What it does              |
| ----------------------- | ------------------------- |
| Night Summary           | Statistics of past nights |
| Guide Log Viewer (PINS) | Review of guide logs      |
| PHD2 Log Viewer         | Review of PHD2 guide logs |

### System and tools

| Plugin                        | What it does                                                       |
| ----------------------------- | ------------------------------------------------------------------ |
| Filebrowser                   | View, download and delete files                                    |
| Logfile Collector             | Send logs to the Touch'N'Stars team                                |
| SystemMetrics                 | System values of the rig                                           |
| Screen Lock                   | Protection against accidental touches                              |
| Narrowband Filter Calculator  | Transmission of narrowband filters                                 |
| Stellarium Landscape Creator  | Landscapes from 360° panoramas                                     |
| Ground Station (PINS)         | Notifications, for example by Telegram, Pushover, email or Discord |
| Hardware Compatibility (PINS) | Database of hardware and drivers                                   |
| INDI Control Panel (PINS)     | All INDI properties of the devices                                 |
| VNC Remote (PINS)             | Remote access to the desktop                                       |

## PINS administration (PINS)

- Wi-Fi, saved networks and hotspot
- Samba share and PHD2 service
- Time sync, language and region, swap
- Installation of INDI drivers and N.I.N.A. plugins
- Updates with a daily check, stable or unstable repository

## App and settings

- 14 languages
- Several rigs with automatic discovery and quick switching
- Red light mode, keeping the screen on, haptic feedback and touch input
- Customizable navigation and status bar, optionally with the four areas Today, Sky, Plan and Rig
- Status bar with the state of the devices and quick access to them
- Searchable settings, among them location, horizon, image, file names, plate solver and the ASTAP star database
- Backup and restore of the app settings
- Connection help, notifications, log view and update notices
- Restart or shut down the rig, with a safety check first

## Prerequisites

- N.I.N.A. on Windows: a running installation with the current Touch-N-Stars and Advanced API plugins. Advanced API V2 must be enabled; its port is discovered automatically.
- PINS: the PINS backend, plus Pinsdaemon for the system administration.

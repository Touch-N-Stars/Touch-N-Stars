# What we take from the ninaAPI v3

Christian Palm (@christian-photo) is writing a v3 of the ninaAPI. It uses the HTTP methods properly, builds
for `net10.0-windows` and prepares `net10.0`. It is our main template for phase 5, not a contract:
[CONTRACT.md](CONTRACT.md) stays the only definition.

Source: `https://github.com/christian-photo/ninaAPI`, branch `v3`, read at `82f9841` (2026-12-12). It is not
merged into `main` and still changing, so note the commit you copied from. License MPL 2.0: file header and author
stay, and the author gets credit in the CHANGELOG. Everything below was read in the source, not run.

## Take over

| What                                                                                 | Where in `ninaAPI/`                                      | Use                                   |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------- | ------------------------------------- |
| Commands per device with their checks (connected, parked, can slew) and their bodies | `WebService/V3/Equipment/**`                             | phase 5, each device                  |
| Table of processes that exclude each other                                           | `Utility/Http/ApiProcess.cs` (`ApiProcessType`)          | jobs                                  |
| Progress of autofocus, flats and meridian flip                                       | `AutoFocusProcess`, `FlatProcess`, `MeridianFlipProcess` | jobs                                  |
| Captures with their own id, including analysis and solving                           | `WebService/V3/Equipment/Camera/Capture*.cs`             | camera                                |
| Watchers: which NINA events exist and where they come from                           | `*Watcher.cs`                                            | phase 1, topics and one-time events   |
| Images, thumbnails, history in pages                                                 | `WebService/V3/Application/Image/**`, `Service/**`       | images                                |
| Sequence, profile, framing, TPPA, live stacking                                      | `WebService/V3/Application/**`                           | the area of the same name             |
| Description of all addresses                                                         | `doc/api_spec_v3.yaml`, `doc/WebsocketV3.md` (outside)   | checklist whether an area is complete |

Names of actions and body fields follow the ninaAPI v3 unless CONTRACT.md or the app's present fields say
otherwise. That saves translating and keeps both APIs readable for the same people.

## Do not take over

| What                                                                       | Why, and what we do instead                                                                                                                                                                                                         |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Event socket                                                               | no `seq`, no session, no heartbeat: a client cannot notice a gap. It also sends to one client after the other, so a slow one delays the rest. Ours is built and tested                                                              |
| Device update sent on every poll                                           | we send real changes only                                                                                                                                                                                                           |
| Process status                                                             | a failed or cancelled process also ends as `Finished`, without an error; finished ones stay in memory, except captures. Jobs report success, failure and cancellation, and expire                                                   |
| `POST /mount/slew/stop` answering 409 while NINA does not report `Slewing` | stop is always passed on to the mount                                                                                                                                                                                               |
| `MountControlSocket`                                                       | it ignores **every** message, also rate 0, while the mount reports `Slewing`; after the 2 s dead-man stop it keeps the old rate, so the same direction and rate no longer moves the mount; closing the socket does not stop at once |
| Connecting through the private fields `handler` and `ss` of the mediators  | breaks with any NINA change and has to be checked on PINS. Look for a public way first                                                                                                                                              |
| Flats without a chosen filter leave `Filter` empty                         | probably the same trap as in our plugin on NINA 3.3 (filter wheel moves to position 0); check it when building flats                                                                                                                |
| Web server SimpleW                                                         | the plugin stays on EmbedIO; a second server would mean a second port                                                                                                                                                               |
| `PATCH`                                                                    | `PUT` sets a value, `POST` carries out an action, see CONTRACT.md                                                                                                                                                                   |

## How to use it

1. Read the area in the ninaAPI v3 before you write its part of CONTRACT.md.
2. Copy the NINA calls and checks, not the web layer. Put them behind the interfaces of `Server/V3/`.
3. Compare with the PINS fork of the ninaAPI (`nitr57/unstable`): it is based on v2 and has additions the v3 lacks.
4. Test on NINA and the Pi as for any other change. The template proves nothing about PINS.

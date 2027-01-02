# Plugins that are not ours

Night Summary, Hocus Focus, TPPA, Livestack, Ground Station, 10micron, Lucky Capture and others belong to other developers. We cannot change them, they are often not installed, and any update can
break us. The app must not notice more of that than: this one feature is not available, and why.

Plugins with an API of their own (Perihelion, PlateSolvePlus, AAPA, MCP chat, Target Scheduler, Allsky) are not part of
this: the app keeps talking to them directly (decision 2026-12-26).

## One adapter per plugin

Everything we know about a foreign plugin sits in one adapter in our plugin, `Server/V3/Integrations/<name>/`. The app
only knows our contract and never the foreign plugin. If the foreign plugin changes, only its adapter changes, and
no new app version is needed.

An adapter uses the first of these ways that exists, and notes in its header which one and for which versions:

1. **An official interface:** a public facade such as `NightSummaryApi`, or messages of NINA's `IMessageBroker`
   (TPPA, Livestack, Lucky Capture).
2. **Its own HTTP server:** our plugin forwards to it. The target is fixed in the adapter; the app can never name an
   address, otherwise our plugin would open the whole network.
3. **Public types by reflection** (Hocus Focus today). All members it needs are looked up once and together. If one is
   missing, the whole adapter reports `incompatible` instead of failing in the middle of a function.
4. **Private members:** only if there is no other way, listed in the header, and never for something that moves
   hardware. Ask the author for an official way at the same time.

## What the app sees

A topic `plugins` lists every plugin we have an adapter for: `installed`, `version` and `status`.

| `status`       | Meaning                                              | App                                          |
| -------------- | ---------------------------------------------------- | -------------------------------------------- |
| `ready`        | found, everything needed is there                    | offers the feature                           |
| `untested`     | everything needed is there, but the version is newer | offers the feature, version goes to the logs |
| `incompatible` | installed, but something we need is missing          | says that this version is not supported      |
| `notInstalled` | not found                                            | hides it or explains how to get it           |

A command to a plugin that is not ready answers `501` with `plugin.notInstalled` or `plugin.incompatible`. An answer
is never empty when the truth is "could not be read": Night Summary showed what happens otherwise. The variant with
internal types returned an empty list after an update of the plugin, without any error.

## Isolation

- An adapter that throws, hangs or finds nothing never affects the topics and commands of the others. Calls into
  foreign code have a time limit and never run in a NINA callback.
- Stop commands do not wait for a hanging plugin.
- No foreign code is copied. No compile-time reference to a foreign assembly.

## Testing

- Every adapter is tested with: not installed, tested version, a version with a missing member, throws, hangs.
- Against the real plugin on NINA and on the Pi, with the versions noted in STATUS.md. Not every plugin exists for PINS.
- `node tools/endpoint-sweep.mjs` in the plugin repository compares the answers before and after an update.

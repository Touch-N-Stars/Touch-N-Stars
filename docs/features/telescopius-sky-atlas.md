# Telescopius in Sky Atlas

Status: implemented  
Date: 2026-12-20

## Goal

Plan a shot in Sky Atlas from a Telescopius list. Inspect a complete mosaic at the exported field centres and select individual fields.

## Scope

- Both NINA and PINS, through the Telescopius plugin and Sky Atlas.
- No new backend calls or polling.

## Non-goals

Keep the Framing Assistant available elsewhere. Do not generate a sequence or move equipment.

## Acceptance criteria

1. Given an API or CSV target, opening it centres Sky Atlas at its J2000 coordinates and uses any supplied position angle.
2. Given the Orion export in order 4, 2, 1, 3, opening the mosaic shows four numbered fields at their original coordinates.
3. Given missing angles or overlap, the overview displays field centres without claiming an exported grid or orientation.
4. Given incomplete or duplicate panel numbers, the list offers individual targets only for that group.
5. Given either runtime, the same actions work in browser and native layouts on phone and tablet.
6. Opening either view issues no equipment commands and starts no sequence.

## Dimensions considered

| Dimension        | Applies | Note                                         |
| ---------------- | ------- | -------------------------------------------- |
| Runtime modes    | Yes     | Shared frontend                              |
| Polling          | No      | Existing atlas redraws                       |
| Mobile           | Yes     | Touch targets and overflow                   |
| i18n             | Yes     | Localized actions                            |
| Equipment safety | Yes     | Explicit selection only                      |
| Error paths      | Yes     | Reject ambiguous groups                      |
| Native           | No      | No platform APIs change                      |
| Persistence      | Yes     | Clear the overlay on close or instance reset |
| Tests            | Yes     | Export parsing, grouping and sky projection  |

## Open questions

- None for the supported pane numbering format.

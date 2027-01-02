# SkyAtlas replaces the framing assistant

Status: implemented  
Date: 2026-12-21

## Goal

The SkyAtlas is where targets are framed, for new targets and for those already in the sequence.
The classic framing assistant stayed at first with a note leading to the atlas. It was removed on
2026-12-26, which supersedes the first non-goal and criteria 1 and 2; `/framing` only redirects.

## Scope

- NINA and PINS, wherever the plugin serves the sequence editor (`store.sequenceEditorAvailable`).
- `src/composables/useSkyAtlas.js` is the one way to open the atlas on a target; the target format
  is documented in `src/integrations/celestiaAtlas/handoff.js`.
- `sequenceV2Store.applyDsoTargetEdit()` writes an edited target through the existing
  `sequence/set-target`. No backend change.

## Non-goals

- Removing the framing assistant, its route, components or settings.
- Generating sequences from mosaics. (Added later: `src/utils/mosaicPlan.js`.)
- Editing from the classic sequence page (plugins without `/api/sequence/*`): its targets carry no
  ids, so a target could not be told from another one.

## Acceptance criteria

1. The framing assistant works as before. Its note opens the atlas with name, J2000 coordinates,
   rotation and mosaic, and can be closed until the next visit.
2. Apart from the navigation nothing leads to `/framing`.
3. "Edit framing" at a sequence target opens the atlas centred on it, with its rotation and without a
   mosaic left over from before. It is disabled for a target without coordinates, a running one and
   locked controls.
4. "Apply changes" writes position and rotation of that target only and returns to the sequence at
   the same scroll position. A target that was only rotated keeps its coordinates.
5. "Cancel", Escape, the Android back button and an unchanged framing write nothing.
6. If the target was deleted, changed or replaced by another sequence in the meantime, nothing is
   written and the editor says why. After any failure the editor stays open.
7. A lost connection, another instance or leaving the page ends the edit. It is never persisted.
8. Afterwards the atlas has its previous view, selection, rotation and mosaic.
9. While a change is being written nothing can be changed. If the edit, the connection or the instance
   is gone before the write request is sent, it is not sent any more.
10. A target opened or picked in the atlas is the one the rest of the app slews to
    (`framingStore.chosenTarget`, used by PlateSolvePlus). Without one no slew is offered.
    PlateSolvePlus centers only after the slew has succeeded and was not stopped.
    Coordinates typed in on the mount page drop the chosen object. Complete ones can be opened in the
    atlas, half of a pair or the start values of the store cannot. Moving the frame keeps the object.
11. An object newly picked in the target search starts without the rotation and mosaic of the last one.
12. Between the bars of the editor the whole camera frame is visible at any angle, down to 320x568.
13. Opening, editing and applying send no slew, center, rotate or exposure command.

## Dimensions considered

| Dimension        | Applies | Note                                                                             |
| ---------------- | ------- | -------------------------------------------------------------------------------- |
| Runtime modes    | Yes     | Same endpoints on NINA and PINS                                                  |
| Polling          | No      | The sequence is read once more right before writing                              |
| Mobile           | Yes     | Both actions reachable at eight sizes, turning the phone fits the frame again    |
| i18n             | Yes     | Neutral wording, because simple mode calls the sequence a plan                   |
| Equipment safety | Yes     | Criterion 13                                                                     |
| Error paths      | Yes     | Criteria 6 and 7                                                                 |
| Native           | Yes     | Android back button; the edit survives switching to another app                  |
| Persistence      | Yes     | Criterion 7                                                                      |
| Tests            | Yes     | Unit tests and `npm run test:browser -- --atlas-framing` against a simulated rig |

## Notes

- The plugin hands out ids like `id_3` again after a NINA restart or for another sequence. The edit
  therefore also remembers both names (target and container), exact position and angle (`dsoTargetFingerprint`).
- The plugin sends a target either as an object with exact coordinates or as text in whole seconds
  (up to about 7.5 arcseconds off in right ascension). Both forms are read.
- Horizon and ground are hidden during the edit, so a target can be framed before it has risen.

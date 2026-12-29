// Puts the panels of a mosaic into the sequence, one target each and in the order given. Only the
// first panel comes from what the user chose; the others are copies of the panel before, so all of
// them get the same exposures and steps, and they stand one behind the other.

/** The targets of a mosaic: { name, ra, dec, rotation } per panel, numbered from 1. */
export function mosaicTargets(name, panels) {
  return panels.map(({ ra, dec, rotation }, index) => ({
    name: `${name} Panel ${index + 1}`,
    ra,
    dec,
    rotation,
  }));
}

// The target the first panel is written to; `isNew` says whether it was added for it.
async function firstTarget(sequence, choice) {
  if (choice.mode === 'replace') return { ok: true, id: choice.id, isNew: false };
  const added =
    choice.mode === 'copy'
      ? await sequence.copyDsoTarget(choice.sourceId)
      : await sequence.addDsoTarget(choice.afterId);
  return { ...added, isNew: true };
}

/**
 * @param {object[]} targets - mosaicTargets()
 * @param {object} choice - what SequenceTargetPickerModal confirms: { mode: 'copy', sourceId },
 *   { mode: 'new', afterId } or { mode: 'replace', id } for a target still without a position
 * @param {object} options
 * @param {object} options.sequence - sequenceV2Store
 * @param {(id: string) => Promise<{ok: boolean}>} [options.prepareFirst] - completes the first
 *   panel (steps, exposures) before the others are copied from it
 * @param {() => boolean} [options.isCurrent] - false once the rig was lost or switched: nothing is
 *   written any more
 * @param {(added: number) => void} [options.onProgress]
 * @returns {Promise<{ok: boolean, added: number, locked?: boolean, error?: string}>} `added` counts
 *   the complete panels; one that could not get its position is taken out again
 */
export async function addMosaicToSequence(targets, choice, options) {
  const { sequence, prepareFirst, isCurrent = () => true, onProgress } = options;
  let previousId = null;
  let added = 0;

  for (const target of targets) {
    if (!isCurrent()) return { ok: false, added };
    const place =
      previousId === null
        ? await firstTarget(sequence, choice)
        : { ...(await sequence.copyDsoTarget(previousId)), isNew: true };
    if (!place.ok) return { ...place, ok: false, added };
    if (!isCurrent()) return { ok: false, added };

    let result = await sequence.setDsoTarget(
      place.id,
      target.name,
      target.ra,
      target.dec,
      target.rotation
    );
    // The copy still holds the position of the panel before: it would be taken twice
    if (!result.ok) {
      if (place.isNew && isCurrent()) await sequence.remove(place.id);
      return { ...result, ok: false, added };
    }
    previousId = place.id;
    added += 1;
    onProgress?.(added);

    if (added === 1 && prepareFirst) {
      result = await prepareFirst(place.id);
      if (!result.ok) return { ...result, ok: false, added };
    }
  }
  return { ok: true, added };
}

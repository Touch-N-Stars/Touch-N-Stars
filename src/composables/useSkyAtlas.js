// The one way to open the sky atlas on a target from another page. The atlas is an overlay that
// stays mounted, so the target travels in store.skyAtlasPlan and the page below keeps its state.
// Opening only shows the target; nothing here moves equipment or changes the sequence.
import { useI18n } from 'vue-i18n';
import { apiStore } from '@/store/store';
import { useFramingStore } from '@/store/framingStore';
import { useToastStore } from '@/store/toastStore';
import { createAtlasTarget } from '@/integrations/celestiaAtlas/handoff';
import {
  dsoContainerDecDegrees,
  dsoContainerName,
  dsoContainerPositionAngle,
  dsoContainerRaDegrees,
  dsoTargetFingerprint,
} from '@/utils/sequenceTargets';

export function useSkyAtlas() {
  const store = apiStore();
  const framingStore = useFramingStore();
  const toastStore = useToastStore();
  const { t } = useI18n();

  function show(plan) {
    store.skyAtlasPlan = plan;
    store.showSkyAtlas = true;
  }

  /**
   * Opens the atlas on a target from createAtlasTarget() or on a list of mosaic panels. Rotation
   * and mosaic always come from it, never from the target shown before, and it becomes the chosen
   * target of the app (framingStore.chosenTarget). null reports the target as unusable. Returns
   * whether the atlas was opened.
   */
  function openAtlas(plan) {
    if (plan?.panels) {
      // Which of the panels is meant is only known once one of them is tapped.
      framingStore.selectedItem = null;
    } else if (plan) {
      const { raDeg, decDeg } = plan.coordinates;
      framingStore.chooseTarget({ Name: plan.name, RA: raDeg, Dec: decDeg });
    }
    return openPlan(plan);
  }

  function openPlan(plan) {
    if (!plan) {
      toastStore.showToast({
        type: 'error',
        title: t('components.celestiaAtlas.openInAtlas'),
        message: t('components.celestiaAtlas.invalidTarget'),
      });
      return false;
    }
    framingStore.isMosaicMode = Boolean(plan.mosaic);
    if (plan.mosaic) {
      framingStore.mosaicCols = plan.mosaic.columns;
      framingStore.mosaicRows = plan.mosaic.rows;
      framingStore.mosaicOverlap = plan.mosaic.overlapPercent;
      framingStore.mosaicPreserveAlignment = plan.mosaic.preserveAlignment;
    }
    show(plan);
    return true;
  }

  /** Opens the atlas on what the framing store holds (framing assistant, target search). */
  function openFramingTarget() {
    const { RAangle: raDeg, DECangle: decDeg, selectedItem } = framingStore;
    // Nothing chosen or completely typed in yet: the atlas opens where it was.
    if (!framingStore.hasPosition && !selectedItem) {
      show(null);
      return true;
    }
    // An object that was chosen before keeps its catalogue data, typed coordinates have none.
    const open = selectedItem ? openPlan : openAtlas;
    return open(
      createAtlasTarget({
        name: selectedItem?.Name,
        raDeg,
        decDeg,
        positionAngle: framingStore.rotationAngle,
        mosaic: framingStore.isMosaicMode
          ? {
              columns: framingStore.mosaicCols,
              rows: framingStore.mosaicRows,
              overlapPercent: framingStore.mosaicOverlap,
              preserveAlignment: framingStore.mosaicPreserveAlignment,
            }
          : null,
      })
    );
  }

  /**
   * Opens a DSO container of the sequence for editing its framing. Nothing is written until the
   * user applies the change in the atlas (sequenceV2Store.applyDsoTargetEdit). The framing store
   * stays untouched, so the atlas is as before once the edit is over.
   */
  function editSequenceTarget(container) {
    const plan = createAtlasTarget({
      name: dsoContainerName(container),
      raDeg: dsoContainerRaDegrees(container),
      decDeg: dsoContainerDecDegrees(container),
      positionAngle: dsoContainerPositionAngle(container),
    });
    if (!plan || !container?.Id) return openPlan(null);
    show({
      ...plan,
      edit: {
        id: container.Id,
        fingerprint: dsoTargetFingerprint(container),
        scrollY: window.scrollY,
      },
    });
    return true;
  }

  return { openAtlas, openFramingTarget, editSequenceTarget };
}

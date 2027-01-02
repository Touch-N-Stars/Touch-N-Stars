// The target the mount was last sent to from the app (sky atlas, framing), offered as the next
// target of the sequence - so nobody has to search the object they have just centered once more.
import { computed } from 'vue';
import { useFramingStore } from '@/store/framingStore';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { degreesToDMS, degreesToHMS } from '@/utils/utils';

export function usePlanTarget() {
  const framingStore = useFramingStore();
  const sequenceV2Store = useSequenceV2Store();

  // { name, ra, dec } in degrees, null without one
  const planTarget = computed(() => {
    const last = framingStore.lastTarget;
    if (!last || !Number.isFinite(last.ra) || !Number.isFinite(last.dec)) return null;
    return {
      ...last,
      name: last.name || `RA ${degreesToHMS(last.ra)} Dec ${degreesToDMS(last.dec)}`,
    };
  });

  /** Writes the target into the DSO container `id`; the result of setDsoTarget(). */
  function applyPlanTarget(id) {
    const { name, ra, dec } = planTarget.value;
    return sequenceV2Store.setDsoTarget(id, name, ra, dec, framingStore.rotationAngle);
  }

  return { planTarget, applyPlanTarget };
}

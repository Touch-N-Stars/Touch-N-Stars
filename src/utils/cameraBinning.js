import { computed, ref } from 'vue';
import i18n from '@/i18n';
import apiService from '@/services/apiService';
import liveState from '@/services/rig/liveState';
import { wait } from '@/utils/utils';

const SETTLE_MS = 800;
const ATTEMPTS = 3;

const changes = ref(0);
/** While the binning changes, from wherever: a picture taken now may get one axis only. */
export const binningChanging = computed(() => changes.value > 0);

/**
 * Sets the binning of the camera ("2x2") and makes sure it got there. With INDI cameras on PINS the
 * first call changes one axis only and 1x1 becomes 1x2, although it answers "Binning set"; the
 * same call once more completes it. Over v3 the plugin waits for the driver and answers with the
 * outcome, so there one call is enough.
 * @returns the backend's answer, that of the first call that was refused; also a refusal when the
 *   camera still reports another binning in the end
 */
export async function setCameraBinning(mode) {
  changes.value++;
  try {
    return await setAndCheck(mode);
  } finally {
    changes.value--;
  }
}

async function setAndCheck(mode) {
  if (liveState.takesCommands('camera')) return apiService.setBinningMode(mode);
  let actual;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const response = await apiService.setBinningMode(mode);
    if (response?.Success === false) return response;
    await wait(SETTLE_MS);
    const info = (await apiService.cameraAction('info'))?.Response;
    // Without a reading there is nothing to repeat for
    if (!info?.BinX) return response;
    actual = `${info.BinX}x${info.BinY}`;
    if (actual === mode) return response;
  }
  console.warn(`[setCameraBinning] The camera did not take ${mode}, it is at ${actual}`);
  const Error = i18n.global.t('components.backendErrors.binningNotTaken', { mode, actual });
  return { Success: false, Error };
}

import { computed, reactive, watch } from 'vue';
import { STRAY_TAP_MS } from '@/composables/useSlewStop';

// Some buttons only do something and leave their dialog open. One that was closed leaves the list
// well before this.
export const STILL_OPEN_MS = 3000;

// Shared by the windows for dialogs and for message boxes: when one goes, the other can come to
// light under the same finger.
const answered = reactive(new Set());
let changedAt = -Infinity;

/**
 * A dialog from v3 stays on screen for a moment after it was answered, and the next one takes its
 * place without a warning. This keeps a second tap from answering either of them. Dialogs of the
 * old ways are not affected.
 * @param {import('vue').ComputedRef<object>} dialog the one on screen
 */
export function useDialogTaps(dialog) {
  const id = computed(() => dialog.value?.v3?.id);
  watch(id, () => (changedAt = Date.now()), { flush: 'sync' });

  const isAnswered = computed(() => answered.has(id.value));

  /**
   * @param {() => Promise<boolean>} command resolves to false if it failed and can be tried again
   * @returns {Promise<boolean>} false for a tap that was ignored
   */
  async function tap(command) {
    // Absolute: the clock of the device can have been set back.
    const isStray = Math.abs(Date.now() - changedAt) < STRAY_TAP_MS;
    if (isAnswered.value || isStray) return false;
    const tapped = id.value;
    answered.add(tapped);
    let isDone = false;
    try {
      isDone = await command();
    } finally {
      if (isDone) setTimeout(() => answered.delete(tapped), STILL_OPEN_MS);
      else answered.delete(tapped);
    }
    return true;
  }

  return { isAnswered, tap };
}

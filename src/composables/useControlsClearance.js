// Tells the minimized window button (Modal) how much room the fixed controls of a page take at the
// lower right, so the button moves out of their way instead of covering one of them.
import { onBeforeUnmount, watchEffect } from 'vue';
import { useElementSize } from '@vueuse/core';

const HEIGHT = '--page-controls-height';
const WIDTH = '--page-controls-width';

/**
 * @param {import('vue').Ref<HTMLElement|null>} element - the controls
 * @param {import('vue').Ref<boolean>} isColumn - they stand at the right edge, not at the bottom
 */
export function useControlsClearance(element, isColumn) {
  const { width, height } = useElementSize(element, undefined, { box: 'border-box' });
  const root = document.documentElement.style;
  watchEffect(() => {
    root.setProperty(HEIGHT, `${isColumn.value ? 0 : height.value}px`);
    root.setProperty(WIDTH, `${isColumn.value ? width.value : 0}px`);
  });
  onBeforeUnmount(() => {
    root.removeProperty(HEIGHT);
    root.removeProperty(WIDTH);
  });
}

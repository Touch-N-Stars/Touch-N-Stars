import { nextTick, ref } from 'vue';
import { useBackButton } from '@/composables/useBackButton';

/**
 * A page that starts with an overview (OverviewNav) and opens one entry at a time in its place,
 * or beside it where there is room (`twoPanes`). Keeps the scroll position of the overview and
 * takes the Android back button while an entry covers it.
 */
export function useOverview(root, { twoPanes, covered = () => false, initial = null }) {
  const opened = ref(initial);
  let overviewScroll = 0;

  // The page itself, or the sheet or dialog it is shown in
  function scroller() {
    let node = root.value?.parentElement;
    while (node && node !== document.body) {
      const { overflowY } = getComputedStyle(node);
      if (['auto', 'scroll'].includes(overflowY) && node.scrollHeight > node.clientHeight) {
        return node;
      }
      node = node.parentElement;
    }
    return document.scrollingElement;
  }

  async function open(id) {
    if (!twoPanes() && opened.value === null) overviewScroll = scroller().scrollTop;
    opened.value = id;
    await nextTick();
    scroller().scrollTop = 0;
  }

  async function close() {
    opened.value = null;
    await nextTick();
    scroller().scrollTop = overviewScroll;
  }

  // `covered(id)`: something else (search results) is shown in place of the entry. It gets the id,
  // because this runs before the caller has `opened`.
  useBackButton(() => !twoPanes() && opened.value !== null && !covered(opened.value), close);

  return { opened, open, close };
}

import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import i18n from '@/i18n';
import { useProgressStore } from '@/store/progressStore';
import { guiderStatusText } from '@/utils/guiderStatusText';
import {
  APPEAR_MS,
  createCalmValue,
  listActivities,
  pickActivity,
  stepKey,
} from '@/utils/activity';

// N.I.N.A. sends its own texts in its language, only those of the built-in guider are English. They
// are told by their form: the source is "Guider", "Dither" or a sequence step in N.I.N.A.'s language.
function runningActivities(progressStore) {
  return listActivities(progressStore.progresses).map((activity) => {
    const lines = activity.lines.map((line) => ({
      ...line,
      text: guiderStatusText(i18n.global.t, line.text),
    }));
    return { ...activity, lines };
  });
}

/** The current action for the status bar, null while nothing runs. */
export function useCurrentActivity() {
  const progressStore = useProgressStore();
  const current = shallowRef(null);
  const calm = createCalmValue({
    keyOf: ({ source, text }) => stepKey(source, text),
    onChange: (value) => (current.value = value),
  });

  watch(() => pickActivity(runningActivities(progressStore)), calm.push, {
    immediate: true,
  });
  onScopeDispose(calm.stop);

  return current;
}

/** Everything that runs at the same time, one entry per source. */
export function useActivityList() {
  const progressStore = useProgressStore();
  const shown = ref({});
  const calmBySource = new Map();
  const ending = new Set();

  function calmFor(source) {
    if (!calmBySource.has(source)) {
      const calm = createCalmValue({
        appearMs: APPEAR_MS,
        keyOf: ({ lines }) => stepKey(source, lines.map((line) => line.text).join('|')),
        onChange: (activity) => {
          if (activity) shown.value[source] = activity;
          else delete shown.value[source];
        },
      });
      calmBySource.set(source, calm);
    }
    return calmBySource.get(source);
  }

  watch(
    () => runningActivities(progressStore),
    (activities) => {
      const running = new Set(activities.map((activity) => activity.source));
      activities.forEach((activity) => calmFor(activity.source).push(activity));
      calmBySource.forEach((calm, source) => {
        // Only on the way out: a second push would start the waiting time again
        if (!running.has(source) && !ending.has(source)) {
          ending.add(source);
          calm.push(null);
        }
      });
      running.forEach((source) => ending.delete(source));
    },
    { immediate: true }
  );
  onScopeDispose(() => calmBySource.forEach((calm) => calm.stop()));

  return computed(() => Object.values(shown.value));
}

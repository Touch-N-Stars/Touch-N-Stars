import { computed, ref, watch } from 'vue';

// Keep the capture time visible after stopping without repainting a static frame every second.
export function useFrameTime(timestamp, stopped, active, formatAge) {
  const captured = computed(() => Date.parse(timestamp()));
  const now = ref(Date.now());
  watch(
    () => active() && !stopped() && Number.isFinite(captured.value),
    (running, _, onCleanup) => {
      if (!running) return;
      now.value = Date.now();
      const timer = setInterval(() => {
        now.value = Date.now();
      }, 1000);
      onCleanup(() => clearInterval(timer));
    },
    { immediate: true }
  );
  return computed(() => {
    const ms = captured.value;
    if (!Number.isFinite(ms)) return '';
    if (stopped()) return new Date(ms).toLocaleTimeString();
    return formatAge(Math.max(0, Math.round((now.value - ms) / 1000)));
  });
}

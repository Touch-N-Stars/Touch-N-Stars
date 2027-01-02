<template>
  <div class="flex flex-col w-full gap-1">
    <div class="flex items-baseline justify-between">
      <p class="text-xs sm:text-sm min-w-0 font-medium text-content-faint">
        {{ $t('components.mount.control.slewRate') }}
      </p>
      <p v-if="currentLabel" class="text-xs sm:text-sm text-accent font-medium">
        {{ currentLabel }}
      </p>
    </div>

    <!-- Discrete: driver-provided named steps (e.g. Guide / Center / Find / Max) -->
    <div v-if="kind === 'discrete'" class="relative pt-3 pb-5">
      <div
        class="absolute top-1/2 left-0 right-0 h-1 bg-surface-3 rounded-full -translate-y-1/2"
      ></div>
      <div
        class="absolute top-1/2 left-0 h-1 bg-accent-action rounded-full -translate-y-1/2 pointer-events-none"
        :style="{ width: `${trackFillPercent}%` }"
      ></div>
      <div
        v-for="i in options.length"
        :key="`tick-${i}`"
        class="absolute top-1/2 w-px h-2 bg-content-faint -translate-y-1/2 pointer-events-none"
        :style="{ left: `${ratioPercent(i - 1)}%` }"
      ></div>
      <div
        class="absolute top-1/2 w-2 h-6 rounded-md bg-accent -translate-y-1/2 -translate-x-1/2 pointer-events-none shadow-lg"
        :style="{ left: `${trackFillPercent}%` }"
      ></div>
      <input
        type="range"
        :aria-label="$t('components.mount.control.slewRate')"
        min="0"
        :max="Math.max(0, options.length - 1)"
        step="1"
        :value="discreteIndex"
        @input="onDiscreteInput"
        class="absolute w-full top-1/2 -translate-y-1/2 h-8 appearance-none bg-transparent cursor-pointer slider-input"
      />
    </div>

    <!-- Continuous: numeric °/s range provided by the driver -->
    <div v-else-if="kind === 'continuous'" class="relative pt-3 pb-5">
      <div
        class="absolute top-1/2 left-0 right-0 h-1 bg-surface-3 rounded-full -translate-y-1/2"
      ></div>
      <div
        class="absolute top-1/2 left-0 h-1 bg-accent-action rounded-full -translate-y-1/2 pointer-events-none"
        :style="{ width: `${trackFillPercent}%` }"
      ></div>
      <div
        class="absolute top-1/2 w-2 h-6 rounded-md bg-accent -translate-y-1/2 -translate-x-1/2 pointer-events-none shadow-lg"
        :style="{ left: `${trackFillPercent}%` }"
      ></div>
      <input
        type="range"
        :aria-label="$t('components.mount.control.slewRate')"
        :min="capability.Min"
        :max="capability.Max"
        :step="continuousStep"
        :value="continuousValue"
        @input="onContinuousInput"
        class="absolute w-full top-1/2 -translate-y-1/2 h-8 appearance-none bg-transparent cursor-pointer slider-input"
      />
    </div>

    <!-- No rate control exposed by the driver ('none'), or none known yet ('unavailable') -->
    <p v-else class="text-xs text-content-faint italic py-2">
      {{
        kind === 'none'
          ? $t('components.mount.control.slewRateDriverControlled')
          : store.mountInfo?.Connected
            ? $t('components.mount.control.slewRateNotReported')
            : $t('components.mount.control.slewRateUnavailable')
      }}
    </p>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue';
import { useSettingsStore } from '@/store/settingsStore';
import { useMountStore } from '@/store/mountStore';
import { apiStore } from '@/store/store';
import apiService from '@/services/apiService';
import { useSimpleMode } from '@/composables/useSimpleMode';

const settingsStore = useSettingsStore();
const { active: simpleModeActive } = useSimpleMode();
const mountStore = useMountStore();
const store = apiStore();

// 'unavailable' until the capability is fetched and after a failed fetch (no mount connected, or a
// connected one whose rates cannot be read);
// 'none' only when the driver itself offers no rate control.
const kind = ref('unavailable');
const capability = ref({ Kind: 'None', Options: [], Min: 0, Max: 0, Step: 0, Unit: '°/s' });
const discreteIndex = ref(0);
const continuousValue = ref(0);

let postTimer = null;
// Guards the capability GET against a slider input that lands while it is in flight:
// loadCapability() drops its own response once activeLoad no longer matches its id.
let loadSeq = 0;
let activeLoad = 0;

const options = computed(() => capability.value?.Options ?? []);
const continuousStep = computed(() => capability.value?.Step || 0.1);

function normalizeKind(k) {
  // Tolerate both numeric (Swan enum) and string serialization.
  if (k === 1 || k === 'Discrete') return 'discrete';
  if (k === 2 || k === 'Continuous') return 'continuous';
  return 'none';
}

function ratioPercent(idx) {
  const maxIdx = Math.max(1, options.value.length - 1);
  return (idx / maxIdx) * 100;
}

const trackFillPercent = computed(() => {
  if (kind.value === 'discrete') {
    return ratioPercent(discreteIndex.value);
  }
  if (kind.value === 'continuous') {
    const { Min, Max } = capability.value;
    if (Max <= Min) return 0;
    return ((continuousValue.value - Min) / (Max - Min)) * 100;
  }
  return 0;
});

const currentLabel = computed(() => {
  if (kind.value === 'discrete') {
    return options.value[discreteIndex.value]?.Label ?? '';
  }
  if (kind.value === 'continuous') {
    return `${Number(continuousValue.value).toFixed(2)} ${capability.value.Unit || '°/s'}`;
  }
  return '';
});

async function loadCapability() {
  const loadId = ++loadSeq;
  activeLoad = loadId;
  try {
    const data = await apiService.getMountSlewRates();
    // The user picked a rate while this GET was in flight (or a newer load started):
    // their choice owns the slider now, so the stale response must neither reset it
    // nor write the old rate back to the driver.
    if (activeLoad !== loadId) return;
    if (!data?.Success || !data.Response) {
      kind.value = 'unavailable';
      return;
    }
    const cap = data.Response;
    capability.value = cap;
    kind.value = normalizeKind(cap.Kind);

    // Simple mode, until the rate was picked once: the fastest step. Otherwise the controller's
    // own rate wins, and OnStepX reports what it last used - 20x in the field test, which
    // moved the mount so slowly that a beginner took it for stuck.
    const preferFastest = simpleModeActive.value && !settingsStore.mount.slewRateChosen;

    if (kind.value === 'discrete') {
      // Prefer the driver's current selection, fall back to the persisted choice.
      const selected = cap.Options.findIndex((o) => o.IsSelected);
      const stored = settingsStore.mount.slewRateIndex;
      const idx = preferFastest ? cap.Options.length - 1 : selected >= 0 ? selected : stored;
      discreteIndex.value = Math.min(Math.max(0, idx ?? 0), Math.max(0, cap.Options.length - 1));
      assertRateOnDriver({ index: discreteIndex.value });
    } else if (kind.value === 'continuous') {
      const stored = settingsStore.mount.slewRate;
      const v = preferFastest ? cap.Max : (cap.CurrentValue ?? stored ?? cap.Min);
      continuousValue.value = Math.min(Math.max(cap.Min, v), cap.Max);
      assertRateOnDriver({ value: continuousValue.value });
    }
  } catch {
    if (activeLoad !== loadId) return;
    // Mount not connected or its rates not readable; the hint tells which.
    kind.value = 'unavailable';
    capability.value = { Kind: 'None', Options: [], Min: 0, Max: 0, Step: 0, Unit: '°/s' };
  }
}

function onDiscreteInput(event) {
  const idx = parseInt(event.target.value, 10);
  discreteIndex.value = idx;
  settingsStore.mount.slewRateIndex = idx;
  settingsStore.mount.slewRateChosen = true;
  settingsStore.saveMountSettings();
  postRate({ index: idx });
}

function onContinuousInput(event) {
  const value = parseFloat(event.target.value);
  continuousValue.value = value;
  settingsStore.mount.slewRate = value;
  settingsStore.mount.slewRateChosen = true;
  settingsStore.saveMountSettings();
  postRate({ value });
}

// Some INDI drivers (confirmed: ZWO AM3/AM5) only push the rate to the mount once they
// receive a TELESCOPE_SLEW_RATE write. In PINS mode the move command carries the direction
// only, so without this the mount does not move until the user has touched the slider once.
// Re-asserting the rate the driver already reports is a no-op for every other driver.
function assertRateOnDriver(selection) {
  apiService
    .setMountSlewRate(selection)
    .catch((e) => console.error('setMountSlewRate (initial assert) failed', e));
}

function postRate(selection) {
  // A running capability GET must not overwrite what the user just selected.
  activeLoad = 0;
  // Debounce so dragging the slider doesn't flood the driver with switch changes.
  if (postTimer) clearTimeout(postTimer);
  postTimer = setTimeout(() => {
    apiService
      .setMountSlewRate(selection)
      .catch((e) => console.error('setMountSlewRate failed', e));
  }, 250);
}

onMounted(loadCapability);

// Re-fetch when the mount control socket (re)connects, e.g. after connecting the mount.
watch(
  () => mountStore.wsIsConnected,
  (connected) => {
    if (connected) loadCapability();
  }
);

// Re-fetch when the mount connects or disconnects while the page is open.
watch(
  () => store.mountInfo?.Connected,
  () => loadCapability()
);

onBeforeUnmount(() => {
  if (postTimer) clearTimeout(postTimer);
});
</script>

<style scoped>
.slider-input {
  -webkit-appearance: none;
  appearance: none;
}

.slider-input::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
}

.slider-input::-moz-range-thumb {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
  border: none;
}

.slider-input::-webkit-slider-runnable-track {
  background: transparent;
  height: 8px;
  border: none;
}

.slider-input::-moz-range-track {
  background: transparent;
  border: none;
}
</style>

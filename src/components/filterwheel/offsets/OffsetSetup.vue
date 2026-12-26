<template>
  <div class="flex flex-col gap-3">
    <section class="tns-card flex flex-col gap-2">
      <NumberInputPicker
        v-model="loops"
        :label="$t('plugins.filterOffset.iterations')"
        labelKey="plugins.filterOffset.iterations"
        :min="1"
        :max="20"
        :step="1"
        :useDefaultSentinel="false"
        inputId="filter-offset-loops"
      />
      <!-- Outliers can only be told from three measurements on -->
      <p v-if="loops < 3" class="text-xs text-status-warn">
        {{ $t('plugins.filterOffset.tooFewIterations') }}
      </p>
    </section>

    <section class="tns-card flex flex-col gap-2">
      <h2 class="tns-section-title">{{ $t('plugins.filterOffset.selectFilters') }}</h2>
      <p v-if="!filters.length" class="text-sm text-content-muted">
        {{ $t('plugins.filterOffset.noFilters') }}
      </p>
      <ul v-else class="divide-y divide-line">
        <li v-for="filter in filters" :key="filter.Position">
          <label class="flex min-h-touch items-center gap-3 text-sm text-content">
            <input
              type="checkbox"
              class="h-5 w-5 shrink-0 accent-accent"
              :checked="!leftOut.has(filter.Position)"
              @change="toggle(filter.Position)"
            />
            <span class="w-5 shrink-0 text-content-faint tabular-nums">
              {{ filter.Position + 1 }}
            </span>
            <span class="min-w-0 break-words">{{ filter.Name }}</span>
          </label>
        </li>
      </ul>
      <p v-if="positions.length < 2" class="text-xs text-status-warn">
        {{ $t('plugins.filterOffset.minTwoFilters') }}
      </p>
    </section>

    <section v-if="missing.length" class="tns-card flex flex-col gap-3">
      <div v-for="{ device, nameKey } in missing" :key="device" class="flex flex-col gap-2">
        <p class="text-sm text-status-warn">
          {{
            $t('plugins.filterOffset.notConnected', {
              device: $t(`plugins.filterOffset.${nameKey}`),
            })
          }}
        </p>
        <ConnectDevice :device="device" compact />
      </div>
    </section>

    <div class="tns-action-bar bg-ground!">
      <button
        type="button"
        class="tns-btn-primary"
        :disabled="busy || positions.length < 2 || missing.length > 0"
        data-testid="filter-offsets-start"
        @click="$emit('start', loops, positions)"
      >
        <Spinner v-if="busy" size="sm" />
        {{ $t('plugins.filterOffset.start') }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import ConnectDevice from '@/components/equipment/ConnectDevice.vue';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import { apiStore } from '@/store/store';

const props = defineProps({
  // Of the profile, in the order of the wheel
  filters: { type: Array, required: true },
  busy: { type: Boolean, default: false },
});
defineEmits(['start']);

const store = apiStore();
const loops = ref(3);

// Those left out, not those chosen: a filter that shows up later is measured too
const leftOut = ref(new Set());
const positions = computed(() =>
  props.filters.map(({ Position }) => Position).filter((position) => !leftOut.value.has(position))
);
function toggle(position) {
  if (!leftOut.value.delete(position)) leftOut.value.add(position);
}

const missing = computed(() =>
  [
    { device: 'camera', connected: store.isCameraConnected, nameKey: 'deviceCamera' },
    { device: 'focuser', connected: store.isFocuserConnected, nameKey: 'deviceFocuser' },
    { device: 'filter', connected: store.isFilterConnected, nameKey: 'deviceFilterWheel' },
  ].filter(({ connected }) => !connected)
);
</script>

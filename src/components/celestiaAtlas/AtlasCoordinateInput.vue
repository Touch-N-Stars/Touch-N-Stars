<template>
  <form class="space-y-2 rounded-md bg-surface-1 p-3 text-content" @submit.prevent="submit">
    <div class="text-sm font-medium">J2000</div>
    <label class="block text-sm">
      RA (h) · 0 ≤ RA &lt; 24
      <input
        ref="raInput"
        v-model="ra"
        class="tns-input w-full"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="off"
        spellcheck="false"
        required
        placeholder="05:35:17.3"
        :aria-invalid="!!ra && raDeg === null"
      />
    </label>
    <label class="block text-sm">
      Dec (°) · −90 ≤ Dec ≤ +90
      <input
        v-model="dec"
        class="tns-input w-full"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="off"
        spellcheck="false"
        required
        placeholder="-05:23:28"
        :aria-invalid="!!dec && decDeg === null"
      />
    </label>
    <p v-if="ra && raDeg === null" role="alert" class="text-sm text-status-danger">
      {{
        $t('components.celestiaAtlas.invalidCoordinate', {
          axis: 'RA',
          example: '05:35:17.3 / 5.58814',
        })
      }}
    </p>
    <p v-if="dec && decDeg === null" role="alert" class="text-sm text-status-danger">
      {{
        $t('components.celestiaAtlas.invalidCoordinate', {
          axis: 'Dec',
          example: '-05:23:28 / -5.39111',
        })
      }}
    </p>
    <button
      class="tns-btn-primary disabled:opacity-50"
      type="submit"
      :disabled="raDeg === null || decDeg === null"
    >
      {{ $t('components.celestiaAtlas.selectCoordinates') }}
    </button>
  </form>
</template>

<script setup>
import { computed, ref } from 'vue';
import { parseCoordinate } from '@/integrations/celestiaAtlas/coordinateInput.js';

const emit = defineEmits(['select']);
const raInput = ref(null);
defineExpose({ focus: () => raInput.value?.focus() });
const ra = ref('');
const dec = ref('');
const raDeg = computed(() => parseCoordinate(ra.value, 'ra'));
const decDeg = computed(() => parseCoordinate(dec.value, 'dec'));

function submit() {
  if (raDeg.value === null || decDeg.value === null) return;
  emit('select', {
    id: `J2000-${raDeg.value}-${decDeg.value}`,
    name: `RA ${ra.value.trim()} Dec ${dec.value.trim()}`,
    coordinates: {
      raDeg: raDeg.value,
      decDeg: decDeg.value,
      frame: 'J2000',
      epochJulianYear: 2000,
    },
  });
}
</script>

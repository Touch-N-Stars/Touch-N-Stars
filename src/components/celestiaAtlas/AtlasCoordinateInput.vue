<template>
  <form class="space-y-2 rounded-md bg-surface-1 p-3 text-content" @submit.prevent="submit">
    <SegmentTabs
      v-if="site"
      v-model="mode"
      :tabs="[
        { value: 'raDec', label: 'RA/Dec (J2000)' },
        { value: 'altAz', label: 'Alt/Az' },
      ]"
    />
    <div v-else class="text-sm font-medium">J2000</div>
    <template v-if="mode === 'raDec'">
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
    </template>
    <template v-else>
      <label v-for="axis in ['alt', 'az']" :key="axis" class="block text-sm">
        {{ axis === 'alt' ? 'Alt (°) · 0 ≤ Alt ≤ 90' : 'Az (°) · 0 ≤ Az < 360' }}
        <input
          v-model="altAz[axis]"
          class="tns-input w-full"
          inputmode="decimal"
          autocomplete="off"
          required
          :data-testid="`atlas-${axis}`"
          :placeholder="axis === 'alt' ? '45.5' : '180'"
          :aria-invalid="!!altAz[axis] && !altAzValid[axis]"
        />
      </label>
    </template>
    <button class="tns-btn-primary disabled:opacity-50" type="submit" :disabled="!usable">
      {{ $t('components.celestiaAtlas.selectCoordinates') }}
    </button>
  </form>
</template>

<script setup>
import { computed, reactive, ref } from 'vue';
import SegmentTabs from '@/components/helpers/SegmentTabs.vue';
import { apiStore } from '@/store/store';
import { altAzToEquatorial } from '@/utils/astronomy';
import { parseAngleInput } from '@/utils/utils';
import { parseCoordinate } from '@/integrations/celestiaAtlas/coordinateInput.js';

const props = defineProps({
  /** The time the atlas shows, in UTC ms */
  getUtcMs: { type: Function, default: () => Date.now() },
});
const emit = defineEmits(['select']);
const raInput = ref(null);
defineExpose({ focus: () => raInput.value?.focus() });
const ra = ref('');
const dec = ref('');
const raDeg = computed(() => parseCoordinate(ra.value, 'ra'));
const decDeg = computed(() => parseCoordinate(dec.value, 'dec'));

// Alt/Az needs a place on Earth and means the sky the atlas shows, not the time of the clock
const site = computed(() => {
  const settings = apiStore().profileInfo?.AstrometrySettings;
  const latitude = Number(settings?.Latitude ?? NaN);
  const longitude = Number(settings?.Longitude ?? NaN);
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null;
});
const mode = ref('raDec');
const altAz = reactive({ alt: '', az: '' });
const altDeg = computed(() => parseAngleInput(altAz.alt));
const azDeg = computed(() => parseAngleInput(altAz.az));
const altAzValid = computed(() => ({
  alt: altDeg.value !== null && altDeg.value >= 0 && altDeg.value <= 90,
  az: azDeg.value !== null && azDeg.value >= 0 && azDeg.value < 360,
}));
const usable = computed(() =>
  mode.value === 'raDec'
    ? raDeg.value !== null && decDeg.value !== null
    : Boolean(site.value) && altAzValid.value.alt && altAzValid.value.az
);

function submit() {
  if (!usable.value) return;
  const typed =
    mode.value === 'raDec'
      ? {
          name: `RA ${ra.value.trim()} Dec ${dec.value.trim()}`,
          raDeg: raDeg.value,
          decDeg: decDeg.value,
        }
      : {
          name: `Alt ${altAz.alt.trim()}° Az ${altAz.az.trim()}°`,
          ...altAzToEquatorial(
            altDeg.value,
            azDeg.value,
            new Date(props.getUtcMs()),
            site.value.latitude,
            site.value.longitude
          ),
        };
  emit('select', {
    id: `J2000-${typed.raDeg}-${typed.decDeg}`,
    name: typed.name,
    coordinates: {
      raDeg: typed.raDeg,
      decDeg: typed.decDeg,
      frame: 'J2000',
      epochJulianYear: 2000,
    },
  });
}
</script>

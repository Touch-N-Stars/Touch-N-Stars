<template>
  <section class="tns-card">
    <div class="flex items-end gap-2">
      <NumberInputPicker
        v-model="azimuth"
        class="min-w-0 flex-1"
        :label="$t('components.dome.control.slew_label')"
        labelKey="components.dome.control.slew_label"
        :min="0"
        :max="360"
        :step="1"
        :decimalPlaces="0"
        :useDefaultSentinel="false"
        labelPosition="top"
        wrapperClass="w-full"
        inputId="dome-azimuth"
      />
      <button
        type="button"
        class="tns-btn-secondary w-auto!"
        :disabled="pending || store.domeInfo.Slewing || !Number.isFinite(azimuth)"
        @click="$emit('slew', azimuth)"
      >
        {{ $t('components.dome.control.slew') }}
      </button>
    </div>
    <p v-if="store.domeInfo.IsFollowing" class="mt-2 text-xs text-content-muted">
      {{ $t('components.dome.slew_ends_follow') }}
    </p>
  </section>
</template>

<script setup>
import { ref } from 'vue';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';
import { apiStore } from '@/store/store';
import { domeAzimuth } from '@/utils/domeState';

defineProps({ pending: { type: Boolean, default: false } });
defineEmits(['slew']);

const store = apiStore();
const azimuth = ref(Math.round(domeAzimuth(store.domeInfo) ?? 0));
</script>

<template>
  <ItemShell :item="item">
    <template #summary>
      <span class="text-xs text-content-muted">{{ trackingLabel }}</span>
    </template>

    <template #editor="{ save }">
      <div class="seq-field-row">
        <label class="tns-label shrink-0">{{
          $t('components.sequence.items.setTracking.trackingMode')
        }}</label>
        <select
          class="tns-select-compact ml-auto w-36 md:w-40"
          :value="trackingMode"
          @change="save('TrackingMode', Number($event.target.value))"
        >
          <option :value="0">{{ $t('components.sequence.items.setTracking.sidereal') }}</option>
          <option :value="1">{{ $t('components.sequence.items.setTracking.lunar') }}</option>
          <option :value="2">{{ $t('components.sequence.items.setTracking.solar') }}</option>
          <option :value="3">{{ $t('components.sequence.items.setTracking.king') }}</option>
          <option :value="4">{{ $t('components.sequence.items.setTracking.custom') }}</option>
          <option :value="5">{{ $t('components.sequence.items.setTracking.stopped') }}</option>
        </select>
      </div>
    </template>
  </ItemShell>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import ItemShell from './ItemShell.vue';
import { TRACKING_MODE_KEYS, normalizeTrackingMode } from '@/utils/sequenceUtils';

const { t } = useI18n();

const props = defineProps({
  item: { type: Object, required: true },
});

const trackingMode = computed(() => normalizeTrackingMode(props.item.TrackingMode));

const trackingLabel = computed(() => {
  const key = TRACKING_MODE_KEYS[trackingMode.value];
  return key
    ? t(`components.sequence.items.setTracking.${key}`)
    : String(props.item.TrackingMode ?? '');
});
</script>

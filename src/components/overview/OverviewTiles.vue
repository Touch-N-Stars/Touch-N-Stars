<template>
  <div v-if="tiles.length" class="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2">
    <button
      v-for="tile in tiles"
      :key="tile.key"
      type="button"
      class="tns-stat-tile min-w-0 text-left"
      aria-haspopup="dialog"
      @click="deviceSheet.open(tile.device)"
      :class="tile.warn ? 'tns-stat-tile-warn' : ''"
    >
      <span class="tns-stat-label">{{ tile.label }}</span>
      <span class="text-lg font-bold text-content tabular-nums">{{ tile.value }}</span>
      <span v-if="tile.note" class="text-xs leading-tight text-content-muted">{{ tile.note }}</span>
    </button>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useDeviceSheetStore } from '@/store/deviceSheetStore';
import { apiStore } from '@/store/store';
import { fmt, useImagingQuality } from '@/composables/useImagingQuality';
import { formatDuration } from '@/utils/sequenceSimple';
import { clockIn } from '@/utils/sequenceProgress';

const props = defineProps({
  /** The enabled meridian flip triggers, null when the sequence is not known */
  triggers: { type: Array, default: null },
});

const { t } = useI18n();
const store = apiStore();
const deviceSheet = useDeviceSheetStore();
const { coolingQuality, coolingTarget, guideRms, guiding, guidingQuality, sensorTemp } =
  useImagingQuality();

// Later than this the flip belongs to the next night
const FLIP_AHEAD_HOURS = 12;

// A tile only shows up when its device tells something.
const tiles = computed(() => {
  const list = [];
  if (store.guiderInfo.Connected) {
    const rms = guideRms.value?.total;
    list.push({
      key: 'guiding',
      device: 'guider',
      label: t('components.simpleMode.cockpit.explain.guiding.title'),
      value: rms ? `${fmt(rms)}″` : '–',
      // Guiding has started, but there is no value yet: that is not "not running"
      note:
        guidingQuality.value.word ??
        (guiding.value ? t('components.simpleMode.guiderState.Guiding') : guidingQuality.value.now),
      warn: guidingQuality.value.level === 'poor',
    });
  }
  const hours = Number(store.mountInfo.TimeToMeridianFlip);
  if (store.mountInfo.Connected && hours > 0 && hours < FLIP_AHEAD_HOURS) {
    const missing = props.triggers?.length === 0;
    list.push({
      key: 'flip',
      device: 'mount',
      label: t('components.overview.flip'),
      value: formatDuration(hours * 3600),
      note: missing
        ? t('components.overview.flipMissing')
        : t('components.overview.flipAt', { time: clockIn(hours * 3600) }),
      warn: missing,
    });
  } else if (store.mountInfo.Connected) {
    const { AtPark, TrackingEnabled } = store.mountInfo;
    const state = store.mountIsSlewing
      ? 'slewing'
      : AtPark
        ? 'parked'
        : TrackingEnabled
          ? 'tracking'
          : 'trackingOff';
    list.push({
      key: 'mount',
      device: 'mount',
      label: t('nav.mount'),
      value: t(`components.statusBar.mount.${state}`),
      warn: state === 'trackingOff',
    });
  }
  if (coolingTarget.value !== null) {
    list.push({
      key: 'cooling',
      device: 'camera',
      label: t('components.simpleMode.cockpit.explain.cooling.title'),
      value: `${fmt(sensorTemp.value, 1)} °C`,
      note: t('components.overview.coolingTarget', { temp: coolingTarget.value }),
      warn: coolingQuality.value.level === 'poor',
    });
  }
  return list;
});
</script>

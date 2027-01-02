<template>
  <section class="tns-card" data-testid="dome-status">
    <div v-if="showShutter" class="flex items-center gap-3">
      <Spinner v-if="moving" size="sm" class="text-accent" />
      <span v-else :class="['tns-dot', dotClass]" />
      <p class="text-lg font-semibold text-content" data-testid="dome-shutter">
        {{ $t(SHUTTER_TEXTS[shutter]) }}
      </p>
    </div>
    <p class="text-sm text-content-muted" :class="{ 'mt-1': showShutter }">
      {{ details.join(' · ') }}
    </p>
    <p
      v-if="unanswered"
      class="mt-3 text-sm text-status-warn"
      role="status"
      data-testid="dome-unanswered"
    >
      {{
        ['open', 'close'].includes(unanswered)
          ? $t('components.dome.shutter_unanswered')
          : $t('components.dome.unanswered')
      }}
    </p>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import Spinner from '@/components/helpers/Spinner.vue';
import { apiStore } from '@/store/store';
import { domeAzimuth, shutterState } from '@/utils/domeState';

// The movement that was asked for but never showed, see useDomeControl()
defineProps({ unanswered: { type: String, default: null } });

const SHUTTER_TEXTS = {
  open: 'components.dome.shutter_open',
  closed: 'components.dome.shutter_close',
  opening: 'components.dome.shutter_opening',
  closing: 'components.dome.shutter_closing',
  error: 'components.dome.shutter_error',
  unknown: 'components.dome.shutter_unknown',
};

const { t } = useI18n();
const store = apiStore();

const shutter = computed(() => shutterState(store.domeInfo));
const moving = computed(() => ['opening', 'closing'].includes(shutter.value));
// A dome without a shutter has nothing to say about one
const showShutter = computed(() => store.domeInfo.CanSetShutter || shutter.value !== 'unknown');
const dotClass = computed(
  () =>
    ({ open: 'bg-status-ok', error: 'bg-status-danger', unknown: 'bg-status-warn' })[
      shutter.value
    ] ?? 'bg-content-faint'
);

const details = computed(() => {
  const dome = store.domeInfo;
  const azimuth = domeAzimuth(dome);
  return [
    azimuth !== null && `${t('components.dome.azimuth')} ${azimuth.toFixed(1)}°`,
    dome.Slewing ? t('components.dome.turning') : t('components.dome.standing'),
    dome.AtHome && t('components.dome.in_home'),
    dome.AtPark && t('components.dome.parked'),
  ].filter(Boolean);
});
</script>

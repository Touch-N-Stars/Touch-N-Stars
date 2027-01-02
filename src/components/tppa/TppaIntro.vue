<template>
  <div class="flex flex-col gap-3" data-testid="tppa-intro">
    <div class="tns-card flex flex-col gap-3 p-4 short:flex-row short:items-center">
      <TppaPoints class="short:max-w-44 short:shrink-0" />
      <ol class="flex list-decimal flex-col gap-1.5 pl-5 text-sm text-content-muted">
        <li>
          <b class="text-content">{{ t('components.tppa.intro.measure') }}</b>
          {{
            t(manual ? 'components.tppa.intro.measureManual' : 'components.tppa.intro.measureAuto')
          }}
        </li>
        <li>
          <b class="text-content">{{ t('components.tppa.intro.adjust') }}</b>
          {{ t('components.tppa.intro.adjustText') }}
        </li>
      </ol>
    </div>

    <div class="grid gap-3 short:grid-cols-2" :class="{ 'short:grid-cols-1!': !last }">
      <button
        type="button"
        class="tns-card flex w-full items-center justify-between gap-3 p-3 text-left"
        data-testid="tppa-settings"
        @click="$emit('settings')"
      >
        <span class="min-w-0">
          <span class="tns-label block">{{ t('components.tppa.settings.title') }}</span>
          <span class="block font-semibold text-content">{{ picture }}</span>
          <span class="block text-sm text-content-muted">{{ start }}</span>
        </span>
        <ChevronRightIcon class="size-5 shrink-0 text-content-muted" />
      </button>

      <div v-if="last" class="tns-card p-3" data-testid="tppa-last">
        <p class="tns-label">{{ t('components.tppa.lastResult') }}</p>
        <p
          class="font-semibold tabular-nums"
          :class="isGoodError(last.totalDeg) ? 'text-status-ok' : 'text-status-warn'"
        >
          {{ readoutValue(last.totalDeg) }}
        </p>
        <p class="text-sm text-content-muted">{{ lastTime }}</p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronRightIcon } from '@heroicons/vue/24/outline';
import TppaPoints from '@/components/tppa/TppaPoints.vue';
import { apiStore } from '@/store/store';
import { useTppaStore } from '@/store/tppaStore';
import { isGoodError, readoutValue } from '@/utils/tppaReadout';

const props = defineProps({ manual: { type: Boolean, default: false } });
defineEmits(['settings']);

const { t, locale } = useI18n();
const store = apiStore();
const tppaStore = useTppaStore();

const last = computed(() => tppaStore.lastResult);
const lastTime = computed(() =>
  new Date(last.value.at).toLocaleString(locale.value === 'cn' ? 'zh' : locale.value, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
);

// What is left empty comes from the plate solving settings of the profile, as in TPPA itself
const picture = computed(() => {
  const own = tppaStore.settings;
  const profile = store.profileInfo?.PlateSolveSettings ?? {};
  const exposure = own.ExposureTime ?? profile.ExposureTime;
  const gain = own.Gain ?? (profile.Gain >= 0 ? profile.Gain : null);
  const binning = own.Binning ?? profile.Binning;
  return [
    exposure > 0 && `${exposure} s`,
    gain !== null && `Gain ${gain}`,
    binning > 0 && `${binning}×${binning}`,
    store.filterInfo?.Connected && own.Filter,
  ]
    .filter(Boolean)
    .join(' · ');
});
const start = computed(() => {
  if (props.manual) return t('components.tppa.intro.byHand');
  return tppaStore.settings.StartFromCurrentPosition
    ? t('components.tppa.intro.startsHere')
    : t('components.tppa.intro.startsNearPole');
});
</script>

<template>
  <!-- Does anybody have to act, what runs now, and - if the sequence tells - until when -->
  <section
    class="tns-card flex flex-col gap-3"
    :class="verdict === 'danger' ? 'border-status-danger!' : ''"
  >
    <div class="flex items-center gap-2.5">
      <span class="tns-dot w-3! h-3! shrink-0" :class="VERDICT_DOT[verdict]"></span>
      <h1 class="min-w-0 flex-1 text-lg font-bold leading-tight text-content">
        {{ $t(`components.simpleMode.cockpit.verdict.${verdict}`) }}
      </h1>
      <span v-if="endText" class="shrink-0 text-sm text-content-muted tabular-nums">
        {{ endText }}
      </span>
    </div>

    <ul v-if="alerts.length" class="flex flex-col gap-2">
      <li
        v-for="alert in alerts"
        :key="alert.key"
        class="flex items-center gap-2 rounded-control border p-2 pl-3 text-sm"
        :class="alert.level === 'danger' ? 'border-status-danger' : 'border-status-warn'"
      >
        <ExclamationTriangleIcon
          class="h-5 w-5 shrink-0"
          :class="alert.level === 'danger' ? 'text-status-danger' : 'text-status-warn'"
        />
        <span class="min-w-0 flex-1 text-content">{{ alert.text }}</span>
        <button
          v-if="alert.to"
          type="button"
          class="tns-btn-secondary w-auto! shrink-0"
          @click="check(alert)"
        >
          {{ $t('components.simpleMode.cockpit.check') }}
        </button>
      </li>
    </ul>

    <div class="flex flex-col gap-1.5">
      <p v-if="target" class="font-bold text-content break-words">{{ target }}</p>
      <p class="text-sm text-content break-words">{{ stepText }}</p>
      <!-- The block that runs, not the night: how long that is depends on the loops -->
      <div v-if="blockPercent !== null" class="h-1.5 overflow-hidden rounded-full bg-surface-3">
        <div class="h-full bg-accent" :style="{ width: `${blockPercent}%` }"></div>
      </div>
      <p v-for="loop in loopTexts" :key="loop.id" class="text-xs text-content-muted break-words">
        {{ loop.text }}
      </p>
    </div>

    <OverviewNightLine
      :span="span"
      :nowMs="nowMs"
      :firstMs="firstMs"
      :endMs="timeLeft?.seconds ? nowMs + timeLeft.seconds * 1000 : null"
    />
  </section>
  <!-- What to do about a device that dropped out, right here -->
  <SimpleRigCard v-if="problemDevices.length" problemsOnly />
</template>

<script setup>
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { ExclamationTriangleIcon } from '@heroicons/vue/24/outline';
import OverviewNightLine from '@/components/overview/OverviewNightLine.vue';
import SimpleRigCard from '@/components/simpleMode/SimpleRigCard.vue';
import { useDeviceSheetStore } from '@/store/deviceSheetStore';
import { apiStore } from '@/store/store';
import { useEquipmentConnection } from '@/composables/useEquipmentConnection';
import { VERDICT_DOT, useImagingAlerts } from '@/composables/useImagingAlerts';
import { useImagingQuality } from '@/composables/useImagingQuality';
import { useNativeGuiderStore } from '@/store/nativeGuiderStore';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { DEVICES } from '@/utils/deviceSheets';
import { itemDisplayName } from '@/utils/sequenceSimple';
import { clockIn, guidingWasStarted } from '@/utils/sequenceProgress';

const props = defineProps({
  target: { type: String, default: '' },
  /** runningProgress() */
  progress: { type: Object, default: null },
  /** sequenceTimeLeft() */
  timeLeft: { type: Object, default: null },
  /** The enabled meridian flip triggers, null when the sequence is not known */
  triggers: { type: Array, default: null },
  /** nightSpan() */
  span: { type: Object, default: null },
  nowMs: { type: Number, required: true },
  /** Time of the night's first picture */
  firstMs: { type: Number, default: null },
});
// Whether the card has to come first on a phone, before the picture
const emit = defineEmits(['verdict']);

const { t } = useI18n();
const store = apiStore();
const sequenceV2Store = useSequenceV2Store();
const { problemDevices } = useEquipmentConnection();
const quality = useImagingQuality();
const { activity, guiding, guidingPaused, usesNativeGuider } = quality;

// The built-in guider reports changes over its feed; where it stands now has to be asked once
const nativeGuiderStore = useNativeGuiderStore();
watch(
  () => usesNativeGuider.value && store.guiderInfo.Connected,
  (connected) => {
    if (connected) nativeGuiderStore.refreshStatus();
  },
  { immediate: true }
);

const row = computed(() => props.progress?.row ?? null);
// NINA's flip trigger stays RUNNING from the slew to the end of the recentering
const flipping = computed(() => props.triggers?.some(({ Status }) => Status === 'RUNNING'));

const { alerts, verdict } = useImagingAlerts(quality, {
  // Only what dropped out or failed: a device left out on purpose is no problem
  lostDevices: () => problemDevices.value.length,
  notGuidingText: () =>
    store.guiderInfo.Connected &&
    row.value &&
    activity.value === 'exposing' &&
    !guiding.value &&
    !guidingPaused.value &&
    !flipping.value &&
    guidingWasStarted(sequenceV2Store.data)
      ? t('components.overview.notGuiding')
      : '',
  unsafeText: () =>
    store.safetyInfo.Connected && store.safetyInfo.IsSafe === false
      ? t('components.rigChecks.unsafe')
      : '',
});

watch(verdict, (value) => emit('verdict', value), { immediate: true });

const router = useRouter();
const deviceSheet = useDeviceSheetStore();
function check({ to }) {
  const device = DEVICES.find((entry) => entry.to === to && entry.hasSheet);
  if (device) deviceSheet.open(device.id);
  else router.push(to);
}

const C = 'components.simpleMode.cockpit';
const stepText = computed(() => {
  if (flipping.value) return t(`${C}.activity.flipping`);
  // Triggers interrupt a block without a step of their own
  if (['autofocus', 'slewing', 'calibrating'].includes(activity.value)) {
    return t(`${C}.activity.${activity.value}`);
  }
  const block = row.value;
  if (!block) {
    return props.progress
      ? itemDisplayName(props.progress.step)
      : t(`${C}.activity.${activity.value}`);
  }
  return [
    t(`${C}.exposing`, { seconds: block.exposureTime }),
    block.filterName,
    block.iterations &&
      t(`${C}.frame`, {
        frame: Math.min(block.completed + 1, block.iterations),
        frames: block.iterations,
      }),
  ]
    .filter(Boolean)
    .join(' · ');
});

const blockPercent = computed(() =>
  row.value?.iterations ? (row.value.completed / row.value.iterations) * 100 : null
);

const loopTexts = computed(() =>
  (props.progress?.loops ?? []).map(({ id, name, pass, passes, secondsLeft }) => ({
    id,
    text: [
      `${name}:`,
      [
        passes !== null && t('components.overview.pass', { pass, passes }),
        secondsLeft !== null && t('components.overview.until', { time: clockIn(secondsLeft) }),
      ]
        .filter(Boolean)
        .join(' · '),
    ].join(' '),
  }))
);

const endText = computed(() => {
  if (!props.timeLeft?.seconds) return '';
  return t(props.timeLeft.atMost ? 'components.overview.doneBy' : 'components.overview.doneAbout', {
    time: clockIn(props.timeLeft.seconds),
  });
});
</script>

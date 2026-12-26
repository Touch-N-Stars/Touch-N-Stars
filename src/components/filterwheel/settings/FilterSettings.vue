<template>
  <div class="flex flex-col gap-3">
    <section class="tns-card flex flex-col gap-2" data-testid="filter-list">
      <h2 class="tns-section-title">{{ $t('components.filterwheel.settings.title') }}</h2>
      <p v-if="!entries.length" class="text-sm text-content-muted">
        {{ $t('components.filterwheel.nofilteravailable') }}
      </p>
      <ul v-else class="divide-y divide-line">
        <li v-for="{ filter, index } in entries" :key="index">
          <button
            type="button"
            class="flex min-h-touch w-full items-center gap-3 py-2 text-left"
            :aria-expanded="openIndex === index"
            @click="openIndex = openIndex === index ? null : index"
          >
            <span class="w-5 shrink-0 text-sm text-content-faint tabular-nums">
              {{ filter.Position + 1 }}
            </span>
            <span class="min-w-0 flex-1">
              <span class="block text-sm font-semibold text-content break-words">
                {{ filter.Name }}
              </span>
              <span class="block text-xs text-content-muted tabular-nums">
                {{ summary(filter) }}
              </span>
            </span>
            <StarIcon
              v-if="usesOffsets && filter.AutoFocusFilter"
              class="h-5 w-5 shrink-0 text-accent"
              role="img"
              :aria-label="$t('components.focuser.settings.AutoFocusFilter')"
            />
            <ChevronDownIcon
              class="h-5 w-5 shrink-0 text-content-faint transition-transform"
              :class="{ 'rotate-180': openIndex === index }"
            />
          </button>
          <FilterEditor
            v-if="openIndex === index"
            :filter="filter"
            :index="index"
            :busy="busy || measurement.active.value"
            :slots="entries"
            :lockReason="lockReason"
            @swap="askSwap(index, $event)"
            @remove="askRemove(index)"
          />
        </li>
      </ul>
      <button
        type="button"
        class="tns-btn-secondary"
        :disabled="busy || measurement.active.value"
        @click="addFilter"
      >
        <PlusIcon class="h-5 w-5 shrink-0" />
        {{ $t('components.setupWizard.filterWheel.addFilter') }}
      </button>
    </section>

    <section v-if="store.profileInfo?.FocuserSettings" class="tns-card flex flex-col gap-2">
      <h2 class="tns-section-title">{{ $t('components.filterwheel.offsets.title') }}</h2>
      <!-- A measurement switches the use of the offsets off for as long as it runs -->
      <setFocuserUseFilterOffset v-if="!measurement.running.value" />
      <FilterOffsetsEntry :status="measurement.status.value" />
    </section>

    <!-- Options of the wheel itself, only from PINS -->
    <section v-if="hasDeviceSettings" class="tns-card flex flex-col gap-2">
      <h2 class="tns-section-title">{{ $t('components.filterwheel.settings.deviceSpecific') }}</h2>
      <pinsSetFilterWheelAlias />
      <pinsSetSpeed />
      <PinsSettingToggle
        v-if="filterStore.filterwheelSettings.HasTurboMode"
        device="filter"
        settingName="TurboMode"
        labelKey="components.filterwheel.settings.TurboMode"
      />
      <PinsSettingToggle
        device="filter"
        settingName="Autorun"
        labelKey="components.filterwheel.settings.Autorun"
      />
      <pinsCalibrate />
    </section>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronDownIcon, PlusIcon } from '@heroicons/vue/24/outline';
import { StarIcon } from '@heroicons/vue/24/solid';
import setFocuserUseFilterOffset from '@/components/focuser/settings/setFocuserUseFilterOffset.vue';
import PinsSettingToggle from '@/components/helpers/settings/PinsSettingToggle.vue';
import { useFilterOffsetStatus } from '@/composables/useFilterOffsetStatus';
import { useFilterList } from '@/composables/useFilterList';
import { useFilterStore } from '@/store/filterStore';
import { useSequenceStore } from '@/store/sequenceStore';
import { apiStore } from '@/store/store';
import { useToastStore } from '@/store/toastStore';
import { binningsDiffer, formatOffset, hasOwnExposure } from '@/utils/filterList';
import FilterOffsetsEntry from '../offsets/FilterOffsetsEntry.vue';
import FilterEditor from './FilterEditor.vue';
import pinsCalibrate from './pinsCalibrate.vue';
import pinsSetFilterWheelAlias from './pinsSetFilterWheelAlias.vue';
import pinsSetSpeed from './pinsSetSpeed.vue';

const { t } = useI18n();
const store = apiStore();
const filterStore = useFilterStore();
const toastStore = useToastStore();
const { entries, busy, add, remove, swap } = useFilterList();

const sequenceStore = useSequenceStore();
const measurement = useFilterOffsetStatus();
const openIndex = ref(null);

// A running sequence would go on with the wrong filter,
// and the result of a measurement belongs to the slots it was measured in
const lockReason = computed(() => {
  if (measurement.active.value) return t('components.filterwheel.offsets.locked');
  return sequenceStore.sequenceRunning || store.filterInfo.IsMoving
    ? t('components.filterwheel.settings.swapLocked')
    : '';
});

const usesOffsets = computed(() =>
  Boolean(store.profileInfo?.FocuserSettings?.UseFilterWheelOffsets)
);
const hasDeviceSettings = computed(
  () =>
    store.isPINS &&
    store.filterInfo.Connected &&
    Object.keys(filterStore.filterwheelSettings ?? {}).length > 0
);

function summary(filter) {
  const own = hasOwnExposure(filter);
  const seconds = own
    ? filter.AutoFocusExposureTime
    : store.profileInfo?.FocuserSettings?.AutoFocusExposureTime;
  const parts = [
    t('components.filterwheel.settings.offsetValue', { value: formatOffset(filter.FocusOffset) }),
  ];
  if (Number.isFinite(seconds)) {
    parts.push(
      t(`components.filterwheel.settings.${own ? 'exposureOwn' : 'exposureDefault'}`, { seconds })
    );
  }
  return parts.join(' · ');
}

async function addFilter() {
  // N.I.N.A. appends it to the list
  if (await add()) openIndex.value = Math.max(...entries.value.map(({ index }) => index));
}

async function askRemove(index) {
  const confirmed = await toastStore.showConfirmation(
    t('components.RemoveFilter.confirmTitle'),
    t('components.RemoveFilter.confirmMessage'),
    t('common.delete'),
    t('common.cancel')
  );
  if (confirmed && (await remove(index))) openIndex.value = null;
}

async function askSwap(index, otherIndex) {
  const filterAt = (wanted) => entries.value.find((entry) => entry.index === wanted).filter;
  const [filter, other] = [filterAt(index), filterAt(otherIndex)];
  const text = [
    t('components.filterwheel.settings.swapQuestion', {
      filter: filter.Name,
      position: other.Position + 1,
      other: other.Name,
      otherPosition: filter.Position + 1,
    }),
    binningsDiffer(filter, other) && t('components.filterwheel.settings.swapBinning'),
  ];
  const label = t('components.filterwheel.settings.swap');
  const confirmed = await toastStore.showConfirmation(
    label,
    text.filter(Boolean).join(' '),
    label,
    t('common.cancel')
  );
  // The question can stay open for long
  if (!confirmed || lockReason.value) return;
  if (await swap(index, otherIndex)) openIndex.value = otherIndex;
}
</script>

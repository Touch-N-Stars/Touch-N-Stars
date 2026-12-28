<template>
  <div class="space-y-3">
    <!-- Totals -->
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <div class="tns-stat-tile">
        <span class="tns-stat-label">{{ $t('components.sequence.simple.targets') }}</span>
        <span class="tns-stat-value">{{ summary.targets.length }}</span>
      </div>
      <div class="tns-stat-tile">
        <span class="tns-stat-label">{{ $t('components.sequence.simple.remaining') }}</span>
        <span class="tns-stat-value">≈ {{ formatDuration(summary.remainingSeconds) }}</span>
      </div>
      <div class="tns-stat-tile">
        <span class="tns-stat-label">{{ $t('components.sequence.simple.total') }}</span>
        <span class="tns-stat-value">{{ formatDuration(summary.totalSeconds) }}</span>
      </div>
      <div class="tns-stat-tile">
        <span class="tns-stat-label">{{ $t('components.sequence.simple.finishAt') }}</span>
        <span class="tns-stat-value">
          {{ summary.remainingSeconds ? `≈ ${formatClock(summary.endMs)}` : '–' }}
        </span>
      </div>
    </div>

    <p class="text-[11px] text-content-faint">
      {{ $t('components.sequence.simple.estimateHint') }}
    </p>

    <!-- While the sequence runs these rarely change, so they fold away and the targets come up.
         The head stays usable under the control lock: opening it edits nothing. -->
    <button
      v-if="sequenceStore.sequenceRunning"
      type="button"
      class="tns-card w-full min-h-touch py-2! flex items-center gap-2 text-left pointer-events-auto"
      :aria-expanded="settingsOpen"
      @click="settingsOpen = !settingsOpen"
    >
      <ChevronRightIcon
        class="w-4 h-4 shrink-0 text-content-muted transition-transform duration-200"
        :class="{ 'rotate-90': settingsOpen }"
        aria-hidden="true"
      />
      <span class="text-sm font-semibold text-content">
        {{ $t('components.sequence.simple.runSettings') }}
      </span>
    </button>
    <div v-show="!sequenceStore.sequenceRunning || settingsOpen" class="space-y-3">
      <!-- Switches for the global triggers and the start area -->
      <SimpleGlobalSection
        :shownElsewhere="showRefocus ? [AF_AFTER_TIME_TYPE] : []"
        @show-full="$emit('show-full')"
      />
      <SimpleStartSection @show-full="$emit('show-full')" />
      <SimpleRefocusSection v-if="showRefocus" :refocus="refocus" />
      <SimpleNightLimits
        v-if="simpleMode"
        :planSummary="summary"
        :planTimes="planTimes"
        :site="site"
        :nowMs="nowMs"
      />
    </div>

    <!-- Targets -->
    <SimpleTargetCard
      v-for="(target, index) in summary.targets"
      :key="target.container.Id"
      :target="target"
      :canMoveUp="index > 0"
      :canMoveDown="index < summary.targets.length - 1"
    />

    <div v-if="!summary.targets.length" class="tns-card space-y-3 text-center">
      <p class="text-sm text-content-faint">{{ $t('components.sequence.simple.empty') }}</p>
      <button
        type="button"
        class="tns-btn-primary"
        :disabled="!hasTargetArea || adding"
        @click="addFirstTarget"
      >
        <PlusIcon class="w-4 h-4" />
        {{
          prefillName
            ? $t('components.sequence.simple.addTargetNamed', { name: prefillName })
            : $t('components.sequence.simple.addTarget')
        }}
      </button>
    </div>

    <SimpleEndSection @show-full="$emit('show-full')" />
  </div>
</template>

<script setup>
import { usePlanSummary } from '@/composables/usePlanSummary';
import { usePlanTarget } from '@/composables/usePlanTarget';
import { usePlanTerms } from '@/composables/usePlanTerms';
import { useSimplePlanTargets } from '@/composables/useSimplePlanTargets';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronRightIcon, PlusIcon } from '@heroicons/vue/24/outline';
import SimpleEndSection from './SimpleEndSection.vue';
import SimpleGlobalSection from './SimpleGlobalSection.vue';
import SimpleNightLimits from './SimpleNightLimits.vue';
import SimpleRefocusSection from './SimpleRefocusSection.vue';
import SimpleStartSection from './SimpleStartSection.vue';
import SimpleTargetCard from './SimpleTargetCard.vue';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { useSequenceStore } from '@/store/sequenceStore';
import { useToastStore } from '@/store/toastStore';
import { findTargetAreaContainer } from '@/utils/sequenceTargets';
import { AF_AFTER_TIME_TYPE, formatClock, formatDuration } from '@/utils/sequenceSimple';

const { seqT } = usePlanTerms();
defineEmits(['show-full']);

const { t } = useI18n();
const store = useSequenceV2Store();
const { active: simpleMode, applyToTarget, focuserInProfile, refocus } = useSimplePlanTargets();
const showRefocus = computed(() => simpleMode.value && focuserInProfile.value);
const toastStore = useToastStore();
const adding = ref(false);

const sequenceStore = useSequenceStore();
const settingsOpen = ref(false);
watch(
  () => sequenceStore.sequenceRunning,
  () => (settingsOpen.value = false)
);

// The clock times count from "now". A local timer, not a backend poll: it only moves the
// start of the estimate forward while the view is open.
const nowMs = ref(Date.now());
let clockTimer = null;
onMounted(() => {
  clockTimer = setInterval(() => (nowMs.value = Date.now()), 30000);
});
onUnmounted(() => clearInterval(clockTimer));

const { planSummary: summary, planTimes, site } = usePlanSummary(nowMs);

const hasTargetArea = computed(() => findTargetAreaContainer(store.data) !== null);

const { planTarget, applyPlanTarget } = usePlanTarget();
const prefillName = computed(() => planTarget.value?.name ?? '');

async function addFirstTarget() {
  adding.value = true;
  try {
    let result = await store.addDsoTarget(null);
    if (result.ok && planTarget.value) {
      const id = result.id;
      result = { ...(await applyPlanTarget(id)), id };
    }
    // Same steps and limits as a target added from the atlas
    if (result.ok && simpleMode.value) {
      result = await applyToTarget(result.id, { addExposure: true });
    }
    if (result.ok) return;
    toastStore.showToast({
      type: 'error',
      title: t('components.sequence.editFailed'),
      message: result.locked
        ? seqT('controlsLockedMessage')
        : result.error || t('components.framing.sequenceTargetPicker.addFailed'),
      autoClose: true,
    });
  } finally {
    adding.value = false;
  }
}
</script>

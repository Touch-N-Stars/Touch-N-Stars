<template>
  <!-- Follows its own width, it also opens in the sheet over other pages. Wide: the curve beside
       the controls. -->
  <div class="@container text-left" data-testid="focuser-view">
    <!-- The run takes the place of the curve. Moving by hand would spoil it. -->
    <div
      v-if="showRun"
      class="flex flex-col gap-2 [--af-chart-height:clamp(7rem,calc(100dvh-28rem),20rem)] landscape:[--af-chart-height:clamp(8rem,calc(100dvh-13rem),26rem)]"
    >
      <FocuserHeader />
      <div class="rounded-card border border-line bg-surface-1 p-3">
        <AutofocusRun :key="runCount" compact @phase="phase = $event">
          <template v-if="running">
            <!-- The plan holds the token of its own autofocus, the app cannot cancel that one -->
            <p v-if="sequenceStore.sequenceRunning" class="text-sm text-content-muted">
              {{ t('components.focuser.run.bySequence') }}
            </p>
            <button
              v-else
              type="button"
              class="tns-btn-danger min-h-touch w-auto! flex-1"
              :disabled="busy"
              @click="cancel"
            >
              {{ t('components.focuser.cancel_autofocus') }}
            </button>
          </template>
          <button
            v-else-if="phase === 'failed'"
            type="button"
            class="tns-btn-primary min-h-touch w-auto! flex-1"
            :disabled="busy"
            @click="start"
          >
            {{ t('components.focuser.start_autofocus') }}
          </button>
        </AutofocusRun>
      </div>
      <p v-if="running" class="px-1 text-xs text-content-muted">
        {{ t('components.focuser.moveLocked') }}
      </p>
      <FocuserManual v-else />
      <HfRunAdvice v-if="failed" bare class="tns-card p-3!" />
    </div>

    <div
      v-else
      class="grid grid-cols-1 gap-2 [--af-chart-height:clamp(7.5rem,calc(100dvh-36rem),20rem)] landscape:[--af-chart-height:clamp(8rem,calc(100dvh-16rem),26rem)] @lg:grid-cols-2 @xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @lg:grid-rows-[auto_auto_auto_1fr] @lg:gap-x-3"
    >
      <FocuserHeader class="@lg:col-start-2 @lg:row-start-1" />
      <LastAutofocus
        :run="run"
        :loaded="loaded"
        :failed="failed"
        class="@lg:col-start-1 @lg:row-span-4 @lg:row-start-1"
      >
        <template v-if="setupNeeded" #none>
          <p class="text-content" data-testid="autofocus-setup-hint">
            {{ t('components.simpleMode.steps.focus.setupFirst') }}
          </p>
          <button type="button" class="tns-btn-secondary min-h-touch" @click="showSetup = true">
            {{ t('components.simpleMode.steps.focus.setup') }}
          </button>
        </template>
      </LastAutofocus>
      <button
        type="button"
        class="tns-btn-primary min-h-touch @lg:col-start-2 @lg:row-start-3"
        :disabled="busy"
        @click="start"
      >
        {{ t('components.focuser.start_autofocus') }}
      </button>
      <FocuserManual class="@lg:col-start-2 @lg:row-start-2" />
      <HfRunAdvice
        v-if="showAdvice"
        bare
        class="tns-card self-start p-3! @lg:col-start-2 @lg:row-start-4"
      />
    </div>

    <!-- Outside of both views above: its test run switches between them -->
    <HfSetupAssistant
      v-if="hfStore.available"
      :show="showSetup"
      @finished="markSetUp"
      @close="showSetup = false"
    />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import AutofocusRun from './AutofocusRun.vue';
import FocuserHeader from './FocuserHeader.vue';
import FocuserManual from './FocuserManual.vue';
import LastAutofocus from './LastAutofocus.vue';
import HfRunAdvice from './hocus/HfRunAdvice.vue';
import HfSetupAssistant from './hocus/HfSetupAssistant.vue';
import apiService from '@/services/apiService';
import { useAutofocusFailed } from '@/composables/useLastAutofocus';
import { useAutofocusSetup } from '@/composables/useAutofocusSetup';
import { useLastAutofocusRun } from '@/composables/useLastAutofocusRun';
import { useAutofocusStore } from '@/store/autofocusStore';
import { useDialogStore } from '@/store/dialogStore';
import { useHocusFocusStore } from '@/store/hocusFocusStore';
import { useSequenceStore } from '@/store/sequenceStore';
import { apiStore } from '@/store/store';
import {
  autofocusStartRefusal,
  autofocusStopRefusal,
  toastBackendError,
} from '@/utils/backendErrors';

// How long the outcome of a run stays before its curve takes over
const OUTCOME_MS = 5000;

const { t } = useI18n();
const store = apiStore();
const autofocusStore = useAutofocusStore();
const dialogStore = useDialogStore();
const sequenceStore = useSequenceStore();
const hfStore = useHocusFocusStore();
const failed = useAutofocusFailed();
const { run, loaded } = useLastAutofocusRun();
const { setupNeeded, markSetUp } = useAutofocusSetup();
const showSetup = ref(false);
// It judges Hocus Focus' newest run, which may be a cancelled one
const showAdvice = computed(
  () => failed.value || (!!run.value && run.value.Timestamp === hfStore.lastRun?.Timestamp)
);

const running = computed(() => !!store.focuserAfInfo?.autofocus_running);
const showRun = ref(running.value);
// 'running' | 'done' | 'failed'
const phase = ref('running');
// Every run gets a fresh view
const runCount = ref(0);
const busy = ref(false);
let outcomeTimer = null;

watch(running, (isRunning) => {
  clearTimeout(outcomeTimer);
  if (isRunning) {
    runCount.value++;
    phase.value = 'running';
    showRun.value = true;
    return;
  }
  outcomeTimer = setTimeout(() => {
    // What went wrong stays until the next start, unless the run was cancelled
    if (phase.value !== 'failed' || store.afCancelled) showRun.value = false;
  }, OUTCOME_MS);
});

async function start() {
  busy.value = true;
  const refusal = autofocusStartRefusal(await apiService.focuserAfAction('start'));
  busy.value = false;
  if (refusal !== null) {
    toastBackendError({ Error: refusal }, 'components.backendErrors.autofocusStart');
    return;
  }
  store.afTimestampLastStart = Date.now();
  store.afCurveData = [];
}

async function cancel() {
  busy.value = true;
  const refusal = autofocusStopRefusal(await apiService.focuserAfAction('stopp'));
  busy.value = false;
  if (refusal !== null) {
    toastBackendError({ Error: refusal }, 'components.backendErrors.autofocusStop');
    return;
  }
  store.afCancelled = true;
  await dialogStore.closeAutoFocusDialog({ stop: false });
}

// N.I.N.A.'s autofocus window needs no copy while the run is shown here
onMounted(() => autofocusStore.inlineViews++);
onBeforeUnmount(() => {
  clearTimeout(outcomeTimer);
  autofocusStore.inlineViews--;
});
</script>

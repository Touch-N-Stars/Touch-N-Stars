<template>
  <div class="tns-action-bar w-full bg-ground!">
    <div class="flex flex-wrap gap-2">
      <button
        v-for="(action, index) in actions"
        :key="action"
        type="button"
        :class="[index === 0 ? 'tns-btn-primary' : 'tns-btn-secondary', 'w-auto! min-w-32 flex-1']"
        :disabled="shutterBusy"
        data-haptic="medium"
        @click="run(action)"
      >
        <Spinner v-if="shutterBusy && (control.pending.value ?? action) === action" size="sm" />
        {{ $t(LABELS[action]) }}
      </button>
      <!-- Always there and never behind a question: the dome may move although it reports nothing -->
      <button
        type="button"
        class="tns-btn-danger bg-status-danger! text-ground! w-auto! min-w-24 flex-1"
        data-testid="dome-stop"
        @click="control.stop()"
      >
        <StopCircleIcon class="h-6 w-6 shrink-0" />
        {{ $t('components.dome.control.stop_all') }}
      </button>
    </div>
    <p class="pt-1 text-center text-xs text-content-muted">{{ $t('components.dome.stop_hint') }}</p>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { StopCircleIcon } from '@heroicons/vue/24/outline';
import Spinner from '@/components/helpers/Spinner.vue';
import { apiStore } from '@/store/store';
import { useToastStore } from '@/store/toastStore';
import { closingNeedsQuestion, shutterActions, shutterState } from '@/utils/domeState';

// useDomeControl()
const props = defineProps({ control: { type: Object, required: true } });

const { t } = useI18n();
const store = apiStore();
const toastStore = useToastStore();

const LABELS = { open: 'components.dome.control.open', close: 'components.dome.control.close' };

const moving = computed(() => ['opening', 'closing'].includes(shutterState(store.domeInfo)));
const shutterBusy = computed(
  () => moving.value || ['open', 'close'].includes(props.control.pending.value)
);
const actions = computed(() => shutterActions(store.domeInfo));

async function run(action) {
  // Closing has to be quick when it rains, so it asks only when the roof could hit the telescope
  const question =
    action === 'open'
      ? 'components.dome.confirm_open'
      : closingNeedsQuestion(store.mountInfo, store.profileInfo?.DomeSettings) &&
        'components.dome.confirm_close';
  if (question) {
    const label = t(LABELS[action]);
    const confirmed = await toastStore.showConfirmation(
      label,
      t(question),
      label,
      t('common.cancel')
    );
    if (!confirmed) return;
  }
  await props.control.move(action);
}
</script>

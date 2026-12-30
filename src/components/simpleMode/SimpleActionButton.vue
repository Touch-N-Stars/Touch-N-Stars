<template>
  <!-- One action of the start page, from its description (see stepActions in SimpleHomePage.vue):
       what is missing or worth knowing first, then the button. `lead` is the page's main action,
       shown at the bottom of the panel; anywhere else the same action steps back. -->
  <div class="flex flex-col gap-2" @click.capture="ignoreUnarmed">
    <p v-if="action.warning" class="text-xs text-status-warn">{{ action.warning }}</p>
    <p v-else-if="action.note" class="text-xs text-content-muted">{{ action.note }}</p>
    <router-link v-if="action.to" :to="action.to" :class="buttonClass" :data-testid="testId">
      {{ action.label }}
    </router-link>
    <button
      v-else
      type="button"
      :class="buttonClass"
      :disabled="action.disabled || action.busy"
      :data-testid="testId"
      @click="action.run"
    >
      <Spinner v-if="action.busy" size="sm" />
      <component :is="action.icon" v-else-if="action.icon" class="w-5 h-5 shrink-0" />
      {{ action.label }}
    </button>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import Spinner from '@/components/helpers/Spinner.vue';

const props = defineProps({
  /**
   * { label, run | to, disabled?, busy?, icon?, danger?, secondary?, note?, warning? }
   * danger: stops, cancels or switches something off; secondary: nothing to hurry the user into,
   * even as the main action; warning: why it is disabled or what to check first.
   */
  action: { type: Object, required: true },
  lead: { type: Boolean, default: false },
});

const buttonClass = computed(() => {
  if (props.action.danger) return 'tns-btn-danger';
  return props.lead && !props.action.secondary ? 'tns-btn-primary' : 'tns-btn-secondary';
});
const testId = computed(() => (props.lead ? 'main-action' : undefined));

// The main action changes in place when a step is through. The second tap of a double tap would
// then start the next step, so a new action only takes taps after a moment.
const ARM_DELAY_MS = 700;
const armed = ref(true);
let armTimer = null;
watch(
  () => props.action.label,
  () => {
    if (!props.lead) return;
    armed.value = false;
    clearTimeout(armTimer);
    armTimer = setTimeout(() => (armed.value = true), ARM_DELAY_MS);
  },
  { immediate: true }
);
onBeforeUnmount(() => clearTimeout(armTimer));

function ignoreUnarmed(event) {
  if (armed.value) return;
  event.preventDefault();
  event.stopPropagation();
}
</script>

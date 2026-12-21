<template>
  <div
    ref="actionsBar"
    class="editor-actions absolute inset-x-0 mx-auto grid max-w-sm grid-cols-[minmax(0,1fr)] gap-1 rounded-control bg-surface-1/95 p-2 text-content shadow-lg"
  >
    <p v-if="sequenceTarget !== null" class="editor-target truncate px-1 text-sm font-semibold">
      {{ $t('components.celestiaAtlas.sequenceEdit.title', { name: sequenceTarget }) }}
    </p>
    <div class="flex items-center justify-between gap-1">
      <button
        ref="cancelButton"
        type="button"
        :class="
          sequenceTarget === null
            ? 'tns-btn-ghost'
            : 'tns-btn-secondary w-auto! shrink-0 px-2! max-[359px]:text-xs!'
        "
        :disabled="busy"
        :aria-label="$t('common.cancel')"
        @click="emit('cancel')"
      >
        <XMarkIcon v-if="sequenceTarget === null" class="size-6" />
        <template v-else>{{ $t('common.cancel') }}</template>
      </button>
      <button
        type="button"
        class="tns-btn-ghost"
        :aria-label="label('reset')"
        :title="label('reset')"
        :disabled="busy"
        @click="emit('reset')"
      >
        <ArrowUturnLeftIcon class="size-6" />
      </button>
      <button
        type="button"
        class="tns-btn-ghost"
        :aria-label="label('center')"
        :title="label('center')"
        :disabled="busy"
        @click="emit('center')"
      >
        <ViewfinderCircleIcon class="size-6" />
      </button>
      <button
        type="button"
        class="tns-btn-primary w-auto! px-2! max-[359px]:px-1! max-[359px]:text-xs! sm:px-3!"
        :disabled="busy"
        :aria-busy="busy"
        @click="emit('apply')"
      >
        <Spinner v-if="busy" size="sm" />
        {{
          sequenceTarget === null
            ? label('apply')
            : $t('components.celestiaAtlas.sequenceEdit.apply')
        }}
      </button>
    </div>
    <p
      v-if="message"
      class="px-1 text-xs"
      :class="messageIsError ? 'text-status-danger' : 'text-status-warn'"
      :role="messageIsError ? 'alert' : 'status'"
    >
      {{ message }}
    </p>
  </div>
  <div
    ref="controlsBar"
    class="editor absolute inset-x-0 mx-auto flex max-w-sm flex-col gap-1 rounded-control bg-surface-1/95 p-2 text-content shadow-lg"
  >
    <div class="flex items-center justify-between gap-1">
      <button
        v-for="[key, x, y, icon] in directions"
        :key="key"
        type="button"
        class="tns-btn-ghost touch-none"
        :aria-label="label(key)"
        :disabled="busy"
        @pointerdown="hold($event, x, y)"
        @pointerup="stop"
        @pointercancel="stop"
        @lostpointercapture="stop"
        @contextmenu.prevent
        @click="step($event, x, y)"
      >
        <component :is="icon" class="size-6" />
      </button>
      <button
        type="button"
        class="tns-btn-secondary min-w-0 px-1! text-xs!"
        :disabled="busy"
        @click="fine = !fine"
      >
        {{ label(fine ? 'fine' : 'coarse') }}
      </button>
    </div>
    <div class="flex items-end gap-1">
      <button
        type="button"
        class="tns-btn-ghost"
        :disabled="busy"
        @click="angle = (angle + 359) % 360"
      >
        −1°
      </button>
      <RotationRuler v-model="angle" class="min-w-0 flex-1" :disabled="busy" />
      <button
        type="button"
        class="tns-btn-ghost"
        :disabled="busy"
        @click="angle = (angle + 1) % 360"
      >
        +1°
      </button>
    </div>
    <p class="text-center text-xs text-content-muted">{{ label('hint') }}</p>
  </div>
</template>
<script setup>
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  XMarkIcon,
  ArrowUturnLeftIcon,
  ViewfinderCircleIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  ArrowDownIcon,
} from '@heroicons/vue/24/outline';
import RotationRuler from '@/components/framing/RotationRuler.vue';
import Spinner from '@/components/helpers/Spinner.vue';

const props = defineProps({
  // Name of the sequence target being edited; null while the atlas frames its own view.
  sequenceTarget: { type: String, default: null },
  // The change is being written: what is written has to stay what is shown, and neither of the
  // two ways out may run twice.
  busy: { type: Boolean, default: false },
  message: { type: String, default: '' },
  messageIsError: { type: Boolean, default: false },
});

const emit = defineEmits(['apply', 'cancel', 'center', 'reset', 'move']);
const angle = defineModel({ type: Number, required: true });
const { t } = useI18n();
const label = (key) => t('components.celestiaAtlas.editor.' + key);
const cancelButton = ref(null);
const actionsBar = ref(null);
const controlsBar = ref(null);
const fine = ref(true);
const directions = [
  ['left', -1, 0, ArrowLeftIcon],
  ['up', 0, -1, ArrowUpIcon],
  ['down', 0, 1, ArrowDownIcon],
  ['right', 1, 0, ArrowRightIcon],
];
let timer;
let repeated = false;
function stop() {
  clearTimeout(timer);
}
function move(x, y) {
  emit('move', x, y, fine.value ? 2 : 16);
}
function hold(event, x, y) {
  if (event.button !== 0 || !event.isPrimary) return;
  stop();
  repeated = false;
  event.currentTarget.setPointerCapture(event.pointerId);
  function repeat() {
    repeated = true;
    move(x, y);
    timer = setTimeout(repeat, 100);
  }
  timer = setTimeout(repeat, 400);
}
function step(event, x, y) {
  if (!repeated || !event.detail) move(x, y);
  repeated = false;
}
// A held button would go on moving: disabling it swallows the pointerup that ends the hold.
watch(() => props.busy, stop);

// The part of the sky between the two bars, in window coordinates
defineExpose({
  freeArea: () => ({
    top: actionsBar.value.getBoundingClientRect().bottom,
    bottom: controlsBar.value.getBoundingClientRect().top,
  }),
});

onMounted(() => {
  cancelButton.value.focus({ preventScroll: true });
  window.addEventListener('blur', stop);
});
onBeforeUnmount(() => {
  stop();
  window.removeEventListener('blur', stop);
});
</script>
<style scoped>
.editor-actions {
  top: calc(env(safe-area-inset-top, 0px) + 0.5rem);
}
.editor {
  bottom: var(--above-statusbar);
}
.editor-actions button,
.editor :deep(button) {
  min-height: var(--spacing-touch);
  min-width: var(--spacing-touch);
  padding-inline: 0.25rem;
}
.editor :deep(.ruler-track) {
  min-height: var(--spacing-touch);
}
@media (max-height: 700px) {
  .editor p,
  .editor :deep(.ruler-header button) {
    display: none;
  }
  .editor {
    padding-block: 0.25rem;
    /* The sky ends 1.5rem (upright) or 2rem (sideways) above the edge of the screen already,
       with a docked panel right above it (--atlas-editor-drop is 0 then). */
    bottom: calc(var(--above-statusbar) - var(--atlas-editor-drop, 1.75rem));
  }
  .editor :deep(.ruler-header) {
    gap: 0.25rem;
  }
}
@media (max-height: 520px) and (orientation: landscape) {
  /* Every row less is a row more of the sky: the name stands next to the buttons */
  .editor-actions {
    top: calc(env(safe-area-inset-top, 0px) + 0.25rem);
    padding-block: 0.25rem;
  }
  .editor-actions:has(> .editor-target) {
    grid-template-columns: minmax(4rem, 1fr) auto;
    align-items: center;
    max-width: 34rem;
  }
  .editor-actions > p:not(.editor-target) {
    grid-column: 1 / -1;
  }
  .editor {
    display: grid;
    grid-template-columns: minmax(16rem, 1fr) minmax(0, 1fr);
    align-items: center;
    max-width: 40rem;
    padding-inline: 0.25rem;
  }
  .editor :deep(.ruler-header > span:first-child) {
    display: none;
  }
  .editor :deep(.ruler-header) {
    justify-content: center;
  }
}
</style>

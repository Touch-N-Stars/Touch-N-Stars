<template>
  <div
    class="editor-actions absolute inset-x-0 mx-auto flex max-w-sm items-center justify-between gap-1 rounded-control bg-surface-1/95 p-2 text-content shadow-lg"
  >
    <button
      ref="cancelButton"
      type="button"
      class="tns-btn-ghost"
      :aria-label="$t('common.cancel')"
      @click="emit('cancel')"
    >
      <XMarkIcon class="size-6" />
    </button>
    <button
      type="button"
      class="tns-btn-ghost"
      :aria-label="label('reset')"
      :title="label('reset')"
      @click="emit('reset')"
    >
      <ArrowUturnLeftIcon class="size-6" />
    </button>
    <button
      type="button"
      class="tns-btn-ghost"
      :aria-label="label('center')"
      :title="label('center')"
      @click="emit('center')"
    >
      <ViewfinderCircleIcon class="size-6" />
    </button>
    <button type="button" class="tns-btn-primary w-auto! px-3!" @click="emit('apply')">
      {{ label('apply') }}
    </button>
  </div>
  <div
    class="editor absolute inset-x-0 mx-auto flex max-w-sm flex-col gap-1 rounded-control bg-surface-1/95 p-2 text-content shadow-lg"
  >
    <div class="flex items-center justify-between gap-1">
      <button
        v-for="[key, x, y, icon] in directions"
        :key="key"
        type="button"
        class="tns-btn-ghost touch-none"
        :aria-label="label(key)"
        @pointerdown="hold($event, x, y)"
        @pointerup="stop"
        @pointercancel="stop"
        @lostpointercapture="stop"
        @contextmenu.prevent
        @click="step($event, x, y)"
      >
        <component :is="icon" class="size-6" />
      </button>
      <button type="button" class="tns-btn-secondary min-w-0 px-1! text-xs!" @click="fine = !fine">
        {{ label(fine ? 'fine' : 'coarse') }}
      </button>
    </div>
    <div class="flex items-end gap-1">
      <button type="button" class="tns-btn-ghost" @click="angle = (angle + 359) % 360">−1°</button>
      <RotationRuler v-model="angle" class="min-w-0 flex-1" />
      <button type="button" class="tns-btn-ghost" @click="angle = (angle + 1) % 360">+1°</button>
    </div>
    <p class="text-center text-xs text-content-muted">{{ label('hint') }}</p>
  </div>
</template>
<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue';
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

const emit = defineEmits(['apply', 'cancel', 'center', 'reset', 'move']);
const angle = defineModel({ type: Number, required: true });
const { t } = useI18n();
const label = (key) => t('components.celestiaAtlas.editor.' + key);
const cancelButton = ref(null);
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
function escape(e) {
  if (e.key === 'Escape') emit('cancel');
}
onMounted(() => {
  cancelButton.value.focus({ preventScroll: true });
  window.addEventListener('keydown', escape);
  window.addEventListener('blur', stop);
});
onBeforeUnmount(() => {
  stop();
  window.removeEventListener('keydown', escape);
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
    bottom: calc(var(--above-statusbar) - 0.5rem);
  }
  .editor :deep(.ruler-header) {
    gap: 0.25rem;
  }
}
@media (max-height: 520px) and (orientation: landscape) {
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

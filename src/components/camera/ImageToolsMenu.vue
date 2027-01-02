<template>
  <button
    type="button"
    class="w-10 h-10 bg-surface-1/90 hover:bg-surface-2 rounded-lg shadow-lg flex items-center justify-center transition-colors"
    :class="anyActive ? 'text-accent' : 'text-content'"
    :title="$t('components.camera.tools.title')"
    :aria-label="$t('components.camera.tools.title')"
    data-testid="image-tools"
    @click.stop="open = true"
  >
    <EllipsisHorizontalIcon class="w-6 h-6" />
  </button>

  <Modal :show="open" sheet max-width="max-w-md" @close="open = false">
    <template #header>
      <h2 class="text-lg font-semibold">{{ $t('components.camera.tools.title') }}</h2>
    </template>
    <template #body>
      <div class="flex w-full flex-col">
        <button
          v-for="tool in tools"
          :key="tool.id"
          type="button"
          class="flex min-h-touch w-full items-center gap-3 rounded-control px-2 py-1 text-left text-content hover:bg-surface-2 disabled:cursor-not-allowed disabled:hover:bg-transparent"
          :disabled="tool.disabled"
          :aria-pressed="tool.active"
          :data-testid="`image-tool-${tool.id}`"
          @click="run(tool)"
        >
          <component
            :is="tool.icon"
            class="h-6 w-6 shrink-0"
            :class="tool.active ? 'text-accent' : 'text-content-muted'"
          />
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-medium" :class="tool.disabled && 'text-content-muted'">
              {{ $t(tool.labelKey ?? `components.camera.tools.${tool.id}`) }}
            </span>
            <span v-if="tool.hint" class="block text-xs text-content-muted">{{ tool.hint }}</span>
          </span>
          <span v-if="tool.value" class="shrink-0 text-sm tabular-nums text-content-muted">
            {{ tool.value }}
          </span>
          <CheckIcon v-if="tool.active" class="h-5 w-5 shrink-0 text-accent" />
        </button>
      </div>
    </template>
  </Modal>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowDownTrayIcon,
  ArrowPathIcon,
  ArrowPathRoundedSquareIcon,
  ArrowsPointingInIcon,
  ChartBarIcon,
  CheckIcon,
  EllipsisHorizontalIcon,
  ViewfinderCircleIcon,
} from '@heroicons/vue/24/outline';
import Modal from '@/components/helpers/Modal.vue';
import { apiStore } from '@/store/store';
import { useDeviceSheetStore } from '@/store/deviceSheetStore';
import { useSettingsStore } from '@/store/settingsStore';

const props = defineProps({
  crosshairActive: { type: Boolean, default: false },
  statsActive: { type: Boolean, default: false },
  // Centering needs the coordinates of a solved image
  canCenter: { type: Boolean, default: false },
});
const emit = defineEmits(['download', 'toggle-crosshair', 'toggle-stats', 'center']);

const { t } = useI18n();
const store = apiStore();
const settingsStore = useSettingsStore();
const open = ref(false);

const rotation = computed(() => settingsStore.currentImageRotation);
const anyActive = computed(
  () => props.crosshairActive || (store.isPINS && props.statsActive) || rotation.value !== 0
);

const tools = computed(() => {
  const list = [
    {
      id: 'center',
      icon: ArrowsPointingInIcon,
      disabled: !props.canCenter,
      hint: props.canCenter ? '' : t('components.camera.tools.centerHint'),
    },
    { id: 'crosshair', icon: ViewfinderCircleIcon, active: props.crosshairActive },
  ];
  if (store.isPINS) list.push({ id: 'stats', icon: ChartBarIcon, active: props.statsActive });
  list.push(
    // Stays open: more than one turn is common, and the image shows above the sheet
    { id: 'rotate', icon: ArrowPathRoundedSquareIcon, value: `${rotation.value}°`, stay: true },
    { id: 'download', icon: ArrowDownTrayIcon }
  );
  if (store.rotatorInfo.Connected) {
    list.push({ id: 'rotator', icon: ArrowPathIcon, labelKey: 'components.rotator.title' });
  }
  return list;
});

const actions = {
  center: () => emit('center'),
  crosshair: () => emit('toggle-crosshair'),
  stats: () => emit('toggle-stats'),
  rotate: () => settingsStore.setImageRotation((rotation.value + 90) % 360),
  download: () => emit('download'),
  rotator: () => useDeviceSheetStore().open('rotator'),
};

function run(tool) {
  if (!tool.stay) open.value = false;
  actions[tool.id]();
}
</script>

<template>
  <!-- Built like the capture bar of the camera page -->
  <div
    ref="controls"
    class="shrink-0 bg-ground"
    :class="
      isLandscape ? 'flex w-30 flex-col border-l border-line' : 'border-t border-line px-2 pb-1'
    "
  >
    <div
      v-if="store.activeFilters.length"
      class="flex scrollbar-thin"
      :class="isLandscape ? 'min-h-0 flex-1 flex-col overflow-y-auto' : 'w-full overflow-x-auto'"
      role="group"
      :aria-label="t('plugins.livestack.available_filters')"
    >
      <button
        v-for="{ label, count } in store.activeFilters"
        :key="label"
        type="button"
        class="flex min-h-11 min-w-16 shrink-0 flex-col items-center justify-center px-1.5 transition-colors"
        :class="[
          isLandscape ? 'border-r-2' : 'grow border-b-2',
          store.selectedFilter?.label === label
            ? 'border-accent text-accent'
            : 'border-transparent text-content',
        ]"
        :aria-pressed="store.selectedFilter?.label === label"
        :data-testid="`livestack-filter-${label}`"
        @click="store.choose({ filter: label })"
      >
        <span class="max-w-full truncate text-sm font-semibold leading-tight">{{ label }}</span>
        <span
          class="whitespace-nowrap text-[0.6875rem] leading-tight tabular-nums text-content-muted"
        >
          {{ count }}
        </span>
      </button>
    </div>

    <div
      class="items-center"
      :class="
        isLandscape
          ? 'mt-auto grid grid-cols-2 gap-1.5 p-2'
          : 'grid grid-cols-[3.5rem_1fr_3.5rem] gap-2 pt-1'
      "
    >
      <button
        type="button"
        class="flex h-12 shrink-0 items-center justify-center rounded-control border border-line-strong bg-surface-2 text-content"
        :class="isLandscape ? 'order-2 w-full' : 'w-14'"
        :title="t('plugins.livestack.menu.title')"
        :aria-label="t('plugins.livestack.menu.title')"
        data-testid="livestack-menu"
        @click="menuOpen = true"
      >
        <EllipsisHorizontalIcon class="h-6 w-6" />
      </button>

      <button
        type="button"
        class="h-12 px-2!"
        :class="[
          isRunning ? 'tns-btn-danger' : 'tns-btn-primary',
          isLandscape ? 'order-1 col-span-2 flex-col gap-0.5!' : 'mx-auto max-w-xs gap-2',
        ]"
        :disabled="store.status === 'waiting'"
        data-testid="livestack-toggle"
        @click="isRunning ? stop() : start()"
      >
        <Spinner v-if="store.status === 'waiting'" size="sm" />
        <component :is="isRunning ? StopIcon : PlayIcon" v-else class="h-5 w-5 shrink-0" />
        <span class="max-w-full truncate" :class="{ 'text-xs leading-tight': isLandscape }">
          {{ isRunning ? t('plugins.livestack.stop') : t('plugins.livestack.start') }}
        </span>
      </button>

      <!-- Jumps to the stack that got the last frame -->
      <button
        type="button"
        class="flex h-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-control border"
        :class="[
          store.isFollowing
            ? 'border-accent bg-accent-action text-white'
            : 'border-line-strong bg-surface-2 text-content',
          isLandscape ? 'order-3 w-full' : 'w-14',
        ]"
        :aria-pressed="store.isFollowing"
        :title="t('plugins.livestack.track_stack_updates')"
        :aria-label="t('plugins.livestack.track_stack_updates')"
        data-testid="livestack-latest"
        @click="store.setTrackingStacks(!store.isFollowing)"
      >
        <ArrowPathIcon class="h-5 w-5 shrink-0" />
        <span class="max-w-full truncate text-[0.6875rem] font-medium leading-tight tracking-tight">
          {{ t('plugins.livestack.latest') }}
        </span>
      </button>
    </div>

    <Modal :show="menuOpen" sheet max-width="max-w-md" @close="menuOpen = false">
      <template #header>
        <h2 class="text-lg font-semibold">{{ t('plugins.livestack.menu.title') }}</h2>
      </template>
      <template #body>
        <div class="flex w-full flex-col">
          <button
            v-for="item in menu"
            :key="item.id"
            type="button"
            class="flex min-h-touch w-full items-center gap-3 rounded-control px-2 py-1 text-left text-content hover:bg-surface-2"
            :class="{ 'text-status-danger': item.danger }"
            :aria-pressed="item.active"
            :data-testid="`livestack-menu-${item.id}`"
            @click="runItem(item)"
          >
            <component
              :is="item.icon"
              class="h-6 w-6 shrink-0"
              :class="item.danger ? '' : item.active ? 'text-accent' : 'text-content-muted'"
            />
            <span class="min-w-0 flex-1 text-sm font-medium">{{ item.label }}</span>
            <CheckIcon v-if="item.active" class="h-5 w-5 shrink-0 text-accent" />
          </button>
        </div>
      </template>
    </Modal>

    <Modal :show="rgbOpen" @close="rgbOpen = false">
      <template #header>
        <h2 class="text-xl font-bold">{{ t('plugins.livestack.rgb.title') }}</h2>
      </template>
      <template #body><LivestackRgbCombination class="w-full" /></template>
    </Modal>

    <LivestackSettings v-if="appStore.isPINS" v-model:show="settingsOpen" />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowPathIcon,
  CheckIcon,
  Cog6ToothIcon,
  EllipsisHorizontalIcon,
  FunnelIcon,
  SwatchIcon,
  TrashIcon,
} from '@heroicons/vue/24/outline';
import { PlayIcon, StopIcon } from '@heroicons/vue/24/solid';
import Modal from '@/components/helpers/Modal.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import { useControlsClearance } from '@/composables/useControlsClearance';
import { useOrientation } from '@/composables/useOrientation';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { useToastStore } from '@/store/toastStore';
import { useLivestackStore } from '../store/livestackStore.js';
import LivestackRgbCombination from './LivestackRgbCombination.vue';
import LivestackSettings from './LivestackSettings.vue';

// { text, retry } when an action was refused, null when it went through
const emit = defineEmits(['problem']);

const store = useLivestackStore();
const appStore = apiStore();
const toastStore = useToastStore();
const { isLandscape } = useOrientation();
const controls = ref(null);
useControlsClearance(controls, isLandscape);
const { t } = useI18n();

const menuOpen = ref(false);
const rgbOpen = ref(false);
const settingsOpen = ref(false);

const isRunning = computed(() => store.status === 'running');

async function change(request, status, errorKey, retry) {
  const previous = store.status;
  store.status = 'waiting';
  emit('problem', null);
  const result = await request();
  // The rig may have reported the new state in the meantime
  if (store.status === 'waiting') store.status = result?.Success ? status : previous;
  if (!result?.Success) emit('problem', { text: t(errorKey), retry });
}

const start = () =>
  change(apiService.livestackStart, 'running', 'plugins.livestack.errors.start_failed', start);
const stop = () =>
  change(apiService.livestackStop, 'stopped', 'plugins.livestack.errors.stop_failed', stop);

async function reset() {
  const confirmed = await toastStore.showConfirmation(
    t('plugins.livestack.reset_confirm.title'),
    t('plugins.livestack.reset_confirm.message'),
    t('common.delete'),
    t('common.cancel')
  );
  if (!confirmed) return;
  emit('problem', null);
  const result = await apiService.livestackReset();
  if (result?.Success) {
    store.resetStack();
  } else if (result?.StatusCode === 404) {
    // The Advanced API of older versions cannot do it
    store.resetSupported = false;
    emit('problem', { text: t('plugins.livestack.errors.reset_unsupported') });
  } else {
    emit('problem', { text: t('plugins.livestack.errors.reset_failed') });
  }
}

const menu = computed(() => {
  const list = [
    {
      id: 'rgb-only',
      icon: FunnelIcon,
      label: t('plugins.livestack.show_rgb_only'),
      active: !store.showFilters,
      run: () => store.setShowFilters(!store.showFilters),
    },
  ];
  if (appStore.isPINS) {
    // On Windows the plugin has its own window for both
    list.push(
      {
        id: 'rgb',
        icon: SwatchIcon,
        label: t('plugins.livestack.rgb.title'),
        run: () => (rgbOpen.value = true),
      },
      {
        id: 'settings',
        icon: Cog6ToothIcon,
        label: t('plugins.livestack.configuration_title'),
        run: () => (settingsOpen.value = true),
      }
    );
  }
  if (store.resetSupported && store.availableImages.length) {
    list.push({
      id: 'reset',
      icon: TrashIcon,
      label: t('plugins.livestack.reset'),
      danger: true,
      run: reset,
    });
  }
  return list;
});

function runItem(item) {
  menuOpen.value = false;
  item.run();
}
</script>

<template>
  <!-- Last on the page, so it stays in reach above the status bar -->
  <div :class="{ 'tns-action-bar w-full bg-ground!': !inline }" data-testid="guider-actions">
    <div
      v-if="showMore && more.length"
      :id="moreId"
      class="grid grid-cols-2 gap-2 pb-2 sm:grid-cols-4"
    >
      <button
        v-for="action in more"
        :key="action"
        type="button"
        class="tns-btn-secondary px-2!"
        :disabled="disabled"
        :data-testid="`guider-${action}`"
        @click="runMore(action)"
      >
        <component :is="ICONS[action]" class="h-5 w-5 shrink-0" />
        <span class="min-w-0">{{ label(action) }}</span>
      </button>
    </div>
    <div class="flex gap-2">
      <button
        v-for="(action, index) in main"
        :key="action"
        type="button"
        class="min-w-0 flex-1 px-2!"
        :class="
          action === 'stop'
            ? 'tns-btn-danger bg-status-danger! text-ground!'
            : index === 0
              ? 'tns-btn-primary'
              : 'tns-btn-secondary'
        "
        :disabled="disabled || pending === action"
        :data-testid="`guider-${action}`"
        @click="$emit('run', action)"
      >
        <Spinner v-if="pending === action" size="sm" />
        <component :is="ICONS[action]" v-else class="h-5 w-5 shrink-0 max-xs:hidden" />
        <span class="min-w-0">{{ label(action, true) }}</span>
      </button>
      <button
        v-if="more.length"
        type="button"
        class="tns-btn-secondary w-auto! shrink-0 px-3!"
        :aria-expanded="showMore"
        :aria-controls="moreId"
        data-testid="guider-more"
        @click="showMore = !showMore"
      >
        {{ $t('nav.more') }}
        <ChevronUpIcon
          class="h-4 w-4 shrink-0 transition-transform"
          :class="{ 'rotate-180': showMore }"
        />
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, useId } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowPathIcon,
  ArrowsPointingOutIcon,
  ArrowsRightLeftIcon,
  ChartBarIcon,
  ChevronUpIcon,
  FlagIcon,
  MagnifyingGlassIcon,
  PauseIcon,
  PlayIcon,
  StarIcon,
  StopIcon,
  TrashIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/vue/24/outline';
import Spinner from '@/components/helpers/Spinner.vue';

const props = defineProps({
  // guiderActions()
  main: { type: Array, required: true },
  more: { type: Array, default: () => [] },
  // The command that was sent and is not answered yet
  pending: { type: String, default: null },
  disabled: { type: Boolean, default: false },
  // The stars of PHD2 are shown, so the button hides them
  starShown: { type: Boolean, default: false },
  // Where the page places the bar itself
  inline: { type: Boolean, default: false },
});
const emit = defineEmits(['run']);

const ICONS = {
  start: PlayIcon,
  calibrate: ArrowsPointingOutIcon,
  loop: ArrowPathIcon,
  stop: StopIcon,
  resume: PlayIcon,
  pause: PauseIcon,
  dither: ArrowsRightLeftIcon,
  mark: FlagIcon,
  clearCalibration: TrashIcon,
  findStar: MagnifyingGlassIcon,
  star: StarIcon,
  calibrationAssistant: WrenchScrewdriverIcon,
  calibrationData: ChartBarIcon,
};
const LABELS = {
  start: 'components.guider.native.controls.actions.start-guiding',
  calibrate: 'components.guider.native.controls.calibrate',
  loop: 'components.guider.onlyPictures',
  stop: 'components.guider.stop',
  resume: 'components.guider.native.controls.resume',
  pause: 'components.guider.native.controls.pause',
  dither: 'components.guider.native.controls.dither',
  mark: 'components.guider.native.incidents.mark.title',
  clearCalibration: 'components.guider.native.controls.actions.clear-calibration',
  findStar: 'components.guider.phd2.autoSelectStar',
  star: 'components.guider.phd2.starComponents.show',
  calibrationAssistant: 'components.guider.calibrationAssistant.title',
  calibrationData: 'components.guider.phd2.reviewCalibration',
};

const { t } = useI18n();
const showMore = ref(false);
const moreId = useId();

function label(action, inBar = false) {
  // In the bar a calibration is the way to start, behind "More" it is one of the extras
  if (inBar && action === 'calibrate') return t('components.guider.calibrateAndStart');
  if (action === 'star' && props.starShown) return t('components.guider.phd2.starComponents.hide');
  return t(LABELS[action]);
}

function runMore(action) {
  showMore.value = false;
  emit('run', action);
}
</script>

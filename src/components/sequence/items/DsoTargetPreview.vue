<template>
  <!-- What the target looks like, with the camera frame. A tap opens it in the SkyAtlas. -->
  <button
    v-if="hasPosition"
    type="button"
    class="relative block w-full max-w-52 aspect-square mx-auto overflow-hidden rounded-control border border-line-strong bg-ground disabled:cursor-default"
    :disabled="!canEditFraming"
    :title="$t('components.celestiaAtlas.openInAtlas')"
    :aria-label="$t('components.celestiaAtlas.openInAtlas')"
    @click="editFraming"
  >
    <img v-if="url" :src="url" alt="" class="absolute inset-0 w-full h-full object-cover" />
    <span
      v-else
      class="absolute inset-0 flex items-center justify-center p-3 text-center text-xs text-content-muted"
    >
      <Spinner v-if="loading" />
      <template v-else>{{ $t('components.sequence.items.dso.previewUnavailable') }}</template>
    </span>
    <span
      v-if="url && frameStyle"
      class="absolute left-1/2 top-1/2 border border-accent"
      :style="frameStyle"
    />
    <span
      v-if="url && frame && !frameStyle"
      class="absolute inset-x-0 top-0 bg-ground/80 p-1.5 text-center text-xs text-content-muted"
    >
      {{ $t('components.sequence.items.dso.previewFrameTooLarge') }}
    </span>
    <span v-if="canEditFraming" class="absolute bottom-1.5 right-1.5 rounded-md bg-ground/80 p-1">
      <CameraFramingIcon class="w-4 h-4 text-accent" />
    </span>
  </button>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import CameraFramingIcon from '@/components/icons/CameraFramingIcon.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import { useDsoContainerTarget } from '@/composables/useDsoContainerTarget';
import { loadTargetPreviewImage } from '@/services/targetPreviewImages';
import { apiStore } from '@/store/store';
import { cameraFrameDeg, previewFovDeg, previewFrameStyle } from '@/utils/targetPreview';

// Typed coordinates arrive field by field.
const SETTLE_MS = 600;

const props = defineProps({
  // The DSO container
  item: { type: Object, required: true },
});

const store = apiStore();
const { currentRaDeg, currentDecDeg, positionAngle, canEditFraming, editFraming } =
  useDsoContainerTarget(() => props.item);

// A container without a target stands at 0/0.
const hasPosition = computed(() => currentRaDeg.value !== 0 || currentDecDeg.value !== 0);
const frame = computed(() => cameraFrameDeg(store.profileInfo));
const fovDeg = computed(() => previewFovDeg(frame.value));
const frameStyle = computed(() =>
  previewFrameStyle(frame.value, fovDeg.value, positionAngle.value)
);

const url = ref('');
const loading = ref(false);
let request = null;
let settleTimer = null;

async function load() {
  const current = new AbortController();
  request = current;
  const image = await loadTargetPreviewImage(
    { raDeg: currentRaDeg.value, decDeg: currentDecDeg.value, fovDeg: fovDeg.value },
    current.signal
  );
  if (current !== request) return;
  url.value = image;
  loading.value = false;
}

function cancel() {
  request?.abort();
  request = null;
  clearTimeout(settleTimer);
}

function schedule(delay) {
  cancel();
  url.value = '';
  loading.value = hasPosition.value;
  if (!hasPosition.value) return;
  if (delay) settleTimer = setTimeout(load, delay);
  else load();
}

watch([currentRaDeg, currentDecDeg, fovDeg], () => schedule(SETTLE_MS));
schedule(0);

onBeforeUnmount(cancel);
</script>

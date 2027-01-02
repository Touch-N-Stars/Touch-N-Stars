<template>
  <div :style="{ width: pictureWidth }">
    <!-- A tap puts the target there; a drag moves it from where it is, so the finger does not
         cover the star. -->
    <div
      ref="pictureRef"
      data-testid="center-picture"
      class="relative overflow-hidden touch-none select-none cursor-crosshair"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="drag = null"
    >
      <img
        :src="picture"
        alt=""
        draggable="false"
        class="block w-full h-auto pointer-events-none"
        @load="onImageLoad"
      />
      <div
        data-testid="center-target"
        class="target absolute w-12 h-12 -ml-6 -mt-6 pointer-events-none"
        :style="{ left: `${(target.x + 0.5) * 100}%`, top: `${(target.y + 0.5) * 100}%` }"
        aria-hidden="true"
      />
    </div>
    <p
      class="py-2 text-center text-sm tabular-nums text-content-muted"
      data-testid="center-position"
    >
      <template v-if="position">
        RA {{ degreesToHMS(position.ra) }} · Dec {{ degreesToDMS(position.dec) }}
      </template>
      <template v-else>–</template>
    </p>
    <ButtonSlewCenterRotate
      :raAngle="position?.ra"
      :decAngle="position?.dec"
      :disabled="!position"
      @finished="slewAndCenterFinished"
    />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useElementSize } from '@vueuse/core';
import { useCameraStore } from '@/store/cameraStore';
import { useImagetStore } from '@/store/imageStore';
import { apiStore } from '@/store/store';
import { useFramingStore } from '@/store/framingStore';
import { degreesToHMS, degreesToDMS } from '@/utils/utils.js';
import { solvedImagePoint } from '@/utils/solvedImage';
import apiService from '@/services/apiService';
import ButtonSlewCenterRotate from '../mount/ButtonSlewCenterRotate.vue';

const props = defineProps({
  // From useCaptureSettings(): what the pictures of the page are taken with
  readForCapture: { type: Function, required: true },
});

const cameraStore = useCameraStore();
const framingStore = useFramingStore();
const store = apiStore();

// The picture and its solution as they were on opening: centering takes pictures of its own.
const picture = useImagetStore().imageData;
const solve = cameraStore.plateSolveResult;

const pictureRef = ref(null);
const { width, height } = useElementSize(pictureRef);
const aspect = ref(1.5);
// As wide as the screen allows while the button below stays on it, also on a phone held sideways
const pictureWidth = computed(() => `min(88vw, calc((95dvh - 8rem) * ${aspect.value}))`);

function onImageLoad({ target: image }) {
  if (image.naturalWidth && image.naturalHeight) {
    aspect.value = image.naturalWidth / image.naturalHeight;
  }
}

// From the middle of the picture, as a share of its size: -0.5 to 0.5
const target = ref({ x: 0, y: 0 });
const position = computed(() =>
  solvedImagePoint(
    solve,
    { x: target.value.x * width.value, y: target.value.y * height.value },
    { width: width.value, height: height.value },
    store.cameraInfo
  )
);

const TAP_SLOP_PX = 6;
const drag = ref(null);
const clamp = (share) => Math.min(0.5, Math.max(-0.5, share));

function onPointerDown(event) {
  if (!event.isPrimary || framingStore.isSlewingAndCentering) return;
  event.currentTarget.setPointerCapture?.(event.pointerId);
  drag.value = { x: event.clientX, y: event.clientY, from: { ...target.value }, moved: false };
}

function onPointerMove(event) {
  if (!drag.value || !event.isPrimary) return;
  const dx = event.clientX - drag.value.x;
  const dy = event.clientY - drag.value.y;
  if (!drag.value.moved && Math.hypot(dx, dy) < TAP_SLOP_PX) return;
  drag.value.moved = true;
  target.value = {
    x: clamp(drag.value.from.x + dx / width.value),
    y: clamp(drag.value.from.y + dy / height.value),
  };
}

function onPointerUp(event) {
  if (!drag.value || !event.isPrimary) return;
  if (!drag.value.moved) {
    const rect = pictureRef.value.getBoundingClientRect();
    target.value = {
      x: clamp((event.clientX - rect.left) / rect.width - 0.5),
      y: clamp((event.clientY - rect.top) / rect.height - 0.5),
    };
  }
  drag.value = null;
}

async function slewAndCenterFinished() {
  // A picture with another binning than chosen would be a surprise, the toast says why there is none
  if (await cameraStore.binningRestored()) {
    const { exposureTime, gain, solve } = props.readForCapture();
    cameraStore.capturePhoto(apiService, exposureTime, gain, solve);
  }
  cameraStore.slewModal = false;
  framingStore.showCenterModal = false;
}
</script>

<style scoped>
/* Four strokes around a free middle: the star to be centered stays visible. */
.target {
  --stroke: var(--color-accent);
  background:
    linear-gradient(var(--stroke), var(--stroke)) center top / 2px 35% no-repeat,
    linear-gradient(var(--stroke), var(--stroke)) center bottom / 2px 35% no-repeat,
    linear-gradient(var(--stroke), var(--stroke)) left center / 35% 2px no-repeat,
    linear-gradient(var(--stroke), var(--stroke)) right center / 35% 2px no-repeat;
  border: 1px solid var(--stroke);
  border-radius: 9999px;
}
</style>

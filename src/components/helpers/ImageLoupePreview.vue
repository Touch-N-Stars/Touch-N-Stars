<template>
  <Teleport to="body">
    <div class="image-loupe-preview" :style="wrapperStyle" aria-hidden="true">
      <img v-if="imageData" :src="imageData" :style="imageStyle" draggable="false" alt="" />
      <div class="image-loupe-crosshair">
        <span class="image-loupe-crosshair-h" />
        <span class="image-loupe-crosshair-v" />
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed } from 'vue';
import { LOUPE_SIZE as SIZE } from '@/utils/rawImage/regionStats';
import { loupePreviewRect } from '@/utils/loupeLayout';

const props = defineProps({
  imageData: { type: String, default: null },
  naturalX: { type: Number, default: 0 },
  naturalY: { type: Number, default: 0 },
  naturalWidth: { type: Number, default: 0 },
  naturalHeight: { type: Number, default: 0 },
  clientX: { type: Number, default: 0 },
  clientY: { type: Number, default: 0 },
  imageRotation: { type: Number, default: 0 },
  zoomFactor: { type: Number, default: 1 },
});

const wrapperStyle = computed(() => {
  const viewport =
    typeof window !== 'undefined'
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: SIZE, height: SIZE };
  const { left, top } = loupePreviewRect(
    { clientX: props.clientX, clientY: props.clientY },
    viewport
  );
  return {
    width: `${SIZE}px`,
    height: `${SIZE}px`,
    transform: `translate(${Math.round(left)}px, ${Math.round(top)}px)`,
  };
});

const imageStyle = computed(() => {
  const half = SIZE / 2;
  const factor = props.zoomFactor || 1;
  return {
    position: 'absolute',
    left: '0',
    top: '0',
    width: `${props.naturalWidth}px`,
    height: `${props.naturalHeight}px`,
    maxWidth: 'none',
    maxHeight: 'none',
    transformOrigin: '0 0',
    transform: `translate(${half}px, ${half}px) scale(${factor}) rotate(${props.imageRotation}deg) translate(${-props.naturalX}px, ${-props.naturalY}px)`,
    userSelect: 'none',
    pointerEvents: 'none',
  };
});
</script>

<style scoped>
.image-loupe-preview {
  position: fixed;
  left: 0;
  top: 0;
  overflow: hidden;
  border-radius: 12px;
  background: #000;
  box-shadow:
    0 0 0 2px rgba(34, 211, 214, 0.85),
    0 8px 24px rgba(0, 0, 0, 0.6);
  pointer-events: none;
  z-index: 2147483000;
  will-change: transform;
}

.image-loupe-crosshair {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.image-loupe-crosshair-h,
.image-loupe-crosshair-v {
  position: absolute;
  background: rgba(34, 211, 214, 0.9);
}

.image-loupe-crosshair-h {
  left: 0;
  right: 0;
  top: 50%;
  height: 1px;
  transform: translateY(-0.5px);
}

.image-loupe-crosshair-v {
  top: 0;
  bottom: 0;
  left: 50%;
  width: 1px;
  transform: translateX(-0.5px);
}
</style>

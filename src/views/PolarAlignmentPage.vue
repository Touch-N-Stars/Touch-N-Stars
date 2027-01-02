<template>
  <!-- As high as the stage, so the buttons sit at its bottom edge -->
  <div
    class="container mx-auto -mb-6 flex max-w-5xl flex-col py-2 min-h-[calc(100dvh-var(--nav-top)-var(--statusbar-height)-env(safe-area-inset-bottom)-1rem)] landscape:min-h-[calc(100dvh-var(--statusbar-height)-env(safe-area-inset-bottom)-1rem)]"
  >
    <TppaPage />
  </div>
</template>

<script setup>
import TppaPage from '@/components/tppa/TppaPage.vue';
</script>

<template>
  <div v-if="store.imageHistoryInfo?.length > 0">
    <ImageFilterControls class="mb-5" />
    <SequenceImageHistory />
  </div>
  <p v-else class="tns-card text-center text-content-muted">
    {{ $t('components.sequence.noSequenceData') }}
  </p>
</template>

<script setup>
import ImageFilterControls from '@/components/imageHistory/ImageFilterControls.vue';
import SequenceImageHistory from '@/components/imageHistory/SequenceImageHistory.vue';
import { apiStore } from '@/store/store';

const store = apiStore();
</script>

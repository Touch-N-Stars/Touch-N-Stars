<template>
  <!-- Says what failed and what to do now; the raw reason stays folded away for support -->
  <div
    class="flex flex-col rounded-control border border-status-warn/40 bg-status-warn/10 px-3 pt-3"
    :class="{ 'pb-3': !detail || open }"
    role="status"
    data-testid="failure-notice"
  >
    <div class="flex items-start gap-3">
      <span class="tns-dot bg-status-warn mt-1.5 shrink-0"></span>
      <p class="min-w-0 text-sm text-content break-words">{{ message }}</p>
    </div>
    <template v-if="detail">
      <FoldButton v-model="open" :label="$t('common.technicalDetails')" />
      <p v-if="open" class="select-text text-xs text-content-muted break-words">{{ detail }}</p>
    </template>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import FoldButton from '@/components/helpers/FoldButton.vue';

defineProps({
  // Translated, without error codes
  message: { type: String, required: true },
  // Untranslated reason from the backend, e.g. error.message
  detail: { type: String, default: '' },
});

const open = ref(false);
</script>

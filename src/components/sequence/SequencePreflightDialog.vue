<template>
  <!-- What looks wrong before the start -->
  <Modal :show="warnings.length > 0" max-width="max-w-md" @close="$emit('answer', false)">
    <template #header>
      <h2 class="text-xl font-bold text-status-warn">
        {{ $t('components.rigChecks.preflightTitle') }}
      </h2>
    </template>
    <template #body>
      <div class="w-full flex flex-col gap-4" data-testid="preflight-warnings">
        <ul class="list-disc pl-5 text-sm text-content space-y-1">
          <li v-for="warning in warnings" :key="warning.key">
            {{ $t(`components.rigChecks.${warning.key}`, warning.params) }}
          </li>
        </ul>
        <div class="flex justify-end gap-3">
          <button
            v-if="offersEdit"
            class="tns-btn-primary w-auto!"
            data-testid="preflight-edit"
            @click="editSequence"
          >
            {{ $t('components.overview.openSequence') }}
          </button>
          <button v-else class="tns-btn-secondary w-auto!" @click="$emit('answer', false)">
            {{ $t('general.cancel') }}
          </button>
          <button
            class="w-auto!"
            :class="offersEdit ? 'tns-btn-secondary' : 'tns-btn-primary'"
            data-testid="preflight-start-anyway"
            @click="$emit('answer', true)"
          >
            {{ $t('components.rigChecks.startAnyway') }}
          </button>
        </div>
      </div>
    </template>
  </Modal>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Modal from '@/components/helpers/Modal.vue';
import { useSimpleMode } from '@/composables/useSimpleMode';

const props = defineProps({
  // From useSequencePreflight(): { key, params }
  warnings: { type: Array, required: true },
});
const emit = defineEmits(['answer']);

const route = useRoute();
const router = useRouter();
const { active: simpleModeActive } = useSimpleMode();

// Without a picture in it the sequence itself is what needs work
const offersEdit = computed(
  () =>
    props.warnings.some(({ key }) => key === 'noExposures') &&
    !simpleModeActive.value &&
    route.path !== '/sequence'
);

function editSequence() {
  emit('answer', false);
  router.push('/sequence');
}
</script>

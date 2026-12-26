<template>
  <div class="container w-full flex flex-col items-center justify-center">
    <div class="flex space-x-3 items-center w-full gap-2">
      <NumberInputPicker
        v-model="position"
        :label="$t('components.focuser.new_position')"
        labelKey="components.focuser.new_position"
        :min="0"
        :max="999999"
        :step="1"
        :decimalPlaces="0"
        placeholder="1"
        inputId="focuser-position"
        wrapperClass="flex-1"
      />
      <button
        :class="
          store.focuserInfo.IsMoving
            ? 'tns-btn-danger w-auto shrink-0 whitespace-nowrap'
            : 'tns-btn-secondary w-auto shrink-0 whitespace-nowrap'
        "
        @click="store.focuserInfo.IsMoving ? stopFocuser() : moveFocuser()"
      >
        <StopIcon v-if="store.focuserInfo.IsMoving" class="h-5 w-5" />
        <span v-else>{{ $t('components.focuser.move') }}</span>
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, watch } from 'vue';
import { StopIcon } from '@heroicons/vue/24/outline';
import apiService from '@/services/apiService';
import { reportBackendRefusal } from '@/utils/backendErrors';
import { apiStore } from '@/store/store';
import NumberInputPicker from '@/components/helpers/NumberInputPicker.vue';

const store = apiStore();
const position = ref(0);
const loading = ref(false);

async function moveFocuser() {
  try {
    loading.value = true;
    const response = await apiService.moveFocuser(position.value);
    reportBackendRefusal(response, 'components.backendErrors.focuserMove');
  } catch (error) {
    console.error('Error moving focuser:', error);
  } finally {
    loading.value = false;
  }
}

async function stopFocuser() {
  try {
    // Refused with 409 while an autofocus, sequence or filter offset run moves the focuser.
    const response = await apiService.focusAction('stop-move');
    if (reportBackendRefusal(response, 'components.backendErrors.focuserStop')) return;
    console.log('Focuser stopped');
  } catch (error) {
    console.error('Error stopping focuser:', error);
  }
}

onMounted(() => {
  position.value = store.focuserInfo.Position || 100;
});
watch(
  () => store.focuserInfo.Position,
  (newPosition) => {
    if (newPosition !== position.value) {
      position.value = newPosition;
    }
  }
);
</script>

<style scoped></style>

<template>
  <Modal max-width="max-w-lg" :show="show" @close="$emit('close')">
    <template #header>
      <h2 class="text-xl font-bold">{{ $t('plugins.telescopius.apiKey.title') }}</h2>
    </template>

    <template #body>
      <div class="w-full max-w-md mx-auto space-y-3">
        <!-- API access -->
        <div class="text-content text-sm leading-relaxed">
          <p class="mb-3">
            {{ $t('plugins.telescopius.apiKey.description') }}
          </p>
          <p class="mb-3">
            <a
              href="https://telescopius.com/api"
              target="_blank"
              class="inline-flex items-center min-h-touch text-accent underline"
            >
              {{ $t('plugins.telescopius.apiKey.linkText') }}
            </a>
          </p>
          <p class="text-content-muted">
            {{ $t('plugins.telescopius.apiKey.securityNote') }}
          </p>
        </div>

        <!-- API Key Form -->
        <form @submit.prevent="saveApiKey">
          <!-- API Key Input -->
          <div class="space-y-3">
            <label for="apiKey" class="block text-sm font-medium text-content">
              {{ $t('plugins.telescopius.apiKey.title') }}
            </label>
            <input
              id="apiKey"
              v-model="localApiKey"
              type="password"
              autocomplete="new-password"
              :placeholder="$t('plugins.telescopius.apiKey.placeholder')"
              class="tns-input"
            />
          </div>

          <!-- Status -->
          <div v-if="hasCurrentApiKey" class="flex items-center text-status-ok text-sm">
            <svg class="w-4 h-4 mr-2" fill="currentColor" viewBox="0 0 20 20">
              <path
                fill-rule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                clip-rule="evenodd"
              />
            </svg>
            {{ $t('plugins.telescopius.apiKey.configured') }}
          </div>

          <!-- Buttons -->
          <div class="flex flex-col sm:flex-row gap-3 pt-4">
            <button
              type="submit"
              :disabled="!localApiKey.trim() || isLoading"
              class="tns-btn-primary"
            >
              <Spinner v-if="isLoading" size="sm" />
              {{ $t('plugins.telescopius.apiKey.save') }}
            </button>

            <button
              v-if="hasCurrentApiKey"
              type="button"
              @click="deleteApiKey"
              :disabled="isLoading"
              class="tns-btn-danger"
            >
              {{ $t('plugins.telescopius.apiKey.delete') }}
            </button>

            <button type="button" @click="$emit('close')" class="tns-btn-secondary">
              {{ $t('plugins.telescopius.apiKey.cancel') }}
            </button>
          </div>
        </form>
      </div>
    </template>
  </Modal>
</template>

<script setup>
import Spinner from '@/components/helpers/Spinner.vue';
import { ref, computed, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import Modal from '@/components/helpers/Modal.vue';
import { useTelescopisStore } from '../store/telescopiusStore';
import { useToastStore } from '@/store/toastStore';
import telescopiusApiService from '../services/telescopiusApiService';

const { t: $t } = useI18n();

const emit = defineEmits(['close', 'apiKeySaved', 'apiKeyDeleted']);

defineProps({
  show: {
    type: Boolean,
    default: false,
  },
});

const telescopiusStore = useTelescopisStore();
const toastStore = useToastStore();
const localApiKey = ref('');
const isLoading = ref(false);

const hasCurrentApiKey = computed(() => telescopiusStore.hasApiKey);

onMounted(async () => {
  if (!telescopiusStore.isLoaded) {
    await telescopiusStore.loadApiKey();
  }
});

async function saveApiKey() {
  if (!localApiKey.value.trim()) return;

  isLoading.value = true;
  try {
    // Validate the API key first
    const validation = await telescopiusApiService.validateApiKey(localApiKey.value.trim());

    if (!validation.valid) {
      toastStore.showToast({
        title: 'API Key Validation Failed',
        message: validation.message,
        type: 'error',
      });
      return;
    }

    // If validation passes, save the API key
    await telescopiusStore.saveApiKey(localApiKey.value.trim());
    localApiKey.value = '';
    emit('apiKeySaved');
    emit('close');
  } catch (error) {
    toastStore.showToast({
      title: 'Fehler beim Speichern',
      message: $t('plugins.telescopius.apiKey.errors.saveFailed'),
      type: 'error',
    });
  } finally {
    isLoading.value = false;
  }
}

async function deleteApiKey() {
  isLoading.value = true;
  try {
    await telescopiusStore.deleteApiKey();
    localApiKey.value = '';
    emit('apiKeyDeleted');
    emit('close');
  } catch (error) {
    toastStore.showToast({
      title: 'Fehler beim Löschen',
      message: $t('plugins.telescopius.apiKey.errors.deleteFailed'),
      type: 'error',
    });
  } finally {
    isLoading.value = false;
  }
}
</script>

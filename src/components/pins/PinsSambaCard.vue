<template>
  <div class="tns-card">
    <div class="flex flex-row items-center justify-between gap-3">
      <div class="min-w-0">
        <h3 class="tns-section-title mb-1">{{ $t('plugins.pins.sambaTitle') }}</h3>
        <p class="text-content-muted text-sm">{{ $t('plugins.pins.sambaDescription') }}</p>
      </div>
      <div class="shrink-0">
        <toggleButton
          :status-value="enabled"
          @update:status-value="$emit('toggle', $event)"
          :disabled="disabled"
        />
      </div>
    </div>

    <p v-if="!enabled" class="mt-2 text-xs text-content-muted">
      {{ $t('plugins.pins.samba.firstEnable') }}
    </p>
    <div v-else class="mt-3 flex flex-col gap-2 text-sm text-content">
      <p>{{ $t('plugins.pins.samba.howTo') }}</p>
      <dl class="flex flex-col gap-2">
        <div v-for="row in addressRows" :key="row.label" class="rounded-control bg-surface-2 p-3">
          <dt class="text-xs text-content-muted">{{ row.label }}</dt>
          <dd class="font-mono break-all select-text">{{ row.value }}</dd>
        </div>
      </dl>
      <p class="text-xs text-content-muted">
        {{ $t('plugins.pins.samba.login', { user: SAMBA_USER, password: SAMBA_DEFAULT_PASSWORD }) }}
      </p>
      <p v-if="addresses.outside" class="text-xs text-status-warn break-words">
        {{ $t('plugins.pins.samba.outside', { folder: imageFolder, share: SAMBA_SHARE_FOLDER }) }}
      </p>
      <p class="text-xs text-status-warn">{{ $t('plugins.pins.samba.openAccess') }}</p>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import toggleButton from '@/components/helpers/toggleButton.vue';
import { useSettingsStore } from '@/store/settingsStore';
import { apiStore } from '@/store/store';
import {
  SAMBA_DEFAULT_PASSWORD,
  SAMBA_SHARE_FOLDER,
  SAMBA_USER,
  sambaAddresses,
} from '@/utils/sambaShare';

const { t } = useI18n();
const settingsStore = useSettingsStore();
const store = apiStore();

// The address the app itself uses; the browser served by the rig has none in the settings.
const host = computed(() => settingsStore.connection.ip || window.location.hostname);
const imageFolder = computed(() => store.profileInfo?.ImageFileSettings?.FilePath ?? '');
const addresses = computed(() => sambaAddresses(host.value, imageFolder.value));
const addressRows = computed(() => [
  { label: t('plugins.pins.samba.windows'), value: addresses.value.windows },
  { label: t('plugins.pins.samba.mac'), value: addresses.value.mac },
]);

defineProps({
  enabled: {
    type: Boolean,
    required: true,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
});

defineEmits(['toggle']);
</script>

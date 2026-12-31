<template>
  <div v-if="settings" class="tns-card">
    <div class="flex flex-row items-center justify-between gap-3">
      <div class="min-w-0">
        <h3 class="tns-section-title mb-1">{{ $t('plugins.pins.mcp.title') }}</h3>
        <p class="text-content-muted text-sm">{{ $t('plugins.pins.mcp.description') }}</p>
      </div>
      <div class="shrink-0">
        <toggleButton
          :label="$t('plugins.pins.mcp.title')"
          :status-value="settings.Enabled"
          :disabled="busy || settings.EnabledFromEnvironment"
          @update:status-value="setEnabled"
        />
      </div>
    </div>

    <p v-if="settings.Broken" class="mt-3 text-sm text-status-warn">
      {{ $t('plugins.pins.mcp.broken') }}
    </p>
    <p v-if="fromEnvironment" class="mt-3 text-sm text-status-warn">
      {{ $t('plugins.pins.mcp.fromEnvironment') }}
    </p>
    <p v-if="error" role="alert" class="mt-3 text-sm text-status-danger break-words">
      {{ $t('plugins.pins.mcp.failed', { error }) }}
    </p>

    <div v-if="settings.Enabled" class="mt-4 flex flex-col gap-4 text-sm text-content">
      <div class="flex flex-row items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="font-medium">{{ $t('plugins.pins.mcp.control') }}</p>
          <p class="text-xs text-content-muted">
            {{
              $t(
                settings.Control
                  ? 'plugins.pins.mcp.controlOn'
                  : hasToken
                    ? 'plugins.pins.mcp.controlOff'
                    : 'plugins.pins.mcp.controlNeedsCode'
              )
            }}
          </p>
        </div>
        <div class="shrink-0">
          <toggleButton
            :label="$t('plugins.pins.mcp.control')"
            :status-value="settings.Control"
            :disabled="busy || !canControl"
            @update:status-value="changeControl"
          />
        </div>
      </div>

      <div class="flex flex-col gap-2">
        <p class="font-medium">{{ $t('plugins.pins.mcp.code') }}</p>
        <p class="text-xs text-content-muted">
          {{ $t(hasToken ? 'plugins.pins.mcp.codeSet' : 'plugins.pins.mcp.codeMissing') }}
        </p>
        <div v-if="!settings.TokenFromEnvironment" class="flex flex-wrap gap-2">
          <button
            type="button"
            class="tns-btn-primary w-auto!"
            :disabled="busy"
            @click="renewToken"
          >
            {{ $t(hasToken ? 'plugins.pins.mcp.renewCode' : 'plugins.pins.mcp.createCode') }}
          </button>
          <button
            v-if="settings.HasToken"
            type="button"
            class="tns-btn-danger w-auto!"
            :disabled="busy"
            @click="dropToken"
          >
            {{ $t('plugins.pins.mcp.removeCode') }}
          </button>
        </div>
      </div>

      <p v-if="codeUnclear" class="text-status-warn" data-testid="mcp-code-unclear">
        {{ $t('plugins.pins.mcp.codeUnclear') }}
      </p>
      <p v-if="token" class="text-status-warn">{{ $t('plugins.pins.mcp.codeOnce') }}</p>
      <dl class="flex flex-col gap-2">
        <div
          v-for="row in rows"
          :key="row.key"
          class="flex items-center justify-between gap-3 rounded-control bg-surface-2 p-3"
        >
          <div class="min-w-0">
            <dt class="text-xs text-content-muted">{{ row.label }}</dt>
            <dd class="font-mono break-all select-text">{{ row.value }}</dd>
          </div>
          <button type="button" class="tns-btn-secondary w-auto! shrink-0" @click="copy(row)">
            {{ $t(copied === row.key ? 'plugins.pins.mcp.copied' : 'plugins.pins.mcp.copy') }}
          </button>
        </div>
      </dl>
      <p class="text-xs text-content-muted">{{ $t('plugins.pins.mcp.reconnect') }}</p>
      <p class="text-xs text-status-warn">{{ $t('plugins.pins.mcp.trustedNetwork') }}</p>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import toggleButton from '@/components/helpers/toggleButton.vue';
import apiPinsService from '@/services/apiPinsService';
import { useSettingsStore } from '@/store/settingsStore';
import { useToastStore } from '@/store/toastStore';
import { copyText } from '@/utils/clipboard';
import { mcpAddress, mcpCommand, usePinsMcp } from './composables/usePinsMcp';

const { t } = useI18n();
const settingsStore = useSettingsStore();
const toastStore = useToastStore();
const {
  settings,
  token,
  busy,
  error,
  codeUnclear,
  hasToken,
  canControl,
  fromEnvironment,
  attach,
  detach,
  load,
  setEnabled,
  setControl,
  createToken,
  removeToken,
} = usePinsMcp(apiPinsService, {
  rig: `${settingsStore.connection.ip || window.location.host}:${settingsStore.connection.port}`,
});

const copied = ref('');
let copiedTimer;

const address = computed(() =>
  mcpAddress(settingsStore.connection.ip || window.location.hostname, settings.value)
);
const rows = computed(() => [
  { key: 'address', label: t('plugins.pins.mcp.address'), value: address.value },
  ...(token.value
    ? [
        { key: 'code', label: t('plugins.pins.mcp.code'), value: token.value },
        {
          key: 'command',
          label: t('plugins.pins.mcp.example'),
          value: mcpCommand(address.value, token.value),
        },
      ]
    : []),
]);

const confirm = (action, message) =>
  toastStore.showConfirmation(action, message, action, t('common.cancel'));

async function changeControl(control) {
  if (
    control &&
    !(await confirm(t('plugins.pins.mcp.control'), t('plugins.pins.mcp.confirmControl')))
  ) {
    return;
  }
  await setControl(control);
}

async function renewToken() {
  if (
    hasToken.value &&
    !(await confirm(t('plugins.pins.mcp.renewCode'), t('plugins.pins.mcp.confirmRenew')))
  ) {
    return;
  }
  await createToken();
}

async function dropToken() {
  if (await confirm(t('plugins.pins.mcp.removeCode'), t('plugins.pins.mcp.confirmRemove'))) {
    await removeToken();
  }
}

async function copy(row) {
  try {
    await copyText(row.value);
    copied.value = row.key;
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => (copied.value = ''), 3000);
  } catch (failure) {
    console.error('Copying failed:', failure?.message);
  }
}

onMounted(() => {
  attach();
  load();
});
onBeforeUnmount(() => {
  detach();
  clearTimeout(copiedTimer);
});
</script>

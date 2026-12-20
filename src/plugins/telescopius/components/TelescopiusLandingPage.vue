<template>
  <div class="tns-card text-sm">
    <p class="text-content-muted pb-3">{{ $t('plugins.telescopius.import.description') }}</p>
    <details class="group border-t border-line">
      <summary
        class="min-h-touch flex items-center justify-between gap-2 cursor-pointer font-semibold"
      >
        {{ $t('plugins.telescopius.landing.apiSetup.title') }}
        <ChevronDownIcon class="size-5 shrink-0 text-content-muted group-open:rotate-180" />
      </summary>
      <p class="mb-4 text-content-muted">
        {{ $t('plugins.telescopius.landing.apiSetup.description') }}
      </p>
      <div class="space-y-4">
        <div class="flex gap-3">
          <div
            class="grid place-items-center size-7 shrink-0 rounded-full bg-accent/10 text-accent text-sm font-bold"
          >
            1
          </div>
          <div class="flex-1 min-w-0">
            <h4 class="text-content font-semibold mb-2">
              {{ $t('plugins.telescopius.landing.apiSetup.step1.title') }}
            </h4>
            <p class="text-content text-sm mb-3">
              {{ $t('plugins.telescopius.landing.apiSetup.step1.description') }}
            </p>
            <a
              href="https://telescopius.com/users/register"
              target="_blank"
              rel="noopener noreferrer"
              class="tns-btn-secondary inline-flex items-center gap-2"
            >
              {{ $t('plugins.telescopius.landing.apiSetup.step1.button') }}
            </a>
          </div>
        </div>

        <div class="flex gap-3">
          <div
            class="grid place-items-center size-7 shrink-0 rounded-full bg-accent/10 text-accent text-sm font-bold"
          >
            2
          </div>
          <div class="flex-1 min-w-0">
            <h4 class="text-content font-semibold mb-2">
              {{ $t('plugins.telescopius.landing.apiSetup.step2.title') }}
            </h4>
            <p class="text-content text-sm mb-3">
              {{ $t('plugins.telescopius.landing.apiSetup.step2.description') }}
            </p>
            <a
              href="https://telescopius.com/api"
              target="_blank"
              rel="noopener noreferrer"
              class="tns-btn-secondary inline-flex items-center gap-2"
            >
              {{ $t('plugins.telescopius.landing.apiSetup.step2.button') }}
            </a>
          </div>
        </div>

        <div class="flex gap-3">
          <div
            class="grid place-items-center size-7 shrink-0 rounded-full bg-accent/10 text-accent text-sm font-bold"
          >
            3
          </div>
          <div class="flex-1 min-w-0">
            <h4 class="text-content font-semibold mb-2">
              {{ $t('plugins.telescopius.landing.apiSetup.step3.title') }}
            </h4>
            <p class="text-content text-sm mb-3">
              {{ $t('plugins.telescopius.landing.apiSetup.step3.description') }}
            </p>
            <ul class="text-content-muted text-sm space-y-1 mb-3">
              <li>
                •
                <strong>{{ $t('plugins.telescopius.landing.apiSetup.step3.config.name') }}:</strong>
                {{ $t('plugins.telescopius.landing.apiSetup.step3.config.nameValue') }}
              </li>
              <li>
                •
                <strong
                  >{{
                    $t('plugins.telescopius.landing.apiSetup.step3.config.description')
                  }}:</strong
                >
                {{ $t('plugins.telescopius.landing.apiSetup.step3.config.descriptionValue') }}
              </li>
              <li>
                •
                <strong
                  >{{ $t('plugins.telescopius.landing.apiSetup.step3.config.accessType') }}:</strong
                >
                {{ $t('plugins.telescopius.landing.apiSetup.step3.config.accessTypeValue') }}
              </li>
              <li>
                •
                <strong
                  >{{ $t('plugins.telescopius.landing.apiSetup.step3.config.ipLimit') }}:</strong
                >
                {{ $t('plugins.telescopius.landing.apiSetup.step3.config.ipLimitValue') }}
              </li>
            </ul>
          </div>
        </div>

        <div class="flex gap-3">
          <div
            class="grid place-items-center size-7 shrink-0 rounded-full bg-accent/10 text-accent text-sm font-bold"
          >
            4
          </div>
          <div class="flex-1 min-w-0">
            <h4 class="text-content font-semibold mb-2">
              {{ $t('plugins.telescopius.landing.apiSetup.step4.title') }}
            </h4>
            <p class="text-content text-sm mb-3">
              {{ $t('plugins.telescopius.landing.apiSetup.step4.description') }}
            </p>
            <button
              @click="$emit('openApiKeyModal')"
              class="tns-btn-secondary flex items-center gap-2"
            >
              <KeyIcon class="size-5 shrink-0" />
              {{ $t('plugins.telescopius.landing.apiSetup.step4.button') }}
            </button>
          </div>
        </div>
      </div>

      <p class="my-3 text-content-muted">{{ $t('plugins.telescopius.apiKey.securityNote') }}</p>
    </details>
    <details class="group border-t border-line">
      <summary
        class="min-h-touch flex items-center justify-between gap-2 cursor-pointer text-sm font-semibold"
      >
        {{ $t('plugins.telescopius.landing.whatIsPlugin.title') }}
        <ChevronDownIcon class="size-5 shrink-0 text-content-muted group-open:rotate-180" />
      </summary>
      <div class="pb-3">
        <p class="text-content text-sm mb-4">
          {{ $t('plugins.telescopius.landing.whatIsPlugin.description') }}
        </p>
        <ul class="text-content-muted text-sm space-y-1">
          <li>• {{ $t('plugins.telescopius.landing.whatIsPlugin.features.loadLists') }}</li>
          <li>• {{ $t('plugins.telescopius.landing.whatIsPlugin.features.navigate') }}</li>
          <li>• {{ $t('plugins.telescopius.landing.whatIsPlugin.features.framingAssistant') }}</li>
          <li>• {{ $t('plugins.telescopius.landing.whatIsPlugin.features.offlineCache') }}</li>
        </ul>
      </div>
    </details>

    <details class="group border-t border-line">
      <summary
        class="min-h-touch flex items-center justify-between gap-2 cursor-pointer text-sm font-semibold"
      >
        {{ $t('plugins.telescopius.landing.whatIsTelecopius.title') }}
        <ChevronDownIcon class="size-5 shrink-0 text-content-muted group-open:rotate-180" />
      </summary>
      <div class="pb-3">
        <p class="text-content text-sm mb-4">
          {{ $t('plugins.telescopius.landing.whatIsTelecopius.description') }}
        </p>
        <ul class="text-content-muted text-sm space-y-1 mb-4">
          <li>• {{ $t('plugins.telescopius.landing.whatIsTelecopius.features.database') }}</li>
          <li>• {{ $t('plugins.telescopius.landing.whatIsTelecopius.features.lists') }}</li>
          <li>• {{ $t('plugins.telescopius.landing.whatIsTelecopius.features.planning') }}</li>
          <li>• {{ $t('plugins.telescopius.landing.whatIsTelecopius.features.community') }}</li>
        </ul>
        <a
          href="https://telescopius.com"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center min-h-touch text-sm text-accent"
        >
          {{ $t('plugins.telescopius.landing.whatIsTelecopius.visitWebsite') }} →
        </a>
      </div>
    </details>

    <details class="group border-t border-line">
      <summary
        class="min-h-touch flex items-center justify-between gap-2 cursor-pointer text-sm font-semibold"
      >
        {{ $t('plugins.telescopius.landing.mainFeatures.title') }}
        <ChevronDownIcon class="size-5 shrink-0 text-content-muted group-open:rotate-180" />
      </summary>
      <div class="pb-3">
        <p class="text-content text-sm mb-4">
          {{ $t('plugins.telescopius.landing.mainFeatures.description') }}
        </p>
        <ul class="text-content-muted text-sm space-y-1">
          <li>• {{ $t('plugins.telescopius.landing.mainFeatures.features.autoImport') }}</li>
          <li>• {{ $t('plugins.telescopius.landing.mainFeatures.features.smartCache') }}</li>
          <li>• {{ $t('plugins.telescopius.landing.mainFeatures.features.directNavigation') }}</li>
          <li>
            • {{ $t('plugins.telescopius.landing.mainFeatures.features.framingIntegration') }}
          </li>
          <li>• {{ $t('plugins.telescopius.landing.mainFeatures.features.locationBased') }}</li>
        </ul>
      </div>
    </details>
  </div>
</template>
<script setup>
import { ChevronDownIcon, KeyIcon } from '@heroicons/vue/24/outline';
defineEmits(['openApiKeyModal']);
</script>

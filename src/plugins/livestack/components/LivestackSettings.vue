<template>
  <!-- The Livestack plugin's own options. Only on PINS - on Windows NINA they are on the
       plugin's options page. -->
  <Modal :show="show" @close="show = false">
    <template #header>
      <h2 class="text-xl font-bold">{{ t('plugins.livestack.configuration_title') }}</h2>
    </template>

    <template #body>
      <div class="flex flex-col gap-4 w-full">
        <!-- The modal body scrolls; long tabs (calibration) must not push the tabs out of view -->
        <div class="sticky top-0 z-10">
          <SegmentTabs v-model="activeTab" :tabs="tabs" />
        </div>
        <!-- One component for all tabs, so a pending number edit is still stored when the tab
             changes -->
        <LivestackPluginSettings :section="activeTab" />
      </div>
    </template>
  </Modal>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import Modal from '@/components/helpers/Modal.vue';
import SegmentTabs from '@/components/helpers/SegmentTabs.vue';
import LivestackPluginSettings from './LivestackPluginSettings.vue';

const show = defineModel('show', { type: Boolean, default: false });

const { t } = useI18n();
const activeTab = ref('storage');

const tabs = computed(() => [
  { value: 'storage', label: t('plugins.livestack.settings.storage.title') },
  { value: 'calibration', label: t('plugins.livestack.settings.calibration.title') },
  { value: 'output', label: t('plugins.livestack.settings.output.title') },
  { value: 'defaults', label: t('plugins.livestack.settings.tabs.defaults') },
]);
</script>

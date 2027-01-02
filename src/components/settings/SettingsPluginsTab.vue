<template>
  <div v-if="store.isBackendReachable" class="flex flex-col gap-4">
    <p v-if="!groups.length" class="tns-card text-center text-sm text-content-muted">
      {{ $t('components.settings.plugins.none') }}
    </p>
    <div v-for="group in groups" :key="group.id" class="flex flex-col gap-1">
      <h3 v-if="group.title" class="tns-section-title">{{ group.title }}</h3>
      <div class="tns-card flex flex-col divide-y divide-line py-1!">
        <SettingRow
          v-for="plugin in group.plugins"
          :key="plugin.id"
          :label="plugin.name"
          :description="detailsOf(plugin)"
          :data-testid="`plugin-${plugin.id}`"
        >
          <ToggleButton
            :label="plugin.name"
            :statusValue="plugin.enabled"
            @update:statusValue="(value) => togglePlugin(plugin.id, value)"
          />
        </SettingRow>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onMounted, computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiStore } from '@/store/store';
import { usePluginStore } from '@/store/pluginStore';
import { useSettingsStore } from '@/store/settingsStore';
import SettingRow from '@/components/helpers/SettingRow.vue';
import ToggleButton from '@/components/helpers/toggleButton.vue';
import { fetchLoadedNinaPlugins, useNinaPluginInstallStore } from '@/store/ninaPluginInstallStore';
import { getNinaPluginRequirement, isNinaPluginLoaded } from '@/utils/ninaPluginRequirement';

const { t } = useI18n();
const store = apiStore();
const pluginStore = usePluginStore();
const settingsStore = useSettingsStore();
const installStore = useNinaPluginInstallStore();

// The enabled ones first, as they were when the page opened: a tap must not move the row away
const enabledFirst = ref([]);
const inOrder = (plugins) =>
  [...plugins].sort(
    (a, b) =>
      enabledFirst.value.includes(b.id) - enabledFirst.value.includes(a.id) ||
      a.name.localeCompare(b.name)
  );

const groups = computed(() =>
  [
    { id: 'general', title: '', plugins: pluginStore.plugins.filter((p) => !p.isPins) },
    {
      id: 'pins',
      title: 'PINS',
      plugins:
        store.isPINS || settingsStore.isPINS ? pluginStore.plugins.filter((p) => p.isPins) : [],
    },
  ]
    .filter(({ plugins }) => plugins.length)
    .map((group) => ({ ...group, plugins: inOrder(group.plugins) }))
);

const detailsOf = ({ description, author, version }) =>
  [
    description,
    [version && `v${version}`, author && `${t('components.settings.plugins.author')}: ${author}`]
      .filter(Boolean)
      .join(' · '),
  ]
    .filter(Boolean)
    .join('\n');

const rememberEnabled = () =>
  (enabledFirst.value = pluginStore.plugins.filter((p) => p.enabled).map((p) => p.id));

onMounted(async () => {
  rememberEnabled();
  // Force reload to catch metadata changes
  await pluginStore.loadAndRegisterPlugins(true);
  rememberEnabled();
});

const togglePlugin = async (pluginId, enabled) => {
  try {
    await pluginStore.togglePlugin(pluginId, enabled);
  } catch (error) {
    console.error('Error toggling plugin:', error);
    return;
  }
  if (enabled) await offerMissingNinaPlugin(pluginId);
};

// On PINS, enabling a plugin whose NINA plugin is not loaded offers to install it right away.
async function offerMissingNinaPlugin(pluginId) {
  const plugin = pluginStore.plugins.find((p) => p.id === pluginId);
  const requirement = getNinaPluginRequirement(plugin);
  if (!store.isPINS || !requirement?.pinsPackage) return;

  const loaded = await fetchLoadedNinaPlugins();
  if (loaded === null || isNinaPluginLoaded(loaded, requirement)) return;
  installStore.offer({ pluginName: plugin.name, requirement });
}
</script>

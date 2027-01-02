<template>
  <!-- No own background: on the settings page the stage provides the ground,
       in the splash settings modal the Modal component provides its surface. -->
  <div
    ref="root"
    class="mx-auto flex w-full flex-col gap-4 p-2 sm:p-4"
    :class="twoPanes ? 'max-w-6xl' : 'max-w-4xl'"
  >
    <!-- Also over an open area while it is in use: the window may have become narrower -->
    <SearchField
      v-if="twoPanes || !current || searching"
      v-model="query"
      :label="t('components.settings.overview.search')"
      data-testid="settings-search"
    />

    <!-- /pins or a link to one of its areas without a PINS device -->
    <div
      v-if="!pins && (block === 'pins' || findArea(opened)?.pinsTab)"
      class="rounded-card border border-status-danger/40 bg-status-danger/10 p-4 text-center"
    >
      <p class="font-bold text-status-danger">{{ t('plugins.pins.title') }}</p>
      <p class="text-sm text-content-muted">{{ t('plugins.pins.notDetected') }}</p>
    </div>

    <div v-if="searching" data-testid="settings-results">
      <div
        v-if="found.length"
        class="flex flex-col divide-y divide-line rounded-card border border-line bg-surface-1"
      >
        <button
          v-for="{ area, label } in found"
          :key="`${area.id}-${label}`"
          type="button"
          class="flex min-h-touch w-full items-center gap-2 px-4 py-2 text-left"
          @click="openArea(area.id)"
        >
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="text-sm font-semibold text-content break-words">
              {{ label ?? areaTitle(area) }}
            </span>
            <span v-if="label" class="text-xs text-content-muted">{{ areaTitle(area) }}</span>
          </span>
          <ChevronRightIcon class="h-5 w-5 shrink-0 text-content-faint" />
        </button>
      </div>
      <p v-else class="p-4 text-center text-sm text-content-muted">
        {{ t('components.settings.overview.empty') }}
      </p>
    </div>

    <!-- Hidden, not removed, during a search: the PINS areas keep running below -->
    <div
      v-show="!searching"
      ref="panes"
      :class="twoPanes ? 'grid grid-cols-[20rem_minmax(0,1fr)] items-start gap-4' : ''"
    >
      <!-- Side by side the list scrolls by itself, so it stays beside a long area -->
      <div
        v-if="twoPanes || !current"
        ref="overview"
        :class="twoPanes ? 'sticky overflow-y-auto overscroll-contain' : ''"
        :style="twoPanes ? listStyle : null"
        data-testid="settings-overview"
      >
        <OverviewNav
          :blocks="blocks"
          :activeId="twoPanes ? current?.id : null"
          testPrefix="settings-area"
          @open="openArea"
        />
        <ExpertToggle v-model="showExpert" />
      </div>

      <section v-show="current" class="flex min-w-0 flex-col gap-3" data-testid="settings-content">
        <template v-if="current">
          <OverviewBack
            v-if="!twoPanes"
            :title="areaTitle(current)"
            data-testid="settings-back"
            @click="close"
          />
          <h2 v-else class="text-base font-semibold text-content">{{ areaTitle(current) }}</h2>
          <component :is="AREA_COMPONENTS[current.id]" v-if="!current.pinsTab" />
        </template>
        <!-- Once opened they stay: a running job keeps its log, and the tracking of an upgrade
             survives the restart that briefly drops the PINS detection -->
        <PinsAreas
          v-if="pinsOpened"
          v-show="showsPins(current)"
          :active="showsPins(current) ? current.id : null"
          :simple="simple"
        />
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronRightIcon } from '@heroicons/vue/24/outline';
import { apiStore } from '@/store/store';
import { usePluginStore } from '@/store/pluginStore';
import { useSettingsStore } from '@/store/settingsStore';
import { getAvailableLanguages } from '@/i18n';
import { useOverview } from '@/composables/useOverview';
import { useSimpleMode } from '@/composables/useSimpleMode';
import { findArea, listedAreas, searchAreas } from '@/utils/settingsAreas';
import { hasQuery } from '@/utils/textSearch';
import version from '@/version';
import OverviewBack from '@/components/helpers/OverviewBack.vue';
import OverviewNav from '@/components/helpers/OverviewNav.vue';
import SearchField from '@/components/helpers/SearchField.vue';
import ExpertToggle from '@/components/simpleMode/ExpertToggle.vue';
import PinsAreas from '@/components/pins/PinsAreas.vue';
import { availableUpdatePackages } from '@/components/pins/composables/usePinsUpdates';
import SettingsAppUpdateTab from '@/components/settings/SettingsAppUpdateTab.vue';
import SettingsConnectionTab from '@/components/settings/SettingsConnectionTab.vue';
import SettingsEquipmentTab from '@/components/settings/SettingsEquipmentTab.vue';
import SettingsHelpTab from '@/components/settings/SettingsHelpTab.vue';
import SettingsImageTab from '@/components/settings/SettingsImageTab.vue';
import SettingsInterfaceTab from '@/components/settings/SettingsInterfaceTab.vue';
import SettingsLocationTab from '@/components/settings/SettingsLocationTab.vue';
import SettingsMeridianFlipTab from '@/components/settings/SettingsMeridianFlipTab.vue';
import SettingsNavigationTab from '@/components/settings/SettingsNavigationTab.vue';
import SettingsPlateSolverTab from '@/components/settings/SettingsPlateSolverTab.vue';
import SettingsPluginsTab from '@/components/settings/SettingsPluginsTab.vue';
import SettingsPowerTab from '@/components/settings/SettingsPowerTab.vue';

const props = defineProps({
  /** Area to open, e.g. from a page that needs the location. */
  tab: { type: String, default: null },
  /** Block of the overview to start at. */
  block: { type: String, default: null },
  /** Room for the overview and the open area side by side. */
  twoPanes: { type: Boolean, default: false },
});

const AREA_COMPONENTS = {
  interface: SettingsInterfaceTab,
  navigation: SettingsNavigationTab,
  plugins: SettingsPluginsTab,
  upgrade: SettingsAppUpdateTab,
  help: SettingsHelpTab,
  connection: SettingsConnectionTab,
  location: SettingsLocationTab,
  equipment: SettingsEquipmentTab,
  image: SettingsImageTab,
  plateSolver: SettingsPlateSolverTab,
  meridianFlip: SettingsMeridianFlipTab,
  power: SettingsPowerTab,
};

const { t } = useI18n();
const store = apiStore();
const settingsStore = useSettingsStore();
const pluginStore = usePluginStore();

const { active: simpleModeActive } = useSimpleMode();
const showExpert = ref(false);
const simple = computed(() => simpleModeActive.value && !showExpert.value);

const query = ref('');
const searching = computed(() => hasQuery(query.value));
const root = ref(null);
const overview = ref(null);
const panes = ref(null);

// Side by side the list stays where it starts, below title and search, and ends above the status bar
const listTop = ref(0);
const listStyle = computed(() => ({
  top: `${listTop.value}px`,
  maxHeight: `calc(100dvh - ${listTop.value}px - var(--statusbar-height) - env(safe-area-inset-bottom) - var(--stage-inset) - 0.5rem)`,
}));
function measureList() {
  if (!props.twoPanes || searching.value) return;
  listTop.value = Math.round(panes.value.getBoundingClientRect().top + window.scrollY);
}
const resizeObserver = new ResizeObserver(measureList);
onMounted(() => resizeObserver.observe(root.value));
onBeforeUnmount(() => resizeObserver.disconnect());

// A restart of the services drops the detection for a moment
const pins = ref(store.isPINS);
watch(
  () => store.isPINS,
  (isPins) => (pins.value ||= isPins)
);

// The PINS areas talk to its daemon, so a link to one of them waits until there is one
const isOffered = (id) => pins.value || !findArea(id)?.pinsTab;

// Without a connection there is one thing to do here
const linkedArea = () =>
  findArea(props.tab)?.id ?? (store.isBackendReachable || props.block ? null : 'connection');
const { opened, open, close } = useOverview(root, {
  twoPanes: () => props.twoPanes,
  covered: (id) => searching.value || !isOffered(id),
  initial: linkedArea(),
});

const areas = computed(() =>
  listedAreas({
    connected: store.isBackendReachable,
    pins: pins.value,
    simple: simple.value,
    openId: opened.value,
  })
);

// Side by side there is always one open
const current = computed(() => {
  if (opened.value && isOffered(opened.value)) return findArea(opened.value);
  if (!props.twoPanes) return undefined;
  return areas.value.find(({ block }) => block === props.block) ?? areas.value[0];
});

const showsPins = (area) => Boolean(area?.pinsTab || (area?.pinsPart && pins.value));
const pinsOpened = ref(false);
watch(
  () => showsPins(current.value),
  (shown) => (pinsOpened.value ||= shown),
  { immediate: true }
);

const areaTitle = (area) => t((simple.value && area.simpleTitle) || area.title);

// What the line of an area says it is set to
const enabledPlugins = computed(() => pluginStore.plugins.filter((p) => p.enabled).length);
const summaries = computed(() => {
  const profile = store.profileInfo ?? {};
  const degrees = (value) => `${Number(value).toFixed(1)}°`;
  const site = profile.AstrometrySettings;
  const language = settingsStore.getLanguage();
  return {
    interface: getAvailableLanguages().find(({ code }) => code === language)?.name,
    plugins: t('components.settings.plugins.active', { count: enabledPlugins.value }),
    upgrade: version,
    connection: settingsStore.getInstance(settingsStore.selectedInstanceId)?.name,
    location: site && `${degrees(site.Latitude)} / ${degrees(site.Longitude)}`,
    equipment: [
      profile.TelescopeSettings?.Name,
      profile.TelescopeSettings?.FocalLength > 0 && `${profile.TelescopeSettings.FocalLength} mm`,
    ]
      .filter(Boolean)
      .join(' · '),
    image: profile.ImageFileSettings?.FileType,
    plateSolver: profile.PlateSolveSettings?.PlateSolverType,
  };
});

const BLOCKS = ['app', 'rig', 'pins', 'power'];
const blocks = computed(() =>
  BLOCKS.map((id) => ({
    id,
    title: id === 'power' ? '' : t(`components.settings.blocks.${id}`),
    entries: areas.value
      .filter((area) => area.block === id)
      .map((area) => ({
        id: area.id,
        title: areaTitle(area),
        summary: summaries.value[area.id],
        badge:
          area.id === 'upgrade' && availableUpdatePackages.value.length
            ? t('components.settings.updatesCount', { count: availableUpdatePackages.value.length })
            : '',
      })),
  })).filter(({ entries }) => entries.length)
);

const found = computed(() =>
  searching.value
    ? searchAreas(t, areas.value, query.value, {
        plugins: pluginStore.plugins.map((p) => p.name),
        upgrade: pins.value ? [t('components.settings.areas.upgrade')] : [],
      })
    : []
);

function openArea(id) {
  query.value = '';
  open(id);
}

async function showBlock() {
  if (!props.block) return;
  await nextTick();
  const list = overview.value;
  const target = list?.querySelector(`[data-block="${props.block}"]`);
  if (!target) return;
  if (props.twoPanes) list.scrollTop = target.offsetTop - list.offsetTop;
  else target.scrollIntoView();
}

// Another link to this page while it is open
watch(
  () => [props.tab, props.block],
  async () => {
    query.value = '';
    const id = linkedArea();
    if (id) {
      open(id);
    } else {
      await close();
      showBlock();
    }
  }
);

onMounted(async () => {
  showBlock();
  // Counts and names of the plugins, read anew for changed metadata
  await pluginStore.loadAndRegisterPlugins(true);
});
</script>

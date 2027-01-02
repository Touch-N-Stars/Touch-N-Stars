<template>
  <div ref="root" class="flex flex-col gap-3">
    <!-- Header: search, reload, Basic/Advanced (full sheet only) -->
    <SearchField
      v-if="!namesMode && (twoPanes || !current)"
      v-model="query"
      :label="t('components.settings.overview.search')"
      data-testid="native-guider-settings-search"
    />
    <div v-if="!namesMode" class="flex items-center gap-2">
      <div
        class="flex flex-1 rounded-control border border-line-strong bg-surface-2 p-1"
        role="tablist"
      >
        <button
          type="button"
          role="tab"
          class="flex min-h-touch flex-1 items-center justify-center rounded-chip px-3 text-sm font-semibold transition-colors"
          :class="!advanced ? 'bg-accent-action text-white' : 'text-content-muted'"
          :aria-selected="!advanced"
          @click="setAdvanced(false)"
        >
          {{ t('components.guider.native.settings.basic') }}
        </button>
        <button
          type="button"
          role="tab"
          class="flex min-h-touch flex-1 items-center justify-center rounded-chip px-3 text-sm font-semibold transition-colors"
          :class="advanced ? 'bg-accent-action text-white' : 'text-content-muted'"
          :aria-selected="advanced"
          @click="setAdvanced(true)"
        >
          {{ t('components.guider.native.settings.advanced') }}
        </button>
      </div>
      <button
        type="button"
        class="tns-btn-secondary w-auto! shrink-0 px-3!"
        :disabled="store.settingsLoading"
        :title="t('components.guider.native.settings.refresh')"
        :aria-label="t('components.guider.native.settings.refresh')"
        @click="store.loadSettings()"
      >
        <ArrowPathIcon class="h-5 w-5" :class="{ 'animate-spin': store.settingsLoading }" />
      </button>
    </div>

    <!-- Load error (e.g. native guider not installed or another guider connected) -->
    <div
      v-if="store.settingsError"
      class="flex items-start gap-2 rounded-control border border-status-danger/40 bg-status-danger/10 p-3 text-sm text-status-danger"
    >
      <ExclamationTriangleIcon class="mt-0.5 h-5 w-5 shrink-0" />
      <div class="flex min-w-0 flex-col gap-1">
        <span class="font-semibold">{{ t('components.guider.native.settings.loadFailed') }}</span>
        <span class="break-words">{{ store.settingsError }}</span>
      </div>
    </div>

    <!-- Not connected: settings still editable, camera changes apply on connect -->
    <div
      v-else-if="visibleCount && !store.settingsConnected"
      class="rounded-control border border-line bg-surface-2 p-3 text-xs text-content-muted"
    >
      {{ t('components.guider.native.settings.notConnectedHint') }}
    </div>

    <!-- A setting that only applies after a reconnect was changed while connected -->
    <div
      v-if="store.reconnectNeeded"
      class="flex flex-wrap items-center justify-between gap-2 rounded-control border border-status-warn/40 bg-status-warn/10 p-3"
    >
      <span class="text-xs text-status-warn">
        {{ t('components.guider.native.settings.reconnectNeeded') }}
      </span>
      <button
        type="button"
        class="tns-btn-secondary w-auto! px-3! text-xs!"
        :disabled="store.reconnecting"
        @click="reconnect"
      >
        {{
          store.reconnecting
            ? t('components.guider.native.settings.reconnecting')
            : t('components.guider.native.settings.reconnectNow')
        }}
      </button>
    </div>
    <p v-if="store.reconnectError" class="text-xs text-status-danger break-words">
      {{
        t('components.guider.native.settings.reconnectFailed', { message: store.reconnectError })
      }}
    </p>

    <!-- Loading -->
    <div
      v-if="store.settingsLoading && !store.settings.length"
      class="flex items-center justify-center gap-2 p-6 text-sm text-content-muted"
    >
      <ArrowPathIcon class="h-5 w-5 animate-spin" />
      {{ t('components.guider.native.settings.loading') }}
    </div>

    <!-- Flat list of the requested settings (wizard / connect dialog) -->
    <div v-if="namesMode" class="flex flex-col divide-y divide-line">
      <NativeSettingField
        v-for="setting in namedSettings"
        :key="setting.name"
        :setting="setting"
        :compact="compact"
      />
      <div
        v-if="!store.settingsLoading && !store.settingsError && !namedSettings.length"
        class="py-3 text-sm text-content-muted"
      >
        {{ t('components.guider.native.settings.empty') }}
      </div>
    </div>

    <!-- Search results over all groups, advanced settings included -->
    <div v-else-if="query.trim()" class="flex flex-col gap-3">
      <button
        v-for="entry in foundGroups"
        :key="entry.id"
        type="button"
        class="tns-btn-secondary justify-between!"
        @click="openGroup(entry.id)"
      >
        {{ entry.title }}
        <ChevronRightIcon class="h-5 w-5 shrink-0" />
      </button>
      <div
        v-if="found.length"
        class="flex flex-col divide-y divide-line rounded-card border border-line bg-surface-1 px-4"
      >
        <template v-for="group in found" :key="group.group">
          <NativeSettingField
            v-for="setting in group.settings"
            :key="setting.name"
            :setting="setting"
            :caption="groupLabel(group.group)"
            :open="openSetting === setting.name"
            row
            @toggle="toggleSetting(setting.name)"
          />
        </template>
      </div>
      <p v-else-if="!foundGroups.length" class="p-4 text-center text-sm text-content-muted">
        {{ t('components.settings.overview.empty') }}
      </p>
    </div>

    <!-- Overview of the groups; the open one takes its place, or stands next to it -->
    <div v-else :class="twoPanes ? 'grid grid-cols-[20rem_minmax(0,1fr)] items-start gap-4' : ''">
      <div v-if="twoPanes || !current" data-testid="native-guider-settings-overview">
        <OverviewNav
          v-if="overview.length"
          :blocks="[{ id: 'guider', entries: overview }]"
          :activeId="twoPanes ? current?.id : null"
          testPrefix="native-guider-group"
          @open="openGroup"
        />
        <p v-else-if="!store.settingsLoading" class="p-4 text-center text-sm text-content-muted">
          {{ t('components.guider.native.settings.empty') }}
        </p>
      </div>

      <section v-if="current" class="flex min-w-0 flex-col gap-3">
        <OverviewBack
          v-if="!twoPanes"
          :title="current.title"
          data-testid="native-guider-settings-back"
          @click="close"
        />
        <h3 v-else class="text-base font-semibold text-content">{{ current.title }}</h3>

        <NativeDarkLibrary v-if="current.id === DARKS" />
        <div
          v-for="section in current.sections"
          :key="section.axis ?? 'all'"
          class="flex flex-col gap-1"
        >
          <h4 v-if="section.axis" class="tns-section-title">
            {{ t(`components.guider.native.settings.axes.${section.axis}`) }}
          </h4>
          <div
            class="flex flex-col divide-y divide-line rounded-card border border-line bg-surface-1 px-4"
          >
            <NativeSettingField
              v-for="setting in section.settings"
              :key="setting.name"
              :setting="setting"
              :open="openSetting === setting.name"
              :axisLabel="section.axis === 'ra' || section.axis === 'dec'"
              row
              @toggle="toggleSetting(setting.name)"
            />
          </div>
        </div>
        <!-- Settle criteria: settings of the N.I.N.A. profile, not the guider's own, so they are
             shown in Basic too -->
        <div v-if="current.id === 'Dither'" class="flex flex-col gap-1">
          <h4 class="tns-section-title">{{ t('components.guider.native.settings.settle') }}</h4>
          <div class="flex flex-col gap-3 rounded-card border border-line bg-surface-1 p-4">
            <p class="text-xs text-content-muted">
              {{ t('components.guider.native.settings.settleHint') }}
            </p>
            <SettingsSettle embedded />
          </div>
        </div>
        <!-- The device options of the guide camera. Gain, offset and binning are left out: the
             guider has them as settings of its own above. -->
        <GuideCameraSettings
          v-if="current.id === 'Camera' && hasGuideCameraSlot"
          :showExposure="false"
          class="rounded-card border border-line bg-surface-1 p-4 empty:hidden"
        />
      </section>
    </div>
  </div>
</template>

<script>
// Outside of setup, so it outlives the page: turning a tablet builds the page anew, and the open
// group stays open.
let lastGroup = null;
</script>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowPathIcon,
  ChevronRightIcon,
  ExclamationTriangleIcon,
} from '@heroicons/vue/24/outline';
import { useOverview } from '@/composables/useOverview';
import OverviewBack from '@/components/helpers/OverviewBack.vue';
import OverviewNav from '@/components/helpers/OverviewNav.vue';
import SearchField from '@/components/helpers/SearchField.vue';
import { useNativeGuiderStore } from '@/store/nativeGuiderStore';
import { useToastStore } from '@/store/toastStore';
import {
  textOr,
  groupSettings,
  sentinelEffectiveValue,
  settingApplies,
  settingLabel,
  withGroup,
} from '@/utils/nativeGuider';
import {
  searchSettings,
  settingChanged,
  settingSections,
  settingValueText,
  summarySettings,
} from '@/utils/nativeGuiderSettings';
import { matchesQuery } from '@/utils/textSearch';
import { readStored, writeStored } from '@/utils/safeStorage';
import NativeSettingField from '@/components/guider/native/NativeSettingField.vue';
import NativeDarkLibrary from '@/components/guider/native/NativeDarkLibrary.vue';
import GuideCameraSettings from '@/components/guider/GuideCameraSettings.vue';
import SettingsSettle from '@/components/guider/settingsSettle.vue';
import { apiStore } from '@/store/store';

const props = defineProps({
  /** Render only these settings, in this order, as a flat list (wizard / connect dialog). */
  names: { type: Array, default: null },
  compact: { type: Boolean, default: false },
  /** Room for the overview and the open group side by side. */
  twoPanes: { type: Boolean, default: false },
});

const { t, te } = useI18n();
const store = useNativeGuiderStore();

// Reconnecting disconnects the guider first: guiding stops, so ask like Stop does.
async function reconnect() {
  const ok = await useToastStore().showConfirmation(
    t('components.guider.native.settings.confirmReconnectTitle'),
    t('components.guider.native.settings.confirmReconnect'),
    t('common.confirm'),
    t('common.cancel')
  );
  if (ok) store.reconnectGuider();
}

const ADVANCED_KEY = 'nativeGuider.settings.advanced';
// PINS' guide camera slot (official NINA's profile has no GuideCameraSettings).
const mainStore = apiStore();
const hasGuideCameraSlot = computed(() => Boolean(mainStore.profileInfo?.GuideCameraSettings));

const advanced = ref(readStored(ADVANCED_KEY, 'false') === 'true');
const query = ref('');
const root = ref(null);
const { opened, open, close } = useOverview(root, {
  twoPanes: () => props.twoPanes,
  covered: () => Boolean(query.value.trim()),
  initial: lastGroup,
});
// Name of the one setting whose control is open
const openSetting = ref(null);

const namesMode = computed(() => Array.isArray(props.names) && props.names.length > 0);

const namedSettings = computed(() => {
  if (!namesMode.value) return [];
  return props.names
    .map((name) => store.settings.find((s) => s.name === name))
    .filter((s) => s && settingApplies(s, store.settings));
});

// No Dither group while the settings failed to load: the error box explains the empty sheet.
const groups = computed(() => {
  const list = groupSettings(store.settings, { advanced: advanced.value });
  return store.settingsError ? list : withGroup(list, 'Dither');
});

const visibleCount = computed(() =>
  namesMode.value
    ? namedSettings.value.length
    : groups.value.reduce((n, g) => n + g.settings.length, 0)
);

function setAdvanced(value) {
  advanced.value = value;
  writeStored(ADVANCED_KEY, value);
}

function groupLabel(group) {
  const key = `components.guider.native.settings.groups.${group}`;
  return textOr({ t, te }, key, group);
}

// Entry of the overview that is no group of the backend
const DARKS = 'DarkLibrary';

// "RA Predictive · Dec Predictive", "Exposure 2 s · Gain Default (120)"
function summaryOf(group) {
  return summarySettings(group)
    .map((setting) => {
      const effective = sentinelEffectiveValue(
        setting.name,
        mainStore.profileInfo?.GuideCameraSettings,
        mainStore.guideCameraInfo
      );
      const axis = { RaAlgorithm: 'ra', DecAlgorithm: 'dec' }[setting.name];
      const name = axis
        ? t(`components.guider.native.settings.axes.${axis}`)
        : settingLabel({ t, te }, setting);
      return `${name} ${settingValueText({ t, te }, setting, effective)}`;
    })
    .join(' · ');
}

const changedText = (count) =>
  count ? t('components.guider.native.settings.changedCount', { count }) : '';

const overview = computed(() => {
  if (store.settingsError && !groups.value.length) return [];
  const list = groups.value.map((group) => ({
    id: group.group,
    title: groupLabel(group.group),
    summary: summaryOf(group),
    badge: changedText(group.settings.filter(settingChanged).length),
    sections: group.settings.length ? settingSections(group.settings) : [],
  }));
  if (!store.settingsError && store.settings.length) {
    const title = t('components.guider.native.darks.title');
    const summary = store.darksRunning
      ? t('components.guider.native.darks.statusCapturing')
      : store.status?.darkLibrary || '';
    list.push({ id: DARKS, title, summary, sections: [] });
  }
  return list;
});

// Side by side there is always one open
const current = computed(
  () =>
    overview.value.find(({ id }) => id === opened.value) ??
    (props.twoPanes ? overview.value[0] : undefined)
);

const found = computed(() => searchSettings({ t, te }, store.settings, query.value));
// Settling, the dark library and the camera options are no settings of the guider: their group is
const foundGroups = computed(() =>
  overview.value.filter(({ id, title }) => {
    const settle = id === 'Dither' ? t('components.guider.native.settings.settle') : '';
    return matchesQuery(query.value, [title, settle]);
  })
);

function toggleSetting(name) {
  openSetting.value = openSetting.value === name ? null : name;
}
watch(query, () => (openSetting.value = null));

function openGroup(id) {
  query.value = '';
  openSetting.value = null;
  open(id);
}
watch(opened, (id) => {
  lastGroup = id;
  openSetting.value = null;
});

onMounted(() => {
  store.loadSettings();
});

// settingsConnected comes with the settings, so a connect or disconnect after they loaded left
// "Guider connected" and "the native guider is not connected" on screen together (wizard).
watch(
  () => mainStore.guiderInfo?.Connected,
  (connected, wasConnected) => {
    if (wasConnected !== undefined && connected !== wasConnected) store.loadSettings();
  }
);
</script>

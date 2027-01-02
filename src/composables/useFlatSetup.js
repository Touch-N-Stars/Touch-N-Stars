import { computed, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import apiService from '@/services/apiService';
import { useProfileSetting } from '@/composables/useProfileSetting';
import { useFlatassistantStore } from '@/store/flatassistantStore';
import { useSequenceStore } from '@/store/sequenceStore';
import { useSettingsStore } from '@/store/settingsStore';
import { apiStore } from '@/store/store';
import { reportBackendRefusal } from '@/utils/backendErrors';
import { runFlatsFromApp } from '@/utils/flatAppRun';
import {
  flatConfig,
  flatConfigKey,
  flatFields,
  flatMode,
  flatProfileWrite,
  setupFromOldSettings,
} from '@/utils/flatAssistant';
import { hasDimmablePanel } from '@/utils/simpleFlats';

const SAVE_DELAY_MS = 800;

/**
 * What the flat assistant page takes flats with, and the start of a run.
 *
 * The choices live in the settings store, the values of a filter in the profile, where N.I.N.A.'s
 * own flat wizard finds them too. A few values have no place there and stay with the choices.
 */
export function useFlatSetup() {
  const { t } = useI18n();
  const store = apiStore();
  const flatsStore = useFlatassistantStore();
  const sequenceStore = useSequenceStore();
  const settingsStore = useSettingsStore();

  // --- Choices ----------------------------------------------------------------------------------
  const setup = computed(
    () => settingsStore.flats.setup ?? setupFromOldSettings(settingsStore.flats)
  );
  function choose(change) {
    settingsStore.flats.setup = { ...setup.value, ...change };
  }

  const panelConnected = computed(() => Boolean(store.flatdeviceInfo?.Connected));
  const panelDimmable = computed(() => hasDimmablePanel(store.flatdeviceInfo));
  const light = computed({
    get: () => setup.value.light ?? (panelConnected.value ? 'panel' : 'tablet'),
    set: (value) => choose({ light: value }),
  });
  const adjust = computed({
    get: () => (panelDimmable.value ? setup.value.adjust : 'exposure'),
    set: (value) => choose({ adjust: value }),
  });
  const keepClosed = computed({
    get: () => setup.value.keepClosed,
    set: (value) => choose({ keepClosed: value }),
  });
  const mode = computed(() => flatMode({ light: light.value, adjust: adjust.value }));

  // --- Filters ----------------------------------------------------------------------------------
  // Several filters in one run need the plugin's own run, or PINS, where the app can do it
  const several = computed(() => store.isPINS || flatsStore.serverWorkflow === true);
  const filters = computed(() =>
    store.filterInfo?.Connected ? (store.filterInfo.AvailableFilters ?? []) : []
  );
  // In the order of the wheel. [null] = without a filter wheel.
  const selectedIds = computed(() => {
    if (!filters.value.length) return [null];
    const wanted = setup.value.filterIds ?? [store.filterInfo.SelectedFilter?.Id];
    const ids = filters.value.map((filter) => filter.Id).filter((id) => wanted.includes(id));
    return several.value ? ids : ids.slice(0, 1);
  });
  function toggleFilter(id) {
    const selected = selectedIds.value;
    if (!several.value) choose({ filterIds: [id] });
    else if (selected.includes(id)) choose({ filterIds: selected.filter((other) => other !== id) });
    else choose({ filterIds: [...selected, id] });
  }
  const nameOf = (id) => filters.value.find((filter) => filter.Id === id)?.Name ?? '';

  // --- Values -----------------------------------------------------------------------------------
  // Changed here, but maybe not in the profile yet: { [filter]: { [field]: value } }
  const drafts = reactive({});
  const configOf = (id) => {
    const key = flatConfigKey(id);
    const config = flatConfig(store.profileInfo, id, {
      ...setup.value.configs[key],
      ...drafts[key],
    });
    // The profile starts with 32000, more than most panels have
    if (panelDimmable.value) {
      const brightest = store.flatdeviceInfo.MaxBrightness;
      for (const field of ['brightness', 'minBrightness', 'maxBrightness']) {
        config[field] = Math.min(config[field], brightest);
      }
    }
    return config;
  };
  const fields = computed(() => flatFields(mode.value, panelConnected.value));

  // One after the other: "for all filters" can change dozens of values at once
  let queue = Promise.resolve();
  const timers = {};
  function saveLater(id, field) {
    const key = flatConfigKey(id);
    clearTimeout(timers[`${key}-${field}`]);
    timers[`${key}-${field}`] = setTimeout(() => {
      queue = queue.then(() => save(id, field)).catch(console.error);
    }, SAVE_DELAY_MS);
  }
  async function save(id, field) {
    const draft = drafts[flatConfigKey(id)];
    const value = draft[field];
    const { path, value: written } = flatProfileWrite(store.profileInfo, id, field, value);
    const response = await apiService.profileChangeValue(path, written);
    // Refused: show what the profile still has, unless it was changed again meanwhile
    if (
      reportBackendRefusal(response, 'components.flatassistant.values.notSaved') &&
      draft[field] === value
    ) {
      delete draft[field];
    }
  }

  function setValue(id, field, value) {
    const key = flatConfigKey(id);
    if (configOf(id)[field] === value) return;
    if (flatProfileWrite(store.profileInfo, id, field, value)) {
      (drafts[key] ??= {})[field] = value;
      saveLater(id, field);
    } else {
      const { configs } = setup.value;
      choose({ configs: { ...configs, [key]: { ...configs[key], [field]: value } } });
    }
  }
  /** The values of one filter for all the others that are chosen. */
  function copyToSelected(id) {
    const config = configOf(id);
    for (const other of selectedIds.value) {
      if (other === id) continue;
      for (const field of fields.value) setValue(other, field, config[field]);
    }
  }

  const counts = computed(() => selectedIds.value.map((id) => configOf(id).count));
  const countsDiffer = computed(() => new Set(counts.value).size > 1);
  const count = computed({
    get: () => (counts.value.length ? Math.max(...counts.value) : configOf(null).count),
    set: (value) => {
      // Also the default for filters without a number of their own
      setValue(null, 'count', value);
      for (const id of selectedIds.value) if (id !== null) setValue(id, 'count', value);
    },
  });
  const total = computed(() => counts.value.reduce((sum, value) => sum + value, 0));

  // Official ninaAPI has no dark flats. Sky flats go without: their exposure changes all the time.
  const darksAvailable = computed(() => several.value && light.value !== 'sky');
  const { value: darkCount, save: saveDarkCount } = useProfileSetting(
    'FlatWizardSettings-DarkFlatCount',
    { fallback: 0 }
  );

  // --- Start ------------------------------------------------------------------------------------
  /** Why no run can start now, '' when it can. */
  const blocker = computed(() => {
    if (sequenceStore.sequenceRunning) return t('components.flatassistant.blocked.sequence');
    if (light.value === 'panel' && !panelConnected.value) {
      return t('components.flatassistant.blocked.panel');
    }
    if (!selectedIds.value.length) return t('components.simpleMode.steps.flats.noFilterSelected');
    return '';
  });

  const starting = ref(false);
  async function start(ids = selectedIds.value) {
    if (blocker.value || starting.value || !ids.length) return;
    starting.value = true;
    try {
      const run = {
        mode: mode.value,
        keepClosed: keepClosed.value,
        darkCount: darksAvailable.value ? Number(darkCount.value) || 0 : 0,
        filters: ids.map((id) => ({ ...configOf(id), filterId: id, name: nameOf(id) })),
      };
      if (await flatsStore.detectServerWorkflow()) await flatsStore.startServerRun(run);
      else {
        // Resolves when the whole run is over
        starting.value = false;
        await runFlatsFromApp(flatsStore, run);
      }
    } finally {
      starting.value = false;
    }
  }

  // One object for the parts of the page, which get it as a prop
  return reactive({
    light,
    adjust,
    keepClosed,
    mode,
    panelConnected,
    panelDimmable,
    filters,
    several,
    selectedIds,
    toggleFilter,
    nameOf,
    fields,
    configOf,
    setValue,
    copyToSelected,
    count,
    countsDiffer,
    total,
    darksAvailable,
    darkCount,
    saveDarkCount,
    blocker,
    starting,
    start,
  });
}

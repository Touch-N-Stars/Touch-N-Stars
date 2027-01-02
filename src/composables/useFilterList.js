import { computed, ref } from 'vue';
import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { reportBackendRefusal } from '@/utils/backendErrors';
import { filterEntries, swappedPosition, swapWrites } from '@/utils/filterList';

const ERROR_KEY = 'components.backendErrors.filterList';

/** The filters of the profile; add(), remove() and swap() resolve true when N.I.N.A. took it. */
export function useFilterList() {
  const store = apiStore();
  const list = () => store.profileInfo?.FilterWheelSettings?.FilterWheelFilters ?? [];
  const entries = computed(() => filterEntries(list()));
  // The backend counts places in the list: a second change must not start on the old one
  const busy = ref(false);

  async function change(run) {
    if (busy.value) return false;
    busy.value = true;
    try {
      const done = await run();
      await store.fetchProfilInfos();
      return done;
    } finally {
      busy.value = false;
    }
  }

  async function send(request) {
    const response = await request;
    reportBackendRefusal(response, ERROR_KEY);
    return Boolean(response?.Success);
  }

  const add = () => change(() => send(apiService.filterAction('add-filter')));
  const remove = (index) => change(() => send(apiService.removeFilter(index)));

  // What points to a filter by its position moves along
  async function moveReferences(a, b) {
    const solver = store.profileInfo?.PlateSolveSettings?.Filter;
    const solverPosition = solver?.Position;
    if (solverPosition === a || solverPosition === b) {
      const response = await apiService.profileChangeValue(
        'PlateSolveSettings-Filter',
        String(swappedPosition(solverPosition, a, b))
      );
      reportBackendRefusal(response, 'components.backendErrors.plateSolveFilter');
    }
    const trained = await apiService.getTrainedFlatSettings();
    // Older servers do not know them
    if (!trained?.Success || !Array.isArray(trained.Response)) return;
    for (const [index, flat] of trained.Response.entries()) {
      const position = swappedPosition(flat.Filter, a, b);
      if (position === flat.Filter) continue;
      const { Binning, Gain, Offset, Brightness, Time } = flat;
      const binning = Binning ? `${Binning.X}x${Binning.Y}` : '1x1';
      const response = await apiService.updateTrainedFlatSetting(
        index,
        position,
        binning,
        Gain,
        Offset,
        Brightness,
        Time
      );
      if (reportBackendRefusal(response, 'components.backendErrors.trainedFlats')) return;
    }
  }

  /** Lets the filters at two places of the profile swap their slots, all of it or nothing. */
  const swap = (a, b) =>
    change(async () => {
      // Another client may have changed the list since the last poll
      const known = [a, b].map((index) => list()[index]?.Name).join('\n');
      await store.fetchProfilInfos();
      const filters = list();
      if (known !== [a, b].map((index) => filters[index]?.Name).join('\n')) return false;
      const positions = [filters[a].Position, filters[b].Position];

      const written = [];
      for (const write of swapWrites(filters, a, b)) {
        // Also one that failed on the way: it may have arrived
        written.push(write);
        if (await send(apiService.profileChangeValue(write.path, write.value))) continue;
        for (const { path, previous } of written) {
          await apiService.profileChangeValue(path, previous);
        }
        return false;
      }
      await moveReferences(...positions);
      return true;
    });

  return { entries, busy, add, remove, swap };
}

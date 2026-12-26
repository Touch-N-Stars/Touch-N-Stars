import apiService from '@/services/apiService';
import { apiStore } from '@/store/store';
import { reportBackendRefusal } from '@/utils/backendErrors';

/** Turns the wheel to the filter chosen in the store. Refused, the store gets the real one back. */
export async function selectFilter() {
  const store = apiStore();
  const chosen = store.filterNr;
  const response = await apiService.changeFilter(chosen);
  if (!reportBackendRefusal(response, 'components.backendErrors.filterChange')) return;
  // Another one may have been chosen meanwhile.
  if (store.filterNr === chosen) store.filterNr = store.filterInfo?.SelectedFilter?.Id ?? null;
}

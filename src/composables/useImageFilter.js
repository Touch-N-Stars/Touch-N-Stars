import { computed } from 'vue';
import { apiStore } from '@/store/store';
import { useSettingsStore } from '@/store/settingsStore';

export function getNightKey(dateString) {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (date.getHours() < 12) date.setDate(date.getDate() - 1);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function passesImageFilter(
  img,
  { selectedTarget, selectedFilter, selectedNight, selectedImageType }
) {
  if (!img) return false;
  if (selectedTarget !== null && img.TargetName !== selectedTarget) return false;
  if (selectedFilter !== null && img.Filter !== selectedFilter) return false;
  if (selectedNight !== null && getNightKey(img.Date) !== selectedNight) return false;
  if (selectedImageType !== null && img.ImageType !== selectedImageType) return false;
  return true;
}

export function applyImageFilter(images, filter) {
  if (!images) return [];
  return images.filter((img) => passesImageFilter(img, filter));
}

const VALUE_OF = {
  selectedTarget: (img) => img.TargetName,
  selectedImageType: (img) => img.ImageType,
  selectedFilter: (img) => img.Filter,
  selectedNight: (img) => getNightKey(img.Date),
};

export function useImageFilter() {
  const store = apiStore();
  const settingsStore = useSettingsStore();
  const filter = computed(() => settingsStore.monitorViewSetting.imageFilter);

  const allImages = computed(() => store.imageHistoryInfo || []);

  const availableTargets = computed(() => {
    const names = new Set(allImages.value.map((img) => img.TargetName).filter(Boolean));
    return [...names].sort();
  });

  const availableFilters = computed(() => {
    let base = allImages.value;
    if (filter.value.selectedTarget !== null)
      base = base.filter((img) => img.TargetName === filter.value.selectedTarget);
    if (filter.value.selectedNight !== null)
      base = base.filter((img) => getNightKey(img.Date) === filter.value.selectedNight);
    if (filter.value.selectedImageType !== null)
      base = base.filter((img) => img.ImageType === filter.value.selectedImageType);
    const filters = new Set(base.map((img) => img.Filter).filter(Boolean));
    return [...filters].sort();
  });

  const availableNights = computed(() => {
    let base = allImages.value;
    if (filter.value.selectedTarget !== null)
      base = base.filter((img) => img.TargetName === filter.value.selectedTarget);
    if (filter.value.selectedFilter !== null)
      base = base.filter((img) => img.Filter === filter.value.selectedFilter);
    if (filter.value.selectedImageType !== null)
      base = base.filter((img) => img.ImageType === filter.value.selectedImageType);
    const nights = new Set(base.map((img) => getNightKey(img.Date)).filter(Boolean));
    return [...nights].sort().reverse();
  });

  const availableImageTypes = computed(() => {
    const types = new Set(allImages.value.map((img) => img.ImageType).filter(Boolean));
    return [...types].sort();
  });

  const filteredImages = computed(() =>
    applyImageFilter(store.imageHistoryInfo || [], filter.value)
  );

  /**
   * The choice is kept across sessions. One that no picture has any more goes back to "all": its list
   * would be empty and its field blank, without a hint that anything is filtered.
   */
  function dropStaleSelections() {
    if (allImages.value.length === 0) return;
    const chosen = filter.value;
    for (const [key, valueOf] of Object.entries(VALUE_OF)) {
      if (chosen[key] === null) continue;
      if (!allImages.value.some((img) => valueOf(img) === chosen[key])) chosen[key] = null;
    }
    // These two offer only what fits the other choices.
    if (!availableFilters.value.includes(chosen.selectedFilter)) chosen.selectedFilter = null;
    if (!availableNights.value.includes(chosen.selectedNight)) chosen.selectedNight = null;
  }

  return {
    dropStaleSelections,
    filter,
    availableTargets,
    availableFilters,
    availableNights,
    availableImageTypes,
    filteredImages,
    getNightKey,
  };
}

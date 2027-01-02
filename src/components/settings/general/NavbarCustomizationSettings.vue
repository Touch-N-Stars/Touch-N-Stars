<template>
  <CustomizationList
    :title="$t('components.settings.navbarCustomization.title')"
    :hint="
      $t('components.settings.navbarCustomization.hint') +
      ' ' +
      $t('components.settings.navbarCustomization.barHint')
    "
    :items="orderedItems"
    :alwaysExpanded="alwaysExpanded"
    :hiddenIds="settingsStore.navbar?.hiddenItems ?? []"
    @reorder="settingsStore.setNavbarOrder($event)"
    @toggle="settingsStore.toggleNavbarItem($event)"
  />
</template>

<script setup>
import { computed } from 'vue';
import { useSettingsStore } from '@/store/settingsStore';
import { useAllNavItems, useNavItems } from '@/composables/useNavItems';
import CustomizationList from './CustomizationList.vue';

defineProps({
  // Inside the "More" menu, which already has a title
  alwaysExpanded: { type: Boolean, default: false },
});

const settingsStore = useSettingsStore();
const allItems = useAllNavItems();
const { barItems, simpleModeActive } = useNavItems();

const orderedItems = computed(() =>
  allItems.value.map((item) => ({
    ...item,
    alwaysVisible: item.id === 'settings',
    // The simple mode shows its own bar, not this order
    badgeKey:
      !simpleModeActive.value && barItems.value.some(({ id }) => id === item.id)
        ? 'components.navMore.inBar'
        : null,
  }))
);
</script>

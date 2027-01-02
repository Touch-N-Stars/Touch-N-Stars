<template>
  <!-- The areas of the PINS device in the settings. All of them stay mounted, only the active one
       shows: a running job keeps its log stream while the user looks at another one. -->
  <div>
    <PinsNetworkTab v-show="active === 'network'" :simple="simple" />
    <PinsServicesTab v-show="active === 'services'" :simple="simple" />
    <PinsSystemTab v-show="active === 'device'" :simple="simple" />
    <PinsIndiTab v-show="active === 'indi'" />
    <PinsSoftwareTab v-show="active === 'software'" />
    <PinsUpgradeTab v-show="active === 'upgrade'" />
  </div>
</template>

<script setup>
import PinsNetworkTab from '@/components/pins/tabs/PinsNetworkTab.vue';
import PinsServicesTab from '@/components/pins/tabs/PinsServicesTab.vue';
import PinsSystemTab from '@/components/pins/tabs/PinsSystemTab.vue';
import PinsIndiTab from '@/components/pins/tabs/PinsIndiTab.vue';
import PinsSoftwareTab from '@/components/pins/tabs/PinsSoftwareTab.vue';
import PinsUpgradeTab from '@/components/pins/tabs/PinsUpgradeTab.vue';

defineProps({
  /** Id of the area to show, see utils/settingsAreas.js. */
  active: { type: String, default: null },
  /** The simple mode shows what a night needs. */
  simple: { type: Boolean, default: false },
});
</script>

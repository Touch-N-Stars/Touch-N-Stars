<template>
  <div class="@container mx-auto flex max-w-md flex-col gap-3 p-2 md:max-w-5xl">
    <h1 class="text-center text-xl font-bold short:hidden">{{ $t('components.dome.title') }}</h1>
    <DeviceNotConnected
      v-if="!store.domeInfo.Connected"
      messageKey="components.dome.please_connect_dome"
      device="dome"
    />
    <template v-else>
      <div class="grid grid-cols-1 gap-3 @2xl:grid-cols-2 @2xl:items-start">
        <div class="flex min-w-0 flex-col gap-3">
          <DomeStatus :unanswered="control.unanswered.value" />
          <DomeFollow />
        </div>
        <div class="flex min-w-0 flex-col gap-3">
          <DomeTurn
            v-if="store.domeInfo.CanSetAzimuth"
            :pending="Boolean(control.pending.value)"
            @slew="control.move('slew', $event)"
          />
          <DomePositions v-if="hasPositions" :control="control" />
          <DomeGeometry v-if="store.profileInfo?.DomeSettings" />
        </div>
      </div>
      <!-- Last in the column, so it stays in reach above the status bar -->
      <DomeActionBar :control="control" />
    </template>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import DeviceNotConnected from '@/components/helpers/DeviceNotConnected.vue';
import DomeActionBar from '@/components/dome/DomeActionBar.vue';
import DomeFollow from '@/components/dome/DomeFollow.vue';
import DomeGeometry from '@/components/dome/DomeGeometry.vue';
import DomePositions from '@/components/dome/DomePositions.vue';
import DomeStatus from '@/components/dome/DomeStatus.vue';
import DomeTurn from '@/components/dome/DomeTurn.vue';
import { useDomeControl } from '@/composables/useDomeControl';
import { apiStore } from '@/store/store';

const store = apiStore();
const control = useDomeControl();

const hasPositions = computed(() => {
  const { CanFindHome, CanPark, CanSyncAzimuth, CanSetPark } = store.domeInfo;
  return CanFindHome || CanPark || CanSyncAzimuth || CanSetPark;
});
</script>

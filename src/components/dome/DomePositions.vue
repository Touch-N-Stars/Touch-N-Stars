<template>
  <section class="tns-card" :class="{ 'pb-2!': dome.CanSyncAzimuth || dome.CanSetPark }">
    <div v-if="dome.CanFindHome || dome.CanPark" class="flex gap-2">
      <button
        v-if="dome.CanFindHome"
        type="button"
        class="tns-btn-secondary min-w-0 flex-1"
        :disabled="busy || dome.AtHome"
        @click="control.move('home')"
      >
        <Spinner v-if="control.pending.value === 'home'" size="sm" />
        {{ $t('components.dome.control.home') }}
      </button>
      <button
        v-if="dome.CanPark"
        type="button"
        class="tns-btn-secondary min-w-0 flex-1"
        data-haptic="medium"
        :disabled="busy || dome.AtPark"
        @click="control.move('park')"
      >
        <Spinner v-if="control.pending.value === 'park'" size="sm" />
        {{ $t('components.dome.control.park') }}
      </button>
    </div>
    <template v-if="dome.CanSyncAzimuth || dome.CanSetPark">
      <button
        type="button"
        class="flex min-h-touch w-full items-center justify-between gap-3 text-sm font-semibold text-content"
        :aria-expanded="showMore"
        :aria-controls="moreId"
        @click="showMore = !showMore"
      >
        {{ $t('nav.more') }}
        <ChevronDownIcon
          class="h-5 w-5 shrink-0 text-content-muted transition-transform"
          :class="{ 'rotate-180': showMore }"
        />
      </button>
      <div v-if="showMore" :id="moreId" class="flex flex-col gap-2">
        <button
          v-if="dome.CanSyncAzimuth"
          type="button"
          class="tns-btn-secondary"
          :disabled="
            busy || !store.mountInfo.Connected || lacksDomeRadius(store.profileInfo?.DomeSettings)
          "
          @click="control.send('sync', 'sync')"
        >
          {{ $t('components.dome.control.sync') }}
        </button>
        <!-- N.I.N.A. refuses it while the dome is parked: that is the stored position already -->
        <button
          v-if="dome.CanSetPark"
          type="button"
          class="tns-btn-secondary"
          :disabled="busy || dome.AtPark"
          @click="setParkPosition"
        >
          {{ $t('components.dome.control.set_park') }}
        </button>
      </div>
    </template>
  </section>
</template>

<script setup>
import { computed, ref, useId } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronDownIcon } from '@heroicons/vue/24/outline';
import Spinner from '@/components/helpers/Spinner.vue';
import { apiStore } from '@/store/store';
import { useToastStore } from '@/store/toastStore';
import { lacksDomeRadius } from '@/utils/domeState';

// useDomeControl()
const props = defineProps({ control: { type: Object, required: true } });

const { t } = useI18n();
const store = apiStore();
const toastStore = useToastStore();
const showMore = ref(false);
const moreId = useId();

const dome = computed(() => store.domeInfo);
const busy = computed(() => Boolean(props.control.pending.value || dome.value.Slewing));

// Overwrites the stored position, which cannot be undone.
async function setParkPosition() {
  const confirmed = await toastStore.showConfirmation(
    t('components.dome.control.set_park'),
    t('components.dome.confirm_set_park'),
    t('components.dome.control.set_park'),
    t('common.cancel')
  );
  if (confirmed) await props.control.send('set-park-position', 'set_park');
}
</script>

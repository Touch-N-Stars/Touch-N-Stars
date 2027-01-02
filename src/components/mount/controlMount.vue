<template>
  <!-- short: on a phone held sideways the commands stand beside the direction pad -->
  <div class="flex flex-col gap-3 short:grid short:grid-cols-2 short:items-start">
    <!-- Nothing else works before it, so it comes first and stands out -->
    <ButtonUnpark v-if="store.mountIsParked" class="short:col-span-2" lead />

    <moveAxis hideUnpark />

    <div class="flex flex-col gap-3">
      <!-- Not the stop of the direction pad: that one ends a movement by hand over the mount socket
         and is off without it, this one ends a slew over HTTP. Always there, never behind a
         confirmation, because the mount may move although it reports nothing. -->
      <ButtonSlewStop />

      <template v-if="!store.mountIsParked">
        <section>
          <h3 class="tns-label mb-1.5">{{ $t('components.mount.control.trackingMode') }}</h3>
          <!-- Auto-fit grid: fits as many >=4rem buttons per row as the card allows and
             wraps the rest to the next row, so the tracking modes never spill
             over the card edge on narrow screens. Each cell keeps a >=48px tap size.
             Stop sits below the grid, its label does not fit a cell. -->
          <div class="grid grid-cols-[repeat(auto-fit,minmax(4rem,1fr))] gap-2">
            <ButtonTrackingMode />
          </div>
          <ButtonTrackingStop class="mt-2" />
        </section>
        <ButtonPark />
      </template>
    </div>

    <button
      type="button"
      class="tns-btn-secondary short:col-span-2"
      data-testid="mount-choose-target"
      @click="openFramingTarget"
    >
      <MagnifyingGlassIcon class="h-5 w-5 shrink-0" />
      {{ $t('components.simpleMode.steps.target.action') }}
    </button>
    <router-link to="/polar-alignment" class="tns-btn-secondary short:col-span-2">
      <ViewfinderCircleIcon class="h-5 w-5 shrink-0" />
      {{ $t('components.simpleMode.steps.polar.title') }}
    </router-link>

    <section class="border-t border-line short:col-span-2">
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
      <div v-if="showMore" :id="moreId" class="flex flex-col gap-3 pt-1">
        <div class="grid gap-2 xs:grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))]">
          <ButtonHome />
          <ButtonSetAsPark />
          <!-- Some mounts refuse every command as "parked" while they report the opposite -->
          <ButtonUnpark v-if="!store.mountIsParked" />
        </div>
        <div>
          <h3 class="tns-label mb-1.5">{{ $t('components.mount.control.reverse_axis') }}</h3>
          <div class="flex gap-x-2">
            <ProfileToggle
              class="flex-1"
              labelKey="components.mount.settings.reverse_primary_axis"
              settingKey="TelescopeSettings-PrimaryReversed"
              :spread="false"
            />
            <ProfileToggle
              class="flex-1"
              labelKey="components.mount.settings.reverse_secondary_axis"
              settingKey="TelescopeSettings-SecondaryReversed"
              :spread="false"
            />
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup>
import { ref, useId } from 'vue';
import {
  ChevronDownIcon,
  MagnifyingGlassIcon,
  ViewfinderCircleIcon,
} from '@heroicons/vue/24/outline';
import moveAxis from '@/components/mount/moveAxis.vue';
import ButtonSetAsPark from '@/components/mount/ButtonSetAsPark.vue';
import ButtonHome from '@/components/mount/ButtonHome.vue';
import ButtonUnpark from '@/components/mount/ButtonUnpark.vue';
import ButtonPark from '@/components/mount/ButtonPark.vue';
import ButtonSlewStop from '@/components/mount/ButtonSlewStop.vue';
import ButtonTrackingMode from '@/components/mount/ButtonTrackingMode.vue';
import ButtonTrackingStop from '@/components/mount/ButtonTrackingStop.vue';
import ProfileToggle from '@/components/helpers/settings/ProfileToggle.vue';
import { useSkyAtlas } from '@/composables/useSkyAtlas';
import { apiStore } from '@/store/store';

const store = apiStore();
const { openFramingTarget } = useSkyAtlas();
const showMore = ref(false);
const moreId = useId();
</script>

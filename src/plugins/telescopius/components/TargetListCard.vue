<template>
  <section class="tns-card p-0! overflow-hidden">
    <div class="flex items-center px-2">
      <button
        type="button"
        class="flex min-h-touch flex-1 min-w-0 items-center gap-2 rounded-control px-2 py-3 text-left hover:bg-surface-2 focus-visible:ring-inset focus-visible:ring-2 focus-visible:ring-accent"
        :aria-expanded="expanded"
        :title="
          $t(
            expanded
              ? 'plugins.telescopius.targetLists.hideObjects'
              : 'plugins.telescopius.targetLists.showObjects'
          )
        "
        @click="$emit('toggle')"
      >
        <ChevronDownIcon
          class="size-5 shrink-0 text-accent transition-transform"
          :class="{ 'rotate-180': expanded }"
        />
        <span class="min-w-0 flex-1">
          <span class="block font-semibold break-words">{{
            list.name || $t('plugins.telescopius.targetLists.unnamedList')
          }}</span>
          <span
            v-if="list.username || list.importedAt"
            class="block text-content-muted text-xs mt-1 break-words"
          >
            <template v-if="list.username">{{ list.username }} · ID: {{ list.id }}</template>
            <template v-else>{{ formatDate(list.importedAt) }}</template>
          </span>
        </span>
        <span
          class="shrink-0 rounded-full bg-surface-3 px-2 py-1 text-xs font-semibold tabular-nums text-content"
          :aria-label="$t('plugins.telescopius.import.targetsFound', { count: objectCount })"
          >{{ objectCount }}</span
        >
      </button>
      <button
        v-if="removable"
        type="button"
        class="tns-btn-ghost px-2! text-content-muted hover:text-status-danger"
        :aria-label="$t('plugins.telescopius.import.remove')"
        :title="$t('plugins.telescopius.import.remove')"
        @click="$emit('remove')"
      >
        <TrashIcon class="size-5" />
      </button>
    </div>

    <div v-if="expanded && list.objects" class="divide-y divide-line border-t border-line">
      <div v-if="mosaics.length" class="p-3 space-y-2">
        <button
          v-for="group in mosaics"
          :key="group.name"
          class="tns-btn-secondary text-accent"
          @click="$emit('mosaic', group)"
        >
          <Squares2X2Icon class="size-5 shrink-0" />
          <span class="min-w-0 break-words">{{
            $t('plugins.telescopius.openMosaic', { name: group.name, count: group.total })
          }}</span>
        </button>
      </div>
      <button
        v-for="(obj, index) in list.objects"
        :key="index"
        type="button"
        class="flex items-center gap-2 w-full min-h-touch py-3 px-4 text-left hover:bg-surface-2 active:bg-surface-3 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
        @click="$emit('select', obj, index)"
      >
        <span
          class="grid flex-1 min-w-0 grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 break-words text-sm"
        >
          <span class="block font-semibold">{{ obj.name }}</span>
          <span v-if="obj.familiarName" class="block text-content-muted sm:col-start-1">{{
            obj.familiarName
          }}</span>
          <span
            class="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums sm:col-start-2 sm:row-start-1 sm:row-span-2 sm:flex-col sm:justify-center sm:text-right sm:text-sm"
          >
            <span
              ><span class="text-content-muted">{{
                $t('plugins.telescopius.targetLists.ra')
              }}</span>
              {{ formatRA(obj) }}</span
            >
            <span
              ><span class="text-content-muted">{{
                $t('plugins.telescopius.targetLists.dec')
              }}</span>
              {{ formatDec(obj) }}</span
            >
          </span>
          <span
            v-if="obj.type || obj.constellation || Number.isFinite(obj.magnitude) || obj.size_deg"
            class="flex flex-wrap gap-x-3 text-content-muted text-xs sm:col-start-1"
          >
            <span v-if="obj.type || obj.constellation">{{
              [obj.type, obj.constellation].filter(Boolean).join(' · ')
            }}</span>
            <span v-if="Number.isFinite(obj.magnitude)"
              >{{ $t('plugins.telescopius.targetLists.magnitude') }}
              {{ obj.magnitude.toFixed(2) }}</span
            >
            <span v-if="obj.size_deg"
              >{{ $t('plugins.telescopius.targetLists.size') }} {{ obj.size_deg.toFixed(2) }}°</span
            >
          </span>
          <span v-if="obj.notes" class="block truncate text-xs text-content-muted sm:col-start-1">{{
            obj.notes
          }}</span>
        </span>
        <ChevronRightIcon class="size-4 shrink-0 text-content-muted" />
      </button>
    </div>
  </section>
</template>
<script setup>
import {
  ChevronDownIcon,
  ChevronRightIcon,
  Squares2X2Icon,
  TrashIcon,
} from '@heroicons/vue/24/outline';
import { completeMosaics } from '../utils/atlasTargets';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { degreesToHMS, degreesToDMS } from '@/utils/utils';

const { t: $t } = useI18n();

const props = defineProps({
  list: {
    type: Object,
    required: true,
  },
  expanded: {
    type: Boolean,
    default: false,
  },
  removable: {
    type: Boolean,
    default: false,
  },
});

defineEmits(['toggle', 'select', 'remove', 'mosaic']);

const mosaics = computed(() => completeMosaics(props.list.objects));
const objectCount = computed(() => props.list.objects?.length || 0);

// Telescopius returns RA in hours - both for API and CSV imported targets.
const formatRA = (obj) => degreesToHMS(obj.coordinates.ra * 15);
const formatDec = (obj) => degreesToDMS(obj.coordinates.dec);

const formatDate = (timestamp) => new Date(timestamp).toLocaleString();
</script>

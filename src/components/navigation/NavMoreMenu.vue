<template>
  <Modal
    :show="show"
    :sheet="!isTablet"
    :placement="placement"
    :maxWidth="isTablet ? 'max-w-md' : undefined"
    :title="$t('nav.more')"
    bodyMaxHeight="max-h-[76vh]"
    @close="$emit('close')"
  >
    <template #header>
      <h2 class="min-w-0 flex-1 truncate text-lg font-bold">
        {{ $t(editing ? 'components.navMore.editTitle' : 'nav.more') }}
      </h2>
      <button
        type="button"
        class="tns-btn-secondary mr-2 w-auto! px-3!"
        @click="editing = !editing"
      >
        <CheckIcon v-if="editing" class="h-5 w-5 shrink-0" />
        <PencilSquareIcon v-else class="h-5 w-5 shrink-0" />
        {{ $t(editing ? 'components.navMore.editDone' : 'components.navMore.edit') }}
      </button>
    </template>
    <template #body>
      <NavbarCustomizationSettings v-if="editing" class="w-full" alwaysExpanded />
      <nav v-else class="w-full space-y-3">
        <section v-for="group in groups" :key="group.id">
          <h3 class="tns-label mb-1.5">{{ $t(`components.navMore.${group.id}`) }}</h3>
          <div class="grid grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))] gap-2">
            <component
              :is="item.to ? RouterLink : 'button'"
              v-for="item in group.items"
              :key="item.id"
              :to="item.to"
              :type="item.to ? undefined : 'button'"
              data-haptic="light"
              class="flex min-h-18 flex-col items-center justify-center gap-1.5 rounded-control border px-1 py-2 text-content focus-visible:outline-2 focus-visible:outline-accent"
              :class="
                item.id === activeId
                  ? 'border-accent bg-accent/15'
                  : 'border-line bg-surface-2 hover:bg-surface-3'
              "
              @click="$emit('select', item)"
            >
              <NavIcon
                :id="item.id"
                :pluginIcon="item.icon"
                :disconnected="item.disconnected"
                :class="{ 'opacity-50': item.disconnected }"
              />
              <span
                class="line-clamp-2 w-full text-center text-xs font-medium leading-tight wrap-break-word"
                :class="{ 'text-content-muted': item.disconnected }"
              >
                {{ item.labelKey ? $t(item.labelKey) : item.label }}
              </span>
            </component>
          </div>
        </section>
      </nav>
    </template>
  </Modal>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { CheckIcon, PencilSquareIcon } from '@heroicons/vue/24/outline';
import Modal from '@/components/helpers/Modal.vue';
import NavbarCustomizationSettings from '@/components/settings/general/NavbarCustomizationSettings.vue';
import { useOrientation } from '@/composables/useOrientation';
import NavIcon from './NavIcon.vue';
import { NAV_GROUPS } from '@/utils/navItems';

const props = defineProps({
  show: { type: Boolean, default: false },
  items: { type: Array, required: true },
  activeId: { type: String, default: null },
});
defineEmits(['close', 'select']);

const { isLandscape, orientation } = useOrientation();
const TABLET_MIN_SIDE = 600;
const isTablet = computed(
  () => Math.min(orientation.value.width, orientation.value.height) >= TABLET_MIN_SIDE
);

// A sheet from the bottom on a phone. A tablet has the room to open it at the "More" button: the
// last one of the sidebar, or of the bar at the top.
const placement = computed(() => {
  if (!isTablet.value) return '';
  return isLandscape.value
    ? 'items-end justify-start pt-2 pl-[calc(var(--nav-width)+0.5rem)] pb-(--above-statusbar)'
    : 'items-start justify-end px-2 pt-[calc(82px+0.5rem)] pb-(--above-statusbar)';
});

const editing = ref(false);
watch(
  () => props.show,
  () => (editing.value = false)
);

const groups = computed(() =>
  NAV_GROUPS.map((id) => ({ id, items: props.items.filter((item) => item.group === id) })).filter(
    ({ items }) => items.length
  )
);
</script>

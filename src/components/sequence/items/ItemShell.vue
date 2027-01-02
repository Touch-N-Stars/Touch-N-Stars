<template>
  <!-- @container: the editor rows and the header below size themselves against the item's own
       width, which shrinks with nesting depth, rather than against the viewport. Note that
       container-type also makes this a containing block for position:fixed -- both popovers
       here teleport to body, and the draggable lists live in SequenceItem, not in here. -->
  <div class="@container flex-1 min-w-0">
    <!-- Header: left=name+summary, right=badges+edit (vertically centered) -->
    <div class="flex items-center gap-1.5">
      <!-- Left: name + summary stacked -->
      <div class="flex-1 min-w-0">
        <div class="flex items-center gap-1.5 min-w-0">
          <component
            :is="itemIcon"
            v-if="itemIcon"
            class="w-3.5 h-3.5 shrink-0"
            :class="itemIconColor"
          />
          <span
            class="text-sm font-medium text-content truncate min-w-0 @max-[18rem]:whitespace-normal @max-[18rem]:line-clamp-2"
            >{{ displayName }}</span
          >
          <span v-if="label" class="shrink-0 text-xs text-content-faint font-normal">{{
            label
          }}</span>
        </div>
        <div v-if="$slots.summary" class="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
          <slot name="summary" />
        </div>
        <!-- Narrow rows: the status below the name, which otherwise shrinks to a few letters -->
        <span
          v-if="statusLabel"
          class="hidden w-fit mt-1 rounded-full px-2 py-0.5 text-xs font-medium @max-[22rem]:block"
          :class="statusColor(status)"
        >
          {{ statusLabel }}
        </span>
      </div>

      <!-- Right: badges + edit, centered relative to full height -->
      <div class="shrink-0 flex items-center gap-1.5">
        <!-- Issues badge -->
        <button
          v-if="issues.length"
          ref="issuesRef"
          data-testid="sequence-item-issues"
          class="flex items-center gap-1 bg-status-danger/20 text-status-danger border border-status-danger/30 rounded-full px-1.5 py-0.5 text-xs hover:bg-status-danger/30 transition-colors"
          @click.stop="toggleIssues"
        >
          <ExclamationTriangleIcon class="w-3 h-3" />
          {{ issues.length }}
        </button>
        <Teleport to="body">
          <div
            v-if="issuesOpen"
            class="fixed z-top bg-surface-1 border border-status-danger/40 rounded-lg shadow-xl py-2 px-3 min-w-max max-w-xs"
            :style="issuesStyle"
            @click.stop
          >
            <p
              v-for="(iss, i) in issues"
              :key="i"
              class="text-status-danger text-xs flex items-start gap-1.5 py-0.5"
            >
              <ExclamationTriangleIcon class="w-3.5 h-3.5 shrink-0 mt-0.5" />
              {{ iss }}
            </p>
          </div>
        </Teleport>

        <!-- Status badge -->
        <span
          v-if="statusLabel"
          class="rounded-full px-2 py-0.5 text-xs font-medium @max-[22rem]:hidden"
          :class="statusColor(status)"
        >
          {{ statusLabel }}
        </span>

        <!-- Edit toggle -->
        <button
          v-if="hasEditor"
          class="p-1 rounded transition-colors"
          :class="
            isRunning
              ? 'text-content-faint opacity-50 cursor-not-allowed'
              : editing
                ? 'text-accent hover:bg-surface-3'
                : 'text-content-faint hover:text-content-muted hover:bg-surface-3'
          "
          :disabled="isRunning"
          :title="isRunning ? $t('components.sequence.runningLocked') : $t('common.edit')"
          @click.stop="editing = !editing"
        >
          <PencilSquareIcon class="w-4 h-4" />
        </button>
      </div>
    </div>

    <!-- Edit panel -->
    <div v-if="editing && hasEditor" class="border-t border-line mt-1 pt-2 space-y-2">
      <!-- Issues list -->
      <div
        v-if="issues.length"
        class="bg-status-danger/10 border border-status-danger/40 rounded-lg p-2 space-y-0.5"
      >
        <p
          v-for="(iss, i) in issues"
          :key="i"
          class="text-status-danger text-xs flex items-start gap-1"
        >
          <ExclamationTriangleIcon class="w-3.5 h-3.5 shrink-0 mt-0.5" />
          {{ iss }}
        </p>
      </div>

      <!-- Type-specific editor fields -->
      <slot name="editor" :save="save" :saving="saving" />

      <!-- Saving indicator -->
      <div v-if="saving" class="text-xs text-accent flex items-center gap-1">
        <Spinner size="sm" />
        {{ $t('components.sequence.items.saving') }}
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, useSlots, inject, unref, onMounted, onUnmounted } from 'vue';
import { ExclamationTriangleIcon, PencilSquareIcon } from '@heroicons/vue/24/outline';
import { typeIcon } from './typeIcons';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { STATUS_LABEL_KEYS, displayIssues, displayStatus } from '@/utils/sequenceStatus';
import { useI18n } from 'vue-i18n';
import Spinner from '@/components/helpers/Spinner.vue';

const props = defineProps({
  item: { type: Object, required: true },
  label: { type: String, default: '' },
});

const { t } = useI18n();
const slots = useSlots();
const store = useSequenceV2Store();
const editing = ref(false);
const saving = ref(false);
const issuesOpen = ref(false);
const issuesRef = ref(null);
const issuesStyle = ref({});

function toggleIssues() {
  if (issuesOpen.value) {
    issuesOpen.value = false;
    return;
  }
  if (issuesRef.value) {
    const rect = issuesRef.value.getBoundingClientRect();
    const left = Math.max(4, rect.right - 240);
    issuesStyle.value = { top: `${rect.bottom + 4}px`, left: `${left}px` };
  }
  issuesOpen.value = true;
}

function onOutsideClick(e) {
  if (issuesRef.value && !issuesRef.value.contains(e.target)) {
    issuesOpen.value = false;
  }
}
onMounted(() => document.addEventListener('click', onOutsideClick));
onUnmounted(() => document.removeEventListener('click', onOutsideClick));

// The flow view draws the item components in its rows for their summaries only and provides
// `sequenceReadOnly` there, so none of them offers its editor. Its detail panel provides a
// ref instead - read-only while the controls are locked - and `sequenceEditorOpen`, so the
// editor is open as soon as the panel shows the item.
const readOnly = inject('sequenceReadOnly', false);
const hasEditor = computed(() => !!slots.editor && !unref(readOnly));
const openByDefault = inject('sequenceEditorOpen', false);

// An item the sequencer is executing must not be edited. This also covers the composite
// items (SmartExposure, the flat items, TakeManyExposures), whose editors write to the
// ids of their hidden children rather than to this item's own id.
const isRunning = computed(() => props.item.Status === 'RUNNING');
if (openByDefault && !isRunning.value) editing.value = true;
watch(isRunning, (running) => {
  if (running) editing.value = false;
});

// A composite item hides its children, so their failure and their issues show on it.
const status = computed(() => displayStatus(props.item));
const issues = computed(() => displayIssues(props.item));
const statusLabel = computed(() => {
  if (!status.value || status.value === 'CREATED') return '';
  const key = STATUS_LABEL_KEYS[status.value];
  return key ? t(key) : status.value;
});

const itemIcon = computed(() => typeIcon(props.item.FullTypeName)?.icon ?? null);
const itemIconColor = computed(
  () => typeIcon(props.item.FullTypeName)?.color ?? 'text-content-muted'
);

const displayName = computed(() => {
  if (props.item.Name) return props.item.Name;
  const short = props.item.FullTypeName?.split('.')?.at(-1) ?? '';
  return short.replace(/([A-Z])/g, ' $1').trim();
});

/** Resolves to false when the value was not taken. */
async function save(key, value) {
  if (isRunning.value) return false;
  saving.value = true;
  const isTaken = await store.setProperty(props.item.Id, key, value);
  saving.value = false;
  return isTaken;
}

function statusColor(status) {
  switch (status) {
    case 'FINISHED':
      return 'bg-status-ok/20 text-status-ok border border-status-ok/50';
    case 'RUNNING':
      return 'bg-accent/20 text-accent border border-accent/50';
    case 'FAILED':
      return 'bg-status-danger/20 text-status-danger border border-status-danger/50';
    case 'DISABLED':
      return 'bg-surface-2 text-content-faint border border-line';
    default:
      return 'bg-surface-3 text-content-muted border border-line-strong';
  }
}
</script>

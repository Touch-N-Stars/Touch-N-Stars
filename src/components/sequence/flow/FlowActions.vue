<template>
  <div class="flex flex-col gap-2">
    <p v-if="running" class="text-xs text-content-faint">
      {{ $t('components.sequence.runningLocked') }}
    </p>

    <!-- Compact rows, icon over label: the phone sheet has to leave room for the editor
         above. tns-btn's px-4/text-sm are overridden so three fit side by side at 360px. -->
    <div class="grid grid-cols-3 gap-2">
      <button
        type="button"
        :class="[ACTION, 'tns-btn-secondary']"
        :disabled="ctx.busy.value || running"
        @click="run(() => store.enable(entity.Id, disabled))"
      >
        <component :is="disabled ? PlayCircleIcon : PauseCircleIcon" class="w-5 h-5" />
        {{ disabled ? $t('components.sequence.enable') : $t('components.sequence.disable') }}
      </button>
      <button
        type="button"
        :class="[ACTION, 'tns-btn-secondary']"
        :disabled="ctx.busy.value"
        @click="duplicate"
      >
        <DocumentDuplicateIcon class="w-5 h-5" />
        {{ $t('components.sequence.duplicate') }}
      </button>
      <button
        v-if="resettable"
        type="button"
        :class="[ACTION, 'tns-btn-secondary']"
        :disabled="ctx.busy.value || running"
        @click="run(() => store.resetStatus(entity.Id))"
      >
        <ArrowPathIcon class="w-5 h-5" />
        {{ $t('components.sequence.resetStatus') }}
      </button>
      <button
        v-else
        type="button"
        :class="[ACTION, 'tns-btn-danger']"
        :disabled="ctx.busy.value || running"
        @click="remove"
      >
        <TrashIcon class="w-5 h-5" />
        {{ $t('components.sequence.delete') }}
      </button>
    </div>

    <div
      v-if="kind !== 'global'"
      class="grid gap-2"
      :class="targets.length ? 'grid-cols-3' : 'grid-cols-2'"
    >
      <button
        type="button"
        :class="[ACTION, 'tns-btn-secondary']"
        :disabled="ctx.busy.value || running || !moves.up"
        @click="moveTo(moves.up)"
      >
        <ArrowUpIcon class="w-5 h-5" />
        {{ $t('components.sequence.flow.edit.moveUp') }}
      </button>
      <button
        type="button"
        :class="[ACTION, 'tns-btn-secondary']"
        :disabled="ctx.busy.value || running || !moves.down"
        @click="moveTo(moves.down)"
      >
        <ArrowDownIcon class="w-5 h-5" />
        {{ $t('components.sequence.flow.edit.moveDown') }}
      </button>
      <button
        v-if="targets.length"
        type="button"
        :class="[ACTION, 'tns-btn-secondary']"
        :disabled="ctx.busy.value || running"
        @click="moveOpen = true"
      >
        <ArrowsRightLeftIcon class="w-5 h-5" />
        {{ $t('components.sequence.flow.edit.moveInto') }}
      </button>
    </div>

    <!-- The reset takes the third place of the first row, so delete gets a row of its own -->
    <button
      v-if="resettable"
      type="button"
      class="tns-btn-danger text-xs!"
      :disabled="ctx.busy.value || running"
      @click="remove"
    >
      <TrashIcon class="w-5 h-5" />
      {{ $t('components.sequence.delete') }}
    </button>

    <div v-if="ctx.busy.value" class="flex items-center gap-2 text-xs text-accent">
      <Spinner size="sm" />
      {{ $t('components.sequence.items.saving') }}
    </div>

    <Modal
      :show="moveOpen"
      :sheet="sheet"
      zIndex="z-modal-raised"
      :maxWidth="sheet ? 'max-w-none' : 'max-w-md'"
      :title="$t('components.sequence.flow.edit.moveInto')"
      @close="moveOpen = false"
    >
      <template #header>
        <h2 class="text-lg font-bold truncate">
          {{ $t('components.sequence.flow.edit.moveInto') }}
        </h2>
      </template>
      <template #body>
        <div class="flex flex-col gap-1 w-full">
          <button
            v-for="target in targets"
            :key="target.id"
            type="button"
            class="min-h-touch px-3 py-2 flex flex-col justify-center text-left rounded-control hover:bg-surface-2 disabled:opacity-50"
            :disabled="ctx.busy.value"
            @click="moveInto(target)"
          >
            <span class="text-sm font-semibold text-content truncate w-full">{{
              target.name
            }}</span>
            <span
              v-if="target.path.length > 1"
              class="text-xs text-content-muted truncate w-full"
              >{{ target.path.slice(0, -1).join(' › ') }}</span
            >
          </button>
        </div>
      </template>
    </Modal>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowDownIcon,
  ArrowPathIcon,
  ArrowUpIcon,
  ArrowsRightLeftIcon,
  DocumentDuplicateIcon,
  PauseCircleIcon,
  PlayCircleIcon,
  TrashIcon,
} from '@heroicons/vue/24/outline';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { useToastStore } from '@/store/toastStore';
import {
  collectIds,
  entityName,
  findCreated,
  leafSteps,
  moveTargets,
  stepMoves,
} from '@/utils/sequenceFlow';
import Modal from '@/components/helpers/Modal.vue';
import Spinner from '@/components/helpers/Spinner.vue';
import { useFlowContext } from './flowContext';

const props = defineProps({
  entity: { type: Object, required: true },
  kind: { type: String, required: true },
  // Phone: the container picker docks to the bottom like the detail sheet.
  sheet: { type: Boolean, default: false },
});

const { t } = useI18n();

// Shared look of the action buttons.
const ACTION = 'flex flex-col items-center justify-center gap-0.5 px-1! py-1 text-xs!';
const store = useSequenceV2Store();
const toastStore = useToastStore();
const ctx = useFlowContext();
const moveOpen = ref(false);

// The node the sequencer executes keeps its place, its values and its state; a copy of it is
// harmless - the same rules as the full editor's menu.
const running = computed(() => props.entity.Status === 'RUNNING');
const disabled = computed(() => props.entity.Status === 'DISABLED');
// The plugin only resets steps and containers; for a trigger or condition it reports success
// without doing anything.
const resettable = computed(() => props.kind === 'step' || props.kind === 'container');
const moves = computed(() => stepMoves(store.data, props.entity.Id));
const targets = computed(() =>
  store.canMoveAcrossContainers ? moveTargets(store.data, props.entity.Id) : []
);

// One edit at a time: the controls of the whole flow wait until NINA answered and the tree
// was reloaded, so a second tap cannot add or move twice.
async function run(action) {
  if (ctx.busy.value) return false;
  ctx.busy.value = true;
  try {
    return await action();
  } finally {
    ctx.busy.value = false;
  }
}

async function moveTo(position) {
  if (!position) return;
  const id = props.entity.Id;
  if (await run(() => store.move(id, position.targetId, position.insertAfter))) ctx.reveal(id);
}

async function moveInto(target) {
  moveOpen.value = false;
  await moveTo(target.position);
}

async function duplicate() {
  const known = collectIds(store.data);
  if (!(await run(() => store.duplicate(props.entity.Id)))) return;
  // The copy opens in the panel, ready to be changed.
  const created = findCreated(store.data, known);
  if (created) {
    ctx.select(created.entity.Id, created.kind, created.ownerId);
    ctx.reveal(created.entity.Id);
  }
}

async function remove() {
  if (props.kind === 'container') {
    const steps = leafSteps(props.entity).length;
    if (steps) {
      const confirmed = await toastStore.showConfirmation(
        t('components.sequence.flow.edit.deleteContainerTitle'),
        t('components.sequence.flow.edit.deleteContainerMessage', {
          name: entityName(props.entity),
          steps: t('components.sequence.flow.steps', steps),
        }),
        t('components.sequence.delete'),
        t('general.cancel')
      );
      if (!confirmed) return;
    }
  }
  if (await run(() => store.remove(props.entity.Id))) ctx.clearSelection();
}
</script>

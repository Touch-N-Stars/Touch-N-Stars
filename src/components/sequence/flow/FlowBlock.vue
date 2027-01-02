<template>
  <!-- Every container sits in place and can be folded down to its head. A first-level
       container is a framed card; deeper ones are only a colored rule on the left, so even a
       deeply nested sequence fits a 360px phone (a frame costs about 30px of width per level,
       the rule about 12px). -->
  <section
    class="flex flex-col gap-2 transition-colors"
    :class="[shapeClass, frameClass]"
    :data-flow-id="block.id"
  >
    <!-- Header: a phase (Start / Targets / End) is a labelled rule, a container a titled frame -->
    <button
      v-if="block.phase"
      type="button"
      class="flex items-center gap-2 px-0.5 min-h-touch text-left"
      :aria-expanded="!folded"
      @click="toggleFolded"
    >
      <ChevronRightIcon
        class="w-4 h-4 shrink-0 text-content-muted transition-transform duration-200"
        :class="{ 'rotate-90': !folded }"
        aria-hidden="true"
      />
      <h3 class="text-sm font-bold text-content">{{ block.name }}</h3>
      <span v-if="folded" class="text-xs text-content-muted">{{ stepCount }}</span>
      <span class="flex-1 h-px bg-line" aria-hidden="true" />
      <span v-if="running" class="text-xs text-accent">{{
        $t('components.sequence.flow.running')
      }}</span>
    </button>
    <div v-else class="flex items-center min-w-0 -mx-1">
      <button
        type="button"
        class="w-9 min-h-touch shrink-0 flex items-center justify-center rounded-control text-content-muted hover:text-content"
        :aria-expanded="!folded"
        :aria-label="$t(folded ? 'common.expand' : 'common.collapse')"
        :title="$t(folded ? 'common.expand' : 'common.collapse')"
        @click="toggleFolded"
      >
        <ChevronRightIcon
          class="w-4 h-4 transition-transform duration-200"
          :class="{ 'rotate-90': !folded }"
        />
      </button>
      <!-- Tapping the head selects the container itself: its values, switch, order, removal -->
      <div
        role="button"
        tabindex="0"
        class="flex-1 flex items-center gap-2 min-w-0 min-h-touch px-1 rounded-control cursor-pointer transition-colors"
        :class="containerSelected ? 'bg-accent/15' : 'hover:bg-surface-3/40'"
        :aria-pressed="containerSelected"
        @click="selectContainer"
        @keydown.enter.prevent="selectContainer"
        @keydown.space.prevent="selectContainer"
      >
        <h3
          class="flex-1 min-w-0 font-bold text-content truncate"
          :class="slim ? 'text-sm' : 'text-base'"
        >
          {{ block.name }}
        </h3>
        <span v-if="folded" class="shrink-0 text-xs text-content-muted">{{ stepCount }}</span>
        <span v-if="running" class="shrink-0 text-xs text-accent">
          {{ $t('components.sequence.flow.running') }}
        </span>
      </div>
    </div>

    <!-- Folded, the head still tells what runs inside -->
    <p v-if="folded && runningName" class="px-1 text-xs text-accent truncate">{{ runningName }}</p>

    <template v-if="!folded">
      <!-- Triggers: the sentence says when they are checked, the chips name them, the rail beside
         the content shows how far they reach - and a selected one lights up its steps. -->
      <span
        v-if="block.triggers.length"
        class="flex items-center gap-1.5 text-xs font-semibold text-seq-trigger"
      >
        <BoltIcon class="w-4 h-4" aria-hidden="true" />
        {{ $t('components.sequence.flow.checksEach') }}
      </span>
      <div v-if="block.triggers.length || addTrigger" class="flex flex-wrap gap-1.5">
        <template v-for="(trigger, idx) in block.triggers" :key="trigger.Id">
          <FlowTriggerChip :trigger="trigger" :ownerId="block.id" />
          <!-- The selected trigger takes a sibling right behind it -->
          <FlowInsertSlot
            v-if="canEdit && isSelected(trigger.Id)"
            mode="trigger"
            compact
            :list="block.triggers"
            :ownerId="block.id"
            :ownerName="block.name"
            :position="idx + 1"
          />
        </template>
        <!-- The selected container takes a new trigger at the end of its own -->
        <FlowInsertSlot
          v-if="addTrigger"
          mode="trigger"
          compact
          :list="block.triggers"
          :ownerId="block.id"
          :ownerName="block.name"
          :position="block.triggers.length"
        />
      </div>

      <div class="flex gap-1.5">
        <span
          v-if="block.triggers.length"
          aria-hidden="true"
          class="w-1 shrink-0 rounded-full transition-colors"
          :class="triggerSelected ? 'bg-seq-trigger' : 'bg-seq-trigger/50'"
        />
        <!-- Steps and conditions share one column, so the loop arrow on its right can run from
           the first step down to the last condition. -->
        <div class="relative flex-1 min-w-0 flex flex-col gap-1.5" :class="loops ? 'pr-7' : ''">
          <!-- A parallel container starts all its items at once: each one is a lane of its
             own, side by side from 640px, stacked in separate frames on a phone - never on one
             line, which would read as one after another. -->
          <span
            v-if="block.parallel && block.children.length"
            class="flex items-center gap-1.5 text-xs font-semibold text-content-muted"
          >
            <ViewColumnsIcon class="w-4 h-4" aria-hidden="true" />
            {{ $t('components.sequence.flow.parallel') }}
          </span>
          <div :class="block.parallel ? 'grid gap-2 sm:grid-cols-2' : 'flex flex-col'">
            <div
              v-for="(lane, laneIdx) in lanes"
              :key="laneIdx"
              class="min-w-0 flex flex-col"
              :class="
                block.parallel
                  ? 'rounded-control border border-line-strong bg-surface-2/40 p-1'
                  : ''
              "
            >
              <template v-for="(node, nodeIdx) in lane" :key="node.id">
                <!-- One after another: an arrow from the previous entry to this one -->
                <FlowArrow v-if="!block.parallel && nodeIdx > 0" />
                <!-- The selected step or container gets an insert marker above and below it -
                   the only "+" the flow shows next to existing steps. -->
                <FlowInsertSlot
                  v-if="markAround(node)"
                  line
                  mode="item"
                  :list="block.item.Items"
                  :ownerId="block.id"
                  :ownerName="block.name"
                  :position="indexOf(node)"
                />
                <FlowRow v-if="node.kind === 'item'" :entity="node.item" :line="!block.parallel" />
                <FlowBlock v-else-if="node.kind === 'container'" :block="node" />
                <FlowInsertSlot
                  v-if="markAround(node)"
                  line
                  mode="item"
                  :list="block.item.Items"
                  :ownerId="block.id"
                  :ownerName="block.name"
                  :position="indexOf(node) + 1"
                />
              </template>
            </div>
          </div>
          <p
            v-if="!block.children.length && !addFirst"
            class="py-2 text-center text-xs text-content-faint"
          >
            {{ $t('components.sequence.emptyContainer') }}
          </p>
          <!-- Inserts go through the detail panel of a step or container. Only an empty list has
             nothing to tap, so it gets the one "+" it needs. The target area keeps its
             "Add target" at the end: a new target is the most common insert of all. -->
          <FlowInsertSlot
            v-if="addFirst"
            mode="item"
            :list="block.item.Items"
            :ownerId="block.id"
            :ownerName="block.name"
            :position="0"
          />
          <FlowInsertSlot
            v-if="addTarget && offeredTarget"
            mode="target"
            :list="block.item.Items"
            :ownerId="block.id"
            :ownerName="block.name"
            :position="block.item.Items.length"
            :target="offeredTarget"
          />
          <FlowInsertSlot
            v-if="addTarget"
            mode="target"
            :list="block.item.Items"
            :ownerId="block.id"
            :ownerName="block.name"
            :position="block.item.Items.length"
          />

          <!-- Conditions decide how long the block runs: while they hold, it starts over. They
             close the block, and the arrow on the right leads from them back to its start. -->
          <template v-if="loops">
            <span class="flex items-center gap-1.5 pt-1 text-xs font-semibold text-seq-condition">
              <ArrowPathIcon class="w-4 h-4" aria-hidden="true" />
              {{ $t('components.sequence.flow.repeatsWhile') }}
            </span>
            <FlowRow
              v-for="condition in block.conditions"
              :key="condition.Id"
              :entity="condition"
              kind="condition"
              :ownerId="block.id"
            />
            <!-- The loop: from the middle of the first row along the right edge down to the
               middle of the last condition (rows are 48px high), arrowhead back at the start. -->
            <span
              aria-hidden="true"
              class="pointer-events-none absolute right-0 top-6 bottom-6 w-5 rounded-r-lg border-y-2 border-r-2 transition-colors"
              :class="conditionSelected ? 'border-seq-condition' : 'border-seq-condition/50'"
            />
            <ChevronLeftIcon
              aria-hidden="true"
              class="pointer-events-none absolute right-3 top-4 w-4 h-4 stroke-[3] text-seq-condition"
            />
          </template>
        </div>
      </div>

      <!-- A condition is inserted below the loop, so the arrow keeps ending at the last one -->
      <FlowInsertSlot
        v-if="canEdit && selectedConditionIdx >= 0"
        mode="condition"
        :list="block.conditions"
        :ownerId="block.id"
        :ownerName="block.name"
        :position="selectedConditionIdx + 1"
      />
      <FlowInsertSlot
        v-if="addCondition"
        mode="condition"
        :list="block.conditions"
        :ownerId="block.id"
        :ownerName="block.name"
        :position="block.conditions.length"
      />
    </template>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowPathIcon,
  BoltIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ViewColumnsIcon,
} from '@heroicons/vue/24/outline';
import { useSequenceV2Store } from '@/store/sequenceV2Store';
import { canReceiveItems, entityName, hasRunningDescendant, leafSteps } from '@/utils/sequenceFlow';
import {
  collectDsoContainers,
  dsoContainerName,
  TARGET_AREA_CONTAINER_TYPE,
} from '@/utils/sequenceTargets';
import { usePlanTarget } from '@/composables/usePlanTarget';
import FlowArrow from './FlowArrow.vue';
import FlowInsertSlot from './FlowInsertSlot.vue';
import FlowRow from './FlowRow.vue';
import FlowTriggerChip from './FlowTriggerChip.vue';
import { useFlowContext } from './flowContext';

defineOptions({ name: 'FlowBlock' });

const props = defineProps({
  block: { type: Object, required: true },
});

const { t } = useI18n();
const store = useSequenceV2Store();
const ctx = useFlowContext();

// Shared with the full view and remembered on this device.
const folded = computed(() => store.isFolded(props.block.id));
const toggleFolded = () => store.toggleFolded(props.block.id);
const stepCount = computed(() =>
  t('components.sequence.flow.steps', leafSteps(props.block.item).length)
);
const runningName = computed(() => {
  const step = leafSteps(props.block.item).find((item) => item.Status === 'RUNNING');
  return step ? entityName(step) : '';
});

// From the second nesting level on a container is drawn as a rule instead of a frame.
const slim = computed(() => !props.block.phase && props.block.depth >= 2);
const shapeClass = computed(() => {
  if (props.block.phase) return 'pt-2';
  if (slim.value) return 'border-l-2 pl-2 py-1';
  return 'rounded-card border bg-surface-1 p-2.5 sm:p-3';
});

const running = computed(() => hasRunningDescendant(props.block.item));
// One lane for a sequential block; one per item for a parallel one.
const lanes = computed(() =>
  props.block.parallel ? props.block.children.map((node) => [node]) : [props.block.children]
);
const triggerSelected = computed(() =>
  props.block.triggers.some((trigger) => trigger.Id === ctx.selectedId.value)
);
const conditionSelected = computed(() =>
  props.block.conditions.some((condition) => condition.Id === ctx.selectedId.value)
);

const loops = computed(() => props.block.conditions.length > 0);
const selectedConditionIdx = computed(() =>
  props.block.conditions.findIndex((condition) => condition.Id === ctx.selectedId.value)
);

const containerSelected = computed(() => ctx.selectedId.value === props.block.id);

const canEdit = computed(() => ctx.editable.value);
const isSelected = (id) => ctx.selectedId.value === id;
const canAdd = computed(() => canEdit.value && canReceiveItems(props.block.item));
const addFirst = computed(() => canAdd.value && !props.block.children.length);
// Inserts happen where the user is: around the selected step, behind the selected trigger or
// condition, and - for a selected container - at the end of its triggers and conditions.
const addTrigger = computed(
  () =>
    canEdit.value &&
    containerSelected.value &&
    !props.block.phase &&
    Array.isArray(props.block.item.Triggers)
);
const addCondition = computed(
  () =>
    canEdit.value &&
    containerSelected.value &&
    !props.block.phase &&
    Array.isArray(props.block.item.Conditions)
);

function markAround(node) {
  return canAdd.value && isSelected(node.id);
}

// A node's position in the container's own list (the nodes mirror it one to one).
function indexOf(node) {
  return props.block.item.Items.findIndex((item) => item.Id === node.id);
}

const addTarget = computed(
  () => canAdd.value && props.block.item.FullTypeName === TARGET_AREA_CONTAINER_TYPE
);

// Gone once the sequence has it, by the name it was added with
const { planTarget } = usePlanTarget();
const offeredTarget = computed(() =>
  collectDsoContainers(props.block.item.Items).some(
    (container) => dsoContainerName(container) === planTarget.value?.name
  )
    ? null
    : planTarget.value
);

function selectContainer() {
  ctx.select(props.block.id, 'container');
}

// The frame (or the rule of a slim block) shows selection and state; a phase has neither.
const frameClass = computed(() => {
  if (props.block.phase) return '';
  if (containerSelected.value) return 'border-accent ring-2 ring-accent/20';
  if (triggerSelected.value) return 'border-seq-trigger ring-2 ring-seq-trigger/20';
  if (conditionSelected.value) return 'border-seq-condition';
  if (props.block.item.Status === 'DISABLED') return 'border-line opacity-50';
  if (slim.value && running.value) return 'border-accent';
  return slim.value ? 'border-line-strong' : 'border-line';
});
</script>

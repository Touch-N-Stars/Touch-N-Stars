<template>
  <section
    class="flex flex-col gap-2"
    :class="
      block.phase
        ? 'pt-2'
        : ['rounded-card border bg-surface-1 p-2.5 sm:p-3 transition-colors', frameClass]
    "
  >
    <!-- Header: a phase (Start / Targets / End) is a labelled rule, a container a titled frame -->
    <div v-if="block.phase" class="flex items-center gap-2 px-0.5">
      <h3 class="text-sm font-bold text-content">{{ block.name }}</h3>
      <span class="flex-1 h-px bg-line" aria-hidden="true" />
      <span v-if="running" class="text-xs text-accent">{{
        $t('components.sequence.flow.running')
      }}</span>
    </div>
    <!-- Tapping the head selects the container itself: its values, switch, order, removal -->
    <div
      v-else
      role="button"
      tabindex="0"
      class="flex items-center gap-2 min-w-0 min-h-touch -mx-1 px-1 rounded-control cursor-pointer transition-colors"
      :class="containerSelected ? 'bg-accent/15' : 'hover:bg-surface-3/40'"
      :aria-pressed="containerSelected"
      @click="selectContainer"
      @keydown.enter.prevent="selectContainer"
      @keydown.space.prevent="selectContainer"
    >
      <h3 class="flex-1 min-w-0 text-base font-bold text-content truncate">{{ block.name }}</h3>
      <span v-if="running" class="shrink-0 text-xs text-accent">
        {{ $t('components.sequence.flow.running') }}
      </span>
    </div>

    <!-- Triggers: chips name them, the rail beside the content shows how far they reach -->
    <div
      v-if="inherited.length || block.triggers.length || addTriggers"
      class="flex flex-wrap gap-1.5"
    >
      <FlowTriggerChip
        v-for="entry in inherited"
        :key="entry.trigger.Id"
        :trigger="entry.trigger"
        :ownerId="entry.ownerId"
        variant="inherited"
      />
      <FlowTriggerChip
        v-for="trigger in block.triggers"
        :key="trigger.Id"
        :trigger="trigger"
        :ownerId="block.id"
      />
      <FlowInsertSlot
        v-if="addTriggers"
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
        v-if="inherited.length"
        aria-hidden="true"
        class="w-0 shrink-0 border-l-[3px] border-dashed border-seq-trigger/60"
      />
      <span
        v-if="block.triggers.length"
        aria-hidden="true"
        class="w-1 shrink-0 rounded-full transition-colors"
        :class="triggerSelected ? 'bg-seq-trigger' : 'bg-seq-trigger/50'"
      />
      <div class="flex-1 min-w-0 flex flex-col gap-1.5">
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
        <div :class="block.parallel ? 'grid gap-2 sm:grid-cols-2' : 'flex flex-col gap-1'">
          <div
            v-for="(lane, laneIdx) in lanes"
            :key="laneIdx"
            class="min-w-0 flex flex-col gap-1"
            :class="
              block.parallel ? 'rounded-control border border-line-strong bg-surface-2/40 p-1' : ''
            "
          >
            <template v-for="node in lane" :key="node.id">
              <!-- Sequential: a slot before every node; the one after the last follows below -->
              <FlowInsertSlot
                v-if="addItems && !block.parallel"
                mode="item"
                :list="block.item.Items"
                :ownerId="block.id"
                :ownerName="block.name"
                :position="indexOf(node)"
              />
              <FlowRow v-if="node.kind === 'item'" :entity="node.item" :line="!block.parallel" />
              <FlowBlock v-else-if="node.kind === 'container'" :block="node" />
              <button
                v-else
                type="button"
                class="w-full min-h-touch my-0.5 px-3 py-2 rounded-control border bg-surface-2 flex items-center gap-2.5 text-left transition-colors hover:bg-surface-3"
                :class="node.running ? 'border-accent' : 'border-line-strong'"
                :aria-label="$t('components.sequence.flow.openLevel', { name: node.name })"
                @click="ctx.enter(node.id)"
              >
                <component
                  :is="node.parallel ? ViewColumnsIcon : RectangleStackIcon"
                  class="w-5 h-5 shrink-0 text-content-muted"
                  aria-hidden="true"
                />
                <span class="flex-1 min-w-0 flex flex-col">
                  <span class="font-semibold text-sm text-content truncate">{{ node.name }}</span>
                  <span class="text-xs text-content-muted">{{ cardSummary(node) }}</span>
                </span>
                <span
                  v-if="node.running"
                  class="w-2.5 h-2.5 rounded-full bg-accent animate-pulse motion-reduce:animate-none"
                  aria-hidden="true"
                />
                <ChevronRightIcon class="w-5 h-5 shrink-0 text-content-muted" aria-hidden="true" />
              </button>
            </template>
          </div>
        </div>
        <p
          v-if="!block.children.length && !addItems"
          class="py-2 text-center text-xs text-content-faint"
        >
          {{ $t('components.sequence.emptyContainer') }}
        </p>
        <!-- The end of the list - for a parallel block the only slot: its lanes have no order -->
        <FlowInsertSlot
          v-if="addItems"
          mode="item"
          :list="block.item.Items"
          :ownerId="block.id"
          :ownerName="block.name"
          :position="block.item.Items.length"
        />
        <FlowInsertSlot
          v-if="addItems && isTargetArea"
          mode="target"
          :list="block.item.Items"
          :ownerId="block.id"
          :ownerName="block.name"
          :position="block.item.Items.length"
        />
      </div>
    </div>

    <!-- Conditions decide how long the block runs, so they close it -->
    <FlowRow
      v-for="condition in block.conditions"
      :key="condition.Id"
      :entity="condition"
      kind="condition"
      :ownerId="block.id"
    />
    <FlowInsertSlot
      v-if="addConditions"
      mode="condition"
      :list="block.conditions"
      :ownerId="block.id"
      :ownerName="block.name"
      :position="block.conditions.length"
    />
  </section>
</template>

<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChevronRightIcon, RectangleStackIcon, ViewColumnsIcon } from '@heroicons/vue/24/outline';
import { canReceiveItems, hasRunningDescendant } from '@/utils/sequenceFlow';
import { TARGET_AREA_CONTAINER_TYPE } from '@/utils/sequenceTargets';
import FlowInsertSlot from './FlowInsertSlot.vue';
import FlowRow from './FlowRow.vue';
import FlowTriggerChip from './FlowTriggerChip.vue';
import { useFlowContext } from './flowContext';

defineOptions({ name: 'FlowBlock' });

const props = defineProps({
  block: { type: Object, required: true },
  // Triggers of the containers around a focused block: [{ trigger, ownerId }].
  inherited: { type: Array, default: () => [] },
});

const { t } = useI18n();
const ctx = useFlowContext();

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

const containerSelected = computed(() => ctx.selectedId.value === props.block.id);

// The "+" slots, while the flow shows them. The areas (Start / Targets / End) take steps
// only, like in the full editor.
const inserting = computed(() => ctx.editable.value && ctx.inserting.value);
const addItems = computed(() => inserting.value && canReceiveItems(props.block.item));
const addTriggers = computed(
  () => inserting.value && !props.block.phase && Array.isArray(props.block.item.Triggers)
);
const addConditions = computed(
  () => inserting.value && !props.block.phase && Array.isArray(props.block.item.Conditions)
);
const isTargetArea = computed(() => props.block.item.FullTypeName === TARGET_AREA_CONTAINER_TYPE);

// A node's position in the container's own list (the nodes mirror it one to one).
function indexOf(node) {
  return props.block.item.Items.findIndex((item) => item.Id === node.id);
}

function selectContainer() {
  ctx.select(props.block.id, 'container');
}

const frameClass = computed(() => {
  if (containerSelected.value) return 'border-accent ring-2 ring-accent/20';
  if (triggerSelected.value) return 'border-seq-trigger ring-2 ring-seq-trigger/20';
  if (conditionSelected.value) return 'border-seq-condition';
  if (props.block.item.Status === 'DISABLED') return 'border-line opacity-50';
  return 'border-line';
});

function cardSummary(node) {
  const parts = [t('components.sequence.flow.steps', node.stepCount)];
  if (node.parallel) parts.unshift(t('components.sequence.flow.parallel'));
  if (node.triggerCount) parts.push(t('components.sequence.flow.triggers', node.triggerCount));
  if (node.conditionCount)
    parts.push(t('components.sequence.flow.conditions', node.conditionCount));
  return parts.join(' · ');
}
</script>

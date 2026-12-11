// Shared state of one flow view, provided by SequenceFlowView and injected by the nested
// blocks, so the recursion does not have to pass selection, navigation and the editing state
// down by props.
//
// The context holds:
// - selectedId, select(id, kind, ownerId), clearSelection()
// - scope: { kind, ids } of the steps the selected trigger reaches, or null
// - reveal(id): scroll an entity an edit moved or created into view
// - editable: the controls are unlocked, so the flow offers its edits
// - busy: an edit is in flight; every edit control waits for it
// - openPicker({ mode, targetId, insertAfter, ownerName }): the type picker for an insert -
//   from the detail panel, or from the "+" of an empty list
import { inject } from 'vue';

export const FLOW_CONTEXT = Symbol('sequenceFlowContext');

// What a tap can select, and what it means for the detail panel.
export const FLOW_KINDS = ['step', 'container', 'trigger', 'condition', 'global'];

export function useFlowContext() {
  const ctx = inject(FLOW_CONTEXT, null);
  if (!ctx) throw new Error('useFlowContext() outside SequenceFlowView');
  return ctx;
}

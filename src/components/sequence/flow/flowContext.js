// Shared state of one flow view, provided by SequenceFlowView and injected by the nested
// blocks, so the recursion does not have to pass selection and navigation down by props.
import { inject } from 'vue';

export const FLOW_CONTEXT = Symbol('sequenceFlowContext');

// What a tap can select, and what it means for the detail panel.
export const FLOW_KINDS = ['step', 'trigger', 'condition', 'global'];

export function useFlowContext() {
  const ctx = inject(FLOW_CONTEXT, null);
  if (!ctx) throw new Error('useFlowContext() outside SequenceFlowView');
  return ctx;
}

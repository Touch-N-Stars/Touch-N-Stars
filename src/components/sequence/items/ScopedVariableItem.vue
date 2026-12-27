<template>
  <ItemShell :item="item">
    <template #summary>
      <span class="text-xs text-content-muted font-mono truncate">{{ item.Identifier }}</span>
      <span
        v-if="definitionText(item.OriginalDefinition)"
        class="text-xs text-content-faint font-mono truncate"
        >= {{ item.OriginalDefinition }}</span
      >
    </template>

    <template #editor="{ save }">
      <!-- Name -->
      <div class="seq-field-row">
        <label class="tns-label shrink-0">{{
          $t('components.sequence.items.expressionVariable.identifier')
        }}</label>
        <TextInput
          :modelValue="item.Identifier"
          inputClass="tns-input-compact ml-auto w-36 md:w-40"
          @change="save('Identifier', $event)"
        />
      </div>

      <!-- Initially -->
      <ExpressionField
        :definition="item.OriginalDefinition"
        :label="$t('components.sequence.items.expressionVariable.initially')"
        labelKey="scopedvar-initial"
        @change="save('OriginalDefinition', $event)"
      />
    </template>
  </ItemShell>
</template>

<script setup>
import ItemShell from './ItemShell.vue';
import ExpressionField from './ExpressionField.vue';
import TextInput from '@/components/helpers/TextInput.vue';
import { definitionText } from '@/utils/sequenceExpression';

defineProps({
  item: { type: Object, required: true },
});
</script>

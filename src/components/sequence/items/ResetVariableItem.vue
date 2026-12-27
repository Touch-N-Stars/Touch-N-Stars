<template>
  <ItemShell :item="item">
    <template #summary>
      <span class="text-xs text-content-muted font-mono truncate">{{ item.Variable }}</span>
      <span v-if="definitionText(item.Expr)" class="text-xs text-content-faint font-mono truncate"
        >= {{ item.Expr }}</span
      >
    </template>

    <template #editor="{ save }">
      <!-- Variable name -->
      <div class="seq-field-row">
        <label class="tns-label shrink-0">{{
          $t('components.sequence.items.expressionVariable.identifier')
        }}</label>
        <TextInput
          :modelValue="item.Variable"
          inputClass="tns-input-compact ml-auto w-36 md:w-40"
          @change="save('Variable', $event)"
        />
      </div>

      <!-- New Value -->
      <ExpressionField
        :definition="item.Expr"
        :label="$t('components.sequence.items.expressionVariable.newValue')"
        labelKey="resetvar-value"
        @change="save('Expr.Definition', $event)"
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

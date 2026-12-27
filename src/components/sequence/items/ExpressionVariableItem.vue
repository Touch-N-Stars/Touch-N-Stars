<template>
  <ItemShell :item="item">
    <template #summary>
      <span class="text-xs text-content-muted font-mono truncate">{{ item.Identifier }}</span>
      <span v-if="definitionText(item.Expr)" class="text-xs text-content-faint font-mono truncate"
        >= {{ item.Expr }}</span
      >
    </template>

    <template #editor="{ save }">
      <!-- Name -->
      <div class="seq-field-row">
        <label class="tns-label shrink-0">{{
          $t('components.sequence.items.expressionVariable.identifier')
        }}</label>
        <TextInput
          :key="nameFieldKey"
          :modelValue="item.Identifier"
          inputClass="tns-input-compact ml-auto w-36 md:w-40"
          @change="saveName($event, save)"
        />
      </div>

      <!-- Value -->
      <ExpressionField
        :definition="item.Expr"
        :label="$t('components.sequence.items.expressionVariable.value')"
        labelKey="exprvar-value"
        @change="save('Expr.Definition', $event)"
      />
    </template>
  </ItemShell>
</template>

<script setup>
import { ref } from 'vue';
import ItemShell from './ItemShell.vue';
import ExpressionField from './ExpressionField.vue';
import TextInput from '@/components/helpers/TextInput.vue';
import { definitionText } from '@/utils/sequenceExpression';

const props = defineProps({
  item: { type: Object, required: true },
});

const nameFieldKey = ref(0);

async function saveName(name, save) {
  // TextInput reports every blur, also without a change
  if (name === (props.item.Identifier ?? '')) return;
  // Refused, e.g. because the name is taken: a new field shows what N.I.N.A. holds now
  if ((await save('Identifier', name)) === false) nameFieldKey.value++;
}
</script>

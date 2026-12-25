<template>
  <div class="list-editor">
    <q-list v-if="parentValue?.length" bordered separator class="list-editor__list">
      <VueDraggable v-model="parentValue" handle=".drag-handle" :animation="200">
        <q-item v-for="(item, index) in parentValue" :key="item" class="list-editor__item">
          <q-item-section side>
            <q-icon name="drag_indicator" class="drag-handle" aria-hidden="true" />
          </q-item-section>
          <q-item-section class="list-editor__text">
            {{ item }}
          </q-item-section>
          <q-item-section side>
            <q-btn flat round color="negative" icon="delete" :aria-label="`移除 ${item}`" @click="removeItem(index)" />
          </q-item-section>
        </q-item>
      </VueDraggable>
    </q-list>
    <div>
      <q-btn unelevated class="btn-tonal" icon="add" label="新增項目" @click="addItem" />
    </div>
  </div>
</template>

<script lang="ts" setup>
import { Dialog } from 'quasar';
import { VueDraggable } from 'vue-draggable-plus';
import { computed } from 'vue';

const emit = defineEmits(['update:modelValue']);
const props = defineProps(['modelValue']);
const parentValue = computed({
  get() {
    return props.modelValue;
  },
  set(val) {
    emit('update:modelValue', val);
  },
});

function addItem() {
  Dialog.create({
    title: '新增項目',
    prompt: {
      model: '',
      label: '名稱',
      outlined: true,
      // Blank entries are useless, and a repeated one would share its key (and its votes) with the first.
      isValid: (value: string) => !!value.trim() && !parentValue.value.includes(value.trim()),
    },
    persistent: true,
    ok: { label: '新增', unelevated: true, color: 'primary' },
    cancel: { label: '取消', flat: true, color: 'grey-8' },
  }).onOk((data: string) => {
    parentValue.value.push(data.trim());
  });
}

function removeItem(index: string | number) {
  parentValue.value.splice(Number(index), 1);
}
</script>

<style scoped>
.list-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.list-editor__list {
  border-radius: var(--radius-control);
  border-color: var(--separator);
}

.list-editor__text {
  overflow-wrap: anywhere;
}
</style>

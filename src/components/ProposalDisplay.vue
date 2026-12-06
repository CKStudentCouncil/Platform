<template>
  <q-card>
    <q-card-section>
      <div class="text-h6">{{ proposal.title }}</div>
    </q-card-section>
    <q-separator />
    <q-card-section>
      <div class="text-subtitle1">提案人：{{ proposal.proposer }}</div>
      <div style="white-space: pre-wrap">{{ proposal.content }}</div>
    </q-card-section>
    <q-separator />
    <q-card-section>
      <div class="text-subtitle1">附件：</div>
      <AttachmentList :attachments="proposal.attachments" :dense="$q.screen.lt.sm" @preview="activeUrl = $event" />
    </q-card-section>
    <q-separator />
    <q-card-actions v-if="editable">
      <q-btn v-if="selectable" color="positive" flat label="選擇並檢視投票案件" @click="$emit('select', proposal.id)" />
      <q-btn color="brown" flat label="複製到其他會議" @click="$emit('copy', proposal.id)" />
      <q-btn color="primary" flat label="編輯" @click="$emit('edit', proposal.id)" />
      <q-btn color="negative" flat label="刪除" @click="$emit('del', proposal.id)" />
    </q-card-actions>
    <q-card-actions v-if="endable">
      <q-btn color="negative" flat icon="stop" label="結束議案" @click="$emit('end', proposal.id)" />
    </q-card-actions>
  </q-card>
  <FilePreviewDialog v-model="activeUrl" @close="lastActiveUrl = ''" />
</template>

<script lang="ts" setup>
import { QBtn } from 'quasar';
import { ref } from 'vue';
import AttachmentList from 'components/AttachmentList.vue';
import FilePreviewDialog from 'components/FilePreviewDialog.vue';

defineProps({
  proposal: {
    type: Object,
    required: true,
  },
  editable: {
    type: Boolean,
    default: false,
  },
  endable: {
    type: Boolean,
    default: false,
  },
  selectable: {
    type: Boolean,
    default: true,
  },
});

defineEmits<{
  select: [proposalId: string];
  copy: [proposalId: string];
  edit: [proposalId: string];
  del: [proposalId: string];
  end: [proposalId: string];
}>();

const activeUrl = ref('');
const lastActiveUrl = ref('');

function closeDialog() {
  lastActiveUrl.value = activeUrl.value;
  activeUrl.value = '';
}

function reopenDialog() {
  activeUrl.value = lastActiveUrl.value;
}

defineExpose({
  closeDialog,
  reopenDialog,
});
</script>

<style scoped></style>

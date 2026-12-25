<template>
  <q-card class="proposal" :class="{ 'proposal--active': active }">
    <q-card-section>
      <span v-if="active" class="status status--gold q-mb-sm"><span class="status__dot" aria-hidden="true"></span>審理中</span>
      <h3 class="doc-title">{{ proposal.title }}</h3>
      <dl class="doc-meta">
        <div>
          <dt>提案人</dt>
          <dd>{{ proposal.proposer }}</dd>
        </div>
      </dl>
    </q-card-section>
    <q-card-section v-if="proposal.content" class="q-pt-none">
      <div class="doc-body">{{ proposal.content }}</div>
    </q-card-section>
    <q-card-section v-if="proposal.attachments?.length" class="q-pt-none">
      <p class="doc-label">附件</p>
      <AttachmentList :attachments="proposal.attachments" @preview="activeUrl = $event" />
    </q-card-section>
    <template v-if="editable || endable">
      <q-separator />
      <q-card-actions v-if="editable" class="q-pa-sm">
        <q-btn v-if="selectable" unelevated class="btn-tonal" icon="how_to_vote" label="投票案件" @click="$emit('select', proposal.id)" />
        <q-btn flat icon="edit" label="編輯" @click="$emit('edit', proposal.id)" />
        <q-btn flat icon="content_copy" label="複製到其他會議" @click="$emit('copy', proposal.id)" />
        <q-space />
        <q-btn color="negative" flat icon="delete" label="刪除" @click="$emit('del', proposal.id)" />
      </q-card-actions>
      <q-card-actions v-if="endable" class="q-pa-sm">
        <q-btn color="negative" flat icon="stop" label="結束議案" @click="$emit('end', proposal.id)" />
      </q-card-actions>
    </template>
  </q-card>
  <FilePreviewDialog v-model="activeUrl" @close="lastActiveUrl = ''" />
</template>

<script lang="ts" setup>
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
  /** The proposal the assembly is on. */
  active: {
    type: Boolean,
    default: false,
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

<style scoped>
.proposal--active {
  box-shadow: 0 0 0 2px var(--gold-text);
}
</style>

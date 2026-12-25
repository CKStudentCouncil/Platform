<template>
  <q-list class="attachments">
    <q-item v-for="attachment of attachments" :key="attachment" class="attachments__item">
      <q-item-section class="attachments__url">
        <span class="attachments__text" :title="attachment">{{ attachment }}</span>
      </q-item-section>
      <q-item-section side>
        <q-btn
          :dense="dense"
          :href="blockJavascriptUrl(attachment)"
          flat
          round
          icon="open_in_new"
          target="_blank"
          aria-label="在新視窗開啟附件"
        >
          <q-tooltip>在新視窗開啟</q-tooltip>
        </q-btn>
      </q-item-section>
      <q-item-section side>
        <q-btn :dense="dense" flat round icon="visibility" aria-label="在網頁內預覽附件" @click="emit('preview', attachment)">
          <q-tooltip>在網頁內預覽</q-tooltip>
        </q-btn>
      </q-item-section>
    </q-item>
  </q-list>
</template>

<script lang="ts" setup>
import { blockJavascriptUrl } from 'src/lib/urls';

/** A proposal's attachment links, each with buttons to open it in a new tab or preview it in place. */
defineProps<{
  attachments?: string[] | undefined;
  dense?: boolean | undefined;
}>();
const emit = defineEmits<{ preview: [url: string] }>();
</script>

<style scoped>
.attachments {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.attachments__item {
  border-radius: var(--radius-control);
  background: var(--fill);
  padding: 4px 6px 4px 14px;
}

.attachments__url {
  overflow-wrap: anywhere;
  font-size: 14px;
}

.attachments__text {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}

.attachments__item :deep(.q-item__section--side) {
  padding-left: 4px;
}
</style>

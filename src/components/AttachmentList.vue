<template>
  <q-list>
    <q-item v-for="attachment of attachments" :key="attachment">
      <q-item-section style="overflow-wrap: anywhere">{{ attachment }}</q-item-section>
      <q-item-section side>
        <q-btn :dense="dense" :href="blockJavascriptUrl(attachment)" flat icon="open_in_new" target="_blank">
          <q-tooltip>在新視窗開啟</q-tooltip>
        </q-btn>
      </q-item-section>
      <q-item-section side>
        <q-btn :dense="dense" flat icon="visibility" @click="emit('preview', attachment)">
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

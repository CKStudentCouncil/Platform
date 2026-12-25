<template>
  <q-dialog :model-value="!!url" persistent :maximized="$q.screen.lt.sm">
    <q-card class="preview dialog-sheet">
      <DialogHeader title="附件預覽" closable close-label="關閉預覽" @close="close">
        <q-btn :href="blockJavascriptUrl(url)" flat round icon="open_in_new" target="_blank" aria-label="在新視窗開啟附件" />
      </DialogHeader>
      <q-card-section class="dialog-body">
        <iframe
          :height="$q.screen.height - 200"
          :src="blockJavascriptUrl(getGoogleFileEmbed(url))"
          title="附件內容"
          allow="autoplay"
          class="no-print preview__frame"
          width="100%"
        />
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script lang="ts" setup>
import { blockJavascriptUrl, getGoogleFileEmbed } from 'src/lib/urls';
import DialogHeader from 'components/DialogHeader.vue';

/**
 * A preview of an attachment in an iframe. Open while the model is a URL; the close button empties it.
 * Drive links are turned into their embeddable form, and `javascript:` URLs are never loaded.
 */
const url = defineModel<string>({ default: '' });
const emit = defineEmits<{ close: [] }>();

function close() {
  url.value = '';
  emit('close');
}
</script>

<style scoped>
.preview {
  width: min(1000px, calc(100vw - 32px)) !important;
  max-width: 100vw !important;
}

@media (max-width: 599px) {
  .preview {
    width: 100vw !important;
  }
}

.preview__frame {
  border: 0;
  border-radius: var(--radius-control);
  /* Documents assume paper, so the frame stays light in both schemes. */
  background: #fff;
}
</style>

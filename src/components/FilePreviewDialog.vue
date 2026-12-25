<template>
  <q-dialog :model-value="!!url" persistent :maximized="$q.screen.lt.sm">
    <q-card class="preview">
      <q-card-section class="dialog-head items-center q-py-sm">
        <h2 class="dialog-title">附件預覽</h2>
        <div class="row no-wrap q-gutter-xs">
          <q-btn :href="blockJavascriptUrl(url)" flat round icon="open_in_new" target="_blank" aria-label="在新視窗開啟附件" />
          <q-btn flat round icon="close" aria-label="關閉預覽" @click="close" />
        </div>
      </q-card-section>
      <q-card-section class="q-pt-none">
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

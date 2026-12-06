<template>
  <q-dialog :model-value="!!url" persistent>
    <q-card :style="$q.screen.lt.sm ? 'min-width: 100vw' : 'min-width: 60vw'">
      <q-card-section style="width: 100%">
        <q-btn class="q-mb-sm" color="negative" flat icon="close" style="float: right" @click="close" />
        <q-btn :href="blockJavascriptUrl(url)" flat icon="open_in_new" style="float: right" target="_blank" />
      </q-card-section>
      <q-card-section>
        <iframe :height="$q.screen.height - 200" :src="blockJavascriptUrl(getGoogleFileEmbed(url))" allow="autoplay" class="no-print" width="100%" />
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

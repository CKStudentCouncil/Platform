<template>
  <header class="dialog-header">
    <div class="dialog-header__text">
      <h2 class="dialog-title">{{ title }}</h2>
      <p v-if="subtitle" class="dialog-subtitle">{{ subtitle }}</p>
    </div>
    <div v-if="closable || $slots.default" class="dialog-header__actions">
      <slot />
      <q-btn v-if="closable" flat round icon="close" class="dialog-close" :aria-label="closeLabel" @click="emit('close')" />
    </div>
  </header>
</template>

<script lang="ts" setup>
/**
 * The top of every dialog: the title, then whatever acts on the whole dialog, then close, all on one row.
 * Put it in a `q-card.dialog-sheet`, above a `.dialog-body`, and only the body scrolls.
 *
 * Dialogs that only show or manage something are `closable`. Forms are not: their 取消 button is the way out.
 */
withDefaults(
  defineProps<{
    title: string;
    subtitle?: string | undefined;
    closable?: boolean;
    /** Says what closing does, when it is not simply 關閉. */
    closeLabel?: string;
  }>(),
  { subtitle: undefined, closable: false, closeLabel: '關閉' },
);
const emit = defineEmits<{ close: [] }>();
</script>

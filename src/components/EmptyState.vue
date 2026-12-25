<template>
  <div class="empty-state">
    <q-icon :name="icon" class="empty-state__icon" aria-hidden="true" />
    <p class="empty-state__title">{{ title }}</p>
    <p v-if="hint" class="empty-state__hint">{{ hint }}</p>
    <div v-if="$slots.default" class="empty-state__actions">
      <slot />
    </div>
  </div>
</template>

<script lang="ts" setup>
/** A screen or section with nothing in it: what is missing and what to do about it. */
defineProps<{
  icon: string;
  title: string;
  hint?: string | undefined;
}>();
</script>

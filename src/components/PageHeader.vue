<template>
  <header class="page-header">
    <div class="page-header__text">
      <h1 class="page-header__title">{{ title }}</h1>
      <p v-if="subtitle" class="page-header__subtitle">{{ subtitle }}</p>
    </div>
    <div v-if="$slots.default" class="page-header__actions">
      <slot />
    </div>
  </header>
</template>

<script lang="ts" setup>
/** The title of a page, what it is about, and the actions that apply to the whole page. */
defineProps<{
  title: string;
  subtitle?: string | undefined;
}>();
</script>

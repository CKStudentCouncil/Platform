<template>
  <main class="fullscreen flex flex-center not-found">
    <EmptyState icon="explore_off" title="找不到這個頁面" hint="網址可能有誤，或這個頁面已經移除。">
      <q-btn unelevated color="primary" class="btn-large" icon="home" label="回首頁" to="/" />
    </EmptyState>
  </main>
</template>

<script setup lang="ts">
import EmptyState from 'components/EmptyState.vue';

defineOptions({
  name: 'ErrorNotFound',
});
</script>

<style scoped>
.not-found {
  background: var(--bg);
  color: var(--label);
}
</style>

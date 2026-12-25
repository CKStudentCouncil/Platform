<template>
  <q-page class="page page--narrow">
    <PageHeader title="關於" />
    <article class="surface q-pa-lg about">
      <img src="/icon.png" alt="建國中學班聯會會徽" width="72" height="72" />
      <p>本議事系統是由建國中學班級代表大會79屆下議長李沐恩所製，致力於電子化班代大會的議事流程，讓議事更加順暢且迅速，並提供議事紀錄之功能，讓議事的過程更加透明化。</p>
      <p>然此系統仍於開發階段，尚有不足之處，希望各界能提供意見與建議，以利系統之改進。</p>
      <p>若有友校之學生自治機關有意使用此系統，歡迎與作者聯絡，將會提供一個獨立的系統與其使用與管理權限。</p>
      <p>聯絡方式：<a href="mailto:nathanlee402@gmail.com">nathanlee402@gmail.com</a></p>
    </article>
  </q-page>
</template>

<script lang="ts" setup>
import PageHeader from 'components/PageHeader.vue';
</script>

<style scoped>
.about {
  font-size: 16px;
  line-height: 1.9;
}

.about img {
  float: right;
  margin: 0 0 12px 16px;
}

.about p:last-child {
  margin-bottom: 0;
}

.about a {
  color: var(--gold-text);
  overflow-wrap: anywhere;
}
</style>

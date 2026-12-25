<template>
  <q-page class="page">
    <PageHeader title="工具" subtitle="班級轉換：把一串資料換成帳號中對應的另一欄。" />

    <q-card>
      <q-card-section>
        <div class="row items-center q-col-gutter-sm">
          <div class="col">
            <q-select v-model="from" outlined :option-label="(o) => o.label" :options="choices" label="轉換自" />
          </div>
          <div class="col-auto">
            <q-btn flat round icon="swap_horiz" aria-label="對調轉換方向" @click="swap" />
          </div>
          <div class="col">
            <q-select v-model="to" outlined :option-label="(o) => o.label" :options="choices" label="轉換成" />
          </div>
        </div>
      </q-card-section>
      <q-card-section class="q-pt-none">
        <div class="split">
          <q-input v-model="input" outlined type="textarea" :label="`${from!.label}（每行一筆）`" input-class="tool__area" />
          <q-input
            :model-value="output"
            outlined
            readonly
            type="textarea"
            label="轉換結果"
            :hint="failures ? `${failures} 行找不到對應的帳號` : ''"
            input-class="tool__area"
          />
        </div>
      </q-card-section>
      <q-card-actions align="right" class="dialog-actions">
        <q-btn flat icon="content_copy" label="複製結果" :disable="!output" @click="copy" />
        <q-btn unelevated color="primary" label="轉換" :loading="loading" :disable="!input.trim()" @click="transform()" />
      </q-card-actions>
    </q-card>
  </q-page>
</template>

<script lang="ts" setup>
import { ref } from 'vue';
import { getAllUsers } from 'src/lib/auth';
import { notifyError, notifySuccess } from 'src/lib/notify';
import { copyToClipboard } from 'quasar';
import PageHeader from 'components/PageHeader.vue';

const input = ref('');
const output = ref('');
const failures = ref(0);
const loading = ref(true);
const choices = ref([
  { label: '班級', value: 'clazz' },
  { label: '姓名', value: 'name' },
  { label: 'Email', value: 'email' },
  { label: '學號', value: 'schoolNumber' },
  { label: '座號', value: 'seatNumber' },
]);
const from = ref(choices.value[0]);
const to = ref(choices.value[1]);
const accounts = [] as any[];
getAllUsers()
  .then((users) => {
    accounts.push(...(users as any[]));
  })
  .catch((e) => {
    notifyError('資料載入失敗', e);
  })
  .finally(() => {
    loading.value = false;
  });

function swap() {
  [from.value, to.value] = [to.value, from.value];
}

function transform() {
  failures.value = 0;
  const lines = input.value.split('\n');
  const result = lines.map((line) => {
    const user = accounts.find((account) => account[from.value!.value] == line);
    if (!user) {
      failures.value++;
      return '!!!!錯誤';
    }
    return user[to.value!.value];
  });
  output.value = result.join('\n');
}

async function copy() {
  try {
    await copyToClipboard(output.value);
    notifySuccess('已複製轉換結果');
  } catch (e) {
    notifyError('複製失敗', e);
  }
}
</script>

<style scoped>
:deep(.tool__area) {
  min-height: 45vh;
}
</style>

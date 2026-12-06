<template>
  <q-page>
    <AttendanceTabs />
    <div class="q-ma-md">
      <q-input v-model="requirement" label="連續缺席次數" type="number" />
      <p style="white-space: pre-line">
        {{ serial_absences }}
      </p>
    </div>
  </q-page>
</template>

<script lang="ts" setup>
import AttendanceTabs from 'components/AttendanceTabs.vue';
import { getAllUsers } from 'src/lib/auth';
import { consecutiveAbsences } from 'src/lib/attendance';
import { getMeetingsOfCurrentReign } from 'src/lib/models/meeting';
import { notifyError } from 'src/lib/notify';
import { computed, ref } from 'vue';

const streaks = ref<Record<string, number>>({});
const requirement = ref(3);
const serial_absences = computed(() => {
  const r = Object.entries(streaks.value)
    .filter(([_, v]) => v >= requirement.value)
    .sort((a, b) => b[1] - a[1]);
  let a = '';
  for (const [k, v] of r) {
    a += `${k} 連續缺席 ${v}次\n`;
  }
  return a;
});

// Read once and shared with the other attendance tabs, not listened to; reopen the tab to ask again.
Promise.all([getAllUsers(), getMeetingsOfCurrentReign()])
  .then(([users, reignMeetings]) => {
    streaks.value = consecutiveAbsences(users, reignMeetings);
  })
  .catch((e) => notifyError('載入資料失敗', e));
</script>

<style scoped></style>

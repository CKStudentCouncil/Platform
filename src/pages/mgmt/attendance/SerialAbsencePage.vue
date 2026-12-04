<template>
  <q-page>
    <q-tabs>
      <q-route-tab label="檢視班代出席時數" to="/attendance" />
      <q-route-tab label="列出連續未出席者" to="/attendance/serial_absence" />
      <q-route-tab label="生成職務訴訟文書" to="/attendance/export_indictment" />
      <q-route-tab label="列出請假情況" to="/attendance/scheduled_absence" />
      <q-route-tab label="匯出期末時數與記功嘉獎表" to="/attendance/export" />
    </q-tabs>
    <div class="q-ma-md">
      <q-input v-model="requirement" label="連續缺席次數" type="number" />
      <p style="white-space: pre-line">
        {{ serial_absences }}
      </p>
    </div>
  </q-page>
</template>

<script lang="ts" setup>
import { getAllUsers } from 'src/ts/auth.ts';
import { computed, reactive, ref } from 'vue';
import type { MeetingId, User } from 'src/ts/models.ts';
import { getMeetingsOfCurrentReign } from 'src/ts/models.ts';
import { notifyError } from 'src/ts/utils';

const accounts = ref(null as User[] | null);
const meetings = ref([] as MeetingId[]);
const absence_map = reactive<Record<string, number>>({});
const requirement = ref(3);
const serial_absences = computed(() => {
  const r = Object.entries(absence_map)
    .filter(([_, v]) => v >= requirement.value)
    .sort((a, b) => b[1] - a[1]);
  let a = '';
  for (const [k, v] of r) {
    a += `${k} 連續缺席 ${v}次\n`;
  }
  return a;
});

function updateAttendance() {
  if (!accounts.value) return;
  const participants = [] as string[][];
  const scheduledAbsences = [] as string[][];
  for (const meeting of meetings.value) {
    if (!meeting || meeting.exemptFromAttendance) continue;
    participants.push(meeting.participants);
    scheduledAbsences.push(meeting.absentClasses);
  }
  participants.reverse();
  scheduledAbsences.reverse(); // Default sorting order is latest first, so we need to reverse it
  for (const user of accounts.value) {
    const clazz = user.clazz;
    if (!clazz) continue;
    absence_map[clazz] = 0;
    participants.forEach((participant, i) => {
      if (!participant.includes(clazz) && !scheduledAbsences[i]?.includes(clazz)) {
        absence_map[clazz]!++;
      } else {
        absence_map[clazz] = 0;
      }
    });
  }
}

// Read once and shared with the other attendance tabs, not listened to; reopen the tab to ask again.
Promise.all([getAllUsers(), getMeetingsOfCurrentReign()])
  .then(([users, reignMeetings]) => {
    accounts.value = users;
    meetings.value = reignMeetings;
    updateAttendance();
  })
  .catch((e) => notifyError('載入資料失敗', e));
</script>

<style scoped></style>

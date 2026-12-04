<template>
  <q-tabs>
    <q-route-tab label="檢視班代出席時數" to="/attendance" />
    <q-route-tab label="列出連續未出席者" to="/attendance/serial_absence" />
    <q-route-tab label="生成職務訴訟文書" to="/attendance/export_indictment" />
    <q-route-tab label="列出請假情況" to="/attendance/scheduled_absence" />
    <q-route-tab label="匯出期末時數與記功嘉獎表" to="/attendance/export" />
  </q-tabs>
  <div class="q-ma-md">
    <q-select v-model="filter" :options="meetingsOptions" label="選擇會議" />
    <q-table
      :columns="columns"
      :filter="filter"
      :loading="loading"
      :pagination="{ rowsPerPage: 25 }"
      :rows="absences"
      :title="`${getCurrentReign()} 班代請假情況`"
      row-key="name"
    >
      <template v-slot:top-right>
        <q-btn :loading="loading" dense flat icon="refresh" round @click="load({ fresh: true })" />
        <q-input v-model="filter" debounce="300" dense placeholder="搜尋">
          <template v-slot:append>
            <q-icon name="search" />
          </template>
        </q-input>
      </template>
    </q-table>
  </div>
</template>

<script lang="ts" setup>
import type { MeetingId, ScheduledAbsence, User } from 'src/ts/models.ts';
import { getMeetingsOfCurrentReign, getScheduledAbsences } from 'src/ts/models.ts';
import { computed, ref } from 'vue';
import type { QTableColumn } from 'quasar';
import { getAllUsers } from 'src/ts/auth.ts';
import { getCurrentReign, notifyError } from 'src/ts/utils.ts';
import { isRulesDenial } from 'src/ts/firestore';

const accounts = ref(null as User[] | null);
const meetings = ref([] as MeetingId[]);
const meetingsOptions = computed(() => meetings.value.map((meeting) => meeting.name));
const privateAbsences = ref<Record<string, Map<string, ScheduledAbsence>>>({});
const loading = ref(true);

interface AbsenceInfo {
  meeting: string;
  clazz: string;
  name: string;
  scheduledAt: Date;
  reason: string;
}

const filter = ref('');
const columns = [
  { name: 'meeting', label: '會議', field: 'meeting', sortable: true, align: 'left' },
  {
    name: 'clazz',
    label: '班級',
    field: 'clazz',
    sortable: true,
    align: 'left',
  },
  {
    name: 'name',
    label: '姓名',
    field: 'name',
    sortable: true,
    align: 'left',
  },
  {
    name: 'scheduledAt',
    label: '請假時間',
    field: 'scheduledAt',
    format: (value: Date) => value.toLocaleString(),
    sortable: true,
    align: 'left',
  },
  {
    name: 'reason',
    label: '原因',
    field: 'reason',
    align: 'left',
  },
] as QTableColumn[];

const absences = computed(() => {
  const toWrite = [] as AbsenceInfo[];
  for (const user of accounts.value ?? []) {
    if (!user.clazz) continue;
    for (const meeting of meetings.value) {
      const absence = meeting && privateAbsences.value[meeting.id]?.get(user.clazz);
      if (meeting && absence) {
        toWrite.push({
          meeting: meeting.name,
          clazz: user.clazz,
          name: user.name,
          scheduledAt: absence.scheduledAt.toDate(),
          reason: absence.reason,
        });
      }
    }
  }
  return toWrite;
});

// Read once (and kept for a couple of minutes, shared with the other attendance tabs) rather than
// listened to: one listener per meeting with absences re-read every absence on each visit. The
// refresh button asks again, e.g. to see absences scheduled since the page was opened.
async function load({ fresh = false } = {}) {
  loading.value = true;
  try {
    const [users, reignMeetings] = await Promise.all([getAllUsers({ fresh }), getMeetingsOfCurrentReign({ fresh })]);
    const details = await Promise.all(
      reignMeetings
        .filter((meeting) => meeting.absentClasses.length > 0)
        .map(async (meeting) => [meeting.id, await getScheduledAbsences(meeting.id, { fresh })] as const),
    );
    accounts.value = users;
    meetings.value = reignMeetings;
    privateAbsences.value = Object.fromEntries(details);
  } catch (e) {
    // A refusal by the security rules is a designed outcome, not something to report.
    notifyError('載入資料失敗', e, { report: !isRulesDenial(e) });
  } finally {
    loading.value = false;
  }
}

void load();
</script>

<style scoped></style>

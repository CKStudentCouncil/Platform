<template>
  <q-page>
    <AttendanceTabs />
    <div class="q-ma-md">
      <q-table :columns="columns" :filter="filter" :rows="attendance" :title="`${getCurrentReign()} 班代出席時數`" row-key="name" :loading="loading">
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
  </q-page>
</template>

<script lang="ts" setup>
import AttendanceTabs from 'components/AttendanceTabs.vue';
import { getCurrentReign } from 'app/shared/utils';
import { getAllUsers } from 'src/lib/auth';
import { attendanceByClass } from 'src/lib/attendance';
import type { ClassAttendance } from 'src/lib/attendance';
import { getMeetingsOfCurrentReign } from 'src/lib/models/meeting';
import { notifyError } from 'src/lib/notify';
import { ref } from 'vue';
import type { QTableColumn } from 'quasar';

const attendance = ref([] as ClassAttendance[]);
const filter = ref('');
const loading = ref(true);
const columns = [
  { name: 'name', label: '姓名', field: 'name', sortable: true, align: 'left' },
  {
    name: 'clazz',
    label: '班級',
    field: 'clazz',
    sortable: true,
    align: 'left',
  },
  {
    name: 'attendedMeetings',
    label: '出席次數',
    field: 'attendedMeetings',
    sortable: true,
    align: 'left',
  },
  {
    name: 'scheduledAbsence',
    label: '請假次數',
    field: 'scheduledAbsence',
    sortable: true,
    align: 'left',
  },
  {
    name: 'unscheduledAbsence',
    label: '缺席次數',
    field: 'unscheduledAbsence',
    sortable: true,
    align: 'left',
  },
  {
    name: 'attendanceRate',
    label: '出席率',
    field: 'attendanceRate',
    format: (value: number) => (value * 100).toFixed(2) + '%',
    sortable: true,
    align: 'left',
  },
] as QTableColumn[];

// A report over past meetings, read once (and shared with the other attendance tabs) rather than
// listened to; the refresh button asks again, e.g. to watch a meeting that is still going.
async function load({ fresh = false } = {}) {
  loading.value = true;
  try {
    const [users, reignMeetings] = await Promise.all([getAllUsers({ fresh }), getMeetingsOfCurrentReign({ fresh })]);
    attendance.value = attendanceByClass(users, reignMeetings);
  } catch (e) {
    notifyError('載入資料失敗', e);
  } finally {
    loading.value = false;
  }
}

void load();
</script>

<style scoped></style>

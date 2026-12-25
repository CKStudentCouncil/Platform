<template>
  <q-page>
    <AttendanceTabs />
    <div class="page">
      <PageHeader title="班代出席時數" :subtitle="`${getCurrentReign()} 屆期`">
        <q-btn unelevated class="btn-tonal" icon="refresh" label="重新整理" :loading="loading" @click="load({ fresh: true })" />
      </PageHeader>

      <q-table
        v-model:pagination="pagination"
        flat
        class="surface"
        :columns="columns"
        :filter="filter"
        :rows="attendance"
        :grid="$q.screen.lt.sm"
        row-key="clazz"
        :loading="loading"
      >
        <template v-slot:top-right>
          <q-input v-model="filter" debounce="300" outlined dense class="table-search" placeholder="搜尋姓名、班級" aria-label="搜尋">
            <template v-slot:prepend>
              <q-icon name="search" />
            </template>
          </q-input>
        </template>

        <template v-slot:body-cell-attendanceRate="props">
          <q-td :props="props">
            <div class="rate">
              <q-linear-progress rounded size="8px" color="accent" :value="barValue(props.row.attendanceRate)" aria-hidden="true" />
              <span class="rate__text">{{ formatRate(props.row.attendanceRate) }}</span>
            </div>
          </q-td>
        </template>

        <template v-slot:item="props">
          <div class="col-12 q-pa-sm">
            <div class="record-card surface">
              <div class="record-card__title">{{ props.row.clazz }} 班<span class="q-ml-sm">{{ props.row.name }}</span></div>
              <div class="record-card__meta">
                <span>出席 {{ props.row.attendedMeetings }}</span>
                <span>請假 {{ props.row.scheduledAbsence }}</span>
                <span>缺席 {{ props.row.unscheduledAbsence }}</span>
              </div>
              <div class="rate">
                <q-linear-progress rounded size="8px" color="accent" :value="barValue(props.row.attendanceRate)" aria-hidden="true" />
                <span class="rate__text">{{ formatRate(props.row.attendanceRate) }}</span>
              </div>
            </div>
          </div>
        </template>

        <template v-slot:no-data>
          <EmptyState class="full-width" icon="fact_check" :title="filter ? '找不到符合的班級' : '還沒有出席資料'" />
        </template>
      </q-table>
    </div>
  </q-page>
</template>

<script lang="ts" setup>
import AttendanceTabs from 'components/AttendanceTabs.vue';
import PageHeader from 'components/PageHeader.vue';
import EmptyState from 'components/EmptyState.vue';
import { getCurrentReign } from 'app/shared/utils';
import { getAllUsers } from 'src/lib/auth';
import { attendanceByClass } from 'src/lib/attendance';
import type { ClassAttendance } from 'src/lib/attendance';
import { formatRate } from 'src/lib/format';
import { getMeetingsOfCurrentReign } from 'src/lib/models/meeting';
import { notifyError } from 'src/lib/notify';
import { ref } from 'vue';
import type { QTableColumn } from 'quasar';

const attendance = ref([] as ClassAttendance[]);
const filter = ref('');
const loading = ref(true);
const pagination = ref({ sortBy: 'clazz', descending: false, rowsPerPage: 20 });
const columns = [
  { name: 'clazz', label: '班級', field: 'clazz', sortable: true, align: 'left' },
  { name: 'name', label: '姓名', field: 'name', sortable: true, align: 'left' },
  { name: 'attendedMeetings', label: '出席次數', field: 'attendedMeetings', sortable: true, align: 'right' },
  { name: 'scheduledAbsence', label: '請假次數', field: 'scheduledAbsence', sortable: true, align: 'right' },
  { name: 'unscheduledAbsence', label: '缺席次數', field: 'unscheduledAbsence', sortable: true, align: 'right' },
  { name: 'attendanceRate', label: '出席率', field: 'attendanceRate', sortable: true, align: 'left' },
] as QTableColumn[];

/** The rate is `NaN` until a meeting has been counted, which a progress bar cannot draw. */
const barValue = (rate: number) => (Number.isFinite(rate) ? rate : 0);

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

<style scoped>
.rate {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 160px;
}

.rate__text {
  flex: none;
  min-width: 56px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
</style>

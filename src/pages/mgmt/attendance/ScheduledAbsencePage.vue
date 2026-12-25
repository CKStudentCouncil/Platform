<template>
  <q-page>
    <AttendanceTabs />
    <div class="page">
      <PageHeader title="請假紀錄" :subtitle="`${getCurrentReign()} 屆期班代請假情況`">
        <q-btn unelevated class="btn-tonal" icon="refresh" label="重新整理" :loading="loading" @click="load({ fresh: true })" />
      </PageHeader>

      <q-select v-model="meetingFilter" outlined clearable :options="meetingsOptions" label="只看某一場會議" class="q-mb-md" />

      <q-table
        v-model:pagination="pagination"
        flat
        class="surface"
        :columns="columns"
        :filter="filter"
        :loading="loading"
        :rows="shownAbsences"
        :grid="$q.screen.lt.md"
        :row-key="(row) => `${row.meeting}-${row.clazz}-${row.scheduledAt.valueOf()}`"
      >
        <template v-slot:top-right>
          <q-input v-model="filter" debounce="300" outlined dense class="table-search" placeholder="搜尋班級、姓名、原因" aria-label="搜尋">
            <template v-slot:prepend>
              <q-icon name="search" />
            </template>
          </q-input>
        </template>

        <template v-slot:body-cell-reason="props">
          <q-td :props="props" class="cell-wrap">{{ props.value }}</q-td>
        </template>

        <template v-slot:item="props">
          <div class="col-12 col-sm-6 q-pa-sm">
            <div class="record-card surface">
              <div class="record-card__title">{{ props.row.clazz }} 班<span class="q-ml-sm">{{ props.row.name }}</span></div>
              <div class="record-card__meta">
                <span>{{ props.row.meeting }}</span>
                <span>{{ formatDateTime(props.row.scheduledAt) }}</span>
              </div>
              <div>{{ props.row.reason }}</div>
            </div>
          </div>
        </template>

        <template v-slot:no-data>
          <EmptyState class="full-width" icon="event_busy" :title="filter || meetingFilter ? '找不到符合的請假紀錄' : '本屆期還沒有人請假'" />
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
import { isRulesDenial } from 'src/lib/errors/firestore-errors';
import { formatDateTime } from 'src/lib/format';
import { getMeetingsOfCurrentReign, getScheduledAbsences } from 'src/lib/models/meeting';
import { notifyError } from 'src/lib/notify';
import type { Account } from 'src/lib/models/account';
import type { MeetingId, ScheduledAbsence } from 'src/lib/models/meeting';
import { computed, ref } from 'vue';
import type { QTableColumn } from 'quasar';

const accounts = ref(null as Account[] | null);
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
const meetingFilter = ref<string | null>(null);
const pagination = ref({ sortBy: 'scheduledAt', descending: true, rowsPerPage: 20 });
const columns = [
  { name: 'meeting', label: '會議', field: 'meeting', sortable: true, align: 'left' },
  { name: 'clazz', label: '班級', field: 'clazz', sortable: true, align: 'left' },
  { name: 'name', label: '姓名', field: 'name', sortable: true, align: 'left' },
  {
    name: 'scheduledAt',
    label: '請假時間',
    field: 'scheduledAt',
    format: (value: Date) => formatDateTime(value),
    sortable: true,
    align: 'left',
  },
  { name: 'reason', label: '原因', field: 'reason', align: 'left' },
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
const shownAbsences = computed(() =>
  meetingFilter.value ? absences.value.filter((absence) => absence.meeting === meetingFilter.value) : absences.value,
);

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

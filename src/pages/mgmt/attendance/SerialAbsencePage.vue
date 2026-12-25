<template>
  <q-page>
    <AttendanceTabs />
    <div class="page page--narrow">
      <PageHeader title="連續缺席" subtitle="到最近一次會議為止，連續未出席且未請假的班級。" />

      <q-input v-model.number="requirement" outlined type="number" min="1" label="連續缺席門檻（次）" class="q-mb-md" />

      <div v-if="loading" role="status" aria-label="載入中">
        <q-skeleton v-for="n of 3" :key="n" height="56px" class="q-mb-sm" />
      </div>
      <q-card v-else-if="serialAbsences.length">
        <q-list separator>
          <q-item v-for="[clazz, count] of serialAbsences" :key="clazz">
            <q-item-section>
              <q-item-label class="text-weight-bold">{{ clazz }} 班</q-item-label>
            </q-item-section>
            <q-item-section side>
              <span class="status status--negative"><q-icon name="error" aria-hidden="true" />連續缺席 {{ count }} 次</span>
            </q-item-section>
          </q-item>
        </q-list>
      </q-card>
      <EmptyState v-else class="surface" icon="task_alt" :title="`沒有班級連續缺席達 ${requirement || 0} 次`" />
    </div>
  </q-page>
</template>

<script lang="ts" setup>
import AttendanceTabs from 'components/AttendanceTabs.vue';
import PageHeader from 'components/PageHeader.vue';
import EmptyState from 'components/EmptyState.vue';
import { getAllUsers } from 'src/lib/auth';
import { consecutiveAbsences } from 'src/lib/attendance';
import { getMeetingsOfCurrentReign } from 'src/lib/models/meeting';
import { notifyError } from 'src/lib/notify';
import { computed, ref } from 'vue';

const streaks = ref<Record<string, number>>({});
const requirement = ref(3);
const loading = ref(true);
const serialAbsences = computed(() =>
  Object.entries(streaks.value)
    .filter(([, count]) => count >= requirement.value)
    .sort((a, b) => b[1] - a[1]),
);

// Read once and shared with the other attendance tabs, not listened to; reopen the tab to ask again.
Promise.all([getAllUsers(), getMeetingsOfCurrentReign()])
  .then(([users, reignMeetings]) => {
    streaks.value = consecutiveAbsences(users, reignMeetings);
  })
  .catch((e) => notifyError('載入資料失敗', e))
  .finally(() => (loading.value = false));
</script>

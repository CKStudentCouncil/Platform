<template>
  <HostTabs :meeting-id="activeMeeting?.id" />
  <q-page class="page stack">
    <div v-if="!canHost" class="status status--warning host-warning">
      <q-icon name="lock" aria-hidden="true" />
      請先以秘書以上身分登入才能開會或散會（若剛調整過身分，請重新登入）
    </div>

    <Transition name="swap">
      <section v-if="activeMeeting != null" class="surface q-pa-lg">
        <span class="status status--positive"><span class="status__dot" aria-hidden="true"></span>開會中</span>
        <h1 class="doc-title host-live__name">{{ activeMeeting.name }}</h1>
        <p class="muted">目前 {{ activeMeeting.participants.length }} 班已簽到</p>
        <div class="host-live__actions">
          <q-btn unelevated color="primary" icon="how_to_reg" label="開放簽到" :to="`/meeting_host/${activeMeeting.id}`" />
          <q-btn unelevated class="btn-tonal" icon="format_list_numbered" label="審理議案" :to="`/meeting_host/${activeMeeting.id}/agenda`" />
          <q-btn unelevated class="btn-tonal" icon="present_to_all" label="開啟投影畫面" to="/meeting_host/passive" />
          <q-space />
          <q-btn :disable="!canHost" color="negative" outline icon="stop" label="散會" @click="adjourn()" />
        </div>
      </section>
    </Transition>

    <section class="surface q-pa-lg form-stack">
      <h2 class="section-title">{{ activeMeeting ? '開啟另一場會議' : '開始一場會議' }}</h2>
      <q-select v-model="meeting" outlined :option-label="(m) => m.name" :options="meetings" :loading="loadingMeetings" label="選擇會議">
        <template #option="scope">
          <q-item v-bind="scope.itemProps">
            <q-item-section>
              <q-item-label>{{ scope.opt.name }}</q-item-label>
              <q-item-label caption>{{ formatDateTime(scope.opt.start) }}</q-item-label>
            </q-item-section>
          </q-item>
        </template>
        <template #no-option>
          <q-item>
            <q-item-section class="muted">本屆期還沒有會議，請先到「會議管理」新增。</q-item-section>
          </q-item>
        </template>
      </q-select>
      <q-checkbox v-model="recordTime" label="記錄開會時間" />
      <div>
        <q-btn unelevated :disable="!canHost || !meeting" color="primary" class="btn-large" icon="play_arrow" label="開會" @click="go" />
      </div>
    </section>
  </q-page>
</template>

<script lang="ts" setup>
import HostTabs from 'components/HostTabs.vue';
import { Role } from 'app/shared/models';
import { loggedInUserClaims } from 'src/lib/auth';
import { confirmAction } from 'src/lib/confirm';
import { formatDateTime } from 'src/lib/format';
import { activeMeetingCollection, getMeetingsOfCurrentReign, invalidateMeetingReportCaches, meetingConverter } from 'src/lib/models/meeting';
import { notifyError, notifySuccess } from 'src/lib/notify';
import type { MeetingId } from 'src/lib/models/meeting';
import { computed, ref, watch } from 'vue';
import { doc, runTransaction, updateDoc } from 'firebase/firestore';
import { useFirestore } from 'vuefire';

// The picker's choices are read once. What is followed live is only the meeting that is running (one
// document), which drives the header, the tabs and the adjourn button.
const meetings = ref<MeetingId[]>([]);
const loadingMeetings = ref(true);
getMeetingsOfCurrentReign()
  .then((reignMeetings) => {
    meetings.value = reignMeetings;
  })
  .catch((e: unknown) => notifyError('載入會議失敗', e))
  .finally(() => (loadingMeetings.value = false));
const runningMeetings = activeMeetingCollection();
// `firestore.rules` lets only the Secretary and above write to a meeting. The page has no route
// guard, and a signed-out tab can still be holding the meeting list it loaded earlier, so without
// this the buttons stay live for a session that can only be refused.
const canHost = computed(() => loggedInUserClaims.role >= Role.Secretary.valueOf());
const recordTime = ref(true);

const meeting = ref(null as MeetingId | null);
const activeMeeting = ref(null as MeetingId | null | undefined);
const db = useFirestore();
watch(
  runningMeetings,
  (running) => {
    let found = false;
    running.forEach((m) => {
      if (m && m.active) {
        activeMeeting.value = m;
        found = true;
      }
    });
    if (!found) {
      activeMeeting.value = undefined;
    }
  },
  { deep: true },
);

async function go() {
  if (meeting.value) {
    try {
      const data = {
        active: true,
      } as any;
      if (recordTime.value) {
        data.start = new Date();
      }
      await updateDoc(doc(db, 'meetings', meeting.value.id).withConverter(meetingConverter), data);
    } catch (e) {
      notifyError('開會失敗', e);
      return;
    }
    notifySuccess('成功開會');
  }
}

async function adjourn() {
  if (!activeMeeting.value) return;
  const { id, name } = activeMeeting.value;
  const confirmed = await confirmAction({
    title: '散會',
    message: `確定要結束「${name}」嗎？進行中的議案審理與投票會一併結束。`,
    confirmLabel: '散會',
    danger: true,
  });
  if (!confirmed) return;

  try {
    const meetingRef = doc(db, 'meetings', id);
    await runTransaction(db, async (transaction) => {
      const proposalId = (await transaction.get(meetingRef)).get('activeProposal') as string | null | undefined;
      if (proposalId) {
        const proposalRef = doc(meetingRef, 'proposals', proposalId);
        if ((await transaction.get(proposalRef)).exists()) {
          transaction.update(proposalRef, { activeVotable: null });
        }
      }
      transaction.update(meetingRef, { active: false, activeProposal: null, end: new Date() });
    });
  } catch (e) {
    notifyError('散會失敗', e);
    return;
  }
  // The attendance reports kept the meeting as it was while it was still running.
  invalidateMeetingReportCaches();
  notifySuccess('成功散會');
}
</script>

<style scoped>
.host-warning {
  align-self: flex-start;
  white-space: normal;
  border-radius: var(--radius-control);
  padding: 10px 14px;
}

.host-live__name {
  margin-top: 10px;
  font-size: 26px;
}

.host-live__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
</style>

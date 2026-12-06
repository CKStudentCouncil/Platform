<template>
  <HostTabs :meeting-id="activeMeeting?.id" />
  <q-page class="q-gutter-sm" padding>
    <div v-if="!canHost" class="text-negative">請先以秘書以上身分登入才能開會或散會（若剛調整過身分，請重新登入）</div>
    <span v-if="activeMeeting != null">開會中：{{ activeMeeting.name }}</span>
    <q-btn v-if="activeMeeting != null" :disable="!canHost" color="negative" flat icon="stop" label="散會" @click="adjourn()" />
    <q-select v-model="meeting" :option-label="(m) => m.name" :options="meetings" label="選擇會議" />
    <q-btn :disable="!canHost" color="positive" label="開會" @click="go" />
    <q-checkbox v-model="recordTime" label="記錄開會時間" />
  </q-page>
</template>

<script lang="ts" setup>
import HostTabs from 'components/HostTabs.vue';
import { Role } from 'app/shared/models';
import { loggedInUserClaims } from 'src/lib/auth';
import { activeMeetingCollection, getMeetingsOfCurrentReign, invalidateMeetingReportCaches, meetingConverter } from 'src/lib/models/meeting';
import { notifyError, notifySuccess } from 'src/lib/notify';
import type { MeetingId } from 'src/lib/models/meeting';
import { computed, ref, watch } from 'vue';
import { doc, runTransaction, updateDoc } from 'firebase/firestore';
import { useFirestore } from 'vuefire';

// The picker's choices are read once. What is followed live is only the meeting that is running (one
// document), which drives the header, the tabs and the adjourn button.
const meetings = ref<MeetingId[]>([]);
getMeetingsOfCurrentReign()
  .then((reignMeetings) => {
    meetings.value = reignMeetings;
  })
  .catch((e: unknown) => notifyError('載入會議失敗', e));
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
  if (activeMeeting.value) {
    try {
      const meetingRef = doc(db, 'meetings', activeMeeting.value.id);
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
}
</script>

<style scoped></style>

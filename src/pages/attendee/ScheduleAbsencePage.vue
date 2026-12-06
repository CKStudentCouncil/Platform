<template>
  <q-page padding>
    <div v-if="!meeting" class="text-h5">載入中...</div>
    <div v-if="meeting && new Date().valueOf() < meeting.start.valueOf()">
      <div class="text-h5">{{ meeting.name }} 請假</div>
      <div class="text-h5">開會時間：{{ meeting.start.toLocaleString() }}</div>
      <q-input v-model="reason" label="請假原因" />
      <div v-if="absence" class="q-gutter-md">
        <div class="text-h6">你已在 {{ absence.scheduledAt.toDate().toLocaleString() }} 請假</div>
        <q-btn color="primary" label="編輯請假原因" @click="scheduleAbsence" />
        <q-btn color="negative" label="取消請假" @click="cancelAbsence()" />
      </div>
      <q-btn v-else color="primary" label="請假" @click="scheduleAbsence" />
    </div>
    <div v-if="meeting && new Date().valueOf() >= meeting.start.valueOf()">
      <div class="text-h5">開會時間已到，無法請假</div>
    </div>
  </q-page>
  <LoginDialog v-model="loginDialog" />
</template>

<script lang="ts" setup>
import { Role } from 'app/shared/models';
import { loggedInUser, loggedInUserClaims } from 'src/lib/auth';
import { guardListener, reportListenerError } from 'src/lib/errors/firestore-errors';
import { rawMeetingCollection } from 'src/lib/models/meeting';
import { notifyError, notifySuccess } from 'src/lib/notify';
import type { MeetingId, ScheduledAbsence } from 'src/lib/models/meeting';
import { useRoute } from 'vue-router';
import LoginDialog from 'components/LoginDialog.vue';
import { computed, ref, shallowRef, watch } from 'vue';
import { useDocument, useFirestore } from 'vuefire';
import { doc, getDoc } from 'firebase/firestore';
import { useFunction } from 'boot/vuefire';

const route = useRoute();
const meetingId = (route.params.id as string | undefined) ?? '';
const loginDialog = ref(!loggedInUser.value);
const reason = ref('');

// `firestore.rules` requires `request.auth != null` to read `meetings`, and
// this page is reached straight from a shared link, so the first render is
// almost always signed out. Binding the document only once a user exists keeps
// the listener from being opened against a rule that is certain to reject it.
//
// The previous shape — `computed(() => getMeeting(id))` — also called a VueFire
// composable from inside a getter, which opened a fresh listener on every
// re-evaluation and never tore the old ones down.
//
// The meeting is read once, not listened to: this page shows only its name and start time, but the
// document also holds the attendance and absence lists, which change every time any class punches in
// or schedules an absence. With a listener, each of those was delivered to every open copy of this page.
const meetingCollection = rawMeetingCollection();
const meeting = shallowRef<MeetingId | null>(null);
watch(
  () => !!loggedInUser.value,
  async (signedIn) => {
    if (!signedIn || !meetingId) {
      meeting.value = null;
      return;
    }
    try {
      meeting.value = (await getDoc(doc(meetingCollection, meetingId))).data() ?? null;
    } catch (e) {
      reportListenerError(e, 'ScheduleAbsencePage meeting');
      notifyError('無法載入會議資料，請重新整理頁面', e, { report: false });
    }
  },
  { immediate: true },
);
const db = useFirestore();
const absenceRef = computed(() => {
  const { role, clazz } = loggedInUserClaims;
  return loggedInUser.value && meetingId && role >= Role.ClassRep.valueOf() && clazz
    ? doc(db, 'meetings', meetingId, 'scheduledAbsences', clazz)
    : null;
});
const absence = guardListener(useDocument<ScheduledAbsence>(absenceRef, { reset: true }), 'ScheduleAbsencePage absence');
const setScheduledAbsence = useFunction('setScheduledAbsence');

watch(loggedInUser, (user) => {
  loginDialog.value = !user;
});

watch(absence, (value) => {
  reason.value = value?.reason ?? '';
});

async function scheduleAbsence() {
  if (!reason.value || reason.value.trim().length == 0) {
    notifyError('請填寫請假原因');
    return;
  }
  try {
    await setScheduledAbsence({ meetingId, reason: reason.value });
    notifySuccess('請假成功');
  } catch (e) {
    // Without this the rejection escaped as an unhandled `permission-denied`,
    // and the user was left staring at a button that silently did nothing.
    notifyError('請假失敗', e);
  }
}

async function cancelAbsence() {
  try {
    await setScheduledAbsence({ meetingId, reason: null });
    notifySuccess('已取消請假');
  } catch (e) {
    notifyError('取消請假失敗', e);
  }
}
</script>

<style scoped></style>

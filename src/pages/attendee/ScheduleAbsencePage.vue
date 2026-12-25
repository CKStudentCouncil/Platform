<template>
  <q-page class="page page--narrow">
    <div v-if="!meeting" class="flex flex-center column q-gutter-md q-pa-xl">
      <q-spinner size="32px" />
      <p class="muted">載入中</p>
    </div>
    <template v-else>
      <PageHeader title="請假" :subtitle="`${meeting.name}，${formatMeetingTime(meeting.start)} 開會`" />
      <EmptyState
        v-if="new Date().valueOf() >= meeting.start.valueOf()"
        class="surface"
        icon="event_busy"
        title="開會時間已到，無法請假"
        hint="如有特殊情況，請直接聯絡秘書處。"
      />
      <section v-else class="surface q-pa-lg form-stack">
        <p v-if="absence" class="status status--warning absence-status" role="status">
          <q-icon name="event_available" aria-hidden="true" />
          已於 {{ formatDateTime(absence.scheduledAt.toDate()) }} 請假
        </p>
        <q-input v-model="reason" outlined autogrow label="請假原因" hint="例：段考重補考、公假" />
        <div class="row q-gutter-sm q-mt-sm">
          <q-btn unelevated color="primary" class="btn-large col" :loading="saving" :label="absence ? '更新請假原因' : '送出請假'" @click="scheduleAbsence" />
          <q-btn v-if="absence" outline color="negative" class="btn-large" label="取消請假" :disable="saving" @click="cancelAbsence()" />
        </div>
      </section>
    </template>
  </q-page>
  <LoginDialog v-model="loginDialog" />
</template>

<script lang="ts" setup>
import { Role } from 'app/shared/models';
import { loggedInUser, loggedInUserClaims, resolveClaims } from 'src/lib/auth';
import { guardListener, reportListenerError } from 'src/lib/errors/firestore-errors';
import { formatDateTime, formatMeetingTime } from 'src/lib/format';
import { rawMeetingCollection } from 'src/lib/models/meeting';
import { notifyError, notifySuccess } from 'src/lib/notify';
import type { MeetingId, ScheduledAbsence } from 'src/lib/models/meeting';
import { useRoute } from 'vue-router';
import LoginDialog from 'components/LoginDialog.vue';
import PageHeader from 'components/PageHeader.vue';
import EmptyState from 'components/EmptyState.vue';
import { computed, ref, shallowRef, watch } from 'vue';
import { useDocument, useFirestore } from 'vuefire';
import { doc, getDoc } from 'firebase/firestore';
import { useFunction } from 'boot/vuefire';

const route = useRoute();
const meetingId = (route.params.id as string | undefined) ?? '';
const loginDialog = ref(false);
// Only once Firebase has said that nobody is signed in: on a fresh load it has not said anything yet, and
// asking then asked people who already were.
resolveClaims()
  .then((claims) => {
    loginDialog.value = !claims;
  })
  // It only throws for someone who is signed in, so there is nothing to ask them.
  .catch((e: unknown) => console.warn('[auth] could not read the claims:', e));
const reason = ref('');
const saving = ref(false);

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
  saving.value = true;
  try {
    await setScheduledAbsence({ meetingId, reason: reason.value });
    notifySuccess('請假成功');
  } catch (e) {
    // Without this the rejection escaped as an unhandled `permission-denied`,
    // and the user was left staring at a button that silently did nothing.
    notifyError('請假失敗', e);
  } finally {
    saving.value = false;
  }
}

async function cancelAbsence() {
  saving.value = true;
  try {
    await setScheduledAbsence({ meetingId, reason: null });
    notifySuccess('已取消請假');
  } catch (e) {
    notifyError('取消請假失敗', e);
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.absence-status {
  align-self: flex-start;
  margin: 0;
  white-space: normal;
}
</style>

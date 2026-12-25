<template>
  <q-page v-if="blocker" class="page page--narrow">
    <EmptyState v-if="blocker === 'signed-out'" class="surface" icon="lock" :title="register ? '請先註冊再簽到' : '請先登入再簽到'" hint="完成後會自動簽到。">
      <q-btn unelevated color="primary" class="btn-large" :label="register ? '註冊' : '登入'" @click="loginDialog = true" />
    </EmptyState>
    <EmptyState v-else class="surface" icon="no_accounts" title="這個帳號無法簽到" :hint="ineligibleReason">
      <q-btn unelevated color="primary" class="btn-large" label="改用其他帳號" @click="switchAccount" />
      <q-btn v-if="register" unelevated class="btn-large btn-tonal" label="註冊班級帳號" @click="loginDialog = true" />
      <q-btn unelevated class="btn-large btn-tonal" label="重試" @click="punchIn" />
    </EmptyState>
  </q-page>
  <q-page v-else-if="passcode && passcode.length != 0" class="page page--narrow flex flex-center column q-gutter-md">
    <q-spinner size="48px" color="primary" />
    <h1 class="section-title" role="status">簽到中</h1>
  </q-page>
  <q-page v-else class="page page--narrow">
    <section class="punch surface">
      <img src="/icon.png" alt="" width="72" height="72" />
      <h1 class="punch__title">{{ loggedInUserClaims.clazz ? `${loggedInUserClaims.clazz} 班簽到` : '加入會議' }}</h1>
      <p class="muted q-ma-none">輸入投影畫面上的簽到碼，或用相機掃描 QR Code。</p>

      <q-form class="form-stack full-width" @submit="submit">
        <q-input
          v-model="tempPasscode"
          outlined
          label="簽到碼"
          input-class="punch__code"
          autocomplete="off"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="go"
        />
        <q-btn unelevated type="submit" color="primary" class="btn-large" label="簽到" :disable="!tempPasscode.trim()" />
      </q-form>

      <q-btn
        v-if="!scanning"
        unelevated
        class="btn-large btn-tonal full-width"
        icon="qr_code_scanner"
        label="掃描 QR Code"
        :loading="loadingScanner"
        @click="startScanning"
      />
      <div v-else class="punch__scanner">
        <div class="punch__camera">
          <qrcode-stream @detect="onDetect" @error="onCameraError" />
        </div>
        <q-btn flat class="full-width" icon="close" label="停止掃描" @click="scanning = false" />
      </div>
    </section>
  </q-page>
  <LoginDialog v-model="loginDialog" :register="register" />
</template>

<script lang="ts" setup>
import { useRoute, useRouter } from 'vue-router';
import { computed, ref, watch } from 'vue';
import { getDocs, query, where } from 'firebase/firestore';
import { useFunction } from 'boot/vuefire';
import { MEETING_ACCESS_VERSION } from 'app/shared/meeting-access';
import { Role } from 'app/shared/models';
import { loggedInUser, loggedInUserClaims, logout, resolveClaims } from 'src/lib/auth';
import type { UserClaims } from 'src/lib/auth';
import { describeAuthError } from 'src/lib/errors/auth-errors';
import { isRulesDenial, reportListenerError } from 'src/lib/errors/firestore-errors';
import { rawMeetingCollection } from 'src/lib/models/meeting';
import { notifyError } from 'src/lib/notify';
import { loadQrDecoder } from 'src/lib/qr-scanner';
import LoginDialog from 'components/LoginDialog.vue';
import EmptyState from 'components/EmptyState.vue';
import { QrcodeStream } from 'vue-qrcode-reader';
import { Notify } from 'quasar';

const passcode = ref((useRoute().params.passcode as string | undefined) ?? '');
const tempPasscode = ref('');
const loginDialog = ref(false);
const router = useRouter();
const scanning = ref(false);
const loadingScanner = ref(false);
const register = ref(false);
/** Why the punch-in that was asked for cannot go ahead: nobody is signed in, or this account is not a class's. */
const blocker = ref<'signed-out' | 'ineligible' | null>(null);
let punching = false;
// Resolved here rather than inside the handlers: `rawMeetingCollection()` calls
// VueFire's `useFirestore()`, which is only valid inside `setup()`.
const meetings = rawMeetingCollection();
const checkIn = useFunction('punchIn');

const ineligibleReason = computed(() => {
  const account = loggedInUser.value?.email;
  const who = account ? `目前登入的帳號是 ${account}。` : '';
  if (loggedInUserClaims.role === Role.OtherDepartment.valueOf()) return `${who}其他部門使用者無法簽到。`;
  return `${who}簽到以班級為單位，但這個帳號沒有班代身分或班級資料。`;
});

if (loggedInUserClaims.role === 25) {
  Notify.create({ type: 'negative', message: '其他部門使用者無法簽到。' });
  void router.push('/');
}

// Signing in (or registering) from here completes the punch-in that asked for it.
// Registered once, at setup, so that a retry does not add a second watcher.
watch(loggedInUser, (user) => {
  if (user && blocker.value) void punchIn();
});

async function submit() {
  // Codes are lower-case hex. Phone keyboards capitalise the first letter, and the code is shown in
  // groups that are easy to type with spaces.
  passcode.value = tempPasscode.value.replace(/\s+/g, '').toLowerCase();
  await punchIn();
}

// The decoder is fetched before the camera opens, so a phone that cannot get it
// is told to type the code instead of being left with a live camera that never
// reads anything. See `src/lib/qr-scanner.ts`. Not reported: it is the phone's
// connection, or a tab left open across a deploy, and reloading fixes both.
async function startScanning() {
  loadingScanner.value = true;
  try {
    await loadQrDecoder();
    scanning.value = true;
  } catch (e) {
    notifyError('無法載入掃描功能，請重新整理頁面或直接輸入簽到碼', e, { report: false });
  } finally {
    loadingScanner.value = false;
  }
}

// No camera, or the person said no to it. Nothing for Sentry: typing the code still works.
function onCameraError(error: unknown) {
  scanning.value = false;
  notifyError('無法開啟相機，請直接輸入簽到碼', error, { report: false });
}

/** What `punchIn` asks of an account on the server: a class representative or above, with a class. */
function canPunchIn(claims: UserClaims) {
  return !!claims.clazz && claims.role >= Role.ClassRep.valueOf();
}

function askToSignIn() {
  blocker.value = 'signed-out';
  loginDialog.value = true;
}

async function switchAccount() {
  try {
    await logout();
  } catch (e) {
    notifyError('登出失敗', e);
    return;
  }
  askToSignIn();
}

async function punchIn() {
  if (punching) return;
  punching = true;
  blocker.value = null;
  loginDialog.value = false;
  register.value = passcode.value.startsWith('reg'); // I know this looks lame, but it allows us to know whether this meeting allows registration without having to read the meeting from the database (we can't do it now, since we don't have an account yet)
  try {
    // Waits for the session to be restored: a QR code opens this page cold, before anyone looks signed in.
    let claims = await resolveClaims();
    // A role or class given to the account after it signed in is only in a newer token.
    if (claims && !canPunchIn(claims)) claims = await resolveClaims({ fresh: true });
    if (!claims) {
      askToSignIn();
      return;
    }
    if (!canPunchIn(claims)) {
      blocker.value = 'ineligible';
      return;
    }
    const { data } = await checkIn({ passcode: passcode.value });
    await router.push('/attendee/' + (data as { meetingId: string }).meetingId);
  } catch (e) {
    const code = (e as { code?: string }).code ?? '';
    if (code === 'functions/unauthenticated') {
      askToSignIn();
      return;
    }
    if (code.startsWith('auth/')) {
      notifyError('無法確認登入狀態，請檢查網路後再試一次', e, { report: describeAuthError(e).report });
    } else {
      const invalidCode = code === 'functions/not-found' || code === 'functions/invalid-argument';
      const inactive = code === 'functions/failed-precondition';
      const refused = code === 'functions/permission-denied';
      const message = invalidCode ? '簽到碼錯誤' : inactive ? '此會議未開放簽到' : refused ? '簽到失敗：這個帳號沒有簽到權限' : '簽到失敗';
      notifyError(message, e, { report: !invalidCode && !inactive });
    }
    // Back to the form with the code still in it, so trying again is one press.
    tempPasscode.value = passcode.value;
    passcode.value = '';
  } finally {
    punching = false;
  }
}

async function checkPunchedIn() {
  // Reading `meetings` without an account is denied by `firestore.rules`, so
  // there is nothing to look up until the user signs in.
  if (!loggedInUserClaims?.clazz) return;
  try {
    const punchedIn = await getDocs(
      query(meetings, where('accessVersion', '==', MEETING_ACCESS_VERSION), where('participants', 'array-contains', loggedInUserClaims.clazz), where('active', '==', true)),
    );
    if (punchedIn.docs.length != 0) {
      await router.push('/attendee/' + punchedIn.docs[0]?.id);
    }
  } catch (e) {
    // The session can end while this query is in flight (signing out, or a
    // token Firebase Auth could no longer refresh). Firestore then re-sends it
    // unauthenticated and the rules refuse it. Nobody is left to tell — the
    // account this check was for has just gone — so leave a breadcrumb only.
    // A denial while still signed in is a genuine rules mismatch and falls
    // through to be reported.
    if (!loggedInUser.value && isRulesDenial(e)) {
      reportListenerError(e, 'PunchInPage checkPunchedIn');
      return;
    }
    // This is a convenience redirect rather than something the user asked for,
    // but staying on the passcode screen with no explanation after having
    // already punched in is confusing enough to be worth saying out loud.
    notifyError('無法檢查簽到狀態', e);
  }
}

async function onDetect(detectedCodes: any) {
  if (detectedCodes.length == 0) return;
  const code = detectedCodes[0].rawValue as string;
  const realPasscode = code.split('/punch_in/')[1];
  if (!realPasscode) return;
  tempPasscode.value = realPasscode;
  scanning.value = false;
  await submit();
}

if (passcode.value.length != 0) {
  void punchIn();
} else if (loggedInUserClaims.clazz) {
  void checkPunchedIn();
} else {
  // Claims land a tick or two after the page mounts (the ID token has to be
  // fetched first), so an immediate check would read an empty class and skip.
  const stop = watch(
    () => loggedInUserClaims.clazz,
    (clazz) => {
      if (!clazz) return;
      stop();
      void checkPunchedIn();
    },
  );
}
</script>

<style scoped>
.punch {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 32px 24px;
  text-align: center;
}

.punch__title {
  margin: 0;
  font-size: 28px;
  font-weight: 700;
  line-height: 1.4;
}

.punch :deep(.punch__code) {
  font-family: ui-monospace, 'Cascadia Mono', Consolas, Menlo, monospace;
  font-size: 22px;
  letter-spacing: 0.08em;
}

.punch__scanner {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.punch__camera {
  overflow: hidden;
  aspect-ratio: 1;
  border-radius: var(--radius-card);
  background: #000;
}
</style>

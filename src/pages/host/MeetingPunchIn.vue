<template>
  <q-page>
    <HostTabs v-if="bar" :meeting-id="selectedMeeting?.id" />
    <div v-if="selectedMeeting" class="page page--wide signin" :class="{ 'signin--presentation': !bar }">
      <aside class="surface signin__qr">
        <h2 class="section-title">掃描簽到</h2>
        <SignInQRCode :meeting-id="meetingId" />
      </aside>

      <div class="stack">
        <section class="surface q-pa-lg">
          <h1 class="signin__meeting">{{ selectedMeeting.name }}</h1>
          <div v-if="selectedMeeting.registration" class="quorum">
            <div class="quorum__count">
              <span :key="selectedMeeting.participants.length" class="quorum__present">{{ selectedMeeting.participants.length }}</span>
              <span class="quorum__unit">人已簽到</span>
            </div>
            <p class="status status--gold signin__open"><q-icon name="person_add" aria-hidden="true" />本場會議開放註冊</p>
          </div>
          <QuorumMeter
            v-else-if="totalMembers != 0"
            :present="selectedMeeting.participants.length"
            :required="required"
            :total="totalMembers"
            :detail="selectedMeeting.customAttendanceBar ? `${absences} 位請假` : `班代總額 ${totalMembers}，${absences} 位請假`"
          />
          <div v-else-if="membersFailed" class="signin__loading">
            <span class="text-negative">無法載入班代總額</span>
            <q-btn unelevated class="btn-tonal" icon="refresh" label="重試" @click="getRequirement()" />
          </div>
          <div v-else class="signin__loading">
            <q-spinner size="28px" />
            <span>正在載入班代總額</span>
          </div>
        </section>

        <section class="surface q-pa-lg">
          <div class="section-head">
            <h2 class="section-title">簽到簿</h2>
            <ul class="legend">
              <li><span class="legend__key legend__key--present" aria-hidden="true">✓</span>已簽到</li>
              <li><span class="legend__key legend__key--excused" aria-hidden="true">假</span>請假</li>
              <li><span class="legend__key" aria-hidden="true"></span>尚未簽到</li>
            </ul>
          </div>
          <ClassRegister v-if="rows.length" :rows="rows" labelled :removable="bar" :large="!bar" @remove="removeParticipant" />
          <p v-else class="muted q-ma-none">還沒有任何班級簽到。</p>
          <p v-if="bar && selectedMeeting.participants.length" class="muted signin__tip">點選已簽到的班級可以移除簽到。</p>
        </section>
      </div>
    </div>
  </q-page>
</template>

<script lang="ts" setup>
import HostTabs from 'components/HostTabs.vue';
import ClassRegister from 'components/ClassRegister.vue';
import QuorumMeter from 'components/QuorumMeter.vue';
import { arrayRemove, doc, updateDoc } from 'firebase/firestore';
import { useRoute } from 'vue-router';
import { Role } from 'app/shared/models';
import { getAllUsers } from 'src/lib/auth';
import { confirmAction } from 'src/lib/confirm';
import { getMeeting, rawMeetingCollection } from 'src/lib/models/meeting';
import { notifyError } from 'src/lib/notify';
import { buildRegister } from 'src/lib/register';
import { meetingQuorum } from 'src/lib/voting';
import SignInQRCode from 'components/QRPasscode.vue';
import { computed, ref } from 'vue';

const props = defineProps({
  bar: {
    type: Boolean,
    default: true,
  },
  meetingId: {
    type: String,
    default: '',
  },
});
const route = useRoute();
const meetingId = computed(() => (route.params.id as string) ?? props.meetingId);
const selectedMeeting = getMeeting(meetingId);
const totalMembers = ref(0);
const membersFailed = ref(false);
/** The classes that have a representative, which is who the register lists. */
const roster = ref<string[]>([]);
const absences = computed(() => selectedMeeting.value?.absentClasses.length ?? 0);
const required = computed(() => selectedMeeting.value?.customAttendanceBar || meetingQuorum(totalMembers.value, absences.value));
const rows = computed(() =>
  buildRegister(roster.value, selectedMeeting.value?.participants ?? [], selectedMeeting.value?.absentClasses ?? []),
);

async function removeParticipant(participant: string) {
  const confirmed = await confirmAction({
    title: '移除簽到',
    message: `要移除 ${participant} 班的簽到嗎？`,
    confirmLabel: '移除簽到',
    danger: true,
  });
  if (!confirmed) return;
  try {
    await updateDoc(doc(rawMeetingCollection(), meetingId.value), {
      participants: arrayRemove(participant),
    });
  } catch (e) {
    notifyError('移除出席者失敗', e);
  }
}

async function getRequirement() {
  membersFailed.value = false;
  try {
    const members = (await getAllUsers()).filter((user) => user.role == Role.ClassRep);
    roster.value = members.flatMap((user) => (user.clazz ? [user.clazz] : []));
    totalMembers.value = members.length + 2; // +議長副議長
  } catch (e) {
    membersFailed.value = true;
    notifyError('載入班代人數失敗，無法判斷是否達到開會門檻', e);
  }
}

void getRequirement();
</script>

<style scoped>
.signin {
  display: grid;
  grid-template-columns: minmax(280px, 2fr) minmax(0, 3fr);
  gap: 20px;
  align-items: start;
}

.signin__qr {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 24px;
}

.signin__qr :deep(.qr) {
  width: 100%;
}

.signin__meeting {
  margin: 0 0 4px;
  font-size: 22px;
  font-weight: 700;
  line-height: 1.5;
}

.signin__open {
  justify-self: start;
  margin: 0;
}

.signin__loading {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 80px;
  font-size: 18px;
}

.signin__tip {
  margin: 14px 0 0;
  font-size: 13px;
}

.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin: 0;
  padding: 0;
  list-style: none;
  color: var(--label-2);
  font-size: 13px;
}

.legend li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.legend__key {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border: 1.5px solid var(--separator);
  border-radius: 5px;
  font-size: 11px;
  font-weight: 700;
}

.legend__key--present {
  border-color: var(--gold);
  background: var(--gold);
  color: var(--on-gold);
}

.legend__key--excused {
  border-style: dashed;
  border-color: var(--label-2);
}

.signin--presentation .signin__meeting {
  font-size: clamp(26px, 2.4vw, 44px);
}

@media (max-width: 899px) {
  .signin {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

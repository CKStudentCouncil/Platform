<template>
  <q-page v-if="meeting" class="page page--narrow column no-wrap">
    <header class="attendee-head">
      <p class="attendee-head__meeting">{{ meeting.name }}</p>
      <span class="status status--positive">
        <q-icon name="check_circle" aria-hidden="true" />
        {{ loggedInUserClaims.clazz }} 班已簽到
      </span>
    </header>

    <Transition name="swap" mode="out-in">
      <section v-if="activeVotable" key="ballot" class="ballot" :aria-busy="casting">
        <h1 class="ballot__question">{{ activeVotable.question }}</h1>
        <p v-if="!voted" class="muted q-mb-md">點選一個選項，再按下方的「送出」（或再點一次同一個選項）。送出後無法更改。</p>
        <p v-else class="ballot__done" role="status">
          <span class="stamp" aria-hidden="true">已投</span>
          <span>您的一票已送出：<strong>{{ voted }}</strong></span>
        </p>
        <div class="ballot__choices">
          <button
            v-for="choice of activeVotable.choices"
            :key="choice"
            type="button"
            class="choice"
            :class="{ 'choice--selected': selectedChoice === choice, 'choice--voted': voted === choice }"
            :aria-pressed="selectedChoice === choice || voted === choice"
            :disabled="!!voted || casting"
            @click="select(choice)"
          >
            <q-icon
              class="choice__mark"
              aria-hidden="true"
              :name="voted === choice ? 'check_circle' : selectedChoice === choice ? 'radio_button_checked' : 'radio_button_unchecked'"
            />
            <span class="choice__label">{{ choice }}</span>
          </button>
        </div>
      </section>

      <section v-else-if="activeProposal" key="proposal">
        <h1 class="section-title q-mb-sm">正在審理議案</h1>
        <ProposalDisplay :proposal="activeProposal" />
      </section>

      <section v-else key="waiting" class="waiting surface">
        <img src="/icon.png" alt="" width="88" height="88" />
        <h1 class="waiting__greeting">
          {{ loggedInUserClaims.clazz }} {{ translateRole(loggedInUserClaims.role) }}
          {{ cleanseName(loggedInUser?.displayName) }} 您好
        </h1>
        <p class="status status--gold"><span class="status__dot" aria-hidden="true"></span>請等待會議主席開始審理議案</p>
      </section>
    </Transition>

    <q-space />

    <div v-if="activeVotable && !voted" class="action-bar">
      <q-btn
        unelevated
        class="btn-large"
        color="primary"
        :disable="!selectedChoice"
        :loading="casting"
        :label="selectedChoice ? `送出：${selectedChoice}` : '請先選擇一個選項'"
        @click="selectedChoice && select(selectedChoice)"
      />
    </div>
    <div v-else-if="!activeVotable" class="action-bar">
      <template v-if="activeProposal">
        <q-btn
          v-if="speakPosition === 0"
          unelevated
          class="btn-large"
          color="primary"
          icon="front_hand"
          label="請求發言"
          @click="requestToSpeak()"
        />
        <template v-else>
          <p class="q-ma-none text-center" role="status">已請求發言，目前排在第 {{ speakPosition }} 位</p>
          <q-btn outline class="btn-large" color="negative" icon="do_not_touch" label="撤回發言請求" @click="withdrawSpeakRequest()" />
        </template>
      </template>
      <q-btn unelevated class="btn-large btn-tonal" icon="list_alt" label="檢視本次會議議案" @click="viewOtherProposals()" />
    </div>
  </q-page>
  <q-page v-else class="flex flex-center column q-gutter-md">
    <q-spinner size="32px" />
    <p class="muted">正在載入會議</p>
    <q-btn flat no-caps to="/punch_in" label="前往簽到頁面" />
  </q-page>

  <q-dialog v-model="viewingOtherProposals" persistent :maximized="$q.screen.lt.sm">
    <q-card class="dialog-wide proposals-dialog">
      <q-card-section class="dialog-head items-center proposals-dialog__head">
        <h2 class="dialog-title">{{ meeting?.name }} 議案</h2>
        <q-btn flat round icon="close" aria-label="關閉" @click="viewingOtherProposals = false" />
      </q-card-section>
      <q-card-section class="stack">
        <ProposalDisplay v-for="p of proposals" :key="p.id" ref="propRefs" :proposal="p" :active="p.id === meeting?.activeProposal" />
        <EmptyState v-if="!proposals.length" icon="description" title="這場會議還沒有議案" />
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { loggedInUser, loggedInUserClaims, translateRole } from 'src/lib/auth';
import { guardListener, isRulesDenial, reportListenerError } from 'src/lib/errors/firestore-errors';
import { rawProposalCollection, rawVotableCollection } from 'src/lib/models/agenda';
import { getMeeting } from 'src/lib/models/meeting';
import { notifyError, notifySpeakRequests, notifySuccess } from 'src/lib/notify';
import { cleanseName } from 'src/lib/text';
import type { AgendaProposal, AgendaProposalId, Votable } from 'src/lib/models/agenda';
import { arrayRemove, arrayUnion, doc, getDocFromServer, getDocs, updateDoc } from 'firebase/firestore';
import { useFunction } from 'boot/vuefire';
import { Loading } from 'quasar';
import ProposalDisplay from 'components/ProposalDisplay.vue';
import EmptyState from 'components/EmptyState.vue';
import { useDocument } from 'vuefire';

const id = useRoute().params.id as string;
// `/attendee/<id>` is the QR code students scan on the way into the room, so a
// cold, signed-out load is the normal case here rather than an edge one. Waiting
// for auth keeps the listener shut until the rules can say yes; opening it early
// only bought a `permission-denied` that Firestore never retries.
const meeting = getMeeting(() => (loggedInUser.value ? id : null));
const activeProposalId = ref(null as string | null);
const activeProposalQ = computed(() => (activeProposalId.value == null ? null : doc(rawProposalCollection(id), activeProposalId.value)));
const activeProposal = guardListener(useDocument(activeProposalQ, { reset: true }), 'AttendeePage activeProposal');
const activeVotableId = ref(null as string | null);
// The votable is read once per vote, not listened to. Every vote rewrites it, so a live listener
// delivered each of them to every attendee (about class-count squared reads per vote) for a page that
// only needs the question, the choices and this class's own vote. The proposal listener above still
// says when voting starts and ends, and `voteRemoved` on it says when the host took this class's vote back.
const activeVotable = shallowRef<Votable | null>(null);
const voted = ref<string | null>(null);
const selectedChoice = ref(null as string | null);
const casting = ref(false);
const router = useRouter();
const viewingOtherProposals = ref(false);
const lastViewingOtherProposals = ref(false);
const proposals = ref([] as AgendaProposalId[]);
const propRefs = ref();

/** This class's place in the speaking queue, counted from 1; 0 while it has not asked. */
const speakPosition = computed(() => (activeProposal.value?.speakRequests.indexOf(loggedInUserClaims.clazz) ?? -1) + 1);

function choiceOf(votable: Votable | null): string | null {
  for (const [choice, voters] of Object.entries(votable?.results ?? {})) {
    if (voters.includes(loggedInUserClaims.clazz)) {
      return choice;
    }
  }
  return null;
}

const VOTABLE_LOAD_ATTEMPTS = 3;
let votableLoad = 0;

/**
 * @param keepCurrent - leave what is on screen alone while refetching (the vote is being re-read, not replaced)
 */
async function loadVotable({ keepCurrent = false } = {}) {
  const load = ++votableLoad;
  const votableId = activeVotableId.value;
  const proposalId = activeProposalId.value;
  if (!keepCurrent || !votableId || !proposalId) {
    activeVotable.value = null;
    voted.value = null;
    // A choice picked on the last vote must not be one tap away from being sent on this one.
    selectedChoice.value = null;
  }
  if (!votableId || !proposalId) return;
  const votableRef = doc(rawVotableCollection(id, proposalId), votableId);
  // A listener used to ride out a dropped connection by itself; a single read does not, so retry briefly.
  for (let attempt = 1; ; attempt++) {
    try {
      const votable = (await getDocFromServer(votableRef)).data() ?? null;
      if (load !== votableLoad) return;
      activeVotable.value = votable;
      voted.value = choiceOf(votable);
      return;
    } catch (e) {
      if (load !== votableLoad) return;
      if (attempt >= VOTABLE_LOAD_ATTEMPTS || isRulesDenial(e)) {
        reportListenerError(e, 'AttendeePage activeVotable');
        notifyError('無法載入投票內容，請重新整理頁面', e, { report: false });
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
      if (load !== votableLoad) return;
    }
  }
}

watch(activeVotableId, () => {
  void loadVotable();
});

// The host takes a class's vote back by stamping `voteRemoved` on the proposal (MeetingVote.vue). Only
// the class it names reloads, and only if it believes it has voted, so one removal costs one read.
let removalBaseline: { proposalId: string; at: number | null } | null = null;

function reloadVoteIfRemoved(prop: AgendaProposalId) {
  const at = prop.voteRemoved?.at ?? null;
  if (removalBaseline?.proposalId !== prop.id) {
    removalBaseline = { proposalId: prop.id, at };
    return;
  }
  if (at === removalBaseline.at) return;
  removalBaseline.at = at;
  if (prop.voteRemoved?.clazz === loggedInUserClaims.clazz && voted.value) {
    void loadVotable({ keepCurrent: true });
  }
}
onMounted(() => {
  if (!id || id.length == 0) {
    void router.push('/punch_in');
    return;
  }
});
watch(
  meeting,
  (meeting) => {
    if (!meeting) {
      void router.push('/punch_in');
      return;
    }
    if (!meeting.participants.includes(loggedInUserClaims.clazz)) void router.push('/punch_in');
    if (meeting.activeProposal) {
      activeProposalId.value = meeting.activeProposal;
    } else {
      activeProposalId.value = null;
    }
  },
  { deep: true },
);
watch(
  activeProposal,
  (prop, prevProp) => {
    if (prop) {
      // Speak request notification
      notifySpeakRequests(prop as AgendaProposal, prevProp as AgendaProposal);
      // Close dialogs when voting starts
      if (prop.activeVotable && !activeVotableId.value) {
        if (viewingOtherProposals.value) {
          viewingOtherProposals.value = false;
          lastViewingOtherProposals.value = true;
        }
        if (propRefs.value) {
          for (const propRef of propRefs.value) {
            propRef.closeDialog();
          }
        }
      }
      // Reopen dialogs when voting ends
      if (!prop.activeVotable && activeVotableId.value) {
        if (lastViewingOtherProposals.value) {
          viewingOtherProposals.value = true;
          lastViewingOtherProposals.value = false;
        }
        if (propRefs.value) {
          for (const propRef of propRefs.value) {
            propRef.reopenDialog();
          }
        }
      }
      activeVotableId.value = prop.activeVotable;
      reloadVoteIfRemoved(prop as AgendaProposalId);
      proposals.value = proposals.value.map((p) => {
        if (p.id == prop.id) {
          return prop;
        } else {
          return p;
        }
      }) as AgendaProposalId[];
    } else {
      activeVotableId.value = null;
      removalBaseline = null;
    }
  },
  { deep: true },
);

const castVote = useFunction('castVote');
const voteRejections = ['functions/failed-precondition', 'functions/permission-denied', 'functions/already-exists', 'functions/invalid-argument'];

/** The first press picks a choice; pressing it again, or the send button, casts the vote. */
async function select(choice: string) {
  if (casting.value || voted.value) return;
  if (selectedChoice.value !== choice) {
    selectedChoice.value = choice;
    return;
  }
  const votableId = activeVotableId.value;
  casting.value = true;
  try {
    await castVote({ meetingId: id, proposalId: activeProposalId.value, votableId, choice });
    // The next vote may already be on screen if the host moved on while this was in flight.
    if (activeVotableId.value === votableId) voted.value = choice;
  } catch (e) {
    const error = e as { code?: string; message?: string };
    const expected = voteRejections.includes(error.code ?? '');
    notifyError(expected && error.message ? `投票失敗：${error.message}` : '投票失敗', e, { report: !expected });
  } finally {
    casting.value = false;
  }
  selectedChoice.value = null;
}

async function requestToSpeak() {
  try {
    await updateDoc(doc(rawProposalCollection(id), activeProposalId.value!), {
      speakRequests: arrayUnion(loggedInUserClaims.clazz),
    });
    notifySuccess('請求發言成功');
  } catch (e) {
    notifyError('請求發言失敗', e);
  }
}

async function withdrawSpeakRequest() {
  try {
    await updateDoc(doc(rawProposalCollection(id), activeProposalId.value!), {
      speakRequests: arrayRemove(loggedInUserClaims.clazz),
    });
    notifySuccess('撤回發言請求成功');
  } catch (e) {
    notifyError('撤回發言請求失敗', e);
  }
}

// Opening the list used to re-read every proposal on every click, for every attendee. The list is kept
// for a few minutes instead; the active proposal inside it stays current through the `activeProposal`
// watcher above, which is the only one that changes during a meeting.
const PROPOSAL_LIST_TTL_MS = 3 * 60 * 1000;
let proposalsFetchedAt = 0;

async function viewOtherProposals() {
  if (Date.now() - proposalsFetchedAt >= PROPOSAL_LIST_TTL_MS) {
    Loading.show();
    try {
      const snapshot = await getDocs(rawProposalCollection(id));
      // `id` is not on `data()` for a plain collection, and the merge in the `activeProposal` watcher matches on it.
      proposals.value = snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id }) as AgendaProposalId).sort((a, b) => a.order - b.order);
      proposalsFetchedAt = Date.now();
    } catch (e) {
      notifyError('載入議案失敗', e);
      return;
    } finally {
      Loading.hide();
    }
  }
  viewingOtherProposals.value = true;
}
</script>

<style scoped>
.attendee-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 16px;
}

.attendee-head__meeting {
  margin: 0;
  font-weight: 700;
}

.waiting {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 40px 24px;
  text-align: center;
}

.waiting__greeting {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  line-height: 1.6;
}

.waiting .status {
  margin: 0;
  white-space: normal;
}

.ballot__question {
  margin: 0 0 8px;
  font-size: 28px;
  font-weight: 700;
  line-height: 1.45;
}

.ballot__done {
  display: flex;
  align-items: center;
  gap: 14px;
  margin: 0 0 16px;
  font-size: 17px;
}

.stamp {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 58px;
  height: 58px;
  border: 3px solid var(--gold-text);
  border-radius: 50%;
  color: var(--gold-text);
  font-size: 18px;
  font-weight: 700;
  rotate: -10deg;
  animation: stamp 500ms var(--ease);
}

.ballot__choices {
  display: grid;
  gap: 12px;
}

.choice {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  min-height: 72px;
  padding: 14px 18px;
  border: 2px solid var(--separator);
  border-radius: var(--radius-card);
  background: var(--surface);
  color: var(--label);
  font-family: var(--font-ui);
  font-size: 22px;
  font-weight: 700;
  text-align: left;
  cursor: pointer;
  transition:
    transform var(--fast) var(--ease),
    border-color var(--fast) var(--ease),
    background-color var(--fast) var(--ease);
}

.choice:active:not(:disabled) {
  transform: scale(0.98);
}

.choice:disabled {
  cursor: default;
  color: var(--label-2);
}

.choice__mark {
  flex: none;
  font-size: 28px;
  color: var(--label-2);
}

.choice__label {
  overflow-wrap: anywhere;
}

.choice--selected {
  border-color: var(--gold-text);
  background: var(--gold-tint);
}

.choice--selected .choice__mark {
  color: var(--gold-text);
}

.choice--voted,
.choice--voted:disabled {
  border-color: var(--gold);
  background: var(--gold);
  color: var(--on-gold);
}

.choice--voted .choice__mark {
  color: var(--on-gold);
}

.proposals-dialog__head {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--material);
  backdrop-filter: blur(24px) saturate(1.6);
  border-bottom: 1px solid var(--separator);
}

@media (prefers-reduced-motion: reduce) {
  .stamp {
    animation: none;
  }

  .choice {
    transition: none;
  }
}
</style>

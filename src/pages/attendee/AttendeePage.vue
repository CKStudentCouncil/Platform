<template>
  <q-page v-if="meeting" padding>
    <div v-if="!activeProposal" class="text-h6">
      {{ loggedInUserClaims.clazz }} {{ translateRole(loggedInUserClaims.role) }}
      {{ cleanseName(loggedInUser?.displayName) }} 您好：<br />請等待會議主席開始審理議案
    </div>
    <div v-if="activeProposal && !activeVotable">
      <div class="text-h5 q-mb-sm q-mt-sm">正在審理議案</div>
      <q-btn
        v-if="!activeProposal.speakRequests.includes(loggedInUserClaims.clazz)"
        class="q-mb-md text-h6 full-width"
        color="primary"
        icon="chat"
        label="請求發言"
        @click="requestToSpeak()"
      />
      <q-btn
        v-else
        class="q-mb-md text-h6 full-width"
        color="negative"
        icon="speaker_notes_off"
        label="撤回發言請求"
        @click="withdrawSpeakRequest()"
      />
      <ProposalDisplay :proposal="activeProposal" />
    </div>
    <q-btn
      v-if="!activeVotable || !activeVotable"
      class="q-mt-md text-h6 full-width"
      color="secondary"
      icon="visibility"
      label="檢視本次會議議案"
      @click="viewOtherProposals()"
    />
    <div v-if="activeVotable">
      <div class="text-h6 q-mb-sm">請<b class="text-h5">點兩下</b>以送出投票，送出後無法更改</div>
      <q-card>
        <q-card-section>
          <div class="text-h4">{{ activeVotable.question }}</div>
        </q-card-section>
        <q-separator />
        <q-card-section class="row">
          <q-btn
            v-for="choice of activeVotable.choices"
            :key="choice"
            :class="'row full-width q-mr-md text-h4 q-mb-xl' + (selectedChoice == choice ? ' bg-amber' : '') + (voted == choice ? ' bg-green' : '')"
            :disable="!!voted"
            :label="choice"
            @click="select(choice)"
          >
          </q-btn>
        </q-card-section>
      </q-card>
    </div>
  </q-page>
  <q-dialog v-model="viewingOtherProposals" persistent>
    <q-card :style="$q.screen.lt.sm ? 'min-width: 100vw' : 'min-width: 60vw'">
      <q-card-section class="q-pa-none" style="width: 100%">
        <q-toolbar>
          <q-toolbar-title>
            <span class="q-pl-sm text-h6">{{ meeting?.name }} 議案</span>
          </q-toolbar-title>
          <q-btn align="right" color="negative" flat icon="close" @click="viewingOtherProposals = false" />
        </q-toolbar>
      </q-card-section>
      <q-separator />
      <q-card-section class="q-gutter-sm">
        <ProposalDisplay v-for="p of proposals" :key="p.id" ref="propRefs" :proposal="p" />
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
import { Loading, QBtn } from 'quasar';
import ProposalDisplay from 'components/ProposalDisplay.vue';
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
const router = useRouter();
const viewingOtherProposals = ref(false);
const lastViewingOtherProposals = ref(false);
const proposals = ref([] as AgendaProposalId[]);
const propRefs = ref();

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

async function select(choice: string) {
  if (selectedChoice.value == choice) {
    try {
      await castVote({ meetingId: id, proposalId: activeProposalId.value, votableId: activeVotableId.value, choice });
      voted.value = choice;
    } catch (e) {
      const error = e as { code?: string; message?: string };
      const expected = voteRejections.includes(error.code ?? '');
      notifyError(expected && error.message ? `投票失敗：${error.message}` : '投票失敗', e, { report: !expected });
    }
    selectedChoice.value = null;
  } else {
    selectedChoice.value = choice;
  }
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

<style scoped></style>

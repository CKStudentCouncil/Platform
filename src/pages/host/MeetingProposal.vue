<template>
  <q-page>
    <HostTabs v-if="bar" agenda :meeting-id="selectedMeeting?.id" :proposal-id="selectedProposal?.id" :votable-id="activeVotableId" />
    <div v-if="selectedProposal" class="page page--wide split" :class="{ 'board--presentation': !bar }">
      <div class="stack">
        <section class="surface q-pa-lg">
          <div class="section-head">
            <h2 class="section-title">發言清單</h2>
            <span class="status">{{ selectedProposal.speakRequests.length }} 班等待中</span>
          </div>
          <TransitionGroup name="list" tag="ol" class="queue">
            <li v-for="(speaker, index) of selectedProposal.speakRequests" :key="speaker" class="queue__item">
              <span class="queue__number" aria-hidden="true">{{ Number(index) + 1 }}</span>
              <span class="queue__name">{{ speaker }} 班代</span>
              <q-btn
                v-if="bar"
                unelevated
                class="btn-tonal"
                icon="check"
                label="發言完畢"
                :aria-label="`${speaker} 班發言完畢`"
                @click="removeSpeakRequest(speaker)"
              />
            </li>
          </TransitionGroup>
          <p v-if="!selectedProposal.speakRequests.length" class="muted q-ma-none">目前沒有人請求發言。</p>
        </section>
        <ProposalDisplay :proposal="selectedProposal" :endable="bar" @end="endProposal" />
      </div>

      <div class="stack">
        <div class="section-head q-mb-none">
          <h2 class="section-title">投票案件</h2>
          <q-btn v-if="bar" unelevated class="btn-tonal" icon="settings" label="管理投票案件" @click="managingVotables = true" />
        </div>
        <section v-for="votable of sortedVotables" :key="votable!.order" class="surface votable">
          <span v-if="selectedProposal.activeVotable === (votable as any).id" class="status status--gold">
            <span class="status__dot" aria-hidden="true"></span>投票中
          </span>
          <span v-else-if="activeVotableId === (votable as any).id" class="status">上次表決</span>
          <h3 class="doc-title">{{ votable!.question }}</h3>
          <p class="muted q-ma-none">{{ votable!.type.translation }}。選項：{{ votable!.choices.join('、') }}</p>
          <div v-if="bar">
            <q-btn unelevated color="primary" icon="how_to_vote" label="開始投票" @click="selectVotable(votable)" />
          </div>
        </section>
        <EmptyState v-if="!sortedVotables.length" class="surface" icon="how_to_vote" title="還沒有投票案件" hint="需要表決時，從「管理投票案件」新增。" />
      </div>
    </div>
  </q-page>
  <q-dialog v-model="managingVotables" :maximized="$q.screen.lt.sm">
    <q-card class="dialog-wide">
      <q-card-section class="row justify-end q-pb-none">
        <q-btn v-close-popup flat round icon="close" aria-label="關閉" />
      </q-card-section>
      <q-card-section class="q-pt-none">
        <ManageVotablesPage :meeting-id="meetingId" :proposal-id="proposalId" embed />
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script lang="ts" setup>
import HostTabs from 'components/HostTabs.vue';
import EmptyState from 'components/EmptyState.vue';
import { arrayRemove, doc, updateDoc } from 'firebase/firestore';
import { getProposal, rawProposalCollection, votableCollection } from 'src/lib/models/agenda';
import { getMeeting, rawMeetingCollection } from 'src/lib/models/meeting';
import { notifyError, notifySpeakRequests } from 'src/lib/notify';
import type { AgendaProposal } from 'src/lib/models/agenda';
import { useRoute, useRouter } from 'vue-router';
import { computed, ref, watch } from 'vue';
import ProposalDisplay from 'components/ProposalDisplay.vue';
import ManageVotablesPage from 'pages/mgmt/ManageVotablesPage.vue';

const route = useRoute();
const props = defineProps({
  bar: {
    type: Boolean,
    default: true,
  },
  meetingId: {
    type: String,
    default: '',
  },
  proposalId: {
    type: String,
    default: '',
  }
});
// The route only carries these on /meeting_host/:id/agenda/:proposalId. The projector page
// (/meeting_host/passive) renders this component with props instead, so read the resolved
// values below rather than `route.params` anywhere else in this file.
const meetingId = route.params.id as string ?? props.meetingId;
const proposalId = route.params.proposalId as string ?? props.proposalId;
const selectedMeeting = getMeeting(meetingId);
const selectedProposal = getProposal(meetingId, proposalId);
const activeVotableId = ref(null as string | null);
watch(
  selectedProposal,
  (selectedProposal, prevProp) => {
    notifySpeakRequests(selectedProposal as AgendaProposal, prevProp as AgendaProposal);
    if (selectedProposal && selectedProposal.activeVotable) {
      activeVotableId.value = selectedProposal.activeVotable;
    }
  },
  { deep: true },
);
const votables = votableCollection(meetingId, proposalId);
// A sorted copy: sorting `votables` itself in the template rewrote the listener's array on every render.
const sortedVotables = computed(() => [...votables.value].sort((a, b) => a!.order - b!.order));
const router = useRouter();
const managingVotables = ref(false);

async function selectVotable(votable: any) {
  try {
    await updateDoc(doc(rawProposalCollection(meetingId), proposalId), {
      activeVotable: votable.id,
    });
    await router.push(`/meeting_host/${meetingId}/agenda/${proposalId}/vote/${votable.id}`);
  } catch (e) {
    notifyError('開始審理失敗', e);
  }
}

async function endProposal() {
  try {
    await updateDoc(doc(rawMeetingCollection(), meetingId), {
      activeProposal: null,
    });
    await router.push(`/meeting_host/${meetingId}/agenda`);
  } catch (e) {
    notifyError('結束議案失敗', e);
  }
}

async function removeSpeakRequest(speaker: string) {
  try {
    await updateDoc(doc(rawProposalCollection(meetingId), proposalId), {
      speakRequests: arrayRemove(speaker),
    });
  } catch (e) {
    notifyError('移除發言請求失敗', e);
  }
}
</script>

<style scoped>
.queue {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.queue__item {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  padding: 8px 10px;
  border-radius: var(--radius-control);
  background: var(--fill);
}

/* The first in line is the one to call on. */
.queue__item:first-child {
  background: var(--gold-tint);
}

.queue__number {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--surface);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.queue__name {
  flex: 1;
  font-size: 18px;
  font-weight: 700;
}

.votable {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  padding: 20px;
}

.board--presentation .queue__name {
  font-size: clamp(24px, 2.4vw, 44px);
}

.board--presentation :deep(.doc-title) {
  font-size: clamp(24px, 2vw, 36px);
}

.board--presentation :deep(.doc-body) {
  font-size: clamp(18px, 1.4vw, 24px);
}
</style>

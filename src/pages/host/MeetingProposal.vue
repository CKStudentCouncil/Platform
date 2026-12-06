<template>
  <q-page>
    <HostTabs v-if="bar" agenda :meeting-id="selectedMeeting?.id" :proposal-id="selectedProposal?.id" :votable-id="activeVotableId" />
    <div v-if="selectedProposal" class="row q-pa-md q-gutter-xl">
      <div class="col-5">
        <q-card class="q-mb-md">
          <q-card-section>
            <div class="text-h6">發言清單</div>
          </q-card-section>
          <q-separator />
          <q-card-section>
            <q-list bordered>
              <q-item v-for="speaker of selectedProposal.speakRequests" :key="speaker">
                <q-item-section>{{ speaker }}</q-item-section>
                <q-item-section side>
                  <q-btn color="positive" flat icon="check" @click="removeSpeakRequest(speaker)" />
                </q-item-section>
              </q-item>
            </q-list>
          </q-card-section>
        </q-card>
        <ProposalDisplay :proposal="selectedProposal" endable @end="endProposal" />
      </div>
      <div class="col-5">
        <q-btn color="primary" icon="settings" label="管理投票案件" @click="managingVotables = true" />
        <q-card
          v-for="votable of sortedVotables"
          :key="votable!.order"
          :class="activeVotableId == (votable as any).id ? 'bg-green-1 q-mt-sm' : 'q-mt-sm'"
        >
          <q-card-section>
            <div class="text-h6">{{ votable!.question }}</div>
          </q-card-section>
          <q-separator />
          <q-card-section>
            <div>選項：{{ votable!.choices.join('、') }}</div>
          </q-card-section>
          <q-separator />
          <q-card-actions>
            <q-btn color="primary" flat label="開始投票" @click="selectVotable(votable)" />
          </q-card-actions>
        </q-card>
      </div>
    </div>
  </q-page>
  <q-dialog v-model="managingVotables">
    <q-card>
      <q-card-section>
        <q-toolbar>
          <q-space />
          <q-btn v-close-popup dense flat icon="close" round />
        </q-toolbar>
        <ManageVotablesPage :meeting-id="meetingId" :proposal-id="proposalId" embed />
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script lang="ts" setup>
import HostTabs from 'components/HostTabs.vue';
import { arrayRemove, doc, updateDoc } from 'firebase/firestore';
import { getProposal, rawProposalCollection, votableCollection } from 'src/lib/models/agenda';
import { getMeeting, rawMeetingCollection } from 'src/lib/models/meeting';
import { notifyError, notifySpeakRequests } from 'src/lib/notify';
import type { AgendaProposal } from 'src/lib/models/agenda';
import { useRoute, useRouter } from 'vue-router';
import { QBtn, QItemSection } from 'quasar';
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

<style scoped></style>

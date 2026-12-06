<template>
  <HostTabs v-if="bar" agenda :meeting-id="selectedMeeting?.id" :proposal-id="selectedProposal?.id" :votable-id="selectedVotable ? votableId : null" />
  <q-page v-if="selectedVotable" padding>
    <div class="text-h3 q-pb-md">投票：{{ selectedVotable.question }}</div>
    <q-btn class="q-mb-md" color="negative" flat icon="stop" label="結束投票" @click="endVote()" />
    <div class="row q-gutter-xl">
      <q-card v-for="choice of selectedVotable.choices" :key="choice" class="col">
        <q-card-section>
          <div class="text-h4">{{ choice }}</div>
        </q-card-section>
        <q-separator />
        <q-card-section>
          <div style="display: table-row">
            <div class="text-h3" style="display: table-cell">
              {{ selectedVotable.results[choice] == undefined ? 0 : (selectedVotable.results[choice] as string[]).length }}
            </div>
            <span style="vertical-align: bottom; display: table-cell">/ {{ threshold }} 票</span>
          </div>
          <q-btn
            v-if="(selectedVotable.results[choice] == undefined ? 0 : (selectedVotable.results[choice] as string[]).length) >= threshold"
            :label="'已過' + thresholdLabel"
            color="positive"
            flat
            icon="check"
          />
          <q-btn v-else :label="'未過' + thresholdLabel" color="negative" flat icon="close" />
        </q-card-section>
        <q-separator />
        <q-card-section>
          <transition v-for="voter of selectedVotable.results[choice] as string[]" :key="voter" appear enter-active-class="animated heartBeat">
            <q-chip removable @remove="removeVoter(choice, voter)">{{ voter }} 班代</q-chip>
          </transition>
        </q-card-section>
      </q-card>
    </div>
  </q-page>
</template>

<script lang="ts" setup>
import HostTabs from 'components/HostTabs.vue';
import { useRoute, useRouter } from 'vue-router';
import { arrayRemove, deleteField, doc, FieldPath, updateDoc, writeBatch } from 'firebase/firestore';
import { useFirestore } from 'vuefire';
import { getProposal, getVotable, rawProposalCollection, rawVotableCollection } from 'src/lib/models/agenda';
import { getMeeting } from 'src/lib/models/meeting';
import { notifyError } from 'src/lib/notify';
import { voteThreshold, voteThresholdLabel } from 'src/lib/voting';
import { computed } from 'vue';

const db = useFirestore();
const route = useRoute();
const router = useRouter();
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
  },
  votableId: {
    type: String,
    default: '',
  }
});
const meetingId = props.meetingId || (route.params.id as string);
const proposalId = props.proposalId || (route.params.proposalId as string);
const votableId = props.votableId || (route.params.votableId as string);
const selectedMeeting = getMeeting(meetingId);
const selectedProposal = getProposal(meetingId, proposalId);
const selectedVotable = getVotable(meetingId, proposalId, votableId);
const threshold = computed(() =>
  selectedVotable.value ? voteThreshold(selectedVotable.value.type, selectedMeeting.value?.participants.length ?? 0, selectedVotable.value.results) : 0,
);
const thresholdLabel = computed(() => (selectedVotable.value ? voteThresholdLabel(selectedVotable.value.type) : ''));

async function removeVoter(choice: string, voter: string) {
  // `FieldPath` segments, not a dotted string: a choice is free text, and one containing a `.` or `/`
  // would otherwise address a different field (or none) than the one `AttendeePage` wrote the vote to.
  // Keep `voters` (class -> choice, read by `firestore.rules`) in step with `results`, so that a class
  // whose vote was removed may vote again.
  const results: Record<string, string[]> = selectedVotable.value?.results ?? {};
  const votedElsewhere = Object.entries(results).some(([c, classes]) => c != choice && classes.includes(voter));
  // Attendees read the votable once instead of listening to it (every vote used to be delivered to
  // every attendee). The proposal document is still live for them, so stamp the removal there in the
  // same batch: the affected class sees it and reloads its vote, and nobody else has to do anything.
  try {
    const batch = writeBatch(db);
    batch.update(
      doc(rawVotableCollection(meetingId, proposalId), votableId),
      new FieldPath('results', choice),
      arrayRemove(voter),
      ...(votedElsewhere ? [] : [new FieldPath('voters', voter), deleteField()]),
    );
    batch.update(doc(rawProposalCollection(meetingId), proposalId), { voteRemoved: { clazz: voter, at: Date.now() } });
    await batch.commit();
  } catch (e) {
    notifyError('移除投票失敗', e);
  }
}

async function endVote() {
  try {
    await updateDoc(doc(rawProposalCollection(meetingId), proposalId), {
      activeVotable: null,
    });
    await router.push(`/meeting_host/${meetingId}/agenda/${proposalId}`);
  } catch (e) {
    notifyError('結束投票失敗', e);
  }
}
</script>

<style scoped></style>

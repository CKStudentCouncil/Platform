<template>
  <q-tabs align="left" v-if="bar">
    <q-route-tab :to="`/meeting_host`" label="開會" />
    <q-route-tab :to="`/meeting_host/passive`" label="開會投影" />
    <q-route-tab v-if="selectedMeeting" :to="`/meeting_host/${(selectedMeeting! as any).id}`" label="開放簽到" />
    <q-route-tab v-if="selectedMeeting" :to="`/meeting_host/${(selectedMeeting! as any).id}/agenda`" label="審理議案" />
  </q-tabs>
  <q-tabs align="left" v-if="bar">
    <q-route-tab v-if="selectedMeeting" :to="`/meeting_host/${(selectedMeeting! as any).id}/agenda`" label="議程" />
    <q-route-tab
      v-if="selectedMeeting && selectedProposal"
      :to="`/meeting_host/${(selectedMeeting! as any).id}/agenda/${selectedProposal.id}`"
      label="議案"
    />
    <q-route-tab
      v-if="selectedMeeting && selectedProposal && selectedVotable"
      :to="`/meeting_host/${(selectedMeeting! as any).id}/agenda/${selectedProposal.id}/vote/${(selectedVotable as any).id}`"
      label="投票"
    />
  </q-tabs>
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
import { useRoute, useRouter } from 'vue-router';
import { arrayRemove, deleteField, doc, FieldPath, updateDoc, writeBatch } from 'firebase/firestore';
import { useFirestore } from 'vuefire';
import { getMeeting, getProposal, getVotable, rawProposalCollection, rawVotableCollection, VotableType } from 'src/ts/models.ts';
import { computed } from 'vue';
import { notifyError } from 'src/ts/utils.ts';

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
const threshold = computed(() => {
  if (selectedVotable.value) {
    switch (selectedVotable.value.type.firebase) {
      case VotableType.Absolute.firebase:
        return Math.ceil(selectedMeeting.value!.participants.length / 2);
      case VotableType.AbsoluteTwoThirds.firebase:
        return Math.ceil((selectedMeeting.value!.participants.length / 3) * 2);
      case VotableType.Relative.firebase: {
        let n = 0;
        for (const i of Object.values(selectedVotable.value.results)) {
          n += i.length;
        }
        return Math.ceil(n / 2);
      }
    }
  }
  return 0;
});
const thresholdLabel = computed(() => {
  if (selectedVotable.value) {
    switch (selectedVotable.value.type.firebase) {
      case VotableType.Absolute.firebase:
        return '出席半數';
      case VotableType.AbsoluteTwoThirds.firebase:
        return '出席三分之二';
      case VotableType.Relative.firebase:
        return '相對多數';
    }
  }
  return '';
});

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
  const batch = writeBatch(db);
  batch.update(
    doc(rawVotableCollection(meetingId, proposalId), votableId),
    new FieldPath('results', choice),
    arrayRemove(voter),
    ...(votedElsewhere ? [] : [new FieldPath('voters', voter), deleteField()]),
  );
  batch.update(doc(rawProposalCollection(meetingId), proposalId), { voteRemoved: { clazz: voter, at: Date.now() } });
  await batch.commit();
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

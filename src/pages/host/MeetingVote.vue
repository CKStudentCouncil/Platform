<template>
  <HostTabs v-if="bar" agenda :meeting-id="selectedMeeting?.id" :proposal-id="selectedProposal?.id" :votable-id="selectedVotable ? votableId : null" />
  <q-page v-if="selectedVotable" class="page page--wide" :class="{ 'vote--presentation': !bar }">
    <header class="vote-head">
      <div class="vote-head__text">
        <h1 class="vote-head__question">{{ selectedVotable.question }}</h1>
        <p class="muted vote-head__rule">
          {{ selectedVotable.type.translation }}，{{ threshold }} 票通過。出席 {{ present }} 班，已投 {{ cast }} 班。
        </p>
      </div>
      <q-btn v-if="bar" color="negative" outline icon="stop" label="結束投票" @click="endVote()" />
    </header>

    <div class="tallies">
      <section v-for="tally of tallies" :key="tally.choice" class="surface tally" :class="{ 'tally--passed': tally.passed }">
        <h2 class="tally__choice">{{ tally.choice }}</h2>
        <p class="tally__count">
          <span :key="tally.voters.length" class="tally__number">{{ tally.voters.length }}</span>
          <span class="muted">/ {{ threshold }} 票</span>
        </p>
        <div class="tally__track" aria-hidden="true">
          <div class="tally__fill" :style="{ transform: `scaleX(${tally.progress})` }"></div>
        </div>
        <p class="status tally__state" :class="{ 'status--positive': tally.passed }" role="status">
          <q-icon :name="tally.passed ? 'check_circle' : 'remove_circle_outline'" aria-hidden="true" />
          {{ tally.passed ? '已過' : '未過' }}{{ thresholdLabel }}
        </p>
        <ClassRegister
          v-if="tally.voters.length"
          :rows="buildRegister([], tally.voters)"
          :removable="bar"
          :large="!bar"
          present-label="已投票"
          @remove="(voter) => removeVoter(tally.choice, voter)"
        />
      </section>
    </div>

    <section v-if="notVoted.length" class="surface q-pa-lg q-mt-md">
      <h2 class="section-title q-mb-md">尚未投票（{{ notVoted.length }} 班）</h2>
      <ClassRegister :rows="buildRegister(notVoted, [])" :large="!bar" present-label="已投票" />
    </section>
  </q-page>
</template>

<script lang="ts" setup>
import HostTabs from 'components/HostTabs.vue';
import ClassRegister from 'components/ClassRegister.vue';
import { useRoute, useRouter } from 'vue-router';
import { arrayRemove, deleteField, doc, FieldPath, updateDoc, writeBatch } from 'firebase/firestore';
import { useFirestore } from 'vuefire';
import { confirmAction } from 'src/lib/confirm';
import { getProposal, getVotable, rawProposalCollection, rawVotableCollection } from 'src/lib/models/agenda';
import { getMeeting } from 'src/lib/models/meeting';
import { notifyError } from 'src/lib/notify';
import { buildRegister } from 'src/lib/register';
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
const present = computed(() => selectedMeeting.value?.participants.length ?? 0);
const threshold = computed(() =>
  selectedVotable.value ? voteThreshold(selectedVotable.value.type, present.value, selectedVotable.value.results) : 0,
);
const thresholdLabel = computed(() => (selectedVotable.value ? voteThresholdLabel(selectedVotable.value.type) : ''));

const tallies = computed(() =>
  (selectedVotable.value?.choices ?? []).map((choice) => {
    const voters = selectedVotable.value?.results?.[choice] ?? [];
    return {
      choice,
      voters,
      // With no votes yet, half of the votes cast is zero; nothing has passed until somebody voted for it.
      passed: voters.length > 0 && voters.length >= threshold.value,
      progress: threshold.value > 0 ? Math.min(voters.length / threshold.value, 1) : 0,
    };
  }),
);
const voted = computed(() => new Set(Object.values(selectedVotable.value?.results ?? {}).flat()));
const cast = computed(() => voted.value.size);
const notVoted = computed(() => (selectedMeeting.value?.participants ?? []).filter((clazz) => !voted.value.has(clazz)));

async function removeVoter(choice: string, voter: string) {
  const confirmed = await confirmAction({
    title: '移除投票',
    message: `要移除 ${voter} 班投給「${choice}」的一票嗎？移除後該班可以重新投票。`,
    confirmLabel: '移除這一票',
    danger: true,
  });
  if (!confirmed) return;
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

<style scoped>
.vote-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px 24px;
  margin-bottom: 20px;
}

.vote-head__text {
  flex: 1 1 320px;
}

.vote-head__question {
  margin: 0;
  font-size: 34px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: 0;
}

.vote-head__rule {
  margin: 6px 0 0;
  font-size: 16px;
}

.tallies {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 16px;
  align-items: start;
}

.tally {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
  transition: box-shadow var(--normal) var(--ease);
}

.tally--passed {
  box-shadow: 0 0 0 2.5px var(--positive-text);
}

.tally__choice {
  margin: 0;
  font-size: 26px;
  font-weight: 700;
  line-height: 1.4;
  letter-spacing: 0;
}

.tally__count {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
  font-size: 18px;
}

.tally__number {
  display: inline-block;
  font-size: 64px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.05;
  animation: tick 360ms var(--ease);
}

.tally__track {
  position: relative;
  height: 10px;
  overflow: hidden;
  border-radius: 5px;
  background: var(--fill-hover);
}

.tally__fill {
  position: absolute;
  inset: 0;
  background: var(--gold);
  transform-origin: left;
  transition: transform 500ms var(--ease);
}

.tally--passed .tally__fill {
  background: var(--positive-text);
}

.tally__state {
  align-self: flex-start;
  margin: 0;
  font-size: 15px;
}

.vote--presentation .vote-head__question {
  font-size: clamp(36px, 4vw, 76px);
}

.vote--presentation .vote-head__rule {
  font-size: clamp(18px, 1.6vw, 28px);
}

.vote--presentation .tally__choice {
  font-size: clamp(28px, 2.6vw, 48px);
}

.vote--presentation .tally__number {
  font-size: clamp(72px, 8vw, 140px);
}

@media (prefers-reduced-motion: reduce) {
  .tally__number {
    animation: none;
  }

  .tally__fill,
  .tally {
    transition: none;
  }
}
</style>

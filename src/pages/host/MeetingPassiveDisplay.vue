<template>
  <HostTabs :meeting-id="activeMeeting?.id" />
  <q-page class="q-gutter-sm">
    <div v-if="activeMeeting">
      <MeetingVote
        v-if="activeVotableId && activeProposalId"
        :bar="false"
        :meeting-id="activeMeeting.id"
        :proposal-id="activeProposalId"
        :votable-id="activeVotableId"
      />
      <MeetingProposal v-else-if="activeProposalId" :bar="false" :meeting-id="activeMeeting.id" :proposal-id="activeProposalId" />
      <MeetingPunchIn v-else :bar="false" :meeting-id="activeMeeting.id" />
    </div>
    <h2 v-else class="row items-center justify-evenly absolute-center">正在等待開會</h2>
  </q-page>
</template>

<script lang="ts" setup>
import HostTabs from 'components/HostTabs.vue';
import { guardListener } from 'src/lib/errors/firestore-errors';
import { rawProposalCollection } from 'src/lib/models/agenda';
import { activeMeetingCollection } from 'src/lib/models/meeting';
import type { MeetingId } from 'src/lib/models/meeting';
import { computed, ref, watch } from 'vue';
import { doc } from 'firebase/firestore';
import { useDocument } from 'vuefire';
import MeetingPunchIn from 'pages/host/MeetingPunchIn.vue';
import MeetingProposal from 'pages/host/MeetingProposal.vue';
import MeetingVote from 'pages/host/MeetingVote.vue';

// Only the running meeting, not every meeting of the reign: this page never shows any other.
const meetings = activeMeetingCollection();

const activeMeeting = ref(null as MeetingId | null | undefined);
const activeProposalId = ref(null as string | null | undefined);
const activeProposalQ = computed(() => {
  if (activeProposalId.value == null) return null;
  return doc(rawProposalCollection(activeMeeting.value!.id), activeProposalId.value);
});
const activeProposal = guardListener(useDocument(activeProposalQ), 'MeetingPassiveDisplay activeProposal');
const activeVotableId = ref(null as string | null | undefined);
watch(
  meetings,
  (meetings) => {
    let found = false;
    meetings.forEach((m) => {
      if (m && m.active) {
        activeMeeting.value = m;
        found = true;
        if (m.activeProposal) {
          activeProposalId.value = m.activeProposal;
        } else {
          activeProposalId.value = undefined;
          activeVotableId.value = undefined;
        }
      }
    });
    if (!found) {
      activeMeeting.value = undefined;
      activeProposalId.value = undefined;
      activeVotableId.value = undefined;
    }
  },
  { deep: true },
);
watch(
  activeProposal,
  (proposals) => {
    if (proposals && proposals.activeVotable) {
      activeVotableId.value = proposals.activeVotable;
    } else {
      activeVotableId.value = undefined;
    }
  },
  { deep: true },
);
</script>

<style scoped></style>

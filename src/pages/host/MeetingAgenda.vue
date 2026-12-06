<template>
  <HostTabs agenda :meeting-id="selectedMeeting?.id" :proposal-id="activeProposalId" />
  <q-page padding>
    <div class="q-gutter-md">
      <q-btn color="primary" icon="settings" label="管理議案" @click="managingProposals = true" />
      <q-card v-for="prop of sortedProposals" :key="prop.order" :class="activeProposalId == prop.id ? 'bg-green-1' : ''">
        <q-card-section>
          <div class="text-h6">{{ prop.title }}</div>
        </q-card-section>
        <q-separator />
        <q-card-section>
          <div class="text-subtitle1">提案人：{{ prop.proposer }}</div>
          <div style="white-space: pre-wrap">{{ prop.content }}</div>
        </q-card-section>
        <q-separator />
        <q-card-actions>
          <q-btn color="positive" flat label="開始審理" @click="selectProposal(prop as AgendaProposalId)" />
        </q-card-actions>
      </q-card>
    </div>
  </q-page>
  <q-dialog v-model="managingProposals">
    <q-card>
      <q-card-section>
        <q-toolbar>
          <q-space />
          <q-btn v-close-popup dense flat icon="close" round />
        </q-toolbar>
        <ManageAgendaPage :meeting-id="route.params.id as string" embed />
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script lang="ts" setup>
import HostTabs from 'components/HostTabs.vue';
import { useDocument, useFirestore } from 'vuefire';
import { useRoute, useRouter } from 'vue-router';
import { doc, updateDoc } from 'firebase/firestore';
import { guardListener } from 'src/lib/errors/firestore-errors';
import { proposalCollection } from 'src/lib/models/agenda';
import { meetingConverter, rawMeetingCollection } from 'src/lib/models/meeting';
import { notifyError } from 'src/lib/notify';
import type { AgendaProposalId } from 'src/lib/models/agenda';
import { computed, ref, watch } from 'vue';
import { QBtn } from 'quasar';
import ManageAgendaPage from 'pages/mgmt/ManageAgendaPage.vue';

const db = useFirestore();
const route = useRoute();
const router = useRouter();
const selectedMeeting = guardListener(
  useDocument(doc(db, 'meetings', route.params.id as string).withConverter(meetingConverter)),
  'MeetingAgenda selectedMeeting',
);
const proposals = proposalCollection(route.params.id as string);
const managingProposals = ref(false);
// A sorted copy: sorting `proposals` itself in the template rewrote the listener's array on every render.
const sortedProposals = computed(() => [...proposals.value].sort((a, b) => a.order - b.order));
const activeProposalId = ref(null as string | null);

watch(
  selectedMeeting,
  (selectedMeeting) => {
    if (selectedMeeting && selectedMeeting.activeProposal) {
      activeProposalId.value = selectedMeeting.activeProposal;
    }
  },
  { deep: true },
);

async function selectProposal(proposal: AgendaProposalId) {
  try {
    await updateDoc(doc(rawMeetingCollection(), route.params.id as string), {
      activeProposal: proposal.id,
    });
    await router.push(`/meeting_host/${route.params.id as string}/agenda/${proposal.id}`);
  } catch (e) {
    notifyError('開始審理失敗', e);
  }
}
</script>

<style scoped></style>

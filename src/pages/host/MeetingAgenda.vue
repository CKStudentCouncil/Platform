<template>
  <HostTabs agenda :meeting-id="selectedMeeting?.id" :proposal-id="activeProposalId" />
  <q-page class="page">
    <PageHeader title="議程" :subtitle="selectedMeeting?.name">
      <q-btn unelevated class="btn-tonal" icon="settings" label="管理議案" @click="managingProposals = true" />
    </PageHeader>

    <ol class="agenda">
      <li
        v-for="(prop, index) of sortedProposals"
        :key="prop.id"
        class="surface agenda__item"
        :class="{ 'agenda__item--active': selectedMeeting?.activeProposal === prop.id }"
      >
        <span class="agenda__number" aria-hidden="true">{{ index + 1 }}</span>
        <div class="agenda__body">
          <span v-if="selectedMeeting?.activeProposal === prop.id" class="status status--gold q-mb-xs">
            <span class="status__dot" aria-hidden="true"></span>審理中
          </span>
          <h2 class="doc-title">{{ prop.title }}</h2>
          <p class="muted agenda__proposer">提案人：{{ prop.proposer }}</p>
          <p v-if="prop.content" class="doc-body clamp-3 q-ma-none">{{ prop.content }}</p>
        </div>
        <q-btn
          unelevated
          color="primary"
          class="agenda__action"
          :label="selectedMeeting?.activeProposal === prop.id ? '繼續審理' : '開始審理'"
          @click="selectProposal(prop as AgendaProposalId)"
        />
      </li>
    </ol>
    <EmptyState v-if="!sortedProposals.length" class="surface" icon="format_list_numbered" title="議程上還沒有議案" hint="從「管理議案」加入本次要審理的議案。" />
  </q-page>
  <q-dialog v-model="managingProposals" :maximized="$q.screen.lt.sm">
    <q-card class="dialog-wide">
      <q-card-section class="row justify-end q-pb-none">
        <q-btn v-close-popup flat round icon="close" aria-label="關閉" />
      </q-card-section>
      <q-card-section class="q-pt-none">
        <ManageAgendaPage :meeting-id="route.params.id as string" embed />
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script lang="ts" setup>
import HostTabs from 'components/HostTabs.vue';
import PageHeader from 'components/PageHeader.vue';
import EmptyState from 'components/EmptyState.vue';
import { useDocument, useFirestore } from 'vuefire';
import { useRoute, useRouter } from 'vue-router';
import { doc, updateDoc } from 'firebase/firestore';
import { guardListener } from 'src/lib/errors/firestore-errors';
import { proposalCollection } from 'src/lib/models/agenda';
import { meetingConverter, rawMeetingCollection } from 'src/lib/models/meeting';
import { notifyError } from 'src/lib/notify';
import type { AgendaProposalId } from 'src/lib/models/agenda';
import { computed, ref, watch } from 'vue';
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

<style scoped>
.agenda {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.agenda__item {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 20px;
}

.agenda__item--active {
  box-shadow: 0 0 0 2px var(--gold-text);
}

/* The order of business is a real sequence, so the items are numbered. */
.agenda__number {
  flex: none;
  min-width: 32px;
  color: var(--gold-text);
  font-size: 28px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}

.agenda__body {
  flex: 1;
  min-width: 0;
}

.agenda__proposer {
  margin: 4px 0 8px;
  font-size: 14px;
}

.agenda__action {
  flex: none;
}

@media (max-width: 599px) {
  .agenda__item {
    flex-wrap: wrap;
  }

  .agenda__body {
    flex-basis: calc(100% - 48px);
  }

  .agenda__action {
    width: 100%;
  }
}
</style>

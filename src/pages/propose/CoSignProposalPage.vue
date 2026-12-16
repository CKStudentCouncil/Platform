<template>
  <q-page>
    <div class="q-ma-md">
      <q-card v-if="proposal" class="q-mt-md">
        <q-card-section>
          <div class="text-h5">{{ proposal.title }}</div>
          <div class="text-subtitle2">類型： {{ translateProposalType(proposal.type) }}</div>
          <div class="text-subtitle2">提案人： {{ proposal.proposer }}</div>
          <div v-if="proposal.basis" class="text-subtitle2">法源依據： {{ proposal.basis }}</div>
        </q-card-section>
        <q-card-section>
          <div class="text-subtitle2 q-mb-sm">提案說明：</div>
          <div class="text-body1">{{ proposal.content }}</div>
        </q-card-section>
        <q-card-section v-if="proposal.attachments && proposal.attachments.length > 0">
          <div class="text-subtitle2 q-mb-sm">附件:</div>
          <AttachmentList :attachments="proposal.attachments" dense @preview="activeUrl = $event" />
        </q-card-section>
        <q-card-section>
          <div class="text-subtitle2 q-mb-sm">現有連署人：</div>
          <q-chip v-for="cosigner in proposal.cosigners || []" :key="cosigner.name" color="primary" text-color="white" icon="person">
            {{ cosigner.classNum }} {{ cosigner.jobTitle }} {{ cosigner.name }}
          </q-chip>
          <div v-if="!proposal.cosigners || proposal.cosigners.length === 0" class="text-grey-6">無連署人</div>
        </q-card-section>
        <q-card-section>
          <q-separator class="q-mb-md" />
          <div class="text-h6 q-mb-md">
            加入連署
            <q-btn
              color="primary"
              :label="alreadyCosigned ? '已連署' : '加入連署'"
              :loading="cosigning"
              :disable="alreadyCosigned"
              @click="addCosigner"
              class="q-ml-md align-right"
            />
          </div>
          <div class="text-body2">連署將使用您的帳號姓名及班級。</div>
        </q-card-section>
      </q-card>
      <div v-else-if="loading" class="text-center q-mt-xl">
        <q-spinner color="primary" size="3em" />
        <div class="q-mt-md">載入中...</div>
      </div>
      <div v-else class="text-center q-mt-xl text-negative">找不到提案或您沒有權限查看此提案。</div>
    </div>
  </q-page>
  <FilePreviewDialog v-model="activeUrl" />
</template>

<script lang="ts" setup>
import AttachmentList from 'components/AttachmentList.vue';
import FilePreviewDialog from 'components/FilePreviewDialog.vue';
import { computed, ref, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { doc, getDoc } from 'firebase/firestore';
import { useFunction } from 'boot/vuefire';
import { proposalContentForSigning } from 'app/shared/proposal-signing';
import { PROPOSAL_TYPES } from 'app/shared/proposal-types';
import { loggedInUser, loggedInUserClaims } from 'src/lib/auth';
import { rawUserProposalCollection, readProposalEndorsements, translateProposalType } from 'src/lib/models/user-proposal';
import { notifyError, notifySuccess } from 'src/lib/notify';
import type { PersonRecord, UserProposalId } from 'src/lib/models/user-proposal';

const route = useRoute();
const proposal = ref<(UserProposalId & { ownerId: string }) | null>(null);
const loading = ref(true);
const cosignProposal = useFunction('cosignProposal');
const activeUrl = ref('');
// The callable can take several seconds on a cold start, and until it answers the button gave no sign that anything was
// happening. People pressed it again, and every press after the first went out as its own request and came back
// `already-exists` (PLATFORM-W, PLATFORM-X). While one request is in flight the button shows a spinner and further
// presses are ignored.
const cosigning = ref(false);
const alreadyCosigned = computed(() => hasCosigned(proposal.value?.cosigners));

function hasCosigned(cosigners: PersonRecord[] | undefined): boolean {
  return !!loggedInUserClaims.clazz && !!cosigners?.some((c) => c.classNum === loggedInUserClaims.clazz);
}

async function loadProposal() {
  const userId = route.params.userId as string;
  const proposalId = route.params.proposalId as string;

  for (const t of PROPOSAL_TYPES) {
    try {
      const collectionRef = rawUserProposalCollection(t, userId);
      const docRef = doc(collectionRef, proposalId);
      const snapshot = await getDoc(docRef);
      const data = snapshot.data();
      if (data) {
        const cosigners = await readProposalEndorsements(docRef, data);
        proposal.value = { ...data, id: snapshot.id, type: t, ownerId: userId, cosigners };
        break;
      }
    } catch (e) {
      console.warn(`Error loading ${t} proposal:`, e);
    }
  }
  loading.value = false;
}

async function addCosigner() {
  if (!loggedInUser.value) {
    notifyError('請先登入');
    return;
  }
  if (!proposal.value || cosigning.value) return;
  const currentProposal = proposal.value;
  if (hasCosigned(currentProposal.cosigners)) {
    notifyError('您已經連署過此提案');
    return;
  }

  cosigning.value = true;
  try {
    const { data } = await cosignProposal({
      type: currentProposal.type,
      ownerId: currentProposal.ownerId,
      proposalId: currentProposal.id,
      displayedContent: proposalContentForSigning(currentProposal),
    });
    currentProposal.cosigners = (data as { cosigners: PersonRecord[] }).cosigners;
    notifySuccess('連署成功');
  } catch (e) {
    if ((e as { code?: unknown } | null)?.code === 'functions/already-exists') {
      // The function found this class among the signers already: an earlier press, another tab, or a classmate who
      // signed first. That is the answer working as designed, not a failure to report. Reload the list so the page
      // shows the signature it is talking about.
      notifyError('您已經連署過此提案', e, { report: false });
      void loadProposal();
    } else {
      notifyError('連署失敗', e);
    }
  } finally {
    cosigning.value = false;
  }
}

onMounted(() => {
  void loadProposal();
});
</script>

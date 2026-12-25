<template>
  <q-page class="page page--narrow">
    <PageHeader title="提案連署" subtitle="讀完提案內容後，再以您的班級加入連署。" />

    <template v-if="proposal">
      <q-card>
        <q-card-section>
          <h2 class="doc-title">{{ proposal.title }}</h2>
          <dl class="doc-meta">
            <div>
              <dt>類型</dt>
              <dd>{{ translateProposalType(proposal.type) }}</dd>
            </div>
            <div>
              <dt>提案人</dt>
              <dd>{{ proposal.proposer }}</dd>
            </div>
            <div v-if="proposal.basis">
              <dt>法源依據</dt>
              <dd>{{ proposal.basis }}</dd>
            </div>
          </dl>
        </q-card-section>
        <q-card-section class="q-pt-none">
          <p class="doc-label">提案說明</p>
          <div class="doc-body">{{ proposal.content }}</div>
        </q-card-section>
        <q-card-section v-if="proposal.attachments && proposal.attachments.length > 0" class="q-pt-none">
          <p class="doc-label">附件</p>
          <AttachmentList :attachments="proposal.attachments" @preview="activeUrl = $event" />
        </q-card-section>
        <q-card-section class="q-pt-none">
          <p class="doc-label">連署人（{{ proposal.cosigners?.length ?? 0 }}）</p>
          <TransitionGroup name="list" tag="div" class="row q-gutter-xs">
            <span v-for="cosigner in proposal.cosigners || []" :key="cosigner.name" class="status status--gold">
              <q-icon name="person" aria-hidden="true" />{{ cosigner.classNum }} {{ cosigner.jobTitle }} {{ cosigner.name }}
            </span>
          </TransitionGroup>
          <div v-if="!proposal.cosigners || proposal.cosigners.length === 0" class="muted">還沒有人連署</div>
        </q-card-section>
      </q-card>

      <div class="action-bar">
        <div v-if="alreadySigned" class="signed" role="status">
          <q-icon name="check_circle" size="28px" class="signed__icon" aria-hidden="true" />
          <span>您的班級已連署此提案</span>
        </div>
        <template v-else>
          <p class="muted q-mb-sm">連署將使用您的帳號姓名及班級。</p>
          <q-btn unelevated color="primary" class="btn-large full-width" icon="draw" label="加入連署" :loading="signing" @click="addCosigner" />
        </template>
      </div>
    </template>

    <div v-else-if="loading" role="status" aria-label="載入中">
      <q-card>
        <q-card-section>
          <q-skeleton type="text" width="60%" height="32px" />
          <q-skeleton type="text" width="40%" />
          <q-skeleton height="120px" class="q-mt-md" />
        </q-card-section>
      </q-card>
    </div>

    <EmptyState v-else-if="!loggedInUser" class="surface" icon="lock" title="登入後才能查看提案" hint="請使用學校帳號登入，再閱讀並連署。">
      <q-btn unelevated color="primary" class="btn-large" label="登入" @click="loginOpen = true" />
    </EmptyState>

    <EmptyState v-else class="surface" icon="search_off" title="找不到這份提案" hint="連結可能有誤、提案已被刪除，或您的帳號沒有查看權限。">
      <q-btn unelevated class="btn-tonal" label="回首頁" to="/" />
    </EmptyState>

    <LoginDialog v-model="loginOpen" />
    <FilePreviewDialog v-model="activeUrl" />
  </q-page>
</template>

<script lang="ts" setup>
import AttachmentList from 'components/AttachmentList.vue';
import FilePreviewDialog from 'components/FilePreviewDialog.vue';
import LoginDialog from 'components/LoginDialog.vue';
import PageHeader from 'components/PageHeader.vue';
import EmptyState from 'components/EmptyState.vue';
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { doc, getDoc } from 'firebase/firestore';
import { useFunction } from 'boot/vuefire';
import { proposalContentForSigning } from 'app/shared/proposal-signing';
import { PROPOSAL_TYPES } from 'app/shared/proposal-types';
import { loggedInUser, loggedInUserClaims } from 'src/lib/auth';
import { confirmAction } from 'src/lib/confirm';
import { rawUserProposalCollection, readProposalEndorsements, translateProposalType } from 'src/lib/models/user-proposal';
import { notifyError, notifySuccess } from 'src/lib/notify';
import type { PersonRecord, UserProposalId } from 'src/lib/models/user-proposal';

const route = useRoute();
const proposal = ref<(UserProposalId & { ownerId: string }) | null>(null);
const loading = ref(true);
const signing = ref(false);
const loginOpen = ref(false);
const cosignProposal = useFunction('cosignProposal');
const activeUrl = ref('');
/** One class, one signature. */
const alreadySigned = computed(
  () => !!loggedInUserClaims.clazz && !!proposal.value?.cosigners?.some((c) => c.classNum === loggedInUserClaims.clazz),
);
// The callable can take several seconds on a cold start, and pressing again sent a second request that came back
// `already-exists` (PLATFORM-W, PLATFORM-X). From the first press until that request is answered, further presses are
// ignored; the button shows a spinner while the request is in flight.
let busy = false;

async function loadProposal() {
  const userId = route.params.userId as string;
  const proposalId = route.params.proposalId as string;
  loading.value = true;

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
    loginOpen.value = true;
    return;
  }
  if (!proposal.value || busy) return;
  const currentProposal = proposal.value;
  if (alreadySigned.value) {
    notifyError('您已經連署過此提案');
    return;
  }
  busy = true;
  const confirmed = await confirmAction({
    title: '加入連署',
    message: `確定要以 ${[loggedInUserClaims.clazz && `${loggedInUserClaims.clazz} 班`, loggedInUserClaims.name].filter(Boolean).join(' ')} 的名義連署「${currentProposal.title}」嗎？送出後無法自行撤回。`,
    confirmLabel: '確定連署',
  });
  if (!confirmed) {
    busy = false;
    return;
  }

  signing.value = true;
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
    signing.value = false;
    busy = false;
  }
}

// Someone who opens the link signed out can sign in here and read it without reloading.
watch(loggedInUser, (user) => {
  if (user && !proposal.value && !loading.value) void loadProposal();
});

onMounted(() => {
  void loadProposal();
});
</script>

<style scoped>
.signed {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 48px;
  font-weight: 700;
  color: var(--positive-text);
}

.signed__icon {
  animation: stamp var(--normal) var(--ease);
}
</style>

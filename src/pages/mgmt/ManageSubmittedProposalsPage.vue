<template>
  <q-page>
    <div class="q-ma-md">
      <q-banner v-if="loadError" class="bg-red-1 text-negative q-mb-md" role="alert">
        {{ loadError }}
        <template v-slot:action>
          <q-btn flat label="重試" :loading="loading" :disable="!canLoadProposals" @click="loadProposals" />
        </template>
      </q-banner>
      <q-table :columns="columns" :filter="search" :rows="filteredProposals" :title="`${getCurrentReign()} 提案管理`" row-key="id" :loading="loading">
        <template v-slot:top-left>
          <div class="text-h6 q-mr-md">{{ getCurrentReign() }} 提案管理</div>
          <q-btn-toggle v-model="activeFilter" :options="filterOptions" />
        </template>
        <template v-slot:top-right>
          <q-input v-model="search" debounce="300" dense placeholder="搜尋">
            <template v-slot:append>
              <q-icon name="search" />
            </template>
          </q-input>
        </template>
        <template v-slot:body-cell-actions="props">
          <q-td :props="props">
            <q-btn class="text-grey-9 q-ml-sm q-mr-sm" round icon="visibility" @click="viewProposalDetails(props.row)">
              <q-tooltip>檢視詳細內容</q-tooltip>
            </q-btn>
            <q-btn :disable="!props.row.submittedAt" class="text-purple-9 q-ml-sm q-mr-sm" round icon="post_add" @click="openAddToMeeting(props.row)">
              <q-tooltip>加入會議</q-tooltip>
            </q-btn>
            <q-btn class="text-blue-9 q-ml-sm q-mr-sm" round icon="link" @click="copyProposalLink(props.row)">
              <q-tooltip>複製提案附件</q-tooltip>
            </q-btn>
            <q-btn class="text-blue-9 q-ml-sm q-mr-sm" round icon="content_copy" @click="copyProposalcontent(props.row)">
              <q-tooltip>複製提案說明</q-tooltip>
            </q-btn>
            <q-btn
              :disable="!props.row.submittedAt"
              class="q-ml-sm q-mr-sm"
              round
              :text-color="props.row.done ? 'warning' : 'positive'"
              :icon="props.row.done ? 'refresh' : 'check'"
              @click="toggleDone(props.row)"
            >
              <q-tooltip>{{ props.row.done ? '標記為未審議' : '標記為審議完成' }}</q-tooltip>
            </q-btn>
            <q-btn
              :disable="!props.row.submittedAt"
              class="q-ml-sm q-mr-sm"
              round
              icon="delete"
              text-color="negative"
              @click="confirmDelete(props.row)"
            >
              <q-tooltip>刪除</q-tooltip>
            </q-btn>
          </q-td>
        </template>
      </q-table>
    </div>

    <q-dialog v-model="showAddToMeetingDialog" persistent>
      <q-card style="min-width: 400px">
        <q-card-section>
          <div class="text-h6">加入會議</div>
          <div class="text-caption text-grey">提案：{{ proposalToAdd?.title }}</div>
        </q-card-section>
        <q-card-section class="q-gutter-sm">
          <q-select
            v-model="selectedMeeting"
            :options="meetingOptions"
            :option-label="(m) => m.name"
            :loading="meetingsLoading"
            label="選擇會議"
            clearable
          />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="取消" v-close-popup />
          <q-btn flat label="加入" color="primary" :disable="!selectedMeeting" @click="submitAddToMeeting" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="showDeleteDialog">
      <q-card>
        <q-card-section>
          <div class="text-h6">確認刪除</div>
        </q-card-section>
        <q-card-section> 確定要刪除提案「{{ proposalToDelete?.title }}」嗎？ </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="取消" v-close-popup />
          <q-btn flat label="刪除" color="negative" @click="deleteProposal" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="showDetailsDialog" persistent maximized>
      <q-card v-if="proposalToView">
        <q-card-section>
          <div class="text-h6">{{ proposalToView.title }}(預覽)</div>
          <div class="text-subtitle2">類型： {{ translateProposalType(proposalToView.type) }}</div>
          <div class="text-subtitle2">提案人： {{ proposalToView.proposer }}</div>
          <div v-if="proposalToView.basis" class="text-subtitle2">法源依據： {{ proposalToView.basis }}</div>
        </q-card-section>
        <q-card-section>
          <div class="text-subtitle2 q-mb-sm">提案說明：</div>
          <div class="text-body1">{{ proposalToView.content }}</div>
        </q-card-section>
        <q-card-section v-if="proposalToView.attachments && proposalToView.attachments.length > 0">
          <div class="text-subtitle2 q-mb-sm">附件：</div>
          <AttachmentList :attachments="proposalToView.attachments" dense @preview="activeUrl = $event" />
        </q-card-section>
        <q-card-section>
          <div class="text-subtitle2 q-mb-sm">連署人：</div>
          <q-chip v-for="cosigner in proposalToView.cosigners || []" :key="cosigner.name" color="primary" text-color="white" icon="person">
            {{ cosigner.classNum + cosigner.jobTitle + cosigner.name }}
          </q-chip>
          <div v-if="!proposalToView.cosigners || proposalToView.cosigners.length === 0" class="text-grey-6">無連署人</div>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="關閉" v-close-popup />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <FilePreviewDialog v-model="activeUrl" />
  </q-page>
</template>

<script lang="ts" setup>
import AttachmentList from 'components/AttachmentList.vue';
import FilePreviewDialog from 'components/FilePreviewDialog.vue';
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import type { QTableColumn } from 'quasar';
import { getDocs, doc, updateDoc, setDoc, getCountFromServer } from 'firebase/firestore';
import { Role } from 'app/shared/models';
import { PROPOSAL_TYPES } from 'app/shared/proposal-types';
import type { ProposalType } from 'app/shared/proposal-types';
import { getCurrentReign } from 'app/shared/utils';
import { getAllUsers, loggedInUser, loggedInUserClaims } from 'src/lib/auth';
import { rawProposalCollection } from 'src/lib/models/agenda';
import { getMeetingsOfCurrentReign } from 'src/lib/models/meeting';
import { deleteProposalWithEndorsements, rawUserProposalCollection, readProposalEndorsements, translateProposalType } from 'src/lib/models/user-proposal';
import { notifyError, notifySuccess } from 'src/lib/notify';
import { generateRandomText } from 'src/lib/text';
import type { MeetingId } from 'src/lib/models/meeting';
import type { PersonRecord, UserProposalId } from 'src/lib/models/user-proposal';
import { Loading } from 'quasar';

type FilterValue = 'all' | 'pending' | 'done';

const activeFilter = ref<FilterValue>('all');
const filterOptions = [
  { label: '未審議', value: 'pending', color: 'warning' },
  { label: '已審議', value: 'done', color: 'positive' },
  { label: '全部', value: 'all', color: 'accent' },
];

// ── State ─────────────────────────────────────────────────────────────────────
const search = ref('');
const loading = ref(false);
const loadError = ref('');
const proposals = ref<(UserProposalId & { userId: string })[]>([]);
const canLoadProposals = computed(() => !!loggedInUser.value && loggedInUserClaims.role >= Number(Role.Secretary));
let loadGeneration = 0;

const filteredProposals = computed(() => {
  switch (activeFilter.value) {
    case 'pending':
      return proposals.value.filter((p) => p.submittedAt && !p.done);
    case 'done':
      return proposals.value.filter((p) => p.submittedAt && p.done);
    default:
      return proposals.value; // 'all' — includes unsubmitted
  }
});

const showDeleteDialog = ref(false);
const proposalToDelete = ref<(UserProposalId & { userId: string }) | null>(null);

const showAddToMeetingDialog = ref(false);
const proposalToAdd = ref<(UserProposalId & { userId: string }) | null>(null);
const selectedMeeting = ref<MeetingId | null>(null);
// The dialog's choices, read when it opens rather than listened to for as long as the page is.
const meetingOptions = ref<MeetingId[]>([]);
const meetingsLoading = ref(false);

const showDetailsDialog = ref(false);
const proposalToView = ref<(UserProposalId & { userId: string }) | null>(null);
const activeUrl = ref('');

function formatPersonRecord(p: PersonRecord | string | undefined): string {
  if (!p) return '—';
  if (typeof p === 'string') return p;
  return `${p.classNum} ${p.jobTitle} ${p.name}`.trim();
}

// ── Table columns ─────────────────────────────────────────────────────────────
const columns: QTableColumn[] = [
  { name: 'title', label: '提案標題', field: 'title', sortable: true, align: 'left' },
  {
    name: 'type',
    label: '類型',
    field: 'type',
    format: (val: string) => translateProposalType(val),
    sortable: true,
    align: 'left',
  },
  { name: 'proposer', label: '提案人', field: 'proposer', sortable: true, align: 'left' },
  {
    name: 'cosigners',
    label: '連署人',
    field: 'cosigners',
    format: (val: PersonRecord[]) => val?.map(formatPersonRecord).join('、') ?? '—',
    sortable: false,
    align: 'left',
  },
  {
    name: 'submittedAt',
    label: '提交時間',
    field: 'submittedAt',
    format: (val: Date) => (val ? new Date(val).toLocaleString('zh-TW') : '—'),
    sortable: true,
    align: 'left',
  },
  {
    name: 'done',
    label: '狀態',
    field: 'done',
    format: (val: boolean) => (val ? '審議完成' : '未審議'),
    sortable: true,
    align: 'left',
  },
  { name: 'actions', label: '操作', field: '', align: 'center' },
  {
    name: 'id',
    label: 'ID',
    field: 'id',
    format: (documentId) => documentId.slice(0, 200),
    sortable: false,
    align: 'left',
  },
];

// ── Data loading ──────────────────────────────────────────────────────────────
async function loadProposals() {
  const generation = ++loadGeneration;
  const userId = loggedInUser.value?.uid;
  proposals.value = [];
  loadError.value = '';
  loading.value = false;
  if (!canLoadProposals.value) return;

  loading.value = true;
  const isCurrentLoad = () => generation === loadGeneration && userId === loggedInUser.value?.uid && canLoadProposals.value;

  try {
    const users = await getAllUsers();
    if (!isCurrentLoad()) return;

    const loadPromises = users.flatMap((user) =>
      PROPOSAL_TYPES.map(async (type) => {
        const collectionRef = rawUserProposalCollection(type, user.uid);
        const snapshot = await getDocs(collectionRef);

        return Promise.all(snapshot.docs.map(async (d) => {
          const data = d.data()!;
          return { ...data, id: d.id, type, userId: user.uid, cosigners: await readProposalEndorsements(d.ref, data) };
        }));
      }),
    );

    const results = await Promise.allSettled(loadPromises);
    if (!isCurrentLoad()) return;

    proposals.value = results
      .flatMap((result) => (result.status === 'fulfilled' ? result.value : []))
      .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
    const failures = results.filter((result) => result.status === 'rejected');
    for (const failure of failures) {
      console.warn('無法載入提案:', failure.reason);
    }
    if (failures.length > 0) {
      loadError.value =
        failures.length === results.length ? '提案載入失敗，請確認帳號權限後重試。' : '部分提案載入失敗，顯示結果可能不完整。請確認帳號權限後重試。';
    }
  } catch (e) {
    if (!isCurrentLoad()) return;
    loadError.value = '提案載入失敗，請確認帳號權限後重試。';
    notifyError('載入提案失敗', e);
  } finally {
    if (generation === loadGeneration) loading.value = false;
  }
}

// ── Actions ───────────────────────────────────────────────────────────────────
async function copyProposalLink(proposal: UserProposalId & { userId: string }) {
  const attachmentUrls = proposal.attachments?.filter((url) => url).join('\n') || '';
  if (!attachmentUrls) {
    notifyError('此提案無附件');
    return;
  }
  try {
    await navigator.clipboard.writeText(attachmentUrls);
    notifySuccess('已複製提案附件連結');
  } catch (e) {
    notifyError('複製失敗', e);
  }
}

async function copyProposalcontent(proposal: UserProposalId & { userId: string }) {
  if (!proposal.content) {
    notifyError('此提案無說明內容');
    return;
  }
  try {
    await navigator.clipboard.writeText(proposal.content);
    notifySuccess('已複製提案說明內容');
  } catch (e) {
    notifyError('複製失敗', e);
  }
}

async function toggleDone(proposal: UserProposalId & { userId: string }) {
  try {
    const collectionRef = rawUserProposalCollection(proposal.type as ProposalType, proposal.userId);
    await updateDoc(doc(collectionRef, proposal.id), { done: !proposal.done });
    proposal.done = !proposal.done;
    notifySuccess(proposal.done ? '標記為已完成' : '標記為進行中');
  } catch (e) {
    notifyError('更新狀態失敗', e);
  }
}

function confirmDelete(proposal: UserProposalId & { userId: string }) {
  proposalToDelete.value = proposal;
  showDeleteDialog.value = true;
}

async function deleteProposal() {
  if (!proposalToDelete.value) return;
  try {
    const proposal = proposalToDelete.value;
    const collectionRef = rawUserProposalCollection(proposal.type as ProposalType, proposal.userId);
    await deleteProposalWithEndorsements(doc(collectionRef, proposal.id));
    notifySuccess('刪除提案成功');
    showDeleteDialog.value = false;
    // Drop the row instead of calling `loadProposals()`, which lists every account's three collections again.
    proposals.value = proposals.value.filter((p) => !(p.id === proposal.id && p.type === proposal.type && p.userId === proposal.userId));
  } catch (e) {
    notifyError('刪除提案失敗', e);
  }
}

async function openAddToMeeting(proposal: UserProposalId & { userId: string }) {
  proposalToAdd.value = proposal;
  selectedMeeting.value = null;
  showAddToMeetingDialog.value = true;
  meetingsLoading.value = true;
  try {
    meetingOptions.value = await getMeetingsOfCurrentReign();
  } catch (e) {
    notifyError('載入會議失敗', e);
  } finally {
    meetingsLoading.value = false;
  }
}

async function submitAddToMeeting() {
  if (!proposalToAdd.value || !selectedMeeting.value) return;
  Loading.show();
  try {
    const toProps = rawProposalCollection(selectedMeeting.value.id);
    const order = (await getCountFromServer(toProps)).data().count;
    const newId = generateRandomText(6);

    await setDoc(doc(toProps, newId), {
      title: proposalToAdd.value.title,
      proposer: proposalToAdd.value.proposer,
      content:
        '提案說明：\n' +
        proposalToAdd.value.content +
        (proposalToAdd.value.cosigners && proposalToAdd.value.cosigners.length > 0
          ? '\n\n連署人：\n' + proposalToAdd.value.cosigners.map((c) => c.classNum + ' ' + c.jobTitle + ' ' + c.name).join('\n')
          : ''),
      attachments: proposalToAdd.value.attachments ?? [],
      order,
      activeVotable: null,
      speakRequests: [],
    });

    notifySuccess(`已將提案「${proposalToAdd.value.title}」加入「${selectedMeeting.value.name}」`);
    showAddToMeetingDialog.value = false;
  } catch (e) {
    notifyError('加入會議失敗', e);
  } finally {
    Loading.hide();
  }
}

function viewProposalDetails(proposal: UserProposalId & { userId: string }) {
  proposalToView.value = proposal;
  showDetailsDialog.value = true;
}

watch([() => loggedInUser.value?.uid, () => loggedInUserClaims.role], () => void loadProposals(), { immediate: true });

onBeforeUnmount(() => {
  loadGeneration++;
});
</script>

<style scoped></style>

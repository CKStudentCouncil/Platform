<template>
  <q-page class="page">
    <PageHeader title="提案管理" :subtitle="`${getCurrentReign()} 屆期收到的提案`">
      <q-btn-toggle v-model="activeFilter" unelevated no-caps class="segmented" :options="filterOptions" />
    </PageHeader>

    <q-banner v-if="loadError" class="status--negative q-mb-md" role="alert">
      {{ loadError }}
      <template v-slot:action>
        <q-btn flat label="重試" :loading="loading" :disable="!canLoadProposals" @click="loadProposals" />
      </template>
    </q-banner>

    <q-table
      v-model:pagination="pagination"
      flat
      class="surface actions-pinned"
      :columns="columns"
      :filter="search"
      :filter-method="matchSearch"
      :rows="filteredProposals"
      :grid="$q.screen.lt.md"
      row-key="id"
      :loading="loading"
    >
      <template v-slot:top-right>
        <q-input v-model="search" debounce="300" outlined dense class="table-search" placeholder="搜尋標題、提案人" aria-label="搜尋提案">
          <template v-slot:prepend>
            <q-icon name="search" />
          </template>
        </q-input>
      </template>

      <template v-slot:body-cell-title="props">
        <q-td :props="props" class="cell-wrap">
          <button type="button" class="title-link" @click="viewProposalDetails(props.row)">{{ props.row.title }}</button>
        </q-td>
      </template>

      <template v-slot:body-cell-done="props">
        <q-td :props="props">
          <span class="status" :class="statusOf(props.row).tone">
            <q-icon :name="statusOf(props.row).icon" aria-hidden="true" />{{ statusOf(props.row).label }}
          </span>
        </q-td>
      </template>

      <template v-slot:body-cell-actions="props">
        <q-td :props="props">
          <div class="row-actions">
            <q-btn unelevated dense class="btn-tonal q-px-sm" icon="post_add" label="加入會議" :disable="!props.row.submittedAt" @click="openAddToMeeting(props.row)" />
            <q-btn flat round icon="more_horiz" :aria-label="`「${props.row.title}」的更多功能`">
              <q-menu auto-close anchor="bottom right" self="top right">
                <q-list>
                  <q-item
                    v-for="entry of menu(props.row)"
                    :key="entry.label"
                    clickable
                    :disable="entry.disabled"
                    :class="{ 'text-negative': entry.danger }"
                    @click="entry.run()"
                  >
                    <q-item-section avatar><q-icon :name="entry.icon" /></q-item-section>
                    <q-item-section>{{ entry.label }}</q-item-section>
                  </q-item>
                </q-list>
              </q-menu>
            </q-btn>
          </div>
        </q-td>
      </template>

      <template v-slot:item="props">
        <div class="col-12 q-pa-sm">
          <div class="record-card surface">
            <button type="button" class="title-link record-card__title" @click="viewProposalDetails(props.row)">{{ props.row.title }}</button>
            <div class="record-card__meta">
              <span>{{ translateProposalType(props.row.type) }}</span>
              <span>{{ formatPersonRecord(props.row.proposer) }}</span>
              <span>{{ props.row.submittedAt ? formatDateTime(props.row.submittedAt) : '尚未提交' }}</span>
            </div>
            <div class="record-card__actions">
              <span class="status" :class="statusOf(props.row).tone">
                <q-icon :name="statusOf(props.row).icon" aria-hidden="true" />{{ statusOf(props.row).label }}
              </span>
              <q-space />
              <q-btn unelevated class="btn-tonal" icon="post_add" label="加入會議" :disable="!props.row.submittedAt" @click="openAddToMeeting(props.row)" />
              <q-btn flat round icon="more_horiz" :aria-label="`「${props.row.title}」的更多功能`">
                <q-menu auto-close anchor="bottom right" self="top right">
                  <q-list>
                    <q-item
                      v-for="entry of menu(props.row)"
                      :key="entry.label"
                      clickable
                      :disable="entry.disabled"
                      :class="{ 'text-negative': entry.danger }"
                      @click="entry.run()"
                    >
                      <q-item-section avatar><q-icon :name="entry.icon" /></q-item-section>
                      <q-item-section>{{ entry.label }}</q-item-section>
                    </q-item>
                  </q-list>
                </q-menu>
              </q-btn>
            </div>
          </div>
        </div>
      </template>

      <template v-slot:no-data>
        <EmptyState class="full-width" icon="inventory_2" :title="search ? '找不到符合的提案' : '目前沒有提案'" :hint="search ? '換個關鍵字試試。' : undefined" />
      </template>
    </q-table>

    <q-dialog v-model="showAddToMeetingDialog" persistent>
      <q-card>
        <q-card-section>
          <h2 class="dialog-title">加入會議</h2>
          <p class="muted q-mb-none">提案：{{ proposalToAdd?.title }}</p>
        </q-card-section>
        <q-card-section class="q-pt-none">
          <q-select
            v-model="selectedMeeting"
            outlined
            :options="meetingOptions"
            :option-label="(m) => m.name"
            :loading="meetingsLoading"
            label="選擇會議"
            clearable
          />
        </q-card-section>
        <q-card-actions align="right" class="dialog-actions">
          <q-btn flat label="取消" v-close-popup />
          <q-btn unelevated label="加入" color="primary" :disable="!selectedMeeting" @click="submitAddToMeeting" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="showDetailsDialog" :maximized="$q.screen.lt.sm">
      <q-card v-if="proposalToView" class="dialog-wide">
        <q-card-section class="dialog-head">
          <div>
            <h2 class="doc-title">{{ proposalToView.title }}</h2>
            <dl class="doc-meta">
              <div>
                <dt>類型</dt>
                <dd>{{ translateProposalType(proposalToView.type) }}</dd>
              </div>
              <div>
                <dt>提案人</dt>
                <dd>{{ formatPersonRecord(proposalToView.proposer) }}</dd>
              </div>
              <div v-if="proposalToView.basis">
                <dt>法源依據</dt>
                <dd>{{ proposalToView.basis }}</dd>
              </div>
            </dl>
          </div>
          <q-btn v-close-popup flat round icon="close" aria-label="關閉" />
        </q-card-section>
        <q-card-section class="q-pt-none">
          <p class="doc-label">提案說明</p>
          <div class="doc-body">{{ proposalToView.content }}</div>
        </q-card-section>
        <q-card-section v-if="proposalToView.attachments && proposalToView.attachments.length > 0" class="q-pt-none">
          <p class="doc-label">附件</p>
          <AttachmentList :attachments="proposalToView.attachments" @preview="activeUrl = $event" />
        </q-card-section>
        <q-card-section class="q-pt-none">
          <p class="doc-label">連署人（{{ proposalToView.cosigners?.length ?? 0 }}）</p>
          <div class="row q-gutter-xs">
            <span v-for="cosigner in proposalToView.cosigners || []" :key="cosigner.name" class="status status--gold">
              <q-icon name="person" aria-hidden="true" />{{ cosigner.classNum + cosigner.jobTitle + cosigner.name }}
            </span>
          </div>
          <div v-if="!proposalToView.cosigners || proposalToView.cosigners.length === 0" class="muted">無連署人</div>
          <p class="muted text-caption q-mt-md q-mb-none">ID：{{ proposalToView.id }}</p>
        </q-card-section>
      </q-card>
    </q-dialog>

    <FilePreviewDialog v-model="activeUrl" />
  </q-page>
</template>

<script lang="ts" setup>
import AttachmentList from 'components/AttachmentList.vue';
import FilePreviewDialog from 'components/FilePreviewDialog.vue';
import PageHeader from 'components/PageHeader.vue';
import EmptyState from 'components/EmptyState.vue';
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import type { QTableColumn } from 'quasar';
import { getDocs, doc, updateDoc, setDoc, getCountFromServer } from 'firebase/firestore';
import { Role } from 'app/shared/models';
import { PROPOSAL_TYPES } from 'app/shared/proposal-types';
import type { ProposalType } from 'app/shared/proposal-types';
import { getCurrentReign } from 'app/shared/utils';
import { getAllUsers, loggedInUser, loggedInUserClaims } from 'src/lib/auth';
import { confirmAction } from 'src/lib/confirm';
import { formatDateTime } from 'src/lib/format';
import { rawProposalCollection } from 'src/lib/models/agenda';
import { getMeetingsOfCurrentReign } from 'src/lib/models/meeting';
import { deleteProposalWithEndorsements, rawUserProposalCollection, readProposalEndorsements, translateProposalType } from 'src/lib/models/user-proposal';
import { notifyError, notifySuccess } from 'src/lib/notify';
import { generateRandomText } from 'src/lib/text';
import type { MeetingId } from 'src/lib/models/meeting';
import type { PersonRecord, UserProposalId } from 'src/lib/models/user-proposal';
import { Loading } from 'quasar';

type FilterValue = 'all' | 'pending' | 'done';
type Row = UserProposalId & { userId: string };

const activeFilter = ref<FilterValue>('all');
const filterOptions = [
  { label: '全部', value: 'all' },
  { label: '未審議', value: 'pending' },
  { label: '已審議', value: 'done' },
];

// ── State ─────────────────────────────────────────────────────────────────────
const search = ref('');
const loading = ref(false);
const loadError = ref('');
const proposals = ref<Row[]>([]);
const pagination = ref({ sortBy: 'submittedAt', descending: true, rowsPerPage: 20 });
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

const showAddToMeetingDialog = ref(false);
const proposalToAdd = ref<Row | null>(null);
const selectedMeeting = ref<MeetingId | null>(null);
// The dialog's choices, read when it opens rather than listened to for as long as the page is.
const meetingOptions = ref<MeetingId[]>([]);
const meetingsLoading = ref(false);

const showDetailsDialog = ref(false);
const proposalToView = ref<Row | null>(null);
const activeUrl = ref('');

function formatPersonRecord(p: PersonRecord | string | undefined): string {
  if (!p) return '—';
  if (typeof p === 'string') return p;
  return `${p.classNum} ${p.jobTitle} ${p.name}`.trim();
}

function statusOf(proposal: Row) {
  if (!proposal.submittedAt) return { label: '尚未提交', icon: 'edit', tone: '' };
  if (proposal.done) return { label: '審議完成', icon: 'check_circle', tone: 'status--positive' };
  return { label: '未審議', icon: 'schedule', tone: 'status--warning' };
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
  { name: 'proposer', label: '提案人', field: 'proposer', format: formatPersonRecord, sortable: true, align: 'left', classes: 'cell-wrap-short' },
  {
    name: 'cosigners',
    label: '連署',
    field: 'cosigners',
    format: (val: PersonRecord[] | undefined) => `${val?.length ?? 0} 人`,
    sortable: false,
    align: 'left',
  },
  {
    name: 'submittedAt',
    label: '提交時間',
    field: 'submittedAt',
    format: (val: Date | undefined) => formatDateTime(val),
    sortable: true,
    align: 'left',
  },
  { name: 'done', label: '狀態', field: 'done', sortable: true, align: 'left' },
  { name: 'actions', label: '操作', field: () => '', align: 'right' },
];

/** Searches the cosigners' names and the document id too, which the table only counts or leaves out. */
function matchSearch(rows: readonly Record<string, any>[], terms: string): Record<string, any>[] {
  const needle = terms.trim().toLowerCase();
  return rows.filter((row) =>
    [row.title, translateProposalType(row.type), formatPersonRecord(row.proposer), row.id, ...(row.cosigners ?? []).map(formatPersonRecord)].some(
      (value) => String(value ?? '').toLowerCase().includes(needle),
    ),
  );
}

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
function menu(row: Row) {
  return [
    { label: '檢視詳細內容', icon: 'visibility', run: () => viewProposalDetails(row) },
    { label: '複製附件連結', icon: 'link', run: () => void copyProposalLink(row) },
    { label: '複製提案說明', icon: 'content_copy', run: () => void copyProposalcontent(row) },
    {
      label: row.done ? '標記為未審議' : '標記為審議完成',
      icon: row.done ? 'undo' : 'check',
      disabled: !row.submittedAt,
      run: () => void toggleDone(row),
    },
    { label: '刪除提案', icon: 'delete', danger: true, disabled: !row.submittedAt, run: () => void confirmDelete(row) },
  ];
}

async function copyProposalLink(proposal: Row) {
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

async function copyProposalcontent(proposal: Row) {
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

async function toggleDone(proposal: Row) {
  try {
    const collectionRef = rawUserProposalCollection(proposal.type as ProposalType, proposal.userId);
    await updateDoc(doc(collectionRef, proposal.id), { done: !proposal.done });
    proposal.done = !proposal.done;
    notifySuccess(proposal.done ? '標記為已完成' : '標記為進行中');
  } catch (e) {
    notifyError('更新狀態失敗', e);
  }
}

async function confirmDelete(proposal: Row) {
  const confirmed = await confirmAction({
    title: '刪除提案',
    message: `確定要刪除提案「${proposal.title}」嗎？連署紀錄會一併刪除，無法復原。`,
    confirmLabel: '刪除提案',
    danger: true,
  });
  if (!confirmed) return;
  try {
    const collectionRef = rawUserProposalCollection(proposal.type as ProposalType, proposal.userId);
    await deleteProposalWithEndorsements(doc(collectionRef, proposal.id));
    notifySuccess('刪除提案成功');
    // Drop the row instead of calling `loadProposals()`, which lists every account's three collections again.
    proposals.value = proposals.value.filter((p) => !(p.id === proposal.id && p.type === proposal.type && p.userId === proposal.userId));
  } catch (e) {
    notifyError('刪除提案失敗', e);
  }
}

async function openAddToMeeting(proposal: Row) {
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

function viewProposalDetails(proposal: Row) {
  proposalToView.value = proposal;
  showDetailsDialog.value = true;
}

watch([() => loggedInUser.value?.uid, () => loggedInUserClaims.role], () => void loadProposals(), { immediate: true });

onBeforeUnmount(() => {
  loadGeneration++;
});
</script>

<template>
  <q-page class="page">
    <PageHeader title="我的提案" :subtitle="`${getCurrentReign()} 屆期`">
      <q-btn unelevated color="primary" icon="add" label="新增提案" @click="openDialog" />
    </PageHeader>

    <q-table
      v-model:pagination="pagination"
      flat
      class="surface actions-pinned"
      :columns="columns"
      :filter="filter"
      :loading="loading || listLoading"
      :rows="proposals"
      :grid="$q.screen.lt.md"
      row-key="id"
    >
      <template v-slot:top-right>
        <q-input v-model="filter" debounce="300" outlined dense class="table-search" placeholder="搜尋提案" aria-label="搜尋提案">
          <template v-slot:prepend>
            <q-icon name="search" />
          </template>
        </q-input>
      </template>

      <template v-slot:body-cell-title="props">
        <q-td :props="props" class="cell-wrap">{{ props.row.title }}</q-td>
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
            <q-btn
              v-if="!props.row.submittedAt"
              unelevated
              dense
              class="btn-tonal q-px-sm"
              icon="cloud_upload"
              label="上傳"
              :aria-label="`將「${props.row.title}」上傳至系統`"
              @click="confirmUpload(props.row)"
            />
            <q-btn
              v-if="!props.row.submittedAt && loggedInUserClaims.role !== 25"
              flat
              round
              icon="link"
              :aria-label="`複製「${props.row.title}」的連署連結`"
              @click="copyCoSignLink(props.row)"
            >
              <q-tooltip>複製連署連結</q-tooltip>
            </q-btn>
            <q-btn flat round color="negative" icon="delete" :aria-label="`刪除「${props.row.title}」`" @click="confirmDelete(props.row)">
              <q-tooltip>刪除</q-tooltip>
            </q-btn>
          </div>
        </q-td>
      </template>

      <template v-slot:item="props">
        <div class="col-12 col-sm-6 q-pa-sm">
          <div class="record-card surface">
            <div class="record-card__title">{{ props.row.title }}</div>
            <div class="record-card__meta">
              <span>{{ translateProposalType(props.row.type) }}</span>
              <span>{{ formatDate(props.row.uploadedAt) }}</span>
              <span>{{ props.row.cosigners?.length ?? 0 }} 人連署</span>
            </div>
            <div class="record-card__actions">
              <span class="status" :class="statusOf(props.row).tone">
                <q-icon :name="statusOf(props.row).icon" aria-hidden="true" />{{ statusOf(props.row).label }}
              </span>
              <q-space />
              <q-btn
                v-if="!props.row.submittedAt && loggedInUserClaims.role !== 25"
                flat
                round
                icon="link"
                aria-label="複製連署連結"
                @click="copyCoSignLink(props.row)"
              />
              <q-btn flat round color="negative" icon="delete" aria-label="刪除" @click="confirmDelete(props.row)" />
              <q-btn v-if="!props.row.submittedAt" unelevated class="btn-tonal" icon="cloud_upload" label="上傳" @click="confirmUpload(props.row)" />
            </div>
          </div>
        </div>
      </template>

      <template v-slot:no-data>
        <EmptyState
          class="full-width"
          icon="edit_note"
          :title="filter ? '找不到符合的提案' : '還沒有提案'"
          :hint="filter ? '換個關鍵字試試。' : '按「新增提案」開始撰寫。'"
        />
      </template>
    </q-table>

    <q-dialog v-model="showAddDialog" persistent maximized transition-show="slide-up" transition-hide="slide-down">
      <q-card class="composer">
        <div class="composer__head">
          <h2 class="dialog-title">新增提案</h2>
          <q-btn flat round icon="close" :aria-label="createdProposalId ? '關閉' : '取消'" @click="cancelDialog" />
        </div>

        <div class="composer__body">
          <q-stepper v-model="step" flat color="accent" done-color="accent" active-color="accent" animated class="composer__stepper">
            <q-step :name="1" title="撰寫提案" icon="edit" :done="step > 1">
              <q-form ref="formRef" class="form-stack">
                <q-input v-model="newProposal.title" outlined lazy-rules :rules="[required]" label="標題" hint="例：法規標準法修正案" />
                <q-input v-model="newProposal.basis" outlined lazy-rules :rules="[required]" label="法源依據" hint="例：班代大會議事規則第六條" />
                <q-input v-model="newProposal.proposer" outlined lazy-rules :rules="[required]" label="提案人（班級 職稱 姓名）" hint="例：322 班代 詹閎威" />
                <q-select v-model="newProposal.type" outlined :options="proposalTypes" label="類型" emit-value map-options />
                <q-input
                  v-model="newProposal.content"
                  outlined
                  autogrow
                  lazy-rules
                  :rules="[required]"
                  label="提案說明"
                  input-class="composer__content"
                />
                <template v-if="newProposal.type === 'law' || loggedInUserClaims.role === 25">
                  <p v-if="loggedInUserClaims.role >= 50" class="doc-label q-mb-none">條文對照表</p>
                  <p v-if="loggedInUserClaims.role === 25 && newProposal.type === 'law'" class="doc-label q-mb-none">相關公文與條文對照表</p>
                  <p v-if="loggedInUserClaims.role === 25 && newProposal.type != 'law'" class="doc-label q-mb-none">相關公文</p>
                  <ListEditor v-model="newProposal.attachments" />
                  <AttachmentUploader ref="attachmentUploader" @uploaded="addAttachments" />
                </template>
              </q-form>
            </q-step>

            <q-step v-if="loggedInUserClaims.role !== 25" :name="2" title="邀請連署" icon="group_add" :done="step > 2">
              <p>提案已建立並儲存。把下面的連結分享給連署人，他們登入系統後即可連署。</p>
              <q-input ref="cosignLinkInput" v-model="cosignLink" outlined readonly label="連署連結" @click="cosignLinkInput?.select()">
                <template v-slot:append>
                  <q-btn flat round icon="content_copy" aria-label="複製連署連結" @click="copyCosignLink" />
                </template>
              </q-input>
              <div v-if="currentProposal" class="q-mt-lg">
                <p class="doc-label">目前連署人（{{ currentProposal.cosigners?.length ?? 0 }}）</p>
                <TransitionGroup name="list" tag="div" class="row q-gutter-xs">
                  <span v-for="cosigner in currentProposal.cosigners || []" :key="cosigner.name" class="status status--gold">
                    <q-icon name="person" aria-hidden="true" />{{ cosigner.classNum }} {{ cosigner.jobTitle }} {{ cosigner.name }}
                  </span>
                </TransitionGroup>
                <p v-if="!currentProposal.cosigners || currentProposal.cosigners.length === 0" class="muted">尚無連署人</p>
              </div>
            </q-step>

            <q-step :name="3" title="上傳至系統" icon="cloud_upload" :done="step > 3">
              <p>請確認提案內容，再按「上傳至系統」送交審理。</p>
              <q-card v-if="currentProposal">
                <q-card-section>
                  <h3 class="doc-title">{{ currentProposal.title }}</h3>
                  <dl class="doc-meta">
                    <div>
                      <dt>類型</dt>
                      <dd>{{ translateProposalType(currentProposal.type) }}</dd>
                    </div>
                    <div>
                      <dt>提案人</dt>
                      <dd>{{ currentProposal.proposer }}</dd>
                    </div>
                    <div v-if="currentProposal.basis">
                      <dt>法源依據</dt>
                      <dd>{{ currentProposal.basis }}</dd>
                    </div>
                  </dl>
                </q-card-section>
                <q-card-section class="q-pt-none">
                  <div class="doc-body">{{ currentProposal.content }}</div>
                </q-card-section>
                <q-card-section v-if="currentProposal.attachments && currentProposal.attachments.length > 0" class="q-pt-none">
                  <p class="doc-label">附件</p>
                  <AttachmentList :attachments="currentProposal.attachments" @preview="activeUrl = $event" />
                </q-card-section>
                <q-card-section class="q-pt-none">
                  <p class="doc-label">連署人（{{ currentProposal.cosigners?.length ?? 0 }}）</p>
                  <div class="row q-gutter-xs">
                    <span v-for="cosigner in currentProposal.cosigners || []" :key="cosigner.name" class="status status--gold">
                      <q-icon name="person" aria-hidden="true" />{{ cosigner.classNum }} {{ cosigner.jobTitle }} {{ cosigner.name }}
                    </span>
                  </div>
                  <div v-if="!currentProposal.cosigners || currentProposal.cosigners.length === 0" class="muted">無連署人</div>
                </q-card-section>
              </q-card>
              <FilePreviewDialog v-model="activeUrl" />
            </q-step>
          </q-stepper>
        </div>

        <div class="composer__actions">
          <q-btn v-if="step > 1" flat icon="arrow_back" :label="step === 3 ? '返回修改' : '上一步'" @click="prevStep" />
          <q-space />
          <template v-if="step < 3">
            <q-btn unelevated color="primary" class="btn-large" label="下一步" :loading="loading" @click="nextStep" />
          </template>
          <template v-else>
            <q-btn flat label="稍後再上傳" @click="laterUpload" />
            <q-btn unelevated color="primary" class="btn-large" icon="cloud_upload" label="上傳至系統" :disable="!currentProposal" @click="uploadCurrent" />
          </template>
        </div>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<script lang="ts" setup>
import AttachmentList from 'components/AttachmentList.vue';
import FilePreviewDialog from 'components/FilePreviewDialog.vue';
import PageHeader from 'components/PageHeader.vue';
import EmptyState from 'components/EmptyState.vue';
import { onMounted, onUnmounted, ref, watch, computed } from 'vue';
import { useRouter } from 'vue-router';
import type { QForm, QTableColumn } from 'quasar';
import { Loading, Notify } from 'quasar';
import type { Unsubscribe } from 'firebase/firestore';
import { doc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { getCurrentReign } from 'app/shared/utils';
import { isProposalType, PROPOSAL_TYPES } from 'app/shared/proposal-types';
import { loggedInUser, loggedInUserClaims } from 'src/lib/auth';
import { confirmAction } from 'src/lib/confirm';
import { formatDate } from 'src/lib/format';
import {
  generateProposalId,
  deleteProposalWithEndorsements,
  rawUserProposalCollection,
  readProposalEndorsements,
  translateProposalType,
} from 'src/lib/models/user-proposal';
import type { PersonRecord, UserProposalId } from 'src/lib/models/user-proposal';
import { notifyError, notifySuccess } from 'src/lib/notify';
import { reportListenerError } from 'src/lib/errors/firestore-errors';
import ListEditor from 'components/ListEditor.vue';
import AttachmentUploader from 'components/AttachmentUploader.vue';

const filter = ref('');
const loading = ref(false);
/** Kinds of proposal whose first snapshot has not arrived. */
const pendingTypes = ref(new Set<string>());
const listLoading = computed(() => pendingTypes.value.size > 0);
const pagination = ref({ sortBy: 'uploadedAt', descending: true, rowsPerPage: 20 });
const showAddDialog = ref(false);
const proposals = ref<any[]>([]);
const step = ref(1);
const cosignLink = ref('');
const cosignLinkInput = ref<any>(null);
const createdProposalId = ref('');
/** The kind the proposal in the dialog was saved as, which decides the collection it is in. */
const createdType = ref('');
// The proposal being created, taken from the collection listeners below. They already deliver its changes
// (a new co-signer updates the proposal), so it no longer needs a listener of its own, which billed every
// change to it twice.
const currentProposal = computed(() => proposals.value.find((proposal) => proposal.id === createdProposalId.value) ?? null);
const activeUrl = ref('');
const formRef = ref<QForm | null>(null);
const required = (value: string) => !!value?.trim() || '此欄必填';

const proposalTypes = computed(() => [
  { label: '法律修正案', value: 'law' },
  { label: '一般提案', value: 'general' },
  { label: '專案報告', value: 'presentation' },
  ...(loggedInUserClaims.role === 25
    ? [
        { label: '人事案', value: 'nomination' },
        { label: '學代選舉案', value: 'election' },
      ]
    : []),
]);

function blankProposal() {
  return {
    title: '',
    content: loggedInUserClaims.role >= 50 ? '(提案說明)\n\n綜上，是否有當？敬請公決。' : '',
    type: 'law',
    proposer: '',
    reign: getCurrentReign(),
    basis: '',
    cosigners: [] as PersonRecord[],
    done: false,
    attachments: [] as string[],
    uploadedAt: new Date(),
  };
}

const newProposal = ref(blankProposal());

const attachmentUploader = ref<InstanceType<typeof AttachmentUploader> | null>(null);

function formatPersonRecord(p: PersonRecord | string | undefined): string {
  if (!p) return '—';
  if (typeof p === 'string') return p;
  return `${p.classNum}`.trim();
}

function statusOf(proposal: any) {
  if (!proposal.submittedAt) return { label: '尚未上傳', icon: 'edit', tone: 'status--warning' };
  if (proposal.done) return { label: '審議完成', icon: 'check_circle', tone: 'status--positive' };
  return { label: '已上傳，待審議', icon: 'cloud_done', tone: 'status--gold' };
}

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
  {
    name: 'proposer',
    label: '提案人',
    field: 'proposer',
    format: (val: PersonRecord | string) => formatPersonRecord(val),
    sortable: false,
    align: 'left',
    classes: 'cell-wrap-short',
  },
  {
    name: 'cosigners',
    label: '連署',
    field: 'cosigners',
    format: (val: PersonRecord[] | undefined) => `${val?.length ?? 0} 人`,
    sortable: false,
    align: 'left',
  },
  {
    name: 'uploadedAt',
    label: '建立日期',
    field: 'uploadedAt',
    format: (val: Date) => formatDate(new Date(val)),
    sortable: true,
    align: 'left',
  },
  { name: 'done', label: '狀態', field: 'done', sortable: true, align: 'left' },
  { name: 'actions', label: '操作', field: () => '', align: 'right' },
];

// Every listener this page opens, so it can be torn down again. Without this
// the listeners from the previous account stayed attached after a sign-out or
// an account switch, kept pointing at a path the rules no longer allow, and
// surfaced as unhandled `permission-denied` rejections.
let listeners: Unsubscribe[] = [];

function stopListeners() {
  listeners.forEach((unsubscribe) => {
    unsubscribe();
  });
  listeners = [];
  pendingTypes.value = new Set();
}

watch(loggedInUser, (user) => {
  stopListeners();
  if (user) loadProposals(user.uid);
  else proposals.value = [];
});

onUnmounted(stopListeners);

/**
 * Where a proposal of `type` is kept. The personnel and election kinds that role 25 can pick are not
 * collections of their own: they are stored with the presentations.
 */
function collectionFor(type: string, uid: string) {
  return rawUserProposalCollection(isProposalType(type) ? type : 'presentation', uid);
}

function loadProposals(uid: string) {
  stopListeners();
  proposals.value = [];
  pendingTypes.value = new Set(PROPOSAL_TYPES);

  PROPOSAL_TYPES.forEach((type) => {
    const ref = rawUserProposalCollection(type, uid);
    let generation = 0;
    const stop = onSnapshot(
      ref,
      (snapshot) => {
        const current = ++generation;
        void Promise.all(snapshot.docs.map(async (entry) => {
          const proposal = entry.data()!;
          return { ...proposal, id: entry.id, type, cosigners: await readProposalEndorsements(entry.ref, proposal) };
        })).then((docs) => {
          if (current !== generation) return;
          proposals.value = [...proposals.value.filter((p) => p.type !== type), ...docs];
          pendingTypes.value.delete(type);
        }).catch((error: unknown) => {
          if (current === generation) reportListenerError(error, `ProposalPage ${type} endorsements`);
          pendingTypes.value.delete(type);
        });
      },
      (error) => {
        pendingTypes.value.delete(type);
        reportListenerError(error, `ProposalPage ${type} proposals`);
      },
    );
    listeners.push(() => {
      generation++;
      stop();
    });
  });
}

/** Whether the form is complete; says what is missing if not. */
async function validateDraft(): Promise<boolean> {
  const filled = (await formRef.value?.validate()) ?? false;
  if (!filled || !newProposal.value.title || !newProposal.value.content || !newProposal.value.proposer || !newProposal.value.basis) {
    notifyError('請填寫所有必填欄位');
    return false;
  }
  if (!newProposal.value.type) {
    notifyError('請選擇提案類型');
    return false;
  }
  if (newProposal.value.type === 'law' && !attachmentUploader.value?.check()) return false;
  return true;
}

/** The parts of a proposal its author writes. */
function draftDetails() {
  const { title, content, proposer, basis, attachments } = newProposal.value;
  return { title, content, proposer, basis, attachments: [...attachments] };
}

/** What was last saved from the dialog, to tell whether going back changed anything. */
let savedDraft = '';
const draftFingerprint = () => JSON.stringify([newProposal.value.type, draftDetails()]);

const nextAfterSaving = () => (loggedInUserClaims.role === 25 ? 3 : 2);

async function createProposal() {
  if (!loggedInUser.value) return notifyError('請先登入');
  if (!(await validateDraft())) return;

  try {
    loading.value = true;
    Loading.show({ message: '正在建立提案...' });

    const proposalId = generateProposalId(
      newProposal.value.type,
      new Date(),
      loggedInUserClaims.clazz,
      loggedInUserClaims.seatNumber,
      loggedInUserClaims.name,
    );

    const proposalData: any = {
      ...draftDetails(),
      cosigners: [],
      reign: newProposal.value.reign,
      done: false,
      uploadedAt: new Date(),
      creater: loggedInUserClaims.name,
      createrschoolnumber: loggedInUserClaims.schoolNumber,
    };

    const collectionRef = collectionFor(newProposal.value.type, loggedInUser.value.uid);

    await setDoc(doc(collectionRef, proposalId), proposalData);

    createdProposalId.value = proposalId;
    createdType.value = newProposal.value.type;
    savedDraft = draftFingerprint();
    // Generate cosign link
    cosignLink.value = `${window.location.origin}/proposal/${loggedInUser.value.uid}/${proposalId}/cosign`;

    notifySuccess('提案建立成功');
    step.value = nextAfterSaving();
  } catch (e) {
    console.error('建立提案失敗:', e);
    Notify.create({
      type: 'negative',
      message: `建立提案失敗: ${e instanceof Error ? e.message : String(e)}`,
    });
  } finally {
    Loading.hide();
    loading.value = false;
  }
}

/**
 * Saves changes made after going back to the form. A proposal nobody has signed yet is edited in place,
 * so the link already shared stays good. A signed one cannot be edited (`firestore.rules`), so the change
 * becomes a new proposal that needs signing again, and the signed one is kept.
 */
async function saveChanges() {
  if (draftFingerprint() === savedDraft) {
    step.value = nextAfterSaving();
    return;
  }
  if (!loggedInUser.value || !(await validateDraft())) return;

  const signed = !!currentProposal.value?.lastEndorsedAt;
  const previous = doc(collectionFor(createdType.value, loggedInUser.value.uid), createdProposalId.value);
  const movesCollection = previous.parent.path !== collectionFor(newProposal.value.type, loggedInUser.value.uid).path;

  if (signed) {
    const confirmed = await confirmAction({
      title: '另存為新提案',
      message: '這份提案已有人連署，內容無法直接修改。修改會另存為新提案並需重新連署，原提案仍會保留。',
      confirmLabel: '另存新提案',
    });
    if (confirmed) await createProposal();
    return;
  }

  try {
    loading.value = true;
    Loading.show({ message: '正在儲存...' });
    if (movesCollection) {
      // A different kind of proposal lives somewhere else: replace the unsigned draft.
      await deleteProposalWithEndorsements(previous);
      createdProposalId.value = '';
      Loading.hide();
      loading.value = false;
      await createProposal();
      return;
    }
    await updateDoc(previous.withConverter(null), draftDetails());
    createdType.value = newProposal.value.type;
    savedDraft = draftFingerprint();
    notifySuccess('已儲存修改');
    step.value = nextAfterSaving();
  } catch (e) {
    notifyError('儲存失敗', e);
  } finally {
    Loading.hide();
    loading.value = false;
  }
}

async function nextStep() {
  if (step.value === 1) {
    await (createdProposalId.value ? saveChanges() : createProposal());
  } else if (step.value === 2) {
    step.value = 3;
  }
}

function prevStep() {
  if (step.value === 3) {
    // Changing anything means going back to the form.
    step.value = 1;
  } else {
    step.value--;
  }
}

async function copyCosignLink() {
  try {
    await navigator.clipboard.writeText(cosignLink.value);
    notifySuccess('連署連結已複製');
  } catch (e) {
    notifyError('複製失敗', e);
  }
}

function closeDialog() {
  showAddDialog.value = false;
  resetDialog();
}

function laterUpload() {
  notifySuccess('提案已儲存，您可以稍後在「我的提案」中上傳至系統');
  closeDialog();
}

async function uploadCurrent() {
  const proposal = currentProposal.value;
  if (!proposal) return;
  if (await uploadProposalToSystem(proposal)) closeDialog();
}

function resetDialog() {
  step.value = 1;
  cosignLink.value = '';
  createdProposalId.value = '';
  createdType.value = '';
  savedDraft = '';
  newProposal.value = blankProposal();
  untouched = draftFingerprint();
}

/** The empty form as it was opened. */
let untouched = '';

function openDialog() {
  resetDialog();
  showAddDialog.value = true;
}

async function cancelDialog() {
  // Once created it is saved, so closing loses nothing; before that, ask if anything was written.
  if (!createdProposalId.value && draftFingerprint() !== untouched) {
    const discard = await confirmAction({
      title: '放棄這份提案？',
      message: '尚未建立的內容不會保留。',
      confirmLabel: '放棄',
      danger: true,
    });
    if (!discard) return;
  }
  closeDialog();
}

async function confirmDelete(proposal: UserProposalId) {
  const confirmed = await confirmAction({
    title: '刪除提案',
    message: `確定要刪除「${proposal.title}」嗎？連署紀錄會一併刪除，無法復原。`,
    confirmLabel: '刪除提案',
    danger: true,
  });
  if (confirmed) await deleteProposal(proposal);
}

async function deleteProposal(proposal: UserProposalId) {
  if (!loggedInUser.value) return;
  try {
    loading.value = true;
    const collectionRef = collectionFor(proposal.type, loggedInUser.value.uid);

    await deleteProposalWithEndorsements(doc(collectionRef, proposal.id));
    notifySuccess('刪除提案成功');
  } catch (e) {
    notifyError('刪除提案失敗', e);
  } finally {
    loading.value = false;
  }
}

function addAttachments(files: string[]) {
  for (const file of files) {
    newProposal.value.attachments.push(file);
  }
}

async function confirmUpload(proposal: any) {
  const confirmed = await confirmAction({
    title: '上傳至系統',
    message: `確定要將「${proposal.title}」送交審理嗎？`,
    confirmLabel: '上傳至系統',
  });
  if (confirmed) await uploadProposalToSystem(proposal);
}

async function uploadProposalToSystem(proposal: any): Promise<boolean> {
  if (!loggedInUser.value) return false;

  try {
    loading.value = true;
    Loading.show({ message: '正在上傳至系統...' });

    const collectionRef = collectionFor(proposal.type, loggedInUser.value.uid);

    // Mark as submitted by adding a submittedAt timestamp
    await updateDoc(doc(collectionRef, proposal.id), {
      submittedAt: new Date(),
      done: false, // Keep as not done since it hasn't been reviewed yet
    });

    // No reload: the listeners opened by `loadProposals` are live and deliver this change themselves.
    notifySuccess(`提案「${proposal.title}」已上傳至系統`);
    return true;
  } catch (e) {
    notifyError('上傳失敗', e);
    return false;
  } finally {
    Loading.hide();
    loading.value = false;
  }
}

async function copyCoSignLink(proposal: any) {
  if (!loggedInUser.value) return;
  const cosignLink = `${window.location.origin}/proposal/${loggedInUser.value.uid}/${proposal.id}/cosign`;
  try {
    await navigator.clipboard.writeText(cosignLink);
    notifySuccess('連署連結已複製');
  } catch (e) {
    notifyError('複製失敗', e);
  }
}

const router = useRouter();

onMounted(() => {
  if (!loggedInUserClaims || loggedInUserClaims.role < 25) {
    Notify.create({ type: 'negative', message: '您無權存取提案頁面。' });
    void router.push('/');
    return;
  }

  if (loggedInUser.value) {
    loadProposals(loggedInUser.value.uid);
  }
});
</script>

<style scoped>
.composer {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--bg);
}

.composer__head,
.composer__actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  background: var(--surface);
}

.composer__head {
  justify-content: space-between;
  border-bottom: 1px solid var(--separator);
}

.composer__actions {
  border-top: 1px solid var(--separator);
  padding-bottom: calc(10px + env(safe-area-inset-bottom));
}

.composer__body {
  flex: 1;
  overflow-y: auto;
}

.composer__stepper {
  max-width: 800px;
  margin: 0 auto;
  background: transparent;
}

.composer :deep(.composer__content) {
  min-height: 180px;
  line-height: 1.85;
}
</style>

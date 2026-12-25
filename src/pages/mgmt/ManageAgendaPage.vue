<template>
  <component :is="embed ? 'div' : QPage" :class="{ 'dialog-column': embed }">
    <q-tabs v-if="!embed" class="section-tabs" no-caps dense align="left">
      <q-route-tab :to="'/meetings/' + meetingId" label="會議" />
      <q-route-tab :to="`/meetings/${meetingId.length == 0 ? '' : meetingId + '/'}proposals/${proposalId}`" label="提案" />
      <q-route-tab
        :disable="!selected"
        :to="`/meetings/${meetingId.length == 0 ? '' : meetingId + '/'}proposals/${proposalId.length == 0 ? '' : proposalId + '/'}votables`"
        label="投票案件"
      />
    </q-tabs>
    <DialogHeader v-if="embed" title="管理議案" closable @close="emit('close')">
      <q-btn unelevated color="primary" icon="add" label="新增提案" @click="add" />
    </DialogHeader>
    <EmptyState v-if="meetingId.length == 0 && !embed" icon="event" title="請先選擇一個會議">
      <q-btn unelevated color="primary" label="前往會議管理" to="/meetings" />
    </EmptyState>
    <div v-else :class="embed ? 'dialog-body' : 'page'">
      <PageHeader v-if="!embed" title="提案" :subtitle="meeting?.name">
        <q-btn unelevated color="primary" icon="add" label="新增提案" @click="add" />
      </PageHeader>
      <p v-if="proposals.length > 1" class="muted">拖曳左側把手，或使用上下箭頭調整議案順序。</p>

      <VueDraggable v-model="proposals" class="sortable-list" handle=".drag-handle" :animation="200" @update="rearrange()">
        <div v-for="(prop, index) of proposals" :key="prop.id" class="sortable-item">
          <div class="sortable-item__controls">
            <q-btn flat round dense icon="keyboard_arrow_up" :disable="index === 0" :aria-label="`將「${prop.title}」上移`" @click="move(index, -1)" />
            <q-icon name="drag_indicator" class="drag-handle" aria-hidden="true" />
            <q-btn
              flat
              round
              dense
              icon="keyboard_arrow_down"
              :disable="index === proposals.length - 1"
              :aria-label="`將「${prop.title}」下移`"
              @click="move(index, 1)"
            />
          </div>
          <!-- ProposalDisplay has more than one root, so the highlight needs an element of its own. -->
          <div class="agenda-item" :class="{ 'agenda-picked': selected == prop.id }">
            <ProposalDisplay
              :proposal="prop"
              :selectable="!embed"
              editable
              @copy="copy"
              @del="del"
              @edit="edit(prop)"
              @select="
                selected = prop.id;
                $router.push(`/meetings/${meetingId}/proposals/${prop.id}/votables`);
              "
            />
          </div>
        </div>
      </VueDraggable>
      <EmptyState v-if="!proposals.length" class="surface" icon="description" title="這場會議還沒有議案" hint="按「新增提案」加入，或到「提案管理」把收到的提案排入會議。" />
    </div>
  </component>

  <q-dialog v-model="dialog" persistent :maximized="$q.screen.lt.sm">
    <q-card class="dialog-wide dialog-sheet">
      <DialogHeader :title="action == 'edit' ? '編輯提案' : '新增提案'" />
      <q-card-section class="dialog-body form-stack">
        <q-input v-model="target.title" outlined label="標題" />
        <q-input v-model="target.proposer" outlined label="提案人" />
        <q-input v-model="target.content" outlined autogrow label="內容" input-class="agenda-content" />
        <p class="doc-label q-mb-none">附件</p>
        <ListEditor v-model="target.attachments" />
        <AttachmentUploader ref="attachmentUploader" :filename-prefix="`${meeting?.name}_`" @uploaded="addAttachments" />
      </q-card-section>
      <q-card-actions align="right" class="dialog-actions">
        <q-btn flat label="取消" @click="action = ''" />
        <q-btn unelevated color="primary" :label="action == 'edit' ? '儲存' : '新增'" @click="submit()" />
      </q-card-actions>
    </q-card>
  </q-dialog>

  <q-dialog :model-value="!!copyingProp" persistent>
    <q-card class="dialog-sheet">
      <DialogHeader title="複製提案至其他會議" />
      <q-card-section class="dialog-body form-stack">
        <q-select v-model="copyingTo" outlined :loading="meetingsLoading" :option-label="(m) => m.name" :options="meetings" label="選擇會議" />
        <q-checkbox v-model="copyVotables" label="複製投票案件" />
      </q-card-section>
      <q-card-actions align="right" class="dialog-actions">
        <q-btn flat label="取消" @click="copyingProp = null" />
        <q-btn unelevated color="primary" label="複製" :disable="!copyingTo" @click="submitCopy()" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script lang="ts" setup>
import { isMissingDocument } from 'src/lib/errors/firestore-errors';
import { confirmAction } from 'src/lib/confirm';
import { proposalCollection, rawProposalCollection, rawVotableCollection } from 'src/lib/models/agenda';
import { getMeeting, getMeetingsOfCurrentReign } from 'src/lib/models/meeting';
import { notifyError, notifySuccess } from 'src/lib/notify';
import { generateRandomText } from 'src/lib/text';
import type { AgendaProposalId } from 'src/lib/models/agenda';
import type { MeetingId } from 'src/lib/models/meeting';
import { useRoute, useRouter } from 'vue-router';
import { deleteDoc, doc, getCountFromServer, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { Loading, QPage } from 'quasar';
import { useFirestore } from 'vuefire';
import { computed, reactive, ref } from 'vue';
import { VueDraggable } from 'vue-draggable-plus';
import ListEditor from 'components/ListEditor.vue';
import ProposalDisplay from 'components/ProposalDisplay.vue';
import AttachmentUploader from 'components/AttachmentUploader.vue';
import PageHeader from 'components/PageHeader.vue';
import EmptyState from 'components/EmptyState.vue';
import DialogHeader from 'components/DialogHeader.vue';

/** `close` is the embedded page's close button: the dialog around it belongs to the parent. */
const emit = defineEmits<{ close: [] }>();

const props = defineProps({
  meetingId: {
    type: String,
    required: false,
    default: '',
  },
  embed: {
    type: Boolean,
    required: false,
    default: false,
  },
});

// Both route params are optional (`:id?/proposals/:proposalId?`), so vue-router
// leaves them `undefined` rather than empty when they are absent — reaching
// `/meetings/<id>/proposals` with no proposal selected used to blow up the tab
// bar below on `proposalId.length`.
const route = useRoute();
const meetingId = props.embed ? props.meetingId : ((route.params.id as string | undefined) ?? '');
const proposalId = (route.params.proposalId as string | undefined) ?? '';
// The dialog's choices, read when it opens rather than listened to for as long as the page is.
const meetings = ref<MeetingId[]>([]);
const meetingsLoading = ref(false);
const meeting = getMeeting(meetingId);
const proposals = proposalCollection(meetingId);
const action = ref('');
const target = reactive({} as AgendaProposalId);
const router = useRouter();
const attachmentUploader = ref<InstanceType<typeof AttachmentUploader> | null>(null);
const selected = computed({
  get: () => proposalId,
  set: (value) => {
    if (props.embed) {
      return;
    }
    if (value === selected.value) {
      void router.push({ params: { proposalId: '' } });
    } else {
      void router.push({ params: { proposalId: value } });
    }
  },
});
const dialog = computed(() => {
  return action.value === 'edit' || action.value === 'add';
});
const db = useFirestore();
const copyingProp = ref<string | null>(null);
const copyingTo = ref(null as MeetingId | null);
const copyVotables = ref(true);

function edit(proposal: any) {
  Object.assign(target, proposal);
  target.id = proposal.id;
  action.value = 'edit';
}

function add() {
  target.attachments = [];
  target.content = '';
  target.proposer = '';
  target.title = '';
  target.order = proposals.value.length - 1;
  target.activeVotable = null;
  target.speakRequests = [];
  target.id = '';
  action.value = 'add';
}

async function del(id: string) {
  const title = proposals.value.find((prop) => prop.id === id)?.title ?? '';
  const confirmed = await confirmAction({
    title: '刪除提案',
    message: `確定要刪除「${title}」嗎？它的投票案件與投票結果也會一併刪除，無法復原。`,
    confirmLabel: '刪除提案',
    danger: true,
  });
  if (!confirmed) return;

  Loading.show();
  try {
    const votables = await getDocs(rawVotableCollection(meetingId, id));
    const votableDeleteTasks = [];
    for (const votableDoc of votables.docs) {
      votableDeleteTasks.push(deleteDoc(votableDoc.ref));
    }
    await Promise.all(votableDeleteTasks);

    await deleteDoc(doc(rawProposalCollection(meetingId), id));
  } catch (e) {
    notifyError('刪除失敗', e);
    Loading.hide();
    return;
  }
  Loading.hide();
  notifySuccess('成功刪除提案');
}

async function submit() {
  if (!attachmentUploader.value?.check()) {
    return;
  }
  Loading.show();
  try {
    const data = {
      attachments: target.attachments,
      content: target.content,
      proposer: target.proposer,
      title: target.title,
    };
    if (action.value === 'edit') {
      await updateDoc(doc(db, `meetings/${meetingId}/proposals`, target.id), data);
    } else if (action.value === 'add') {
      await setDoc(doc(db, `meetings/${meetingId}/proposals`, generateRandomText(6)), {
        ...data,
        order: target.order,
        activeVotable: target.activeVotable,
        speakRequests: target.speakRequests,
      });
    }
  } catch (e) {
    notifyError('更新失敗', e);
    Loading.hide();
    return;
  }
  Loading.hide();
  action.value = '';
  notifySuccess('更新成功');
}

/** The keyboard's way of reordering: the same write as dragging. */
function move(index: number, delta: -1 | 1) {
  const [moved] = proposals.value.splice(index, 1);
  proposals.value.splice(index + delta, 0, moved!);
  void rearrange();
}

async function rearrange() {
  Loading.show();
  const tasks = [];
  try {
    for (let i = 0; i < proposals.value.length; i++) {
      // Only the proposals that actually moved: dragging one item used to rewrite all of them, and each
      // write is billed and delivered to every listener on the agenda.
      if (proposals.value[i]!.order === i) continue;
      tasks.push(
        updateDoc(doc(db, `meetings/${meetingId}/proposals`, proposals.value[i]!.id), {
          order: i,
        }),
      );
    }
    await Promise.all(tasks);
  } catch (e) {
    // Same race as ManageVotablesPage: a proposal someone else deleted is still
    // on screen. Nothing to fix, nothing to report.
    notifyError(isMissingDocument(e) ? '重新排序失敗：有提案已被其他人刪除，請確認目前順序後再試一次' : '重新排序失敗', e, {
      report: !isMissingDocument(e),
    });
    Loading.hide();
    return;
  }
  Loading.hide();
  notifySuccess('成功重新排序');
}

function addAttachments(a: string[]) {
  for (const attachment of a) {
    target.attachments.push(attachment);
  }
}

async function copy(id: string) {
  copyingProp.value = id;
  copyingTo.value = null;
  copyVotables.value = true;
  meetingsLoading.value = true;
  try {
    meetings.value = await getMeetingsOfCurrentReign();
  } catch (e) {
    notifyError('載入會議失敗', e);
  } finally {
    meetingsLoading.value = false;
  }
}

async function submitCopy() {
  if (!copyingProp.value || !copyingTo.value) return;
  Loading.show();
  try {
    const newId = generateRandomText(6);
    for (const prop of proposals.value) {
      if (prop.id !== copyingProp.value) {
        continue;
      }
      const propCopy = { ...prop };
      const toProps = rawProposalCollection(copyingTo.value.id);
      propCopy.order = (await getCountFromServer(toProps)).data().count;
      await setDoc(doc(toProps, newId), propCopy);
      break;
    }
    if (copyVotables.value) {
      Loading.show({ message: '正在複製投票案件...' });
      const tasks = [];
      const col = rawVotableCollection(copyingTo.value.id, newId);
      const docs = await getDocs(rawVotableCollection(meetingId, copyingProp.value));
      for (const votable of docs.docs) {
        tasks.push(setDoc(doc(col, generateRandomText(6)), votable.data()));
      }
      await Promise.all(tasks);
    }
    notifySuccess('複製成功');
    copyingProp.value = null;
  } catch (e) {
    notifyError('複製失敗', e);
  } finally {
    Loading.hide();
  }
}
</script>

<style scoped>
.agenda-item {
  min-width: 0;
  border-radius: var(--radius-card);
}

.agenda-picked {
  box-shadow: 0 0 0 2px var(--gold-text);
}

:deep(.agenda-content) {
  min-height: 120px;
}
</style>

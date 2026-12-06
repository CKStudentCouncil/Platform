<template>
  <q-page>
    <q-tabs v-if="!embed" align="left">
      <q-route-tab :to="'/meetings/' + meetingId" label="會議" />
      <q-route-tab :to="`/meetings/${meetingId.length == 0 ? '' : meetingId + '/'}proposals/${proposalId}`" label="提案" />
      <q-route-tab
        :disable="!selected"
        :to="`/meetings/${meetingId.length == 0 ? '' : meetingId + '/'}proposals/${proposalId.length == 0 ? '' : proposalId + '/'}votables`"
        label="投票案件"
      />
    </q-tabs>
    <span v-if="meetingId.length == 0 && !embed">請先選擇一個會議</span>
    <div v-else class="q-ma-md">
      <q-btn color="primary" icon="add" label="新增提案" style="margin-bottom: 10px" @click="add" />
      <span class="q-ml-md">提示：可以直接拖拉提案方塊以重新排序</span>
      <VueDraggable v-model="proposals" class="q-gutter-md" style="cursor: move" @update="rearrange()">
        <ProposalDisplay
          v-for="prop of proposals"
          :key="prop.id"
          :class="selected == prop.id ? 'bg-green-1' : ''"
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
      </VueDraggable>
    </div>
  </q-page>
  <q-dialog v-model="dialog" persistent>
    <q-card>
      <q-card-section>
        <h6 class="q-ma-none">{{ action == 'edit' ? '編輯' : '新增' }}提案</h6>
      </q-card-section>
      <q-card-section>
        <q-input v-model="target.title" label="標題" />
        <q-input v-model="target.proposer" label="提案人" />
        <q-input v-model="target.content" label="內容" type="textarea" />
        <div>附件：</div>
        <ListEditor v-model="target.attachments" />
        <AttachmentUploader ref="attachmentUploader" :filename-prefix="`${meeting?.name}_`" @uploaded="addAttachments" />
      </q-card-section>
      <q-card-actions align="right">
        <q-btn color="negative" flat label="取消" @click="action = ''" />
        <q-btn color="positive" flat label="確定" @click="submit()" />
      </q-card-actions>
    </q-card>
  </q-dialog>
  <q-dialog :model-value="!!copyingProp" persistent>
    <q-card>
      <q-card-section>
        <h6 class="q-ma-none">複製提案至其他會議</h6>
      </q-card-section>
      <q-card-section>
        <q-select v-model="copyingTo" :loading="meetingsLoading" :option-label="(m) => m.name" :options="meetings" label="選擇會議" />
        <q-checkbox v-model="copyVotables" label="複製投票案件" />
      </q-card-section>
      <q-card-actions align="right">
        <q-btn color="negative" flat label="取消" @click="copyingProp = null" />
        <q-btn color="positive" flat label="確定" @click="submitCopy()" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script lang="ts" setup>
import { isMissingDocument } from 'src/lib/errors/firestore-errors';
import { proposalCollection, rawProposalCollection, rawVotableCollection } from 'src/lib/models/agenda';
import { getMeeting, getMeetingsOfCurrentReign } from 'src/lib/models/meeting';
import { notifyError, notifySuccess } from 'src/lib/notify';
import { generateRandomText } from 'src/lib/text';
import type { AgendaProposalId } from 'src/lib/models/agenda';
import type { MeetingId } from 'src/lib/models/meeting';
import { useRoute, useRouter } from 'vue-router';
import { deleteDoc, doc, getCountFromServer, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { Dialog, Loading } from 'quasar';
import { useFirestore } from 'vuefire';
import { computed, reactive, ref } from 'vue';
import { VueDraggable } from 'vue-draggable-plus';
import ListEditor from 'components/ListEditor.vue';
import ProposalDisplay from 'components/ProposalDisplay.vue';
import AttachmentUploader from 'components/AttachmentUploader.vue';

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

function del(id: string) {
  Dialog.create({
    title: '刪除提案',
    message: '確定要刪除此提案嗎？',
    cancel: true,
    persistent: true,
  }).onOk(async () => {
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
  });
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

<style scoped></style>

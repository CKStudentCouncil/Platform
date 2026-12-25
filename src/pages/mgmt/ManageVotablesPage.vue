<template>
  <component :is="embed ? 'div' : QPage" :class="{ 'dialog-column': embed }">
    <q-tabs v-if="!embed" class="section-tabs" no-caps dense align="left">
      <q-route-tab :to="'/meetings/' + meetingId" label="會議" />
      <q-route-tab :to="`/meetings/${meetingId.length == 0 ? '' : meetingId + '/'}proposals/${proposalId}`" label="提案" />
      <q-route-tab
        :to="`/meetings/${meetingId.length == 0 ? '' : meetingId + '/'}proposals/${proposalId.length == 0 ? '' : proposalId + '/'}votables`"
        label="投票案件"
      />
    </q-tabs>
    <DialogHeader v-if="embed" title="管理投票案件" closable @close="emit('close')">
      <q-btn unelevated color="primary" icon="add" :label="$q.screen.lt.sm ? '新增' : '新增投票案件'" aria-label="新增投票案件" @click="add" />
    </DialogHeader>
    <EmptyState v-if="meetingId.length == 0 && !embed" icon="event" title="請先選擇一個會議">
      <q-btn unelevated color="primary" label="前往會議管理" to="/meetings" />
    </EmptyState>
    <EmptyState v-else-if="proposalId.length == 0 && !embed" icon="description" title="請先選擇一個提案">
      <q-btn unelevated color="primary" label="選擇提案" :to="`/meetings/${meetingId}/proposals`" />
    </EmptyState>
    <div v-else :class="embed ? 'dialog-body' : 'page'">
      <PageHeader v-if="!embed" title="投票案件" />

      <div class="row q-gutter-sm q-mb-md">
        <!-- In the dialog, adding sits in the header beside close. -->
        <q-btn v-if="!embed" unelevated color="primary" icon="add" label="新增投票案件" @click="add" />
        <q-btn-dropdown unelevated no-caps class="btn-tonal" icon="bolt" label="快速新增">
          <q-list>
            <q-item v-close-popup clickable @click="addLegislationVotables">
              <q-item-section>
                <q-item-label>法律投票案</q-item-label>
                <q-item-label caption>一讀、二讀、三讀共三案</q-item-label>
              </q-item-section>
            </q-item>
            <q-item v-close-popup clickable @click="addOrderVotables">
              <q-item-section>
                <q-item-label>命令投票案</q-item-label>
                <q-item-label caption>一讀一案</q-item-label>
              </q-item-section>
            </q-item>
          </q-list>
        </q-btn-dropdown>
        <q-btn unelevated class="btn-tonal" icon="ios_share" label="匯出投票結果" @click="showResults" />
      </div>
      <p v-if="votables.length > 1" class="muted">拖曳左側把手，或使用上下箭頭調整順序。</p>

      <VueDraggable v-model="votables" class="sortable-list" handle=".drag-handle" :animation="200" @update="rearrange()">
        <div v-for="(votable, index) of votables" :key="(votable as any).id" class="sortable-item">
          <div class="sortable-item__controls">
            <q-btn flat round dense icon="keyboard_arrow_up" :disable="index === 0" :aria-label="`將「${votable!.question}」上移`" @click="move(index, -1)" />
            <q-icon name="drag_indicator" class="drag-handle" aria-hidden="true" />
            <q-btn
              flat
              round
              dense
              icon="keyboard_arrow_down"
              :disable="index === votables.length - 1"
              :aria-label="`將「${votable!.question}」下移`"
              @click="move(index, 1)"
            />
          </div>
          <q-card>
            <q-card-section>
              <h3 class="doc-title">{{ votable!.question }}</h3>
              <p class="muted q-mt-sm q-mb-sm">{{ votable!.type.translation }}</p>
              <div class="row q-gutter-xs">
                <span v-for="choice of votable!.choices" :key="choice" class="status">{{ choice }}</span>
              </div>
            </q-card-section>
            <q-separator />
            <q-card-actions class="q-pa-sm">
              <q-btn flat icon="edit" label="編輯" @click="edit(votable)" />
              <q-space />
              <q-btn color="negative" flat icon="delete" label="刪除" @click="del((votable as any).id)" />
            </q-card-actions>
          </q-card>
        </div>
      </VueDraggable>
      <EmptyState v-if="!votables.length" class="surface" icon="how_to_vote" title="還沒有投票案件" hint="新增一案，或用「快速新增」帶入法律、命令的讀會流程。" />
    </div>
  </component>

  <q-dialog v-model="dialog" persistent :maximized="$q.screen.lt.sm">
    <q-card class="dialog-sheet">
      <DialogHeader :title="action == 'edit' ? '編輯投票案件' : '新增投票案件'" />
      <q-card-section class="dialog-body form-stack">
        <q-input v-model="target.question" outlined autogrow label="問題" />
        <q-select v-model="target.type" outlined :option-label="(o) => o.translation" :options="Object.values(VotableType.VALUES)" label="門檻" />
        <p class="doc-label q-mb-none">選項</p>
        <p class="muted q-ma-none">若在會後編輯選項，受刪除選項之投票結果會一併被刪除。</p>
        <div>
          <q-btn unelevated class="btn-tonal" label="加入「是／否」" @click="target.choices.push('是', '否')" />
        </div>
        <ListEditor v-model="target.choices" />
      </q-card-section>
      <q-card-actions align="right" class="dialog-actions">
        <q-btn flat label="取消" @click="action = ''" />
        <q-btn
          unelevated
          color="primary"
          :label="action == 'edit' ? '儲存' : '新增'"
          :disable="!target.question?.trim() || !target.choices?.length"
          @click="submit()"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script lang="ts" setup>
import { VueDraggable } from 'vue-draggable-plus';
import { isMissingDocument } from 'src/lib/errors/firestore-errors';
import { confirmAction } from 'src/lib/confirm';
import { rawVotableCollection, votableCollection, VotableType } from 'src/lib/models/agenda';
import { notifyError, notifySuccess } from 'src/lib/notify';
import { generateRandomText } from 'src/lib/text';
import type { Votable } from 'src/lib/models/agenda';
import { useRoute, useRouter } from 'vue-router';
import { computed, reactive, ref } from 'vue';
import { useFirestore } from 'vuefire';
import { Dialog, Loading, QPage } from 'quasar';
import { deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore';
import ListEditor from 'components/ListEditor.vue';
import PageHeader from 'components/PageHeader.vue';
import EmptyState from 'components/EmptyState.vue';
import DialogHeader from 'components/DialogHeader.vue';
import { exportVotingData } from 'src/lib/voting-export';

/** `close` is the embedded page's close button: the dialog around it belongs to the parent. */
const emit = defineEmits<{ close: [] }>();

const props = defineProps({
  meetingId: {
    type: String,
    required: false,
    default: '',
  },
  proposalId: {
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

const route = useRoute();
const meetingId = props.embed ? props.meetingId : ((route.params.id as string | undefined) ?? '');
const proposalId = props.embed ? props.proposalId : ((route.params.proposalId as string | undefined) ?? '');
// Both are needed for a path; with only one there is nothing to listen to yet.
const votables = !!meetingId && !!proposalId ? votableCollection(meetingId, proposalId) : ref([]);
const router = useRouter();
const action = ref('');
const target = reactive(
  {} as {
    id: string;
    choices: string[];
    question: string;
    order: number;
    type: VotableType;
    results: Record<string, string[]>;
  },
);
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

function edit(prop: any) {
  target.id = prop.id;
  target.question = prop.question;
  target.choices = prop.choices;
  target.order = prop.order;
  target.results = prop.results;
  target.type = prop.type;
  action.value = 'edit';
}

function add() {
  target.question = '';
  target.choices = [];
  target.order = votables.value.length;
  target.results = {};
  target.type = VotableType.Absolute;
  action.value = 'add';
}

async function addLegislationVotables() {
  target.question = '一讀：是否審理本案？';
  target.choices = ['逕付二讀', '送交法制委員會', '不予審議'];
  target.order = votables.value.length;
  target.results = {};
  target.type = VotableType.Absolute;
  action.value = 'add';
  await submit();
  target.question = '二讀：是否同意本案？';
  target.choices = ['是', '否'];
  target.order = votables.value.length + 1;
  action.value = 'add';
  await submit();
  target.question = '三讀：是否同意本案？';
  target.choices = ['是', '否'];
  target.order = votables.value.length + 1;
  action.value = 'add';
  await submit();
}

async function addOrderVotables() {
  target.question = '一讀：是否同意本案？';
  target.choices = ['是，送交行政委員會審理', '否，退回本案'];
  target.order = votables.value.length;
  target.results = {};
  target.type = VotableType.Absolute;
  action.value = 'add';
  await submit();
}

async function del(id: string) {
  const question = (votables.value as any[]).find((votable) => votable.id === id)?.question ?? '';
  const confirmed = await confirmAction({
    title: '刪除投票案件',
    message: `確定要刪除「${question}」嗎？已投的票也會一併刪除，無法復原。`,
    confirmLabel: '刪除投票案件',
    danger: true,
  });
  if (!confirmed) return;

  Loading.show();
  try {
    await deleteDoc(doc(rawVotableCollection(meetingId, proposalId), id));
  } catch (e) {
    notifyError('刪除失敗', e);
    return;
  } finally {
    Loading.hide();
  }
  notifySuccess('成功刪除投票案件');
}

async function submit() {
  Loading.show();
  try {
    const data = {
      order: target.order,
      question: target.question,
      choices: target.choices,
      results: target.results,
      // Rebuilt from `results` on every save, as `firestore.rules` reads it (class -> choice) to allow one vote per class.
      voters: Object.fromEntries(
        Object.entries(target.results).flatMap(([choice, classes]) => classes.map((clazz): [string, string] => [clazz, choice])),
      ),
      type: target.type.firebase,
    };
    if (action.value === 'edit') {
      await updateDoc(doc(db, `meetings/${meetingId}/proposals/${proposalId}/votables`, target.id), data);
    } else if (action.value === 'add') {
      await setDoc(doc(db, `meetings/${meetingId}/proposals/${proposalId}/votables`, generateRandomText(6)), data);
    }
  } catch (e) {
    notifyError('更新失敗', e);
    Loading.hide();
    return;
  }
  Loading.hide();
  action.value = '';
  notifySuccess('成功更新投票案件');
}

/** The keyboard's way of reordering: the same write as dragging. */
function move(index: number, delta: -1 | 1) {
  const list = votables.value as Votable[];
  const [moved] = list.splice(index, 1);
  list.splice(index + delta, 0, moved!);
  void rearrange();
}

async function rearrange() {
  Loading.show();
  const tasks = [];
  try {
    for (let i = 0; i < votables.value.length; i++) {
      // Only the votables that actually moved; see ManageAgendaPage.
      if ((votables.value[i] as Votable).order === i) continue;
      tasks.push(
        updateDoc(doc(db, `meetings/${meetingId}/proposals/${proposalId}/votables`, (votables.value[i] as any).id), {
          order: i,
        }),
      );
    }
    await Promise.all(tasks);
  } catch (e) {
    // The list on screen still had a votable that someone else deleted in the
    // meantime (two editors, or a phone whose listener lagged). Every other row
    // is still written, so there is nothing for us to fix and nothing to report.
    notifyError(isMissingDocument(e) ? '重新排序失敗：有投票案件已被其他人刪除，請確認目前順序後再試一次' : '重新排序失敗', e, {
      report: !isMissingDocument(e),
    });
    Loading.hide();
    return;
  }
  Loading.hide();
  notifySuccess('成功重新排序投票案件');
}

function showResults() {
  Dialog.create({
    title: '投票結果',
    message: exportVotingData(votables.value as Votable[]),
    html: true,
    ok: { label: '關閉', flat: true },
    persistent: true,
  });
}
</script>

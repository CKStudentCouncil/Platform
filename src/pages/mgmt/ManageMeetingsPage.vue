<template>
  <q-page>
    <q-tabs class="section-tabs" no-caps dense align="left">
      <q-route-tab :to="'/meetings/' + selected" label="會議" />
      <q-route-tab :disable="!selected" :to="`/meetings/${selected?.length == 0 ? '' : selected + '/'}proposals`" label="提案" />
      <q-route-tab disable label="投票案件" />
    </q-tabs>
    <div class="page">
      <PageHeader title="會議管理" :subtitle="`${reign} 屆期`">
        <q-btn unelevated color="primary" icon="add" label="新增會議" @click="add" />
        <q-btn unelevated class="btn-tonal" icon="history" label="檢視其他屆期" @click="changeReign" />
      </PageHeader>

      <q-table
        v-model:pagination="pagination"
        flat
        :columns="columns"
        :filter="filter"
        :loading="loading"
        :rows="Object.values(meetings)"
        :grid="$q.screen.lt.sm"
        class="surface actions-pinned"
        row-key="id"
      >
        <template v-slot:top-right>
          <q-input v-model="filter" debounce="300" outlined dense class="table-search" placeholder="搜尋會議" aria-label="搜尋會議">
            <template v-slot:prepend>
              <q-icon name="search" />
            </template>
          </q-input>
        </template>

        <template v-slot:body="props">
          <q-tr :class="{ 'row-selected': selected == props.row.id }" :props="props">
            <q-td v-for="col in props.cols" :key="col.name" :props="props" :class="{ 'cell-wrap': col.name === 'name' }">
              <template v-if="col.name === 'actions'">
                <div class="row-actions">
                  <q-btn unelevated dense class="btn-tonal q-px-sm" icon="description" label="提案" @click="openProposals(props.row)" />
                  <q-btn flat round icon="edit" :aria-label="`編輯 ${props.row.name}`" @click="edit(props.row)">
                    <q-tooltip>編輯</q-tooltip>
                  </q-btn>
                  <q-btn flat round icon="more_horiz" :aria-label="`${props.row.name} 的更多功能`">
                    <q-menu auto-close anchor="bottom right" self="top right">
                      <q-list>
                        <q-item v-for="entry of menu(props.row)" :key="entry.label" clickable :class="{ 'text-negative': entry.danger }" @click="entry.run()">
                          <q-item-section avatar><q-icon :name="entry.icon" /></q-item-section>
                          <q-item-section>{{ entry.label }}</q-item-section>
                        </q-item>
                      </q-list>
                    </q-menu>
                  </q-btn>
                </div>
              </template>
              <template v-else>
                <span v-if="col.name === 'name' && props.row.active" class="status status--positive q-mr-sm">開會中</span>
                {{ col.value }}
              </template>
            </q-td>
          </q-tr>
        </template>

        <template v-slot:item="props">
          <div class="col-12 q-pa-sm">
            <div class="record-card" :class="{ 'row-selected': selected == props.row.id }">
              <div class="record-card__title">
                <span v-if="props.row.active" class="status status--positive q-mr-sm">開會中</span>
                {{ props.row.name }}
              </div>
              <div class="record-card__meta">
                <span>{{ formatDateTime(props.row.start) }}</span>
                <span>{{ props.row.reign }}</span>
              </div>
              <div class="record-card__actions">
                <q-btn unelevated class="btn-tonal" icon="description" label="提案" @click="openProposals(props.row)" />
                <q-btn flat icon="edit" label="編輯" @click="edit(props.row)" />
                <q-space />
                <q-btn flat round icon="more_horiz" :aria-label="`${props.row.name} 的更多功能`">
                  <q-menu auto-close anchor="bottom right" self="top right">
                    <q-list>
                      <q-item v-for="entry of menu(props.row)" :key="entry.label" clickable :class="{ 'text-negative': entry.danger }" @click="entry.run()">
                        <q-item-section avatar><q-icon :name="entry.icon" /></q-item-section>
                        <q-item-section>{{ entry.label }}</q-item-section>
                      </q-item>
                    </q-list>
                  </q-menu>
                </q-btn>
              </div>
              <q-separator />
            </div>
          </div>
        </template>

        <template v-slot:no-data>
          <EmptyState class="full-width" icon="event" title="沒有會議" :hint="filter ? '換個關鍵字試試。' : '按「新增會議」建立本屆期的第一場會議。'" />
        </template>
      </q-table>
    </div>
  </q-page>

  <q-dialog :model-value="action === 'edit' || action === 'add'" :maximized="$q.screen.lt.sm" @update:model-value="action = ''">
    <q-card class="dialog-sheet">
      <DialogHeader :title="action == 'edit' ? '編輯會議' : '新增會議'" />
      <q-card-section class="dialog-body form-stack">
        <q-input v-model="targetMeeting.name" outlined label="會議名稱" />
        <div class="row items-center q-gutter-sm">
          <span class="muted">套用範本</span>
          <q-btn
            v-for="template of nameTemplates"
            :key="template.label"
            outline
            dense
            class="q-px-sm"
            :label="template.label"
            @click="useTemplate(template)"
          />
        </div>
        <q-input v-model="targetMeeting.reign" outlined label="屆期" />
        <div class="row q-col-gutter-sm">
          <div class="col-7">
            <q-input v-model="targetMeeting.startDate" outlined stack-label type="date" label="開會日期" />
          </div>
          <div class="col-5">
            <q-input v-model="targetMeeting.startTime" outlined stack-label type="time" label="開會時間" />
          </div>
        </div>
        <div class="column">
          <q-checkbox v-model="targetMeeting.registration" label="開放註冊 (預備會議用)" />
          <q-checkbox v-model="targetMeeting.exemptFromAttendance" label="不記入出缺席 (委員會會議用)" />
          <q-checkbox :model-value="!!targetMeeting.customAttendanceBar" @update:model-value="editCustomAttendanceBar" label="自訂開會門檻" />
        </div>
        <q-input
          v-if="targetMeeting.customAttendanceBar"
          v-model.number="targetMeeting.customAttendanceBar"
          outlined
          type="number"
          min="1"
          label="開會門檻（人）"
        />
      </q-card-section>
      <q-card-actions align="right" class="dialog-actions">
        <q-btn flat label="取消" @click="action = ''" />
        <q-btn
          unelevated
          color="primary"
          :label="action == 'edit' ? '儲存' : '新增'"
          :disable="!targetMeeting.name?.trim() || !targetMeeting.startDate || !targetMeeting.startTime"
          @click="submit()"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script lang="ts" setup>
import { computed, reactive, ref } from 'vue';
import { Role } from 'app/shared/models';
import { getCurrentReign } from 'app/shared/utils';
import { getAllUsers } from 'src/lib/auth';
import { classifyClasses } from 'src/lib/attendance';
import { confirmAction } from 'src/lib/confirm';
import { formatDateTime } from 'src/lib/format';
import { rawProposalCollection, rawVotableCollection } from 'src/lib/models/agenda';
import { invalidateMeetingReportCaches, meetingCollectionOfReign, meetingConverter } from 'src/lib/models/meeting';
import { notifyError, notifySuccess } from 'src/lib/notify';
import { cleanseName, escapeHtml, generateRandomText } from 'src/lib/text';
import type { Votable } from 'src/lib/models/agenda';
import type { Meeting, MeetingId } from 'src/lib/models/meeting';
import type { DocumentData } from 'firebase/firestore';
import { deleteDoc, doc, getDocs, orderBy, query, runTransaction } from 'firebase/firestore';
import { generateMeetingPasscode, MEETING_ACCESS_VERSION } from 'app/shared/meeting-access';
import type { QTableColumn } from 'quasar';
import { date, Dialog, Loading } from 'quasar';
import { useFirestore } from 'vuefire';
import { useRoute, useRouter } from 'vue-router';
import { meetingSubject, MEETING_LOCATION, openInLawSite } from 'src/lib/law-export';
import { exportVotingData } from 'src/lib/voting-export';
import PageHeader from 'components/PageHeader.vue';
import EmptyState from 'components/EmptyState.vue';
import DialogHeader from 'components/DialogHeader.vue';

const columns = [
  { name: 'name', label: '會議名稱', field: 'name', sortable: true, align: 'left' },
  {
    name: 'start',
    label: '開會時間',
    field: 'start',
    format: (val: Date) => formatDateTime(val),
    sortable: true,
    align: 'left',
  },
  { name: 'reign', label: '屆期', field: 'reign', sortable: true, align: 'left' },
  { name: 'actions', label: '操作', field: () => '', align: 'right' },
] as QTableColumn[]; // Typescript magic requirements
const pagination = ref({ sortBy: 'start', descending: true, rowsPerPage: 20 });
const filter = ref('');
const action = ref('');

interface EditableMeeting extends MeetingId {
  startDate: string;
  startTime: string;
}

const targetMeeting = reactive({} as EditableMeeting);
const db = useFirestore();
const route = useRoute();
const router = useRouter();
const reign = ref(getCurrentReign());
const meetings = meetingCollectionOfReign(reign);
const { pending: loading } = meetings;
const selected = computed({
  get: () => route.params.id,
  set: (value) => {
    if (value === selected.value) {
      void router.push({ params: { id: '' } });
    } else {
      void router.push({ params: { id: value } });
    }
  },
});

function openProposals(row: MeetingId) {
  selected.value = row.id;
  void router.push(`/meetings/${row.id}/proposals`);
}

function menu(row: MeetingId) {
  return [
    { label: '複製請假連結', icon: 'link', run: () => void copyLink(row) },
    { label: '起草開會通知單', icon: 'mail', run: () => void exportMeetingNotice(row) },
    { label: '起草會議記錄', icon: 'history_edu', run: () => void exportMeetingRecord(row) },
    { label: '匯出出席狀況', icon: 'ios_share', run: () => void exportAttendance(row) },
    { label: '刪除會議', icon: 'delete', danger: true, run: () => void del(row) },
  ];
}

const nameTemplates = [
  { label: '常務會議', name: '第次常務會議', registration: false },
  { label: '臨時會議', name: '第次臨時會議', registration: false },
  { label: '預備會議', name: '預備會議', registration: true },
];

function useTemplate(template: (typeof nameTemplates)[number]) {
  targetMeeting.name = `${getCurrentReign()} ${template.name}`;
  if (template.registration) targetMeeting.registration = true;
}

function edit(row: any) {
  action.value = 'edit';
  targetMeeting.id = row.id;
  targetMeeting.name = row.name;
  targetMeeting.startDate = date.formatDate(row.start, 'YYYY-MM-DD');
  targetMeeting.startTime = date.formatDate(row.start, 'HH:mm');
  targetMeeting.reign = row.reign;
  targetMeeting.registration = row.registration;
  targetMeeting.exemptFromAttendance = row.exemptFromAttendance;
  targetMeeting.customAttendanceBar = row.customAttendanceBar;
}

function add() {
  action.value = 'add';
  targetMeeting.name = '';
  targetMeeting.startDate = date.formatDate(new Date(), 'YYYY-MM-DD');
  targetMeeting.startTime = date.formatDate(new Date(), 'HH:mm');
  targetMeeting.reign = getCurrentReign();
  targetMeeting.registration = false;
  targetMeeting.exemptFromAttendance = false;
  targetMeeting.customAttendanceBar = null;
}

async function submit() {
  Loading.show();
  try {
    const editing = action.value === 'edit';
    const start = date.extractDate(targetMeeting.startDate + ' ' + targetMeeting.startTime, 'YYYY-MM-DD HH:mm');
    const meetingId = editing ? targetMeeting.id : date.formatDate(start, 'YYYYMMDD') + '_' + generateRandomText(6);
    const meetingRef = doc(db, 'meetings', meetingId).withConverter(meetingConverter);
    const checkInRef = doc(db, 'meetingCheckIns', meetingId);
    const details = {
      name: targetMeeting.name,
      start,
      reign: targetMeeting.reign,
      registration: !!targetMeeting.registration,
      exemptFromAttendance: !!targetMeeting.exemptFromAttendance,
      customAttendanceBar: targetMeeting.customAttendanceBar || null,
    };

    await runTransaction(db, async (transaction) => {
      const existingCode = editing ? (await transaction.get(checkInRef)).get('passcode') as string | undefined : undefined;
      if (!existingCode || existingCode.startsWith('reg') !== details.registration) {
        transaction.set(checkInRef, { passcode: generateMeetingPasscode(details.registration) });
      }
      if (editing) {
        transaction.update(meetingRef, details);
      } else {
        transaction.set(meetingRef.withConverter(null), {
          ...details,
          active: false,
          activeProposal: null,
          participants: [],
          signedOff: [],
          absentClasses: [],
          accessVersion: MEETING_ACCESS_VERSION,
        });
      }
    });
    action.value = '';
    invalidateMeetingReportCaches();
    notifySuccess('成功更新會議');
  } catch (e) {
    notifyError('更新失敗', e);
  } finally {
    Loading.hide();
  }
}

async function del(row: any) {
  const confirmed = await confirmAction({
    title: '刪除會議',
    message: `確定要刪除「${row.name}」嗎？它的議案、投票結果與請假紀錄會一併刪除，無法復原。`,
    confirmLabel: '刪除會議',
    danger: true,
  });
  if (!confirmed) return;

  Loading.show();
  try {
    const proposals = await getDocs(rawProposalCollection(row.id));
    for (const proposalDoc of proposals.docs) {
      const votables = await getDocs(rawVotableCollection(row.id, proposalDoc.id));
      const votableDeleteTasks = [];
      for (const votableDoc of votables.docs) {
        votableDeleteTasks.push(deleteDoc(votableDoc.ref));
      }
      await Promise.all(votableDeleteTasks);

      await deleteDoc(proposalDoc.ref);
    }

    const meetingRef = doc(db, 'meetings', row.id).withConverter(meetingConverter);
    await runTransaction(db, async (transaction) => {
      // Scheduling an absence also updates the meeting, so a concurrent change
      // forces this transaction to retry with the current class list.
      const meeting = (await transaction.get(meetingRef)).data();
      for (const clazz of meeting?.absentClasses ?? []) {
        transaction.delete(doc(meetingRef.withConverter(null), 'scheduledAbsences', clazz));
      }
      transaction.delete(doc(db, 'meetingCheckIns', row.id));
      transaction.delete(meetingRef);
    });
  } catch (e) {
    notifyError('刪除失敗', e);
    Loading.hide();
    return;
  }
  Loading.hide();
  invalidateMeetingReportCaches();
  notifySuccess('成功刪除會議');
}

async function copyLink(row: any) {
  const url = window.location.origin.replace(/\/+$/, '') + '/schedule_absence/' + row.id;
  try {
    await navigator.clipboard.writeText(url);
    notifySuccess('已複製請假連結');
  } catch (e) {
    notifyError('複製失敗', e);
  }
}

async function getAttendanceData(meeting: Meeting) {
  const accounts = await getAllUsers();
  return { ...classifyClasses(accounts, meeting), accounts };
}

// The class names below come from users' `clazz` custom claims, which are not
// guaranteed to be plain class numbers, and the dialog renders its message as
// HTML, so each value is escaped to be shown as text and never parsed as markup.
async function exportAttendance(meeting: Meeting) {
  Loading.show();
  try {
    const data = await getAttendanceData(meeting);
    Dialog.create({
      title: '出席狀況',
      message: `
      <p>出席：${data.attended.sort().map(escapeHtml).join('、')}；共 ${data.attended.length} 人</p>
      <p>請假：${data.scheduledAbsence.sort().map(escapeHtml).join('、')}；共 ${data.scheduledAbsence.length} 人</p>
      <p>缺席：${data.absent.sort().map(escapeHtml).join('、')}；共 ${data.absent.length} 人</p>
    `,
      ok: { label: '關閉', flat: true },
      persistent: true,
      html: true,
    });
  } catch (e) {
    notifyError('匯出失敗', e);
  } finally {
    Loading.hide();
  }
}

/** One proposal as the notice and the record both list it: number and title, proposer, statement. */
function proposalEntryHtml(count: number, proposal: DocumentData): string {
  const contentHtml = (proposal.content ?? '未填寫').replace(/\n/g, '<br>');
  const proposerHtml = (proposal.proposer ?? '未填寫').replace(/\n/g, '<br>');
  return (
    `<div style="font-size: medium">${count}. ${proposal.title}</font></div>` +
    `<div style="font-size: small">提案人：${proposerHtml}</font></div>` +
    `<div style="font-size: small">提案說明：<br />${contentHtml}</font></div>`
  );
}

async function getVotables(meetingId: string, proposalId: string): Promise<Votable[]> {
  const snapshot = await getDocs(query(rawVotableCollection(meetingId, proposalId), orderBy('order')));
  return snapshot.docs.flatMap((entry) => {
    const votable = entry.data();
    return votable ? [votable] : [];
  });
}

async function exportMeetingRecord(meeting: MeetingId) {
  Loading.show({ message: '正在取得出席資料' });
  try {
    const data = await getAttendanceData(meeting);
    let proposals = '';
    let votables = '';
    let count = 0;
    const attachments = [];
    Loading.show({ message: '正在取得提案資料' });
    for (const proposal of (await getDocs(query(rawProposalCollection(meeting.id), orderBy('order')))).docs) {
      count++;
      const proposalData = proposal.data();
      const title = proposalData.title;
      proposals += proposalEntryHtml(count, proposalData);
      Loading.show({ message: '正在取得投票資料 - ' + title });
      votables += `<div style="font-size: medium">${count}. ${title}</font></div>`;
      votables += exportVotingData(await getVotables(meeting.id, proposal.id));
      if (proposalData.attachments.length > 0) {
        attachments.push({
          urls: proposalData.attachments,
          description: `「${title}」關係文書附件`,
        });
      }
    }
    const content = `
<div style="font-size: medium">一、出席狀況：</font></div>
<div style="font-size: medium">1. 出席：${data.attended.sort().join('、')}；共 ${data.attended.length} 人</font></div>
<div style="font-size: medium">2. 請假：${data.scheduledAbsence.sort().join('、')}；共 ${data.scheduledAbsence.length} 人</font></div>
<div style="font-size: medium">3. 缺席：${data.absent.sort().join('、')}；共 ${data.absent.length} 人</font></div>
<div style="font-size: medium">二、議案與決議</font></div>
<div style="font-size: medium">(一) 議案順序：</font></div>
${proposals}
<div style="font-size: medium">(二) 議案決議</font></div>
${votables}
`;
    const chairs = data.accounts.filter((u) => u.role === Role.Chair);
    const secretaries = data.accounts.filter((u) => u.role === Role.Secretary);
    await openInLawSite(
      {
        content,
        subject: meetingSubject(meeting.name),
        fromSpecific: 'Speaker',
        fromName: cleanseName(chairs[0]?.name) ?? '找不到議長',
        secretarySpecific: 'StudentCouncilSecretary',
        secretaryName: cleanseName(secretaries[0]?.name) ?? '找不到秘書',
        location: MEETING_LOCATION,
        type: 'Record',
        attachments,
        meetingTime: meeting.start.valueOf(),
      },
      '起草會議記錄',
    );
  } catch (e) {
    notifyError('匯出失敗', e);
  } finally {
    Loading.hide();
  }
}

async function exportMeetingNotice(meeting: MeetingId) {
  try {
    const accounts = await getAllUsers();
    let proposals = '';
    let count = 0;
    const attachments = [];
    Loading.show({ message: '正在取得提案資料' });
    for (const proposal of (await getDocs(query(rawProposalCollection(meeting.id), orderBy('order')))).docs) {
      count++;
      const proposalData = proposal.data();
      const title = proposalData.title;
      proposals += proposalEntryHtml(count, proposalData);
      Loading.show({ message: '正在取得投票資料 - ' + title });
      const votables = await getVotables(meeting.id, proposal.id);
      if (votables.length > 0) {
        proposals += '<div style="font-size: medium">投票案：</font></div>';
        let votableCount = 0;
        for (const votable of votables) {
          votableCount++;
          proposals += `<div style="font-size: medium">(${votableCount}) ${votable.question} (${votable.type.translation})</font></div>`;
        }
        proposals += '<div><br></div>';
      }
      if (proposalData.attachments.length > 0) {
        attachments.push({
          urls: proposalData.attachments,
          description: `「${title}」關係文書附件`,
        });
      }
    }
    const chairs = accounts.filter((u) => u.role === Role.Chair);
    const content = `
<div style="font-size: large">議程：</div>
${proposals}
<div><br></div>
<div style="font-size: medium">備註：</div>
<div style="font-size: medium">一、請尚未加入本期間班級代表LINE社群的班代盡快加入，以便聯繫及接收最新開會資訊。</div>
<div style="font-size: medium">二、班代大會為本校重要學生自治機關，請各位班級代表務必出席，不勝感激。不克出席者請請假或由同班同學代理。</div>
<div style="font-size: medium">三、任何會議資料及會議相關事宜的更動皆會發布在本會社群。</div>`;
    await openInLawSite(
      {
        content,
        subject: meetingSubject(meeting.name),
        fromSpecific: 'Speaker',
        fromName: cleanseName(chairs[0]?.name) ?? '找不到議長',
        toSpecific: ['StudentCouncilRepresentative'],
        ccSpecific: ['Chairman', 'ViceChairman', 'JudicialCommitteeMember'],
        location: MEETING_LOCATION,
        type: 'MeetingNotice',
        attachments,
        meetingTime: meeting.start.valueOf(),
      },
      '起草開會通知單',
    );
  } catch (e) {
    notifyError('匯出失敗', e);
  } finally {
    Loading.hide();
  }
}

function changeReign() {
  Dialog.create({
    title: '更改屆期',
    message: `請輸入要檢視的屆期 (例如：${getCurrentReign()})`,
    prompt: {
      model: `${reign.value}`,
      label: '屆期',
      outlined: true,
    },
    persistent: true,
    ok: { label: '檢視', unelevated: true, color: 'primary' },
    cancel: { label: '取消', flat: true, color: 'grey-8' },
  }).onOk((data) => {
    reign.value = data.trim();
  });
}

function editCustomAttendanceBar(v: boolean) {
  if (v) {
    targetMeeting.customAttendanceBar = 10;
  } else {
    targetMeeting.customAttendanceBar = null;
  }
}
</script>

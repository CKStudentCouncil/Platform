<template>
  <q-page>
    <AttendanceTabs />
    <div class="page">
      <PageHeader title="訴訟文書" :subtitle="`${getCurrentReign()} 屆期班代連續缺席名單`" />

      <q-card class="q-mb-md">
        <q-card-section>
          <p class="muted">起草文件前，請先填寫紀律委員會召集委員的班級與姓名。</p>
          <div class="row q-col-gutter-md">
            <div class="col-12 col-sm-4">
              <q-input v-model.number="requirement" outlined type="number" min="1" label="連續缺席門檻（次）" :rules="[(val) => val > 0 || '門檻必須大於 0']" />
            </div>
            <div class="col-12 col-sm-4">
              <q-input v-model="representativeClazz" outlined label="召集委員班級" inputmode="numeric" />
            </div>
            <div class="col-12 col-sm-4">
              <q-input v-model="representativeName" outlined label="召集委員姓名" />
            </div>
          </div>
        </q-card-section>
      </q-card>

      <q-table
        v-model:pagination="pagination"
        flat
        class="surface actions-pinned"
        :rows="filtered_serial_absences"
        :columns="tableColumns"
        :loading="loading"
        row-key="clazz"
        :grid="$q.screen.lt.sm"
      >
        <template v-slot:body-cell-actions="props">
          <q-td :props="props">
            <div class="row-actions">
              <q-btn flat icon="mail" label="議長函" :aria-label="`起草 ${props.row.clazz} 班議長函`" @click="exportSpeakerAdvisory([props.row])" />
              <q-btn
                unelevated
                class="btn-tonal"
                icon="gavel"
                label="訴狀"
                :aria-label="`起草 ${props.row.clazz} 班訴狀`"
                @click="exportIndictment([props.row])"
              />
            </div>
          </q-td>
        </template>

        <template v-slot:item="props">
          <div class="col-12 q-pa-sm">
            <div class="record-card surface">
              <div class="record-card__title">{{ props.row.clazz }} 班</div>
              <div class="record-card__meta"><span>連續缺席 {{ props.row.count }} 次</span></div>
              <div class="record-card__actions">
                <q-space />
                <q-btn flat icon="mail" label="議長函" @click="exportSpeakerAdvisory([props.row])" />
                <q-btn unelevated class="btn-tonal" icon="gavel" label="訴狀" @click="exportIndictment([props.row])" />
              </div>
            </div>
          </div>
        </template>

        <template v-slot:no-data>
          <EmptyState class="full-width" icon="task_alt" :title="`沒有班級連續缺席達 ${requirement || 0} 次`" />
        </template>
      </q-table>
    </div>

    <q-dialog v-model="showJsonDialog" persistent :maximized="$q.screen.lt.sm">
      <q-card class="dialog-wide dialog-sheet">
        <DialogHeader :title="dialogTitle" />

        <q-card-section class="dialog-body" v-if="showJsonContent">
          <p class="muted">已產生文件內容。按「起草」會自動複製內容，並開啟填寫頁面。</p>
          <q-input v-model="generatedJson" type="textarea" readonly outlined :rows="10" class="json-textarea" aria-label="文件內容" @click="selectAllText" />
          <q-btn class="q-mt-sm" icon="content_copy" label="手動複製" @click="copyJson" flat />
        </q-card-section>

        <q-card-actions align="right" class="dialog-actions">
          <q-btn flat label="關閉" v-close-popup />
          <q-btn unelevated label="起草" color="primary" icon-right="open_in_new" @click="copyAndOpenPage" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<script lang="ts" setup>
import AttendanceTabs from 'components/AttendanceTabs.vue';
import PageHeader from 'components/PageHeader.vue';
import EmptyState from 'components/EmptyState.vue';
import DialogHeader from 'components/DialogHeader.vue';
import { Role } from 'app/shared/models';
import { getCurrentReign } from 'app/shared/utils';
import { getAllUsers } from 'src/lib/auth';
import { consecutiveAbsences } from 'src/lib/attendance';
import { getMeetingsOfCurrentReign } from 'src/lib/models/meeting';
import { notifyError } from 'src/lib/notify';
import type { Account } from 'src/lib/models/account';
import { computed, ref } from 'vue';
import type { QTableColumn } from 'quasar';
import { copyToClipboard, date, Loading, Notify } from 'quasar';

const tableColumns: QTableColumn[] = [
  { name: 'clazz', label: '班級', field: 'clazz', sortable: true, align: 'left' },
  { name: 'count', label: '連續缺席次數', field: 'count', sortable: true, align: 'left', format: (val: number) => `${val} 次` },
  { name: 'actions', label: '操作', field: 'actions', align: 'right' },
];

const accounts = ref(null as Account[] | null);
const loading = ref(true);
const pagination = ref({ sortBy: 'count', descending: true, rowsPerPage: 20 });
const streaks = ref<Record<string, number>>({});
const requirement = ref(3);

const representativeClazz = ref('');
const representativeName = ref('');

const showJsonDialog = ref(false);
const showJsonContent = ref(true);
const dialogTitle = ref('起草文件');
const generatedJson = ref('');
const currentClazz = ref('');

interface SerialAbsenceRecord {
  clazz: string;
  count: number;
}

const serial_absences_data = computed(() => {
  return Object.entries(streaks.value)
    .map(([clazz, count]) => ({ clazz, count }))
    .sort((a, b) => b.count - a.count);
});

const filtered_serial_absences = computed<SerialAbsenceRecord[]>(() => {
  return serial_absences_data.value.filter((item) => item.count >= requirement.value);
});

function getRepresentativeInfo(clazz: string) {
  const user = accounts.value?.find((u) => u.clazz === clazz && u.role === Role.ClassRep);
  const name = user?.name || '【查無姓名】';
  return { clazz, name };
}

function selectAllText(event: Event) {
  const target = event.target as HTMLTextAreaElement;
  target.select();
}

async function copyJson() {
  try {
    await copyToClipboard(generatedJson.value);
    Notify.create({
      type: 'positive',
      message: '已複製到剪貼簿！',
      position: 'top',
      timeout: 2000,
    });
  } catch (e) {
    Notify.create({
      type: 'warning',
      message: '自動複製失敗，請手動選取文字並按 Ctrl+C 複製',
      position: 'top',
      timeout: 3000,
    });
  }
}

async function copyAndOpenPage() {
  try {
    await copyToClipboard(generatedJson.value);
    Notify.create({
      type: 'positive',
      message: '已複製！正在開啟填寫頁面...',
      position: 'top',
    });
  } catch (e) {
    Notify.create({
      type: 'warning',
      message: '無法自動複製，請手動複製後再前往',
      position: 'top',
      timeout: 3000,
    });
  }

  setTimeout(() => {
    window.open('https://law.cksc.tw/manage/document/from_template', '_blank');
    showJsonDialog.value = false;
  }, 500);
}

function getRocDate() {
  const currentYear = date.formatDate(new Date(), 'YYYY');
  const rocYear = parseInt(currentYear) - 1911;
  const datePart = date.formatDate(new Date(), 'M 月 D 日');
  return `中華民國 ${rocYear} 年 ${datePart}`;
}

function exportIndictment(records: SerialAbsenceRecord[]) {
  if (records.length !== 1) {
    notifyError('無法生成訴狀', '只能針對單一班級代表起草訴狀。請透過表格右側按鈕操作。');
    return;
  }

  const record = records[0]!;
  currentClazz.value = record.clazz;

  const repName = representativeName.value.trim();
  const repClazz = representativeClazz.value.trim();

  if (!repName || !repClazz) {
    notifyError('資料不完整', '請填寫紀律委員會召集委員的班級與姓名');
    return;
  }

  const repFull = `${repClazz}班代 ${repName}`;
  const today = getRocDate();

  Loading.show();
  try {
    const defendant = getRepresentativeInfo(record.clazz);
    const defendantList = `${defendant.clazz}班 班級代表 ${defendant.name}`;
    const subjectText = defendant.clazz;

    const lawArticle1 = '臺北市立建國高級中學班聯會班級代表行為法第7條第1項第十一款';
    const lawArticle2 = '臺北市立建國高級中學班聯會班級代表行為法第7條第2項第一款';

    const contentHTML = `
<p><strong>原告：</strong>臺北市立建國高級中學班聯會班代大會紀律委員會</p>
<p><strong>原告代表：</strong>紀律委員會召集委員 ${repFull}</p>
<p><strong>被告：</strong>${defendantList}</p>
<p><strong>附件：</strong>議長函</p>
<p><strong>起訴法條：</strong>${lawArticle2}</p>
<p><strong>根據(違反事項)：</strong>${lawArticle1}</p>
<div style="margin-top: 1em;">
  <p><strong>正文：</strong></p>
  ${record.clazz}班代連續缺席 ${record.count} 次班代大會會議，違反${lawArticle1}。
</div><br />
<div style="margin-top: 1em;">
    <p><strong>法律分析：</strong></p>
    <p>依${lawArticle2}，班代連續三次無故缺席班代大會之會議者，由議長裁示紀律委員會，並由紀律委員會向評議委員會職務法庭起訴，對班代予以停職或撤職。</p>
    <p>
        ${record.clazz}班代由於連續缺席 ${record.count} 次，故本委員會特此向評議委員會職務法庭提起對${record.clazz}班代之職務訴訟，聲請予以撤職處分。
    </p>
</div>
<div style="margin-top: 1em;">
    <p><strong>結論：</strong></p>
    <p>依${lawArticle2}，特此向評議委員會職務法庭提${record.clazz}班代之職務訴訟，聲請予以撤職處分。</p>
</div>

<div style="margin-top: 3em;">
    <p style="text-align: left;">此致</p>
    <p style="text-align: left;">臺北市立建國高級中學班聯會評議委員會 初等法庭 公鑒</p>
    <br />
    <p style="text-align: right;">紀律委員會召集委員 ${repFull}</p>
    <p style="text-align: right;">${today}</p>
</div>
`;

    const result = {
      type: 'CourtIndictment',
      fromSpecific: 'DisciplinaryCommittee',
      toSpecific: ['GeneralCourt'],
      ccSpecific: [],
      confidentiality: 'Public',
      meetingTime: Date.now(),
      subject: `${subjectText}班代職務訴訟起訴狀`,
      fromName: repName,
      fromClazz: repClazz,
      content: contentHTML,
    };

    generatedJson.value = JSON.stringify(result, null, 2);
    dialogTitle.value = `起草 ${subjectText}班 起訴書`;
    showJsonContent.value = true;

    Loading.hide();
    showJsonDialog.value = true;
  } catch (e) {
    Loading.hide();
    notifyError('起草訴狀失敗', e);
    console.error('生成起訴書時發生錯誤:', e);
  }
}

function exportSpeakerAdvisory(records: SerialAbsenceRecord[]) {
  const record = records[0]!;
  currentClazz.value = record.clazz;

  const repName = representativeName.value.trim();
  const repClazz = representativeClazz.value.trim();

  if (!repName || !repClazz) {
    notifyError('資料不完整', '請填寫紀律委員會召集委員的班級與姓名');
    return;
  }

  Loading.show();
  try {
    const contentHTML = `
<p>一、由於貴班之班級代表受職務訴訟，依據<link url="https://law.cksc.tw/legislation/SC006#8">臺北市立建國高級中學班聯會班級代表行為法第七條第5項</link>貴班應選舉一名代理班級代表。</p>
<p>二、根據臺北市立建國高級中學班聯會班級代表行為法第七條第5項，受職務訴訟之班級代表不得任代理班級代表，請貴班於選舉時留意。</p>
<p>三、選舉結束後，請將代理班級代表之聯絡資訊(姓名、電子郵件、Line ID、座號、學號)郵寄至班代大會之信箱 (cksc77th@gmail.com)，俾利後續作業進行。</p>
<p>四、倘若貴班於本會期結束前未選出代理班級代表，則視為貴班放棄於班代大會之代表席位與權利。</p>
`;

    const result = {
      type: 'Advisory',
      fromSpecific: 'Speaker',
      toSpecifive: 'Other',
      toOther: [`${record.clazz}班`],
      ccSpecific: ['DeputySpeaker', 'StudentCouncilSecretary', 'ExecutiveCommittee'],
      confidentiality: 'Public',
      subject: `請貴班選舉代理班級代表，並將代理班級代表聯絡資訊郵寄至本大會之電子郵件信箱`,
      fromName: repName,
      fromClazz: repClazz,
      content: contentHTML,
    };

    generatedJson.value = JSON.stringify(result, null, 2);
    dialogTitle.value = `起草 ${record.clazz}班 議長函`;
    showJsonContent.value = true;

    Loading.hide();
    showJsonDialog.value = true;
  } catch (e) {
    Loading.hide();
    notifyError('起草議長函失敗', e);
    console.error('生成議長函時發生錯誤:', e);
  }
}

// Read once and shared with the other attendance tabs, not listened to; reopen the tab to ask again.
Promise.all([getAllUsers(), getMeetingsOfCurrentReign()])
  .then(([users, reignMeetings]) => {
    accounts.value = users;
    streaks.value = consecutiveAbsences(users, reignMeetings);
  })
  .catch((e) => notifyError('載入資料失敗', e))
  .finally(() => (loading.value = false));
</script>

<style scoped>
.json-textarea :deep(textarea) {
  font-family: ui-monospace, 'SF Mono', Consolas, monospace;
  font-size: 13px;
}
</style>

<template>
  <q-page>
    <AttendanceTabs />
    <div class="page page--narrow">
      <PageHeader title="期末匯出" :subtitle="`${getCurrentReign()} 屆期時數與記功嘉獎表`" />
      <q-card>
        <q-card-section>
          <p class="q-mb-none">匯出一份 Excel 檔案，列出各班代的姓名、班級、座號、學號、服務時數、出席率與建議的記功嘉獎。</p>
        </q-card-section>
        <q-card-actions class="dialog-actions">
          <q-btn unelevated color="primary" class="btn-large full-width" icon="download" label="匯出 Excel" :loading="exporting" @click="exp()" />
        </q-card-actions>
      </q-card>
    </div>
  </q-page>
</template>

<script lang="ts" setup>
import AttendanceTabs from 'components/AttendanceTabs.vue';
import PageHeader from 'components/PageHeader.vue';
import { getCurrentReign } from 'app/shared/utils';
import { getAllUsers } from 'src/lib/auth';
import { awardForRate, countedMeetingCount, serviceHours } from 'src/lib/attendance';
import { getMeetingsOfCurrentReign } from 'src/lib/models/meeting';
import { notifyError, notifySuccess } from 'src/lib/notify';
import { cleanseName } from 'src/lib/text';
import { exportFile } from 'quasar';
import { ref } from 'vue';

const exporting = ref(false);

async function exp() {
  exporting.value = true;
  try {
    // The spreadsheet library is most of this page's weight, so it is fetched when the button is pressed.
    const [accounts, meetings, { default: ExcelJS }] = await Promise.all([
      getAllUsers(),
      getMeetingsOfCurrentReign({ fresh: true }),
      import('exceljs'),
    ]);
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('出席情況');
    sheet.columns = [
      { header: '姓名', key: 'name' },
      { header: '班級', key: 'clazz' },
      { header: '座號', key: 'seatNumber' },
      { header: '學號', key: 'schoolNumber' },
      { header: '服務時數', key: 'serviceHours' },
      { header: '出席率', key: 'attendanceRate', style: { numFmt: '0.00%' } },
      { header: '記功嘉獎', key: 'awardType' },
    ];
    const meetingCount = countedMeetingCount(meetings);
    for (const account of accounts.sort((a, b) => a.clazz?.localeCompare(b.clazz!) ?? 0)) {
      try {
        if (!account.clazz) continue;
        if (!account.role || account.role < 50) continue;
        const hours = serviceHours(account.clazz, meetings);
        const attendanceRate = hours / meetingCount;
        sheet.addRow({
          name: cleanseName(account.name),
          clazz: account.clazz,
          seatNumber: account.seatNumber,
          schoolNumber: account.schoolNumber,
          serviceHours: hours,
          attendanceRate,
          awardType: awardForRate(attendanceRate, account.clazz),
        });
      } catch (e) {
        notifyError('匯出中途出現錯誤，可能會有若干筆資料遺失', e);
      }
    }
    sheet.autoFilter = 'A1:G1';
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    if (exportFile('出席情況.xlsx', blob) != true) {
      notifyError('匯出失敗');
    } else {
      notifySuccess('已匯出出席情況.xlsx');
    }
  } catch (e) {
    notifyError('匯出失敗', e);
  } finally {
    exporting.value = false;
  }
}
</script>

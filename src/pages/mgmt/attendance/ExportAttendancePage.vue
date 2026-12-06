<template>
  <AttendanceTabs />
  <div class="q-ma-md">
    <q-btn color="primary" label="匯出" @click="exp()"></q-btn>
  </div>
</template>

<script lang="ts" setup>
import AttendanceTabs from 'components/AttendanceTabs.vue';
import { getAllUsers } from 'src/lib/auth';
import { awardForRate, countedMeetingCount, serviceHours } from 'src/lib/attendance';
import { getMeetingsOfCurrentReign } from 'src/lib/models/meeting';
import { notifyError } from 'src/lib/notify';
import { cleanseName } from 'src/lib/text';
import { exportFile, Loading } from 'quasar';

async function exp() {
  Loading.show();
  let accounts;
  let meetings;
  let ExcelJS;
  try {
    // The spreadsheet library is most of this page's weight, so it is fetched when the button is pressed.
    [accounts, meetings, { default: ExcelJS }] = await Promise.all([getAllUsers(), getMeetingsOfCurrentReign({ fresh: true }), import('exceljs')]);
  } catch (e) {
    // Nothing else in here catches a failed load, and the overlay above would stay up for good.
    notifyError('匯出失敗', e);
    Loading.hide();
    return;
  }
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
  }
  Loading.hide();
}
</script>

<style scoped></style>

<template>
  <q-tabs class="section-tabs" no-caps dense align="left">
    <q-route-tab label="出席時數" to="/attendance" />
    <q-route-tab label="連續缺席" to="/attendance/serial_absence" />
    <q-route-tab label="訴訟文書" to="/attendance/export_indictment" />
    <q-route-tab label="請假紀錄" to="/attendance/scheduled_absence" />
    <q-route-tab label="期末匯出" to="/attendance/export" />
  </q-tabs>
</template>

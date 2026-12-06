<template>
  <q-tabs align="left">
    <q-route-tab to="/meeting_host" label="開會" />
    <q-route-tab to="/meeting_host/passive" label="開會投影" />
    <q-route-tab v-if="meetingId" :to="`/meeting_host/${meetingId}`" label="開放簽到" />
    <q-route-tab v-if="meetingId" :to="`/meeting_host/${meetingId}/agenda`" label="審理議案" />
  </q-tabs>
  <q-tabs v-if="agenda" align="left">
    <q-route-tab v-if="meetingId" :to="`/meeting_host/${meetingId}/agenda`" label="議程" />
    <q-route-tab v-if="meetingId && proposalId" :to="`/meeting_host/${meetingId}/agenda/${proposalId}`" label="議案" />
    <q-route-tab v-if="meetingId && proposalId && votableId" :to="`/meeting_host/${meetingId}/agenda/${proposalId}/vote/${votableId}`" label="投票" />
  </q-tabs>
</template>

<script lang="ts" setup>
/**
 * The tab bars at the top of every meeting-host page. Tabs that lead into a meeting appear once its id
 * is known, and the agenda row (議程 / 議案 / 投票) appears when `agenda` is set, each tab once the
 * level it points at is known.
 */
defineProps<{
  meetingId?: string | null | undefined;
  proposalId?: string | null | undefined;
  votableId?: string | null | undefined;
  agenda?: boolean;
}>();
</script>

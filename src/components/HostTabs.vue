<template>
  <nav class="host-tabs" aria-label="主持會議">
    <q-tabs class="host-tabs__sections" align="left" no-caps dense mobile-arrows outside-arrows>
      <q-route-tab to="/meeting_host" label="開會" />
      <q-route-tab to="/meeting_host/passive" label="開會投影" />
      <q-route-tab v-if="meetingId" :to="`/meeting_host/${meetingId}`" label="開放簽到" />
      <q-route-tab v-if="meetingId" :to="`/meeting_host/${meetingId}/agenda`" label="審理議案" />
    </q-tabs>
    <q-tabs v-if="agenda" class="host-tabs__levels" align="left" no-caps dense indicator-color="primary">
      <q-route-tab v-if="meetingId" :to="`/meeting_host/${meetingId}/agenda`" label="議程" />
      <q-route-tab v-if="meetingId && proposalId" :to="`/meeting_host/${meetingId}/agenda/${proposalId}`" label="議案" />
      <q-route-tab v-if="meetingId && proposalId && votableId" :to="`/meeting_host/${meetingId}/agenda/${proposalId}/vote/${votableId}`" label="投票" />
    </q-tabs>
  </nav>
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

<style lang="scss">
.host-tabs {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  width: 100%;
  max-width: 1600px;
  margin: 0 auto;
  padding: 16px 24px 0;

  .q-tab {
    min-height: 40px;
    font-size: 15px;
  }

  .q-tab__label {
    font-weight: 600;
  }
}

.host-tabs__sections {
  max-width: 100%;
  padding: 3px;
  border-radius: 12px;
  background: var(--fill);

  .q-tab {
    min-height: 36px;
    border-radius: 9px;
    color: var(--label-2);
    transition:
      background-color var(--fast) var(--ease),
      color var(--fast) var(--ease);
  }

  .q-tab--active {
    background: var(--surface);
    color: var(--label);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.14);
  }

  .q-tab__indicator {
    display: none;
  }
}

.host-tabs__levels {
  max-width: 100%;

  .q-tab__indicator {
    height: 3px;
    border-radius: 3px;
    background: var(--gold-text);
  }
}

@media (max-width: 599px) {
  .host-tabs {
    padding: 12px 16px 0;
  }
}
</style>

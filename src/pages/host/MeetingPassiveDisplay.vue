<template>
  <q-page class="projector">
    <div class="projector__controls no-print">
      <q-btn flat round :icon="isFullscreen ? 'fullscreen_exit' : 'fullscreen'" :aria-label="isFullscreen ? '結束全螢幕' : '全螢幕'" @click="toggleFullscreen" />
      <q-btn flat icon="close" label="結束投影" to="/meeting_host" />
    </div>

    <Transition name="swap" mode="out-in">
      <!-- Keyed by stage, so that moving to another proposal or vote starts that screen afresh. -->
      <div v-if="activeMeeting" :key="`${activeProposalId ?? ''}/${activeVotableId ?? ''}`">
        <MeetingVote
          v-if="activeVotableId && activeProposalId"
          :bar="false"
          :meeting-id="activeMeeting.id"
          :proposal-id="activeProposalId"
          :votable-id="activeVotableId"
        />
        <MeetingProposal v-else-if="activeProposalId" :bar="false" :meeting-id="activeMeeting.id" :proposal-id="activeProposalId" />
        <MeetingPunchIn v-else :bar="false" :meeting-id="activeMeeting.id" />
      </div>
      <div v-else key="idle" class="projector__idle">
        <img src="/icon.png" alt="" />
        <h1>正在等待開會</h1>
      </div>
    </Transition>
  </q-page>
</template>

<script lang="ts" setup>
import { guardListener } from 'src/lib/errors/firestore-errors';
import { rawProposalCollection } from 'src/lib/models/agenda';
import { activeMeetingCollection } from 'src/lib/models/meeting';
import type { MeetingId } from 'src/lib/models/meeting';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { doc } from 'firebase/firestore';
import { useDocument } from 'vuefire';
import MeetingPunchIn from 'pages/host/MeetingPunchIn.vue';
import MeetingProposal from 'pages/host/MeetingProposal.vue';
import MeetingVote from 'pages/host/MeetingVote.vue';

// Only the running meeting, not every meeting of the reign: this page never shows any other.
const meetings = activeMeetingCollection();

const activeMeeting = ref(null as MeetingId | null | undefined);
const activeProposalId = ref(null as string | null | undefined);
const activeProposalQ = computed(() => {
  if (activeProposalId.value == null) return null;
  return doc(rawProposalCollection(activeMeeting.value!.id), activeProposalId.value);
});
const activeProposal = guardListener(useDocument(activeProposalQ), 'MeetingPassiveDisplay activeProposal');
const activeVotableId = ref(null as string | null | undefined);
watch(
  meetings,
  (meetings) => {
    let found = false;
    meetings.forEach((m) => {
      if (m && m.active) {
        activeMeeting.value = m;
        found = true;
        if (m.activeProposal) {
          activeProposalId.value = m.activeProposal;
        } else {
          activeProposalId.value = undefined;
          activeVotableId.value = undefined;
        }
      }
    });
    if (!found) {
      activeMeeting.value = undefined;
      activeProposalId.value = undefined;
      activeVotableId.value = undefined;
    }
  },
  { deep: true },
);
watch(
  activeProposal,
  (proposals) => {
    if (proposals && proposals.activeVotable) {
      activeVotableId.value = proposals.activeVotable;
    } else {
      activeVotableId.value = undefined;
    }
  },
  { deep: true },
);

const isFullscreen = ref(!!document.fullscreenElement);
const syncFullscreen = () => (isFullscreen.value = !!document.fullscreenElement);
onMounted(() => document.addEventListener('fullscreenchange', syncFullscreen));
onUnmounted(() => document.removeEventListener('fullscreenchange', syncFullscreen));

function toggleFullscreen() {
  if (document.fullscreenElement) {
    void document.exitFullscreen();
  } else {
    void document.documentElement.requestFullscreen?.();
  }
}
</script>

<style scoped>
.projector {
  position: relative;
}

/* Out of the way of the room until the operator moves to them. */
.projector__controls {
  position: fixed;
  top: 8px;
  right: 8px;
  z-index: 2000;
  display: flex;
  gap: 4px;
  padding: 4px;
  border-radius: var(--radius-card);
  background: var(--material);
  backdrop-filter: blur(16px);
  opacity: 0.65;
  transition: opacity var(--fast) var(--ease);
}

.projector__controls:hover,
.projector__controls:focus-within {
  opacity: 1;
}

.projector__idle {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 32px;
  min-height: 100vh;
}

.projector__idle img {
  width: clamp(140px, 18vw, 320px);
}

.projector__idle h1 {
  margin: 0;
  font-size: clamp(32px, 4vw, 72px);
  font-weight: 700;
}
</style>

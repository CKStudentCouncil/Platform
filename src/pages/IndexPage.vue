<template>
  <q-page class="page" :class="loggedInUser ? 'home' : 'page--narrow flex flex-center'">
    <section v-if="!loggedInUser" class="welcome">
      <img src="/icon.png" alt="建國中學班聯會會徽" width="132" height="132" class="welcome__seal" />
      <h1 class="welcome__title">建國中學班代大會<br />議事系統</h1>
      <p class="muted">簽到、發言、表決與提案，都在這裡完成。</p>
      <div class="welcome__actions">
        <q-btn unelevated color="primary" class="btn-large" icon="how_to_reg" label="加入會議" to="/punch_in" />
        <q-btn unelevated class="btn-large btn-tonal" label="登入" @click="loginDialog = true" />
      </div>
    </section>

    <template v-else>
      <PageHeader :title="greeting" :subtitle="identity" />

      <section v-if="liveMeeting" class="live surface">
        <div class="live__text">
          <span class="status status--positive"><span class="status__dot" aria-hidden="true"></span>開會中</span>
          <h2 class="doc-title q-mt-sm">{{ liveMeeting.name }}</h2>
        </div>
        <div class="live__actions">
          <q-btn v-if="role >= Role.ViceChair" unelevated color="primary" class="btn-large" icon="gavel" label="主持會議" to="/meeting_host" />
          <q-btn
            v-if="role >= Role.ClassRep"
            unelevated
            class="btn-large"
            :class="role >= Role.ViceChair ? 'btn-tonal' : 'bg-primary'"
            icon="how_to_reg"
            label="前往簽到"
            to="/punch_in"
          />
        </div>
      </section>

      <nav class="tiles" aria-label="常用功能">
        <router-link v-for="tile of tiles" :key="tile.to" :to="tile.to" class="tile surface">
          <q-icon :name="tile.icon" class="tile__icon" aria-hidden="true" />
          <span class="tile__name">{{ tile.name }}</span>
          <span class="tile__hint">{{ tile.hint }}</span>
        </router-link>
      </nav>
    </template>
  </q-page>
  <LoginDialog v-model="loginDialog" />
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { getDocs, query, where } from 'firebase/firestore';
import { Role } from 'app/shared/models';
import { MEETING_ACCESS_VERSION } from 'app/shared/meeting-access';
import { loggedInUser, loggedInUserClaims, translateRole } from 'src/lib/auth';
import { reportListenerError } from 'src/lib/errors/firestore-errors';
import { rawMeetingCollection, type MeetingId } from 'src/lib/models/meeting';
import { cleanseName } from 'src/lib/text';
import PageHeader from 'components/PageHeader.vue';
import LoginDialog from 'components/LoginDialog.vue';

defineOptions({
  name: 'IndexPage',
});

const loginDialog = ref(false);
const role = computed(() => loggedInUserClaims.role);

const greeting = computed(() => {
  const name = cleanseName(loggedInUser.value?.displayName) || loggedInUserClaims.name;
  return name ? `${name}，您好` : '您好';
});
const identity = computed(() => {
  const title = role.value ? translateRole(role.value) : '';
  const clazz = loggedInUserClaims.clazz ? `${loggedInUserClaims.clazz} 班` : '';
  return [clazz, title].filter(Boolean).join(' ');
});

const tiles = computed(() =>
  [
    { to: '/punch_in', icon: 'how_to_reg', name: '簽到', hint: '輸入簽到碼加入會議', min: Role.ClassRep },
    { to: '/proposal', icon: 'edit_note', name: '我的提案', hint: '撰寫、連署與送出提案', min: Role.OtherDepartment },
    { to: '/meeting_host', icon: 'gavel', name: '主持會議', hint: '開會、簽到、審理與表決', min: Role.ViceChair },
    { to: '/meetings', icon: 'event', name: '會議管理', hint: '建立會議與排定議程', min: Role.Secretary },
    { to: '/manage_proposals', icon: 'inventory_2', name: '提案管理', hint: '審閱收到的提案', min: Role.Secretary },
    { to: '/attendance', icon: 'fact_check', name: '出席狀況', hint: '出缺席紀錄與匯出', min: Role.Secretary },
    { to: '/accounts', icon: 'badge', name: '帳號管理', hint: '新增與維護帳號', min: Role.Chair },
    { to: '/about', icon: 'info', name: '關於', hint: '系統說明與聯絡方式', min: Role.Anonymous },
  ].filter((tile) => tile.min === Role.Anonymous || role.value >= tile.min.valueOf()),
);

// Read once, not listened to: the home page only needs to know whether a meeting is on when it is
// opened. `accessVersion` keeps the query within what the rules let a class representative read.
const meetings = rawMeetingCollection();
const liveMeeting = shallowRef<MeetingId | null>(null);
watch(
  () => !!loggedInUser.value && role.value >= Role.OtherDepartment.valueOf(),
  async (canRead) => {
    if (!canRead) {
      liveMeeting.value = null;
      return;
    }
    try {
      const snapshot = await getDocs(query(meetings, where('accessVersion', '==', MEETING_ACCESS_VERSION), where('active', '==', true)));
      liveMeeting.value = snapshot.docs[0]?.data() ?? null;
    } catch (e) {
      // A convenience card: without it the tiles below still lead everywhere.
      reportListenerError(e, 'IndexPage activeMeeting');
    }
  },
  { immediate: true },
);
</script>

<style scoped>
.welcome {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.welcome__seal {
  animation: stamp 700ms var(--ease);
}

.welcome__title {
  margin: 20px 0 8px;
  font-size: 32px;
  font-weight: 700;
  line-height: 1.45;
}

.welcome__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
  margin-top: 16px;
}

.live {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 24px;
  margin-bottom: 20px;
}

.live__text {
  min-width: 0;
}

.live__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 12px;
}

.tile {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 18px;
  color: var(--label);
  text-decoration: none;
  transition:
    transform var(--fast) var(--ease),
    box-shadow var(--fast) var(--ease);
}

.tile:hover {
  box-shadow: 0 0 0 1.5px var(--gold-text);
}

.tile:active {
  transform: scale(0.98);
}

.tile__icon {
  font-size: 28px;
  color: var(--gold-text);
  margin-bottom: 6px;
}

.tile__name {
  font-weight: 700;
  font-size: 17px;
}

.tile__hint {
  color: var(--label-2);
  font-size: 14px;
}

@media (max-width: 599px) {
  .tiles {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .welcome__title {
    font-size: 26px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .welcome__seal {
    animation: none;
  }

  .tile {
    transition: none;
  }
}
</style>

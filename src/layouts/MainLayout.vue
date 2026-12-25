<template>
  <q-layout view="hHh LpR fFf">
    <q-header v-if="!presentation" class="app-header">
      <q-toolbar class="app-header__bar">
        <q-btn flat round icon="menu" aria-label="開啟或收合選單" :aria-expanded="leftDrawerOpen" @click="leftDrawerOpen = !leftDrawerOpen" />
        <router-link to="/" class="app-brand">
          <img src="/icon.png" alt="" width="34" height="34" />
          <span class="app-brand__name">{{ $q.screen.gt.xs ? '建國中學班代大會議事系統' : '建中班代大會' }}</span>
        </router-link>
        <q-space />

        <router-link v-if="liveMeeting" to="/meeting_host" class="status status--positive app-header__live" :title="liveMeeting.name">
          <span class="status__dot" aria-hidden="true"></span>開會中
        </router-link>
        <q-btn
          v-if="fullscreenSupported && $q.screen.gt.xs"
          flat
          round
          :icon="isFullscreen ? 'fullscreen_exit' : 'fullscreen'"
          :aria-label="isFullscreen ? '結束全螢幕' : '全螢幕'"
          @click="toggleFullscreen"
        />
        <q-btn v-if="!loggedInUser" unelevated no-wrap color="primary" label="登入" @click="loginDialogOpen = true" />
        <q-btn v-else flat round :aria-label="`帳號：${displayName}`">
          <q-avatar size="34px" class="app-avatar">
            <img v-if="loggedInUser.photoURL" :src="loggedInUser.photoURL" alt="" />
            <span v-else aria-hidden="true">{{ displayName.slice(0, 1) }}</span>
          </q-avatar>
          <q-menu anchor="bottom right" self="top right" :offset="[0, 8]">
            <div class="app-account">
              <div class="app-account__name">{{ displayName }}</div>
              <div v-if="identity" class="muted">{{ identity }}</div>
            </div>
            <q-separator />
            <q-list>
              <q-item v-close-popup clickable @click="logout()">
                <q-item-section avatar>
                  <q-icon name="logout" />
                </q-item-section>
                <q-item-section>登出</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
      </q-toolbar>
    </q-header>

    <q-drawer v-if="!presentation" v-model="leftDrawerOpen" class="app-drawer" bordered show-if-above side="left" :width="256">
      <nav class="app-nav" aria-label="主選單">
        <div v-for="group of navigation" :key="group.label" class="app-nav__group">
          <div v-if="group.title" class="app-nav__heading">{{ group.title }}</div>
          <q-list>
            <q-item
              v-for="item of group.items"
              :key="item.url"
              v-ripple
              class="app-nav__item"
              active-class="app-nav__item--active"
              :to="item.url"
              :active="isActive(item)"
              :aria-current="isActive(item) ? 'page' : undefined"
            >
              <q-item-section avatar>
                <q-icon :name="item.icon" />
              </q-item-section>
              <q-item-section>{{ item.name }}</q-item-section>
            </q-item>
          </q-list>
        </div>
        <q-space />
        <div v-if="liveMeeting" class="app-nav__qr">
          <QRPasscode v-for="meeting of liveMeetings" :key="meeting.id" :meeting-id="meeting.id" compact />
        </div>
      </nav>
    </q-drawer>

    <q-page-container>
      <router-view />
      <LoginDialog v-model="loginDialogOpen" />
    </q-page-container>
  </q-layout>
</template>

<script lang="ts" setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { Role } from 'app/shared/models';
import { init, loggedInUser, loggedInUserClaims, logout, translateRole } from 'src/lib/auth';
import { guardListener } from 'src/lib/errors/firestore-errors';
import { rawMeetingCollection, type MeetingId } from 'src/lib/models/meeting';
import { useCollection } from 'vuefire';
import LoginDialog from 'components/LoginDialog.vue';
import { query, where } from 'firebase/firestore';
import QRPasscode from 'components/QRPasscode.vue';

interface NavItem {
  name: string;
  url: string;
  icon: string;
  /** Other paths that belong to this entry. */
  match?: string[];
  role?: Role;
}

init();
const route = useRoute();
const leftDrawerOpen = ref(false);
const loginDialogOpen = ref(false);
const role = computed(() => loggedInUserClaims.role);
/** The projector view takes the whole screen: no header, no drawer. */
const presentation = computed(() => route.meta.presentation === true);

const displayName = computed(() => loggedInUser.value?.displayName || loggedInUserClaims.name || '使用者');
const identity = computed(() => {
  const title = role.value ? translateRole(role.value) : '';
  const clazz = loggedInUserClaims.clazz ? `${loggedInUserClaims.clazz} 班` : '';
  return [clazz, title].filter(Boolean).join(' ');
});

const navigation = computed(() => {
  // Members check in; everyone else joins. Both are the same page, so it is listed once.
  const join: NavItem = {
    name: role.value >= Role.ClassRep.valueOf() ? '簽到' : '加入會議',
    url: '/punch_in',
    icon: 'how_to_reg',
    match: ['/punch_in', '/attendee', '/schedule_absence'],
  };
  const groups: { label: string; title?: string; items: NavItem[] }[] = [
    { label: 'home', items: [{ name: '首頁', url: '/', icon: 'home' }] },
    { label: 'meeting', title: '會議', items: [join, { name: '主持會議', url: '/meeting_host', icon: 'gavel', role: Role.ViceChair }] },
    {
      label: 'proposal',
      title: '提案',
      items: [
        { name: '我的提案', url: '/proposal', icon: 'edit_note', role: Role.OtherDepartment },
        { name: '提案管理', url: '/manage_proposals', icon: 'inventory_2', role: Role.Secretary },
      ],
    },
    {
      label: 'management',
      title: '管理',
      items: [
        { name: '會議管理', url: '/meetings', icon: 'event', role: Role.Secretary },
        { name: '出席狀況', url: '/attendance', icon: 'fact_check', role: Role.Secretary },
        { name: '帳號管理', url: '/accounts', icon: 'badge', role: Role.Chair },
        { name: '工具', url: '/tools', icon: 'construction', role: Role.Secretary },
      ],
    },
    { label: 'about', items: [{ name: '關於', url: '/about', icon: 'info' }] },
  ];
  return groups
    .map((group) => ({ ...group, items: group.items.filter((item) => item.role === undefined || role.value >= item.role.valueOf()) }))
    .filter((group) => group.items.length > 0);
});

function isActive(item: NavItem): boolean {
  if (item.url === '/') return route.path === '/';
  return (item.match ?? [item.url]).some((path) => route.path === path || route.path.startsWith(`${path}/`));
}

const fullscreenSupported = !!document.documentElement.requestFullscreen;
const isFullscreen = ref(!!document.fullscreenElement);
const syncFullscreen = () => (isFullscreen.value = !!document.fullscreenElement);
onMounted(() => document.addEventListener('fullscreenchange', syncFullscreen));
onUnmounted(() => document.removeEventListener('fullscreenchange', syncFullscreen));

function toggleFullscreen() {
  if (document.fullscreenElement) {
    void document.exitFullscreen();
  } else {
    void document.documentElement.requestFullscreen();
  }
}

// `firestore.rules` only lets a signed-in user read `meetings`, and the only
// thing this binding feeds is the "開會中" badge and the passcode block, which are
// hidden from anyone under ViceChair. Binding it unconditionally meant every anonymous
// visitor — MainLayout wraps every route, including `/` and the public cosign
// link — opened a listener the rules were always going to reject.
//
// Resolving the collection ref here rather than inside the getter matters:
// `rawMeetingCollection()` calls VueFire's `useFirestore()`, which needs to be
// inside `setup()`, whereas the getter re-runs later on every role change.
const meetingCollection = rawMeetingCollection();
const activeMeetings = guardListener(
  useCollection(computed(() => (role.value >= Role.ViceChair.valueOf() ? query(meetingCollection, where('active', '==', true)) : null))),
  'MainLayout activeMeetings',
);
const liveMeetings = computed(() => (activeMeetings.value ?? []).filter((meeting): meeting is MeetingId => !!meeting));
const liveMeeting = computed(() => (role.value >= Role.ViceChair.valueOf() ? liveMeetings.value[0] : undefined));
</script>

<style lang="scss">
.q-header.app-header {
  background: var(--material);
  color: var(--label);
  border-bottom: 1px solid var(--separator);
  backdrop-filter: blur(24px) saturate(1.6);
  -webkit-backdrop-filter: blur(24px) saturate(1.6);
}

.app-header__bar {
  min-height: 56px;
  gap: 8px;
  padding: env(safe-area-inset-top) 12px 0;
}

.app-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  color: inherit;
  text-decoration: none;
}

.app-brand__name {
  font-size: 18px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.app-header__live {
  text-decoration: none;
  min-height: 32px;
}

.app-avatar {
  background: var(--gold);
  color: var(--on-gold);
  font-weight: 700;

  .q-avatar__content {
    font-size: 16px;
  }
}

.app-account {
  padding: 12px 16px;
  min-width: 200px;
}

.app-account__name {
  font-weight: 700;
  font-size: 16px;
}

.q-layout .q-drawer--bordered {
  border-color: var(--separator);
}

.app-drawer {
  background: var(--surface);
  color: var(--label);
}

.app-nav {
  display: flex;
  flex-direction: column;
  min-height: 100%;
  padding: 8px 10px 16px;
}

.app-nav__group + .app-nav__group {
  margin-top: 10px;
}

.app-nav__heading {
  padding: 4px 12px 2px;
  color: var(--label-2);
  font-size: 13px;
  font-weight: 700;
}

.app-nav__item.q-item {
  min-height: 44px;
  border-radius: var(--radius-control);
  padding: 6px 12px;
  color: var(--label);
  font-size: 15px;
  transition: background-color var(--fast) var(--ease);

  .q-item__section--avatar {
    min-width: 36px;
    padding-right: 10px;
    color: var(--label-2);
    font-size: 20px;
  }
}

.app-nav__item.app-nav__item--active {
  background: var(--gold-tint);
  font-weight: 700;

  .q-item__section--avatar {
    color: var(--gold-text);
  }
}

.app-nav__qr {
  padding-top: 16px;
}
</style>

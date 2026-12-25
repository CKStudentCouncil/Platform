<template>
  <q-page class="page">
    <PageHeader title="帳號管理" :subtitle="loading ? '載入中' : `共 ${accounts.length} 個帳號`">
      <q-btn unelevated color="primary" icon="person_add" label="新增帳號" @click="add" />
      <q-btn unelevated class="btn-tonal" icon="group_add" label="批次新增" @click="bulkAddUser" />
      <q-btn flat color="negative" icon="group_remove" label="批次刪除" :disable="loading" @click="bulkRemoveUser" />
    </PageHeader>

    <q-table
      v-model:pagination="pagination"
      flat
      class="surface actions-pinned"
      :columns="columns"
      :filter="filter"
      :loading="loading"
      :rows="Object.values(accounts)"
      :grid="$q.screen.lt.md"
      row-key="email"
    >
      <template v-slot:top-right>
        <q-input v-model="filter" debounce="300" outlined dense class="table-search" placeholder="搜尋姓名、學號、班級" aria-label="搜尋帳號">
          <template v-slot:prepend>
            <q-icon name="search" />
          </template>
        </q-input>
      </template>

      <template v-slot:body-cell-actions="props">
        <q-td :props="props">
          <div class="row-actions">
            <q-btn flat round icon="edit" :aria-label="`編輯 ${props.row.name}`" @click="edit(props.row)">
              <q-tooltip>編輯</q-tooltip>
            </q-btn>
            <q-btn
              flat
              round
              color="negative"
              icon="delete"
              :disable="props.row.uid === ROOT_USER_ID"
              :aria-label="`刪除 ${props.row.name}`"
              @click="del(props.row)"
            >
              <q-tooltip>刪除</q-tooltip>
            </q-btn>
          </div>
        </q-td>
      </template>

      <template v-slot:item="props">
        <div class="col-12 col-sm-6 q-pa-sm">
          <div class="record-card surface">
            <div class="record-card__title">{{ props.row.name }}</div>
            <div class="record-card__meta">
              <span>{{ translateRole(props.row.role) }}</span>
              <span v-if="props.row.clazz">{{ props.row.clazz }} 班 {{ props.row.seatNumber }} 號</span>
              <span v-if="props.row.schoolNumber">學號 {{ props.row.schoolNumber }}</span>
            </div>
            <div class="record-card__meta">{{ props.row.email }}</div>
            <div class="record-card__actions">
              <q-btn unelevated class="btn-tonal" icon="edit" label="編輯" @click="edit(props.row)" />
              <q-space />
              <q-btn flat color="negative" icon="delete" label="刪除" :disable="props.row.uid === ROOT_USER_ID" @click="del(props.row)" />
            </div>
          </div>
        </div>
      </template>

      <template v-slot:no-data>
        <EmptyState class="full-width" icon="group" :title="filter ? '找不到符合的帳號' : '還沒有帳號'" :hint="filter ? '換個關鍵字試試。' : undefined" />
      </template>
    </q-table>
  </q-page>

  <q-dialog v-model="dialog" :maximized="$q.screen.lt.sm">
    <q-card class="dialog-sheet">
      <q-form class="dialog-column" @submit="submit()">
        <DialogHeader :title="action == 'add' ? '新增帳號' : '編輯帳號'" />
        <q-card-section class="dialog-body form-stack">
          <q-input v-model="targetUser.name" outlined :readonly="action == 'edit'" label="姓名" />
          <q-input v-model="targetUser.email" outlined :readonly="action == 'edit'" label="Email" type="email" />
          <q-input v-model="targetUser.schoolNumber" outlined label="學號" inputmode="numeric" />
          <div class="row q-col-gutter-sm">
            <div class="col-6"><q-input v-model="targetUser.clazz" outlined label="班級" inputmode="numeric" /></div>
            <div class="col-6"><q-input v-model="targetUser.seatNumber" outlined label="座號" inputmode="numeric" /></div>
          </div>
          <q-select v-model="targetUser.role" outlined :options="roleOptions" emit-value map-options label="身分" />
        </q-card-section>
        <q-card-actions align="right" class="dialog-actions">
          <q-btn flat label="取消" @click="action = ''" />
          <q-btn unelevated color="primary" type="submit" :label="action == 'add' ? '新增' : '儲存'" />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>

  <q-dialog v-model="removing" persistent :maximized="$q.screen.lt.sm">
    <q-card class="dialog-sheet">
      <DialogHeader title="批次刪除帳號" subtitle="勾選要刪除的帳號。預設全選，但不包含目前登入的帳號與系統管理帳號。" />
      <q-card-section class="q-pb-sm">
        <q-input v-model="removalFilter" outlined dense placeholder="搜尋姓名、學號、班級" aria-label="搜尋要刪除的帳號">
          <template v-slot:prepend>
            <q-icon name="search" />
          </template>
        </q-input>
        <div class="row items-center q-gutter-sm q-mt-xs">
          <q-btn flat dense class="q-px-sm" label="全選" @click="selectShown(true)" />
          <q-btn flat dense class="q-px-sm" label="全不選" @click="selectShown(false)" />
          <q-space />
          <span class="muted" role="status">已選 {{ removalSelection.length }} 個</span>
        </div>
      </q-card-section>
      <q-separator />
      <q-virtual-scroll v-slot="{ item }" class="removal__list" :items="removalShown" :virtual-scroll-item-size="56">
        <q-item :key="item.uid" tag="label" :disable="isProtected(item.uid)">
          <q-item-section side>
            <q-checkbox v-model="removalSelection" :val="item.uid" :disable="isProtected(item.uid)" />
          </q-item-section>
          <q-item-section>
            <q-item-label>{{ item.name }}</q-item-label>
            <q-item-label caption>{{ describeAccount(item) }}</q-item-label>
          </q-item-section>
        </q-item>
      </q-virtual-scroll>
      <q-separator />
      <q-card-actions align="right" class="dialog-actions">
        <q-btn flat label="取消" @click="removing = false" />
        <q-btn unelevated color="negative" :label="`刪除 ${removalSelection.length} 個帳號`" :disable="!removalSelection.length" @click="removeSelected()" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script lang="ts" setup>
import { computed, reactive, ref } from 'vue';
import { ASSIGNABLE_ROLES } from 'app/shared/models';
import { schoolEmailFromSchoolNumber } from 'app/shared/utils';
import { getAllUsers, invalidateUsersCache, loggedInUser, loggedInUserClaims, translateRole } from 'src/lib/auth';
import { confirmAction } from 'src/lib/confirm';
import { notifyError, notifySuccess } from 'src/lib/notify';
import type { Account } from 'src/lib/models/account';
import { useFunction } from 'boot/vuefire';
import type { QTableColumn } from 'quasar';
import { Dialog, Loading } from 'quasar';
import { useCurrentUser } from 'vuefire';
import { ROOT_USER_ID } from 'app/shared/constants';
import PageHeader from 'components/PageHeader.vue';
import EmptyState from 'components/EmptyState.vue';
import DialogHeader from 'components/DialogHeader.vue';

const columns = [
  { name: 'name', label: '姓名', field: 'name', sortable: true, align: 'left' },
  { name: 'schoolNumber', label: '學號', field: 'schoolNumber', sortable: true, align: 'left' },
  { name: 'clazz', label: '班級', field: 'clazz', sortable: true, align: 'left' },
  { name: 'seatNumber', label: '座號', field: 'seatNumber', sortable: true, align: 'left' },
  {
    name: 'role',
    label: '身分',
    field: (row) => translateRole(row.role).toLowerCase(),
    sort: (a, b, rowA, rowB) => rowA.role - rowB.role,
    sortable: true,
    align: 'left',
  },
  { name: 'email', label: 'Email', field: 'email', sortable: true, align: 'left' },
  { name: 'actions', label: '操作', field: () => '', align: 'right' },
] as QTableColumn[];
// The functions refuse a role above the caller's own, so only the roles that can be handed out are offered.
const callerRank = computed(() => (loggedInUser.value?.uid === ROOT_USER_ID ? Number.POSITIVE_INFINITY : loggedInUserClaims.role));
const roleOptions = computed(() => ASSIGNABLE_ROLES.filter((role) => role.valueOf() <= callerRank.value).map((role) => ({ label: translateRole(role), value: role })));
const loading = ref(true);
const action = ref('');
const targetUser = reactive({} as Account);
const accounts = reactive([] as Account[]);
const filter = ref('');
const pagination = ref({ sortBy: 'clazz', descending: false, rowsPerPage: 20 });
const dialog = computed({
  get: () => action.value === 'edit' || action.value === 'add',
  set: (open) => {
    if (!open) action.value = '';
  },
});
const currentUser = useCurrentUser();

async function load() {
  loading.value = true;
  accounts.length = 0; // Typescript magic
  // Every caller is `void load()` or `await load()` inside a dialog callback,
  // so a rejection here has nowhere to go but the unhandled-rejection hook —
  // which is how a callable that never got a reply (PLATFORM-G) reached Sentry
  // with no page, no stack and a spinner that never stopped.
  try {
    // This is the page that changes accounts, so it always asks the server (which also refreshes the
    // list the other pages share). Copies, so the rows it edits in place are not the shared ones.
    for (const acc of await getAllUsers({ fresh: true })) {
      accounts.push({ ...acc });
    }
  } catch (e) {
    notifyError('載入帳號失敗', e);
  } finally {
    loading.value = false;
  }
}

function edit(row: any) {
  action.value = 'edit';
  targetUser.name = row.name;
  targetUser.email = row.email;
  targetUser.schoolNumber = row.schoolNumber;
  targetUser.seatNumber = row.seatNumber;
  targetUser.clazz = row.clazz;
  targetUser.role = row.role;
  targetUser.uid = row.uid;
}

function add() {
  action.value = 'add';
  targetUser.name = '';
  targetUser.email = '';
  targetUser.schoolNumber = '';
  targetUser.seatNumber = '';
  targetUser.clazz = '';
  targetUser.role = 50;
  targetUser.uid = '';
}

function bulkAddUser() {
  Dialog.create({
    title: '批次新增帳號',
    message: '請依照CSV格式 (班級,座號,學號,姓名) 輸入，每行一筆資料，預設會將這些使用者的身分設為班代，Email為學校Google帳號',
    prompt: {
      model: '',
      type: 'textarea',
      outlined: true,
      label: '班級,座號,學號,姓名',
    },
    ok: { label: '新增', unelevated: true, color: 'primary' },
    cancel: { label: '取消', flat: true, color: 'grey-8' },
    persistent: true,
  }).onOk(async (data: any) => {
    const lines = data.split('\n');
    const users = [];
    for (const line of lines) {
      const [clazz, seatNumber, schoolNumber, name] = line.split(',');
      if (name && schoolNumber && clazz && seatNumber) {
        users.push({
          clazz,
          seatNumber,
          schoolNumber,
          name,
          email: schoolEmailFromSchoolNumber(schoolNumber),
          role: 50,
        });
      } else {
        notifyError('格式錯誤');
        return;
      }
    }
    try {
      await useFunction('bulkAddUser')(users);
    } catch (e) {
      notifyError('新增失敗', e);
      // Some of the accounts may have been created before it failed, so show what is there now.
      await load();
      return;
    }
    await load();
    notifySuccess('帳號已批次新增');
  });
}

const removing = ref(false);
const removalFilter = ref('');
const removalSelection = ref<string[]>([]);
/** The account in use and the root account cannot be deleted from here. */
const isProtected = (uid: string) => uid === currentUser.value?.uid || uid === ROOT_USER_ID;
const describeAccount = (account: Account) =>
  isProtected(account.uid)
    ? '不可刪除'
    : [translateRole(account.role), account.clazz && `${account.clazz} 班`, account.schoolNumber].filter(Boolean).join('　');
const removalShown = computed(() => {
  const needle = removalFilter.value.trim().toLowerCase();
  if (!needle) return accounts;
  return accounts.filter((a) => [a.name, a.schoolNumber, a.clazz, a.email].some((value) => value?.toLowerCase().includes(needle)));
});

/** Ticks or clears the accounts the search is showing, leaving the others as they are. */
function selectShown(selected: boolean) {
  const shown = new Set(removalShown.value.map((a) => a.uid).filter((uid) => !isProtected(uid)));
  const rest = removalSelection.value.filter((uid) => !shown.has(uid));
  removalSelection.value = selected ? [...rest, ...shown] : rest;
}

function bulkRemoveUser() {
  removalFilter.value = '';
  removalSelection.value = accounts.map((a) => a.uid).filter((uid) => !isProtected(uid));
  removing.value = true;
}

async function removeSelected() {
  const users = removalSelection.value.filter((uid) => !isProtected(uid));
  if (users.length === 0) {
    notifyError('沒有可刪除的帳號');
    return;
  }
  const confirmed = await confirmAction({
    title: `刪除 ${users.length} 個帳號`,
    message: '刪除後無法復原，這些使用者將無法再登入。',
    confirmLabel: '確定刪除',
    danger: true,
  });
  if (!confirmed) return;
  removing.value = false;

  Loading.show();
  try {
    await useFunction('bulkRemoveUser')({ users });
    removeAccountsLocally(users);
  } catch (e) {
    notifyError('刪除失敗', e);
    // Some of them may have been deleted before it failed, so only here is it worth asking again.
    await load();
    return;
  } finally {
    Loading.hide();
  }
  notifySuccess('帳號已批次刪除');
}

/** The server already did it; reflect that without listing every account again. */
function removeAccountsLocally(uids: string[]) {
  invalidateUsersCache();
  for (const uid of uids) {
    const index = accounts.findIndex((account) => account.uid === uid);
    if (index !== -1) accounts.splice(index, 1);
  }
}

async function submit() {
  Loading.show();
  const editing = action.value === 'edit';
  let succeeded = false;
  let needsReload = false;
  try {
    if (action.value === 'edit') {
      await useFunction('editUser')({
        uid: targetUser.uid,
        claims: {
          role: targetUser.role,
          schoolNumber: targetUser.schoolNumber,
          clazz: targetUser.clazz,
          seatNumber: targetUser.seatNumber,
        },
      });
      // Exactly the fields `editUser` writes, so the row matches what the server now holds.
      const row = accounts.find((account) => account.uid === targetUser.uid);
      if (row) {
        Object.assign(row, {
          role: targetUser.role,
          schoolNumber: targetUser.schoolNumber,
          clazz: targetUser.clazz,
          seatNumber: targetUser.seatNumber,
        });
      } else {
        needsReload = true;
      }
    } else if (action.value === 'add') {
      targetUser.email = targetUser.email.trim();
      await useFunction('addUser')(targetUser);
      // The new account's uid is only known to the server, so a reload is the honest way to show it.
      needsReload = true;
    }
    invalidateUsersCache();
    succeeded = true;
  } catch (e) {
    notifyError(editing ? '編輯失敗' : '新增失敗', e);
  }
  Loading.hide();
  action.value = '';
  if (needsReload) await load();
  if (succeeded) notifySuccess(editing ? '成功更新帳號' : '成功新增帳號');
}

async function del(row: any) {
  if (row.uid === ROOT_USER_ID) {
    notifyError('無法刪除 Root 使用者');
    return;
  }

  const confirmed = await confirmAction({
    title: '刪除帳號',
    message: `確定要刪除「${row.name}」的帳號嗎？刪除後無法復原。`,
    confirmLabel: '刪除帳號',
    danger: true,
  });
  if (!confirmed) return;

  Loading.show();
  try {
    await useFunction('deleteUser')({ uid: row.uid });
  } catch (e) {
    notifyError('刪除失敗', e);
    return;
  } finally {
    Loading.hide();
  }
  removeAccountsLocally([row.uid]);
  notifySuccess('成功刪除帳號');
}

void load();
</script>

<style scoped>
/* The list is what scrolls: the search above it and the footer below it stay put. */
.removal__list {
  flex: 1 1 auto;
  min-height: 0;
  max-height: 45vh;
}

@media (max-width: 599px) {
  .removal__list {
    max-height: none;
  }
}
</style>

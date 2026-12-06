<template>
  <q-page padding>
    <q-table
      :columns="columns"
      :filter="filter"
      :loading="loading"
      :rows="Object.values(accounts)"
      class="rounded-borders shadow-2"
      color="primary"
      row-key="email"
      title="帳號管理"
    >
      <template v-slot:top-right>
        <div class="row justify-end q-gutter-sm">
          <q-btn icon="add_to_photos" @click="bulkAddUser">批次新增帳號</q-btn>
          <q-btn color="negative" icon="delete" @click="bulkRemoveUser">批次刪除帳號</q-btn>
          <q-btn icon="add" @click="add">新增單一帳號</q-btn>
          <q-input v-model="filter" debounce="300" dense label="搜尋">
            <template v-slot:append>
              <q-icon name="search" />
            </template>
          </q-input>
        </div>
      </template>
      <template v-slot:body="props">
        <q-tr :props="props">
          <q-td v-for="col in props.cols" :key="col.name" :props="props">
            {{ col.value }}
          </q-td>
          <q-td key="actions" style="text-align: right">
            <q-btn class="text-yellow-9 q-ml-sm q-mr-sm" icon="edit" round @click="edit(props.row)">
              <q-tooltip>編輯</q-tooltip>
            </q-btn>
            <q-btn class="text-red q-ml-sm q-mr-sm" icon="delete" round :disable="props.row.uid === ROOT_USER_ID" @click="del(props.row)">
              <q-tooltip>刪除</q-tooltip>
            </q-btn>
          </q-td>
        </q-tr>
      </template>
    </q-table>
  </q-page>
  <q-dialog v-model="dialog">
    <q-card>
      <q-card-section>
        <h6 class="q-ma-none">編輯帳號</h6>
      </q-card-section>
      <q-card-section>
        <q-input v-model="targetUser.name" :disable="action == 'edit'" :readonly="action == 'edit'" label="姓名" />
        <q-input v-model="targetUser.email" :disable="action == 'edit'" :readonly="action == 'edit'" label="Email" />
        <q-input v-model="targetUser.schoolNumber" label="學號" />
        <q-input v-model="targetUser.clazz" label="班級" />
        <q-input v-model="targetUser.seatNumber" label="座號" />
        <q-select v-model="targetUser.role" :options="roleOptions" emit-value label="身分" />
      </q-card-section>
      <q-card-actions align="right">
        <q-btn color="negative" flat label="取消" @click="action = ''" />
        <q-btn color="primary" flat label="儲存" @click="submit()" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script lang="ts" setup>
import { computed, reactive, ref } from 'vue';
import { ASSIGNABLE_ROLES } from 'app/shared/models';
import { schoolEmailFromSchoolNumber } from 'app/shared/utils';
import { getAllUsers, invalidateUsersCache, loggedInUser, loggedInUserClaims, translateRole } from 'src/lib/auth';
import { notifyError, notifySuccess } from 'src/lib/notify';
import type { Account } from 'src/lib/models/account';
import { useFunction } from 'boot/vuefire';
import type { QTableColumn } from 'quasar';
import { Dialog, Loading } from 'quasar';
import { useCurrentUser } from 'vuefire';
import { ROOT_USER_ID } from 'app/shared/constants';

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
] as QTableColumn[];
// The functions refuse a role above the caller's own, so only the roles that can be handed out are offered.
const callerRank = computed(() => (loggedInUser.value?.uid === ROOT_USER_ID ? Number.POSITIVE_INFINITY : loggedInUserClaims.role));
const roleOptions = computed(() => ASSIGNABLE_ROLES.filter((role) => role.valueOf() <= callerRank.value).map((role) => ({ label: translateRole(role), value: role })));
const loading = ref(true);
const action = ref('');
const targetUser = reactive({} as Account);
const accounts = reactive([] as Account[]);
const filter = ref('');
const dialog = computed(() => {
  return action.value === 'edit' || action.value === 'add';
});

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
    },
    cancel: true,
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

function bulkRemoveUser() {
  const currentUid = useCurrentUser().value?.uid;
  const defaultSelected = accounts.map((a) => a.uid).filter((uid) => uid !== currentUid && uid !== ROOT_USER_ID);

  Dialog.create({
    title: '批次刪除帳號',
    message: '請勾選要刪除的帳號，預設全選除了目前登入之帳號',
    options: {
      type: 'checkbox',
      model: defaultSelected,
      items: accounts.map((a) => ({ label: a.name, value: a.uid, disable: a.uid === ROOT_USER_ID })),
    },
    cancel: true,
    persistent: true,
  }).onOk(async (data: any) => {
    const users = (Array.isArray(data) ? data : []).filter((uid) => uid !== currentUid && uid !== ROOT_USER_ID);
    if (users.length === 0) {
      notifyError('沒有可刪除的帳號');
      return;
    }

    try {
      await useFunction('bulkRemoveUser')({ users });
      removeAccountsLocally(users);
    } catch (e) {
      notifyError('刪除失敗', e);
      // Some of them may have been deleted before it failed, so only here is it worth asking again.
      await load();
      return;
    }
    notifySuccess('帳號已批次刪除');
  });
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

function del(row: any) {
  if (row.uid === ROOT_USER_ID) {
    notifyError('無法刪除 Root 使用者');
    return;
  }

  Dialog.create({
    title: '刪除帳號',
    message: '確定要刪除此帳號嗎？',
    cancel: true,
    persistent: true,
  }).onOk(async () => {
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
  });
}

void load();
</script>

<style scoped></style>

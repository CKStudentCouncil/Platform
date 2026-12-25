<template>
  <q-dialog v-model="parentValue">
    <q-card>
      <q-card-section class="dialog-head">
        <h2 class="dialog-title">{{ register ? '註冊帳號' : '登入' }}</h2>
        <q-btn v-close-popup flat round dense icon="close" aria-label="關閉" />
      </q-card-section>
      <q-card-section class="form-stack">
        <template v-if="register">
          <p class="q-ma-none muted">這場會議開放註冊。註冊後即可以班級學號登入並簽到。</p>
          <q-btn
            unelevated
            class="btn-large full-width"
            color="primary"
            icon="person_add"
            label="註冊"
            @click="
              parentValue = false;
              registerDialogOpen = true;
            "
          />
        </template>
        <template v-else>
          <q-btn
            unelevated
            class="btn-large full-width"
            color="primary"
            @click="
              login();
              parentValue = false;
            "
          >
            <span class="google-mark" aria-hidden="true">
              <svg viewBox="0 0 48 48" width="14" height="14">
                <path
                  d="M45.12 24.5c0-1.56-.14-3.06-.4-4.5H24v8.51h11.84c-.51 2.75-2.06 5.08-4.39 6.64v5.52h7.11c4.16-3.83 6.56-9.47 6.56-16.17z"
                  fill="#4285F4"
                />
                <path
                  d="M24 46c5.94 0 10.92-1.97 14.56-5.33l-7.11-5.52c-1.97 1.32-4.49 2.1-7.45 2.1-5.73 0-10.58-3.87-12.31-9.07H4.34v5.7C7.96 41.07 15.4 46 24 46z"
                  fill="#34A853"
                />
                <path
                  d="M11.69 28.18C11.25 26.86 11 25.45 11 24s.25-2.86.69-4.18v-5.7H4.34C2.85 17.09 2 20.45 2 24c0 3.55.85 6.91 2.34 9.88l7.35-5.7z"
                  fill="#FBBC05"
                />
                <path
                  d="M24 10.75c3.23 0 6.13 1.11 8.41 3.29l6.31-6.31C34.91 4.18 29.93 2 24 2 15.4 2 7.96 6.93 4.34 14.12l7.35 5.7c1.73-5.2 6.58-9.07 12.31-9.07z"
                  fill="#EA4335"
                />
              </svg>
            </span>
            使用學校 Google 帳號登入
          </q-btn>
          <q-btn
            unelevated
            class="btn-large btn-tonal full-width"
            icon="badge"
            label="使用班級學號登入"
            @click="
              parentValue = false;
              simpleLoginDialogOpen = true;
            "
          />
        </template>
      </q-card-section>
    </q-card>
  </q-dialog>

  <q-dialog v-model="simpleLoginDialogOpen">
    <q-card>
      <q-form @submit="simpleLogin">
        <q-card-section>
          <h2 class="dialog-title">使用班級學號登入</h2>
        </q-card-section>
        <q-card-section class="form-stack q-pt-none">
          <q-input
            v-model="schoolNumber"
            outlined
            autofocus
            lazy-rules
            label="學號"
            hint="八碼數字"
            inputmode="numeric"
            autocomplete="username"
            :rules="schoolNumberRule"
          />
          <q-input v-model="clazz" outlined lazy-rules label="班級" hint="例：101" inputmode="numeric" autocomplete="off" :rules="clazzRule" />
        </q-card-section>
        <q-card-actions align="right" class="dialog-actions">
          <q-btn flat label="取消" @click="simpleLoginDialogOpen = false" />
          <q-btn unelevated color="primary" type="submit" label="登入" />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>

  <q-dialog v-model="registerDialogOpen">
    <q-card>
      <q-form @submit="submitRegistration">
        <q-card-section>
          <h2 class="dialog-title">註冊帳號</h2>
        </q-card-section>
        <q-card-section class="form-stack q-pt-none">
          <q-input v-model="schoolNumber" outlined lazy-rules label="學號" hint="八碼數字" inputmode="numeric" :rules="schoolNumberRule" />
          <q-input v-model="clazz" outlined lazy-rules label="班級" hint="例：101" inputmode="numeric" :rules="clazzRule" />
          <q-input v-model="seatNumber" outlined lazy-rules label="座號" hint="例：7" inputmode="numeric" :rules="seatNumberRule" />
          <q-input v-model="name" outlined lazy-rules label="姓名" autocomplete="name" :rules="[required]" />
        </q-card-section>
        <q-card-actions align="right" class="dialog-actions">
          <q-btn flat label="取消" @click="registerDialogOpen = false" />
          <q-btn unelevated color="primary" type="submit" label="註冊" />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script lang="ts" setup>
import { schoolEmailFromSchoolNumber } from 'app/shared/utils';
import { login, loginWithCredentials } from 'src/lib/auth';
import { notifyError } from 'src/lib/notify';
import { computed, ref } from 'vue';
import { useFunction } from 'boot/vuefire';
import { Loading } from 'quasar';

const emit = defineEmits(['update:modelValue']);
const props = defineProps({
  modelValue: Boolean,
  register: Boolean,
});
const parentValue = computed({
  get() {
    return props.modelValue;
  },
  set(val) {
    emit('update:modelValue', val);
  },
});
const simpleLoginDialogOpen = ref(false);
const registerDialogOpen = ref(false);
const clazz = ref('');
const schoolNumber = ref('');
const seatNumber = ref('');
const name = ref('');
const required = (v: string) => !!v || '此欄必填';
const clazzRule = [required, (v: string) => /^[1-3][0-2][0-9]$/.test(v) || '請輸入正確的班級號碼'];
const schoolNumberRule = [required, (v: string) => /^[0-9]{8}$/.test(v) || '請輸入正確的學號'];
const seatNumberRule = [required, (v: string) => /^[1-9]?[0-9]$/.test(v) || '請輸入正確的座號 (個位數免加0)'];

// Both run from `q-form @submit`, which only fires once every rule above passes.
function simpleLogin() {
  void loginWithCredentials(schoolNumber.value, clazz.value).then(() => {
    simpleLoginDialogOpen.value = false;
  });
}

async function submitRegistration() {
  Loading.show({ message: '註冊中' });
  try {
    await useFunction('register')({
      clazz: clazz.value,
      schoolNumber: schoolNumber.value,
      seatNumber: seatNumber.value,
      name: name.value,
      email: schoolEmailFromSchoolNumber(schoolNumber.value),
    });
    registerDialogOpen.value = false;
    simpleLogin();
  } catch (e) {
    notifyError('註冊失敗', e);
  }
  Loading.hide();
}
</script>

<style scoped>
/* Google's mark on its own white disc, so it reads on the gold button. */
.google-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin-right: 10px;
  border-radius: 50%;
  background: #fff;
}
</style>

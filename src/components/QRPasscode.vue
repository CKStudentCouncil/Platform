<template>
  <figure v-if="passcode" class="qr" :class="{ 'qr--compact': compact }">
    <component
      :is="compact ? 'button' : 'div'"
      :type="compact ? 'button' : undefined"
      class="qr__code"
      :aria-label="compact ? '放大簽到 QR Code' : undefined"
      @click="compact && (expanded = true)"
    >
      <!-- eslint-disable-next-line vue/no-v-html -- `svg` is markup that `qrcode`
           generated locally from the URL below; nothing user-authored reaches it. -->
      <span class="qr__svg" role="img" aria-label="簽到 QR Code" v-html="svg"></span>
      <img alt="" class="qr__seal" src="/icon.png" />
    </component>
    <figcaption class="qr__caption">
      簽到碼
      <strong class="qr__passcode">
        <span v-for="(part, index) of passcodeParts" :key="index">{{ part }}</span>
      </strong>
    </figcaption>

    <q-dialog v-if="compact" v-model="expanded">
      <q-card class="qr-dialog dialog-sheet">
        <DialogHeader title="簽到 QR Code" closable @close="expanded = false" />
        <q-card-section class="dialog-body column items-center no-wrap">
          <div class="qr__code qr__code--dialog">
            <!-- eslint-disable-next-line vue/no-v-html -- the same locally generated markup as above -->
            <span class="qr__svg" role="img" aria-label="簽到 QR Code" v-html="svg"></span>
            <img alt="" class="qr__seal" src="/icon.png" />
          </div>
          <div class="qr__caption qr__caption--dialog">
            簽到碼
            <strong class="qr__passcode">
              <span v-for="(part, index) of passcodeParts" :key="index">{{ part }}</span>
            </strong>
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>
  </figure>
</template>

<script lang="ts" setup>
import QRCode from 'qrcode';
import { computed, ref, watchEffect } from 'vue';
import * as Sentry from '@sentry/vue';
import { doc } from 'firebase/firestore';
import { useDocument, useFirestore } from 'vuefire';
import { Role } from 'app/shared/models';
import { loggedInUser, loggedInUserClaims } from 'src/lib/auth';
import { guardListener } from 'src/lib/errors/firestore-errors';
import DialogHeader from 'components/DialogHeader.vue';

/**
 * This used to render through `@chenfengyuan/vue-qrcode`, which is written
 * entirely in the Options API — `mounted()` is what asks the `qrcode` package
 * for the markup. `@quasar/app-vite` v3 defaults `build.vueOptionsAPI` to
 * `false`, which compiles `__VUE_OPTIONS_API__` out of Vue, so `applyOptions()`
 * never runs: the wrapper's `render()` still produced the root `<svg>`, but its
 * `mounted`, `watch` and `methods` were all dropped on the floor and the
 * element stayed empty. No error was thrown anywhere, so the QR code simply
 * failed to appear.
 *
 * `qrcode` is already a direct dependency, so we call it ourselves rather than
 * turning the Options API back on for one unmaintained wrapper. The markup is
 * a `computed`-driven `ref`, which also drops the wrapper's other bug: it
 * *appended* each regeneration to the same `<svg>` instead of replacing it, so
 * every re-render stacked another copy inside the element.
 */
const props = defineProps<{
  meetingId: string;
  /** A small card for the sidebar; pressing it shows the code large. */
  compact?: boolean;
}>();

const currentHost = window.location.origin.replace(/\/+$/, '');
const screenHeight = screen.height;
const screenWidth = screen.width;
const expanded = ref(false);

const db = useFirestore();
const checkInRef = computed(() =>
  loggedInUser.value && loggedInUserClaims.role >= Role.Secretary.valueOf() ? doc(db, 'meetingCheckIns', props.meetingId) : null,
);
const checkIn = guardListener(useDocument<{ passcode: string }>(checkInRef, { reset: true }), 'QRPasscode meetingCheckIn');
const passcode = computed(() => checkIn.value?.passcode);
/** In groups of four so it can be read out and typed; the groups are spacing only, not characters. */
const passcodeParts = computed(() => passcode.value?.match(/.{1,4}/g) ?? []);

const svg = ref('');
watchEffect((onCleanup) => {
  svg.value = '';
  if (!passcode.value) return;
  // The passcode arrives from Firestore, so it can change under us while a
  // previous generation is still pending. Drop anything that lands late.
  let stale = false;
  onCleanup(() => {
    stale = true;
  });

  QRCode.toString(`${currentHost}/punch_in/${passcode.value}`, {
    type: 'svg',
    errorCorrectionLevel: 'Q',
    margin: 2,
    width: Math.min(screenWidth, screenHeight) * 0.4,
  })
    .then((markup) => {
      if (!stale) svg.value = markup;
    })
    .catch((error: unknown) => {
      // Encoding a short URL has no failure mode in practice, but letting this
      // reject on its own would put an unhandled rejection in front of Sentry
      // carrying nothing but `qrcode` internals.
      console.error('[qrcode] could not render the punch-in QR code:', error);
      Sentry.captureException(error, { tags: { handled: 'true' } });
    });
});
</script>

<style scoped>
.qr {
  margin: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

/* White behind the code in both schemes: scanners need dark modules on a light ground. */
.qr__code {
  position: relative;
  display: block;
  width: min(100%, 420px);
  aspect-ratio: 1;
  padding: 0;
  border: 0;
  border-radius: var(--radius-card);
  overflow: hidden;
  background: #fff;
}

.qr__code--dialog {
  flex: none;
  width: min(100%, 60vh, 560px);
}

button.qr__code {
  cursor: zoom-in;
  transition: transform var(--fast) var(--ease);
}

button.qr__code:active {
  transform: scale(0.97);
}

/* In the sidebar: a row, so that it fits under the menu on a laptop screen. */
.qr--compact {
  flex-direction: row;
  gap: 12px;
  padding: 8px;
  border: 1px solid var(--separator);
  border-radius: var(--radius-card);
}

.qr--compact .qr__code {
  flex: none;
  width: 72px;
  border-radius: 8px;
}

.qr__svg,
.qr__svg :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}

.qr__seal {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 18%;
  transform: translate(-50%, -50%);
}

.qr__caption {
  color: var(--label-2);
  font-size: 15px;
  text-align: center;
}

.qr__passcode {
  display: flex;
  justify-content: center;
  gap: 0.45em;
  color: var(--label);
  font-family: ui-monospace, 'Cascadia Mono', Consolas, Menlo, monospace;
  font-size: 28px;
  line-height: 1.5;
}

.qr--compact .qr__caption {
  flex: 1;
  min-width: 0;
  text-align: left;
  font-size: 13px;
}

.qr--compact .qr__passcode {
  flex-wrap: wrap;
  justify-content: flex-start;
  font-size: 15px;
}

.qr__caption--dialog {
  margin-top: 16px;
}

.qr__caption--dialog .qr__passcode {
  font-size: 36px;
}

/* Wider than other dialogs: the code is there to be scanned from a distance. */
.qr-dialog {
  width: min(600px, calc(100vw - 32px)) !important;
  max-width: 100vw !important;
}

@media (max-width: 599px) {
  .qr-dialog {
    width: 100vw !important;
  }
}
</style>

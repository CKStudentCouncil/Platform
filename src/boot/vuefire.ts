import { defineBoot } from '#q-app';
import { initializeApp } from 'firebase/app';
import { useFirebaseApp, VueFire, VueFireAuth } from 'vuefire';
import { initializeAnalytics } from 'firebase/analytics';
import type { HttpsCallable, HttpsCallableOptions } from '@firebase/functions';
import { getFunctions, httpsCallable } from '@firebase/functions';
import { configure } from 'vue-gtag';
import { FIREBASE_CONFIG, FIREBASE_REGION } from 'app/shared/constants';

const firebaseApp = initializeApp(FIREBASE_CONFIG);

// "async" is optional;
// more info on params: https://v2.quasar.dev/quasar-cli/boot-files
export default defineBoot(({ app }) => {
  initializeAnalytics(firebaseApp);
  app.use(VueFire, {
    firebaseApp,
    modules: [VueFireAuth()],
  });
  configure({
    appName: 'CKSC Platform Quasar App',
    tagId: firebaseApp.options.measurementId!,
  });
});

export function useFunction(name: string, options?: HttpsCallableOptions): HttpsCallable {
  return httpsCallable(getFunctions(useFirebaseApp(), FIREBASE_REGION), name, options);
}

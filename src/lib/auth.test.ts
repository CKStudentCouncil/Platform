import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeUser {
  uid: string;
  getIdTokenResult: () => Promise<{ claims: Record<string, unknown> }>;
}

const mocks = vi.hoisted(() => ({
  auth: {
    currentUser: null as FakeUser | null,
    setPersistence: vi.fn(),
    onAuthStateChanged: vi.fn(),
    signOut: vi.fn(),
  },
  callable: vi.fn(),
  useFunction: vi.fn(),
  getRedirectResult: vi.fn(),
  signInWithPopup: vi.fn(),
  signInWithRedirect: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  loading: { show: vi.fn(), hide: vi.fn() },
  notifySuccess: vi.fn(),
  notifyError: vi.fn(),
  event: vi.fn(),
  invalidateMeetingReportCaches: vi.fn(),
  sentry: { addBreadcrumb: vi.fn(), captureException: vi.fn(), setUser: vi.fn(), setTag: vi.fn() },
}));

vi.mock('vuefire', () => ({ useFirebaseAuth: () => mocks.auth }));
vi.mock('firebase/auth', () => ({
  browserLocalPersistence: 'local',
  GoogleAuthProvider: class GoogleAuthProvider {},
  getRedirectResult: mocks.getRedirectResult,
  signInWithPopup: mocks.signInWithPopup,
  signInWithRedirect: mocks.signInWithRedirect,
  signInWithEmailAndPassword: mocks.signInWithEmailAndPassword,
}));
vi.mock('quasar', () => ({ Loading: mocks.loading }));
vi.mock('boot/vuefire', () => ({ useFunction: mocks.useFunction }));
vi.mock('src/lib/notify', () => ({ notifySuccess: mocks.notifySuccess, notifyError: mocks.notifyError }));
vi.mock('src/lib/models/meeting', () => ({ invalidateMeetingReportCaches: mocks.invalidateMeetingReportCaches }));
vi.mock('vue-gtag', () => ({ event: mocks.event }));
vi.mock('@sentry/vue', () => mocks.sentry);

// The module keeps the signed-in user, the cache and an "already initialised" flag, so each test starts from a fresh copy.
async function load() {
  vi.resetModules();
  return import('./auth');
}

const firebaseError = (code: string) => Object.assign(new Error(`Firebase: Error (${code}).`), { code });
const userWithClaims = (uid: string, claims: Record<string, unknown>): FakeUser => ({ uid, getIdTokenResult: () => Promise.resolve({ claims }) });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.currentUser = null;
  mocks.useFunction.mockReturnValue(mocks.callable);
  mocks.auth.setPersistence.mockResolvedValue(undefined);
  mocks.getRedirectResult.mockResolvedValue(null);
  for (const method of ['log', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('translateRole', () => {
  it.each([
    [999, '管理員'],
    [1000, '管理員'],
    [200, '議長'],
    [150, '副議長'],
    [199, '副議長'],
    [100, '秘書'],
    [149, '秘書'],
    [50, '班代'],
    [99, '班代'],
    [25, '其他部門'],
    [49, '其他部門'],
    [24, '未知'],
    [0, '未知'],
    [undefined, '未知'],
  ])('%s is %s', async (role, label) => {
    const { translateRole } = await load();
    expect(translateRole(role)).toBe(label);
  });
});

describe('getAllUsers', () => {
  const accounts = [{ uid: 'u1', name: '甲', email: 'a@example.com' }];
  const MINUTE = 60 * 1000;

  beforeEach(() => {
    vi.useFakeTimers();
    mocks.callable.mockResolvedValue({ data: accounts });
    mocks.auth.currentUser = userWithClaims('caller', {});
  });

  it('asks the function once and shares the answer, handing each caller its own array', async () => {
    const { getAllUsers } = await load();
    const first = await getAllUsers();
    const second = await getAllUsers();
    expect(mocks.useFunction).toHaveBeenCalledWith('getAllUsers');
    expect(mocks.callable).toHaveBeenCalledTimes(1);
    expect(second).toEqual(accounts);
    expect(second).not.toBe(first);
  });

  it('asks again when told to, and keeps what came back', async () => {
    const { getAllUsers } = await load();
    await getAllUsers();
    await getAllUsers({ fresh: true });
    await getAllUsers();
    expect(mocks.callable).toHaveBeenCalledTimes(2);
  });

  it('asks again after five minutes', async () => {
    const { getAllUsers } = await load();
    await getAllUsers();
    vi.advanceTimersByTime(5 * MINUTE - 1);
    await getAllUsers();
    expect(mocks.callable).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await getAllUsers();
    expect(mocks.callable).toHaveBeenCalledTimes(2);
  });

  it('asks again once someone else is signed in, since the list is only for the account that fetched it', async () => {
    const { getAllUsers } = await load();
    await getAllUsers();
    mocks.auth.currentUser = userWithClaims('someone-else', {});
    await getAllUsers();
    expect(mocks.callable).toHaveBeenCalledTimes(2);
  });

  it('asks again after the cache is invalidated', async () => {
    const { getAllUsers, invalidateUsersCache } = await load();
    await getAllUsers();
    invalidateUsersCache();
    await getAllUsers();
    expect(mocks.callable).toHaveBeenCalledTimes(2);
  });

  it('does not remember a failure', async () => {
    mocks.callable.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ data: accounts });
    const { getAllUsers } = await load();
    await expect(getAllUsers()).rejects.toThrow('offline');
    expect(await getAllUsers()).toEqual(accounts);
    expect(mocks.callable).toHaveBeenCalledTimes(2);
  });
});

describe('init', () => {
  const authStateListener = () => mocks.auth.onAuthStateChanged.mock.calls[0]?.[0] as (user: FakeUser | null) => void;

  it('listens for sign-ins once, however often the layout starts it', async () => {
    const { init } = await load();
    init();
    init();
    init();
    expect(mocks.auth.onAuthStateChanged).toHaveBeenCalledTimes(1);
    expect(mocks.auth.setPersistence).toHaveBeenCalledTimes(1);
    expect(mocks.getRedirectResult).toHaveBeenCalledTimes(1);
  });

  it('follows the signed-in account, its claims and its Sentry tags', async () => {
    const { init, loggedInUser, loggedInUserClaims } = await load();
    init();
    const user = userWithClaims('u1', { role: 100, schoolNumber: '11200123', clazz: '101', seatNumber: '5', name: '王小明' });
    mocks.auth.currentUser = user;
    authStateListener()(user);
    await settle();

    expect(loggedInUser.value?.uid).toBe('u1');
    expect({ ...loggedInUserClaims }).toEqual({ role: 100, schoolNumber: '11200123', clazz: '101', seatNumber: '5', name: '王小明' });
    expect(mocks.sentry.setUser).toHaveBeenLastCalledWith({ id: 'u1', username: '11200123' });
    expect(mocks.sentry.setTag).toHaveBeenCalledWith('role', '秘書');
    expect(mocks.sentry.setTag).toHaveBeenCalledWith('clazz', '101');
  });

  it('forgets what the reports cached whenever the account changes', async () => {
    const { init, getAllUsers } = await load();
    mocks.callable.mockResolvedValue({ data: [] });
    mocks.auth.currentUser = userWithClaims('u1', {});
    init();
    await getAllUsers();
    authStateListener()(mocks.auth.currentUser);
    await getAllUsers();
    expect(mocks.callable).toHaveBeenCalledTimes(2);
    expect(mocks.invalidateMeetingReportCaches).toHaveBeenCalledTimes(1);
  });

  it('clears the claims and the Sentry user on sign-out', async () => {
    const { init, loggedInUser, loggedInUserClaims } = await load();
    init();
    const user = userWithClaims('u1', { role: 200, clazz: '101' });
    mocks.auth.currentUser = user;
    authStateListener()(user);
    await settle();
    expect(loggedInUserClaims.role).toBe(200);

    mocks.auth.currentUser = null;
    authStateListener()(null);
    await settle();
    expect(loggedInUser.value).toBeNull();
    expect({ ...loggedInUserClaims }).toEqual({ role: 0, schoolNumber: '', clazz: '', seatNumber: '', name: '' });
    expect(mocks.sentry.setUser).toHaveBeenLastCalledWith(null);
  });

  it('leaves out the Sentry username for an account without a school number', async () => {
    const { init } = await load();
    init();
    const user = userWithClaims('officer', { role: 200 });
    mocks.auth.currentUser = user;
    authStateListener()(user);
    await settle();
    expect(mocks.sentry.setUser).toHaveBeenLastCalledWith({ id: 'officer' });
  });

  it('keeps a failure outside the app (a dropped connection) to a breadcrumb', async () => {
    mocks.auth.setPersistence.mockRejectedValue(firebaseError('auth/network-request-failed'));
    const { init } = await load();
    init();
    await settle();
    expect(mocks.sentry.addBreadcrumb).toHaveBeenCalledWith(expect.objectContaining({ category: 'auth', message: 'setPersistence failed' }));
    expect(mocks.sentry.captureException).not.toHaveBeenCalled();
  });

  it('reports a failure it does not recognise', async () => {
    mocks.auth.setPersistence.mockRejectedValue(new Error('something new'));
    const { init } = await load();
    init();
    await settle();
    expect(mocks.sentry.captureException).toHaveBeenCalledWith(expect.any(Error), { tags: { handled: 'true' }, extra: { stage: 'setPersistence' } });
  });

  it('welcomes a user back from a sign-in redirect, and says nothing on an ordinary page load', async () => {
    const { init } = await load();
    init();
    await settle();
    expect(mocks.notifySuccess).not.toHaveBeenCalled();

    mocks.getRedirectResult.mockResolvedValue({ user: {} });
    const again = await load();
    again.init();
    await settle();
    expect(mocks.notifySuccess).toHaveBeenCalledWith('登入成功');
    expect(mocks.event).toHaveBeenCalledWith('login_with_google', {});
  });

  it('tells the user when a sign-in redirect failed', async () => {
    const error = firebaseError('auth/network-request-failed');
    mocks.getRedirectResult.mockRejectedValue(error);
    const { init } = await load();
    init();
    await settle();
    expect(mocks.notifyError).toHaveBeenCalledWith('登入失敗：網路連線中斷，請確認網路後再試一次', error, { report: false });
  });
});

describe('login', () => {
  it('signs in with a Google popup', async () => {
    mocks.signInWithPopup.mockResolvedValue({});
    const { login } = await load();
    login();
    await settle();
    expect(mocks.signInWithPopup).toHaveBeenCalledTimes(1);
    expect(mocks.notifySuccess).toHaveBeenCalledWith('登入成功');
    expect(mocks.event).toHaveBeenCalledWith('login_with_google', {});
    expect(mocks.loading.hide).toHaveBeenCalled();
  });

  it.each(['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported'])(
    'hands the whole tab to Google when %s, as the LINE browser needs',
    async (code) => {
      mocks.signInWithPopup.mockRejectedValue(firebaseError(code));
      mocks.signInWithRedirect.mockResolvedValue(undefined);
      const { login } = await load();
      login();
      await settle();
      expect(mocks.signInWithRedirect).toHaveBeenCalledTimes(1);
      expect(mocks.notifyError).not.toHaveBeenCalled();
    },
  );

  it('tells the user when even the redirect cannot start', async () => {
    mocks.signInWithPopup.mockRejectedValue(firebaseError('auth/popup-blocked'));
    const error = firebaseError('auth/network-request-failed');
    mocks.signInWithRedirect.mockRejectedValue(error);
    const { login } = await load();
    login();
    await settle();
    expect(mocks.notifyError).toHaveBeenCalledWith('登入失敗：網路連線中斷，請確認網路後再試一次', error, { report: false });
    expect(mocks.loading.hide).toHaveBeenCalled();
  });

  it('says nothing when the user closes the popup', async () => {
    mocks.signInWithPopup.mockRejectedValue(firebaseError('auth/popup-closed-by-user'));
    const { login } = await load();
    login();
    await settle();
    expect(mocks.notifyError).not.toHaveBeenCalled();
    expect(mocks.signInWithRedirect).not.toHaveBeenCalled();
    expect(mocks.loading.hide).toHaveBeenCalled();
  });

  it('reports a failure it does not recognise', async () => {
    const error = new Error('boom');
    mocks.signInWithPopup.mockRejectedValue(error);
    const { login } = await load();
    login();
    await settle();
    expect(mocks.notifyError).toHaveBeenCalledWith('登入失敗', error, { report: true });
  });
});

describe('loginWithCredentials', () => {
  it('signs in with the school address and the password derived from school number and class', async () => {
    mocks.signInWithEmailAndPassword.mockResolvedValue({});
    const { loginWithCredentials } = await load();
    await loginWithCredentials('11200123', '101');
    expect(mocks.signInWithEmailAndPassword).toHaveBeenCalledWith(mocks.auth, 'ck11200123@gl.ck.tp.edu.tw', 'ck$c11200123@101');
    expect(mocks.notifySuccess).toHaveBeenCalledWith('登入成功');
    expect(mocks.event).toHaveBeenCalledWith('login_with_schoolId', {});
    expect(mocks.loading.hide).toHaveBeenCalled();
  });

  it('says which of the two was wrong, without opening a Sentry issue', async () => {
    const error = firebaseError('auth/invalid-credential');
    mocks.signInWithEmailAndPassword.mockRejectedValue(error);
    const { loginWithCredentials } = await load();
    await loginWithCredentials('11200123', '999');
    expect(mocks.notifyError).toHaveBeenCalledWith('登入失敗：學號或班級錯誤', error, { report: false });
    expect(mocks.notifySuccess).not.toHaveBeenCalled();
    expect(mocks.loading.hide).toHaveBeenCalled();
  });
});

describe('logout', () => {
  it('signs out and forgets the user', async () => {
    mocks.auth.signOut.mockResolvedValue(undefined);
    const { loggedInUser, logout } = await load();
    loggedInUser.value = { uid: 'u1' } as never;
    await logout();
    expect(mocks.auth.signOut).toHaveBeenCalledTimes(1);
    expect(loggedInUser.value).toBeNull();
  });
});

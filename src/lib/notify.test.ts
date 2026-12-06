import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  notify: vi.fn(),
  event: vi.fn(),
  sentry: { addBreadcrumb: vi.fn(), captureException: vi.fn() },
}));
vi.mock('quasar', () => ({ Notify: { create: mocks.notify } }));
vi.mock('vue-gtag', () => ({ event: mocks.event }));
vi.mock('@sentry/vue', () => mocks.sentry);

import { CALLABLE_TRANSPORT_FAILURE_HINT } from './errors/function-errors';
import type { AgendaProposal } from './models/agenda';
import { notifyError, notifySpeakRequests, notifySuccess } from './notify';

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('notifySuccess', () => {
  it('shows a positive toast', () => {
    notifySuccess('成功');
    expect(mocks.notify).toHaveBeenCalledWith(expect.objectContaining({ message: '成功', color: 'positive' }));
  });
});

describe('notifyError', () => {
  it('only toasts when there is no exception to report', () => {
    notifyError('格式錯誤');
    expect(mocks.notify).toHaveBeenCalledWith(expect.objectContaining({ message: '格式錯誤', color: 'negative' }));
    expect(mocks.sentry.captureException).not.toHaveBeenCalled();
    expect(mocks.event).not.toHaveBeenCalled();
  });

  it('reports a caught failure to Sentry with the toast text as context', () => {
    const error = new Error('boom');
    notifyError('新增失敗', error);
    expect(mocks.sentry.captureException).toHaveBeenCalledWith(error, { tags: { handled: 'true' }, extra: { notification: '新增失敗' } });
    expect(mocks.event).toHaveBeenCalledWith('exception', expect.objectContaining({ description: '新增失敗: boom', fatal: false }));
    expect(mocks.sentry.addBreadcrumb).not.toHaveBeenCalled();
  });

  it('keeps a failure the app cannot fix to a breadcrumb when asked to', () => {
    notifyError('登入失敗', Object.assign(new Error('popup'), { code: 'auth/popup-blocked' }), { report: false });
    expect(mocks.sentry.captureException).not.toHaveBeenCalled();
    expect(mocks.sentry.addBreadcrumb).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'expected-failure', message: '登入失敗', data: { code: 'auth/popup-blocked', error: 'popup' } }),
    );
  });

  it('tells the user what to try, and never reports, when a callable got no reply', () => {
    const noReply = Object.assign(new Error('internal [0]'), { code: 'functions/internal' });
    notifyError('新增失敗', noReply, { report: true });
    expect(mocks.notify).toHaveBeenCalledWith(expect.objectContaining({ message: `新增失敗：${CALLABLE_TRANSPORT_FAILURE_HINT}` }));
    expect(mocks.sentry.captureException).not.toHaveBeenCalled();
    expect(mocks.sentry.addBreadcrumb).toHaveBeenCalledTimes(1);
  });

  it('does not add the hint to an ordinary failure', () => {
    notifyError('新增失敗', new Error('boom'));
    expect(mocks.notify).toHaveBeenCalledWith(expect.objectContaining({ message: '新增失敗' }));
  });
});

describe('notifySpeakRequests', () => {
  const proposal = (speakRequests: string[]) => ({ speakRequests }) as AgendaProposal;

  it('announces only the classes that asked since the last snapshot', () => {
    notifySpeakRequests(proposal(['101', '202', '303']), proposal(['101']));
    expect(mocks.notify.mock.calls.map(([options]) => options.message)).toEqual(['202 班代請求發言', '303 班代請求發言']);
  });

  it('says nothing when nothing is new', () => {
    notifySpeakRequests(proposal(['101']), proposal(['101']));
    expect(mocks.notify).not.toHaveBeenCalled();
  });

  it('says nothing on the first snapshot, when there is nothing to compare with', () => {
    notifySpeakRequests(proposal(['101']), undefined);
    notifySpeakRequests(undefined, proposal(['101']));
    expect(mocks.notify).not.toHaveBeenCalled();
  });
});

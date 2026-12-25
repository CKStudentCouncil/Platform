import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  confirmAction: vi.fn(),
  cosignProposal: vi.fn(),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
  readProposalEndorsements: vi.fn(),
  claims: { clazz: '326' },
}));

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { userId: 'owner', proposalId: 'p1' } }) }));
vi.mock('firebase/firestore', () => ({
  doc: () => ({}),
  getDoc: () => Promise.resolve({ id: 'p1', data: () => ({ title: '提案', proposer: '提案人', content: '內容' }) }),
}));
vi.mock('boot/vuefire', () => ({ useFunction: () => mocks.cosignProposal }));
vi.mock('app/shared/proposal-signing', () => ({ proposalContentForSigning: () => 'signed content' }));
vi.mock('app/shared/proposal-types', () => ({ PROPOSAL_TYPES: ['presentation'] }));
vi.mock('src/lib/auth', async () => {
  const { ref } = await import('vue');
  return { loggedInUser: ref({ uid: 'u1' }), loggedInUserClaims: mocks.claims };
});
vi.mock('src/lib/confirm', () => ({ confirmAction: mocks.confirmAction }));
vi.mock('src/lib/models/user-proposal', () => ({
  rawUserProposalCollection: () => ({}),
  readProposalEndorsements: mocks.readProposalEndorsements,
  translateProposalType: (type: string) => type,
}));
vi.mock('src/lib/notify', () => ({ notifyError: mocks.notifyError, notifySuccess: mocks.notifySuccess }));
vi.mock('components/AttachmentList.vue', () => ({ default: { render: () => null } }));
vi.mock('components/FilePreviewDialog.vue', () => ({ default: { render: () => null } }));
vi.mock('components/LoginDialog.vue', () => ({ default: { render: () => null } }));

import CoSignProposalPage from './CoSignProposalPage.vue';

const signer = { classNum: '326', name: '班代', jobTitle: '班代' };

async function mountPage() {
  const wrapper = mount(CoSignProposalPage);
  await flushPromises();
  return wrapper;
}

const cosignButton = (wrapper: Awaited<ReturnType<typeof mountPage>>) => wrapper.find('q-btn[color="primary"]');

describe('CoSignProposalPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.claims.clazz = '326';
    mocks.confirmAction.mockResolvedValue(true);
    mocks.readProposalEndorsements.mockResolvedValue([]);
  });

  it('sends one request however often the button is pressed while it is waiting', async () => {
    let answer!: (value: unknown) => void;
    mocks.cosignProposal.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const wrapper = await mountPage();

    await cosignButton(wrapper).trigger('click');
    await cosignButton(wrapper).trigger('click');
    await cosignButton(wrapper).trigger('click');
    expect(mocks.cosignProposal).toHaveBeenCalledTimes(1);

    answer({ data: { cosigners: [signer] } });
    await flushPromises();
    expect(mocks.notifySuccess).toHaveBeenCalledWith('連署成功');
    expect(mocks.notifyError).not.toHaveBeenCalled();
    expect(cosignButton(wrapper).exists()).toBe(false);
    expect(wrapper.text()).toContain('您的班級已連署此提案');
  });

  it('sends nothing when the confirmation is cancelled, and asks again on the next press', async () => {
    mocks.confirmAction.mockResolvedValueOnce(false);
    mocks.cosignProposal.mockResolvedValue({ data: { cosigners: [signer] } });
    const wrapper = await mountPage();

    await cosignButton(wrapper).trigger('click');
    await flushPromises();
    expect(mocks.cosignProposal).not.toHaveBeenCalled();

    await cosignButton(wrapper).trigger('click');
    await flushPromises();
    expect(mocks.cosignProposal).toHaveBeenCalledTimes(1);
  });

  it('answers a signature the server already holds without reporting it, and shows it', async () => {
    const error = Object.assign(new Error('您已經連署過此提案 [409]'), { code: 'functions/already-exists' });
    mocks.cosignProposal.mockRejectedValue(error);
    const wrapper = await mountPage();
    mocks.readProposalEndorsements.mockResolvedValue([signer]);

    await cosignButton(wrapper).trigger('click');
    await flushPromises();

    expect(mocks.notifyError).toHaveBeenCalledWith('您已經連署過此提案', error, { report: false });
    expect(wrapper.text()).toContain('326');
    expect(cosignButton(wrapper).exists()).toBe(false);
    expect(wrapper.text()).toContain('您的班級已連署此提案');
  });

  it('still reports any other failure', async () => {
    const error = Object.assign(new Error('INTERNAL [500]'), { code: 'functions/internal' });
    mocks.cosignProposal.mockRejectedValue(error);
    const wrapper = await mountPage();

    await cosignButton(wrapper).trigger('click');
    await flushPromises();

    expect(mocks.notifyError).toHaveBeenCalledWith('連署失敗', error);
  });

  it('lets the button be pressed again once a failed request has come back', async () => {
    mocks.cosignProposal.mockRejectedValueOnce(Object.assign(new Error('INTERNAL [500]'), { code: 'functions/internal' }));
    mocks.cosignProposal.mockResolvedValueOnce({ data: { cosigners: [signer] } });
    const wrapper = await mountPage();

    await cosignButton(wrapper).trigger('click');
    await flushPromises();
    await cosignButton(wrapper).trigger('click');
    await flushPromises();

    expect(mocks.cosignProposal).toHaveBeenCalledTimes(2);
    expect(mocks.notifySuccess).toHaveBeenCalledWith('連署成功');
  });
});

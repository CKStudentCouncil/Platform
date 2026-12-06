import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const dialog = vi.hoisted(() => {
  const onOk = vi.fn();
  return { create: vi.fn(() => ({ onOk })), onOk };
});
vi.mock('quasar', () => ({ Dialog: { create: dialog.create } }));

import { LAW_SITE_TEMPLATE_URL, meetingSubject, openInLawSite } from './law-export';

describe('meetingSubject', () => {
  it.each([
    ['79-1 第一次班代大會', '第一次班代大會'],
    ['100-2 臨時會', '臨時會'],
    ['沒有學期的會議', '沒有學期的會議'],
    ['', ''],
  ])('%s', (name, subject) => {
    expect(meetingSubject(name)).toBe(subject);
  });
});

describe('openInLawSite', () => {
  const writeText = vi.fn();
  const open = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    vi.stubGlobal('window', { open });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('copies the document as JSON and opens the law site', async () => {
    writeText.mockResolvedValue(undefined);
    await openInLawSite({ title: '通知單' }, '起草開會通知單');
    expect(writeText).toHaveBeenCalledWith('{"title":"通知單"}');
    expect(open).toHaveBeenCalledWith(LAW_SITE_TEMPLATE_URL);
    expect(dialog.create).not.toHaveBeenCalled();
  });

  it('shows the document in a dialog to copy by hand when the clipboard refuses', async () => {
    writeText.mockRejectedValue(new Error('NotAllowedError'));
    await openInLawSite({ title: '通知單' }, '起草開會通知單');
    expect(open).not.toHaveBeenCalled();
    expect(dialog.create).toHaveBeenCalledWith(expect.objectContaining({ title: '起草開會通知單', prompt: { model: '{"title":"通知單"}' } }));
  });

  it('opens the law site once the dialog is confirmed', async () => {
    writeText.mockRejectedValue(new Error('NotAllowedError'));
    await openInLawSite({}, '標題');
    expect(dialog.onOk).toHaveBeenCalledTimes(1);
    const confirm = dialog.onOk.mock.calls[0]?.[0] as () => void;
    confirm();
    expect(open).toHaveBeenCalledWith(LAW_SITE_TEMPLATE_URL);
  });
});

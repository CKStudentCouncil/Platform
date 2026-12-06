import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import AttachmentList from './AttachmentList.vue';

const attachments = ['https://example.com/a.pdf', 'javascript:alert(1)'];

describe('AttachmentList', () => {
  it('lists every attachment', () => {
    const wrapper = mount(AttachmentList, { props: { attachments } });
    expect(wrapper.findAll('q-item').map((item) => item.find('q-item-section').text())).toEqual(attachments);
  });

  it('is empty without attachments', () => {
    expect(mount(AttachmentList).findAll('q-item')).toHaveLength(0);
    expect(mount(AttachmentList, { props: { attachments: [] } }).findAll('q-item')).toHaveLength(0);
  });

  it('links to a normal attachment and never to a javascript: one', () => {
    const wrapper = mount(AttachmentList, { props: { attachments } });
    const links = wrapper.findAll('q-btn[icon="open_in_new"]').map((button) => button.attributes('href'));
    expect(links).toEqual(['https://example.com/a.pdf', undefined]);
  });

  it('asks for a preview of the attachment whose button was pressed', async () => {
    const wrapper = mount(AttachmentList, { props: { attachments } });
    await wrapper.findAll('q-btn[icon="visibility"]')[1]!.trigger('click');
    expect(wrapper.emitted('preview')).toEqual([['javascript:alert(1)']]);
  });
});

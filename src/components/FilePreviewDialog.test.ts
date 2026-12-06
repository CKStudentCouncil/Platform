import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import FilePreviewDialog from './FilePreviewDialog.vue';

const quasar = { screen: { lt: { sm: false }, height: 900 } };
const open = (modelValue: string) => mount(FilePreviewDialog, { props: { modelValue }, global: { mocks: { $q: quasar } } });

describe('FilePreviewDialog', () => {
  it('is closed while there is no URL, and open once there is', () => {
    expect(open('').find('q-dialog').attributes('model-value')).toBe('false');
    expect(open('https://example.com/a.pdf').find('q-dialog').attributes('model-value')).toBe('true');
  });

  it('previews an ordinary link as it is', () => {
    expect(open('https://example.com/a.pdf').find('iframe').attributes('src')).toBe('https://example.com/a.pdf');
  });

  it('previews a Drive link through its embeddable form', () => {
    expect(open('https://drive.google.com/file/d/abc/view?usp=sharing').find('iframe').attributes('src')).toBe(
      'https://drive.google.com/file/d/abc/preview',
    );
  });

  it('never loads a javascript: link', () => {
    const wrapper = open('javascript:alert(1)');
    expect(wrapper.find('iframe').attributes('src')).toBeUndefined();
    expect(wrapper.find('q-btn[icon="open_in_new"]').attributes('href')).toBeUndefined();
  });

  it('sizes the preview to the screen', () => {
    expect(open('https://example.com').find('iframe').attributes('height')).toBe('700');
  });

  it('empties the model and says so when closed', async () => {
    const wrapper = open('https://example.com/a.pdf');
    await wrapper.find('q-btn[icon="close"]').trigger('click');
    expect(wrapper.emitted('update:modelValue')).toEqual([['']]);
    expect(wrapper.emitted('close')).toHaveLength(1);
  });
});

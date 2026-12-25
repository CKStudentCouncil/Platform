import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { buildRegister } from 'src/lib/register';
import ClassRegister from './ClassRegister.vue';

const rows = buildRegister(['101', '102', '103'], ['101'], ['102']);

describe('ClassRegister', () => {
  it('draws one tile per class and says each status in words', () => {
    const wrapper = mount(ClassRegister, { props: { rows } });
    expect(wrapper.findAll('.seat').map((seat) => seat.attributes('aria-label'))).toEqual(['101 班，已簽到', '102 班，請假', '103 班，尚未簽到']);
  });

  it('words the status for the screen it is on', () => {
    const wrapper = mount(ClassRegister, { props: { rows, presentLabel: '已投票' } });
    expect(wrapper.findAll('.seat')[2]!.attributes('aria-label')).toBe('103 班，尚未投票');
  });

  it('offers removal of a present class only when asked to', async () => {
    const fixed = mount(ClassRegister, { props: { rows } });
    expect(fixed.findAll('button')).toHaveLength(0);

    const wrapper = mount(ClassRegister, { props: { rows, removable: true } });
    const buttons = wrapper.findAll('button');
    expect(buttons).toHaveLength(1);
    await buttons[0]!.trigger('click');
    expect(wrapper.emitted('remove')).toEqual([['101']]);
  });
});

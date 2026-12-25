import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import QuorumMeter from './QuorumMeter.vue';

const meter = (props: { present: number; required: number; total?: number }) => mount(QuorumMeter, { props });

describe('QuorumMeter', () => {
  it('says how many more are needed until the threshold is reached', () => {
    expect(meter({ present: 4, required: 6, total: 30 }).text()).toContain('還差 2 人');
    expect(meter({ present: 6, required: 6, total: 30 }).text()).toContain('已達法定開會人數門檻');
  });

  it('scales the bar to the membership and marks the threshold on it', () => {
    const wrapper = meter({ present: 15, required: 6, total: 30 });
    expect(wrapper.find('[role="progressbar"]').attributes('aria-valuemax')).toBe('30');
    expect(wrapper.find('.quorum__fill').attributes('style')).toContain('scaleX(0.5)');
    expect(wrapper.find('.quorum__mark').attributes('style')).toContain('left: 20%');
  });

  it('never overflows when more sign in than the membership, or none is known', () => {
    expect(meter({ present: 40, required: 6, total: 30 }).find('.quorum__fill').attributes('style')).toContain('scaleX(1)');
    expect(meter({ present: 0, required: 0 }).find('[role="progressbar"]').attributes('aria-valuemax')).toBe('1');
  });
});

import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import HostTabs from './HostTabs.vue';

const tabs = (props: InstanceType<typeof HostTabs>['$props'] = {}) =>
  mount(HostTabs, { props })
    .findAll('q-route-tab')
    .map((tab) => [tab.attributes('label'), tab.attributes('to')]);

describe('HostTabs', () => {
  it('offers only the pages that need no meeting before one is chosen', () => {
    expect(tabs()).toEqual([
      ['開會', '/meeting_host'],
      ['開會投影', '/meeting_host/passive'],
    ]);
  });

  it('adds the tabs that lead into the meeting once its id is known', () => {
    expect(tabs({ meetingId: 'm1' })).toEqual([
      ['開會', '/meeting_host'],
      ['開會投影', '/meeting_host/passive'],
      ['開放簽到', '/meeting_host/m1'],
      ['審理議案', '/meeting_host/m1/agenda'],
    ]);
  });

  it('shows the agenda row only when asked, and each tab once the level it points at is known', () => {
    expect(tabs({ meetingId: 'm1', agenda: true }).slice(4)).toEqual([['議程', '/meeting_host/m1/agenda']]);
    expect(tabs({ meetingId: 'm1', proposalId: 'p1', agenda: true }).slice(4)).toEqual([
      ['議程', '/meeting_host/m1/agenda'],
      ['議案', '/meeting_host/m1/agenda/p1'],
    ]);
    expect(tabs({ meetingId: 'm1', proposalId: 'p1', votableId: 'v1', agenda: true }).slice(4)).toEqual([
      ['議程', '/meeting_host/m1/agenda'],
      ['議案', '/meeting_host/m1/agenda/p1'],
      ['投票', '/meeting_host/m1/agenda/p1/vote/v1'],
    ]);
  });

  it('leaves the agenda row out when not asked', () => {
    expect(tabs({ meetingId: 'm1', proposalId: 'p1', votableId: 'v1' })).toHaveLength(4);
  });

  it('does not link to a proposal or a vote without the meeting they belong to', () => {
    expect(tabs({ proposalId: 'p1', votableId: 'v1', agenda: true })).toHaveLength(2);
  });
});

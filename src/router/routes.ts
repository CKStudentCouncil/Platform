import type { RouteRecordRaw } from 'vue-router';

/**
 * Every page except the 404 sits inside one `MainLayout` record, so moving between pages keeps the
 * header, the drawer and the auth listener mounted instead of building the layout again. The paths
 * below are the full URLs, written relative to the `/` parent.
 */
const routes: RouteRecordRaw[] = [
  {
    path: '/',
    component: () => import('layouts/MainLayout.vue'),
    children: [
      { path: '', component: () => import('pages/IndexPage.vue') },
      { path: 'about', component: () => import('pages/AboutPage.vue') },

      // Joining a meeting
      { path: 'punch_in/:passcode?', component: () => import('pages/attendee/PunchInPage.vue') },
      { path: 'attendee/:id?', component: () => import('pages/attendee/AttendeePage.vue') },
      { path: 'schedule_absence/:id?', component: () => import('pages/attendee/ScheduleAbsencePage.vue') },

      // Filing proposals
      { path: 'proposal', component: () => import('pages/propose/ProposalPage.vue') },
      { path: 'proposal/:userId/:proposalId/cosign', component: () => import('pages/propose/CoSignProposalPage.vue') },

      // Hosting a meeting
      { path: 'meeting_host', component: () => import('pages/host/MeetingHostPage.vue') },
      { path: 'meeting_host/passive', component: () => import('pages/host/MeetingPassiveDisplay.vue'), meta: { presentation: true } },
      { path: 'meeting_host/:id', component: () => import('pages/host/MeetingPunchIn.vue') },
      { path: 'meeting_host/:id/agenda', component: () => import('pages/host/MeetingAgenda.vue') },
      { path: 'meeting_host/:id/agenda/:proposalId', component: () => import('pages/host/MeetingProposal.vue') },
      { path: 'meeting_host/:id/agenda/:proposalId/vote/:votableId', component: () => import('pages/host/MeetingVote.vue') },

      // Management
      { path: 'accounts', component: () => import('pages/mgmt/ManageAccountsPage.vue') },
      { path: 'meetings/:id?', component: () => import('pages/mgmt/ManageMeetingsPage.vue') },
      { path: 'meetings/:id?/proposals/:proposalId?', component: () => import('pages/mgmt/ManageAgendaPage.vue') },
      { path: 'meetings/:id?/proposals/:proposalId?/votables', component: () => import('pages/mgmt/ManageVotablesPage.vue') },
      { path: 'manage_proposals', component: () => import('pages/mgmt/ManageSubmittedProposalsPage.vue') },
      { path: 'tools', component: () => import('pages/mgmt/ToolsPage.vue') },

      // Attendance reports
      { path: 'attendance', component: () => import('pages/mgmt/attendance/AttendancePage.vue') },
      { path: 'attendance/serial_absence', component: () => import('pages/mgmt/attendance/SerialAbsencePage.vue') },
      { path: 'attendance/scheduled_absence', component: () => import('pages/mgmt/attendance/ScheduledAbsencePage.vue') },
      { path: 'attendance/export', component: () => import('pages/mgmt/attendance/ExportAttendancePage.vue') },
      { path: 'attendance/export_indictment', component: () => import('pages/mgmt/attendance/ExportIndictmentPage.vue') },
    ],
  },

  // Always leave this as last one, outside the layout.
  {
    path: '/:catchAll(.*)*',
    component: () => import('pages/ErrorNotFound.vue'),
  },
];

export default routes;

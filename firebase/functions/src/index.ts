import { initializeApp } from 'firebase-admin/app';

// Handlers reach Auth and Firestore through lazily created clients, so only this call has to
// come before the first request, not before the imports below.
initializeApp();

// Each export is deployed as a Cloud Function of the same name, so renaming one is a breaking change.
export { addUser, bulkAddUser, bulkRemoveUser, deleteUser, editUser, getAllUsers } from './accounts';
export { uploadAttachment } from './attachments';
export { castVote, punchIn, setScheduledAbsence } from './meetings';
export { cosignProposal } from './proposals';
export { register } from './registration';

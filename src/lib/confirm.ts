import { Dialog } from 'quasar';

export interface ConfirmOptions {
  title: string;
  /** Shown as text, never as HTML. */
  message: string;
  /** Says what happens, e.g. "刪除帳號", not "確定". */
  confirmLabel: string;
  /** Destructive or irreversible: the button turns red. */
  danger?: boolean;
}

/**
 * Asks before doing something that cannot be taken back. Cancel holds the focus, so that pressing
 * Enter out of habit does nothing.
 */
export function confirmAction({ title, message, confirmLabel, danger = false }: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    Dialog.create({
      title,
      message,
      persistent: true,
      focus: 'cancel',
      cancel: { label: '取消', flat: true, color: 'grey-8' },
      ok: { label: confirmLabel, unelevated: true, color: danger ? 'negative' : 'primary' },
    })
      .onOk(() => resolve(true))
      .onCancel(() => resolve(false));
  });
}

import { Dialog } from 'quasar';

/*
 * Hand-off to the law site (law.cksc.tw), where meeting notices and records are drafted from a template.
 * It cannot be called from here, so the drafted document goes through the clipboard instead.
 */

export const LAW_SITE_TEMPLATE_URL = 'https://law.cksc.tw/manage/document/from_template';

/** Where the assembly meets; it is printed on every notice and record. */
export const MEETING_LOCATION = '夢紅樓五樓 公民審議論壇教室';

/** A meeting's name without the reign in front of it: "79-1 第一次班代大會" becomes "第一次班代大會". */
export function meetingSubject(name: string): string {
  return name.match(/\d*-\d (.*)/)?.[1] ?? name;
}

/**
 * Copies the drafted document to the clipboard and opens the law site, which reads it from there.
 * When the browser refuses the clipboard (no permission, or the page lost focus) the document is shown
 * in a dialog to copy by hand instead.
 *
 * @param document - what the law site's template expects, serialised as JSON
 * @param fallbackTitle - the title of that dialog, naming the kind of document being drafted
 */
export async function openInLawSite(document: unknown, fallbackTitle: string): Promise<void> {
  const json = JSON.stringify(document);
  try {
    await navigator.clipboard.writeText(json);
    window.open(LAW_SITE_TEMPLATE_URL);
  } catch {
    Dialog.create({
      title: fallbackTitle,
      message: '請將以下內容「全選」並複製到剪貼簿中，再按下OK，於新打開的頁面中允許貼上：',
      persistent: true,
      ok: true,
      prompt: {
        model: json,
      },
    }).onOk(() => {
      window.open(LAW_SITE_TEMPLATE_URL);
    });
  }
}

import type { Votable } from 'src/lib/models/agenda';
import { escapeHtml } from 'src/lib/text';

/**
 * The results of a proposal's votables as HTML for the clipboard and the meeting record.
 * Votable fields are Firestore data that lower roles can write, so every value is escaped.
 */
export function exportVotingData(votables: Votable[]) {
  let r = '';
  let count = 1;
  for (const votable of votables) {
    if (!votable) {
      continue;
    }
    r += `<div style="font-size: medium"><b>(${count}) ${escapeHtml(votable.question)}</b> (${escapeHtml(votable.type.translation)})</div>`;
    let maxLen = 0;
    let maxChoice = '';
    for (const choice of votable.choices) {
      if (!votable.results[choice]) {
        r += `<div style="font-size: medium"><b>${escapeHtml(choice)}</b>: 無；共 0 人</div>`;
        continue;
      }
      const length = votable.results[choice].length;
      r += `<div style="font-size: medium"><b>${escapeHtml(choice)}</b>: ${escapeHtml(votable.results[choice].join('、'))}；共 ${length} 人</div>`;
      if (length > maxLen) {
        maxLen = length;
        maxChoice = choice;
      }
    }
    r += '<div style="font-size: medium">表決結果：<b>' + escapeHtml(maxChoice) + '</b></div><br>';
    count++;
  }
  return r;
}

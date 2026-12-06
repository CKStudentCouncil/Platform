import { describe, expect, it } from 'vitest';
import { VotableType, type Votable } from './models/agenda';
import { exportVotingData } from './voting-export';

const votable = (overrides: Partial<Votable> = {}): Votable => ({
  question: '是否通過本案？',
  order: 0,
  type: VotableType.Absolute,
  choices: ['同意', '反對'],
  results: { 同意: ['101', '102'], 反對: ['201'] },
  ...overrides,
});

describe('exportVotingData', () => {
  it('is empty with nothing to export', () => {
    expect(exportVotingData([])).toBe('');
  });

  it('lists the question, each choice with its voters and the winner', () => {
    const html = exportVotingData([votable()]);
    expect(html).toContain('<b>(1) 是否通過本案？</b> (絕對多數決)');
    expect(html).toContain('<b>同意</b>: 101、102；共 2 人');
    expect(html).toContain('<b>反對</b>: 201；共 1 人');
    expect(html).toContain('表決結果：<b>同意</b>');
  });

  it('reports a choice nobody voted for as 無', () => {
    const html = exportVotingData([votable({ results: { 同意: ['101'] } })]);
    expect(html).toContain('<b>反對</b>: 無；共 0 人');
    expect(html).toContain('表決結果：<b>同意</b>');
  });

  it('names no winner when nobody voted', () => {
    expect(exportVotingData([votable({ results: {} })])).toContain('表決結果：<b></b>');
  });

  it('keeps the first choice on a tie', () => {
    expect(exportVotingData([votable({ results: { 同意: ['101'], 反對: ['201'] } })])).toContain('表決結果：<b>同意</b>');
  });

  it('numbers the votables in turn and skips the ones that are missing', () => {
    const html = exportVotingData([votable({ question: '甲' }), null as unknown as Votable, votable({ question: '乙' })]);
    expect(html).toContain('(1) 甲');
    expect(html).toContain('(2) 乙');
    expect(html).not.toContain('(3)');
  });

  it('escapes everything a lower role can write', () => {
    const html = exportVotingData([
      votable({
        question: '<script>alert(1)</script>',
        type: new VotableType('Custom', '"><img src=x>'),
        choices: ['<b>同意</b>'],
        results: { '<b>同意</b>': ['<i>101</i>'] },
      }),
    ]);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<i>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;i&gt;101&lt;/i&gt;');
  });
});

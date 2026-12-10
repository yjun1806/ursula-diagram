import { describe, expect, it } from 'vitest';
import { renderText, toAscii } from '../src/index.ts';
import { cellClusters, cellWidth, clusterWidth } from '../src/metrics.ts';
import { cellsOf } from '../src/layout/text-read.ts';
import { cut } from '../src/text/terminal.ts';

const widths = (text: string): number[] => [...cellClusters(text)].map(clusterWidth);

describe('terminal cells of emoji', () => {
  it('counts an emoji drawn as a picture as two cells', () => {
    expect(cellWidth('🚀')).toBe(2);
    expect(cellWidth('✅')).toBe(2);
    expect(cellWidth('🚀 Deploy')).toBe(9);
  });

  it('counts an emoji that is text by default as one cell, and as two with U+FE0F', () => {
    expect(cellWidth('⚠')).toBe(1);
    expect(cellWidth('⚠️')).toBe(2);
    expect(cellWidth('❤')).toBe(1);
    expect(cellWidth('❤️')).toBe(2);
    expect(cellWidth('🛠')).toBe(1);
    expect(cellWidth('🛠️')).toBe(2);
  });

  it('keeps an emoji one cell when U+FE0E asks for its text form', () => {
    expect(cellWidth('✅︎')).toBe(1);
  });

  it('counts a joined sequence, a skin tone, a flag and a keycap as one piece of two cells', () => {
    for (const piece of ['👨‍👩‍👧', '👍🏽', '🇰🇷', '1️⃣', '🏴\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}']) {
      expect([...cellClusters(piece)], piece).toEqual([piece]);
      expect(cellWidth(piece), piece).toBe(2);
    }
  });

  it('leaves text without emoji as it was', () => {
    expect(cellWidth('abc')).toBe(3);
    expect(cellWidth('한글')).toBe(4);
    expect(cellWidth('A️')).toBe(1);
    expect(cellWidth('1️')).toBe(1);
    expect(widths('a한b')).toEqual([1, 2, 1]);
    expect(cellWidth('▶ ◀ ▼ ▲ ─ │ ·')).toBe(13);
  });

  it('counts a mark that stands alone as no cell, and one regional indicator as one', () => {
    expect(cellWidth('️')).toBe(0);
    expect(cellWidth('‍')).toBe(0);
    expect(cellWidth('🇰')).toBe(1);
  });

  it('never cuts inside an emoji sequence', () => {
    expect(cut('ab⚠️ cd', 4)).toBe('ab…');
    expect(cut('ab⚠️ cd', 5)).toBe('ab⚠️…');
    expect(cut('👨‍👩‍👧 family', 4)).toBe('👨‍👩‍👧 …');
  });

  it('gives a wide emoji two cells in the rows read back from a drawing', () => {
    expect(cellsOf(['│ 🚀 a │'])).toEqual([['│', ' ', '🚀', '', ' ', 'a', ' ', '│']]);
    expect(cellsOf(['⚠️│'])).toEqual([['⚠️', '', '│']]);
  });
});

describe('a terminal drawing with emoji in its labels', () => {
  const src = 'flowchart LR\n  A[🚀 Deploy] --> B[✅ Checks pass] --> C[⚠️ Warning]\n';
  const draw = (): string[] => {
    const out = renderText(src, 100);
    if (!('lines' in out)) throw new Error('not drawn');
    return out.lines;
  };

  it('keeps every row of a box as wide as its top border', () => {
    const lines = draw();
    const boxRows = lines.filter((l) => /[╭│╰]/u.test(l));
    expect(boxRows.length).toBeGreaterThanOrEqual(3);
    expect(new Set(boxRows.map(cellWidth)).size).toBe(1);
  });

  it('puts the right border of each box in the same column on every row', () => {
    const lines = draw();
    const columnsOf = (line: string, marks: string): number[] => {
      const out: number[] = [];
      let column = 0;
      for (const piece of cellClusters(line)) {
        if (marks.includes(piece)) out.push(column);
        column += clusterWidth(piece);
      }
      return out;
    };
    const top = columnsOf(lines[0] ?? '', '╭╮');
    const middle = columnsOf(lines[1] ?? '', '│');
    expect(top.length).toBe(6);
    expect(middle).toEqual(top);
  });

  it('keeps its columns in ASCII', () => {
    const lines = draw();
    expect(toAscii(lines).map(cellWidth)).toEqual(lines.map(cellWidth));
  });
});

import type { OcrWord } from './types';

/**
 * Groups OCR words into physical rows purely from their pixel positions,
 * ignoring whatever line-grouping the OCR provider itself produced. This is
 * what actually fixes dense multi-column receipts: ocr.space's own text
 * reconstruction (even with `isTable`) sometimes merges words from two
 * different printed rows onto one text line, or splits one row across
 * several — a failure mode no amount of text-level heuristics can reliably
 * undo, since information about where each word actually sits on the page
 * is already lost by the time all that's left is `ParsedText`.
 *
 * Returns one string per reconstructed row, words left-to-right — the same
 * shape as a line of `ParsedText`, so it can be fed straight into the
 * existing line-based item parsing (`buildItemsFromLines` etc.) unchanged.
 */
export function reconstructRowsFromWords(words: OcrWord[]): string[] {
  if (words.length === 0) return [];

  const sorted = [...words].sort((a, b) => a.top - b.top);
  const rows: OcrWord[][] = [];
  let currentRow: OcrWord[] = [sorted[0]];
  let rowTop = sorted[0].top;
  let rowBottom = sorted[0].top + sorted[0].height;

  for (let i = 1; i < sorted.length; i++) {
    const word = sorted[i];
    const wordCenter = word.top + word.height / 2;
    const rowCenter = (rowTop + rowBottom) / 2;
    // Generous tolerance (60% of the taller of the two) absorbs the baseline
    // jitter real OCR boxes have, without merging two genuinely separate
    // printed lines together.
    const tolerance = Math.max(rowBottom - rowTop, word.height) * 0.6;

    if (Math.abs(wordCenter - rowCenter) <= tolerance) {
      currentRow.push(word);
      rowTop = Math.min(rowTop, word.top);
      rowBottom = Math.max(rowBottom, word.top + word.height);
    } else {
      rows.push(currentRow);
      currentRow = [word];
      rowTop = word.top;
      rowBottom = word.top + word.height;
    }
  }
  rows.push(currentRow);

  return rows.map((row) =>
    [...row]
      .sort((a, b) => a.left - b.left)
      .map((word) => word.text)
      .join(' '),
  );
}

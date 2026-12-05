import type { CurrencyCode } from '../../types/entities';
import type { OcrWord } from './types';
import { reconstructRowsFromWords } from './wordRowReconstruction';

declare const __DEV__: boolean | undefined;

/** Dev-only trace of row-parsing decisions — never runs in production, never affects output. */
function debugLog(...args: unknown[]): void {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.log('[receiptParser]', ...args);
  }
}

export interface ParsedReceiptItem {
  rawName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  /** 0..1 — how confident the heuristic is in this line's quantity/price split. */
  confidence: number;
}

export interface ParsedReceipt {
  supermarketNameGuess: string | null;
  /** ISO yyyy-MM-dd, or null if no date pattern was found. */
  purchaseDateGuess: string | null;
  currencyGuess: CurrencyCode | null;
  items: ParsedReceiptItem[];
  discountTotal: number | null;
  taxTotal: number | null;
  subtotal: number | null;
  total: number | null;
  /** 0..1 — how well sum(items) - discount + tax reconciles against the parsed total. */
  totalConfidence: number;
}

const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

const KEYWORD_PATTERNS = {
  total: /\btotal\b|^(?!sub)total|الإجمالي|الاجمالي|اجمالي|المجموع\s*الكلي|المجموع النهائي/i,
  subtotal: /\bsub[\s-]?total\b|صافي|المجموع(?!\s*الكلي)/i,
  discount: /\bdiscount\b|خصم/i,
  tax: /\b(tax|vat)\b|ضريبة|ضريبه/i,
} as const;

// Receipt metadata lines (transaction/register/cashier numbers) have a name-like
// prefix plus a trailing bare number, which would otherwise look exactly like a
// product line to parseItemLine — e.g. "Cashier: Jane  Register #: 3".
const HEADER_LINE_PATTERN =
  /\btransaction\b|\bcashier\b|\bregister\b|\breceipt\b|\binvoice\b|\bterminal\b|\bdescription\b|\bqty\b|\bcredit card\b|\bcard\s*:|\bauth\s*:|\bchange due\b|\byou saved\b|\bvat amount\b|\btax card\b|\bnet amount\b|\bcall\b.*(visit|\.com)|www\.|\.com\b|\bthank you\b/i;
// A date line that also carries a time-of-day (e.g. "Date: 4/11/2026 6:24:34
// PM") is unambiguously a metadata line, even when OCR has run a column
// header ("Qty Description") onto the same physical line right after it.
const TIME_OF_DAY_PATTERN = /\b\d{1,2}:\d{2}(:\d{2})?\s*(am|pm)?\b/i;

const CURRENCY_PATTERNS: Array<{ pattern: RegExp; currency: CurrencyCode }> = [
  { pattern: /\bEGP\b|ج\.?م|جنيه/i, currency: 'EGP' },
  { pattern: /\bUSD\b|\$/i, currency: 'USD' },
  { pattern: /\bEUR\b|€/i, currency: 'EUR' },
];

// Two mutually exclusive shapes: a comma-grouped thousands number with an
// optional decimal tail (e.g. "10,031.36", "1,234"), or a plain number with
// at most a 2-digit fractional part using either separator as the decimal
// point (e.g. "45.00", "45,00") — capped at 2 digits so it can never be
// confused with a 3-digit thousands group.
const NUMBER_TOKEN = /-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:[.,]\d{1,2})?/g;
const PURE_NUMBER_TOKEN = /^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$|^-?\d+(?:[.,]\d{1,2})?$/;
const COMMA_THOUSANDS_PATTERN = /^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;
const QUANTITY_SEPARATOR_TOKEN = /^[x×]$/i;
const DATE_PATTERNS = [
  // DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY (day-first, the common non-US convention)
  /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/,
  // YYYY-MM-DD (already ISO-ish)
  /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/,
];

/** Converts Eastern Arabic-Indic digits (٠-٩) to ASCII so number parsing works on Arabic receipts. */
function normalizeDigits(text: string): string {
  return text.replace(/[٠-٩]/g, (digit) => String(ARABIC_INDIC_DIGITS.indexOf(digit)));
}

function toNumber(token: string): number {
  if (COMMA_THOUSANDS_PATTERN.test(token)) {
    return parseFloat(token.replace(/,/g, ''));
  }
  return parseFloat(token.replace(',', '.'));
}

function extractNumbers(line: string): number[] {
  const matches = line.match(NUMBER_TOKEN);
  return matches ? matches.map(toNumber) : [];
}

function isKeywordLine(line: string): boolean {
  return (
    KEYWORD_PATTERNS.total.test(line) ||
    KEYWORD_PATTERNS.subtotal.test(line) ||
    KEYWORD_PATTERNS.discount.test(line) ||
    KEYWORD_PATTERNS.tax.test(line)
  );
}

function parseDate(line: string): string | null {
  for (const pattern of DATE_PATTERNS) {
    const match = line.match(pattern);
    if (!match) continue;

    if (pattern === DATE_PATTERNS[1]) {
      const [, year, month, day] = match;
      return isoDate(Number(year), Number(month), Number(day));
    }
    const [, day, month, yearRaw] = match;
    const year = yearRaw.length === 2 ? 2000 + Number(yearRaw) : Number(yearRaw);
    return isoDate(year, Number(month), Number(day));
  }
  return null;
}

function isoDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
}

function detectCurrency(text: string): CurrencyCode | null {
  for (const { pattern, currency } of CURRENCY_PATTERNS) {
    if (pattern.test(text)) return currency;
  }
  return null;
}

function stripCurrencyTokens(line: string): string {
  return line.replace(/EGP|USD|EUR|ج\.?م/gi, '').replace(/[$€]/g, '');
}

/**
 * Splits a line into its leading product name and trailing numeric columns
 * (quantity/unit price/line total) by scanning tokens from the right. This
 * is necessary because a number embedded in the name itself (e.g. "Milk 1L",
 * or "1 لتر") would otherwise be mistaken for a price column if we just
 * pulled every number out of the whole line.
 */
function splitNameAndNumberTail(line: string): { name: string; tailTokens: string[] } {
  const tokens = stripCurrencyTokens(line).split(/\s+/).filter(Boolean);
  let splitIndex = tokens.length;
  for (let i = tokens.length - 1; i >= 0; i--) {
    if (PURE_NUMBER_TOKEN.test(tokens[i]) || QUANTITY_SEPARATOR_TOKEN.test(tokens[i])) {
      splitIndex = i;
    } else {
      break;
    }
  }
  return { name: tokens.slice(0, splitIndex).join(' '), tailTokens: tokens.slice(splitIndex) };
}

/** Isolates a line's product name, stripping its trailing price columns. */
function extractName(line: string): string {
  return splitNameAndNumberTail(line).name;
}

function parseItemLine(line: string): ParsedReceiptItem | null {
  const { name, tailTokens } = splitNameAndNumberTail(line);
  if (!name) return null;

  const numbers = tailTokens.filter((token) => PURE_NUMBER_TOKEN.test(token)).map(toNumber);
  if (numbers.length === 0) return null;

  if (numbers.length >= 3) {
    const [quantity, unitPrice, lineTotal] = numbers;
    const expected = quantity * unitPrice;
    const matches = Math.abs(expected - lineTotal) < Math.max(0.5, lineTotal * 0.02);
    return { rawName: name, quantity, unitPrice, lineTotal, confidence: matches ? 0.9 : 0.55 };
  }

  if (numbers.length === 2) {
    const [first, second] = numbers;
    const impliedQuantity = first > 0 ? second / first : 0;
    const looksLikeWholeQuantity = Number.isInteger(Math.round(impliedQuantity * 100) / 100) && impliedQuantity >= 1 && impliedQuantity <= 50;
    if (looksLikeWholeQuantity && impliedQuantity !== 1) {
      return { rawName: name, quantity: Math.round(impliedQuantity), unitPrice: first, lineTotal: second, confidence: 0.5 };
    }
    return { rawName: name, quantity: 1, unitPrice: second, lineTotal: second, confidence: 0.6 };
  }

  const [only] = numbers;
  return { rawName: name, quantity: 1, unitPrice: only, lineTotal: only, confidence: 0.4 };
}

interface RowFragment {
  leadingQuantity: number | null;
  trailingAmount: number | null;
  nameFragment: string;
  /** A line that is *only* a bare number, e.g. an amount OCR'd onto its own
   * line with no name token to anchor it as leading-vs-trailing. Left for the
   * caller to resolve using accumulation state (see `buildItemsFromLines`). */
  loneNumber: number | null;
}

/**
 * Looks at a single OCR'd line in isolation for a leading quantity/weight
 * number and/or a trailing price, with whatever's left over treated as (part
 * of) the product name. Used when a receipt's description wraps across
 * multiple physical lines (very common on real receipts — see
 * `buildItemsFromLines`) and a single line therefore only carries a fragment
 * of one logical item, not a complete `qty x price = total` row.
 */
function analyzeRowFragment(line: string): RowFragment {
  const tokens = stripCurrencyTokens(line).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { leadingQuantity: null, trailingAmount: null, nameFragment: '', loneNumber: null };

  if (tokens.length === 1 && PURE_NUMBER_TOKEN.test(tokens[0])) {
    return { leadingQuantity: null, trailingAmount: null, nameFragment: '', loneNumber: toNumber(tokens[0]) };
  }

  let start = 0;
  let leadingQuantity: number | null = null;
  if (PURE_NUMBER_TOKEN.test(tokens[0])) {
    leadingQuantity = toNumber(tokens[0]);
    start = 1;
  }

  let end = tokens.length;
  let trailingAmount: number | null = null;
  if (end > start && PURE_NUMBER_TOKEN.test(tokens[end - 1])) {
    trailingAmount = toNumber(tokens[end - 1]);
    end -= 1;
  }

  return { leadingQuantity, trailingAmount, nameFragment: tokens.slice(start, end).join(' '), loneNumber: null };
}

interface PendingItem {
  quantity: number | null;
  nameParts: string[];
}

/**
 * Closes out a wrapped item once its price is found (or the receipt ends
 * without one). Never drops it silently — an item whose price never turned
 * up still surfaces at near-zero confidence so the user notices and fixes it,
 * per "never silently discard receipt information".
 */
function finalizePendingItem(pending: PendingItem, amount: number | null): ParsedReceiptItem | null {
  const rawName = pending.nameParts.join(' ').trim();
  if (!rawName) return null;

  const quantity = pending.quantity ?? 1;
  if (amount === null) {
    return { rawName, quantity, unitPrice: 0, lineTotal: 0, confidence: 0.15 };
  }
  const unitPrice = quantity > 0 ? amount / quantity : amount;
  return { rawName, quantity, unitPrice, lineTotal: amount, confidence: pending.quantity !== null ? 0.65 : 0.45 };
}

/**
 * Builds items from a run of candidate (non-keyword, non-header, non-date)
 * lines, handling both shapes real receipts produce:
 *  - A complete "name  qty x price  total" row isolated on one OCR line —
 *    handed straight to `parseItemLine`.
 *  - A product whose quantity, (possibly multi-line) description, and price
 *    were split across several physical lines — the common case for
 *    receipts with a Qty/Description/Amount column layout, where a wrapped
 *    description pushes the price onto a different line than the quantity.
 *    `parseItemLine` alone can't handle this since it only ever looks at one
 *    line at a time, so a fragment is accumulated across lines until a price
 *    is found to close it out.
 */
function buildItemsFromLines(lines: string[]): ParsedReceiptItem[] {
  const items: ParsedReceiptItem[] = [];
  let pending: PendingItem | null = null;

  const flush = (amount: number | null) => {
    if (!pending) return;
    const item = finalizePendingItem(pending, amount);
    if (item) items.push(item);
    pending = null;
  };

  for (const line of lines) {
    const tailNumberCount = splitNameAndNumberTail(line).tailTokens.filter((token) => PURE_NUMBER_TOKEN.test(token)).length;
    if (tailNumberCount >= 2) {
      // Fully self-contained row, not a wrapped fragment — close out
      // anything mid-wrap first (its price evidently never turned up).
      debugLog('line', JSON.stringify(line), '-> complete row (qty/price/total on one line)');
      flush(null);
      const direct = parseItemLine(line);
      if (direct) items.push(direct);
      continue;
    }

    const { leadingQuantity, trailingAmount, nameFragment, loneNumber } = analyzeRowFragment(line);

    if (loneNumber !== null) {
      // A bare number with no name token to anchor it: if an item is already
      // mid-wrap (has a name but no price yet), this is almost certainly the
      // price that closes it out — not a new item's quantity, which would
      // otherwise misattribute prices by one position down the receipt.
      if (pending && pending.nameParts.length > 0) {
        debugLog('line', JSON.stringify(line), '-> bare price, closing out pending item:', pending.nameParts.join(' '));
        flush(loneNumber);
      } else {
        debugLog('line', JSON.stringify(line), '-> bare number, taken as a new item\'s leading quantity');
        if (!pending) pending = { quantity: null, nameParts: [] };
        if (pending.quantity === null) pending.quantity = loneNumber;
      }
      continue;
    }

    if (leadingQuantity === null && trailingAmount === null) {
      // Pure name text: a continuation of whatever item is mid-wrap, or —
      // with nothing pending — unparseable noise to skip.
      if (pending && nameFragment) {
        debugLog('line', JSON.stringify(line), '-> continuation of pending item name');
        pending.nameParts.push(nameFragment);
      } else {
        debugLog('line', JSON.stringify(line), '-> no pending item and no number; skipped as noise');
      }
      continue;
    }

    if (leadingQuantity !== null && pending && pending.quantity !== null) {
      // This line carries its own quantity while a previous item is still
      // open — that item's price evidently never turned up before a new
      // item started, so close it out rather than gluing two different
      // products' names together into one.
      debugLog('line', JSON.stringify(line), '-> new leading quantity; closing out stalled item:', pending.nameParts.join(' '));
      flush(null);
    }

    if (!pending) pending = { quantity: null, nameParts: [] };
    if (leadingQuantity !== null && pending.quantity === null) pending.quantity = leadingQuantity;
    if (nameFragment) pending.nameParts.push(nameFragment);

    debugLog(
      'line',
      JSON.stringify(line),
      leadingQuantity !== null ? '-> starts/continues item with quantity' : '-> continues item, price found',
      { leadingQuantity, trailingAmount, nameFragment },
    );

    if (trailingAmount !== null) flush(trailingAmount);
  }

  flush(null);
  return items;
}

/**
 * Turns raw OCR text into a best-effort structured receipt. Deliberately
 * heuristic rather than format-specific — real receipts vary wildly in
 * layout, so every field carries a confidence score instead of assuming a
 * fixed structure. Supports digit normalization for Arabic-Indic numerals
 * and English/Arabic keyword matching for total/subtotal/discount/tax.
 *
 * @param rawText Either the whole receipt's OCR text (single image), or one
 *   string per captured photo for a long receipt scanned in parts. Passing
 *   the segments separately (rather than one pre-joined string) matters:
 *   item-building is stateful line-to-line (a wrapped description can carry
 *   a product across several lines waiting for its price — see
 *   `buildItemsFromLines`), and that state must never carry across a photo
 *   boundary, or a product whose price genuinely wasn't captured in one
 *   photo could silently absorb an unrelated line from the next.
 * @param knownSupermarketNames Optional hint list (e.g. the user's saved
 *   supermarkets) checked before falling back to a positional guess —
 *   never required, since an unfamiliar store must still parse.
 * @param wordsPerSegment Optional word-level bounding boxes, one entry per
 *   segment (`undefined` where unavailable, e.g. the mock OCR service). When
 *   present for a segment, its physical rows are reconstructed from actual
 *   word positions instead of the OCR provider's own text line-breaks —
 *   see `wordRowReconstruction.ts` for why that's materially more reliable
 *   on dense multi-column receipts. Segments without word data fall back to
 *   line-based reconstruction exactly as before.
 */
export function parseReceiptText(
  rawText: string | string[],
  knownSupermarketNames: string[] = [],
  wordsPerSegment?: (OcrWord[] | undefined)[],
): ParsedReceipt {
  const segments = Array.isArray(rawText) ? rawText : [rawText];
  const segmentLines = segments.map((segment, index) => {
    const words = wordsPerSegment?.[index];
    if (words && words.length > 0) {
      debugLog(`segment ${index}: reconstructing ${words.length} words into rows by position`);
      return reconstructRowsFromWords(words)
        .map((line) => normalizeDigits(line).trim())
        .filter(Boolean);
    }
    return normalizeDigits(segment)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  });
  const lines = segmentLines.flat();

  const currencyGuess = detectCurrency(lines.join('\n'));

  let purchaseDateGuess: string | null = null;
  let discountTotal: number | null = null;
  let taxTotal: number | null = null;
  let subtotal: number | null = null;
  let total: number | null = null;
  const items: ParsedReceiptItem[] = [];

  let supermarketNameGuess: string | null = null;
  const lowerKnownNames = knownSupermarketNames.map((n) => n.toLowerCase());
  for (const line of lines) {
    const lowerLine = line.toLowerCase();
    const known = lowerKnownNames.find((name) => lowerLine.includes(name));
    if (known) {
      supermarketNameGuess = knownSupermarketNames[lowerKnownNames.indexOf(known)];
      break;
    }
  }

  for (const line of lines) {
    if (!purchaseDateGuess) {
      const date = parseDate(line);
      if (date) purchaseDateGuess = date;
    }

    if (KEYWORD_PATTERNS.total.test(line)) {
      const numbers = extractNumbers(line);
      if (numbers.length > 0) total = numbers[numbers.length - 1];
      continue;
    }
    if (KEYWORD_PATTERNS.subtotal.test(line)) {
      const numbers = extractNumbers(line);
      if (numbers.length > 0) subtotal = numbers[numbers.length - 1];
      continue;
    }
    if (KEYWORD_PATTERNS.discount.test(line)) {
      const numbers = extractNumbers(line);
      if (numbers.length > 0) discountTotal = Math.abs(numbers[numbers.length - 1]);
      continue;
    }
    if (KEYWORD_PATTERNS.tax.test(line)) {
      const numbers = extractNumbers(line);
      if (numbers.length > 0) taxTotal = numbers[numbers.length - 1];
      continue;
    }
  }

  // First pass above only pulls out dates/keyword totals; a second pass
  // builds items from whatever's left, so a keyword line is never also
  // mis-parsed as a product. Done per segment (per captured photo) rather
  // than on the flattened line list, so a product wrapped across lines at
  // the end of one photo is closed out there instead of bleeding into the
  // next photo's unrelated first lines.
  for (const linesInSegment of segmentLines) {
    const itemCandidateLines: string[] = [];
    for (const line of linesInSegment) {
      if (isKeywordLine(line)) continue;
      if (HEADER_LINE_PATTERN.test(line)) continue;
      if (parseDate(line) && TIME_OF_DAY_PATTERN.test(line)) continue; // date + time-of-day metadata line
      if (parseDate(line) && extractNumbers(line).length <= 3 && extractName(line).length < 3) continue; // pure date line
      if (!supermarketNameGuess && line === lines[0] && extractNumbers(line).length === 0) {
        supermarketNameGuess = line;
        continue;
      }

      itemCandidateLines.push(line);
    }
    items.push(...buildItemsFromLines(itemCandidateLines));
  }

  const computedTotal = items.reduce((sum, item) => sum + item.lineTotal, 0) - (discountTotal ?? 0) + (taxTotal ?? 0);
  const totalConfidence =
    total === null ? 0.3 : Math.max(0, 1 - Math.abs(computedTotal - total) / Math.max(1, total));

  return {
    supermarketNameGuess,
    purchaseDateGuess,
    currencyGuess,
    items,
    discountTotal,
    taxTotal,
    subtotal,
    total,
    totalConfidence,
  };
}

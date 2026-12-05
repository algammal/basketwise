import { parseReceiptText } from '../receiptParser';
import type { OcrWord } from '../types';

function word(text: string, left: number, top: number, width = 60, height = 30): OcrWord {
  return { text, left, top, width, height };
}

describe('parseReceiptText', () => {
  it('parses a clean English receipt with quantity × unit price × line total', () => {
    const raw = `Carrefour
03/12/2026

Milk 1L       2 x 45.00    90.00
Bread         1 x 20.00    20.00
Eggs          1 x 85.00    85.00
Discount                 -10.00

TOTAL                    185.00`;

    const result = parseReceiptText(raw);

    expect(result.supermarketNameGuess).toBe('Carrefour');
    expect(result.purchaseDateGuess).toBe('2026-12-03');
    expect(result.discountTotal).toBe(10);
    expect(result.total).toBe(185);

    expect(result.items).toHaveLength(3);
    expect(result.items[0]).toMatchObject({ rawName: 'Milk 1L', quantity: 2, unitPrice: 45, lineTotal: 90 });
    expect(result.items[1]).toMatchObject({ rawName: 'Bread', quantity: 1, unitPrice: 20, lineTotal: 20 });
    expect(result.items[2]).toMatchObject({ rawName: 'Eggs', quantity: 1, unitPrice: 85, lineTotal: 85 });

    // High confidence: qty * unitPrice matches lineTotal exactly for every item.
    expect(result.items.every((item) => item.confidence >= 0.8)).toBe(true);
  });

  it('never assumes a fixed structure — a single-number line still parses as a low-confidence item', () => {
    const raw = `Corner Store
Bananas 35.00
TOTAL 35.00`;

    const result = parseReceiptText(raw);

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ rawName: 'Bananas', quantity: 1, unitPrice: 35, lineTotal: 35 });
    expect(result.items[0].confidence).toBeLessThan(0.5);
  });

  it('parses Arabic-Indic digits and Arabic keyword lines (total/discount)', () => {
    const raw = `كارفور
٠٣/١٢/٢٠٢٦

حليب ١ لتر        ٢ × ٤٥.٠٠    ٩٠.٠٠
خصم                            -١٠.٠٠

الإجمالي                      185.00`;

    const result = parseReceiptText(raw);

    expect(result.purchaseDateGuess).toBe('2026-12-03');
    expect(result.discountTotal).toBe(10);
    expect(result.total).toBe(185);
    expect(result.items[0]).toMatchObject({ quantity: 2, unitPrice: 45, lineTotal: 90 });
  });

  it('detects currency from common tokens', () => {
    expect(parseReceiptText('Shop\nTOTAL 100.00 EGP').currencyGuess).toBe('EGP');
    expect(parseReceiptText('Shop\nTOTAL $100.00').currencyGuess).toBe('USD');
    expect(parseReceiptText('Shop\nTOTAL €100.00').currencyGuess).toBe('EUR');
  });

  it('uses the known-supermarket hint list when the first line does not match exactly', () => {
    const raw = `Welcome to Spinneys Mall of Arabia
Milk 1L 45.00
TOTAL 45.00`;

    const result = parseReceiptText(raw, ['Spinneys', 'Carrefour']);
    expect(result.supermarketNameGuess).toBe('Spinneys');
  });

  it('flags a low total confidence when items do not reconcile with the printed total', () => {
    const raw = `Shop
Milk 10.00
TOTAL 999.00`;

    const result = parseReceiptText(raw);
    expect(result.totalConfidence).toBeLessThan(0.5);
  });

  it('returns no items and null fields for text with no recognizable content', () => {
    const result = parseReceiptText('');
    expect(result.items).toHaveLength(0);
    expect(result.total).toBeNull();
    expect(result.purchaseDateGuess).toBeNull();
  });

  it('reconstructs items wrapped across physical OCR lines (Qty/Description/Amount columns) and ignores receipt metadata', () => {
    // Representative of ocr.space's isTable output for a real receipt: a
    // wrapped description pushes the price onto a different physical line
    // than the quantity, and the quantity itself is a weight, not a count.
    const raw = `Gourmet Food Stores
Sales Receipt
Transaction #: 747165
Date: 4/11/2026 6:24:34 PM
Cashier: Kerolos Sa Register #: 3
Qty Description Amount
0.53 Gourmet Beef Shamy
Kofta 434.60
1.00 Mahshi Vine Leaves
800g 225.00
TOTAL 659.60`;

    const result = parseReceiptText(raw);

    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({ rawName: 'Gourmet Beef Shamy Kofta', quantity: 0.53, lineTotal: 434.6 });
    expect(result.items[1]).toMatchObject({ rawName: 'Mahshi Vine Leaves 800g', quantity: 1, unitPrice: 225, lineTotal: 225 });
    // None of the metadata (transaction #, cashier, register #, column header) became a fake item.
    expect(result.items.some((item) => /transaction|cashier|register|description/i.test(item.rawName))).toBe(false);
  });

  it('attaches a price-only line to the item still waiting on its price, not to the next item as a quantity', () => {
    // ocr.space sometimes separates the amount from both its name and
    // quantity onto its own line — a bare "225.00" must close out "Mahshi
    // Vine Leaves 800g" rather than being read as a fresh leading quantity.
    const raw = `Shop
1.00 Mahshi Vine Leaves
800g
225.00
1.00 Mombar Gourmet 500g
195.00`;

    const result = parseReceiptText(raw);

    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({ rawName: 'Mahshi Vine Leaves 800g', quantity: 1, lineTotal: 225 });
    expect(result.items[1]).toMatchObject({ rawName: 'Mombar Gourmet 500g', quantity: 1, lineTotal: 195 });
  });

  it('does not concatenate two different products into one item when the first never found its price', () => {
    // If a product's price never turns up before the next product's own
    // leading quantity appears, the two names must not be glued together.
    const raw = `Shop
1.00 Mahshi Koronb 800g
1.00 Mombar Gourmet 500g
225.00`;

    const result = parseReceiptText(raw);

    expect(result.items.some((item) => item.rawName.includes('Mahshi Koronb') && item.rawName.includes('Mombar'))).toBe(
      false,
    );
  });

  it('ignores a merged date/time/column-header line and does not invent a fake item from it', () => {
    const raw = `Gourmet Food Stores
UVenues
19339
Sales Receipt
Transaction #: 747165
Date: 4/11/2026 6:24:34 PM
Cashier: Kerolos Sa Register #: 3
Qty Description Amount
1.00 Mombar Gourmet 500g
195.00
TOTAL 195.00`;

    const result = parseReceiptText(raw);

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ rawName: 'Mombar Gourmet 500g', lineTotal: 195 });
  });

  it('parses a thousands-separator total correctly instead of splitting it into two numbers', () => {
    const raw = `Shop
Milk 10.00
Total Amount LE 10,031.36`;

    const result = parseReceiptText(raw);

    expect(result.total).toBe(10031.36);
  });

  it('ignores receipt footer/payment lines (credit card, change due, VAT, website) so they never become fake items', () => {
    const raw = `Shop
Milk 10.00
TOTAL 10.00
Credit Card	10,000.36
Card: 0
Auth:
Change Due	0.00
YOU SAVED	3100
*VAT Amount: LE	271.89	Tax Card: 228-097-517
call 19339 or visit ww.gourmetegypt.com	Thank you for shopping`;

    const result = parseReceiptText(raw);

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ rawName: 'Milk', lineTotal: 10 });
  });
});

describe('parseReceiptText with a long receipt scanned as multiple image segments', () => {
  it('(A) preserves items and prices contributed by every segment, in capture order', () => {
    const result = parseReceiptText(['Shop\nMilk 10.00\nBread 5.00', 'Eggs 8.00\nTOTAL 23.00']);

    expect(result.items.map((item) => item.rawName)).toEqual(['Milk', 'Bread', 'Eggs']);
    expect(result.total).toBe(23);
  });

  it('(D) adds items from a second segment that only contains the lower part of the receipt', () => {
    const result = parseReceiptText([
      'Shop\n1.00 Mahshi Vine Leaves\n800g 225.00',
      '1.00 Mombar Gourmet 500g\n195.00\nTOTAL 420.00',
    ]);

    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({ rawName: 'Mahshi Vine Leaves 800g', lineTotal: 225 });
    expect(result.items[1]).toMatchObject({ rawName: 'Mombar Gourmet 500g', lineTotal: 195 });
  });

  it("(G/H) closes out a product left pending at the end of one photo instead of bleeding into the next photo's unrelated lines", () => {
    // "Rice" never finds its price within segment 1 (e.g. cut off at the
    // edge of that photo) — segment 2 starts a brand new, unrelated item.
    // Rice must surface flagged at low confidence, never silently merged
    // into Juice or silently dropped, and Juice's own price must stay correct.
    const result = parseReceiptText(['Shop\n1.00 Rice 1kg', '1.00 Juice 1L\n30.00']);

    const rice = result.items.find((item) => item.rawName.includes('Rice'));
    const juice = result.items.find((item) => item.rawName.includes('Juice'));

    expect(rice).toMatchObject({ lineTotal: 0 });
    expect(rice?.confidence).toBeLessThan(0.3);
    expect(juice).toMatchObject({ lineTotal: 30 });
  });

  it('(C) does not silently dedupe a product that legitimately appears in both overlapping segments', () => {
    // We have no positional data to tell "same printed row, recaptured"
    // apart from "same product bought twice" — so, per spec, never assume
    // equality means duplicate; both instances must survive for the user to
    // resolve on the review screen.
    const result = parseReceiptText(['Shop\nMilk 10.00\nBread 5.00', 'Bread 5.00\nEggs 8.00']);

    expect(result.items.filter((item) => item.rawName === 'Bread')).toHaveLength(2);
  });

  it('(E) keeps repeated purchases of the same product, at different quantities, as separate line items', () => {
    const result = parseReceiptText('Shop\nWater 1.5L 10.00\nWater 1.5L 10.00\nWater 1.5L 20.00');

    expect(result.items).toHaveLength(3);
  });

  it('(F) parses decimal-comma prices (not just decimal-point) correctly', () => {
    const result = parseReceiptText('Shop\nMilk 45,00\nTOTAL 45,00');

    expect(result.items[0]).toMatchObject({ unitPrice: 45, lineTotal: 45 });
    expect(result.total).toBe(45);
  });
});

describe('parseReceiptText with word-coordinate (bounding box) input', () => {
  it('reconstructs rows from word positions instead of trusting the OCR provider\'s own text line-breaks', () => {
    // Mirrors the spec's own wrapped-description example: a 2-row-tall
    // product (quantity on row 1, description continuing with its price on
    // row 2), a clean single-row product, and another 2-row-tall product.
    const words: OcrWord[] = [
      word('2', 10, 100),
      word('Nescafe', 60, 100),
      word('Classic', 150, 100),
      word('Instant', 60, 145),
      word('Coffee', 150, 145),
      word('200g', 230, 145),
      word('185.00', 500, 145),
      word('1', 10, 190),
      word('Milk', 60, 190),
      word('1L', 130, 190),
      word('45.00', 500, 190),
      word('3', 10, 235),
      word('Pepsi', 60, 235),
      word('Zero', 60, 280),
      word('330ml', 130, 280),
      word('90.00', 500, 280),
    ];

    const result = parseReceiptText('', [], [words]);

    expect(result.items).toHaveLength(3);
    expect(result.items[0]).toMatchObject({ quantity: 2, rawName: 'Nescafe Classic Instant Coffee 200g', lineTotal: 185 });
    expect(result.items[1]).toMatchObject({ quantity: 1, rawName: 'Milk 1L', lineTotal: 45 });
    expect(result.items[2]).toMatchObject({ quantity: 3, rawName: 'Pepsi Zero 330ml', lineTotal: 90 });
  });

  it('falls back to line-based parsing for a segment with no word data, even alongside one that has it', () => {
    const words: OcrWord[] = [word('1', 10, 100), word('Milk', 60, 100), word('10.00', 500, 100)];

    const result = parseReceiptText(['Shop\nBread 5.00', 'this text is ignored because words win'], [], [undefined, words]);

    expect(result.items.map((item) => item.rawName)).toEqual(['Bread', 'Milk']);
    expect(result.items[1]).toMatchObject({ lineTotal: 10 });
  });
});

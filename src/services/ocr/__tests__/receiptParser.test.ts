import { parseReceiptText } from '../receiptParser';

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

});

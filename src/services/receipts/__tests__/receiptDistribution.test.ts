import { buildReceiptForSaving, findDuplicateReceipt } from '../receiptDistribution';
import type { ReviewLineItem } from '../receiptProcessingPipeline';
import type { Product, Receipt } from '../../../types/entities';

const existingMilk: Product = { id: 'p-milk', name: 'Milk', categoryId: 'food-groceries', unit: 'l', unitSize: 1 };

function makeItem(overrides: Partial<ReviewLineItem>): ReviewLineItem {
  return {
    id: 'line-1',
    rawName: 'Milk 1L',
    quantity: 1,
    unitPrice: 45,
    lineTotal: 45,
    discountAmount: 0,
    confidence: 0.9,
    match: { bestMatch: null, alternates: [], extractedPackage: null },
    resolution: 'new-product',
    newProductCategory: 'other',
    newProductUnit: 'l',
    newProductUnitSize: 1,
    ...overrides,
  };
}

describe('buildReceiptForSaving', () => {
  it('resolves an auto-matched item to the existing product id, with no new product created', () => {
    const item = makeItem({
      resolution: 'auto-match',
      match: { bestMatch: { product: existingMilk, confidence: 0.95 }, alternates: [], extractedPackage: null },
    });

    const result = buildReceiptForSaving({ supermarketId: 'sm-carrefour', purchaseDate: '2026-12-03', currency: 'EGP', items: [item] });

    expect(result.newProducts).toHaveLength(0);
    expect(result.items[0].productId).toBe('p-milk');
    expect(result.priceObservations[0].productId).toBe('p-milk');
  });

  it('creates a new product for an unmatched item', () => {
    const item = makeItem({ resolution: 'new-product' });
    const result = buildReceiptForSaving({ supermarketId: 'sm-carrefour', purchaseDate: '2026-12-03', currency: 'EGP', items: [item] });

    expect(result.newProducts).toHaveLength(1);
    expect(result.newProducts[0].name).toBe('Milk 1L');
    expect(result.items[0].productId).toBe(result.newProducts[0].id);
  });

  it('excludes removed items from the saved receipt entirely', () => {
    const kept = makeItem({ id: 'line-1', rawName: 'Milk 1L' });
    const removed = makeItem({ id: 'line-2', rawName: 'Bread', resolution: 'removed' });

    const result = buildReceiptForSaving({ supermarketId: 'sm-carrefour', purchaseDate: '2026-12-03', currency: 'EGP', items: [kept, removed] });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].rawName).toBe('Milk 1L');
  });

  it('computes the receipt total from the line\'s own recognized total and discount, not unit price * quantity', () => {
    // lineTotal is the authoritative, recognized total for the row — not
    // recomputed from unitPrice * quantity, which would lose precision for
    // weight-based items. Here it legitimately differs from 2 * 45 (90) to
    // prove it isn't silently re-derived.
    const item = makeItem({ quantity: 2, unitPrice: 45, lineTotal: 92, discountAmount: 5 });
    const result = buildReceiptForSaving({ supermarketId: 'sm-carrefour', purchaseDate: '2026-12-03', currency: 'EGP', items: [item] });

    // 92 - 5 = 87
    expect(result.receipt.totalAmount).toBe(87);
  });

  it('never creates a price observation for an item resolved to no product', () => {
    const item = makeItem({ resolution: 'manual-match', selectedProductId: undefined });
    const result = buildReceiptForSaving({ supermarketId: 'sm-carrefour', purchaseDate: '2026-12-03', currency: 'EGP', items: [item] });

    expect(result.priceObservations).toHaveLength(0);
    expect(result.items[0].productId).toBeUndefined();
  });
});

describe('findDuplicateReceipt', () => {
  const receipts: Receipt[] = [
    {
      id: 'r-1',
      supermarketId: 'sm-carrefour',
      purchaseDate: '2026-12-03',
      totalAmount: 185,
      currency: 'EGP',
      status: 'confirmed',
      itemCount: 3,
      createdAt: '2026-12-03T10:00:00.000Z',
    },
  ];

  it('flags the same supermarket/date/total as a likely duplicate', () => {
    const duplicate = findDuplicateReceipt(receipts, { supermarketId: 'sm-carrefour', purchaseDate: '2026-12-03', totalAmount: 185 });
    expect(duplicate?.id).toBe('r-1');
  });

  it('does not flag a different total on the same day as a duplicate', () => {
    const duplicate = findDuplicateReceipt(receipts, { supermarketId: 'sm-carrefour', purchaseDate: '2026-12-03', totalAmount: 90 });
    expect(duplicate).toBeNull();
  });
});

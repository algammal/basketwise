import { matchProduct, normalizeProductName, extractPackageSize, similarityScore } from '../productMatcher';
import type { Product } from '../../../types/entities';

const milk1L: Product = { id: 'p-milk-1l', name: 'Milk', brand: 'Juhayna', categoryId: 'food-groceries', unit: 'l', unitSize: 1 };
const milk2L: Product = { id: 'p-milk-2l', name: 'Milk', brand: 'Juhayna', categoryId: 'food-groceries', unit: 'l', unitSize: 2 };
const oliveOil: Product = { id: 'p-olive-oil', name: 'Olive Oil', brand: 'Afia', categoryId: 'food-groceries', unit: 'l', unitSize: 1 };

describe('normalizeProductName', () => {
  it('strips package size, punctuation, and stopwords', () => {
    expect(normalizeProductName('Fresh Milk 1L')).toBe('milk');
    expect(normalizeProductName('Milk 1 Liter')).toBe('milk');
  });
});

describe('extractPackageSize', () => {
  it('recognizes common unit formats', () => {
    expect(extractPackageSize('Milk 1L')).toEqual({ unit: 'l', size: 1 });
    expect(extractPackageSize('Full Cream Milk 1000ml')).toEqual({ unit: 'ml', size: 1000 });
    expect(extractPackageSize('Rice 2kg')).toEqual({ unit: 'kg', size: 2 });
  });

  it('returns null when no package size is present', () => {
    expect(extractPackageSize('Fresh Bananas')).toBeNull();
  });
});

describe('similarityScore', () => {
  it('scores identical strings as 1', () => {
    expect(similarityScore('milk', 'milk')).toBe(1);
  });

  it('scores reordered tokens highly', () => {
    const score = similarityScore(normalizeProductName('Fresh Milk 1L'), normalizeProductName('Milk 1 Liter Fresh'));
    expect(score).toBeGreaterThan(0.8);
  });

  it('scores unrelated strings low', () => {
    expect(similarityScore('milk', 'olive oil')).toBeLessThan(0.3);
  });
});

describe('matchProduct', () => {
  it('matches "Milk 1L" to an existing 1L milk product with high confidence', () => {
    const result = matchProduct('Milk 1L', [milk1L, milk2L, oliveOil]);
    expect(result.bestMatch?.product.id).toBe('p-milk-1l');
  });

  it('does NOT auto-merge "Milk 1L" into a 2L milk product despite the matching name', () => {
    const result = matchProduct('Milk 1L', [milk2L]);
    expect(result.bestMatch).toBeNull();
    // Still surfaced as an alternate so the review UI can offer a manual override.
    expect(result.alternates.some((c) => c.product.id === 'p-milk-2l')).toBe(true);
  });

  it('never confidently matches two completely different products', () => {
    const result = matchProduct('Olive Oil 1L', [milk1L]);
    expect(result.bestMatch).toBeNull();
  });

  it('extracts the package size from the raw name even when unmatched', () => {
    const result = matchProduct('Sunflower Oil 2.2L', []);
    expect(result.extractedPackage).toEqual({ unit: 'l', size: 2.2 });
    expect(result.bestMatch).toBeNull();
  });

  it('handles OCR spacing noise and reworded units for the same product', () => {
    const basmatiRice: Product = { id: 'p-rice', name: 'Basmati Rice', categoryId: 'food-groceries', unit: 'kg', unitSize: 2 };
    const result = matchProduct('Basmati  Rice 2 Kg', [basmatiRice]);
    expect(result.bestMatch?.product.id).toBe('p-rice');
  });
});

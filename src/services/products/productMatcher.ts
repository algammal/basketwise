import type { Product, ProductUnit } from '../../types/entities';
import { areUnitsComparable } from '../../utils/pricing/normalize';

export interface ProductMatchCandidate {
  product: Product;
  confidence: number; // 0..1
}

export interface ProductMatchResult {
  /** Only set when confidence clears MATCH_THRESHOLD — never guess when uncertain. */
  bestMatch: ProductMatchCandidate | null;
  /** Other plausible candidates (always returned, even when bestMatch is null) so the review UI can offer manual picks. */
  alternates: ProductMatchCandidate[];
  extractedPackage: { unit: ProductUnit; size: number } | null;
}

/** Below this confidence, a match is never auto-applied — the user must confirm or pick manually. */
export const MATCH_THRESHOLD = 0.72;
const MAX_ALTERNATES = 3;

const STOPWORDS = new Set(['the', 'a', 'an', 'fresh', 'pack', 'of', 'brand', 'new']);

// Anchored to the whole (already-isolated) unit token — an unanchored /l\b/
// would also match inside "ml" and misclassify it as liters instead of
// milliliters.
const UNIT_ALIASES: Array<{ pattern: RegExp; unit: ProductUnit }> = [
  { pattern: /^(?:kilo(?:gram)?s?|kgs?)$/i, unit: 'kg' },
  { pattern: /^(?:gram(?:me)?s?|gms?)$/i, unit: 'g' },
  { pattern: /^(?:ml|millilit(?:re|er)s?)$/i, unit: 'ml' },
  { pattern: /^(?:lit(?:re|er)s?|l)$/i, unit: 'l' },
];

const PACKAGE_SIZE_PATTERN = /(\d+(?:\.\d+)?)\s*(kilograms?|kgs?|grams?|grammes?|gms?|litres?|liters?|millilit(?:re|er)s?|ml|l|g|kg)\b/i;

/** Lowercases, strips punctuation/package-size tokens and stopwords, so name comparison is about product identity, not pack size or phrasing. */
export function normalizeProductName(name: string): string {
  const withoutPackage = name.replace(PACKAGE_SIZE_PATTERN, ' ');
  const tokens = withoutPackage
    .toLowerCase()
    .replace(/[^a-z0-9؀-ۿ\s]/gi, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 0 && !STOPWORDS.has(token));
  return tokens.join(' ');
}

/** Extracts a package size/unit from a raw product name, e.g. "Milk 1L" -> { unit: 'l', size: 1 }. */
export function extractPackageSize(name: string): { unit: ProductUnit; size: number } | null {
  const match = name.match(PACKAGE_SIZE_PATTERN);
  if (!match) return null;
  const size = parseFloat(match[1]);
  const unitToken = match[2];
  const alias = UNIT_ALIASES.find(({ pattern }) => pattern.test(unitToken));
  if (!alias || Number.isNaN(size)) return null;
  return { unit: alias.unit, size };
}

function levenshteinDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const matrix: number[][] = Array.from({ length: rows }, (_, i) => [i, ...new Array(cols - 1).fill(0)]);
  for (let j = 0; j < cols; j++) matrix[0][j] = j;

  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(matrix[i - 1][j] + 1, matrix[i][j - 1] + 1, matrix[i - 1][j - 1] + cost);
    }
  }
  return matrix[rows - 1][cols - 1];
}

/** Combines word-overlap (handles reordering) with edit distance (handles typos/OCR noise) into one 0..1 score. */
export function similarityScore(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;

  const tokensA = new Set(a.split(' '));
  const tokensB = new Set(b.split(' '));
  const intersectionSize = [...tokensA].filter((t) => tokensB.has(t)).length;
  const tokenOverlap = (2 * intersectionSize) / (tokensA.size + tokensB.size || 1);

  const maxLen = Math.max(a.length, b.length) || 1;
  const editRatio = 1 - levenshteinDistance(a, b) / maxLen;

  return 0.6 * tokenOverlap + 0.4 * editRatio;
}

/**
 * Finds the best-matching existing product for a raw OCR'd line item name.
 * Never returns a confident `bestMatch` when the name is ambiguous or the
 * package size conflicts with an otherwise-similar product — e.g. "Milk 1L"
 * must not silently merge into an existing "Milk 2L" product.
 */
export function matchProduct(rawName: string, candidates: Product[]): ProductMatchResult {
  const extractedPackage = extractPackageSize(rawName);
  const normalizedRawName = normalizeProductName(rawName);

  const scored: ProductMatchCandidate[] = candidates.map((product) => {
    // Score against both the bare name and the brand-qualified name, and take
    // the best: an OCR line rarely includes the brand (e.g. "Milk 1L"), so
    // always folding "Juhayna" into the comparison would dilute an otherwise
    // perfect match below the threshold.
    const nameOnly = normalizeProductName(product.name);
    const nameWithBrand = normalizeProductName(`${product.brand ?? ''} ${product.name}`);
    let confidence = Math.max(
      similarityScore(normalizedRawName, nameOnly),
      similarityScore(normalizedRawName, nameWithBrand),
    );

    if (extractedPackage) {
      const comparable = areUnitsComparable(extractedPackage.unit, product.unit);
      if (!comparable) {
        confidence *= 0.3; // different measurement family (e.g. weight vs. volume) — almost certainly not the same product
      } else {
        const sizeRatio = Math.min(extractedPackage.size, product.unitSize) / Math.max(extractedPackage.size, product.unitSize || 1);
        if (sizeRatio < 0.85) {
          confidence *= 0.4; // same family, meaningfully different pack size — likely a size variant, not a match
        } else {
          confidence = Math.min(1, confidence + 0.05);
        }
      }
    }

    return { product, confidence };
  });

  scored.sort((a, b) => b.confidence - a.confidence);

  const top = scored[0];
  const bestMatch = top && top.confidence >= MATCH_THRESHOLD ? top : null;
  const alternates = scored.filter((candidate) => candidate !== bestMatch).slice(0, MAX_ALTERNATES);

  return { bestMatch, alternates, extractedPackage };
}

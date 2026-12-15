import type {
  Product,
  ProductCategoryId,
  ProductPriceObservation,
  Receipt,
  ReceiptItem,
  Supermarket,
} from '../../types/entities';

/**
 * Pure aggregations behind the overview dashboard. Every figure here is
 * derived from scanned receipts — nothing is sampled, estimated from
 * averages, or carried over from demo data. When there are no receipts yet,
 * these return zeros and empty lists so the UI can show a real empty state
 * rather than invented numbers.
 */

export interface WeeklySpend {
  label: string;
  value: number;
}

export interface CategorySpend {
  categoryId: ProductCategoryId;
  amount: number;
}

export interface SupermarketSpend {
  supermarketId: string;
  name: string;
  amount: number;
  /** 0-100, relative to the highest-spend store, for bar widths. */
  sharePercent: number;
}

export interface PriceMovement {
  productId: string;
  name: string;
  brand?: string;
  previousPrice: number;
  latestPrice: number;
  deltaPercent: number;
}

/** Receipts for a month, confirmed only — unconfirmed scans never count toward spending. */
export function confirmedReceiptsForMonth(receipts: Receipt[], isoMonth: string): Receipt[] {
  return receipts.filter((receipt) => receipt.status === 'confirmed' && receipt.purchaseDate.startsWith(isoMonth));
}

/** Average spend per elapsed day of the month so far (not per calendar day of a full month). */
export function getDailyBurn(totalSpent: number, isoMonth: string, now: Date = new Date()): number {
  if (totalSpent <= 0) return 0;
  const elapsedDays = isoMonth === `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    ? now.getDate()
    : daysInMonth(isoMonth);
  return elapsedDays > 0 ? totalSpent / elapsedDays : 0;
}

/** Projects the month-end total at the current burn rate, as a % over/under budget. Null when there's no budget to compare against. */
export function getProjectedSurplusPercent(
  totalSpent: number,
  monthlyBudget: number,
  isoMonth: string,
  now: Date = new Date(),
): number | null {
  if (monthlyBudget <= 0) return null;
  const dailyBurn = getDailyBurn(totalSpent, isoMonth, now);
  const projectedTotal = dailyBurn * daysInMonth(isoMonth);
  return ((monthlyBudget - projectedTotal) / monthlyBudget) * 100;
}

/** Buckets a month's receipts into calendar weeks (W1 = days 1-7, and so on). */
export function getWeeklySpend(receipts: Receipt[], isoMonth: string): WeeklySpend[] {
  const weekCount = Math.ceil(daysInMonth(isoMonth) / 7);
  const buckets = Array.from({ length: weekCount }, (_, index) => ({ label: `W${index + 1}`, value: 0 }));

  for (const receipt of confirmedReceiptsForMonth(receipts, isoMonth)) {
    const day = Number(receipt.purchaseDate.slice(8, 10));
    const weekIndex = Math.min(buckets.length - 1, Math.floor((day - 1) / 7));
    buckets[weekIndex].value += receipt.totalAmount;
  }

  return buckets;
}

/** Spend per category across the given receipts, highest first. Items with no matched product have no category and are left out rather than guessed into one. */
export function getCategorySpend(
  receipts: Receipt[],
  itemsByReceiptId: Record<string, ReceiptItem[]>,
  products: Product[],
): CategorySpend[] {
  const categoryOf = new Map(products.map((product) => [product.id, product.categoryId]));
  const totals = new Map<ProductCategoryId, number>();

  for (const receipt of receipts) {
    for (const item of itemsByReceiptId[receipt.id] ?? []) {
      if (!item.productId) continue;
      const categoryId = categoryOf.get(item.productId);
      if (!categoryId) continue;
      totals.set(categoryId, (totals.get(categoryId) ?? 0) + item.lineTotal);
    }
  }

  return Array.from(totals.entries())
    .map(([categoryId, amount]) => ({ categoryId, amount }))
    .sort((a, b) => b.amount - a.amount);
}

/** Categories treated as essentials for the staples-vs-discretionary split. */
const ESSENTIAL_CATEGORIES: ProductCategoryId[] = ['food-groceries', 'household-essentials', 'cleaning-supplies'];

/** Share of categorized spend that went to essentials, 0-100. Null when nothing is categorized yet. */
export function getEssentialsSharePercent(categorySpend: CategorySpend[]): number | null {
  const total = categorySpend.reduce((sum, entry) => sum + entry.amount, 0);
  if (total <= 0) return null;
  const essentials = categorySpend
    .filter((entry) => ESSENTIAL_CATEGORIES.includes(entry.categoryId))
    .reduce((sum, entry) => sum + entry.amount, 0);
  return (essentials / total) * 100;
}

/** Spend per store, highest first, with bar widths relative to the top store. */
export function getSupermarketSpend(receipts: Receipt[], supermarkets: Supermarket[]): SupermarketSpend[] {
  const nameOf = new Map(supermarkets.map((supermarket) => [supermarket.id, supermarket.name]));
  const totals = new Map<string, number>();

  for (const receipt of receipts) {
    totals.set(receipt.supermarketId, (totals.get(receipt.supermarketId) ?? 0) + receipt.totalAmount);
  }

  const rows = Array.from(totals.entries())
    .map(([supermarketId, amount]) => ({
      supermarketId,
      name: nameOf.get(supermarketId) ?? 'Unknown store',
      amount,
      sharePercent: 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const highest = rows[0]?.amount ?? 0;
  return rows.map((row) => ({ ...row, sharePercent: highest > 0 ? (row.amount / highest) * 100 : 0 }));
}

/**
 * Products whose price actually changed between their two most recent
 * observations. Only real repeat observations qualify — a product seen once
 * has no movement to report, and nothing is inferred from other stores or
 * historical averages.
 */
export function getPriceMovements(
  observations: ProductPriceObservation[],
  products: Product[],
  limit = 2,
): PriceMovement[] {
  const byProduct = new Map<string, ProductPriceObservation[]>();
  for (const observation of observations) {
    const existing = byProduct.get(observation.productId);
    if (existing) {
      existing.push(observation);
    } else {
      byProduct.set(observation.productId, [observation]);
    }
  }

  const movements: PriceMovement[] = [];
  for (const [productId, productObservations] of byProduct) {
    if (productObservations.length < 2) continue;
    const sorted = [...productObservations].sort((a, b) => a.observedAt.localeCompare(b.observedAt));
    const latest = sorted[sorted.length - 1];
    const previous = sorted[sorted.length - 2];
    if (previous.price <= 0 || latest.price === previous.price) continue;

    const product = products.find((candidate) => candidate.id === productId);
    if (!product) continue;

    movements.push({
      productId,
      name: product.name,
      brand: product.brand,
      previousPrice: previous.price,
      latestPrice: latest.price,
      deltaPercent: ((latest.price - previous.price) / previous.price) * 100,
    });
  }

  return movements
    .sort((a, b) => Math.abs(b.deltaPercent) - Math.abs(a.deltaPercent))
    .slice(0, limit);
}

/** Most recently scanned receipts first. */
export function getRecentReceipts(receipts: Receipt[], limit = 2): Receipt[] {
  return [...receipts].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
}

function daysInMonth(isoMonth: string): number {
  const [year, month] = isoMonth.split('-').map(Number);
  return new Date(year, month, 0).getDate();
}

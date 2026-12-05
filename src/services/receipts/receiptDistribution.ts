import type {
  CurrencyCode,
  Product,
  ProductPriceObservation,
  Receipt,
  ReceiptItem,
} from '../../types/entities';
import type { ReviewLineItem } from './receiptProcessingPipeline';
import { sqliteReceiptRepository } from '../database/sqliteReceiptRepository';
import { sqliteProductRepository } from '../database/sqliteProductRepository';
import { addReceipt } from '../../store/slices/receiptSlice';
import { addProduct, addPriceObservation } from '../../store/slices/productSlice';
import type { AppDispatch } from '../../store';

export interface DistributionInput {
  supermarketId: string;
  branchId?: string;
  purchaseDate: string;
  currency: CurrencyCode;
  items: ReviewLineItem[];
}

export interface DistributionResult {
  receipt: Receipt;
  items: ReceiptItem[];
  newProducts: Product[];
  priceObservations: ProductPriceObservation[];
}

/**
 * Resolves each reviewed line item to a concrete product (existing or newly
 * created) and builds the records ready for persistence. Pure/synchronous —
 * no I/O — so it's easy to unit test independently of Redux or SQLite.
 */
export function buildReceiptForSaving(input: DistributionInput): DistributionResult {
  const receiptId = `r-${Date.now()}`;
  const newProducts: Product[] = [];
  const priceObservations: ProductPriceObservation[] = [];
  const receiptItems: ReceiptItem[] = [];

  const activeItems = input.items.filter((item) => item.resolution !== 'removed');

  activeItems.forEach((item, index) => {
    let productId: string | undefined;

    if (item.resolution === 'auto-match' && item.match.bestMatch) {
      productId = item.match.bestMatch.product.id;
    } else if (item.resolution === 'manual-match' && item.selectedProductId) {
      productId = item.selectedProductId;
    } else if (item.resolution === 'new-product') {
      const newProduct: Product = {
        id: `p-new-${Date.now()}-${index}`,
        name: item.rawName.trim(),
        categoryId: item.newProductCategory ?? 'other',
        unit: item.newProductUnit ?? 'pcs',
        unitSize: item.newProductUnitSize ?? 1,
      };
      newProducts.push(newProduct);
      productId = newProduct.id;
    }

    // Use the line's own recognized total rather than re-deriving it from
    // unitPrice * quantity — unitPrice is back-derived from lineTotal for
    // weight-based items (e.g. 0.53kg), so recomputing it this way
    // reintroduces rounding error across the receipt.
    const lineTotal = item.lineTotal - item.discountAmount;
    const itemId = `${receiptId}-item-${index}`;

    receiptItems.push({
      id: itemId,
      receiptId,
      productId,
      rawName: item.rawName,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      discountAmount: item.discountAmount,
      lineTotal,
    });

    if (productId) {
      priceObservations.push({
        id: `obs-${itemId}`,
        productId,
        supermarketId: input.supermarketId,
        branchId: input.branchId,
        receiptId,
        price: item.unitPrice,
        discountAmount: item.discountAmount,
        observedAt: input.purchaseDate,
        currency: input.currency,
      });
    }
  });

  const totalAmount = receiptItems.reduce((sum, item) => sum + item.lineTotal, 0);

  const receipt: Receipt = {
    id: receiptId,
    supermarketId: input.supermarketId,
    branchId: input.branchId,
    purchaseDate: input.purchaseDate,
    totalAmount,
    currency: input.currency,
    status: 'confirmed',
    itemCount: receiptItems.length,
    createdAt: new Date().toISOString(),
  };

  return { receipt, items: receiptItems, newProducts, priceObservations };
}

/** Same supermarket, same date, same total within a cent — very likely the same receipt scanned twice. */
export function findDuplicateReceipt(
  existingReceipts: Receipt[],
  candidate: { supermarketId: string; purchaseDate: string; totalAmount: number },
): Receipt | null {
  return (
    existingReceipts.find(
      (receipt) =>
        receipt.supermarketId === candidate.supermarketId &&
        receipt.purchaseDate === candidate.purchaseDate &&
        Math.abs(receipt.totalAmount - candidate.totalAmount) < 0.01,
    ) ?? null
  );
}

/**
 * Writes the built receipt to both Redux (immediate in-session reactivity)
 * and SQLite (durable persistence across app restarts). The SQLite write is
 * not best-effort — a failure is re-thrown so the caller can surface it,
 * since silently discarding a confirmed receipt would violate "never
 * silently discard receipt information."
 */
export async function persistReceipt(result: DistributionResult, dispatch: AppDispatch): Promise<void> {
  for (const product of result.newProducts) {
    dispatch(addProduct(product));
  }
  for (const observation of result.priceObservations) {
    dispatch(addPriceObservation(observation));
  }
  dispatch(addReceipt({ receipt: result.receipt, items: result.items }));

  for (const product of result.newProducts) {
    await sqliteProductRepository.upsert(product);
  }
  // create() inserts the receipt, its items, and one price observation per
  // resolved item in a single transaction — don't also insert observations
  // here, or SQLite would get each one twice.
  await sqliteReceiptRepository.create(result.receipt, result.items);
}

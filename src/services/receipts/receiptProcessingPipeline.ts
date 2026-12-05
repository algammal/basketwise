import { ocrService } from '../ocr';
import { parseReceiptText, type ParsedReceipt } from '../ocr/receiptParser';
import { matchProduct, type ProductMatchResult } from '../products/productMatcher';
import type { Product, ProductCategoryId, ProductUnit } from '../../types/entities';
import type { OcrWord } from '../ocr/types';

/**
 * Genuine pipeline stages — each corresponds to a real step actually
 * completing, never a fake elapsed-time percentage.
 */
export type ProcessingStage =
  | 'preparing'
  | 'reading-text'
  | 'identifying-supermarket'
  | 'extracting-products'
  | 'matching-products'
  | 'ready-for-review';

export interface StageProgress {
  /** Set when reading-text is processing one of several captured segments (a long receipt split across photos). */
  segment?: { current: number; total: number };
}

export type ItemResolution = 'auto-match' | 'manual-match' | 'new-product' | 'removed';

export interface ReviewLineItem {
  id: string;
  rawName: string;
  quantity: number;
  unitPrice: number;
  /**
   * The line's actual total, as printed/recognized on the receipt — the
   * authoritative figure. `unitPrice` is only derived from this for display
   * and editing; re-deriving the total as `unitPrice * quantity` instead of
   * using this directly re-introduces rounding error for weight-based items
   * (e.g. 0.53kg) and can make the receipt-wide total drift from what's
   * actually printed.
   */
  lineTotal: number;
  discountAmount: number;
  /** How confident the parser was about this line's quantity/price split. */
  confidence: number;
  match: ProductMatchResult;
  resolution: ItemResolution;
  /** Set when resolution is 'manual-match'. */
  selectedProductId?: string;
  /** Set (and editable) when resolution is 'new-product'. */
  newProductCategory?: ProductCategoryId;
  newProductUnit?: ProductUnit;
  newProductUnitSize?: number;
}

export interface ReceiptProcessingResult {
  rawText: string;
  ocrSource: 'mock' | 'provider';
  ocrProviderName?: string;
  parsed: ParsedReceipt;
  items: ReviewLineItem[];
}

/**
 * Runs capture → OCR → parse → match as one pipeline, reporting each real
 * stage as it completes. OCR, parsing, and matching stay in separate
 * modules (src/services/ocr, src/services/products) — this just sequences
 * them and attaches a per-line review/resolution shape the UI can edit.
 *
 * Accepts multiple images so a long receipt split across several photos
 * (thermal paper that runs off the bottom of one frame) can be scanned as
 * one logical receipt: each segment is OCR'd independently and their raw
 * text is concatenated, in capture order, before parsing — the parser
 * itself doesn't need to know a receipt spanned more than one photo.
 */
export async function processReceiptImages(
  imageUris: string[],
  existingProducts: Product[],
  knownSupermarketNames: string[],
  onStageChange?: (stage: ProcessingStage, progress?: StageProgress) => void,
): Promise<ReceiptProcessingResult> {
  onStageChange?.('preparing');

  const rawTextSegments: string[] = [];
  const wordsPerSegment: (OcrWord[] | undefined)[] = [];
  let ocrSource: 'mock' | 'provider' = 'mock';
  let ocrProviderName: string | undefined;

  for (let i = 0; i < imageUris.length; i++) {
    onStageChange?.('reading-text', imageUris.length > 1 ? { segment: { current: i + 1, total: imageUris.length } } : undefined);
    const ocrResult = await ocrService.recognizeReceipt(imageUris[i]);
    rawTextSegments.push(ocrResult.rawText);
    wordsPerSegment.push(ocrResult.words);
    ocrSource = ocrResult.source;
    ocrProviderName = ocrResult.providerName;
  }

  // Joined only for display/debugging — parsing itself gets the segments
  // separately (see parseReceiptText) so item-building never bridges a
  // photo boundary.
  const rawText = rawTextSegments.join('\n');

  onStageChange?.('identifying-supermarket');
  const parsed = parseReceiptText(rawTextSegments, knownSupermarketNames, wordsPerSegment);

  onStageChange?.('extracting-products');
  onStageChange?.('matching-products');
  const items: ReviewLineItem[] = parsed.items.map((item, index) => {
    const match = matchProduct(item.rawName, existingProducts);
    const extractedPackage = match.extractedPackage;
    return {
      id: `line-${index}-${Date.now()}`,
      rawName: item.rawName,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
      discountAmount: 0,
      confidence: item.confidence,
      match,
      resolution: match.bestMatch ? 'auto-match' : 'new-product',
      newProductCategory: 'other',
      newProductUnit: extractedPackage?.unit ?? 'pcs',
      newProductUnitSize: extractedPackage?.size ?? 1,
    };
  });

  onStageChange?.('ready-for-review');

  return { rawText, ocrSource, ocrProviderName, parsed, items };
}

export const STAGE_LABELS: Record<ProcessingStage, string> = {
  preparing: 'Preparing receipt…',
  'reading-text': 'Reading receipt text…',
  'identifying-supermarket': 'Identifying supermarket…',
  'extracting-products': 'Extracting products…',
  'matching-products': 'Matching existing products…',
  'ready-for-review': 'Preparing receipt for review…',
};

export function stageLabel(stage: ProcessingStage, progress?: StageProgress): string {
  if (stage === 'reading-text' && progress?.segment) {
    return `Reading receipt text… (part ${progress.segment.current} of ${progress.segment.total})`;
  }
  return STAGE_LABELS[stage];
}

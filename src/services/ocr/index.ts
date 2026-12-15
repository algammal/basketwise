import { RemoteOcrService } from './remoteOcrService';
import type { OcrService } from './types';

export * from './types';
export { parseReceiptText, type ParsedReceipt, type ParsedReceiptItem } from './receiptParser';

/**
 * Single resolution point for which OcrService implementation is active.
 * There is deliberately no mock/sample fallback: every product, price and
 * receipt in this app must come from a real scan, so when OCR isn't
 * configured we fail loudly rather than quietly inventing data that would
 * then flow into spending totals and price history.
 */
const apiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;

class UnconfiguredOcrService implements OcrService {
  async recognizeReceipt(): Promise<never> {
    throw new Error(
      'Receipt scanning is not configured: set EXPO_PUBLIC_API_BASE_URL to your deployed OCR backend and restart the dev server.',
    );
  }
}

export const ocrService: OcrService = apiBaseUrl ? new RemoteOcrService(apiBaseUrl) : new UnconfiguredOcrService();

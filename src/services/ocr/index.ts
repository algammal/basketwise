import { mockOcrService } from './mockOcrService';
import { RemoteOcrService } from './remoteOcrService';
import type { OcrService } from './types';

export * from './types';
export { parseReceiptText, type ParsedReceipt, type ParsedReceiptItem } from './receiptParser';

/**
 * Single resolution point for which OcrService implementation is active.
 * Uses the real provider only once EXPO_PUBLIC_API_BASE_URL is configured
 * (pointing at a deployed instance of this app's own server, which proxies
 * to ocr.space — see src/app/api/ocr+api.ts) — otherwise falls back to the
 * mock so the app always works out of the box.
 */
const apiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;

export const ocrService: OcrService = apiBaseUrl ? new RemoteOcrService(apiBaseUrl) : mockOcrService;

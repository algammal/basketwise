export interface OcrReceiptResult {
  /** Raw recognized text, newline-separated — the parsing layer (receiptParser.ts) turns this into structured data. */
  rawText: string;
  /** Whether this came from a real OCR provider or the dev mock. Surfaced in the UI so results are never silently treated as real recognition. */
  source: 'mock' | 'provider';
  providerName?: string;
}

/**
 * Integration boundary for receipt OCR. Swap the active implementation in
 * index.ts without touching any caller — OCR only produces raw text;
 * everything else (parsing, matching, persistence) is a separate layer.
 */
export interface OcrService {
  recognizeReceipt(imageUri: string): Promise<OcrReceiptResult>;
}

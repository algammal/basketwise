/** A recognized word's pixel bounding box within its source image. */
export interface OcrWord {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface OcrReceiptResult {
  /** Raw recognized text, newline-separated — the parsing layer (receiptParser.ts) turns this into structured data. */
  rawText: string;
  /** Whether this came from a real OCR provider or the dev mock. Surfaced in the UI so results are never silently treated as real recognition. */
  source: 'mock' | 'provider';
  providerName?: string;
  /**
   * Word-level bounding boxes, when the provider returns them. When present,
   * the parser reconstructs physical rows from these positions instead of
   * from the provider's own text line-breaks, which is far more reliable on
   * dense multi-column receipts. Absent for the mock service and providers
   * that don't support it — parsing falls back to line-based reconstruction.
   */
  words?: OcrWord[];
}

/**
 * Integration boundary for receipt OCR. Swap the active implementation in
 * index.ts without touching any caller — OCR only produces raw text;
 * everything else (parsing, matching, persistence) is a separate layer.
 */
export interface OcrService {
  recognizeReceipt(imageUri: string): Promise<OcrReceiptResult>;
}

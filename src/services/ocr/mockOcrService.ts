import type { OcrService, OcrReceiptResult } from './types';

/**
 * Realistic sample OCR text blobs — not pre-parsed structured data. The mock
 * exists to exercise the real parsing pipeline (receiptParser.ts) end to
 * end during development, the same way a real provider's raw text would.
 * Alternates between an English and a mixed Arabic/English sample so both
 * language paths get exercised without a live provider.
 */
const SAMPLE_RECEIPTS = [
  `Carrefour
Maadi City Centre
03/12/2026

Milk 1L         2 x 45.00    90.00
Bread           1 x 20.00    20.00
Eggs            1 x 85.00    85.00
Olive Oil 1L    1 x 189.00   189.00
Discount                    -10.00

SUBTOTAL                    374.00
TOTAL                       364.00
EGP`,
  `كارفور
فرع المعادي
٠٣/١٢/٢٠٢٦

حليب ١ لتر        ٢ × ٤٥.٠٠    ٩٠.٠٠
خبز               ١ × ٢٠.٠٠    ٢٠.٠٠
بيض               ١ × ٨٥.٠٠    ٨٥.٠٠
خصم                            -١٠.٠٠

الإجمالي                      185.00
ج.م`,
];

export class MockOcrService implements OcrService {
  private callCount = 0;

  async recognizeReceipt(_imageUri: string): Promise<OcrReceiptResult> {
    // Simulate processing latency so the review UI's loading state is exercised.
    await new Promise((resolve) => setTimeout(resolve, 900));

    const rawText = SAMPLE_RECEIPTS[this.callCount % SAMPLE_RECEIPTS.length];
    this.callCount += 1;

    return { source: 'mock', rawText };
  }
}

export const mockOcrService = new MockOcrService();

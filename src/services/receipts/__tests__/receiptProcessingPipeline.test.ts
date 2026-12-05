import { processReceiptImages } from '../receiptProcessingPipeline';

jest.mock('../../ocr', () => ({
  ocrService: {
    recognizeReceipt: jest.fn(async (uri: string) => {
      if (uri === 'photo-1') {
        return { source: 'provider' as const, rawText: 'Shop\nMilk 10.00\nBread 5.00' };
      }
      return { source: 'provider' as const, rawText: 'Eggs 8.00\nTOTAL 23.00' };
    }),
  },
}));

describe('processReceiptImages', () => {
  it('accumulates OCR results from every image instead of overwriting earlier ones', async () => {
    const result = await processReceiptImages(['photo-1', 'photo-2'], [], []);

    // Neither segment's raw text is lost.
    expect(result.rawText).toContain('Milk 10.00');
    expect(result.rawText).toContain('Eggs 8.00');

    // Every segment's products made it into the final item list.
    const names = result.items.map((item) => item.rawName);
    expect(names).toEqual(['Milk', 'Bread', 'Eggs']);
    expect(result.parsed.total).toBe(23);
  });
});

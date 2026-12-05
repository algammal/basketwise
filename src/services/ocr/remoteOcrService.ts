import { File } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import type { OcrService, OcrReceiptResult, OcrWord } from './types';

// ocr.space's free plan rejects anything over 1.5MB; stay under that with margin.
const MAX_UPLOAD_BYTES = 1.4 * 1024 * 1024;

/**
 * Real OCR provider — uploads the captured image to this app's own backend
 * proxy (src/app/api/ocr+api.ts), which calls ocr.space server-side so the
 * API key never ships in the client bundle. Requires the Expo Router server
 * to actually be deployed and `EXPO_PUBLIC_API_BASE_URL` to point at it —
 * see README/.env.example. Falls back to the mock automatically if that's
 * not configured (see index.ts).
 */
export class RemoteOcrService implements OcrService {
  constructor(private readonly apiBaseUrl: string) {}

  async recognizeReceipt(imageUri: string): Promise<OcrReceiptResult> {
    const uploadUri = await shrinkToFitUploadLimit(imageUri);
    const file = new File(uploadUri);
    const result = await file.upload(`${this.apiBaseUrl}/api/ocr`, { httpMethod: 'POST' });

    if (result.status < 200 || result.status >= 300) {
      const message = safeParseError(result.body) ?? `OCR request failed (${result.status}).`;
      throw new Error(message);
    }

    const parsed = JSON.parse(result.body) as { rawText?: string; words?: OcrWord[]; error?: string };
    if (parsed.error || !parsed.rawText) {
      throw new Error(parsed.error ?? 'OCR provider returned no text.');
    }

    return { source: 'provider', providerName: 'ocr.space', rawText: parsed.rawText, words: parsed.words };
  }
}

/** Progressively resizes/compresses a photo until it fits ocr.space's free-plan size cap. */
async function shrinkToFitUploadLimit(imageUri: string): Promise<string> {
  const attempts = [
    { width: 2000, compress: 0.7 },
    { width: 1600, compress: 0.55 },
    { width: 1200, compress: 0.4 },
    { width: 900, compress: 0.3 },
  ];

  let uri = imageUri;
  for (const attempt of attempts) {
    const manipulated = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: attempt.width } }], {
      compress: attempt.compress,
      format: ImageManipulator.SaveFormat.JPEG,
    });
    uri = manipulated.uri;
    if (new File(uri).size <= MAX_UPLOAD_BYTES) {
      return uri;
    }
  }
  return uri;
}

function safeParseError(body: string): string | null {
  try {
    const parsed = JSON.parse(body) as { error?: string };
    return parsed.error ?? null;
  } catch {
    return null;
  }
}

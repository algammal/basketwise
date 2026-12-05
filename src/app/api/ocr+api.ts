/**
 * Server-only OCR proxy (Expo Router API route). The client never sees
 * `OCR_SPACE_API_KEY` — files suffixed `+api.ts` are excluded from the
 * client bundle by Expo Router, so secrets referenced here stay on the
 * server (see app.json's `web.output: "server"`, required for API routes).
 *
 * Provider: ocr.space, chosen over Google Cloud Vision because its free
 * tier (500 requests/day) needs no credit card or billing account. Tradeoff:
 * weaker mixed Arabic/English recognition than Cloud Vision's
 * DOCUMENT_TEXT_DETECTION — acceptable since every parsed field still goes
 * through the human review screen before saving.
 *
 * Request: POST with the raw JPEG/PNG bytes as the body (expo-file-system's
 * `File.upload()` with the default BINARY_CONTENT upload type sends exactly
 * this). Response: `{ rawText: string, words?: OverlayWord[] }`, or
 * `{ error: string }` on failure.
 *
 * `words` carries each recognized word's pixel bounding box (same provider,
 * just an extra request flag — `isOverlayRequired=true` doesn't change
 * `ParsedText` or cost more on this plan). The client's row-reconstruction
 * groups these by vertical position itself rather than trusting ocr.space's
 * own line grouping, which is driven by the same layout heuristics that
 * `isTable` sometimes gets wrong on dense multi-column receipts.
 */
export interface OverlayWord {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
}
export async function POST(request: Request): Promise<Response> {
  const apiKey = process.env.OCR_SPACE_API_KEY;
  if (!apiKey) {
    return Response.json(
      { error: 'OCR is not configured on this server: OCR_SPACE_API_KEY is not set.' },
      { status: 500 },
    );
  }

  let imageBytes: ArrayBuffer;
  try {
    imageBytes = await request.arrayBuffer();
  } catch {
    return Response.json({ error: 'Could not read the uploaded image.' }, { status: 400 });
  }

  if (imageBytes.byteLength === 0) {
    return Response.json({ error: 'No image data received.' }, { status: 400 });
  }

  const base64Image = `data:image/jpeg;base64,${Buffer.from(imageBytes).toString('base64')}`;

  const form = new URLSearchParams();
  form.set('base64Image', base64Image);
  // Engine 2 is ocr.space's engine tuned for receipts/invoices.
  form.set('OCREngine', '2');
  form.set('scale', 'true');
  form.set('isOverlayRequired', 'true');
  // Without this, multi-column receipts (qty | description | amount) come
  // back as three separate blocks of lines instead of row by row — isTable
  // asks the engine to preserve the original row order.
  form.set('isTable', 'true');

  let ocrResponse: Response;
  try {
    ocrResponse = await fetch('https://api.ocr.space/parse/image', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        apikey: apiKey,
      },
      body: form.toString(),
    });
  } catch {
    return Response.json({ error: 'Could not reach the OCR provider. Check network connectivity and retry.' }, { status: 502 });
  }

  if (!ocrResponse.ok) {
    const bodyText = await ocrResponse.text().catch(() => '');
    return Response.json(
      { error: `OCR provider returned ${ocrResponse.status}: ${bodyText.slice(0, 300)}` },
      { status: 502 },
    );
  }

  const data = await ocrResponse.json();

  if (data?.IsErroredOnProcessing) {
    const message = Array.isArray(data?.ErrorMessage) ? data.ErrorMessage.join('; ') : data?.ErrorMessage;
    return Response.json({ error: `OCR provider error: ${message ?? 'unknown error'}` }, { status: 502 });
  }

  const parsedResults: Array<{
    ParsedText?: string;
    TextOverlay?: { Lines?: Array<{ Words?: Array<{ WordText?: string; Left?: number; Top?: number; Width?: number; Height?: number }> }> };
  }> = data?.ParsedResults ?? [];

  const rawText: string = parsedResults
    .map((result) => result.ParsedText ?? '')
    .join('\n')
    .trim();

  if (!rawText) {
    return Response.json({ error: 'No text could be detected in this image.' }, { status: 422 });
  }

  // Flattened across every line ocr.space grouped words into — the client
  // re-groups into rows itself from these raw positions, so ocr.space's own
  // line grouping (which this doesn't fully trust) only matters as a source
  // of individual word boxes, not as the row structure.
  const words: OverlayWord[] = parsedResults.flatMap((result) =>
    (result.TextOverlay?.Lines ?? []).flatMap((line) =>
      (line.Words ?? [])
        .filter((word) => word.WordText && word.Left !== undefined && word.Top !== undefined)
        .map((word) => ({
          text: word.WordText!,
          left: word.Left!,
          top: word.Top!,
          width: word.Width ?? 0,
          height: word.Height ?? 0,
        })),
    ),
  );

  return Response.json({ rawText, words });
}

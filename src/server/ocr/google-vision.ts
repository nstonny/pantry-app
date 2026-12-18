import { groupIntoRows, type OcrWord } from './rows';
import type { OcrProvider } from './types';

const ENDPOINT = 'https://vision.googleapis.com/v1/images:annotate';

interface Vertex {
  x?: number;
  y?: number;
}
interface VisionWord {
  boundingBox?: { vertices?: Vertex[] };
  symbols?: { text?: string }[];
}
interface VisionAnnotation {
  text?: string;
  pages?: {
    confidence?: number;
    blocks?: { paragraphs?: { words?: VisionWord[] }[] }[];
  }[];
}
interface VisionResponse {
  responses?: {
    fullTextAnnotation?: VisionAnnotation;
    error?: { code?: number; message?: string };
  }[];
  error?: { code?: number; message?: string };
}

/** Every word of the page with its bounding box (a missing vertex coordinate is 0). */
export function wordsFromAnnotation(annotation: VisionAnnotation | undefined): OcrWord[] {
  const out: OcrWord[] = [];
  for (const page of annotation?.pages ?? [])
    for (const block of page.blocks ?? [])
      for (const paragraph of block.paragraphs ?? [])
        for (const word of paragraph.words ?? []) {
          const text = (word.symbols ?? []).map((s) => s.text ?? '').join('');
          const vs = word.boundingBox?.vertices ?? [];
          if (text === '' || vs.length === 0) continue;
          const xs = vs.map((v) => v.x ?? 0);
          const ys = vs.map((v) => v.y ?? 0);
          out.push({
            text,
            x0: Math.min(...xs),
            y0: Math.min(...ys),
            x1: Math.max(...xs),
            y1: Math.max(...ys),
          });
        }
  return out;
}

/** Google Cloud Vision, DOCUMENT_TEXT_DETECTION (the mode meant for dense and handwritten text). */
export function googleVision(apiKey: string): OcrProvider {
  return {
    name: 'google-vision',
    async read(image) {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey },
        body: JSON.stringify({
          requests: [
            {
              image: { content: image.toString('base64') },
              features: [{ type: 'DOCUMENT_TEXT_DETECTION' }],
              imageContext: { languageHints: ['en', 'de'] },
            },
          ],
        }),
      });
      const body = (await res.json()) as VisionResponse;
      const error = body.error ?? body.responses?.[0]?.error;
      if (!res.ok || error)
        throw new Error(
          `Google Vision ${error?.code ?? res.status}: ${error?.message ?? 'failed'}`,
        );
      const annotation = body.responses?.[0]?.fullTextAnnotation;
      const words = wordsFromAnnotation(annotation);
      return {
        // Rows rebuilt from word positions; the service's own line breaks are the fallback.
        lines:
          words.length > 0
            ? groupIntoRows(words)
            : (annotation?.text ?? '').split('\n').filter((l) => l.trim() !== ''),
        confidence: annotation?.pages?.[0]?.confidence ?? null,
      };
    },
  };
}

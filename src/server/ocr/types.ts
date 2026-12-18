export interface OcrResult {
  /** Text lines in reading order, empty lines removed. */
  lines: string[];
  /** Page-level confidence 0..1 when the provider reports one. */
  confidence: number | null;
}

/** One OCR service. Add a provider by implementing this and registering it in the eval script. */
export interface OcrProvider {
  name: string;
  read(image: Buffer): Promise<OcrResult>;
}

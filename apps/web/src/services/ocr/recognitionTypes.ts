export interface ImageRow {
  readonly top: number;
  readonly bottom: number;
  readonly protectedMeasures?: { readonly count: number; readonly indexes: readonly number[] };
  readonly issues: readonly string[];
}

export interface RecognitionDraft {
  readonly source: string;
  readonly localRepair?: string;
  readonly rows: readonly ImageRow[];
  readonly issues: readonly string[];
  readonly engine?: {
    readonly rules: string;
    readonly omr: string;
    readonly geometry: boolean;
    readonly model: string | null;
  };
}


export interface LabImage {
  readonly name: string;
  readonly original: File;
  readonly preview: Blob;
  readonly canvas: HTMLCanvasElement;
}


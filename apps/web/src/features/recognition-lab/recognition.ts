import { parse, type ParseError } from '@hh-jianpu/core';
import { validateImage } from '../../services/ocr/preprocessor';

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


export interface SourceLine {
  readonly text: string;
  readonly from: number;
  readonly to: number;
  readonly number: number;
}

export interface LabImage {
  readonly name: string;
  readonly original: File;
  readonly preview: Blob;
  readonly canvas: HTMLCanvasElement;
}

export function melodyLines(source: string): SourceLine[] {
  const results: SourceLine[] = [];
  let from = 0;
  const lines = source.split('\n');
  const frontmatterEnd = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
  lines.forEach((text, index) => {
    if (index > frontmatterEnd && /^Q\s+\S/.test(text)) {
      results.push({ text, from, to: from + text.length, number: index + 1 });
    }
    from += text.length + 1;
  });
  return results;
}

export function replaceLine(source: string, line: SourceLine, insert: string): string {
  return source.slice(0, line.from) + insert + source.slice(line.to);
}

/** 只应用明确由空白造成的减时线语法问题，并复查整份源码。 */
export function slashWhitespaceFix(source: string, error: ParseError): string | null {
  const offset = error.position.offset;
  if (offset === undefined || !/^修饰符 \/ 必须紧邻/.test(error.message)) return null;
  const line = melodyLines(source).find(item => offset >= item.from && offset < item.to);
  if (!line || source[offset] !== '/') return null;
  const leading = /([0-7][',]*)([ \t]+)$/.exec(source.slice(line.from, offset));
  if (!leading) return null;
  const candidate = source.slice(0, offset - leading[2].length) + source.slice(offset);
  const before = parse(source).errors;
  const after = parse(candidate).errors;
  const other = (errors: ParseError[]) => errors.filter(item => item.message !== error.message);
  return after.length < before.length && additionalDiagnostics(other(before), other(after)).length === 0
    ? candidate : null;
}

export function additionalDiagnostics(before: ParseError[], after: ParseError[]): ParseError[] {
  const counts = new Map<string, number>();
  for (const item of before) counts.set(item.message, (counts.get(item.message) ?? 0) + 1);
  return after.filter(item => {
    const count = counts.get(item.message) ?? 0;
    if (!count) return true;
    counts.set(item.message, count - 1);
    return false;
  });
}

function canvasImage(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('无法生成识谱图片。')), 'image/png');
  });
}

export async function loadLabImage(file: File): Promise<LabImage> {
  const invalid = validateImage(file);
  if (invalid) throw new Error(invalid.message);
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  try {
    const scale = Math.min(1, 2200 / bitmap.width, 3600 / bitmap.height,
      Math.sqrt(6000000 / (bitmap.width * bitmap.height)));
    canvas.width = Math.max(1, Math.floor(bitmap.width * scale));
    canvas.height = Math.max(1, Math.floor(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('浏览器无法读取图片。');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return { name: file.name, original: file, preview: await canvasImage(canvas), canvas };
  } finally {
    bitmap.close();
  }
}

export function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1]);
    reader.onerror = () => reject(new Error('无法读取图片。'));
    reader.readAsDataURL(blob);
  });
}

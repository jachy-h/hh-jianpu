import { validateImage } from './preprocessor';
import type { LabImage } from './recognitionTypes';

function canvasImage(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('无法生成识谱图片。')), 'image/png');
  });
}

function scaledSize(width: number, height: number) {
  const scale = Math.min(1, 2200 / width, 3600 / height, Math.sqrt(6_000_000 / (width * height)));
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
}

/** PNG 截图可从 IHDR 得到尺寸，提前向浏览器请求缩小位图。 */
async function pngResizeOptions(file: File): Promise<ImageBitmapOptions | undefined> {
  if (file.type !== 'image/png' || file.size < 24) return undefined;
  const header = new DataView(await file.slice(0, 24).arrayBuffer());
  if (header.getUint32(0) !== 0x89504e47 || header.getUint32(12) !== 0x49484452) return undefined;
  const width = header.getUint32(16);
  const height = header.getUint32(20);
  if (!width || !height) return undefined;
  const actual = scaledSize(width, height);
  if (actual.width === width && actual.height === height) return undefined;
  return { resizeWidth: actual.width, resizeHeight: actual.height, resizeQuality: 'high' };
}

export async function loadRecognitionImage(file: File): Promise<LabImage> {
  const invalid = validateImage(file);
  if (invalid) throw new Error(invalid.message);
  const options = await pngResizeOptions(file);
  const bitmap = await createImageBitmap(file, options);
  const canvas = document.createElement('canvas');
  try {
    const size = scaledSize(bitmap.width, bitmap.height);
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('浏览器无法读取图片。');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  } finally {
    bitmap.close();
  }
  return { name: file.name, original: file, preview: await canvasImage(canvas), canvas };
}


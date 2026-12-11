// 浏览器侧图片解码：createImageBitmap + OffscreenCanvas。
//
// 上游 jpeditor 的同一文件还会静态引入 pdf.js 做 PDF 光栅化；这里**不接 PDF**，
// 避免把 1.25 MB 的 pdf.worker 拖进首屏。需要 PDF 时再按需动态加载 pdf.js 并注入
// `setImageDecoder(decodeImage, pdfRasterizer)`。
import { setImageDecoder, type RgbaImage } from "./decode";

function newCanvas(w: number, h: number): { canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D } {
  const canvas = new OffscreenCanvas(Math.max(1, w), Math.max(1, h));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建 2D 画布上下文");
  return { canvas, ctx };
}

/** 图片字节 → RGBA（原尺寸；超宽缩图交给 decode.ts 统一做）。 */
async function decodeImage(bytes: Uint8Array, mime?: string): Promise<RgbaImage> {
  const blob = new Blob([bytes as BlobPart], mime ? { type: mime } : undefined);
  const bitmap = await createImageBitmap(blob);
  const width = bitmap.width;
  const height = bitmap.height;
  const { ctx } = newCanvas(width, height);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const image = ctx.getImageData(0, 0, width, height);
  return { data: image.data, width: image.width, height: image.height };
}

/** 装配浏览器解码器。使用识别前调用一次。 */
export function installBrowserDecoder(): void {
  setImageDecoder(decodeImage);
}

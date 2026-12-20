import { PRACTICE_POSTCARD_PAPER } from '../Player/result-templates/postcardGeometry';
import { PRACTICE_CARD_PDF_UNAVAILABLE } from './share-card-utils';

export interface PdfImagePage {
  /** 单张 JPEG 的完整字节（DCTDecode）。 */
  readonly bytes: Uint8Array;
  readonly width: number;
  readonly height: number;
}

/** 练习卡 PDF 每页的物理尺寸（pt）：纸张尺寸的一半，比例与 3:4 明信片一致。 */
export const PRACTICE_CARD_PDF_PAGE = {
  width: PRACTICE_POSTCARD_PAPER.width / 2,
  height: PRACTICE_POSTCARD_PAPER.height / 2,
} as const;

const PDF_HEADER = '%PDF-1.4\n';
const PDF_BINARY_COMMENT = new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]);
const encoder = new TextEncoder();

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

function ascii(text: string): Uint8Array {
  return encoder.encode(text);
}

function assertImagePage(page: PdfImagePage, index: number): void {
  const label = `第 ${index + 1} 页`;
  if (!(page.width > 0) || !(page.height > 0) || !Number.isInteger(page.width) || !Number.isInteger(page.height)) {
    throw new Error(`${label}尺寸无效`);
  }
  if (!page.bytes.length) throw new Error(`${label}图片数据为空`);
}

/**
 * 用最小 PDF 1.4 结构把多张 JPEG 拼成一个多页文档。
 * 不依赖第三方库；每页图片等比铺满页面，支持单页与长曲多页。
 */
export function buildImagePdf(
  pages: readonly PdfImagePage[],
  pageSize: { readonly width: number; readonly height: number } = PRACTICE_CARD_PDF_PAGE,
): Blob {
  if (!pages.length) throw new Error(PRACTICE_CARD_PDF_UNAVAILABLE);
  if (!(pageSize.width > 0) || !(pageSize.height > 0)) throw new Error('PDF 页面尺寸无效');
  pages.forEach(assertImagePage);

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;

  const push = (chunk: Uint8Array | string) => {
    const bytes = typeof chunk === 'string' ? ascii(chunk) : chunk;
    chunks.push(bytes);
    length += bytes.length;
  };
  const startObject = (objectNumber: number) => {
    offsets[objectNumber] = length;
    push(`${objectNumber} 0 obj\n`);
  };
  const endObject = () => push('endobj\n');

  push(PDF_HEADER);
  push(PDF_BINARY_COMMENT);

  const pageObjects = pages.map((_, index) => ({
    page: 3 + index * 3,
    content: 4 + index * 3,
    image: 5 + index * 3,
  }));

  startObject(1);
  push('<< /Type /Catalog /Pages 2 0 R >>\n');
  endObject();

  startObject(2);
  push(`<< /Type /Pages /Kids [${pageObjects.map(page => `${page.page} 0 R`).join(' ')}] /Count ${pages.length} >>\n`);
  endObject();

  pages.forEach((page, index) => {
    const objects = pageObjects[index];
    const scale = Math.min(pageSize.width / page.width, pageSize.height / page.height);
    const drawWidth = page.width * scale;
    const drawHeight = page.height * scale;
    const drawX = (pageSize.width - drawWidth) / 2;
    const drawY = (pageSize.height - drawHeight) / 2;
    const content = `q\n${formatNumber(drawWidth)} 0 0 ${formatNumber(drawHeight)} ${formatNumber(drawX)} ${formatNumber(drawY)} cm\n/Im0 Do\nQ\n`;
    const contentBytes = ascii(content);

    startObject(objects.page);
    push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${formatNumber(pageSize.width)} ${formatNumber(pageSize.height)}] `
      + `/Resources << /XObject << /Im0 ${objects.image} 0 R >> >> /Contents ${objects.content} 0 R >>\n`);
    endObject();

    startObject(objects.content);
    push(`<< /Length ${contentBytes.length} >>\nstream\n`);
    push(contentBytes);
    push('endstream\n');
    endObject();

    startObject(objects.image);
    push(`<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} `
      + `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.bytes.length} >>\nstream\n`);
    push(page.bytes);
    push('\nendstream\n');
    endObject();
  });

  const objectCount = 2 + pages.length * 3;
  const xrefOffset = length;
  push(`xref\n0 ${objectCount + 1}\n`);
  push('0000000000 65535 f \n');
  for (let objectNumber = 1; objectNumber <= objectCount; objectNumber += 1) {
    const offset = offsets[objectNumber];
    if (offset === undefined) throw new Error(`PDF 对象 ${objectNumber} 缺失`);
    push(`${String(offset).padStart(10, '0')} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${objectCount + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

async function pngBlobToJpegPage(blob: Blob): Promise<PdfImagePage> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!(width > 0) || !(height > 0)) throw new Error('练习卡图片尺寸无效');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法创建练习卡绘图区域');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    const jpeg = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(result => result ? resolve(result) : reject(new Error(PRACTICE_CARD_PDF_UNAVAILABLE)), 'image/jpeg', 0.95);
    });
    return { bytes: new Uint8Array(await jpeg.arrayBuffer()), width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 把弹窗里已生成的练习卡 PNG 页面顺序转换成同一个 PDF 文件。 */
export async function createPracticePostcardPdfBlob(pageBlobs: readonly Blob[]): Promise<Blob> {
  if (!pageBlobs.length) throw new Error(PRACTICE_CARD_PDF_UNAVAILABLE);
  const pages: PdfImagePage[] = [];
  for (const blob of pageBlobs) pages.push(await pngBlobToJpegPage(blob));
  return buildImagePdf(pages);
}

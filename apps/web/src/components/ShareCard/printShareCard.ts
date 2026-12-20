import { PRACTICE_CARD_PRINT_UNAVAILABLE } from './share-card-utils';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 生成适配 A4 竖版的独立打印文档：每张分享卡满版占满一页 A4（居中裁切极窄边缘，不拉伸）。
 */
export function buildShareCardPrintHtml(pages: readonly string[], title: string): string {
  if (!pages.length) throw new Error(PRACTICE_CARD_PRINT_UNAVAILABLE);
  const safeTitle = escapeHtml(title.trim() || '未命名曲谱');
  const sheets = pages.map((src, index) => (
    `<div class="sheet"><img src="${escapeHtml(src)}" alt="${escapeHtml(`练习卡第 ${index + 1} 页`)}"></div>`
  )).join('');
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>${safeTitle}</title>
<style>
@page { size: A4 portrait; margin: 0; }
* { box-sizing: border-box; }
html, body { width: 210mm; margin: 0; padding: 0; background: #fff; }
body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet {
  width: 210mm;
  height: 297mm;
  display: block;
  overflow: hidden;
  break-after: page;
  page-break-after: always;
}
.sheet:last-child { break-after: auto; page-break-after: auto; }
.sheet img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
}
</style>
</head>
<body>${sheets}</body>
</html>`;
}

function waitForImages(document: Document): Promise<void> {
  const images = Array.from(document.images);
  return Promise.all(images.map(image => {
    if (image.complete) {
      return image.naturalWidth > 0
        ? Promise.resolve()
        : Promise.reject(new Error(PRACTICE_CARD_PRINT_UNAVAILABLE));
    }
    return new Promise<void>((resolve, reject) => {
      image.addEventListener('load', () => resolve(), { once: true });
      image.addEventListener('error', () => reject(new Error(PRACTICE_CARD_PRINT_UNAVAILABLE)), { once: true });
    });
  })).then(() => undefined);
}

/**
 * 在隐藏 iframe 中渲染打印文档并唤起系统打印；打印结束或超时后移除 iframe。
 */
export async function printShareCardPages(pages: readonly string[], title: string): Promise<void> {
  if (!pages.length) throw new Error(PRACTICE_CARD_PRINT_UNAVAILABLE);
  if (typeof document === 'undefined') throw new Error(PRACTICE_CARD_PRINT_UNAVAILABLE);
  const html = buildShareCardPrintHtml(pages, title);
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.tabIndex = -1;
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';

  const loaded = new Promise<void>((resolve, reject) => {
    iframe.addEventListener('load', () => resolve(), { once: true });
    iframe.addEventListener('error', () => reject(new Error(PRACTICE_CARD_PRINT_UNAVAILABLE)), { once: true });
  });

  let cleaned = false;
  let timeout = 0;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    window.clearTimeout(timeout);
    removeAfterPrint();
    iframe.remove();
  };
  const win = () => iframe.contentWindow;
  const removeAfterPrint = () => {
    if (win()) win()?.removeEventListener('afterprint', cleanup);
  };

  iframe.srcdoc = html;
  document.body.append(iframe);

  try {
    await loaded;
    const contentDocument = iframe.contentDocument;
    const contentWindow = iframe.contentWindow;
    if (!contentDocument || !contentWindow || typeof contentWindow.print !== 'function') {
      throw new Error(PRACTICE_CARD_PRINT_UNAVAILABLE);
    }
    await waitForImages(contentDocument);
    contentWindow.addEventListener('afterprint', cleanup, { once: true });
    timeout = window.setTimeout(cleanup, 60_000);
    contentWindow.focus();
    contentWindow.print();
  } catch (cause) {
    cleanup();
    throw cause;
  }
}

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { parse } from '@hh-jianpu/core';

vi.mock('@radix-ui/react-dialog', async importOriginal => ({
  ...await importOriginal<typeof import('@radix-ui/react-dialog')>(),
  Portal: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock('react-dom', async () => {
  const actual = await vi.importActual<typeof import('react-dom')>('react-dom');
  return { ...actual, createPortal: (node: React.ReactNode) => node };
});

import { buildImagePdf, createPracticePostcardPdfBlob, PRACTICE_CARD_PDF_PAGE } from '../components/ShareCard/exportPracticePostcardPdf';
import { ShareCardModal } from '../components/ShareCard/ShareCardModal';
import {
  PRACTICE_CARD_PDF_LABEL, PRACTICE_CARD_PRINT_LABEL, practiceCardPdfFileName,
} from '../components/ShareCard/share-card-utils';

function parseScore(source = '1 1 5 5 | 6 6 5 - |') {
  const { score, errors } = parse(source);
  expect(errors).toEqual([]);
  if (!score) throw new Error('测试谱面解析失败');
  return score;
}

describe('练习卡 PDF 导出', () => {
  it('PDF 文件名清理非法字符并回退空标题', () => {
    expect(practiceCardPdfFileName('小星星')).toBe('小星星-练习卡.pdf');
    expect(practiceCardPdfFileName('   ')).toBe('未命名曲谱-练习卡.pdf');
    expect(practiceCardPdfFileName('a/b:c*?"<>|')).toBe('a_b_c______-练习卡.pdf');
    expect(practiceCardPdfFileName('一'.repeat(60))).toBe(`${'一'.repeat(40)}-练习卡.pdf`);
  });

  it('单页 JPEG 组装为可解析的 PDF，包含纸张尺寸与图片流', async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const blob = buildImagePdf([{ bytes: jpeg, width: 1944, height: 2592 }]);
    const text = Buffer.from(await blob.arrayBuffer()).toString('latin1');
    expect(blob.type).toBe('application/pdf');
    expect(PRACTICE_CARD_PDF_PAGE).toEqual({ width: 324, height: 432 });
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text).toContain('/Type /Catalog /Pages 2 0 R');
    expect(text).toContain('/Count 1');
    expect(text).toContain('/MediaBox [0 0 324 432]');
    expect(text).toContain('/Width 1944 /Height 2592');
    expect(text).toContain('/Filter /DCTDecode /Length 4');
    expect(text).toContain('324 0 0 432 0 0 cm');
    expect(text.endsWith('%%EOF\n')).toBe(true);

    // 校验 startxref 与每个对象偏移都指向正确内容。
    const startxref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)?.[1]);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');
    expect(text).toContain('\nxref\n0 6\n0000000000 65535 f \n');
    const entries = [...text.slice(startxref).matchAll(/^(\d{10}) 00000 n $/gm)].map(match => Number(match[1]));
    expect(entries).toHaveLength(5);
    entries.forEach((offset, index) => {
      expect(text.slice(offset)).toMatch(new RegExp(`^${index + 1} 0 obj\\n`));
    });
  });

  it('多页按顺序合并为一个 PDF 并保留每页尺寸', async () => {
    const first = new Uint8Array([0xff, 0xd8, 0x01, 0xff, 0xd9]);
    const second = new Uint8Array([0xff, 0xd8, 0x02, 0xff, 0xd9]);
    const blob = buildImagePdf([
      { bytes: first, width: 1944, height: 2592 },
      { bytes: second, width: 1200, height: 1600 },
    ]);
    const text = Buffer.from(await blob.arrayBuffer()).toString('latin1');
    expect(text).toContain('/Count 2');
    expect(text).toContain('/Kids [3 0 R 6 0 R]');
    expect(text.match(/\/Type \/Page /g)).toHaveLength(2);
    expect(text.match(/\/Subtype \/Image/g)).toHaveLength(2);
    expect(text.indexOf('\x01')).toBeLessThan(text.indexOf('\x02'));
    expect(text).toContain('/MediaBox [0 0 324 432]');
  });

  it('空页面列表拒绝生成 PDF', () => {
    expect(() => buildImagePdf([])).toThrow('当前没有可导出的练习卡页面。');
  });

  it('按顺序把 PNG 页面转换为 JPEG 并写入同一个 PDF', async () => {
    const drawImage = vi.fn();
    const fillRect = vi.fn();
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({ fillStyle: '', fillRect, drawImage })),
      toBlob: vi.fn((callback: (blob: Blob) => void, type?: string) => {
        callback(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: type ?? 'image/png' }));
      }),
    };
    class FakeImage {
      src = '';
      naturalWidth = 1944;
      naturalHeight = 2592;
      async decode() {}
    }
    const createObjectURL = vi.fn(() => 'blob:fake');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('Image', FakeImage);
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
    vi.stubGlobal('document', { createElement: vi.fn(() => fakeCanvas) });
    try {
      const pdf = await createPracticePostcardPdfBlob([
        new Blob(['page-1'], { type: 'image/png' }),
        new Blob(['page-2'], { type: 'image/png' }),
      ]);
      expect(pdf.type).toBe('application/pdf');
      const text = Buffer.from(await pdf.arrayBuffer()).toString('latin1');
      expect(text).toContain('/Count 2');
      expect(drawImage).toHaveBeenCalledTimes(2);
      expect(fakeCanvas.toBlob).toHaveBeenCalledTimes(2);
      expect(createObjectURL).toHaveBeenCalledTimes(2);
      expect(revokeObjectURL).toHaveBeenCalledTimes(2);
      await expect(createPracticePostcardPdfBlob([])).rejects.toThrow('当前没有可导出的练习卡页面。');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('弹窗不显示系统分享，练习卡显示下载 PDF 与打印', () => {
    vi.stubGlobal('document', { body: {} });
    vi.stubGlobal('navigator', { share: vi.fn(), canShare: () => true });
    vi.stubGlobal('File', class {});
    try {
      const postcard = renderToStaticMarkup(
        <ShareCardModal isOpen onClose={() => undefined} score={parseScore()} variant="postcard" fallbackTitle="小星星" />,
      );
      expect(postcard).toContain('分享/打印-练习卡');
      expect(postcard).toContain(PRACTICE_CARD_PDF_LABEL);
      expect(postcard).toContain(PRACTICE_CARD_PRINT_LABEL);
      expect(postcard).toContain('谱面标注');
      expect(postcard).toContain('唱名');
      expect(postcard).toContain('节奏线');
      expect(postcard.match(/type="checkbox"/g)).toHaveLength(2);
      expect(postcard).not.toContain('checked=""');
      expect(postcard).not.toContain('系统分享');
      expect(postcard).toContain('下载原图');
      const practice = renderToStaticMarkup(
        <ShareCardModal isOpen onClose={() => undefined} score={parseScore()} />,
      );
      expect(practice).not.toContain(PRACTICE_CARD_PDF_LABEL);
      expect(practice).not.toContain(PRACTICE_CARD_PRINT_LABEL);
      expect(practice).not.toContain('谱面标注');
      expect(practice).not.toContain('系统分享');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

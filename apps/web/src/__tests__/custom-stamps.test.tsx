import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PracticeArtworkPicker } from '../components/ShareCard/PracticeArtworkPicker';
import { DEFAULT_PRACTICE_CARD_ARTWORK_ID } from '../components/ShareCard/practicePostcard';
import {
  CUSTOM_STAMP_HEIGHT, CUSTOM_STAMP_ID_PREFIX, CUSTOM_STAMP_STORAGE_KEY, CUSTOM_STAMP_WIDTH,
  createCustomStamp, loadCustomStamps, normalizeCustomStamps, saveCustomStamps,
} from '../components/ShareCard/customStamps';
import {
  PRACTICE_CARD_CUSTOM_STAMP_DECODE_ERROR, PRACTICE_CARD_CUSTOM_STAMP_FILE_LIMIT,
  PRACTICE_CARD_CUSTOM_STAMP_MAX, PRACTICE_CARD_CUSTOM_STAMP_SIZE_ERROR,
  PRACTICE_CARD_CUSTOM_STAMP_TYPE_ERROR, PRACTICE_CARD_CUSTOM_STAMPS_EMPTY,
  PRACTICE_CARD_CUSTOM_STAMPS_HINT, PRACTICE_CARD_CUSTOM_STAMPS_TITLE,
  PRACTICE_CARD_UPLOAD_STAMP_LABEL,
} from '../components/ShareCard/share-card-utils';

const SOURCE = 'data:image/jpeg;base64,AAAA';
const STAMP = { id: `${CUSTOM_STAMP_ID_PREFIX}one`, label: '我的邮票', source: SOURCE, createdAt: 1 };

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { values.set(key, value); }),
    removeItem: vi.fn((key: string) => { values.delete(key); }),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('自定义邮票本地存储', () => {
  it('读取时丢弃损坏条目并限制数量上限', () => {
    const many = Array.from({ length: PRACTICE_CARD_CUSTOM_STAMP_MAX + 2 }, (_, index) => ({
      ...STAMP, id: `${CUSTOM_STAMP_ID_PREFIX}${index}`,
    }));
    const result = normalizeCustomStamps([
      null, { id: 'bad', label: 'x', source: SOURCE, createdAt: 1 },
      { id: `${CUSTOM_STAMP_ID_PREFIX}bad`, label: 'x', source: 'https://example.com/a.png', createdAt: 1 },
      ...many,
    ]);
    expect(result).toHaveLength(PRACTICE_CARD_CUSTOM_STAMP_MAX);
    expect(result[0].id).toBe(`${CUSTOM_STAMP_ID_PREFIX}0`);
  });

  it('本地保存后可再次读取，存储异常时回退为空列表', () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    expect(saveCustomStamps([STAMP])).toBe(true);
    expect(storage.setItem).toHaveBeenCalledWith(CUSTOM_STAMP_STORAGE_KEY, JSON.stringify([STAMP]));
    expect(loadCustomStamps()).toEqual([STAMP]);

    storage.getItem.mockReturnValueOnce('{broken');
    expect(loadCustomStamps()).toEqual([]);

    storage.setItem.mockImplementationOnce(() => { throw new Error('quota'); });
    expect(saveCustomStamps([STAMP])).toBe(false);
  });
});

describe('上传自定义邮票', () => {
  it('只接受 PNG、JPEG、WebP 且不超过大小上限的图片', async () => {
    await expect(createCustomStamp({ name: 'a.gif', type: 'image/gif', size: 10 } as File))
      .rejects.toThrow(PRACTICE_CARD_CUSTOM_STAMP_TYPE_ERROR);
    await expect(createCustomStamp({ name: 'a.png', type: 'image/png', size: PRACTICE_CARD_CUSTOM_STAMP_FILE_LIMIT + 1 } as File))
      .rejects.toThrow(PRACTICE_CARD_CUSTOM_STAMP_SIZE_ERROR);
  });

  it('图片解码失败时给出可读错误', async () => {
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:stamp'), revokeObjectURL: vi.fn() });
    class FailingImage {
      src = '';
      naturalWidth = 1200;
      naturalHeight = 800;
      async decode() { throw new Error('broken'); }
    }
    vi.stubGlobal('Image', FailingImage);
    await expect(createCustomStamp({ name: '我的邮票.png', type: 'image/png', size: 1024 } as File))
      .rejects.toThrow(PRACTICE_CARD_CUSTOM_STAMP_DECODE_ERROR);
  });

  it('按 3:4 居中裁切并压缩成只保存在本机的 data URL', async () => {
    const context = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() };
    const canvas = {
      width: 0, height: 0,
      getContext: vi.fn(() => context),
      toDataURL: vi.fn(() => SOURCE),
    };
    class FakeImage {
      src = '';
      naturalWidth = 1200;
      naturalHeight = 800;
      async decode() {}
    }
    const createObjectURL = vi.fn(() => 'blob:stamp');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('Image', FakeImage);
    vi.stubGlobal('document', { createElement: vi.fn(() => canvas) });
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });

    const stamp = await createCustomStamp({ name: '我的邮票.png', type: 'image/png', size: 1024 } as File);
    expect(canvas.width).toBe(CUSTOM_STAMP_WIDTH);
    expect(canvas.height).toBe(CUSTOM_STAMP_HEIGHT);
    expect(context.drawImage).toHaveBeenCalledTimes(1);
    const [, x, y, width, height] = context.drawImage.mock.calls[0];
    expect(x).toBeCloseTo((CUSTOM_STAMP_WIDTH - width) / 2);
    expect(y).toBeCloseTo((CUSTOM_STAMP_HEIGHT - height) / 2);
    expect(width / height).toBeCloseTo(1200 / 800);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:stamp');
    expect(stamp.id.startsWith(CUSTOM_STAMP_ID_PREFIX)).toBe(true);
    expect(stamp.label).toBe('我的邮票');
    expect(stamp.source).toBe(SOURCE);
  });
});

describe('邮票选择器的本地邮票区域', () => {
  it('展示本地上传的邮票、提示与移除入口，并标记当前选中项', () => {
    const html = renderToStaticMarkup(
      <PracticeArtworkPicker selectedId={STAMP.id} onSelect={() => undefined}
        customStamps={[STAMP]} onCustomStampsChange={() => undefined} />,
    );
    expect(html).toContain(PRACTICE_CARD_CUSTOM_STAMPS_TITLE);
    expect(html).toContain(PRACTICE_CARD_CUSTOM_STAMPS_HINT);
    expect(html).toContain(PRACTICE_CARD_UPLOAD_STAMP_LABEL);
    expect(html).toContain('aria-label="选择自定义邮票：我的邮票"');
    expect(html).toContain('aria-label="移除邮票：我的邮票"');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-pressed="true"[^>]*aria-label="选择自定义邮票：我的邮票"/);
  });

  it('没有本地上传邮票时展示空态与上传入口', () => {
    const html = renderToStaticMarkup(
      <PracticeArtworkPicker selectedId={DEFAULT_PRACTICE_CARD_ARTWORK_ID} onSelect={() => undefined}
        customStamps={[]} onCustomStampsChange={() => undefined} />,
    );
    expect(html).toContain(PRACTICE_CARD_CUSTOM_STAMPS_EMPTY);
    expect(html).toContain(`aria-label="${PRACTICE_CARD_UPLOAD_STAMP_LABEL}"`);
  });
});

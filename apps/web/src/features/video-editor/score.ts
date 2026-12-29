import { scorePages } from '@hh-jianpu/video-renderer';
import { apply, type Project, type Pages } from '@hh-jianpu/video-core';
import { storeFile } from './storage';

async function raster(svg: string, width: number, height: number) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')!.drawImage(img, 0, 0);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(Error('谱图生成失败')))),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function withScore(
  p: Project,
  source: string,
  rows: number,
  clip?: string,
) {
  const v = structuredClone(p);
  const old = clip ? v.clips.find((c) => c.id === clip)?.sheet : v.defaultSheet;
  const sheet = old && v.sources[old] === source ? old : crypto.randomUUID();
  v.sources[sheet] = source;
  const items: Pages = [];
  await document.fonts.ready;
  for (const page of scorePages(source, rows, sheet)) {
    const id = crypto.randomUUID();
    const { svg, width, height, anchors } = page;
    await storeFile(v.projectId, id, await raster(svg, width, height));
    v.assets.push({
      kind: 'image',
      name: '简谱第' + (items.length + 1) + '页.png',
      id,
      width,
      height,
      audio: false,
      rotation: 0,
      duration: 0,
    });
    items.push({ asset: id, anchors });
  }
  return apply(v, [
    { type: 'sheet', sheet, pages: items },
    ...(old === sheet ? [] : [{ type: 'assign' as const, sheet, clip }]),
  ]);
}

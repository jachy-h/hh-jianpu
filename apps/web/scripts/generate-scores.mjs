import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(root, '../dist');
const {
  SCORE_PAGES,
  renderScoreDocument,
  renderSiteSitemapXml,
} = await import('../src/scores/render.tsx');

const styleHrefs = ['/score-assets/scores.css'];

for (const page of SCORE_PAGES) {
  const segments = page.path.split('/').filter(Boolean);
  const directory = path.join(dist, ...segments);
  fs.mkdirSync(directory, { recursive: true });
  const html = renderScoreDocument(page.path, { styleHrefs });
  const output = path.join(directory, 'index.html');
  fs.writeFileSync(output, html);
  console.log(`Generated ${path.relative(dist, output)}`);
}

fs.writeFileSync(path.join(dist, 'sitemap.xml'), renderSiteSitemapXml());
console.log('Generated sitemap.xml');

// 单曲分享预览图应由 scripts/generate-score-og.mjs 生成并随静态资源发布。
const missing = [];
for (const page of SCORE_PAGES) {
  if (page.kind !== 'score') continue;
  const imagePath = path.join(dist, page.imagePath.replace(/^\//, ''));
  if (!fs.existsSync(imagePath)) missing.push(page.imagePath);
}
if (missing.length) {
  console.warn(`[scores] 缺少分享预览图：${missing.join(', ')}（运行 node --import tsx scripts/generate-score-og.mjs 生成）`);
}

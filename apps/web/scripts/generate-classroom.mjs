import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(root, '../dist');
const { CLASSROOM_PAGES, renderClassroomDocument } = await import('../src/classroom/render.tsx');

const scriptSrc = '/classroom-assets/classroom.js';
const styleHrefs = ['/classroom-assets/classroom.css'];

for (const page of CLASSROOM_PAGES) {
  const directory = path.join(dist, 'classroom', ...(page.slug ? [page.slug] : []));
  fs.mkdirSync(directory, { recursive: true });
  const html = renderClassroomDocument(page.slug, { mode: 'build', scriptSrc, styleHrefs });
  fs.writeFileSync(path.join(directory, 'index.html'), html);
  console.log(`Generated ${path.relative(dist, path.join(directory, 'index.html'))}`);
}

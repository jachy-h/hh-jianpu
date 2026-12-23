import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(root, '../dist');
const indexHtml = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const { APP_SHELL_ROUTES } = await import('../src/appRoutes.ts');
const { applyAppShellMetadata, buildAppShellMetadata, createAppFallbackHtml } = await import('../src/routeShells.ts');
const { libraryScorePath } = await import('../src/services/scoreRoutes.ts');
const { SCORE_CATEGORIES } = await import('@hh-jianpu/score-library');

let count = 0;
function writeShell(route) {
  const output = path.join(dist, ...route.split('/').filter(Boolean), 'index.html');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const html = applyAppShellMetadata(indexHtml, buildAppShellMetadata(route));
  fs.writeFileSync(output, html);
  count++;
}

for (const route of APP_SHELL_ROUTES) writeShell(route);
for (const category of SCORE_CATEGORIES) {
  for (const score of category.scores) writeShell(libraryScorePath(category.id, score.id));
}

fs.writeFileSync(path.join(dist, '404.html'), createAppFallbackHtml(indexHtml));
console.log(`Generated ${count} app route shells and 404.html`);

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(root, '../dist');
const { ALL_SHELL_ROUTES, moduleForShellRoute } = await import('../src/appRoutes.ts');
const { applyAppShellMetadata, buildAppShellMetadata } = await import('../src/routeShells.ts');
const {
  applyStaticShellContent,
  createModuleFallbackHtml,
  createRouteStaticContent,
} = await import('../src/moduleShells.ts');

const appHtmlPath = path.join(dist, 'index.html');
const labsHtmlPath = path.join(dist, 'labs', 'index.html');
const mHtmlPath = path.join(dist, 'm', 'index.html');
if (!fs.existsSync(appHtmlPath)) throw new Error('未找到主应用 HTML 入口');
if (!fs.existsSync(labsHtmlPath)) throw new Error('未找到实验室 HTML 入口');
if (!fs.existsSync(mHtmlPath)) throw new Error('未找到 M 站 HTML 入口');
const appHtml = fs.readFileSync(appHtmlPath, 'utf8');
const labsHtml = fs.readFileSync(labsHtmlPath, 'utf8');
const mHtml = fs.readFileSync(mHtmlPath, 'utf8');

let count = 0;
function writeShell(route, baseHtml, moduleId) {
  const outputPath = path.join(dist, ...route.split('/').filter(Boolean), 'index.html');
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const withMeta = moduleId === 'm' ? baseHtml : applyAppShellMetadata(baseHtml, buildAppShellMetadata(route));
  const html = applyStaticShellContent(withMeta, createRouteStaticContent(route, moduleId));
  fs.writeFileSync(outputPath, html);
  count++;
}

// 首页也是主应用模块的静态入口，写入启动壳后仍保留 Vite 生成的入口脚本与样式。
writeShell('/', appHtml, 'app');
for (const route of ALL_SHELL_ROUTES) {
  const moduleId = moduleForShellRoute(route);
  if (!moduleId) throw new Error(`未知模块路由：${route}`);
  writeShell(route, moduleId === 'labs' ? labsHtml : moduleId === 'm' ? mHtml : appHtml, moduleId);
}

fs.writeFileSync(path.join(dist, '404.html'), createModuleFallbackHtml());
console.log(`Generated ${count} module route shells and 404.html`);

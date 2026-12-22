import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const webRoot = path.resolve(fileURLToPath(new URL('../apps/web/', import.meta.url)));
const source = path.join(webRoot, 'dashboard-dist', 'index.html');
const distRoot = path.join(webRoot, 'dist');
const dashboardDir = path.join(distRoot, '_', 'dashboard');
const dashboardIndex = path.join(dashboardDir, 'index.html');
const redirectIndex = path.join(distRoot, '_', 'index.html');

if (!fs.existsSync(source)) {
  throw new Error('未找到看板单文件，请先运行 pnpm build:dashboard');
}

fs.mkdirSync(dashboardDir, { recursive: true });
fs.copyFileSync(source, dashboardIndex);

const redirectHtml = `<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta http-equiv="refresh" content="0; url=/_/dashboard/" />
    <title>开发者看板</title>
    <script>location.replace('/_/dashboard/' + location.search + location.hash);</script>
  </head>
  <body>
    <p><a href="/_/dashboard/">进入开发者看板</a></p>
  </body>
</html>
`;
fs.writeFileSync(redirectIndex, redirectHtml);
console.log('Dashboard published to apps/web/dist/_/dashboard/index.html with /_ redirect');

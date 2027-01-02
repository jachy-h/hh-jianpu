#!/usr/bin/env node
/**
 * 构建 M 站 Service Worker：读取构建产物生成预缓存清单，写入 dist/m/sw.js。
 * 只预缓存 M 站应用壳与入口所需 JS/CSS，不纳入 OMR 模型、音频与全部字体。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(root, '../dist');
const distAssets = path.join(dist, 'assets');
const mIndexPath = path.join(dist, 'm', 'index.html');
const versionPath = path.join(dist, 'version.json');
const templatePath = path.join(root, 'm-service-worker.template.js');

if (!fs.existsSync(mIndexPath)) throw new Error('未找到 M 站入口 HTML，无法生成 Service Worker');
const mIndex = fs.readFileSync(mIndexPath, 'utf8');
const version = JSON.parse(fs.readFileSync(versionPath, 'utf8'));
if (!version || typeof version.buildId !== 'string' || !version.buildId) {
  throw new Error('version.json 缺少 buildId，无法生成 M 站 Service Worker');
}

const entryAssets = new Set(
  [...mIndex.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map(match => match[1]),
);
if (entryAssets.size === 0) throw new Error('M 站入口 HTML 未找到构建资源');

// M 入口的 mapDeps 列出了 MApp 动态分块及其依赖（含共享播放器、ScoreView、样式）。
for (const asset of [...entryAssets]) {
  if (!asset.endsWith('.js')) continue;
  const filePath = path.join(dist, asset.replace(/^\//, ''));
  if (!fs.existsSync(filePath)) continue;
  const code = fs.readFileSync(filePath, 'utf8');
  for (const match of code.matchAll(/assets\/[A-Za-z0-9_.-]+\.(?:js|css)/g)) {
    const candidate = `/${match[0]}`;
    if (fs.existsSync(path.join(dist, candidate.replace(/^\//, '')))) entryAssets.add(candidate);
  }
}

const precacheUrls = [
  '/m/',
  '/m/index.html',
  '/m/manifest.webmanifest',
  ...entryAssets,
].filter((url, index, list) => list.indexOf(url) === index);

const totalBytes = precacheUrls.reduce((sum, url) => {
  if (url.endsWith('/')) return sum;
  const filePath = path.join(dist, url.replace(/^\//, ''));
  return fs.existsSync(filePath) ? sum + fs.statSync(filePath).size : sum;
}, 0);

const template = fs.readFileSync(templatePath, 'utf8');
const output = template
  .replace('__BUILD_ID__', JSON.stringify(version.buildId))
  .replace('__PRECACHE_URLS__', JSON.stringify(precacheUrls, null, 2));
const outputPath = path.join(dist, 'm', 'sw.js');
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, output);
console.log(
  `Generated M site service worker: ${precacheUrls.length} precache URLs, ${(totalBytes / 1024).toFixed(1)} KB (uncompressed)`,
);

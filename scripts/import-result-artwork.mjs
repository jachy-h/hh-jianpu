#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

const DEFAULT_OUT_DIR = 'apps/web/src/components/Player/result-templates/artworks';
const TARGET_WIDTH = 1440;
const TARGET_HEIGHT = 1920;
const JPEG_QUALITY = '80';

function fail(message) {
  console.error(`[import-result-artwork] ${message}`);
  process.exit(1);
}

function readDimensions(file) {
  let output;
  try {
    output = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], { encoding: 'utf8' });
  } catch {
    fail('需要 macOS 自带的 sips 命令，或改用文档中的等比例转换方式。');
  }
  const width = Number(/pixelWidth:\s*(\d+)/.exec(output)?.[1]);
  const height = Number(/pixelHeight:\s*(\d+)/.exec(output)?.[1]);
  if (!width || !height) fail(`读取不到图片尺寸：${file}`);
  return { width, height };
}

function main() {
  const args = process.argv.slice(2);
  if (args.length < 2 || args.includes('--help') || args.includes('-h')) {
    console.log('用法: node scripts/import-result-artwork.mjs <master.png> <id> [--out <dir>]');
    console.log('示例: node scripts/import-result-artwork.mjs "docs/宣传/result-artwork/2026-12-17/masters/xiao-08.png" xiao-08-gongbi');
    process.exit(args.length < 2 ? 1 : 0);
  }
  const [sourceArg, id, ...rest] = args;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) fail('id 只能包含小写字母、数字和连字符，例如 xiao-08-gongbi。');
  const outIndex = rest.indexOf('--out');
  const outDir = resolve(outIndex >= 0 && rest[outIndex + 1] ? rest[outIndex + 1] : DEFAULT_OUT_DIR);
  const source = resolve(sourceArg);
  if (!existsSync(source)) fail(`找不到放大稿：${source}`);

  const { width, height } = readDimensions(source);
  const ratio = width / height;
  const targetRatio = TARGET_WIDTH / TARGET_HEIGHT;
  if (Math.abs(ratio - targetRatio) > 0.005) {
    fail(`放大稿比例需为 3:4（当前 ${width}×${height}），请先按原比例准备素材，脚本不做裁切。`);
  }
  if (Math.max(width, height) < TARGET_HEIGHT) {
    fail(`放大稿短边不足 ${TARGET_HEIGHT}px（当前 ${width}×${height}），请检查是否使用了高清放大稿。`);
  }

  mkdirSync(outDir, { recursive: true });
  const destination = join(outDir, `${id}.jpg`);
  try {
    execFileSync('sips', [
      '-z', String(TARGET_HEIGHT), String(TARGET_WIDTH),
      '-s', 'format', 'jpeg',
      '-s', 'formatOptions', JPEG_QUALITY,
      source, '--out', destination,
    ], { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    fail(`sips 转换失败：${error instanceof Error ? error.message : String(error)}`);
  }
  const sizeKb = Math.round(statSync(destination).size / 1024);
  console.log(`已输出 ${destination}（${TARGET_WIDTH}×${TARGET_HEIGHT}，约 ${sizeKb} KB）`);
  console.log('\n下一步：在 xiaoArtworks.ts 中登记条目，并补充 label / edgeColors：');
  console.log(`import ${id.replace(/-/g, '_')} from './artworks/${id}.jpg';`);
  console.log(`{ id: '${id}', label: '待填写', source: ${id.replace(/-/g, '_')}, edgeColors: ['#待采样', '#待采样'] },`);
  console.log(`\n放大稿原文件：${basename(source)}（保留在 docs/宣传/result-artwork/ 即可，不要提交大图）`);
}

main();

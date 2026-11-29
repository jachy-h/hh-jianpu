import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { auditMinitool } from './audit-minitool.mjs';

const directory = 'apps/web/lab3d-minitool-dist';
const inventory = 'apps/web/build/lab3d-dependencies.json';
const result = auditMinitool(directory, inventory);
if (result.errors.length) throw new Error(result.errors.join('\n'));

fs.mkdirSync('artifacts', { recursive: true });
const version = JSON.parse(fs.readFileSync('apps/web/package.json', 'utf8')).version;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Invalid web package version');
const name = `hh-jianpu-beat-visualizer-3d-v${version}`;
const zip = path.resolve(`artifacts/${name}.zip`);

execFileSync('python3', ['-c', `import pathlib,sys,zipfile
root=pathlib.Path(sys.argv[1]); out=pathlib.Path(sys.argv[2])
with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
 for p in sorted(root.rglob('*')):
  if p.is_file():
   info=zipfile.ZipInfo(p.relative_to(root).as_posix(),date_time=(2026,1,1,0,0,0)); info.compress_type=zipfile.ZIP_DEFLATED; info.external_attr=0o100644<<16
   z.writestr(info,p.read_bytes())
with zipfile.ZipFile(out) as z:
 assert 'index.html' in z.namelist(); assert z.testzip() is None
`, directory, zip]);

const bytes = fs.statSync(zip).size;
if (bytes > 10 * 1024 ** 2) throw new Error('ZIP exceeds 10 MiB');

const extracted = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-lab3d-'));
try {
  execFileSync('python3', ['-c', 'import zipfile,sys;zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])', zip, extracted]);
  const final = auditMinitool(extracted, inventory);
  if (final.errors.length || final.files.join('\n') !== result.files.join('\n')) {
    throw new Error('ZIP round-trip validation failed');
  }
  for (const file of result.files) {
    if (!fs.readFileSync(path.join(directory, file)).equals(fs.readFileSync(path.join(extracted, file)))) {
      throw new Error(`ZIP content mismatch: ${file}`);
    }
  }
} finally {
  fs.rmSync(extracted, { recursive: true, force: true });
}

const hash = createHash('sha256').update(fs.readFileSync(zip)).digest('hex');
const notes = [
  ...result.warnings,
  ...(bytes > 2 * 1024 ** 2 ? ['ZIP exceeds recommended 2 MiB'] : []),
];
const sizeOf = (file) => fs.statSync(path.join(directory, file)).size;
fs.writeFileSync(`artifacts/${name}-validation.md`, `# 三维微缩世界 v${version} 小工具校验摘要

- ZIP：${path.basename(zip)}
- 文件：
${result.files.map((file) => `  - ${file}（${sizeOf(file)} bytes）`).join('\n')}
- 压缩体积：${bytes} bytes
- 解压文本：${result.textBytes} bytes
- SHA-256：${hash}
- 静态门禁：通过（ES2017 经典脚本、文件类型、根入口、相对资源路径、无内联脚本/行内事件/module、禁用调用、依赖清单、Base64、ZIP 回读/CRC/逐文件字节比对）
- 提示：${notes.join('; ') || '无静态风险提示'}
- 平台模拟器、Android 真机扫码、iOS 真机扫码：待用户验证同一 ZIP
- Chrome 61 JS/CSS 兼容性、WebGL 帧率与内存：未实测
- 普通浏览器调试结果不能替代小工具容器验收。
`);
console.log(`${zip}\n${bytes} bytes\nSHA-256 ${hash}`);

import { execFileSync } from 'node:child_process';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import semver from 'semver';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const DESKTOP = join(ROOT, 'apps', 'desktop');
const TAURI_DIR = join(DESKTOP, 'src-tauri');
const PROFILE = join(TAURI_DIR, 'tauri.gitee-preview.conf.json');
const TARGET = 'x86_64-pc-windows-msvc';
const PLATFORM = 'windows-x86_64';
const DOWNLOAD_TABLE = '| 版本 | 下载 |\n| --- | --- |\n';
const ENV = { ...process.env };
const PATH_KEY = Object.keys(ENV).find(key => key.toLowerCase() === 'path') ?? 'PATH';
ENV[PATH_KEY] = [ENV[PATH_KEY], join(homedir(), '.cargo', 'bin')].filter(Boolean).join(delimiter);

function json(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function runTauri(args, env = ENV) {
  const require = createRequire(join(DESKTOP, 'package.json'));
  const cli = require.resolve('@tauri-apps/cli/tauri.js');
  execFileSync(process.execPath, [cli, ...args], { cwd: DESKTOP, env, stdio: 'inherit' });
}

function git(cwd, ...args) {
  execFileSync('git', args, { cwd, env: ENV, stdio: 'inherit' });
}

// Tauri 将 Minisign 文本再编码为 Base64。验签同时校验安装包和包含版本号的可信注释。
function verifyInstaller(file, signatureFile, publicKey, version) {
  const signature = readFileSync(signatureFile, 'utf8').trim();
  const [, keyLine] = Buffer.from(publicKey, 'base64').toString('utf8').split(/\r?\n/);
  const [, signatureLine, commentLine, globalLine] = Buffer.from(signature, 'base64').toString('utf8').split(/\r?\n/);
  const key = Buffer.from(keyLine ?? '', 'base64');
  const signed = Buffer.from(signatureLine ?? '', 'base64');
  const global = Buffer.from(globalLine ?? '', 'base64');
  const commentPrefix = 'trusted comment: ';
  if (key.length !== 42 || key.toString('ascii', 0, 2) !== 'Ed' ||
      signed.length !== 74 || signed.toString('ascii', 0, 2) !== 'ED' ||
      !signed.subarray(2, 10).equals(key.subarray(2, 10)) ||
      global.length !== 64 || !commentLine?.startsWith(commentPrefix)) {
    throw new Error('更新签名或预览通道公钥格式不匹配。');
  }
  const keyObject = createPublicKey({
    key: { kty: 'OKP', crv: 'Ed25519', x: key.subarray(10).toString('base64url') },
    format: 'jwk',
  });
  const contentHash = createHash('blake2b512').update(readFileSync(file)).digest();
  const contentSignature = signed.subarray(10);
  const comment = commentLine.slice(commentPrefix.length);
  const signedVersion = comment.split('\t').find(field => field.startsWith('version:'))?.slice(8);
  if (signedVersion !== version || !verify(null, contentHash, keyObject, contentSignature) ||
      !verify(null, Buffer.concat([contentSignature, Buffer.from(comment)]), keyObject, global)) {
    throw new Error(`安装包签名校验失败（${version}）。请检查预览签名密钥和版本。`);
  }
  return signature;
}

function buildInstaller(version, temp, destination) {
  if (!['win32', 'darwin', 'linux'].includes(process.platform)) {
    throw new Error('当前平台没有 Windows NSIS 构建入口。');
  }
  const configuredKey = ENV.TAURI_SIGNING_PRIVATE_KEY || ENV.TAURI_SIGNING_PRIVATE_KEY_PATH;
  const privateKey = configuredKey || join(homedir(), '.config', 'hh-jianpu', 'signing', 'gitee-preview.key');
  if (!configuredKey && !existsSync(privateKey)) {
    throw new Error('找不到 Gitee 预览签名密钥。请设置 TAURI_SIGNING_PRIVATE_KEY。');
  }
  const targetDir = ENV.CARGO_TARGET_DIR ? resolve(TAURI_DIR, ENV.CARGO_TARGET_DIR) : join(temp, 'target');
  const buildEnv = { ...ENV, TAURI_SIGNING_PRIVATE_KEY: privateKey, CARGO_TARGET_DIR: targetDir };
  const override = join(temp, 'version.json');
  writeFileSync(override, JSON.stringify({ version }));
  const runner = process.platform === 'win32' ? ['--bundles', 'nsis'] : ['--runner', 'cargo-xwin'];
  runTauri(['build', '--ci', '--target', TARGET, ...runner, '--config', PROFILE, '--config', override, '--', '--locked'], buildEnv);
  const { productName } = json(join(TAURI_DIR, 'tauri.conf.json'));
  const built = join(targetDir, TARGET, 'release', 'bundle', 'nsis', `${productName}_${version}_x64-setup.exe`);
  copyFileSync(built, destination);
  copyFileSync(`${built}.sig`, `${destination}.sig`);
}

async function verifyDownload(url, expected) {
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok || !Buffer.from(await response.arrayBuffer()).equals(readFileSync(expected))) {
    throw new Error(`Gitee 下载验证失败（HTTP ${response.status}），请检查 ${url}`);
  }
}

async function publish(version, buildOnly, temp) {
  const { endpoints: [endpoint], pubkey } = json(PROFILE).plugins.updater;
  const [, owner, repository, , branch] = new URL(endpoint).pathname.split('/');
  const remote = `git@gitee.com:${owner}/${repository}.git`;
  const name = `hh-jianpu-${version}-windows-x64-setup.exe`;
  const relativeFile = `windows/x64/${version}/${name}`;
  const url = new URL(relativeFile, endpoint).href;
  const checkout = join(temp, 'artifacts');
  const currentManifest = join(checkout, 'latest.json');
  const publicDir = join(ROOT, 'artifacts', 'windows-preview');
  const output = join(temp, name);
  mkdirSync(publicDir, { recursive: true });
  let currentVersion;

  if (!buildOnly) {
    git(temp, 'clone', '--depth', '1', '--branch', branch, remote, checkout);
    if (existsSync(currentManifest)) {
      currentVersion = semver.valid(json(currentManifest).version);
      if (!currentVersion) throw new Error('Gitee 当前更新清单的版本号无效。');
    }
    if (currentVersion && semver.lt(version, currentVersion)) {
      throw new Error('指定版本低于 Gitee 当前预览版。');
    }
  }

  const published = join(checkout, relativeFile);
  const hasInstaller = existsSync(published);
  if (hasInstaller !== existsSync(`${published}.sig`) || (version === currentVersion && !hasInstaller)) {
    throw new Error('Gitee 上的同版本制品不完整，请检查安装包和签名。');
  }
  if (hasInstaller) {
    console.log('继续发布已上传的安装包。');
    copyFileSync(published, output);
    copyFileSync(`${published}.sig`, `${output}.sig`);
  } else {
    buildInstaller(version, temp, output);
  }
  const signature = verifyInstaller(output, `${output}.sig`, pubkey, version);
  copyFileSync(output, join(publicDir, name));
  copyFileSync(`${output}.sig`, join(publicDir, `${name}.sig`));
  if (version === currentVersion) {
    const active = json(currentManifest).platforms?.[PLATFORM];
    if (active?.url !== url || active.signature !== signature) {
      throw new Error('Gitee 当前更新清单和同版本制品不一致。');
    }
    await Promise.all([verifyDownload(url, output), verifyDownload(`${url}.sig`, `${output}.sig`), verifyDownload(endpoint, currentManifest)]);
    console.log(`已验证已发布的 ${version}\n下载 ${url}\n更新清单 ${endpoint}`);
    return;
  }
  const manifest = JSON.stringify({
    version,
    notes: `哈哈简谱 ${version} Windows x64 预览版`,
    pub_date: new Date().toISOString(),
    platforms: { [PLATFORM]: { url, signature } },
  }, null, 2) + '\n';
  const localManifest = join(publicDir, `latest-${version}.json`);
  writeFileSync(localManifest, manifest);
  console.log(`安装包验签通过，产物位于 ${publicDir}`);
  if (buildOnly) return;

  if (!hasInstaller) {
    mkdirSync(dirname(published), { recursive: true });
    copyFileSync(output, published);
    copyFileSync(`${output}.sig`, `${published}.sig`);
    git(checkout, 'add', '--', relativeFile, `${relativeFile}.sig`);
    git(checkout, 'commit', '-m', `chore: publish Windows ${version} installer`);
    git(checkout, 'push', 'origin', `HEAD:refs/heads/${branch}`);
  }
  await Promise.all([verifyDownload(url, output), verifyDownload(`${url}.sig`, `${output}.sig`)]);
  const readmePath = join(checkout, 'README.md');
  const readme = readFileSync(readmePath, 'utf8').replaceAll('\r\n', '\n');
  const row = `| ${version} | [下载 Windows x64 安装程序](${url}) |\n`;
  const updatedReadme = readme.includes(DOWNLOAD_TABLE)
    ? readme.replace(DOWNLOAD_TABLE, DOWNLOAD_TABLE + row)
    : `${readme.trimEnd()}\n\n## Windows 预览版下载\n\n${DOWNLOAD_TABLE}${row}`;
  writeFileSync(readmePath, updatedReadme);
  writeFileSync(join(checkout, 'latest.json'), manifest);
  git(checkout, 'add', '--', 'README.md', 'latest.json');
  git(checkout, 'commit', '-m', `chore: enable Windows ${version} preview updates`);
  git(checkout, 'push', 'origin', `HEAD:refs/heads/${branch}`);
  await verifyDownload(endpoint, localManifest);
  console.log(`已发布 ${version}\n下载 ${url}\n更新清单 ${endpoint}`);
}

async function release(version, buildOnly) {
  if (!version || !semver.valid(version) || semver.clean(version) !== version || version.includes('+')) {
    throw new Error('请指定不带 v 前缀或构建元数据的版本号，例如 0.9.0-alpha.3。');
  }
  const temp = mkdtempSync(join(tmpdir(), 'hh-jianpu-desktop-release-'));
  try {
    await publish(version, buildOnly, temp);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

const [command, ...args] = process.argv.slice(2);
try {
  if (command === 'dev') {
    runTauri(['dev', ...args]);
  } else if (args.includes('--help')) {
    console.log('pnpm release:desktop <版本号> [--build-only]\n构建、验签并发布至 Gitee。--build-only 只在本机生成签名制品。');
  } else {
    const versions = args.filter(arg => arg !== '--build-only');
    if (versions.length !== 1 || args.length > 2) {
      throw new Error('用法为 pnpm release:desktop <版本号> [--build-only]');
    }
    await release(versions[0], args.includes('--build-only'));
  }
} catch (error) {
  console.error(`[${command === 'dev' ? 'dev:desktop' : 'release:desktop'}] ${error.message}`);
  process.exitCode = 1;
}

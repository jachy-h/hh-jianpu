import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { DEFAULT_DATASET, saveSample, sha256 } from '../../../../experiments/jianpu-omr/calibration/dataset.mjs';
import { readProgress } from '../../../../experiments/jianpu-omr/calibration/progress.mjs';
import { getConfiguredModel, getLocalStatus, recognize } from './local.mjs';
import { CloudResponseError, runCloudReview } from './cloud.mjs';

const MAX_BODY = 14 * 1024 * 1024;
// 样本同时携带原文件和最多 600 万像素的识别 PNG，均使用 Base64。
const MAX_SAMPLE_BODY = 48 * 1024 * 1024;
const PNG_HEADER = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const LOOPBACK_PEERS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOOPBACK_HOST = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i;

function send(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function readJson(request, limit = MAX_BODY) {
  if (Number(request.headers['content-length']) > limit) throw new Error('图片过大，请先裁切。');
  let size = 0;
  const chunks = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw new Error('图片过大，请先裁切。');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function decodeImage(input) {
  if (typeof input !== 'string') throw new Error('请提供图片。');
  const image = Buffer.from(input, 'base64');
  if (image.length < 33 || !image.subarray(0, 8).equals(PNG_HEADER) ||
      image.toString('ascii', 12, 16) !== 'IHDR') throw new Error('无法读取简谱图片。');
  const width = image.readUInt32BE(16);
  const height = image.readUInt32BE(20);
  if (!width || !height || width > 2200 || height > 3600 || width * height > 6000000) {
    throw new Error('图片尺寸超出识别范围，请裁切后重试。');
  }
  return { image, height };
}

export function createRecognitionMiddleware({ sampleDataset = process.env.JIANPU_OMR_DATASET || DEFAULT_DATASET } = {}) {
  let localBusy = false;
  return async (request, response, next) => {
    const path = request.url.split('?')[0];
    const base = '/api/recognition-lab/';
    if (!path.startsWith(base)) return next();
    const host = request.headers.host;
    const sampleStorage = LOOPBACK_PEERS.has(request.socket.remoteAddress) && LOOPBACK_HOST.test(host);
    if (request.method === 'GET' && path === base + 'status') {
      return send(response, 200, { ...await getLocalStatus(), sampleStorage });
    }
    if (request.method === 'GET' && path === base + 'training-progress') {
      if (!sampleStorage || request.headers['sec-fetch-site'] === 'cross-site') {
        return send(response, 403, { error: '请在本机识谱实验页查看训练进度。' });
      }
      try {
        const [progress, currentModel, engine] = await Promise.all([
          readProgress(sampleDataset), getConfiguredModel(), getLocalStatus(),
        ]);
        return send(response, 200, { ...progress, currentModel, engineAvailable: engine.local });
      } catch {
        return send(response, 500, { error: '无法读取本地训练记录。' });
      }
    }
    const action = path.slice(base.length);
    const cloud = ['models', 'test', 'review'].includes(action);
    if (request.method !== 'POST' || (!cloud && action !== 'recognize' && action !== 'save-sample')) {
      return send(response, 404, { error: '识谱接口不存在。' });
    }
    if (request.headers['sec-fetch-site'] === 'cross-site' ||
        request.headers['content-type']?.split(';')[0] !== 'application/json') {
      return send(response, 403, { error: '请从识谱实验页发起请求。' });
    }
    if (action === 'save-sample') {
      if (!sampleStorage || ![`http://${host}`, `https://${host}`].includes(request.headers.origin)) {
        return send(response, 403, { error: '请在本机识谱实验页保存样本。' });
      }
      try {
        const { image, song, origin, kind, draft, reference } = await readJson(request, MAX_SAMPLE_BODY);
        if (reference?.scope !== 'page' && reference?.scope !== 'draft') {
          return send(response, 422, { error: '请保存整页校对样本或待校对素材。' });
        }
        const hash = sha256(Buffer.from(image.original, 'base64'));
        const inputHash = sha256(Buffer.from(image.input, 'base64'));
        const result = await saveSample(sampleDataset, {
          version: 1, hash, inputHash, image,
          song: song || `谱图 ${hash.slice(0, 12)}`,
          origin: origin || `未标注来源 ${hash}`,
          kind, draft, reference,
        });
        return send(response, 200, { duplicate: result === 'duplicate' });
      } catch (error) {
        if (error.code && error.code !== 'ERR_INVALID_ARG_TYPE') {
          return send(response, 500, { error: '无法写入本机样本库，请检查目录权限或磁盘空间后重试。' });
        }
        return send(response, 422, { error: error.message === '图片过大，请先裁切。' ? error.message : '校对样本格式有误，请重新读取图片后重试。' });
      }
    }
    if (cloud) {
      const connection = new AbortController();
      const abort = () => connection.abort();
      response.once('close', abort);
      try {
        const body = await readJson(request, action === 'models' ? 16 * 1024 : MAX_BODY);
        const image = action === 'models' ? undefined : decodeImage(body?.image).image;
        const result = await runCloudReview(action, body, image, connection.signal, request.headers['x-opencode-session']);
        if (!connection.signal.aborted) send(response, 200, result);
      } catch (error) {
        if (!connection.signal.aborted) {
          const message = error instanceof Error ? error.message : '';
          send(response, error instanceof CloudResponseError ? error.status : 422, { error: /^[\u4e00-\u9fff]/.test(message)
            ? message : '云端复核请求失败，请检查配置或稍后重试。' });
        }
      } finally {
        response.off('close', abort);
      }
      return;
    }
    if (localBusy) {
      return send(response, 429, { error: '识谱服务正在处理上一条请求，请稍后重试。' });
    }
    localBusy = true;
    try {
      const body = await readJson(request);
      const { image, height } = decodeImage(body?.image);
      return send(response, 200, await recognize(image, height));
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      return send(response, 422, {
        error: /^[\u4e00-\u9fff]/.test(message) ? message : '识谱服务处理失败，请换图或稍后重试。',
      });
    } finally {
      localBusy = false;
    }
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const handle = createRecognitionMiddleware();
  const port = Number(process.env.JIANPU_RECOGNITION_PORT || 4310);
  createServer((req, res) => {
    void handle(req, res, () => send(res, 404, { error: '识谱接口不存在。' }));
  }).listen(port, '127.0.0.1', () => console.log(`识谱服务监听 127.0.0.1:${port}`));
}

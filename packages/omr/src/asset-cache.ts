// 识别资产的浏览器缓存：首次下载后写入 Cache Storage，之后离线也能复用。
//
// 模型地址是未加 hash 的静态文件，HTTP 缓存过期后仍会重新请求；这里用 Cache Storage
// 显式缓存，配合 ORT 接受 Uint8Array 的能力，避免每次识别都重新下载 25 MB。
const CACHE_NAME = "hh-jianpu-omr-assets-v1";

interface AssetDownload {
  readonly url: string;
  readonly loaded: number;
  readonly total: number | null;
  readonly cached: boolean;
}

let reportAssetDownload: ((progress: AssetDownload) => void) | undefined;

export function setAssetDownloadListener(listener?: (progress: AssetDownload) => void): void {
  reportAssetDownload = listener;
}

async function openCache(): Promise<Cache | null> {
  if (typeof caches === "undefined") return null;
  try {
    return await caches.open(CACHE_NAME);
  } catch {
    return null;
  }
}

async function fetchAndCache(url: string, cache: Cache | null): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`识别资产下载失败：HTTP ${response.status}`);
  if (cache) {
    // clone 后再写入缓存，响应体仍归调用方读取。
    await cache.put(url, response.clone()).catch(() => undefined);
  }
  return response;
}

/** 读取二进制资产（模型），优先走 Cache Storage。 */
export async function cachedBytes(url: string): Promise<Uint8Array> {
  const cache = await openCache();
  const hit = await cache?.match(url);
  if (hit) {
    const bytes = new Uint8Array(await hit.arrayBuffer());
    reportAssetDownload?.({ url, loaded: bytes.length, total: bytes.length, cached: true });
    return bytes;
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`识别资产下载失败：HTTP ${response.status}`);
  // 浏览器可以并行消费副本与流。缓存不可用时照常识谱。
  const save = cache?.put(url, response.clone()).catch(() => undefined);
  if (!reportAssetDownload || !response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    await save;
    return bytes;
  }
  const header = Number(response.headers.get("content-length"));
  const total = header > 0 && !response.headers.get("content-encoding") ? header : null;
  let loaded = 0;
  let lastReported = 0;
  reportAssetDownload({ url, loaded, total, cached: false });
  const monitored = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      loaded += chunk.length;
      if (loaded - lastReported >= 256 * 1024) {
        lastReported = loaded;
        reportAssetDownload?.({ url, loaded, total, cached: false });
      }
      controller.enqueue(chunk);
    },
  }));
  const bytes = new Uint8Array(await new Response(monitored).arrayBuffer());
  reportAssetDownload?.({ url, loaded, total: loaded, cached: false });
  await save;
  return bytes;
}

/** 读取文本资产（字符表），优先走 Cache Storage。 */
export async function cachedText(url: string): Promise<string> {
  const cache = await openCache();
  const hit = await cache?.match(url);
  if (hit) return hit.text();
  const response = await fetchAndCache(url, cache);
  return response.text();
}

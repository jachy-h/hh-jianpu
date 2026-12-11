// 识别资产的浏览器缓存：首次下载后写入 Cache Storage，之后离线也能复用。
//
// 模型地址是未加 hash 的静态文件，HTTP 缓存过期后仍会重新请求；这里用 Cache Storage
// 显式缓存，配合 ORT 接受 Uint8Array 的能力，避免每次识别都重新下载 25 MB。
const CACHE_NAME = "hh-jianpu-omr-assets-v1";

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
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const response = await fetchAndCache(url, cache);
  return new Uint8Array(await response.arrayBuffer());
}

/** 读取文本资产（字符表），优先走 Cache Storage。 */
export async function cachedText(url: string): Promise<string> {
  const cache = await openCache();
  const hit = await cache?.match(url);
  if (hit) return hit.text();
  const response = await fetchAndCache(url, cache);
  return response.text();
}

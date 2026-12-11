// 识别资产的地址。包本身不带模型文件，由宿主决定放在哪（静态目录、CDN、缓存代理）。
export interface OmrAssetUrls {
  /** PP-OCRv6_small 识别模型（数字 + 歌词）。 */
  rec: string;
  /** PP-OCRv4 文本检测模型（页眉文字定位）。 */
  det: string;
  /** PP-OCRv6 字符表（每行一个字符）。 */
  dict: string;
}

let _urls: OmrAssetUrls | null = null;

/** 使用识别前必须先配置一次。地址可以是绝对 URL，也可以是相对页面根目录的路径。 */
export function configureAssets(urls: OmrAssetUrls): void {
  _urls = urls;
}

export function assetUrls(): OmrAssetUrls {
  if (!_urls) {
    throw new Error("识谱资产未配置：先调用 configureAssets({ rec, det, dict })。");
  }
  return _urls;
}

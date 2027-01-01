// ============================================================
// seoConfig.ts — 站点与现有页面的关键词元信息
// ============================================================

export const SITE_URL = 'https://hh-jianpu.jinyu.cool/';
export const SITE_NAME = '哈哈简谱';
export const SITE_REPOSITORY_URL = 'https://github.com/jachy-h/hh-jianpu';
export const SITE_LICENSE = 'AGPL-3.0-only';
export const SITE_LICENSE_URL = 'https://www.gnu.org/licenses/agpl-3.0.html';
export const FAQ_PAGE_PATH = '/help';
export const FAQ_PAGE_URL = 'https://hh-jianpu.jinyu.cool/help';
export const SITE_DEFINITION =
  '哈哈简谱（hh-jianpu）是开源免费的网页端动态简谱工具，支持简谱编辑与实时排版、跟谱播放、慢放循环、移调和浏览器内图片识谱，适用于口琴、竹笛、洞箫等乐器练习与音乐教学。';

export interface RouteSeo {
  readonly title: string;
  readonly description: string;
  /** 私有页面需要禁止搜索引擎收录时为 `noindex`。 */
  readonly robots?: string;
}

export const DEFAULT_SEO: RouteSeo = {
  title: '哈哈简谱 - 开源在线动态简谱编辑器｜简谱制作、跟谱播放、图片识谱',
  description: SITE_DEFINITION,
};

export const SITE_KEYWORDS = [
  '在线简谱编辑器',
  '简谱制作',
  '简谱软件',
  '简谱生成器',
  '简谱在线',
  '开源简谱',
  '动态简谱',
  '简谱识别',
  '图片识谱',
  'OMR',
  '口琴简谱',
  '竹笛简谱',
  '洞箫简谱',
  '儿歌简谱',
].join(',');

/** 现有路由的关键词元信息；不改页面内容与布局。 */
export const ROUTE_SEO: Readonly<Record<string, RouteSeo>> = {
  '/': DEFAULT_SEO,
  '/score': {
    title: '在线简谱编辑器 - 简谱制作与播放 | 哈哈简谱',
    description: '在线输入简谱文本，实时生成曲谱并跟谱播放；支持慢放、选段循环、移调、保存和分享，无需安装软件。',
  },
  '/help': {
    title: '简谱符号大全与入门帮助 | 哈哈简谱',
    description: '简谱符号写法、简谱入门帮助、跟谱播放、保存与常见问题解答，按键盘输入位置速查简谱符号。',
  },
  '/labs': {
    title: '实验室 - 简谱工具与练习实验 | 哈哈简谱',
    description: '简谱实验室：图片识谱、乐器跟谱、唱名与节奏、五线谱对照、音色试听等练习与制谱工具。',
  },
  '/labs/accompaniment': {
    title: '一键伴奏 - 古筝、古琴、钢琴与古典吉他 | 哈哈简谱',
    description: '输入单声部简谱，在浏览器内生成伴奏。切换四种乐器，慢放或循环练习。',
  },
  '/labs/recognition': {
    title: '图片识谱 - 简谱截图/照片转简谱 | 哈哈简谱',
    description: '粘贴或拖入简谱图片，在浏览器内识别成可编辑简谱；图片不上传，识别后可试听、修改和保存。',
  },
  '/labs/instruments': {
    title: '乐器跟谱 - 口琴、洞箫、笛子、口哨指法、定调与跟练 | 哈哈简谱',
    description: '跟着简谱看口琴吹吸、洞箫与笛子指法，跟谱试听并用麦克风练习音准、引导定调与按吹奏进度跟练；支持口哨音域覆盖测试。',
  },
  '/labs/solfege': {
    title: '唱名与节奏练习 - 简谱唱谱跟唱 | 哈哈简谱',
    description: '看着唱名识谱，沿着节奏线数拍，配合示例跟唱简谱。',
  },
  '/labs/sing-score': {
    title: '唱谱实验室 - 简谱唱名与视唱练习 | 哈哈简谱',
    description: '选择真人采样或合成人声，按简谱音高和节奏唱出唱名，练习唱谱与视唱。',
  },
  '/changelog': {
    title: '更新日志 - 版本更新记录 | 哈哈简谱',
    description: '查看哈哈简谱的版本更新记录、功能改进与修复说明。',
  },
  '/me': {
    title: '个人中心 | 哈哈简谱',
    description: '查看社区账号的练习热力图、练习统计与我的谱子。',
    robots: 'noindex',
  },
};

/** 去掉应用路径多余的尾斜杠，但保留根路径。 */
export function normalizeAppPath(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed || '/';
}

/** 主应用真实路径的规范地址；与内部链接一致，不使用尾斜杠。 */
export function canonicalUrlForPath(pathname: string): string {
  const normalized = normalizeAppPath(pathname);
  return normalized === '/' ? SITE_URL : `${SITE_URL}${normalized.replace(/^\//, '')}`;
}

/** 将路径解析为现有页面的元信息；未知路径回退到站点默认。 */
export function resolveRouteSeo(pathname: string): RouteSeo {
  const path = normalizeAppPath(pathname || '/');
  if (path === '/') return DEFAULT_SEO;
  if (path === '/score' || path.startsWith('/score/')) return ROUTE_SEO['/score'];
  if (path === '/edit' || path.startsWith('/edit/')) return ROUTE_SEO['/score'];
  if (path === '/labs' || path.startsWith('/labs/') || path === '/lab/beat-visualizer') {
    return ROUTE_SEO[path] ?? ROUTE_SEO['/labs'];
  }
  return ROUTE_SEO[path] ?? DEFAULT_SEO;
}

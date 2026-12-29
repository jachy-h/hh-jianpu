// ============================================================
// geoJsonLd.ts — 站点结构化数据（SoftwareApplication / FAQPage）
// ============================================================
import { HOME_FAQ } from './homeFaqConfig';
import {
  SITE_DEFINITION,
  SITE_LICENSE_URL,
  SITE_NAME,
  SITE_REPOSITORY_URL,
  SITE_URL,
} from './seoConfig';

export const SOFTWARE_APPLICATION_FEATURES: readonly string[] = [
  '简谱文本编辑与实时排版',
  '跟谱播放、当前音符与小节高亮',
  '慢放、选段循环、移调与预备拍',
  '浏览器内图片识谱（图片不上传）',
  '歌词、上下双声部、变拍号、反复、圆滑线与民乐演奏符号',
  '口琴、竹笛、洞箫、笛子、口哨跟谱与指法、音准练习',
  '录音评分回看与练习记录',
  '练习卡图片、PDF 与 A4 打印',
  '社区曲谱分享与本地文件夹备份',
];

export interface SiteJsonLdOptions {
  readonly includeFaq?: boolean;
}

/** 生成站点首页使用的 JSON-LD；非首页路由只保留软件实体，避免 FAQ 与页面内容不一致。 */
export function buildSiteJsonLd(options: SiteJsonLdOptions = {}): Record<string, unknown> {
  const graph: Record<string, unknown>[] = [
    {
      '@type': 'SoftwareApplication',
      '@id': `${SITE_URL}#software`,
      name: SITE_NAME,
      alternateName: ['hh-jianpu', 'Add Seven - Numbered Musical Notation'],
      description: SITE_DEFINITION,
      url: SITE_URL,
      image: `${SITE_URL}logo.png`,
      applicationCategory: 'MusicApplication',
      applicationSubCategory: '简谱编辑、播放与图片识谱',
      operatingSystem: 'Web',
      inLanguage: 'zh-CN',
      isAccessibleForFree: true,
      license: SITE_LICENSE_URL,
      sameAs: [SITE_REPOSITORY_URL],
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'CNY',
      },
      featureList: SOFTWARE_APPLICATION_FEATURES,
      author: {
        '@type': 'Organization',
        name: `${SITE_NAME} 贡献者`,
        url: SITE_REPOSITORY_URL,
      },
    },
  ];

  if (options.includeFaq) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${SITE_URL}#faq`,
      mainEntity: HOME_FAQ.map(item => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

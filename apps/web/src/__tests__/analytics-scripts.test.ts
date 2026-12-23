import { describe, expect, it } from 'vitest';
import {
  CLOUDFLARE_WEB_ANALYTICS_TOKEN,
  GOATCOUNTER_COUNT_ENDPOINT,
  buildAnalyticsScriptTags,
} from '../analyticsConfig';

describe('构建时注入的站点统计脚本', () => {
  it('Cloudflare beacon 的 data-cf-beacon 可直接被 JSON.parse 解析', () => {
    const html = buildAnalyticsScriptTags().join('\n');
    const match = html.match(/data-cf-beacon='([^']+)'/);

    expect(match?.[1]).toBeDefined();
    expect(match?.[1]).not.toContain('\\"');
    expect(JSON.parse(match?.[1] ?? '')).toEqual({
      token: CLOUDFLARE_WEB_ANALYTICS_TOKEN,
    });
  });

  it('保留 GoatCounter 上报地址与本地脚本', () => {
    const html = buildAnalyticsScriptTags().join('\n');

    expect(html).toContain(`data-goatcounter="${GOATCOUNTER_COUNT_ENDPOINT}"`);
    expect(html).toContain('src="/js/goatcounter-count.js"');
  });
});

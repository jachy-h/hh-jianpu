/** 同步替换源码元信息里的标题，不依赖标题一定存在于开头。 */
export function replaceSourceTitle(source: string, title: string): string {
  const titleHeader = /^(\s*(?:标题|title)\s*[:：]).*$/mi;
  if (titleHeader.test(source)) {
    return source.replace(titleHeader, (_match, prefix: string) => `${prefix}${title}`);
  }
  return source.startsWith('---')
    ? source.replace(/^---\s*\n/, separator => `${separator}标题：${title}\n`)
    : `标题：${title}\n${source}`;
}

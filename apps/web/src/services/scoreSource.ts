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

/** 续接识谱结果的正文，保留当前曲谱的标题、调号、拍号和速度。 */
export function appendRecognizedScore(source: string, recognized: string): string {
  if (!source.trim()) return recognized;
  const lines = recognized.split(/\r?\n/);
  const headerEnd = lines[0]?.trim() === '---'
    ? lines.findIndex((line, index) => index > 0 && line.trim() === '---')
    : -1;
  const body = lines.slice(headerEnd + 1).join('\n').trim();
  return body ? `${source}\n\n${body}` : source;
}

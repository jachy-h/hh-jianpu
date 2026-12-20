import type { Score } from '@hh-jianpu/core';
import { createPracticePostcardBlobs } from './exportPracticePostcard';
import { resolvePracticePostcardTitle } from './practicePostcard';
import { printShareCardPages } from './printShareCard';

const PRINT_URL_REVOKE_DELAY_MS = 60_000;

/** 为列表页曲谱生成练习卡并立即按 A4 满版打印，打印结束后回收临时页面 URL。 */
export async function printPracticeCard(score: Score, fallbackTitle?: string): Promise<void> {
  const pages = await createPracticePostcardBlobs(score, { title: fallbackTitle });
  const title = resolvePracticePostcardTitle(score, fallbackTitle);
  const urls = pages.map(page => URL.createObjectURL(page.blob));
  try {
    await printShareCardPages(urls, title);
  } catch (cause) {
    for (const url of urls) URL.revokeObjectURL(url);
    throw cause;
  }
  window.setTimeout(() => {
    for (const url of urls) URL.revokeObjectURL(url);
  }, PRINT_URL_REVOKE_DELAY_MS);
}

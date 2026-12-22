import { communityConfigured } from './communityScores';
import { getPracticeAccount } from './practiceAccount';
import { queuePersonalPracticeSync, syncPersonalPracticeNow } from './practicePersonal';
import { syncSharedPracticeIfEnabled } from './practiceSharing';

/**
 * 同时触发个人私有同步与公开社区统计同步。
 * 两条路径各自捕获失败，个人同步不依赖社区统计开关或公开请求成功。
 */
export async function syncPracticeCloud(): Promise<void> {
  if (!getPracticeAccount() || !communityConfigured) return;
  await Promise.allSettled([
    syncPersonalPracticeNow(),
    syncSharedPracticeIfEnabled(),
  ]);
}

/** 起播/暂停/结束等本机练习变化后的轻量触发：刷新视图并合并短时间内的同步。 */
export function notifyPracticeChanged(): void {
  queuePersonalPracticeSync();
}

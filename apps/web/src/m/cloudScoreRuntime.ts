// ============================================================
// cloudScoreRuntime.ts — M 站启动共享云同步引擎
// ============================================================
import { initializeCloudScoreSync } from '../services/cloudScoreSync';

/** 启动 M 站的云同步监听；账号、联网、前台与重试由共享引擎统一处理。 */
export function initializeMCloudScoreRuntime(): void {
  initializeCloudScoreSync();
}

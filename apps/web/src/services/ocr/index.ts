/**
 * OCR 图片校验与类型导出。
 *
 * 识别本身在浏览器 Worker 里完成（features/recognition-lab/browser-engine.ts），
 * 不再有云端 API Key、LLM 客户端或服务端代理。
 */

export * from './types';
export * from './preprocessor';

/**
 * OCR 服务类型定义
 */

/** OCR 处理状态 */
export type OCRStatus =
  | 'idle' // 空闲
  | 'preprocessing' // 预处理中
  | 'recognizing' // 识别中
  | 'postprocessing' // 后处理中
  | 'done' // 完成
  | 'error'; // 错误

/** OCR 处理结果 */
export interface OCRResult {
  /** 识别出的简谱源码 */
  source: string;
  /** 处理警告 */
  warnings: string[];
  /** 处理耗时（毫秒） */
  duration: number;
}

/** OCR 错误 */
export interface OCRError {
  code:
    | 'INVALID_IMAGE' // 无效图片
    | 'FILE_TOO_LARGE' // 文件过大
    | 'API_ERROR' // API 错误
    | 'NETWORK_ERROR' // 网络错误
    | 'TIMEOUT' // 超时
    | 'INVALID_API_KEY' // API Key 无效
    | 'NO_CONTENT'; // 未检测到简谱内容
  message: string;
}

/** 导入模式 */
export type ImportMode = 'replace' | 'append';

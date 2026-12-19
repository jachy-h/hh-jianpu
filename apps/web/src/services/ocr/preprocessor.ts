import type { OCRError } from './types';

const MAX_FILE_SIZE = 10 * 1024 * 1024;

/** 支持的图片格式 */
const SUPPORTED_FORMATS = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

/**
 * 校验图片文件
 */
export function validateImage(file: File): OCRError | null {
  // 检查文件类型
  if (!SUPPORTED_FORMATS.includes(file.type)) {
    return {
      code: 'INVALID_IMAGE',
      message: `不支持的图片格式，请使用 JPG、PNG 或 WebP 格式`,
    };
  }

  // 检查文件大小
  if (file.size > MAX_FILE_SIZE) {
    const maxSizeMB = MAX_FILE_SIZE / (1024 * 1024);
    return {
      code: 'FILE_TOO_LARGE',
      message: `图片文件过大（${(file.size / (1024 * 1024)).toFixed(1)}MB），请上传小于 ${maxSizeMB}MB 的图片`,
    };
  }

  return null;
}

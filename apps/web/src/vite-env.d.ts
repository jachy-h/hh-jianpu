/// <reference types="vite/client" />

/** 显式内联的资源（小工具要求离线自包含，不按 URL 读取二进制资源）。 */
declare module '*?inline' {
  const source: string;
  export default source;
}

// Vite 的 `?url` 资源导入（ORT 的 wasm 与胶水文件）。
declare module "*?url" {
  const src: string;
  export default src;
}

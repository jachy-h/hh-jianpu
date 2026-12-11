// P0 识谱原型：把 jpeditor 的位图 OMR 主链原样搬进浏览器，量真实耗时与内存。
//
// 刻意**不**设 COOP/COEP：线上是 GitHub Pages，拿不到 SharedArrayBuffer，
// 所以这里量到的就是单线程 wasm 的真实水平。
//
// 注意：这个配置不 import "vite"（原型目录没有自己的 node_modules），
// 导出一个普通对象即可，Vite 会照常读取。
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const vendor = resolve(here, "../vendor/jpeditor");

export default {
  base: "/",
  // 模型与字体直接从 vendored jpeditor 的 public 目录取，不复制、不入库。
  publicDir: resolve(vendor, "public"),
  server: {
    host: "127.0.0.1",
    port: 4320,
    strictPort: true,
  },
  optimizeDeps: {
    // ORT 必须保持未预打包：它内部按资源 URL 动态 import wasm 胶水。
    exclude: ["onnxruntime-web"],
  },
};

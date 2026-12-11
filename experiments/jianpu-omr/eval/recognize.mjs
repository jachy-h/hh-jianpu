// 离线评测用的识别入口：识别/融合走 packages/omr 的共享实现，
// 只有平台相关部分（ORT 原生后端、sharp 解码）从 vendored jpeditor 注入。
//
// 运行需要 tsx 加载 TS：`node --import tsx ...`。
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { setOmrRuntime } from "../../../packages/omr/src/engine/runtime.ts";
import { setImageDecoder } from "../../../packages/omr/src/engine/decode.ts";
import { recognizeDocument } from "../../../packages/omr/src/document.ts";
import { nodeRuntime } from "../../../packages/omr/src/engine/runtime.node.ts";

// sharp 从 vendored jpeditor 的依赖里取（与浏览器解码同一套 libjpeg-turbo 行为）。
const requireVendor = createRequire(new URL("../vendor/jpeditor/package.json", import.meta.url));
const sharp = requireVendor("sharp");

// 与浏览器同一份模型：产品静态目录。nodeRuntime 按 OMR_MODELS 找模型。
process.env.OMR_MODELS ??= fileURLToPath(new URL("../../../apps/web/public/omr", import.meta.url));

// 解码器必须装进**本包**的 decode.ts；vendored decode.node.ts 装的是它自己那份模块实例。
setImageDecoder(async (bytes) => {
  const { data, info } = await sharp(Buffer.from(bytes)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data), width: info.width, height: info.height };
});
setOmrRuntime(nodeRuntime);

/** 与服务端旧入口同名同形：图片字节 → 源码、行坐标、疑点、引擎信息。 */
export async function recognize(image, _height) {
  return recognizeDocument(image, "image/png");
}

/** 评测 CLI 的健康检查：能 import 且模型目录可解析即视为可用。 */
export async function getLocalStatus() {
  return { local: true, geometry: true };
}

// 离线评测用的识别入口：识别/融合走 packages/omr 的共享实现，
// Node 端使用 ORT 原生后端，评测图片由 Pillow 解码。
//
// 运行需要 tsx 加载 TS：`node --import tsx ...`。
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { setOmrRuntime } from "../../../packages/omr/src/engine/runtime.ts";
import { setImageDecoder } from "../../../packages/omr/src/engine/decode.ts";
import { recognizeDocument } from "../../../packages/omr/src/document.ts";
import { nodeRuntime } from "../../../packages/omr/src/engine/runtime.node.ts";

// 与浏览器同一份模型：产品静态目录。nodeRuntime 按 OMR_MODELS 找模型。
process.env.OMR_MODELS ??= fileURLToPath(new URL("../../../apps/web/public/omr", import.meta.url));

setImageDecoder(async (bytes) => {
  const image = execFileSync(process.env.JIANPU_OMR_PYTHON ?? "python3", [
    "-B", "-c",
    "import io,struct,sys; from PIL import Image; image=Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGBA'); sys.stdout.buffer.write(struct.pack('>II', *image.size) + image.tobytes())",
  ], { input: Buffer.from(bytes), maxBuffer: 128 * 1024 * 1024 });
  return { data: new Uint8ClampedArray(image.subarray(8)), width: image.readUInt32BE(0), height: image.readUInt32BE(4) };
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

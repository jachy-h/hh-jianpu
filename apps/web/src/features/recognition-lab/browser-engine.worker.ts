// 浏览器内识谱 Worker：把识别挪出主线程，避免长任务卡住编辑器和预览。
import {
  configureAssets,
  installBrowser,
  melodyOnlyBackend,
  paddleOcrBackend,
  recognizeDocument,
  type DocumentResult,
  type OmrProgress,
} from "@hh-jianpu/omr";

installBrowser();
configureAssets({
  rec: "/omr/ch_PP-OCRv6_small_rec_infer.onnx",
  det: "/omr/ch_PP-OCRv4_det_infer.onnx",
  dict: "/omr/ppocrv6_dict.txt",
});

interface Request {
  readonly bytes: ArrayBuffer;
  readonly mime: string;
  readonly melodyOnly?: boolean;
}

type Response =
  | { readonly type: "result"; readonly result: DocumentResult }
  | { readonly type: "progress"; readonly progress: OmrProgress }
  | { readonly type: "error"; readonly message: string };

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<Request>) => void) | null;
  postMessage: (message: Response) => void;
};

scope.onmessage = (event) => {
  void (async () => {
    const { bytes, mime, melodyOnly } = event.data;
    try {
      const result = await recognizeDocument(new Uint8Array(bytes), mime, {
        backend: melodyOnly ? melodyOnlyBackend() : paddleOcrBackend(),
        onProgress: (progress) => scope.postMessage({ type: "progress", progress }),
      });
      scope.postMessage({ type: "result", result });
    } catch (error) {
      scope.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) });
    }
  })();
};

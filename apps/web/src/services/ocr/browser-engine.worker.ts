// 浏览器内识谱 Worker：把识别挪出主线程，避免长任务卡住编辑器和预览。
import {
  configureAssets,
  installBrowser,
  melodyOnlyBackend,
  paddleOcrBackend,
  recognizeDocument,
  setAssetDownloadListener,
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
  readonly progressive?: boolean;
}

type Response =
  | { readonly type: "result" | "melody"; readonly result: DocumentResult }
  | { readonly type: "progress"; readonly progress: OmrProgress }
  | { readonly type: "model-cache"; readonly hit: boolean }
  | { readonly type: "error"; readonly message: string };

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<Request>) => void) | null;
  postMessage: (message: Response) => void;
};

scope.onmessage = (event) => {
  void (async () => {
    const { bytes, mime, melodyOnly, progressive } = event.data;
    let lastProgress: OmrProgress = { stage: "decode", fraction: 0, label: "准备识谱" };
    const report = (progress: OmrProgress) => {
      lastProgress = { ...progress, fraction: Math.max(progress.fraction, lastProgress.fraction) };
      scope.postMessage({ type: "progress", progress: lastProgress });
    };
    let modelCache: boolean | undefined;
    setAssetDownloadListener(({ url, loaded, total, cached }) => {
      if (url.endsWith('.onnx') && modelCache !== false && modelCache !== cached) {
        modelCache = cached;
        scope.postMessage({ type: 'model-cache', hit: cached });
      }
      const name = url.includes("_det_") ? "文字检测模型" : "文字识别模型";
      const amount = total ? `${Math.min(100, Math.round(loaded / total * 100))}%` : `${(loaded / 1048576).toFixed(1)} MB`;
      report({ ...lastProgress, label: cached ? `已从缓存读取${name}` : `下载${name} · ${amount}` });
    });
    try {
      const image = new Uint8Array(bytes);
      const run = (melody: boolean, offset: number, weight: number) => recognizeDocument(image, mime, {
        backend: melody ? melodyOnlyBackend() : paddleOcrBackend(),
        onProgress: (progress) => report({
          ...progress, fraction: offset + progress.fraction * weight,
          label: offset > 0 ? `补齐歌词和谱面 · ${progress.label}` : progress.label,
        }),
      });
      let melody: DocumentResult | undefined;
      if (progressive && !melodyOnly) {
        melody = await run(true, 0, 0.35).catch(() => undefined);
        if (melody?.rows.length) scope.postMessage({ type: "melody", result: melody });
      }
      const result = await run(Boolean(melodyOnly), progressive ? 0.35 : 0, progressive ? 0.65 : 1);
      scope.postMessage({ type: "result", result });
    } catch (error) {
      scope.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) });
    } finally {
      setAssetDownloadListener();
    }
  })();
};

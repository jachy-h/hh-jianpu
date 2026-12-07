# syntax=docker/dockerfile:1

# 固定版本的识谱容器：Node API + Python/OpenCV 几何复核 + jpeditor CPU OMR。
# 线上页面通过 CORS 连接本机 http://127.0.0.1:4310，只在本机处理图片。
FROM node:20-bookworm-slim

ARG JPEDITOR_REPO=https://github.com/telesoho/jpeditor.git
ARG JPEDITOR_COMMIT=4147f58f3a09e7d8656bb14e028d0daa4e51620a

ENV DEBIAN_FRONTEND=noninteractive \
    JIANPU_RECOGNITION_HOST=0.0.0.0 \
    JIANPU_RECOGNITION_PORT=4310 \
    JIANPU_OMR_MODULE=/app/experiments/jianpu-omr/vendor/jpeditor/dist-cli/omr.js \
    JIANPU_OMR_PYTHON=/app/experiments/jianpu-omr/.venv/bin/python \
    OMR_MODELS=/app/experiments/jianpu-omr/vendor/jpeditor/public/redist/ocr \
    JIANPU_OMR_DATASET=/data/omr \
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 \
    PYTHONUNBUFFERED=1

RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates git python3 python3-venv python3-pip \
      fonts-dejavu-core libgl1 libglib2.0-0 libgomp1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 先复制运行期脚本，再克隆固定版本的 jpeditor，避免把本机 vendor 带进镜像。
COPY experiments/jianpu-omr /app/experiments/jianpu-omr
RUN git clone --filter=blob:none "$JPEDITOR_REPO" /app/experiments/jianpu-omr/vendor/jpeditor \
    && git -C /app/experiments/jianpu-omr/vendor/jpeditor checkout "$JPEDITOR_COMMIT" \
    && cd /app/experiments/jianpu-omr/vendor/jpeditor \
    && npm ci \
    && npm run build:cli

RUN python3 -m venv /app/experiments/jianpu-omr/.venv \
    && /app/experiments/jianpu-omr/.venv/bin/pip install --no-cache-dir \
       -r /app/experiments/jianpu-omr/requirements.txt

COPY package.json /app/package.json
COPY apps/web/server /app/apps/web/server
COPY apps/web/src/features/recognition-lab /app/apps/web/src/features/recognition-lab

# 仅样本库目录需要写入；其余代码以只读方式运行。
RUN mkdir -p /data/omr && chown -R node:node /data
USER node

EXPOSE 4310

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4310/api/recognition-lab/status').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/web/server/recognition/api.mjs"]

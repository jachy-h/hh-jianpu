import React, { useEffect, useState } from 'react';
import {
  DEFAULT_LOCAL_RECOGNITION_API, normalizeLocalRecognitionApi, type ServiceStatus,
} from './recognition';

interface LocalRecognitionServiceProps {
  readonly localApi: string;
  readonly service: ServiceStatus | null;
  readonly checking: boolean;
  readonly disabled: boolean;
  readonly onSaveLocalApi: (value: string | null) => void;
  readonly onRefresh: () => void;
}

/**
 * 图片识谱实验页只做本地识谱：显示本机容器连接状态，并提供服务地址设置。
 */
const LocalRecognitionService: React.FC<LocalRecognitionServiceProps> = ({
  localApi, service, checking, disabled, onSaveLocalApi, onRefresh,
}) => {
  const [draft, setDraft] = useState(localApi || DEFAULT_LOCAL_RECOGNITION_API);
  const [apiError, setApiError] = useState('');

  useEffect(() => {
    setDraft(localApi || DEFAULT_LOCAL_RECOGNITION_API);
  }, [localApi]);

  const handleSave = () => {
    try {
      setApiError('');
      onSaveLocalApi(normalizeLocalRecognitionApi(draft) || null);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : '本地服务地址无效。');
    }
  };

  return (
    <section className="recognition-service" aria-label="本地识谱服务">
      <span className="recognition-service-state" data-ready={Boolean(service?.local)} role="status">
        {checking ? '正在连接本地识谱服务…' : service?.local ? '本地识谱服务已连接' : '本地识谱服务未连接'}
      </span>
      <span className="recognition-service-endpoint">{localApi || '当前站点接口'}</span>
      <button type="button" className="recognition-action" disabled={disabled || checking}
        onClick={onRefresh}>检查连接</button>
      <details className="recognition-local-setup">
        <summary>服务设置</summary>
        <p>在仓库根目录启动容器后，把页面连接到本机地址：</p>
        <code>docker compose -f docker-compose.recognition.yml up -d --build</code>
        <div className="recognition-local-api">
          <label>
            本地服务地址
            <input value={draft} onChange={event => setDraft(event.target.value)}
              placeholder={DEFAULT_LOCAL_RECOGNITION_API} disabled={disabled} />
          </label>
          <button type="button" className="recognition-action recognition-primary" disabled={disabled}
            onClick={handleSave}>保存并连接</button>
          <button type="button" className="recognition-action" disabled={disabled || !localApi}
            onClick={() => { setApiError(''); onSaveLocalApi(null); }}>使用当前站点</button>
        </div>
        {apiError && <p className="recognition-error" role="alert">{apiError}</p>}
      </details>
    </section>
  );
};

export default LocalRecognitionService;

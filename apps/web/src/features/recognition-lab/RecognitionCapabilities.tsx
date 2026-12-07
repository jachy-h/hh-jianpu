import React, { useEffect, useState } from 'react';
import PromptCopyButton from '../../components/Prompt/PromptCopyButton';
import {
  DEFAULT_LOCAL_RECOGNITION_API, normalizeLocalRecognitionApi, type ServiceStatus,
} from './recognition';

export type RecognitionMode = 'cloud' | 'local';

interface RecognitionCapabilitiesProps {
  readonly mode: RecognitionMode;
  readonly onModeChange: (mode: RecognitionMode) => void;
  readonly localApi: string;
  readonly service: ServiceStatus | null;
  readonly checking: boolean;
  readonly disabled: boolean;
  readonly onSaveLocalApi: (value: string | null) => void;
  readonly onRefresh: () => void;
}

/**
 * 在识谱页并列说明云识谱与本地识谱。
 * 云识谱复制 Prompt 后交给浏览器外的视觉模型；本地识谱连接本机容器，作为模型能力成熟前的过渡方案。
 */
const RecognitionCapabilities: React.FC<RecognitionCapabilitiesProps> = ({
  mode, onModeChange, localApi, service, checking, disabled, onSaveLocalApi, onRefresh,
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
      onModeChange('local');
    } catch (error) {
      setApiError(error instanceof Error ? error.message : '本地服务地址无效。');
    }
  };

  return (
    <section className="recognition-capabilities" aria-label="识谱方式">
      <article className="recognition-capability" data-active={mode === 'cloud'}>
        <header>
          <h2>云识谱</h2>
          <span className="recognition-badge">推荐</span>
        </header>
        <p>复制 Prompt，和简谱截图一起发给支持图片的 AI，再把返回的源码粘回编辑器。</p>
        <div className="recognition-capability-actions">
          <PromptCopyButton />
          <button type="button" className="recognition-action" aria-pressed={mode === 'cloud'}
            onClick={() => onModeChange('cloud')}>使用云识谱</button>
        </div>
        <small>无需安装；识别质量随 AI 模型升级，未来会完全推荐这种方式。</small>
      </article>

      <article className="recognition-capability" data-active={mode === 'local'}>
        <header>
          <h2>本地识谱</h2>
          <span className="recognition-badge recognition-badge-muted">过渡方案</span>
        </header>
        <p>用 Docker 在本机启动识谱容器，图片只在本机处理，可离线使用。</p>
        <div className="recognition-capability-actions">
          <button type="button" className="recognition-action" aria-pressed={mode === 'local'}
            onClick={() => onModeChange('local')}>使用本地识谱</button>
          <span className="recognition-service-state" data-ready={Boolean(service?.local)}>
            {checking ? '正在检查本地服务…' : service?.local ? '本地服务已连接' : '本地服务未连接'}
          </span>
        </div>
        <details className="recognition-local-setup">
          <summary>连接本地容器</summary>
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
              onClick={() => { setApiError(''); onSaveLocalApi(null); onModeChange('local'); }}>使用当前站点</button>
            <button type="button" className="recognition-action" disabled={disabled || checking}
              onClick={onRefresh}>检查连接</button>
          </div>
          {apiError && <p className="recognition-error" role="alert">{apiError}</p>}
        </details>
        <small>本地识谱是 AI 发展过程中的过渡产品。在 AI 能力更强的明天，会完全推荐云识谱。</small>
      </article>
    </section>
  );
};

export default RecognitionCapabilities;

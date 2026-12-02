import React, { useEffect, useRef, useState } from 'react';
import { loadReviewModels, testReviewConnection, validateReviewConnection, type ReviewConnection } from './review-client';
import { REVIEW_PROVIDERS, type ReviewModel, type ReviewProvider } from './review-providers';

interface ReviewSettingsProps {
  readonly connection: ReviewConnection | null;
  readonly onApply: (connection: ReviewConnection) => void;
  readonly onClose: () => void;
  readonly onClear: () => void;
}

export const ReviewSettings: React.FC<ReviewSettingsProps> = ({ connection, onApply, onClose, onClear }) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const job = useRef<AbortController | null>(null);
  const [provider, setProvider] = useState<ReviewProvider>(connection?.provider ?? 'opencode-go');
  const [endpoint, setEndpoint] = useState(connection?.provider === 'custom' ? connection.endpoint : '');
  const [apiKey, setApiKey] = useState(connection?.apiKey ?? '');
  const [model, setModel] = useState(connection?.model ?? '');
  const [models, setModels] = useState<ReviewModel[]>([]);
  const [catalogError, setCatalogError] = useState('');
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    dialog.current?.showModal();
    return () => job.current?.abort();
  }, []);

  useEffect(() => {
    setModels([]);
    setCatalogError('');
    setCatalogLoading(false);
    if (!apiKey.trim() || (provider === 'custom' && !endpoint.trim())) return;
    const request = new AbortController();
    setCatalogLoading(true);
    const timer = window.setTimeout(() => {
      void loadReviewModels(provider, endpoint, apiKey, request.signal).then(items => {
        if (request.signal.aborted) return;
        setModels(items);
        setModel(current => items.some(item => item.id === current) || (provider === 'custom' && current)
          ? current : items[0].id);
      }, failure => {
        if (!request.signal.aborted) setCatalogError(failure.message);
      }).finally(() => {
        if (!request.signal.aborted) setCatalogLoading(false);
      });
    }, 400);
    return () => { window.clearTimeout(timer); request.abort(); };
  }, [provider, endpoint, apiKey, reload]);

  const config = () => validateReviewConnection({
    provider, endpoint, model, apiKey,
    protocol: models.find(item => item.id === model)?.protocol ??
      (provider === connection?.provider && model === connection.model ? connection.protocol : 'chat-completions'),
  });

  const handleCheck = async () => {
    const request = new AbortController();
    job.current = request;
    setError('');
    setFeedback('');
    setBusy(true);
    try {
      await testReviewConnection(config(), request.signal);
      if (!request.signal.aborted) setFeedback('连接成功，可以启用。');
    } catch (failure) {
      if (!request.signal.aborted) setError(failure instanceof Error ? failure.message : '连接失败，请检查配置。');
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  };

  return <dialog ref={dialog} className="recognition-settings" aria-labelledby="recognition-settings-title"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <form onSubmit={event => {
      event.preventDefault();
      setError('');
      try { onApply(config()); }
      catch (failure) { if (failure instanceof Error) setError(failure.message); }
    }}>
      <div className="recognition-check-header">
        <h2 id="recognition-settings-title">配置云端复核</h2>
        <button className="recognition-action" type="button" onClick={onClose} aria-label="关闭云端配置">关闭</button>
      </div>
      <fieldset className="recognition-settings-fields" disabled={busy}>
        <legend className="sr-only">服务商配置</legend>
        <label>服务商
          <select value={provider} onChange={event => {
            setProvider(event.target.value as ReviewProvider);
            setApiKey(''); setModel(''); setError(''); setFeedback('');
          }}>
            {Object.entries(REVIEW_PROVIDERS).map(([id, entry]) => <option key={id} value={id}>{entry.label}</option>)}
          </select>
        </label>
        {provider === 'custom' && <label>API 地址
          <input type="url" autoCapitalize="none" spellCheck={false}
            placeholder="https://api.example.com/v1/chat/completions" value={endpoint}
            onChange={event => { setEndpoint(event.target.value); setModel(''); setFeedback(''); }} />
        </label>}
        <label>API 密钥
          <input type="password" autoComplete="off" value={apiKey}
            onChange={event => { setApiKey(event.target.value); setFeedback(''); }} />
        </label>
        <label>视觉模型
          {models.length && provider !== 'custom' ? <select value={model} onChange={event => {
            setModel(event.target.value); setFeedback('');
          }}>
            {models.map(item => <option key={item.id} value={item.id}>
              {item.name}{item.vision === null ? '（图片能力未声明）' : ''}
            </option>)}
          </select> : <input type="text" list="recognition-vision-models" autoCapitalize="none" spellCheck={false}
            placeholder="获取模型后选择，或手动输入模型 ID" value={model}
            onChange={event => { setModel(event.target.value); setFeedback(''); }} />}
        </label>
        <datalist id="recognition-vision-models">{models.map(item => <option key={item.id} value={item.id} label={item.name} />)}</datalist>
        <div className="recognition-actions">
          <button className="recognition-action" type="button" disabled={!apiKey.trim() || catalogLoading}
            onClick={() => setReload(value => value + 1)}>刷新模型列表</button>
          {catalogLoading && <span className="recognition-hint" role="status">正在获取模型…</span>}
        </div>
        {catalogError && <p className="recognition-hint" role="status">{catalogError} 也可手动填写已知的视觉模型 ID。</p>}
        {(provider === 'opencode' || provider === 'opencode-go') && <p className="recognition-hint">
          OpenCode 使用 Console 余额，OpenCode Go 使用订阅额度。
        </p>}
        <p className="recognition-hint">识谱后端代为连接服务商。点击「启用」后，密钥和配置会保存在此浏览器中，每次请求随配置发送给后端。测试会发送一张生成的数字图，可能消耗少量额度。</p>
      </fieldset>

      {error && <p className="recognition-error" role="alert">{error}</p>}
      {feedback && <p className="recognition-hint" role="status">{feedback}</p>}
      <div className="recognition-actions">
        {connection && <button type="button" className="recognition-action" onClick={onClear}>停用并清除</button>}
        <button type="button" className="recognition-action" disabled={busy || catalogLoading || !model} onClick={() => void handleCheck()}>
          {busy ? '测试中…' : '测试连接'}
        </button>
        <button type="submit" className="recognition-action recognition-primary" disabled={busy || catalogLoading || !model || !apiKey.trim()}>启用</button>
      </div>
    </form>
  </dialog>;
};

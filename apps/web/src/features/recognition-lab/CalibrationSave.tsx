import React, { useRef, useState } from 'react';
import { parse } from '@hh-jianpu/core';
import { base64, type LabImage, type RecognitionDraft } from './recognition';

interface CalibrationSaveProps {
  readonly image: LabImage;
  readonly source: string;
  readonly title?: string;
  readonly draft: RecognitionDraft | null;
  readonly available: boolean;
  readonly busy: boolean;
}

export const CalibrationSave: React.FC<CalibrationSaveProps> = ({ image, source, title, draft, available, busy }) => {
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const options = useRef<HTMLDetailsElement>(null);
  const suggestedTitle = title?.trim() || image.name.replace(/\.[^.]+$/, '').trim();

  const handleOptionError = (message: string) => {
    if (options.current) options.current.open = true;
    setStatus(message);
  };

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!available || busy || saving) return;
    const button = (event.nativeEvent as SubmitEvent).submitter;
    const scope = button instanceof HTMLButtonElement ? button.value : '';
    if (scope !== 'page' && scope !== 'draft') return;
    const fields = new FormData(event.currentTarget);

    const score = scope === 'draft' ? null : parse(source).score;
    if (scope === 'page' && (!score?.measures.length || score.secondaryVoice)) {
      setStatus('请先录入可解析的单声部简谱。');
      return;
    }
    const exclusions = scope === 'draft' ? '' : String(fields.get('exclusions') ?? '').trim();
    if (exclusions && !/^\d+(?:[\s,，]+\d+)*$/.test(exclusions)) {
      handleOptionError('请用空格或逗号分隔小节号，例如 12, 14。');
      return;
    }
    const unsupported = exclusions ? [...new Set(exclusions.split(/[\s,，]+/).map(Number))] : [];
    if (unsupported.some(number => !score?.measures.some(measure => measure.number === number))) {
      handleOptionError('请填写当前简谱预览中的小节号。');
      return;
    }
    const minutesText = String(fields.get('minutes') ?? '').trim();
    const minutes = scope === 'page' && minutesText ? Number(minutesText) : undefined;
    if (minutes !== undefined && (!Number.isFinite(minutes) || minutes < 0)) {
      handleOptionError('请输入有效的校对分钟数，例如 2.5。');
      return;
    }

    setSaving(true);
    setStatus('');
    try {
      const [original, input] = await Promise.all([base64(image.original), base64(image.preview)]);
      const sample = {
        image: { name: image.name, type: image.original.type, original, input },
        song: String(fields.get('song') ?? '').trim() || score?.metadata.title?.trim() || suggestedTitle,
        origin: String(fields.get('origin') ?? '').trim(),
        kind: fields.get('kind'),
        draft,
        reference: {
          source, scope, lyrics: scope !== 'draft' && fields.has('lyrics'), unsupported,
          ...(minutes !== undefined ? { minutes } : {}),
        },
      };
      const response = await fetch('/api/recognition-lab/save-sample', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sample),
      });
      if (!response.headers.get('content-type')?.includes('application/json')) {
        setStatus('本机样本库未连接，请确认本地服务正在运行。');
        return;
      }
      const result = await response.json();
      if (!response.ok) {
        setStatus(result.error || '保存失败，请重试。');
        return;
      }
      if (typeof result.duplicate !== 'boolean') {
        setStatus('未收到样本库的保存确认，请重试。');
        return;
      }
      setStatus(result.duplicate ? '这份样本已在本机样本库中。' :
        scope === 'draft' ? '待校对素材已保存到本机样本库。' : '整页校对样本已保存到本机样本库。');
    } catch {
      setStatus('保存失败，请检查本地服务后重试。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="recognition-calibration" aria-label="校对样本">
      <form onSubmit={handleSave} noValidate>
        <div className="recognition-row-review recognition-calibration-save">
          <button type="submit" value="page" className="recognition-action recognition-primary"
            disabled={!available || busy || saving || !source.trim()}>{saving ? '正在保存…' : '保存整页校对样本'}</button>
          <span className="recognition-hint">{!available ? '请在本机运行的识谱实验页保存样本。'
            : source.trim() ? '核对整页后，直接保存到本机样本库。' : '先识别或录入整页简谱。'}</span>
        </div>
        <details className="recognition-calibration-options" ref={options}>
          <summary>可选信息与待校对素材</summary>
          <div className="recognition-row-review">
            <label>曲目或编配 <input name="song" maxLength={120} placeholder={suggestedTitle || '自动命名'} /></label>
            <label>来源组 <input name="origin" maxLength={120} placeholder="例如同一本谱集" /></label>
            <label>图片类型 <select name="kind" defaultValue="other">
              <option value="other">未分类</option>
              <option value="screenshot">截图</option>
              <option value="scan">扫描</option>
              <option value="photo">拍照</option>
            </select></label>
          </div>
          <p className="recognition-hint">同一曲目或谱集有多张图时，填写相同的名称，方便评测时分到同一组。</p>
          <div className="recognition-row-review">
            <label><input type="checkbox" name="lyrics" /> 歌词也已核对</label>
            <label>跳过无法录入的小节 <input name="exclusions" placeholder="填预览中的编号，如 12, 14" /></label>
            <label>整页校对用时（分钟）<input name="minutes" inputMode="decimal" placeholder="例如 2.5" /></label>
          </div>
          <button type="submit" value="draft" className="recognition-action" disabled={!available || busy || saving}>保存待校对素材</button>
        </details>
        {status && <p className="recognition-hint" role="status">{status}</p>}
      </form>
    </section>
  );
};

import { AccordionPanel } from '../../components/ui/Accordion';
import Select from '../../components/ui/Select';
import { Button, Input } from '../../components/ui/shadcn';
import React, { useState } from 'react';
import { parse } from '@hh-jianpu/core';
import { base64, type LabImage, type RecognitionDraft } from './recognition';

/** base64 → SHA-256（与离线样本库的校验口径一致）。 */
async function sha256Base64(value: string): Promise<string> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

interface CalibrationSaveProps {
  readonly image: LabImage;
  readonly source: string;
  readonly title?: string;
  readonly draft: RecognitionDraft | null;
  readonly available: boolean;
  readonly busy: boolean;
}

export const CalibrationSave: React.FC<CalibrationSaveProps> = ({ image, source, title, draft, available, busy }) => {
  const [kind, setKind] = useState('other');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const suggestedTitle = title?.trim() || image.name.replace(/\.[^.]+$/, '').trim();

  const handleOptionError = (message: string) => {
    setOptionsOpen(true);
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
      const [hash, inputHash] = await Promise.all([sha256Base64(original), sha256Base64(input)]);
      const sample = {
        version: 1,
        hash,
        inputHash,
        image: { name: image.name, type: image.original.type, original, input },
        song: String(fields.get('song') ?? '').trim() || score?.metadata.title?.trim() || suggestedTitle,
        // 来源留空时用原图哈希各自成组，避免所有样本混进同一个来源。
        origin: String(fields.get('origin') ?? '').trim() || `image:${hash}`,
        kind,
        draft,
        reference: {
          source, scope, lyrics: scope !== 'draft' && fields.has('lyrics'), unsupported,
          ...(minutes !== undefined ? { minutes } : {}),
        },
      };
      const blob = new Blob([JSON.stringify(sample, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${sample.song || 'sample'}.omr.json`;
      link.click();
      URL.revokeObjectURL(url);
      setStatus(scope === 'draft' ? '待校对素材已导出。' : '整页校对样本已导出。');
    } catch {
      setStatus('导出失败，请重试。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="recognition-calibration" aria-label="校对样本">
      <form onSubmit={handleSave} noValidate>
        <div className="recognition-calibration-export">
          <div className="recognition-side-heading">
            <h3>校对样本</h3>
            <p>{source.trim()
              ? '核对整页后导出样本文件，可用 pnpm omr:import 导入评测。' : '先识别或录入整页简谱。'}</p>
          </div>
          <Button variant="default" type="submit" value="page" size="responsive"
            disabled={!available || busy || saving || !source.trim()}>{saving ? '正在导出…' : '导出整页校对样本'}</Button>
        </div>
        <AccordionPanel className="recognition-calibration-options" open={optionsOpen} onOpenChange={setOptionsOpen} title="可选信息与待校对素材">
          <div className="recognition-form-grid">
            <label className="recognition-field"><span>曲目或编配</span><Input name="song" maxLength={120} placeholder={suggestedTitle || '自动命名'} /></label>
            <label className="recognition-field"><span>来源组</span><Input name="origin" maxLength={120} placeholder="例如同一本谱集" /></label>
            <div className="recognition-field">
              <label htmlFor="calibration-kind">图片类型</label>
              <Select id="calibration-kind" value={kind} onChange={setKind} options={[
                { value: 'other', label: '未分类' }, { value: 'screenshot', label: '截图' },
                { value: 'scan', label: '扫描' }, { value: 'photo', label: '拍照' },
              ]} />
            </div>
          </div>
          <p className="recognition-hint">同一曲目或谱集有多张图时，填写相同的名称，方便评测时分到同一组。</p>
          <div className="recognition-form-grid">
            <label className="recognition-checkbox-field"><input type="checkbox" name="lyrics" /><span>歌词也已核对</span></label>
            <label className="recognition-field"><span>跳过无法录入的小节</span><Input name="exclusions" placeholder="填预览中的编号，如 12, 14" /></label>
            <label className="recognition-field"><span>整页校对用时（分钟）</span><Input name="minutes" inputMode="decimal" placeholder="例如 2.5" /></label>
          </div>
          <div className="recognition-calibration-actions">
            <Button variant="outline" type="submit" value="draft" size="responsive" disabled={!available || busy || saving}>保存待校对素材</Button>
          </div>
        </AccordionPanel>
        {status && <p className="recognition-hint" role="status">{status}</p>}
      </form>
    </section>
  );
};

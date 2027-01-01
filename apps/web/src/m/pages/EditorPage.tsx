import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { parse } from '@hh-jianpu/core';
import ScoreView from '../../components/ScoreView/ScoreView';
import { Select } from '../../components/ui/Select';
import { findMScore } from '../catalog';
import { M_EDITOR_SYMBOLS, M_NEW_SOURCE, M_SAMPLE_SOURCE } from '../config';
import { updateSourceMetadata } from '../scoreUtils';
import type { EditableMetadataField } from '../scoreUtils';
import { beginProductTask, finishProductTask } from '../../services/productAnalytics';
import { recordSiteUsageUse } from '../../services/communityUsageStats';
import { useMStore } from '../store';
import { Button, EmptyState, Icon, IconButton, Input, SegmentedControl, Sheet, Spinner, Textarea } from '../ui';
import { TopBar } from '../components/Chrome';

const EDITOR_KEYS = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'] as const;
const EDITOR_TIME_SIGNATURES = ['4/4', '3/4', '2/4', '6/8'] as const;

const isEditorKey = (value: string): boolean => (EDITOR_KEYS as readonly string[]).includes(value);
const isTimeSignature = (value: string): boolean => (EDITOR_TIME_SIGNATURES as readonly string[]).includes(value);

export const EditorPage: React.FC = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id?: string }>();
  const darkMode = useMStore(state => state.preferences.darkMode);
  const selectTone = darkMode ? 'dark' : 'light';
  const scoresLoaded = useMStore(state => state.scoresLoaded);
  const myScores = useMStore(state => state.myScores);
  const saveNewLocalScore = useMStore(state => state.saveNewLocalScore);
  const updateLocalScore = useMStore(state => state.updateLocalScore);
  const notify = useMStore(state => state.notify);
  const [source, setSource] = useState('');
  const [savedSource, setSavedSource] = useState('');
  const [view, setView] = useState<'code' | 'preview'>('code');
  const [previewSource, setPreviewSource] = useState('');
  const [initialized, setInitialized] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [editingLocalId, setEditingLocalId] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saveError, setSaveError] = useState('');
  const initializedRef = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!scoresLoaded || initializedRef.current) return;
    initializedRef.current = true;
    if (!id) {
      setSource(M_NEW_SOURCE);
      setSavedSource(M_NEW_SOURCE);
      setPreviewSource(M_NEW_SOURCE);
      setInitialized(true);
      return;
    }
    const entry = findMScore(id, myScores);
    if (!entry) {
      setNotFound(true);
      setInitialized(true);
      return;
    }
    setSource(entry.source);
    setSavedSource(entry.source);
    setPreviewSource(entry.source);
    setEditingLocalId(entry.builtIn ? null : entry.id);
    setInitialized(true);
  }, [scoresLoaded, id, myScores]);

  useEffect(() => {
    if (!initialized) return undefined;
    const timer = window.setTimeout(() => setPreviewSource(source), 300);
    return () => window.clearTimeout(timer);
  }, [source, initialized]);

  useEffect(() => {
    const dirty = initialized && source !== savedSource;
    if (!dirty) return undefined;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [source, savedSource, initialized]);

  const immediateParsed = useMemo(() => parse(source), [source]);
  const previewParsed = useMemo(() => parse(previewSource), [previewSource]);
  const immediateScore = immediateParsed.score;
  const dirty = initialized && source !== savedSource;
  const previewPending = previewSource !== source;
  const title = immediateScore?.metadata.title ?? '未命名曲谱';
  const key = immediateScore?.metadata.key ?? 'C';
  const timeSignature = immediateScore
    ? `${immediateScore.metadata.timeSignature.beats}/${immediateScore.metadata.timeSignature.beatValue}` : '4/4';
  const bpm = immediateScore?.metadata.tempo ?? 88;
  const keyOptions = isEditorKey(key) ? EDITOR_KEYS : [key, ...EDITOR_KEYS];
  const timeOptions = isTimeSignature(timeSignature) ? EDITOR_TIME_SIGNATURES : [timeSignature, ...EDITOR_TIME_SIGNATURES];

  const patchMeta = (field: EditableMetadataField, value: string) => {
    setSaveError('');
    setSource(previous => updateSourceMetadata(previous, field, value));
  };

  const insertSymbol = (snippet: string) => {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? source.length;
    const end = textarea?.selectionEnd ?? source.length;
    const next = source.slice(0, start) + snippet + source.slice(end);
    setSource(next);
    requestAnimationFrame(() => {
      const target = textareaRef.current;
      if (!target) return;
      target.focus();
      const cursor = start + snippet.length;
      target.setSelectionRange(cursor, cursor);
    });
  };

  const handleSave = () => {
    const attempt = beginProductTask('save');
    const result = parse(source);
    if (!result.score || result.errors.length > 0) {
      finishProductTask(attempt, 'failure', { reason: 'invalid_score' });
      setSaveError(result.errors[0]?.message ?? '曲谱源码为空或存在语法问题');
      setView('code');
      return;
    }
    setSaveError('');
    const nextTitle = result.score.metadata.title?.trim() || '未命名曲谱';
    try {
      const saved = editingLocalId
        ? updateLocalScore(editingLocalId, source, nextTitle)
        : saveNewLocalScore(source, nextTitle);
      if (!saved) throw new Error('要更新的曲谱已不在本地谱夹中');
      finishProductTask(attempt, 'success');
      void recordSiteUsageUse();
      setSavedSource(source);
      notify(editingLocalId ? '曲谱修改已保存' : '新曲谱已保存到我的谱夹');
      navigate(`/score/${saved.id}?mode=listen`);
    } catch (reason) {
      finishProductTask(attempt, 'failure', { reason: 'storage' });
      setSaveError(reason instanceof Error ? reason.message : '保存失败，请重试');
    }
  };

  const leave = () => {
    setConfirmOpen(false);
    if (editingLocalId) navigate(`/score/${editingLocalId}`);
    else navigate('/library');
  };

  const requestCancel = () => {
    if (dirty) setConfirmOpen(true);
    else leave();
  };

  if (!scoresLoaded || !initialized) {
    return <div className="m-page m-editor-page"><div className="m-center-state"><Spinner label="正在打开编辑器…" /></div></div>;
  }

  if (notFound) {
    return (
      <div className="m-page m-editor-page">
        <TopBar><h1 className="m-page-title">轻量编辑器</h1></TopBar>
        <div className="m-center-state">
          <EmptyState
            icon="search_off"
            title="没有找到这首曲谱"
            description="它可能已经从本地谱夹删除，返回谱夹重新选择一首吧。"
            action={<Button variant="primary" onClick={() => navigate('/library')}>返回我的谱夹</Button>}
          />
        </div>
      </div>
    );
  }

  const firstError = immediateParsed.errors[0];

  return (
    <div className="m-page m-editor-page">
      <TopBar className="m-editor-topbar">
        <Button variant="ghost" size="sm" onClick={requestCancel} className="m-editor-cancel">取消</Button>
        <SegmentedControl
          label="编辑器视图"
          value={view}
          onChange={setView}
          options={[{ id: 'code', label: '源码' }, { id: 'preview', label: '预览' }]}
          className="m-editor-segment"
        />
        <Button variant="primary" size="sm" onClick={handleSave}>保存</Button>
      </TopBar>

      <div className="m-editor-meta">
        <Input
          aria-label="曲谱名称"
          value={title}
          placeholder="曲谱名称"
          onChange={event => patchMeta('title', event.currentTarget.value)}
        />
        <Select
          ariaLabel="调号"
          value={key}
          options={keyOptions.map(value => ({ value, label: `1=${value}` }))}
          onChange={value => patchMeta('key', value)}
          tone={selectTone}
          size="sm"
          className="m-editor-select"
        />
        <Select
          ariaLabel="拍号"
          value={timeSignature}
          options={timeOptions.map(value => ({ value, label: value }))}
          onChange={value => patchMeta('timeSignature', value)}
          tone={selectTone}
          size="sm"
          className="m-editor-select"
        />
        <Input
          aria-label="速度 BPM"
          type="number"
          min={40}
          max={220}
          value={bpm}
          onChange={event => {
            const value = Number(event.currentTarget.value);
            if (Number.isFinite(value) && value >= 40 && value <= 220) patchMeta('tempo', String(value));
          }}
        />
      </div>

      {view === 'code' ? (
        <>
          <div className="m-editor-statusbar">
            <span>支持直接粘贴 AI 转写的哈哈简谱源码</span>
            <span className={dirty ? 'is-dirty' : 'is-saved'}>{dirty ? '有未保存改动' : '已保存'}</span>
          </div>
          <div className="m-editor-source-wrap">
            <Textarea
              ref={textareaRef}
              aria-label="简谱源码"
              className="m-editor-source"
              value={source}
              onChange={event => { setSaveError(''); setSource(event.currentTarget.value); }}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              placeholder="把哈哈简谱源码粘贴到这里，例如：\nQ 1 2 3 5 | 6 5 3 - ||"
            />
          </div>
          <div className="m-editor-symbols" role="group" aria-label="插入简谱记号">
            {M_EDITOR_SYMBOLS.map(symbol => (
              <Button key={symbol.label} variant="secondary" size="sm" onClick={() => insertSymbol(symbol.snippet)}>
                {symbol.label}
              </Button>
            ))}
            <Button variant="ghost" size="sm" className="m-editor-sample" onClick={() => { setSource(M_SAMPLE_SOURCE); notify('已填入示例，点「预览」查看排版'); }}>
              <Icon name="content_paste" />粘贴示例
            </Button>
          </div>
        </>
      ) : (
        <div className="m-editor-preview-scroll">
          {previewParsed.errors.length > 0 && (
            <div className="m-error-panel m-editor-errors" role="alert">
              <Icon name="error" />
              <div>
                <strong>预览暂时无法完整解析</strong>
                <ul>
                  {previewParsed.errors.slice(0, 4).map((error, index) => (
                    <li key={index}>第 {error.position.line} 行：{error.message}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          {previewParsed.score ? (
            <div className="m-editor-preview-paper">
              <div className="m-editor-preview-meta">
                <Icon name="visibility" /><span>实时渲染预览{previewPending ? ' · 更新中…' : ''}</span>
              </div>
              <div className="m-editor-score-frame">
                <ScoreView
                  score={previewParsed.score}
                  currentNoteIndex={-1}
                  noteFontSize={20}
                  measuresPerLine={2}
                  showDefaultTimeCursor={false}
                  layoutMode="natural"
                />
              </div>
            </div>
          ) : (
            <EmptyState
              icon="music_off"
              title="还没有可预览的曲谱"
              description="切回「源码」输入几个音符，或者粘贴一段简谱源码。"
              action={<Button variant="primary" onClick={() => setView('code')}>返回源码编辑</Button>}
            />
          )}
        </div>
      )}

      {(saveError || (view === 'code' && firstError)) && (
        <div className="m-editor-errorbar" role="alert">
          <Icon name="error" />
          <span>{saveError || `第 ${firstError?.position.line} 行：${firstError?.message}`}</span>
          {view === 'code' && firstError && (
            <IconButton icon="arrow_forward" label="查看预览中的错误" size="sm" tone="danger" onClick={() => setView('preview')} />
          )}
        </div>
      )}

      <Sheet open={confirmOpen} onOpenChange={setConfirmOpen} title="放弃未保存的修改？">
        <p className="m-sheet-paragraph">你对这份曲谱源码做了修改，离开后这些修改不会保存。</p>
        <div className="m-sheet-actions">
          <Button variant="secondary" block onClick={() => setConfirmOpen(false)}>继续编辑</Button>
          <Button variant="danger" block onClick={leave}>放弃并离开</Button>
        </div>
      </Sheet>
    </div>
  );
};

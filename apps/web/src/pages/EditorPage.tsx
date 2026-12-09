import { useScoreSourceSync } from '../hooks/useScoreSourceSync';
import { getScoreVoices } from '@hh-jianpu/core';
import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { useStore } from '../store/useStore';
import Editor from '../components/Editor/Editor';
import ScoreView from '../components/ScoreView/ScoreView';
import PlayerBar from '../components/Player/PlayerBar';
import Metronome from '../components/Player/Metronome';
import { getPitchOverlayStore } from '../services/pitchOverlay';
import { ResizablePanels } from '../components/ResizablePanels';
import { ImageImportModal, ImageImportButton } from '../components/ImageImport';
import { ShareCardButton, ShareCardModal } from '../components/ShareCard';
import TopBar from '../components/Layout/TopBar';
import DirectoryPermissionHint from '../components/ui/DirectoryPermissionHint';
import { getFilesystemSyncState, reauthorizeFilesystemSync, retryFilesystemSync, subscribeFilesystemSync, type FilesystemSyncState } from '../services/myScores';

const readPlaybackPosition = () => useStore.getState().player.getPlaybackPosition();

/** 处理空格键播放/暂停/取消倒计时 */
function useKeyboardShortcut(
  playButtonRef: React.RefObject<HTMLButtonElement>,
  onPlay: () => void,
  onPause: () => void,
  status: 'idle' | 'playing' | 'paused',
  isMetronomeActive: boolean,
  isEditorFocused: boolean
) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 空格键响应播放/暂停
      if (e.code !== 'Space') return;
      
      // 编辑器聚焦时不响应空格键（避免与编辑冲突）
      if (isEditorFocused) return;

      e.preventDefault();
      if (status === 'playing') {
        onPause();
      } else if (isMetronomeActive) {
        // 倒计时期间：停止倒计时（play() 内部检测 isMetronomeActive 会停止）
        onPlay();
      } else {
        onPlay();
      }
      // 触发后将焦点设置到播放按钮
      playButtonRef.current?.focus();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onPlay, onPause, status, isMetronomeActive, playButtonRef, isEditorFocused]);
}

const EditorPage: React.FC = () => {
  const { id } = useParams<{ id?: string }>();
  const location = useLocation();
  const openEditor = (location.state as { openEditor?: boolean } | null)?.openEditor === true;

  const {
    source,
    setSource,
    score,
    parseErrors,
    playbackStatus,
    playbackError,
    instrumentId,
    instrumentProgress,
    preloadInstrument,
    setInstrument,
    currentNoteIndex,
    activeNoteIndices,
    mutedVoices,
    setVoiceMuted,
    tempo,
    practiceSpeed,
    setPracticeSpeed,
    isLoading,
    isAutoSaving,
    saveStatus,
    saveError,
    retrySave,
    setTempo,
    play,
    pause,
    stop,
    playDelay,
    countdownValue,
    isMetronomeActive,
    setPlayDelay,
    loadMyScore,
    lastSavedAt,
    saveAsNewScore,
    noteFontSize,
    setNoteFontSize,
    loopSelection,
    loopModeActive,
    toggleLoopMode,
    selectLoopMeasure,
    clearLoopSelection,
  } = useStore();

  const [isImageImportOpen, setIsImageImportOpen] = useState(false);
  const [isShareCardOpen, setIsShareCardOpen] = useState(false);
  const [isEditorFocused, setIsEditorFocused] = useState(false);
  const [isControlPinned] = useState(true);
  const sync = useScoreSourceSync(score, source);
  const [respectSourceLineBreaks, setRespectSourceLineBreaks] = useState(true);
  const [layoutMode, setLayoutMode] = useState<'natural' | 'aligned' | 'time'>('natural');

  const [filesystemSync, setFilesystemSync] = useState<FilesystemSyncState>(getFilesystemSyncState());
  const playButtonRef = useRef<HTMLButtonElement>(null);
  const pitchOverlay = getPitchOverlayStore();

  useEffect(() => subscribeFilesystemSync(setFilesystemSync), []);

  useEffect(() => { void preloadInstrument(); }, [instrumentId, preloadInstrument]);

  // 根据路由参数加载曲谱
  useEffect(() => {
    if (id && id !== useStore.getState().currentScoreId) {
      loadMyScore(id);
    }
  }, [id, loadMyScore]);

  useEffect(() => () => { useStore.getState().stop(); }, []);

  // 键盘快捷键：空格键播放/暂停/取消倒计时
  useKeyboardShortcut(playButtonRef, play, pause, playbackStatus, isMetronomeActive, isEditorFocused);

  const handlePreviewMeasureClick = (measureNumber: number) => {
    selectLoopMeasure(measureNumber);
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      {/* 顶部栏 */}
      <TopBar
        backTo="/"
        backLabel="我的谱子"
        subtitle={
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {score?.metadata.title && (
              <span className="min-w-0 max-w-full truncate text-sm text-played">— {score.metadata.title}</span>
            )}
            {playbackError && (
              <span className="flex items-center gap-2 text-xs text-error" role="alert">
                {playbackError}
                <button onClick={() => void play()} className="underline hover:no-underline">重试</button>
              </span>
            )}
            {isAutoSaving && (
              <span className="text-xs text-gray-400 animate-pulse">保存中…</span>
            )}
            {saveStatus === 'saved' && !isAutoSaving && (
              <span className="text-xs text-green-600">浏览器已保存</span>
            )}
            {saveStatus === 'error' && saveError && (
              <span className="flex items-center gap-2 text-xs text-error" role="status">
                {saveError}
                <button onClick={retrySave} className="underline hover:no-underline">重试</button>
              </span>
            )}
            {filesystemSync.status === 'saving' && (
              <span className="text-xs text-gray-400">目录备份中…</span>
            )}
            {filesystemSync.status === 'error' && filesystemSync.error && (
              <span className="text-xs text-error" role="status">
                {filesystemSync.permissionDenied ? (
                  <>
                    目录备份失败：<DirectoryPermissionHint
                      message={filesystemSync.error}
                      onReauthorize={() => void reauthorizeFilesystemSync()}
                    />
                  </>
                ) : (
                  <>
                    目录备份失败：{filesystemSync.error}{' '}
                    <button onClick={() => void retryFilesystemSync()} className="underline hover:no-underline">重试</button>
                  </>
                )}
              </span>
            )}
            {filesystemSync.status === 'saved' && (
              <span className="text-xs text-green-600">目录备份已同步</span>
            )}
          </span>
        }
        actions={
          <>
            <ShareCardButton
              onClick={() => setIsShareCardOpen(true)}
              disabled={!score || parseErrors.length > 0}
              disabledReason={!score ? '先输入可解析的曲谱' : '先修正曲谱错误再分享'}
            />
            {/* 图片识别 */}
            <ImageImportButton onClick={() => setIsImageImportOpen(true)} />

          </>
        }
      />

      {/* 主内容区 */}
      <main className="flex flex-1 flex-col overflow-hidden pb-[calc(3.75rem+env(safe-area-inset-bottom))] sm:pb-24">
        <div className="flex-1 overflow-hidden">
          <ResizablePanels
            defaultExpanded={openEditor}
          left={<Editor value={source} onChange={setSource} parseErrors={parseErrors} isAutoSaving={isAutoSaving} lastSavedAt={lastSavedAt} onTransposeApply={(s) => saveAsNewScore(s, '移调版')} onFocus={() => setIsEditorFocused(true)} onBlur={() => setIsEditorFocused(false)} onScroll={sync.handleEditorScroll} scrollToLine={sync.scrollToLine} clearSelectionToken={sync.clearSelectionToken} onSelectionChange={sync.handleSelectionChange} sourceRangeToLocate={sync.sourceRangeToLocate} />}
            right={
              score ? (
                <div className="h-full flex flex-col">
                  {/* 错误提示条 */}
                  {parseErrors.length > 0 && (
                    <div className="bg-error/10 border-l-4 border-error px-4 py-3 space-y-1">
                      {parseErrors.map((err, i) => (
                        <div key={i} className="text-error text-sm">
                          ⚠️ 行 {err.position.line}: {err.message}
                        </div>
                      ))}
                    </div>
                  )}
                  {/* 曲谱预览 */}
                  <div className="flex-1 min-h-0 overflow-hidden">
                    <ScoreView score={score} currentNoteIndex={currentNoteIndex} activeNoteIndices={activeNoteIndices} noteFontSize={noteFontSize} scrollToMeasure={sync.scrollToMeasure} selectedSourceRange={sync.selectedSourceRange} onSourceRangeSelect={sync.handleSourceRangeSelect} onClearSourceRange={sync.clearSourceRange} onScrollMeasure={sync.handlePreviewScroll} loopSelection={loopSelection} onMeasureClick={loopModeActive ? handlePreviewMeasureClick : undefined} isPlaying={playbackStatus === 'playing'} playbackStatus={playbackStatus} readPlaybackPosition={readPlaybackPosition} followResumeDelayMs={2000} respectSourceLineBreaks={respectSourceLineBreaks} layoutMode={layoutMode} pitchOverlay={pitchOverlay} />
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-center h-full text-played">
                  {parseErrors.length > 0 ? (
                    <div className="space-y-2">
                      {parseErrors.map((err, i) => (
                        <div key={i} className="text-error text-sm">
                          行 {err.position.line}: {err.message}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p>输入简谱文本以预览</p>
                  )}
                </div>
              )
            }
            minLeftWidth={300}
            minRightWidth={300}
            defaultLeftWidth={35}
          />
        </div>

        {/* 播放控制栏 */}
        <PlayerBar
          instrumentId={instrumentId}
          instrumentProgress={instrumentProgress}
          onInstrumentChange={setInstrument}
          playButtonRef={playButtonRef}
          status={playbackStatus}
          voices={score?.secondaryVoice ? getScoreVoices(score) : undefined}
          mutedVoices={mutedVoices}
          onVoiceMutedChange={setVoiceMuted}
          isLoading={isLoading}
          playDelay={playDelay}
          isMetronomeActive={isMetronomeActive}
          countdownValue={countdownValue}
          noteFontSize={noteFontSize}
          respectSourceLineBreaks={respectSourceLineBreaks}
          layoutMode={layoutMode}
          onLayoutModeChange={setLayoutMode}
          onRespectSourceLineBreaksChange={setRespectSourceLineBreaks}
          collapsed={isEditorFocused}
          pinned={isControlPinned}
          onNoteFontSizeChange={setNoteFontSize}
          onPlay={play}
          onPause={pause}
          onStop={stop}
          onPlayDelayChange={setPlayDelay}
          loopSelection={loopSelection}
          loopModeActive={loopModeActive}
          onToggleLoopMode={toggleLoopMode}
          onClearLoopSelection={clearLoopSelection}
        />

        {/* 悬浮节拍器 */}
        <Metronome tempo={Math.round(tempo * practiceSpeed)} status={playbackStatus} onTempoChange={(bpm) => setTempo(bpm / practiceSpeed)} practiceSpeed={practiceSpeed} onPracticeSpeedChange={setPracticeSpeed} />
      </main>


      {/* 图片导入模态框 */}
      <ImageImportModal isOpen={isImageImportOpen} onClose={() => setIsImageImportOpen(false)} />

      {/* 分享卡 */}
      {score && <ShareCardModal isOpen={isShareCardOpen} onClose={() => setIsShareCardOpen(false)} score={score} />}

    </div>
  );
};

export default EditorPage;

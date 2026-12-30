/* eslint-disable react-refresh/only-export-components */
import { Button } from '../components/ui/shadcn';
import React, { useEffect, useRef, useState } from 'react';
import BackToTop from '../components/ui/BackToTop';
import { InstrumentFaq } from './InstrumentFaq';
import { createRoot } from 'react-dom/client';
import { parse } from '@hh-jianpu/core';
import { Player } from '../adapters/audio/synth';
import { beginProductTask, finishProductTask, listenForProductAnalytics, setProductAnalyticsRoute } from '../services/productAnalytics';
import { listenForSiteAnalytics, recordSitePageView } from '../services/siteAnalytics';
import { InstrumentClassroomTool } from '../pages/InstrumentFollowPage';
import { CLASSROOM_DEMOS, type ClassroomDemo as Demo } from './examples';
import {
  BADGES, EMPTY_PROGRESS, QUIZ_BY_ID, QUIZ_SETS, applyQuizResult, getLevelInfo, localDateString,
  type GameProgress, type QuizCompletion, type QuizSet,
} from './game';
import '@hh-jianpu/score-view/colors.css';
import '../index.css';
import './classroom.css';

let stopActiveDemo: (() => void) | null = null;

const DemoPlayer: React.FC<{ readonly demo: Demo }> = ({ demo }) => {
  const playerRef = useRef<Player | null>(null);
  const [status, setStatus] = useState<'idle' | 'preparing' | 'playing' | 'error'>('idle');
  const stop = () => {
    playerRef.current?.stop();
    setStatus('idle');
  };

  useEffect(() => () => {
    if (stopActiveDemo === stop) stopActiveDemo = null;
    playerRef.current?.dispose();
    playerRef.current = null;
  }, []);

  const handleToggle = async () => {
    if (status === 'playing') {
      stop();
      return;
    }
    const attempt = beginProductTask('play');
    const parsed = parse(demo.source);
    if (!parsed.score || parsed.errors.length) {
      finishProductTask(attempt, 'failure', { reason: 'invalid_score' });
      setStatus('error');
      return;
    }
    stopActiveDemo?.();
    stopActiveDemo = stop;
    const player = playerRef.current ?? new Player();
    playerRef.current = player;
    player.setMetronomeEnabled(false);
    player.setStatusChangeCallback(next => {
      if (next === 'playing') {
        finishProductTask(attempt, 'success');
        setStatus('playing');
      }
      else if (next === 'idle' || next === 'paused') setStatus('idle');
    });
    player.loadScore(parsed.score);
    setStatus('preparing');
    try {
      await player.play();
    } catch {
      finishProductTask(attempt, 'failure', { reason: 'audio' });
      setStatus('error');
    }
  };

  const label = status === 'playing' ? '停止播放' : status === 'preparing' ? '正在准备…' : '试听示例';
  return (
    <div className="classroom-demo-controls">
      <Button variant="unstyled" type="button" className="classroom-demo-button" onClick={() => void handleToggle()} disabled={status === 'preparing'}>
        {label}
      </Button>
      <span className="classroom-demo-status" role="status">
        {status === 'error' ? '播放失败，请在编辑器中打开。' : status === 'playing' ? '正在播放' : '示例只在当前页面播放，不会保存到曲谱。'}
      </span>
    </div>
  );
};


const GAME_STORAGE_KEY = 'hh-jianpu-classroom-game-v1';
const GAME_EVENT = 'hh-classroom-game';

function normalizeProgress(value: unknown): GameProgress {
  if (!value || typeof value !== 'object') return EMPTY_PROGRESS;
  const record = value as Record<string, unknown>;
  const xp = typeof record.xp === 'number' && Number.isFinite(record.xp) ? Math.max(0, Math.floor(record.xp)) : 0;
  const streak = typeof record.streak === 'number' && Number.isFinite(record.streak) ? Math.max(0, Math.floor(record.streak)) : 0;
  const lastPracticeDate = typeof record.lastPracticeDate === 'string' ? record.lastPracticeDate : null;
  const badges = Array.isArray(record.badges)
    ? record.badges.filter((badge): badge is string => typeof badge === 'string' && BADGES.some(item => item.id === badge))
    : [];
  const quests: Record<string, { bestCorrect: number; total: number; bestXp: number }> = {};
  if (record.quests && typeof record.quests === 'object') {
    for (const [id, raw] of Object.entries(record.quests as Record<string, unknown>)) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Record<string, unknown>;
      if (typeof item.bestCorrect !== 'number' || typeof item.total !== 'number' || typeof item.bestXp !== 'number') continue;
      quests[id] = { bestCorrect: item.bestCorrect, total: item.total, bestXp: item.bestXp };
    }
  }
  return { xp, quests, streak, lastPracticeDate, badges };
}

function readProgress(): GameProgress {
  try {
    const raw = window.localStorage.getItem(GAME_STORAGE_KEY);
    if (!raw) return EMPTY_PROGRESS;
    return normalizeProgress(JSON.parse(raw) as unknown);
  } catch {
    return EMPTY_PROGRESS;
  }
}

function writeProgress(progress: GameProgress): void {
  try {
    window.localStorage.setItem(GAME_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // 存储不可用时仍允许本次闯关展示成绩，只是不跨页面保存。
  }
  window.dispatchEvent(new Event(GAME_EVENT));
}

function useGameProgress(): GameProgress {
  const [progress, setProgress] = useState<GameProgress>(EMPTY_PROGRESS);
  useEffect(() => {
    const refresh = () => setProgress(readProgress());
    refresh();
    window.addEventListener(GAME_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(GAME_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);
  return progress;
}

const GameHud: React.FC = () => {
  const progress = useGameProgress();
  const level = getLevelInfo(progress.xp);
  return (
    <div className="classroom-hud" aria-label="学习闯关进度">
      <a className="classroom-hud-level" href="/classroom/#classroom-game-board" title={`当前等级：${level.level} 级 ${level.title}`}>
        <span className="classroom-hud-lv">Lv.{level.level}</span>
        <span className="classroom-hud-title">{level.title}</span>
      </a>
      <div className="classroom-hud-track" aria-hidden="true">
        <span style={{ width: `${Math.round(level.progress * 100)}%` }} />
      </div>
      <span className="classroom-hud-xp">{progress.xp} XP</span>
      {progress.streak > 0 && <span className="classroom-hud-streak" title={`连续学习 ${progress.streak} 天`}>🔥 {progress.streak} 天</span>}
    </div>
  );
};

const QuizGame: React.FC<{ readonly quiz: QuizSet }> = ({ quiz }) => {
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [answered, setAnswered] = useState(false);
  const [correct, setCorrect] = useState(0);
  const [combo, setCombo] = useState(0);
  const [completion, setCompletion] = useState<QuizCompletion | null>(null);
  const question = quiz.questions[index];
  const total = quiz.questions.length;
  const quizPosition = QUIZ_SETS.findIndex(item => item.id === quiz.id);
  const nextQuiz = quizPosition >= 0 ? QUIZ_SETS[quizPosition + 1] : undefined;

  const handleChoose = (optionIndex: number) => {
    if (answered) return;
    setSelected(optionIndex);
    setAnswered(true);
    if (optionIndex === question.answer) {
      setCorrect(value => value + 1);
      setCombo(value => value + 1);
    } else {
      setCombo(0);
    }
  };

  const handleNext = () => {
    if (!answered) return;
    if (index === total - 1) {
      const result = applyQuizResult(readProgress(), quiz.id, correct, localDateString());
      writeProgress(result.progress);
      setCompletion(result);
      return;
    }
    setIndex(value => value + 1);
    setSelected(null);
    setAnswered(false);
  };

  const handleRestart = () => {
    setIndex(0);
    setSelected(null);
    setAnswered(false);
    setCorrect(0);
    setCombo(0);
    setCompletion(null);
  };

  if (completion) {
    const level = getLevelInfo(completion.progress.xp);
    const stars = correct === total ? 3 : correct >= Math.ceil(total * 2 / 3) ? 2 : correct >= 1 ? 1 : 0;
    const unlocked = completion.newBadges.flatMap(id => BADGES.filter(badge => badge.id === id));
    return (
      <section className="classroom-quiz classroom-quiz-result" aria-labelledby={`quiz-${quiz.id}-result-title`}>
        <div className="classroom-quiz-result-stars" aria-label={`获得 ${stars} 颗星`}>
          {Array.from({ length: 3 }, (_, star) => <span key={star} className={star < stars ? 'is-filled' : undefined} aria-hidden="true">★</span>)}
        </div>
        <p className="classroom-quiz-kicker">闯关完成 · {quiz.kicker}</p>
        <h2 id={`quiz-${quiz.id}-result-title`}>{correct === total ? '全对通关！' : correct >= Math.ceil(total * 2 / 3) ? '闯关成功！' : '再来一次会更好'}</h2>
        <p className="classroom-quiz-result-score">{correct} / {total} 题正确{completion.xpGained > 0 ? ` · +${completion.xpGained} XP` : ' · 最佳成绩已记录'}</p>
        <p className="classroom-quiz-result-meta">Lv.{level.level} {level.title} · 累计 {completion.progress.xp} XP · 连续学习 {completion.progress.streak} 天</p>
        {unlocked.length > 0 && (
          <div className="classroom-quiz-unlocked" role="status">
            <strong>解锁新徽章</strong>
            <div className="classroom-badges-preview">
              {unlocked.map(badge => <span key={badge.id} className="classroom-badge"><span aria-hidden="true">{badge.icon}</span> {badge.title}</span>)}
            </div>
          </div>
        )}
        <div className="classroom-quiz-actions">
          <Button variant="unstyled" type="button" className="classroom-game-button" onClick={handleRestart}>再挑战一次</Button>
          {nextQuiz && <a className="classroom-game-button classroom-game-button--ghost" href={`${nextQuiz.pageHref}#quiz-${nextQuiz.id}`}>下一关：{nextQuiz.title} →</a>}
          <a className="classroom-game-button classroom-game-button--ghost" href="/classroom/#classroom-game-board">返回学习地图</a>
        </div>
      </section>
    );
  }

  return (
    <section className="classroom-quiz" aria-labelledby={`quiz-${quiz.id}-title`}>
      <div className="classroom-quiz-head">
        <span className="classroom-quiz-kicker">闯关小测 · {quiz.kicker}</span>
        <h2 id={`quiz-${quiz.id}-title`}>{quiz.title}</h2>
        <p>{quiz.description}</p>
      </div>
      <div className="classroom-quiz-progress" aria-label={`第 ${index + 1} 题，共 ${total} 题`}>
        {quiz.questions.map((item, step) => (
          <span key={item.id} className="classroom-quiz-dot" data-state={step < index || (step === index && answered) ? 'done' : step === index ? 'active' : 'todo'} />
        ))}
        <span className="classroom-quiz-count">{index + 1} / {total}</span>
      </div>
      <div className="classroom-quiz-card">
        <p className="classroom-quiz-prompt">{question.prompt}</p>
        <div className="classroom-quiz-options">
          {question.options.map((option, optionIndex) => {
            const state = answered ? (optionIndex === question.answer ? 'correct' : optionIndex === selected ? 'wrong' : 'idle') : 'idle';
            return (
              <Button variant="unstyled"
                key={option}
                type="button"
                className="classroom-quiz-option"
                data-state={state}
                disabled={answered}
                aria-pressed={selected === optionIndex}
                onClick={() => handleChoose(optionIndex)}
              >
                <span className="classroom-quiz-letter" aria-hidden="true">{String.fromCharCode(65 + optionIndex)}</span>
                {option}
              </Button>
            );
          })}
        </div>
        {answered && (
          <div className="classroom-quiz-feedback" data-correct={selected === question.answer} role="status">
            <strong>{selected === question.answer ? '答对了！' : `正确答案：${question.options[question.answer]}`}</strong>
            <p>{question.explanation}</p>
          </div>
        )}
        <div className="classroom-quiz-actions">
          {answered ? (
            <Button variant="unstyled" type="button" className="classroom-game-button" onClick={handleNext}>
              {index === total - 1 ? '查看成绩' : '下一题 →'}
            </Button>
          ) : (
            <span className="classroom-quiz-combo">{combo >= 2 ? `🔥 连对 ${combo} 题` : '选一个答案，答错也会显示解析'}</span>
          )}
          {combo >= 2 && answered && <span className="classroom-quiz-combo">🔥 连对 {combo} 题</span>}
        </div>
      </div>
    </section>
  );
};

const GameBoard: React.FC = () => {
  const progress = useGameProgress();
  const level = getLevelInfo(progress.xp);
  const completedCount = QUIZ_SETS.filter(quiz => Boolean(progress.quests[quiz.id])).length;
  const unlockedBadges = new Set(progress.badges);
  const handleReset = () => {
    if (window.confirm('清空本机的闯关进度和徽章？')) writeProgress(EMPTY_PROGRESS);
  };
  return (
    <div className="classroom-game-board">
      <div className="classroom-game-board-head">
        <span className="classroom-game-kicker">学习地图</span>
        <h2>闯关地图</h2>
        <p>完成六个小关卡，收集 XP 和徽章，把看谱、节奏、五线谱和乐器入门一次练起来。</p>
      </div>
      <div className="classroom-game-summary">
        <div className="classroom-game-level">
          <span className="classroom-game-lv">Lv.{level.level}</span>
          <div>
            <strong>{level.title}</strong>
            <span>{progress.xp} XP</span>
          </div>
        </div>
        <div className="classroom-game-track" aria-hidden="true"><span style={{ width: `${Math.round(level.progress * 100)}%` }} /></div>
        <div className="classroom-game-meta">
          <span>已通关 {completedCount} / {QUIZ_SETS.length}</span>
          <span>🔥 连续学习 {progress.streak} 天</span>
        </div>
      </div>
      <div className="classroom-missions">
        {QUIZ_SETS.map((quiz, index) => {
          const quest = progress.quests[quiz.id];
          const href = `${quiz.pageHref}#quiz-${quiz.id}`;
          return (
            <a key={quiz.id} className="classroom-mission" data-done={quest ? 'true' : 'false'} href={href}>
              <span className="classroom-mission-no">{quest ? '✓' : index + 1}</span>
              <span className="classroom-mission-text">
                <strong>{quiz.title}</strong>
                <small>{quest ? `最佳 ${quest.bestCorrect} / ${quest.total} 题 · ${quest.bestXp} XP` : quiz.description}</small>
              </span>
              <span className="classroom-mission-go">{quest ? '再挑战 →' : '去挑战 →'}</span>
            </a>
          );
        })}
      </div>
      <div className="classroom-badges-preview" aria-label="徽章">
        {BADGES.map(badge => (
          <span key={badge.id} className="classroom-badge" data-unlocked={unlockedBadges.has(badge.id) ? 'true' : 'false'} title={badge.description}>
            <span aria-hidden="true">{badge.icon}</span> {badge.title}
            <small>{badge.description}</small>
          </span>
        ))}
      </div>
      <div className="classroom-game-footer">
        <span>进度只保存在当前浏览器，不会上传。</span>
        <Button variant="unstyled" type="button" className="classroom-game-reset" onClick={handleReset}>重置进度</Button>
      </div>
    </div>
  );
};

function mountGameHud(): void {
  const state = getMountState();
  const host = document.getElementById('classroom-game-hud');
  if (!host || state.mountedRoots.has(host)) return;
  state.mountedRoots.add(host);
  createRoot(host).render(<GameHud />);
}

function mountGameBoard(): void {
  const state = getMountState();
  const host = document.querySelector<HTMLElement>('[data-game-board]');
  if (!host || state.mountedRoots.has(host)) return;
  state.mountedRoots.add(host);
  createRoot(host).render(<GameBoard />);
}

function mountQuizzes(): void {
  const state = getMountState();
  document.querySelectorAll<HTMLElement>('[data-quiz-mount]').forEach(host => {
    if (state.mountedRoots.has(host)) return;
    const quizId = host.dataset.quizMount;
    const quiz = quizId ? QUIZ_BY_ID.get(quizId) : undefined;
    if (!quiz) return;
    state.mountedRoots.add(host);
    createRoot(host).render(<QuizGame quiz={quiz} />);
  });
}

interface ClassroomMountState {
  readonly mountedRoots: WeakSet<Element>;
  copyBound: boolean;
}

function getMountState(): ClassroomMountState {
  const holder = window as unknown as { __hhClassroomMountState?: ClassroomMountState };
  holder.__hhClassroomMountState ??= { mountedRoots: new WeakSet<Element>(), copyBound: false };
  return holder.__hhClassroomMountState;
}

function mountDemos(): void {
  const state = getMountState();
  document.querySelectorAll<HTMLElement>('[data-demo-id]').forEach(slot => {
    if (state.mountedRoots.has(slot)) return;
    const id = slot.dataset.demoId;
    const demo = id ? CLASSROOM_DEMOS[id] : undefined;
    if (!demo) return;
    state.mountedRoots.add(slot);
    createRoot(slot).render(<DemoPlayer demo={demo} />);
  });
}

function mountInstrumentTool(): void {
  const state = getMountState();
  const host = document.getElementById('instrument-classroom-root');
  if (!host || state.mountedRoots.has(host)) return;
  state.mountedRoots.add(host);
  const initialInstrument = host.dataset.instrument === 'xiao' ? 'xiao' : 'harmonica';
  createRoot(host).render(<InstrumentClassroomTool initialInstrument={initialInstrument} trackProductUsage />);
}

function bindCopyButtons(): void {
  const state = getMountState();
  if (state.copyBound) return;
  state.copyBound = true;
  document.addEventListener('click', event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>('[data-copy-value]');
    if (!button) return;
    const value = button.dataset.copyValue ?? '';
    const original = button.getAttribute('aria-label') ?? '复制写法';
    const status = button.querySelector('[role="status"]');
    const done = (text: string) => {
      button.dataset.result = text === '已复制' ? 'success' : 'error';
      button.title = text;
      if (status) status.textContent = text;
      window.setTimeout(() => {
        delete button.dataset.result;
        button.title = original;
        if (status) status.textContent = '';
      }, 1600);
    };
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(value).then(() => done('已复制')).catch(() => done('复制失败'));
    } else {
      const area = document.createElement('textarea');
      area.value = value;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        done(document.execCommand('copy') ? '已复制' : '复制失败');
      } catch {
        done('复制失败');
      }
      area.remove();
    }
  });
}

listenForProductAnalytics();
setProductAnalyticsRoute(window.location.pathname);
listenForSiteAnalytics();
recordSitePageView(window.location.pathname);
const practice = document.querySelector('[data-reading-practice]');
if (practice && !getMountState().mountedRoots.has(practice)) {
  getMountState().mountedRoots.add(practice);
  void import('../features/labs/ReadingPractice').then(({ ReadingPractice }) => {
    createRoot(practice).render(<ReadingPractice />);
  });
}
const backToTop = document.querySelector<HTMLElement>('[data-classroom-back-to-top]');
if (backToTop && !getMountState().mountedRoots.has(backToTop)) {
  getMountState().mountedRoots.add(backToTop);
  const focusRef = { current: document.getElementById('classroom-top') };
  createRoot(backToTop).render(<BackToTop focusRef={focusRef} />);
}
mountDemos();
document.querySelectorAll<HTMLElement>('[data-instrument-faq]').forEach(host => {
  const { mountedRoots } = getMountState();
  if (mountedRoots.has(host)) return;
  mountedRoots.add(host);
  const instrument = host.dataset.instrumentFaq === 'xiao' ? 'xiao' : 'harmonica';
  createRoot(host).render(<InstrumentFaq instrument={instrument} />);
});
mountInstrumentTool();
bindCopyButtons();
mountGameHud();
mountGameBoard();
mountQuizzes();

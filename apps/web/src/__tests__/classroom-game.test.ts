import { describe, expect, it } from 'vitest';
import {
  BADGES, EMPTY_PROGRESS, QUIZ_BY_ID, QUIZ_SETS, applyQuizResult, computeBadges, getLevelInfo, getQuizXp, localDateString,
} from '../classroom/game';

const perfect = (quizId: string, date: string, progress = EMPTY_PROGRESS) => {
  const quiz = QUIZ_BY_ID.get(quizId)!;
  return applyQuizResult(progress, quizId, quiz.questions.length, date);
};

describe('简谱教室闯关游戏', () => {
  it('六个关卡题目结构完整、选项答案有效', () => {
    expect(QUIZ_SETS.map(quiz => quiz.id)).toEqual(['basics', 'symbols', 'rhythm', 'staff', 'harmonica', 'xiao']);
    for (const quiz of QUIZ_SETS) {
      expect(quiz.questions).toHaveLength(3);
      const ids = new Set<string>();
      for (const question of quiz.questions) {
        expect(question.options.length, question.id).toBe(4);
        expect(question.answer, question.id).toBeGreaterThanOrEqual(0);
        expect(question.answer, question.id).toBeLessThan(question.options.length);
        expect(question.explanation.trim(), question.id).not.toBe('');
        expect(ids.has(question.id), question.id).toBe(false);
        ids.add(question.id);
      }
    }
  });

  it('等级按经验值提升，经验边界正确', () => {
    expect(getLevelInfo(0)).toMatchObject({ level: 1, title: '简谱萌新', progress: 0 });
    expect(getLevelInfo(39).level).toBe(1);
    expect(getLevelInfo(40)).toMatchObject({ level: 2, title: '识谱小星' });
    expect(getLevelInfo(100).level).toBe(3);
    expect(getLevelInfo(180).level).toBe(4);
    expect(getLevelInfo(300)).toMatchObject({ level: 5, title: '教室达人', progress: 1 });
    expect(getLevelInfo(-10).level).toBe(1);
  });

  it('答对题目累计经验，满分额外奖励', () => {
    const quiz = QUIZ_BY_ID.get('basics')!;
    expect(getQuizXp(quiz, 0)).toBe(0);
    expect(getQuizXp(quiz, 1)).toBe(10);
    expect(getQuizXp(quiz, 2)).toBe(20);
    expect(getQuizXp(quiz, 3)).toBe(50);
    expect(getQuizXp(quiz, 99)).toBe(50);
    expect(getQuizXp(quiz, -2)).toBe(0);
  });

  it('首次满分通关获得经验与徽章，重复挑战不会刷经验', () => {
    const result = perfect('basics', '2026-12-23');
    expect(result.xpGained).toBe(50);
    expect(result.isPerfect).toBe(true);
    expect(result.progress.xp).toBe(50);
    expect(result.progress.streak).toBe(1);
    expect(result.newBadges).toEqual(expect.arrayContaining(['first-quest', 'perfect', 'level-2']));
    expect(result.progress.badges).toEqual(expect.arrayContaining(['first-quest', 'perfect', 'level-2']));

    const lower = applyQuizResult(result.progress, 'basics', 1, '2026-12-23');
    expect(lower.xpGained).toBe(0);
    expect(lower.progress.xp).toBe(50);
    expect(lower.progress.quests.basics).toMatchObject({ bestCorrect: 3, total: 3, bestXp: 50 });
    expect(lower.progress.streak).toBe(1);
  });

  it('连续闯关累计天数，中断后重新计算并解锁三日徽章', () => {
    let progress = perfect('basics', '2026-12-20').progress;
    progress = perfect('symbols', '2026-12-21', progress).progress;
    expect(progress.streak).toBe(2);
    const third = perfect('rhythm', '2026-12-22', progress);
    expect(third.progress.streak).toBe(3);
    expect(third.progress.badges).toContain('streak-3');
    expect(third.newBadges).toContain('streak-3');

    const sameDay = perfect('staff', '2026-12-22', third.progress);
    expect(sameDay.progress.streak).toBe(3);

    const gap = perfect('harmonica', '2026-12-25', third.progress);
    expect(gap.progress.streak).toBe(1);

    const earlier = applyQuizResult(third.progress, 'xiao', 3, '2026-12-21');
    expect(earlier.progress.streak).toBe(3);
  });

  it('完成全部六关解锁全能徽章，并计算对应徽章集合', () => {
    const dates = ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'];
    let progress = EMPTY_PROGRESS;
    QUIZ_SETS.forEach((quiz, index) => {
      const result = perfect(quiz.id, dates[index], progress);
      progress = result.progress;
      if (index === QUIZ_SETS.length - 1) expect(result.newBadges).toContain('all-quests');
    });
    expect(progress.xp).toBe(300);
    expect(getLevelInfo(progress.xp).level).toBe(5);
    expect(progress.badges).toEqual(BADGES.map(badge => badge.id));
    expect(computeBadges(progress)).toEqual(BADGES.map(badge => badge.id));
    expect(progress.badges).toContain('streak-3');
  });

  it('未知关卡不增加经验，日期格式为本机日期', () => {
    const result = applyQuizResult(EMPTY_PROGRESS, 'unknown', 3, '2026-12-23');
    expect(result.progress).toBe(EMPTY_PROGRESS);
    expect(result.xpGained).toBe(0);
    expect(localDateString(new Date(2026, 11, 23))).toBe('2026-12-23');
    expect(localDateString(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

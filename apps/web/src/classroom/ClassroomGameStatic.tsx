import React from 'react';
import { BADGES, QUIZ_BY_ID, QUIZ_SETS } from './game';

export const ClassroomHudMount: React.FC = () => (
  <div id="classroom-game-hud" className="classroom-hud-mount" data-game-hud>
    <a className="classroom-hud-link" href="/classroom/#classroom-game-board">🎮 学习闯关</a>
  </div>
);

export const ClassroomGameBoardMount: React.FC = () => (
  <div className="classroom-game-board-mount" id="classroom-game-board" data-game-board>
    <div className="classroom-game-board classroom-game-board--static">
      <div className="classroom-game-board-head">
        <span className="classroom-game-kicker">学习地图</span>
        <h2>闯关地图</h2>
        <p>完成六个小关卡，收集 XP 和徽章，把看谱、节奏、五线谱和乐器入门一次练起来。</p>
      </div>
      <div className="classroom-missions">
        {QUIZ_SETS.map((quiz, index) => (
          <a key={quiz.id} className="classroom-mission" href={`${quiz.pageHref}#quiz-${quiz.id}`}>
            <span className="classroom-mission-no">{index + 1}</span>
            <span className="classroom-mission-text">
              <strong>{quiz.title}</strong>
              <small>{quiz.description}</small>
            </span>
            <span className="classroom-mission-go">去挑战 →</span>
          </a>
        ))}
      </div>
      <div className="classroom-badges-preview" aria-label="可获得徽章">
        {BADGES.map(badge => (
          <span key={badge.id} className="classroom-badge classroom-badge--locked">
            <span aria-hidden="true">{badge.icon}</span> {badge.title}
          </span>
        ))}
      </div>
    </div>
  </div>
);

export const ClassroomQuizMount: React.FC<{ readonly quizId: string }> = ({ quizId }) => {
  const quiz = QUIZ_BY_ID.get(quizId);
  if (!quiz) return null;
  return (
    <div className="classroom-quiz-mount" id={`quiz-${quiz.id}`} data-quiz-mount={quiz.id}>
      <section className="classroom-quiz classroom-quiz-static">
        <div className="classroom-quiz-head">
          <span className="classroom-quiz-kicker">闯关小测 · {quiz.kicker}</span>
          <h2>{quiz.title}</h2>
          <p>{quiz.description}</p>
        </div>
        <ol className="classroom-quiz-static-list">
          {quiz.questions.map(question => <li key={question.id}>{question.prompt}</li>)}
        </ol>
        <p className="classroom-quiz-static-note">开启 JavaScript 后即可参与闯关、获得 XP 和徽章。</p>
      </section>
    </div>
  );
};

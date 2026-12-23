// ============================================================
// game.ts — 教室闯关、经验值与徽章（纯函数，本地存储由客户端负责）
// ============================================================

export interface QuizQuestion {
  readonly id: string;
  readonly prompt: string;
  readonly options: readonly string[];
  readonly answer: number;
  readonly explanation: string;
}

export interface QuizSet {
  readonly id: string;
  readonly kicker: string;
  readonly title: string;
  readonly description: string;
  readonly pageHref: string;
  readonly questions: readonly QuizQuestion[];
}

export const QUIZ_SETS: readonly QuizSet[] = [
  {
    id: 'basics',
    kicker: '入门关',
    title: '认识简谱数字',
    description: '答对 3 题，拿到第一枚闯关徽章。',
    pageHref: '/classroom/basics/',
    questions: [
      {
        id: 'basics-1',
        prompt: '简谱 1 2 3 4 5 6 7 中，数字 5 唱作什么？',
        options: ['fa', 'sol', 'mi', 'la'],
        answer: 1,
        explanation: '1–7 依次唱 do、re、mi、fa、sol、la、si，所以 5 唱 sol。',
      },
      {
        id: 'basics-2',
        prompt: "数字后面的 ' 表示什么？",
        options: ['比原音高一个八度', '比原音低一个八度', '附点，延长一半', '休止一拍'],
        answer: 0,
        explanation: "1' 是比中音 1 高一个八度；低八度写 1,。",
      },
      {
        id: 'basics-3',
        prompt: '4/4 拍中，5 - 一共唱几拍？',
        options: ['1 拍', '2 拍', '3 拍', '4 拍'],
        answer: 1,
        explanation: '数字本身 1 拍，后面一条 - 再延长 1 拍，共 2 拍。',
      },
    ],
  },
  {
    id: 'symbols',
    kicker: '符号关',
    title: '看懂常见简谱记号',
    description: '分清减时线、升降号和连线的写法。',
    pageHref: '/classroom/symbols/',
    questions: [
      {
        id: 'symbols-1',
        prompt: '数字后面的 / 表示什么？',
        options: ['延长一拍', '时值减半（减时线）', '高八度', '附点'],
        answer: 1,
        explanation: '1/ 是八分音符，时值减半；4/4 拍中占半拍。',
      },
      {
        id: 'symbols-2',
        prompt: '#4 表示什么？',
        options: ['低八度的 4', '高八度的 4', '升半音的 4', '降半音的 4'],
        answer: 2,
        explanation: '# 写在数字前表示升半音，b 写在数字前表示降半音。',
      },
      {
        id: 'symbols-3',
        prompt: '(5 3) 这对括号表示什么？',
        options: ['前奏或尾奏', '圆滑线', '反复记号', '歌词占位'],
        answer: 1,
        explanation: '圆滑线用圆括号；前奏 / 尾奏用方括号 [5 3]。',
      },
    ],
  },
  {
    id: 'rhythm',
    kicker: '节奏关',
    title: '算清每一拍',
    description: '时值、附点和休止，你能一眼看出来吗？',
    pageHref: '/classroom/rhythm/',
    questions: [
      {
        id: 'rhythm-1',
        prompt: '4/4 拍中，1/ 占几拍？',
        options: ['1 拍', '半拍', '1 拍半', '四分之一拍'],
        answer: 1,
        explanation: '一条减时线让时值减半，1/ 占半拍。',
      },
      {
        id: 'rhythm-2',
        prompt: '4/4 拍中，1. 占几拍？',
        options: ['半拍', '1 拍', '1 拍半', '2 拍'],
        answer: 2,
        explanation: '附点让原时值增加一半，四分音符 1 拍 + 半拍 = 1 拍半。',
      },
      {
        id: 'rhythm-3',
        prompt: '简谱里的 0 表示什么？',
        options: ['休止，不发声', '延长一拍', '低八度', '高八度'],
        answer: 0,
        explanation: '0 是休止符，表示该拍不发声；需要停多久就写几个 0 或配合时值。',
      },
    ],
  },
  {
    id: 'staff',
    kicker: '对照关',
    title: '五线谱与简谱对照',
    description: '把数字、唱名和五线谱上的位置对上号。',
    pageHref: '/classroom/staff/',
    questions: [
      {
        id: 'staff-1',
        prompt: '1=C 时，简谱 5 对应哪个音名？',
        options: ['F', 'G', 'A', 'C'],
        answer: 1,
        explanation: '1=C 时，1 2 3 4 5 6 7 对应 C D E F G A B，5 对应 G。',
      },
      {
        id: 'staff-2',
        prompt: "简谱 1' 与 1 的关系是？",
        options: ['高一个八度', '低一个八度', '同一个音', '高一个半音'],
        answer: 0,
        explanation: "数字后面的 ' 表示高八度，1' 比 1 高一个八度。",
      },
      {
        id: 'staff-3',
        prompt: 'C 大调的 1 在固定高音谱表上位于哪里？',
        options: ['第一线', '下加一线', '第二线', '第三间'],
        answer: 1,
        explanation: '中央 C（C4）在高音谱表的下加一线。',
      },
    ],
  },
  {
    id: 'harmonica',
    kicker: '口琴关',
    title: '12 孔口琴初体验',
    description: '吹吸、推键和孔位，先记住这三件事。',
    pageHref: '/classroom/harmonica/',
    questions: [
      {
        id: 'harmonica-1',
        prompt: '12 孔半音阶口琴，第 5 孔不按推键吹气对应哪个音？',
        options: ["2'（D5）", "1'（C5）", "3'（E5）", "#2'（D♯5）"],
        answer: 1,
        explanation: "在 C 调音位中，第 5 孔吹气是 1'（C5）；吸气是 2'（D5），按推键吸气是 #2'。",
      },
      {
        id: 'harmonica-2',
        prompt: '按下推键会让音高发生什么变化？',
        options: ['降低八度', '升高半音', '降低半音', '升高八度'],
        answer: 1,
        explanation: '推键让音升高半音，例如 C 变成 C♯。',
      },
      {
        id: 'harmonica-3',
        prompt: '当前口琴教室支持哪类口琴？',
        options: ['10 孔布鲁斯口琴', '12 孔半音阶口琴', '24 孔复音口琴', '以上都支持'],
        answer: 1,
        explanation: '当前只支持 12 孔半音阶口琴（C 调），10 孔、24 孔和其他类型暂未收录。',
      },
    ],
  },
  {
    id: 'xiao',
    kicker: '洞箫关',
    title: '八孔洞箫入门',
    description: '筒音、背孔和调性，你能分清吗？',
    pageHref: '/classroom/xiao/',
    questions: [
      {
        id: 'xiao-1',
        prompt: '八孔 G 调洞箫全按时（筒音作 5），筒音对应哪个简谱音？',
        options: ['中音 1', '低音 5', '低音 1', '高音 5'],
        answer: 1,
        explanation: '筒音作 5，1=G 时全按筒音是低音 5（D4）。',
      },
      {
        id: 'xiao-2',
        prompt: '洞箫的背面拇指孔是第几孔？',
        options: ['第 1 孔', '第 7 孔', '第 8 孔', '第 6 孔'],
        answer: 2,
        explanation: '八孔洞箫有七个正面音孔和一个背面拇指孔，背孔是第 8 孔。',
      },
      {
        id: 'xiao-3',
        prompt: '1=G 时，中音 1 对应哪个音名？',
        options: ['C4', 'D4', 'G4', 'G5'],
        answer: 2,
        explanation: '1=G 时中音 1 对应 G4；筒音低音 5 是 D4。',
      },
    ],
  },
];

export const QUIZ_BY_ID: ReadonlyMap<string, QuizSet> = new Map(QUIZ_SETS.map(quiz => [quiz.id, quiz]));

export const QUIZ_ORDER: readonly string[] = QUIZ_SETS.map(quiz => quiz.id);

export interface Badge {
  readonly id: string;
  readonly icon: string;
  readonly title: string;
  readonly description: string;
}

export const BADGES: readonly Badge[] = [
  { id: 'first-quest', icon: '🌱', title: '初出茅庐', description: '完成第一次闯关' },
  { id: 'perfect', icon: '⭐', title: '满分小星', description: '任意一关全部答对' },
  { id: 'streak-3', icon: '🔥', title: '三日不断', description: '连续 3 天完成闯关' },
  { id: 'level-2', icon: '🎵', title: '升到 2 级', description: '累计经验达到 40 XP' },
  { id: 'all-quests', icon: '🏆', title: '全能乐手', description: '完成全部 6 个关卡' },
];

export interface LevelInfo {
  readonly level: number;
  readonly title: string;
  readonly xp: number;
  readonly levelStartXp: number;
  readonly nextLevelXp: number | null;
  readonly progress: number;
}

const LEVELS = [
  { level: 1, minXp: 0, title: '简谱萌新' },
  { level: 2, minXp: 40, title: '识谱小星' },
  { level: 3, minXp: 100, title: '节奏拍档' },
  { level: 4, minXp: 180, title: '跟谱能手' },
  { level: 5, minXp: 300, title: '教室达人' },
] as const;

export interface QuestRecord {
  readonly bestCorrect: number;
  readonly total: number;
  readonly bestXp: number;
}

export interface GameProgress {
  readonly xp: number;
  readonly quests: Readonly<Record<string, QuestRecord>>;
  readonly streak: number;
  readonly lastPracticeDate: string | null;
  readonly badges: readonly string[];
}

export const EMPTY_PROGRESS: GameProgress = {
  xp: 0,
  quests: {},
  streak: 0,
  lastPracticeDate: null,
  badges: [],
};

export const MAX_QUIZ_XP = (quiz: QuizSet): number => quiz.questions.length * 10 + 20;

export function getLevelInfo(xp: number): LevelInfo {
  const safeXp = Math.max(0, Math.floor(xp));
  let current: (typeof LEVELS)[number] = LEVELS[0];
  for (const level of LEVELS) if (safeXp >= level.minXp) current = level;
  const index = LEVELS.findIndex(level => level.level === current.level);
  const next = LEVELS[index + 1] ?? null;
  const span = next ? next.minXp - current.minXp : 1;
  const progress = next ? Math.min(1, Math.max(0, (safeXp - current.minXp) / span)) : 1;
  return {
    level: current.level,
    title: current.title,
    xp: safeXp,
    levelStartXp: current.minXp,
    nextLevelXp: next?.minXp ?? null,
    progress,
  };
}

export function getQuizXp(quiz: QuizSet, correct: number): number {
  const safeCorrect = Math.max(0, Math.min(quiz.questions.length, Math.floor(correct)));
  return safeCorrect * 10 + (safeCorrect === quiz.questions.length && quiz.questions.length > 0 ? 20 : 0);
}

export function localDateString(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function dayNumber(date: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

function updateStreak(previous: GameProgress, date: string): Pick<GameProgress, 'streak' | 'lastPracticeDate'> {
  const today = dayNumber(date);
  const last = previous.lastPracticeDate ? dayNumber(previous.lastPracticeDate) : null;
  if (today === null) return { streak: previous.streak, lastPracticeDate: previous.lastPracticeDate };
  if (last === null) return { streak: 1, lastPracticeDate: date };
  if (today === last) return { streak: Math.max(1, previous.streak), lastPracticeDate: previous.lastPracticeDate };
  if (today === last + 1) return { streak: Math.max(1, previous.streak) + 1, lastPracticeDate: date };
  if (today > last) return { streak: 1, lastPracticeDate: date };
  return { streak: previous.streak, lastPracticeDate: previous.lastPracticeDate };
}

export function computeBadges(progress: GameProgress): readonly string[] {
  const quests = Object.values(progress.quests);
  return BADGES.filter(badge => {
    if (badge.id === 'first-quest') return quests.length >= 1;
    if (badge.id === 'perfect') return quests.some(quest => quest.total > 0 && quest.bestCorrect === quest.total);
    if (badge.id === 'streak-3') return progress.streak >= 3;
    if (badge.id === 'level-2') return getLevelInfo(progress.xp).level >= 2;
    if (badge.id === 'all-quests') return QUIZ_SETS.every(quiz => Boolean(progress.quests[quiz.id]));
    return false;
  }).map(badge => badge.id);
}

export interface QuizCompletion {
  readonly progress: GameProgress;
  readonly xpGained: number;
  readonly newBadges: readonly string[];
  readonly bestCorrect: number;
  readonly isPerfect: boolean;
}

export function applyQuizResult(progress: GameProgress, quizId: string, correct: number, date: string): QuizCompletion {
  const quiz = QUIZ_BY_ID.get(quizId);
  if (!quiz) return { progress, xpGained: 0, newBadges: [], bestCorrect: 0, isPerfect: false };
  const total = quiz.questions.length;
  const safeCorrect = Math.max(0, Math.min(total, Math.floor(correct)));
  const xp = getQuizXp(quiz, safeCorrect);
  const previous = progress.quests[quizId];
  const bestCorrect = Math.max(previous?.bestCorrect ?? 0, safeCorrect);
  const bestXp = Math.max(previous?.bestXp ?? 0, xp);
  const xpGained = Math.max(0, bestXp - (previous?.bestXp ?? 0));
  const streak = updateStreak(progress, date);
  const nextProgress: GameProgress = {
    xp: progress.xp + xpGained,
    quests: { ...progress.quests, [quizId]: { bestCorrect, total, bestXp } },
    streak: streak.streak,
    lastPracticeDate: streak.lastPracticeDate,
    badges: progress.badges,
  };
  const badges = computeBadges(nextProgress);
  const newBadges = badges.filter(id => !progress.badges.includes(id));
  return {
    progress: { ...nextProgress, badges },
    xpGained,
    newBadges,
    bestCorrect,
    isPerfect: safeCorrect === total,
  };
}

export function totalQuestCount(): number {
  return QUIZ_SETS.length;
}

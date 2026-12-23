import { HARMONICA_EXAMPLE } from '../utils/harmonicaFingering';
import { XIAO_EXAMPLE } from '../utils/xiaoFingering';

export interface ClassroomDemo {
  readonly id: string;
  readonly title: string;
  readonly source: string;
}

const SCALE_SOURCE = `---
标题：音阶
调号：C
拍号：4/4
速度：90
---
Q 1 2 3 4 | 5 6 7 1' ||`;

const OCTAVE_SOURCE = `---
标题：高低八度
调号：C
拍号：4/4
速度：84
---
Q 1, 2, 3, 4, | 5, 6, 7, 1 | 2 3 4 5 | 6 7 1' 2' ||`;

const RHYTHM_SOURCE = `---
标题：常见时值
调号：C
拍号：4/4
速度：80
---
Q 1 2 3 4 | 5/6/ 7 1' 2 | 1. 2/ 3/ 4/ 5 | 0 0 1 - ||`;

const DOTTED_SOURCE = `---
标题：附点节奏
调号：C
拍号：4/4
速度：76
---
Q 1. 2/ 3 4 | 5. 6/ 7 1' ||`;

const SLUR_SOURCE = `---
标题：圆滑线
调号：C
拍号：4/4
速度：72
---
Q 5 (3/5/) 1' - | 6 1' 5 - | 5 (1/2/) 3 2/1/ | 2 - - - ||`;

const REPEAT_SOURCE = `---
标题：反复记号
调号：C
拍号：4/4
速度：84
---
Q ||: 1 2 3 4 | 5 6 7 1' :|| 1' - - - ||`;

const METER_SOURCE = `---
标题：变拍练习
调号：C
拍号：4/4
速度：90
---
Q 1 2 3 4 | 5 4 3 2 |
@3/4@ 1 3 5 | 5 4 3 |
@4/4@ 2 3 4 5 | 1 - - - ||`;

const STAFF_SOURCE = `---
标题：五线谱与简谱对照
调号：C
拍号：4/4
速度：80
---
Q 1 2 3 4 | 5 6 7 1' | 1' 7 6 5 | 4 3 2 1 ||`;

const LYRIC_SOURCE = `---
标题：写歌词
速度：80
---
Q 1 2 3 4 |
C 我 的 歌 声`;

export const CLASSROOM_DEMOS: Readonly<Record<string, ClassroomDemo>> = {
  twinkle: {
    id: 'twinkle',
    title: '小星星（片段）',
    source: `---
标题：小星星
速度：80
---
Q 1 1 5 5 | 6 6 5 - |
C 一 闪 一 闪 亮 晶 晶
Q 4 4 3 3 | 2 2 1 - |
C 满 天 都 是 小 星 星`,
  },
  scale: { id: 'scale', title: '自然音阶', source: SCALE_SOURCE },
  octave: { id: 'octave', title: '高低八度', source: OCTAVE_SOURCE },
  rhythm: { id: 'rhythm', title: '常见时值', source: RHYTHM_SOURCE },
  dotted: { id: 'dotted', title: '附点节奏', source: DOTTED_SOURCE },
  slur: { id: 'slur', title: '圆滑线', source: SLUR_SOURCE },
  repeat: { id: 'repeat', title: '反复记号', source: REPEAT_SOURCE },
  meter: { id: 'meter', title: '变拍号', source: METER_SOURCE },
  staff: { id: 'staff', title: '五线谱与简谱对照', source: STAFF_SOURCE },
  lyric: { id: 'lyric', title: '写歌词', source: LYRIC_SOURCE },
  harmonica: { id: 'harmonica', title: '认识第 5 孔', source: HARMONICA_EXAMPLE },
  xiao: { id: 'xiao', title: '洞箫基础练习', source: XIAO_EXAMPLE },
};

export const CLASSROOM_DEMO_LIST = Object.values(CLASSROOM_DEMOS);

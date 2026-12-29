/* ============================================================
 * 公共曲谱收录清单与页面模型
 *
 * 只有通过来源核对的内置曲谱才会进入公开静态页面。slug 是稳定网址的一部分，
 * 曲名或曲谱内容调整时不要改写已经公开的 slug；新增曲目先补核对结果。
 * ============================================================ */
import { parse, type Score } from '@hh-jianpu/core';
import { SCORE_CATEGORIES, type ScoreTemplate } from '../services/scoreLibrary';
import { libraryScorePath } from '../services/scoreRoutes';

export type ScoreDifficulty = '入门' | '初级' | '进阶';
export type ScoreRights = 'public-domain' | 'original';

export interface ScoreCatalogCredit {
  readonly composer?: string;
  readonly lyricist?: string;
  readonly source?: string;
  readonly rights: ScoreRights;
  /** 来源、授权或公版核对结论，展示在详情页“来源核对”。 */
  readonly verification: string;
}

export interface ScoreCatalogEntry {
  /** `<categoryId>/<scoreId>`，用于定位 @hh-jianpu/score-library 中的原谱。 */
  readonly scoreKey: string;
  readonly categoryId: string;
  readonly scoreId: string;
  /** 稳定的单曲网址短名：/scores/{slug}/。 */
  readonly slug: string;
  readonly summary: string;
  readonly keywords: readonly string[];
  readonly difficulty: ScoreDifficulty;
  readonly difficultyReason: string;
  readonly instruments: readonly string[];
  readonly practiceTips: readonly string[];
  readonly topics: readonly string[];
  readonly credit: ScoreCatalogCredit;
}

export interface ScoreTopicDefinition {
  readonly slug: string;
  readonly name: string;
  readonly description: string;
}

export interface ScoreCategoryDefinition {
  readonly slug: string;
  readonly description: string;
}

export const SCORE_CATEGORY_INFO: Readonly<Record<string, ScoreCategoryDefinition>> = {
  examples: {
    slug: 'examples',
    description: '公共曲库中的示例曲谱：公版儿歌、入门旋律和简谱写法示例。每首都可以直接读谱、查看数字文本并进入编辑器播放或编辑。',
  },
  bamboo: {
    slug: 'bamboo',
    description: '竹笛入门练习曲。当前尚未收录通过来源核对的竹笛练习，后续会在这里补充。',
  },
};

export const SCORE_TOPICS: readonly ScoreTopicDefinition[] = [
  {
    slug: 'children',
    name: '儿歌启蒙',
    description: '适合入门的儿歌与童谣简谱：旋律短、音域窄、节奏清楚，适合口琴、竹笛、竖笛和钢琴启蒙。',
  },
  {
    slug: 'harmonica',
    name: '口琴入门',
    description: '口琴入门练习曲：以 C 调、F 调简单旋律为主，练习吹吸转换、长音和稳定的节拍。',
  },
  {
    slug: 'bamboo-flute',
    name: '竹笛入门',
    description: '竹笛入门练习曲：结合长音、换气、圆滑线和简单儿歌，先慢速吹准音高与节奏。',
  },
  {
    slug: 'syntax',
    name: '写法示例',
    description: '圆滑线、倚音、波音、变拍号、双声部与八度等简谱写法示例，配合谱面和数字文本对照阅读。',
  },
];

/** 已核对的收录清单；未核实的版权曲目和来源不明的练习暂不进入公开页面。 */
export const SCORE_CATALOG: readonly ScoreCatalogEntry[] = [
  {
    scoreKey: 'examples/l_mxpsrp0ssfs7',
    categoryId: 'examples',
    scoreId: 'l_mxpsrp0ssfs7',
    slug: 'duet-demo',
    summary: '上下双声部简谱示例：上方旋律与下方伴奏同时进行，演示声部标记、休止与圆滑线的配合。',
    keywords: ['上下双声部简谱', '双声部简谱', '简谱声部', '简谱示例'],
    difficulty: '初级',
    difficultyReason: '需要同时保持两个声部的拍数，并区分上声部旋律和下声部休止。',
    instruments: ['钢琴', '键盘'],
    practiceTips: [
      '第 1–2 小节上声部是成对八分音符，下声部先休止两拍再进入，数拍时不要把两个声部加在一起。',
      '第 3 小节下声部是长音 1 与休止，上声部唱 3 5 7 -，先分别读熟再合奏。',
      '第 4 小节上声部 (1\' - 7 5) 是圆滑线，下声部 1, - - - 保持四拍。',
    ],
    topics: ['syntax'],
    credit: {
      rights: 'original',
      source: '哈哈简谱示例',
      verification: '应用原创双声部示例，随站点内容发布；不含外部词曲或改编谱。核对日期：2026-12-23。',
    },
  },
  {
    scoreKey: 'examples/l_mxpsrp0s4c7f',
    categoryId: 'examples',
    scoreId: 'l_mxpsrp0s4c7f',
    slug: 'twinkle',
    summary: '小星星简谱（C 调 4/4 拍）：法国民歌旋律配 Jane Taylor 歌词，适合第一次练习看谱、数拍和长音。',
    keywords: ['小星星简谱', '小星星', '儿歌简谱', 'Twinkle Twinkle Little Star', 'C 调简谱'],
    difficulty: '入门',
    difficultyReason: '只使用中音区 1–6，以四分音符为主，每句结尾用延长线保持两拍。',
    instruments: ['口琴', '竹笛', '竖笛', '钢琴'],
    practiceTips: [
      '第 1–4 小节一句，注意第 2 小节“6 6 5 -”的 5 要唱满两拍。',
      '第 5–8 小节把“5 5 4 4 | 3 3 2 -”与第一句的节奏对齐，保持每个字落在同一拍位。',
      '第 9–12 小节重复第一句，结尾“2 2 1 -”的 1 保持两拍再收声。',
    ],
    topics: ['children', 'harmonica', 'bamboo-flute'],
    credit: {
      composer: '法国民歌',
      lyricist: 'Jane Taylor',
      source: '法国歌曲（公版）',
      rights: 'public-domain',
      verification: '旋律来自法国民歌《Ah! vous dirai-je, maman》，Jane Taylor 填词（1806），已进入公版；原谱作曲署名已按曲库资料校正为“法国民歌”。核对日期：2026-12-23。',
    },
  },
  {
    scoreKey: 'examples/l_mxpsrp0s58bg',
    categoryId: 'examples',
    scoreId: 'l_mxpsrp0s58bg',
    slug: 'happy-birthday',
    summary: '生日快乐简谱（F 调 3/4 拍）：带低音区与八分音符起拍，练习三拍子和小节内的休止。',
    keywords: ['生日快乐简谱', '生日快乐歌', '生日歌简谱', 'F 调简谱', '3/4 拍简谱'],
    difficulty: '入门',
    difficultyReason: '三拍子与低音区交替出现，包含两处八分音符起拍，适合在熟悉旋律后练习数拍。',
    instruments: ['口琴', '竖笛', '钢琴'],
    practiceTips: [
      '第 1 小节先休止两拍，再唱两个八分音符“5,/5,/”，不要把前面的休止省掉。',
      '第 2 小节“6, 5, 1”从低音区回到中音 1，注意 1 没有低音点。',
      '第 4、5 小节两次出现“5,/5,/”，保持两个八分音符合起来一拍。',
      '第 7 小节“(7, 6,) 4/4/”前半是圆滑线，后半两个八分音符占一拍。',
    ],
    topics: ['children', 'harmonica'],
    credit: {
      composer: 'Mildred J. Hill、Patty Hill',
      lyricist: 'Mildred J. Hill、Patty Hill',
      source: '公版儿歌',
      rights: 'public-domain',
      verification: '《Happy Birthday to You》旋律与歌词由 Hill 姐妹创作，美国法院 2016 年确认其进入公版。核对日期：2026-12-23。',
    },
  },
  {
    scoreKey: 'examples/l_mxpsrp0t5e5c',
    categoryId: 'examples',
    scoreId: 'l_mxpsrp0t5e5c',
    slug: 'ode-to-joy',
    summary: '欢乐颂简谱（C 调 4/4 拍）：贝多芬《第九交响曲》主题旋律，适合练习相邻音级与句尾长音。',
    keywords: ['欢乐颂简谱', '欢乐颂', '贝多芬简谱', 'C 调简谱', '儿歌简谱'],
    difficulty: '入门',
    difficultyReason: '旋律主要在中音区 1–5 级进，节奏以四分音符和两拍长音为主。',
    instruments: ['口琴', '竹笛', '竖笛', '钢琴'],
    practiceTips: [
      '第 1–2 小节“3 3 4 5 | 5 4 3 2”先慢速唱准相邻音级，再逐步提速。',
      '第 3 小节“1 1 2 3”的 1 连续出现两次，保持两次独立起音。',
      '第 4 小节“3 2 2 -”和第 8 小节“2 1 1 -”都是句尾两拍长音，收尾不要抢拍。',
    ],
    topics: ['children', 'harmonica', 'bamboo-flute'],
    credit: {
      composer: 'Ludwig van Beethoven（贝多芬）',
      lyricist: 'Friedrich Schiller（席勒）',
      source: '《第九交响曲》主题，《欢乐颂》',
      rights: 'public-domain',
      verification: '旋律取自 Beethoven《第九交响曲》第四乐章主题（1824），歌词取自 Schiller《An die Freude》（1785），均已进入公版。核对日期：2026-12-23。',
    },
  },
  {
    scoreKey: 'examples/l_mxpsrp0ttoie',
    categoryId: 'examples',
    scoreId: 'l_mxpsrp0ttoie',
    slug: 'slur-demo',
    summary: '圆滑线/同音连线示例简谱：在八分音符、附点节奏和长音上标注圆滑线，并演示同音连线的整组同音与单音延续写法。',
    keywords: ['圆滑线简谱', '同音连线示例', '连音线示例', '简谱圆滑线', '简谱记号示例'],
    difficulty: '初级',
    difficultyReason: '包含八分音符、附点节奏与圆滑线组合，并用到整组同音和单音延续的同音连线，需要分清圆滑线、同音连线与延长线。',
    instruments: ['竹笛', '口琴'],
    practiceTips: [
      '第 1 小节 (3/5/) 是圆滑线，两个八分音符合起来一拍，连线内不要断开。',
      '第 2 小节 (1\' 1\') 是整组同音的同音连线，两个四分音符合成两拍且只起音一次；第 6 小节 1\' (1\') 是单个括号音延续前音。',
      '第 5 小节 (1\'. 7/) 是附点四分音符接八分音符，共两拍，前长后短；第 7 小节仍是圆滑线连接不同音高。',
    ],
    topics: ['syntax', 'bamboo-flute'],
    credit: {
      rights: 'original',
      source: '哈哈简谱示例',
      verification: '应用原创圆滑线与同音连线写法示例，随站点内容发布；不含外部词曲或改编谱。核对日期：2026-12-29。',
    },
  },
  {
    scoreKey: 'examples/l_mxpsrp0t0swy',
    categoryId: 'examples',
    scoreId: 'l_mxpsrp0t0swy',
    slug: 'octave-demo',
    summary: '八度示例简谱：从低两个八度到高两个八度，集中认识数字上下的八度点写法。',
    keywords: ['八度简谱', '高低音点', '简谱八度示例', '低音简谱'],
    difficulty: '入门',
    difficultyReason: '没有复杂节奏，重点是读准数字上下的八度点数量。',
    instruments: ['钢琴', '口琴'],
    practiceTips: [
      '第 1 小节 5,, 6,, 有两个低音点，1, 2, 只有一个低音点，不要读成同一音区。',
      '第 2 小节休止符 0 后的 5 6 回到中音区。',
      '第 4 小节 5\' 6\' 1\'\' 2\'\' 有高一个和高两个八度的区别，先逐个指出音区再唱。',
    ],
    topics: ['syntax'],
    credit: {
      rights: 'original',
      source: '哈哈简谱示例',
      verification: '应用原创八度写法示例，随站点内容发布；不含外部词曲或改编谱。核对日期：2026-12-23。',
    },
  },
  {
    scoreKey: 'examples/l_mxpsrp0tx50l',
    categoryId: 'examples',
    scoreId: 'l_mxpsrp0tx50l',
    slug: 'breath-demo',
    summary: '换气记号示例简谱：在长音、休止和跨行位置标出换气记号 v，练习管乐与声乐的气口。',
    keywords: ['换气记号简谱', '简谱换气', 'v 记号', '竹笛换气'],
    difficulty: '初级',
    difficultyReason: '需要在不增加拍数的前提下识别换气位置，并保持前后小节时值完整。',
    instruments: ['竹笛', '口琴'],
    practiceTips: [
      '第 2 小节的 v 在 6 与 0/6/ 之间，只表示换气，不额外占拍。',
      '第 3 小节开头的 \'1 \'2 都是高音区，换气后继续 \'3 \'4。',
      '第 5 小节“1 - v 7, -”长音后换气，7, 成为低音区的两拍长音。',
    ],
    topics: ['syntax', 'bamboo-flute'],
    credit: {
      rights: 'original',
      source: '哈哈简谱示例',
      verification: '应用原创换气写法示例，随站点内容发布；不含外部词曲或改编谱。核对日期：2026-12-23。',
    },
  },
  {
    scoreKey: 'examples/l_mxpsrp0tqtc4',
    categoryId: 'examples',
    scoreId: 'l_mxpsrp0tqtc4',
    slug: 'grace-note-demo',
    summary: '倚音示例简谱：展示短倚音与长倚音、高音区与低音区倚音的写法，主音时值保持不变。',
    keywords: ['倚音简谱', '装饰音简谱', '短倚音', '长倚音'],
    difficulty: '初级',
    difficultyReason: '倚音不占独立拍数，需要先确认主音时值，再轻轻带出前面的小音符。',
    instruments: ['竹笛', '口琴', '钢琴'],
    practiceTips: [
      '第 1 小节 ^4// 是短倚音，主音 5 - - - 仍占四拍。',
      '第 2 小节 ^6/ 是长倚音，接主音 5 - - - 时不要拖慢小节。',
      '第 3 小节 ^\'1// 带高音点，先确认倚音与主音 7 的音区关系。',
      '第 4 小节有两个倚音，分别对应主音 4 和 3，逐一核对位置。',
    ],
    topics: ['syntax'],
    credit: {
      rights: 'original',
      source: '哈哈简谱示例',
      verification: '应用原创倚音写法示例，随站点内容发布；不含外部词曲或改编谱。核对日期：2026-12-23。',
    },
  },
  {
    scoreKey: 'examples/l_mxpsrp0t352i',
    categoryId: 'examples',
    scoreId: 'l_mxpsrp0t352i',
    slug: 'trill-demo',
    summary: '波音示例简谱：单波音、复波音、低音区波音和高音区波音各占一小节，便于逐种辨认。',
    keywords: ['波音简谱', '装饰音简谱', '单波音', '复波音'],
    difficulty: '初级',
    difficultyReason: '波音是主音附近的快速装饰，需在主音时值内完成，不额外增加拍数。',
    instruments: ['竹笛', '口琴'],
    practiceTips: [
      '第 1 小节 ~5 是单波音，主音 5 仍保持四拍。',
      '第 2 小节 ~~5 是复波音，装饰次数比单波音更多。',
      '第 3 小节 ~5, 在低音区，先唱准低音 5 再做装饰。',
      '第 4 小节 ~\'1 与 ~6 连续出现，注意前者带高音点、后者在中音区。',
    ],
    topics: ['syntax'],
    credit: {
      rights: 'original',
      source: '哈哈简谱示例',
      verification: '应用原创波音写法示例，随站点内容发布；不含外部词曲或改编谱。核对日期：2026-12-23。',
    },
  },
  {
    scoreKey: 'examples/l_mxpsrp0tzit2',
    categoryId: 'examples',
    scoreId: 'l_mxpsrp0tzit2',
    slug: 'time-signature-demo',
    summary: '变拍号示例简谱：4/4 拍中途转为 3/4 拍再回到 4/4 拍，查看行内 @拍号@ 标记与每小节拍数。',
    keywords: ['变拍号简谱', '拍号示例', '3/4 拍', '4/4 拍'],
    difficulty: '入门',
    difficultyReason: '音符以四分音符为主，重点是跟着小节线数清每小节拍数。',
    instruments: ['钢琴', '口琴', '竹笛'],
    practiceTips: [
      '第 1–2 小节是 4/4 拍，每小节四拍。',
      '第 3 小节前出现 @3/4@，第 3–4 小节每小节三拍，不要把第三拍数成四拍。',
      '第 5 小节前出现 @4/4@，第 5–6 小节回到每小节四拍，结尾 1 - - - 保持四拍。',
    ],
    topics: ['syntax'],
    credit: {
      rights: 'original',
      source: '哈哈简谱示例',
      verification: '应用原创变拍号写法示例，随站点内容发布；不含外部词曲或改编谱。核对日期：2026-12-23。',
    },
  },
  {
    scoreKey: 'examples/l_nrsry0000002',
    categoryId: 'examples',
    scoreId: 'l_nrsry0000002',
    slug: 'two-tigers',
    summary: '两只老虎简谱（C 调 4/4 拍）：法国民歌《Frère Jacques》配传统中文词，练习重复乐句、八分音符和低音区。',
    keywords: ['两只老虎简谱', '两只老虎歌谱', '儿歌简谱', 'Frère Jacques', 'C 调简谱'],
    difficulty: '入门',
    difficultyReason: '乐句重复度高，主要使用四分音符和成对八分音符，最后两小节包含低音 5,。',
    instruments: ['口琴', '竹笛', '竖笛', '钢琴'],
    practiceTips: [
      '第 1–2 小节“1 2 3 1”完全相同，先读熟再唱，注意每个音一拍。',
      '第 3–4 小节“3 4 5 -”的 5 要唱满两拍，和第 1–2 小节形成长短对比。',
      '第 5–6 小节“5/6/ 5/4/ 3 1”每两个八分音符合成一拍，唱完再接后面的 3 1。',
      '第 7–8 小节“1 5, 1 -”的 5 带低音点，随后回到中音 1 并保持两拍。',
    ],
    topics: ['children', 'harmonica', 'bamboo-flute'],
    credit: {
      composer: '法国民歌《Frère Jacques》',
      lyricist: '传统中文词',
      source: '公版儿歌',
      rights: 'public-domain',
      verification: '旋律来自法国民歌《Frère Jacques》，传统中文词广为流传，曲谱与歌词均已进入公版。核对日期：2026-12-23。',
    },
  },
  {
    scoreKey: 'examples/l_nrsry0000005',
    categoryId: 'examples',
    scoreId: 'l_nrsry0000005',
    slug: 'jasmine',
    summary: '茉莉花简谱（C 调 4/4 拍）：江苏民歌旋律，包含高音 1\' 与附点式句尾长音，适合练习乐句连贯。',
    keywords: ['茉莉花简谱', '茉莉花', '江苏民歌简谱', '民歌简谱', 'C 调简谱'],
    difficulty: '入门',
    difficultyReason: '音域从中音 2 到高音 1，后两小节回到低处，旋律以四分音符为主。',
    instruments: ['口琴', '竹笛', '竖笛'],
    practiceTips: [
      '第 1–2 小节“3 3 5 6 | 1\' 1\' 6 5”要注意两个高音 1\' 之后回到中音 6 5。',
      '第 3–4 小节“5 6 5 3 | 5 3 2 -”的 2 保持两拍，句尾不要提前收声。',
      '第 5–8 小节重复前四小节，慢速时把每个乐句的换气点放在小节线后。',
    ],
    topics: ['children', 'harmonica', 'bamboo-flute'],
    credit: {
      composer: '江苏民歌（传统）',
      source: '江苏民歌（公版）',
      rights: 'public-domain',
      verification: '《茉莉花》为传统江苏民歌，谱面采自公共领域民歌整理；未标注现代改编者。核对日期：2026-12-23。',
    },
  },
  {
    scoreKey: 'examples/l_nrsry0000006',
    categoryId: 'examples',
    scoreId: 'l_nrsry0000006',
    slug: 'mary-lamb',
    summary: '玛丽有只小羊羔简谱（C 调 4/4 拍）：Lowell Mason 旋律配 Sarah Josepha Hale 词，练习同音重复与句尾长音。',
    keywords: ['玛丽有只小羊羔简谱', '玛丽有只小羊羔', 'Mary Had a Little Lamb', '儿歌简谱'],
    difficulty: '入门',
    difficultyReason: '主要在中音区 1–5，重复音多，适合练习每个音的独立起音。',
    instruments: ['口琴', '竹笛', '竖笛', '钢琴'],
    practiceTips: [
      '第 2 小节“3 3 3 -”连续三个 3，每个音都要重新起音，最后一个保持两拍。',
      '第 4 小节“3 5 5 -”从 3 跳到 5 后保持两拍。',
      '第 6 小节“3 3 3 3”四个音都是一拍，不要因为同音而合并时值。',
      '第 8 小节“1 - - -”保持四拍，是全曲的结束长音。',
    ],
    topics: ['children', 'harmonica', 'bamboo-flute'],
    credit: {
      composer: 'Lowell Mason',
      lyricist: 'Sarah Josepha Hale',
      source: '公版儿歌',
      rights: 'public-domain',
      verification: '《Mary Had a Little Lamb》由 Sarah Josepha Hale 作词（1830），Lowell Mason 谱曲（1830 年代），已进入公版。核对日期：2026-12-23。',
    },
  },
  {
    scoreKey: 'examples/l_nrsry0000007',
    categoryId: 'examples',
    scoreId: 'l_nrsry0000007',
    slug: 'jingle-bells',
    summary: '铃儿响叮当简谱（C 调 4/4 拍）：James Lord Pierpont 词曲，练习同音反复、三连句尾长音和八分音符。',
    keywords: ['铃儿响叮当简谱', '铃儿响叮当', 'Jingle Bells', '儿歌简谱', 'C 调简谱'],
    difficulty: '入门',
    difficultyReason: '以同音反复和四分音符为主，第 3–4 小节的 1 2 3 - 与句尾长音是主要变化。',
    instruments: ['口琴', '竹笛', '竖笛', '钢琴'],
    practiceTips: [
      '第 1–2 小节“3 3 3 - | 3 3 3 -”每小节第三个 3 之后保持两拍。',
      '第 3–4 小节“3 5 1 2 | 3 - - -”的 3 有三个，句尾 3 保持四拍。',
      '第 5–6 小节“4 4 4 4 | 4 3 3 3”注意连续同音的独立起音，再下行到 3。',
      '第 8 小节“1 - - -”保持四拍收尾。',
    ],
    topics: ['children', 'harmonica', 'bamboo-flute'],
    credit: {
      composer: 'James Lord Pierpont',
      lyricist: 'James Lord Pierpont',
      source: '公版儿歌',
      rights: 'public-domain',
      verification: '《Jingle Bells》由 James Lord Pierpont 词曲（1857），已进入公版。核对日期：2026-12-23。',
    },
  },
];

export interface ResolvedScoreEntry extends ScoreCatalogEntry {
  readonly title: string;
  readonly template: ScoreTemplate;
  readonly score: Score;
  readonly path: string;
  readonly editorPath: string;
  readonly categoryName: string;
  readonly categorySlug: string;
  readonly categoryPath: string;
  readonly resolvedTopics: readonly PublicScoreTopic[];
  readonly related: readonly ResolvedScoreEntry[];
}

export interface PublicScoreCategory {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string;
  readonly path: string;
  readonly entries: readonly ResolvedScoreEntry[];
}

export interface PublicScoreTopic extends ScoreTopicDefinition {
  readonly path: string;
  readonly entries: readonly ResolvedScoreEntry[];
}

export interface PublicScoreCatalog {
  readonly entries: readonly ResolvedScoreEntry[];
  readonly categories: readonly PublicScoreCategory[];
  readonly topics: readonly PublicScoreTopic[];
  readonly directoryPath: string;
}

const RESERVED_SCORE_SLUGS = new Set(['category', 'topic', 'og']);
const SCORE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function assertSlug(kind: string, slug: string, owner: string): void {
  if (!SCORE_SLUG_PATTERN.test(slug)) throw new Error(`${owner}: ${kind} slug 只能使用小写字母、数字和连字符：${slug}`);
  if (kind === '单曲' && RESERVED_SCORE_SLUGS.has(slug)) throw new Error(`${owner}: 单曲 slug 使用了保留路径：${slug}`);
}

export function resolvePublicCatalog(
  catalog: readonly ScoreCatalogEntry[] = SCORE_CATALOG,
  topics: readonly ScoreTopicDefinition[] = SCORE_TOPICS,
  categoryInfo: Readonly<Record<string, ScoreCategoryDefinition>> = SCORE_CATEGORY_INFO,
): PublicScoreCatalog {
  const categoryById = new Map(SCORE_CATEGORIES.map(category => [category.id, category]));
  const scoreSlugs = new Set<string>();
  const scoreKeys = new Set<string>();
  const categorySlugs = new Set<string>();
  const topicSlugs = new Set<string>();

  for (const topic of topics) {
    assertSlug('主题', topic.slug, `主题 ${topic.name}`);
    if (topicSlugs.has(topic.slug)) throw new Error(`重复的主题 slug：${topic.slug}`);
    topicSlugs.add(topic.slug);
  }

  // 分类页面只保留有已收录曲目的分类；空分类不生成页面。
  const categoryMap = new Map<string, PublicScoreCategory>();
  const orderedCategories: PublicScoreCategory[] = [];
  for (const category of SCORE_CATEGORIES) {
    if (!category.enabled) continue;
    const info = categoryInfo[category.id];
    if (!info) continue;
    assertSlug('分类', info.slug, `分类 ${category.id}`);
    if (categorySlugs.has(info.slug)) throw new Error(`重复的分类 slug：${info.slug}`);
    categorySlugs.add(info.slug);
    const resolved: PublicScoreCategory = {
      id: category.id,
      slug: info.slug,
      name: category.name,
      description: info.description,
      path: `/scores/category/${info.slug}/`,
      entries: [],
    };
    categoryMap.set(category.id, resolved);
    orderedCategories.push(resolved);
  }

  const topicMap = new Map<string, PublicScoreTopic>();
  for (const topic of topics) {
    topicMap.set(topic.slug, {
      ...topic,
      path: `/scores/topic/${topic.slug}/`,
      entries: [],
    });
  }

  const entries: ResolvedScoreEntry[] = catalog.map(entry => {
    const owner = `收录清单 ${entry.slug || entry.scoreKey}`;
    assertSlug('单曲', entry.slug, owner);
    if (scoreSlugs.has(entry.slug)) throw new Error(`重复的单曲 slug：${entry.slug}`);
    scoreSlugs.add(entry.slug);
    if (scoreKeys.has(entry.scoreKey)) throw new Error(`重复收录曲谱：${entry.scoreKey}`);
    scoreKeys.add(entry.scoreKey);

    const category = categoryById.get(entry.categoryId);
    if (!category || !category.enabled) throw new Error(`${owner}: 分类不存在或未开放：${entry.categoryId}`);
    const template = category.scores.find(score => score.id === entry.scoreId);
    if (!template) throw new Error(`${owner}: 曲谱不存在于分类 ${entry.categoryId}：${entry.scoreId}`);
    const publicCategory = categoryMap.get(entry.categoryId);
    if (!publicCategory) throw new Error(`${owner}: 分类缺少公开页配置：${entry.categoryId}`);

    const parsed = parse(template.source);
    if (!parsed.score || parsed.errors.length) {
      const detail = parsed.errors[0] ? `${parsed.errors[0].message}（第 ${parsed.errors[0].position.line} 行）` : '未知解析错误';
      throw new Error(`${owner}: 谱源解析失败：${detail}`);
    }

    const resolvedTopics: PublicScoreTopic[] = [];
    for (const topicId of entry.topics) {
      const topic = topicMap.get(topicId);
      if (!topic) throw new Error(`${owner}: 未知主题：${topicId}`);
      if (!resolvedTopics.includes(topic)) resolvedTopics.push(topic);
    }

    const title = template.name.trim() || parsed.score.metadata.title?.trim();
    if (!title) throw new Error(`${owner}: 曲名为空`);

    const resolved: ResolvedScoreEntry = {
      ...entry,
      title,
      template,
      score: parsed.score,
      path: `/scores/${entry.slug}/`,
      editorPath: libraryScorePath(entry.categoryId, entry.scoreId),
      categoryName: publicCategory.name,
      categorySlug: publicCategory.slug,
      categoryPath: publicCategory.path,
      resolvedTopics,
      related: [],
    };
    return resolved;
  });

  for (const entry of entries) {
    const category = categoryMap.get(entry.categoryId);
    if (category) (category.entries as ResolvedScoreEntry[]).push(entry);
  }
  for (const entry of entries) {
    for (const topic of entry.resolvedTopics) (topic.entries as ResolvedScoreEntry[]).push(entry);
  }

  const publicCategories = orderedCategories.filter(category => category.entries.length > 0);
  const publicTopics = [...topicMap.values()].filter(topic => topic.entries.length > 0);

  const related = (entry: ResolvedScoreEntry): readonly ResolvedScoreEntry[] => {
    const topicIds = new Set(entry.resolvedTopics.map(topic => topic.slug));
    const candidates = entries
      .filter(candidate => candidate.slug !== entry.slug)
      .map(candidate => ({
        candidate,
        sharedTopics: candidate.resolvedTopics.filter(topic => topicIds.has(topic.slug)).length,
        sameCategory: candidate.categoryId === entry.categoryId ? 1 : 0,
      }))
      .filter(item => item.sharedTopics > 0 || item.sameCategory > 0)
      .sort((a, b) => b.sharedTopics - a.sharedTopics || b.sameCategory - a.sameCategory);
    return candidates.slice(0, 4).map(item => item.candidate);
  };
  for (const entry of entries) (entry.related as ResolvedScoreEntry[]).push(...related(entry));

  return {
    entries,
    categories: publicCategories,
    topics: publicTopics,
    directoryPath: '/scores/',
  };
}

export const PUBLIC_SCORE_CATALOG: PublicScoreCatalog = resolvePublicCatalog();

export function findPublicScoreBySlug(slug: string, catalog: PublicScoreCatalog = PUBLIC_SCORE_CATALOG): ResolvedScoreEntry | undefined {
  return catalog.entries.find(entry => entry.slug === slug);
}

export function findPublicCategoryBySlug(slug: string, catalog: PublicScoreCatalog = PUBLIC_SCORE_CATALOG): PublicScoreCategory | undefined {
  return catalog.categories.find(category => category.slug === slug);
}

export function findPublicTopicBySlug(slug: string, catalog: PublicScoreCatalog = PUBLIC_SCORE_CATALOG): PublicScoreTopic | undefined {
  return catalog.topics.find(topic => topic.slug === slug);
}

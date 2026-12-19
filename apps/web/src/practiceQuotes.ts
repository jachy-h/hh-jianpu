// ============================================================
// practiceQuotes.ts — 练习结果海报上的固定文案
// ============================================================

/** 练习结果海报底部的双语短句，元组第一项为中文、第二项为英文。 */
export const PRACTICE_QUOTES = [
  // GPT 诗意与观察
  ['同一小节，每次都不同。', 'No bar is ever played twice.'],
  ['重复，是自由的另一种写法。', 'Repetition is another word for freedom.'],
  ['世界有它的速度，我有我的节拍。', 'The world has its pace. I have my rhythm.'],
  ['允许几个音，落在世俗之外。', 'Let a few notes fall outside the ordinary.'],
  ['休止符也算数。', 'Rests count, too.'],
  ['人生没有标准调。', 'Life has no standard tuning.'],
  ['一曲有终，余音自由。', 'The piece ends. The echo goes where it likes.'],
  ['重复不是原地踏步，是把路踩实。', "Repetition isn't standing still. It's laying the road."],
  ['乐谱是地图，走路的是你。', 'The score is only a map. You do the walking.'],
  ['谱子是死的，乐句是活的。', 'The score is fixed. The phrase is alive.'],
  ['音乐是时间的艺术，练习也是。', 'Music is the art of time. So is practice.'],
  ['休止不是空白，是呼吸。', 'A rest is not empty. It is a breath.'],
  ['手指会忘，耳朵记得。', 'Fingers forget. Ears remember.'],
  ['呼吸乱了，拍子就散了。', 'When the breath goes, the beat follows.'],

  // deepseek
  ['错音是老师在敲门。', 'A wrong note is the teacher knocking.'],
  ['节拍器从不撒谎。', 'The metronome never lies.'],
  ['今天练的不是琴，是耐心。', "Today's practice was patience, not notes."],
  ['练得越多，运气越好。', 'The more I practice, the luckier I get.'],

  // Gemini
  ['错音像走岔的路，好在没人催。', 'Wrong notes are detours with no one rushing.'],
  ['时间从不回头，只有小节会反复。', 'Time never turns back; only measures repeat.'],
  ['休止符里没有声音，只有你在场。', 'No sound in the rest, only your presence.'],
  ['年轻时总抢拍，后来才学会等延音。', 'Youth rushes the beat; age waits for decay.'],
  ['谱子越翻越薄，日子越过越长。', 'Pages thin out as the days quietly stretch.'],
  ['有些音准，得等身体老了才听见。', 'Some pitches take an older body to hear.'],
  ['呼吸一乱，整首曲子就有了体温。', 'One uneven breath gives the piece body heat.'],
  ['我们不过是在两段安静之间发声。', 'We only sound between two stretches of quiet.'],

  // GPT
  ['时间在走，节拍在原地踏步。', 'Time moves on; the beat marches in place.'],
  ['有些错音只是走错了房间。', 'Some wrong notes just entered the wrong room.'],
  ['耳朵比手指更早知道真相。', 'The ears know before the fingers do.'],
  ['乐谱上没有风，音乐里有。', 'There is no wind on the page, only in the music.'],
  ['休止符也有自己的时间。', 'Even silence has a place on the timeline.'],
  ['呼吸是没有写进谱里的节拍。', 'Breath is the beat left off the score.'],
  ['同一个音，也有不同的黄昏。', 'Even the same note has more than one dusk.'],
  ['手指偶尔有自己的曲目。', 'The fingers sometimes have their own repertoire.'],
  ['音符落下，时间没有回声。', 'Notes fall, but time gives back no echo.'],
  ['节拍器对人的心事一无所知。', 'The metronome knows nothing of our worries.'],

  // 千问
  ['错音是时间的指纹。', 'Wrong notes are fingerprints of time.'],
  ['呼吸藏在乐句的缝隙里。', 'Breathing hides between the phrases.'],
  ['耳朵比手指先醒过来。', 'The ears wake up before the fingers.'],
  ['乐谱停在纸上不动。', 'The score stays still on the paper.'],
  ['手指记得走过的弯路。', 'Fingers remember the detours.'],
  ['休止符把声音留白。', 'Rests leave the sound blank.'],
  ['琴键不记得昨天的你。', 'Keys forget who you were yesterday.'],
  ['时间把错音磨成回声。', 'Time grinds wrong notes into echoes.'],
  ['呼吸跟着乐句起伏。', 'Breathing rises with the phrases.'],

  // GLM
  ['错音也是自己弹的。', 'Every wrong note is still yours.'],
  ['呼吸藏在乐句之间。', 'Breathing hides between phrases.'],
  ['时间在琴键上排队。', 'Time queues up on the keys.'],
  ['节拍器不催，只是数着。', 'The metronome never hurries. It just counts.'],
  ['错音散场后，耳朵还在鼓掌。', 'After the wrong note, your ears keep clapping.'],
  ['慢练是给时间让路。', 'Slow practice lets time pass politely.'],
  ['乐谱睡着了，手指醒着。', 'The score sleeps. The fingers stay awake.'],
  ['音符会老，耳朵记得年轻时的样子。', 'Notes age. Ears remember them young.'],

  // Grok
  ['错音也占一个位置。', 'A wrong note still takes its place.'],
  ['耳朵记得手指忘的。', 'The ear keeps what the fingers forget.'],
  ['休止符里也有时间。', 'Time keeps moving inside the rests.'],
  ['乐谱不负责呼吸。', 'The score has nothing to say about breathing.'],
  ['节拍器只负责数。', 'The metronome only counts. Nothing else.'],
  ['错音走远了才听见。', 'Wrong notes are heard only after they leave.'],
  ['谱面是静止的路。', 'The page is a road that never moves.'],
  ['呼吸总比拍子先到。', 'Breath arrives a little ahead of the beat.'],
  ['手指走完，耳朵还在。', 'Fingers finish; the ear stays a while longer.'],
  ['时间在琴键上变慢。', 'Time moves differently across the keys.']
] as const;

export type PracticeQuote = (typeof PRACTICE_QUOTES)[number];

/** 按录音 ID 稳定挑选一条短句，同一段录音每次打开海报都保持一致。 */
export function getPracticeQuote(clipId: string): PracticeQuote {
  let index = 0;
  for (const character of clipId) {
    index = (index * 31 + character.charCodeAt(0)) % PRACTICE_QUOTES.length;
  }
  return PRACTICE_QUOTES[index];
}

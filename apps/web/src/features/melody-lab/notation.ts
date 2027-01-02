// 听音扒谱初稿的时值恢复与源码连接。
// 这里只负责把量化后的时间事件转换为简谱源码片段，不依赖识别模型或界面。

export interface RestorableEvent {
  readonly startTick: number;
  readonly durationTicks: number;
  readonly midi: number | null;
  readonly tieIn: boolean;
  readonly index: number;
}

export interface RestoreSourceOptions {
  /** 开头文本，行尾需保留一个空格作为首个 token 的起点（例如 `Q `）。 */
  readonly prefix: string;
  /** 量化用的每小节 tick 数（乘以 scale 后为书写 tick）。 */
  readonly bar: number;
  /** 书写拍号，例如 `4/4`、`6/8`、`12/8`。 */
  readonly meter: string;
  /** 三连音复拍子转换系数；普通网格为 1。 */
  readonly scale: number;
  /** 把事件转换为音级符号（不含时值后缀）；休止符传入时也会调用，可返回 `0`。 */
  readonly symbol: (event: RestorableEvent) => string;
  /** 记录音符源码位置对应的原始时间；省略时不生成 cues。 */
  readonly cueTime?: (event: RestorableEvent) => number;
}

export interface NotationCue {
  readonly from: number;
  readonly to: number;
  readonly time: number;
  readonly index: number;
}

export interface RestoredSource {
  readonly source: string;
  readonly measures: number;
  readonly cues: NotationCue[];
}

/** 书写 tick：四分音符为 480。 */
const QUARTER = 480;
const BEAT = 480;

/** 单个音符可表示的时值，按从大到小排列；与解析器的减时线、附点写法一致。 */
const SINGLE_VALUES: readonly { ticks: number; suffix: string }[] = [
  { ticks: 840, suffix: '..' },
  { ticks: 720, suffix: '.' },
  { ticks: 480, suffix: '' },
  { ticks: 420, suffix: '/..' },
  { ticks: 360, suffix: '/.' },
  { ticks: 240, suffix: '/' },
  { ticks: 210, suffix: '//..' },
  { ticks: 180, suffix: '//.' },
  { ticks: 120, suffix: '//' },
  { ticks: 105, suffix: '///..' },
  { ticks: 90, suffix: '///.' },
  { ticks: 60, suffix: '///' },
];

interface DurationPiece {
  /** 该段占用的书写 tick。 */
  readonly ticks: number;
  /** 附加在音符/休止符后的时值后缀；延长线为空串。 */
  readonly suffix: string;
  /** 是否为延长线 `-`。 */
  readonly dash: boolean;
  /** 是否为本事件后续的延续片段（需要同音连线括号）。 */
  readonly continuation: boolean;
}

function findSingle(ticks: number): { ticks: number; suffix: string } | undefined {
  return SINGLE_VALUES.find((value) => value.ticks === ticks);
}

/** 把不足一拍的时值拆成可书写的短音符。 */
function splitShort(ticks: number): { ticks: number; suffix: string }[] {
  const exact = findSingle(ticks);
  if (exact) return [{ ticks: exact.ticks, suffix: exact.suffix }];
  const result: { ticks: number; suffix: string }[] = [];
  let remaining = ticks;
  while (remaining > 0) {
    const next = SINGLE_VALUES.find((value) => value.ticks < QUARTER && value.ticks <= remaining);
    if (!next) break;
    result.push({ ticks: next.ticks, suffix: next.suffix });
    remaining -= next.ticks;
  }
  return result;
}

/**
 * 恢复单个事件的时值：
 * - 能用一个带附点/减时线的符号表示时，保持一个符号；
 * - 超过一拍时用一个音符加若干 `-` 延长线，余下的不足一拍再作为同音延续；
 * - 其余不足一拍的复合时值才拆成相接的短音。
 */
export function restoreDuration(durationTicks: number): DurationPiece[] {
  if (durationTicks <= 0) return [];
  const single = findSingle(durationTicks);
  if (single) {
    return [{ ticks: single.ticks, suffix: single.suffix, dash: false, continuation: false }];
  }
  if (durationTicks >= QUARTER) {
    const pieces: DurationPiece[] = [
      { ticks: QUARTER, suffix: '', dash: false, continuation: false },
    ];
    let remaining = durationTicks - QUARTER;
    while (remaining >= QUARTER) {
      pieces.push({ ticks: QUARTER, suffix: '', dash: true, continuation: true });
      remaining -= QUARTER;
    }
    if (remaining > 0) {
      for (const part of splitShort(remaining)) {
        pieces.push({ ticks: part.ticks, suffix: part.suffix, dash: false, continuation: true });
      }
    }
    return pieces;
  }
  return splitShort(durationTicks).map((part, index) => ({
    ticks: part.ticks,
    suffix: part.suffix,
    dash: false,
    continuation: index > 0,
  }));
}

/** 按拍号计算减时线分组的拍宽：4/4 等按四分音符，6/8、12/8 等复拍子按附点四分音符。 */
export function beatUnitForMeter(meter: string): number {
  const [beatsText, beatValueText] = meter.split('/');
  const beats = Number(beatsText);
  const beatValue = Number(beatValueText);
  if (!Number.isFinite(beats) || !Number.isFinite(beatValue) || beatValue <= 0) return BEAT;
  if (beatValue === 8 && beats % 3 === 0) return 720;
  return (BEAT * 4) / beatValue;
}

interface PendingToken {
  readonly text: string;
  readonly startTick: number;
  readonly durationTicks: number;
  readonly short: boolean;
  readonly dash: boolean;
  readonly event: RestorableEvent;
}

/**
 * 把量化事件连接成带减时线分组和同音延续的源码。
 *
 * 同一拍内相邻的八分及更短音符/休止符不写空格，让解析器归入同一 Beam 组；
 * 跨拍、长音、延长线和小节线都会断开分组。跨小节或拆开的同音延续用 `(音符)`
 * 包裹，驱动解析器生成同音连线并只起音一次。
 */
export function restoreSource(
  events: readonly RestorableEvent[],
  options: RestoreSourceOptions,
): RestoredSource {
  const { prefix, bar, meter, scale } = options;
  const beatUnit = beatUnitForMeter(meter);
  const cues: NotationCue[] = [];
  let source = prefix;
  let measures = 0;
  let previous: PendingToken | undefined;
  let atSegmentStart = true;

  const append = (token: PendingToken, noSpace: boolean) => {
    if (!atSegmentStart && !noSpace) source += ' ';
    const from = source.length;
    source += token.text;
    if (token.event.midi !== null && options.cueTime) {
      cues.push({
        from,
        to: source.length,
        time: options.cueTime(token.event),
        index: token.event.index,
      });
    }
    atSegmentStart = false;
    previous = token;
  };

  for (const event of events) {
    const rest = event.midi === null;
    const symbol = rest ? '0' : options.symbol(event);
    const start = event.startTick * scale;
    const duration = event.durationTicks * scale;
    let offset = 0;

    for (const piece of restoreDuration(duration)) {
      const dash = piece.dash;
      const wrapped = !rest && (event.tieIn || piece.continuation);
      const token: PendingToken = {
        text: dash
          ? '-'
          : wrapped
            ? `(${symbol}${piece.suffix})`
            : symbol + piece.suffix,
        startTick: start + offset,
        durationTicks: piece.ticks,
        short: !dash && piece.ticks < QUARTER,
        dash,
        event,
      };

      const beatIndex = Math.floor(token.startTick / beatUnit);
      const beatEnd = (beatIndex + 1) * beatUnit;
      const noSpace =
        previous !== undefined &&
        !atSegmentStart &&
        !previous.dash &&
        !token.dash &&
        previous.short &&
        token.short &&
        Math.floor(previous.startTick / beatUnit) === beatIndex &&
        previous.startTick + previous.durationTicks === token.startTick &&
        token.startTick + token.durationTicks <= beatEnd;
      append(token, noSpace);
      offset += piece.ticks;
    }

    if (
      (event.startTick + event.durationTicks) % bar === 0 ||
      event === events[events.length - 1]
    ) {
      measures++;
      source += measures % 4 === 0 ? ' |\nQ ' : ' | ';
      atSegmentStart = true;
      previous = undefined;
    }
  }

  source = source.replace(/\nQ $/, '').trimEnd();
  return { source, measures, cues };
}

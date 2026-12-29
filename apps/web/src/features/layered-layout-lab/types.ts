/** 分层排版 Lab 的独立数据结构，不改变简谱解析器与 AST 契约。 */

export type LayeredEventKind = 'note' | 'rest';

export type LayeredUnderlineCount = 0 | 1 | 2 | 3;

export type LayeredOctave = -1 | 0 | 1;

export interface LayeredEvent {
  readonly id: string;
  readonly measureId: string;
  readonly kind: LayeredEventKind;
  /** 1–7 为音级；休止符为 null。 */
  readonly degree: number | null;
  readonly octave: LayeredOctave;
  /** 全曲绝对拍位置；小节内拍位 = startBeat - measure.startBeat。 */
  readonly startBeat: number;
  readonly durationBeats: number;
  readonly underlines: LayeredUnderlineCount;
  readonly dotted?: boolean;
  /** 长音在主数字后显示的延时线数量。 */
  readonly extensionDashes?: number;
  /** 休止后是否需要换气提示。 */
  readonly breathAfter?: boolean;
}

export interface LayeredMeasure {
  readonly id: string;
  readonly number: number;
  readonly title: string;
  readonly hint: string;
  readonly startBeat: number;
  readonly durationBeats: number;
  readonly beatsPerBar: number;
  readonly beatUnit: number;
}

export interface LayeredScore {
  readonly title: string;
  readonly bpm: number;
  readonly beatUnit: number;
  readonly measures: readonly LayeredMeasure[];
  readonly events: readonly LayeredEvent[];
}

export type LayeredViewMode = 'practice' | 'sightRead' | 'compare';

export interface MeasureBeatPosition {
  readonly beat: number;
  readonly measure: LayeredMeasure;
  readonly measureIndex: number;
  readonly localBeat: number;
  readonly progress: number;
  readonly event: LayeredEvent;
  /** 事件在小节内的序号。 */
  readonly eventIndex: number;
  readonly eventLocalBeat: number;
  readonly eventProgress: number;
}

export interface BeatPosition extends MeasureBeatPosition {
  readonly measureLocalBeat: number;
  readonly measureProgress: number;
}

export interface GlobalUnitBase {
  readonly id: string;
  readonly measureId: string;
  readonly startBeat: number;
  readonly durationBeats: number;
  readonly width: number;
  readonly minWidth: number;
}

export interface GlobalEventUnit extends GlobalUnitBase {
  readonly kind: 'event';
  readonly event: LayeredEvent;
  readonly events: readonly [LayeredEvent];
}

export interface GlobalDenseGroupUnit extends GlobalUnitBase {
  readonly kind: 'dense-group';
  readonly events: readonly LayeredEvent[];
}

export type GlobalUnit = GlobalEventUnit | GlobalDenseGroupUnit;

export interface GlobalBeatSegment {
  /** 小节内第几拍（0 起）。 */
  readonly index: number;
  readonly startBeat: number;
  readonly endBeat: number;
  /** 相对小节内容区左缘的进度条段位置与宽度（已扣除段间隙）。 */
  readonly left: number;
  readonly width: number;
}

export interface GlobalMeasureLayout {
  readonly measure: LayeredMeasure;
  readonly units: readonly GlobalUnit[];
  /** 每拍一段进度条，宽度跟随非线性布局单元换算。 */
  readonly beatSegments: readonly GlobalBeatSegment[];
  readonly contentWidth: number;
  readonly paddingX: number;
  readonly width: number;
}

export interface GlobalScoreLayout {
  readonly k: number;
  readonly measures: readonly GlobalMeasureLayout[];
  readonly totalWidth: number;
}

/** 每次发声独立标识；同音重奏和不同声部不会共用释放状态。 */
export interface InstrumentNote {
  readonly id: string;
  readonly frequency: number;
  /** 记谱音级 1–7，与调号、八度、临时升降后的实际频率独立。 */
  readonly scaleDegree?: number;
  readonly velocity?: number;
  readonly staccato?: boolean;
  /** 暂停恢复或进入持续音中段时，从持续段而非起音开始。 */
  readonly resumed?: boolean;
  /** 唱名采样的发声窗口，供字头定位及前后音重叠使用，单位为秒。 */
  readonly singingTiming?: {
    readonly duration: number;
    readonly previousDuration: number;
  };
}

/** 音源只响应发声事件，不计算拍数、节奏或停止时刻。 */
export interface PlaybackInstrument {
  noteOn(note: InstrumentNote, time: number): void;
  noteOff(id: string, time: number): void;
  releaseAll(time?: number): void;
  dispose(): void;
}

/** 一次加载的音色资源；各声部共享资源，独立管理活动音符。 */
export interface InstrumentBank {
  /** 真人唱名采样在相邻普通音之间保留完整时值。 */
  readonly connectSingingNotes?: boolean;
  createVoice(): PlaybackInstrument;
  dispose(): void;
}

import { Player, type PlayerOptions } from '../adapters/audio/synth';
import { LAB_INSTRUMENTS } from './labTimbres';

/** 实验室试听和曲谱演奏共用增强版 SF2 配置，分别管理播放状态。 */
export function createTimbrePlayer(options: Pick<PlayerOptions, 'instrumentId' | 'onInstrumentProgress'> = {},
  shortcuts: PlayerOptions['instruments'] = []) {
  return new Player({
    ...options,
    instruments: [...LAB_INSTRUMENTS, ...shortcuts],
    maxResidentInstrumentBanks: 2,
  });
}

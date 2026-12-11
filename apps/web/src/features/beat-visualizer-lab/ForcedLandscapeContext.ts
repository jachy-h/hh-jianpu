import { createContext, useContext } from 'react';

/**
 * 二维页面不提供强制横屏 Provider，默认 false。
 * 三维独立页已经迁到 feidao-metronome，使用自己的同名上下文。
 */
export const ForcedLandscapeContext = createContext(false);

export const useForcedLandscape = (): boolean => useContext(ForcedLandscapeContext);

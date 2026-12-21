export const SOLFEGE_SYLLABLES = ['do', 're', 'mi', 'fa', 'sol', 'la', 'si'] as const;
export type SolfegeSyllable = typeof SOLFEGE_SYLLABLES[number];

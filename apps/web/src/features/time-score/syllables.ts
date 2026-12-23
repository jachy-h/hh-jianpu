export const SOLFEGE_SYLLABLES = ['do', 're', 'mi', 'fa', 'sol', 'la', 'si'] as const;
export type SolfegeSyllable = typeof SOLFEGE_SYLLABLES[number];
export const SOLFEGE_ACCIDENTALS = { sharp: '♯', flat: '♭', natural: '♮' } as const;
export const SOLFEGE_LABEL_TEXTS = SOLFEGE_SYLLABLES.flatMap(syllable =>
  ['', ...Object.values(SOLFEGE_ACCIDENTALS)].map(accidental => syllable + accidental));

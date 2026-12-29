import { expect, it, vi } from 'vitest';
import { createToneGate, noiseLevels, savedNoise } from '../utils/toneGate';
import { detectPitch } from '../services/pitch';

it('首帧显示 C5，短促敲击不能覆盖读数', () => {
  const gate = createToneGate();
  const options = { minCorrelation: noiseLevels.normal.correlation, checkHarmonics:true, maxFrequency:2500 };
  const note = Float32Array.from({length:512}, (_,i)=>0.2*Math.sin(2*Math.PI*523.25*i/24000));
  expect(gate.accept(detectPitch(note,24000,options))).toBeCloseTo(72,1);
  note.fill(0,100);
  expect(gate.accept(detectPitch(note,24000,options))).toBeNull();
  expect(gate.last).toBeCloseTo(72,1);
  expect(gate.accept({midi:74,rms:0.06})).toBe(74);
  gate.reset();
  expect(gate.last).toBeNull();
});

it('强度即时生效且两个模式分别恢复', () => {
  const gate = createToneGate();
  const faint = {midi:69,rms:0.01};
  expect(gate.accept(faint,'strong')).toBeNull();
  expect(gate.accept(faint,'light')).toBe(69);
  vi.stubGlobal('localStorage',{getItem:(key:string)=>key==='follow.noise.follow'?'strong':'off'});
  try {
    expect(savedNoise('follow')).toBe('strong');
    expect(savedNoise('practice')).toBe('off');
  } finally { vi.unstubAllGlobals(); }
});

it('持续底噪提高门限，足够响的稳定音仍可通过', () => {
  const gate = createToneGate();
  for (let i=0;i<40;i++) gate.accept({midi:null,rms:0.015});
  for (let i=0;i<5;i++) expect(gate.accept({midi:60,rms:0.016})).toBeNull();
  for (let i=0;i<3;i++) gate.accept({midi:69,rms:0.05});
  expect(gate.last).toBe(69);
});

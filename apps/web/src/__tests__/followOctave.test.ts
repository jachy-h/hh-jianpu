import { expect, it } from 'vitest';
import { octavePlan, describePitch } from '../utils/followOctave';
import { prepareFollowScore, createFollowTimeline } from '../utils/instrumentFollow';
import { createTuningPractice, getPracticeFeedback } from '../utils/instrumentPractice';
import { HARMONICA_EXAMPLE } from '../utils/harmonicaFingering';

it('固定第 5 孔保持实音，简谱、指法与评分使用校准基准', () => {
  const { score, frames } = prepareFollowScore(HARMONICA_EXAMPLE);
  const p = octavePlan(score, frames, 1, true, 60, 98);
  expect(p.steps[0]).toMatchObject({ midi:72, notation:{octave:0} });
  expect(p.playback).toBe(score);
  expect(describePitch(72,'harmonica')).toContain('第 5 孔');
  expect(createFollowTimeline(p.score!)[0].note?.midi).toBe(60);
  const n = createTuningPractice('harmonica-c',1).notes.find(n=>n.midi===72)!;
  expect(n.notation.octave).toBe(0);
  expect(getPracticeFeedback(72,n,'C').grade).toBe('accurate');
  expect(getPracticeFeedback(60,n,'C').grade).toBe('wrong');
});
it.each([['C',72],['D',74]] as const)('换到 %s 调试听和判分统一升八度', (key,midi)=>{
  const {score,frames}=prepareFollowScore(HARMONICA_EXAMPLE.replace('调号：C','调号：'+key).replace(/'/g,''));
  const p=octavePlan(score,frames,1,false,60,98);
  expect(p.score).toBe(score);
  expect(p.steps[0].midi).toBe(midi);
  expect(p.frames[0].note?.midi).toBe(midi);
  expect(createFollowTimeline(p.playback!)[0].note?.midi).toBe(midi);
});
it('超出音域只排除评分步骤',()=>{
  const {score,frames}=prepareFollowScore(HARMONICA_EXAMPLE);
  const p=octavePlan(score,frames,0,false,72,75);
  expect(p.total).toBe(6);
  expect(p.steps).toHaveLength(3);
  expect(p.skipped.size).toBe(3);
  expect(p.playback).toBe(score);
  expect(octavePlan(score,frames,0,false,80,90).steps).toHaveLength(0);
});
it('只有口哨移动题库范围',()=>{
  for(const id of ['whistle-c','dizi-small-g','xiao-g','harmonica-c'] as const){
    const notes=createTuningPractice(id,1).notes;
    expect(notes.map(n=>n.midi)).toEqual(createTuningPractice(id).notes.map(n=>n.midi+(id==='whistle-c'?12:0)));
  }
});

it('跟练保留全部可演奏的升降音', () => {
  const { score, frames } = prepareFollowScore(HARMONICA_EXAMPLE);
  expect(octavePlan(score, frames, 1, true, 60, 98).steps.map(n=>n.midi)).toEqual([72,74,75,76,77,78]);
});

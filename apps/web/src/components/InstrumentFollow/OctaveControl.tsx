import React, { useEffect, useRef, useState } from 'react';
import type { KeyName, ScoreLayout } from '@hh-jianpu/core';
import { createReferencePreview } from '../../services/referencePreview';
import Select from '../ui/Select';
import { Badge, Button } from '../ui/shadcn';
import { usePitchMicrophone } from './usePitchMicrophone';
import { basePitch, describePitch } from '../../utils/followOctave';
import { formatFollowPitch } from '../../utils/instrumentFollow';
import { recordingProfile, type RecordingInstrument } from '../../services/recordingInstruments';
import { recordingOctaves } from '../../services/recordingInput';

export function rangeOverlay(skipped: ReadonlySet<number>) {
  if (!skipped.size) return undefined;
  return (layout: ScoreLayout) => layout.allNotes.filter(n => n.voiceId !== 'lower' && skipped.has(n.index))
    .map(n => <g key={n.index} pointerEvents="none"><title>超出音域或无对应孔位，不计分</title>
      <rect x={n.x-11} y={n.y-15} width={22} height={30} rx={5} stroke="#cc650a" fill="#f59e0b" fillOpacity={0.18}/>
    </g>);
}

type Props = { noiseSuppression?: boolean; recording?: boolean; holeShift?: number; instrument: RecordingInstrument; tone: KeyName; offset: number;
  min: number; max: number; stop: () => void; apply: (value: number) => void };

export function OctaveControl({ noiseSuppression, recording, holeShift = 0, instrument, tone, offset, min, max, stop, apply }: Props) {
  const base = basePitch(tone);
  const options = recording ? recordingOctaves(instrument, tone, min, max) : [-1,0,1,2,3].filter(v => instrument === 'whistle' ? Math.abs(v) <= 1 :
    base + v*12 >= min && base + v*12 <= max);
  const profile = recordingProfile(instrument);
  const preferred = profile?.octave ?? 0;
  const action = profile && ['键盘', '弹拨', '弓弦'].includes(profile.family) ? '演奏' : '吹奏';
  const defaultOctave = options.includes(preferred) ? preferred : options[0];
  const [draft, setDraft] = useState(offset);
  const [message, setMessage] = useState('');
  const stable = useRef({ start: 0, midi: -1 });
  const preview = React.useMemo(() => createReferencePreview(instrument), [instrument]);
  const pitch = base + 12*draft;
  const mic = usePitchMicrophone({ noiseSuppression, settleFrames: 4, maxFrequency: 2400, onFrame: ({ midi }) => {
    const now = performance.now();
    if (midi === null || Math.abs(midi - Math.round(midi)) > 0.35) {
      stable.current.midi = -1;
      setMessage('请持续' + action + '一个稳定的中音 1');
      return;
    }
    const note = Math.round(midi);
    if (note !== stable.current.midi) stable.current = { start: now, midi: note };
    const elapsed = now - stable.current.start;
    const label = describePitch(note, instrument, holeShift, tone) + ' · ' + (440 * 2 ** ((midi-69)/12)).toFixed(1) + ' Hz';
    if (elapsed < 950) {
      setMessage(label + ' · 保持 ' + Math.floor(elapsed/9.5) + '%');
      return;
    }
    mic.stop();
    const value = (note-base)/12;
    if (!options.includes(value)) {
      setDraft(offset);
      setMessage('检测到 ' + label + '，请核对调号和音域后重新演奏 ' + tone + '。');
      return;
    }
    setDraft(value);
    if (recording) apply(value);
    setMessage('检测到 ' + label + (value === offset ? '，与当前设置一致。' : recording ? '，已选为中音 1。' : '，请确认。'));
  }});
  const active = mic.state === 'opening' || mic.state === 'listening';
  useEffect(() => {
    window.addEventListener('follow:pause-input', preview.stop);
    return () => {
      window.removeEventListener('follow:pause-input', preview.stop);
      preview.dispose();
    };
  }, [preview]);
  useEffect(() => preview.stop, [preview, pitch]);
  function silence() {
    stop();
    window.dispatchEvent(new Event('follow:pause-input'));
  }
  function listen() {
    silence();
    void preview.play(pitch).catch(() => setMessage('无法试听，请检查音频设备。'));
  }
  function save() {
    silence();
    try { localStorage.setItem('follow.octave.' + instrument, String(draft)); }
    catch { window.alert('浏览器无法保存设置，本次使用仍然有效。'); }
    apply(draft);
  }
  const selectId = React.useId();
  const choices = options.map(value => ({
    value: String(value), label: describePitch(base + value * 12, instrument, holeShift, tone), disabled: false,
  }));
  if (!options.includes(draft)) {
    choices.unshift({ value: String(draft), label: formatFollowPitch(pitch) + ' · 超出音域', disabled: true });
  }
  const range = <>音域 {formatFollowPitch(min)}–{formatFollowPitch(max)} · {offset > 0 ? '+' : ''}{offset} 八度</>;
  return <div className="octave-control">
    <div className="octave-field">
      <label htmlFor={selectId} className={recording ? 'text-sm font-medium' : 'instrument-field-label'}>中音 1</label>
      {recording && <span className="ml-auto text-xs text-played">{range}</span>}
      {recording && defaultOctave !== undefined && offset !== defaultOctave && !active && (
        <Button variant="unstyled" size={null} type="button" className="text-xs text-[#295eff] hover:underline"
          onClick={() => { apply(defaultOctave); setDraft(defaultOctave); setMessage(''); }}>恢复默认</Button>
      )}
      <Select id={selectId} ariaLabel="中音 1" value={String(draft)} disabled={active}
        options={choices} onChange={value => { if (recording) apply(Number(value)); setDraft(Number(value)); setMessage(''); }} />
    </div>
    <Button variant="outline" type="button" disabled={active} onClick={listen}>试听中音 1</Button>
    <Button variant="outline" type="button" disabled={active} onClick={() => {
      silence(); stable.current.midi = -1; setDraft(offset);
      setMessage('请' + action + '你习惯的中音 1，保持约一秒。'); void mic.start();
    }}>{action}校准</Button>
    {!recording && <Badge>当前{range}</Badge>}
    {!recording && offset !== 0 && !active && <Button variant="ghost" type="button" onClick={() => { setDraft(0); setMessage(''); }}>恢复默认</Button>}
    {(message || mic.error || draft !== offset || active) && <div className="octave-confirm hh-panel-enter" role="status">
      {mic.error || message}
      {!recording && draft !== offset && !active && <> 应用后本轮练习将重新开始。
        <Button type="button" variant="default" onClick={save}>确认使用 {formatFollowPitch(pitch)}</Button></>}
      <Button type="button" variant="ghost" onClick={() => { preview.stop(); mic.stop(); setMessage(''); setDraft(offset); }}>{recording ? active ? '停止校准' : '关闭提示' : '取消'}</Button>
    </div>}
  </div>;
}

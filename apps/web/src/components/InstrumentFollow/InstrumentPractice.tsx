import { MonitorKeyboard } from './MonitorKeyboard';
import { useNoiseLevel } from './NoiseLevel';
import { useState } from 'react';
import { createToneGate } from '../../utils/toneGate';
import { Button } from '../ui/shadcn';
import { usePitchMicrophone } from './usePitchMicrophone';
import { PitchTrace, usePitchTrace } from './PitchTrace';
import { formatFollowPitch } from '../../utils/instrumentFollow';

export function InstrumentPractice() {
  const noise = useNoiseLevel('practice');
  const [target,setTarget] = useState<number>();
  const trace = usePitchTrace(10);
  const [gate] = useState(createToneGate);
  const midi = gate.last;
  const [,redraw] = useState(0);
  const mic = usePitchMicrophone({ maxFrequency:2500, fastMonitor:true, settleFrames:0, minCorrelation:noise.minCorrelation, onFrame: frame => {
    trace.add(gate.accept(frame, noise.level));
    redraw(v=>v+1);
  }});
  const active = mic.state === 'listening' || mic.state === 'opening';
  const cents = midi === null ? null : Math.round((midi-(target ?? Math.round(midi)))*100);
  const reset = () => { setTarget(undefined); trace.clear(); gate.reset(); redraw(v=>v+1); };
  return <section className="instrument-stage follow-tuner hh-panel-enter" aria-label="音准练习">
    <div className="follow-tuner-header">
      <div><h2>音准练习</h2><p>自由吹奏，停吹后保留最后一个有效音。</p></div>
      {noise.control}
      <div className="pitch-actions">
        <Button variant="outline" onClick={reset}>清空</Button>
        <Button variant="default" onClick={()=>{ if(active) mic.stop(); else void mic.start(); }}>
          {mic.state==='opening'?'取消':active?'停止监听':'开启麦克风'}
        </Button>
      </div>
    </div>
    {mic.error && <p role="alert" className="follow-tuner-error">{mic.error}</p>}
    <div className="pitch-stats">
      <div>检测音<strong>{midi===null?'—':formatFollowPitch(Math.round(midi))}</strong></div>
      <div>频率<strong>{midi===null?'—':(440*2**((midi-69)/12)).toFixed(1)+' Hz'}</strong></div>
      <div>偏差<strong>{cents===null?'—':(cents>0?'+':'')+cents+' 音分'}</strong></div>
    </div>
    <PitchTrace points={trace.samples.current} seconds={10} reference={target}/>
    <MonitorKeyboard detected={midi===null?null:Math.round(midi)} target={target} onTarget={setTarget}/>
    <p className="follow-tuner-hint">偏差以{target===undefined?'最近的十二平均律音高':formatFollowPitch(target)}为准 · A4 = 440 Hz</p>
  </section>;
}

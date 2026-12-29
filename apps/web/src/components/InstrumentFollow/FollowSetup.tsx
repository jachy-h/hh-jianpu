import { useState } from 'react';
import { type KeyName, KEY_SEMITONE_OFFSET } from '@hh-jianpu/core';
import Modal from '../ui/Modal';
import Select from '../ui/Select';
import { Button } from '../ui/shadcn';
import { FOLLOW_INSTRUMENTS, getDefaultFollowTuning, type FollowInstrumentKind } from '../../utils/followInstruments';
import { basePitch, savedOctave } from '../../utils/followOctave';
import { formatFollowPitch } from '../../utils/instrumentFollow';

export type FollowSettings = { instrument: FollowInstrumentKind; key: KeyName };
export function FollowSetup({initial, builtIn, close, start}:{
  initial: FollowSettings; builtIn: boolean; close:()=>void; start:(value:FollowSettings)=>void;
}) {
  const [draft,setDraft] = useState(initial);
  const tuning = getDefaultFollowTuning(draft.instrument);
  const fixed = builtIn && draft.instrument === 'harmonica';
  const tonic = basePitch(draft.key)+12*savedOctave(draft.instrument);
  return <Modal open onClose={close} labelledBy="follow-setup-title" className="max-w-lg">
    <div className="follow-setup">
      <h2 id="follow-setup-title">跟练设置</h2>
      <fieldset><legend>1 · 选择乐器</legend>
        {FOLLOW_INSTRUMENTS.map(item=><Button key={item.id} variant={item.id===draft.instrument?'default':'outline'}
          aria-pressed={item.id===draft.instrument} onClick={()=>setDraft({...draft,instrument:item.id,
            key:builtIn ? getDefaultFollowTuning(item.id).key : draft.key})}>{item.shortLabel}</Button>)}
      </fieldset>
      <div className="instrument-field">
        <label htmlFor="follow-key">2 · 练习调号</label>
        <Select<KeyName> id="follow-key" ariaLabel="练习调号" disabled={fixed}
          options={(Object.keys(KEY_SEMITONE_OFFSET) as KeyName[]).map(value=>({value,label:value+' 调'}))}
          value={draft.key} onChange={key=>setDraft({...draft,key})}/>
        <p>{fixed?'《认识第 5 孔》固定使用 C 调。':tuning.label+' · '}中音 1 = {formatFollowPitch(tonic)}</p>
      </div>
      <div className="pitch-actions"><Button variant="ghost" onClick={close}>取消</Button>
        <Button variant="default" onClick={()=>start(draft)}>确认并开启麦克风</Button></div>
    </div>
  </Modal>;
}

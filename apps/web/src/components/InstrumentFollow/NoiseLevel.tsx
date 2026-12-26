import { useState } from 'react';
import { Button } from '../ui/shadcn';
import { noiseLevels, savedNoise, type MonitorMode, type NoiseLevel } from '../../utils/toneGate';

export function useNoiseLevel(mode: MonitorMode) {
  const [level, setLevel] = useState(() => savedNoise(mode));
  const [temporary, setTemporary] = useState(false);
  const control = <div className="noise-level" role="group" aria-label="杂音过滤强度">
    <span>杂音过滤</span>
    {(Object.keys(noiseLevels) as NoiseLevel[]).map(key =>
      <Button key={key} type="button" variant={key === level ? 'default' : 'ghost'}
        aria-pressed={key === level} onClick={() => {
          setLevel(key);
          try { localStorage.setItem('follow.noise.' + mode, key); setTemporary(false); }
          catch { setTemporary(true); }
        }}>{noiseLevels[key].label}</Button>)}
    {temporary && <small>仅本次生效</small>}
  </div>;
  return { level, control, minCorrelation: noiseLevels[level].correlation };
}

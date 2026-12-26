from pathlib import Path
import json,soundfile as sf,numpy as np,parselmouth as pm
def samples(path):
 a=json.loads((path.parent/'notes.json').read_text())[0]
 ds=list(map(float,a['duration'].split()))
 ns=list(map(int,a['note_pitch'].split()))
 x,r=sf.read(path)
 for i in range(1,15,2):
  start=round((sum(ds[:i])-.12)*r)
  y=x[start:start+round((ds[i]+.18)*r)]
  p=pm.Sound(y,r).to_pitch(.005,65,950)
  f=p.selected_array['frequency']
  t=p.xs()
  c=1200*np.log2(np.maximum(f,1)/440)-100*(ns[i]-69)
  q=(t>.30)&(t<(.58 if ds[i]<1 else 1.52))
  yield ns[i],i//2+1,y,t,c,q
if __name__=='__main__':
 for path in sorted(Path('raw').glob('*/generated.wav')):
  print(path.parent.name,[(n,round(np.median(c[q])),round(100*np.mean(abs(c[q])<70))) for n,i,y,t,c,q in samples(path)])

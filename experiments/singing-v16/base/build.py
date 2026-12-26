"""Build two indexed FLAC banks. Times in the index are seconds at original rate."""
from audit import Path,json,np,sf,pm,samples
from scipy.signal import correlate, butter, sosfiltfilt
from scipy.ndimage import gaussian_filter1d
from scipy.interpolate import CubicSpline
R=24000
def ix(t):return round(t*R)
def rms(x):return np.sqrt(np.mean(x*x)+1e-12)
def extract(n,i,y,t,c,q,short):
 # Locate voiced onset, then include the consonant before it.
 stable=(abs(c)<85)&(t>.11)
 idx=np.flatnonzero(np.convolve(stable.astype(int),np.ones(9),'valid')>=8)
 if not len(idx):return
 onset=t[idx[0]]
 if onset>.49:return
 vowel=onset+(.055 if i in (2,3,6) else .024)
 stop=.64 if short else 1.57
 core=(t>=vowel+.025)&(t<stop)
 if core.sum()<18 or np.mean(abs(c[core])<100)<.77:return
 valid=core&(abs(c)<100)
 err=np.median(c[valid])
 jitter=np.std(c[valid])
 if abs(err)>65 or jitter>46:return
 # Keep a short, soft sibilant even when the source has an unusually long 's'.
 env=np.sqrt(gaussian_filter1d(y*y,65))
 mean=rms(y[ix(vowel+.025):ix(stop)])
 hit=np.flatnonzero(env[:ix(onset)]>mean*(.004 if i==4 else .025))
 begin=max(0,vowel-(.155 if i in (4,5,7) else .115),hit[0]/R-.012 if len(hit) else onset-.03)
 u=np.arange(len(y))/R
 # Mild pitch correction only on sustained vowels, retaining natural modulation.
 p=np.interp(u,t[valid],c[valid])
 sm=gaussian_filter1d(p[::24],22)
 speed=np.exp2(-.62*np.clip(np.interp(u,u[::24],sm),-55,55)/1200)
 warp=np.cumsum((speed-1)*np.clip((u-onset)/.04,0,1))/R
 y=CubicSpline(u,y)(np.clip(u+warp,0,u[-1]))
 high=sosfiltfilt(butter(3,4400,fs=R,btype='high',output='sos'),y)
 hs=np.sqrt(gaussian_filter1d(high*high,120))
 y-=high*np.clip((hs/mean-.18)*.85,0,.51)
 y*=np.clip(mean/(env+.0001),.8,1.23)**.45
 # Search stable vowel regions for a phase-matched loop.
 span=ix(.022 if short else .044)
 first=ix(vowel+(.042 if short else .25))+span
 last=ix(.67 if short else 1.63)
 if last-first<ix(.065):return
 best=None
 for end in range(last-ix(.045 if short else .21),last,ix(.009)):
  right=min(first+ix(.075 if short else .36),end-ix(.065 if short else .48))
  if right<=first:continue
  ref=y[end-span:end];buf=y[first-span:right]
  if rms(ref)<.43*mean:continue
  power=np.r_[0,np.cumsum(buf*buf)]
  score=2*correlate(buf,ref,mode='valid')/(power[span:]-power[:-span]+ref@ref+1e-10)
  k=score.argmax()
  if best is None or score[k]>best[0]:best=(float(score[k]),first+k,end)
 if best is None or best[0]<.54:return
 similarity,start,end=best
 w=.5-.5*np.cos(np.linspace(0,np.pi,span))
 y[end-span:end]=y[end-span:end]*(1-w)+y[start-span:start]*w
 cut=ix(begin); y=y[cut:end].copy()
 y[:120]*=np.sin(np.linspace(0,np.pi/2,120))**2
 v=ix(vowel)-cut
 y*=min(.125/rms(y[v:]),.9/max(abs(y)))
 pitch=pm.Sound(y,R).to_pitch(.005,65,950)
 f=pitch.selected_array['frequency'];ts=pitch.xs()
 z=f[(ts>v/R+.03)&(ts<min(len(y)/R-.02,v/R+.42))&(f>0)]
 if len(z)<9:return
 bias=1200*np.log2(np.median(z)/440)-100*(n-69)
 if abs(bias)>60:return
 return jitter+.35*abs(bias)+20*(1-similarity),y,dict(root=n,degree=i,quick=short,vowel=round(v/R,6),loopStart=round((start-cut)/R,6),tune=round(-bias/100,5)),similarity
def build(g):
 bank={}
 for path in sorted(Path('raw').glob(g+'*/generated.wav')):
  short='quick' in path.parent.name
  for n,i,y,t,c,q in samples(path):
   a=extract(n,i,y,t,c,q,short)
   k=(i,n,short)
   if a and (k not in bank or a[0]<bank[k][0]):bank[k]=(*a,path.parent.name)
 dst='v16-'+g.lower()
 index=[];pieces=[];cursor=0;metrics=[]
 for k,(_,y,m,sim,origin) in sorted(bank.items()):
  index.append(dict(m,offset=round(cursor/R,6),length=round(len(y)/R,6)))
  metrics.append([*k,round(sim,3),origin])
  pieces.extend([y,np.zeros(480)]);cursor+=len(y)+480
 for degree in range(1,8):
  for short in (True,False):
   roots=[n for i,n,s in bank if i==degree and s==short]
   print(g,degree,short,sorted(roots))
   assert len(roots)>=3
 sf.write(dst+'.flac',np.concatenate(pieces),R,subtype='PCM_16')
 Path(dst+'.json').write_text(json.dumps(index,separators=(',',':')))
 Path(g+'-metrics.json').write_text(json.dumps(metrics))
 print(g,len(index),min(m[3] for m in metrics),Path(dst+'.flac').stat().st_size)
for g in 'FM':build(g)

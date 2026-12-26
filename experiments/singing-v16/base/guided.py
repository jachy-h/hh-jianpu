from pathlib import Path
from types import SimpleNamespace
import os,sys,json
out=Path(__file__).resolve().parent/'raw'
root=Path('E:/object/pjs-training/singing-soulx-export')
os.environ['NUMBA_CACHE_DIR']=str(out.parent/'numba_cache')
os.chdir(root)
sys.path.insert(0,str(root))
from cli.inference import build_model,process,load_config
import torch
config=load_config('soulxsinger/config/soulxsinger.yaml')
model=build_model('pretrained_models/SoulX-Singer/model.pt',config,'cuda',True)
for g in 'FM':
 for mode,d,gap in [('long',1.78,.22),('quick',.66,.16)]:
  for shift in [0,5,-5,10,-10]:
   if g=='F' and shift!=10:continue
   dest=out/f'{g}-{mode}-{shift}-guided'
   dest.mkdir(parents=True,exist_ok=True)
   if (dest/'generated.wav').exists():continue
   start=60+shift-(12 if g=='M' else 0)
   ph=['zh_duo1','en_R-EY0' if g=='F' else 'en_R-EH1','zh_mi3','zh_fa1','en_S-OW1','zh_la1','en_S-IY1']
   notes=[0];phones=['<SP>'];ds=[.3];text=['<SP>']
   for i,n in enumerate([0,2,4,5,7,9,11]):
    notes.extend([start+n,0]);phones.extend([ph[i],'<SP>']);ds.extend([d,gap]);text.extend(['do re mi fa sol la si'.split()[i],'<SP>'])
   ds[-1]=.36
   a=dict(index='scale',language='Mandarin',time=[0,round(sum(ds)*1000)],duration=' '.join(map(str,ds)),text=' '.join(text),phoneme=' '.join(phones),note_pitch=' '.join(map(str,notes)),note_type=' '.join('2' if n else '1' for n in notes))
   import numpy as np,parselmouth as pm
   src=5 if shift==10 else shift
   if shift==-10:src=-5
   pitch=pm.Sound(str(out/f'F-{mode}-{src}'/'generated.wav')).to_pitch(.005,95,980)
   v=np.interp(np.arange(round(sum(ds)*50)+3)*.02+.01,pitch.xs(),pitch.selected_array['frequency'],left=0,right=0)*2**((shift-src)/12-(g=='M'))
   a['f0']=' '.join('%.2f'%n if n>55 else '0' for n in v)
   f=dest/'notes.json';f.write_text(json.dumps([a]))
   torch.manual_seed(381)
   config.infer.n_steps=32
   config.infer.cfg=2.2 if g=='F' else 2.6
   if g=='F':
    data=json.loads((root/'refs/Fref.json').read_text())
    pitch=pm.Sound(str(root/'refs/F.wav')).to_pitch(.005,85,900)
    data[0]['f0']=' '.join(map(str,np.interp(np.arange(round(pitch.xmax*50)+3)*.02+.01,pitch.xs(),pitch.selected_array['frequency'],left=0,right=0)))
    (out/'Fprompt.json').write_text(json.dumps(data))
   process(SimpleNamespace(control='melody',prompt_metadata_path=str(out/'Fprompt.json') if g=='F' else str(root/'refs/Mprompt.json'),prompt_wav_path=str(root/'refs'/f'{g}.wav'),target_metadata_path=str(f),save_dir=str(dest),phoneset_path='soulxsinger/utils/phoneme/phone_set.json',device='cuda',auto_shift=False,pitch_shift=0,use_fp16=True),config,model)

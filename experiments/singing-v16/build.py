"""Build score-conditioned transitions from dry SoulX exercises, 24 kHz."""
from pathlib import Path
import json
import numpy as np
import parselmouth as pm
import soundfile as sf
from scipy.signal import butter, sosfiltfilt
from scipy.ndimage import gaussian_filter1d

ROOT = Path(__file__).resolve().parent
R = 24000
SYLLABLES = 'do re mi fa sol la si'.split()


def candidates(path, step):
    meta = json.loads(path.with_name('notes.json').read_text())[0]
    midi = list(map(int, meta['note_pitch'].split()))[1:-1]
    degrees = [SYLLABLES.index(d)+1 for d in meta['text'].split()[1:-1]]
    y, rate = sf.read(path)
    assert rate == R
    p = pm.Sound(y, R).to_pitch(.005, 65, 950)
    f = p.selected_array['frequency']
    env = np.sqrt(gaussian_filter1d(y*y, 120))
    levels = [np.std(y[round((.55+j*step)*R):round((.85+j*step)*R)]) for j in range(len(midi))]
    phrase = np.median(levels)
    for j, n in enumerate(midi[1:], 1):
        beat = .3+j*step
        t = p.xs()-beat
        cents = 1200*np.log2(np.maximum(f, 1)/440)-100*(n-69)
        core = cents[(t>.24)&(t<step-.15)]
        bias = np.median(core)
        stable = abs(cents-bias)<60
        if abs(bias)>47 or np.mean(abs(core-bias)<60)<.90 or levels[j]<.3*phrase:
            continue
        # Require a sustained landing rather than a transient pitch crossing.
        starts = np.flatnonzero((t>-.045)&(t<.27)&(np.convolve(stable.astype(int), np.ones(8),'same')>=7))
        if not len(starts):
            continue
        degree = degrees[j]
        landing = np.clip(t[starts[0]], .045, .22)
        center = round((beat+landing)*R)
        pre = env[center-2400:center]
        quiet = np.flatnonzero(pre < levels[j]*.42)
        lead = np.clip((2400-quiet[-1])/R+.034 if len(quiet) else .055, .045, .082)
        start = center-round(.09*R)
        end = round((beat+step-.14)*R)
        x = y[start:end].copy()
        if degree in (5,7):
            x -= .38*sosfiltfilt(butter(3,4400,fs=R,btype='high',output='sos'), x)
        # Keep a compressed fraction of the syllable's original phrase dynamics.
        accent = np.clip((levels[j]/phrase)**.35, .88, 1.10)
        x *= min(.125*accent/np.std(x[3600:]), .88/max(abs(x)))
        if np.std(x[3600:])<.08:
            continue
        key = degrees[j-1],degree,n-midi[j-1]
        cost = np.median(abs(core-bias))+.3*abs(bias)+max(0,.82-len(x)/R)*90
        meta_out = dict(previousDegree=key[0],degree=degree,interval=key[2],root=n,
                        tune=round(-bias/100,5),vowel=.09,lead=round(float(lead),5))
        yield key, cost, x, meta_out


def loop_vowel(x, meta):
    # Only join strongly correlated, pitch-stable portions of the vowel.
    from scipy.signal import correlate
    span = round(.045*R)
    left = round(.27*R)
    right = min(round(.49*R),len(x)-round(.36*R))
    if right <= left:
        return x
    ref = x[-span:]
    buf = x[left-span:right]
    energy = np.r_[0,np.cumsum(buf**2)]
    match = 2*correlate(buf,ref,'valid')/(energy[span:]-energy[:-span]+ref@ref+1e-12)
    k = int(np.argmax(match))
    if match[k] < .92:
        return x
    start = left+k
    p = pm.Sound(x[start:],R).to_pitch(.005,65,950)
    f = p.selected_array['frequency']
    cents = 1200*np.log2(np.maximum(f,1)/440)-100*(meta['root']-69-meta['tune'])
    if np.max(abs(cents))>55 or np.std(cents)>18:
        return x
    w = .5-.5*np.cos(np.linspace(0,np.pi,span))
    x[-span:] = ref*(1-w)+x[start-span:start]*w
    meta['sustainStart'] = start/R
    return x



def build(gender):
    bank = {}
    for folder, step in [('takes',1.04), ('extra',1.08), ('base/legato',1.04), ('base/pairs',.84)]:
        for path in sorted((ROOT/folder).glob(gender+'*/generated.wav')):
            slow = folder == 'extra' and path.parent.name.split('-')[1] in ('8','9')
            for key,cost,x,meta in candidates(path,1.48 if slow else step):
                if folder == 'extra' and abs(key[2])>7:
                    continue
                key = (*key, meta['root'])
                if key not in bank or cost<bank[key][0]:
                    bank[key] = cost,x,meta,path.parent.name
    missing = [(i,j) for i in range(1,8) for j in range(1,8) if not any(k[:2]==(i,j) for k in bank)]
    print(gender,len(bank),'missing',missing)
    if missing:
        return
    idx, chunks, cursor = [], [], 0
    for key,(_,x,m,origin) in sorted(bank.items()):
        x = loop_vowel(x,m)
        idx.append(dict(m,offset=cursor/R,length=len(x)/R))
        chunks.extend([x,np.zeros(480)])
        cursor += len(x)+480
        if key[0]==6 and key[1] in (1,2,6):
            print(key,origin,m['tune'])
    print('loops',sum('sustainStart' in m for m in idx))
    dst = ROOT/('v16-'+gender.lower()+'-pairs')
    sf.write(str(dst)+'.flac',np.concatenate(chunks),R,subtype='PCM_16')
    dst.with_suffix('.json').write_text(json.dumps(idx,separators=(',',':')))


if __name__ == '__main__':
    for sex in 'FM':
        build(sex)

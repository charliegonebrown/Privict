# Scores the takes that have no quality mark yet.
import glob, json, torch, torchaudio, soundfile as sf, os
m=torch.hub.load('tarepan/SpeechMOS:v1.2.0','utmos22_strong',trust_repo=True,skip_validation=True); out={}
for f in sorted(glob.glob('out2/jp/*.flac')+glob.glob('out2/cn/*.flac')+glob.glob('out/jp/main_03.flac')):
    x,sr=sf.read(f,dtype='float32'); x=torch.from_numpy(x)[None]; x=torchaudio.functional.resample(x,sr,16000)
    with torch.no_grad(): out[f]=round(float(m(x,16000)),3)
    print(f,out[f],flush=True)
json.dump(out,open('mos.json','w'),indent=1)

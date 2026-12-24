# Speaks each line several times in an invented voice, checks every take, and keeps them all with their marks.
import os, sys, json, time, inspect, re, unicodedata, traceback
import numpy as np, torch, soundfile as sf
T0=time.time(); torch.set_num_threads(os.cpu_count()); WHOS=sys.argv[1].split('-'); ALL=json.load(open('voices/lines.json',encoding='utf8'))
from huggingface_hub import snapshot_download
d=snapshot_download('openbmb/VoxCPM2',max_workers=8); print('model ready',round(time.time()-T0)); cf=os.path.join(d,'config.json')
try:
    c=json.load(open(cf)); print('config keys',{k:(v if not isinstance(v,(dict,list)) else '...') for k,v in c.items()})
    if 'dtype' in c: c['dtype']='float32'; c['device']='cpu'; os.path.islink(cf) and os.unlink(cf); json.dump(c,open(cf,'w'))
except Exception: traceback.print_exc()
from voxcpm import VoxCPM
sig=inspect.signature(VoxCPM.from_pretrained).parameters; print('load options',list(sig)); gs=inspect.signature(getattr(VoxCPM,'_generate',VoxCPM.generate)).parameters; print('speak options',list(gs))
kw={k:v for k,v in dict(load_denoiser=False,optimize=False,device='cpu').items() if k in sig}
m=VoxCPM.from_pretrained(d,**kw); sr=getattr(m.tts_model,'sample_rate',48000); print('loaded',round(time.time()-T0),'rate',sr,'type',next(m.tts_model.parameters()).dtype)
def speak(text,seed,**k):
    torch.manual_seed(seed); np.random.seed(seed); o=dict(text=text,cfg_value=2.0,inference_timesteps=12,retry_badcase=True,normalize=False); o.update(k); w=m.generate(**{a:b for a,b in o.items() if a in gs}); return np.asarray(w,dtype=np.float32).reshape(-1)
from faster_whisper import WhisperModel
import torchaudio
asr=WhisperModel('large-v3-turbo',device='cpu',compute_type='int8',cpu_threads=os.cpu_count())
try: mos=torch.hub.load('tarepan/SpeechMOS:v1.2.0','utmos22_strong',trust_repo=True,skip_validation=True)
except Exception as e: mos=None; print('no mos',e)
acc=None
if any(ALL[w]['lang']=='en' for w in WHOS):
    try:
        from speechbrain.inference.classifiers import EncoderClassifier
        acc=EncoderClassifier.from_hparams(source='Jzuluaga/accent-id-commonaccent_ecapa',savedir='/tmp/acc')
    except Exception as e: print('no accent check',e)
def norm(s): s=unicodedata.normalize('NFKD',s.lower()); return ''.join(ch for ch in s if unicodedata.category(ch)[0] in 'LN')
def dist(a,b):
    p=list(range(len(b)+1))
    for i,x in enumerate(a,1):
        q=[i]
        for j,y in enumerate(b,1): q.append(min(p[j]+1,q[-1]+1,p[j-1]+(x!=y)))
        p=q
    return p[-1]
def trim(w):
    e=np.sqrt(np.convolve(w**2,np.ones(480)/480,'same')); k=np.where(e>max(.02*e.max(),.0015))[0]; return w[max(0,k[0]-int(.06*sr)):k[-1]+int(.18*sr)] if len(k) else w
def marks(w,text):
    x=torchaudio.functional.resample(torch.from_numpy(w)[None],sr,16000); r={'sec':round(len(w)/sr,2)}
    try:
        seg,info=asr.transcribe(x[0].numpy(),language=L['lang'],beam_size=5,without_timestamps=True); seg=list(seg); t=''.join(s.text for s in seg).strip(); r['heard']=t; r['err']=round(dist(norm(t),norm(text))/max(1,len(norm(text))),3); r['sure']=round(float(np.exp(np.mean([s.avg_logprob for s in seg]))),3) if seg else 0
        _,i2=asr.transcribe(x[0].numpy(),beam_size=1); r['lang']=i2.language; r['langp']=round(i2.language_probability,3)
    except Exception as e: r['asr']=str(e)
    if mos is not None:
        try: r['mos']=round(float(mos(x,16000)),3)
        except Exception as e: r['mosx']=str(e)[:80]
    try:
        import librosa; f=librosa.yin(x[0].numpy(),fmin=55,fmax=480,sr=16000,frame_length=1024); en=librosa.feature.rms(y=x[0].numpy(),frame_length=1024,hop_length=256)[0]; n=min(len(f),len(en)); r['pitch']=round(float(np.median(f[:n][en[:n]>.25*en.max()])),1)
    except Exception as e: r['px']=str(e)[:80]
    if acc is not None and L['lang']=='en':
        try: p,s,i,lab=acc.classify_batch(x); q=torch.softmax(p[0]*1.0,-1) if p.min()<0 else p[0]; names=acc.hparams.label_encoder.ind2lab; top=torch.topk(p[0],3); r['accent']=[(names[int(a)],round(float(b),3)) for a,b in zip(top.indices,top.values)]
        except Exception as e: r['accx']=str(e)[:120]
    return r
def one(who):
    global L,res,OUT,save,rank
    L=ALL[who]; OUT='voices/out/'+who; os.makedirs(OUT,exist_ok=True)
    res=[]
    def save(name,w,text,seed,extra=None):
        w=trim(w); sf.write(f'{OUT}/{name}.flac',w,sr); r={'file':name+'.flac','text':text,'seed':seed}; r.update(extra or {}); r.update(marks(w,text)); res.append(r); json.dump(res,open(f'{OUT}/marks.json','w'),ensure_ascii=False,indent=1); print(round(time.time()-T0),json.dumps(r,ensure_ascii=False),flush=True); return r
    for i in range(L['takes']):
        if time.time()-T0>60*150: break
        try: save(f'main_{i:02d}',speak('('+L['desc'][i%len(L['desc'])]+')'+L.get('say',L['main']),7000+i*7),L['main'],7000+i*7,{'desc':i%len(L['desc'])})
        except Exception: traceback.print_exc()
    def rank(r):
        a=dict((x,y) for x,y in r.get('accent',[])) if who in('afro','buzz') else {}; return -4*r.get('err',1)+.8*r.get('mos',3)+r.get('sure',.5)+(1.2 if a and max(a,key=a.get)=='african' else 0)
    good=sorted([r for r in res],key=rank,reverse=True); print('best',good[0]['file'] if good else None)
    if good:
        best=os.path.abspath(f"{OUT}/{good[0]['file']}"); sf.write('/tmp/ref.wav',sf.read(best)[0],sr)
        for name,text in L.get('extra',{}).items():
            text,say=(text['text'],text['say']) if isinstance(text,dict) else (text,text)
            for i in range(L.get('more',4)):
                if time.time()-T0>60*170: break
                try: save(f'{name}_{i}',speak(say,5000+i*11,reference_wav_path='/tmp/ref.wav',max_len=600),text,5000+i*11,{'from':good[0]['file']})
                except Exception: traceback.print_exc()


for w in WHOS:
    try: one(w)
    except Exception: traceback.print_exc()
print('done',round(time.time()-T0))

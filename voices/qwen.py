# Speaks each line several times in an invented voice with a second free program, checks every take, and keeps them all with their marks.
import os, sys, json, time, unicodedata, traceback, numpy as np, torch, soundfile as sf
T0=time.time(); torch.set_num_threads(os.cpu_count()); torch.set_grad_enabled(False); WHOS=sys.argv[1].split('-'); ALL=json.load(open('voices/qwen.json',encoding='utf8'))
from qwen_tts import Qwen3TTSModel
m=Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign',device_map='cpu',dtype=torch.float32,attn_implementation='sdpa'); print('loaded',round(time.time()-T0),flush=True)
from faster_whisper import WhisperModel
import torchaudio, librosa
asr=WhisperModel('large-v3-turbo',device='cpu',compute_type='int8',cpu_threads=os.cpu_count())
try: mos=torch.hub.load('tarepan/SpeechMOS:v1.2.0','utmos22_strong',trust_repo=True,skip_validation=True)
except Exception as e: mos=None; print('no mos',e)
acc=None
if any(ALL[w]['lang']=='English' for w in WHOS):
    try:
        from speechbrain.inference.classifiers import EncoderClassifier
        acc=EncoderClassifier.from_hparams(source='Jzuluaga/accent-id-commonaccent_ecapa',savedir='/tmp/acc')
    except Exception as e: print('no accent check',e)
CODE=dict(English='en',French='fr',Japanese='ja',Spanish='es',Portuguese='pt',Korean='ko')
def norm(s): s=unicodedata.normalize('NFKD',s.lower()); return ''.join(ch for ch in s if unicodedata.category(ch)[0] in 'LN')
def dist(a,b):
    p=list(range(len(b)+1))
    for i,x in enumerate(a,1):
        q=[i]
        for j,y in enumerate(b,1): q.append(min(p[j]+1,q[-1]+1,p[j-1]+(x!=y)))
        p=q
    return p[-1]
def marks(w,sr,text,lang):
    x=torchaudio.functional.resample(torch.from_numpy(w)[None],sr,16000); a=x[0].numpy(); r={'sec':round(len(w)/sr,2)}
    try:
        seg,_=asr.transcribe(a,language=lang,beam_size=5,word_timestamps=True); seg=list(seg); t=''.join(s.text for s in seg).strip(); r.update(heard=t,err=round(dist(norm(t),norm(text))/max(1,len(norm(text))),3),sure=round(float(np.exp(np.mean([s.avg_logprob for s in seg]))),3),words=[(w_.word,round(w_.start,2),round(w_.end,2)) for s in seg for w_ in (s.words or [])])
        _,i=asr.transcribe(a,beam_size=1); r.update(lang=i.language,langp=round(i.language_probability,3))
    except Exception as e: r['asr']=str(e)
    if mos is not None: r['mos']=round(float(mos(x,16000)),3)
    if acc is not None and lang=='en':
        try: p,_,_,_=acc.classify_batch(x); names=acc.hparams.label_encoder.ind2lab; top=torch.topk(p[0],3); r['accent']=[(names[int(a_)],round(float(b_),3)) for a_,b_ in zip(top.indices,top.values)]
        except Exception as e: r['accx']=str(e)[:120]
    f=librosa.yin(a,fmin=55,fmax=480,sr=16000,frame_length=1024); en=librosa.feature.rms(y=a,frame_length=1024,hop_length=256)[0]; n=min(len(f),len(en)); q=f[:n][en[:n]>.25*en.max()]; r['pitch']=round(float(np.median(q)),1); r['swing']=round(float(np.percentile(q,85)/np.percentile(q,15)),2); return r
for who in WHOS:
    L=ALL[who]; OUT='voices/out/'+who; os.makedirs(OUT,exist_ok=True); res=[]
    for i in range(L['takes']):
        try:
            t=time.time(); torch.manual_seed(900+i*13); np.random.seed(900+i*13); d=i%len(L['desc']); w,sr=m.generate_voice_design(text=L['main'],language=L['lang'],instruct=L['desc'][d],max_new_tokens=260); w=np.asarray(w[0],dtype=np.float32).reshape(-1); n=f'main_{i:02d}'; sf.write(f'{OUT}/{n}.flac',w,sr); r={'file':n+'.flac','text':L['main'],'desc':d}; r.update(marks(w,sr,L.get('ref',L['main']) if False else L['main'],CODE[L['lang']])); res.append(r); json.dump(res,open(OUT+'/marks.json','w'),ensure_ascii=False,indent=1); print(who,i,round(time.time()-t),'s',{k:v for k,v in r.items() if k!='words'},flush=True)
        except Exception: traceback.print_exc()
import glob
for f in (sorted(glob.glob('voices/out/qafro/*.flac'))+sorted(glob.glob('voices/out/qbuzz/*.flac')) if acc is not None else []):       # where the earlier takes seem to come from
    try: w,sr=sf.read(f,dtype='float32'); x=torchaudio.functional.resample(torch.from_numpy(w)[None],sr,16000); p,_,_,_=acc.classify_batch(x); names=acc.hparams.label_encoder.ind2lab; top=torch.topk(p[0],3); print('ACCENT',f,[(names[int(a_)],round(float(b_),3)) for a_,b_ in zip(top.indices,top.values)],flush=True)
    except Exception as e: print(e)
print('done',round(time.time()-T0))

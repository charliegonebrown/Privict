# The voice moves the face: one program listens to the line and works out lips, jaw, eyes and head; another bends the finished drawing with it.
import sys, os, json, subprocess, time, copy, numpy as np, cv2, torch
sys.path.insert(0,'talk'); from common import *; import lp                          # lp: the drawing side
from lp import W, Face, L; from src.utils.camera import get_rotation_matrix, headpose_pred_to_degree as deg
D='/tmp/ditto'; WHO=lp.WHO; JOB=lp.JOB; OUT=lp.OUT
if not os.path.exists(D): subprocess.run(['git','clone','-q','--depth','1','https://github.com/antgroup/ditto-talkinghead.git',D],check=True)
from huggingface_hub import snapshot_download
C=snapshot_download('digital-avatar/ditto-talkinghead',allow_patterns=['ditto_cfg/v0.4_hubert_cfg_pytorch.pkl','ditto_pytorch/models/lmdm_v0.4_hubert.pth','ditto_pytorch/aux_models/hubert_streaming_fix_kv.onnx']); say('ears here')
sys.path.insert(0,D); import importlib.util, types
for n in('core','core.models','core.aux_models','core.utils','core.atomic_components'):       # only the parts needed
    m=types.ModuleType(n); m.__path__=[D+'/'+n.replace('.','/')]; sys.modules[n]=m
from core.atomic_components.audio2motion import Audio2Motion
from core.atomic_components.wav2feat import Wav2Feat
from core.atomic_components.condition_handler import _get_emo_avg
import pickle; cfg=pickle.load(open(C+'/ditto_cfg/v0.4_hubert_cfg_pytorch.pkl','rb')); ac=dict(cfg['audio2motion_cfg']); print({k:v for k,v in ac.items() if isinstance(v,(int,float,str))}); print({k:v for k,v in cfg['default_kwargs'].items() if isinstance(v,(int,float,str,bool,type(None)))})
ac['model_path']=C+'/ditto_pytorch/models/lmdm_v0.4_hubert.pth'; ac['device']='cpu'; vm=ac.pop('v_min_max_for_clip',None); vm=vm if vm is not None else cfg['default_kwargs'].get('v_min_max_for_clip'); A=Audio2Motion({k:v for k,v in ac.items() if k in('model_path','device','motion_feat_dim','audio_feat_dim','seq_frames','module_name','package_name')})
H=Wav2Feat(dict(model_path=C+'/ditto_pytorch/aux_models/hubert_streaming_fix_kv.onnx',device='cpu')); say('ready')
def actor(rgb):                                                                       # the numbers of a calm face, from which the movement starts
    x=W.prepare_source(cv2.resize(rgb,(256,256),interpolation=cv2.INTER_AREA)); i=W.motion_extractor(x); return {k:v.numpy() for k,v in i.items()}
CH=cfg['default_kwargs'].get('ch_info') or {}
def motion(audio,secs,emo,seed,src):                                         # 25 a second, from silence to silence
    a=np.concatenate([audio,np.zeros(max(0,int(secs*16000)-len(audio)),np.float32)]); f=H.wav2feat(a,16000); n=len(f); S=A.lmdm.seq_frames; e=_get_emo_avg(emo).reshape(1,8); parts=[f,np.repeat(e,n,0),np.repeat(np.asarray(CH['eye_open_lst'][0]).reshape(1,2),n,0),np.repeat(np.asarray(CH['eye_ball_lst'][0]).reshape(1,6),n,0),np.repeat(np.asarray(CH['sc']).reshape(1,63),n,0)]; c=np.concatenate(parts,1).astype(np.float32)
    np.random.seed(seed); torch.manual_seed(seed); A.lmdm.model.sampling_timesteps=None; A.lmdm.model.device='cpu'; A.setup(src,overlap_v2=10,sampling_timesteps=50,v_min_max_for_clip=vm,smo_k_d=1); r=None; i=0; V=A.valid_clip_len
    while r is None or r.shape[1]<n:
        q=c[i:i+S]; q=np.concatenate([q,np.repeat(q[-1:],S-len(q),0)]) if len(q)<S else q; r=A(q[None],r); i+=V
    K=A.cvt_fmt(r[:,:n]); return dict(exp=np.stack([k['exp'].reshape(21,3) for k in K]),**{p:np.array([float(deg(torch.from_numpy(k[p]).float())) for k in K]) for p in('pitch','yaw','roll')},t=np.stack([k['t'].reshape(3) for k in K]),scale=np.array([float(k['scale'].reshape(-1)[0]) for k in K]))
def at24(M,n):                                                                         # from 25 to 24 a second
    t=np.arange(n)/24*25; i=np.clip(np.floor(t).astype(int),0,len(M['yaw'])-1); j=np.minimum(i+1,len(M['yaw'])-1); u=t-np.floor(t); return {k:(v[i].T*(1-u)+v[j].T*u).T for k,v in M.items()}
LIP=[6,12,14,17,19,20]; EYE=[11,13,15,16,18]
def keyed(k,n):                                                                        # hand-set acting: [[frame, value], ...], smooth between
    if not isinstance(k,(list,tuple)): return np.full(n,float(k))
    if not isinstance(k[0],(list,tuple)): y=np.array(k,float); return np.concatenate([y,np.full(max(0,n-len(y)),y[-1])])[:n]
    from scipy.interpolate import PchipInterpolator as Pi; x=np.array([p[0] for p in k],float); y=np.array([p[1] for p in k],float); return np.full(n,y[0]) if len(x)<2 else Pi(x,y)(np.clip(np.arange(n),x[0],x[-1]))
def speaking(a,n):                                                                     # 1 while the voice is there, 0 when it is silent: one number a picture
    from scipy.ndimage import gaussian_filter1d as gs, maximum_filter1d as mx
    r=np.array([np.sqrt((a[int(i/24*16000):int((i+1)/24*16000)]**2).mean()) if int(i/24*16000)<len(a) else 0 for i in range(n)]); on=(r>.05*r.max()).astype(float); on=np.maximum(mx(on,5),np.concatenate([np.zeros(2),mx(on,5)[:-2]])); return gs(on,1.1)
LD=14                                                                                  # pictures of silence before every shot, so that a face starts from rest
def render(F,M,n,x,a0=0):                                                                    # F: one face, or one for every frame of a moving picture
    g=dict(lip=1.0,eye=.6,pose=.6,rest=.25); g.update(x.get('gain',{})); K={p:keyed(v,n) for p,v in x.get('keys',{}).items()}; o=[]; m=np.full((21,1),g['rest']); m[LIP]=g['lip']; m[EYE]=g['eye']; many=isinstance(F,list); dl=None
    if M is not None:
        ref=x.get('ref'); q=max(2,int((x.get('t0',.3)+LD/24)*25)-3); E={k:v[LD:] for k,v in at24(M,n+LD).items()}; E0=M['exp'][:q].mean(0) if ref is None else M['exp'][ref]; P0={p:M[p].mean() for p in('pitch','yaw','roll')}; T0_=M['t'].mean(0)
    if 'ratio' in x and not many: dl=W.retarget_lip(F.xs,torch.tensor([[x['ratio'],0.]]).float())     # how far the drawn mouth is open: shut it first
    if many:                                                                           # steady the measured numbers of the moving face, and give it the lips of the chosen quiet moment
        from scipy.ndimage import gaussian_filter1d as gs; sm=x.get('smooth',1.2); Q={k:torch.from_numpy(gs(np.concatenate([f.i[k].reshape(1,-1).numpy() for f in F]),sm,axis=0)).float() for k in F[0].i}
        L0=F[x['quiet']].i['exp'][0,LIP].clone() if 'quiet' in x else None
        for j,f in enumerate(F):
            f.i={k:Q[k][j].reshape(f.i[k].shape) for k in f.i}; f.xs=W.transform_keypoint(f.i); f.R=get_rotation_matrix(f.i['pitch'],f.i['yaw'],f.i['roll'])
    for t in range(a0,n):
        f=F[t] if many else F; k={p:float(v[t]) for p,v in K.items()}; d=torch.zeros(1,21,3); pose=dict(pitch=0.,yaw=0.,roll=0.); mv=[0.,0.]
        if M is not None:
            dd=(E['exp'][t]-E0)*m
            if x.get('_on') is not None: u=float(x['_on'][t+LD]); dd[LIP]*=1-x.get('hush',.85)*(1-u); k['a']=k.get('a',0)+x.get('rest_a',0)*(1-u)     # no voice, no talking
            d=torch.from_numpy(dd).float()[None]; pose={p:(E[p][t]-P0[p])*g['pose'] for p in pose}; mv=[(E['t'][t][c]-T0_[c])*g['pose'] for c in(0,1)]
        if many and L0 is not None: d[0,LIP]+=(L0-f.i['exp'][0,LIP])*x.get('own',1.0)      # its own mouth movement is taken away; the voice decides alone
        o.append(f(delta=d,add=dl*k.pop('shut',1.) if dl is not None else None,pitch=pose['pitch']+k.pop('pitch',0),yaw=pose['yaw']+k.pop('yaw',0),roll=pose['roll']+k.pop('roll',0),dx=mv[0]+k.pop('dx',0),dy=mv[1]+k.pop('dy',0),**k))
    return np.stack(o)
def clip(f,a,n,w=1920):
    c=cv2.VideoCapture(f); c.set(1,a); o=[]
    while len(o)<n:
        r,y=c.read()
        if not r: o.append(o[-1]); continue
        y=cv2.cvtColor(y,cv2.COLOR_BGR2RGB); o.append(cv2.resize(y,(w,round(w*y.shape[0]/y.shape[1])),interpolation=cv2.INTER_CUBIC) if y.shape[1]!=w else y)
    return o
if __name__=='__main__':
    sys.path.insert(0,'pictures'); import move; os.makedirs('/tmp/t',exist_ok=True); big=move.sharp(2)
    for x in JOB:
        try:
            n=x['n']; bx=x['box']; many='clip' in x; B=np.stack([keyed([[p[0],p[1][j]] for p in bx],n) for j in range(len(bx[0][1]))],1) if isinstance(bx[0],(list,tuple)) else None
            if many: Y=clip(x['clip'],x.get('from',0),n,x.get('w',1920)); C5=[crop(Y[j],B[j] if B is not None else bx,512)[0] for j in range(n)]; F=[Face(c) for c in C5]; c=C5[0]; say('faces found',n)
            else: im=cv2.cvtColor(cv2.imread(x['image']),cv2.COLOR_BGR2RGB); c,_=crop(im,bx,512); F=Face(c)
            if not x.get('audio'):
                t=time.time(); y=render(F,None,n,x,x.get('a',0)); say(x['name'],'silent acting',round((time.time()-t)/len(y),2),'s each'); f=f"{OUT}{x['name']}.mp4"; video(big(y) if x.get('big',1) else y,f,24,11); back(WHO,[f]); continue
            a=np.concatenate([np.zeros(int((x.get('t0',.3)+LD/24)*16000),np.float32),sound(x['audio'])])
            src=CH['x_s_info_lst'][0]; x['_on']=speaking(a,n+LD+2) if x.get('hush',.85) else None
            v=np.sqrt(np.convolve(a**2,np.ones(640)/640,'same')); best=[]
            for s in x.get('tries',range(1,9)):
                M=motion(a,(n+LD)/24+.3,x.get('emo',4),s,src); m=len(M['yaw']); ev=np.array([v[int(i*640):int(i*640)+640].mean() if int(i*640)<len(v) else 0 for i in range(m)]); ev=np.minimum(ev/np.percentile(ev[ev>.1*ev.max()],80),1); j=M['exp'][:,19,1]; j=j-j[:max(2,int((x.get('t0',.3)+LD/24)*25)-3)].mean(); c0=max(np.corrcoef(j[k:],ev[:m-k])[0,1] for k in(0,1,2)); q=ev<.05; best.append((c0-1.5*max(0,float(np.abs(j[q]).mean())/(np.percentile(j,95)+1e-6)-.15),s,M)); print(x['name'],'take',s,'follows the voice',round(c0,2),'widest',round(float(np.percentile(j,97)*1000)))
            best.sort(key=lambda q:-q[0]); _,s,M=best[x.get('rank',0)]; np.savez(f"{OUT}{x['name']}.npz",**M); a0=x.get('a',0); t=time.time(); y=render(F,M,n,x,a0); say(x['name'],s,'faces',y.shape,round((time.time()-t)/len(y),2),'s each'); f=f"{OUT}{x['name']}.mp4"; t=time.time(); video(big(y) if x.get('big',1) else y,f,24,11); say('sharpened',round(time.time()-t)); back(WHO,[f,f"{OUT}{x['name']}.npz"])
        except Exception:
            import traceback; traceback.print_exc()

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
import pickle; cfg=pickle.load(open(C+'/ditto_cfg/v0.4_hubert_cfg_pytorch.pkl','rb')); ac=dict(cfg['audio2motion_cfg']); print({k:v for k,v in ac.items() if not hasattr(v,'shape')}); print({k:(v if not hasattr(v,'shape') else v.shape) for k,v in cfg['default_kwargs'].items() if not isinstance(v,(list,tuple))})
ac['model_path']=C+'/ditto_pytorch/models/lmdm_v0.4_hubert.pth'; ac['device']='cpu'; vm=ac.pop('v_min_max_for_clip',None); vm=vm if vm is not None else cfg['default_kwargs'].get('v_min_max_for_clip'); A=Audio2Motion({k:v for k,v in ac.items() if k in('model_path','device','motion_feat_dim','audio_feat_dim','seq_frames','module_name','package_name')})
H=Wav2Feat(dict(model_path=C+'/ditto_pytorch/aux_models/hubert_streaming_fix_kv.onnx',device='cpu')); say('ready')
def actor(rgb):                                                                       # the numbers of a calm face, from which the movement starts
    x=W.prepare_source(cv2.resize(rgb,(256,256),interpolation=cv2.INTER_AREA)); i=W.motion_extractor(x); return {k:v.numpy() for k,v in i.items()}
def motion(audio,secs,emo,seed,src,open_=.95):                                         # 25 a second, from silence to silence
    a=np.concatenate([audio,np.zeros(max(0,int(secs*16000)-len(audio)),np.float32)]); f=H.wav2feat(a,16000); n=len(f); S=A.lmdm.seq_frames; e=_get_emo_avg(emo).reshape(1,8); parts=[f,np.repeat(e,n,0),np.full((n,2),open_,np.float32),np.zeros((n,6),np.float32),np.repeat(src['kp'].reshape(1,63),n,0)]; c=np.concatenate(parts,1).astype(np.float32)
    np.random.seed(seed); torch.manual_seed(seed); A.lmdm.model.sampling_timesteps=None; A.setup(src,overlap_v2=10,sampling_timesteps=50,v_min_max_for_clip=vm,smo_k_d=1); r=None; i=0; V=A.valid_clip_len
    while r is None or r.shape[1]<n:
        q=c[i:i+S]; q=np.concatenate([q,np.repeat(q[-1:],S-len(q),0)]) if len(q)<S else q; r=A(q[None],r); i+=V
    K=A.cvt_fmt(r[:,:n]); return dict(exp=np.stack([k['exp'].reshape(21,3) for k in K]),**{p:np.array([float(deg(torch.from_numpy(k[p]).float())) for k in K]) for p in('pitch','yaw','roll')},t=np.stack([k['t'].reshape(3) for k in K]),scale=np.array([float(k['scale'].reshape(-1)[0]) for k in K]))
def at24(M,n):                                                                         # from 25 to 24 a second
    t=np.arange(n)/24*25; i=np.clip(np.floor(t).astype(int),0,len(M['yaw'])-1); j=np.minimum(i+1,len(M['yaw'])-1); u=t-np.floor(t); return {k:(v[i].T*(1-u)+v[j].T*u).T for k,v in M.items()}
LIP=[6,12,14,17,19,20]; EYE=[11,13,15,16,18]
def keyed(k,n):                                                                        # hand-set acting: [[frame, value], ...], smooth between
    if not isinstance(k,(list,tuple)): return np.full(n,float(k))
    from scipy.interpolate import PchipInterpolator as Pi; x=np.array([p[0] for p in k],float); y=np.array([p[1] for p in k],float); return np.full(n,y[0]) if len(x)<2 else Pi(x,y)(np.clip(np.arange(n),x[0],x[-1]))
def render(F,M,n,x,k0=None):
    g=dict(lip=1.0,eye=.6,pose=.6,rest=.25); g.update(x.get('gain',{})); ref=x.get('ref'); q=max(2,int(x.get('t0',.3)*25)-2); E=at24(M,n); E0=M['exp'][:q].mean(0) if ref is None else M['exp'][ref]; P0={p:M[p].mean() for p in('pitch','yaw','roll')}; T0_=M['t'].mean(0); K={p:keyed(v,n) for p,v in x.get('keys',{}).items()}; o=[]; m=np.full((21,1),g['rest']); m[LIP]=g['lip']; m[EYE]=g['eye']; dl=None
    if 'ratio' in x: dl=W.retarget_lip(F.xs,torch.tensor([[x['ratio'],0.]]).float())     # how far the drawn mouth is open: shut it first
    for t in range(n):
        k={p:float(v[t]) for p,v in K.items()}; d=torch.from_numpy((E['exp'][t]-E0)*m).float()[None]; o.append(F(delta=d,add=dl*k.pop('shut',1.) if dl is not None else None,pitch=(E['pitch'][t]-P0['pitch'])*g['pose']+k.pop('pitch',0),yaw=(E['yaw'][t]-P0['yaw'])*g['pose']+k.pop('yaw',0),roll=(E['roll'][t]-P0['roll'])*g['pose']+k.pop('roll',0),dx=(E['t'][t][0]-T0_[0])*g['pose']+k.pop('dx',0),dy=(E['t'][t][1]-T0_[1])*g['pose']+k.pop('dy',0),**k))
    return np.stack(o)
if __name__=='__main__':
    sys.path.insert(0,'pictures'); import move; os.makedirs('/tmp/t',exist_ok=True); big=move.sharp(2); calm=None
    for x in JOB:
        try:
            im=cv2.cvtColor(cv2.imread(x['image']),cv2.COLOR_BGR2RGB); c,_=crop(im,x['box'],512); F=Face(c); n=x['n']; a=np.concatenate([np.zeros(int(x.get('t0',.3)*16000),np.float32),sound(x['audio'])]); 
            if x.get('actor','calm')=='calm':
                if calm is None: calm=actor(crop(cv2.cvtColor(cv2.imread('stills/fr1.jpg'),cv2.COLOR_BGR2RGB),(775,255,330),512)[0]); print({k:v.shape for k,v in calm.items()})
                src=calm
            else: src=actor(c)
            for s in x.get('seeds',[1]):
                M=motion(a,n/24+.3,x.get('emo',4),s,src); np.savez(f"{OUT}{x['name']}_{s}.npz",**M); v=M['exp'][:,19,1]; print(x['name'],s,'jaw',np.round((v-v[:5].mean())*1000).astype(int).tolist()); t=time.time(); y=render(F,M,n,x); say(x['name'],s,'faces',y.shape,round((time.time()-t)/n,2),'s each'); f=f"{OUT}{x['name']}_{s}.mp4"; t=time.time(); video(big(y) if x.get('big',1) else y,f,24,11); say('sharpened',round(time.time()-t)); back(WHO,[f,f"{OUT}{x['name']}_{s}.npz"])
        except Exception:
            import traceback; traceback.print_exc()

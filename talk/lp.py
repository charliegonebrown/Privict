# Bends the face of a finished drawing: mouth shapes, eyes, brows, head. The drawing itself stays what it is.
import sys, os, json, subprocess, numpy as np, cv2, torch
sys.path.insert(0,'talk'); from common import *
WHO=sys.argv[1]; JOB=json.load(open('talk/jobs.json'))[WHO]; OUT=f'/tmp/out/{WHO}/'; os.makedirs(OUT,exist_ok=True); L='/tmp/LivePortrait'
if not os.path.exists(L): subprocess.run(['git','clone','-q','--depth','1','https://github.com/KwaiVGI/LivePortrait.git',L],check=True)
from huggingface_hub import snapshot_download
snapshot_download('KwaiVGI/LivePortrait',local_dir=L+'/pretrained_weights',allow_patterns=['liveportrait/base_models/*','liveportrait/retargeting_models/*'],ignore_patterns=['*.onnx']); say('models here')
sys.path.insert(0,L); torch.set_num_threads(os.cpu_count()); torch.set_grad_enabled(False); flat3d()
from src.config.inference_config import InferenceConfig
from src.live_portrait_wrapper import LivePortraitWrapper
from src.utils.camera import get_rotation_matrix
W=LivePortraitWrapper(InferenceConfig(flag_force_cpu=True,flag_use_half_precision=False,flag_do_torch_compile=False)); say('ready')
class Face:
    def __init__(s,rgb512):
        s.src=rgb512; x=W.prepare_source(cv2.resize(rgb512,(256,256),interpolation=cv2.INTER_AREA)); s.i=W.get_kp_info(x); s.f=W.extract_feature_3d(x); s.xs=W.transform_keypoint(s.i); s.R=get_rotation_matrix(s.i['pitch'],s.i['yaw'],s.i['roll'])
    def __call__(s,a=0,e=0,o=0,side=0,smile=0,blink=0,brow=0,gx=0,gy=0,pitch=0,yaw=0,roll=0,wink=0,stitch=True,dx=0,dy=0,size=1.0,delta=None,add=None):
        d=s.i['exp'].clone(); d=d if delta is None else d+delta
        d[0,19,1]+=a*.001; d[0,19,2]+=a*.0001; d[0,17,1]-=a*.0001                          # jaw
        d[0,20,2]-=e*.001; d[0,20,1]-=e*.001; d[0,14,1]-=e*.001                              # spread
        d[0,14,1]+=o*.001; d[0,3,1]-=o*.0005; d[0,7,1]-=o*.0005; d[0,17,2]-=o*.0005          # round
        d[0,19,0]+=side
        for (k,c),v in {(20,1):-.01,(14,1):-.02,(17,1):.0065,(17,2):.003,(13,1):-.00275,(16,1):-.00275,(3,1):-.0035,(7,1):-.0035}.items(): d[0,k,c]+=smile*v
        b=blink-gy/2; d[0,11,1]-=b*.001; d[0,13,1]+=b*.0003; d[0,15,1]-=b*.001; d[0,16,1]+=b*.0003
        d[0,11,0]+=gx*(.0007 if gx>0 else .001); d[0,15,0]+=gx*(.001 if gx>0 else .0007); d[0,11,1]-=gy*.001; d[0,15,1]-=gy*.001
        for (k,c),v in {(11,1):.001,(13,1):-.0003,(17,0):.0003,(17,1):.0003,(3,1):-.0003}.items(): d[0,k,c]+=wink*v
        if brow>0: d[0,1,1]+=brow*.001; d[0,2,1]-=brow*.001
        else: d[0,1,0]-=brow*.001; d[0,2,0]+=brow*.001; d[0,1,1]+=brow*.0003; d[0,2,1]-=brow*.0003
        R=get_rotation_matrix(s.i['pitch']+pitch,s.i['yaw']+yaw,s.i['roll']+roll); t=s.i['t'].clone(); t[...,0]+=dx; t[...,1]+=dy; t[...,2]=0
        x=size*s.i['scale']*(s.i['kp']@R+d)+t; x=x if add is None else x+add
        if stitch: x=W.stitching(s.xs,x)
        return W.parse_output(W.warp_decode(s.f,s.xs,x)['out'])[0]
if __name__=='__main__':
    for x in JOB:
        im=cv2.cvtColor(cv2.imread(x['image']),cv2.COLOR_BGR2RGB); c,_=crop(im,x['box'],512); F=Face(c); print(x['name'],'pitch %.1f yaw %.1f roll %.1f'%tuple(float(F.i[k]) for k in('pitch','yaw','roll')),'scale %.2f'%float(F.i['scale']))
        T=[c]; tab=[dict(),dict(a=50),dict(a=100),dict(a=-40),dict(e=15),dict(o=15),dict(a=60,o=15),dict(a=-30,smile=1.0),dict(blink=-18),dict(brow=12),dict(brow=-9),dict(yaw=12),dict(yaw=-12),dict(pitch=10),dict(a=80,brow=10,pitch=-8,yaw=6)]
        tab=x.get('tab') or tab; import time; t=time.time()
        for k in tab: T.append(F(**k))
        say(x['name'],'one picture takes',round((time.time()-t)/len(tab),2),'s')
        T=[cv2.resize(v,(400,400),interpolation=cv2.INTER_AREA) for v in T]; f=f"{OUT}{x['name']}.jpg"; cv2.imwrite(f,cv2.cvtColor(np.vstack([np.hstack((T+[T[0]*0]*(-len(T)%8))[i:i+8]) for i in range(0,len(T),8)]),cv2.COLOR_RGB2BGR),[1,92]); back(WHO,[f])

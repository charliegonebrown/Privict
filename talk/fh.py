# A talking head from one drawing and one voice line, on an ordinary processor.
import sys, os, json, types, subprocess, time, numpy as np, cv2
sys.path.insert(0,'talk'); from common import *
WHO=sys.argv[1]; JOB=json.load(open('talk/jobs.json'))[WHO]; OUT=f'/tmp/out/{WHO}/'; os.makedirs(OUT,exist_ok=True); D='/tmp/FlashHead'; HERE=os.getcwd()+'/'
if not os.path.exists(D): subprocess.run(['git','clone','-q','--depth','1','https://github.com/Soul-AILab/SoulX-FlashHead.git',D],check=True)
from huggingface_hub import snapshot_download
kinds={x.get('model','pro') for x in JOB}; pat=(['Model_Pro/*','VAE_Wan/*'] if 'pro' in kinds else [])+(['Model_Lite/*','VAE_LTX/*'] if 'lite' in kinds else [])
snapshot_download('Soul-AILab/SoulX-FlashHead-1_3B',local_dir='/tmp/fh',allow_patterns=pat); snapshot_download('facebook/wav2vec2-base-960h',local_dir='/tmp/w2v'); say('models here')
import torch; torch.set_num_threads(4); torch.set_grad_enabled(False); flat3d()
torch.cuda.synchronize=lambda *a,**k: None
def fake(n,**k): m=types.ModuleType(n); m.__dict__.update(k); sys.modules[n]=m; return m
fake('xfuser'); fake('xfuser.core'); fake('xfuser.core.distributed',get_sequence_parallel_rank=lambda:0,get_sequence_parallel_world_size=lambda:1,get_sp_group=lambda:None); fake('xfuser.core.long_ctx_attention',xFuserLongContextAttention=object); fake('mediapipe')
os.chdir(D); sys.path.insert(0,D); import flash_head.src.pipeline.flash_head_pipeline as P, flash_head.inference as I
P.COMPILE_MODEL=P.COMPILE_VAE=P.USE_PARALLEL_VAE=False; ip=I.infer_params
for x in JOB:
    try:
        mt=x.get('model','pro'); pipe=P.FlashHeadPipeline(checkpoint_dir='/tmp/fh',model_type=mt,wav2vec_dir='/tmp/w2v',device='cpu'); ip['motion_frames_num']=(ip['motion_frames_latent_num']-1)*pipe.config.vae_stride[0]+1; ip['sample_steps']=4; say(mt,'loaded')
        v=pipe.vae.model.to(torch.float32); pipe.vae.dtype=torch.float32                   # the picture encoder in full precision
        if hasattr(pipe.vae,'mean'): pipe.vae.mean=pipe.vae.mean.float(); pipe.vae.inv_std=pipe.vae.inv_std.float(); pipe.vae.scale=[pipe.vae.mean,pipe.vae.inv_std]
        en,de=pipe.vae.encode,pipe.vae.decode; pipe.vae.encode=lambda q: en(q.float()).to(torch.bfloat16); pipe.vae.decode=lambda q: de(q.float())
        im=cv2.cvtColor(cv2.imread(HERE+x['image']),cv2.COLOR_BGR2RGB); c,_=crop(im,x['box'],512); from PIL import Image; Image.fromarray(c).save('/tmp/face.png'); I.get_base_data(pipe,'/tmp/face.png',x.get('seed',42),False); say('first picture in')
        a=sound(HERE+x['audio']); fps=ip['tgt_fps']; F0,M=ip['frame_num'],ip['motion_frames_num']; step=F0-M; n=int(np.ceil(len(a)/16000*fps))+x.get('tail',4); k=max(1,int(np.ceil((n-M)/step))); a=np.concatenate([a,np.zeros(int((k*step+M+8)*16000/fps)-len(a),np.float32)]); E=I.get_audio_embedding(pipe,a); say('sound',tuple(E.shape),'pieces',k); G=[]
        for j in range(k):
            t=time.time(); y=I.run_pipeline(pipe,E[:,j*step:j*step+F0].contiguous()); y=y if j==0 else y[M:]; G.append(y.clamp(0,255).round().byte().numpy()); say('piece',j+1,y.shape,round(time.time()-t),'s')
        y=np.concatenate(G)[:n]; f=f"{OUT}{x['name']}.mp4"; video(y,f,fps); os.chdir(HERE); back(WHO,[f]); os.chdir(D)
    except Exception:
        import traceback; traceback.print_exc()

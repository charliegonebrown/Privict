# A talking picture from a drawing, a voice line and a few words of direction, on an ordinary processor.
import sys, os, json, types, subprocess, time, gc, numpy as np, cv2
sys.path.insert(0,'talk'); from common import *
WHO=sys.argv[1]; JOB=json.load(open('talk/jobs.json'))[WHO]; OUT=f'/tmp/out/{WHO}/'; os.makedirs(OUT,exist_ok=True); D='/tmp/em3'; HERE=os.getcwd()+'/'
if not os.path.exists(D): subprocess.run(['git','clone','-q','--depth','1','https://github.com/antgroup/echomimic_v3.git',D],check=True)
from huggingface_hub import snapshot_download, hf_hub_download
B=snapshot_download('alibaba-pai/Wan2.1-Fun-V1.1-1.3B-InP',ignore_patterns=['*.mp4','*.png','*.jpg','*.gif','asset/*']); K=hf_hub_download('BadToBest/EchoMimicV3','echomimicv3-flash-pro/diffusion_pytorch_model.safetensors') if False else None
from huggingface_hub import list_repo_files
fs=[f for f in list_repo_files('BadToBest/EchoMimicV3') if 'flash' in f]; print(fs); K=hf_hub_download('BadToBest/EchoMimicV3',[f for f in fs if f.endswith('.safetensors')][0]); A2=snapshot_download('TencentGameMate/chinese-wav2vec2-base',ignore_patterns=['*fairseq*']); say('models here',os.listdir(B),os.listdir(A2))
import torch; torch.set_num_threads(4); torch.set_grad_enabled(False); flat3d(); os.chdir(D); sys.path.insert(0,D)
from transformers import AutoTokenizer, Wav2Vec2FeatureExtractor
from safetensors.torch import load_file
from src.wan_text_encoder import WanT5EncoderModel
from src.wan_transformer3d_audio_2512 import WanTransformerAudioMask3DModel as Net
from src.wan_vae import AutoencoderKLWan
from src.wan_image_encoder import CLIPModel
from src.wav2vec2 import Wav2Vec2Model
from src.fm_solvers_unipc import FlowUniPCMultistepScheduler
bf=torch.bfloat16
# words first, then that part is thrown away: it is the largest
tok=AutoTokenizer.from_pretrained(B+'/google/umt5-xxl'); te=WanT5EncoderModel(vocab=256384,dim=4096,dim_attn=4096,dim_ffn=10240,num_heads=64,num_layers=24,num_buckets=32,shared_pos=False,dropout=0.0) if False else None
import accelerate
with accelerate.init_empty_weights(): te=WanT5EncoderModel(vocab=256384,dim=4096,dim_attn=4096,dim_ffn=10240,num_heads=64,num_layers=24,num_buckets=32,shared_pos=False,dropout=0.0)
sd=torch.load(B+'/models_t5_umt5-xxl-enc-bf16.pth',map_location='cpu',mmap=True); m,u=te.load_state_dict(sd,strict=False,assign=True); te=te.eval(); say('words model',len(m),len(u)); E=[]
for x in JOB:
    q=tok([x['prompt']],padding='max_length',max_length=512,truncation=True,add_special_tokens=True,return_tensors='pt'); n=int(q.attention_mask.sum()); h=te(q.input_ids,attention_mask=q.attention_mask); h=h[0] if isinstance(h,(tuple,list)) else getattr(h,'last_hidden_state',h); E.append(h[0,:n].to(bf) if h.dim()==3 else h[:n].to(bf)); say('words',n)
del te,sd; gc.collect()
clip=CLIPModel.from_pretrained(B+'/models_clip_open-clip-xlm-roberta-large-vit-huge-14.pth').eval().float(); vae=AutoencoderKLWan.from_pretrained(B+'/Wan2.1_VAE.pth').eval().float(); w2v=Wav2Vec2Model.from_pretrained(A2,attn_implementation='eager').eval(); fe=Wav2Vec2FeatureExtractor.from_pretrained(A2); say('eyes and ears loaded')
cfg=json.load(open(B+'/config.json')); c2={k:v for k,v in cfg.items() if not k.startswith('_')}; c2['in_channels']=cfg.get('in_dim',36); c2['hidden_size']=cfg.get('dim',1536); net=Net.from_config(c2); base={}
for f in sorted(os.listdir(B)):
    if f.endswith('.safetensors'): base.update(load_file(B+'/'+f))
m,u=net.load_state_dict(base,strict=False); print('base missing',len(m),m[:4],'extra',len(u)); fl=load_file(K); fl=fl.get('state_dict',fl); m,u=net.load_state_dict(fl,strict=False); print('flash missing',len(m),m[:4],'extra',len(u),u[:4]); net=net.to(bf).eval(); del base,fl; gc.collect(); say('model loaded')
import torchvision.transforms.functional as TF; from PIL import Image
subprocess.run('mkdir -p /tmp/t; curl -sSfL -o /tmp/t/taehv.py https://raw.githubusercontent.com/madebyollin/taehv/main/taehv.py; curl -sSfL -o /tmp/t/taew2_1.pth https://raw.githubusercontent.com/madebyollin/taehv/main/taew2_1.pth',shell=True,check=True); sys.path.insert(0,'/tmp/t'); from taehv import TAEHV; tiny=TAEHV('/tmp/t/taew2_1.pth').eval()
for x,ctx in zip(JOB,E):
    try:
        im=cv2.cvtColor(cv2.imread(HERE+x['image']),cv2.COLOR_BGR2RGB); cw,ch=x.get('size',[512,512])
        if 'box' in x: c,_=crop(im,x['box'],cw)
        else: c=cv2.resize(im,(cw,ch),interpolation=cv2.INTER_AREA)
        a=sound(HERE+x['audio']); n=int(np.ceil(len(a)/16000*25))+x.get('tail',4); n=(n-1+3)//4*4+1; a=np.concatenate([a,np.zeros(max(0,int(n/25*16000)-len(a)),np.float32)])[:int(n/25*16000)]; r=np.sqrt((a[np.abs(a)>.02]**2).mean()); a=a*(.07/r)
        f=torch.from_numpy(np.squeeze(fe(a,sampling_rate=16000).input_values)).float()[None]; h=w2v(f,seq_len=n,output_hidden_states=True); ae=torch.stack(h.hidden_states[1:],1)[0].permute(1,0,2); ix=(torch.arange(n)[:,None]+torch.arange(-2,3)[None]).clamp(0,n-1); ae=ae[ix][None].to(bf); say('sound',tuple(ae.shape))
        px=torch.from_numpy(c.copy()).permute(2,0,1).float()/127.5-1; vid=torch.zeros(1,3,n,*px.shape[1:]); vid[:,:,0]=px; t=time.time(); y=vae.encode(vid)[0].mode() if not hasattr(vae.encode(vid[:,:,:1]),'latent_dist') else vae.encode(vid).latent_dist.mode(); say('first picture in',tuple(y.shape),round(time.time()-t),'s'); T,HH,WW=y.shape[2:]; mask=torch.zeros(1,4,T,HH,WW); mask[:,:,0]=1; y=torch.cat([mask,y],1).to(bf)
        cf=clip([TF.to_tensor(Image.fromarray(c)).sub_(.5).div_(.5)[:,None]]).to(bf)
        for sdn in x.get('seeds',[43]):
            g=torch.Generator().manual_seed(sdn); lat=torch.randn(1,16,T,HH,WW,generator=g); S=FlowUniPCMultistepScheduler(num_train_timesteps=1000,shift=1); S.set_timesteps(x.get('steps',8),device='cpu',shift=x.get('shift',5.0)); sl=T*(HH//2)*(WW//2); ag=x.get('voice',3.0); print('steps',[round(float(q)) for q in S.timesteps],'tokens',sl)
            for i,tt in enumerate(S.timesteps):
                t=time.time(); k=dict(t=tt.expand(1),seq_len=sl,y=y,clip_fea=cf); v=net(x=lat.to(bf),context=([ctx],ae,T,None),**k).float()
                if ag>1: z=net(x=lat.to(bf),context=([ctx],torch.zeros_like(ae),T,None),**k).float(); v=z+ag*(v-z)
                lat=S.step(v,tt,lat,return_dict=False)[0]; say('step',i+1,round(time.time()-t),'s')
            t=time.time(); q=tiny.decode_video(lat.transpose(1,2),parallel=False,show_progress_bar=False)[0].clamp(0,1); q=(q*255).round().byte().permute(0,2,3,1).numpy(); say('quick pictures',q.shape,round(time.time()-t),'s'); os.chdir(HERE); f=f"{OUT}{x['name']}_{sdn}_q.mp4"; video(q,f); back(WHO,[f])
            if x.get('full',1): t=time.time(); q=vae.decode(lat).sample[0].float().clamp(-1,1); q=((q+1)*127.5).round().byte().permute(1,2,3,0).numpy(); say('pictures',q.shape,round(time.time()-t),'s'); f=f"{OUT}{x['name']}_{sdn}.mp4"; video(q,f); back(WHO,[f])
            os.chdir(D)
    except Exception:
        import traceback; traceback.print_exc()
